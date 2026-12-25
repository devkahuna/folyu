import { and, eq } from 'drizzle-orm'
import sharp from 'sharp'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { World } from '../../dev/world'
import { readMeasures, report } from '../../backend/scripts/metrics'
import { schema, system } from '../../backend/src/db'
import { addDays } from '@folyu/shared/dates'
import { nextBusinessDay } from '../../backend/src/domain/business-time'
import { listClients, loadClient, loadInvoicePage, saveContact, setSwitch, turnDial } from '../../backend/src/use-cases/clients'
import { approve } from '../../backend/src/use-cases/decide'
import { dispatchDue } from '../../backend/src/use-cases/dispatch'
import { saveEdit } from '../../backend/src/use-cases/drafts'
import { loadMessage, sendTest } from '../../backend/src/use-cases/editor'
import { clearOld } from '../../backend/src/use-cases/health'
import { loadInbox } from '../../backend/src/use-cases/inbox'
import { saveLead } from '../../backend/src/use-cases/leads'
import { allow } from '../../backend/src/use-cases/rate-limit'
import { allowAddress, loadSettings, saveCompany, saveLimits, saveLook, saveTimes, saveVoice, stopAddressByOwner } from '../../backend/src/use-cases/settings'
import { startSync } from '../../backend/src/use-cases/start'
import { workspacesToSync } from '../../backend/src/use-cases/sync'
import { at, closeWorld, later, openDesk, openWorld } from './desk'

/** The measures look at the last 30 days by the database's own clock, so this one test runs close to today. */
const DAY = nextBusinessDay(new Date(Date.now() - 5 * 86_400_000).toISOString().slice(0, 10))
const day = (n: number) => addDays(DAY, n)

/** What the pages do, as the signed-in owner, with row-level security on. */
let world: World
beforeAll(async () => {
  world = await openWorld()
})
afterAll(() => closeWorld(world))
beforeEach(() => {
  at('2027-01-11')
  world.outbox.sent = []
})

describe('clients', () => {
  it('lists what each one owes, and never adds up two currencies', async () => {
    const desk = await openDesk(world)
    const [acme, fernweh, quiet] = [desk.client('Acme'), desk.client('Fernweh'), desk.client('Quiet Co')]
    desk.invoice(acme, 680_000, '2026-12-30')
    desk.invoice(acme, 100_000, '2027-02-01')
    desk.invoice(acme, 50_000, '2027-01-05', { currency: 'eur' })
    desk.invoice(fernweh, 180_000, '2027-01-02', { currency: 'eur' })
    void quiet
    await desk.sync()
    const { rows } = await desk.asOwner(async (db) => listClients(db, await desk.workspace()))
    const row = (name: string) => rows.find((r) => r.name === name)!
    expect(row('Acme')).toMatchObject({ open: '$7,800.00 and €500.00', openCount: 3, late: '12 days late' })
    expect(row('Fernweh')).toMatchObject({ open: '€1,800.00', late: '9 days late' })
  })

  it('keeps the contact the owner typed, whatever Stripe says later', async () => {
    const desk = await openDesk(world)
    const acme = desk.client('Acme')
    desk.invoice(acme, 680_000, '2026-12-30')
    await desk.sync()
    const c = await desk.clientRow(acme)
    const save = (contactName: string, email: string, cc = '') => desk.asOwner((db) => saveContact(db, desk.who, c.id, { contactName, email, cc }))
    expect(await save('Sam', 'not an address')).toMatchObject({ ok: false, field: 'email' })
    expect(await save('Sam', 'sam@acme.test', 'a@acme.test, nope')).toMatchObject({ ok: false, field: 'cc' })
    expect(await save('Sam Field', ' Sam@Acme.test ', 'books@acme.test')).toMatchObject({ ok: true })
    acme.email = 'someone.else@acme.test'
    await desk.sync()
    expect(await desk.clientRow(acme)).toMatchObject({ contactName: 'Sam Field', email: 'sam@acme.test', ccEmails: ['books@acme.test'] })
  })

  it('turns the Dial, mutes, and tells the story of a client and an invoice', async () => {
    const desk = await openDesk(world)
    const acme = desk.client('Acme')
    const invoice = desk.invoice(acme, 680_000, '2027-01-07')
    await desk.sync()
    const c = await desk.clientRow(acme)
    expect(await desk.asOwner((db) => turnDial(db, desk.who, c.id, 'standard'))).toMatchObject({ ok: true })
    const t = (await desk.live(invoice))!
    await desk.asOwner((db) => approve(db, desk.who, { touchId: t.id, version: t.version }))
    later(20)
    await dispatchDue()
    const view = (await desk.asOwner(async (db) => loadClient(db, await desk.workspace(), c.id)))!
    expect(view).toMatchObject({ tier: 'standard', approvals: 1, muted: false })
    expect(view.happened.map((h) => h.text).join(' ')).toMatch(/friendly/i)
    const page = (await desk.asOwner(async (db) => loadInvoicePage(db, await desk.workspace(), (await desk.ours(invoice)).id)))!
    expect(page).toMatchObject({ status: 'Open in Stripe', open: true })
    expect(page.line!.stops[0]).toMatchObject({ state: 'sent' })
    await desk.asOwner((db) => setSwitch(db, desk.who, c.id, 'muted', true))
    expect((await desk.asOwner(async (db) => loadInvoicePage(db, await desk.workspace(), (await desk.ours(invoice)).id)))!.standing.text).toBe('Muted')
  })
})

describe('the editor', () => {
  it('shows the email as the client will see it, and sends a test to nobody but the owner', async () => {
    const desk = await openDesk(world)
    const invoice = desk.invoice(desk.client('Acme'), 680_000, '2026-12-30')
    await desk.sync()
    const t = (await desk.live(invoice))!
    const m = (await desk.asOwner(async (db) => loadMessage(db, await desk.workspace(), t.id)))!
    expect(m).toMatchObject({ from: 'Maya Cole (Fieldwork) via Folyu', to: 'dana@acme.test', footer: ['Fieldwork', '12 Canal St, Suite 4', 'New York, NY 10013'] })
    expect(await desk.asOwner(async (db) => sendTest(db, await desk.workspace(), desk.who, t.id, { subject: 'Mine', before: 'Hi Dana,\n\nMy own words.', after: 'Maya' }))).toEqual({ ok: true, text: `Sent to ${desk.email}.` })
    expect(world.outbox.sent).toHaveLength(1)
    expect(world.outbox.sent[0]).toMatchObject({ to: [desk.email], cc: [], subject: '[Test] Mine' })
    expect(await desk.live(invoice)).toMatchObject({ status: 'draft', version: t.version })
    expect((await desk.log()).map((l) => l.action)).toContain('test_sent')
  })

  it('finds nothing for somebody else’s message', async () => {
    const [mine, theirs] = [await openDesk(world), await openDesk(world)]
    const invoice = theirs.invoice(theirs.client('Acme'), 680_000, '2026-12-30')
    await theirs.sync()
    const t = (await theirs.live(invoice))!
    expect(await mine.asOwner(async (db) => loadMessage(db, await mine.workspace(), t.id))).toBeNull()
    expect(await mine.asOwner(async (db) => sendTest(db, await mine.workspace(), mine.who, t.id, { subject: 'x', before: 'y', after: '' }))).toMatchObject({ ok: false })
    expect(await mine.asOwner(async (db) => loadClient(db, await theirs.workspace(), t.customerId))).toBeNull()
    expect(world.outbox.sent).toHaveLength(0)
  })
})

const EMAIL = 'Hey Sam,\n\nJust checking in on the March invoice. No stress, but could you tell me when it’s going out?\n\nCheers,\nMaya'

describe('settings', () => {
  it('save and load again, and say what’s wrong at the field', async () => {
    const desk = await openDesk(world)
    const { who } = desk
    const as = desk.asOwner
    expect(await as((db) => saveCompany(db, who, { companyName: ' ', ownerName: 'Maya', postalAddress: 'x', replyToEmail: 'nope' }))).toMatchObject({ ok: false, problems: { companyName: expect.any(String), postalAddress: expect.any(String), replyToEmail: expect.any(String) } })
    expect(await as((db) => saveCompany(db, who, { companyName: 'Fieldwork', ownerName: 'Maya  Cole', postalAddress: '1 Main St\r\nAustin, TX 78701', replyToEmail: 'Money@Fieldwork.test' }))).toEqual({ ok: true })
    expect(await as((db) => saveTimes(db, who, { timezone: 'Mars/Base', start: '18:00', end: '09:00', undoMinutes: '500', days: ['3', '3', '8', '21', '35'] }))).toMatchObject({ ok: false, problems: { timezone: expect.any(String), hours: expect.any(String), undoMinutes: expect.any(String), days: expect.any(String) } })
    expect(await as((db) => saveTimes(db, who, { timezone: 'America/Chicago', start: '08:30', end: '16:00', undoMinutes: '30', days: ['2', '4', '12', '24', '40'] }))).toEqual({ ok: true })
    expect(await as((db) => saveLimits(db, who, { amountLimit: 'lots', canPauseWork: true, lateFeePolicy: '' }))).toMatchObject({ ok: false })
    expect(await as((db) => saveLimits(db, who, { amountLimit: '7,500.50', canPauseWork: true, lateFeePolicy: '1.5% a month after 30 days, as agreed in our contract.' }))).toEqual({ ok: true })
    expect(await as((db) => saveVoice(db, who, { signoff: 'M.', examples: [EMAIL, '  '] }))).toEqual({ ok: true })
    const v = await as(async (db) => loadSettings(db, await desk.workspace()))
    expect(v.workspace).toMatchObject({ companyName: 'Fieldwork', ownerName: 'Maya Cole', postalAddress: '1 Main St\nAustin, TX 78701', replyToEmail: 'money@fieldwork.test', timezone: 'America/Chicago', businessHours: { start: '08:30', end: '16:00' }, undoMinutes: 30, amountLimitCents: 750_050, canPauseWork: true })
    expect(v).toMatchObject({ signoff: 'M.', examples: [EMAIL] })
    expect(v.sequence.map((s) => s.offsetDays)).toEqual([-2, 4, 12, 24, 40])
    expect((await desk.log()).filter((l) => l.action === 'settings_changed')).toHaveLength(4)
  })

  it('takes the timezone from the browser once, and not from one that hides it', async () => {
    const desk = await openDesk(world, { setupDoneAt: null })
    const save = (timezone: string) => desk.asOwner((db) => saveCompany(db, desk.who, { companyName: 'Fieldwork', ownerName: 'Maya', postalAddress: '1 Main St, Austin, TX', timezone }))
    await save('UTC')
    expect((await desk.workspace()).timezone).toBe('America/New_York')
    await save('Africa/Lagos')
    expect((await desk.workspace()).timezone).toBe('Africa/Lagos')
    await system().update(schema.workspace).set({ setupDoneAt: new Date() }).where(eq(schema.workspace.id, desk.id))
    await save('Asia/Tokyo')
    expect((await desk.workspace()).timezone).toBe('Africa/Lagos')
  })

  it('redraws a logo as a small picture, and refuses what isn’t one', async () => {
    const desk = await openDesk(world)
    const look = (logo: Buffer | null, brandColor = '#1F4E8C', removeLogo = false) => desk.asOwner((db) => saveLook(db, desk.who, { brandColor, logo, removeLogo }))
    const big = await sharp({ create: { width: 2000, height: 900, channels: 4, background: '#1F4E8C' } }).composite([{ input: Buffer.from('<svg width="400" height="400"><circle cx="200" cy="200" r="180" fill="#fff"/></svg>') }]).png().toBuffer()
    expect(await look(big)).toEqual({ ok: true })
    const [saved] = await desk.asOwner((db) => db.select().from(schema.workspaceLogo).where(eq(schema.workspaceLogo.workspaceId, desk.id)))
    const { width, height, format } = await sharp(saved!.bytes).metadata()
    expect(format).toBe('png')
    expect(width! <= 480 && height! <= 160).toBe(true)
    expect(await look(Buffer.from('<script>alert(1)</script>'))).toMatchObject({ ok: false, problems: { logo: expect.any(String) } })
    expect(await look(null, 'blue')).toMatchObject({ ok: false, problems: { brandColor: expect.any(String) } })
    expect(await look(null, '', true)).toEqual({ ok: true })
    expect(await desk.workspace()).toMatchObject({ brandColor: null, logoVersion: null })
  })

  it('stops an address and allows it again, but not one that asked us to stop', async () => {
    const desk = await openDesk(world)
    const find = async (email: string) => (await system().select().from(schema.suppression).where(and(eq(schema.suppression.workspaceId, desk.id), eq(schema.suppression.email, email))))[0]
    expect(await desk.asOwner((db) => stopAddressByOwner(db, desk.who, 'Dana@Acme.test'))).toEqual({ ok: true })
    expect(await desk.asOwner((db) => stopAddressByOwner(db, desk.who, 'dana@acme.test'))).toMatchObject({ ok: false })
    expect(await desk.asOwner(async (db) => allowAddress(db, desk.who, (await find('dana@acme.test'))!.id))).toEqual({ ok: true })
    await system().insert(schema.suppression).values({ workspaceId: desk.id, email: 'sam@acme.test', reason: 'client_asked' })
    expect(await desk.asOwner(async (db) => allowAddress(db, desk.who, (await find('sam@acme.test'))!.id))).toMatchObject({ ok: false })
    expect(await find('sam@acme.test')).toBeDefined()
  })
})

describe('the inbox', () => {
  it('counts the week, says what’s overdue, and shows nothing of another agency', async () => {
    const [mine, theirs] = [await openDesk(world), await openDesk(world)]
    mine.invoice(mine.client('Acme'), 680_000, '2026-12-30')
    theirs.invoice(theirs.client('Secret Client'), 999_900, '2026-12-01')
    await mine.sync()
    await theirs.sync()
    const inbox = await mine.asOwner(async (db) => loadInbox(db, await mine.workspace()))
    expect(inbox).toMatchObject({ left: 1, done: 0, openInvoices: 1, overdue: { count: 1, amount: '$6,800.00' } })
    expect(inbox.groups[0]!.cards[0]!.text[0]).toBe('Hi Dana,')
    expect(JSON.stringify(inbox)).not.toContain('Secret Client')
  })
})

describe('around the edges', () => {
  it('saves a request for an audit and passes it on', async () => {
    process.env.LEADS_TO = 'hello@folyu.test'
    expect(await saveLead({ email: 'x', company: 'Studio North', amount: 'over $50,000' })).toMatchObject({ ok: false, field: 'email' })
    expect(await saveLead({ email: 'ada@north.test', company: ' ', amount: 'over $50,000' })).toMatchObject({ ok: false, field: 'company' })
    expect(await saveLead({ email: 'Ada@North.test', company: 'Studio  North', amount: 'over $50,000' })).toEqual({ ok: true })
    const [lead] = await system().select().from(schema.auditLead).where(eq(schema.auditLead.email, 'ada@north.test'))
    expect(lead).toMatchObject({ company: 'Studio North', roughOverdue: 'over $50,000' })
    expect(world.outbox.sent[0]).toMatchObject({ to: ['hello@folyu.test'], replyTo: ['ada@north.test'], subject: 'Audit request from Studio North' })
    at('2028-01-20')
    await clearOld()
    expect(await system().select().from(schema.auditLead).where(eq(schema.auditLead.email, 'ada@north.test'))).toHaveLength(0)
  })

  it('counts tries in a window of time, without keeping who it was', async () => {
    const tries = async () => [await allow('page', '203.0.113.9', 2, 10), await allow('page', '203.0.113.9', 2, 10), await allow('page', '203.0.113.9', 2, 10)]
    expect(await tries()).toEqual([true, true, false])
    expect(await allow('page', '203.0.113.10', 2, 10)).toBe(true)
    // The front page's form counts too before the key is set, and still keeps no address
    const key = process.env.ENCRYPTION_KEY
    delete process.env.ENCRYPTION_KEY
    expect([await allow('lead', '203.0.113.9', 1, 10), await allow('lead', '203.0.113.9', 1, 10)]).toEqual([true, false])
    process.env.ENCRYPTION_KEY = key
    expect(JSON.stringify(await system().select().from(schema.rateLimit))).not.toContain('203.0.113')
    later(11)
    expect(await allow('page', '203.0.113.9', 2, 10)).toBe(true)
    expect(JSON.stringify(await system().select().from(schema.rateLimit))).not.toContain('203.0.113')
  })

  it('asks for a sync, which the job that runs every minute picks up', async () => {
    const desk = await openDesk(world)
    await desk.sync()
    expect(await workspacesToSync({ wanted: true })).not.toContain(desk.id)
    later(1)
    await startSync(desk.id)
    expect(await workspacesToSync({ wanted: true })).toContain(desk.id)
  })
})

describe('the measures in PRD §16', () => {
  it('add up from what really happened', async () => {
    const before = await readMeasures(process.env.DATABASE_URL!)
    at(DAY)
    const desk = await openDesk(world, { wentLiveAt: new Date() })
    const [acme, bright] = [desk.client('Acme'), desk.client('Bright')]
    const [paid, open] = [desk.invoice(acme, 680_000, day(-5)), desk.invoice(bright, 125_000, day(-4))]
    await desk.sync()
    for (const i of [paid, open]) {
      const t = (await desk.live(i))!
      if (i === open) await desk.asOwner((db) => saveEdit(db, { ...desk.who, touchId: t.id, version: t.version, subject: t.subject, before: 'Hi Dana,\n\nA small nudge from me.', after: 'Maya', keepThreat: false }))
      const now = (await desk.live(i))!
      await desk.asOwner((db) => approve(db, desk.who, { touchId: now.id, version: now.version }))
    }
    later(20)
    await dispatchDue()
    later(24 * 60)
    world.stripe.pay(desk.account, paid.id)
    await desk.sync()
    const after = await readMeasures(process.env.DATABASE_URL!)
    expect(after.sent! - before.sent!).toBe(2)
    expect(after.workspaces! - before.workspaces!).toBe(1)
    expect(after).toMatchObject({ doubles: 0, after_paid: 0 })
    expect(after.edited).toBeGreaterThan(0)
    expect(report(after)).toContain('Sent about a paid invoice, ever                 0\n')
    expect(report({ ...after, doubles: 1 })).toContain('STOP SENDING')
  })
})
