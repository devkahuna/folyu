import { and, desc, eq, gte, isNotNull, lt, sql } from 'drizzle-orm'
import { schema, type Db } from '../db'
import type { Workspace } from '../db/schema'
import { likelyPayDay } from '../domain/client-figures'
import { addDays, dayIn, daysBetween, fullDay, instantAt, mondayOf, type Day } from '@folyu/shared/dates'
import { moneyShort } from '@folyu/shared/money'
import { paidLine } from '../domain/story'
import { now } from '../lib/clock'
import { labelOf, todayIn } from './cases'

/** What came in, and what is on its way (PRD §5.6 and P09). Payments in the workspace's own currency only. */
const { attribution, invoice, customer } = schema

const monthStart = (today: Day): Day => `${today.slice(0, 7)}-01`

export type MonthSoFar = { recovered: string; recoveredCents: number; count: number; promised: string; promisedCents: number; promisedCount: number }

/** The strip above the inbox: what came in after a message this month, and what clients promised for this week. */
export async function monthSoFar(db: Db, w: Workspace, at: Date): Promise<MonthSoFar> {
  const today = todayIn(w, at)
  const from = instantAt(monthStart(today), '00:00', w.timezone)
  const [came] = await db
    .select({ cents: sql<number>`coalesce(sum(${attribution.amountCents}), 0)::bigint`.mapWith(Number), count: sql<number>`count(*)::int` })
    .from(attribution)
    .where(and(eq(attribution.workspaceId, w.id), eq(attribution.currency, w.currency), gte(attribution.paidAt, from), isNotNull(attribution.touchId)))
  const monday = mondayOf(today)
  const [promised] = await db
    .select({ cents: sql<number>`coalesce(sum(${invoice.amountRemainingCents}), 0)::bigint`.mapWith(Number), count: sql<number>`count(*)::int` })
    .from(invoice)
    .where(and(eq(invoice.workspaceId, w.id), eq(invoice.status, 'open'), eq(invoice.currency, w.currency), eq(invoice.pauseReason, 'promise'), gte(invoice.promiseDate, monday), lt(invoice.promiseDate, addDays(monday, 7))))
  return { recovered: moneyShort(came!.cents, w.currency), recoveredCents: came!.cents, count: came!.count, promised: moneyShort(promised!.cents, w.currency), promisedCents: promised!.cents, promisedCount: promised!.count }
}

export type PaymentLine = { id: string; line: string; invoiceId: string; invoice: string; on: string; after: boolean }
export type Results = {
  month: string
  recovered: { amount: string; count: number }
  promised: { amount: string; count: number }
  /** Promised is how many of them have a day the client gave. The rest go by what the client usually does. */
  expected: { amount: string; promised: number; usual: number }
  daysToPay: { days: number; count: number } | null
  perRecovery: { messages: string; count: number } | null
  payments: PaymentLine[]
}

const AHEAD = 30
const RECENT = 90

export async function loadResults(db: Db, w: Workspace): Promise<Results> {
  const at = now()
  const today = todayIn(w, at)
  const recentFrom = instantAt(addDays(today, -RECENT), '00:00', w.timezone)

  const [month, open, paid, recovered, payments] = await Promise.all([
    monthSoFar(db, w, at),
    db.select({ i: invoice, c: customer }).from(invoice).innerJoin(customer, eq(customer.id, invoice.customerId)).where(and(eq(invoice.workspaceId, w.id), eq(invoice.status, 'open'), eq(invoice.currency, w.currency))),
    db.select({ issuedOn: invoice.issuedOn, paidAt: invoice.paidAt }).from(invoice).where(and(eq(invoice.workspaceId, w.id), eq(invoice.status, 'paid'), eq(invoice.currency, w.currency), gte(invoice.paidAt, recentFrom), isNotNull(invoice.issuedOn))),
    // One line per invoice that was paid after a message: how many it took
    db
      .select({ messages: sql<number>`max(${attribution.messagesBefore})::int` })
      .from(attribution)
      .where(and(eq(attribution.workspaceId, w.id), eq(attribution.currency, w.currency), isNotNull(attribution.touchId), gte(attribution.paidAt, recentFrom)))
      .groupBy(attribution.invoiceId),
    loadPayments(db, w, 50),
  ])

  // Promises, plus what comes in when clients pay the way they usually do. An estimate, and labelled as one.
  const until = addDays(today, AHEAD)
  const expected = open.filter(({ i, c }) => {
    if (i.pauseReason === 'problem') return false
    const day = i.pauseReason === 'promise' ? i.promiseDate : likelyPayDay(i.dueDate, c, today)
    return day !== null && day >= today && day <= until
  })
  const promised = expected.filter(({ i }) => i.pauseReason === 'promise').length
  const sum = expected.reduce((total, { i }) => total + i.amountRemainingCents, 0)
  const lengths = paid.map((p) => Math.max(0, daysBetween(p.issuedOn!, dayIn(p.paidAt!, w.timezone))))
  const average = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length

  return {
    month: new Intl.DateTimeFormat('en-US', { month: 'long', timeZone: 'UTC' }).format(new Date(`${today}T00:00:00Z`)),
    recovered: { amount: month.recovered, count: month.count },
    promised: { amount: month.promised, count: month.promisedCount },
    expected: { amount: moneyShort(sum, w.currency), promised, usual: expected.length - promised },
    daysToPay: lengths.length ? { days: Math.round(average(lengths)), count: lengths.length } : null,
    perRecovery: recovered.length ? { messages: (Math.round(average(recovered.map((r) => r.messages)) * 10) / 10).toLocaleString('en-US'), count: recovered.length } : null,
    payments,
  }
}

/** Each payment since Folyu was connected, as a sentence. */
export async function loadPayments(db: Db, w: Workspace, limit: number, only?: { invoiceId: string } | { customerId: string }): Promise<PaymentLine[]> {
  const rows = await db
    .select({ a: { id: attribution.paymentId, amountCents: attribution.amountCents, currency: attribution.currency, paidAt: attribution.paidAt, sentAt: attribution.sentAt, messagesBefore: attribution.messagesBefore }, i: invoice, client: customer.name })
    .from(attribution)
    .innerJoin(invoice, eq(invoice.id, attribution.invoiceId))
    .innerJoin(customer, eq(customer.id, attribution.customerId))
    .where(
      and(
        eq(attribution.workspaceId, w.id),
        // A year of history was read on day one. Those payments came before us, so they aren't listed as results.
        only ? undefined : gte(attribution.paidAt, sql`${invoice.createdAt}`),
        only && 'invoiceId' in only ? eq(attribution.invoiceId, only.invoiceId) : undefined,
        only && 'customerId' in only ? eq(attribution.customerId, only.customerId) : undefined,
      ),
    )
    .orderBy(desc(attribution.paidAt), attribution.paymentId)
    .limit(limit)
  return rows.map(({ a, i, client }) => {
    const paidOn = dayIn(a.paidAt, w.timezone)
    return {
      id: a.id,
      line: a.messagesBefore || a.paidAt >= i.createdAt ? paidLine({ client, amount: moneyShort(a.amountCents, a.currency), messagesBefore: a.messagesBefore, daysAfter: a.sentAt ? daysBetween(dayIn(a.sentAt, w.timezone), paidOn) : null, part: a.amountCents < i.amountTotalCents }) : `${client} paid ${moneyShort(a.amountCents, a.currency)}.`,
      invoiceId: i.id,
      invoice: labelOf(i),
      on: fullDay(paidOn),
      after: a.messagesBefore > 0,
    }
  })
}
