import { schedules, task } from '@trigger.dev/sdk'
import { dispatch } from '../jobs/dispatch'
import { housekeeping } from '../jobs/housekeeping'
import { summaries } from '../jobs/summaries'
import { syncAllList, syncOne } from '../jobs/sync'

/**
 * The schedule. Each job is a plain function in ../jobs, and every one of them is safe to run twice.
 * Trigger.dev spreads runs over up to an hour unless told not to. These are told: a 9:00 email should come at 9:00.
 */
const onTheDot = <Pattern extends string>(pattern: Pattern) => ({ pattern, window: '0m' as const })

export const syncWorkspaceTask = task({
  id: 'sync-workspace',
  // One run per workspace at a time: the concurrency key is the workspace
  queue: { concurrencyLimit: 1 },
  maxDuration: 300,
  retry: { maxAttempts: 2 },
  run: ({ workspaceId }: { workspaceId: string }) => syncOne(workspaceId),
})

export const syncAllTask = schedules.task({
  id: 'sync-all',
  cron: onTheDot('*/15 * * * *'),
  run: async ({ timestamp }) => {
    const ids = await syncAllList()
    const quarter = timestamp.toISOString().slice(0, 16)
    for (let n = 0; n < ids.length; n += 500) {
      await syncWorkspaceTask.batchTrigger(ids.slice(n, n + 500).map((workspaceId) => ({ payload: { workspaceId }, options: { concurrencyKey: workspaceId, idempotencyKey: `${quarter}-${workspaceId}`, idempotencyKeyTTL: '1h' } })))
    }
    return { workspaces: ids.length }
  },
})

export const dispatchTask = schedules.task({
  id: 'dispatch',
  cron: onTheDot('* * * * *'),
  queue: { concurrencyLimit: 1 },
  maxDuration: 300,
  run: () => dispatch(),
})

export const summariesTask = schedules.task({ id: 'summaries', cron: onTheDot('*/15 * * * *'), queue: { concurrencyLimit: 1 }, run: () => summaries() })

export const housekeepingTask = schedules.task({ id: 'housekeeping', cron: '20 * * * *', run: () => housekeeping() })
