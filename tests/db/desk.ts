import { and, desc, eq } from 'drizzle-orm'
import { inject, vi } from 'vitest'
import { startWorld, type World } from '../../dev/world'
import { asOwner, closeDb, schema, system } from '../../backend/src/db'
import { instantAt } from '@folyu/shared/dates'
import { ensureWorkspace } from '../../backend/src/use-cases/workspaces'
import { sealKey } from '../../backend/src/integrations/owner-stripe'
import { syncWorkspace } from '../../backend/src/use-cases/sync'

/** One agency at its desk: a real database, a pretend Stripe and mailbox, and a clock the test turns. */
export const NY = 'America/New_York'
export const at = (day: string, time = '10:00') => vi.setSystemTime(instantAt(day, time, NY))
export const later = (minutes: number) => vi.setSystemTime(Date.now() + minutes * 60_000)

export async function openWorld(): Promise<World> {
  // Only the date is turned. Timers and sockets keep running as they do in real life.
  vi.useFakeTimers({ toFake: ['Date'] })
  const world = await startWorld()
  Object.assign(process.env, {
    DATABASE_URL: inject('databaseUrl'),
    LOCAL_STACK: '1',
    LOCAL_STRIPE_URL: world.url,
    OUTBOX_BASE_URL: `${world.url}/outbox`,
    OUTBOX_API_KEY: 'mk_live_pretend',
    OUTBOX_WEBHOOK_SECRET: `whsec_${Buffer.from('a secret for tests only').toString('base64')}`,
    FROM_ADDRESS: 'hello@mail.folyu.test',
    REPLY_DOMAIN: 'reply.folyu.test',
    APP_URL: 'https://app.folyu.test',
    ADMIN_EMAILS: 'admin@folyu.test',
    ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
    LOG_LEVEL: process.env.LOG_LEVEL ?? 'silent',
  })
  for (const name of ['LLM_API_KEY', 'STRIPE_SECRET_KEY', 'TRIGGER_SECRET_KEY', 'FLY_APP_NAME', 'SENTRY_DSN']) delete process.env[name]
  return world
}
export async function closeWorld(world: World) {
  vi.useRealTimers()
  await world.stop()
  await closeDb()
}

type WorkspaceChange = Partial<typeof schema.workspace.$inferInsert>

export async function openDesk(world: World, change: WorkspaceChange = {}) {
  const userId = crypto.randomUUID()
  const email = `maya-${userId.slice(0, 8)}@fieldwork.test`
  const made = await ensureWorkspace({ id: userId, email })
  const db = system()
  const w = (await db.update(schema.workspace).set({ companyName: 'Fieldwork', ownerName: 'Maya Cole', postalAddress: '12 Canal St, Suite 4\nNew York, NY 10013', testMode: false, setupDoneAt: new Date(), ...change }).where(eq(schema.workspace.id, made.id)).returning())[0]!
  const { account, key } = world.stripe.addAccount('Fieldwork LLC')
  await db.insert(schema.stripeConnection).values({ workspaceId: w.id, encryptedKey: sealKey(key, w.id), livemode: false, checkedAt: new Date() })

  const due = (day: string) => instantAt(day, '12:00', NY)
  const desk = {
    id: w.id,
    userId,
    email,
    key,
    account,
    who: { userId, workspaceId: w.id },
    asOwner: <T>(work: Parameters<typeof asOwner<T>>[1]) => asOwner(userId, work),
    workspace: async () => (await db.select().from(schema.workspace).where(eq(schema.workspace.id, w.id)))[0]!,
    sync: () => syncWorkspace(w.id),
    client: (name: string, email: string | null = `dana@${name.toLowerCase().replace(/\W/g, '')}.test`, person: string | null = 'Dana Reyes') => world.stripe.addCustomer(account, { name, business_name: name, individual_name: person, email }),
    invoice: (customer: { id: string }, amount: number, dueDay: string, more: { number?: string; lines?: { description: string; amount: number }[]; created?: Date; currency?: string; collection?: 'charge_automatically' } = {}) => world.stripe.addInvoice(account, { customer: customer.id, amount, due: due(dueDay), ...more }),
    /** An invoice as Folyu has it. */
    ours: async (stripe: { id: string }) => (await db.select().from(schema.invoice).where(and(eq(schema.invoice.workspaceId, w.id), eq(schema.invoice.stripeInvoiceId, stripe.id))))[0]!,
    clientRow: async (stripe: { id: string }) => (await db.select().from(schema.customer).where(and(eq(schema.customer.workspaceId, w.id), eq(schema.customer.stripeCustomerId, stripe.id))))[0]!,
    setClient: (stripe: { id: string }, change: Partial<typeof schema.customer.$inferInsert>) => db.update(schema.customer).set(change).where(and(eq(schema.customer.workspaceId, w.id), eq(schema.customer.stripeCustomerId, stripe.id))),
    touches: async (stripe?: { id: string }) => {
      const invoice = stripe && (await desk.ours(stripe))
      return db.select().from(schema.touch).where(and(eq(schema.touch.workspaceId, w.id), invoice && eq(schema.touch.invoiceId, invoice.id))).orderBy(desc(schema.touch.createdAt), desc(schema.touch.step))
    },
    /** The message that is waiting or on its way, or undefined. */
    live: async (stripe: { id: string }) => (await desk.touches(stripe)).find((t) => ['draft', 'queued', 'sending', 'snoozed'].includes(t.status)),
    events: () => db.select().from(schema.clientEvent).where(eq(schema.clientEvent.workspaceId, w.id)).orderBy(desc(schema.clientEvent.createdAt)),
    log: async () => (await db.select().from(schema.auditLog).where(eq(schema.auditLog.workspaceId, w.id))).map((l) => ({ action: l.action, actor: l.actor, userId: l.actorUserId, details: l.details })),
    /** Emails to this workspace's clients, not another test's. Every client of this desk has a Stripe email. */
    toClients: () => {
      const mine = new Set([...account.customers.values()].flatMap((c) => (c.email ? [c.email.toLowerCase()] : [])))
      return world.outbox.sent.filter((m) => / via Folyu" </.test(m.from) && m.to.some((a) => mine.has(a.toLowerCase())))
    },
    toOwner: () => world.outbox.sent.filter((m) => m.to.includes(email)),
  }
  return desk
}
export type Desk = Awaited<ReturnType<typeof openDesk>>
