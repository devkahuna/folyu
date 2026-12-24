import postgres from 'postgres'
import { afterAll, expect, inject, it } from 'vitest'
import { migrateDatabase } from '../../backend/scripts/migrate'

/** On Supabase the migrations run as `postgres`, which isn't a superuser there. This plays that role on a database of its own. */
const admin = postgres(inject('databaseUrl'), { max: 1, onnotice: () => {} })
const url = new URL(inject('databaseUrl'))
Object.assign(url, { username: 'like_supabase', password: 'pw', pathname: '/like_supabase' })

afterAll(async () => {
  await admin.unsafe('drop database if exists like_supabase with (force)')
  await admin.end()
})

it('migrates without a superuser, twice, and owner pages can use what it makes', async () => {
  await admin.unsafe(`create role like_supabase login password 'pw' createdb createrole bypassrls`)
  await admin.unsafe('grant authenticated to like_supabase')
  await admin.unsafe('create database like_supabase owner like_supabase')
  await migrateDatabase(url.href)
  await migrateDatabase(url.href)
  const sql = postgres(url.href, { max: 1, prepare: false, onnotice: () => {} })
  try {
    await sql.begin(async (tx) => {
      await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: crypto.randomUUID() })}, true), set_config('role', 'authenticated', true)`
      expect(await tx`select id from app.workspace`).toHaveLength(0)
    })
    const secret = sql.begin(async (tx) => {
      await tx`select set_config('role', 'authenticated', true)`
      return tx`select encrypted_key from app.stripe_connection`
    })
    await expect(secret).rejects.toThrow(/permission denied/)
  } finally {
    await sql.end()
  }
})
