'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, useTransition } from 'react'
import { cn } from '@/lib/cn'
import { Cast } from '@/components/folyu/cast'
import { TONE_WEIGHT } from '@/components/folyu/tone'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { TONES, TONE_NAMES, type Tone } from '@folyu/shared/types'
import type { MessageView } from '@folyu/backend/use-cases/editor'
import { approveMessage, changeTone, saveMessage, sendTestToMe, undoMessage } from '@/app/(folyu)/(app)/actions'

const TONE_LINES: Record<Tone, string> = { friendly: 'A light nudge, and a question', standard: 'Asks which day to expect it', firm: 'Names a day to pay by', final: 'The last one, and says so' }

/** The message as the client will see it, edited in place. */
export function EditorScreen({ message: m, learns }: { message: MessageView; learns: boolean }) {
  const [note, setNote] = useState('')
  return (
    <>
      <Link href="/inbox" className="link-quiet text-muted-foreground">
        Back to the inbox
      </Link>
      <h1 className="mt-3 text-title">
        {m.status === 'draft' ? 'Make it sound like you' : m.status === 'sent' ? `Sent to ${m.client.name}` : m.status === 'queued' || m.status === 'sending' ? m.going : 'This message was closed'}
      </h1>
      <p className="mt-1.5 text-muted-foreground">
        {m.client.name},{' '}
        <Link className="link-quiet" href={`/invoices/${m.invoice.id}`}>
          invoice {m.invoice.label}
        </Link>
        , <span className="num text-foreground">{m.invoice.amount}</span>. {m.invoice.late}.
      </p>
      {/* A new version, saved or written again, starts from its own text */}
      <Letter key={m.version} m={m} learns={learns} note={note} setNote={setNote} />
    </>
  )
}

function Letter({ m, learns, note, setNote }: { m: MessageView; learns: boolean; note: string; setNote: (note: string) => void }) {
  const router = useRouter()
  const [subject, setSubject] = useState(m.subject)
  const [before, setBefore] = useState(m.before)
  const [after, setAfter] = useState(m.after)
  const [doing, setDoing] = useState<'save' | 'approve' | 'test' | 'write' | 'undo' | null>(null)
  const [warning, setWarning] = useState<{ text: string; then: 'save' | 'approve' } | null>(null)
  const [replace, setReplace] = useState<Tone | null>(null)
  const [, start] = useTransition()
  const body = useRef<HTMLTextAreaElement>(null)
  const changed = subject !== m.subject || before !== m.before || after !== m.after
  const canEdit = m.status === 'draft'
  const text = { subject, before, after }

  useEffect(() => {
    if (!changed) return
    const ask = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [changed])

  const run = (what: NonNullable<typeof doing>, work: () => Promise<string>) => {
    setDoing(what)
    setNote('')
    start(async () => {
      setNote(await work().catch(() => 'That didn’t get through. Check your connection and try again.'))
      setDoing(null)
    })
  }
  const save = (then: 'save' | 'approve', keepThreat = false) =>
    run(then, async () => {
      setWarning(null)
      let version = m.version
      if (changed) {
        const saved = await saveMessage({ touchId: m.id, version, ...text, keepThreat })
        if (!saved.ok) {
          if (!saved.threats) return saved.problem
          setWarning({ text: saved.problem, then })
          return ''
        }
        version = saved.version
      }
      if (then === 'save') return 'Saved'
      const result = await approveMessage({ touchId: m.id, version })
      if (!result.ok) return result.problem
      router.push('/inbox')
      return result.text
    })
  const write = (tone: Tone) => {
    setReplace(null)
    run('write', async () => {
      const result = await changeTone({ touchId: m.id, tone })
      return result.ok ? result.text : result.problem
    })
  }
  const pick = (tone: Tone) => (changed || m.edited ? setReplace(tone) : write(tone))

  return (
    <div className="mt-7 grid items-start gap-x-24 gap-y-9 lg:grid-cols-[minmax(0,640px)_minmax(240px,300px)]">
      <div className="min-w-0">
        {m.changed && <p className="mb-4 rounded-field bg-card px-4 py-3 font-medium shadow-[inset_0_0_0_1px_var(--border)]">{m.changed}</p>}
        <Cast days={m.invoice.daysLate}>
          <div className={cn('paper px-5 py-6 transition-opacity sm:px-8 sm:py-8', doing === 'write' && 'opacity-50')} aria-busy={doing === 'write'}>
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 border-b border-border pb-4 text-small">
              <dt className="text-muted-foreground">From</dt>
              <dd className="break-words">{m.from}</dd>
              <dt className="text-muted-foreground">To</dt>
              <dd className="break-words">{m.to ? [m.to, ...m.cc].join(', ') : 'No address yet. Add one on the client’s page.'}</dd>
              <dt className="text-muted-foreground">Replies to</dt>
              <dd className="break-words">{m.replyTo}</dd>
            </dl>
            <Grow label="Subject" value={subject} onChange={(v) => setSubject(v.replace(/\n/g, ' '))} readOnly={!canEdit} max={140} className="mt-4 font-letter text-[1.375rem] font-semibold leading-snug" />
            <Grow ref={body} label="Message, above the link" value={before} onChange={setBefore} readOnly={!canEdit} max={6000} className="letter mt-3" />
            <p className="letter my-4 underline decoration-foreground underline-offset-4" title="This link is in every message and can’t be taken out">
              {m.linkText}
            </p>
            <Grow label="Message, below the link" value={after} onChange={setAfter} readOnly={!canEdit} max={2000} className="letter" />
            <div className="mt-7 border-t border-border pt-4 text-small text-muted-foreground">
              {m.footer.map((line, n) => (
                <span key={n} className="block">
                  {line}
                </span>
              ))}
              {m.footer.length < 2 && <span className="block font-semibold text-foreground">Add your postal address in Settings. US email law asks for one.</span>}
              <span className="block underline underline-offset-2">Stop reminders to this address</span>
            </div>
          </div>
        </Cast>

        {warning && (
          <div role="alert" className="mt-6 rounded-sheet bg-card p-5 shadow-[inset_0_0_0_1.5px_var(--foreground)]">
            <p>{warning.text}</p>
            <div className="mt-4 flex flex-wrap gap-2.5">
              <Button
                kind="main"
                onClick={() => {
                  setWarning(null)
                  body.current?.focus()
                }}
              >
                Take it out
              </Button>
              <Button onClick={() => save(warning.then, true)}>Keep it anyway</Button>
            </div>
          </div>
        )}

        {canEdit ? (
          <div className="mt-7 flex flex-wrap items-center gap-2.5">
            <Button kind="main" disabled={doing !== null || !m.to} onClick={() => save('approve')}>
              {doing === 'approve' ? 'Approving…' : changed ? 'Save and approve' : 'Approve'}
            </Button>
            <Button disabled={doing !== null || !changed} onClick={() => save('save')}>
              {doing === 'save' ? 'Saving…' : 'Save'}
            </Button>
            <Button disabled={doing !== null} onClick={() => run('test', async () => sendTestToMe({ touchId: m.id, ...text }).then((r) => (r.ok ? r.text : r.problem)))}>
              {doing === 'test' ? 'Sending…' : 'Send test to me'}
            </Button>
          </div>
        ) : (
          (m.status === 'queued' || m.status === 'skipped' || m.status === 'snoozed') && (
            <Button
              className="mt-7"
              disabled={doing !== null}
              onClick={() =>
                run('undo', async () => {
                  const r = await undoMessage({ touchId: m.id })
                  return r.ok ? r.text : r.problem
                })
              }
            >
              {doing === 'undo' ? 'Taking it back…' : 'Take it back'}
            </Button>
          )
        )}
        <p role="status" className="mt-3 min-h-6 font-medium">
          {note}
        </p>
        {canEdit && (
          <p className="flex items-start gap-3 text-muted-foreground">
            <span aria-hidden="true" className="mt-[7px] size-2.5 shrink-0 rounded-full border-2 border-foreground" />
            <span>
              It waits for you. If you approve it now: {m.going} {m.why}
            </span>
          </p>
        )}
      </div>

      {canEdit && (
        <aside aria-label="Tone">
          <h2 className="text-subtitle">Tone</h2>
          <p className="mt-1 text-small text-muted-foreground">{m.step === 0 ? 'A note before the due date is always friendly.' : 'Pick another and it’s written again.'}</p>
          <ul className="mt-4 grid gap-1.5">
            {TONES.filter((t) => m.step > 0 || t === 'friendly').map((t) => (
              <li key={t}>
                <button type="button" aria-pressed={m.tone === t} disabled={doing !== null} onClick={() => t !== m.tone && pick(t)} className={cn('w-full rounded-field px-4 py-2.5 text-left transition-colors', m.tone === t ? (t === 'final' ? 'bg-final-wash' : 'bg-accent') : 'hover:bg-secondary')}>
                  <span className={cn('block text-[1.125rem]', TONE_WEIGHT[t], t === 'final' && m.tone === t && 'text-final')}>{TONE_NAMES[t]}</span>
                  <span className="block text-small text-muted-foreground">{TONE_LINES[t]}</span>
                </button>
              </li>
            ))}
          </ul>
          <Button className="mt-4" disabled={doing !== null} onClick={() => pick(m.tone)}>
            {doing === 'write' ? 'Writing it again…' : 'Write it again'}
          </Button>
          {learns && <p className="mt-5 text-small text-muted-foreground">When you change a draft, we keep the before and after, so the next ones sound more like you.</p>}
        </aside>
      )}

      <Dialog open={replace !== null} title="Replace what you wrote?" onClose={() => setReplace(null)}>
        <p>Writing it again starts from a new draft. Your own changes to this message will be gone.</p>
        <div className="mt-6 flex flex-wrap gap-2.5">
          <Button kind="ink" onClick={() => replace && write(replace)}>
            Replace my changes
          </Button>
          <Button onClick={() => setReplace(null)}>Keep them</Button>
        </div>
      </Dialog>
    </div>
  )
}

/** Looks like the letter itself, and grows with what you type. */
function Grow({ label, value, onChange, readOnly, max, className, ref }: { label: string; value: string; onChange: (value: string) => void; readOnly: boolean; max: number; className?: string; ref?: React.Ref<HTMLTextAreaElement> }) {
  return (
    <div className={cn('-mx-2 grid', className)}>
      <span aria-hidden="true" className="invisible col-start-1 row-start-1 whitespace-pre-wrap break-words px-2 py-1">{`${value} `}</span>
      <textarea ref={ref} aria-label={label} value={value} readOnly={readOnly} maxLength={max} rows={1} onChange={(e) => onChange(e.target.value)} className={cn('col-start-1 row-start-1 resize-none overflow-hidden rounded-paper bg-transparent px-2 py-1 [font:inherit] [letter-spacing:inherit]', !readOnly && 'hover:bg-background/60 focus:bg-background/60')} />
    </div>
  )
}
