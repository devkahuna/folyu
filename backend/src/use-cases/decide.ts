import { and, eq, sql } from 'drizzle-orm'
import { schema, type Db } from '../db'
import type { Touch } from '../db/schema'
import { addDays, isDay, longDay, mondayOf, type Day } from '@folyu/shared/dates'
import { bulkProblem, bulkText } from '../domain/evaluate-touch'
import { afterMessage } from '../domain/sequence'
import { now } from '../lib/clock'
import { judge, loadCase, positionOf, sendTime, todayIn, whoIs, type Case } from './cases'
import type { Problem } from './drafts'
import { planOpen } from './plan'
import { audit, measure } from './record'
import { whenText } from './words'

/** What an owner can decide about a message. Each runs inside the owner's own transaction, so Postgres hides other workspaces. */
const { touch, customer, invoice, subscription, auditLog } = schema
type Who = { userId: string; workspaceId: string }
const gone: Problem = { ok: false, problem: 'This message has changed since you opened it. Have another look.' }

async function draftFor(db: Db, who: Who, touchId: string, version: number): Promise<{ t: Touch; found: Case } | null> {
  const [t] = await db.select().from(touch).where(and(eq(touch.id, touchId), eq(touch.workspaceId, who.workspaceId)))
  if (!t || t.status !== 'draft' || t.version !== version) return null
  const found = await loadCase(db, who.workspaceId, t.invoiceId)
  return found && { t, found }
}

export type Approved = { ok: true; touchId: string; going: string; scheduledFor: Date }

/** The owner says yes. It leaves after the undo window, inside business hours. */
export async function approve(db: Db, who: Who, { touchId, version }: { touchId: string; version: number }, how: 'one' | 'bulk' = 'one'): Promise<Approved | Problem> {
  const at = now()
  const read = await draftFor(db, who, touchId, version)
  if (!read) return gone
  const { t, found } = read
  const { workspace: w, customer: c } = found

  const verdict = judge(found, t, at)
  if (verdict.mode === 'blocked') return { ok: false, problem: `${verdict.reasons[0]!.text} So this one can’t go out.` }
  if (!c.email) return { ok: false, problem: `We don’t have an email address for ${c.name}. Add one first.` }
  const [plan] = await db.select().from(subscription).where(eq(subscription.workspaceId, w.id))
  if (!planOpen(w, plan ?? null, at)) return { ok: false, problem: 'Your trial has ended, so nothing can be sent. Choose a plan to carry on.' }

  const scheduledFor = sendTime(w, t.earliest, at)
  const [row] = await db
    .update(touch)
    .set({ status: 'queued', approvedBy: 'owner', actorUserId: who.userId, approvedAt: at, scheduledFor, isTest: w.testMode, changed: null, version: sql`${touch.version} + 1` })
    .where(and(eq(touch.id, touchId), eq(touch.version, version), eq(touch.status, 'draft')))
    .returning()
  if (!row) return gone

  if (t.tone === 'friendly') await db.update(customer).set({ friendlyApprovals: sql`${customer.friendlyApprovals} + 1` }).where(eq(customer.id, c.id))
  const [earlier] = await db.select({ id: auditLog.id }).from(auditLog).where(and(eq(auditLog.workspaceId, w.id), eq(auditLog.action, 'message_approved'))).limit(1)
  if (!earlier) await measure(db, w.id, 'first_approval', { test: w.testMode })
  await audit(db, { workspaceId: w.id, actor: 'owner', userId: who.userId, action: 'message_approved', entity: 'message', entityId: touchId, details: { tone: t.tone, step: t.step, how, test: w.testMode, scheduledFor } })
  await measure(db, w.id, 'approved', { tone: t.tone, how, test: w.testMode })
  return { ok: true, touchId, going: whenText({ who: whoIs(c), at: scheduledFor, now: at, timezone: w.timezone, test: w.testMode }), scheduledFor }
}

/** Every friendly nudge to a Standard or Auto client under the limit, at once. Says why the others stay. */
export async function approveFriendly(db: Db, who: Who): Promise<{ approved: Approved[]; left: { reason: string; count: number }[]; text: string }> {
  const drafts = await db.select().from(touch).where(and(eq(touch.workspaceId, who.workspaceId), eq(touch.status, 'draft')))
  const approved: Approved[] = []
  const left = new Map<string, number>()
  for (const t of drafts) {
    const found = await loadCase(db, who.workspaceId, t.invoiceId)
    if (!found) continue
    const problem =
      bulkProblem({ touch: { tone: t.tone, kind: t.kind, held: t.held }, customer: { ...found.customer, blocked: found.blocked }, invoice: { status: found.invoice.status, amountRemainingCents: found.invoice.amountRemainingCents, paymentProcessing: false, snoozed: false, pauseReason: null, lateAtConnect: false, hasHistory: true, daysLate: 0 }, workspace: found.workspace }) ??
      (found.customer.email ? null : 'no email address')
    const result = problem ? null : await approve(db, who, { touchId: t.id, version: t.version }, 'bulk')
    if (result?.ok) approved.push(result)
    else {
      const reason = problem ?? 'can’t go out right now'
      left.set(reason, (left.get(reason) ?? 0) + 1)
    }
  }
  const rest = [...left].map(([reason, count]) => ({ reason, count }))
  return { approved, left: rest, text: bulkText(approved.length, rest) }
}

/** Takes a message back. Works until the moment it goes. */
export async function undo(db: Db, who: Who, touchId: string): Promise<{ ok: true } | Problem> {
  const [t] = await db.select().from(touch).where(and(eq(touch.id, touchId), eq(touch.workspaceId, who.workspaceId)))
  if (!t) return gone
  if (t.status === 'skipped' || t.status === 'snoozed') return undoSkip(db, who, t)
  const [row] = t.status === 'queued' ? await db.update(touch).set({ status: 'draft', held: true, approvedBy: null, actorUserId: null, approvedAt: null, scheduledFor: null, isTest: false, version: sql`${touch.version} + 1` }).where(and(eq(touch.id, touchId), eq(touch.status, 'queued'))).returning() : []
  if (!row) return { ok: false, problem: t.status === 'draft' ? 'It’s already back with you.' : 'It has already gone.' }
  if (t.approvedBy === 'owner' && t.tone === 'friendly') await db.update(customer).set({ friendlyApprovals: sql`greatest(${customer.friendlyApprovals} - 1, 0)` }).where(eq(customer.id, t.customerId))
  await audit(db, { workspaceId: who.workspaceId, actor: 'owner', userId: who.userId, action: 'message_taken_back', entity: 'message', entityId: touchId, details: { approvedBy: t.approvedBy } })
  return { ok: true }
}

async function undoSkip(db: Db, who: Who, t: Touch): Promise<{ ok: true } | Problem> {
  if (!t.positionBefore) return gone
  const live = await db.select({ id: touch.id }).from(touch).where(and(eq(touch.invoiceId, t.invoiceId), sql`${touch.status} in ('draft', 'queued', 'sending')`))
  if (live.length) return { ok: false, problem: 'The next message for this invoice is already here.' }
  await db.update(invoice).set(t.positionBefore).where(eq(invoice.id, t.invoiceId))
  await db.update(touch).set({ status: 'draft', isTest: false, skipNote: null, closedAt: null, positionBefore: null, version: sql`${touch.version} + 1` }).where(eq(touch.id, t.id))
  await audit(db, { workspaceId: who.workspaceId, actor: 'owner', userId: who.userId, action: 'message_taken_back', entity: 'message', entityId: t.id, details: { was: t.status } })
  return { ok: true }
}

const before = ({ invoice: i }: Case) => ({ currentStep: i.currentStep, lastOverdueOn: i.lastOverdueOn, lastTone: i.lastTone, missedPromise: i.missedPromise, snoozedUntil: i.snoozedUntil })

/** "I handled it." The step is done, and the next one keeps its distance as if a message had gone. */
export async function skip(db: Db, who: Who, { touchId, version, note }: { touchId: string; version: number; note?: string }): Promise<{ ok: true; invoiceId: string } | Problem> {
  const at = now()
  const read = await draftFor(db, who, touchId, version)
  if (!read) return gone
  const { t, found } = read
  const [row] = await db
    .update(touch)
    .set({ status: 'skipped', isTest: found.workspace.testMode, skipNote: note?.trim().slice(0, 500) || null, actorUserId: who.userId, closedAt: at, positionBefore: before(found), version: sql`${touch.version} + 1` })
    .where(and(eq(touch.id, touchId), eq(touch.version, version), eq(touch.status, 'draft')))
    .returning()
  if (!row) return gone
  await db.update(invoice).set(afterMessage(positionOf(found.invoice), t, todayIn(found.workspace, at), 'skipped')).where(eq(invoice.id, t.invoiceId))
  await audit(db, { workspaceId: who.workspaceId, actor: 'owner', userId: who.userId, action: 'message_skipped', entity: 'message', entityId: touchId, details: { step: t.step, tone: t.tone } })
  await measure(db, who.workspaceId, 'skipped', { tone: t.tone })
  return { ok: true, invoiceId: t.invoiceId }
}

/** "They paid by check", added after the skip so that skipping itself takes one key. */
export async function noteSkip(db: Db, who: Who, touchId: string, note: string): Promise<{ ok: true } | Problem> {
  const [row] = await db.update(touch).set({ skipNote: note.trim().slice(0, 500) || null }).where(and(eq(touch.id, touchId), eq(touch.workspaceId, who.workspaceId), eq(touch.status, 'skipped'))).returning({ id: touch.id })
  return row ? { ok: true } : gone
}

export type SnoozeChoice = 'week' | 'monday' | Day

export function snoozeDay(choice: SnoozeChoice, today: Day): Day | null {
  if (choice === 'week') return addDays(today, 7)
  if (choice === 'monday') return addDays(mondayOf(today), 7)
  return isDay(choice) && choice > today && choice <= addDays(today, 180) ? choice : null
}

export async function snooze(db: Db, who: Who, { touchId, version, choice }: { touchId: string; version: number; choice: SnoozeChoice }): Promise<{ ok: true; until: Day; text: string } | Problem> {
  const at = now()
  const read = await draftFor(db, who, touchId, version)
  if (!read) return gone
  const { t, found } = read
  const today = todayIn(found.workspace, at)
  const until = snoozeDay(choice, today)
  if (!until) return { ok: false, problem: 'Pick a day after today, within the next six months.' }
  const [row] = await db
    .update(touch)
    .set({ status: 'snoozed', actorUserId: who.userId, closedAt: at, positionBefore: before(found), version: sql`${touch.version} + 1` })
    .where(and(eq(touch.id, touchId), eq(touch.version, version), eq(touch.status, 'draft')))
    .returning()
  if (!row) return gone
  await db.update(invoice).set({ snoozedUntil: until }).where(eq(invoice.id, t.invoiceId))
  await audit(db, { workspaceId: who.workspaceId, actor: 'owner', userId: who.userId, action: 'message_snoozed', entity: 'message', entityId: touchId, details: { until } })
  return { ok: true, until, text: `Back on ${longDay(until)}` }
}
