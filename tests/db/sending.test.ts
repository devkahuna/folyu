import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { World } from '../../dev/world'
import { schema, system } from '../../backend/src/db'
import { splitAtLink } from '../../backend/src/domain/draft'
import { approve, approveFriendly, skip, snooze, undo } from '../../backend/src/use-cases/decide'
import { dispatchDue } from '../../backend/src/use-cases/dispatch'
import { rewrite, saveEdit, textOf } from '../../backend/src/use-cases/drafts'
import { housekeeping } from '../../backend/src/jobs/housekeeping'
import { summaries } from '../../backend/src/jobs/summaries'
import { stopAddress } from '../../backend/src/use-cases/answers'
import { at, closeWorld, later, openDesk, openWorld, type Desk } from './desk'

let world: World
beforeAll(async () => void (world = await openWorld()))
afterAll(() => closeWorld(world))
beforeEach(() => {
  at('2027-01-11') // A Monday
  Object.assign(world.stripe, { down: false })
  Object.assign(world.resend, { trouble: 'none', sent: [] })
})

/** Acme owes $6,800, due December 30. On January 11 that's 12 days late, so a Standard message is waiting. */
async function acme(change = {}, dueDay = '2026-12-30') {
  const desk = await openDesk(world, change)
  const client = desk.client('Acme')
  const invoice = desk.invoice(client, 680_000, dueDay, { number: '1042', lines: [{ description: 'Phase 2 identity', amount: 680_000 }] })
  await desk.sync()
  return { desk, client, invoice }
}
const say = async (desk: Desk, invoice: { id: string }) => {
  const t = (await desk.live(invoice))!
  return desk.asOwner((db) => approve(db, desk.who, { touchId: t.id, version: t.version }))
}

describe('an approved message', () => {
  it('waits out the undo window, then goes once, with everything it needs', async () => {
    const { desk, invoice } = await acme()
    expect(await say(desk, invoice)).toMatchObject({ ok: true, going: 'Going to Dana in 15 minutes.' })
    await dispatchDue()
    expect(desk.toClients()).toHaveLength(0)

    later(16)
    await dispatchDue()
    const [mail] = desk.toClients()
    expect(desk.toClients()).toHaveLength(1)
    expect(mail).toMatchObject({ from: '"Maya Cole (Fieldwork) via Folyu" <hello@mail.folyu.test>', to: ['dana@acme.test'], cc: [], subject: 'Invoice #1042, Phase 2 identity' })
    expect(mail!.replyTo[0]).toBe(desk.email)
    expect(mail!.replyTo[1]).toMatch(/^"?Fieldwork"? <r-[\w-]+@reply\.folyu\.test>$/)
    for (const part of ['Phase 2 identity', '$6,800', '12 days late', '12 Canal St, Suite 4', 'Stop reminders to this address', 'https://app.folyu.test/p/', 'https://app.folyu.test/stop/']) expect(mail!.text, part).toContain(part)
    expect(mail!.text + mail!.html).not.toContain('stripe')
    expect(mail!.text + mail!.html).not.toMatch(/\{\{|undefined|null/)

    const [t] = await desk.touches(invoice)
    expect(t).toMatchObject({ status: 'sent', approvedBy: 'owner', actorUserId: desk.userId, recipients: ['dana@acme.test'], daysLateWhenSent: 12, outgoing: null })
    expect(t!.providerMessageId).toBe(mail!.id)
    expect(await desk.ours(invoice)).toMatchObject({ currentStep: 3, lastOverdueOn: '2027-01-11', lastTone: 'standard' })
    expect((await desk.log()).filter((l) => l.action === 'message_approved')).toEqual([expect.objectContaining({ actor: 'owner', userId: desk.userId })])
  })

  it('goes once when the button is pressed twice and the job runs three times at once', async () => {
    const { desk, invoice } = await acme()
    const t = (await desk.live(invoice))!
    const press = () => desk.asOwner((db) => approve(db, desk.who, { touchId: t.id, version: t.version }))
    const results = await Promise.all([press(), press()])
    expect(results.filter((r) => r.ok)).toHaveLength(1)
    later(16)
    await Promise.all([dispatchDue(), dispatchDue(), dispatchDue()])
    await dispatchDue()
    expect(desk.toClients()).toHaveLength(1)
  })

  it('waits while the brake is on, and goes once when it’s off again', async () => {
    const { desk, invoice } = await acme()
    await say(desk, invoice)
    later(16)
    process.env.STOP_SENDING = '1'
    try {
      await dispatchDue()
      expect(desk.toClients()).toHaveLength(0)
      expect(await desk.live(invoice)).toMatchObject({ status: 'queued' })
    } finally {
      delete process.env.STOP_SENDING
    }
    await dispatchDue()
    await dispatchDue()
    expect(desk.toClients()).toHaveLength(1)
  })

  it('goes once when we lose the answer after the email service took it', async () => {
    const { desk, invoice } = await acme()
    await say(desk, invoice)
    later(16)
    world.resend.trouble = 'lose'
    await dispatchDue()
    expect(await desk.live(invoice)).toMatchObject({ status: 'queued', attempts: 1 })
    world.resend.trouble = 'none'
    later(10)
    await dispatchDue()
    expect(desk.toClients()).toHaveLength(1)
    expect((await desk.touches(invoice))[0]).toMatchObject({ status: 'sent' })
  })

  it('stays put while the email service is down, and tells us when a day has passed', async () => {
    const { desk, invoice } = await acme()
    await say(desk, invoice)
    later(16)
    world.resend.trouble = 'refuse'
    await dispatchDue()
    expect(await desk.live(invoice)).toMatchObject({ status: 'queued', attempts: 1 })
    at('2027-01-12', '10:30')
    await dispatchDue()
    expect(await desk.live(invoice)).toMatchObject({ status: 'draft', held: true, changed: expect.stringContaining('can’t tell whether it reached Acme') })
  })

  it('comes back to the owner when the email service refuses it for good', async () => {
    const { desk, invoice } = await acme()
    await say(desk, invoice)
    later(16)
    world.resend.trouble = 'invalid'
    await dispatchDue()
    expect(await desk.live(invoice)).toMatchObject({ status: 'draft', changed: expect.stringContaining('refused') })
  })

  it('doesn’t go when the owner takes it back', async () => {
    const { desk, invoice } = await acme()
    await say(desk, invoice)
    const t = (await desk.live(invoice))!
    expect(await desk.asOwner((db) => undo(db, desk.who, t.id))).toEqual({ ok: true })
    later(30)
    await dispatchDue()
    expect(desk.toClients()).toHaveLength(0)
    expect(await desk.live(invoice)).toMatchObject({ status: 'draft', held: true, approvedBy: null })
  })

  it('goes out in the owner’s own words, with today’s facts', async () => {
    const { desk, invoice } = await acme()
    const t = (await desk.live(invoice))!
    const parts = splitAtLink(t.body)
    const saved = await desk.asOwner((db) => saveEdit(db, { userId: desk.userId, workspaceId: desk.id, touchId: t.id, version: t.version, subject: 'About #1042', before: 'Dana, $6,800 is 12 days late. Any news?', after: parts.after, keepThreat: false }))
    expect(saved).toMatchObject({ ok: true })
    at('2027-01-13')
    await desk.sync()
    await say(desk, invoice)
    later(16)
    await dispatchDue()
    const [mail] = desk.toClients()
    expect(mail!.subject).toBe('About #1042')
    expect(mail!.text).toContain('Dana, $6,800 is 14 days late. Any news?')
    const [profile] = await system().select().from(schema.toneProfile).where(eq(schema.toneProfile.workspaceId, desk.id))
    expect(profile!.editPairs).toHaveLength(1)
  })
})

describe('right before it goes, Stripe is asked again', () => {
  it('stops for an invoice that was paid, even when the job runs twice at once', async () => {
    const { desk, invoice } = await acme()
    await say(desk, invoice)
    later(16)
    world.stripe.pay(desk.account, invoice.id)
    await Promise.all([dispatchDue(), dispatchDue()])
    expect(desk.toClients()).toHaveLength(0)
    expect((await desk.touches(invoice))[0]).toMatchObject({ status: 'aborted' })
    expect(await desk.ours(invoice)).toMatchObject({ status: 'paid', paymentProcessing: false })
  })

  it.each(['void', 'uncollectible'] as const)('stops for one that is %s', async (status) => {
    const { desk, invoice } = await acme()
    await say(desk, invoice)
    later(16)
    world.stripe.close(desk.account, invoice.id, status)
    await dispatchDue()
    expect(desk.toClients()).toHaveLength(0)
    expect((await desk.touches(invoice))[0]).toMatchObject({ status: 'aborted' })
  })

  it('stops while a bank payment is clearing', async () => {
    const { desk, invoice } = await acme()
    await say(desk, invoice)
    later(16)
    world.stripe.pay(desk.account, invoice.id, { processing: true })
    await dispatchDue()
    expect(desk.toClients()).toHaveLength(0)
    expect((await desk.touches(invoice))[0]).toMatchObject({ status: 'aborted', abortReason: 'payment_processing' })
  })

  it('sends nothing when Stripe can’t be reached, and sends once it can', async () => {
    const { desk, invoice } = await acme()
    await say(desk, invoice)
    later(16)
    world.stripe.down = true
    await dispatchDue()
    expect(desk.toClients()).toHaveLength(0)
    expect(await desk.live(invoice)).toMatchObject({ status: 'queued', approvedBy: 'owner' })
    world.stripe.down = false
    later(6)
    await dispatchDue()
    expect(desk.toClients()).toHaveLength(1)
  })

  it('goes back to the owner when the amount is no longer the one they approved', async () => {
    const { desk, invoice } = await acme()
    await say(desk, invoice)
    later(16)
    world.stripe.pay(desk.account, invoice.id, { amount: 200_000 })
    await dispatchDue()
    expect(desk.toClients()).toHaveLength(0)
    const t = (await desk.live(invoice))!
    expect(t).toMatchObject({ status: 'draft', changed: expect.stringContaining('has paid $2,000') })
    expect(t.body).toContain('$4,800')
    expect(t.body).not.toContain('$6,800')
  })
})

describe('when a message may reach a client', () => {
  it.each([
    ['in the evening, the next morning', '2027-01-11', '18:00', 'Going to Dana tomorrow at 9:00.', '2027-01-12T14:00:00.000Z'],
    ['on Friday evening, Monday', '2027-01-08', '17:30', 'Going to Dana on Monday at 9:00.', '2027-01-11T14:00:00.000Z'],
    ['over a holiday weekend, Tuesday', '2027-01-15', '18:00', 'Going to Dana on Tuesday at 9:00.', '2027-01-19T14:00:00.000Z'],
  ])('%s', async (_, day, time, going, when) => {
    at(day, time)
    const { desk, invoice } = await acme()
    expect(await say(desk, invoice)).toMatchObject({ ok: true, going })
    expect((await desk.live(invoice))!.scheduledFor!.toISOString()).toBe(when)
    later(60)
    await dispatchDue()
    expect(desk.toClients()).toHaveLength(0)
    at(when.slice(0, 10), '09:01')
    await dispatchDue()
    expect(desk.toClients()).toHaveLength(1)
  })

  it('follows the workspace’s own timezone and hours', async () => {
    at('2027-01-11', '12:30') // 9:30 in Los Angeles, before this agency opens
    const { desk, invoice } = await acme({ timezone: 'America/Los_Angeles', businessHours: { start: '10:00', end: '16:00' } })
    expect(await say(desk, invoice)).toMatchObject({ going: 'Going to Dana in 30 minutes.' })
    later(29)
    await dispatchDue()
    expect(desk.toClients()).toHaveLength(0)
    later(2)
    await dispatchDue()
    expect(desk.toClients()).toHaveLength(1)
  })

  it('keeps overdue messages about one invoice 7 days apart', async () => {
    const { desk, invoice } = await acme({}, '2026-12-02') // 40 days late
    await say(desk, invoice)
    later(16)
    await dispatchDue()
    at('2027-01-15')
    await desk.sync()
    expect(await desk.live(invoice)).toBeUndefined()
    at('2027-01-19')
    await desk.sync()
    expect(await desk.live(invoice)).toMatchObject({ step: 3, tone: 'firm' })
    await say(desk, invoice)
    later(16)
    await dispatchDue()
    expect(desk.toClients()).toHaveLength(2)
    at('2027-01-27')
    await desk.sync()
    await say(desk, invoice)
    later(16)
    await dispatchDue()
    expect((await desk.touches(invoice)).map((t) => t.tone)).toEqual(['final', 'firm', 'standard'])
    at('2027-03-01')
    await desk.sync()
    expect(await desk.live(invoice)).toBeUndefined()
    expect(await desk.ours(invoice)).toMatchObject({ currentStep: 5 })
  })
})

describe('Test Mode', () => {
  it('sends to the owner, at any hour, and never to a client', async () => {
    at('2027-01-10', '23:00') // A Sunday night
    const { desk, client, invoice } = await acme({ testMode: true })
    await desk.setClient(client, { ccEmails: ['boss@acme.test'] })
    await desk.sync()
    expect(await say(desk, invoice)).toMatchObject({ going: 'Going to you in 15 minutes, as a test.' })
    later(16)
    await dispatchDue()
    expect(desk.toClients()).toHaveLength(0)
    expect(world.resend.sent.flatMap((m) => [...m.to, ...m.cc])).toEqual([desk.email])
    const [mail] = desk.toOwner()
    expect(mail!.subject).toMatch(/^\[Test\] /)
    expect(mail!.text).toContain('In real life it goes to dana@acme.test, boss@acme.test.')
    expect((await desk.touches(invoice))[0]).toMatchObject({ status: 'sent', isTest: true })
  })
})

describe('the Dial', () => {
  it('waits with the first message about an invoice that was late on day one, even on Auto', async () => {
    const { desk, client, invoice } = await acme({}, '2027-01-08')
    await desk.setClient(client, { tier: 'auto' })
    await desk.sync()
    later(16)
    await dispatchDue()
    expect(desk.toClients()).toHaveLength(0)
    expect(await desk.live(invoice)).toMatchObject({ status: 'draft', tone: 'friendly' })
  })

  it('sends nudges and follow-ups for a client on Auto, and never Firm or Final', async () => {
    const { desk, client, invoice } = await acme({}, '2027-01-19')
    await desk.setClient(client, { tier: 'auto' })
    const sent = async (day: string) => {
      at(day)
      await desk.sync()
      later(16)
      await dispatchDue()
      return desk.toClients().length
    }
    expect(await sent('2027-01-22')).toBe(1) // 3 days late: friendly
    expect(await sent('2027-01-29')).toBe(2) // 10 days late: standard
    expect(await sent('2027-02-09')).toBe(2) // 21 days late: firm waits
    expect(await desk.live(invoice)).toMatchObject({ tone: 'firm', status: 'draft' })
    expect((await desk.touches(invoice)).filter((t) => t.status === 'sent').map((t) => [t.tone, t.approvedBy])).toEqual([['standard', 'dial'], ['friendly', 'dial']])
  })

  it('lets nudges go on Standard after three approvals, and follow-ups wait', async () => {
    const desk = await openDesk(world)
    const [a, b, c, client] = [desk.client('Big1'), desk.client('Big2'), desk.client('Big3'), desk.client('Acme')]
    for (const big of [a, b, c]) desk.invoice(big, 900_000, '2027-03-01')
    const bills = ['2027-01-20', '2027-01-20', '2027-01-20', '2027-01-20'].map((d) => desk.invoice(client, 50_000, d))
    await desk.sync()
    at('2027-01-25')
    await desk.sync()
    for (const i of bills.slice(0, 3)) {
      expect(await desk.live(i)).toMatchObject({ status: 'draft', tone: 'friendly' })
      await say(desk, i)
    }
    expect((await desk.clientRow(client)).friendlyApprovals).toBe(3)
    await desk.sync()
    expect(await desk.live(bills[3]!)).toMatchObject({ status: 'queued', approvedBy: 'dial' })
    later(16)
    await dispatchDue()
    expect(desk.toClients()).toHaveLength(4)
    at('2027-02-02')
    await desk.sync()
    for (const i of bills) expect(await desk.live(i)).toMatchObject({ status: 'draft', tone: 'standard' })
  })

  it('takes a message back when the client is moved to VIP', async () => {
    const { desk, client, invoice } = await acme({}, '2027-01-14')
    await desk.setClient(client, { tier: 'auto' })
    at('2027-01-19')
    await desk.sync()
    expect(await desk.live(invoice)).toMatchObject({ status: 'queued', approvedBy: 'dial' })
    await desk.setClient(client, { tier: 'vip' })
    later(16)
    await dispatchDue()
    expect(desk.toClients()).toHaveLength(0)
    expect(await desk.live(invoice)).toMatchObject({ status: 'draft' })
  })

  it('lists what went out on its own, once, at the end of the day', async () => {
    const { desk, client } = await acme({}, '2027-01-14')
    await desk.setClient(client, { tier: 'auto' })
    at('2027-01-19')
    await desk.sync()
    later(16)
    await dispatchDue()
    await summaries()
    expect(desk.toOwner().filter((m) => m.subject.includes('on its own'))).toHaveLength(0)
    at('2027-01-19', '17:05')
    await summaries()
    await summaries()
    const list = desk.toOwner().filter((m) => m.subject.includes('on its own'))
    expect(list.map((m) => m.subject)).toEqual(['1 nudge went out on its own today'])
    expect(list[0]!.text).toContain('Acme: Friendly message to Dana about invoice #1042, $6,800')
  })
})

describe('what an owner can do with a card', () => {
  it('approves every friendly nudge at once, and says why the rest stay', async () => {
    const desk = await openDesk(world)
    const [vip1, vip2, vip3, small, big] = ['V1', 'V2', 'V3', 'Small', 'Big'].map((n) => desk.client(n))
    for (const v of [vip1, vip2, vip3]) desk.invoice(v!, 9_000_000, '2027-01-07')
    const nudge = desk.invoice(small!, 50_000, '2027-01-07')
    desk.invoice(small!, 50_000, '2026-12-20')
    const over = desk.invoice(big!, 1_200_000, '2027-01-07')
    await desk.sync()
    const result = await desk.asOwner((db) => approveFriendly(db, desk.who))
    expect(result.approved).toHaveLength(1)
    expect(await desk.live(nudge)).toMatchObject({ status: 'queued', approvedBy: 'owner' })
    expect(await desk.live(over)).toMatchObject({ status: 'draft' })
    expect(Object.fromEntries(result.left.map((l) => [l.reason, l.count]))).toEqual({ 'VIP client': 3, 'over your amount limit': 1, 'not a friendly nudge': 1 })
  })

  it('snoozes until a day, and brings the card back on it', async () => {
    const { desk, invoice } = await acme()
    const t = (await desk.live(invoice))!
    expect(await desk.asOwner((db) => snooze(db, desk.who, { touchId: t.id, version: t.version, choice: 'monday' }))).toMatchObject({ ok: true, until: '2027-01-18', text: 'Back on January 18' })
    at('2027-01-17')
    await desk.sync()
    expect(await desk.live(invoice)).toMatchObject({ status: 'snoozed' })
    at('2027-01-18')
    await desk.sync()
    expect(await desk.live(invoice)).toMatchObject({ status: 'draft', facts: expect.objectContaining({ daysLate: 20 }) })
    expect((await desk.live(invoice))!.body).toContain('20 days late')
  })

  it('skips, says who did it, keeps the distance, and can be undone', async () => {
    const { desk, invoice } = await acme()
    const t = (await desk.live(invoice))!
    expect(await desk.asOwner((db) => skip(db, desk.who, { touchId: t.id, version: t.version, note: 'Called Dana' }))).toMatchObject({ ok: true })
    expect((await desk.log()).find((l) => l.action === 'message_skipped')).toMatchObject({ actor: 'owner', userId: desk.userId })
    expect(await desk.ours(invoice)).toMatchObject({ currentStep: 3, lastOverdueOn: '2027-01-11', lastTone: null })
    expect(await desk.asOwner((db) => undo(db, desk.who, t.id))).toEqual({ ok: true })
    expect(await desk.ours(invoice)).toMatchObject({ currentStep: 0, lastOverdueOn: null })
    expect(await desk.live(invoice)).toMatchObject({ id: t.id, status: 'draft' })
  })

  it('writes it again in another tone, and never leaves a tone the owner chose to the Dial', async () => {
    const { desk, client, invoice } = await acme({}, '2027-01-08')
    await desk.setClient(client, { tier: 'auto' })
    const t = (await desk.live(invoice))!
    const again = await rewrite(desk.asOwner, desk.userId, desk.id, t.id, 'firm')
    expect(again).toMatchObject({ ok: true, touch: { tone: 'firm', held: true, facts: { payBy: 'Friday, January 22' } } })
    await desk.sync()
    later(16)
    await dispatchDue()
    expect(desk.toClients()).toHaveLength(0)
  })

  it('warns about a threat and records it when the owner keeps it', async () => {
    const { desk, invoice } = await acme()
    const t = (await desk.live(invoice))!
    const edit = (keepThreat: boolean) => desk.asOwner((db) => saveEdit(db, { userId: desk.userId, workspaceId: desk.id, touchId: t.id, version: t.version, subject: textOf(t).subject, before: 'Dana, pay or we will take legal action.', after: 'Maya', keepThreat }))
    expect(await edit(false)).toMatchObject({ ok: false, threats: ['legal action'] })
    expect(await edit(true)).toMatchObject({ ok: true })
    expect((await desk.log()).some((l) => l.action === 'threat_kept')).toBe(true)
  })

  it('can’t touch another workspace’s message', async () => {
    const one = await acme()
    const two = await openDesk(world)
    const t = (await one.desk.live(one.invoice))!
    expect(await two.asOwner((db) => approve(db, two.who, { touchId: t.id, version: t.version }))).toMatchObject({ ok: false })
    expect(await two.asOwner((db) => approve(db, { userId: two.userId, workspaceId: one.desk.id }, { touchId: t.id, version: t.version }))).toMatchObject({ ok: false })
    expect(await one.desk.live(one.invoice)).toMatchObject({ status: 'draft' })
  })
})

describe('emails to the owner', () => {
  it('says on Monday morning how many invoices need a nudge, once', async () => {
    const { desk } = await acme()
    at('2027-01-18', '08:45')
    await desk.sync()
    await summaries()
    expect(desk.toOwner()).toHaveLength(0)
    at('2027-01-18', '09:00')
    await summaries()
    await summaries()
    expect(desk.toOwner().map((m) => m.subject)).toEqual(['1 invoice needs a nudge this week'])
    expect(desk.toOwner()[0]!.text).toContain('Acme: $6,800 · 19 days late · Standard')
  })

  it('says nothing when the inbox is empty', async () => {
    const desk = await openDesk(world)
    await desk.sync()
    at('2027-01-18', '09:00')
    await summaries()
    expect(desk.toOwner()).toHaveLength(0)
  })
})

describe('addresses that said stop', () => {
  it('get nothing more, even a message that was already approved', async () => {
    const { desk, invoice } = await acme()
    await say(desk, invoice)
    await stopAddress(desk.id, (await desk.ours(invoice)).id, 'Dana@acme.test', false)
    later(16)
    await dispatchDue()
    await desk.sync()
    expect(desk.toClients()).toHaveLength(0)
    expect(await desk.live(invoice)).toBeUndefined()
    expect(desk.toOwner().map((m) => m.subject)).toEqual(['Dana asked us to stop writing'])
    const [row] = await system().select().from(schema.suppression).where(and(eq(schema.suppression.workspaceId, desk.id)))
    expect(row).toMatchObject({ email: 'dana@acme.test', reason: 'client_asked' })
  })
})

describe('the daily look-round', () => {
  it('finds nothing wrong on a normal day', async () => {
    expect(await housekeeping()).toMatchObject({ stuckMessages: 0 })
  })
})
