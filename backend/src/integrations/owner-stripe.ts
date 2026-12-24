import { randomBytes } from 'node:crypto'
import Stripe from 'stripe'
import { personIn } from '../domain/contact'
import type { LineItem } from '../domain/project'
import { INVOICE_STATUSES, type InvoiceStatus } from '@folyu/shared/types'
import { decrypt, encrypt } from '../lib/crypto'
import { isProduction } from '../lib/env'
import { stripeClient } from './stripe-client'

/**
 * The only code that uses an owner's Stripe key. It is opened here, in memory, for one call.
 * Everything is read-only. If you move to a Stripe App (P03-B), this file and the Connect step are what change.
 */

export type SourcePayment = { id: string; amountCents: number; currency: string; paidAt: Date | null; status: 'open' | 'paid' | 'canceled'; paymentIntentId: string | null }
export type SourceInvoice = {
  id: string
  number: string | null
  currency: string
  amountTotalCents: number
  amountPaidCents: number
  amountRemainingCents: number
  issuedAt: Date
  dueAt: Date | null
  paidAt: Date | null
  status: InvoiceStatus
  hostedInvoiceUrl: string | null
  lineItems: LineItem[]
  payments: SourcePayment[]
  accountName: string | null
  livemode: boolean
  customer: { id: string; name: string; contactName: string | null; email: string | null; phone: string | null }
}

/** revoked: the key no longer works. unreachable: try later. missing: no such invoice. */
export class StripeSourceError extends Error {
  constructor(
    readonly kind: 'revoked' | 'unreachable' | 'missing',
    message: string,
  ) {
    super(message)
    this.name = 'StripeSourceError'
  }
}

function explain(error: unknown): StripeSourceError {
  if (error instanceof StripeSourceError) return error
  if (error instanceof Stripe.errors.StripeAuthenticationError || error instanceof Stripe.errors.StripePermissionError) return new StripeSourceError('revoked', 'Stripe refused the key')
  if (error instanceof Stripe.errors.StripeInvalidRequestError && error.statusCode === 404) return new StripeSourceError('missing', 'Stripe has no such record')
  if (error instanceof Stripe.errors.StripeError) return new StripeSourceError('unreachable', `Stripe answered with ${error.type}`)
  throw error
}

const date = (seconds: number | null | undefined) => (seconds ? new Date(seconds * 1000) : null)
const idOf = (value: string | { id: string } | null | undefined) => (typeof value === 'string' ? value : (value?.id ?? null))

function read(invoice: Stripe.Invoice): SourceInvoice | null {
  // A status Stripe adds later is one we don't know how to chase, so it's left alone
  const status = INVOICE_STATUSES.find((s) => s === invoice.status)
  const customerId = idOf(invoice.customer)
  if (!invoice.id || !customerId || !status) return null
  const customer = invoice.customer && typeof invoice.customer === 'object' && !invoice.customer.deleted ? invoice.customer : null
  const email = customer?.email ?? invoice.customer_email ?? null
  const name = customer?.business_name || customer?.name || invoice.customer_name || customer?.individual_name || email || 'Unnamed client'
  const payments = (invoice.payments?.data ?? []).map((p): SourcePayment => ({
    id: p.id,
    amountCents: p.amount_paid ?? 0,
    currency: p.currency,
    paidAt: date(p.status_transitions.paid_at),
    status: p.status === 'paid' || p.status === 'open' ? p.status : 'canceled',
    paymentIntentId: idOf(p.payment.payment_intent),
  }))
  const paidAt = date(invoice.status_transitions.paid_at)
  const received = payments.filter((p) => p.status === 'paid').reduce((sum, p) => sum + p.amountCents, 0)
  // Marked as paid by hand in Stripe, a bank transfer for example: there is no payment to list, but the money came.
  const total = status === 'paid' ? Math.max(invoice.amount_paid, received, invoice.amount_paid === 0 && received === 0 ? invoice.amount_due : 0) : Math.max(invoice.amount_paid, received)
  if (total > received && (paidAt || received > 0)) {
    payments.push({ id: `${invoice.id}_other`, amountCents: total - received, currency: invoice.currency, paidAt: paidAt ?? payments.at(-1)?.paidAt ?? null, status: 'paid', paymentIntentId: null })
  }
  return {
    id: invoice.id,
    number: invoice.number,
    currency: invoice.currency,
    amountTotalCents: invoice.total,
    amountPaidCents: total,
    amountRemainingCents: status === 'open' ? invoice.amount_remaining : 0,
    issuedAt: date(invoice.status_transitions.finalized_at) ?? date(invoice.created)!,
    dueAt: date(invoice.due_date),
    paidAt,
    status,
    hostedInvoiceUrl: invoice.hosted_invoice_url ?? null,
    lineItems: invoice.lines.data.map((l) => ({ description: l.description, amountCents: l.amount })),
    payments,
    accountName: invoice.account_name,
    livemode: invoice.livemode,
    customer: { id: customerId, name, contactName: personIn({ name, individualName: customer?.individual_name ?? null, email }), email, phone: customer?.phone ?? invoice.customer_phone ?? null },
  }
}

const EXPAND = ['customer', 'payments']

/** An owner's Stripe account, opened for one job. */
export function openSource(sealedKey: string, workspaceId: string) {
  const stripe = stripeClient(decrypt(sealedKey, workspaceId))

  return {
    /** Invoices sent for payment, page by page. Ones that charge a card by themselves are left out. */
    async *listInvoices(filter: { status: 'open' } | { status: 'paid'; since: Date }): AsyncGenerator<SourceInvoice[]> {
      let after: string | undefined
      do {
        let page: Stripe.ApiList<Stripe.Invoice>
        try {
          page = await stripe.invoices.list({
            status: filter.status,
            collection_method: 'send_invoice',
            limit: 100,
            expand: EXPAND.map((e) => `data.${e}`),
            ...(filter.status === 'paid' ? { created: { gte: Math.floor(filter.since.getTime() / 1000) } } : {}),
            ...(after ? { starting_after: after } : {}),
          })
        } catch (error) {
          throw explain(error)
        }
        yield page.data.map(read).filter((i) => i !== null)
        after = page.has_more ? page.data.at(-1)?.id : undefined
      } while (after)
    },

    async getInvoice(id: string): Promise<SourceInvoice> {
      try {
        const invoice = read(await stripe.invoices.retrieve(id, { expand: EXPAND }))
        if (!invoice) throw new StripeSourceError('missing', 'The invoice has no client')
        return invoice
      } catch (error) {
        throw explain(error)
      }
    },

    /** Money already on its way, a bank debit for example. It can take four working days to land. */
    async isPaymentProcessing(invoice: SourceInvoice): Promise<boolean> {
      try {
        for (const p of invoice.payments) {
          if (p.status !== 'open' || !p.paymentIntentId) continue
          if ((await stripe.paymentIntents.retrieve(p.paymentIntentId)).status === 'processing') return true
        }
        return false
      } catch (error) {
        throw explain(error)
      }
    },
  }
}
export type Source = ReturnType<typeof openSource>

export type KeyCheck = { ok: true; accountName: string | null; livemode: boolean } | { ok: false; problem: string }

const READS = [
  ['Invoices', (s: Stripe) => s.invoices.list({ limit: 1 })],
  ['Customers', (s: Stripe) => s.customers.list({ limit: 1 })],
  ['PaymentIntents', (s: Stripe) => s.paymentIntents.list({ limit: 1 })],
] as const

/** Checks a pasted key against Stripe before anything is saved. Every answer says how to fix it. */
export async function verifyKey(input: string): Promise<KeyCheck> {
  const key = input.trim()
  if (/^sk_/.test(key)) return { ok: false, problem: 'This key can move money. Create a read-only one instead.' }
  if (/^pk_/.test(key)) return { ok: false, problem: 'That’s your publishable key. The one we need starts with rk_.' }
  if (!/^rk_(live|test)_\w{10,}$/.test(key)) return { ok: false, problem: 'That doesn’t look like the whole key. It starts with rk_ and is quite long. Try copying it again.' }
  const livemode = key.startsWith('rk_live_')
  if (!livemode && isProduction()) return { ok: false, problem: 'That’s a test key, so it can’t see your real invoices. Switch Stripe out of test mode and create the key there.' }

  const stripe = stripeClient(key)
  const results = await Promise.allSettled(READS.map(([, call]) => call(stripe)))
  const failures = results.flatMap((r, i) => (r.status === 'rejected' ? [{ name: READS[i]![0], error: r.reason as unknown }] : []))
  if (failures.some((f) => f.error instanceof Stripe.errors.StripeAuthenticationError)) return { ok: false, problem: 'Stripe doesn’t know this key. It may have been deleted, or part of it is missing. Create a new one and paste all of it.' }
  const missing = failures.filter((f) => f.error instanceof Stripe.errors.StripePermissionError).map((f) => f.name)
  if (missing.length) return { ok: false, problem: `This key can’t read ${missing.join(' or ')}. In Stripe, edit the key, set ${missing.length > 1 ? 'those' : 'that'} to Read, and try again.` }
  if (failures.length) return { ok: false, problem: 'We couldn’t reach Stripe just now. Your key is fine to use again in a minute.' }

  // Read-only means read-only. We ask to change records that don't exist: a safe key is refused before Stripe even looks.
  const ghost = randomBytes(9).toString('hex')
  const writes = await Promise.allSettled([
    stripe.invoices.update(`in_folyu${ghost}`, { description: 'check' }),
    stripe.customers.update(`cus_folyu${ghost}`, { description: 'check' }),
    stripe.paymentIntents.update(`pi_folyu${ghost}`, { description: 'check' }),
  ])
  const canWrite = writes.some((w) => w.status === 'fulfilled' || (w.reason instanceof Stripe.errors.StripeInvalidRequestError && w.reason.statusCode === 404))
  if (canWrite) return { ok: false, problem: 'This key can change things in your Stripe account. Set Invoices, Customers and PaymentIntents to Read, not Write, and paste the new key.' }

  const [first] = (results[0] as PromiseFulfilledResult<Stripe.ApiList<Stripe.Invoice>>).value.data
  return { ok: true, accountName: first?.account_name ?? null, livemode }
}

export const sealKey = (key: string, workspaceId: string) => encrypt(key.trim(), workspaceId)
