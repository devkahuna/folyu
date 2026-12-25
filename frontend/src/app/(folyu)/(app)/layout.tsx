import type { ReactNode } from 'react'
import { FreshFrame } from '@/components/folyu/keep-fresh'
import { isAdminEmail } from '@folyu/backend/env'
import { canSendNow } from '@folyu/backend/use-cases/plan'
import { requireOwner } from '@/lib/session'
import { loadStripe } from '@folyu/backend/use-cases/settings'
import { Banner } from './_parts/banner'
import { BottomBar, TopBar } from './_parts/frame'

export default async function AppLayout({ children }: { children: ReactNode }) {
  const { workspace, db } = await requireOwner()
  const [stripe, canSend] = await db(async (d) => [await loadStripe(d, workspace), await canSendNow(d, workspace)] as const)
  return (
    <>
      <a href="#main" className="fixed left-3 top-[-80px] z-50 rounded-field bg-foreground px-4 py-3 text-white focus:top-3">
        Skip to content
      </a>
      <TopBar company={workspace.companyName} email={workspace.ownerEmail} admin={isAdminEmail(workspace.ownerEmail)} />
      <Banner workspace={workspace} stripe={stripe} canSend={canSend} />
      {/* Clipped here, across the whole width, so a long shadow never makes the page scroll sideways */}
      <div className="overflow-x-clip">
        <main id="main" className="mx-auto w-full max-w-[1160px] px-5 pb-32 pt-9 sm:pb-24 sm:pt-12">
          {children}
        </main>
      </div>
      <BottomBar />
      <FreshFrame />
    </>
  )
}
