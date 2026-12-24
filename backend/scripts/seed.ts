/**
 * An empty workspace for somebody, without waiting for them to sign up: npm run db:seed -- maya@fieldwork.com
 * It has the usual settings and nothing else. No sample clients: PRD P00 doesn't allow made-up data.
 */
import { loadEnv } from './load-env'

loadEnv()
const email = process.argv.slice(2).find((a) => a.includes('@'))?.trim().toLowerCase()
if (!email) {
  console.error('Whose workspace? npm run db:seed -- maya@fieldwork.com')
  process.exit(1)
}
const { createClient } = await import('@supabase/supabase-js')
const { need } = await import('../src/lib/env')
const { closeDb } = await import('../src/db')
const { ensureWorkspace } = await import('../src/use-cases/workspaces')

// Asking for a link makes the account if there isn't one. The link itself isn't used.
const { data, error } = await createClient(need('NEXT_PUBLIC_SUPABASE_URL'), need('SUPABASE_SECRET_KEY'), { auth: { persistSession: false, autoRefreshToken: false } }).auth.admin.generateLink({ type: 'magiclink', email })
if (error || !data.user) throw error ?? new Error('Supabase gave no user back')
const workspace = await ensureWorkspace({ id: data.user.id, email })
console.log(`${email} has workspace ${workspace.id}. They can sign in at any time.`)
await closeDb()
