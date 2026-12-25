import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { adminWorkspace } from '@folyu/backend/use-cases/admin'
import { money } from '@folyu/shared/money'
import { TIER_NAMES } from '@folyu/shared/types'
import { requireAdmin } from '@/lib/session'
import { ActionList, Field, Stat, Time, UsageList, ago, day, human, modeLabel, planLabel, type ActionItem, type UsageItem } from '../parts'

export const metadata: Metadata = { title: 'Workspace' }
export const dynamic = 'force-dynamic'

/** One workspace, read from the inside: its owner, plan, clients, messages and what happened lately. Read-only. */
export default async function AdminWorkspacePage({ params }: { params: Promise<{ workspaceId: string }> }) {
  const admin = await requireAdmin()
  const data = await adminWorkspace(admin.email, (await params).workspaceId)
  if (!data) notFound()

  const w = data.workspace
  const name = w.companyName.trim() || w.ownerName.trim() || w.ownerEmail
  const lastActivityAt = [w.createdAt, ...data.actions.map((action) => action.at), ...data.usage.map((item) => item.at)].reduce((latest, at) => (at > latest ? at : latest))
  const actions: ActionItem[] = data.actions.map((action) => ({ id: action.id, at: action.at, actor: action.actor, action: action.action, details: action.details }))
  const usage: UsageItem[] = data.usage.map((item) => ({ id: item.id, at: item.at, name: item.name, props: item.props }))

  return (
    <>
      <Link href="/admin" className="link-quiet text-small">
        ← All workspaces
      </Link>
      <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate text-title" title={name}>
            {name}
          </h1>
          <p className="mt-1 max-w-[44rem] break-words text-muted-foreground">
            Owner {w.ownerName || 'No name yet'} · <span className="break-all">{w.ownerEmail}</span>
          </p>
          <p className="mt-1 text-small text-muted-foreground">
            {planLabel(w.planStatus)} · {modeLabel(w.testMode)} · Joined {day(w.createdAt, data.at)}
          </p>
        </div>
      </div>

      <dl className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Stat label="Clients" value={data.counts.customers} text={`${data.clients.length} shown below.`} />
        <Stat label="Open invoices" value={money(data.counts.openCents, w.currency)} text={`${data.counts.openInvoices} open.`} />
        <Stat label="Messages" value={data.counts.messages} text={`${data.counts.queued} queued · ${data.counts.sent} sent.`} />
        <Stat label="Sent, 30 days" value={data.counts.sent30} text="Real messages, not test runs." />
        <Stat label="Replies, 30 days" value={data.counts.replies30} text={`${data.counts.clientAnswers} client answers all time.`} />
        <Stat label="Payments" value={data.counts.payments} text="Stripe payments Folyu has seen." />
      </dl>

      <dl className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Plan" value={planLabel(w.planStatus)} text={w.founder ? 'Founder price' : w.planStatus === 'trialing' ? 'No card yet' : ''} />
        <Field label="Mode" value={modeLabel(w.testMode)} text={w.wentLiveAt ? `Went live ${day(w.wentLiveAt, data.at)}.` : 'Has not gone live yet.'} />
        <Field
          label="Stripe"
          value={w.stripeStatus ? 'Connected' : 'Not connected'}
          text={w.stripeStatus ? `${w.accountName ?? 'Stripe'} · ${w.stripeLivemode ? 'live data' : 'test data'}.` : 'No Stripe account is connected.'}
        />
        <Field
          label="Last sync"
          value={w.lastSyncAt ? ago(w.lastSyncAt, data.at) : 'Never'}
          text={w.lastError ?? (w.firstSyncAt ? 'Invoices have been read.' : 'No invoice has been read yet.')}
        />
        <Field label="Reply address" value={w.replyToEmail} text="Owner replies and our summaries go here." />
        <Field label="Timezone" value={w.timezone} text={`Currency ${w.currency.toUpperCase()}.`} />
        <Field label="Created" value={day(w.createdAt, data.at)} text="The workspace appeared on the first sign-in." />
        <Field label="Trial ends" value={w.planStatus === 'trialing' && w.trialEnd ? day(w.trialEnd, data.at) : 'Not on trial'} text="Trials are 14 days." />
        <Field
          label="Last activity"
          value={<Time at={lastActivityAt} now={data.at} />}
          text={w.setupDoneAt ? `Setup finished ${day(w.setupDoneAt, data.at)}.` : 'Setup is not finished.'}
        />
      </dl>

      <div className="mt-12 grid gap-10 lg:grid-cols-2">
        <section aria-labelledby="actions">
          <h2 id="actions" className="text-subtitle">
            Recent actions
          </h2>
          <ActionList items={actions} at={data.at} />
        </section>
        <section aria-labelledby="usage">
          <h2 id="usage" className="text-subtitle">
            Recent app usage
          </h2>
          <UsageList items={usage} at={data.at} />
        </section>
      </div>

      <section className="mt-12" aria-labelledby="messages">
        <h2 id="messages" className="text-subtitle">
          Messages
        </h2>
        <p className="mt-1.5 text-muted-foreground">The last 30. Read from the workspace, not sent from here.</p>
        {data.messages.length ? (
          <ol className="mt-3">
            {data.messages.map((m) => (
              <li key={m.id} className="border-t border-border py-3 first:border-t-0">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <h3 className="min-w-0 max-w-full truncate text-body font-semibold" title={m.subject}>
                    {m.subject}
                  </h3>
                  {m.isTest && <span className="text-small text-muted-foreground">Test</span>}
                  <span className="ml-auto whitespace-nowrap text-small text-muted-foreground">
                    <Time at={m.sentAt ?? m.createdAt} now={data.at} />
                  </span>
                </div>
                <p className="mt-0.5 break-words text-small text-muted-foreground">
                  {m.customerName ?? 'Unknown client'} · Invoice {m.invoiceNumber ?? '—'} · {human(m.status)} · {human(m.tone)} · step {m.step + 1}
                  {m.approvedBy ? ` · approved by ${human(m.approvedBy)}` : ''}
                  {m.abortReason ? ` · ${m.abortReason}` : ''}
                </p>
                <p className="mt-0.5 truncate text-small text-muted-foreground" title={m.recipients.join(', ')}>
                  To {m.recipients.join(', ') || 'no one yet'}
                </p>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-3 text-muted-foreground">No messages have been written for this workspace.</p>
        )}
      </section>

      <section className="mt-12" aria-labelledby="answers">
        <h2 id="answers" className="text-subtitle">
          Client answers
        </h2>
        <p className="mt-1.5 text-muted-foreground">The last 30. Reply text is never stored here; it went to the owner.</p>
        {data.answers.length ? (
          <ol className="mt-3">
            {data.answers.map((answer) => (
              <li key={answer.id} className="border-t border-border py-3 first:border-t-0">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span className="font-semibold">{human(answer.type)}</span>
                  <span className="text-small text-muted-foreground">{human(answer.source)}</span>
                  {answer.isTest && <span className="text-small text-muted-foreground">Test</span>}
                  <span className="ml-auto whitespace-nowrap text-small text-muted-foreground">
                    <Time at={answer.createdAt} now={data.at} />
                  </span>
                </div>
                <p className="mt-0.5 break-words text-small text-muted-foreground">
                  {answer.customerName ?? 'Unknown client'} · Invoice {answer.invoiceNumber ?? '—'}
                </p>
                {answer.note && (
                  <p className="mt-0.5 truncate text-small text-muted-foreground" title={answer.note}>
                    {answer.note}
                  </p>
                )}
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-3 text-muted-foreground">No client has answered yet.</p>
        )}
      </section>

      <section className="mt-12" aria-labelledby="clients">
        <h2 id="clients" className="text-subtitle">
          Clients
        </h2>
        <p className="mt-1.5 text-muted-foreground">Up to 50, largest first.</p>
        {data.clients.length ? (
          <ol className="mt-3">
            {data.clients.map((client) => (
              <li key={client.id} className="border-t border-border py-3 first:border-t-0">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <h3 className="min-w-0 max-w-full truncate text-body font-semibold" title={client.name}>
                    {client.name}
                  </h3>
                  <span className="text-small text-muted-foreground">
                    {TIER_NAMES[client.tier]}
                    {client.muted ? ' · Muted' : ''}
                  </span>
                  <span className="ml-auto whitespace-nowrap text-small text-muted-foreground">
                    {client.openCount ? `${money(client.openCents, w.currency)} across ${client.openCount} open` : 'No open invoices'}
                  </span>
                </div>
                <p className="mt-0.5 break-words text-small text-muted-foreground">
                  {client.contactName ? `${client.contactName} · ` : ''}
                  {client.email ?? 'No email'}
                </p>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-3 text-muted-foreground">No clients have been read from Stripe yet.</p>
        )}
      </section>

      <section className="mt-12" aria-labelledby="payments">
        <h2 id="payments" className="text-subtitle">
          Payments
        </h2>
        <p className="mt-1.5 text-muted-foreground">The last 20 Stripe payments Folyu has seen.</p>
        {data.payments.length ? (
          <ol className="mt-3">
            {data.payments.map((payment) => (
              <li key={payment.id} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 border-t border-border py-3 first:border-t-0">
                <span className="font-semibold">{money(payment.amountCents, payment.currency)}</span>
                <span className="min-w-0 flex-1 break-words text-small text-muted-foreground">
                  {payment.customerName ?? 'Unknown client'} · Invoice {payment.invoiceNumber ?? '—'}
                </span>
                <span className="whitespace-nowrap text-small text-muted-foreground">
                  <Time at={payment.paidAt} now={data.at} />
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-3 text-muted-foreground">No payments have been read yet.</p>
        )}
      </section>
    </>
  )
}
