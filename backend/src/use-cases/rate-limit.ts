import { sql } from 'drizzle-orm'
import { schema, system } from '../db'
import { minutesAfter, now } from '../lib/clock'
import { blind } from '../lib/crypto'

/** Counts something in a window of time. Keys are hashed, so no address or network is kept. False when it's too much. */
export async function allow(what: string, who: string, limit: number, minutes: number): Promise<boolean> {
  const at = now()
  const { rateLimit } = schema
  const [row] = await system()
    .insert(rateLimit)
    .values({ key: blind(`${what}:${who}`), hits: 1, expiresAt: minutesAfter(at, minutes) })
    .onConflictDoUpdate({
      target: rateLimit.key,
      set: {
        hits: sql`case when ${rateLimit.expiresAt} <= ${at.toISOString()}::timestamptz then 1 else ${rateLimit.hits} + 1 end`,
        expiresAt: sql`case when ${rateLimit.expiresAt} <= ${at.toISOString()}::timestamptz then excluded.expires_at else ${rateLimit.expiresAt} end`,
      },
    })
    .returning({ hits: rateLimit.hits })
  return (row?.hits ?? 1) <= limit
}
