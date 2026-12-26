/** Brings the database up to date. Run it before every deploy: npm run db:migrate */
import { drizzle } from 'drizzle-orm/postgres-js'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import { join } from 'node:path'
import { openClient } from '../src/db/connect'
import { loadEnv } from './load-env'

export async function migrateDatabase(url: string) {
  const client = openClient(url, { max: 1, query_timeout: 0 }) // A migration may take its time
  try {
    await migrate(drizzle(client), { migrationsFolder: join(import.meta.dirname, '../migrations'), migrationsSchema: 'app_migrations' })
  } finally {
    await client.end()
  }
}

if (process.argv[1]?.endsWith('migrate.ts')) {
  loadEnv()
  const url = process.env.DATABASE_URL
  if (!url) {
    console.error('DATABASE_URL is not set. See .env.example.')
    process.exit(1)
  }
  if (/@db\.[a-z0-9-]+\.supabase\.co(?::\d+)?\//i.test(url)) {
    console.error('That is the Direct connection host. In Supabase: Connect, Transaction pooler (port 6543).')
    process.exit(1)
  }
  await migrateDatabase(url)
  console.log('The database is up to date.')
}
