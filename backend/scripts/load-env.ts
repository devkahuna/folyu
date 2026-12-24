import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

/** The top of the repository, where .env.live and .local are, wherever a command is started. */
const ROOT = resolve(import.meta.dirname, '../..')

/**
 * Scripts work on the live settings in .env.live, or with --local on the stack that `npm run stack` is running.
 * Next.js never reads .env.live by itself, so live settings can't slip into the app on your machine.
 * ENV_FILE names another file. What is already set wins.
 */
export function loadEnv(): string | null {
  const file = resolve(ROOT, process.argv.includes('--local') ? `${process.env.LOCAL_DIR ?? '.local'}/env` : (process.env.ENV_FILE ?? '.env.live'))
  if (!existsSync(file)) return null
  process.loadEnvFile(file)
  return file
}
