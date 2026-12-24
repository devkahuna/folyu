import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { after } from 'next/server'
import { KeepFresh } from '@/components/folyu/keep-fresh'
import { features } from '@folyu/backend/env'
import { loadInbox } from '@folyu/backend/use-cases/inbox'
import { requireOwner } from '@/lib/session'
import { loadStripe } from '@folyu/backend/use-cases/settings'
import { startSync } from '@folyu/backend/use-cases/start'
import { InboxScreen } from './screen'

export const metadata: Metadata = { title: 'Inbox' }

/** The home screen: every invoice that needs a message, most pressing first. */
export default async function InboxPage() {
  const { workspace: w, db } = await requireOwner()
  const stripe = await db((d) => loadStripe(d, w))
  if (!stripe && !w.setupDoneAt) redirect('/setup')
  if (stripe?.worthChecking) after(() => startSync(w.id))

  if (stripe && !stripe.firstSyncDone)
    return (
      <div className="arrive max-w-[36rem]">
        <KeepFresh seconds={3} />
        <h1 className="text-title">Reading your invoices…</h1>
        <p className="mt-3 text-muted-foreground">We’re going through a year of them to learn how each client usually pays. It takes a minute or two for most companies. Nothing is being sent.</p>
      </div>
    )

  const inbox = await db((d) => loadInbox(d, w))
  return (
    <>
      <KeepFresh seconds={stripe?.syncing ? 5 : 45} />
      <InboxScreen
        inbox={inbox}
        newHere={w.wentLiveAt === null && inbox.done === 0 && inbox.onTheirWay.length === 0}
        learns={features().model}
        toCheck={{ reminders: stripe !== null && !w.remindersOffAt, uncollectible: stripe !== null && !w.uncollectibleOffAt }}
        connected={stripe !== null}
      />
    </>
  )
}
