import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { env } from '@folyu/backend/env'
import { cookieOptions } from './lib/supabase'

/** Runs before every page: keeps the sign-in fresh, and sets the rules for what a page may load. */
const local = () => process.env.LOCAL_STACK === '1'

function policy(nonce: string, dev: boolean) {
  return [
    `default-src 'self'`,
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    // The Dial and the shadows set their angle and length as inline styles
    `style-src 'self' 'unsafe-inline'`,
    `img-src 'self' data: blob:`,
    `font-src 'self'`,
    `connect-src 'self'`,
    `object-src 'none'`,
    `base-uri 'self'`,
    ...(local() ? [] : [`frame-ancestors 'none'`]),
  ].join('; ')
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl
  const headers = new Headers(request.headers)
  const landing = pathname === '/' || pathname.startsWith('/landing/')
  if (!landing) headers.set('Content-Security-Policy', policy(btoa(crypto.randomUUID()), process.env.NODE_ENV === 'development'))

  let response = NextResponse.next({ request: { headers } })
  const e = env()
  const url = e.NEXT_PUBLIC_SUPABASE_URL
  const key = e.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  const signedInPages = !landing && !/^\/(p|stop|api|terms|privacy)(\/|$)/.test(pathname)
  if (url && key && signedInPages && request.cookies.getAll().some((c) => c.name.startsWith('sb-'))) {
    const supabase = createServerClient(url, key, {
      cookieOptions: cookieOptions(),
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (all) => {
          for (const { name, value } of all) request.cookies.set(name, value)
          headers.set('cookie', request.headers.get('cookie') ?? '')
          response = NextResponse.next({ request: { headers } })
          for (const { name, value, options } of all) response.cookies.set(name, value, options)
        },
      },
    })
    await supabase.auth.getClaims()
  }
  response.headers.set('Content-Security-Policy', headers.get('Content-Security-Policy') ?? `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' blob: data:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'${local() ? '' : `; frame-ancestors 'none'`}`)
  // A client's page must not tell the next site its address, which is a key to the invoice. Not `no-referrer`:
  // browsers then send forms with the origin `null`, Next.js refuses those, and the page breaks for people without scripts.
  response.headers.set('Referrer-Policy', /^\/(p|stop)\//.test(pathname) ? 'same-origin' : 'strict-origin-when-cross-origin')
  if (!local()) response.headers.set('X-Frame-Options', 'DENY')
  if (!landing && !/^\/(terms|privacy|sign-in)$/.test(pathname)) response.headers.set('X-Robots-Tag', 'noindex, nofollow')
  return response
}

export const config = { matcher: ['/((?!_next/static|_next/image|landing/assets|favicon.ico|icon|apple-icon|opengraph-image).*)'] }
