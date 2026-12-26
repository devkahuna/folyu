/**
 * Puts the settings in .env.live on Fly and deploys one machine: npm run deploy
 *
 * Fly reads runtime settings from its secrets, but the front page and the browser build are made at build time.
 * The public settings and the company's details go in as build arguments; the main model's three settings go in as
 * build secrets, so the landing page knows whether to promise drafts in the owner's voice without putting the key
 * in the image. The fallback and everything else run from the secrets set here.
 */
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')
const ENV_FILE = resolve(ROOT, process.env.ENV_FILE ?? '.env.live')
if (!existsSync(ENV_FILE)) {
  console.error('There is no .env.live yet. docs/launch.md, step 3, makes it.')
  process.exit(1)
}
process.loadEnvFile(ENV_FILE)
const fly = process.platform === 'win32' ? 'fly.exe' : 'fly'

/** What the front page and the Next.js build read. None of it is secret. */
const BUILD_ARGS = ['APP_URL', 'NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'GOOGLE_SIGN_IN', 'SUPPORT_EMAIL', 'COMPANY_LEGAL_NAME', 'COMPANY_ADDRESS']
/** The front page only asks whether a model is set. These go in as Docker build secrets, never as build arguments. */
const BUILD_SECRETS = ['LLM_API_KEY', 'LLM_BASE_URL', 'LLM_MODEL']

const args = ['deploy', '--ha=false']
for (const name of BUILD_ARGS) if (process.env[name]) args.push('--build-arg', `${name}=${process.env[name]}`)
for (const name of BUILD_SECRETS) if (process.env[name]) args.push('--build-secret', `${name}=${process.env[name]}`)
args.push(...process.argv.slice(2))

// Stage the settings so a failed build leaves the running app on its old settings.
const imported = spawnSync(fly, ['secrets', 'import', '--stage'], { cwd: ROOT, input: readFileSync(ENV_FILE), stdio: ['pipe', 'inherit', 'inherit'] })
if (imported.error) {
  console.error(`Could not run ${fly}: ${imported.error.message}. Install flyctl first: docs/launch.md, step 7.`)
  process.exit(1)
}
if (imported.status !== 0) process.exit(imported.status ?? 1)

const child = spawn(fly, args, { cwd: ROOT, stdio: 'inherit' })
child.on('error', (error) => {
  console.error(error.message)
  process.exit(1)
})
child.on('exit', (code, signal) => process.exit(signal ? 1 : (code ?? 1)))
