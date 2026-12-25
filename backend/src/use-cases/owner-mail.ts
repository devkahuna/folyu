import { and, eq, gte, inArray, sql } from 'drizzle-orm'
import { schema, system } from '../db'
import type { ClientEvent, Customer, Invoice, Workspace } from '../db/schema'
import { dayIn, daysBetween, fullDay, plural, weekdayName, type Day } from '@folyu/shared/dates'
import { promiseCheckDay } from '../domain/business-time'
import { money, moneyShort } from '@folyu/shared/money'
import { paidLine } from '../domain/story'
import { minutesAfter } from '../lib/clock'
import { appUrl } from '../lib/env'
import { buildOwnerMail, type OwnerMail } from '../integrations/email/owner-mail'
import { sendEmail } from '../integrations/email/send'
import { log } from '../lib/log'
import { labelOf, whoIs } from './cases'

/** Our own emails to owners. Each has a key, and one key goes out once, however often a job runs. */
const { ownerEmail, workspace } = schema

export async function mailOwner(w: Pick<Workspace, 'id' | 'ownerEmail' | 'replyToEmail'>, key: string, mail: Omit<OwnerMail, 'to'>, to = w.ownerEmail): Promise<boolean> {
  const db = system()
  const [claimed] = await db.insert(ownerEmail).values({ workspaceId: w.id, key }).onConflictDoNothing().returning()
  if (!claimed) return false
  const result = await sendEmail(buildOwnerMail({ to, ...mail }), `owner-${w.id}-${key}`)
  if (result.ok) return true
  // Free the key, so the next run tries again. Outbox Stack returns the original result if this one did get through.
  await db.delete(ownerEmail).where(and(eq(ownerEmail.workspaceId, w.id), eq(ownerEmail.key, key)))
  log.warn('owner_mail.not_sent', { workspaceId: w.id, kind: key.split('/')[0], reason: result.reason })
  return false
}

export async function tellOwnerStripeStopped(workspaceId: string, at: Date) {
  const [w] = await system().select().from(workspace).where(eq(workspace.id, workspaceId))
  if (!w) return
  await mailOwner(w, `stripe-stopped/${dayIn(at, w.timezone)}`, {
    subject: 'Folyu can’t read your Stripe any more',
    text: 'Stripe refused the key you gave us. It may have been deleted, or it has expired.\n\nNothing will be sent to your clients until you connect Stripe again. It takes about two minutes.',
    button: { label: 'Connect Stripe again', url: `${appUrl()}/settings#stripe` },
  })
}

/** What a client answered, in one sentence. The inbox and the email use the same words. */
export function answerLine(e: Pick<ClientEvent, 'type' | 'promisedDate'>, c: Customer, i: Invoice): string {
  const amount = moneyShort(i.amountRemainingCents, i.currency)
  const who = whoIs(c)
  switch (e.type) {
    case 'promise':
      return `${c.name} promised ${amount} by ${fullDay(e.promisedDate!)}.`
    case 'paperwork':
      return `${who} needs paperwork for invoice ${labelOf(i)}.`
    case 'problem':
      return `${who} says there’s a problem with invoice ${labelOf(i)}.`
    case 'reply':
      return `${who} replied. Paused until you decide.`
    case 'stop':
      return `${who} asked us to stop writing to them.`
  }
}

export function answerDetail(e: Pick<ClientEvent, 'type' | 'promisedDate'>, c: Customer, i: Invoice): string {
  const amount = moneyShort(i.amountRemainingCents, i.currency)
  switch (e.type) {
    case 'promise':
      return `If it hasn’t arrived by ${weekdayName(promiseCheckDay(e.promisedDate!))}, we’ll draft the next message for you.`
    case 'paperwork':
      return `They asked for a PO or other paperwork. We’ve paused the ${amount} until you’ve dealt with it.`
    case 'problem':
      return `We’ve paused the ${amount} until you’ve dealt with it.`
    case 'reply':
      return `It’s about invoice ${labelOf(i)}, ${amount}. The reply is in your own inbox.`
    case 'stop':
      return `Nothing more goes to that address. You can still write to ${whoIs(c)} yourself.`
  }
}

const SUBJECTS: Record<ClientEvent['type'], (who: string, name: string, i: Invoice) => string> = {
  promise: (_, name, i) => `${name} promised ${moneyShort(i.amountRemainingCents, i.currency)}`,
  paperwork: (who, _, i) => `${who} needs paperwork for invoice ${labelOf(i)}`,
  problem: (who, _, i) => `${who} says there’s a problem with invoice ${labelOf(i)}`,
  reply: (who, _, i) => `${who} replied about invoice ${labelOf(i)}`,
  stop: (who) => `${who} asked us to stop writing`,
}

export async function tellOwnerAnswer(w: Workspace, c: Customer, i: Invoice, e: ClientEvent, reply?: { text: string; from: string; files: string[] }) {
  const files = reply?.files.length ? `The reply had ${reply.files.length === 1 ? 'an attachment' : 'attachments'}: ${reply.files.join(', ')}.` : null
  await mailOwner(
    w,
    `answer/${e.id}`,
    {
      subject: `${e.isTest ? '[Test] ' : ''}${SUBJECTS[e.type](whoIs(c), c.name, i)}`,
      text: [answerLine(e, c, i), reply ? ['Here is what they wrote. Reply to this email and it goes to them.', files].filter(Boolean).join('\n\n') : answerDetail(e, c, i)].join('\n\n'),
      ...(reply ? { quote: reply.text.slice(0, 5000) || '(No text)', replyTo: reply.from } : e.note ? { quote: e.note } : {}),
      button: { label: 'Decide what happens next', url: `${appUrl()}/inbox` },
    },
    e.type === 'reply' ? w.replyToEmail : w.ownerEmail,
  )
}

export async function mailMonday(w: Workspace, key: string, count: number, top: { client: string; detail: string }[]) {
  return mailOwner(w, key, {
    subject: `${plural(count, 'invoice')} ${count === 1 ? 'needs' : 'need'} a nudge this week`,
    text: `The drafts are written and waiting for you.${count > top.length ? ` These are the most pressing.` : ''}`,
    list: top.map((t) => ({ title: t.client, detail: t.detail })),
    button: { label: 'Open your inbox', url: `${appUrl()}/inbox` },
    after: w.testMode ? 'Test Mode is on. Every message comes to you, not to your clients.' : 'Firm and final messages always wait for you.',
  })
}

export async function mailAutoList(w: Workspace, key: string, sent: { client: string; detail: string }[]) {
  return mailOwner(w, key, {
    subject: `${plural(sent.length, 'nudge', 'nudges')} went out on ${sent.length === 1 ? 'its' : 'their'} own today`,
    text: 'These went to clients you let the Dial handle.',
    list: sent.map((s) => ({ title: s.client, detail: s.detail })),
    button: { label: 'See your clients', url: `${appUrl()}/clients` },
    after: 'Turn a client’s Dial to VIP and every message waits for you again.',
  })
}

export async function mailTrial(w: Workspace, key: string, trial: { left: number; ends: Day }, cameIn: { cents: number; currency: string }) {
  const good = cameIn.cents > 0 ? `\n\nSo far, ${money(cameIn.cents, cameIn.currency)} has come in after a message.` : ''
  return trial.left > 0
    ? mailOwner(w, key, { subject: `Your Folyu trial ends in ${plural(trial.left, 'day')}`, text: `Your trial ends on ${fullDay(trial.ends)}. After that nothing goes out until you choose a plan. Your data stays, and you can always export it.${good}`, button: { label: 'Choose a plan', url: `${appUrl()}/billing` } })
    : mailOwner(w, key, { subject: 'Your Folyu trial has ended', text: `Nothing goes out to your clients until you choose a plan. Your data is still here, and you can export it at any time.${good}`, button: { label: 'Choose a plan', url: `${appUrl()}/billing` } })
}

export async function mailPaymentFailed(w: Workspace, key: string) {
  return mailOwner(w, key, {
    subject: 'Your payment to Folyu didn’t go through',
    text: 'Your card was declined for your Folyu plan. We’ll try again over the next two weeks, and everything keeps working while we do.\n\nIf the card has changed, you can update it in a minute.',
    button: { label: 'Update your card', url: `${appUrl()}/billing` },
  })
}

/** What came in since the last sync, in one email however many invoices it was. */
export async function tellOwnerPaid(w: Workspace, at: Date) {
  const db = system()
  const { payment, invoice, attribution, customer } = schema
  const rows = await db
    .select({ id: attribution.paymentId, amountCents: attribution.amountCents, currency: attribution.currency, paidAt: attribution.paidAt, sentAt: attribution.sentAt, messagesBefore: attribution.messagesBefore, total: invoice.amountTotalCents, client: customer.name })
    .from(attribution)
    .innerJoin(payment, eq(payment.id, attribution.paymentId))
    .innerJoin(invoice, eq(invoice.id, attribution.invoiceId))
    .innerJoin(customer, eq(customer.id, attribution.customerId))
    // Only what came in while we were watching. The year of history from the first sync isn't news.
    .where(and(eq(attribution.workspaceId, w.id), gte(attribution.paidAt, sql`${invoice.createdAt}`), gte(payment.createdAt, minutesAfter(at, -3 * 24 * 60)), sql`not exists (select 1 from ${ownerEmail} o where o.workspace_id = ${w.id} and o.key = 'paid/' || ${attribution.paymentId})`))
    .orderBy(attribution.paidAt)
    .limit(50)
  if (!rows.length) return
  const lines = rows.map((r) => ({ title: r.client, detail: paidLine({ client: r.client, amount: moneyShort(r.amountCents, r.currency), messagesBefore: r.messagesBefore, daysAfter: r.sentAt ? daysBetween(dayIn(r.sentAt, w.timezone), dayIn(r.paidAt, w.timezone)) : null, part: r.amountCents < r.total }) }))
  // One row per payment, so the next run knows. The email's own key is the first one.
  const claimed = await db.insert(ownerEmail).values(rows.map((r) => ({ workspaceId: w.id, key: `paid/${r.id}` }))).onConflictDoNothing().returning()
  if (claimed.length !== rows.length) return
  const one = lines.length === 1 ? lines[0]! : null
  const sent = await mailOwner(w, `paid-mail/${rows[0]!.id}`, {
    subject: one ? `${one.title} paid ${moneyShort(rows[0]!.amountCents, rows[0]!.currency)}` : `${plural(lines.length, 'payment')} came in`,
    text: one ? one.detail : 'Here is what your clients paid.',
    ...(one ? {} : { list: lines }),
    button: { label: 'See what came in', url: `${appUrl()}/results` },
  })
  if (!sent) await db.delete(ownerEmail).where(and(eq(ownerEmail.workspaceId, w.id), inArray(ownerEmail.key, rows.map((r) => `paid/${r.id}`))))
}
