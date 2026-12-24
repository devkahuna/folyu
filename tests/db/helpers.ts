import { schema, system } from '../../backend/src/db'
import { DEFAULT_SEQUENCE } from '@folyu/shared/types'

let n = 0
const next = () => `${++n}${Math.random().toString(36).slice(2, 8)}`

/** A workspace with the defaults a real sign-up gets. Overrides are for the case under test. */
export async function addWorkspace(o: Partial<typeof schema.workspace.$inferInsert> = {}) {
  const userId = crypto.randomUUID()
  const [w] = await system().insert(schema.workspace).values({ ownerUserId: userId, ownerEmail: `maya-${next()}@fieldwork.test`, ownerName: 'Maya Cole', companyName: 'Fieldwork', replyToEmail: 'maya@fieldwork.test', postalAddress: '12 Canal St, Suite 4, New York, NY 10013', testMode: false, ...o }).returning()
  await system().insert(schema.workspaceMember).values({ workspaceId: w!.id, userId, role: 'owner' })
  await system().insert(schema.sequenceStep).values(DEFAULT_SEQUENCE.map((s) => ({ ...s, workspaceId: w!.id })))
  await system().insert(schema.toneProfile).values({ workspaceId: w!.id, signoffName: 'Maya' })
  await system().insert(schema.subscription).values({ workspaceId: w!.id, trialEnd: new Date('2099-01-01') })
  return { ...w!, userId }
}

export async function addClient(workspaceId: string, o: Partial<typeof schema.customer.$inferInsert> = {}) {
  const [c] = await system().insert(schema.customer).values({ workspaceId, stripeCustomerId: `cus_${next()}`, name: 'Acme', contactName: 'Dana', email: 'dana@acme.test', ...o }).returning()
  return c!
}

export async function addInvoice(workspaceId: string, customerId: string, o: Partial<typeof schema.invoice.$inferInsert> = {}) {
  const key = next()
  const [i] = await system().insert(schema.invoice).values({ workspaceId, customerId, stripeInvoiceId: `in_${key}`, number: '1042', currency: 'usd', amountTotalCents: 680_000, amountRemainingCents: 680_000, dueDate: '2026-12-30', status: 'open', lineItems: [{ description: 'Phase 2 identity', amountCents: 680_000 }], pageId: `p${key}`, replyToken: `r${key}`, syncedAt: new Date(), ...o }).returning()
  return i!
}
