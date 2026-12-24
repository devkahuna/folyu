import { inWords, ordinalWord } from '@folyu/shared/dates'

/**
 * "Acme paid $6,800, two days after your second message."
 * Always after, never because of: we know what came first, not why they paid.
 */
export function paidLine(p: { client: string; amount: string; messagesBefore: number; daysAfter: number | null; part?: boolean }): string {
  const what = `${p.client} paid ${p.amount}${p.part ? ' of it' : ''}`
  if (!p.messagesBefore || p.daysAfter === null) return `${what}, before any message.`
  const which = `your ${ordinalWord(p.messagesBefore)} message`
  if (p.daysAfter === 0) return `${what}, the same day as ${which}.`
  return `${what}, ${inWords(p.daysAfter)} ${p.daysAfter === 1 ? 'day' : 'days'} after ${which}.`
}
