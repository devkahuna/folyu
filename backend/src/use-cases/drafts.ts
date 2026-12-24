import { and, eq, inArray, sql } from 'drizzle-orm'
import { schema, system, type Db } from '../db'
import type { Touch } from '../db/schema'
import { dayIn } from '@folyu/shared/dates'
import { joinAtLink } from '../domain/draft'
import { findThreats } from '../domain/draft-check'
import { blockers } from '../domain/evaluate-touch'
import { refreshFacts, sameFacts, type Facts } from '../domain/facts'
import { moneyShort } from '@folyu/shared/money'
import { inboxScore } from '../domain/score'
import { nextMessage, type NextMessage } from '../domain/sequence'
import type { Tone } from '@folyu/shared/types'
import { now } from '../lib/clock'
import { generateDraft } from '../integrations/model'
import { log } from '../lib/log'
import { draftInput, factsOn, isSnoozed, judge, liveTouches, loadCase, loadOpenCases, loadSequence, positionOf, sendTime, todayIn, type Case } from './cases'
import { planOpen } from './plan'
import { audit, measure } from './record'

const { touch, toneProfile, subscription, invoice } = schema

/** What an invoice needs today, or why it needs nothing. */
export function needToday(found: Case, sequence: Parameters<typeof nextMessage>[2], at: Date): { next: NextMessage; reason?: undefined } | { next: null; reason: string } {
  const { workspace: w, invoice: i, customer: c } = found
  const today = todayIn(w, at)
  const [stop] = blockers({
    invoice: { status: i.status, amountRemainingCents: i.amountRemainingCents, paymentProcessing: i.paymentProcessing, snoozed: isSnoozed(i, today), pauseReason: i.pauseReason, lateAtConnect: i.lateAtConnect, hasHistory: i.lastSentAt !== null, daysLate: 0 },
    customer: { muted: c.muted, blocked: found.blocked, tier: c.tier, friendlyApprovals: c.friendlyApprovals },
  })
  if (stop) return { next: null, reason: stop.code }
  if (i.currency !== w.currency) return { next: null, reason: 'other_currency' }
  const next = nextMessage(positionOf(i), c, sequence, today)
  if (!next) return { next: null, reason: 'nothing_next' }
  return next.date <= today ? { next } : { next: null, reason: 'not_yet' }
}

/** The day a message made now would really go out. Drafts are written for that day. */
const sendDay = (found: Case, earliest: string, at: Date) => dayIn(sendTime(found.workspace, earliest, at), found.workspace.timezone)

/** Cancels a message that hasn't gone. The row stays, with the reason. */
export async function cancelLive(db: Db, workspaceId: string, invoiceIds: string[], reason: string, at: Date) {
  if (!invoiceIds.length) return
  await db
    .update(touch)
    // For a closed invoice the row says how it closed, so the owner reads "because the invoice was paid"
    .set({ status: 'aborted', abortReason: reason === 'closed' ? sql`'closed_' || (select i.status from ${invoice} i where i.id = ${touch.invoiceId})` : reason, closedAt: at, version: sql`${touch.version} + 1` })
    .where(and(eq(touch.workspaceId, workspaceId), inArray(touch.invoiceId, invoiceIds), inArray(touch.status, ['draft', 'queued', 'snoozed'])))
}

/**
 * Makes the queue true again: writes missing drafts, refreshes stale ones, cancels what no longer applies,
 * and lets the Dial send what it may. Safe to run as often as you like.
 */
export async function refreshQueue(workspaceId: string) {
  const db = system()
  const at = now()
  const [cases, live, sequence] = await Promise.all([loadOpenCases(db, workspaceId), liveTouches(db, workspaceId), loadSequence(db, workspaceId)])
  const liveByInvoice = new Map(live.map((t) => [t.invoiceId, t]))

  const open = new Set(cases.map((c) => c.invoice.id))
  await cancelLive(db, workspaceId, live.filter((t) => !open.has(t.invoiceId)).map((t) => t.invoiceId), 'closed', at)

  // The most pressing first, so a slow model never keeps the important ones waiting
  const today = cases[0] ? todayIn(cases[0].workspace, at) : ''
  const pressing = (c: Case) => inboxScore({ amountRemainingCents: c.invoice.amountRemainingCents, daysLate: c.invoice.dueDate ? factsOn(c, 'friendly', today).daysLate : 0 }, c.customer)
  const queue = [...cases].sort((a, b) => pressing(b) - pressing(a))
  const worker = async () => {
    for (let found = queue.shift(); found; found = queue.shift()) {
      try {
        await refreshOne(found, liveByInvoice.get(found.invoice.id) ?? null, sequence, at)
      } catch (error) {
        log.error('queue.invoice_failed', error, { workspaceId, invoiceId: found.invoice.id })
      }
    }
  }
  await Promise.all([worker(), worker(), worker()])
}

/** The same for one invoice, after an owner's or a client's action. */
export async function refreshInvoice(workspaceId: string, invoiceId: string) {
  const db = system()
  const found = await loadCase(db, workspaceId, invoiceId)
  if (!found) return
  const [live] = (await liveTouches(db, workspaceId)).filter((t) => t.invoiceId === invoiceId)
  await refreshOne(found, live ?? null, await loadSequence(db, workspaceId), now())
}

async function refreshOne(found: Case, live: Touch | null, sequence: Parameters<typeof nextMessage>[2], at: Date) {
  const db = system()
  const { workspace: w, invoice: i } = found
  if (live?.status === 'sending') return
  const need = needToday(found, sequence, at)

  if (!need.next) {
    // A snoozed card waits for its date. Anything else that's waiting has lost its reason.
    if (live && !(live.status === 'snoozed' && need.reason === 'snoozed')) await cancelLive(db, w.id, [i.id], need.reason, at)
    return
  }
  const { next } = need
  const day = sendDay(found, next.earliest, at)

  if (live && (live.kind !== next.kind || live.step !== next.step)) {
    // The invoice moved on underneath it: another step, or a promise that wasn't kept
    await cancelLive(db, w.id, [i.id], 'replaced', at)
    live = null
  }
  if (live?.status === 'queued') return
  if (!live) {
    const input = await draftInput(db, found, next, day)
    const { draft, source } = await generateDraft(input)
    const id = crypto.randomUUID()
    const made = await db
      .insert(touch)
      .values({ id, workspaceId: w.id, invoiceId: i.id, customerId: found.customer.id, step: next.step, tone: next.tone, kind: next.kind, subject: draft.subject, body: draft.body, facts: input.facts, source, dueOn: next.date, earliest: next.earliest, idempotencyKey: `message-${id}` })
      .onConflictDoNothing()
      .returning()
    if (made[0]) await letDialDecide(db, found, made[0], at)
    return
  }

  const facts = factsOn(found, live.tone, day)
  const revive = live.status === 'snoozed' ? { status: 'draft' as const, closedAt: null, positionBefore: null } : {}
  if (!sameFacts(live.facts, facts) || live.status === 'snoozed' || live.earliest !== next.earliest) {
    const text = await withFacts(db, found, live, facts, day)
    const [fresh] = await db
      .update(touch)
      .set({ ...text, ...revive, facts, earliest: next.earliest, version: sql`${touch.version} + 1` })
      .where(and(eq(touch.id, live.id), eq(touch.version, live.version), inArray(touch.status, ['draft', 'snoozed'])))
      .returning()
    if (!fresh) return
    live = fresh
  }
  await letDialDecide(db, found, live, at)
}

/** The text of a draft with today's facts. The owner's own words are kept, and a changed amount is pointed out. */
async function withFacts(db: Db, found: Case, t: Touch, facts: Facts, day: string): Promise<Partial<Touch>> {
  const swap = (s: string) => refreshFacts(s, t.facts, facts)
  const edited = { editedSubject: t.editedSubject && swap(t.editedSubject), editedBody: t.editedBody && swap(t.editedBody) }
  if (t.facts.amount === facts.amount) return { subject: swap(t.subject), body: swap(t.body), ...edited }
  const { draft, source } = await generateDraft(await draftInput(db, found, t, day))
  return { subject: draft.subject, body: draft.body, source, ...edited, changed: whatChanged(found, t.facts.amount) }
}

export function whatChanged({ customer: c, invoice: i }: Case, before: string): string {
  const amount = moneyShort(i.amountRemainingCents, i.currency)
  return i.amountPaidCents > 0 ? `${c.name} has paid ${moneyShort(i.amountPaidCents, i.currency)} so far, so this now asks for ${amount}, not ${before}.` : `The amount in Stripe changed, so this now asks for ${amount}, not ${before}.`
}

/** Queues a draft if the rules let it go by itself. It still waits out the undo window, with Undo in the inbox. */
async function letDialDecide(db: Db, found: Case, t: Touch, at: Date) {
  if (t.status !== 'draft' || t.held) return
  if (judge(found, t, at).mode !== 'auto-send' || !found.customer.email) return
  const [plan] = await db.select().from(subscription).where(eq(subscription.workspaceId, found.workspace.id))
  if (!planOpen(found.workspace, plan ?? null, at)) return
  const [queued] = await db
    .update(touch)
    .set({ status: 'queued', approvedBy: 'dial', approvedAt: at, scheduledFor: sendTime(found.workspace, t.earliest, at), isTest: found.workspace.testMode, version: sql`${touch.version} + 1` })
    .where(and(eq(touch.id, t.id), eq(touch.version, t.version), eq(touch.status, 'draft'), eq(touch.held, false)))
    .returning()
  if (queued) await audit(db, { workspaceId: t.workspaceId, actor: 'folyu', action: 'message_queued_by_dial', entity: 'message', entityId: t.id, details: { tone: t.tone, step: t.step } })
}

/** After anything about a client changed: takes back what may no longer go by itself, then decides again, invoice by invoice. */
export async function refreshClient(workspaceId: string, customerId: string) {
  const db = system()
  const at = now()
  for (const t of (await liveTouches(db, workspaceId)).filter((m) => m.customerId === customerId && m.status === 'queued' && m.approvedBy === 'dial')) {
    const found = await loadCase(db, workspaceId, t.invoiceId)
    if (found && judge(found, t, at).mode === 'needs-approval') await backToDraft(db, t.id, { held: false })
  }
  const open = await db.select({ id: invoice.id }).from(invoice).where(and(eq(invoice.workspaceId, workspaceId), eq(invoice.customerId, customerId), eq(invoice.status, 'open'))).orderBy(invoice.dueDate)
  for (const { id } of open) await refreshInvoice(workspaceId, id)
}

/** Writes waiting drafts again after a name, the sign-off or the owner's voice changed. Ones the owner edited stay as they are. */
export async function rewriteWaiting(workspaceId: string, customerId?: string) {
  const db = system()
  const at = now()
  const waiting = (await liveTouches(db, workspaceId)).filter((t) => t.status === 'draft' && t.editedBody === null && t.editedSubject === null && (!customerId || t.customerId === customerId))
  for (const t of waiting) {
    const found = await loadCase(db, workspaceId, t.invoiceId)
    if (!found) continue
    const input = await draftInput(db, found, t, sendDay(found, t.earliest, at))
    const { draft, source } = await generateDraft(input)
    await db.update(touch).set({ subject: draft.subject, body: draft.body, facts: input.facts, source, version: sql`${touch.version} + 1` }).where(and(eq(touch.id, t.id), eq(touch.version, t.version), eq(touch.status, 'draft')))
  }
}

/** Out of the queue and back in front of the owner. */
export async function backToDraft(db: Db, touchId: string, { held, changed }: { held: boolean; changed?: string }): Promise<Touch | null> {
  const [row] = await db
    .update(touch)
    .set({ status: 'draft', held, approvedBy: null, actorUserId: null, approvedAt: null, scheduledFor: null, claimedAt: null, outgoing: null, isTest: false, ...(changed ? { changed } : {}), version: sql`${touch.version} + 1` })
    .where(and(eq(touch.id, touchId), inArray(touch.status, ['queued', 'sending'])))
    .returning()
  return row ?? null
}

// ─── The editor ──────────────────────────────────────────────────────────────

export type Problem = { ok: false; problem: string }
const gone: Problem = { ok: false, problem: 'This message has changed since you opened it. Have another look.' }

export const textOf = (t: Pick<Touch, 'subject' | 'body' | 'editedSubject' | 'editedBody'>) => ({ subject: t.editedSubject ?? t.subject, body: t.editedBody ?? t.body })

/** Writes the message again, in the same tone or another. Choosing a tone by hand means it waits for the owner. */
export async function rewrite(asUser: <T>(work: (db: Db) => Promise<T>) => Promise<T>, userId: string, workspaceId: string, touchId: string, tone: Tone): Promise<{ ok: true; touch: Touch } | Problem> {
  const at = now()
  const read = await asUser(async (db) => {
    const [t] = await db.select().from(touch).where(and(eq(touch.id, touchId), eq(touch.workspaceId, workspaceId)))
    const found = t && (await loadCase(db, workspaceId, t.invoiceId))
    if (!t || !found || t.status !== 'draft') return null
    if (t.step === 0 && tone !== 'friendly') return null
    return { t, input: await draftInput(db, found, { step: t.step, tone, kind: t.kind }, sendDay(found, t.earliest, at)) }
  })
  if (!read) return gone
  const { draft, source } = await generateDraft(read.input)
  return asUser(async (db) => {
    const [row] = await db
      .update(touch)
      .set({ tone, subject: draft.subject, body: draft.body, editedSubject: null, editedBody: null, facts: read.input.facts, source, held: read.t.held || tone !== read.t.tone, changed: null, version: sql`${touch.version} + 1` })
      .where(and(eq(touch.id, touchId), eq(touch.version, read.t.version), eq(touch.status, 'draft')))
      .returning()
    if (!row) return gone
    await audit(db, { workspaceId, actor: 'owner', userId, action: 'message_rewritten', entity: 'message', entityId: touchId, details: { tone, from: read.t.tone } })
    return { ok: true, touch: row }
  })
}

const PAIRS_KEPT = 10

/** Saves the owner's own version, learns from it, and speaks up if it contains a threat. */
export async function saveEdit(
  db: Db,
  { userId, workspaceId, touchId, version, subject, before, after, keepThreat }: { userId: string; workspaceId: string; touchId: string; version: number; subject: string; before: string; after: string; keepThreat: boolean },
): Promise<{ ok: true; touch: Touch } | (Problem & { threats?: string[] })> {
  const [t] = await db.select().from(touch).where(and(eq(touch.id, touchId), eq(touch.workspaceId, workspaceId)))
  if (!t || t.status !== 'draft' || t.version !== version) return gone
  if (!subject.trim()) return { ok: false, problem: 'The message needs a subject.' }
  if (!before.trim()) return { ok: false, problem: 'The message needs some text above the link.' }
  const found = await loadCase(db, workspaceId, t.invoiceId)
  if (!found) return gone
  const body = joinAtLink(before.replace(/\r\n/g, '\n'), after.replace(/\r\n/g, '\n'))
  const cleanSubject = subject.replace(/\s+/g, ' ').trim().slice(0, 140)

  const threats = findThreats(`${cleanSubject}\n${body}`, [found.customer.name, found.customer.contactName, found.workspace.companyName, found.workspace.ownerName])
  if (threats.length && !keepThreat) {
    return { ok: false, threats, problem: `This mentions ${threats.join(' and ')}. Folyu isn’t a collection agency or a law firm, and lines like that can bring legal trouble of their own. Take it out, or keep it if you’re sure.` }
  }
  const [row] = await db
    .update(touch)
    .set({ editedSubject: cleanSubject, editedBody: body, held: true, changed: null, version: sql`${touch.version} + 1` })
    .where(and(eq(touch.id, touchId), eq(touch.version, version), eq(touch.status, 'draft')))
    .returning()
  if (!row) return gone

  if (body !== t.body) {
    const [profile] = await db.select().from(toneProfile).where(eq(toneProfile.workspaceId, workspaceId))
    const pairs = [...(profile?.editPairs ?? []).filter((p) => p.before !== t.body), { before: t.body, after: body }].slice(-PAIRS_KEPT)
    await db.update(toneProfile).set({ editPairs: pairs }).where(eq(toneProfile.workspaceId, workspaceId))
  }
  await audit(db, { workspaceId, actor: 'owner', userId, action: 'message_edited', entity: 'message', entityId: touchId })
  if (threats.length) await audit(db, { workspaceId, actor: 'owner', userId, action: 'threat_kept', entity: 'message', entityId: touchId, details: { threats } })
  await measure(db, workspaceId, 'edited', { tone: t.tone })
  return { ok: true, touch: row }
}
