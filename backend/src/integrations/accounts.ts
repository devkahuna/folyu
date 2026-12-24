import { createClient } from '@supabase/supabase-js'
import { need } from '../lib/env'

/** Makes sign-in links and deletes accounts. It uses the secret key, so it stays in the backend. The pages have their own client, without it. */
export const accounts = () => createClient(need('NEXT_PUBLIC_SUPABASE_URL'), need('SUPABASE_SECRET_KEY'), { auth: { persistSession: false, autoRefreshToken: false } }).auth.admin
