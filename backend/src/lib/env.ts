import { z } from 'zod'

/**
 * Every setting the server reads, in one place. Only the database is needed to start. Anything else that is missing
 * switches its feature off and says so in the log and in `npm run launch:check`, but never crashes a page.
 */
const text = z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), z.string().trim().optional())

const schema = z.object({
  APP_URL: text,
  DATABASE_URL: text,
  NEXT_PUBLIC_SUPABASE_URL: text,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: text,
  SUPABASE_SECRET_KEY: text,
  GOOGLE_SIGN_IN: text,
  STRIPE_SECRET_KEY: text,
  STRIPE_WEBHOOK_SECRET: text,
  OUTBOX_API_KEY: text,
  OUTBOX_WEBHOOK_SECRET: text,
  /** Only on your own machine: where dev/ stands in for Outbox Stack. `npm run stack` sets it. */
  OUTBOX_BASE_URL: text,
  FROM_ADDRESS: text,
  REPLY_DOMAIN: text,
  SUPPORT_EMAIL: text,
  LEADS_TO: text,
  ADMIN_EMAILS: text,
  COMPANY_LEGAL_NAME: text,
  COMPANY_ADDRESS: text,
  LLM_API_KEY: text,
  LLM_BASE_URL: text,
  LLM_MODEL: text,
  LLM_PROVIDER_NAME: text,
  LLM_FALLBACK_API_KEY: text,
  LLM_FALLBACK_BASE_URL: text,
  LLM_FALLBACK_MODEL: text,
  LLM_FALLBACK_PROVIDER_NAME: text,
  DATA_REGION: text,
  ENCRYPTION_KEY: text,
  TRIGGER_SECRET_KEY: text,
  STOP_SENDING: text,
  SENTRY_DSN: text,
  LOCAL_STACK: text,
  LOCAL_STRIPE_URL: text,
  LOCAL_WORLD_URL: text,
  FLY_APP_NAME: text,
})

export type Env = z.infer<typeof schema>
export const env = (): Env => schema.parse(process.env)

export function need<K extends keyof Env>(name: K): string {
  const value = env()[name]
  if (!value) throw new Error(`${name} is not set. See .env.example.`)
  return value
}

/** True only on a developer's machine, where dev/ stands in for Stripe and Outbox Stack. Impossible on Fly or Trigger.dev. */
export const isLocalStack = () => process.env.LOCAL_STACK === '1' && !process.env.FLY_APP_NAME && !process.env.TRIGGER_SECRET_KEY

/** True where real clients could be reached. */
export const isProduction = () => process.env.NODE_ENV === 'production' && !isLocalStack()

export const appUrl = () => (env().APP_URL ?? 'http://localhost:3000').replace(/\/$/, '')

/** Who may open the internal admin view. A comma-separated list of sign-in addresses. */
export const adminEmails = () =>
  (env().ADMIN_EMAILS ?? '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean)

export const isAdminEmail = (email: string) => adminEmails().includes(email.trim().toLowerCase())

/** What works with the settings we have. */
export const features = () => {
  const e = env()
  return {
    signIn: Boolean(e.NEXT_PUBLIC_SUPABASE_URL && e.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY),
    admin: Boolean(e.ADMIN_EMAILS),
    google: e.GOOGLE_SIGN_IN === '1',
    email: Boolean(e.OUTBOX_API_KEY && e.FROM_ADDRESS),
    replies: Boolean(e.REPLY_DOMAIN && e.OUTBOX_WEBHOOK_SECRET),
    billing: Boolean(e.STRIPE_SECRET_KEY),
    model: Boolean(e.LLM_API_KEY && e.LLM_BASE_URL && e.LLM_MODEL),
    modelFallback: Boolean(e.LLM_FALLBACK_API_KEY && e.LLM_FALLBACK_BASE_URL && e.LLM_FALLBACK_MODEL),
    jobs: Boolean(e.TRIGGER_SECRET_KEY),
  }
}
