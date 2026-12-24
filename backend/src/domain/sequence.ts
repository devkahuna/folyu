import { promiseCheckDay } from './business-time'
import { addDays, daysBetween, laterOf, type Day } from '@folyu/shared/dates'
import { GAP_DAYS, LAST_STEP, softer, type InvoiceStatus, type MessageKind, type SequenceStep, type Tone } from '@folyu/shared/types'

/** Where an invoice stands, as far as the sequence is concerned. */
export type InvoicePosition = {
  status: InvoiceStatus
  dueDate: Day | null
  lateAtConnect: boolean
  /** The next step to send. 0 to 4, or 5 when the sequence is over. */
  currentStep: number
  /** The day the last overdue message went out or was skipped. */
  lastOverdueOn: Day | null
  lastTone: Tone | null
  /** Set when a promised date passed and the invoice is still open. */
  missedPromise: Day | null
}

export type NextMessage = {
  step: number
  tone: Tone
  kind: MessageKind
  /** The day it belongs in the inbox. */
  date: Day
  /** The first day it may reach the client. Later than `date` only after a missed promise. */
  earliest: Day
}

const stepOf = (sequence: readonly SequenceStep[], step: number) => {
  const found = sequence.find((s) => s.step === step)
  if (!found) throw new Error(`The sequence has no step ${step}`)
  return found
}

export const daysLate = (dueDate: Day, today: Day) => daysBetween(dueDate, today)

/**
 * The next message about an invoice, or null when there is none. PRD §9.
 * - One step at a time, each on its own day or 7 days after the last overdue message, whichever is later.
 * - An invoice that was already late on day one starts with a Friendly or a Standard message, never firmer.
 * - After a missed promise the last step is repeated, no firmer than before, so nobody jumps a step.
 */
export function nextMessage(
  invoice: InvoicePosition,
  customer: { courtesyOn: boolean },
  sequence: readonly SequenceStep[],
  today: Day,
): NextMessage | null {
  if (invoice.status !== 'open' || !invoice.dueDate) return null
  const due = invoice.dueDate
  const late = daysLate(due, today)
  const gapOver = invoice.lastOverdueOn ? addDays(invoice.lastOverdueOn, GAP_DAYS) : null

  if (invoice.missedPromise) {
    const step = Math.min(LAST_STEP, Math.max(1, invoice.currentStep - 1))
    const date = promiseCheckDay(invoice.missedPromise)
    return {
      step,
      tone: softer(stepOf(sequence, step).tone, invoice.lastTone ?? 'friendly'),
      kind: 'after_promise',
      date,
      earliest: laterOf(date, gapOver),
    }
  }

  let step = invoice.currentStep
  if (step === 0) {
    const courtesy = stepOf(sequence, 0)
    if (customer.courtesyOn && late < 0) {
      const date = addDays(due, courtesy.offsetDays)
      return { step: 0, tone: courtesy.tone, kind: 'sequence', date, earliest: date }
    }
    step = 1
  }
  if (step > LAST_STEP) return null

  const nothingSentYet = invoice.lastOverdueOn === null
  if (invoice.lateAtConnect && nothingSentYet && step === 1) {
    step = late < stepOf(sequence, 2).offsetDays ? 1 : 2
  }

  const { offsetDays, tone } = stepOf(sequence, step)
  const date = laterOf(addDays(due, offsetDays), gapOver)
  return { step, tone, kind: 'sequence', date, earliest: date }
}

/** Where the invoice stands once a message has gone out, or the owner has dealt with it another way. */
export function afterMessage(
  invoice: InvoicePosition,
  message: { step: number; tone: Tone },
  on: Day,
  how: 'sent' | 'skipped' = 'sent',
): Pick<InvoicePosition, 'currentStep' | 'lastOverdueOn' | 'lastTone' | 'missedPromise'> {
  return {
    currentStep: Math.max(invoice.currentStep, message.step + 1),
    lastOverdueOn: message.step === 0 ? invoice.lastOverdueOn : on,
    lastTone: how === 'sent' ? message.tone : invoice.lastTone,
    missedPromise: null,
  }
}

/** Sequence days the owner typed in. Each step has to come after the one before. */
export function sequenceProblem(offsets: number[]): string | null {
  const [before, ...after] = offsets
  if (offsets.some((n) => !Number.isInteger(n))) return 'Use whole days.'
  if (before === undefined || before >= 0 || before < -30) return 'The reminder before the due date has to be 1 to 30 days before.'
  if ((after[0] ?? 0) < 1) return 'The first nudge has to come at least 1 day after the due date.'
  for (let i = 1; i < after.length; i++) {
    if (after[i]! - after[i - 1]! < GAP_DAYS) return `Leave at least ${GAP_DAYS} days between messages.`
  }
  if (after.some((n) => n > 180)) return 'Keep the last message within 180 days.'
  return null
}
