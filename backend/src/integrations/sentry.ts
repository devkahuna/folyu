import * as Sentry from '@sentry/node'
import { env } from '../lib/env'
import { scrubEvent } from '../lib/log'

/** Turned on by SENTRY_DSN, for the app and for the jobs. Everything passes through the same cleaning as our logs. */
export function watchErrors() {
  const dsn = env().SENTRY_DSN
  if (!dsn || Sentry.isInitialized()) return
  Sentry.init({
    dsn,
    environment: env().FLY_APP_NAME ? 'production' : 'jobs',
    tracesSampleRate: 0,
    // Only what we put in ourselves: no people, cookies, headers, bodies, queries or prompts
    dataCollection: { userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false, databaseQueryData: false, genAI: { inputs: false, outputs: false } },
    beforeSend: (event) => scrubEvent(event),
    beforeBreadcrumb: () => null,
  })
}
