'use client'

import { startTransition, useActionState, useEffect, useState, type ReactNode } from 'react'
import { ConnectStripe, StripeSettings } from '../_parts/connect-stripe'
import { Button } from '@/components/ui/button'
import { Area, Field } from '@/components/ui/field'
import { saveCompanyForm } from '../actions'

type Company = { companyName: string; ownerName: string; postalAddress: string }

/** The step you're on is open. Finished ones fold to a line, and can be opened again. */
export function SetupSteps({ company, connected, settings }: { company: Company; connected: { name: string | null; test: boolean } | null; settings: { remindersOff: boolean; uncollectibleOff: boolean } }) {
  const hasCompany = Boolean(company.companyName && company.ownerName && company.postalAddress)
  const current = !hasCompany ? 1 : !connected ? 2 : 3
  const [again, setAgain] = useState<number | null>(null)
  useEffect(() => setAgain(null), [current])
  const open = again ?? current
  return (
    <ol className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-3">
      <Step n={1} title="Your company" done={hasCompany} open={open === 1} line={`${company.companyName}, ${company.ownerName}`} onOpen={() => setAgain(1)}>
        <CompanyStep company={company} onDone={() => setAgain(null)} />
      </Step>
      <Step n={2} title="Connect Stripe" done={connected !== null} open={open === 2} line={connected ? `Connected to ${connected.name ?? 'your account'}${connected.test ? ', with a test key' : ''}` : ''} onOpen={() => setAgain(2)}>
        <ConnectStripe first onDone={() => setAgain(null)} />
      </Step>
      <Step n={3} title="Two settings in Stripe" done={false} open={open === 3} line="" onOpen={() => {}}>
        <StripeSettings {...settings} finish />
      </Step>
    </ol>
  )
}

function Step({ n, title, done, open, line, onOpen, children }: { n: number; title: string; done: boolean; open: boolean; line: string; onOpen: () => void; children: ReactNode }) {
  const number = (
    <span aria-hidden="true" className={`grid size-8 shrink-0 place-items-center rounded-full font-semibold ${done ? 'bg-foreground text-white' : 'shadow-[inset_0_0_0_1.5px_var(--foreground)]'}`}>
      {done ? (
        <svg viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4.5 10.5l3.6 3.6 7.4-8" />
        </svg>
      ) : (
        n
      )}
    </span>
  )
  const name = (
    <h2 className="text-subtitle sm:shrink-0">
      <span className="sr-only">Step {n}{done && ', done'}: </span>
      {title}
    </h2>
  )
  if (!open)
    return (
      <li className={`sheet flex min-h-[72px] items-center gap-4 px-5 py-4 ${done ? '' : 'opacity-60'}`}>
        {number}
        {/* What was filled in sits beside the title, or under it on a phone */}
        <div className="min-w-0 flex-1 sm:flex sm:items-baseline sm:gap-4">
          {name}
          {done && <p className="text-muted-foreground wrap-anywhere sm:truncate">{line}</p>}
        </div>
        {done && (
          <button type="button" className="link tap shrink-0" onClick={onOpen} aria-label={`Change: ${title}`}>
            Change
          </button>
        )}
      </li>
    )
  return (
    <li className="cast mr-2" style={{ '--len': 24 } as React.CSSProperties} aria-current="step">
      <div className="sheet sheet-open p-5 sm:p-7">
        <div className="flex items-center gap-4">
          {number}
          {name}
        </div>
        <div className="unfold mt-6">{children}</div>
      </div>
    </li>
  )
}

function CompanyStep({ company, onDone }: { company: Company; onDone: () => void }) {
  const [state, run, busy] = useActionState(saveCompanyForm, null)
  useEffect(() => {
    if (state?.ok) onDone()
  }, [state])
  const problem = (name: string) => (state && !state.ok ? state.problems[name] : undefined)
  return (
    <form
      className="grid gap-5"
      onSubmit={(e) => {
        e.preventDefault()
        const form = new FormData(e.currentTarget)
        // Business hours are the owner's, so we start from the clock on their own computer
        form.set('timezone', Intl.DateTimeFormat().resolvedOptions().timeZone ?? '')
        startTransition(() => run(form))
      }}
    >
      <Field tall label="Company name" name="companyName" defaultValue={company.companyName} autoComplete="organization" help="Clients see it as the sender." problem={problem('companyName')} />
      <Field tall label="Your name" name="ownerName" defaultValue={company.ownerName} autoComplete="name" problem={problem('ownerName')} />
      <Area label="Postal address" name="postalAddress" rows={3} defaultValue={company.postalAddress} autoComplete="street-address" help="It goes at the foot of every message. US email law asks for it." problem={problem('postalAddress')} />
      <div>
        <Button type="submit" kind="main" disabled={busy}>
          {busy ? 'Saving…' : 'Continue'}
        </Button>
      </div>
    </form>
  )
}
