/**
 * Tries every setting in .env.live and says what's missing, in plain words: npm run launch:check
 * It reads, and changes nothing. It sends no email and touches no client. Run it again after every change.
 */
import { resolveMx, resolveTxt } from 'node:dns/promises'
import { FOUNDER, PRICES } from '@folyu/shared/prices'
import type { DraftInput } from '../src/domain/draft'
import { openClient } from '../src/db/connect'
import { env, type Env } from '../src/lib/env'
import { loadEnv } from './load-env'

type Result = { mark: 'good' | 'wrong' | 'later'; name: string; text: string }
const results: Result[] = []
const good = (name: string, text: string) => void results.push({ mark: 'good', name, text })
const wrong = (name: string, text: string) => void results.push({ mark: 'wrong', name, text })
const later = (name: string, text: string) => void results.push({ mark: 'later', name, text })
/** Runs one check. Whatever it throws becomes a line, and never a stack trace. */
const check = async (name: string, work: () => Promise<void> | void) => {
  try {
    await work()
  } catch (error) {
    const text = error instanceof Error ? error.message.split('\n')[0]!.replace(/[\w-]{24,}/g, '…') : 'It failed'
    wrong(name, /fetch failed|ECONNREFUSED|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|CONNECT_TIMEOUT|aborted/.test(text) ? 'Nothing answers at that address. Check that you copied all of it' : /password authentication|SASL/.test(text) ? 'The password in DATABASE_URL is wrong. Special characters have to be percent-encoded' : text)
  }
}

const file = loadEnv()
const e: Env = env()
const missing = (names: (keyof Env)[]) => names.filter((n) => !e[n])
const domainOf = (address: string) => address.split('@').at(-1)!.replace(/>$/, '').toLowerCase()

export async function launchCheck() {
  await check('The app’s address', () => {
    if (!e.APP_URL) return wrong('The app’s address', 'Set APP_URL, like https://getfolyu.com')
    const url = new URL(e.APP_URL)
    if (url.protocol !== 'https:' && url.hostname !== 'localhost') return wrong('The app’s address', 'APP_URL has to start with https://')
    good('The app’s address', url.origin)
  })

  await check('The app is up', async () => {
    if (!e.APP_URL) return
    const answer = await fetch(`${e.APP_URL.replace(/\/$/, '')}/api/health`, { signal: AbortSignal.timeout(15_000) }).catch(() => null)
    if (!answer) return later('The app is up', 'Nothing answers there yet. That’s fine until you’ve deployed')
    const health = (await answer.json().catch(() => null)) as { ok?: boolean } | null
    if (health?.ok) good('The app is up', '/api/health says all is well')
    else wrong('The app is up', health ? `/api/health isn’t happy: ${JSON.stringify(health)}` : `/api/health answered ${answer.status}, which isn’t our app`)
  })

  await check('Database', async () => {
    if (!e.DATABASE_URL) return wrong('Database', 'Set DATABASE_URL. In Supabase: Connect, Transaction pooler')
    const sql = openClient(e.DATABASE_URL, { max: 1 })
    try {
      const [t] = await sql`select to_regclass('app.touch') is not null as ready`
      if (!t!.ready) return wrong('Database', 'It answers, but it’s empty. Run: npm run db:migrate')
      // The way an owner's page reads: as the signed-in role, with row-level security
      await sql.begin(async (tx) => {
        await tx`select set_config('role', 'authenticated', true)`
        await tx`select id from app.workspace limit 1`
      })
      const [open] = await sql`select count(*)::int as n from pg_tables where schemaname = 'app' and not rowsecurity`
      if (open!.n) return wrong('Database', `${open!.n} tables have no row-level security. Run: npm run db:migrate`)
      good('Database', `Up to date, with row-level security on${/:6543\//.test(e.DATABASE_URL) || !/supabase/.test(e.DATABASE_URL) ? '' : '. Use the transaction pooler (port 6543), or the app can run out of connections'}`)
    } finally {
      await sql.end({ timeout: 5 })
    }
  })

  await check('Sign-in', async () => {
    const gaps = missing(['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_SECRET_KEY'])
    if (gaps.length) return wrong('Sign-in', `Set ${gaps.join(', ')}. In Supabase: Settings, API Keys`)
    const base = `${e.NEXT_PUBLIC_SUPABASE_URL!.replace(/\/$/, '')}/auth/v1`
    const ask = (path: string, key: string) => fetch(base + path, { headers: { apikey: key, authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15_000) })
    const settings = await ask('/settings', e.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!)
    if (!settings.ok) return wrong('Sign-in', 'Supabase refuses the publishable key')
    const admin = await ask('/admin/users?per_page=1', e.SUPABASE_SECRET_KEY!)
    if (!admin.ok) return wrong('Sign-in', 'Supabase refuses the secret key. It starts with sb_secret_')
    good('Sign-in', 'Supabase accepts both keys')
    const { external } = (await settings.json()) as { external?: { google?: boolean } }
    if (e.GOOGLE_SIGN_IN === '1' && !external?.google) wrong('Google sign-in', 'GOOGLE_SIGN_IN is 1, but Google isn’t switched on in Supabase: Authentication, Sign In / Providers')
    else if (e.GOOGLE_SIGN_IN === '1') good('Google sign-in', 'On')
    else later('Google sign-in', 'Off. The emailed link works without it')
  })

  await check('Encryption key', () => {
    const key = e.ENCRYPTION_KEY ?? ''
    const bytes = /^[0-9a-f]{64}$/i.test(key) ? 32 : Buffer.from(key, 'base64').length
    if (bytes !== 32) return wrong('Encryption key', 'Set ENCRYPTION_KEY to the output of: openssl rand -base64 32')
    good('Encryption key', '32 bytes. Keep a copy somewhere safe')
  })

  await check('Email out', async () => {
    const gaps = missing(['OUTBOX_API_KEY', 'FROM_ADDRESS'])
    if (gaps.length) return wrong('Email out', `Set ${gaps.join(', ')}`)
    if (e.OUTBOX_API_KEY!.startsWith('mk_test_')) return wrong('Email out', 'This is a test key, so nothing is delivered. Make a live, Full access key in Outbox Stack: Developers')
    const base = (e.OUTBOX_BASE_URL ?? 'https://outboxstack.app').replace(/\/$/, '')
    const auth = { headers: { authorization: `Bearer ${e.OUTBOX_API_KEY}` }, signal: AbortSignal.timeout(15_000) }
    const settings = await fetch(`${base}/v1/org`, auth)
    if (settings.status === 401) return wrong('Email out', 'Outbox Stack refuses the key. Copy it again from Developers')
    if (settings.status === 403) return wrong('Email out', 'This key can’t read the workspace. Make a Full access key in Outbox Stack: Developers')
    if (!settings.ok) return wrong('Email out', `Outbox Stack answered ${settings.status} for the key`)
    const { engagementTracking } = (await settings.json()) as { engagementTracking?: boolean }
    if (engagementTracking !== false) return wrong('Email out', 'Switch open and click tracking off in Outbox Stack: Settings. Our privacy page says we don’t track')
    const from = domainOf(e.FROM_ADDRESS!)
    good('Email out', `The key works, and open and click tracking is off. Confirm ${from} is verified and the sender approved in Outbox Stack: Domains`)

    const reply = e.REPLY_DOMAIN?.toLowerCase()
    if (!reply) wrong('Replies', 'Set REPLY_DOMAIN, or a client’s reply can’t pause anything')
    else {
      const mx = await resolveMx(reply).catch(() => [])
      const listed = await fetch(`${base}/v1/inbound/domains`, auth)
      const domains = listed.ok ? (((await listed.json()) as { domains?: { hostname: string; status: string; records: { name: string; value: string; priority: number; found: boolean }[] }[] }).domains ?? []) : []
      const host = domains.find((d) => d.hostname.toLowerCase() === reply)
      if (listed.status === 403) {
        if (!mx.length) wrong('Replies', `${reply} has no MX record yet. Add the one Outbox Stack shows`)
        else good('Replies', `${reply} has an MX record. Check receiving in Outbox Stack: Domains`)
      } else if (!listed.ok) wrong('Replies', `Outbox Stack answered ${listed.status} when asked about receiving`)
      else if (!host) wrong('Replies', `Add ${reply} under Domains in Outbox Stack, choose Receive replies, and add the MX record it shows`)
      else if (!mx.length) wrong('Replies', `${reply} has no MX record yet. Add ${host.records.map((r) => `${r.name} → ${r.value}`).join(', ') || 'the MX record Outbox Stack shows'}`)
      else if (host.status !== 'active') wrong('Replies', `${reply} is still waiting for its MX record. Add it, then check again in Outbox Stack`)
      else good('Replies', `${reply} takes mail through Outbox Stack`)
    }

    if (!e.OUTBOX_WEBHOOK_SECRET?.startsWith('whsec_')) wrong('Email webhook', 'Set OUTBOX_WEBHOOK_SECRET to the webhook’s signing secret (whsec_…)')
    else good('Email webhook', `A signing secret is set. Point ${e.APP_URL ?? 'your address'}/api/webhooks/outbox at Outbox Stack and send it: email.received, message.bounced, message.complained, message.suppressed, message.failed`)
  })

  await check('Email trust', async () => {
    if (!e.FROM_ADDRESS) return
    const from = domainOf(e.FROM_ADDRESS)
    const parent = from.split('.').slice(-2).join('.')
    const policy = (await Promise.all([from, parent].map((d) => resolveTxt(`_dmarc.${d}`).catch(() => [])))).flat().map((r) => r.join('')).find((r) => /^v=DMARC1/i.test(r))
    if (policy) good('Email trust', 'There’s a DMARC record')
    else wrong('Email trust', `Add a TXT record _dmarc.${parent} with: v=DMARC1; p=none; rua=mailto:${e.SUPPORT_EMAIL ?? 'you@' + parent}`)
  })

  if (e.STOP_SENDING) wrong('The brake', 'STOP_SENDING is set, so nothing is sent')

  await check('Jobs', async () => {
    const gaps = missing(['TRIGGER_SECRET_KEY'])
    if (gaps.length || !process.env.TRIGGER_PROJECT_REF) return wrong('Jobs', `Set ${[...gaps, ...(process.env.TRIGGER_PROJECT_REF ? [] : ['TRIGGER_PROJECT_REF'])].join(', ')}. Without them nothing syncs and nothing sends`)
    if (!e.TRIGGER_SECRET_KEY!.startsWith('tr_prod_')) return wrong('Jobs', 'TRIGGER_SECRET_KEY isn’t the one of the production environment. That one starts with tr_prod_')
    const answer = await fetch('https://api.trigger.dev/api/v1/schedules', { headers: { authorization: `Bearer ${e.TRIGGER_SECRET_KEY}` }, signal: AbortSignal.timeout(15_000) })
    if (answer.status === 403) return good('Jobs', 'The key works. It may only start jobs, which is right, so look in Trigger.dev under Tasks that all five are there')
    if (!answer.ok) return wrong('Jobs', `Trigger.dev refuses the key (${answer.status})`)
    const tasks = new Set(((await answer.json()) as { data?: { task: string }[] }).data?.map((s) => s.task))
    const gone = ['sync-all', 'dispatch', 'summaries', 'housekeeping'].filter((t) => !tasks.has(t))
    if (gone.length) wrong('Jobs', `Not on a schedule yet: ${gone.join(', ')}. Run: npm run trigger:deploy`)
    else good('Jobs', 'All four are on their schedule')
  })

  await check('Folyu’s own billing', async () => {
    if (!e.STRIPE_SECRET_KEY) return later('Folyu’s own billing', 'Off. Everything is free and trials don’t run out, until you set STRIPE_SECRET_KEY')
    const { stripeClient } = await import('../src/integrations/stripe-client')
    const stripe = stripeClient(e.STRIPE_SECRET_KEY)
    const { data: prices } = await stripe.prices.list({ lookup_keys: Object.values(PRICES).map((p) => p.lookup), active: true })
    const coupon = await stripe.coupons.retrieve(FOUNDER.coupon).catch(() => null)
    if (Object.values(PRICES).some((p) => prices.find((x) => x.lookup_key === p.lookup)?.unit_amount !== p.cents) || !coupon) return wrong('Folyu’s own billing', 'The prices or the founder coupon aren’t there. Run: npm run billing:setup')
    const { data: hooks } = await stripe.webhookEndpoints.list({ limit: 100 })
    const url = `${e.APP_URL?.replace(/\/$/, '')}/api/webhooks/stripe`
    const hook = hooks.find((h) => h.url === url)
    const wanted = ['checkout.session.completed', 'customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted', 'customer.subscription.paused', 'customer.subscription.resumed', 'invoice.payment_failed', 'invoice.paid']
    const lacking = hook && !hook.enabled_events.includes('*') ? wanted.filter((w) => !hook.enabled_events.includes(w)) : []
    if (!hook) wrong('Billing webhook', `Add an endpoint in Stripe to ${url} with ${wanted.join(', ')}`)
    else if (lacking.length) wrong('Billing webhook', `Also send it: ${lacking.join(', ')}`)
    else if (!e.STRIPE_WEBHOOK_SECRET?.startsWith('whsec_')) wrong('Billing webhook', 'Set STRIPE_WEBHOOK_SECRET to its signing secret (whsec_…)')
    else good('Billing webhook', 'Payments and cancellations reach us')
    const { data: portals } = await stripe.billingPortal.configurations.list({ active: true, limit: 1 })
    if (!portals.length) wrong('Customer portal', 'Save its settings once in Stripe: Settings, Billing, Customer portal')
    const live = /^(sk|rk)_live_/.test(e.STRIPE_SECRET_KEY)
    good('Folyu’s own billing', `Prices and founder coupon are in place${live ? '' : '. This is a TEST key, so no real money moves'}`)
  })

  await check('Drafts', async () => {
    if (!e.LLM_API_KEY || !e.LLM_BASE_URL || !e.LLM_MODEL) return later('Drafts', 'Written templates. For drafts in an owner’s own voice set LLM_API_KEY, LLM_BASE_URL and LLM_MODEL')
    const { generateDraft } = await import('../src/integrations/model')
    const input: DraftInput = {
      ...{ company: 'Example Studio', signoff: 'Alex', client: 'Example Client', contact: 'Sam', invoice: '#1001', project: 'Website design', dueDate: 'January 4' },
      ...{ facts: { amount: '$1,200', daysLate: 3, payBy: null }, paidSoFar: null, step: 1, tone: 'friendly', kind: 'sequence', promised: null, history: [], usualPayDay: null },
      ...{ canPauseWork: false, lateFeePolicy: null, examples: [], edits: [], today: '2027-01-07' },
    }
    const began = Date.now()
    const { source } = await generateDraft(input)
    if (source === 'model') good('Drafts', `${e.LLM_MODEL} wrote a draft that passes our checks, in ${((Date.now() - began) / 1000).toFixed(1)} s`)
    else wrong('Drafts', `${e.LLM_MODEL} didn’t give a usable draft, so templates are used. The log line above says why`)
    if (!e.LLM_PROVIDER_NAME) wrong('Privacy page', 'Set LLM_PROVIDER_NAME, so the privacy page names who writes the drafts')
  })

  await check('Alerts', () => {
    if (!e.SENTRY_DSN) return later('Alerts', 'Off. Without SENTRY_DSN you only see trouble in the logs')
    new URL(e.SENTRY_DSN)
    good('Alerts', 'Errors go to Sentry')
  })

  await check('Who you are', () => {
    const gaps = missing(['COMPANY_LEGAL_NAME', 'COMPANY_ADDRESS', 'SUPPORT_EMAIL'])
    if (gaps.length) wrong('Who you are', `Set ${gaps.join(', ')}. The legal pages and our own emails need them`)
    else good('Who you are', `${e.COMPANY_LEGAL_NAME}, ${e.SUPPORT_EMAIL}`)
    if (!e.LEADS_TO && e.SUPPORT_EMAIL) good('Audit requests', `Go to ${e.SUPPORT_EMAIL}`)
    else if (e.LEADS_TO) good('Audit requests', `Go to ${e.LEADS_TO}`)
  })
  return results
}

if (process.argv[1]?.endsWith('launch-check.ts')) {
  await launchCheck()
  const SIGN = { good: '\x1b[32m✓\x1b[0m', wrong: '\x1b[31m✗\x1b[0m', later: '\x1b[2m·\x1b[0m' }
  const width = Math.max(...results.map((r) => r.name.length))
  console.log(`\nFolyu’s settings, from ${file ?? 'the environment (there is no .env.live yet: copy .env.example)'}\n`)
  for (const r of results) console.log(`${SIGN[r.mark]} ${r.name.padEnd(width)}  ${r.text}`)
  const left = results.filter((r) => r.mark === 'wrong').length
  console.log(left ? `\n${left} ${left === 1 ? 'thing' : 'things'} to do. docs/launch.md says how.\n` : '\nReady to launch.\n')
  process.exit(left ? 1 : 0)
}
