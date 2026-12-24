import { idempotencyKeys, tasks } from '@trigger.dev/sdk'
import { eq } from 'drizzle-orm'
import { schema, system } from '../db'
import { now } from '../lib/clock'
import { features } from '../lib/env'
import { log } from '../lib/log'

/**
 * Asks for a sync from a web request. The work itself never runs in the request.
 * We leave a note in the database, which the job that runs every minute picks up, and then ask Trigger.dev to do it now.
 * So if Trigger.dev can't be reached, or on your own machine, it still happens within a minute.
 */
export async function startSync(workspaceId: string): Promise<void> {
  const { stripeConnection } = schema
  const [row] = await system().update(stripeConnection).set({ syncWantedAt: now() }).where(eq(stripeConnection.workspaceId, workspaceId)).returning({ status: stripeConnection.status })
  if (row?.status !== 'active' || !features().jobs) return
  try {
    // Several tabs opening at once ask for one run, not five
    const idempotencyKey = await idempotencyKeys.create(`sync-${workspaceId}`, { scope: 'global' })
    await tasks.trigger('sync-workspace', { workspaceId }, { idempotencyKey, idempotencyKeyTTL: '20s', concurrencyKey: workspaceId })
  } catch (error) {
    log.error('sync.not_started', error, { workspaceId })
  }
}
