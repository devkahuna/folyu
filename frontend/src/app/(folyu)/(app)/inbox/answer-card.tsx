'use client'

import Link from 'next/link'
import { useEffect, useRef, useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import type { Decision } from '@folyu/backend/use-cases/answers'
import type { Answer } from '@folyu/backend/use-cases/inbox'
import { answerClient } from '../actions'

const STEPS = [
  { step: 1, name: 'the first nudge' },
  { step: 2, name: 'the follow-up' },
  { step: 3, name: 'the firm message' },
  { step: 4, name: 'the final message' },
  { step: 5, name: 'nothing, no more messages' },
]

/** A client answered: a sentence, their own words, and what you can do about it. */
export function AnswerCard({ answer: a, today, onSettled }: { answer: Answer; today: string; onSettled: (text: string) => void }) {
  // A question takes the place of the buttons. Going back returns the focus to the one that asked it
  const [asking, setAsking] = useState<'date' | 'step' | null>(null)
  const [asked, setAsked] = useState<'date' | 'step' | null>(null)
  const ask = (what: 'date' | 'step') => {
    setAsked(what)
    setAsking(what)
  }
  const [busy, start] = useTransition()
  const [problem, setProblem] = useState('')
  const decide = (decision: Decision) =>
    start(async () => {
      const result = await answerClient({ eventId: a.id, decision })
      if (result.ok) onSettled(result.text)
      else setProblem(result.problem)
    })

  return (
    <li className="sheet p-5 sm:px-6">
      <p className="text-[1.1875rem] font-[560] leading-snug tracking-[-.012em]">{a.line}</p>
      {a.note && <blockquote className="letter mt-3 max-w-[42rem] whitespace-pre-line border-l-2 border-foreground pl-4">{a.note}</blockquote>}
      <p className="mt-2 text-muted-foreground">
        {a.detail}{' '}
        <Link className="link-quiet" href={`/invoices/${a.invoiceId}`}>
          See the invoice
        </Link>
      </p>
      {asking === null && (
        <div className="mt-4 flex flex-wrap gap-2">
          {a.type === 'promise' && (
            <>
              <Button kind="main" disabled={busy} onClick={() => decide({ kind: 'looks_right' })}>
                Looks right
              </Button>
              <Button disabled={busy} autoFocus={asked === 'date'} onClick={() => ask('date')}>
                Set another date
              </Button>
              <Button disabled={busy} onClick={() => decide({ kind: 'carry_on' })}>
                Chase now
              </Button>
            </>
          )}
          {(a.type === 'paperwork' || a.type === 'problem') && (
            <Button kind="main" disabled={busy} autoFocus={asked === 'step'} onClick={() => ask('step')}>
              Mark handled
            </Button>
          )}
          {a.type === 'reply' && (
            <>
              <Button kind="main" disabled={busy} onClick={() => decide({ kind: 'carry_on' })}>
                Carry on
              </Button>
              <Button disabled={busy} autoFocus={asked === 'step'} onClick={() => ask('step')}>
                Mark handled
              </Button>
              <Button disabled={busy} autoFocus={asked === 'date'} onClick={() => ask('date')}>
                Set a promise date
              </Button>
            </>
          )}
          {a.type === 'stop' && (
            <Button kind="main" disabled={busy} onClick={() => decide({ kind: 'seen' })}>
              Got it
            </Button>
          )}
        </div>
      )}
      {asking === 'date' && (
        <form
          className="unfold mt-4 flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            decide({ kind: a.type === 'promise' ? 'later' : 'promise', date: String(new FormData(e.currentTarget).get('date')) })
          }}
        >
          <label className="field">
            <span className="label">When will it be paid?</span>
            <input type="date" name="date" required min={today} defaultValue={a.promisedDate ?? ''} className="input w-auto" autoFocus />
          </label>
          <Button type="submit" kind="main" disabled={busy}>
            {busy ? 'Saving…' : 'Pause until then'}
          </Button>
          <Button onClick={() => setAsking(null)}>Back</Button>
        </form>
      )}
      {asking === 'step' && (
        <form
          className="unfold mt-4 flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            decide({ kind: 'handled', step: Number(new FormData(e.currentTarget).get('step')) })
          }}
        >
          <label className="field">
            <span className="label">If it’s still not paid in a week, carry on with</span>
            <select name="step" className="input w-auto" defaultValue={a.nextStep} autoFocus>
              {STEPS.map((s) => (
                <option key={s.step} value={s.step}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <Button type="submit" kind="main" disabled={busy}>
            {busy ? 'Saving…' : 'Handled'}
          </Button>
          <Button onClick={() => setAsking(null)}>Back</Button>
        </form>
      )}
      {problem && <p className="problem">{problem}</p>}
    </li>
  )
}

/** What became of an answer, on one line. It takes the focus, because the button you pressed is gone. */
export function SettledAnswer({ who, text }: { who: string; text: string }) {
  const line = useRef<HTMLLIElement>(null)
  useEffect(() => line.current?.focus({ preventScroll: true }), [])
  return (
    <li ref={line} tabIndex={-1} className="unfold rounded-sheet px-5 py-3.5 shadow-[inset_0_0_0_1px_var(--border)]">
      <span className="font-semibold">{who}</span>
      <span className="block">{text}</span>
    </li>
  )
}
