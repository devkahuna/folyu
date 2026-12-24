import type { Metadata } from 'next'
import Link from 'next/link'
import { loadResults } from '@folyu/backend/use-cases/results'
import { requireOwner } from '@/lib/session'

export const metadata: Metadata = { title: 'Results' }
const invoices = (n: number) => `${n} ${n === 1 ? 'invoice' : 'invoices'}`
function expectedText({ promised, usual }: { promised: number; usual: number }) {
  const habit = usual === 1 ? 'on the day that client usually pays' : 'on the days those clients usually pay'
  if (promised && usual) return `An estimate: ${invoices(promised)} with a promised day, and ${usual} ${habit}.`
  if (promised) return `${invoices(promised)} with a day the client promised.`
  if (usual) return `An estimate: ${invoices(usual)}, ${habit}.`
  return 'Counts promises, and invoices of clients whose habits we know from three payments or more.'
}

/** Is this working? Five numbers with a sentence each, then every payment as a line. */
export default async function ResultsPage() {
  const { workspace: w, db } = await requireOwner()
  const r = await db((d) => loadResults(d, w))
  return (
    <>
      <h1 className="text-title">{r.recovered.count ? `${r.recovered.amount} came in after a message in ${r.month}` : `Nothing has come in after a message yet in ${r.month}`}</h1>
      <p className="mt-1.5 max-w-[44rem] text-muted-foreground">{r.recovered.count ? 'These payments came in after a message. That doesn’t prove the message is why.' : 'When a client pays after a message, it shows up here.'}</p>

      <dl className="sheet mt-8 grid divide-border max-lg:divide-y lg:grid-cols-5 lg:divide-x">
        <Number label="Came in this month" value={r.recovered.amount} text={r.recovered.count ? `${r.recovered.count} ${r.recovered.count === 1 ? 'payment' : 'payments'}, each after a message.` : 'The first one shows up here.'} />
        <Number label="Promised this week" value={r.promised.amount} text={r.promised.count ? `Clients gave you a day for ${invoices(r.promised.count)}.` : 'No promises for this week.'} />
        <Number label="Expected in 30 days" value={r.expected.amount} text={expectedText(r.expected)} />
        <Number label="Average days to pay" value={r.daysToPay ? String(r.daysToPay.days) : 'Not yet'} text={r.daysToPay ? `From sending the invoice to the money, over ${invoices(r.daysToPay.count)} in 90 days.` : 'No invoices were paid in the last 90 days.'} />
        <Number label="Messages per payment" value={r.perRecovery?.messages ?? 'Not yet'} text={r.perRecovery ? `For ${invoices(r.perRecovery.count)} paid after a message in 90 days.` : 'We’ll count once a payment follows a message.'} />
      </dl>

      <section className="mt-12" aria-labelledby="payments">
        <h2 id="payments" className="text-subtitle">
          Payments
        </h2>
        {r.payments.length ? (
          <ol className="mt-3">
            {r.payments.map((p) => (
              <li key={p.id} className="grid gap-x-8 border-t border-border py-3.5 first:border-t-0 sm:grid-cols-[minmax(0,1fr)_auto]">
                <span>{p.line}</span>
                <span className="text-small leading-6 text-muted-foreground">
                  {p.on},{' '}
                  <Link className="link-quiet" href={`/invoices/${p.invoiceId}`}>
                    {p.invoice}
                  </Link>
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-3 text-muted-foreground">Every payment from here on shows up as a line: who paid, how much, and how long after which message.</p>
        )}
      </section>

      <section className="mt-12" aria-labelledby="export">
        <h2 id="export" className="text-subtitle">
          Take it with you
        </h2>
        <p className="mt-1.5 text-muted-foreground">CSV files that open in Excel or Google Sheets, with every amount in cents and written out.</p>
        <ul className="mt-4 flex flex-wrap gap-2.5">
          {(['invoices', 'messages', 'payments', 'answers'] as const).map((name) => (
            <li key={name}>
              <a className="btn capitalize" href={`/api/export/${name}`} download>
                {name}
              </a>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}

const Number = ({ label, value, text }: { label: string; value: string; text: string }) => (
  <div className="flex flex-col px-5 py-5 lg:px-6 lg:py-6">
    <dt className="text-small text-muted-foreground">{label}</dt>
    <dd>
      <span className="num mt-1 block text-[1.75rem] font-[540] leading-tight tracking-[-.02em]">{value}</span>
      <span className="mt-2 block text-small text-muted-foreground">{text}</span>
    </dd>
  </div>
)
