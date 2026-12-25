'use client'

import Link from 'next/link'
import { useActionState, useState, useTransition, type ReactNode } from 'react'
import { ConnectStripe, StripeSettings } from '../_parts/connect-stripe'
import { GoLive } from '../_parts/go-live'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Area, Field, Pick } from '@/components/ui/field'
import { TIMEZONES } from '@/lib/timezones'
import type { Saved, StripeView } from '@folyu/backend/use-cases/settings'
import { allowAgain, checkStripeNow, deleteEverything, disconnect, forgetMyEdits, saveCompanyForm, saveLimitsForm, saveLookForm, saveTimesForm, saveVoiceForm, stopAddressForm, switchMode } from '../actions'

/** What was typed stays in the field when something is wrong, so forms here are never reset. */
function SaveForm({ action, children, label = 'Save' }: { action: (last: Saved | null, form: FormData) => Promise<Saved>; children: (problem: (name: string) => string | undefined) => ReactNode; label?: string }) {
  const [state, run, busy] = useActionState(action, null)
  const [, start] = useTransition()
  const problem = (name: string) => (state && !state.ok ? state.problems[name] : undefined)
  return (
    <form
      className="grid gap-5"
      onSubmit={(e) => {
        e.preventDefault()
        const form = new FormData(e.currentTarget)
        start(() => run(form))
      }}
    >
      {children(problem)}
      <div className="flex items-center gap-4">
        <Button type="submit" kind="main" disabled={busy}>
          {busy ? 'Saving…' : label}
        </Button>
        <span role="status" className="text-muted-foreground">
          {!busy && state?.ok && 'Saved'}
          {!busy && state && !state.ok && 'Not saved yet. Have a look above.'}
        </span>
      </div>
    </form>
  )
}

export const CompanyForm = (v: { companyName: string; ownerName: string; postalAddress: string; replyToEmail: string }) => (
  <SaveForm action={saveCompanyForm}>
    {(problem) => (
      <>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Company name" name="companyName" defaultValue={v.companyName} autoComplete="organization" problem={problem('companyName')} />
          <Field label="Your name" name="ownerName" defaultValue={v.ownerName} autoComplete="name" problem={problem('ownerName')} />
        </div>
        <Area label="Postal address" name="postalAddress" rows={3} help="It goes at the foot of every message. US email law asks for it." defaultValue={v.postalAddress} autoComplete="street-address" problem={problem('postalAddress')} />
        <Field label="Where replies go" name="replyToEmail" type="email" defaultValue={v.replyToEmail} help="Folyu receives replies and passes them to this address." problem={problem('replyToEmail')} />
      </>
    )}
  </SaveForm>
)

export function LookForm(v: { brandColor: string; logoVersion: number | null; company: string }) {
  const [color, setColor] = useState(v.brandColor)
  const valid = /^#[0-9a-f]{6}$/i.test(color)
  return (
    <SaveForm action={saveLookForm}>
      {(problem) => (
        <>
          <div className="field">
            <label className="label" htmlFor="logo">
              Logo
            </label>
            {v.logoVersion !== null && (
              <div className="mb-3 flex flex-wrap items-center gap-5">
                <img src={`/api/logo?v=${v.logoVersion}`} alt={`${v.company} logo`} className="max-h-14 max-w-[220px] rounded-paper bg-white object-contain" />
                <label className="flex min-h-11 cursor-pointer items-center gap-2.5">
                  <input type="checkbox" name="removeLogo" className="check" />
                  Take it off
                </label>
              </div>
            )}
            <input id="logo" name="logo" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="input file:mr-4 file:rounded-lg file:border-0 file:bg-secondary file:px-3.5 file:py-1.5 file:font-semibold" />
            {problem('logo') ? <p className="problem">{problem('logo')}</p> : <p className="mt-2 text-small text-muted-foreground">PNG, JPG, WebP or SVG, up to 3 MB. Without one we show your company’s name.</p>}
          </div>
          <div className="flex items-end gap-3">
            <div className="w-[190px]">
              <Field label="Color" name="brandColor" value={color} onChange={(e) => setColor(e.target.value)} placeholder="#1F4E8C" problem={problem('brandColor')} spellCheck={false} />
            </div>
            <input type="color" aria-label="Pick your color" value={valid ? color : '#1f4e8c'} onChange={(e) => setColor(e.target.value.toUpperCase())} className="h-12 w-16 cursor-pointer rounded-field border-[1.5px] border-input bg-card p-1" />
          </div>
        </>
      )}
    </SaveForm>
  )
}

const NAMES = ['Note before the due date', 'First nudge', 'Follow-up', 'Firm', 'Final']
export const TimesForm = (v: { timezone: string; start: string; end: string; undoMinutes: number; days: number[]; usual: number[] }) => (
  <SaveForm action={saveTimesForm}>
    {(problem) => (
      <>
        <Pick label="Your timezone" name="timezone" defaultValue={v.timezone} problem={problem('timezone')}>
          {!TIMEZONES.some((t) => t.zone === v.timezone) && <option value={v.timezone}>{v.timezone}</option>}
          {TIMEZONES.map((t) => (
            <option key={t.zone} value={t.zone}>
              {t.name}
            </option>
          ))}
        </Pick>
        <div className="grid gap-5 min-[360px]:grid-cols-2">
          <Field label="Not before" name="start" type="time" defaultValue={v.start} problem={problem('hours')} />
          <Field label="Not after" name="end" type="time" defaultValue={v.end} />
        </div>
        <Field label="Minutes to undo" name="undoMinutes" type="number" min={0} max={120} className="max-w-[140px]" defaultValue={v.undoMinutes} help="An approved message waits this long before it leaves. From 0 to 120." problem={problem('undoMinutes')} />
        <fieldset>
          <legend className="font-semibold">Days for each message</legend>
          <p className="mb-3 text-small text-muted-foreground">The first is counted back from the due date, the others forward. Overdue messages stay at least 7 days apart.</p>
          <ul className="grid gap-2">
            {v.days.map((days, n) => (
              <li key={n} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 sm:gap-3">
                <label htmlFor={`day${n}`}>{NAMES[n]}</label>
                <input id={`day${n}`} name={`day${n}`} type="number" min={1} max={120} defaultValue={days} className="input w-16 text-right sm:w-[84px]" />
                <span className="w-[84px] text-small text-muted-foreground sm:w-[112px]">{n === 0 ? 'days before' : 'days after'}</span>
              </li>
            ))}
          </ul>
          {problem('days') && <p className="problem">{problem('days')}</p>}
        </fieldset>
      </>
    )}
  </SaveForm>
)

export const LimitsForm = (v: { amountLimit: string; currency: string; canPauseWork: boolean; lateFeePolicy: string }) => (
  <SaveForm action={saveLimitsForm}>
    {(problem) => (
      <>
        <Field label={`Always ask me above (${v.currency.toUpperCase()})`} name="amountLimit" inputMode="decimal" className="max-w-[200px]" defaultValue={v.amountLimit} help="Anything over this waits for you, on every setting." problem={problem('amountLimit')} />
        <label className="flex cursor-pointer items-start gap-3.5">
          <input type="checkbox" name="canPauseWork" className="check mt-0.5" defaultChecked={v.canPauseWork} />
          <span>
            <span className="block font-semibold">My contract lets me pause work</span>
            <span className="block text-small text-muted-foreground">Then a final message may say you’ll pause until the invoice is paid. Without this it never does.</span>
          </span>
        </label>
        <Area label="Late fees, in your contract’s words" name="lateFeePolicy" rows={2} help="Leave it empty and no message mentions a fee." defaultValue={v.lateFeePolicy} problem={problem('lateFeePolicy')} />
      </>
    )}
  </SaveForm>
)

export function VoiceForm(v: { signoff: string; signoffDefault: string; examples: string[]; editsKept: number }) {
  const [count, setCount] = useState(Math.max(1, Math.min(5, v.examples.length)))
  const [busy, start] = useTransition()
  return (
    <>
      <SaveForm action={saveVoiceForm}>
        {(problem) => (
          <>
            <Field label="How you sign off" name="signoff" defaultValue={v.signoff} placeholder={v.signoffDefault} className="max-w-[280px]" />
            {Array.from({ length: count }, (_, n) => (
              <Area key={n} label={`Email ${n + 1}`} name="example" rows={5} className="font-letter text-[1.125rem]" defaultValue={v.examples[n] ?? ''} problem={n === 0 ? problem('examples') : undefined} {...(n === 0 ? { help: 'Three to five work best. Take out anything private first. They’re used as examples of style and never quoted.' } : {})} />
            ))}
            {count < 5 && (
              <button type="button" className="link tap w-fit" onClick={() => setCount(count + 1)}>
                Add another email
              </button>
            )}
          </>
        )}
      </SaveForm>
      {v.editsKept > 0 && (
        <p className="mt-5 border-t border-border pt-4 text-small text-muted-foreground">
          {v.editsKept === 1 ? 'Your last change to a draft is kept as an example too.' : `Your last ${v.editsKept} changes to drafts are kept as examples too.`}{' '}
          <button type="button" className="link tap" disabled={busy} onClick={() => start(() => forgetMyEdits())}>
            {busy ? 'Forgetting…' : v.editsKept === 1 ? 'Forget it' : 'Forget them'}
          </button>
        </p>
      )}
    </>
  )
}

export function StripeBlock({ stripe, remindersOff, uncollectibleOff }: { stripe: StripeView | null; remindersOff: boolean; uncollectibleOff: boolean }) {
  const [busy, start] = useTransition()
  const [again, setAgain] = useState(false)
  const [leaving, setLeaving] = useState(false)
  if (!stripe) return <ConnectStripe />
  return (
    <>
      <p>
        {stripe.working ? (
          <>
            Connected to <b className="font-semibold">{stripe.accountName ?? 'your account'}</b>
            {!stripe.livemode && ', with a test key'}. {stripe.syncing ? 'Reading your invoices now…' : stripe.lastSync ? `Last read at ${stripe.lastSync}.` : ''}
          </>
        ) : (
          <b className="font-semibold">Stripe no longer accepts this key, so nothing will be sent. Paste a new one.</b>
        )}
      </p>
      <div className="mt-4 flex flex-wrap gap-2.5">
        {stripe.working && (
          <Button disabled={busy || stripe.syncing} onClick={() => start(() => checkStripeNow())}>
            Read it again now
          </Button>
        )}
        <Button onClick={() => setAgain(!again)} aria-expanded={again || !stripe.working}>
          Use another key
        </Button>
        <Button onClick={() => setLeaving(true)}>Disconnect</Button>
      </div>
      {(again || !stripe.working) && (
        <div className="mt-6 border-t border-border pt-6">
          <ConnectStripe onDone={() => setAgain(false)} />
        </div>
      )}
      <div className="mt-6 border-t border-border pt-6">
        <h3 className="font-semibold">Two settings in Stripe</h3>
        <p className="mb-4 mt-1 text-small text-muted-foreground">Without these, your clients could hear from Stripe and from you about the same invoice.</p>
        <StripeSettings remindersOff={remindersOff} uncollectibleOff={uncollectibleOff} />
      </div>
      <Dialog open={leaving} title="Disconnect Stripe?" onClose={() => setLeaving(false)}>
        <p>We throw your key away, and nothing goes out to your clients until you connect again. Your clients, drafts and history stay here. You can also delete the key in Stripe.</p>
        <div className="mt-6 flex flex-wrap gap-2.5">
          <Button
            kind="ink"
            disabled={busy}
            onClick={() =>
              start(async () => {
                await disconnect()
                setLeaving(false)
              })
            }
          >
            {busy ? 'Disconnecting…' : 'Disconnect Stripe'}
          </Button>
          <Button onClick={() => setLeaving(false)}>Keep it</Button>
        </div>
      </Dialog>
    </>
  )
}

export function ModeSwitch({ testMode }: { testMode: boolean }) {
  const [busy, start] = useTransition()
  const [note, setNote] = useState('')
  if (testMode) return <GoLive className="btn btn-main" />
  return (
    <>
      <p className="mb-4 max-w-[36rem] text-small text-muted-foreground">Turn it on to try something out. Messages waiting to leave come back to you, and when you go live again everything stands where it stood.</p>
      <Button
        disabled={busy}
        onClick={() =>
          start(async () => {
            const result = await switchMode({ live: false })
            setNote(result.ok ? result.text : result.problem)
          })
        }
      >
        {busy ? 'Switching…' : 'Turn Test Mode on'}
      </Button>
      <p role="status" className="mt-3 font-medium empty:hidden">
        {note}
      </p>
    </>
  )
}

const WHY = { bounce: 'The address bounced', complaint: 'Marked a message as spam', client_asked: 'Asked us to stop', owner: 'You added it' }
export function StoppedList({ stopped }: { stopped: { id: string; email: string; reason: keyof typeof WHY; on: string }[] }) {
  const [busy, start] = useTransition()
  return (
    <>
      {stopped.length > 0 && (
        <ul className="mb-6">
          {stopped.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-border py-3 first:border-t-0">
              <span className="min-w-0 flex-1 basis-[14rem]">
                <span className="block break-all">{s.email}</span>
                <span className="block text-small text-muted-foreground">
                  {WHY[s.reason]}, {s.on}
                </span>
              </span>
              {(s.reason === 'bounce' || s.reason === 'owner') && (
                <button type="button" className="link tap" disabled={busy} aria-label={`Allow ${s.email} again`} onClick={() => start(async () => void (await allowAgain({ suppressionId: s.id })))}>
                  Allow again
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <SaveForm action={stopAddressForm} label="Stop this address">
        {(problem) => <Field label="Add an address" name="email" type="email" placeholder="dana@acme.com" problem={problem('email')} />}
      </SaveForm>
    </>
  )
}

export function DeleteForm() {
  const [open, setOpen] = useState(false)
  const [state, run, busy] = useActionState(deleteEverything, null)
  return (
    <>
      <Button onClick={() => setOpen(true)}>Delete everything</Button>
      <Dialog open={open} title="Delete this workspace for good?" onClose={() => setOpen(false)}>
        <p>
          Your Stripe key, clients, invoices, messages and settings are removed now, and we can’t bring them back. If you pay for Folyu, that stops too. Links in messages you’ve sent will stop working.{' '}
          <Link className="link" href="/results">
            Export first
          </Link>
        </p>
        <form action={run} className="mt-5 grid gap-5">
          <Field label="Type DELETE to confirm" name="confirm" autoComplete="off" problem={state && !state.ok ? state.problems.confirm : undefined} />
          <div className="flex flex-wrap gap-2.5">
            <Button type="submit" kind="ink" disabled={busy}>
              {busy ? 'Deleting…' : 'Delete everything'}
            </Button>
            <Button onClick={() => setOpen(false)}>Keep it</Button>
          </div>
        </form>
      </Dialog>
    </>
  )
}
