import { and, desc, eq, gte, isNotNull, sql } from 'drizzle-orm'
import { DateTime } from 'luxon'
import { schema, system } from '../db'
import type { Subscription, Workspace } from '../db/schema'
import { addDays, dayIn, instantAt, weekday, type Day } from '@folyu/shared/dates'
import { moneyShort } from '@folyu/shared/money'
import { inboxScore } from '../domain/score'
import { daysLate } from '../domain/sequence'
import { TONE_NAMES } from '@folyu/shared/types'
import { now } from '../lib/clock'
import { features } from '../lib/env'
import { log } from '../lib/log'
import { labelOf, whoIs } from '../use-cases/cases'
import { mailAutoList, mailMonday, mailTrial } from '../use-cases/owner-mail'
import { daysLeft, planOpen } from '../use-cases/plan'
import { lateText } from '../use-cases/view'

/** Every 15 minutes: the emails that belong to a time of day. `owner_email` makes each one go once. */
const { workspace, subscription, stripeConnection, touch, invoice, customer, attribution } = schema

export async function summaries(): Promise<void> {
  const db = system()
  const at = now()
  const rows = await db.select({ w: workspace, s: subscription }).from(workspace).innerJoin(subscription, eq(subscription.workspaceId, workspace.id)).innerJoin(stripeConnection, eq(stripeConnection.workspaceId, workspace.id))
  for (const { w, s } of rows) {
    try {
      if (planOpen(w, s, at)) {
        await monday(w, at)
        await wentOutToday(w, at)
      }
      await trial(w, s, at)
    } catch (error) {
      log.error('summaries.failed', error, { workspaceId: w.id })
    }
  }
}

const timeIn = (at: Date, w: Workspace) => DateTime.fromJSDate(at, { zone: w.timezone }).toFormat('HH:mm')

/** At the start of business hours on Monday: "7 invoices need a nudge this week". Nothing when the inbox is empty. */
async function monday(w: Workspace, at: Date) {
  const today = dayIn(at, w.timezone)
  // Only in the morning, so somebody who connects on Monday afternoon doesn't get a "this week" email at once
  if (weekday(today) !== 1 || timeIn(at, w) < w.businessHours.start || timeIn(at, w) >= '12:00') return
  const drafts = await system()
    .select({ i: invoice, c: customer, tone: touch.tone })
    .from(touch)
    .innerJoin(invoice, eq(invoice.id, touch.invoiceId))
    .innerJoin(customer, eq(customer.id, touch.customerId))
    .where(and(eq(touch.workspaceId, w.id), eq(touch.status, 'draft')))
  if (!drafts.length) return
  const late = (d: Day | null) => (d ? daysLate(d, today) : 0)
  const top = drafts
    .sort((a, b) => inboxScore({ amountRemainingCents: b.i.amountRemainingCents, daysLate: late(b.i.dueDate) }, b.c) - inboxScore({ amountRemainingCents: a.i.amountRemainingCents, daysLate: late(a.i.dueDate) }, a.c))
    .slice(0, 5)
  await mailMonday(w, `monday/${today}`, drafts.length, top.map(({ i, c, tone }) => ({ client: c.name, detail: `${moneyShort(i.amountRemainingCents, i.currency)} · ${lateText(late(i.dueDate)).toLowerCase()} · ${TONE_NAMES[tone]}` })))
}

/** At the end of business hours: one list of what the Dial sent that day. A day we missed is caught up the next morning. */
async function wentOutToday(w: Workspace, at: Date) {
  const today = dayIn(at, w.timezone)
  const days = [addDays(today, -1), ...(timeIn(at, w) >= w.businessHours.end ? [today] : [])]
  for (const day of days) {
    const sent = await system()
      .select({ t: touch, i: invoice, c: customer })
      .from(touch)
      .innerJoin(invoice, eq(invoice.id, touch.invoiceId))
      .innerJoin(customer, eq(customer.id, touch.customerId))
      .where(and(eq(touch.workspaceId, w.id), eq(touch.status, 'sent'), eq(touch.approvedBy, 'dial'), eq(touch.isTest, false), gte(touch.sentAt, instantAt(day, '00:00', w.timezone)), sql`${touch.sentAt} < ${instantAt(addDays(day, 1), '00:00', w.timezone).toISOString()}::timestamptz`))
      .orderBy(desc(touch.sentAt))
    if (sent.length) await mailAutoList(w, `auto/${day}`, sent.map(({ t, i, c }) => ({ client: c.name, detail: `${TONE_NAMES[t.tone]} message to ${whoIs(c)} about invoice ${labelOf(i)}, ${t.facts.amount}` })))
  }
}

/** Three days before the trial ends, and when it has. Only once our own billing is switched on. */
async function trial(w: Workspace, s: Subscription, at: Date) {
  if (!features().billing || w.planStatus !== 'trialing') return
  const left = daysLeft(s, at)
  if (left > 3 || s.trialEnd.getTime() < at.getTime() - 7 * 86_400_000) return
  const [came] = await system().select({ cents: sql<number>`coalesce(sum(${attribution.amountCents}), 0)::bigint`.mapWith(Number) }).from(attribution).where(and(eq(attribution.workspaceId, w.id), eq(attribution.currency, w.currency), isNotNull(attribution.touchId)))
  await mailTrial(w, left > 0 ? 'trial/ending' : 'trial/ended', { left, ends: dayIn(s.trialEnd, w.timezone) }, { cents: came?.cents ?? 0, currency: w.currency })
}

