import postgres, { type Options } from 'postgres'

export type Client = ReturnType<typeof postgres>

/**
 * The one way to reach Postgres, for the app, the jobs and the scripts.
 * - Encrypted, unless it's on this machine. The driver wouldn't insist by itself.
 * - Nothing prepared: Supabase's pooler hands a different connection to each transaction.
 * - One query at a time on a connection: that pooler can hang on a second one. index.ts does the same inside transactions.
 * - A query without an answer in 30 seconds fails, so nothing hangs for good.
 */
export function openClient(url: string, options: Options<Record<string, never>> = {}): Client {
  const { hostname } = new URL(url)
  const here = hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]'
  return postgres(url, { ssl: here ? false : 'require', prepare: false, max_pipeline: 1, connect_timeout: 10, query_timeout: 30, onnotice: () => {}, ...options })
}
