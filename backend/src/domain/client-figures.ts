import { addDays, daysBetween, inWords, nextDayOfMonth, type Day } from '@folyu/shared/dates'
import type { Tier } from '@folyu/shared/types'

export type PaidInvoice = {
  dueDate: Day | null
  paidOn: Day
  /** Real messages about it that went out after the due date and before the payment. */
  overdueMessages: number
  /** Paid before Folyu was connected, so no nudge could have gone. */
  beforeFolyu: boolean
}
export type Figures = {
  usualDaysLate: number | null
  usualPayDay: number | null
  paidCount: number
  goodPayments: number
  goodOnTime: number
  goodAfterNudge: number
}

export function median(numbers: number[]): number | null {
  if (!numbers.length) return null
  const s = [...numbers].sort((a, b) => a - b)
  const mid = s.length >> 1
  return s.length % 2 ? s[mid]! : Math.round((s[mid - 1]! + s[mid]!) / 2)
}

const RING = 31
/** The day of the month a client pays on, if four in five payments fall inside five days. Handles month-end. */
export function usualPayDay(daysOfMonth: number[]): number | null {
  if (daysOfMonth.length < 3) return null
  let best: number[] = []
  let from = 0
  for (const start of new Set(daysOfMonth)) {
    const inside = daysOfMonth.map((d) => (d - start + RING) % RING).filter((offset) => offset <= 4)
    if (inside.length > best.length) [best, from] = [inside, start]
  }
  if (best.length / daysOfMonth.length < 0.8) return null
  return ((from + median(best)! - 1) % RING) + 1
}

/** How a client usually pays. PRD §12, notes on `usual_days_late`, `usual_pay_day` and `good_payments`. */
export function clientFigures(paid: PaidInvoice[], firstNudgeDays: number): Figures {
  const dated = paid.filter((p): p is PaidInvoice & { dueDate: Day } => p.dueDate !== null)
  const lateness = dated.map((p) => daysBetween(p.dueDate, p.paidOn))
  let goodOnTime = 0
  let goodAfterNudge = 0
  let close = 0
  dated.forEach((p, i) => {
    if (lateness[i]! <= 0) goodOnTime++
    else if (p.beforeFolyu) close += lateness[i]! <= firstNudgeDays ? 1 : 0
    else if (p.overdueMessages === 1) goodAfterNudge++
  })
  return {
    usualDaysLate: median(lateness),
    usualPayDay: usualPayDay(paid.map((p) => Number(p.paidOn.slice(8)))),
    paidCount: paid.length,
    goodPayments: goodOnTime + goodAfterNudge + close,
    goodOnTime,
    goodAfterNudge,
  }
}

/** A client who is this much later than usual has broken the habit, so we stop guessing. */
const STILL_LIKELY_DAYS = 31

/**
 * The day an open invoice is likely to be paid, if this client does what they usually do. Null when we can't tell.
 * First the day they're usually late by. Once that has gone by, the next of the day of the month they pay on.
 */
export function likelyPayDay(dueDate: Day | null, c: { paidCount: number; usualDaysLate: number | null; usualPayDay: number | null }, today: Day): Day | null {
  if (!dueDate || c.paidCount < 3 || c.usualDaysLate === null) return null
  const usual = addDays(dueDate, c.usualDaysLate)
  if (usual >= today) return usual
  if (!c.usualPayDay || daysBetween(usual, today) > STILL_LIKELY_DAYS) return null
  return nextDayOfMonth(c.usualPayDay, today)
}

export const GOOD_FOR_AUTO = 4

/** "Acme has paid after the first nudge four times. Move them to Auto?" Null when it isn't true yet. */
export function autoSuggestion(c: { name: string; tier: Tier; goodPayments: number; goodOnTime: number; goodAfterNudge: number }): string | null {
  if (c.tier !== 'standard' || c.goodPayments < GOOD_FOR_AUTO) return null
  const how =
    c.goodOnTime === c.goodPayments ? 'on time' : c.goodAfterNudge === c.goodPayments ? 'after the first nudge' : 'on time or soon after'
  return `${c.name} has paid ${how} ${inWords(c.goodPayments)} times. Move them to Auto?`
}

/** The line on a card. Needs three past payments, or it would be a guess. */
export function usuallyPays(c: { paidCount: number; usualPayDay: number | null; usualDaysLate: number | null }, ordinal: (n: number) => string): string | null {
  if (c.paidCount < 3) return null
  if (c.usualPayDay) return `Usually pays around the ${ordinal(c.usualPayDay)}`
  if (c.usualDaysLate === null) return null
  if (c.usualDaysLate <= 0) return 'Usually pays on time'
  return `Usually pays ${c.usualDaysLate} ${c.usualDaysLate === 1 ? 'day' : 'days'} late`
}
