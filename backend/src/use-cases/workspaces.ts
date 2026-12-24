import { and, eq, sql } from 'drizzle-orm'
import { schema, system, type Db } from '../db'
import type { Workspace } from '../db/schema'
import { minutesAfter, now } from '../lib/clock'
import { DEFAULT_SEQUENCE } from '@folyu/shared/types'
import { sealKey, verifyKey } from '../integrations/owner-stripe'
import { todayIn } from './cases'
import type { Problem } from './drafts'
import { TRIAL_DAYS } from '@folyu/shared/prices'
import { planOpen } from './plan'
import { audit, measure } from './record'

const { workspace, workspaceMember, sequenceStep, toneProfile, subscription, stripeConnection, invoice, customer, touch, clientEvent } = schema

/** The workspace of a signed-in person. Made on their first visit, with the defaults in PRD §12. */
export async function ensureWorkspace(user: { id: string; email: string; name?: string | null }): Promise<Workspace> {
  const db = system()
  const find = async () => (await db.select({ w: workspace }).from(workspace).innerJoin(workspaceMember, eq(workspaceMember.workspaceId, workspace.id)).where(eq(workspaceMember.userId, user.id)).limit(1))[0]?.w
  const known = await find()
  if (known) return known
  const at = now()
  const email = user.email.toLowerCase()
  await db.transaction(async (tx) => {
    const [w] = await tx.insert(workspace).values({ ownerUserId: user.id, ownerEmail: email, replyToEmail: email, ownerName: user.name?.trim() ?? '' }).onConflictDoNothing().returning()
    if (!w) return // Two tabs opened at once, and the other one made it
    await tx.insert(workspaceMember).values({ workspaceId: w.id, userId: user.id, role: 'owner' })
    await tx.insert(sequenceStep).values(DEFAULT_SEQUENCE.map((s) => ({ ...s, workspaceId: w.id })))
    await tx.insert(toneProfile).values({ workspaceId: w.id })
    await tx.insert(subscription).values({ workspaceId: w.id, trialEnd: minutesAfter(at, TRIAL_DAYS * 24 * 60) })
    await audit(tx, { workspaceId: w.id, actor: 'owner', userId: user.id, action: 'workspace_created', entity: 'workspace', entityId: w.id })
    await measure(tx, w.id, 'signed_up')
  })
  return (await find())!
}

type Who = { userId: string; workspaceId: string }

/** Checks a pasted key with Stripe, then stores it encrypted. The key itself is never sent back. */
export async function connectStripe(who: Who, key: string): Promise<{ ok: true; accountName: string | null } | Problem> {
  const check = await verifyKey(key)
  if (!check.ok) return check
  const db = system()
  const at = now()
  const encryptedKey = sealKey(key, who.workspaceId)
  await db.transaction(async (tx) => {
    const values = { encryptedKey, accountName: check.accountName, livemode: check.livemode, status: 'active' as const, checkedAt: at, lastError: null, syncStartedAt: null }
    await tx.insert(stripeConnection).values({ workspaceId: who.workspaceId, ...values }).onConflictDoUpdate({ target: stripeConnection.workspaceId, set: values })
    await audit(tx, { workspaceId: who.workspaceId, actor: 'owner', userId: who.userId, action: 'stripe_connected', entity: 'workspace', entityId: who.workspaceId, details: { livemode: check.livemode } })
    await measure(tx, who.workspaceId, 'stripe_connected')
  })
  return { ok: true, accountName: check.accountName }
}

/** Throws the key away and stops every send. Clients and invoices stay, so reconnecting picks up where it left off. */
export async function disconnectStripe(who: Who) {
  await system().transaction(async (tx) => {
    await tx.delete(stripeConnection).where(eq(stripeConnection.workspaceId, who.workspaceId))
    await takeBackQueued(tx, who.workspaceId)
    await audit(tx, { workspaceId: who.workspaceId, actor: 'owner', userId: who.userId, action: 'stripe_disconnected', entity: 'workspace', entityId: who.workspaceId })
  })
}

const takeBackQueued = (db: Db, workspaceId: string) =>
  db
    .update(touch)
    .set({ status: 'draft', approvedBy: null, actorUserId: null, approvedAt: null, scheduledFor: null, isTest: false, version: sql`${touch.version} + 1` })
    .where(and(eq(touch.workspaceId, workspaceId), eq(touch.status, 'queued')))

/** What still stands between this workspace and its clients. */
export async function goLiveProblem(db: Db, w: Workspace): Promise<string | null> {
  if (!w.companyName.trim() || !w.ownerName.trim()) return 'Add your name and your company’s name first. Clients see both.'
  if (!w.postalAddress?.trim()) return 'Add a postal address first. US email law asks for one in every message.'
  const [c] = await db.select({ status: stripeConnection.status, firstSyncAt: stripeConnection.firstSyncAt }).from(stripeConnection).where(eq(stripeConnection.workspaceId, w.id))
  if (!c) return 'Connect Stripe first.'
  if (c.status !== 'active') return 'Stripe refused your key. Connect it again first.'
  if (!c.firstSyncAt) return 'We’re still reading your invoices. Try again in a minute.'
  const [plan] = await db.select().from(subscription).where(eq(subscription.workspaceId, w.id))
  if (!planOpen(w, plan ?? null, now())) return 'Your trial has ended. Choose a plan first.'
  return null
}

/**
 * From tests to real clients. Everything tried out in Test Mode is undone: messages, skips, snoozes and answers.
 * Settings, the Dial, contacts and edited drafts stay. Anything late today counts as late on day one,
 * so its first message is never Firm and always waits.
 */
export async function goLive(who: Who): Promise<{ ok: true } | Problem> {
  const db = system()
  const at = now()
  const [w] = await db.select().from(workspace).where(eq(workspace.id, who.workspaceId))
  if (!w) return { ok: false, problem: 'We can’t find your workspace.' }
  if (!w.testMode) return { ok: true }
  const problem = await goLiveProblem(db, w)
  if (problem) return { ok: false, problem }
  const today = todayIn(w, at)

  await db.transaction(async (tx) => {
    await takeBackQueued(tx, w.id)
    await tx.delete(clientEvent).where(and(eq(clientEvent.workspaceId, w.id), eq(clientEvent.isTest, true)))
    // Each invoice goes back to where it stood when it was last live, or to the start
    await tx.execute(sql`
      update ${invoice} set
        current_step = coalesce((live_position ->> 'currentStep')::int, 0),
        last_sent_at = (live_position ->> 'lastSentAt')::timestamptz,
        last_overdue_on = (live_position ->> 'lastOverdueOn')::date,
        last_tone = live_position ->> 'lastTone',
        missed_promise = (live_position ->> 'missedPromise')::date,
        snoozed_until = (live_position ->> 'snoozedUntil')::date,
        pause_reason = live_position ->> 'pauseReason',
        promise_date = (live_position ->> 'promiseDate')::date,
        late_at_connect = case when live_position is null then coalesce(due_date < ${today}::date, false) else late_at_connect end,
        live_position = null
      where workspace_id = ${w.id}`)
    // A real client may have answered an older message in the meantime
    await tx.execute(sql`
      update ${invoice} i set pause_reason = e.type, promise_date = e.promised_date
      from (
        select distinct on (invoice_id) invoice_id, type, case when type = 'promise' then promised_date end as promised_date from ${clientEvent}
        where workspace_id = ${w.id} and type <> 'stop' and (handled_at is null or (outcome in ('looks_right', 'later') and promised_date >= ${today}::date))
        order by invoice_id, created_at desc
      ) e
      where i.id = e.invoice_id and i.status = 'open'`)
    await tx.update(touch).set({ status: 'draft', closedAt: null, positionBefore: null, version: sql`${touch.version} + 1` }).where(and(eq(touch.workspaceId, w.id), eq(touch.status, 'snoozed')))
    await tx.update(customer).set({ friendlyApprovals: sql`coalesce(${customer.liveApprovals}, 0)`, liveApprovals: null }).where(eq(customer.workspaceId, w.id))
    await tx.update(workspace).set({ testMode: false, wentLiveAt: at, setupDoneAt: w.setupDoneAt ?? at }).where(eq(workspace.id, w.id))
    await audit(tx, { workspaceId: w.id, actor: 'owner', userId: who.userId, action: 'went_live', entity: 'workspace', entityId: w.id })
    await measure(tx, w.id, 'went_live')
  })
  return { ok: true }
}

/** Back to tests. Messages waiting to go out come back to the owner, and we remember where everything stands. */
export async function backToTestMode(who: Who) {
  await system().transaction(async (tx) => {
    const [w] = await tx.select({ testMode: workspace.testMode }).from(workspace).where(eq(workspace.id, who.workspaceId)).for('update')
    if (!w || w.testMode) return
    await takeBackQueued(tx, who.workspaceId)
    await tx.execute(sql`
      update ${invoice} set live_position = jsonb_build_object('currentStep', current_step, 'lastSentAt', last_sent_at, 'lastOverdueOn', last_overdue_on, 'lastTone', last_tone, 'missedPromise', missed_promise, 'snoozedUntil', snoozed_until, 'pauseReason', pause_reason, 'promiseDate', promise_date)
      where workspace_id = ${who.workspaceId} and status = 'open'`)
    await tx.update(customer).set({ liveApprovals: sql`${customer.friendlyApprovals}` }).where(eq(customer.workspaceId, who.workspaceId))
    await tx.update(workspace).set({ testMode: true }).where(eq(workspace.id, who.workspaceId))
    await audit(tx, { workspaceId: who.workspaceId, actor: 'owner', userId: who.userId, action: 'test_mode_on', entity: 'workspace', entityId: who.workspaceId })
  })
}
