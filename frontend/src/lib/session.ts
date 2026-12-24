import 'server-only'
import { features } from '@folyu/backend/env'
import { ownerOf, type Owner } from '@folyu/backend/use-cases/owner'
import { redirect } from 'next/navigation'
import { cache } from 'react'
import { signInClient } from './supabase'

/** Who is asking. Read once per request, however many parts of a page need it. */
export const session = cache(async (): Promise<Owner | null> => {
  if (!features().signIn) return null
  const { data } = await (await signInClient()).auth.getClaims()
  const claims = data?.claims
  if (!claims?.sub || !claims.email) return null
  const profile = claims.user_metadata as { full_name?: string; name?: string } | undefined
  return ownerOf({ id: claims.sub, email: claims.email, name: profile?.full_name ?? profile?.name ?? null })
})

/** Where somebody lands after signing in. Straight to setup if they're new, not by way of an inbox that sends them on. */
export const afterSignIn = async () => ((await session())?.workspace.setupDoneAt ? '/inbox' : '/setup')

export async function requireOwner(): Promise<Owner> {
  return (await session()) ?? redirect('/sign-in')
}
