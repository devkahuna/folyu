import { eq } from 'drizzle-orm'
import { schema, type Db } from '../db'
import type { Subscription, Workspace } from '../db/schema'
import { now } from '../lib/clock'
import { features } from '../lib/env'

/**
 * Whether anything may be sent. While our own billing isn't switched on, trials don't run out,
 * so the first owners can start before the company question is settled.
 */
export function planOpen(workspace: Pick<Workspace, 'planStatus'>, subscription: Pick<Subscription, 'trialEnd'> | null, at: Date): boolean {
  if (workspace.planStatus === 'active' || workspace.planStatus === 'past_due') return true
  if (workspace.planStatus === 'ended') return false
  return !features().billing || !subscription || subscription.trialEnd > at
}

export async function canSendNow(db: Db, w: Workspace): Promise<boolean> {
  const [s] = await db.select().from(schema.subscription).where(eq(schema.subscription.workspaceId, w.id))
  return planOpen(w, s ?? null, now())
}

export const daysLeft = (subscription: Pick<Subscription, 'trialEnd'>, at: Date) => Math.max(0, Math.ceil((subscription.trialEnd.getTime() - at.getTime()) / 86_400_000))
