import Link from 'next/link'
import { cn } from '@/lib/cn'
import type { Workspace } from '@folyu/backend/use-cases/owner'
import type { StripeView } from '@folyu/backend/use-cases/settings'
import { GoLive } from './go-live'

/** One at a time, the most serious first: Stripe can't be reached, the plan has ended, Test Mode is on (docs/design.md §7). */
export function Banner({ workspace: w, stripe, canSend }: { workspace: Workspace; stripe: StripeView | null; canSend: boolean }) {
  if (stripe && !stripe.working)
    return (
      <Strip action={<Link className="link tap whitespace-nowrap" href="/settings#stripe">Connect again</Link>}>
        Stripe no longer accepts your key, so nothing will be sent.
      </Strip>
    )
  if (stripe && (stripe.lastError || stripe.stale))
    return (
      <Strip>
        We can’t reach Stripe, so nothing will be sent until we can.{stripe.lastSync && ` Last checked at ${stripe.lastSync}.`}
      </Strip>
    )
  if (!canSend)
    return (
      <Strip action={<Link className="link tap whitespace-nowrap" href="/billing">Choose a plan</Link>}>
        {w.planStatus === 'ended' ? 'Your plan has ended' : 'Your trial has ended'}, so nothing goes out to your clients.
      </Strip>
    )
  if (w.testMode && w.setupDoneAt)
    return (
      <Strip wash action={<GoLive />}>
        Test Mode is on. Every message comes to you, not to your clients.
      </Strip>
    )
  return null
}

const Strip = ({ children, action, wash }: { children: React.ReactNode; action?: React.ReactNode; wash?: boolean }) => (
  <div className={cn('border-b', wash ? 'border-transparent bg-accent' : 'border-foreground bg-card')}>
    <div className="mx-auto flex w-full max-w-[1160px] flex-wrap items-center gap-x-6 gap-y-1 px-5 py-3">
      <p className="text-body">{children}</p>
      {action}
    </div>
  </div>
)
