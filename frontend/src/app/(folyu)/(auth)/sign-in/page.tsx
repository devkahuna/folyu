import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { env, features, isLocalStack } from '@folyu/backend/env'
import { afterSignIn, signedIn } from '@/lib/session'
import { withGoogle } from './actions'
import { SignInForm } from './form'

export const metadata: Metadata = { title: 'Sign in' }

const NOTES: Record<string, string> = {
  used: 'That link has been used, or it’s more than an hour old. Here’s where you get a new one.',
  google: 'Google didn’t let us in. Try again, or use a link by email.',
  gone: 'Your workspace is deleted, along with your Stripe key. Thank you for trying Folyu.',
}

/** Get in without a password. */
export default async function SignInPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  if (await signedIn()) redirect(await afterSignIn())
  const query = await searchParams
  const note = Object.keys(NOTES).find((k) => query[k])
  return (
    <div className="cast mr-2" style={{ '--len': 34 } as React.CSSProperties}>
      <div className="sheet sheet-open p-6 sm:p-8">
        {note && <p className="mb-5 rounded-field bg-background px-4 py-3">{NOTES[note]}</p>}
        <SignInForm mailbox={isLocalStack() ? (env().LOCAL_WORLD_URL ?? null) : null} />
        {features().google && (
          <form action={withGoogle} className="mt-6 border-t border-border pt-6">
            <button type="submit" className="btn min-h-[52px] w-full">
              <GoogleMark />
              Continue with Google
            </button>
          </form>
        )}
      </div>
    </div>
  )
}

const GoogleMark = () => (
  <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true">
    <path fill="#4285F4" d="M23.5 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.09 3.57-5.16 3.57-8.81z" />
    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.87-3c-1.07.72-2.44 1.14-4.06 1.14-3.12 0-5.77-2.11-6.71-4.95H1.29v3.1A12 12 0 0 0 12 24z" />
    <path fill="#FBBC05" d="M5.29 14.28a7.2 7.2 0 0 1 0-4.56v-3.1h-4a12 12 0 0 0 0 10.76z" />
    <path fill="#EA4335" d="M12 4.77c1.76 0 3.34.6 4.59 1.8l3.43-3.44A11.97 11.97 0 0 0 1.29 6.62l4 3.1C6.23 6.88 8.88 4.77 12 4.77z" />
  </svg>
)
