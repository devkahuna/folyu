import type { Metadata } from 'next'
import { Button, Call } from '@/components/ui/button'
import { loadBilling } from '@folyu/backend/use-cases/billing'
import { requireOwner } from '@/lib/session'
import { KeepFresh } from '@/components/folyu/keep-fresh'
import { managePlan, subscribe } from '../actions'

export const metadata: Metadata = { title: 'Plan and billing' }

/** What you're on, when it ends, and what it costs next. */
export default async function BillingPage({ searchParams }: { searchParams: Promise<{ done?: string }> }) {
  const { workspace: w, db } = await requireOwner()
  const b = await db((d) => loadBilling(d, w))
  const paying = (await searchParams).done !== undefined && !b.subscribed
  return (
    <div className="max-w-[46rem]">
      <h1 className="text-title">{paying ? 'Thank you. Setting up your plan…' : b.title}</h1>
      <p className="mt-2 text-muted-foreground">{paying ? 'Stripe is telling us about your payment. This usually takes a few seconds.' : b.detail}</p>
      {paying && <KeepFresh seconds={3} />}

      {b.on && !b.subscribed && !paying && (
        <div className="cast mt-9 mr-2" style={{ '--len': 26 } as React.CSSProperties}>
          <form action={subscribe} className="sheet sheet-open p-6 sm:p-8">
            <fieldset>
              <legend className="text-subtitle">Choose how to pay</legend>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <Price value="month" checked title={b.founderOffer ? `${b.prices.founder} a month` : `${b.prices.month} a month`} text={b.founderOffer ? `The founder price, for your first ${b.prices.founderMonths} months. ${b.prices.month} after that.` : 'Stop whenever you like.'} />
                <Price value="year" title={`${b.prices.year} a year`} text={`Saves ${b.yearSaves} in the first year, against paying monthly.`} />
              </div>
            </fieldset>
            <ul className="mt-6 grid gap-1.5 text-muted-foreground">
              <li>{b.firstPayment}</li>
              <li>You pay on Stripe’s page. We never see your card.</li>
            </ul>
            <Call type="submit" className="mt-6">
              Subscribe
            </Call>
          </form>
        </div>
      )}

      {b.subscribed && b.on && (
        <form action={managePlan} className="mt-7">
          <Button type="submit" kind={b.problem ? 'main' : 'plain'}>
            {b.problem ? 'Update your card' : 'Manage your plan'}
          </Button>
          <p className="mt-3 text-small text-muted-foreground">Change your card, get your receipts, switch to yearly or cancel, on Stripe’s page.</p>
        </form>
      )}
    </div>
  )
}

const Price = ({ value, checked, title, text }: { value: string; checked?: boolean; title: string; text: string }) => (
  <label className="block cursor-pointer rounded-sheet p-4 shadow-[inset_0_0_0_1.5px_var(--border)] has-[:checked]:bg-accent has-[:checked]:shadow-[inset_0_0_0_1.5px_var(--foreground)] has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring">
    <input type="radio" name="interval" value={value} defaultChecked={checked} className="sr-only" />
    <span className="num block text-[1.375rem] font-[560] tracking-[-.02em]">{title}</span>
    <span className="mt-1 block text-small text-muted-foreground">{text}</span>
  </label>
)
