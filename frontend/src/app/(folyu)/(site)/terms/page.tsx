import type { Metadata } from 'next'
import { FOUNDER, PRICES, TRIAL_DAYS } from '@folyu/shared/prices'
import { UPDATED, Us } from '../who'

export const metadata: Metadata = { title: 'Terms', description: 'What Folyu does, what you’re responsible for, what it costs, and how to leave.' }
const dollars = (cents: number) => `$${cents / 100}`

export default function TermsPage() {
  return (
    <>
      <h1>Terms</h1>
      <p className="lead">What Folyu does, what stays with you, what it costs and how to leave. Last changed in {UPDATED}.</p>
      <p>
        <Us /> By making a workspace you agree to these terms for your company.
      </p>

      <h2>What Folyu does</h2>
      <p>It reads the open invoices in your Stripe account, writes a draft for each one that needs a message, and sends it by email once you approve it. For clients you choose, the Dial lets friendly nudges and follow-ups go out by themselves. Firm and final messages always wait for you.</p>
      <p>Folyu isn’t a collection agency or a law firm, and nothing in it is legal advice.</p>

      <h2>What stays with you</h2>
      <ul>
        <li>The messages are yours. You’re the sender, and you’re responsible for what they say.</li>
        <li>Use Folyu for work you really did for other businesses. Don’t use it for debts of private people.</li>
        <li>Don’t threaten, mislead or harass anyone, and don’t write to people who asked you to stop.</li>
        <li>Your name, company and postal address have to be real. US law asks for them in every message.</li>
        <li>Keep your invoices in Stripe right. We ask for the amounts Stripe gives us.</li>
      </ul>

      <h2>Your Stripe account</h2>
      <p>You give us a key that can only read. We use it to read customers, invoices and payments, and to check an invoice again right before a message goes out. You can delete the key in Stripe or disconnect it in Settings at any time, and sending stops.</p>

      <h2>Price</h2>
      <p>
        {dollars(PRICES.month.cents)} a month or {dollars(PRICES.year.cents)} a year for a workspace, after {TRIAL_DAYS} days free without a card. The first {FOUNDER.places} workspaces that pay monthly pay {dollars(PRICES.month.cents - FOUNDER.offCents)} a month for their first {FOUNDER.months} months. Taxes may be added where the law asks for it. If we change a price, we tell you at least 30 days before it applies to you.
      </p>
      <p>Cancel whenever you like. You keep your plan until the end of the time you paid for. After that nothing is sent, your data stays, and you can still export it.</p>

      <h2>When things go wrong</h2>
      <p>We work to keep Folyu running, and we’d rather not send a message than send a wrong one. Still, it’s provided as it is. Stripe, email and our own service can fail, and a message can be late or not arrive. As far as the law allows, we aren’t liable for lost payments or lost clients, and our total liability is limited to what you paid us in the 12 months before.</p>

      <h2>Ending it</h2>
      <p>You can delete your workspace under Settings at any time. We may close one that’s used to threaten, mislead or spam people. If we ever stop running Folyu, we’ll tell you at least 30 days ahead so you can take your data with you.</p>

      <h2>Changes</h2>
      <p>If we change these terms in a way that matters, we email you before it applies. If you don’t agree, you can leave before then.</p>
    </>
  )
}
