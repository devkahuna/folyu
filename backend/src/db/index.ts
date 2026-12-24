import { sql, type ExtractTablesWithRelations } from 'drizzle-orm'
import type { PgDatabase } from 'drizzle-orm/pg-core'
import { drizzle, type PostgresJsQueryResultHKT } from 'drizzle-orm/postgres-js'
import { need } from '../lib/env'
import { openClient, type Client } from './connect'
import * as schema from './schema'

/** Either the database itself or a transaction on it, so a use case can run inside someone else's transaction. */
export type Db = PgDatabase<PostgresJsQueryResultHKT, typeof schema, ExtractTablesWithRelations<typeof schema>>

const store = globalThis as unknown as { folyuDb?: { db: ReturnType<typeof connect>; client: Client } }

type Waiting = PromiseLike<unknown> & { values: () => Waiting }

/**
 * One query at a time on a connection. Supabase's pooler (port 6543) can hang when a second query arrives before the
 * first is answered. Outside a transaction `max_pipeline: 1` sees to that. Inside one the driver sends everything at
 * once, whatever that setting says, so here each query waits for the one before it.
 */
function inTurn<T extends object>(tx: T): T {
  let last: Promise<unknown> = Promise.resolve()
  const wait = (query: Waiting): Waiting => ({
    values: () => wait(query.values()),
    then: (done, failed) => {
      const mine = last.then(() => query) // A query is sent when somebody waits for it, and not before
      last = mine.catch(() => {})
      return mine.then(done, failed)
    },
  })
  return new Proxy(tx, {
    get(target, name) {
      const value = Reflect.get(target, name) as unknown
      if (name === 'unsafe') return (...args: unknown[]) => wait((value as (...a: unknown[]) => Waiting)(...args))
      if (name === 'begin' || name === 'savepoint') return (...args: unknown[]) => (value as (...a: unknown[]) => unknown)(...args.slice(0, -1), (inner: object) => (args.at(-1) as (tx: object) => unknown)(inTurn(inner)))
      return value
    },
  })
}

function connect(client: Client) {
  // Only what happens inside a transaction has to queue. Outside one, queries can use several connections
  const begin = inTurn(client).begin
  return drizzle(new Proxy(client, { get: (target, name) => (name === 'begin' ? begin : Reflect.get(target, name)) }), { schema, casing: 'snake_case' })
}

/**
 * The database as the system: jobs, webhooks and the client page. Row-level security doesn't apply here,
 * so every query must name its workspace. Owner pages use asOwner instead.
 */
export function system() {
  if (!store.folyuDb) {
    // A few connections are enough for one instance of the app
    const client = openClient(need('DATABASE_URL'), { max: Number(process.env.DATABASE_POOL ?? 3), idle_timeout: 20 })
    store.folyuDb = { client, db: connect(client) }
  }
  return store.folyuDb.db
}

/** The database as one signed-in person. Postgres itself hides every other workspace. */
export function asOwner<T>(userId: string, work: (db: Db) => Promise<T>): Promise<T> {
  return system().transaction(async (tx) => {
    const claims = JSON.stringify({ sub: userId, role: 'authenticated' })
    await tx.execute(sql`select set_config('request.jwt.claims', ${claims}, true), set_config('role', 'authenticated', true)`)
    return work(tx)
  })
}

export async function closeDb() {
  await store.folyuDb?.client.end({ timeout: 5 })
  store.folyuDb = undefined
}

export { schema }
