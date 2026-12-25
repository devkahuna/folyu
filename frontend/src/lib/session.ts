import 'server-only'
import { features, isAdminEmail } from '@folyu/backend/env'
import { ownerOf, type Owner } from '@folyu/backend/use-cases/owner'
import { notFound, redirect } from 'next/navigation'
import { cache } from 'react'
import { signInClient } from './supabase'

export type SignedIn = { id: string; email: string; name: string | null }

/** The Supabase account, before any workspace is made or opened. Read once per request. */
export const signedIn = cache(async (): Promise<SignedIn | null> => {
  if (!features().signIn) return null
  const { data } = await (await signInClient()).auth.getClaims()
  const claims = data?.claims
  if (!claims?.sub || !claims.email) return null
  const profile = claims.user_metadata as { full_name?: string; name?: string } | undefined
  return { id: claims.sub, email: claims.email, name: profile?.full_name ?? profile?.name ?? null }
})

/** Who is asking. Read once per request, however many parts of a page need it. */
export const session = cache(async (): Promise<Owner | null> => {
  const user = await signedIn()
  return user ? ownerOf(user) : null
})

/** Where somebody lands after signing in. Straight to setup if they're new, not by way of an inbox that sends them on. */
export const afterSignIn = async () => {
  const user = await signedIn()
  if (!user) return '/sign-in'
  if (isAdminEmail(user.email)) return '/admin'
  const owner = await ownerOf(user)
  return owner.workspace.setupDoneAt ? '/inbox' : '/setup'
}

export async function requireOwner(): Promise<Owner> {
  return (await session()) ?? redirect('/sign-in')
}

/** The internal admin view: a real Supabase session, and the address on ADMIN_EMAILS. No workspace is made. */
export async function requireAdmin(): Promise<SignedIn> {
  const user = await signedIn()
  if (!user) redirect('/sign-in')
  if (!isAdminEmail(user.email)) notFound()
  return user
}
