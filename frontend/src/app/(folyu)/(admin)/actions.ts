'use server'

import { redirect } from 'next/navigation'
import { signInClient } from '@/lib/supabase'

export async function signOutAdmin(): Promise<void> {
  await (await signInClient()).auth.signOut()
  redirect('/sign-in')
}
