import { and, asc, eq, lt, lte, or, sql } from 'drizzle-orm'
import { schema, system, type Db } from '../db'
import type { Outgoing, Touch } from '../db/schema'
import { nextOpen } from '../domain/business-time'
import { addDays, instantAt } from '@folyu/shared/dates'
import { blockers } from '../domain/evaluate-touch'
import { refreshFacts, sameFacts } from '../domain/facts'
import { afterMessage } from '../domain/sequence'
import { alwaysWaits, GAP_DAYS } from '@folyu/shared/types'
import { minutesAfter, now } from '../lib/clock'
import { buildClientMessage } from '../integrations/email/client-message'
import { sendEmail } from '../integrations/email/send'
import { env } from '../lib/env'
import { pageUrl, replyAddress, stopUrl } from '../lib/links'
import { log } from '../lib/log'
import { openSource, StripeSourceError } from '../integrations/owner-stripe'
import { saveInvoices, settleClosed } from './apply'
import { calendarOf, factsOn, isSnoozed, judge, loadCase, positionOf, todayIn, type Case } from './cases'
import { backToDraft, textOf, whatChanged } from './drafts'
import { planOpen } from './plan'
import { audit, measure } from './record'

/**
 * Sends what is due. PRD §9 and FR-02: nothing goes to a client without asking Stripe first, in that same minute.
 * Two runs at once are safe: a message is claimed by one update, and only one run gets the row.
 */
const { touch, invoice, stripeConnection, subscription, suppression } = schema

const STUCK_MINUTES = 5
/** After a day of not knowing, ask the owner rather than risk sending twice. */
const SAFE_RETRY_HOURS = 23

export type Outcome = 'sent' | 'aborted' | 'waiting' | 'back_to_owner' | 'taken' | 'failed'

export async function dispatchDue(): Promise<Record<Outcome, number>> {
  // The brake (docs/runbook.md): set STOP_SENDING in Trigger.dev and nothing leaves from the next minute on. Approved messages wait.
  if (env().STOP_SENDING) {
    log.warn('dispatch.stopped')
    return { sent: 0, aborted: 0, waiting: 0, back_to_owner: 0, taken: 0, failed: 0 }
  }
  const db = system()
  const at = now()
  const due = await db
    .select({ id: touch.id })
    .from(touch)
    .where(or(and(eq(touch.status, 'queued'), lte(touch.scheduledFor, at)), and(eq(touch.status, 'sending'), lt(touch.claimedAt, minutesAfter(at, -STUCK_MINUTES)))))
    .orderBy(asc(touch.scheduledFor))
    .limit(100)
  const tally: Record<Outcome, number> = { sent: 0, aborted: 0, waiting: 0, back_to_owner: 0, taken: 0, failed: 0 }
  // One after the other: a few a minute is plenty, and Outbox Stack allows 1,200 requests a minute
  for (const { id } of due) {
    try {
      tally[await dispatchOne(id)]++
    } catch (error) {
      tally.failed++
      log.error('dispatch.failed', error, { touchId: id })
    }
  }
  if (due.length) log.info('dispatch.done', tally)
  return tally
}

export async function dispatchOne(touchId: string): Promise<Outcome> {
  const db = system()
  const at = now()
  const [t] = await db.select().from(touch).where(eq(touch.id, touchId))
  if (!t || (t.status !== 'queued' && t.status !== 'sending')) return 'taken'
  const before = await loadCase(db, t.workspaceId, t.invoiceId)
  if (!before) return 'taken'
  const { workspace: w } = before

  const [plan] = await db.select().from(subscription).where(eq(subscription.workspaceId, w.id))
  if (!planOpen(w, plan ?? null, at)) {
    await backToDraft(db, t.id, { held: false })
    return 'back_to_owner'
  }
  // A message approved in one mode never goes out in the other
  if (t.isTest !== w.testMode) {
    await backToDraft(db, t.id, { held: true })
    return 'back_to_owner'
  }
  // Business hours, and never two overdue messages about one invoice inside 7 days
  const gapOver = t.step > 0 && before.invoice.lastOverdueOn ? instantAt(addDays(before.invoice.lastOverdueOn, GAP_DAYS), w.businessHours.start, w.timezone) : at
  const opens = nextOpen(gapOver > at ? gapOver : at, calendarOf(w))
  if (!t.isTest && opens > at) {
    await db.update(touch).set({ status: 'queued', claimedAt: null, scheduledFor: opens, version: sql`${touch.version} + 1` }).where(and(eq(touch.id, t.id), eq(touch.version, t.version)))
    return 'waiting'
  }
  if (t.firstAttemptAt && t.firstAttemptAt < minutesAfter(at, -SAFE_RETRY_HOURS * 60)) {
    log.alert('dispatch.gave_up', { touchId: t.id, workspaceId: w.id, attempts: t.attempts })
    await measure(db, w.id, 'send_failed')
    await backToDraft(db, t.id, { held: true, changed: `We tried to send this for a day and can’t tell whether it reached ${before.customer.name}. Check with them before sending it again.` })
    return 'failed'
  }

  // Claim it. Only one run can match this row at this version.
  const [mine] = await db
    .update(touch)
    .set({ status: 'sending', claimedAt: at, version: sql`${touch.version} + 1` })
    .where(and(eq(touch.id, t.id), eq(touch.version, t.version), eq(touch.status, t.status)))
    .returning()
  if (!mine) return 'taken'

  const fresh = await askStripe(before, at)
  if (!fresh) {
    await wait(db, mine, 5, at)
    return 'waiting'
  }
  return deliver(db, mine, fresh, at)
}

/** The invoice as Stripe has it right now. Null when Stripe can't tell us, and then nothing is sent. */
async function askStripe(found: Case, at: Date): Promise<Case | null> {
  const db = system()
  const { workspace: w, invoice: i } = found
  const [connection] = await db.select().from(stripeConnection).where(eq(stripeConnection.workspaceId, w.id))
  if (!connection || connection.status !== 'active') return null
  const stripe = openSource(connection.encryptedKey, w.id)
  try {
    const source = await stripe.getInvoice(i.stripeInvoiceId)
    const paymentProcessing = await stripe.isPaymentProcessing(source)
    const saved = await saveInvoices(db, w, [source], at, { firstSync: false })
    await db.update(invoice).set({ paymentProcessing }).where(eq(invoice.id, i.id))
    await settleClosed(db, w, saved.filter((s) => s.status !== 'open'), at)
  } catch (error) {
    if (!(error instanceof StripeSourceError)) throw error
    log.warn('dispatch.stripe', { workspaceId: w.id, kind: error.kind })
    if (error.kind !== 'missing') {
      await db.update(stripeConnection).set({ lastError: error.kind }).where(eq(stripeConnection.workspaceId, w.id))
      return null
    }
    // Stripe has no such invoice any more, so there is nothing to ask for
    await db.update(invoice).set({ status: 'void', amountRemainingCents: 0 }).where(eq(invoice.id, i.id))
  }
  return loadCase(db, w.id, i.id)
}

async function deliver(db: Db, t: Touch, found: Case, at: Date): Promise<Outcome> {
  const { workspace: w, customer: c, invoice: i } = found
  const today = todayIn(w, at)

  // Checks 1 to 4 again, whoever approved it
  const [stop] = blockers({
    invoice: { status: i.status, amountRemainingCents: i.amountRemainingCents, paymentProcessing: i.paymentProcessing, snoozed: isSnoozed(i, today), pauseReason: i.pauseReason, lateAtConnect: false, hasHistory: true, daysLate: 0 },
    customer: { muted: c.muted, blocked: found.blocked, tier: c.tier, friendlyApprovals: c.friendlyApprovals },
  })
  if (stop || !c.email) return abort(db, t, stop?.code ?? 'no_address', at)

  if (alwaysWaits(t.tone) && (t.approvedBy !== 'owner' || !t.actorUserId)) {
    log.alert('dispatch.firm_without_owner', { touchId: t.id })
    await backToDraft(db, t.id, { held: true })
    return 'back_to_owner'
  }

  const facts = factsOn(found, t.tone, today)
  if (facts.amount !== t.facts.amount && t.approvedBy === 'owner') {
    // The owner said yes to another amount, so they get to read this one
    const swap = (s: string) => refreshFacts(s, t.facts, facts)
    const row = await backToDraft(db, t.id, { held: true, changed: whatChanged(found, t.facts.amount) })
    if (row) await db.update(touch).set({ facts, subject: swap(t.subject), body: swap(t.body), editedSubject: t.editedSubject && swap(t.editedSubject), editedBody: t.editedBody && swap(t.editedBody) }).where(eq(touch.id, t.id))
    await audit(db, { workspaceId: w.id, actor: 'folyu', action: 'message_back_to_draft', entity: 'message', entityId: t.id, details: { why: 'amount_changed' } })
    return 'back_to_owner'
  }
  if (t.approvedBy === 'dial' && judge(found, t, at).mode !== 'auto-send') {
    await backToDraft(db, t.id, { held: false })
    await audit(db, { workspaceId: w.id, actor: 'folyu', action: 'message_back_to_draft', entity: 'message', entityId: t.id, details: { why: 'dial' } })
    return 'back_to_owner'
  }

  // Days late and the pay-by date as they are today, in the owner's own words
  const text = textOf(t)
  const current = sameFacts(t.facts, facts) ? text : { subject: refreshFacts(text.subject, t.facts, facts), body: refreshFacts(text.body, t.facts, facts) }
  const cc = c.ccEmails.length ? await withoutStopped(db, w.id, c.ccEmails) : []
  // A retry sends exactly what the first try sent, with the same key, so Outbox Stack recognizes it
  const outgoing: Outgoing =
    t.outgoing ??
    ({
      ...buildClientMessage({ ownerName: w.ownerName || w.companyName, company: w.companyName, replyAddress: replyAddress(i.replyToken), postalAddress: w.postalAddress ?? '', to: c.email, cc, ...current, pageUrl: pageUrl(i.pageId), stopUrl: stopUrl(i.pageId, t.isTest), test: t.isTest ? { ownerEmail: w.ownerEmail } : null }),
      // Delivery events carry this back, so a bounce names its message even when the provider's id is new.
      metadata: { message: t.id },
    } satisfies Outgoing)
  await db.update(touch).set({ outgoing, firstAttemptAt: t.firstAttemptAt ?? at, attempts: t.attempts + 1 }).where(eq(touch.id, t.id))

  const result = await sendEmail(outgoing, t.idempotencyKey)
  if (!result.ok) {
    if (result.kind === 'retry') {
      await wait(db, t, Math.min(60, 2 ** t.attempts), at)
      return 'waiting'
    }
    log.alert('dispatch.refused', { touchId: t.id, workspaceId: w.id, reason: result.reason })
    await measure(db, w.id, 'send_failed', { reason: result.reason })
    await backToDraft(db, t.id, { held: true, changed: 'The email service refused this message, so it didn’t go. Check the address, then approve it again.' })
    return 'failed'
  }
  if (result.repeated) log.warn('dispatch.already_sent', { touchId: t.id })

  await db.transaction(async (tx) => {
    const edited = t.editedBody !== null || t.editedSubject !== null
    await tx
      .update(touch)
      .set({ status: 'sent', sentAt: at, providerMessageId: result.id, daysLateWhenSent: facts.daysLate, facts, recipients: [c.email!], cc, outgoing: null, closedAt: at, ...(edited ? { editedSubject: current.subject, editedBody: current.body } : current), version: sql`${touch.version} + 1` })
      .where(eq(touch.id, t.id))
    await tx.update(invoice).set({ ...afterMessage(positionOf(i), t, today), lastSentAt: at }).where(eq(invoice.id, i.id))
    await audit(tx, { workspaceId: w.id, actor: t.approvedBy === 'dial' ? 'folyu' : 'owner', userId: t.actorUserId, action: 'message_sent', entity: 'message', entityId: t.id, details: { tone: t.tone, step: t.step, test: t.isTest, approvedBy: t.approvedBy } })
    await measure(tx, w.id, 'sent', { tone: t.tone, step: t.step, by: t.approvedBy, test: t.isTest, edited })
  })
  return 'sent'
}

async function abort(db: Db, t: Touch, reason: string, at: Date): Promise<Outcome> {
  await db.update(touch).set({ status: 'aborted', abortReason: reason, outgoing: null, closedAt: at, version: sql`${touch.version} + 1` }).where(and(eq(touch.id, t.id), eq(touch.status, 'sending')))
  await audit(db, { workspaceId: t.workspaceId, actor: 'folyu', action: 'message_aborted', entity: 'message', entityId: t.id, details: { reason } })
  await measure(db, t.workspaceId, 'aborted', { reason })
  return 'aborted'
}

/** Back in the queue for a few minutes. The approval stands. */
const wait = (db: Db, t: Touch, minutes: number, at: Date) =>
  db.update(touch).set({ status: 'queued', claimedAt: null, scheduledFor: minutesAfter(at, minutes), version: sql`${touch.version} + 1` }).where(and(eq(touch.id, t.id), eq(touch.status, 'sending')))

async function withoutStopped(db: Db, workspaceId: string, addresses: string[]): Promise<string[]> {
  const stopped = new Set((await db.select({ email: suppression.email }).from(suppression).where(eq(suppression.workspaceId, workspaceId))).map((s) => s.email))
  return addresses.filter((a) => !stopped.has(a.toLowerCase()))
}
