'use server'

import { redirect } from 'next/navigation'
import { appUrl, features } from '@folyu/backend/env'
import { log } from '@folyu/backend/log'
import { signInClient } from '@/lib/supabase'
import { network } from '@/lib/network'
import { afterSignIn } from '@/lib/session'
import { sendSignInLink } from '@folyu/backend/use-cases/sign-in'

export type SignIn = { sentTo: string } | { problem: string; email: string } | null

export async function sendLink(_: SignIn, form: FormData): Promise<SignIn> {
  const email = String(form.get('email') ?? '').slice(0, 400)
  const result = await sendSignInLink(email, await network())
  return result.ok ? { sentTo: result.email } : { problem: result.problem, email }
}

const KINDS = ['magiclink', 'signup', 'email'] as const

/** The button behind the emailed link. This is what uses it up. */
export async function openLink(form: FormData): Promise<void> {
  const token = String(form.get('t') ?? '')
  const kind = KINDS.find((k) => k === form.get('k')) ?? 'magiclink'
  if (!features().signIn || !token) redirect('/sign-in?used=1')
  const { error } = await (await signInClient()).auth.verifyOtp({ token_hash: token, type: kind })
  if (error) {
    log.info('sign_in.link_refused', { code: error.code ?? null })
    redirect('/sign-in?used=1')
  }
  redirect(await afterSignIn())
}

export async function withGoogle(): Promise<void> {
  if (!features().signIn || !features().google) redirect('/sign-in')
  const { data, error } = await (await signInClient()).auth.signInWithOAuth({ provider: 'google', options: { redirectTo: `${appUrl()}/sign-in/google`, skipBrowserRedirect: true } })
  if (error || !data.url) {
    log.error('sign_in.google', error ?? new Error('No address came back'))
    redirect('/sign-in?google=1')
  }
  redirect(data.url)
}
