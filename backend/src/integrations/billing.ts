import Stripe from 'stripe'
import { FOUNDER, PRICES, type Interval } from '@folyu/shared/prices'
import type { PlanStatus } from '@folyu/shared/types'
import { appUrl, need } from '../lib/env'
import { log } from '../lib/log'
import { stripeClient } from './stripe-client'

/**
 * Folyu's own Stripe: what owners pay us. Nothing here ever sees an owner's key, and owner-stripe.ts never sees ours.
 * To sell through Paddle instead (PRD §14), this file is the one to replace.
 */
const stripe = () => stripeClient(need('STRIPE_SECRET_KEY'))

/** What we keep about a subscription. */
export type Plan = { customerId: string; subscriptionId: string; workspaceId: string | null; priceId: string | null; interval: Interval | null; founder: boolean; status: string; planStatus: PlanStatus | null; periodEnd: Date | null; trialEnd: Date | null; cancelAtPeriodEnd: boolean }

const idOf = (value: string | { id: string } | null | undefined) => (typeof value === 'string' ? value : (value?.id ?? null))

/** trialing here means "has a card and starts paying later", so it counts as active. */
function planStatus(status: Stripe.Subscription.Status): PlanStatus | null {
  switch (status) {
    case 'active':
    case 'trialing':
      return 'active'
    case 'past_due':
      return 'past_due'
    case 'incomplete':
      return null // The first payment hasn't gone through yet. Nothing changes until it does.
    default:
      return 'ended'
  }
}

function read(s: Stripe.Subscription): Plan {
  const item = s.items.data[0]
  return {
    customerId: idOf(s.customer)!,
    subscriptionId: s.id,
    workspaceId: s.metadata.workspace_id ?? null,
    priceId: item?.price.id ?? null,
    interval: item?.price.recurring?.interval === 'year' ? 'year' : item ? 'month' : null,
    founder: s.discounts.length > 0,
    status: s.status,
    planStatus: planStatus(s.status),
    periodEnd: item ? new Date(item.current_period_end * 1000) : null,
    trialEnd: s.trial_end ? new Date(s.trial_end * 1000) : null,
    cancelAtPeriodEnd: s.cancel_at_period_end || s.cancel_at !== null,
  }
}

export const getPlan = async (subscriptionId: string) => read(await stripe().subscriptions.retrieve(subscriptionId))

/** How many founder places are left, or 0 when they're gone or the coupon isn't there. */
export async function founderPlaces(): Promise<number> {
  try {
    const coupon = await stripe().coupons.retrieve(FOUNDER.coupon)
    return coupon.valid ? Math.max(0, (coupon.max_redemptions ?? FOUNDER.places) - coupon.times_redeemed) : 0
  } catch (error) {
    if (!(error instanceof Stripe.errors.StripeError)) throw error
    if (error.statusCode !== 404) log.warn('billing.coupon', { error })
    return 0
  }
}

/** Two days is the least Stripe allows between now and the end of a trial. Closer than that, the first payment is today. */
const TRIAL_MARGIN_MS = 48 * 3_600_000 + 60_000
export const paysLater = (trialEnd: Date, at: Date) => trialEnd.getTime() - at.getTime() > TRIAL_MARGIN_MS

export async function checkoutUrl(input: { workspaceId: string; email: string; customerId: string | null; interval: Interval; founder: boolean; trialEnd: Date; at: Date }): Promise<string> {
  const { data: prices } = await stripe().prices.list({ lookup_keys: [PRICES[input.interval].lookup], active: true, limit: 1 })
  const price = prices[0]
  if (!price) throw new Error(`Stripe has no price called ${PRICES[input.interval].lookup}. Run: npm run billing:setup`)
  const inTrial = paysLater(input.trialEnd, input.at)
  const params: Stripe.Checkout.SessionCreateParams = {
    mode: 'subscription',
    line_items: [{ price: price.id, quantity: 1 }],
    ...(input.customerId ? { customer: input.customerId } : { customer_email: input.email }),
    client_reference_id: input.workspaceId,
    subscription_data: { metadata: { workspace_id: input.workspaceId }, ...(inTrial ? { trial_end: Math.floor(input.trialEnd.getTime() / 1000) } : {}) },
    success_url: `${appUrl()}/billing?done=1`,
    cancel_url: `${appUrl()}/billing`,
  }
  const open = async (extra: Partial<Stripe.Checkout.SessionCreateParams>) => (await stripe().checkout.sessions.create({ ...params, ...extra })).url!
  if (input.interval !== 'month' || !input.founder) return open({})
  try {
    return await open({ discounts: [{ coupon: FOUNDER.coupon }] })
  } catch (error) {
    // The last place went while they were looking. They see the normal price and no error.
    if (error instanceof Stripe.errors.StripeInvalidRequestError) return open({})
    throw error
  }
}

export async function portalUrl(customerId: string): Promise<string> {
  return (await stripe().billingPortal.sessions.create({ customer: customerId, return_url: `${appUrl()}/billing` })).url
}

/** For an owner who deletes their workspace. A subscription that is already gone is fine. */
export async function cancelNow(subscriptionId: string): Promise<void> {
  try {
    await stripe().subscriptions.cancel(subscriptionId)
  } catch (error) {
    if (!(error instanceof Stripe.errors.StripeInvalidRequestError)) throw error
  }
}

export type BillingEvent = { id: string; type: string; subscriptionId: string | null; workspaceId: string | null; invoiceId: string | null }

/** Checks the signature on the raw body. Throws when it's wrong. */
export function readBillingWebhook(body: string, signature: string): BillingEvent {
  const event = stripe().webhooks.constructEvent(body, signature, need('STRIPE_WEBHOOK_SECRET'))
  const none = { id: event.id, type: event.type, subscriptionId: null, workspaceId: null, invoiceId: null }
  switch (event.type) {
    case 'checkout.session.completed':
      return { ...none, subscriptionId: idOf(event.data.object.subscription), workspaceId: event.data.object.client_reference_id }
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted':
    case 'customer.subscription.paused':
    case 'customer.subscription.resumed':
      return { ...none, subscriptionId: event.data.object.id, workspaceId: event.data.object.metadata.workspace_id ?? null }
    case 'invoice.payment_failed':
    case 'invoice.paid':
      return { ...none, subscriptionId: idOf(event.data.object.parent?.subscription_details?.subscription), invoiceId: event.data.object.id ?? null }
    default:
      return none
  }
}
