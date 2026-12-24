import { eq } from 'drizzle-orm'
import { schema, system } from '../db'
import { accounts } from '../integrations/accounts'
import { cancelNow } from '../integrations/billing'
import { env, features } from '../lib/env'
import { log } from '../lib/log'

/**
 * Deletes a workspace: keys, clients, invoices, messages and settings. Every table points at the workspace row,
 * so removing it removes everything. Our own billing is cancelled first, so nobody pays for something that's gone.
 */
export async function deleteWorkspace(who: { userId: string; workspaceId: string }): Promise<void> {
  const db = system()
  const [s] = await db.select({ id: schema.subscription.providerSubscriptionId }).from(schema.subscription).where(eq(schema.subscription.workspaceId, who.workspaceId))
  if (s?.id && features().billing) await cancelNow(s.id)
  await db.delete(schema.workspace).where(eq(schema.workspace.id, who.workspaceId))
  log.info('workspace.deleted', { workspaceId: who.workspaceId })
}

/** The account itself. It goes last, once they're signed out. */
export async function deleteAccount(userId: string): Promise<void> {
  if (!features().signIn || !env().SUPABASE_SECRET_KEY) return
  const { error } = await accounts().deleteUser(userId)
  if (error) log.error('account.not_deleted', error)
}
