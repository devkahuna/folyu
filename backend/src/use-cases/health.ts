import { and, eq, gte, isNull, lt, or, sql } from 'drizzle-orm'
import { schema, system } from '../db'
import { minutesAfter, now } from '../lib/clock'

/** Is anything broken that nobody has noticed yet? Read by /api/health and by the daily job. */
const { stripeConnection, touch, event, rateLimit, webhookEvent, auditLead } = schema

export type Health = { ok: boolean; staleSyncs: number; stuckMessages: number; failedSends: { failed: number; sent: number } }

export async function checkHealth(): Promise<Health> {
  const db = system()
  const at = now()
  const hourAgo = minutesAfter(at, -60)
  const count = sql<number>`count(*)::int`
  // Connected more than an hour ago, and not read since. A key the owner deleted isn't our outage.
  const [stale] = await db.select({ n: count }).from(stripeConnection).where(and(eq(stripeConnection.status, 'active'), lt(stripeConnection.createdAt, hourAgo), or(isNull(stripeConnection.lastSyncAt), lt(stripeConnection.lastSyncAt, hourAgo))))
  const [stuck] = await db.select({ n: count }).from(touch).where(or(and(eq(touch.status, 'sending'), lt(touch.claimedAt, minutesAfter(at, -30))), and(eq(touch.status, 'queued'), lt(touch.scheduledFor, minutesAfter(at, -120)))))
  const day = minutesAfter(at, -24 * 60)
  const [failed] = await db.select({ n: count }).from(event).where(and(eq(event.name, 'send_failed'), gte(event.at, day)))
  const [sent] = await db.select({ n: count }).from(event).where(and(eq(event.name, 'sent'), gte(event.at, day)))
  const [staleSyncs, stuckMessages, failedSends] = [stale!.n, stuck!.n, { failed: failed!.n, sent: sent!.n }]
  return { ok: staleSyncs === 0 && stuckMessages === 0, staleSyncs, stuckMessages, failedSends }
}

/** Counters and webhook IDs that have done their job. */
export async function clearOld(): Promise<void> {
  const db = system()
  const at = now()
  await db.delete(rateLimit).where(lt(rateLimit.expiresAt, at))
  await db.delete(webhookEvent).where(lt(webhookEvent.receivedAt, minutesAfter(at, -30 * 24 * 60)))
  // The privacy page promises this
  await db.delete(auditLead).where(lt(auditLead.createdAt, minutesAfter(at, -365 * 24 * 60)))
}
