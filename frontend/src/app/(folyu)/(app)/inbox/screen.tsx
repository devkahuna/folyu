'use client'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react'
import { Button, CallLink } from '@/components/ui/button'
import { Say } from '@/components/ui/say'
import type { Answer, Card, Group, Inbox } from '@folyu/backend/use-cases/inbox'
import { approveAllFriendly, approveMessage, notNow, skipMessage, snoozeMessage, turnTheDial, undoMessage, type Answered } from '../actions'
import { AnswerCard, SettledAnswer } from './answer-card'
import { MessageCard, type Pressed } from './card'
import { Folded } from './folded'

type Row = { id: string; customerId: string; name: string; amount: string; suggestion: string | null; card: Card | null }

/** Rows stay where they were while you work through them, so the list never jumps under your hands. */
export function InboxScreen({ inbox, newHere, learns, toCheck, connected }: { inbox: Inbox; newHere: boolean; learns: boolean; toCheck: { reminders: boolean; uncollectible: boolean }; connected: boolean }) {
  const live = useMemo(() => inbox.groups.flatMap((g: Group) => g.cards.map((card) => ({ id: card.id, customerId: g.customerId, name: g.name, amount: card.invoice.amount, suggestion: g.suggestion, card }))), [inbox.groups])
  const [pinned, setPinned] = useState<Row[]>([])
  const [cleared, setCleared] = useState<Record<string, { text: string; kind: 'approved' | 'skipped' | 'snoozed' }>>({})
  // undefined means "the first one", also when messages arrive on a page that was empty. null means the owner closed it.
  const [chosen, setOpen] = useState<string | null | undefined>(undefined)
  const [trouble, setTrouble] = useState<{ id: string; text: string } | null>(null)
  const [dealt, setDealt] = useState<{ answer: Answer; at: number; text: string }[]>([])
  const [working, setWorking] = useState<{ id: string; what: Pressed } | null>(null)
  const [menu, setMenu] = useState<string | null>(null)
  const [said, setSaid] = useState('')
  const [bulk, setBulk] = useState('')
  const [, start] = useTransition()
  useInboxTime()

  const way = useMemo(() => new Map(inbox.onTheirWay.map((o) => [o.id, o])), [inbox.onTheirWay])
  const gone = useMemo(() => new Map(inbox.gone.map((g) => [g.id, g.text])), [inbox.gone])
  const rows = useMemo(() => {
    const now = new Map(live.map((r) => [r.id, r]))
    const kept = pinned.map((r) => now.get(r.id) ?? { ...r, card: null })
    const known = new Set(pinned.map((r) => r.id))
    const all = [...kept]
    for (const r of live) {
      if (known.has(r.id)) continue
      const beside = all.findLastIndex((x) => x.customerId === r.customerId)
      all.splice(beside < 0 ? all.length : beside + 1, 0, r)
    }
    return all.filter((r) => r.card || cleared[r.id] || way.has(r.id) || gone.has(r.id))
  }, [live, pinned, cleared, way, gone])

  const open = chosen === undefined ? (rows.find((r) => r.card)?.id ?? null) : chosen
  const openRow = rows.find((r) => r.id === open && r.card) ?? null
  const focusRow = (id: string) => requestAnimationFrame(() => document.getElementById(`row-${id}`)?.focus({ preventScroll: false }))

  const nextAfter = useCallback(
    (id: string) => {
      const at = rows.findIndex((r) => r.id === id)
      const rest = [...rows.slice(at + 1), ...rows.slice(0, Math.max(at, 0))]
      return rest.find((r) => r.card && r.id !== id)?.id ?? null
    },
    [rows],
  )

  /** One decision: do it, fold the row to a line, and open the next one. */
  const decide = useCallback(
    (row: Row, what: Pressed, work: () => Promise<Answered>, kind: 'approved' | 'skipped' | 'snoozed') => {
      if (working) return
      setPinned(rows)
      setTrouble(null)
      setMenu(null)
      setWorking({ id: row.id, what })
      start(async () => {
        const result = await work().catch((): Answered => ({ ok: false, problem: 'That didn’t get through. Check your connection and try again.' }))
        setWorking(null)
        if (!result.ok) {
          setTrouble({ id: row.id, text: result.problem })
          setSaid(result.problem)
          return
        }
        setCleared((c) => ({ ...c, [row.id]: { text: result.text, kind } }))
        const next = nextAfter(row.id)
        setOpen(next ?? undefined)
        setSaid(`${row.name}: ${result.text}`)
        if (next) focusRow(next)
      })
    },
    [nextAfter, rows, working],
  )
  const press = useCallback(
    (row: Row, what: Pressed, choice?: string) => {
      const c = row.card
      if (!c) return
      if (what === 'approve') decide(row, what, () => approveMessage({ touchId: c.id, version: c.version }), 'approved')
      if (what === 'skip') decide(row, what, () => skipMessage({ touchId: c.id, version: c.version }), 'skipped')
      if (what === 'snooze') {
        if (choice) decide(row, what, () => snoozeMessage({ touchId: c.id, version: c.version, choice }), 'snoozed')
        else setMenu((m) => (m === row.id ? null : row.id))
      }
    },
    [decide],
  )
  const takeBack = (id: string) => {
    setPinned(rows)
    start(async () => {
      const result = await undoMessage({ touchId: id })
      if (!result.ok) return setSaid(result.problem)
      setCleared(({ [id]: _, ...rest }) => rest)
      setOpen(id)
      setSaid('Back with you.')
      focusRow(id)
    })
  }

  // A, E, S, K and the arrows, unless you're typing or a button elsewhere has the focus
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]')) return
      const target = e.target as HTMLElement
      if (target.matches('input, textarea, select, [contenteditable=true]')) return
      const key = e.key.toLowerCase()
      if (key === 'escape' && menu) return setMenu(null)
      if (key === 'arrowdown' || key === 'arrowup') {
        const list = rows.filter((r) => r.card)
        const at = list.findIndex((r) => r.id === open)
        const to = list[key === 'arrowdown' ? Math.min(at + 1, list.length - 1) : Math.max(at - 1, 0)]
        if (!to) return
        e.preventDefault()
        setOpen(to.id)
        return focusRow(to.id)
      }
      if (!openRow) return
      if (key === 'e') return document.getElementById(`edit-${openRow.id}`)?.click()
      const what = ({ a: 'approve', s: 'snooze', k: 'skip' } as const)[key as 'a' | 's' | 'k']
      if (what) {
        e.preventDefault()
        press(openRow, what)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [menu, open, openRow, press, rows])

  const others = inbox.onTheirWay.filter((o) => !rows.some((r) => r.id === o.id))
  const answers = inbox.answers.length
  // An answer you've dealt with stays where it was, as one line, until you leave the page
  const shownAnswers: { answer: Answer; text?: string }[] = inbox.answers.filter((a) => !dealt.some((d) => d.answer.id === a.id)).map((answer) => ({ answer }))
  for (const d of dealt) shownAnswers.splice(d.at, 0, d)
  const title = inbox.left ? `${inbox.left} ${inbox.left === 1 ? 'invoice needs' : 'invoices need'} you this week` : answers ? `${answers} ${answers === 1 ? 'client has' : 'clients have'} answered` : 'All clear'

  return (
    <>
      <Say>{said}</Say>
      <header className="flex flex-wrap items-end justify-between gap-x-12 gap-y-6">
        <div>
          <h1 className="text-title" tabIndex={-1}>
            {title}
          </h1>
          <p className="mt-1.5 text-muted-foreground">
            {inbox.todayText}
            {inbox.done > 0 && `. ${inbox.done} of ${inbox.done + inbox.left} done`}
          </p>
        </div>
        <dl className="flex gap-9">
          <Sum label="came in this month" amount={inbox.month.recovered} />
          <Sum label="promised this week" amount={inbox.month.promised} />
        </dl>
      </header>

      {newHere && inbox.openInvoices > 0 && (
        <div className="mt-6 grid max-w-[46rem] gap-2">
          <p>
            We found {inbox.openInvoices} open {inbox.openInvoices === 1 ? 'invoice' : 'invoices'}
            {inbox.overdue.count > 0 && (
              <>
                , and <b className="font-semibold">{inbox.overdue.amount}</b> is overdue
              </>
            )}
            . Nothing has been sent.
          </p>
          {inbox.left > 0 && (
            <p className="text-muted-foreground">
              Before you go live, approve one and read it in your own inbox.
              {learns && (
                <>
                  {' '}
                  You can also{' '}
                  <Link className="link" href="/settings#voice">
                    paste a few past emails
                  </Link>
                  , so drafts sound more like you.
                </>
              )}
            </p>
          )}
        </div>
      )}

      {shownAnswers.length > 0 && (
        <section aria-labelledby="answers" className="mt-10">
          <h2 id="answers" className="text-subtitle">
            Answers
          </h2>
          <ul className="mt-3.5 grid gap-2.5">
            {shownAnswers.map(({ answer: a, text }) =>
              text ? (
                <SettledAnswer key={a.id} who={a.who} text={text} />
              ) : (
                <AnswerCard
                  key={a.id}
                  answer={a}
                  today={inbox.today}
                  onSettled={(said) => {
                    setDealt((d) => [...d, { answer: a, at: shownAnswers.findIndex((x) => x.answer.id === a.id), text: said }])
                    setSaid(`${a.who}: ${said}`)
                  }}
                />
              ),
            )}
          </ul>
        </section>
      )}

      {rows.length > 0 && (
        <section aria-labelledby="queue" className="mt-10">
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
            <div className="flex items-baseline gap-4">
              <h2 id="queue" className="text-subtitle">
                Ready for you
              </h2>
              <Why />
            </div>
            {inbox.friendly > 1 && (
              <Button
                disabled={bulk === '…'}
                onClick={() => {
                  setPinned(rows)
                  setBulk('…')
                  start(async () => {
                    const { text } = await approveAllFriendly()
                    setBulk(text)
                    setSaid(text)
                  })
                }}
              >
                {bulk === '…' ? 'Approving…' : `Approve all ${inbox.friendly} friendly nudges`}
              </Button>
            )}
          </div>
          {bulk && bulk !== '…' && <p className="mt-2 text-muted-foreground">{bulk}</p>}
          <ul className="mt-3.5 grid gap-2.5">
            {rows.map((r, n) => {
              const first = rows[n - 1]?.customerId !== r.customerId
              const count = rows.filter((x) => x.customerId === r.customerId).length
              return (
                <li key={r.id} className="grid min-w-0 gap-2.5">
                  {first && r.suggestion && r.card && <Suggestion row={r} />}
                  {r.card ? (
                    <MessageCard
                      card={r.card}
                      open={open === r.id}
                      more={first && count > 1 ? count : 0}
                      onToggle={() => {
                        setMenu(null)
                        setOpen(open === r.id ? null : r.id)
                      }}
                      onPress={(what, choice) => press(r, what, choice)}
                      onTurn={() => setPinned(rows)}
                      snoozing={menu === r.id}
                      working={working?.id === r.id ? working.what : null}
                      problem={trouble?.id === r.id ? trouble.text : ''}
                    />
                  ) : (
                    <Folded id={r.id} name={r.name} amount={r.amount} text={way.get(r.id)?.going ?? gone.get(r.id) ?? cleared[r.id]?.text ?? ''} canUndo={!gone.has(r.id) && !way.get(r.id)?.leaving} skipped={cleared[r.id]?.kind === 'skipped'} onUndo={() => takeBack(r.id)} />
                  )}
                </li>
              )
            })}
          </ul>
          <p className="mt-4 text-small text-muted-foreground max-sm:hidden [@media(hover:none)]:hidden">Keys: A approves, E edits, S snoozes, K skips, and the up and down arrows move between messages.</p>
        </section>
      )}

      {!inbox.left && !rows.length && !shownAnswers.length && (
        <section className="sheet arrive mt-10 p-7 sm:p-9">
          {connected ? (
            <>
              <h2 className="text-subtitle">Nothing needs a nudge</h2>
              <p className="mt-2 max-w-[40rem] text-muted-foreground">
                <span className="font-semibold text-foreground">{inbox.month.recovered}</span> collected this month. {inbox.openInvoices > 0 ? `We’re watching ${inbox.openInvoices} open ${inbox.openInvoices === 1 ? 'invoice' : 'invoices'}, and the next message will show up here when it’s due.` : 'There are no open invoices in Stripe right now. When you send one, we’ll keep an eye on it.'}
              </p>
            </>
          ) : (
            <>
              <h2 className="text-subtitle">Folyu can’t see your invoices yet</h2>
              <p className="mb-5 mt-2 max-w-[40rem] text-muted-foreground">Connect Stripe with a read-only key, and every late invoice shows up here with a message ready to read.</p>
              <CallLink href="/setup">Connect Stripe</CallLink>
            </>
          )}
        </section>
      )}

      {others.length > 0 && (
        <section aria-labelledby="way" className="mt-12">
          <h2 id="way" className="text-subtitle">
            On their way
          </h2>
          <ul className="sheet mt-3.5 divide-y divide-border">
            {others.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center gap-x-5 gap-y-1 px-5 py-3.5">
                <p className="min-w-0 flex-1 basis-[18rem]">
                  <span className="font-semibold">{o.client}</span>, {o.invoice}, <span className="num">{o.amount}</span>
                  <span className="block text-small text-muted-foreground">
                    {o.going} {o.by === 'dial' ? 'It goes out on its own.' : 'You approved it.'}
                  </span>
                </p>
                {!o.leaving && (
                  <button type="button" className="link tap" onClick={() => takeBack(o.id)} aria-label={`Undo, ${o.client}`}>
                    Undo
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {(toCheck.reminders || toCheck.uncollectible || inbox.otherCurrency > 0) && (
        <aside className="mt-12 grid max-w-[46rem] gap-2 text-small text-muted-foreground">
          {toCheck.reminders && (
            <p>
              Stripe may still be sending its own reminders, so your clients could hear from both of us.{' '}
              <Link className="link" href="/settings#stripe">
                Turn them off
              </Link>
            </p>
          )}
          {toCheck.uncollectible && (
            <p>
              Stripe may be marking late invoices uncollectible. That closes them, and we stop writing about them.{' '}
              <Link className="link" href="/settings#stripe">
                Check the setting
              </Link>
            </p>
          )}
          {inbox.otherCurrency > 0 && <p>{inbox.otherCurrency === 1 ? 'One open invoice is in another currency. We don’t write about it yet, but you’ll find it' : `${inbox.otherCurrency} open invoices are in another currency. We don’t write about them yet, but you’ll find them`} on the client’s page.</p>}
        </aside>
      )}
    </>
  )
}

const Sum = ({ label, amount }: { label: string; amount: string }) => (
  <div className="flex flex-col-reverse">
    <dt className="text-small text-muted-foreground">{label}</dt>
    <dd className="num text-[1.5rem] font-[540] leading-tight tracking-[-.015em]">{amount}</dd>
  </div>
)

const Why = () => (
  <details className="relative text-small">
    <summary className="link-quiet cursor-pointer list-none text-muted-foreground [&::-webkit-details-marker]:hidden">Why this order?</summary>
    <div className="cast absolute left-0 top-[calc(100%+8px)] z-20 w-[min(300px,78vw)]" style={{ '--len': 14 } as React.CSSProperties}>
      <p className="sheet sheet-open p-4">The most pressing first: what’s owed, times how late it is for that client. Someone who always pays three weeks late moves down the list, because that’s normal for them.</p>
    </div>
  </details>
)

function Suggestion({ row }: { row: Row }) {
  const [busy, start] = useTransition()
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-1 rounded-sheet bg-accent px-5 py-3">
      <p className="min-w-0 flex-1 basis-[20rem]">{row.suggestion}</p>
      <button type="button" className="link tap" disabled={busy} onClick={() => start(async () => void (await turnTheDial({ customerId: row.customerId, tier: 'auto', suggested: true })))}>
        Move to Auto
      </button>
      <button type="button" className="link tap" disabled={busy} onClick={() => start(() => notNow({ customerId: row.customerId }))}>
        Not now
      </button>
    </div>
  )
}

/** Counts the minutes this screen was really in view, and passes them on when you leave. */
function useInboxTime() {
  const seen = useRef({ since: 0, ms: 0 })
  useEffect(() => {
    const s = seen.current
    const begin = () => {
      s.since = Date.now()
    }
    const end = () => {
      if (s.since) s.ms += Date.now() - s.since
      s.since = 0
      const minutes = s.ms / 60_000
      if (minutes >= 0.1) {
        navigator.sendBeacon('/api/inbox-time', String(minutes))
        s.ms = 0
      }
    }
    const change = () => (document.visibilityState === 'visible' ? begin() : end())
    if (document.visibilityState === 'visible') begin()
    document.addEventListener('visibilitychange', change)
    return () => {
      document.removeEventListener('visibilitychange', change)
      end()
    }
  }, [])
}
