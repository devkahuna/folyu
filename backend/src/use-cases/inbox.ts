import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, or, sql } from 'drizzle-orm'
import { schema, type Db } from '../db'
import type { Customer, Touch, Workspace } from '../db/schema'
import { autoSuggestion } from '../domain/client-figures'
import type { DayLine } from '../domain/day-line'
import { fullDay, instantAt, mondayOf, type Day } from '@folyu/shared/dates'
import { preview } from '../domain/draft'
import { money, moneyShort } from '@folyu/shared/money'
import { groupByClient, inboxScore } from '../domain/score'
import { daysLate } from '../domain/sequence'
import type { EventType, Tier, Tone } from '@folyu/shared/types'
import { minutesAfter, now } from '../lib/clock'
import { contactOf, judge, loadOpenCases, loadSequence, todayIn, whoIs, type Case } from './cases'
import { textOf } from './drafts'
import { answerDetail, answerLine } from './owner-mail'
import { monthSoFar, type MonthSoFar } from './results'
import { lastMessageText, lineFor, pastTouches, usualText, viewInvoice, whyStopped, type InvoiceView } from './view'
import { whenText } from './words'

const { touch, clientEvent, invoice, customer } = schema

export type Card = {
  id: string
  version: number
  invoice: InvoiceView
  client: { id: string; name: string; contact: string | null; email: string | null; cc: string[]; tier: Tier }
  usually: string | null
  lastMessage: string | null
  tone: Tone
  step: number
  subject: string
  text: string[]
  edited: boolean
  changed: string | null
  why: string
  line: DayLine | null
}
export type Group = { customerId: string; name: string; suggestion: string | null; cards: Card[] }
export type OnItsWay = { id: string; client: string; tone: Tone; invoice: string; amount: string; going: string; by: 'owner' | 'dial'; leaving: boolean }
export type Answer = {
  id: string
  type: EventType
  line: string
  detail: string
  note: string | null
  isTest: boolean
  invoiceId: string
  customerId: string
  who: string
  /** Which steps the owner can carry on from, for a problem or a request for paperwork. */
  nextStep: number
  promisedDate: Day | null
}
export type Inbox = {
  today: Day
  todayText: string
  answers: Answer[]
  groups: Group[]
  onTheirWay: OnItsWay[]
  /** What became of messages that left the queue in the last few hours, so a page left open can say so. */
  gone: { id: string; text: string }[]
  left: number
  done: number
  friendly: number
  month: MonthSoFar
  otherCurrency: number
  openInvoices: number
  overdue: { count: number; amount: string }
}

export async function loadInbox(db: Db, w: Workspace): Promise<Inbox> {
  const at = now()
  const today = todayIn(w, at)
  const monday = instantAt(mondayOf(today), '00:00', w.timezone)

  const [cases, live, sequence, events, doneRows, month, closed] = await Promise.all([
    loadOpenCases(db, w.id),
    db.select().from(touch).where(and(eq(touch.workspaceId, w.id), inArray(touch.status, ['draft', 'queued', 'sending']))).orderBy(asc(touch.scheduledFor)),
    loadSequence(db, w.id),
    db
      .select({ e: clientEvent, i: invoice, c: customer })
      .from(clientEvent)
      .innerJoin(invoice, eq(invoice.id, clientEvent.invoiceId))
      .innerJoin(customer, eq(customer.id, invoice.customerId))
      .where(and(eq(clientEvent.workspaceId, w.id), isNull(clientEvent.handledAt)))
      .orderBy(desc(clientEvent.createdAt)),
    db
      .select({ n: sql<number>`count(distinct ${touch.invoiceId})::int` })
      .from(touch)
      .where(and(eq(touch.workspaceId, w.id), w.testMode ? undefined : eq(touch.isTest, false), or(and(eq(touch.approvedBy, 'owner'), gte(touch.approvedAt, monday), inArray(touch.status, ['queued', 'sending', 'sent'])), and(inArray(touch.status, ['skipped', 'snoozed']), gte(touch.closedAt, monday))))),
    monthSoFar(db, w, at),
    db
      .select({ id: touch.id, status: touch.status, isTest: touch.isTest, reason: touch.abortReason, c: customer })
      .from(touch)
      .innerJoin(customer, eq(customer.id, touch.customerId))
      .where(and(eq(touch.workspaceId, w.id), inArray(touch.status, ['sent', 'aborted']), isNotNull(touch.approvedAt), gte(touch.closedAt, minutesAfter(at, -360)))),
  ])

  const byInvoice = new Map(cases.map((c) => [c.invoice.id, c]))
  const drafts = live.flatMap((t) => (t.status === 'draft' && byInvoice.has(t.invoiceId) ? [{ t, found: byInvoice.get(t.invoiceId)! }] : []))
  const past = await pastTouches(db, w, drafts.map((d) => d.t.invoiceId))

  const ranked = drafts.map(({ t, found }) => ({
    id: t.id,
    customerId: found.customer.id,
    dueDate: found.invoice.dueDate,
    score: inboxScore({ amountRemainingCents: found.invoice.amountRemainingCents, daysLate: found.invoice.dueDate ? daysLate(found.invoice.dueDate, today) : 0 }, found.customer),
    card: viewCard(t, found, lineFor(found.invoice, found.customer, sequence, past.get(t.invoiceId) ?? [], w, today), past.get(t.invoiceId) ?? [], today, at),
    found,
  }))
  const groups = groupByClient(ranked).map(({ customerId, items }): Group => {
    const c = items[0]!.found.customer
    return { customerId, name: c.name, suggestion: suggestionFor(c), cards: items.map((i) => i.card) }
  })
  const late = cases.filter((c) => c.invoice.currency === w.currency && c.invoice.dueDate !== null && c.invoice.dueDate < today)

  return {
    today,
    todayText: fullDay(today),
    groups,
    answers: events.map(({ e, i, c }) => ({
      id: e.id,
      type: e.type,
      line: answerLine(e, c, i),
      detail: answerDetail(e, c, i),
      note: e.note,
      isTest: e.isTest,
      invoiceId: i.id,
      customerId: c.id,
      who: whoIs(c),
      nextStep: Math.min(5, Math.max(1, i.currentStep)),
      promisedDate: e.promisedDate,
    })),
    onTheirWay: live.flatMap((t) => {
      const found = t.status === 'draft' ? undefined : byInvoice.get(t.invoiceId)
      return found ? [viewOnItsWay(t, found, at)] : []
    }),
    gone: closed.map((t) => ({ id: t.id, text: t.status === 'sent' ? `Sent to ${t.isTest ? 'you, as a test' : whoIs(t.c)}.` : `It didn’t go, ${whyStopped(t.reason)}.` })),
    left: drafts.length,
    done: doneRows[0]?.n ?? 0,
    friendly: drafts.filter(({ t, found }) => t.tone === 'friendly' && found.customer.tier !== 'vip' && found.invoice.amountRemainingCents <= w.amountLimitCents && found.customer.email).length,
    month,
    otherCurrency: cases.filter((c) => c.invoice.currency !== w.currency).length,
    openInvoices: cases.length,
    overdue: { count: late.length, amount: money(late.reduce((sum, c) => sum + c.invoice.amountRemainingCents, 0), w.currency) },
  }
}

function viewCard(t: Touch, found: Case, line: DayLine | null, past: Touch[], today: Day, at: Date): Card {
  const { customer: c, invoice: i, workspace: w } = found
  const text = textOf(t)
  return {
    id: t.id,
    version: t.version,
    invoice: viewInvoice(i, today),
    client: { id: c.id, name: c.name, contact: contactOf(c), email: c.email, cc: c.ccEmails, tier: c.tier },
    usually: usualText(c),
    lastMessage: lastMessageText(past, w),
    tone: t.tone,
    step: t.step,
    subject: text.subject,
    text: preview(text.body),
    edited: t.editedBody !== null || t.editedSubject !== null,
    changed: t.changed,
    why: judge(found, t, at).reasons[0]!.text,
    line,
  }
}

export const viewOnItsWay = (t: Touch, { customer: c, invoice: i, workspace: w }: Case, at: Date): OnItsWay => ({
  id: t.id,
  client: c.name,
  tone: t.tone,
  invoice: viewInvoice(i, todayIn(w, at)).label,
  amount: moneyShort(i.amountRemainingCents, i.currency),
  going: t.status === 'sending' ? `Going to ${t.isTest ? 'you' : whoIs(c)} now.` : whenText({ who: whoIs(c), at: t.scheduledFor!, now: at, timezone: w.timezone, test: t.isTest }),
  by: t.approvedBy!,
  leaving: t.status === 'sending',
})

/** "Move them to Auto?" If the owner said not now, we wait for two more good payments. */
export const suggestionFor = (c: Customer): string | null => (c.autoDeclinedAt !== null && c.goodPayments < c.autoDeclinedAt + 2 ? null : autoSuggestion(c))
