import { and, asc, eq, inArray, sql } from 'drizzle-orm'
import { schema, type Db } from '../db'
import type { Customer, Invoice, Touch, Workspace } from '../db/schema'
import { usuallyPays } from '../domain/client-figures'
import { dayLine, type DayLine } from '../domain/day-line'
import { dayIn, longDay, ordinal, plural, shortDay, type Day } from '@folyu/shared/dates'
import { money } from '@folyu/shared/money'
import { projectOf } from '../domain/project'
import { daysLate, nextMessage } from '../domain/sequence'
import { TONE_NAMES, type SequenceStep, type Tone } from '@folyu/shared/types'
import { labelOf, positionOf } from './cases'

export type { DayLine, Stop } from '../domain/day-line'

/** How we say things about invoices, in one place, so every screen says them the same way. */
const { touch } = schema

export const lateText = (days: number) => (days > 0 ? `${plural(days, 'day')} late` : days === 0 ? 'Due today' : `Due in ${plural(-days, 'day')}`)

export type InvoiceView = {
  id: string
  label: string
  project: string | null
  amount: string
  total: string
  partPaid: string | null
  dueDate: Day | null
  due: string | null
  daysLate: number
  late: string
}
export function viewInvoice(i: Invoice, today: Day): InvoiceView {
  const days = i.dueDate ? daysLate(i.dueDate, today) : 0
  return {
    id: i.id,
    label: labelOf(i),
    project: projectOf(i.lineItems),
    amount: money(i.status === 'open' ? i.amountRemainingCents : i.amountTotalCents, i.currency),
    total: money(i.amountTotalCents, i.currency),
    partPaid: i.status === 'open' && i.amountPaidCents > 0 ? money(i.amountPaidCents, i.currency) : null,
    dueDate: i.dueDate,
    due: i.dueDate ? longDay(i.dueDate, today) : null,
    daysLate: days,
    late: lateText(days),
  }
}

export const usualText = (c: Customer) => usuallyPays(c, ordinal)

/** What happened at each step, for the day line and "Last message". */
export async function pastTouches(db: Db, w: Workspace, invoiceIds: string[]): Promise<Map<string, Touch[]>> {
  if (!invoiceIds.length) return new Map()
  const rows = await db
    .select()
    .from(touch)
    .where(and(inArray(touch.invoiceId, invoiceIds), inArray(touch.status, ['sent', 'skipped']), ...(w.testMode ? [] : [eq(touch.isTest, false)])))
    .orderBy(asc(sql`coalesce(${touch.sentAt}, ${touch.closedAt})`))
  return Map.groupBy(rows, (t) => t.invoiceId)
}
const when = (t: Touch, timezone: string) => dayIn(t.sentAt ?? t.closedAt!, timezone)

export function lineFor(i: Invoice, c: Customer, sequence: SequenceStep[], past: Touch[], w: Workspace, today: Day): DayLine | null {
  return dayLine(positionOf(i), c, sequence, past.map((t) => ({ step: t.step, how: t.status === 'sent' ? ('sent' as const) : ('skipped' as const), on: when(t, w.timezone) })), today)
}

export function lastMessageText(past: Touch[], w: Workspace): string | null {
  const last = past.findLast((t) => t.status === 'sent')
  return last ? `${TONE_NAMES[last.tone]} message on ${shortDay(when(last, w.timezone))}${last.isTest ? ', as a test' : ''}` : null
}

export type Standing = { text: string; tone?: Tone }

/** Where an invoice stands, in a few words, for lists. */
export function standing(found: { invoice: Invoice; customer: Customer; blocked: string | null }, live: Touch | undefined, sequence: SequenceStep[], w: Workspace, today: Day): Standing {
  const { invoice: i, customer: c } = found
  if (i.status === 'paid') return { text: i.paidAt ? `Paid on ${longDay(dayIn(i.paidAt, w.timezone), today)}` : 'Paid' }
  if (i.status === 'void') return { text: 'Void in Stripe' }
  if (i.status === 'uncollectible') return { text: 'Marked uncollectible in Stripe' }
  if (i.currency !== w.currency) return { text: `Not chased, because it’s in ${i.currency.toUpperCase()}` }
  if (c.muted) return { text: 'Muted' }
  if (found.blocked) return { text: 'Messages to this address are stopped' }
  if (i.paymentProcessing) return { text: 'A payment is on its way' }
  if (i.pauseReason === 'promise') return { text: `Promised by ${longDay(i.promiseDate!, today)}` }
  if (i.pauseReason === 'problem') return { text: 'Paused: there’s a problem' }
  if (i.pauseReason === 'paperwork') return { text: 'Paused: they need paperwork' }
  if (i.pauseReason === 'reply') return { text: 'Paused: they replied' }
  if (i.snoozedUntil && i.snoozedUntil > today) return { text: `Snoozed until ${longDay(i.snoozedUntil, today)}` }
  if (live?.status === 'draft') return { text: 'Waiting for you', tone: live.tone }
  if (live?.status === 'queued' || live?.status === 'sending') return { text: 'On its way', tone: live.tone }
  const next = nextMessage(positionOf(i), c, sequence, today)
  if (!next) return { text: i.currentStep > 4 ? 'Every message has gone out' : 'Nothing planned' }
  return { text: next.date <= today ? 'Next message is being written' : `Next message on ${longDay(next.date, today)}`, tone: next.tone }
}

const STOPPED: Record<string, string> = {
  closed: 'because the invoice was closed',
  closed_paid: 'because the invoice was paid',
  closed_void: 'because the invoice was voided',
  closed_uncollectible: 'because Stripe marked the invoice uncollectible',
  nothing_left: 'because nothing was left to pay',
  payment_processing: 'because a payment was on its way',
  muted: 'because you muted this client',
  no_address: 'because there was no address to send it to',
  replaced: 'because the invoice moved on',
}
/** Why an approved message was held back, as the end of a sentence. */
export const whyStopped = (reason: string | null) => STOPPED[reason ?? ''] ?? (reason?.startsWith('paused') ? 'because the client had answered' : reason?.startsWith('blocked') ? 'because messages to this address are stopped' : 'because something had changed')
