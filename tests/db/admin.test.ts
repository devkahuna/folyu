import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { World } from '../../dev/world'
import { schema, system } from '../../backend/src/db'
import { adminOverview, adminWorkspace } from '../../backend/src/use-cases/admin'
import { at, closeWorld, openDesk, openWorld } from './desk'

const ADMIN = 'admin@folyu.test'
let world: World

beforeAll(async () => void (world = await openWorld()))
afterAll(() => closeWorld(world))
beforeEach(() => at('2027-01-11'))

describe('the admin view', () => {
  it('lists every workspace for an allowlisted address, and refuses everyone else', async () => {
    const desk = await openDesk(world)
    const overview = await adminOverview(ADMIN)
    expect(overview.totals.workspaces).toBeGreaterThanOrEqual(1)
    expect(overview.workspaces.find((w) => w.id === desk.id)).toMatchObject({
      ownerEmail: desk.email,
      companyName: 'Fieldwork',
      planStatus: 'trialing',
      testMode: false,
    })
    expect(overview.workspaces.find((w) => w.id === desk.id)!.lastActivityAt).toBeInstanceOf(Date)
    await expect(adminOverview('maya@fieldwork.test')).rejects.toThrow('Not a Folyu admin')
    await expect(adminWorkspace('maya@fieldwork.test', desk.id)).rejects.toThrow('Not a Folyu admin')
  })

  it('searches owners and companies without changing the totals', async () => {
    const desk = await openDesk(world)
    const all = await adminOverview(ADMIN)
    const found = await adminOverview(ADMIN, desk.email.slice(0, 14).toUpperCase())
    expect(found.workspaces.some((w) => w.id === desk.id)).toBe(true)
    expect(found.workspaces.every((w) => [w.id, w.ownerEmail, w.ownerName, w.companyName].some((value) => value.toLowerCase().includes(desk.email.slice(0, 14).toLowerCase())))).toBe(true)
    expect(found.totals.workspaces).toBe(all.totals.workspaces)
    expect((await adminOverview(ADMIN, 'no-workspace-has-this-string')).workspaces).toEqual([])
  })

  it('shows one workspace without the Stripe key, with its clients, messages and history', async () => {
    const desk = await openDesk(world)
    const client = desk.client('Acme')
    desk.invoice(client, 680_000, '2026-12-30', { number: '1042', lines: [{ description: 'Phase 2 identity', amount: 680_000 }] })
    await desk.sync()
    const detail = await adminWorkspace(ADMIN, desk.id)
    expect(detail).not.toBeNull()
    expect(detail!.workspace.ownerEmail).toBe(desk.email)
    expect(detail!.counts).toMatchObject({ customers: 1, invoices: 1, openInvoices: 1, openCents: 680_000, sent: 0 })
    expect(detail!.clients).toEqual([expect.objectContaining({ name: 'Acme', email: 'dana@acme.test', openCount: 1, openCents: 680_000 })])
    expect(detail!.messages).toEqual([expect.objectContaining({ subject: expect.stringContaining('1042'), customerName: 'Acme' })])
    expect(detail!.actions.some((action) => action.action === 'workspace_created')).toBe(true)
    expect(detail!.usage.some((item) => item.name === 'signed_up')).toBe(true)
    expect(JSON.stringify(detail)).not.toContain('encryptedKey')
    expect(JSON.stringify(detail)).not.toContain(desk.key)
    expect(await adminWorkspace(ADMIN, 'not-a-uuid')).toBeNull()
    expect(await adminWorkspace(ADMIN, crypto.randomUUID())).toBeNull()
    const [led] = await system().insert(schema.auditLead).values({ email: 'lead@acme.test', company: 'Acme', roughOverdue: '$5,000–$20,000' }).returning()
    expect(led).toBeTruthy()
    expect((await adminOverview(ADMIN)).leads.some((lead) => lead.email === 'lead@acme.test')).toBe(true)
  })
})
