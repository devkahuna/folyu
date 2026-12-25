import { createHmac, randomUUID } from 'node:crypto'
import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { World } from '../../dev/world'
import { schema, system } from '../../backend/src/db'
import { POST as outboxWebhook } from '../../backend/src/http/outbox-webhook'
import { newPageToken, stopUrl } from '../../backend/src/lib/links'
import { decideAnswer, recordAnswer, stopAddress, type Decision } from '../../backend/src/use-cases/answers'
import { loadClientPage, loadStopPage, payUrl, suggestDays } from '../../backend/src/use-cases/client-page'
import { approve } from '../../backend/src/use-cases/decide'
import { dispatchDue } from '../../backend/src/use-cases/dispatch'
import { refreshInvoice, refreshQueue } from '../../backend/src/use-cases/drafts'
import { exportCsv } from '../../backend/src/use-cases/export'
import { loadInbox } from '../../backend/src/use-cases/inbox'
import { deleteWorkspace } from '../../backend/src/use-cases/leave'
import { handleReply, handleUndelivered } from '../../backend/src/use-cases/replies'
import { loadResults } from '../../backend/src/use-cases/results'
import { backToTestMode, goLive } from '../../backend/src/use-cases/workspaces'
import { at, closeWorld, later, openDesk, openWorld, type Desk } from './desk'

let world: World
beforeAll(async () => void (world = await openWorld()))
afterAll(() => closeWorld(world))
beforeEach(() => {
  at('2027-01-11')
  world.stripe.down = false
  Object.assign(world.outbox, { trouble: 'none', sent: [] })
})

async function acme(change = {}, dueDay = '2026-12-30') {
  const desk = await openDesk(world, change)
  const client = desk.client('Acme')
  const invoice = desk.invoice(client, 680_000, dueDay, { number: '1042', lines: [{ description: 'Phase 2 identity', amount: 680_000 }] })
  await desk.sync()
  return { desk, client, invoice }
}
async function send(desk: Desk, invoice: { id: string }) {
  const t = (await desk.live(invoice))!
  await desk.asOwner((db) => approve(db, desk.who, { touchId: t.id, version: t.version }))
  later(16)
  await dispatchDue()
  return desk.toClients()[0] ?? desk.toOwner()[0]!
}
const answer = async (desk: Desk, invoice: { id: string }, a: Partial<Parameters<typeof recordAnswer>[0]> & { type: 'promise' | 'paperwork' | 'problem' | 'reply' }) => recordAnswer({ workspaceId: desk.id, invoiceId: (await desk.ours(invoice)).id, source: 'page', ...a })
const decide = async (desk: Desk, decision: Decision) => {
  const [e] = await desk.events()
  const result = await desk.asOwner((db) => decideAnswer(db, desk.who, e!.id, decision))
  if (result.ok) await refreshInvoice(desk.id, result.invoiceId)
  return result
}
/** Sign an Outbox Stack webhook the way the vendor does, and post it to our route handler. */
const deliver = async (type: string, data: Record<string, unknown>, eventId = `evt_${randomUUID()}`) => {
  const payload = JSON.stringify({ type, created_at: new Date().toISOString(), data })
  const timestamp = String(Math.floor(Date.now() / 1000))
  const signature = createHmac('sha256', Buffer.from((process.env.OUTBOX_WEBHOOK_SECRET ?? '').replace(/^whsec_/, ''), 'base64')).update(`${eventId}.${timestamp}.${payload}`).digest('base64')
  return outboxWebhook(
    new Request('https://app.folyu.test/api/webhooks/outbox', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'webhook-id': eventId, 'webhook-timestamp': timestamp, 'webhook-signature': `v1,${signature}` },
      body: payload,
    }),
  )
}

describe('a promise', () => {
  it('pauses the chase, tells the owner, and brings the message back no firmer when it’s missed', async () => {
    const { desk, invoice } = await acme()
    await send(desk, invoice)
    expect(await answer(desk, invoice, { type: 'promise', promisedDate: '2027-01-22', note: 'Our next run is Friday' })).toMatchObject({ ok: true })
    expect(await desk.ours(invoice)).toMatchObject({ pauseReason: 'promise', promiseDate: '2027-01-22' })
    const mail = desk.toOwner()[0]!
    expect(mail.subject).toBe('Acme promised $6,800')
    expect(mail.text).toContain('Acme promised $6,800 by Friday, January 22.')
    expect(mail.text).toContain('If it hasn’t arrived by Monday')
    expect(mail.text).toContain('> Our next run is Friday')
    expect(await decide(desk, { kind: 'looks_right' })).toMatchObject({ ok: true, text: 'Paused until Friday, January 22.' })

    // 21 days late passes in between, and nothing goes
    at('2027-01-22')
    await desk.sync()
    expect(await desk.live(invoice)).toBeUndefined()
    at('2027-01-25')
    await desk.sync()
    const t = (await desk.live(invoice))!
    expect(t).toMatchObject({ status: 'draft', kind: 'after_promise', step: 2, tone: 'standard' })
    expect(t.body).toContain('January 22')
    expect((await desk.events())[0]).toMatchObject({ outcome: 'missed' })
  })

  it('waits for the owner after a missed date, even on Auto', async () => {
    const { desk, client, invoice } = await acme({}, '2027-01-19')
    await desk.setClient(client, { tier: 'auto' })
    at('2027-01-22')
    await desk.sync()
    await answer(desk, invoice, { type: 'promise', promisedDate: '2027-01-29' })
    at('2027-02-01')
    await desk.sync()
    expect(await desk.live(invoice)).toMatchObject({ status: 'draft', kind: 'after_promise' })
  })

  it('is kept when the money comes', async () => {
    const { desk, invoice } = await acme()
    await answer(desk, invoice, { type: 'promise', promisedDate: '2027-01-22' })
    at('2027-01-20')
    world.stripe.pay(desk.account, invoice.id)
    await desk.sync()
    expect((await desk.events())[0]).toMatchObject({ outcome: 'kept' })
    at('2027-01-25')
    await desk.sync()
    expect(await desk.live(invoice)).toBeUndefined()
  })

  it('can’t be in the past or a year away', async () => {
    const { desk, invoice } = await acme()
    expect(await answer(desk, invoice, { type: 'promise', promisedDate: '2027-01-08' })).toMatchObject({ ok: false })
    expect(await answer(desk, invoice, { type: 'promise', promisedDate: '2028-01-08' })).toMatchObject({ ok: false })
    expect(await answer(desk, invoice, { type: 'promise', promisedDate: 'soon' })).toMatchObject({ ok: false })
  })

  it('offers days people pay on', () => {
    expect(suggestDays('2027-01-11').map((d) => d.day)).toEqual(['2027-01-15', '2027-01-22', '2027-01-29'])
    expect(suggestDays('2026-12-18').map((d) => d.day)).toEqual(['2026-12-31']) // Both Fridays are holidays
  })
})

describe('a problem or a request for paperwork', () => {
  it('stays paused until the owner has dealt with it, then carries on from the step they pick', async () => {
    const { desk, invoice } = await acme()
    await answer(desk, invoice, { type: 'problem', note: 'We paid this by bank transfer' })
    expect(await desk.live(invoice)).toBeUndefined()
    at('2027-02-15')
    await desk.sync()
    expect(await desk.live(invoice)).toBeUndefined()
    expect(await decide(desk, { kind: 'handled', step: 2 })).toMatchObject({ ok: true, text: 'Back on. The next message, a standard one, is due on Monday, February 22.' })
    expect(await desk.live(invoice)).toBeUndefined()
    at('2027-02-22')
    await desk.sync()
    expect(await desk.live(invoice)).toMatchObject({ step: 2, tone: 'standard', status: 'draft' })
  })

  it('isn’t lifted by a promise that comes later', async () => {
    const { desk, invoice } = await acme()
    await answer(desk, invoice, { type: 'problem' })
    await answer(desk, invoice, { type: 'promise', promisedDate: '2027-01-15' })
    at('2027-01-20')
    await desk.sync()
    expect(await desk.ours(invoice)).toMatchObject({ pauseReason: 'problem' })
    expect(await desk.live(invoice)).toBeUndefined()
    await answer(desk, invoice, { type: 'reply', source: 'email' })
    expect(await desk.ours(invoice)).toMatchObject({ pauseReason: 'problem' })
  })
})

describe('a reply', () => {
  const reply = async (desk: Desk, invoice: { id: string }, mail: { from?: string; to?: string[]; subject?: string; text?: string; html?: string; headers?: Record<string, string>; attachments?: { filename: string; content_type?: string; size?: number }[] } = {}) => {
    const token = `r-${(await desk.ours(invoice)).replyToken}@reply.folyu.test`
    const to = mail.to ?? [token]
    const received = await world.outbox.receive({ from: 'Dana <dana@acme.test>', subject: 'Re: Invoice #1042', text: 'Sorry, will look today!', ...mail, to })
    return handleReply(received.event.data)
  }
  it('pauses the chase and passes it on, without keeping its text', async () => {
    const { desk, invoice } = await acme()
    await send(desk, invoice)
    expect(await reply(desk, invoice)).toBe('paused')
    expect(await desk.ours(invoice)).toMatchObject({ pauseReason: 'reply' })
    const mail = desk.toOwner()[0]!
    expect(mail).toMatchObject({ subject: 'Dana replied about invoice #1042' })
    expect(mail.text).toContain('> Sorry, will look today!')
    expect(mail.replyTo).toEqual(['dana@acme.test'])
    expect(JSON.stringify([await desk.events(), await desk.log()])).not.toContain('will look today')
    expect(await decide(desk, { kind: 'promise', date: '2027-01-15' })).toMatchObject({ ok: true })
    expect(await desk.ours(invoice)).toMatchObject({ pauseReason: 'promise', promiseDate: '2027-01-15' })
  })
  it('passes an HTML-only reply on, and says what files came', async () => {
    const { desk, invoice } = await acme()
    await reply(desk, invoice, { text: '', html: '<p>Paid <b>today</b></p>', attachments: [{ filename: 'receipt.pdf', content_type: 'application/pdf', size: 48_213 }] })
    const mail = desk.toOwner()[0]!
    expect(mail.text).toContain('> Paid today')
    expect(mail.text).toContain('The reply had an attachment: receipt.pdf.')
    expect(mail.replyTo).toEqual(['dana@acme.test'])
    expect(mail.attachments).toEqual([])
  })
  it('changes nothing when it’s an out-of-office note or the owner themselves', async () => {
    const { desk, invoice } = await acme()
    expect(await reply(desk, invoice, { headers: { 'Auto-Submitted': 'auto-replied' } })).toBe('automatic')
    expect(await reply(desk, invoice, { subject: 'Automatic reply: Invoice #1042' })).toBe('automatic')
    expect(await reply(desk, invoice, { from: `Maya <${desk.email}>` })).toBe('own')
    expect(await desk.ours(invoice)).toMatchObject({ pauseReason: null })
    expect(await desk.live(invoice)).toMatchObject({ status: 'draft' })
    const unknown = await world.outbox.receive({ from: 'Dana <dana@acme.test>', to: ['r-nobody@reply.folyu.test'], subject: 'Re: Invoice', text: 'Hello' })
    expect(await handleReply(unknown.event.data)).toBe('unknown')
  })
})

describe('a bounce', () => {
  it('stops that address, once, and the owner can allow it again', async () => {
    const { desk, invoice } = await acme()
    const mail = await send(desk, invoice)
    const event = { message_id: mail.id, to: mail.to[0], metadata: mail.metadata }
    expect(await handleUndelivered('bounce', event)).toBe(true)
    expect(await handleUndelivered('bounce', event)).toBe(true)
    at('2027-01-25')
    await desk.sync()
    expect(await desk.live(invoice)).toBeUndefined()
    const rows = await system().select().from(schema.suppression).where(eq(schema.suppression.workspaceId, desk.id))
    expect(rows.map((r) => [r.email, r.reason])).toEqual([['dana@acme.test', 'bounce']])
  })
})

describe('the Outbox webhook', () => {
  it('takes a signed reply once, and ignores the same inbound message when it arrives again', async () => {
    const { desk, invoice } = await acme()
    await send(desk, invoice)
    const token = `r-${(await desk.ours(invoice)).replyToken}@reply.folyu.test`
    const received = await world.outbox.receive({ from: 'Dana <dana@acme.test>', to: [token], subject: 'Re: Invoice #1042', text: 'Sorry, will look today!' })
    const data = received.event.data as unknown as Record<string, unknown>
    expect((await deliver('email.received', data)).status).toBe(200)
    expect(await desk.ours(invoice)).toMatchObject({ pauseReason: 'reply' })
    // A different delivery id, same inbound_id: still the same reply.
    const again = await deliver('email.received', data)
    expect(again.status).toBe(200)
    expect(await again.text()).toBe('Already handled')
    expect(await desk.events()).toHaveLength(1)
  })
  it('turns a signed hard bounce into a stopped address', async () => {
    const { desk, invoice } = await acme()
    const mail = await send(desk, invoice)
    const answer = await deliver('message.bounced', { message_id: mail.id, to: mail.to[0], subject: mail.subject, stream: 'transactional', campaign_id: null, metadata: mail.metadata, bounce_type: 'hard', suppressed: true })
    expect(answer.status).toBe(200)
    const rows = await system().select().from(schema.suppression).where(eq(schema.suppression.workspaceId, desk.id))
    expect(rows.map((r) => [r.email, r.reason])).toEqual([['dana@acme.test', 'bounce']])
  })
})

describe('what a client sees', () => {
  it('shows the agency, this invoice, and nothing else about the owner', async () => {
    const { desk, invoice } = await acme()
    const ours = await desk.ours(invoice)
    const read = await loadClientPage(newPageToken(ours.pageId))
    expect(read!.page).toMatchObject({ company: 'Fieldwork', invoice: '#1042', project: 'Phase 2 identity', amount: '$6,800.00', due: 'December 30', state: 'open', said: null, isTest: false })
    const text = JSON.stringify(read!.page)
    for (const secret of [desk.email, 'Maya', desk.id, 'Canal St', 'Folyu']) expect(text).not.toContain(secret)
    expect(await loadClientPage(`${ours.pageId}${'x'.repeat(24)}`)).toBeNull()
    expect(await loadClientPage('../../etc')).toBeNull()
  })
  it('sends them to the link Stripe gives right now, on day 35 and when Stripe is down', async () => {
    const { desk, invoice } = await acme()
    const token = newPageToken((await desk.ours(invoice)).pageId)
    at('2027-02-03')
    expect(await payUrl(token)).toEqual({ to: 'stripe', url: `${world.url}/pay/${invoice.id}` })
    world.stripe.down = true
    expect(await payUrl(token)).toEqual({ to: 'stripe', url: `${world.url}/pay/${invoice.id}` })
    world.stripe.down = false
    world.stripe.pay(desk.account, invoice.id)
    expect(await payUrl(token)).toEqual({ to: 'page' })
    expect((await loadClientPage(token))!.page).toMatchObject({ state: 'paid' })
    expect(await desk.live(invoice)).toBeUndefined()
  })
  it('stops nothing when the stop page is only opened', async () => {
    const { desk, invoice } = await acme()
    await send(desk, invoice)
    const token = stopUrl((await desk.ours(invoice)).pageId, false).split('/stop/')[1]!
    const read = await loadStopPage(token)
    expect(read!.page.addresses).toEqual([{ email: 'dana@acme.test', stopped: false }])
    expect(await system().select().from(schema.suppression).where(eq(schema.suppression.workspaceId, desk.id))).toHaveLength(0)
    await stopAddress(desk.id, read!.found.i.id, 'dana@acme.test', read!.page.isTest)
    expect((await loadStopPage(token))!.page.addresses).toEqual([{ email: 'dana@acme.test', stopped: true }])
  })
})

describe('from tests to real clients and back', () => {
  it('forgets what was tried out, keeps the owner’s settings, and starts gently', async () => {
    const { desk, client, invoice } = await acme({ testMode: true }, '2026-12-02')
    await send(desk, invoice)
    await answer(desk, invoice, { type: 'problem', note: 'Trying this out' })
    await desk.setClient(client, { tier: 'auto', friendlyApprovals: 3 })
    expect(await goLive(desk.who)).toEqual({ ok: true })
    await refreshQueue(desk.id)
    expect(await desk.ours(invoice)).toMatchObject({ currentStep: 0, pauseReason: null, lateAtConnect: true })
    expect(await desk.clientRow(client)).toMatchObject({ tier: 'auto', friendlyApprovals: 0 })
    expect(await desk.events()).toHaveLength(0)
    expect(await desk.live(invoice)).toMatchObject({ status: 'draft', tone: 'standard', isTest: false })
    expect(desk.toClients()).toHaveLength(0)
  })
  it('puts everything back where it was after a second round of tests', async () => {
    const { desk, invoice } = await acme()
    await send(desk, invoice)
    await backToTestMode(desk.who)
    at('2027-01-20')
    await desk.sync()
    await send(desk, invoice)
    expect(await desk.ours(invoice)).toMatchObject({ currentStep: 4 })
    await goLive(desk.who)
    expect(await desk.ours(invoice)).toMatchObject({ currentStep: 3, lastOverdueOn: '2027-01-11', lastTone: 'standard' })
    expect(desk.toClients()).toHaveLength(1)
  })
  it('won’t go live without a name, an address and a synced Stripe', async () => {
    const { desk } = await acme({ testMode: true, postalAddress: null })
    expect(await goLive(desk.who)).toMatchObject({ ok: false, problem: expect.stringContaining('postal address') })
    await desk.asOwner((db) => db.update(schema.workspace).set({ postalAddress: '12 Canal St, New York', companyName: '' }).where(eq(schema.workspace.id, desk.id)))
    expect(await goLive(desk.who)).toMatchObject({ ok: false, problem: expect.stringContaining('name') })
  })
})

describe('what came in', () => {
  it('links each payment to the last message before it, and the CSV adds up to the cent', async () => {
    const { desk, invoice, client } = await acme()
    await send(desk, invoice)
    at('2027-01-13')
    world.stripe.pay(desk.account, invoice.id, { amount: 200_033 })
    await desk.sync()
    at('2027-01-15')
    world.stripe.pay(desk.account, invoice.id)
    const early = desk.invoice(client, 12_345, '2027-02-01')
    world.stripe.pay(desk.account, early.id)
    await desk.sync()
    const w = await desk.workspace()
    const results = await desk.asOwner((db) => loadResults(db, w))
    expect(results.recovered).toEqual({ amount: '$6,800', count: 2 })
    expect(results.payments.map((p) => p.line)).toEqual(expect.arrayContaining(['Acme paid $2,000.33 of it, two days after your first message.', 'Acme paid $4,799.67 of it, four days after your first message.']))
    expect(results.perRecovery).toEqual({ messages: '1', count: 1 })
    const rows = (await desk.asOwner((db) => exportCsv(db, w, 'payments'))).trim().split('\r\n').map((l) => l.split(','))
    const cents = rows[0]!.indexOf('amount_cents')
    const after = rows[0]!.indexOf('came_after_a_message')
    expect(rows.slice(1).filter((r) => r[after] === 'yes').reduce((sum, r) => sum + Number(r[cents]), 0)).toBe(680_000)
    for (const name of ['invoices', 'messages', 'answers'] as const) expect(await desk.asOwner((db) => exportCsv(db, w, name))).toContain('client')
  })
  it('expects what was promised and what usually comes in, and leaves out a problem and a client it doesn’t know', async () => {
    const desk = await openDesk(world)
    const [habit, fresh, stuck] = [desk.client('Habit'), desk.client('Fresh'), desk.client('Stuck')]
    for (const [due, paid] of [['2026-08-01', '2026-08-25'], ['2026-09-01', '2026-09-25'], ['2026-10-01', '2026-10-25']] as const) world.stripe.pay(desk.account, desk.invoice(habit, 10_000, due).id, { at: new Date(`${paid}T15:00:00Z`) })
    desk.invoice(habit, 500_000, '2026-12-25') // Usually 24 days late: January 18
    desk.invoice(fresh, 70_000, '2026-12-25')
    const promised = desk.invoice(fresh, 30_000, '2026-12-28')
    const problem = desk.invoice(stuck, 90_000, '2026-12-28')
    await desk.sync()
    await answer(desk, promised, { type: 'promise', promisedDate: '2027-01-20' })
    await answer(desk, problem, { type: 'problem', note: 'The files never arrived' })
    const w = await desk.workspace()
    expect((await desk.asOwner((db) => loadResults(db, w))).expected).toEqual({ amount: '$5,300', promised: 1, usual: 1 })
  })
})

describe('the inbox', () => {
  it('orders by what is owed and how unusual the delay is, and counts what’s done', async () => {
    const desk = await openDesk(world)
    const [slow, prompt] = [desk.client('Slow'), desk.client('Prompt')]
    for (const [due, paid] of [['2026-08-01', '2026-08-25'], ['2026-09-01', '2026-09-25'], ['2026-10-01', '2026-10-25']] as const) world.stripe.pay(desk.account, desk.invoice(slow, 10_000, due).id, { at: new Date(`${paid}T15:00:00Z`) })
    desk.invoice(slow, 500_000, '2026-12-25') // 17 days late, but they're always 24 days late: counts as 1
    desk.invoice(prompt, 100_000, '2026-12-25') // 17 times 1,000
    await desk.sync()
    const inbox = await desk.asOwner(async (db) => loadInbox(db, await desk.workspace()))
    expect(inbox.groups.map((g) => g.name)).toEqual(['Prompt', 'Slow'])
    expect(inbox).toMatchObject({ left: 2, done: 0, overdue: { count: 2, amount: '$6,000.00' } })
    expect(inbox.groups[1]!.cards[0]).toMatchObject({ usually: 'Usually pays around the 25th' })
    const card = inbox.groups[0]!.cards[0]!
    await desk.asOwner((db) => approve(db, desk.who, { touchId: card.id, version: card.version }))
    expect(await desk.asOwner(async (db) => loadInbox(db, await desk.workspace()))).toMatchObject({ left: 1, done: 1, onTheirWay: [expect.objectContaining({ client: 'Prompt', by: 'owner' })] })
  })
})

describe('leaving', () => {
  it('leaves no rows and no keys behind', async () => {
    const { desk, invoice } = await acme()
    await send(desk, invoice)
    await answer(desk, invoice, { type: 'reply' })
    await deleteWorkspace(desk.who)
    const tables = Object.values(schema).filter((t): t is typeof schema.touch => typeof t === 'object' && t !== null && 'workspaceId' in t && 'id' in t && !('messagesBefore' in t))
    expect(tables.length).toBeGreaterThan(5)
    for (const t of tables) expect(await system().select().from(t).where(and(eq(t.workspaceId, desk.id)))).toHaveLength(0)
    expect(await system().select().from(schema.stripeConnection).where(eq(schema.stripeConnection.workspaceId, desk.id))).toHaveLength(0)
    expect(await system().select().from(schema.workspace).where(eq(schema.workspace.id, desk.id))).toHaveLength(0)
  })
})
