/**
 * Folyu on your own machine, with no accounts: npm run stack
 * A real Postgres, the app and its jobs. Stripe, Outbox Stack and Supabase's sign-in server are played by dev/.
 *
 *   --built   run the app you built with `npm run build` instead of the development server
 *   --fresh   start again with an empty database
 *   --no-app  everything except the app, for trying the scripts
 */
import { spawn, type ChildProcess } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { request as forward } from 'node:http'
import { join, resolve } from 'node:path'
import { deserialize, serialize } from 'node:v8'
import { DateTime } from 'luxon'
import postgres from 'postgres'
import { startFront, WORLD_PATH } from './front'
import { pages, type Moves } from './pages'
import { freePort, startPostgres } from './postgres'
import { PretendAuth, signToken } from './pretend-auth'
import { addSampleAgency } from './sample-agency'
import { startWorld, type World } from './world'
import { stripeClient } from '../backend/src/integrations/stripe-client'
import { setUpBilling } from '../backend/scripts/billing-setup'
import { migrateDatabase } from '../backend/scripts/migrate'

const has = (flag: string) => process.argv.includes(flag)
const ROOT = resolve(import.meta.dirname, '..')
const DIR = resolve(ROOT, process.env.LOCAL_DIR ?? '.local')
const PORT = Number(process.env.PORT ?? 3000)
const say = (text: string) => console.log(`\x1b[1mstack\x1b[0m  ${text}`)

if (process.env.FLY_APP_NAME || process.env.TRIGGER_SECRET_KEY) throw new Error('This is for your own machine only.')
if (has('--built') && !existsSync(join(ROOT, 'frontend/.next/BUILD_ID'))) throw new Error('Run `npm run build` first.')
if (has('--fresh')) rmSync(DIR, { recursive: true, force: true })
mkdirSync(DIR, { recursive: true })

// Everything the app and the jobs say is kept in a file too, so a test can look for things that don't belong in a log
const LOG = `${DIR}/log`
writeFileSync(LOG, '')
for (const stream of [process.stdout, process.stderr]) {
  const write = stream.write.bind(stream)
  stream.write = ((chunk: string | Uint8Array, ...rest: never[]) => {
    appendFileSync(LOG, chunk)
    return write(chunk, ...rest)
  }) as typeof stream.write
}

// Where a browser finds it. In a cloud workspace that's a public address
const appUrl = (process.env.STACK_URL ?? `http://localhost:${PORT}`).replace(/\/$/, '')
// Only this machine sees these two. People go through one door, dev/front.ts
const APP_PORT = await freePort()
const WORLD_PORT = await freePort()

const database = await startPostgres({ dir: `${DIR}/pg`, port: await freePort(), keep: true })
await migrateDatabase(database.url)

// Secrets for this machine, made once. A file from before Outbox Stack had its own hook keeps working.
const saved = `${DIR}/secrets.json`
const savedSecrets = existsSync(saved) ? (JSON.parse(readFileSync(saved, 'utf8')) as { jwt?: string; encryption?: string; stripeHook?: string; outboxHook?: string; resendHook?: string }) : {}
const secrets = {
  jwt: savedSecrets.jwt ?? randomBytes(32).toString('hex'),
  encryption: savedSecrets.encryption ?? randomBytes(32).toString('base64'),
  stripeHook: savedSecrets.stripeHook ?? `whsec_${randomBytes(24).toString('hex')}`,
  outboxHook: savedSecrets.outboxHook ?? savedSecrets.resendHook ?? `whsec_${randomBytes(24).toString('base64')}`,
}
writeFileSync(saved, JSON.stringify(secrets))
const apiKey = (role: string) => signToken({ role, iss: 'supabase', iat: 1_700_000_000, exp: 4_000_000_000 }, secrets.jwt)
const inside = `http://127.0.0.1:${WORLD_PORT}`

const settings: Record<string, string> = {
  LOCAL_STACK: '1',
  LOCAL_DIR: DIR,
  APP_URL: appUrl,
  LOCAL_WORLD_URL: WORLD_PATH,
  LOCAL_STRIPE_URL: inside,
  OUTBOX_BASE_URL: `${inside}/outbox`,
  DATABASE_URL: database.url,
  NEXT_PUBLIC_SUPABASE_URL: inside,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: apiKey('anon'),
  SUPABASE_SECRET_KEY: apiKey('service_role'),
  ENCRYPTION_KEY: secrets.encryption,
  STRIPE_SECRET_KEY: 'sk_test_pretend_folyu',
  STRIPE_WEBHOOK_SECRET: secrets.stripeHook,
  OUTBOX_API_KEY: 'mk_live_pretend',
  OUTBOX_WEBHOOK_SECRET: secrets.outboxHook,
  FROM_ADDRESS: 'reminders@mail.folyu.example',
  REPLY_DOMAIN: 'reply.folyu.example',
  SUPPORT_EMAIL: 'hello@folyu.example',
  LEADS_TO: 'hello@folyu.example',
  ADMIN_EMAILS: 'admin@folyu.example',
  // Set to nothing on purpose, so no file with live settings can fill them in
  TRIGGER_SECRET_KEY: '',
  SENTRY_DSN: '',
  FLY_APP_NAME: '',
}
// A model works here too, if you set one: LLM_API_KEY, LLM_BASE_URL and LLM_MODEL
Object.assign(process.env, settings)
writeFileSync(`${DIR}/env`, `${Object.entries(settings).map(([k, v]) => `${k}=${v}`).join('\n')}\n`)

// ─── Sign-in: ours, or the real one if you point at it ───────────────────────
const children: ChildProcess[] = []
const auth = new PretendAuth(secrets.jwt, settings.SUPABASE_SECRET_KEY!)
const realAuth = process.env.STACK_AUTH_BIN
const authPort = realAuth ? await startRealAuth(realAuth) : 0

async function startRealAuth(binary: string): Promise<number> {
  const db = postgres(database.url, { max: 1, onnotice: () => {} })
  await db.unsafe(`create schema if not exists auth; do $$ declare r text; begin foreach r in array array['anon','authenticated','service_role','supabase_auth_admin','dashboard_user'] loop if not exists (select 1 from pg_roles where rolname = r) then execute format('create role %I nologin', r); end if; end loop; end $$;`)
  await db.end()
  const port = await freePort()
  const vars = { ...process.env, GOTRUE_DB_DRIVER: 'postgres', DATABASE_URL: `${database.url}?search_path=auth&sslmode=disable`, GOTRUE_DB_DATABASE_URL: `${database.url}?search_path=auth&sslmode=disable`, DB_NAMESPACE: 'auth', GOTRUE_DB_NAMESPACE: 'auth', GOTRUE_DB_MIGRATIONS_PATH: `${binary.replace(/\/[^/]+$/, '')}/migrations`, GOTRUE_API_HOST: '127.0.0.1', GOTRUE_API_PORT: String(port), PORT: String(port), API_EXTERNAL_URL: inside, GOTRUE_SITE_URL: appUrl, GOTRUE_JWT_SECRET: secrets.jwt, GOTRUE_JWT_EXP: '3600', GOTRUE_JWT_AUD: 'authenticated', GOTRUE_JWT_DEFAULT_GROUP_NAME: 'authenticated', GOTRUE_JWT_ADMIN_ROLES: 'service_role', GOTRUE_EXTERNAL_EMAIL_ENABLED: 'true', GOTRUE_MAILER_AUTOCONFIRM: 'false', GOTRUE_LOG_LEVEL: 'warn' }
  await new Promise<void>((done, fail) => spawn(binary, ['migrate'], { env: vars, stdio: ['ignore', 'ignore', 'inherit'] }).on('exit', (code) => (code ? fail(new Error('The sign-in server could not set up its tables')) : done())))
  children.push(spawn(binary, ['serve'], { env: vars, stdio: ['ignore', 'ignore', 'inherit'] }))
  for (let n = 0; n < 60; n++) {
    if (await fetch(`http://127.0.0.1:${port}/health`).then((r) => r.ok, () => false)) return port
    await new Promise((r) => setTimeout(r, 250))
  }
  throw new Error('The sign-in server didn’t start')
}

// ─── Time ────────────────────────────────────────────────────────────────────
// The jobs are loaded after the settings above are in place
const { now } = await import('../backend/src/lib/clock')
const { dispatch } = await import('../backend/src/jobs/dispatch')
const { summaries } = await import('../backend/src/jobs/summaries')
const { housekeeping } = await import('../backend/src/jobs/housekeeping')
const { syncAllList, syncEvery } = await import('../backend/src/jobs/sync')
const { system, schema } = await import('../backend/src/db')

const moveTo = (at: Date) => writeFileSync(`${DIR}/clock`, String(at.getTime() - Date.now()))
const settle = () => new Promise((r) => setTimeout(r, 220)) // The clock file is read five times a second at most
let queue: Promise<unknown> = Promise.resolve()
const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
  const next = queue.then(work, work)
  queue = next.catch((error) => console.error(error))
  return next
}
let moving: string | null = null
let asked = 0 // Moves asked for and not finished: one can wait here while a sync runs
const quarter = async () => {
  await syncEvery(await syncAllList())
  await dispatch()
  await summaries()
}
const moves: Moves = {
  zone: 'America/New_York',
  busy: () => (asked ? (moving ?? 'Starting…') : null),
  forward: (to) => {
    asked++
    return inTurn(async () => {
      moving = 'Starting…'
      try {
        // Hour by hour through the day, and one step through the night
        for (;;) {
          const at = DateTime.fromJSDate(now(), { zone: moves.zone })
          let next = at.plus({ hours: 1 }).startOf('hour').plus({ minutes: 1 })
          if (at.hour >= 18) next = at.plus({ days: 1 }).set({ hour: 8, minute: 1 })
          else if (at.hour < 7) next = at.set({ hour: 8, minute: 1 })
          const stop = next.toJSDate() >= to
          moveTo(stop ? to : next.toJSDate())
          await settle()
          moving = `It’s ${DateTime.fromJSDate(now(), { zone: moves.zone }).toFormat('cccc, LLLL d, h:mm a')}.`
          await quarter()
          await housekeeping()
          if (stop) break
        }
      } finally {
        moving = null
        asked--
        keep()
      }
    })
  },
  reset: () =>
    inTurn(async () => {
      rmSync(`${DIR}/clock`, { force: true })
      await settle()
    }),
  // Something happened in the pretend Stripe: read it soon, not in 15 minutes
  pressed: async () => void (await system().update(schema.stripeConnection).set({ syncWantedAt: now() })),
}

// ─── The outside world ───────────────────────────────────────────────────────
let world!: World
const show = pages(() => world, moves, appUrl)
world = await startWorld({
  port: WORLD_PORT,
  publicUrl: `${appUrl}${WORLD_PATH}`,
  appUrl: `http://127.0.0.1:${APP_PORT}`,
  stripeWebhookSecret: secrets.stripeHook,
  outboxWebhookSecret: secrets.outboxHook,
  replyDomain: settings.REPLY_DOMAIN!,
  extra: async (request, response, url, body) => {
    if (!url.pathname.startsWith('/auth/v1')) return false
    const path = url.pathname.slice('/auth/v1'.length)
    if (!authPort) {
      auth.handle(request, response, new URL(path + url.search, inside), body)
      return true
    }
    const { host: _, ...headers } = request.headers
    await new Promise<void>((done) => {
      const passed = forward({ host: '127.0.0.1', port: authPort, path: path + url.search, method: request.method, headers }, (answer) => {
        response.writeHead(answer.statusCode ?? 502, answer.headers)
        answer.pipe(response).on('finish', done)
      })
      passed.on('error', () => {
        response.writeHead(502).end()
        done()
      })
      passed.end(body)
    })
    return true
  },
})

const front = await startFront({
  port: PORT,
  appUrl,
  appPort: APP_PORT,
  world: async (request, response, url, body) => {
    const done = await show(request, response, url, body)
    if (done && request.method === 'POST') keep()
    return done
  },
})

// The pretend Stripe, the mailbox and the people who signed up are kept beside the database, so a restart finds them again
const KEPT = `${DIR}/world`
const { stripe, outbox } = world
const parts = () => ({
  stripe: { accounts: stripe.accounts, products: stripe.products, prices: stripe.prices, coupons: stripe.coupons, subscriptions: stripe.subscriptions, sessions: stripe.sessions },
  outbox: { sent: outbox.sent.slice(0, 500), byId: outbox.byId },
  auth: auth.keep(),
})
const keep = () => writeFileSync(KEPT, serialize(parts()))
if (existsSync(KEPT)) {
  const kept = deserialize(readFileSync(KEPT)) as ReturnType<typeof parts> & { resend?: { sent: typeof outbox.sent; byId?: typeof outbox.byId } }
  Object.assign(stripe, kept.stripe)
  Object.assign(outbox, kept.outbox ?? kept.resend)
  if (kept.resend?.byId) outbox.byId = kept.resend.byId
  auth.restore(kept.auth)
} else {
  addSampleAgency(stripe)
  await setUpBilling(stripeClient(settings.STRIPE_SECRET_KEY!))
  keep()
}

// ─── The jobs, more often than in real life ──────────────────────────────────
const timers = [setInterval(() => void (moving || inTurn(dispatch)), 4_000), setInterval(() => void (moving || inTurn(quarter)), 60_000), setInterval(keep, 15_000)]

// ─── The app ─────────────────────────────────────────────────────────────────
if (!has('--no-app')) {
  const built = has('--built')
  const app = spawn(process.execPath, [join(ROOT, 'node_modules/next/dist/bin/next'), built ? 'start' : 'dev', '-H', '127.0.0.1', '-p', String(APP_PORT)], { cwd: join(ROOT, 'frontend'), stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, NODE_ENV: built ? 'production' : 'development', FORCE_COLOR: '1' } })
  app.stdout.on('data', (chunk: Buffer) => process.stdout.write(chunk))
  app.stderr.on('data', (chunk: Buffer) => process.stderr.write(chunk))
  app.on('exit', () => void stop())
  children.push(app)
}

say(`Folyu            ${appUrl}`)
say(`Everybody else   ${appUrl}${WORLD_PATH}   (mailbox, the agency's Stripe, clock)`)

let stopping = false
async function stop() {
  if (stopping) return
  stopping = true
  timers.forEach(clearInterval)
  keep()
  children.forEach((c) => c.kill())
  await queue
  front.closeAllConnections()
  front.close()
  await world.stop()
  await (await import('../backend/src/db')).closeDb()
  await database.stop()
  process.exit(0)
}
process.on('SIGINT', () => void stop())
process.on('SIGTERM', () => void stop())
