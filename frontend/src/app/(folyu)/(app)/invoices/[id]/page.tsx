import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { DayLine } from '@/components/folyu/day-line'
import { Happened } from '@/components/folyu/happened'
import { TonePill } from '@/components/folyu/tone'
import { isId } from '@/lib/ids'
import { fullDay } from '@folyu/shared/dates'
import { TIER_NAMES } from '@folyu/shared/types'
import { loadInvoicePage } from '@folyu/backend/use-cases/clients'
import { requireOwner } from '@/lib/session'
import { InvoiceControls } from './controls'

export const metadata: Metadata = { title: 'Invoice' }

/** Where is this invoice, and what happens next? */
export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { workspace: w, db } = await requireOwner()
  const { id } = await params
  const i = isId(id) ? await db((d) => loadInvoicePage(d, w, id)) : null
  if (!i) notFound()
  const { view, next } = i
  return (
    <>
      <Link href={`/clients/${i.client.id}`} className="link-quiet text-muted-foreground">
        {i.client.name}, {TIER_NAMES[i.client.tier]}
      </Link>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-x-12 gap-y-4">
        <div>
          <h1 className="text-title">
            Invoice {view.label}
            {view.project && <span className="text-muted-foreground">, {view.project}</span>}
          </h1>
          <p className="mt-1.5 text-muted-foreground">
            {i.status}.{view.due && ` Due ${view.due}.`}
            {i.open && view.dueDate && ` ${view.late}.`}
            {view.partPaid && ` ${view.partPaid} of ${view.total} has come in.`}
          </p>
        </div>
        <p className="num text-amount">{view.amount}</p>
      </div>

      {i.open && i.chased && (
        <section className="sheet mt-8 p-5 sm:p-8" aria-labelledby="next">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-[38rem]">
              <h2 id="next" className="text-subtitle">
                {i.onItsWay ? i.onItsWay.going : next?.status === 'draft' ? 'A message is ready for you' : next ? (next.on === 'today' ? 'The next message is due today' : `The next message is planned for ${next.on}`) : i.standing.text}
              </h2>
              <p className="mt-1.5 text-muted-foreground">
                {i.promise ? `Nothing goes out before ${fullDay(i.promise)}.` : next || i.onItsWay ? `${i.waits[(next ?? { step: i.currentStep }).step] ?? 'Waits for you'}. Messages about one invoice stay at least a week apart.` : 'Nothing will be sent about it unless you pick a step below.'}
              </p>
            </div>
            {next && <TonePill tone={next.tone} />}
          </div>
          {(next?.draftId || i.onItsWay) && (
            <Link className="btn btn-main mt-5" href={`/messages/${next?.draftId ?? i.onItsWay!.id}`}>
              Read it
            </Link>
          )}
          {i.line && (
            <div className="mt-8 px-1">
              <DayLine line={i.line} waits={i.waits} />
            </div>
          )}
          <InvoiceControls id={i.id} step={Math.max(1, i.currentStep)} steps={i.steps} today={i.today} />
        </section>
      )}
      {i.open && !i.chased && <p className="sheet mt-8 max-w-[46rem] p-5">This invoice isn’t in {w.currency.toUpperCase()}, the currency you use most. Folyu follows one currency for now, so it won’t write about this one.</p>}

      {i.items.length > 0 && (
        <section className="mt-12" aria-labelledby="items">
          <h2 id="items" className="text-subtitle">
            What it’s for
          </h2>
          <ul className="mt-3 max-w-[46rem]">
            {i.items.map((item, n) => (
              <li key={n} className="flex justify-between gap-6 border-t border-border py-3 first:border-t-0">
                <span className="min-w-0 break-words">{item.description}</span>
                <span className="num">{item.amount}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-12 max-w-[56rem]" aria-labelledby="story">
        <h2 id="story" className="text-subtitle">
          The story so far
        </h2>
        <Happened things={i.happened} empty="Nothing has been sent about this invoice." />
      </section>
    </>
  )
}
