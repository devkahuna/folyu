import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Happened } from '@/components/folyu/happened'
import { ContactForm } from '@/app/(folyu)/(app)/_parts/contact-form'
import { TonePill } from '@/components/folyu/tone'
import { isId } from '@/lib/ids'
import { loadClient } from '@folyu/backend/use-cases/clients'
import { requireOwner } from '@/lib/session'
import { ClientDial, Switches } from './controls'

export const metadata: Metadata = { title: 'Client' }
const STOPPED = { bounce: 'The last message to this address bounced, so nothing more goes there. Fix the address below, or allow it again in Settings.', complaint: 'Someone at this address reported a message as spam, so nothing more goes there.', client_asked: 'This client asked to stop getting reminders, so nothing more goes to this address. You can still write to them yourself.', owner: 'You stopped messages to this address. You can allow it again in Settings.' }

/** How much may this client get without you? That comes first. */
export default async function ClientPage({ params }: { params: Promise<{ id: string }> }) {
  const { workspace: w, db } = await requireOwner()
  const { id } = await params
  const c = isId(id) ? await db((d) => loadClient(d, w, id)) : null
  if (!c) notFound()
  const [open, closed] = [c.invoices.filter((i) => i.open), c.invoices.filter((i) => !i.open)]
  return (
    <>
      <Link href="/clients" className="link-quiet text-muted-foreground">
        All clients
      </Link>
      <h1 className="mt-3 text-title">{c.name}</h1>
      <p className="mt-1.5 text-muted-foreground">
        {c.usually ? `${c.usually}, going by ${c.paidCount} payments.` : c.paidCount ? `${c.paidCount} ${c.paidCount === 1 ? 'payment' : 'payments'} so far. After three we’ll say how they usually pay.` : 'No payments yet.'}
      </p>
      {c.stopped && <p className="mt-5 max-w-[46rem] rounded-sheet bg-card px-5 py-4 shadow-[inset_0_0_0_1.5px_var(--foreground)]">{STOPPED[c.stopped]}</p>}

      <div className="mt-8 grid items-start gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,400px)]">
        <div className="min-w-0">
          <ClientDial id={c.id} name={c.name} tier={c.tier} approvals={c.approvals} bySize={c.tierSetBy === 'first_sync'} suggestion={c.suggestion} />

          {c.onTheirWay.length > 0 && (
            <ul className="sheet mt-6 divide-y divide-border">
              {c.onTheirWay.map((o) => (
                <li key={o.id} className="px-5 py-3.5">
                  <Link className="link-quiet" href={`/messages/${o.id}`}>
                    {o.invoice}
                  </Link>
                  , <span className="num">{o.amount}</span>. {o.going}
                </li>
              ))}
            </ul>
          )}

          <h2 className="mt-10 text-subtitle">{open.length ? 'Open invoices' : 'Nothing open'}</h2>
          {open.length > 0 && <Invoices rows={open} />}
          {closed.length > 0 && (
            <details className="mt-5">
              <summary className="w-fit cursor-pointer font-semibold">
                {closed.length} closed {closed.length === 1 ? 'invoice' : 'invoices'}
              </summary>
              <Invoices rows={closed} />
            </details>
          )}

          <h2 className="mt-12 text-subtitle">What happened</h2>
          <Happened things={c.happened} empty="Nothing yet. Messages, answers and payments show up here." />
        </div>

        <div className="grid min-w-0 gap-6">
          <section className="sheet p-5 sm:p-6" aria-labelledby="who">
            <h2 id="who" className="mb-4 text-subtitle">
              Who we write to
            </h2>
            <ContactForm client={{ id: c.id, contact: c.contact, contactName: c.contactName, email: c.email, cc: c.cc }} />
          </section>
          <Switches id={c.id} name={c.name} muted={c.muted} courtesyOn={c.courtesyOn} courtesyDays={c.courtesyDays} />
        </div>
      </div>
    </>
  )
}

const Invoices = ({ rows }: { rows: NonNullable<Awaited<ReturnType<typeof loadClient>>>['invoices'] }) => (
  <ul className="mt-3.5 grid grid-cols-[minmax(0,1fr)] gap-2.5">
    {rows.map(({ view: i, standing }) => (
      <li key={i.id}>
        <Link href={`/invoices/${i.id}`} className="sheet flex min-h-[68px] items-center gap-4 px-4 py-3 transition-shadow hover:shadow-[inset_0_0_0_1.5px_var(--rest)]">
          <span className="min-w-0 flex-1">
            <span className="block sm:truncate">
              <b className="font-semibold">{i.label}</b>
              {i.project && `, ${i.project}`}
            </span>
            <span className="block text-small text-muted-foreground">{standing.text}</span>
          </span>
          {standing.tone && <TonePill tone={standing.tone} className="max-sm:hidden" />}
          <span className="num text-right text-[1.125rem] font-[540]">{i.amount}</span>
        </Link>
      </li>
    ))}
  </ul>
)
