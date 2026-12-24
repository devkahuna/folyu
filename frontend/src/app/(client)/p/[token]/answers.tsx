'use client'

import { useActionState, type ReactNode } from 'react'
import type { ClientPage } from '@folyu/backend/use-cases/client-page'
import type { Unsaved } from './actions'

type Send = (state: Unsaved | null, form: FormData) => Promise<Unsaved | null>
type Props = Pick<ClientPage, 'company' | 'suggestions' | 'firstDay' | 'lastDay'> & {
  /** Already tied to this page's token, on the server. Tied here, the page never finishes without scripts: React waits for a new promise on every try. */
  send: Record<'promise' | 'paperwork' | 'problem', Send>
  /** They answered before, so this folds away. */
  again: boolean
}

/** The other three ways to answer. When something is wrong a form stays open with what was typed, with or without scripts. */
export function Answers({ company, suggestions, firstDay, lastDay, send, again }: Props) {
  const [promise, sendPromise, savingPromise] = useActionState(send.promise, null)
  const [paperwork, sendPaperwork, savingPaperwork] = useActionState(send.paperwork, null)
  const [problem, sendProblem, savingProblem] = useActionState(send.problem, null)
  const ways = (
    <>
      <Way title="Pick a date to pay" unsaved={promise} send={sendPromise} saving={savingPromise} button="Save this date">
        <fieldset>
          <legend>When will you pay it?</legend>
          <div className="days">
            {suggestions.map((s, n) => (
              <label key={s.day} className="day">
                <input type="radio" name="day" value={s.day} defaultChecked={promise ? promise.day === s.day : n === 0} required />
                <span>{s.label}</span>
              </label>
            ))}
            <label className="day">
              <input type="radio" name="day" id="another" value="another" defaultChecked={promise ? promise.day === 'another' : suggestions.length === 0} />
              <span>Another day</span>
            </label>
            <input className="other" type="date" name="other" aria-label="The day you’ll pay" min={firstDay} max={lastDay} defaultValue={promise?.other} />
          </div>
        </fieldset>
        <label>
          <span>Anything they should know? (optional)</span>
          <textarea name="note" maxLength={2000} defaultValue={promise?.note} />
        </label>
      </Way>
      <Way title="Send me the PO or paperwork" unsaved={paperwork} send={sendPaperwork} saving={savingPaperwork} button="Ask for it">
        <label>
          <span>What do you need? (optional)</span>
          <textarea name="note" maxLength={2000} defaultValue={paperwork?.note} placeholder="For example, a W-9, or the invoice with our PO number on it." />
        </label>
      </Way>
      <Way title="There’s a problem with this invoice" unsaved={problem} send={sendProblem} saving={savingProblem} button={`Tell ${company}`}>
        <label>
          <span>What’s wrong?</span>
          <textarea name="note" maxLength={2000} required defaultValue={problem?.note} placeholder="For example, we paid this by bank transfer on Tuesday." />
        </label>
      </Way>
    </>
  )
  if (!again) return ways
  return (
    <details className="more" open={Boolean(promise ?? paperwork ?? problem)}>
      <summary>Something changed?</summary>
      <div className="choices">{ways}</div>
    </details>
  )
}

function Way({ title, unsaved, send, saving, button, children }: { title: string; unsaved: Unsaved | null; send: (form: FormData) => void; saving: boolean; button: string; children: ReactNode }) {
  return (
    <details className="choice" open={unsaved !== null}>
      <summary>{title}</summary>
      <form className="form" action={send}>
        {unsaved && (
          <p className="problem" role="alert">
            {unsaved.problem}
          </p>
        )}
        {children}
        <button className="button" type="submit" disabled={saving}>
          {button}
        </button>
      </form>
    </details>
  )
}
