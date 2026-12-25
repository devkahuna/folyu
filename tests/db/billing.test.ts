import { and, eq } from 'drizzle-orm'
import { createHmac } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { World } from '../../dev/world'
import { setUpBilling } from '../../backend/scripts/billing-setup'
import { schema, system } from '../../backend/src/db'
import { readBillingWebhook } from '../../backend/src/integrations/billing'
import { stripeClient } from '../../backend/src/integrations/stripe-client'
import { summaries } from '../../backend/src/jobs/summaries'
import { handleBillingEvent, loadBilling, openPortal, startCheckout } from '../../backend/src/use-cases/billing'
import { approve } from '../../backend/src/use-cases/decide'
import { dispatchDue } from '../../backend/src/use-cases/dispatch'
import { exportCsv } from '../../backend/src/use-cases/export'
import { at, closeWorld, later, openDesk, openWorld, type Desk } from './desk'

let world: World
const SECRET = 'whsec_billing_tests'
/** Hands the pretend Stripe's webhooks straight to our code, signature and all. */
const deliver = async (type: string, object: unknown) => {
  const body = JSON.stringify({ id: `evt_${crypto.randomUUID()}`, object: 'event', type, data: { object } })
  const t = Math.floor(Date.now() / 1000)
  await handleBillingEvent(readBillingWebhook(body, `t=${t},v1=${createHmac('sha256', SECRET).update(`${t}.${body}`).digest('hex')}`))
  return 200
}
beforeAll(async () => {
  world = await openWorld()
  world.stripe.webhook = deliver
  process.env.STRIPE_SECRET_KEY = 'sk_test_folyu_itself'
  process.env.STRIPE_WEBHOOK_SECRET = SECRET
})
afterAll(() => closeWorld(world))
beforeEach(() => {
  at('2027-01-11')
  world.outbox.sent = []
})

const pay = async (desk: Desk, interval: 'month' | 'year' = 'month') => {
  const url = await startCheckout(await desk.workspace(), interval)
  const session = world.stripe.sessions.get(url.split('/checkout/')[1]!)!
  await world.stripe.completeCheckout(session.id)
  return session
}
const view = async (desk: Desk) => loadBilling(system(), await desk.workspace())
const sub = (desk: Desk) => [...world.stripe.subscriptions.values()].filter((s) => s.workspaceId === desk.id).at(-1)!

describe('our own billing', () => {
  it('sets up prices and the coupon once', async () => {
    const stripe = stripeClient('sk_test_folyu_itself')
    expect(await setUpBilling(stripe)).toHaveLength(4)
    expect(await setUpBilling(stripe)).toEqual([])
    expect([...world.stripe.prices.values()].map((p) => [p.lookup, p.amount])).toEqual([['folyu_month', 3900], ['folyu_year', 29000]])
    expect(world.stripe.coupons.get('folyu-founder')).toMatchObject({ off: 1000, months: 12, max: 50 })
  })

  it('counts the trial down, then goes read-only: nothing sends, the data stays, export works', async () => {
    const desk = await openDesk(world)
    const invoice = desk.invoice(desk.client('Acme'), 680_000, '2026-12-30')
    await desk.sync()
    expect(await view(desk)).toMatchObject({ title: 'Your trial has 14 days left', canSend: true, founderOffer: true })
    const t = (await desk.live(invoice))!
    at('2027-01-23')
    await summaries()
    await summaries()
    expect(desk.toOwner().map((m) => m.subject)).toEqual(['Your Folyu trial ends in 2 days'])
    expect(desk.toOwner()[0]!.text).toMatch(/Your trial ends on \w+day, January 25\. After that nothing goes out/)
    at('2027-01-25', '10:30')
    await summaries()
    expect(desk.toOwner()[0]!.subject).toBe('Your Folyu trial has ended')
    expect(await view(desk)).toMatchObject({ title: 'Your trial has ended', canSend: false })
    expect(await desk.asOwner((db) => approve(db, desk.who, { touchId: t.id, version: t.version }))).toMatchObject({ ok: false, problem: expect.stringContaining('trial has ended') })
    expect(await desk.asOwner(async (db) => exportCsv(db, await desk.workspace(), 'invoices'))).toContain('1001')
  })

  it('holds an approved message when the trial ends first', async () => {
    const desk = await openDesk(world)
    const invoice = desk.invoice(desk.client('Acme'), 680_000, '2026-12-30')
    await desk.sync()
    const t = (await desk.live(invoice))!
    await desk.asOwner((db) => approve(db, desk.who, { touchId: t.id, version: t.version }))
    await system().update(schema.subscription).set({ trialEnd: new Date() }).where(eq(schema.subscription.workspaceId, desk.id))
    later(16)
    await dispatchDue()
    expect(desk.toClients()).toHaveLength(0)
  })

  it('goes from trial to paid at the founder price, and shows it', async () => {
    const desk = await openDesk(world)
    const session = await pay(desk)
    expect(session).toMatchObject({ coupon: 'folyu-founder', email: desk.email, trialEnd: Math.floor(new Date('2027-01-25T15:00:00Z').getTime() / 1000) })
    expect(await desk.workspace()).toMatchObject({ planStatus: 'active' })
    expect(await view(desk)).toMatchObject({ subscribed: true, canSend: true, title: 'You’re subscribed, and your trial runs until January 25', detail: 'You’ll pay $29 a month, the founder price from then on.' })
    expect(await openPortal(await desk.workspace())).toContain('/portal/cus_')
    const events = await system().select().from(schema.event).where(and(eq(schema.event.workspaceId, desk.id), eq(schema.event.name, 'subscribed')))
    expect(events).toHaveLength(1)
  })

  it('writes when a payment fails, keeps working, and lapses to read-only when the plan ends', async () => {
    const desk = await openDesk(world)
    await pay(desk, 'year')
    const s = sub(desk)
    expect(s.coupon).toBeNull()
    await world.stripe.changeSubscription(s.id, { status: 'active', trialEnd: null, periodEnd: Math.floor(new Date('2028-01-11T17:00:00Z').getTime() / 1000) })
    expect(await view(desk)).toMatchObject({ title: 'You pay $290 a year' })
    await world.stripe.changeSubscription(s.id, { status: 'past_due' })
    await world.stripe.changeSubscription(s.id, {}, 'invoice.payment_failed')
    expect(desk.toOwner().map((m) => m.subject)).toEqual(['Your payment to Folyu didn’t go through'])
    expect(await view(desk)).toMatchObject({ canSend: true, problem: true })
    await world.stripe.changeSubscription(s.id, { status: 'canceled' }, 'customer.subscription.deleted')
    expect(await view(desk)).toMatchObject({ canSend: false, title: 'Your plan has ended' })
    await pay(desk)
    expect(await desk.workspace()).toMatchObject({ planStatus: 'active' })
    // Stripe repeats itself: the old subscription ending again must not switch off the new one
    await world.stripe.changeSubscription(s.id, { status: 'canceled' }, 'customer.subscription.deleted')
    expect(await desk.workspace()).toMatchObject({ planStatus: 'active' })
  })

  it('offers workspace 51 the normal price, without an error', async () => {
    world.stripe.coupons.get('folyu-founder')!.used = 50
    const desk = await openDesk(world)
    expect(await view(desk)).toMatchObject({ founderOffer: false })
    expect(await pay(desk)).toMatchObject({ coupon: null })
    expect((await view(desk)).detail).toContain('$39 a month')
  })

  it('refuses a webhook with a bad signature', () => {
    expect(() => readBillingWebhook('{}', 't=1,v1=abc')).toThrow()
  })
})
