import { sql } from 'drizzle-orm'
import { connect, createServer } from 'node:net'
import { afterAll, beforeAll, expect, inject, it } from 'vitest'
import { asOwner, closeDb, system } from '../../backend/src/db'

/**
 * Supabase's pooler can hang when a second query arrives before the first is answered. This sits between the app and
 * Postgres and counts how many are on their way at once on each connection. More than one is too many.
 */
let worst = 0
const real = new URL(inject('databaseUrl'))
/** Calls back with the type of every whole message in a stream of them. */
const reader = (seen: (type: string) => void, skipFirst: boolean) => {
  let buffer = Buffer.alloc(0)
  let skip = skipFirst
  return (chunk: Buffer) => {
    buffer = Buffer.concat([buffer, chunk])
    for (;;) {
      const head = skip ? 0 : 1 // The very first message has no type
      if (buffer.length < head + 4) return
      const length = head + buffer.readInt32BE(head)
      if (buffer.length < length) return
      if (!skip) seen(String.fromCharCode(buffer[0]!))
      skip = false
      buffer = buffer.subarray(length)
    }
  }
}
const between = createServer((app) => {
  const postgres = connect(Number(real.port), real.hostname)
  let open = 0
  const asked = reader((type) => void ((type === 'S' || type === 'Q') && (worst = Math.max(worst, ++open))), true)
  const answered = reader((type) => void (type === 'Z' && (open = Math.max(0, open - 1))), false)
  app.on('data', (d: Buffer) => (asked(d), postgres.write(d)))
  postgres.on('data', (d: Buffer) => (answered(d), app.write(d)))
  for (const [a, b] of [[app, postgres], [postgres, app]] as const) a.on('close', () => b.destroy()).on('error', () => b.destroy())
})

beforeAll(async () => {
  await new Promise<void>((done) => between.listen(0, '127.0.0.1', done))
  process.env.DATABASE_URL = `postgres://${real.username}:${real.password}@127.0.0.1:${(between.address() as { port: number }).port}${real.pathname}`
})
afterAll(async () => {
  await closeDb()
  between.close()
})

const numbers = [1, 2, 3, 4, 5, 6, 7, 8]
const ask = (db: { execute: ReturnType<typeof system>['execute'] }) => Promise.all(numbers.map(async (n) => (await db.execute<{ n: number }>(sql`select ${n}::int as n`))[0]!.n))

it('never has two queries on their way on one connection', async () => {
  await system().execute(sql`select 1`)
  worst = 0
  expect(await ask(system())).toEqual(numbers)
  expect(await asOwner(crypto.randomUUID(), ask)).toEqual(numbers)
  expect(await system().transaction(async (tx) => [await ask(tx), await tx.transaction(ask)])).toEqual([numbers, numbers])
  expect(await Promise.all([asOwner(crypto.randomUUID(), ask), asOwner(crypto.randomUUID(), ask), ask(system())])).toEqual([numbers, numbers, numbers])
  expect(worst).toBe(1)
})

it('still says what went wrong, and goes on afterwards', async () => {
  await expect(system().transaction(async (tx) => Promise.all([tx.execute(sql`select 1`), tx.execute(sql`select nonsense`), tx.execute(sql`select 2`)]))).rejects.toThrow()
  expect(await asOwner(crypto.randomUUID(), ask)).toEqual(numbers)
})
