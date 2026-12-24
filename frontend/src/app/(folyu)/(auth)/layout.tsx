import type { ReactNode } from 'react'
import { Wordmark } from '@/components/folyu/logo'

/** The desk on the left, one sheet of paper on it. */
export default function SignInLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col overflow-x-clip px-5">
      <header className="mx-auto flex w-full max-w-[1160px] items-center py-6">
        <a href="/" aria-label="Folyu, to the front page" className="flex h-11 items-center">
          <Wordmark className="h-[30px] w-auto" />
        </a>
      </header>
      <main className="mx-auto w-full max-w-[460px] flex-1 pb-20 pt-[7vh]">{children}</main>
      <footer className="mx-auto w-full max-w-[1160px] py-6 text-small text-muted-foreground">
        Invoice follow-ups you approve.{' '}
        <a className="link-quiet ml-3" href="/terms">
          Terms
        </a>
        <a className="link-quiet ml-3" href="/privacy">
          Privacy
        </a>
      </footer>
    </div>
  )
}
