import { log } from '../lib/log'
import { checkHealth } from '../use-cases/health'

/** For an uptime check. It counts what's stuck and names nobody. */
export async function GET() {
  try {
    const health = await checkHealth()
    return Response.json(health, { status: health.ok ? 200 : 503, headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    log.error('health.no_database', error)
    return Response.json({ ok: false, database: false }, { status: 503, headers: { 'Cache-Control': 'no-store' } })
  }
}
