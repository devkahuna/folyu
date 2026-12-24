import { tasks } from '@trigger.dev/sdk'
import { watchErrors } from '../integrations/sentry'
import { log } from '../lib/log'

/** Loaded before every job. A job that has failed for good raises an alert (PRD §13). */
watchErrors()

tasks.onFailure(({ ctx, error }) => {
  log.alert('job.failed', { job: ctx.task.id, run: ctx.run.id, error })
})
