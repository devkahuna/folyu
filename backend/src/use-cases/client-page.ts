import { and, desc, eq, inArray, sql } from 'drizzle-orm'
import { schema, system } from '../db'
import type { ClientEvent, Customer, Invoice, Workspace } from '../db/schema'
import { pageColors } from '@folyu/shared/color'
import { nextBusinessDay } from '../domain/business-time'
import { addDays, fullDay, longDay, weekday, type Day } from '@folyu/shared/dates'
import { money, moneyShort } from '@folyu/shared/money'
import { projectOf } from '../domain/project'
import { now } from '../lib/clock'
import { readPageToken, readStopToken } from '../lib/links'
import { log } from '../lib/log'
import { openSource, StripeSourceError } from '../integrations/owner-stripe'
import { saveInvoices, settleClosed } from './apply'
import { PROMISE_MAX_DAYS } from './answers'
import { labelOf, todayIn } from './cases'
import { measure } from './record'

/** What a client sees (PRD §5.4 and P07): the agency's name, its look, and this one invoice. Nothing else about the owner. */
const { invoice, workspace, customer, touch, clientEvent, stripeConnection, workspaceLogo } = schema

type Found = { w: Workspace; c: Customer; i: Invoice; isTest: boolean }

async function find(pageId: string | null): Promise<Found | null> {
  if (!pageId) return null
  const db = system()
  const [row] = await db.select({ i: invoice, w: workspace, c: customer }).from(invoice).innerJoin(workspace, eq(workspace.id, invoice.workspaceId)).innerJoin(customer, eq(customer.id, invoice.customerId)).where(eq(invoice.pageId, pageId))
  if (!row) return null
  // A page is a test only if this client never had a real message about it
  const [real] = row.w.testMode ? await db.select({ id: touch.id }).from(touch).where(and(eq(touch.invoiceId, row.i.id), eq(touch.status, 'sent'), eq(touch.isTest, false))).limit(1) : []
  return { ...row, isTest: row.w.testMode && !real }
}
export const findPage = (token: string) => find(readPageToken(token))

export type ClientPage = {
  company: string
  hasLogo: boolean
  colors: ReturnType<typeof pageColors>
  invoice: string
  project: string | null
  amount: string
  paidSoFar: string | null
  due: string | null
  state: 'open' | 'paid' | 'closed' | 'processing'
  /** What they told us last, and what happens now. */
  said: { type: 'promise' | 'paperwork' | 'problem'; text: string; at: string } | null
  suggestions: { day: Day; label: string }[]
  firstDay: Day
  lastDay: Day
  isTest: boolean
}

export function viewClientPage({ w, i, isTest }: Found, last: ClientEvent | null): ClientPage {
  const today = todayIn(w, now())
  const name = w.companyName || 'your supplier'
  const saying = { promise: `You told us you’ll pay by ${last?.promisedDate ? fullDay(last.promisedDate) : ''}. Thank you, ${name} won’t write about this invoice before then.`, paperwork: `${name} has your request for paperwork and will send it to you.`, problem: `${name} has your message and will get back to you. Nothing more goes out about this invoice until they have.` }
  return {
    company: name,
    hasLogo: w.logoVersion !== null,
    colors: pageColors(w.brandColor),
    invoice: labelOf(i),
    project: projectOf(i.lineItems),
    amount: money(i.status === 'open' ? i.amountRemainingCents : i.amountTotalCents, i.currency),
    paidSoFar: i.status === 'open' && i.amountPaidCents > 0 ? moneyShort(i.amountPaidCents, i.currency) : null,
    due: i.dueDate ? longDay(i.dueDate, today) : null,
    state: i.status === 'paid' ? 'paid' : i.status !== 'open' ? 'closed' : i.paymentProcessing ? 'processing' : 'open',
    said: last && last.type !== 'reply' && last.type !== 'stop' ? { type: last.type, text: saying[last.type], at: last.createdAt.toISOString() } : null,
    suggestions: suggestDays(today),
    firstDay: today,
    lastDay: addDays(today, PROMISE_MAX_DAYS),
    isTest,
  }
}

/** Three days people really pay on: this Friday, the one after, and the end of the month. */
export function suggestDays(today: Day): { day: Day; label: string }[] {
  const friday = addDays(today, (5 - weekday(today) + 7) % 7 || 7)
  const [year, month] = today.split('-').map(Number) as [number, number]
  const monthEnd = addDays(month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, '0')}-01`, -1)
  let last = monthEnd
  while (nextBusinessDay(last) !== last) last = addDays(last, -1)
  const days = [...new Set([friday, addDays(friday, 7), last].filter((d) => d > today && nextBusinessDay(d) === d))].sort()
  return days.map((day) => ({ day, label: fullDay(day) }))
}

export async function loadClientPage(token: string): Promise<{ found: Found; page: ClientPage } | null> {
  const found = await findPage(token)
  if (!found) return null
  const [last] = found.i.pauseReason
    ? await system().select().from(clientEvent).where(and(eq(clientEvent.invoiceId, found.i.id), inArray(clientEvent.type, ['promise', 'paperwork', 'problem']), sql`${clientEvent.source} <> 'owner'`, eq(clientEvent.type, found.i.pauseReason))).orderBy(desc(clientEvent.createdAt)).limit(1)
    : []
  return { found, page: viewClientPage(found, last ?? null) }
}

export const noteOpened = (found: Found) => measure(system(), found.w.id, 'page_opened', { test: found.isTest })

export async function pageLogo(token: string): Promise<{ mime: string; bytes: Buffer } | null> {
  const found = await findPage(token)
  if (!found) return null
  const [logo] = await system().select().from(workspaceLogo).where(eq(workspaceLogo.workspaceId, found.w.id))
  return logo ?? null
}

/**
 * Where to pay, asked of Stripe at the moment the client presses Pay, because its links run out 30 days after the due date.
 * If Stripe can't be reached we use the last one we have.
 */
export async function payUrl(token: string): Promise<{ to: 'stripe'; url: string } | { to: 'page' } | null> {
  const found = await findPage(token)
  if (!found) return null
  const { w, i, isTest } = found
  const db = system()
  if (i.status !== 'open') return { to: 'page' }
  await measure(db, w.id, 'pay_pressed', { test: isTest })
  let url = i.hostedInvoiceUrl
  const [connection] = await db.select().from(stripeConnection).where(eq(stripeConnection.workspaceId, w.id))
  if (connection?.status === 'active') {
    try {
      const at = now()
      const fresh = await openSource(connection.encryptedKey, w.id).getInvoice(i.stripeInvoiceId)
      const rows = await saveInvoices(db, w, [fresh], at, { firstSync: false })
      await settleClosed(db, w, rows.filter((r) => r.status !== 'open'), at)
      if (fresh.status !== 'open') return { to: 'page' }
      url = fresh.hostedInvoiceUrl ?? url
    } catch (error) {
      if (!(error instanceof StripeSourceError)) throw error
      log.warn('pay.last_known_link', { workspaceId: w.id, kind: error.kind })
    }
  }
  return url && /^https?:\/\//.test(url) ? { to: 'stripe', url } : { to: 'page' }
}

// ─── The stop page ───────────────────────────────────────────────────────────

export type StopPage = { company: string; colors: ReturnType<typeof pageColors>; hasLogo: boolean; addresses: { email: string; stopped: boolean }[]; isTest: boolean }

/** Opening it changes nothing. It lists the addresses this thread went to, and one button stops one of them. */
export async function loadStopPage(token: string): Promise<{ found: Found; page: StopPage } | null> {
  const read = readStopToken(token)
  const found = read && (await find(read.pageId))
  if (!read || !found) return null
  const { w, i, c } = found
  const db = system()
  const sent = await db.select({ to: touch.recipients, cc: touch.cc }).from(touch).where(and(eq(touch.invoiceId, i.id), eq(touch.status, 'sent'), eq(touch.isTest, read.isTest)))
  // A test, or a link opened before the first send was saved: the client's address as it is now
  const all = sent.length ? sent.flatMap((s) => [...s.to, ...s.cc]) : [...(c.email ? [c.email] : []), ...c.ccEmails]
  const addresses = [...new Set(all.map((a) => a.toLowerCase()))]
  const stopped = addresses.length ? new Set((await db.select({ email: schema.suppression.email }).from(schema.suppression).where(and(eq(schema.suppression.workspaceId, w.id), inArray(schema.suppression.email, addresses)))).map((s) => s.email)) : new Set<string>()
  return { found: { ...found, isTest: read.isTest }, page: { company: w.companyName || 'your supplier', colors: pageColors(w.brandColor), hasLogo: w.logoVersion !== null, addresses: addresses.map((email) => ({ email, stopped: stopped.has(email) })), isTest: read.isTest } }
}
