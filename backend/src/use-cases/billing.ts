import { eq } from 'drizzle-orm'
import { schema, system, type Db } from '../db'
import type { Subscription, Workspace } from '../db/schema'
import { dayIn, fullDay, longDay } from '@folyu/shared/dates'
import { money } from '@folyu/shared/money'
import { FOUNDER, PRICES, type Interval } from '@folyu/shared/prices'
import { checkoutUrl, founderPlaces, getPlan, paysLater, portalUrl, type BillingEvent, type Plan } from '../integrations/billing'
import { now } from '../lib/clock'
import { features } from '../lib/env'
import { log } from '../lib/log'
import { todayIn } from './cases'
import { mailPaymentFailed } from './owner-mail'
import { daysLeft, planOpen } from './plan'
import { audit, measure } from './record'

/** What owners pay us, and what follows from it. */
const { workspace, subscription } = schema

export type BillingView = {
  on: boolean
  title: string
  detail: string
  canSend: boolean
  subscribed: boolean
  founderOffer: boolean
  prices: { month: string; year: string; founder: string; founderMonths: number }
  yearSaves: string
  firstPayment: string
  problem: boolean
}

const dollars = (cents: number) => money(cents, 'usd').replace(/\.00$/, '')
export const PRICE_TEXT = { month: dollars(PRICES.month.cents), year: dollars(PRICES.year.cents), founder: dollars(PRICES.month.cents - FOUNDER.offCents), founderMonths: FOUNDER.months }

export async function loadBilling(db: Db, w: Workspace): Promise<BillingView> {
  const at = now()
  const [s] = await db.select().from(subscription).where(eq(subscription.workspaceId, w.id))
  const on = features().billing
  const subscribed = w.planStatus === 'active' || w.planStatus === 'past_due'
  const founderOffer = on && !subscribed && (await founderPlaces()) > 0
  const monthly = PRICES.month.cents * 12 - (founderOffer ? FOUNDER.offCents * FOUNDER.months : 0)
  return { on, ...describe(w, s ?? null, on, at), canSend: planOpen(w, s ?? null, at), subscribed, founderOffer, prices: PRICE_TEXT, yearSaves: dollars(monthly - PRICES.year.cents), firstPayment: s && paysLater(s.trialEnd, at) ? `Your first payment is on ${longDay(dayIn(s.trialEnd, w.timezone), todayIn(w, at))}, when the trial ends.` : 'Your first payment is today.', problem: w.planStatus === 'past_due' }
}

function describe(w: Workspace, s: Subscription | null, on: boolean, at: Date): { title: string; detail: string } {
  const today = todayIn(w, at)
  const day = (d: Date) => longDay(dayIn(d, w.timezone), today)
  if (!on && w.planStatus === 'trialing') return { title: 'You’re using Folyu free for now', detail: 'Billing isn’t switched on yet. Everything works, and you’ll hear from us before that changes.' }
  if (s && (w.planStatus === 'active' || w.planStatus === 'past_due')) {
    const price = s.interval === 'year' ? `${PRICE_TEXT.year} a year` : s.founder ? `${PRICE_TEXT.founder} a month, the founder price` : `${PRICE_TEXT.month} a month`
    if (w.planStatus === 'past_due') return { title: 'Your last payment didn’t go through', detail: `You pay ${price}. Everything still works while Stripe tries the card again. Update it to keep it that way.` }
    if (s.cancelAtPeriodEnd && s.periodEnd) return { title: `Your plan ends on ${day(s.periodEnd)}`, detail: `You pay ${price} until then. After that nothing goes out, and your data stays.` }
    if (s.status === 'trialing') return { title: `You’re subscribed, and your trial runs until ${day(s.trialEnd)}`, detail: `You’ll pay ${price} from then on.` }
    return { title: `You pay ${price}`, detail: s.periodEnd ? `The next payment is on ${day(s.periodEnd)}.` : '' }
  }
  if (w.planStatus === 'ended') return { title: 'Your plan has ended', detail: 'Nothing goes out to your clients until you choose a plan. Your data is still here, and you can export it.' }
  const left = s ? daysLeft(s, at) : 0
  if (left > 0) return { title: left === 1 ? 'Your trial ends tomorrow' : `Your trial has ${left} days left`, detail: `It ends on ${fullDay(dayIn(s!.trialEnd, w.timezone))}. After that nothing goes out until you choose a plan.` }
  return { title: 'Your trial has ended', detail: 'Nothing goes out to your clients until you choose a plan. Your data is still here, and you can export it.' }
}

export async function startCheckout(w: Workspace, interval: Interval): Promise<string> {
  const [s] = await system().select().from(subscription).where(eq(subscription.workspaceId, w.id))
  const at = now()
  return checkoutUrl({ workspaceId: w.id, email: w.ownerEmail, customerId: s?.providerCustomerId ?? null, interval, founder: interval === 'month' && !s?.founder && (await founderPlaces()) > 0, trialEnd: s?.trialEnd ?? at, at })
}

export async function openPortal(w: Workspace): Promise<string | null> {
  const [s] = await system().select({ customerId: subscription.providerCustomerId }).from(subscription).where(eq(subscription.workspaceId, w.id))
  return s?.customerId ? portalUrl(s.customerId) : null
}

/** Stripe's events can arrive late or out of order, so each one makes us read the subscription as it is now. */
export async function handleBillingEvent(e: BillingEvent): Promise<void> {
  if (!e.subscriptionId) return
  const plan = await getPlan(e.subscriptionId)
  const workspaceId = plan.workspaceId ?? e.workspaceId
  if (!workspaceId) return log.warn('billing.no_workspace', { type: e.type })
  const w = await savePlan(workspaceId, plan)
  if (w && e.type === 'invoice.payment_failed') await mailPaymentFailed(w, `payment-failed/${e.invoiceId}`)
}

async function savePlan(workspaceId: string, plan: Plan): Promise<Workspace | null> {
  const db = system()
  const at = now()
  const [w] = await db.select().from(workspace).where(eq(workspace.id, workspaceId))
  const [s] = await db.select().from(subscription).where(eq(subscription.workspaceId, workspaceId))
  if (!w || !s) return null
  // An old subscription ending must not switch off the one that replaced it
  const current = s.providerSubscriptionId
  if (current && current !== plan.subscriptionId && plan.planStatus !== 'active') return null

  await db
    .update(subscription)
    .set({ providerCustomerId: plan.customerId, providerSubscriptionId: plan.subscriptionId, priceId: plan.priceId, interval: plan.interval, founder: plan.founder, status: plan.status, periodEnd: plan.periodEnd, cancelAtPeriodEnd: plan.cancelAtPeriodEnd, ...(plan.trialEnd ? { trialEnd: plan.trialEnd } : {}), updatedAt: at })
    .where(eq(subscription.workspaceId, workspaceId))
  if (!plan.planStatus || plan.planStatus === w.planStatus) return w
  const [now_] = await db.update(workspace).set({ planStatus: plan.planStatus }).where(eq(workspace.id, workspaceId)).returning()
  if (plan.planStatus === 'active' && w.planStatus !== 'past_due') await measure(db, workspaceId, 'subscribed', { interval: plan.interval, founder: plan.founder })
  if (plan.planStatus === 'ended') await measure(db, workspaceId, 'plan_ended')
  await audit(db, { workspaceId, actor: 'folyu', action: 'settings_changed', entity: 'workspace', entityId: workspaceId, details: { what: 'plan', from: w.planStatus, to: plan.planStatus } })
  return now_ ?? w
}
