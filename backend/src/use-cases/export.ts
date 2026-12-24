import { asc, eq } from 'drizzle-orm'
import { schema, type Db } from '../db'
import type { Workspace } from '../db/schema'
import { dayIn } from '@folyu/shared/dates'
import { decimal } from '@folyu/shared/money'
import { TONE_NAMES } from '@folyu/shared/types'
import { splitAtLink } from '../domain/draft'
import { labelOf } from './cases'
import { textOf } from './drafts'

/** CSV files for the bookkeeper: cents in one column, the amount in another (PRD P09). */
export const EXPORTS = ['invoices', 'messages', 'payments', 'answers'] as const
export type ExportName = (typeof EXPORTS)[number]

type Cell = string | number | boolean | null | undefined
/** Quotes what needs it. A cell that starts like a formula gets a space, so a spreadsheet shows it and doesn't run it. */
export function csvCell(value: Cell): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'number') return String(value)
  if (typeof value === 'boolean') return value ? 'yes' : 'no'
  const safe = /^[=+\-@\t\r]/.test(value) && !/^-?\d+(\.\d+)?$/.test(value) ? ` ${value}` : value
  return /[",\n\r]/.test(safe) || safe !== safe.trim() ? `"${safe.replaceAll('"', '""')}"` : safe
}
export const csv = (header: string[], rows: Cell[][]) => `\uFEFF${[header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`

export async function exportCsv(db: Db, w: Workspace, name: ExportName): Promise<string> {
  const { invoice, customer, touch, clientEvent, attribution } = schema
  const day = (d: Date | null) => (d ? dayIn(d, w.timezone) : '')
  switch (name) {
    case 'invoices': {
      const rows = await db.select({ i: invoice, c: customer.name }).from(invoice).innerJoin(customer, eq(customer.id, invoice.customerId)).where(eq(invoice.workspaceId, w.id)).orderBy(asc(invoice.dueDate), asc(invoice.id))
      return csv(
        ['invoice', 'stripe_id', 'client', 'status', 'issued', 'due', 'paid', 'currency', 'total_cents', 'total', 'paid_cents', 'paid_amount', 'remaining_cents', 'remaining'],
        rows.map(({ i, c }) => [labelOf(i), i.stripeInvoiceId, c, i.status, i.issuedOn, i.dueDate, day(i.paidAt), i.currency.toUpperCase(), i.amountTotalCents, decimal(i.amountTotalCents, i.currency), i.amountPaidCents, decimal(i.amountPaidCents, i.currency), i.amountRemainingCents, decimal(i.amountRemainingCents, i.currency)]),
      )
    }
    case 'messages': {
      const rows = await db.select({ t: touch, i: invoice, c: customer.name }).from(touch).innerJoin(invoice, eq(invoice.id, touch.invoiceId)).innerJoin(customer, eq(customer.id, touch.customerId)).where(eq(touch.workspaceId, w.id)).orderBy(asc(touch.createdAt), asc(touch.id))
      return csv(
        ['client', 'invoice', 'tone', 'status', 'test', 'approved_by', 'approved_on', 'sent_on', 'days_late_when_sent', 'to', 'subject', 'text', 'skip_note'],
        rows.map(({ t, i, c }) => {
          const text = textOf(t)
          const parts = splitAtLink(text.body)
          return [c, labelOf(i), TONE_NAMES[t.tone], t.status, t.isTest, t.approvedBy, day(t.approvedAt), day(t.sentAt), t.daysLateWhenSent, [...t.recipients, ...t.cc].join('; '), text.subject, [parts.before, parts.after].filter(Boolean).join('\n\n'), t.skipNote]
        }),
      )
    }
    case 'payments': {
      const a = attribution
      const rows = await db.select({ amountCents: a.amountCents, currency: a.currency, paidAt: a.paidAt, tone: a.tone, sentAt: a.sentAt, messagesBefore: a.messagesBefore, i: invoice, c: customer.name }).from(a).innerJoin(invoice, eq(invoice.id, a.invoiceId)).innerJoin(customer, eq(customer.id, a.customerId)).where(eq(a.workspaceId, w.id)).orderBy(asc(a.paidAt), asc(a.paymentId))
      return csv(
        ['client', 'invoice', 'paid_on', 'currency', 'amount_cents', 'amount', 'came_after_a_message', 'messages_before', 'last_message_tone', 'last_message_on'],
        rows.map((r) => [r.c, labelOf(r.i), day(r.paidAt), r.currency.toUpperCase(), r.amountCents, decimal(r.amountCents, r.currency), r.messagesBefore > 0, r.messagesBefore, r.tone ? TONE_NAMES[r.tone] : '', day(r.sentAt)]),
      )
    }
    case 'answers': {
      const rows = await db.select({ e: clientEvent, i: invoice, c: customer.name }).from(clientEvent).innerJoin(invoice, eq(invoice.id, clientEvent.invoiceId)).innerJoin(customer, eq(customer.id, invoice.customerId)).where(eq(clientEvent.workspaceId, w.id)).orderBy(asc(clientEvent.createdAt), asc(clientEvent.id))
      return csv(
        ['client', 'invoice', 'answer', 'came_from', 'test', 'on', 'promised_date', 'note', 'dealt_with_on', 'outcome'],
        rows.map(({ e, i, c }) => [c, labelOf(i), e.type, e.source, e.isTest, day(e.createdAt), e.promisedDate, e.note, day(e.handledAt), e.outcome]),
      )
    }
  }
}
