import { syncEnvVars } from '@trigger.dev/build/extensions/core'
import { defineConfig } from '@trigger.dev/sdk'

/** The jobs' own settings: npm run trigger:deploy. They get their values from .env.live at every deploy, so there's one list to keep. */
const PLAIN = ['APP_URL', 'NEXT_PUBLIC_SUPABASE_URL', 'FROM_ADDRESS', 'REPLY_DOMAIN', 'SUPPORT_EMAIL', 'LEADS_TO', 'COMPANY_LEGAL_NAME', 'COMPANY_ADDRESS', 'LLM_BASE_URL', 'LLM_MODEL', 'LLM_FALLBACK_BASE_URL', 'LLM_FALLBACK_MODEL']
const SECRET = ['DATABASE_URL', 'ENCRYPTION_KEY', 'STRIPE_SECRET_KEY', 'OUTBOX_API_KEY', 'LLM_API_KEY', 'LLM_FALLBACK_API_KEY', 'SENTRY_DSN']

export default defineConfig({
  project: process.env.TRIGGER_PROJECT_REF ?? 'proj_jxeotsdtvtapywhkwqcv',
  // The version everything is tested on. Fly gets the same one from "engines" in package.json
  runtime: 'node-24',
  dirs: ['./src/trigger'],
  maxDuration: 300,
  retries: { enabledInDev: false, default: { maxAttempts: 3, minTimeoutInMs: 1000, maxTimeoutInMs: 10_000, factor: 2, randomize: true } },
  build: {
    extensions: [
      syncEnvVars(() => [...PLAIN.map((name) => ({ name, isSecret: false })), ...SECRET.map((name) => ({ name, isSecret: true }))].flatMap(({ name, isSecret }) => (process.env[name] ? [{ name, value: process.env[name], isSecret }] : []))),
    ],
  },
})
