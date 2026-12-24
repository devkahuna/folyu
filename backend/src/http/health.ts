import { log } from '../lib/log'
import { checkHealth, type Health } from '../use-cases/health'

/**
 * For an uptime check. It counts what's stuck and names nobody.
 *
 * Anybody can call it, as often as they like, and it costs four queries over some of the biggest tables, so the answer
 * is shared: one read every ten seconds, however many calls arrive, and a burst that arrives at once waits for that one
 * read instead of starting its own. A failure is never kept, so a database that has gone away says so at once.
 */
const FRESH_MS = 10_000
let answered: { at: number; health: Health } | null = null
let asking: Promise<Health> | null = null

function metered(): Promise<Health> {
  if (answered && Date.now() - answered.at < FRESH_MS) return Promise.resolve(answered.health)
  asking ??= checkHealth()
    .then((health) => {
      answered = { at: Date.now(), health }
      return health
    })
    .finally(() => {
      asking = null
    })
  return asking
}

export async function GET() {
  try {
    const health = await metered()
    return Response.json(health, { status: health.ok ? 200 : 503, headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    log.error('health.no_database', error)
    return Response.json({ ok: false, database: false }, { status: 503, headers: { 'Cache-Control': 'no-store' } })
  }
}
