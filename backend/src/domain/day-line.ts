import { nextBusinessDay } from './business-time'
import { addDays, daysBetween, laterOf, type Day } from '@folyu/shared/dates'
import { nextMessage, type InvoicePosition } from './sequence'
import { GAP_DAYS, type SequenceStep, type Tone } from '@folyu/shared/types'

/** Where an invoice is on its way from the due date to the last message (docs/design.md §6). */
export type Stop = {
  step: number
  tone: Tone
  /** Days from the due date, as the workspace set them. */
  offset: number
  state: 'sent' | 'skipped' | 'current' | 'ahead' | 'passed'
  /** The day it went out, or the day it's planned for. Null for a step nobody took. */
  day: Day | null
}
export type DayLine = {
  dueDate: Day
  stops: Stop[]
  /** Today's place along the line, 0 at the due date and 1 at the last stop. */
  sun: number
}

type Done = { step: number; how: 'sent' | 'skipped'; on: Day }

export function dayLine(invoice: InvoicePosition, customer: { courtesyOn: boolean }, sequence: readonly SequenceStep[], done: Done[], today: Day): DayLine | null {
  if (!invoice.dueDate) return null
  const due = invoice.dueDate
  const next = nextMessage(invoice, customer, sequence, today)
  // The last thing that happened at a step wins: a message repeated after a promise, or one sent after a skip
  const doneAt = new Map(done.map((d) => [d.step, d]))
  let planned: Day | null = null

  const stops = sequence
    .filter((s) => s.step > 0)
    .map((s): Stop => {
      const base = { step: s.step, tone: s.tone, offset: s.offsetDays }
      if (next && next.step === s.step) {
        planned = nextBusinessDay(laterOf(next.earliest, today))
        return { ...base, tone: next.tone, state: 'current', day: planned }
      }
      const past = doneAt.get(s.step)
      if (past) return { ...base, state: past.how, day: past.on }
      if (!next || s.step < next.step) return { ...base, state: 'passed', day: null }
      // Nothing goes out at weekends or on holidays, so no day here is one
      planned = nextBusinessDay(laterOf(addDays(due, s.offsetDays), planned && addDays(planned, GAP_DAYS)))
      return { ...base, state: 'ahead', day: planned }
    })
  return { dueDate: due, stops, sun: placeOf(daysBetween(due, today), stops.map((s) => s.offset)) }
}

/** The stops sit at equal distances, so a day between two of them is measured between those two. */
export function placeOf(late: number, offsets: number[]): number {
  if (late <= 0 || !offsets.length) return 0
  const marks = [0, ...offsets]
  const i = marks.findIndex((m) => m >= late)
  if (i < 0) return 1
  const [a, b] = [marks[i - 1]!, marks[i]!]
  return (i - 1 + (late - a) / (b - a)) / offsets.length
}
