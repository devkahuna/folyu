import { createHmac, randomBytes } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { now } from '../backend/src/lib/clock'

/**
 * A stand-in for Stripe on your own machine and in tests. It speaks the few endpoints Folyu calls, with the same
 * shapes, the same errors and the same page sizes. It never runs in production and nothing in src/ imports it.
 */
const id = (prefix: string) => `${prefix}_${randomBytes(10).toString('hex')}`
const seconds = (d: Date) => Math.floor(d.getTime() / 1000)

export type FakeCustomer = { id: string; name: string | null; individual_name: string | null; business_name: string | null; email: string | null; phone: string | null }
type FakePayment = { id: string; amount: number; status: 'open' | 'paid' | 'canceled'; intent: string; paidAt: number | null }
export type FakeInvoice = {
  id: string
  number: string
  customer: string
  status: 'draft' | 'open' | 'paid' | 'void' | 'uncollectible'
  currency: string
  total: number
  created: number
  due: number
  paidAt: number | null
  lines: { description: string; amount: number }[]
  payments: FakePayment[]
  collection: 'send_invoice' | 'charge_automatically'
}
export type Permission = 'read' | 'write' | 'none'
export type FakeAccount = {
  name: string
  customers: Map<string, FakeCustomer>
  invoices: Map<string, FakeInvoice>
  intents: Map<string, string>
  keys: Map<string, { invoices: Permission; customers: Permission; intents: Permission; working: boolean }>
}
type FakeSubscription = { id: string; customer: string; workspaceId: string; price: string; interval: 'month' | 'year'; status: string; trialEnd: number | null; periodEnd: number; coupon: string | null; cancelAtPeriodEnd: boolean }
type FakeSession = { id: string; workspaceId: string; email: string | null; customer: string | null; price: string; coupon: string | null; trialEnd: number | null; successUrl: string; cancelUrl: string }

export class PretendStripe {
  accounts: FakeAccount[] = []
  /** Set these to see what Folyu does when Stripe is down or slow. */
  down = false
  requests: { method: string; path: string; key: string }[] = []

  // Folyu's own account
  products = new Map<string, { id: string; name: string }>()
  prices = new Map<string, { id: string; lookup: string; amount: number; interval: 'month' | 'year' }>()
  coupons = new Map<string, { id: string; off: number; months: number; max: number; used: number }>()
  subscriptions = new Map<string, FakeSubscription>()
  sessions = new Map<string, FakeSession>()

  constructor(readonly options: { publicUrl: string; webhook?: { url: string; secret: string } }) {}

  // ─── Things that happen in an agency's Stripe ──────────────────────────────

  addAccount(name: string, key = `rk_test_${randomBytes(16).toString('hex')}`): { account: FakeAccount; key: string } {
    const account: FakeAccount = { name, customers: new Map(), invoices: new Map(), intents: new Map(), keys: new Map() }
    account.keys.set(key, { invoices: 'read', customers: 'read', intents: 'read', working: true })
    this.accounts.push(account)
    return { account, key }
  }

  addCustomer(account: FakeAccount, c: Partial<FakeCustomer> & { name: string | null }): FakeCustomer {
    const customer: FakeCustomer = { id: id('cus'), individual_name: null, business_name: null, email: null, phone: null, ...c }
    account.customers.set(customer.id, customer)
    return customer
  }

  addInvoice(account: FakeAccount, i: { customer: string; amount: number; due: Date; created?: Date; number?: string; lines?: FakeInvoice['lines']; currency?: string; status?: FakeInvoice['status']; collection?: FakeInvoice['collection'] }): FakeInvoice {
    const created = i.created ?? new Date(i.due.getTime() - 14 * 86_400_000)
    const invoice: FakeInvoice = {
      id: id('in'),
      number: i.number ?? String(1000 + account.invoices.size + 1),
      customer: i.customer,
      status: i.status ?? 'open',
      currency: i.currency ?? 'usd',
      total: i.amount,
      created: seconds(created),
      due: seconds(i.due),
      paidAt: null,
      lines: i.lines ?? [{ description: 'Design work', amount: i.amount }],
      payments: [],
      collection: i.collection ?? 'send_invoice',
    }
    account.invoices.set(invoice.id, invoice)
    return invoice
  }

  /** Pays what's left, or part of it. `processing` is a bank debit that hasn't landed yet. */
  pay(account: FakeAccount, invoiceId: string, options: { amount?: number; at?: Date; processing?: boolean; byHand?: boolean } = {}) {
    const invoice = account.invoices.get(invoiceId)!
    const at = seconds(options.at ?? now())
    if (options.byHand) {
      Object.assign(invoice, { status: 'paid', paidAt: at })
      return
    }
    const amount = options.amount ?? this.remaining(invoice)
    const intent = id('pi')
    account.intents.set(intent, options.processing ? 'processing' : 'succeeded')
    invoice.payments = invoice.payments.filter((p) => p.status !== 'open')
    invoice.payments.push({ id: id('inpay'), amount, status: options.processing ? 'open' : 'paid', intent, paidAt: options.processing ? null : at })
    if (!options.processing && this.remaining(invoice) <= 0) Object.assign(invoice, { status: 'paid', paidAt: at })
  }

  /** The bank debit lands, or bounces. */
  settle(account: FakeAccount, invoiceId: string, ok: boolean) {
    const invoice = account.invoices.get(invoiceId)!
    for (const p of invoice.payments.filter((x) => x.status === 'open')) {
      account.intents.set(p.intent, ok ? 'succeeded' : 'requires_payment_method')
      if (ok) Object.assign(p, { status: 'paid', paidAt: seconds(now()) })
    }
    if (ok && this.remaining(invoice) <= 0) Object.assign(invoice, { status: 'paid', paidAt: seconds(now()) })
  }

  close(account: FakeAccount, invoiceId: string, status: 'void' | 'uncollectible') {
    account.invoices.get(invoiceId)!.status = status
  }

  private received = (i: FakeInvoice) => i.payments.filter((p) => p.status === 'paid').reduce((sum, p) => sum + p.amount, 0)
  private remaining = (i: FakeInvoice) => i.total - this.received(i)
  find(invoiceId: string): { account: FakeAccount; invoice: FakeInvoice } | null {
    for (const account of this.accounts) {
      const invoice = account.invoices.get(invoiceId)
      if (invoice) return { account, invoice }
    }
    return null
  }

  // ─── The API ───────────────────────────────────────────────────────────────

  async handle(request: IncomingMessage, response: ServerResponse, url: URL, body: string) {
    const key = request.headers.authorization?.replace(/^Bearer /, '') ?? ''
    this.requests.push({ method: request.method!, path: url.pathname, key })
    const reply = (status: number, data: unknown) => {
      response.writeHead(status, { 'content-type': 'application/json', 'request-id': id('req'), 'stripe-should-retry': 'false' })
      response.end(JSON.stringify(data))
    }
    const fail = (status: number, message: string, type = 'invalid_request_error', code?: string) => reply(status, { error: { type, message, ...(code ? { code } : {}) } })
    if (this.down) return fail(503, 'Stripe is having trouble', 'api_error')

    const params = new URLSearchParams(request.method === 'GET' ? url.search : body)
    const [, , resource, objectId, action] = url.pathname.split('/')
    if (key.startsWith('sk_')) return this.own(request.method!, [resource!, objectId, action], params, reply, fail)

    const account = this.accounts.find((a) => a.keys.has(key))
    const access = account?.keys.get(key)
    if (!account || !access?.working) return fail(401, `Invalid API Key provided: ${key.slice(0, 8)}****`)
    const kinds: Record<string, 'invoices' | 'customers' | 'intents'> = { invoices: 'invoices', customers: 'customers', payment_intents: 'intents' }
    const kind = kinds[resource ?? '']
    if (!kind) return fail(403, `The provided key '${key.slice(0, 8)}****' does not have the required permissions for this endpoint.`)
    if (access[kind] === 'none' || (request.method !== 'GET' && access[kind] !== 'write')) return fail(403, `The provided key '${key.slice(0, 8)}****' does not have the required permissions for this endpoint.`)
    if (request.method !== 'GET') return fail(404, `No such ${resource}: '${objectId}'`, undefined, 'resource_missing')

    if (kind === 'invoices' && objectId) {
      const invoice = account.invoices.get(objectId)
      return invoice ? reply(200, this.shape(account, invoice)) : fail(404, `No such invoice: '${objectId}'`, undefined, 'resource_missing')
    }
    if (kind === 'intents' && objectId) {
      const status = account.intents.get(objectId)
      return status ? reply(200, { id: objectId, object: 'payment_intent', status }) : fail(404, `No such payment_intent: '${objectId}'`, undefined, 'resource_missing')
    }
    if (kind === 'invoices') {
      const since = Number(params.get('created[gte]') ?? 0)
      const all = [...account.invoices.values()]
        .filter((i) => (!params.get('status') || i.status === params.get('status')) && (!params.get('collection_method') || i.collection === params.get('collection_method')) && i.created >= since)
        .sort((a, b) => b.created - a.created || b.id.localeCompare(a.id))
      const limit = Math.min(100, Number(params.get('limit') ?? 10))
      const after = params.get('starting_after')
      const from = after ? all.findIndex((i) => i.id === after) + 1 : 0
      return reply(200, { object: 'list', url: '/v1/invoices', has_more: from + limit < all.length, data: all.slice(from, from + limit).map((i) => this.shape(account, i)) })
    }
    return reply(200, { object: 'list', url: url.pathname, has_more: false, data: kind === 'customers' ? [...account.customers.values()].slice(0, 1).map((c) => ({ object: 'customer', ...c })) : [] })
  }

  private shape(account: FakeAccount, i: FakeInvoice) {
    const paid = i.status === 'paid' && !i.payments.length ? 0 : this.received(i)
    const customer = account.customers.get(i.customer)!
    return {
      id: i.id,
      object: 'invoice',
      account_name: account.name,
      livemode: false,
      number: i.number,
      status: i.status,
      collection_method: i.collection,
      currency: i.currency,
      total: i.total,
      amount_due: i.total,
      amount_paid: paid,
      amount_remaining: i.status === 'paid' ? 0 : this.remaining(i),
      created: i.created,
      due_date: i.due,
      customer: { object: 'customer', ...customer },
      customer_name: customer.name,
      customer_email: customer.email,
      customer_phone: customer.phone,
      hosted_invoice_url: `${this.options.publicUrl}/pay/${i.id}`,
      lines: { object: 'list', data: i.lines.map((l) => ({ id: id('il'), object: 'line_item', description: l.description, amount: l.amount })) },
      status_transitions: { finalized_at: i.created, paid_at: i.paidAt, voided_at: null, marked_uncollectible_at: null },
      payments: {
        object: 'list',
        has_more: false,
        data: i.payments.map((p) => ({ id: p.id, object: 'invoice_payment', amount_paid: p.status === 'paid' ? p.amount : null, amount_requested: p.amount, currency: i.currency, status: p.status, payment: { type: 'payment_intent', payment_intent: p.intent }, status_transitions: { paid_at: p.paidAt, canceled_at: null } })),
      },
    }
  }

  // ─── Folyu's own account: prices, checkout, subscriptions ──────────────────

  private own(method: string, [resource, objectId, action]: (string | undefined)[], params: URLSearchParams, reply: (status: number, data: unknown) => void, fail: (status: number, message: string, type?: string, code?: string) => void) {
    const missing = () => fail(404, `No such ${resource}: '${objectId}'`, undefined, 'resource_missing')
    const price = (p: { id: string; lookup: string; amount: number; interval: string }) => ({ id: p.id, object: 'price', lookup_key: p.lookup, unit_amount: p.amount, currency: 'usd', active: true, recurring: { interval: p.interval } })
    switch (`${method} ${resource}`) {
      case 'POST products': {
        const product = { id: params.get('id') ?? id('prod'), name: params.get('name')! }
        this.products.set(product.id, product)
        return reply(200, { object: 'product', ...product })
      }
      case 'GET products':
        return objectId ? (this.products.has(objectId) ? reply(200, { object: 'product', ...this.products.get(objectId) }) : missing()) : reply(200, { object: 'list', has_more: false, data: [...this.products.values()] })
      case 'POST prices': {
        const made = { id: id('price'), lookup: params.get('lookup_key')!, amount: Number(params.get('unit_amount')), interval: params.get('recurring[interval]') as 'month' }
        this.prices.set(made.id, made)
        return reply(200, price(made))
      }
      case 'GET prices': {
        const wanted = [...params.entries()].filter(([k]) => k.startsWith('lookup_keys')).map(([, v]) => v)
        return reply(200, { object: 'list', has_more: false, data: [...this.prices.values()].filter((p) => !wanted.length || wanted.includes(p.lookup)).map(price) })
      }
      case 'POST coupons': {
        const coupon = { id: params.get('id')!, off: Number(params.get('amount_off')), months: Number(params.get('duration_in_months')), max: Number(params.get('max_redemptions')), used: 0 }
        this.coupons.set(coupon.id, coupon)
        return reply(200, { id: coupon.id, object: 'coupon' })
      }
      case 'GET coupons': {
        const c = objectId ? this.coupons.get(objectId) : undefined
        return c ? reply(200, { id: c.id, object: 'coupon', amount_off: c.off, duration: 'repeating', duration_in_months: c.months, max_redemptions: c.max, times_redeemed: c.used, valid: c.used < c.max }) : missing()
      }
      case 'POST checkout': {
        const coupon = params.get('discounts[0][coupon]')
        const held = coupon ? this.coupons.get(coupon) : null
        if (coupon && (!held || held.used >= held.max)) return fail(400, `Coupon ${coupon} is used up and cannot be applied.`)
        const session: FakeSession = {
          id: id('cs'),
          workspaceId: params.get('client_reference_id')!,
          email: params.get('customer_email'),
          customer: params.get('customer'),
          price: params.get('line_items[0][price]')!,
          coupon,
          trialEnd: params.get('subscription_data[trial_end]') ? Number(params.get('subscription_data[trial_end]')) : null,
          successUrl: params.get('success_url')!,
          cancelUrl: params.get('cancel_url')!,
        }
        this.sessions.set(session.id, session)
        return reply(200, { id: session.id, object: 'checkout.session', url: `${this.options.publicUrl}/checkout/${session.id}` })
      }
      case 'POST billing_portal':
        return reply(200, { id: id('bps'), object: 'billing_portal.session', url: `${this.options.publicUrl}/portal/${params.get('customer')}?back=${encodeURIComponent(params.get('return_url') ?? '')}` })
      case 'GET subscriptions': {
        const s = objectId ? this.subscriptions.get(objectId) : undefined
        return s ? reply(200, this.shapeSubscription(s)) : missing()
      }
      case 'DELETE subscriptions': {
        const s = objectId ? this.subscriptions.get(objectId) : undefined
        if (!s) return missing()
        s.status = 'canceled'
        return reply(200, this.shapeSubscription(s))
      }
      default:
        return fail(404, `Unrecognized request URL (${method} /v1/${[resource, objectId, action].filter(Boolean).join('/')}).`)
    }
  }

  shapeSubscription(s: FakeSubscription) {
    return {
      id: s.id,
      object: 'subscription',
      customer: s.customer,
      status: s.status,
      metadata: { workspace_id: s.workspaceId },
      discounts: s.coupon ? [id('di')] : [],
      trial_end: s.trialEnd,
      cancel_at: s.cancelAtPeriodEnd ? s.periodEnd : null,
      cancel_at_period_end: s.cancelAtPeriodEnd,
      items: { object: 'list', data: [{ id: id('si'), object: 'subscription_item', current_period_end: s.periodEnd, price: { id: s.price, object: 'price', recurring: { interval: s.interval } } }] },
    }
  }

  /** What Stripe does when somebody finishes checkout. */
  async completeCheckout(sessionId: string): Promise<FakeSession> {
    const session = this.sessions.get(sessionId)!
    const interval = this.prices.get(session.price)?.interval ?? 'month'
    const at = seconds(now())
    const s: FakeSubscription = { id: id('sub'), customer: session.customer ?? id('cus'), workspaceId: session.workspaceId, price: session.price, interval, status: session.trialEnd ? 'trialing' : 'active', trialEnd: session.trialEnd, periodEnd: session.trialEnd ?? at + (interval === 'year' ? 365 : 30) * 86_400, coupon: session.coupon, cancelAtPeriodEnd: false }
    if (session.coupon) this.coupons.get(session.coupon)!.used++
    this.subscriptions.set(s.id, s)
    await this.webhook('customer.subscription.created', this.shapeSubscription(s))
    await this.webhook('checkout.session.completed', { id: session.id, object: 'checkout.session', subscription: s.id, client_reference_id: s.workspaceId })
    return session
  }
  async changeSubscription(subscriptionId: string, change: Partial<FakeSubscription>, type = 'customer.subscription.updated') {
    const s = this.subscriptions.get(subscriptionId)!
    Object.assign(s, change)
    await this.webhook(type, type.startsWith('invoice') ? { id: id('in'), object: 'invoice', parent: { type: 'subscription_details', subscription_details: { subscription: s.id } } } : this.shapeSubscription(s))
  }

  async webhook(type: string, object: unknown, { secret = this.options.webhook?.secret, eventId = id('evt') } = {}): Promise<number> {
    if (!this.options.webhook) return 0
    const payload = JSON.stringify({ id: eventId, object: 'event', type, created: seconds(now()), data: { object } })
    const t = seconds(new Date()) // A signature carries the real time, whatever the stack's clock says
    const signature = `t=${t},v1=${createHmac('sha256', secret!).update(`${t}.${payload}`).digest('hex')}`
    return (await fetch(this.options.webhook.url, { method: 'POST', headers: { 'content-type': 'application/json', 'stripe-signature': signature }, body: payload })).status
  }
}
