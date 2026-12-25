import type { Metadata } from 'next'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { KeepFresh } from '@/components/folyu/keep-fresh'
import { Wordmark } from '@/components/folyu/logo'
import { requireAdmin } from '@/lib/session'
import { signOutAdmin } from './actions'

export const metadata: Metadata = { title: 'Admin' }

/** The internal view. A real sign-in, an allowlisted address, and a page that reads itself again. */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const admin = await requireAdmin()
  return (
    <div className="min-h-screen">
      <KeepFresh seconds={15} />
      <header className="sticky top-0 z-30 border-b border-border bg-card">
        <div className="mx-auto flex h-16 w-full max-w-[1160px] items-center gap-3 px-5">
          <Link href="/admin" aria-label="Folyu, to the admin overview" className="flex h-11 shrink-0 items-center">
            <Wordmark className="h-[25px] w-auto" />
          </Link>
          <span className="shrink-0 text-small text-muted-foreground">Admin</span>
          <div className="ml-auto flex min-w-0 items-center gap-3">
            <span className="hidden min-w-0 truncate text-small text-muted-foreground lg:block" title={admin.email}>
              {admin.email}
            </span>
            <Link href="/inbox" className="link-quiet hidden shrink-0 text-small sm:inline">
              Owner app
            </Link>
            <form action={signOutAdmin} className="shrink-0">
              <button type="submit" className="link tap text-small">
                Sign out
              </button>
            </form>
          </div>
        </div>
      </header>
      <div className="overflow-x-clip">
        <main id="main" className="mx-auto w-full max-w-[1160px] px-5 pb-24 pt-9 sm:pt-12">
          {children}
        </main>
      </div>
    </div>
  )
}
