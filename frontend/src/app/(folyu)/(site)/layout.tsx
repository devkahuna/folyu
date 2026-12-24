import type { ReactNode } from 'react'
import { Wordmark } from '@/components/folyu/logo'
import { env } from '@folyu/backend/env'

/** Plain pages for reading: one column, no tricks. */
export default function SiteLayout({ children }: { children: ReactNode }) {
  const e = env()
  return (
    <div className="px-5">
      <header className="mx-auto flex w-full max-w-[720px] items-center justify-between py-6">
        <a href="/" aria-label="Folyu, to the front page" className="flex h-11 items-center">
          <Wordmark className="h-[28px] w-auto" />
        </a>
        <a className="link tap" href="/sign-in">
          Sign in
        </a>
      </header>
      <main className="legal mx-auto w-full max-w-[720px] pb-24 pt-10">{children}</main>
      <footer className="mx-auto w-full max-w-[720px] border-t border-border py-8 text-small text-muted-foreground">
        <p>
          Folyu. Invoice follow-ups you approve.
          <a className="link-quiet ml-4" href="/terms">
            Terms
          </a>
          <a className="link-quiet ml-4" href="/privacy">
            Privacy
          </a>
        </p>
        {(e.COMPANY_LEGAL_NAME || e.COMPANY_ADDRESS) && <p className="mt-1">{[e.COMPANY_LEGAL_NAME, e.COMPANY_ADDRESS].filter(Boolean).join(', ')}</p>}
      </footer>
    </div>
  )
}
