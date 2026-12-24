import { readBillingWebhook, type BillingEvent } from '../integrations/billing'
import { env, features } from '../lib/env'
import { log } from '../lib/log'
import { handleBillingEvent } from '../use-cases/billing'
import { forgetWebhook, isNewWebhook } from '../use-cases/replies'

/** Folyu's own Stripe: somebody subscribed, a payment failed, a plan ended. Agencies' accounts never call us. */
export async function POST(request: Request) {
  if (!features().billing || !env().STRIPE_WEBHOOK_SECRET) return new Response('Billing isn’t set up', { status: 503 })
  let event: BillingEvent
  try {
    event = readBillingWebhook(await request.text(), request.headers.get('stripe-signature') ?? '')
  } catch {
    log.warn('webhook.bad_signature', { from: 'stripe' })
    return new Response('Bad signature', { status: 400 })
  }
  if (!(await isNewWebhook(`stripe-${event.id}`))) return new Response('Already handled')
  try {
    await handleBillingEvent(event)
    return new Response('Thanks')
  } catch (error) {
    // Forgotten, so that Stripe's next try counts as a first one
    await forgetWebhook(`stripe-${event.id}`)
    log.error('webhook.failed', error, { from: 'stripe', type: event.type })
    return new Response('Try again', { status: 500 })
  }
}
