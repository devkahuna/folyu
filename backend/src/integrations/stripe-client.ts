import Stripe from 'stripe'
import { env, isLocalStack } from '../lib/env'
import { STRIPE_API_VERSION } from './stripe-version'

/** One way to make a Stripe client, so the version, the timeouts and the local stand-in are set in one place. */
export function stripeClient(key: string): Stripe {
  const local = isLocalStack() ? env().LOCAL_STRIPE_URL : undefined
  const url = local ? new URL(local) : null
  return new Stripe(key, {
    apiVersion: STRIPE_API_VERSION,
    timeout: 15_000,
    maxNetworkRetries: 2,
    telemetry: false,
    ...(url ? { host: url.hostname, port: url.port, protocol: url.protocol === 'https:' ? ('https' as const) : ('http' as const) } : {}),
  })
}
