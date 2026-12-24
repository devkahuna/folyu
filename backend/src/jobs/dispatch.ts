import { dispatchDue } from '../use-cases/dispatch'
import { workspacesToSync } from '../use-cases/sync'
import { syncEvery } from './sync'

/** Every minute: messages whose time has come, then syncs somebody asked for that haven't started. */
export async function dispatch() {
  const tally = await dispatchDue()
  await syncEvery(await workspacesToSync({ wanted: true }))
  return tally
}
