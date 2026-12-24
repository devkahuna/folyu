import { accounts } from '../integrations/accounts'
import { buildOwnerMail } from '../integrations/email/owner-mail'
import { sendEmail } from '../integrations/email/send'
import { appUrl, features } from '../lib/env'
import { log } from '../lib/log'
import { readEmail } from './clients'
import type { Problem } from './drafts'
import { allow } from './rate-limit'

/** Emails a sign-in link. A new address gets an account, so signing up and signing in are the same step. */
export async function sendSignInLink(typed: string, from: string): Promise<{ ok: true; email: string } | Problem> {
  const email = readEmail(typed)
  if (!email) return { ok: false, problem: 'That doesn’t look like an email address. It should be like maya@fieldwork.com.' }
  if (!features().signIn || !features().email) {
    log.alert('sign_in.not_set_up', { signIn: features().signIn, email: features().email })
    return { ok: false, problem: 'Signing in isn’t set up on this server yet.' }
  }
  const slow = { ok: false, problem: 'That’s a lot of links in a short time. Use the newest one in your inbox, or try again in an hour.' } as const
  if (!(await allow('sign-in-email', email, 6, 60)) || !(await allow('sign-in-network', from, 30, 60))) return slow

  // The link opens a page of ours with a button. Mail scanners open links by themselves, and that alone must not use it up.
  const { data, error } = await accounts().generateLink({ type: 'magiclink', email })
  if (error || !data.properties?.hashed_token) {
    log.error('sign_in.no_link', error ?? new Error('No token came back'))
    return { ok: false, problem: 'We couldn’t make a link just now. Try again in a minute.' }
  }
  const url = `${appUrl()}/sign-in/open?${new URLSearchParams({ t: data.properties.hashed_token, k: data.properties.verification_type })}`
  const sent = await sendEmail(
    buildOwnerMail({ to: email, subject: 'Your link to Folyu', text: 'Here’s your link to sign in. It works once, for one hour.', button: { label: 'Open Folyu', url }, after: 'Didn’t ask for this? You can ignore it. Nobody gets in without this email.' }),
    `sign-in-${crypto.randomUUID()}`,
  )
  if (!sent.ok) {
    log.alert('sign_in.not_sent', { reason: sent.reason })
    return { ok: false, problem: 'We couldn’t send the email just now. Try again in a minute.' }
  }
  return { ok: true, email }
}
