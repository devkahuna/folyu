import { and, eq, inArray, isNull, sql } from 'drizzle-orm'
import { schema, type Db } from '../db'
import type { Invoice, Workspace } from '../db/schema'
import { clientFigures, type PaidInvoice } from '../domain/client-figures'
import { addDays, dayIn } from '@folyu/shared/dates'
import { randomId } from '../lib/crypto'
import { PAGE_ID_LENGTH } from '../lib/links'
import type { SourceInvoice } from '../integrations/owner-stripe'
import { cancelLive } from './drafts'
import { audit, measure } from './record'

/** Writes what Stripe says into our tables. Rows are matched by Stripe's IDs, so doing it twice changes nothing. */
const { customer, invoice, payment, clientEvent, touch, sequenceStep } = schema
const excluded = (column: string) => sql.raw(`excluded.${column}`)

export async function saveInvoices(db: Db, w: Workspace, list: SourceInvoice[], at: Date, { firstSync }: { firstSync: boolean }): Promise<Invoice[]> {
  if (!list.length) return []
  const day = (d: Date | null) => (d ? dayIn(d, w.timezone) : null)
  const today = dayIn(at, w.timezone)

  const people = new Map(list.map((i) => [i.customer.id, i.customer]))
  const customers = await db
    .insert(customer)
    .values([...people.values()].map((c) => ({ workspaceId: w.id, stripeCustomerId: c.id, name: c.name, contactName: c.contactName, email: c.email?.trim().toLowerCase() || null, phone: c.phone })))
    .onConflictDoUpdate({
      target: [customer.workspaceId, customer.stripeCustomerId],
      set: {
        name: excluded('name'),
        phone: excluded('phone'),
        email: sql`case when ${customer.emailByOwner} then ${customer.email} else ${excluded('email')} end`,
        contactName: sql`case when ${customer.contactByOwner} then ${customer.contactName} else ${excluded('contact_name')} end`,
      },
    })
    .returning({ id: customer.id, stripeId: customer.stripeCustomerId })
  const customerIds = new Map(customers.map((c) => [c.stripeId, c.id]))

  const rows = await db
    .insert(invoice)
    .values(
      list.map((i) => ({
        workspaceId: w.id,
        customerId: customerIds.get(i.customer.id)!,
        stripeInvoiceId: i.id,
        number: i.number,
        currency: i.currency,
        amountTotalCents: i.amountTotalCents,
        amountPaidCents: i.amountPaidCents,
        amountRemainingCents: i.amountRemainingCents,
        issuedOn: day(i.issuedAt),
        dueDate: day(i.dueAt),
        status: i.status,
        hostedInvoiceUrl: i.hostedInvoiceUrl,
        lineItems: i.lineItems.slice(0, 20),
        paidAt: i.paidAt,
        lateAtConnect: firstSync && i.status === 'open' && i.dueAt !== null && day(i.dueAt)! < today,
        pageId: randomId(PAGE_ID_LENGTH),
        replyToken: randomId(20),
        syncedAt: at,
      })),
    )
    .onConflictDoUpdate({
      target: [invoice.workspaceId, invoice.stripeInvoiceId],
      set: Object.fromEntries(
        (['customerId', 'number', 'currency', 'amountTotalCents', 'amountPaidCents', 'amountRemainingCents', 'issuedOn', 'dueDate', 'status', 'hostedInvoiceUrl', 'lineItems', 'paidAt', 'syncedAt'] as const).map((k) => [k, excluded(k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`))]),
      ),
    })
    .returning()

  const idOf = new Map(rows.map((r) => [r.stripeInvoiceId, r.id]))
  const payments = list.flatMap((i) => i.payments.filter((p) => p.status === 'paid' && p.amountCents > 0).map((p) => ({ workspaceId: w.id, invoiceId: idOf.get(i.id)!, stripePaymentId: p.id, amountCents: p.amountCents, currency: p.currency, paidAt: p.paidAt ?? i.paidAt ?? at })))
  if (payments.length) await db.insert(payment).values(payments).onConflictDoUpdate({ target: [payment.workspaceId, payment.stripePaymentId], set: { amountCents: excluded('amount_cents') } })
  return rows
}

/** What follows when Stripe says an invoice is closed: the chase stops, open answers are settled, the client's figures move. */
export async function settleClosed(db: Db, w: Workspace, closed: Invoice[], at: Date) {
  if (!closed.length) return
  const ids = closed.map((i) => i.id)
  await cancelLive(db, w.id, ids, 'closed', at)
  for (const i of closed) {
    const paid = i.status === 'paid'
    if (i.pauseReason === 'promise' && paid) await measure(db, w.id, 'promise_kept')
    await db.update(clientEvent).set({ handledAt: at, outcome: paid ? (i.pauseReason === 'promise' ? 'kept' : 'paid') : i.status }).where(and(eq(clientEvent.invoiceId, i.id), isNull(clientEvent.handledAt)))
    if (paid) {
      await audit(db, { workspaceId: w.id, actor: 'client', action: 'invoice_paid', entity: 'invoice', entityId: i.id, details: { amountCents: i.amountPaidCents, currency: i.currency } })
      await measure(db, w.id, 'paid', { amountCents: i.amountPaidCents, currency: i.currency })
    }
  }
  await db.update(invoice).set({ pauseReason: null, promiseDate: null, missedPromise: null, snoozedUntil: null, paymentProcessing: false }).where(inArray(invoice.id, ids))
  await updateFigures(db, w, at, [...new Set(closed.map((i) => i.customerId))])
}

/** How each client usually pays, from the last twelve months (PRD §12). */
export async function updateFigures(db: Db, w: Workspace, at: Date, customerIds?: string[]) {
  const only = customerIds ? inArray(invoice.customerId, customerIds) : undefined
  const rows = await db
    .select({
      customerId: invoice.customerId,
      status: invoice.status,
      dueDate: invoice.dueDate,
      paidAt: invoice.paidAt,
      total: invoice.amountTotalCents,
      currency: invoice.currency,
      createdAt: invoice.createdAt,
      overdueMessages: sql<number>`(select count(*)::int from ${touch} t where t.invoice_id = ${invoice.id} and t.status = 'sent' and not t.is_test and t.step > 0 and t.sent_at <= ${invoice.paidAt})`,
    })
    .from(invoice)
    .where(and(eq(invoice.workspaceId, w.id), only))
  const [first] = await db.select({ days: sequenceStep.offsetDays }).from(sequenceStep).where(and(eq(sequenceStep.workspaceId, w.id), eq(sequenceStep.step, 1)))
  const yearAgo = addDays(dayIn(at, w.timezone), -365)

  const byClient = Map.groupBy(rows, (r) => r.customerId)
  for (const [id, list] of byClient) {
    const paid = list.flatMap((r): PaidInvoice[] => {
      if (r.status !== 'paid' || !r.paidAt) return []
      const paidOn = dayIn(r.paidAt, w.timezone)
      // Paid before we first saw it, so no nudge of ours could have gone
      return paidOn < yearAgo ? [] : [{ dueDate: r.dueDate, paidOn, overdueMessages: r.overdueMessages, beforeFolyu: r.paidAt < r.createdAt }]
    })
    const total = list.filter((r) => r.currency === w.currency && (r.status === 'paid' || r.status === 'open')).reduce((sum, r) => sum + r.total, 0)
    await db.update(customer).set({ ...clientFigures(paid, first?.days ?? 3), totalInvoicedCents: total }).where(eq(customer.id, id))
  }
}
