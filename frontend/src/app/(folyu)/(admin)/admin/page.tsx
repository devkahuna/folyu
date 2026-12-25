import type { Metadata } from 'next'
import Link from 'next/link'
import { adminOverview } from '@folyu/backend/use-cases/admin'
import { requireAdmin } from '@/lib/session'
import { ActionList, Stat, Time, UsageList, ago, day, modeLabel, planLabel, workspaceName, type ActionItem, type UsageItem } from './parts'

export const metadata: Metadata = { title: 'Overview' }
export const dynamic = 'force-dynamic'

const MAX_SEARCH = 120

/** Every workspace and owner, and what they are doing, as it happens. Read-only. */
export default async function AdminPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const admin = await requireAdmin()
  const q = ((await searchParams).q ?? '').slice(0, MAX_SEARCH).trim()
  const data = await adminOverview(admin.email, q)
  const actions: ActionItem[] = data.actions.map((action) => ({
    id: action.id,
    at: action.at,
    workspaceId: action.workspaceId,
    workspaceName: action.companyName.trim() || action.ownerEmail,
    actor: action.actor,
    action: action.action,
    details: action.details,
  }))
  const usage: UsageItem[] = data.usage.map((item) => ({
    id: item.id,
    at: item.at,
    workspaceId: item.workspaceId,
    workspaceName: item.companyName.trim() || item.ownerEmail,
    name: item.name,
    props: item.props,
  }))

  return (
    <>
      <h1 className="text-title">Admin</h1>
      <p className="mt-1.5 max-w-[44rem] text-muted-foreground">Who is using Folyu, and what they are doing. Read-only. Only the sign-in addresses on the admin list can open this.</p>
      <p className="mt-1 max-w-[44rem] break-words text-small text-muted-foreground">
        Signed in as <span className="break-all">{admin.email}</span>. This page reads itself again every 15 seconds.
      </p>

      <dl className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Stat label="Owners and workspaces" value={data.totals.workspaces} text={`${data.totals.signups7} new in the last 7 days.`} />
        <Stat label="Went live" value={data.totals.live} text={`Out of ${data.totals.workspaces}.`} />
        <Stat label="Paying" value={data.totals.paying} text={`${data.totals.trialing} still on trial.`} />
        <Stat label="Messages sent, 30 days" value={data.totals.sent30} text="Real messages, not test runs." />
        <Stat label="Replies, 30 days" value={data.totals.replies30} text="Client replies Folyu received." />
        <Stat label="Audit requests" value={data.leadTotals.total} text={`${data.leadTotals.unhandled} waiting · ${data.leadTotals.new7} in the last 7 days.`} />
      </dl>

      <section className="mt-12" aria-labelledby="workspaces">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="workspaces" className="text-subtitle">
            Owners and workspaces
          </h2>
          <form method="get" action="/admin" role="search" className="flex w-full gap-2 sm:w-auto">
            <label className="sr-only" htmlFor="q">
              Find an owner or workspace
            </label>
            <input id="q" name="q" type="search" className="input min-w-0 flex-1 sm:w-[22rem]" defaultValue={q} placeholder="Find an owner, company or ID" maxLength={MAX_SEARCH} />
            <button type="submit" className="btn shrink-0">
              Search
            </button>
          </form>
        </div>
        <p className="mt-2 max-w-[44rem] text-small text-muted-foreground">
          {q ? `Showing ${data.workspaces.length} of ${data.totals.workspaces} for “${q}”. ` : `All ${data.totals.workspaces}. `}
          {q && (
            <Link href="/admin" className="link-quiet">
              Clear
            </Link>
          )}
        </p>
        {data.workspaces.length ? (
          <ul className="mt-3">
            {data.workspaces.map((w) => {
              const name = workspaceName(w)
              return (
                <li key={w.id} className="grid gap-x-8 gap-y-2 border-t border-border py-4 first:border-t-0 sm:grid-cols-[minmax(0,1fr)_auto]">
                  <div className="min-w-0">
                    <h3 className="truncate text-body font-semibold" title={name}>
                      <Link href={`/admin/${w.id}`} className="link-quiet">
                        {name}
                      </Link>
                    </h3>
                    <p className="mt-0.5 flex flex-wrap gap-x-2 text-small text-muted-foreground">
                      <span className="min-w-0 truncate" title={`${w.ownerName || 'No name yet'} · ${w.ownerEmail}`}>
                        {w.ownerName || 'No name yet'} · {w.ownerEmail}
                      </span>
                    </p>
                    <p className="mt-0.5 flex flex-wrap gap-x-2 text-small text-muted-foreground">
                      <span>{planLabel(w.planStatus)}</span>
                      <span>·</span>
                      <span>{modeLabel(w.testMode)}</span>
                      {w.trialEnd && w.planStatus === 'trialing' && (
                        <>
                          <span>·</span>
                          <span>Trial ends {day(w.trialEnd, data.at)}</span>
                        </>
                      )}
                      {w.founder && (
                        <>
                          <span>·</span>
                          <span>Founder</span>
                        </>
                      )}
                    </p>
                    <p className="mt-0.5 break-words text-small text-muted-foreground">
                      {w.sent} messages sent · {w.sent30} in the last 30 days · {w.clients} clients · {w.openInvoices} open invoices
                    </p>
                    {w.lastError && (
                      <p className="mt-0.5 truncate text-small font-semibold" title={w.lastError}>
                        Stripe: {w.lastError}
                      </p>
                    )}
                  </div>
                  <div className="min-w-0 text-small text-muted-foreground sm:text-right">
                    <p>
                      Last activity <Time at={w.lastActivityAt} now={data.at} />
                    </p>
                    <p className="mt-0.5">Joined {day(w.createdAt, data.at)}</p>
                    {w.stripeStatus && w.stripeStatus !== 'active' && <p className="mt-0.5 font-semibold">Stripe: {w.stripeStatus}</p>}
                  </div>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="mt-3 text-muted-foreground">{q ? 'No owner or workspace matches.' : 'No one has signed in yet. The first sign-in makes the first workspace.'}</p>
        )}
      </section>

      <div className="mt-12 grid gap-10 lg:grid-cols-2">
        <section aria-labelledby="actions">
          <h2 id="actions" className="text-subtitle">
            Recent actions
          </h2>
          <p className="mt-1.5 text-muted-foreground">What owners, clients and the Dial did, across every workspace.</p>
          <ActionList items={actions} at={data.at} />
        </section>
        <section aria-labelledby="usage">
          <h2 id="usage" className="text-subtitle">
            Recent app usage
          </h2>
          <p className="mt-1.5 text-muted-foreground">The counts Folyu keeps, across every workspace.</p>
          <UsageList items={usage} at={data.at} />
        </section>
      </div>

      <section className="mt-12" aria-labelledby="leads">
        <h2 id="leads" className="text-subtitle">
          Audit requests
        </h2>
        <p className="mt-1.5 max-w-[44rem] text-muted-foreground">Requests from the form on the front page.</p>
        {data.leads.length ? (
          <ol className="mt-3">
            {data.leads.map((lead) => (
              <li key={lead.id} className="grid gap-x-8 gap-y-1 border-t border-border py-3.5 first:border-t-0 sm:grid-cols-[minmax(0,1fr)_auto]">
                <div className="min-w-0">
                  <p className="truncate font-semibold" title={lead.email}>
                    {lead.email}
                  </p>
                  <p className="truncate text-small text-muted-foreground" title={`${lead.company} · ${lead.roughOverdue}`}>
                    {lead.company} · {lead.roughOverdue}
                  </p>
                </div>
                <p className="text-small text-muted-foreground">
                  {lead.handledAt ? `Handled ${ago(lead.handledAt, data.at)}` : 'Waiting'} · <Time at={lead.createdAt} now={data.at} />
                </p>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-3 text-muted-foreground">No one has asked for an audit yet. The form on the front page sends them here.</p>
        )}
      </section>
    </>
  )
}
