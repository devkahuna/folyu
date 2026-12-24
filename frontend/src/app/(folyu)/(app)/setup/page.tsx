import type { Metadata } from 'next'
import { requireOwner } from '@/lib/session'
import { loadStripe } from '@folyu/backend/use-cases/settings'
import { SetupSteps } from './steps'

export const metadata: Metadata = { title: 'Set up' }

/** Real invoices in the inbox in under ten minutes, with nothing sent. */
export default async function SetupPage() {
  const { workspace: w, db } = await requireOwner()
  const stripe = await db((d) => loadStripe(d, w))
  return (
    <div className="mx-auto max-w-[760px]">
      <h1 className="text-title">Three steps, and nothing gets sent</h1>
      <p className="mt-1.5 text-muted-foreground">You start in Test Mode. Every message comes to you, not to your clients, until you go live.</p>
      <SetupSteps
        company={{ companyName: w.companyName, ownerName: w.ownerName, postalAddress: w.postalAddress ?? '' }}
        connected={stripe?.working ? { name: stripe.accountName, test: !stripe.livemode } : null}
        settings={{ remindersOff: w.remindersOffAt !== null, uncollectibleOff: w.uncollectibleOffAt !== null }}
      />
    </div>
  )
}
