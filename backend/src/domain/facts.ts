import { plural } from '@folyu/shared/dates'

/**
 * The facts a draft was written with. They are kept beside the text, because they go stale:
 * days pass, clients pay part, and a pay-by date moves if the draft waits into another week.
 */
export type Facts = {
  /** As written in the text: "$6,800" */
  amount: string
  daysLate: number
  /** "Friday, January 29", or null when the message names no day */
  payBy: string | null
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Swaps stale facts in a text for current ones, and leaves every other word alone. */
export function refreshFacts(text: string, before: Facts, now: Facts): string {
  let out = text
  if (before.amount !== now.amount) {
    // "$6,800" must not match inside "$6,800.50" or "$16,800"
    out = out.replace(new RegExp(`(?<![\\d.,])${escape(before.amount)}(?![\\d]|[.,]\\d)`, 'g'), () => now.amount)
  }
  if (before.daysLate !== now.daysLate) {
    const days = (n: number) => plural(Math.abs(n), 'day')
    out = out.replace(new RegExp(`(?<![\\d.,])${escape(days(before.daysLate))}\\b`, 'g'), () => days(now.daysLate))
  }
  if (before.payBy && now.payBy && before.payBy !== now.payBy) {
    out = out.replaceAll(before.payBy, now.payBy)
    const short = (s: string) => s.split(', ')[1] ?? s
    out = out.replace(new RegExp(`${escape(short(before.payBy))}\\b`, 'g'), () => short(now.payBy!))
  }
  return out
}

export const sameFacts = (a: Facts, b: Facts) => a.amount === b.amount && a.daysLate === b.daysLate && a.payBy === b.payBy
