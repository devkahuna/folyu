import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { World } from '../../dev/world'
import { schema, system } from '../../backend/src/db'
import { verifyKey } from '../../backend/src/integrations/owner-stripe'
import { connectStripe } from '../../backend/src/use-cases/workspaces'
import { at, closeWorld, openDesk, openWorld } from './desk'

let world: World
beforeAll(async () => void (world = await openWorld()))
afterAll(() => closeWorld(world))
beforeEach(() => {
  at('2027-01-11')
  world.stripe.down = false
})

describe('the first sync', () => {
  it('learns how clients pay, puts the three largest on VIP and marks what was already late', async () => {
    const desk = await openDesk(world)
    const [acme, bright, cedar, delta] = ['Acme', 'Bright', 'Cedar', 'Delta'].map((n) => desk.client(n))
    // Acme pays around the 20th, ten days late. A worked example: 10, 9, 11 days after the due date.
    for (const [due, paid, amount] of [['2026-08-10', '2026-08-20', 300_000], ['2026-09-10', '2026-09-19', 300_000], ['2026-10-10', '2026-10-21', 300_000]] as const) {
      const i = desk.invoice(acme!, amount, due)
      world.stripe.pay(desk.account, i.id, { at: new Date(`${paid}T15:00:00Z`) })
    }
    // Bright always pays on time, and once two days late, which counts as good before Folyu
    for (const [due, paid] of [['2026-09-01', '2026-08-28'], ['2026-10-01', '2026-10-01'], ['2026-11-01', '2026-11-03'], ['2026-12-01', '2026-12-09']] as const) world.stripe.pay(desk.account, desk.invoice(bright!, 100_000, due).id, { at: new Date(`${paid}T15:00:00Z`) })
    const late = desk.invoice(acme!, 680_000, '2026-12-30')
    const early = desk.invoice(cedar!, 200_000, '2027-01-29')
    desk.invoice(delta!, 1_000, '2027-01-29')
    desk.invoice(delta!, 5_000_00, '2026-12-01', { collection: 'charge_automatically' })

    expect(await desk.sync()).toBe('done')

    const [a, b, c, d] = await Promise.all([acme!, bright!, cedar!, delta!].map(desk.clientRow))
    expect(a).toMatchObject({ usualDaysLate: 10, usualPayDay: 20, paidCount: 3, goodPayments: 0, tier: 'vip', tierSetBy: 'first_sync', totalInvoicedCents: 1_580_000 })
    expect(b).toMatchObject({ usualDaysLate: 1, goodPayments: 3, goodOnTime: 2, tier: 'vip' })
    expect(c).toMatchObject({ usualDaysLate: null, tier: 'vip' })
    expect(d).toMatchObject({ tier: 'standard', totalInvoicedCents: 1_000 })
    expect(await desk.ours(late)).toMatchObject({ lateAtConnect: true, dueDate: '2026-12-30', amountRemainingCents: 680_000 })
    expect(await desk.ours(early)).toMatchObject({ lateAtConnect: false })
    expect((await desk.touches()).map((t) => [t.step, t.tone, t.status])).toEqual([[2, 'standard', 'draft']])
  })

  it('writes one message for an invoice that was 40 days late, not four', async () => {
    const desk = await openDesk(world)
    const i = desk.invoice(desk.client('Oldco'), 100_000, '2026-12-02')
    await desk.sync()
    await desk.sync()
    expect((await desk.touches(i)).map((t) => [t.step, t.tone])).toEqual([[2, 'standard']])
  })

  it('reads past the first hundred', async () => {
    const desk = await openDesk(world)
    const c = desk.client('Many')
    for (let n = 0; n < 230; n++) desk.invoice(c, 1_000 + n, '2027-02-20')
    await desk.sync()
    const rows = await system().select().from(schema.invoice)
    expect(rows.filter((r) => r.workspaceId === desk.id)).toHaveLength(230)
  })
})

describe('every sync after that', () => {
  it('shows what was created, paid, part-paid and voided', async () => {
    const desk = await openDesk(world)
    const c = desk.client('Acme')
    const [paid, part, gone] = [desk.invoice(c, 100_000, '2026-12-30'), desk.invoice(c, 680_000, '2026-12-30'), desk.invoice(c, 50_000, '2026-12-30')]
    await desk.sync()
    expect(await desk.live(paid)).toMatchObject({ status: 'draft' })

    world.stripe.pay(desk.account, paid.id)
    world.stripe.pay(desk.account, part.id, { amount: 200_000 })
    world.stripe.close(desk.account, gone.id, 'void')
    const fresh = desk.invoice(c, 70_000, '2027-02-10')
    await desk.sync()

    expect(await desk.ours(paid)).toMatchObject({ status: 'paid', amountPaidCents: 100_000, amountRemainingCents: 0 })
    expect(await desk.live(paid)).toBeUndefined()
    expect(await desk.ours(part)).toMatchObject({ status: 'open', amountPaidCents: 200_000, amountRemainingCents: 480_000 })
    expect(await desk.live(part)).toMatchObject({ status: 'draft', facts: expect.objectContaining({ amount: '$4,800' }), changed: 'Acme has paid $2,000 so far, so this now asks for $4,800, not $6,800.' })
    expect((await desk.live(part))!.body).toContain('$4,800')
    expect(await desk.ours(gone)).toMatchObject({ status: 'void' })
    expect(await desk.live(gone)).toBeUndefined()
    expect(await desk.ours(fresh)).toMatchObject({ status: 'open' })
    expect((await system().select().from(schema.payment)).filter((p) => p.workspaceId === desk.id).map((p) => p.amountCents).sort()).toEqual([100_000, 200_000])
  })

  it('tells the owner once what came in', async () => {
    const desk = await openDesk(world)
    const i = desk.invoice(desk.client('Acme'), 680_000, '2027-01-20')
    await desk.sync()
    at('2027-01-12')
    world.stripe.pay(desk.account, i.id)
    await desk.sync()
    await desk.sync()
    const mail = desk.toOwner().filter((m) => m.subject.includes('paid'))
    expect(mail.map((m) => m.subject)).toEqual(['Acme paid $6,800'])
    expect(mail[0]!.text).toContain('Acme paid $6,800, before any message.')
  })

  it('counts an invoice that was marked paid by hand', async () => {
    const desk = await openDesk(world)
    const i = desk.invoice(desk.client('Acme'), 680_000, '2027-01-20')
    await desk.sync()
    world.stripe.pay(desk.account, i.id, { byHand: true })
    await desk.sync()
    expect(await desk.ours(i)).toMatchObject({ status: 'paid', amountPaidCents: 680_000 })
  })

  it('waits while a payment is on its way, and starts again if it bounces', async () => {
    const desk = await openDesk(world)
    const i = desk.invoice(desk.client('Acme'), 680_000, '2026-12-30')
    await desk.sync()
    world.stripe.pay(desk.account, i.id, { processing: true })
    await desk.sync()
    expect(await desk.ours(i)).toMatchObject({ paymentProcessing: true, status: 'open' })
    expect(await desk.live(i)).toBeUndefined()
    world.stripe.settle(desk.account, i.id, false)
    await desk.sync()
    expect(await desk.live(i)).toMatchObject({ status: 'draft' })
  })

  it('says so when Stripe is down, keeps everything, and picks up again', async () => {
    const desk = await openDesk(world)
    const i = desk.invoice(desk.client('Acme'), 680_000, '2026-12-30')
    await desk.sync()
    world.stripe.down = true
    expect(await desk.sync()).toBe('unreachable')
    expect(await desk.live(i)).toMatchObject({ status: 'draft' })
    world.stripe.down = false
    expect(await desk.sync()).toBe('done')
  })

  it('stops and writes to the owner when the key no longer works', async () => {
    const desk = await openDesk(world)
    await desk.sync()
    desk.account.keys.get(desk.key)!.working = false
    expect(await desk.sync()).toBe('revoked')
    expect(await desk.sync()).toBe('revoked')
    expect(desk.toOwner().map((m) => m.subject)).toEqual(['Folyu can’t read your Stripe any more'])
  })

  it('leaves other currencies alone', async () => {
    const desk = await openDesk(world)
    const c = desk.client('Acme')
    desk.invoice(c, 100_000, '2026-12-30')
    desk.invoice(c, 100_000, '2026-12-30')
    const euros = desk.invoice(c, 900_000, '2026-12-30', { currency: 'eur' })
    await desk.sync()
    expect((await desk.workspace()).currency).toBe('usd')
    expect(await desk.live(euros)).toBeUndefined()
  })

  it('keeps a contact and an address the owner typed in', async () => {
    const desk = await openDesk(world)
    const c = desk.client('Acme', 'billing@acme.test', null)
    desk.invoice(c, 100_000, '2026-12-30')
    await desk.sync()
    expect(await desk.clientRow(c)).toMatchObject({ contactName: null, email: 'billing@acme.test' })
    await desk.setClient(c, { contactName: 'Dana', contactByOwner: true, email: 'dana@acme.test', emailByOwner: true })
    await desk.sync()
    expect(await desk.clientRow(c)).toMatchObject({ contactName: 'Dana', email: 'dana@acme.test' })
  })
})

describe('a pasted key', () => {
  const refused = async (key: string) => {
    const check = await verifyKey(key)
    return check.ok ? 'accepted' : check.problem
  }
  it('is refused with a fix when it’s the wrong one', async () => {
    const { account } = world.stripe.addAccount('Keys')
    const give = (key: string, p: Partial<{ invoices: 'read' | 'write' | 'none'; customers: 'read' | 'write' | 'none'; intents: 'read' | 'write' | 'none' }>) => account.keys.set(key, { invoices: 'read', customers: 'read', intents: 'read', working: true, ...p })
    give('rk_test_missingintents', { intents: 'none' })
    give('rk_test_missingtwo0000', { intents: 'none', customers: 'none' })
    give('rk_test_canwrite000000', { invoices: 'write' })
    expect(await refused('sk_test_abcdefghijk')).toBe('This key can move money. Create a read-only one instead.')
    expect(await refused('pk_test_abcdefghijk')).toContain('publishable key')
    expect(await refused('hello')).toContain('starts with rk_')
    expect(await refused('rk_test_nosuchkey000')).toContain('Stripe doesn’t know this key')
    expect(await refused('rk_test_missingintents')).toContain('can’t read PaymentIntents')
    expect(await refused('rk_test_missingtwo0000')).toContain('can’t read Customers or PaymentIntents')
    expect(await refused('rk_test_canwrite000000')).toContain('can change things')
    world.stripe.down = true
    expect(await refused('rk_test_missingintents')).toContain('couldn’t reach Stripe')
  })

  it('is refused in production when it’s a test key', async () => {
    const [local, node] = [process.env.LOCAL_STACK, process.env.NODE_ENV]
    process.env.NODE_ENV = 'production'
    delete process.env.LOCAL_STACK
    try {
      expect(await refused('rk_test_abcdefghijkl')).toContain('That’s a test key')
    } finally {
      if (local === undefined) delete process.env.LOCAL_STACK
      else process.env.LOCAL_STACK = local
      process.env.NODE_ENV = node
    }
  })

  it('is stored encrypted, bound to its workspace, and shows the account’s name', async () => {
    const desk = await openDesk(world)
    desk.invoice(desk.client('Acme'), 1_000, '2027-02-01')
    expect(await connectStripe(desk.who, `  ${desk.key}\n`)).toEqual({ ok: true, accountName: 'Fieldwork LLC' })
    const row = (await system().select().from(schema.stripeConnection)).find((c) => c.workspaceId === desk.id)!
    expect(JSON.stringify(row)).not.toContain(desk.key)
    expect(JSON.stringify(await desk.log())).not.toContain(desk.key)
    expect(row.accountName).toBe('Fieldwork LLC')
  })
})
