/** A real Postgres on your machine, with nothing to install. For development and tests only. */
import EmbeddedPostgres from 'embedded-postgres'
import { existsSync } from 'node:fs'
import { createServer } from 'node:net'
import { join } from 'node:path'

export async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer()
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      server.close(() => resolve(typeof address === 'object' && address ? address.port : 0))
    })
  })
}

export async function startPostgres({ dir, port, keep, memory = '32MB' }: { dir: string; port: number; keep: boolean; memory?: string }) {
  const pg = new EmbeddedPostgres({
    databaseDir: dir,
    port,
    user: 'postgres',
    password: 'postgres',
    persistent: keep,
    postgresFlags: ['-c', `shared_buffers=${memory}`, '-c', 'fsync=off', '-c', 'max_connections=40', '-c', 'listen_addresses=127.0.0.1'],
    onLog: () => {},
    onError: (e) => {
      if (e instanceof Error) console.error('Postgres:', e.message)
    },
  })
  const isNew = !existsSync(join(dir, 'PG_VERSION'))
  if (isNew) await pg.initialise()
  await pg.start()
  if (isNew) await pg.createDatabase('folyu')
  return { url: `postgres://postgres:postgres@127.0.0.1:${port}/folyu`, stop: () => pg.stop() }
}
