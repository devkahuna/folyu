import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { isLocalStack, need } from '@folyu/backend/env'

/** Sign-in, and nothing else. Data comes from the backend. The browser never talks to Supabase itself. */

/**
 * On your own machine the preview can sit in a frame on another site, where a normal cookie isn't kept.
 * In production cookies are Lax, HTTPS only, and out of reach of scripts.
 */
export const cookieOptions = (): CookieOptions =>
  isLocalStack() && process.env.APP_URL?.startsWith('https')
    ? { sameSite: 'none', secure: true, httpOnly: true, partitioned: true, path: '/' }
    : { sameSite: 'lax', secure: process.env.NODE_ENV === 'production' && !isLocalStack(), httpOnly: true, path: '/' }

export async function signInClient() {
  const jar = await cookies()
  return createServerClient(need('NEXT_PUBLIC_SUPABASE_URL'), need('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'), {
    cookieOptions: cookieOptions(),
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (all) => {
        try {
          for (const { name, value, options } of all) jar.set(name, value, options)
        } catch {
          // A page can't set cookies. src/proxy.ts has already refreshed them.
        }
      },
    },
  })
}
