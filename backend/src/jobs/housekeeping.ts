import { log } from '../lib/log'
import { checkHealth, clearOld } from '../use-cases/health'

/** Every hour: clears what has run out, and raises an alert when something is stuck (PRD §13). */
export async function housekeeping() {
  await clearOld()
  const health = await checkHealth()
  if (health.staleSyncs) log.alert('health.sync_is_old', { workspaces: health.staleSyncs })
  if (health.stuckMessages) log.alert('health.messages_stuck', { messages: health.stuckMessages })
  const { failed, sent } = health.failedSends
  // Over 2%, but one failure among a handful of messages isn't a trend
  if (failed >= 2 && failed / (failed + sent) > 0.02) log.alert('health.sends_failing', { failed, sent })
  return health
}
