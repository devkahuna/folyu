import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest'
import { asOwner, closeDb, schema, system } from '../../backend/src/db'
import { addClient, addInvoice, addWorkspace } from './helpers'

process.env.DATABASE_URL = inject('databaseUrl')
afterAll(closeDb)

/** Tables an owner never reads, and why. Everything else must be readable by its members only. */
const SERVER_ONLY = ['audit_lead', 'rate_limit', 'webhook_event', 'owner_email', 'event']

describe('one workspace can’t see or change another', () => {
  let mine: Awaited<ReturnType<typeof addWorkspace>>
  let theirs: Awaited<ReturnType<typeof addWorkspace>>
  const tables = async () => (await system().execute<{ t: string }>(sql`select tablename as t from pg_tables where schemaname = 'app' order by 1`)).map((r) => r.t)

  beforeAll(async () => {
    mine = await addWorkspace()
    theirs = await addWorkspace()
    for (const w of [mine, theirs]) {
      const customer = await addClient(w.id)
      const invoice = await addInvoice(w.id, customer.id)
      await system().insert(schema.touch).values({ workspaceId: w.id, invoiceId: invoice.id, customerId: customer.id, step: 1, tone: 'friendly', subject: 's', body: 'b', facts: { amount: '$1', daysLate: 1, payBy: null }, source: 'template', dueOn: '2027-01-02', earliest: '2027-01-02', idempotencyKey: `t-${w.id}` })
      await system().insert(schema.clientEvent).values({ workspaceId: w.id, invoiceId: invoice.id, type: 'problem', source: 'page' })
      await system().insert(schema.payment).values({ workspaceId: w.id, invoiceId: invoice.id, stripePaymentId: 'inpay_1', amountCents: 5, currency: 'usd', paidAt: new Date() })
      await system().insert(schema.auditLog).values({ workspaceId: w.id, actor: 'owner', action: 'x', entity: 'y' })
      await system().insert(schema.suppression).values([{ workspaceId: w.id, email: 'a@x.test', reason: 'client_asked' }, { workspaceId: w.id, email: 'b@x.test', reason: 'bounce' }])
      await system().insert(schema.stripeConnection).values({ workspaceId: w.id, encryptedKey: 'secret', livemode: false, checkedAt: new Date() })
      await system().insert(schema.workspaceLogo).values({ workspaceId: w.id, mime: 'image/png', bytes: Buffer.from('x') })
      await system().insert(schema.event).values({ workspaceId: w.id, name: 'x' })
      await system().insert(schema.ownerEmail).values({ workspaceId: w.id, key: 'x' })
    }
  })

  it('has row-level security on every table', async () => {
    const open = await system().execute<{ relname: string }>(sql`select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'app' and relkind = 'r' and not relrowsecurity`)
    expect(open.map((r) => r.relname)).toEqual([])
  })

  it('shows members their own rows and nothing else, table by table', async () => {
    for (const table of await tables()) {
      const column = table === 'workspace' ? 'id' : 'workspace_id'
      if (SERVER_ONLY.includes(table)) {
        await expect(asOwner(mine.userId, (db) => db.execute(sql`select count(*) from app.${sql.identifier(table)}`)), table).rejects.toThrow()
        continue
      }
      const seen = await asOwner(mine.userId, (db) => db.execute<{ w: string }>(sql`select ${sql.identifier(column)} as w from app.${sql.identifier(table)}`))
      expect(seen.length, `${table} has rows to test with`).toBeGreaterThan(0)
      expect(new Set(seen.map((r) => r.w)), table).toEqual(new Set([mine.id]))
    }
    const paid = await asOwner(mine.userId, (db) => db.select().from(schema.attribution))
    expect(new Set(paid.map((p) => p.workspaceId))).toEqual(new Set([mine.id]))
  })

  it('shows a stranger nothing at all', async () => {
    for (const table of (await tables()).filter((t) => !SERVER_ONLY.includes(t))) {
      const rows = await asOwner(crypto.randomUUID(), (db) => db.execute(sql`select 1 from app.${sql.identifier(table)}`))
      expect(rows.length, table).toBe(0)
    }
  })

  it('can’t change, add to or move rows into another workspace', async () => {
    const changed = await asOwner(mine.userId, (db) => db.update(schema.customer).set({ muted: true }).returning({ w: schema.customer.workspaceId }))
    expect(new Set(changed.map((c) => c.w))).toEqual(new Set([mine.id]))
    await expect(asOwner(mine.userId, (db) => db.insert(schema.auditLog).values({ workspaceId: theirs.id, actor: 'owner', action: 'x', entity: 'y' }))).rejects.toThrow()
    await expect(asOwner(mine.userId, (db) => db.update(schema.touch).set({ workspaceId: theirs.id }))).rejects.toThrow()
  })

  it('keeps the encrypted key, the plan, Test Mode and amounts out of reach of owner pages', async () => {
    await expect(asOwner(mine.userId, (db) => db.select({ k: schema.stripeConnection.encryptedKey }).from(schema.stripeConnection))).rejects.toThrow()
    await expect(asOwner(mine.userId, (db) => db.update(schema.workspace).set({ planStatus: 'active' }))).rejects.toThrow()
    await expect(asOwner(mine.userId, (db) => db.update(schema.workspace).set({ testMode: false }))).rejects.toThrow()
    await expect(asOwner(mine.userId, (db) => db.update(schema.invoice).set({ amountRemainingCents: 0 }))).rejects.toThrow()
    await expect(asOwner(mine.userId, (db) => db.delete(schema.auditLog))).rejects.toThrow()
  })

  it('lets an owner undo a bounce, but not what a client asked for', async () => {
    await asOwner(mine.userId, (db) => db.delete(schema.suppression))
    const left = await system().select().from(schema.suppression)
    expect(left.filter((s) => s.workspaceId === mine.id).map((s) => s.reason)).toEqual(['client_asked'])
    expect(left.filter((s) => s.workspaceId === theirs.id)).toHaveLength(2)
  })

  it('gives the connection back clean, so the next request isn’t signed in as someone', async () => {
    await asOwner(mine.userId, async () => {})
    const [row] = await system().execute<{ who: string; claims: string }>(sql`select current_user as who, coalesce(current_setting('request.jwt.claims', true), '') as claims`)
    expect(row).toEqual({ who: 'postgres', claims: '' })
  })
})

describe('the database’s own locks', () => {
  it('refuses to queue, send or record a Firm or Final message without the owner', async () => {
    const w = await addWorkspace()
    const customer = await addClient(w.id)
    for (const tone of ['firm', 'final'] as const) for (const status of ['queued', 'sending', 'sent'] as const) {
      const invoice = await addInvoice(w.id, customer.id)
      const row = { workspaceId: w.id, invoiceId: invoice.id, customerId: customer.id, step: 3, tone, status, subject: 's', body: 'b', facts: { amount: '$1', daysLate: 1, payBy: null }, source: 'template' as const, dueOn: '2027-01-02', earliest: '2027-01-02', approvedAt: new Date(), scheduledFor: new Date(), idempotencyKey: crypto.randomUUID() }
      await expect(system().insert(schema.touch).values({ ...row, approvedBy: 'dial' }), `${tone} ${status}`).rejects.toThrow()
      await expect(system().insert(schema.touch).values({ ...row, approvedBy: 'owner' })).rejects.toThrow() // no person named
      await system().insert(schema.touch).values({ ...row, approvedBy: 'owner', actorUserId: w.userId })
    }
  })

  it('allows one live message per invoice', async () => {
    const w = await addWorkspace()
    const invoice = await addInvoice(w.id, (await addClient(w.id)).id)
    const row = () => ({ workspaceId: w.id, invoiceId: invoice.id, customerId: invoice.customerId, step: 1, tone: 'friendly' as const, subject: 's', body: 'b', facts: { amount: '$1', daysLate: 1, payBy: null }, source: 'template' as const, dueOn: '2027-01-02', earliest: '2027-01-02', idempotencyKey: crypto.randomUUID() })
    await system().insert(schema.touch).values(row())
    await expect(system().insert(schema.touch).values(row())).rejects.toThrow()
    await system().insert(schema.touch).values({ ...row(), status: 'aborted' })
  })
})
