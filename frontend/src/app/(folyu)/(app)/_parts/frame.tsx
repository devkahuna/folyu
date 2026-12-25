'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useRef } from 'react'
import { signOut } from '../actions'
import { cn } from '@/lib/cn'
import { Wordmark } from '@/components/folyu/logo'

const PLACES = [
  { href: '/inbox', name: 'Inbox', also: '/messages', icon: 'M3.5 13h4.2l1.4 2.6h5.8l1.4-2.6h4.2M5.6 5.5h12.8L20.5 13v5.5h-17V13z' },
  { href: '/clients', name: 'Clients', also: '/invoices', icon: 'M12 11.5a3.6 3.6 0 1 0 0-7.2 3.6 3.6 0 0 0 0 7.2zM4.8 19.5c.7-3.3 3.6-5 7.2-5s6.5 1.7 7.2 5' },
  { href: '/results', name: 'Results', icon: 'M5 19.5h14M6.5 16v-4M12 16V5M17.5 16V9' },
  { href: '/settings', name: 'Settings', icon: 'M4 7.5h8.5M17 7.5h3M4 16.5h3M11.5 16.5H20M14.8 9.8a2.3 2.3 0 1 0 0-4.6 2.3 2.3 0 0 0 0 4.6zM9.2 18.8a2.3 2.3 0 1 0 0-4.6 2.3 2.3 0 0 0 0 4.6z' },
] as const

const useHere = () => {
  const path = usePathname()
  return (p: (typeof PLACES)[number]) => path.startsWith(p.href) || ('also' in p && path.startsWith(p.also))
}

export function TopBar({ company, email, admin }: { company: string; email: string; admin: boolean }) {
  const here = useHere()
  return (
    <header className="sticky top-0 z-30 border-b border-border bg-card">
      <div className="mx-auto flex h-16 w-full max-w-[1160px] items-center gap-8 px-5">
        <Link href="/inbox" aria-label="Folyu, to your inbox" className="flex h-11 items-center">
          <Wordmark className="h-[25px] w-auto" />
        </Link>
        <nav aria-label="Main" className="hidden h-full items-center gap-1 sm:flex">
          {PLACES.map((p) => (
            <Link key={p.href} href={p.href} aria-current={here(p) ? 'page' : undefined} className={cn('relative flex h-full items-center px-3.5 text-body transition-colors', here(p) ? 'font-semibold text-foreground after:absolute after:inset-x-3.5 after:-bottom-px after:h-[2.5px] after:bg-foreground' : 'text-muted-foreground hover:text-foreground')}>
              {p.name}
            </Link>
          ))}
        </nav>
        <Account company={company} email={email} admin={admin} />
      </div>
    </header>
  )
}

function Account({ company, email, admin }: { company: string; email: string; admin: boolean }) {
  const ref = useRef<HTMLDetailsElement>(null)
  const path = usePathname()
  const shut = () => ref.current?.removeAttribute('open')
  useEffect(shut, [path])
  useEffect(() => {
    const outside = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) shut()
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && ref.current?.open) {
        shut()
        ref.current.querySelector('summary')?.focus()
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [])
  return (
    <details ref={ref} className="group relative ml-auto min-w-0">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-field px-2 font-semibold [&::-webkit-details-marker]:hidden">
        <span className="max-w-[44vw] truncate sm:max-w-[240px]">{company || 'Your account'}</span>
        <svg viewBox="0 0 20 20" className="size-4 shrink-0 transition-transform group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M5 7.5l5 5 5-5" />
        </svg>
      </summary>
      <div className="cast absolute right-0 top-[calc(100%+6px)] w-[260px]" style={{ '--len': 14 } as React.CSSProperties}>
        <div className="sheet sheet-open p-2">
          <p className="truncate px-3 pb-2 pt-1.5 text-small text-muted-foreground">{email}</p>
          <Link href="/billing" className="flex min-h-11 items-center rounded-lg px-3 hover:bg-background">
            Plan and billing
          </Link>
          {admin && (
            <Link href="/admin" className="flex min-h-11 items-center rounded-lg px-3 hover:bg-background">
              Folyu admin
            </Link>
          )}
          <form action={signOut}>
            <button type="submit" className="flex min-h-11 w-full items-center rounded-lg px-3 text-left hover:bg-background">
              Sign out
            </button>
          </form>
        </div>
      </div>
    </details>
  )
}

/** On a phone the four places move to the bottom, with a word under each picture. */
export function BottomBar() {
  const here = useHere()
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] sm:hidden">
      <ul className="grid grid-cols-4">
        {PLACES.map((p) => (
          <li key={p.href}>
            <Link href={p.href} aria-current={here(p) ? 'page' : undefined} className={cn('flex h-[62px] flex-col items-center justify-center gap-0.5 text-[0.875rem]', here(p) ? 'font-semibold' : 'text-muted-foreground')}>
              <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={here(p) ? 2.1 : 1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d={p.icon} />
              </svg>
              {p.name}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}
