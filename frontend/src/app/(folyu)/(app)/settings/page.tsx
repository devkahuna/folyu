import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { DEFAULT_SEQUENCE } from '@folyu/shared/types'
import { decimal } from '@folyu/shared/money'
import { features } from '@folyu/backend/env'
import { requireOwner } from '@/lib/session'
import { loadSettings } from '@folyu/backend/use-cases/settings'
import { CompanyForm, DeleteForm, LimitsForm, LookForm, ModeSwitch, StoppedList, StripeBlock, TimesForm, VoiceForm } from './forms'

export const metadata: Metadata = { title: 'Settings' }

/** In the order an owner meets them. Each part saves on its own. */
export default async function SettingsPage() {
  const { workspace: w, db } = await requireOwner()
  const s = await db((d) => loadSettings(d, w))
  const parts: { id: string; title: string; lead: string; body: ReactNode }[] = [
    { id: 'company', title: 'Your company', lead: 'Clients see this in every message.', body: <CompanyForm companyName={w.companyName} ownerName={w.ownerName} postalAddress={w.postalAddress ?? ''} replyToEmail={w.replyToEmail} /> },
    { id: 'look', title: 'Your page for clients', lead: 'Each message links to a page where a client can pay, pick a day or tell you what’s wrong. It carries your logo and color, not ours.', body: <LookForm brandColor={w.brandColor ?? ''} logoVersion={w.logoVersion} company={w.companyName} /> },
    { id: 'times', title: 'When we write', lead: 'Messages go out on business days, inside your hours, and never on a US public holiday.', body: <TimesForm timezone={w.timezone} start={w.businessHours.start} end={w.businessHours.end} undoMinutes={w.undoMinutes} days={s.sequence.map((x) => Math.abs(x.offsetDays))} usual={DEFAULT_SEQUENCE.map((x) => Math.abs(x.offsetDays))} /> },
    { id: 'limits', title: 'Limits', lead: 'What the Dial may never do, and what a message may say.', body: <LimitsForm amountLimit={decimal(w.amountLimitCents, 'usd').replace(/\.00$/, '')} currency={w.currency} canPauseWork={w.canPauseWork} lateFeePolicy={w.lateFeePolicy ?? ''} /> },
    { id: 'voice', title: 'Your voice', lead: features().model ? 'Paste a few emails you’ve sent about late payments. New drafts borrow the way you write.' : 'How you sign off, and a few emails you’ve sent about late payments. For now drafts come from our own templates, so those emails aren’t used yet.', body: <VoiceForm signoff={s.signoff} signoffDefault={s.signoffDefault} examples={s.examples} editsKept={s.editsKept} /> },
    { id: 'stripe', title: 'Stripe', lead: 'Folyu reads your invoices and customers. It can’t change anything there.', body: <StripeBlock stripe={s.stripe} remindersOff={w.remindersOffAt !== null} uncollectibleOff={w.uncollectibleOffAt !== null} /> },
    { id: 'test-mode', title: 'Test Mode', lead: w.testMode ? 'It’s on. Every message comes to you, not to your clients.' : 'It’s off. Messages go to your clients.', body: <ModeSwitch testMode={w.testMode} /> },
    { id: 'stopped', title: 'Stopped addresses', lead: 'Nothing goes to these, whatever a Dial says.', body: <StoppedList stopped={s.stopped} /> },
    { id: 'delete', title: 'Delete this workspace', lead: 'Removes your Stripe key, clients, invoices, messages and settings for good. Export what you need first, from Results. Your data in Stripe isn’t touched.', body: <DeleteForm /> },
  ]
  return (
    <>
      <h1 className="text-title">Set it up the way you work</h1>
      <div className="mt-9 grid items-start gap-x-14 lg:grid-cols-[180px_minmax(0,680px)]">
        <nav aria-label="Settings" className="sticky top-[100px] hidden lg:block">
          <ul className="grid gap-0.5">
            {parts.map((p) => (
              <li key={p.id}>
                <a className="flex min-h-10 items-center text-muted-foreground hover:text-foreground" href={`#${p.id}`}>
                  {p.title}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="grid min-w-0 gap-6">
          {parts.map((p) => (
            <section key={p.id} id={p.id} className="sheet scroll-mt-24 p-5 sm:p-7" aria-labelledby={`${p.id}-title`}>
              <h2 id={`${p.id}-title`} className="text-subtitle">
                {p.title}
              </h2>
              <p className="mt-1 max-w-[36rem] text-muted-foreground">{p.lead}</p>
              <div className="mt-5">{p.body}</div>
            </section>
          ))}
        </div>
      </div>
    </>
  )
}
