import type { Metadata } from 'next'
import { cache } from 'react'
import { loadStopPage } from '@folyu/backend/use-cases/client-page'
import { network } from '@/lib/network'
import { allow } from '@folyu/backend/use-cases/rate-limit'
import { BadLink, Brand, Busy, look, tabIcon } from '@/app/(client)/look'
import { stop } from './actions'

type Props = { params: Promise<{ token: string }>; searchParams: Promise<{ done?: string }> }
const load = cache(loadStopPage)

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const loaded = await load((await params).token)
  if (!loaded) return { title: 'Link not found' }
  const { company, colors } = loaded.page
  return { title: `Stop reminders from ${company}`, icons: { icon: { url: tabIcon(company, colors), type: 'image/svg+xml' } } }
}

/** One page, one button. Opening it changes nothing, because link scanners open pages. */
export default async function StopPage({ params, searchParams }: Props) {
  if (!(await allow('page', await network(), 200, 10))) return <Busy />
  const { token } = await params
  const loaded = await load(token)
  if (!loaded) return <BadLink />
  const { page: p } = loaded
  const done = (await searchParams).done !== undefined
  const left = p.addresses.filter((a) => !a.stopped)
  const stopped = p.addresses.filter((a) => a.stopped)
  return (
    <div style={look(p.colors)}>
      <main>
        <div className="page">
          <Brand company={p.company} logo={null} />
          {p.isTest && done ? (
            <>
              <h1>This was a test</h1>
              <p style={{ marginTop: 8 }}>Nothing was stopped. When a client presses this button, nothing more goes to their address, and you hear about it.</p>
            </>
          ) : left.length === 0 ? (
            <>
              <h1>Reminders are off</h1>
              <p style={{ marginTop: 8 }}>
                {p.company} won’t send any more reminders to {stopped.map((a) => a.email).join(' or ')}. They may still write to you themselves.
              </p>
            </>
          ) : (
            <>
              <h1>Stop reminders from {p.company}?</h1>
              {done && stopped.length > 0 && (
                <div className="answer" role="status">
                  <p>Done. No more reminders go to {stopped.map((a) => a.email).join(' or ')}.</p>
                </div>
              )}
              <p style={{ marginTop: 10 }}>No more reminders about invoices will go to this address. {p.company} is told, and may still write to you themselves. The invoice stays open.</p>
              <form action={stop.bind(null, token)} style={{ display: 'grid', gap: 18, marginTop: 22, justifyItems: 'start' }}>
                {left.length === 1 ? (
                  <input type="hidden" name="address" value={left[0]!.email} />
                ) : (
                  <fieldset style={{ width: '100%' }}>
                    <legend>Which address is yours?</legend>
                    <div className="days">
                      {left.map((a) => (
                        <label key={a.email} className="day">
                          <input type="radio" name="address" value={a.email} required />
                          <span style={{ overflowWrap: 'anywhere' }}>{a.email}</span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                )}
                <button className="button" type="submit" style={{ overflowWrap: 'anywhere' }}>
                  {left.length === 1 ? `Stop reminders to ${left[0]!.email}` : 'Stop reminders to this address'}
                </button>
              </form>
            </>
          )}
        </div>
      </main>
    </div>
  )
}
