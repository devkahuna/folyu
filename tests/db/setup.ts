import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { TestProject } from 'vitest/node'
import { freePort, startPostgres } from '../../dev/postgres'
import { migrateDatabase } from '../../backend/scripts/migrate'

/** One real Postgres for all database tests, thrown away afterwards. */
export default async function setup(project: TestProject) {
  const base = process.env.TEST_TMP ?? tmpdir()
  const postgres = await startPostgres({ dir: join(mkdtempSync(join(base, 'folyu-test-')), 'pg'), port: await freePort(), keep: false })
  await migrateDatabase(postgres.url)
  project.provide('databaseUrl', postgres.url)
  return postgres.stop
}

declare module 'vitest' {
  export interface ProvidedContext {
    databaseUrl: string
  }
}
