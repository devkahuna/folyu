import { and, desc, eq, inArray, isNotNull, or, sql } from 'drizzle-orm'
import { z } from 'zod'
import { schema, type Db } from '../db'
import type { ClientEvent, Customer, Invoice, Touch, Workspace } from '../db/schema'
import type { DayLine } from '../domain/day-line'
import { preview } from '../domain/draft'
import { nextBusinessDay } from '../domain/business-time'
import { dayIn, fullDay, shortDay, type Day } from '@folyu/shared/dates'
import { money, moneyShort } from '@folyu/shared/money'
import { nextMessage } from '../domain/sequence'
import { TIER_LINES, TIER_NAMES, TONE_NAMES, type BlockReason, type SequenceStep, type Tier, type Tone } from '@folyu/shared/types'
import { now } from '../lib/clock'
import { contactOf, liveTouches, loadCase, loadSequence, positionOf, todayIn, whoIs } from './cases'
import { textOf, type Problem } from './drafts'
import { suggestionFor, viewOnItsWay, type OnItsWay } from './inbox'
import { answerLine } from './owner-mail'
import { audit } from './record'
import { loadPayments } from './results'
import { lineFor, pastTouches, standing, usualText, viewInvoice, whyStopped, type InvoiceView, type Standing } from './view'

const { customer, invoice, touch, clientEvent, suppression } = schema

// ─── The list ────────────────────────────────────────────────────────────────

export type ClientRow = { id: string; name: string; contact: string | null; tier: Tier; muted: boolean; stopped: boolean; openCount: number; open: string; openCents: number; late: string | null; usually: string | null; suggestion: string | null }

export async function listClients(db: Db, w: Workspace): Promise<{ rows: ClientRow[]; quiet: number }> {
  const today = todayIn(w, now())
  const rows = await db
    .select({
      c: customer,
      stopped: isNotNull(suppression.id).mapWith(Boolean),
      openCount: sql<number>`(select count(*)::int from ${invoice} i where i.customer_id = ${customer.id} and i.status = 'open')`,
      openCents: sql<number>`(select coalesce(sum(i.amount_remaining_cents), 0)::bigint from ${invoice} i where i.customer_id = ${customer.id} and i.status = 'open' and i.currency = ${w.currency})`.mapWith(Number),
      others: sql<Record<string, number> | null>`(select json_object_agg(o.currency, o.cents) from (select i.currency, sum(i.amount_remaining_cents) as cents from ${invoice} i where i.customer_id = ${customer.id} and i.status = 'open' and i.currency <> ${w.currency} group by i.currency) o)`,
      oldestDue: sql<string | null>`(select min(i.due_date)::text from ${invoice} i where i.customer_id = ${customer.id} and i.status = 'open')`,
    })
    .from(customer)
    .leftJoin(suppression, and(eq(suppression.workspaceId, customer.workspaceId), eq(suppression.email, sql`lower(${customer.email})`)))
    .where(eq(customer.workspaceId, w.id))
  const seen = rows
    .map(({ c, stopped, openCount, openCents, others, oldestDue }): ClientRow & { total: number } => {
      // Currencies are never added together, and one we don't write about still shows what's owed
      const amounts = [...(openCents > 0 || !others ? [money(openCents, w.currency)] : []), ...Object.entries(others ?? {}).map(([currency, cents]) => money(Number(cents), currency))]
      const days = oldestDue && oldestDue < today ? daysBetweenText(oldestDue, today) : null
      return { id: c.id, name: c.name, contact: contactOf(c), tier: c.tier, muted: c.muted, stopped, openCount, open: amounts.join(' and '), openCents, late: days, usually: usualText(c), suggestion: suggestionFor(c), total: c.totalInvoicedCents }
    })
    .sort((a, b) => b.openCents - a.openCents || b.total - a.total || a.name.localeCompare(b.name))
  return { rows: seen, quiet: seen.filter((r) => r.openCount === 0).length }
}
const daysBetweenText = (due: Day, today: Day) => {
  const n = Math.round((Date.parse(today) - Date.parse(due)) / 86_400_000)
  return `${n} ${n === 1 ? 'day' : 'days'} late`
}

// ─── One client ──────────────────────────────────────────────────────────────

/** One thing that happened, newest first. `text` is a whole sentence. */
export type Happened = { id: string; on: string; at: number; text: string; note?: string; message?: { subject: string; /** Paragraph by paragraph, without the link and the sign-off. */ text: string[]; tone: Tone; to: string[] }; isTest?: boolean }

export type ClientView = {
  id: string
  name: string
  contact: string | null
  contactName: string | null
  email: string | null
  cc: string[]
  phone: string | null
  tier: Tier
  tierSetBy: Customer['tierSetBy']
  muted: boolean
  courtesyOn: boolean
  courtesyDays: number
  approvals: number
  usually: string | null
  paidCount: number
  stopped: BlockReason | null
  suggestion: string | null
  invoices: { view: InvoiceView; standing: Standing; open: boolean }[]
  onTheirWay: OnItsWay[]
  happened: Happened[]
}

export async function loadClient(db: Db, w: Workspace, id: string): Promise<ClientView | null> {
  const at = now()
  const today = todayIn(w, at)
  const [row] = await db
    .select({ c: customer, blocked: suppression.reason })
    .from(customer)
    .leftJoin(suppression, and(eq(suppression.workspaceId, customer.workspaceId), eq(suppression.email, sql`lower(${customer.email})`)))
    .where(and(eq(customer.workspaceId, w.id), eq(customer.id, id)))
  if (!row) return null
  const { c, blocked } = row
  const [invoices, sequence, live] = await Promise.all([
    db.select().from(invoice).where(and(eq(invoice.workspaceId, w.id), eq(invoice.customerId, id))).orderBy(sql`${invoice.status} = 'open' desc`, desc(invoice.dueDate)).limit(60),
    loadSequence(db, w.id),
    liveTouches(db, w.id),
  ])
  const mine = live.filter((t) => t.customerId === id)
  return {
    id: c.id,
    name: c.name,
    contact: contactOf(c),
    contactName: c.contactName,
    email: c.email,
    cc: c.ccEmails,
    phone: c.phone,
    tier: c.tier,
    tierSetBy: c.tierSetBy,
    muted: c.muted,
    courtesyOn: c.courtesyOn,
    courtesyDays: Math.abs(sequence.find((s) => s.step === 0)!.offsetDays),
    approvals: c.friendlyApprovals,
    usually: usualText(c),
    paidCount: c.paidCount,
    stopped: blocked,
    suggestion: suggestionFor(c),
    invoices: invoices.map((i) => ({ view: viewInvoice(i, today), standing: standing({ invoice: i, customer: c, blocked }, mine.find((t) => t.invoiceId === i.id), sequence, w, today), open: i.status === 'open' })),
    onTheirWay: mine.flatMap((t) => {
      const i = invoices.find((x) => x.id === t.invoiceId)
      return i && (t.status === 'queued' || t.status === 'sending') ? [viewOnItsWay(t, { workspace: w, customer: c, invoice: i, blocked }, at)] : []
    }),
    happened: await whatHappened(db, w, c, invoices),
  }
}

/** Messages, answers, payments and the owner's own steps, newest first. */
export async function whatHappened(db: Db, w: Workspace, c: Customer, invoices: Invoice[], only?: string): Promise<Happened[]> {
  const byId = new Map(invoices.map((i) => [i.id, i]))
  const ids = only ? [only] : invoices.map((i) => i.id)
  if (!ids.length) return []
  const [touches, events, payments] = await Promise.all([
    db.select().from(touch).where(and(inArray(touch.invoiceId, ids), or(inArray(touch.status, ['sent', 'skipped']), and(eq(touch.status, 'aborted'), isNotNull(touch.approvedAt))))).orderBy(desc(touch.closedAt)).limit(80),
    db.select().from(clientEvent).where(inArray(clientEvent.invoiceId, ids)).orderBy(desc(clientEvent.createdAt)).limit(80),
    loadPayments(db, w, 80, only ? { invoiceId: only } : { customerId: c.id }),
  ])
  const day = (d: Date) => shortDay(dayIn(d, w.timezone))
  const about = (invoiceId: string) => (only ? '' : ` about ${viewInvoice(byId.get(invoiceId)!, todayIn(w, now())).label}`)
  const all: Happened[] = [
    ...touches.map((t) => messageLine(t, whoIs(c), about(t.invoiceId), day)),
    ...events.map((e): Happened => ({ id: e.id, at: e.createdAt.getTime(), on: day(e.createdAt), text: eventLine(e, c, byId.get(e.invoiceId)!), isTest: e.isTest, ...(e.note ? { note: e.note } : {}) })),
  ]
  const paid = await db.select({ id: schema.payment.id, paidAt: schema.payment.paidAt }).from(schema.payment).where(inArray(schema.payment.invoiceId, ids))
  const paidAt = new Map(paid.map((p) => [p.id, p.paidAt]))
  for (const p of payments) {
    const at = paidAt.get(p.id)
    if (at) all.push({ id: p.id, at: at.getTime(), on: day(at), text: p.line })
  }
  return all.sort((a, b) => b.at - a.at)
}

function messageLine(t: Touch, who: string, about: string, day: (d: Date) => string): Happened {
  const tone = TONE_NAMES[t.tone]
  const text = textOf(t)
  const base = { id: t.id, isTest: t.isTest }
  if (t.status === 'sent') {
    const by = t.approvedBy === 'dial' ? 'It went out on its own.' : 'You approved it.'
    return { ...base, at: t.sentAt!.getTime(), on: day(t.sentAt!), text: `${tone} message to ${t.isTest ? 'you, as a test' : who}${about}. ${by}`, message: { subject: text.subject, text: preview(text.body), tone: t.tone, to: [...t.recipients, ...t.cc] } }
  }
  const closed = t.closedAt ?? t.approvedAt ?? t.createdAt
  if (t.status === 'skipped') return { ...base, at: closed.getTime(), on: day(closed), text: `You skipped the ${tone.toLowerCase()} message${about}.`, ...(t.skipNote ? { note: t.skipNote } : {}) }
  return { ...base, at: closed.getTime(), on: day(closed), text: `The ${tone.toLowerCase()} message${about} didn’t go, ${whyStopped(t.abortReason)}.` }
}

function eventLine(e: ClientEvent, c: Customer, i: Invoice): string {
  if (e.type === 'promise' && e.source === 'owner') return `You noted that ${moneyShort(i.amountRemainingCents || i.amountTotalCents, i.currency)} is coming by ${fullDay(e.promisedDate!)}.`
  if (e.type === 'promise') {
    const end = e.outcome === 'kept' ? ' They kept it.' : e.outcome === 'missed' ? ' It didn’t arrive in time.' : ''
    return `${c.name} promised to pay invoice ${viewInvoice(i, e.promisedDate!).label} by ${fullDay(e.promisedDate!)}.${end}`
  }
  return answerLine(e, c, i).replace(' Paused until you decide.', '')
}

// ─── One invoice ─────────────────────────────────────────────────────────────

export type InvoicePage = {
  id: string
  view: InvoiceView
  client: { id: string; name: string; tier: Tier }
  items: { description: string; amount: string }[]
  status: string
  standing: Standing
  open: boolean
  chased: boolean
  line: DayLine | null
  waits: Record<number, string>
  next: { step: number; tone: Tone; on: string; draftId: string | null; status: 'draft' | 'queued' | 'planned' } | null
  onItsWay: OnItsWay | null
  currentStep: number
  steps: { step: number; tone: Tone; offset: number }[]
  promise: Day | null
  today: Day
  testMode: boolean
  happened: Happened[]
}

export async function loadInvoicePage(db: Db, w: Workspace, id: string): Promise<InvoicePage | null> {
  const at = now()
  const found = await loadCase(db, w.id, id)
  if (!found) return null
  const { invoice: i, customer: c } = found
  const today = todayIn(w, at)
  const [sequence, live, past] = await Promise.all([loadSequence(db, w.id), liveTouches(db, w.id), pastTouches(db, w, [id])])
  const mine = live.find((t) => t.invoiceId === id)
  const next = nextMessage(positionOf(i), c, sequence, today)
  const where = standing(found, mine, sequence, w, today)
  const quiet = c.muted || found.blocked !== null || i.pauseReason !== null || i.paymentProcessing || i.currency !== w.currency
  return {
    id,
    view: viewInvoice(i, today),
    client: { id: c.id, name: c.name, tier: c.tier },
    items: i.lineItems.flatMap((l) => (l.description ? [{ description: l.description, amount: money(l.amountCents, i.currency) }] : [])),
    status: { open: 'Open in Stripe', paid: 'Paid in Stripe', void: 'Void in Stripe', uncollectible: 'Marked uncollectible in Stripe', draft: 'A draft in Stripe' }[i.status],
    standing: where,
    open: i.status === 'open',
    chased: i.currency === w.currency,
    line: lineFor(i, c, sequence, past.get(id) ?? [], w, today),
    waits: waitsFor(c, sequence),
    next: next && !quiet && i.status === 'open' ? { step: next.step, tone: mine?.tone ?? next.tone, on: next.earliest <= today ? 'today' : fullDay(nextBusinessDay(next.earliest)), draftId: mine?.status === 'draft' ? mine.id : null, status: mine?.status === 'draft' ? 'draft' : mine?.status === 'queued' || mine?.status === 'sending' ? 'queued' : 'planned' } : null,
    onItsWay: mine && (mine.status === 'queued' || mine.status === 'sending') ? viewOnItsWay(mine, found, at) : null,
    currentStep: i.currentStep,
    steps: sequence.filter((s) => s.step > 0).map((s) => ({ step: s.step, tone: s.tone, offset: s.offsetDays })),
    promise: i.pauseReason === 'promise' ? i.promiseDate : null,
    today,
    testMode: w.testMode,
    happened: await whatHappened(db, w, c, [i], id),
  }
}

/** What will happen at each step with this client's setting. The words under the day line. */
function waitsFor(c: Customer, sequence: SequenceStep[]): Record<number, string> {
  return Object.fromEntries(
    sequence.map((s) => {
      const alone = s.tone === 'friendly' ? c.tier === 'auto' || (c.tier === 'standard' && c.friendlyApprovals >= 3) : s.tone === 'standard' && c.tier === 'auto'
      return [s.step, alone ? 'Goes out on its own' : 'Waits for you']
    }),
  )
}

// ─── Changes ─────────────────────────────────────────────────────────────────

type Who = { userId: string; workspaceId: string }

export async function turnDial(db: Db, who: Who, customerId: string, tier: Tier, by: 'owner' | 'suggestion' = 'owner'): Promise<{ ok: true; text: string } | Problem> {
  const [c] = await db.select().from(customer).where(and(eq(customer.id, customerId), eq(customer.workspaceId, who.workspaceId)))
  if (!c) return { ok: false, problem: 'We can’t find that client.' }
  if (c.tier !== tier) {
    await db.update(customer).set({ tier, tierSetBy: by, ...(tier === 'auto' ? { autoDeclinedAt: null } : {}) }).where(eq(customer.id, customerId))
    await audit(db, { workspaceId: who.workspaceId, actor: 'owner', userId: who.userId, action: by === 'suggestion' ? 'auto_accepted' : 'dial_turned', entity: 'client', entityId: customerId, details: { from: c.tier, to: tier } })
  }
  return { ok: true, text: `${c.name} is on ${TIER_NAMES[tier]}. ${TIER_LINES[tier]}` }
}

export async function declineAuto(db: Db, who: Who, customerId: string) {
  await db.update(customer).set({ autoDeclinedAt: sql`${customer.goodPayments}` }).where(and(eq(customer.id, customerId), eq(customer.workspaceId, who.workspaceId)))
  await audit(db, { workspaceId: who.workspaceId, actor: 'owner', userId: who.userId, action: 'auto_declined', entity: 'client', entityId: customerId })
}

const address = z.email()
export const readEmail = (text: string): string | null => {
  const clean = text.trim().toLowerCase()
  return address.safeParse(clean).success && clean.length <= 254 ? clean : null
}

export type ContactInput = { contactName: string; email: string; cc: string }

export async function saveContact(db: Db, who: Who, customerId: string, input: ContactInput): Promise<{ ok: true; text: string } | (Problem & { field: keyof ContactInput })> {
  const [c] = await db.select().from(customer).where(and(eq(customer.id, customerId), eq(customer.workspaceId, who.workspaceId)))
  if (!c) return { ok: false, field: 'email', problem: 'We can’t find that client.' }
  const email = readEmail(input.email)
  if (!email) return { ok: false, field: 'email', problem: 'That doesn’t look like an email address. It should be like dana@acme.com.' }
  const typed = input.cc.split(/[,;\s]+/).filter(Boolean)
  const cc = typed.map(readEmail)
  const wrong = typed.find((_, n) => !cc[n])
  if (wrong) return { ok: false, field: 'cc', problem: `“${wrong.slice(0, 60)}” doesn’t look like an email address.` }
  if (cc.length > 5) return { ok: false, field: 'cc', problem: 'Copy in five people at most.' }
  const contactName = input.contactName.replace(/\s+/g, ' ').trim().slice(0, 80) || null

  await db
    .update(customer)
    .set({ contactName, email, ccEmails: [...new Set(cc.filter((a): a is string => a !== null && a !== email))], ...(contactName !== c.contactName ? { contactByOwner: true } : {}), ...(email !== c.email ? { emailByOwner: true } : {}) })
    .where(eq(customer.id, customerId))
  await audit(db, { workspaceId: who.workspaceId, actor: 'owner', userId: who.userId, action: 'client_changed', entity: 'client', entityId: customerId, details: { changed: [contactName !== c.contactName && 'contact', email !== c.email && 'address', 'cc'].filter(Boolean) } })
  return { ok: true, text: 'Saved' }
}

export async function setSwitch(db: Db, who: Who, customerId: string, name: 'muted' | 'courtesyOn', on: boolean): Promise<{ ok: true }> {
  await db.update(customer).set({ [name]: on }).where(and(eq(customer.id, customerId), eq(customer.workspaceId, who.workspaceId)))
  await audit(db, { workspaceId: who.workspaceId, actor: 'owner', userId: who.userId, action: 'client_changed', entity: 'client', entityId: customerId, details: { [name]: on } })
  return { ok: true }
}
