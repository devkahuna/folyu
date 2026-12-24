'use client'

import { startTransition, useActionState, useEffect, type ReactNode } from 'react'
import { connectStripeForm, saveStripeSettingsForm } from '../actions'
import { Button, Call, CallLink } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { INVOICE_REMINDERS, KEY_PAGE, SUBSCRIPTION_REMINDERS } from '@/lib/stripe-links'

/** Opens Stripe's key page filled in, says what to do there, and checks the key the moment it's pasted. */
export function ConnectStripe({ onDone, first }: { onDone?: () => void; first?: boolean }) {
  const [state, run, busy] = useActionState(connectStripeForm, null)
  useEffect(() => {
    if (state?.ok) onDone?.()
  }, [state])
  const open = { href: KEY_PAGE, target: '_blank', rel: 'noreferrer' }
  return (
    <div className="grid gap-7">
      <div className="grid items-start gap-x-9 gap-y-6 md:grid-cols-[minmax(0,1fr)_minmax(0,250px)]">
        <ol className="grid gap-4">
          <Step n={1}>
            <p className="mb-3">Open Stripe’s key page. The name and three permissions are filled in for you.</p>
            {first ? (
              <CallLink {...open}>Open Stripe</CallLink>
            ) : (
              <a className="btn" {...open}>
                Open Stripe
              </a>
            )}
          </Step>
          <Step n={2}>
            Press <b className="font-semibold">Create secret key</b>. Stripe may send you a code first.
          </Step>
          <Step n={3}>Copy the key and paste it below. Stripe shows it once.</Step>
        </ol>
        <figure className="paper px-4 py-4">
          <figcaption className="text-small font-semibold">What to look for in Stripe</figcaption>
          <dl className="mt-2 text-small">
            {[
              ['Key name', 'Folyu'],
              ['Invoices', 'Read'],
              ['Customers', 'Read'],
              ['PaymentIntents', 'Read'],
              ['Everything else', 'None'],
            ].map(([name, value]) => (
              <div key={name} className="flex justify-between gap-4 border-t border-border py-1.5 first:border-t-0">
                <dt className="text-muted-foreground">{name}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </figure>
      </div>
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          const form = new FormData(e.currentTarget)
          startTransition(() => run(form))
        }}
      >
        <Field label="Your Stripe key" name="key" type="password" autoComplete="off" spellCheck={false} data-1p-ignore data-lpignore="true" placeholder="rk_live_…" tall help="Read-only, encrypted, and you can revoke it any time." problem={state && !state.ok ? state.problems.key : undefined} />
        <div className="flex flex-wrap items-center gap-4">
          <Button type="submit" kind="main" disabled={busy}>
            {busy ? 'Checking with Stripe…' : 'Connect'}
          </Button>
          <span role="status" className="text-muted-foreground">
            {!busy && state?.ok && 'Connected. Reading your invoices now.'}
          </span>
        </div>
      </form>
    </div>
  )
}

const Step = ({ n, children }: { n: number; children: ReactNode }) => (
  <li className="grid grid-cols-[16px_minmax(0,1fr)] gap-3">
    <span aria-hidden="true" className="num font-semibold">
      {n}
    </span>
    <div className="min-w-0">{children}</div>
  </li>
)

/** Two things in Stripe we can't see from here, so we ask. */
export function StripeSettings({ remindersOff, uncollectibleOff, finish }: { remindersOff: boolean; uncollectibleOff: boolean; finish?: boolean }) {
  const [state, run, busy] = useActionState(saveStripeSettingsForm, null)
  return (
    <form action={run} className="grid gap-5">
      {finish && <input type="hidden" name="finish" value="1" />}
      <Tick name="remindersOff" on={remindersOff} title="Stripe’s own reminders are off">
        Otherwise your clients hear from Stripe and from you.{' '}
        <Out href={INVOICE_REMINDERS}>One-off invoices</Out>, under <i>Manage advanced invoicing features</i>. <Out href={SUBSCRIPTION_REMINDERS}>Recurring invoices</Out>, under <i>Manage invoices sent to customers</i>.
      </Tick>
      <Tick name="uncollectibleOff" on={uncollectibleOff} title="Stripe doesn’t mark late invoices uncollectible">
        If it does, usually after 30, 60 or 90 days, the invoice closes and we stop writing about it. It’s on the <Out href={SUBSCRIPTION_REMINDERS}>same page</Out>.
      </Tick>
      <div className="flex flex-wrap items-center gap-4">
        {finish ? (
          <Call type="submit" disabled={busy}>
            {busy ? 'Opening…' : 'Open my inbox'}
          </Call>
        ) : (
          <Button type="submit" kind="main" disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </Button>
        )}
        <span role="status" className="text-muted-foreground">
          {finish ? 'Not sure yet? Go on, and we’ll remind you.' : !busy && state?.ok && 'Saved'}
        </span>
      </div>
    </form>
  )
}

const Tick = ({ name, on, title, children }: { name: string; on: boolean; title: string; children: ReactNode }) => (
  <div className="grid grid-cols-[26px_minmax(0,1fr)] gap-x-3.5">
    <input id={name} type="checkbox" name={name} className="check mt-0.5" defaultChecked={on} aria-describedby={`${name}-text`} />
    <div>
      <label htmlFor={name} className="block cursor-pointer font-semibold">
        {title}
      </label>
      <p id={`${name}-text`} className="text-small text-muted-foreground">
        {children}
      </p>
    </div>
  </div>
)
const Out = ({ href, children }: { href: string; children: ReactNode }) => (
  <a className="link tap" href={href} target="_blank" rel="noreferrer">
    {children}
  </a>
)
