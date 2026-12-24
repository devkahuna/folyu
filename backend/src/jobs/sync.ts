import { log } from '../lib/log'
import { syncWorkspace, workspacesToSync, type SyncResult } from '../use-cases/sync'

/** Every 15 minutes: which workspaces to read. On Trigger.dev each one gets its own run. */
export const syncAllList = () => workspacesToSync()

export const syncOne = (workspaceId: string): Promise<SyncResult> => syncWorkspace(workspaceId)

/** Without Trigger.dev, one after the other. A workspace that fails doesn't stop the rest. */
export async function syncEvery(ids: string[]): Promise<void> {
  for (const id of ids) {
    try {
      await syncOne(id)
    } catch (error) {
      log.error('sync.crashed', error, { workspaceId: id })
    }
  }
}
