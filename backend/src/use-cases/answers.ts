import { and, eq, inArray, isNull, or, sql } from 'drizzle-orm'
import { schema, system, type Db } from '../db'
import type { ClientEvent, EventSource, Invoice } from '../db/schema'
import { promiseCheckDay } from '../domain/business-time'
import { addDays, fullDay, isDay, weekdayName, type Day } from '@folyu/shared/dates'
import { nextMessage } from '../domain/sequence'
import { LAST_STEP, TONE_NAMES, type EventType, type PauseReason } from '@folyu/shared/types'
import { now } from '../lib/clock'
import type { Attachment } from '../integrations/email/send'
import { loadCase, loadSequence, positionOf, todayIn } from './cases'
import { cancelLive, type Problem } from './drafts'
import { tellOwnerAnswer } from './owner-mail'
import { audit, measure, type Act } from './record'

const { clientEvent, invoice, customer, suppression, touch } = schema

const ACTS: Record<EventType, Act> = { promise: 'client_promised', paperwork: 'client_wants_paperwork', problem: 'client_has_problem', reply: 'client_replied', stop: 'client_stopped' }
export const PROMISE_MAX_DAYS = 90

/** A client answered. The chase pauses, anything waiting is cancelled, and the owner hears about it. */
export async function recordAnswer(input: {
  workspaceId: string
  invoiceId: string
  type: Exclude<EventType, 'stop'>
  source: EventSource
  note?: string | null
  promisedDate?: Day | null
  externalId?: string
  /** Set when the owner wasn't among a reply's recipients, so we pass it on. It isn't saved. */
  reply?: { text: string; from: string; attachments: Attachment[] }
}): Promise<{ ok: true; event: ClientEvent } | (Problem & { wrong?: 'day' })> {
  const at = now()
  const db = system()
  const found = await loadCase(db, input.workspaceId, input.invoiceId)
  if (!found) return { ok: false, problem: 'We can’t find that invoice.' }
  const { workspace: w, customer: c, invoice: i } = found
  if (i.status !== 'open') return { ok: false, problem: 'This invoice is already closed.' }
  if (input.type === 'promise') {
    const today = todayIn(w, at)
    if (!isDay(input.promisedDate) || input.promisedDate < today || input.promisedDate > addDays(today, PROMISE_MAX_DAYS)) return { ok: false, wrong: 'day', problem: `Pick a day in the next ${PROMISE_MAX_DAYS} days.` }
  }

  // In Test Mode the owner is trying things out, unless this client already had a real message from us
  const [real] = w.testMode ? await db.select({ id: touch.id }).from(touch).where(and(eq(touch.invoiceId, i.id), eq(touch.status, 'sent'), eq(touch.isTest, false))).limit(1) : []
  const isTest = w.testMode && !real

  const event = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(clientEvent)
      .values({ workspaceId: w.id, invoiceId: i.id, type: input.type, note: input.note?.trim().slice(0, 2000) || null, promisedDate: input.type === 'promise' ? input.promisedDate : null, source: input.source, isTest, externalId: input.externalId })
      .onConflictDoNothing()
      .returning()
    if (!row) return null
    // A newer answer replaces an older one of the client's that nobody has dealt with
    await tx.update(clientEvent).set({ handledAt: at, outcome: 'replaced' }).where(and(eq(clientEvent.invoiceId, i.id), isNull(clientEvent.handledAt), eq(clientEvent.type, input.type), sql`${clientEvent.id} <> ${row.id}`))
    const pause = pauseFor(i, input.type, input.promisedDate ?? null)
    if (pause) await tx.update(invoice).set(pause).where(eq(invoice.id, i.id))
    await cancelLive(tx, w.id, [i.id], `paused_${input.type}`, at)
    await audit(tx, { workspaceId: w.id, actor: 'client', action: ACTS[input.type], entity: 'invoice', entityId: i.id, details: { source: input.source, test: isTest, ...(input.promisedDate ? { promisedDate: input.promisedDate } : {}) } })
    await measure(tx, w.id, input.type === 'reply' ? 'reply' : 'page_answer', { type: input.type, source: input.source, test: isTest })
    return row
  })
  if (!event) return { ok: false, problem: 'We already have this one.' }
  await tellOwnerAnswer(w, c, i, event, input.reply)
  return { ok: true, event }
}

/** A problem outweighs a promise: only the owner can lift it. A reply never overwrites either. Null when nothing changes. */
function pauseFor(i: Invoice, type: PauseReason, promisedDate: Day | null): Partial<Invoice> | null {
  if (type === 'reply' && i.pauseReason) return null
  if (type === 'promise' && i.pauseReason === 'problem') return null
  return { pauseReason: type, promiseDate: type === 'promise' ? promisedDate : null, missedPromise: null, snoozedUntil: null }
}

/** "Stop reminders to this address." Nothing more goes there, and the owner is told. */
export async function stopAddress(workspaceId: string, invoiceId: string, email: string, isTest: boolean): Promise<void> {
  if (isTest) return
  const at = now()
  const db = system()
  const address = email.toLowerCase()
  const found = await loadCase(db, workspaceId, invoiceId)
  if (!found) return
  const [added] = await db.insert(suppression).values({ workspaceId, email: address, reason: 'client_asked' }).onConflictDoUpdate({ target: [suppression.workspaceId, suppression.email], set: { reason: 'client_asked' } }).returning()
  if (!added) return
  const [event] = await db.insert(clientEvent).values({ workspaceId, invoiceId, type: 'stop', source: 'page', externalId: `stop-${address}` }).onConflictDoNothing().returning()
  if (!event) return
  await cancelForAddress(db, workspaceId, address, at)
  await audit(db, { workspaceId, actor: 'client', action: 'client_stopped', entity: 'invoice', entityId: invoiceId })
  await measure(db, workspaceId, 'stop')
  await tellOwnerAnswer(found.workspace, found.customer, found.invoice, event)
}

/** Cancels what's waiting for every client whose main address is this one. */
export async function cancelForAddress(db: Db, workspaceId: string, address: string, at: Date) {
  const waiting = await db
    .select({ invoiceId: touch.invoiceId })
    .from(touch)
    .innerJoin(customer, eq(customer.id, touch.customerId))
    .where(and(eq(touch.workspaceId, workspaceId), sql`lower(${customer.email}) = ${address}`, inArray(touch.status, ['draft', 'queued', 'snoozed'])))
  await cancelLive(db, workspaceId, waiting.map((r) => r.invoiceId), 'blocked', at)
}

// ─── What the owner decides about an answer ──────────────────────────────────

export type Decision =
  | { kind: 'looks_right' }
  | { kind: 'later'; date: Day }
  | { kind: 'carry_on' }
  | { kind: 'handled'; step: number }
  | { kind: 'promise'; date: Day }
  | { kind: 'seen' }

type Who = { userId: string; workspaceId: string }

export async function decideAnswer(db: Db, who: Who, eventId: string, decision: Decision): Promise<{ ok: true; text: string; invoiceId: string } | Problem> {
  const at = now()
  const [e] = await db.select().from(clientEvent).where(and(eq(clientEvent.id, eventId), eq(clientEvent.workspaceId, who.workspaceId)))
  if (!e) return { ok: false, problem: 'We can’t find that answer.' }
  if (e.handledAt) return { ok: false, problem: 'This one has been dealt with already.' }
  const found = await loadCase(db, who.workspaceId, e.invoiceId)
  if (!found) return { ok: false, problem: 'We can’t find that invoice.' }
  const { workspace: w, invoice: i } = found
  const today = todayIn(w, at)

  const close = async (outcome: string) => {
    // One decision settles every open answer about this invoice, so nothing stays paused by a forgotten card
    const ids = decision.kind === 'seen' || decision.kind === 'looks_right' ? [e.id] : (await db.select({ id: clientEvent.id }).from(clientEvent).where(and(eq(clientEvent.invoiceId, i.id), isNull(clientEvent.handledAt), or(eq(clientEvent.id, e.id), sql`${clientEvent.type} <> 'stop'`)))).map((r) => r.id)
    await db.update(clientEvent).set({ handledAt: at, handledBy: who.userId, outcome }).where(inArray(clientEvent.id, ids))
    await audit(db, { workspaceId: who.workspaceId, actor: 'owner', userId: who.userId, action: 'answer_handled', entity: 'invoice', entityId: i.id, details: { type: e.type, outcome } })
  }
  const lift = { pauseReason: null, promiseDate: null, missedPromise: null }

  switch (decision.kind) {
    case 'seen':
      await close('seen')
      return { ok: true, invoiceId: i.id, text: 'Noted.' }
    case 'looks_right':
      await close('looks_right')
      return { ok: true, invoiceId: i.id, text: `Paused until ${fullDay(i.promiseDate ?? e.promisedDate!)}.` }
    case 'later':
    case 'promise': {
      if (!isDay(decision.date) || decision.date < today || decision.date > addDays(today, PROMISE_MAX_DAYS)) return { ok: false, problem: `Pick a day in the next ${PROMISE_MAX_DAYS} days.` }
      await db.update(invoice).set({ ...lift, pauseReason: 'promise', promiseDate: decision.date }).where(eq(invoice.id, i.id))
      await close(decision.kind === 'later' ? 'later' : 'promise_set')
      return { ok: true, invoiceId: i.id, text: `Paused until ${fullDay(decision.date)}. If it hasn’t arrived by ${weekdayName(promiseCheckDay(decision.date))}, we’ll draft the next message.` }
    }
    case 'carry_on': {
      await db.update(invoice).set(lift).where(eq(invoice.id, i.id))
      await close(e.type === 'promise' ? 'chase_now' : 'carry_on')
      return { ok: true, invoiceId: i.id, text: await nextText(db, who.workspaceId, i.id, today) }
    }
    case 'handled': {
      // The owner was just in touch, so the next message keeps its distance as if one had gone today
      if (decision.step < 1 || decision.step > LAST_STEP + 1) return { ok: false, problem: 'Pick a step from the list.' }
      await db.update(invoice).set({ ...lift, currentStep: decision.step, lastOverdueOn: today }).where(eq(invoice.id, i.id))
      await close('handled')
      return { ok: true, invoiceId: i.id, text: await nextText(db, who.workspaceId, i.id, today) }
    }
  }
}

/** Puts an invoice at a step by hand: from the invoice page, or after the last message. */
export async function chooseStep(db: Db, who: Who, invoiceId: string, step: number): Promise<{ ok: true; text: string } | Problem> {
  const at = now()
  const found = await loadCase(db, who.workspaceId, invoiceId)
  if (!found || found.invoice.status !== 'open') return { ok: false, problem: 'This invoice is closed.' }
  if (!Number.isInteger(step) || step < 1 || step > LAST_STEP + 1) return { ok: false, problem: 'Pick a step from the list.' }
  await db.update(invoice).set({ currentStep: step, missedPromise: null, snoozedUntil: null, ...(found.invoice.pauseReason ? { pauseReason: null, promiseDate: null } : {}) }).where(eq(invoice.id, invoiceId))
  await db.update(clientEvent).set({ handledAt: at, handledBy: who.userId, outcome: 'handled' }).where(and(eq(clientEvent.invoiceId, invoiceId), isNull(clientEvent.handledAt), sql`${clientEvent.type} <> 'stop'`))
  await audit(db, { workspaceId: who.workspaceId, actor: 'owner', userId: who.userId, action: 'sequence_step_chosen', entity: 'invoice', entityId: invoiceId, details: { from: found.invoice.currentStep, to: step } })
  return { ok: true, text: await nextText(db, who.workspaceId, invoiceId, todayIn(found.workspace, at)) }
}

/** The owner knows when the money is coming, from a call for example. */
export async function setPromise(db: Db, who: Who, invoiceId: string, date: Day): Promise<{ ok: true; text: string } | Problem> {
  const at = now()
  const found = await loadCase(db, who.workspaceId, invoiceId)
  if (!found || found.invoice.status !== 'open') return { ok: false, problem: 'This invoice is closed.' }
  const today = todayIn(found.workspace, at)
  if (!isDay(date) || date < today || date > addDays(today, PROMISE_MAX_DAYS)) return { ok: false, problem: `Pick a day in the next ${PROMISE_MAX_DAYS} days.` }
  await db.insert(clientEvent).values({ workspaceId: who.workspaceId, invoiceId, type: 'promise', promisedDate: date, source: 'owner', isTest: found.workspace.testMode, handledAt: at, handledBy: who.userId, outcome: 'looks_right' })
  await db.update(invoice).set({ pauseReason: 'promise', promiseDate: date, missedPromise: null, snoozedUntil: null }).where(eq(invoice.id, invoiceId))
  await cancelLive(db, who.workspaceId, [invoiceId], 'paused_promise', at)
  return { ok: true, text: `Paused until ${fullDay(date)}. If it hasn’t arrived by ${weekdayName(promiseCheckDay(date))}, we’ll draft the next message.` }
}

async function nextText(db: Db, workspaceId: string, invoiceId: string, today: Day): Promise<string> {
  const found = await loadCase(db, workspaceId, invoiceId)
  const next = found && nextMessage(positionOf(found.invoice), found.customer, await loadSequence(db, workspaceId), today)
  if (!next) return 'Done. No more messages will be drafted for this invoice.'
  return next.date <= today ? `Back on. A ${TONE_NAMES[next.tone].toLowerCase()} message is ready for you.` : `Back on. The next message, a ${TONE_NAMES[next.tone].toLowerCase()} one, is due on ${fullDay(next.date)}.`
}
