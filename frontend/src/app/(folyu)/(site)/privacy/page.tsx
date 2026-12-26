import type { Metadata } from 'next'
import { env, features } from '@folyu/backend/env'
import { UPDATED, Us } from '../who'

export const metadata: Metadata = { title: 'Privacy', description: 'What Folyu holds about you and your clients, who else handles it, and how to have it deleted.' }

export default function PrivacyPage() {
  const e = env()
  const on = features()
  // Only who really gets something: the last three are switched on by their settings
  const companies: [string, string][] = [
    ['Fly.io', 'runs the website and the app'],
    ['Supabase', 'holds the database and signs you in'],
    ...(on.google ? ([['Google', 'lets you sign in with your Google account']] as [string, string][]) : []),
    ['Trigger.dev', 'runs the timed jobs: reading Stripe, sending what’s due'],
    ['Outbox Stack', 'sends our email and receives clients’ replies'],
    ...(on.billing ? ([['Stripe', 'takes your payment for Folyu']] as [string, string][]) : []),
    ...(e.SENTRY_DSN ? ([['Sentry', 'tells us when something breaks, with email addresses and keys taken out']] as [string, string][]) : []),
    ...(on.model ? ([[e.LLM_PROVIDER_NAME ?? 'A language model provider', 'writes drafts from the facts of an invoice']] as [string, string][]) : []),
    ...(on.model && on.modelFallback ? ([[e.LLM_FALLBACK_PROVIDER_NAME ?? 'A fallback language model provider', 'writes drafts when the first model is unavailable']] as [string, string][]) : []),
  ]
  return (
    <>
      <h1>Privacy</h1>
      <p className="lead">What we hold about you and your clients, why, who else handles it, and how to have it deleted. Last changed in {UPDATED}.</p>
      <p>
        <Us />
      </p>

      <h2>What we hold</h2>
      <ul>
        <li>
          <b>About you:</b> your name, email address, company name and postal address, your logo and color, your settings, and the example emails you paste in.
        </li>
        <li>
          <b>From your Stripe account:</b> your customers’ names, contact names and email addresses, and your invoices with their numbers, amounts, dates, line items and payments.
        </li>
        <li>
          <b>Your Stripe key,</b> encrypted. It can only read. We never show it again after you paste it.
        </li>
        <li>
          <b>What happens in Folyu:</b> drafts, messages, who approved what and when, and what clients answer on their page.
        </li>
        <li>
          <b>If you ask for an audit on our front page:</b> your email address, company and the rough amount you typed.
        </li>
      </ul>

      <h2>What we don’t hold</h2>
      <ul>
        <li>Card numbers or bank details. Your clients pay on Stripe’s page, and so do you.</li>
        <li>The text of clients’ replies. We note that a reply came, pause, and pass it to you at your reply address. We don’t keep a copy.</li>
        <li>Whether a client opened an email. We don’t track opens or clicks. We do count how often a client’s invoice page is opened.</li>
      </ul>

      <h2>What we use it for</h2>
      <p>To show you which invoices need a message, write drafts, send the messages you approve or that a client’s Dial allows, show you what came in, answer you, and bill you. We don’t sell it, and we don’t use it for advertising.</p>
      <p>Only the people who run Folyu can read across workspaces, to run the service and answer you. The admin view they use is read-only.</p>
      {on.model && <p>When a draft is written for you, a language model gets the facts of that invoice: the client’s and contact’s names, the invoice number, amount, dates, what it was for, how they usually pay, and your example emails and edits, as you wrote them. We never give it your Stripe key, your clients’ addresses or their replies.</p>}

      <h2>Who else handles it</h2>
      <p>These companies process data for us, each for its own part{e.DATA_REGION ? `. The database is in ${e.DATA_REGION}` : ''}:</p>
      <ul>
        {companies.map(([name, does]) => (
          <li key={name}>
            <b>{name}</b> {does}.
          </li>
        ))}
      </ul>

      <h2>Cookies</h2>
      <p>The ones that keep you signed in. There’s no advertising or analytics cookie, on our pages or on your clients’ page.</p>

      <h2>How long we keep it</h2>
      <p>As long as you have a workspace. Delete it under Settings and everything above goes at once, your Stripe key included. Copies in database backups run out by themselves within 30 days. Stripe keeps its own records of your payments to us. Outbox Stack keeps an incoming reply for 30 days, then deletes it.</p>
      <p>If you asked for an audit on our front page and never made a workspace, we delete that request after 12 months, or sooner if you ask.</p>

      <h2>If you got a message through Folyu</h2>
      <p>A company you bought something from uses Folyu to write to you about an invoice. That company decides what is sent and is the one to ask about your data. Every message has a link that stops reminders to your address. You can also write to us, and we’ll pass it on.</p>

      <h2>Your rights</h2>
      <p>You can see your data in the app, take it with you as CSV files, correct it, and delete it, all without asking us. If you’d rather ask, write to us and we’ll answer within 30 days.</p>
    </>
  )
}
