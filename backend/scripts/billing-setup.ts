/** Makes Folyu's own prices and founder coupon in Stripe. Safe to run again: npm run billing:setup */
import type Stripe from 'stripe'
import { FOUNDER, PRICES } from '@folyu/shared/prices'
import { stripeClient } from '../src/integrations/stripe-client'
import { loadEnv } from './load-env'

const PRODUCT = 'folyu'

export async function setUpBilling(stripe: Stripe): Promise<string[]> {
  const done: string[] = []
  const missing = (error: unknown) => {
    if ((error as { statusCode?: number }).statusCode !== 404) throw error
    return null
  }
  if (!(await stripe.products.retrieve(PRODUCT).catch(missing))) {
    await stripe.products.create({ id: PRODUCT, name: 'Folyu', description: 'Invoice follow-ups you approve.' })
    done.push('Made the product')
  }
  for (const [interval, { cents, lookup }] of Object.entries(PRICES) as [keyof typeof PRICES, (typeof PRICES)[keyof typeof PRICES]][]) {
    const { data } = await stripe.prices.list({ lookup_keys: [lookup], active: true, limit: 1 })
    if (data[0]?.unit_amount === cents) continue
    await stripe.prices.create({ product: PRODUCT, currency: 'usd', unit_amount: cents, recurring: { interval }, lookup_key: lookup, transfer_lookup_key: true })
    done.push(`Made the price for a ${interval}`)
  }
  if (!(await stripe.coupons.retrieve(FOUNDER.coupon).catch(missing))) {
    await stripe.coupons.create({ id: FOUNDER.coupon, name: 'Founder price', amount_off: FOUNDER.offCents, currency: 'usd', duration: 'repeating', duration_in_months: FOUNDER.months, max_redemptions: FOUNDER.places })
    done.push('Made the founder coupon')
  }
  return done
}

if (process.argv[1]?.endsWith('billing-setup.ts')) {
  loadEnv()
  if (!process.env.STRIPE_SECRET_KEY) {
    console.error('STRIPE_SECRET_KEY is not set. It is the key of Folyu’s own Stripe account. See .env.example.')
    process.exit(1)
  }
  const done = await setUpBilling(stripeClient(process.env.STRIPE_SECRET_KEY))
  console.log(done.length ? done.join('\n') : 'Everything was already there.')
}
