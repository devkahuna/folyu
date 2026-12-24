import { and, asc, eq, inArray, sql } from 'drizzle-orm'
import { schema, type Db } from '../db'
import type { Customer, Invoice, Touch, Workspace } from '../db/schema'
import { nextOpen, payByDay } from '../domain/business-time'
import { firstName } from '../domain/contact'
import { dayIn, fullDay, instantAt, longDay, type Day } from '@folyu/shared/dates'
import type { DraftInput } from '../domain/draft'
import { evaluateTouch, type Verdict } from '../domain/evaluate-touch'
import type { Facts } from '../domain/facts'
import { moneyShort } from '@folyu/shared/money'
import { invoiceLabel, projectOf } from '../domain/project'
import { daysLate, type InvoicePosition } from '../domain/sequence'
import { alwaysWaits, type BlockReason, type MessageKind, type SequenceStep, type Tone } from '@folyu/shared/types'
import { minutesAfter } from '../lib/clock'

/** Everything the rules need to know about one invoice, read together. */
export type Case = { workspace: Workspace; customer: Customer; invoice: Invoice; blocked: BlockReason | null }

const { workspace, customer, invoice, touch, suppression, sequenceStep, toneProfile, clientEvent } = schema

const caseQuery = (db: Db) =>
  db
    .select({ workspace, customer, invoice, blocked: suppression.reason })
    .from(invoice)
    .innerJoin(workspace, eq(workspace.id, invoice.workspaceId))
    .innerJoin(customer, eq(customer.id, invoice.customerId))
    .leftJoin(suppression, and(eq(suppression.workspaceId, invoice.workspaceId), eq(suppression.email, sql`lower(${customer.email})`)))

export async function loadCase(db: Db, workspaceId: string, invoiceId: string): Promise<Case | null> {
  const [row] = await caseQuery(db).where(and(eq(invoice.workspaceId, workspaceId), eq(invoice.id, invoiceId)))
  return row ?? null
}
export const loadOpenCases = (db: Db, workspaceId: string): Promise<Case[]> => caseQuery(db).where(and(eq(invoice.workspaceId, workspaceId), eq(invoice.status, 'open'))).orderBy(asc(invoice.dueDate), asc(invoice.id))

export const LIVE = ['draft', 'queued', 'sending', 'snoozed'] as const
export const liveTouches = (db: Db, workspaceId: string) => db.select().from(touch).where(and(eq(touch.workspaceId, workspaceId), inArray(touch.status, [...LIVE])))

export async function loadSequence(db: Db, workspaceId: string): Promise<SequenceStep[]> {
  return db.select({ step: sequenceStep.step, offsetDays: sequenceStep.offsetDays, tone: sequenceStep.tone }).from(sequenceStep).where(eq(sequenceStep.workspaceId, workspaceId)).orderBy(asc(sequenceStep.step))
}

export const positionOf = (i: Invoice): InvoicePosition => ({ status: i.status, dueDate: i.dueDate, lateAtConnect: i.lateAtConnect, currentStep: i.currentStep, lastOverdueOn: i.lastOverdueOn, lastTone: i.lastTone, missedPromise: i.missedPromise })

export const todayIn = (w: Pick<Workspace, 'timezone'>, at: Date): Day => dayIn(at, w.timezone)
export const isSnoozed = (i: Pick<Invoice, 'snoozedUntil'>, today: Day) => i.snoozedUntil !== null && i.snoozedUntil > today
export const calendarOf = (w: Workspace) => ({ timezone: w.timezone, businessHours: w.businessHours })

export function judge({ workspace: w, customer: c, invoice: i, blocked }: Case, message: { tone: Tone; kind: MessageKind; held: boolean }, at: Date): Verdict {
  const today = todayIn(w, at)
  return evaluateTouch({
    invoice: {
      status: i.status,
      amountRemainingCents: i.amountRemainingCents,
      paymentProcessing: i.paymentProcessing,
      snoozed: isSnoozed(i, today),
      pauseReason: i.pauseReason,
      lateAtConnect: i.lateAtConnect,
      hasHistory: i.lastSentAt !== null,
      daysLate: i.dueDate ? daysLate(i.dueDate, today) : 0,
    },
    customer: { muted: c.muted, blocked, tier: c.tier, friendlyApprovals: c.friendlyApprovals },
    touch: message,
    workspace: { amountLimitCents: w.amountLimitCents },
  })
}

/**
 * When a message approved now would go out. In Test Mode it only waits out the undo window,
 * because it goes to the owner and not to a client.
 */
export function sendTime(w: Workspace, earliest: Day, at: Date): Date {
  const undone = minutesAfter(at, w.undoMinutes)
  if (w.testMode) return undone
  const opens = instantAt(earliest, w.businessHours.start, w.timezone)
  return nextOpen(opens > undone ? opens : undone, calendarOf(w))
}

/** The facts as they will be on the day it goes. */
export function factsOn({ invoice: i }: Case, tone: Tone, day: Day): Facts {
  return { amount: moneyShort(i.amountRemainingCents, i.currency), daysLate: i.dueDate ? daysLate(i.dueDate, day) : 0, payBy: alwaysWaits(tone) ? fullDay(payByDay(day)) : null }
}

export const contactOf = (c: Customer) => firstName(c.contactName)
/** "Dana", or "Acme" when we don't know a person. */
export const whoIs = (c: Customer) => contactOf(c) ?? c.name
export const labelOf = (i: Pick<Invoice, 'number' | 'stripeInvoiceId'>) => invoiceLabel(i.number) ?? `ending ${i.stripeInvoiceId.slice(-6)}`

/** Messages about an invoice that went out. In Test Mode the test ones count, so the owner sees how it would go. */
export async function sentMessages(db: Db, w: Workspace, invoiceId: string): Promise<Touch[]> {
  return db.select().from(touch).where(and(eq(touch.invoiceId, invoiceId), eq(touch.status, 'sent'), ...(w.testMode ? [] : [eq(touch.isTest, false)]))).orderBy(asc(touch.sentAt))
}

export async function draftInput(db: Db, found: Case, message: { step: number; tone: Tone; kind: MessageKind }, day: Day): Promise<DraftInput> {
  const { workspace: w, customer: c, invoice: i } = found
  const [profile] = await db.select().from(toneProfile).where(eq(toneProfile.workspaceId, w.id))
  const history = await sentMessages(db, w, i.id)
  return {
    company: w.companyName,
    signoff: signoffOf(w, profile?.signoffName),
    contact: contactOf(c),
    client: c.name,
    invoice: labelOf(i),
    project: projectOf(i.lineItems),
    facts: factsOn(found, message.tone, day),
    paidSoFar: i.amountPaidCents > 0 ? moneyShort(i.amountPaidCents, i.currency) : null,
    dueDate: i.dueDate ? longDay(i.dueDate, day) : '',
    // One by one: a whole message row would bring its old facts along
    step: message.step,
    tone: message.tone,
    kind: message.kind,
    promised: message.kind === 'after_promise' && i.missedPromise ? fullDay(i.missedPromise) : null,
    history: history.map((t) => ({ on: longDay(dayIn(t.sentAt!, w.timezone), day), tone: t.tone })),
    usualPayDay: c.paidCount >= 3 ? c.usualPayDay : null,
    canPauseWork: w.canPauseWork,
    lateFeePolicy: w.lateFeePolicy,
    examples: profile?.examples ?? [],
    edits: profile?.editPairs ?? [],
    today: day,
  }
}

export const signoffOf = (w: Pick<Workspace, 'ownerName' | 'companyName'>, saved: string | undefined) => saved?.trim() || firstName(w.ownerName) || w.companyName

export const openEventsOf = (db: Db, invoiceId: string) => db.select().from(clientEvent).where(and(eq(clientEvent.invoiceId, invoiceId), sql`${clientEvent.handledAt} is null`))
