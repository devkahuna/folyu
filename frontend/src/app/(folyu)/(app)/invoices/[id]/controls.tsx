'use client'

import { useState, useTransition } from 'react'
import { TONE_NAMES, type Tone } from '@folyu/shared/types'
import { chooseNextStep, notePromise, type Answered } from '@/app/(folyu)/(app)/actions'

/** Two things an owner may know better than we do: when the money is coming, and where to carry on. */
export function InvoiceControls({ id, step, steps, today }: { id: string; step: number; steps: { step: number; tone: Tone; offset: number }[]; today: string }) {
  const [busy, start] = useTransition()
  const [note, setNote] = useState('')
  const run = (work: () => Promise<Answered>) =>
    start(async () => {
      const result = await work()
      setNote(result.ok ? result.text : result.problem)
    })
  return (
    <div className="mt-7 border-t border-border pt-6">
      <div className="grid gap-x-10 gap-y-5 md:grid-cols-2">
        <form
          className="flex flex-wrap items-end gap-2.5"
          onSubmit={(e) => {
            e.preventDefault()
            const date = String(new FormData(e.currentTarget).get('date'))
            run(() => notePromise({ invoiceId: id, date }))
          }}
        >
          <label className="field min-w-[9.5rem] flex-1">
            <span className="label">They told you when it’s coming</span>
            <input type="date" name="date" className="input" min={today} required />
          </label>
          <button type="submit" className="btn min-h-[48px]" disabled={busy}>
            Pause until then
          </button>
        </form>
        <form
          className="flex flex-wrap items-end gap-2.5"
          onSubmit={(e) => {
            e.preventDefault()
            const chosen = Number(new FormData(e.currentTarget).get('step'))
            run(() => chooseNextStep({ invoiceId: id, step: chosen }))
          }}
        >
          <label className="field min-w-[13rem] flex-1">
            <span className="label">Carry on from</span>
            <select name="step" className="input" defaultValue={step} key={step}>
              {steps.map((s) => (
                <option key={s.step} value={s.step}>
                  {TONE_NAMES[s.tone]}, {s.offset} days after
                </option>
              ))}
              <option value={5}>No more messages</option>
            </select>
          </label>
          <button type="submit" className="btn min-h-[48px]" disabled={busy}>
            Set
          </button>
        </form>
      </div>
      <p role="status" className="mt-3 min-h-6 font-medium">
        {note}
      </p>
    </div>
  )
}
