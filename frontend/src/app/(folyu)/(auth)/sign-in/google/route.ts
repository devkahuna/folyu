import { redirect } from 'next/navigation'
import type { NextRequest } from 'next/server'
import { features } from '@folyu/backend/env'
import { log } from '@folyu/backend/log'
import { signInClient } from '@/lib/supabase'
import { afterSignIn } from '@/lib/session'

/** Where Google sends the owner back to. */
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get('code')
  if (!code || !features().signIn) redirect('/sign-in?google=1')
  const { error } = await (await signInClient()).auth.exchangeCodeForSession(code)
  if (error) {
    log.warn('sign_in.google_refused', { code: error.code ?? null })
    redirect('/sign-in?google=1')
  }
  redirect(await afterSignIn())
}
