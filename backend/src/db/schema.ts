import { sql } from 'drizzle-orm'
import { bigint, boolean, check, customType, date, index, integer, jsonb, pgSchema, primaryKey, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import type { Facts } from '../domain/facts'
import type { LineItem } from '../domain/project'
import type { BlockReason, EventType, InvoiceStatus, MessageKind, PauseReason, PlanStatus, Tier, Tone, TouchStatus } from '@folyu/shared/types'
import { now } from '../lib/clock'

/**
 * Everything lives in its own Postgres schema, which Supabase's public data API doesn't expose.
 * Grants, row-level security and the attribution view are in backend/migrations/0001_security.sql.
 */
export const app = pgSchema('app')

const bytes = customType<{ data: Buffer }>({ dataType: () => 'bytea' })
const id = () => uuid().primaryKey().defaultRandom()
const at = () => timestamp({ withTimezone: true, mode: 'date' })
const created = () => at().notNull().$defaultFn(now)
const cents = () => bigint({ mode: 'number' })
const workspaceId = () => uuid().notNull().references(() => workspace.id, { onDelete: 'cascade' })

export type Role = 'owner' | 'approver' | 'viewer'

export const workspace = app.table(
  'workspace',
  {
    id: id(),
    ownerUserId: uuid().notNull(),
    /** The sign-in address. We know it's theirs, so summaries and test messages go here. */
    ownerEmail: text().notNull(),
    ownerName: text().notNull().default(''),
    companyName: text().notNull().default(''),
    replyToEmail: text().notNull(),
    postalAddress: text(),
    logoVersion: integer(),
    brandColor: text(),
    timezone: text().notNull().default('America/New_York'),
    businessHours: jsonb().$type<{ start: string; end: string }>().notNull().default({ start: '09:00', end: '17:00' }),
    currency: text().notNull().default('usd'),
    testMode: boolean().notNull().default(true),
    wentLiveAt: at(),
    undoMinutes: integer().notNull().default(15),
    amountLimitCents: cents().notNull().default(1_000_000),
    canPauseWork: boolean().notNull().default(false),
    lateFeePolicy: text(),
    planStatus: text().$type<PlanStatus>().notNull().default('trialing'),
    remindersOffAt: at(),
    uncollectibleOffAt: at(),
    setupDoneAt: at(),
    createdAt: created(),
  },
  (t) => [uniqueIndex().on(t.ownerUserId), check('undo_minutes_range', sql`${t.undoMinutes} between 0 and 120`), check('amount_limit_positive', sql`${t.amountLimitCents} >= 0`)],
)

export const workspaceMember = app.table(
  'workspace_member',
  { workspaceId: workspaceId(), userId: uuid().notNull(), role: text().$type<Role>().notNull(), createdAt: created() },
  (t) => [primaryKey({ columns: [t.workspaceId, t.userId] }), index().on(t.userId)],
)

export type ConnectionStatus = 'active' | 'revoked'

export const stripeConnection = app.table('stripe_connection', {
  workspaceId: workspaceId().primaryKey(),
  /** AES-256-GCM. Owner pages have no right to read this column. */
  encryptedKey: text().notNull(),
  accountName: text(),
  livemode: boolean().notNull(),
  status: text().$type<ConnectionStatus>().notNull().default('active'),
  checkedAt: at().notNull(),
  firstSyncAt: at(),
  lastSyncAt: at(),
  lastError: text(),
  /** Someone asked for a sync. The job that starts one clears it. */
  syncWantedAt: at(),
  syncStartedAt: at(),
  createdAt: created(),
})

export const sequenceStep = app.table(
  'sequence_step',
  {
    workspaceId: workspaceId(),
    step: integer().notNull(),
    offsetDays: integer().notNull(),
    tone: text().$type<Tone>().notNull(),
    channel: text().notNull().default('email'),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.step] })],
)

export const toneProfile = app.table('tone_profile', {
  workspaceId: workspaceId().primaryKey(),
  examples: jsonb().$type<string[]>().notNull().default([]),
  editPairs: jsonb().$type<{ before: string; after: string }[]>().notNull().default([]),
  signoffName: text().notNull().default(''),
})

export const subscription = app.table('subscription', {
  workspaceId: workspaceId().primaryKey(),
  providerCustomerId: text(),
  providerSubscriptionId: text(),
  priceId: text(),
  interval: text().$type<'month' | 'year'>(),
  founder: boolean().notNull().default(false),
  status: text().notNull().default('trialing'),
  trialEnd: at().notNull(),
  periodEnd: at(),
  cancelAtPeriodEnd: boolean().notNull().default(false),
  updatedAt: created(),
})

export const suppression = app.table(
  'suppression',
  { id: id(), workspaceId: workspaceId(), email: text().notNull(), reason: text().$type<BlockReason>().notNull(), createdAt: created() },
  (t) => [uniqueIndex().on(t.workspaceId, t.email), check('email_lowercase', sql`${t.email} = lower(${t.email})`)],
)

export type TierSetBy = 'default' | 'first_sync' | 'owner' | 'suggestion'

export const customer = app.table(
  'customer',
  {
    id: id(),
    workspaceId: workspaceId(),
    stripeCustomerId: text().notNull(),
    name: text().notNull(),
    contactName: text(),
    email: text(),
    /** The owner typed the contact or address in Folyu, so a sync leaves it alone. */
    contactByOwner: boolean().notNull().default(false),
    emailByOwner: boolean().notNull().default(false),
    ccEmails: text().array().notNull().default([]),
    phone: text(),
    tier: text().$type<Tier>().notNull().default('standard'),
    tierSetBy: text().$type<TierSetBy>().notNull().default('default'),
    courtesyOn: boolean().notNull().default(false),
    muted: boolean().notNull().default(false),
    friendlyApprovals: integer().notNull().default(0),
    /** The count when Test Mode was switched on. Going live puts it back. */
    liveApprovals: integer(),
    usualDaysLate: integer(),
    usualPayDay: integer(),
    paidCount: integer().notNull().default(0),
    goodPayments: integer().notNull().default(0),
    goodOnTime: integer().notNull().default(0),
    goodAfterNudge: integer().notNull().default(0),
    totalInvoicedCents: cents().notNull().default(0),
    /** The number of good payments when the owner said "Not now" to Auto. We ask again after two more. */
    autoDeclinedAt: integer(),
    createdAt: created(),
  },
  (t) => [
    uniqueIndex().on(t.workspaceId, t.stripeCustomerId),
    check('tier_known', sql`${t.tier} in ('vip', 'standard', 'auto')`),
    check('friendly_approvals_positive', sql`${t.friendlyApprovals} >= 0`),
  ],
)

export type LivePosition = Pick<PositionBefore, 'currentStep' | 'lastOverdueOn' | 'lastTone' | 'missedPromise' | 'snoozedUntil'> & { lastSentAt: string | null; pauseReason: PauseReason | null; promiseDate: string | null }

export const invoice = app.table(
  'invoice',
  {
    id: id(),
    workspaceId: workspaceId(),
    customerId: uuid().notNull().references(() => customer.id, { onDelete: 'cascade' }),
    stripeInvoiceId: text().notNull(),
    number: text(),
    currency: text().notNull(),
    amountTotalCents: cents().notNull(),
    amountPaidCents: cents().notNull().default(0),
    amountRemainingCents: cents().notNull(),
    issuedOn: date({ mode: 'string' }),
    dueDate: date({ mode: 'string' }),
    status: text().$type<InvoiceStatus>().notNull(),
    paymentProcessing: boolean().notNull().default(false),
    hostedInvoiceUrl: text(),
    lineItems: jsonb().$type<LineItem[]>().notNull().default([]),
    paidAt: at(),
    lateAtConnect: boolean().notNull().default(false),
    /** The next step to send: 0 to 4, or 5 when the sequence is over. */
    currentStep: integer().notNull().default(0),
    lastSentAt: at(),
    /** The day the last overdue message went out or was skipped. Spacing counts from here. */
    lastOverdueOn: date({ mode: 'string' }),
    lastTone: text().$type<Tone>(),
    snoozedUntil: date({ mode: 'string' }),
    pauseReason: text().$type<PauseReason>(),
    promiseDate: date({ mode: 'string' }),
    missedPromise: date({ mode: 'string' }),
    /** Where it really stood when Test Mode was switched on. Null if it was never live. Going live puts it back. */
    livePosition: jsonb().$type<LivePosition>(),
    /** Half of the client page's address. The other half is a signature. */
    pageId: text().notNull(),
    replyToken: text().notNull(),
    syncedAt: at().notNull(),
    createdAt: created(),
  },
  (t) => [
    uniqueIndex().on(t.workspaceId, t.stripeInvoiceId),
    uniqueIndex().on(t.pageId),
    uniqueIndex().on(t.replyToken),
    index().on(t.workspaceId, t.status, t.dueDate),
    index().on(t.customerId),
    check('current_step_range', sql`${t.currentStep} between 0 and 5`),
    check('promise_has_date', sql`${t.pauseReason} is distinct from 'promise' or ${t.promiseDate} is not null`),
  ],
)

/** What was handed to the email provider. Kept only while a send is in the air, so a retry sends the same bytes. */
export type Outgoing = { from: string; to: string[]; cc: string[]; replyTo: string[]; subject: string; text: string; html: string; headers: Record<string, string>; /** Outbox Stack returns these with every delivery event. */ metadata?: Record<string, string> }

export type PositionBefore = { currentStep: number; lastOverdueOn: string | null; lastTone: Tone | null; missedPromise: string | null; snoozedUntil: string | null }

export const touch = app.table(
  'touch',
  {
    id: id(),
    workspaceId: workspaceId(),
    invoiceId: uuid().notNull().references(() => invoice.id, { onDelete: 'cascade' }),
    customerId: uuid().notNull().references(() => customer.id, { onDelete: 'cascade' }),
    step: integer().notNull(),
    tone: text().$type<Tone>().notNull(),
    kind: text().$type<MessageKind>().notNull().default('sequence'),
    channel: text().notNull().default('email'),
    recipients: text().array().notNull().default([]),
    cc: text().array().notNull().default([]),
    subject: text().notNull(),
    body: text().notNull(),
    editedSubject: text(),
    editedBody: text(),
    facts: jsonb().$type<Facts>().notNull(),
    /** What changed since the owner last read it: "Acme has paid $2,000 since." */
    changed: text(),
    source: text().$type<'model' | 'template'>().notNull(),
    status: text().$type<TouchStatus>().notNull().default('draft'),
    version: integer().notNull().default(0),
    /** The owner edited it or took it back, so it no longer goes out on its own. */
    held: boolean().notNull().default(false),
    isTest: boolean().notNull().default(false),
    /** The day it belongs in the inbox, and the first day it may reach the client. */
    dueOn: date({ mode: 'string' }).notNull(),
    earliest: date({ mode: 'string' }).notNull(),
    approvedBy: text().$type<'owner' | 'dial'>(),
    actorUserId: uuid(),
    approvedAt: at(),
    scheduledFor: at(),
    claimedAt: at(),
    firstAttemptAt: at(),
    attempts: integer().notNull().default(0),
    outgoing: jsonb().$type<Outgoing>(),
    sentAt: at(),
    daysLateWhenSent: integer(),
    providerMessageId: text(),
    abortReason: text(),
    skipNote: text(),
    /** Where the invoice stood before the owner skipped or snoozed, so Undo can put it back. */
    positionBefore: jsonb().$type<PositionBefore>(),
    closedAt: at(),
    idempotencyKey: text().notNull(),
    createdAt: created(),
  },
  (t) => [
    uniqueIndex().on(t.idempotencyKey),
    // One live message per invoice, whatever two jobs do at once.
    uniqueIndex('touch_one_live_per_invoice').on(t.invoiceId).where(sql`${t.status} in ('draft', 'queued', 'sending', 'snoozed')`),
    index().on(t.status, t.scheduledFor),
    index().on(t.workspaceId, t.status),
    index().on(t.invoiceId, t.sentAt),
    index().on(t.providerMessageId),
    // The lock on Firm and Final that no code path can get around.
    check('firm_and_final_need_the_owner', sql`${t.tone} not in ('firm', 'final') or ${t.status} not in ('queued', 'sending', 'sent') or (${t.approvedBy} = 'owner' and ${t.actorUserId} is not null)`),
    check('queued_is_approved', sql`${t.status} not in ('queued', 'sending', 'sent') or (${t.approvedBy} is not null and ${t.approvedAt} is not null and ${t.scheduledFor} is not null)`),
    check('owner_approval_names_a_person', sql`${t.approvedBy} is distinct from 'owner' or ${t.actorUserId} is not null`),
    check('tone_known', sql`${t.tone} in ('friendly', 'standard', 'firm', 'final')`),
    check('step_range', sql`${t.step} between 0 and 4`),
  ],
)

export type EventSource = 'page' | 'email' | 'owner'

export const clientEvent = app.table(
  'client_event',
  {
    id: id(),
    workspaceId: workspaceId(),
    invoiceId: uuid().notNull().references(() => invoice.id, { onDelete: 'cascade' }),
    type: text().$type<EventType>().notNull(),
    note: text(),
    promisedDate: date({ mode: 'string' }),
    source: text().$type<EventSource>().notNull(),
    /** Made by the owner while trying things out in Test Mode. Cleared when they go live. */
    isTest: boolean().notNull().default(false),
    /** The provider's ID of a reply, so the same one is never counted twice. */
    externalId: text(),
    handledAt: at(),
    handledBy: uuid(),
    /** How it ended: looks_right, chase_now, kept, missed, handled, carry_on, replaced */
    outcome: text(),
    createdAt: created(),
  },
  (t) => [index().on(t.workspaceId, t.handledAt), index().on(t.invoiceId, t.createdAt), uniqueIndex().on(t.workspaceId, t.externalId)],
)

export const payment = app.table(
  'payment',
  {
    id: id(),
    workspaceId: workspaceId(),
    invoiceId: uuid().notNull().references(() => invoice.id, { onDelete: 'cascade' }),
    stripePaymentId: text().notNull(),
    amountCents: cents().notNull(),
    currency: text().notNull(),
    paidAt: at().notNull(),
    createdAt: created(),
  },
  (t) => [uniqueIndex().on(t.workspaceId, t.stripePaymentId), index().on(t.workspaceId, t.paidAt), index().on(t.invoiceId)],
)

export type Actor = 'owner' | 'folyu' | 'client'

export const auditLog = app.table(
  'audit_log',
  {
    id: id(),
    workspaceId: workspaceId(),
    at: at().notNull().$defaultFn(now),
    actor: text().$type<Actor>().notNull(),
    actorUserId: uuid(),
    action: text().notNull(),
    entity: text().notNull(),
    entityId: text(),
    details: jsonb().$type<Record<string, unknown>>().notNull().default({}),
  },
  (t) => [index().on(t.workspaceId, t.at), index().on(t.entity, t.entityId)],
)

/** The measures in PRD §16. Counts and times only. */
export const event = app.table(
  'event',
  { id: id(), workspaceId: workspaceId(), name: text().notNull(), at: at().notNull().$defaultFn(now), props: jsonb().$type<Record<string, unknown>>().notNull().default({}) },
  (t) => [index().on(t.name, t.at), index().on(t.workspaceId, t.name)],
)

/** Which of our own emails went to an owner. The key makes each one go once. */
export const ownerEmail = app.table(
  'owner_email',
  { id: id(), workspaceId: workspaceId(), key: text().notNull(), sentAt: at().notNull().$defaultFn(now) },
  (t) => [uniqueIndex().on(t.workspaceId, t.key)],
)

export const workspaceLogo = app.table('workspace_logo', { workspaceId: workspaceId().primaryKey(), mime: text().notNull(), bytes: bytes().notNull(), updatedAt: created() })

/** Landing-page requests. No workspace: only the server reads or writes it. */
export const auditLead = app.table('audit_lead', { id: id(), email: text().notNull(), company: text().notNull(), roughOverdue: text().notNull(), handledAt: at(), createdAt: created() }, (t) => [index().on(t.createdAt)])

/** Counters for rate limits. The key is a hash, so no address is kept. */
export const rateLimit = app.table('rate_limit', { key: text().primaryKey(), hits: integer().notNull(), expiresAt: at().notNull() })

/** Webhooks already handled, so a repeat does nothing. */
export const webhookEvent = app.table('webhook_event', { id: text().primaryKey(), receivedAt: at().notNull().$defaultFn(now) })

/** Each payment with the last real message sent before it. */
export const attribution = app
  .view('attribution', {
    paymentId: uuid().notNull(),
    workspaceId: uuid().notNull(),
    invoiceId: uuid().notNull(),
    customerId: uuid().notNull(),
    amountCents: cents().notNull(),
    currency: text().notNull(),
    paidAt: at().notNull(),
    touchId: uuid(),
    step: integer(),
    tone: text().$type<Tone>(),
    sentAt: at(),
    /** Which message it was for this invoice: 1 for the first. 0 when none went before the payment. */
    messagesBefore: integer().notNull(),
  })
  .existing()

export type Workspace = typeof workspace.$inferSelect
export type Customer = typeof customer.$inferSelect
export type Invoice = typeof invoice.$inferSelect
export type Touch = typeof touch.$inferSelect
export type ClientEvent = typeof clientEvent.$inferSelect
export type Subscription = typeof subscription.$inferSelect
export type Payment = typeof payment.$inferSelect
