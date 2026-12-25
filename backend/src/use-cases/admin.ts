import { and, desc, eq, sql } from 'drizzle-orm'
import { schema, system } from '../db'
import { now } from '../lib/clock'
import { isAdminEmail } from '../lib/env'

/**
 * Folyu's operator view: every workspace, owner and recent action, READ ONLY.
 * This is the one deliberate exception to an owner page using `asOwner`: the operator is not a member of these
 * workspaces. The page calls `requireAdmin`, and every exported function checks the address again. Nothing here
 * writes, decrypts a Stripe key or sends anything.
 */
export type AdminTotals = {
  workspaces: number
  live: number
  trialing: number
  paying: number
  signups7: number
  sent30: number
  replies30: number
}

export type AdminLeadTotals = { total: number; unhandled: number; new7: number }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DAY = 86_400_000
const guard = (adminEmail: string) => {
  if (!isAdminEmail(adminEmail)) throw new Error('Not a Folyu admin')
}

export async function adminOverview(adminEmail: string, search = '') {
  guard(adminEmail)
  const db = system()
  const at = now()
  const since30 = new Date(at.getTime() - 30 * DAY).toISOString()
  const since7 = new Date(at.getTime() - 7 * DAY)

  const rows = await db
    .select({
      id: schema.workspace.id,
      ownerEmail: schema.workspace.ownerEmail,
      ownerName: schema.workspace.ownerName,
      companyName: schema.workspace.companyName,
      planStatus: schema.workspace.planStatus,
      testMode: schema.workspace.testMode,
      wentLiveAt: schema.workspace.wentLiveAt,
      setupDoneAt: schema.workspace.setupDoneAt,
      createdAt: schema.workspace.createdAt,
      trialEnd: schema.subscription.trialEnd,
      founder: schema.subscription.founder,
      stripeStatus: schema.stripeConnection.status,
      stripeLivemode: schema.stripeConnection.livemode,
      lastSyncAt: schema.stripeConnection.lastSyncAt,
      lastError: schema.stripeConnection.lastError,
      lastActivityAt: sql<Date>`greatest(
        ${schema.workspace.createdAt},
        coalesce((select max(a.at) from ${schema.auditLog} a where a.workspace_id = ${schema.workspace.id}), ${schema.workspace.createdAt}),
        coalesce((select max(e.at) from ${schema.event} e where e.workspace_id = ${schema.workspace.id}), ${schema.workspace.createdAt})
      )`,
      sent: sql<number>`(select count(*)::int from ${schema.touch} t where t.workspace_id = ${schema.workspace.id} and t.status = 'sent' and not t.is_test)`.mapWith(Number),
      sent30: sql<number>`(select count(*)::int from ${schema.touch} t where t.workspace_id = ${schema.workspace.id} and t.status = 'sent' and not t.is_test and t.sent_at > ${since30})`.mapWith(Number),
      replies30: sql<number>`(select count(*)::int from ${schema.clientEvent} c where c.workspace_id = ${schema.workspace.id} and c.type = 'reply' and not c.is_test and c.created_at > ${since30})`.mapWith(Number),
      clients: sql<number>`(select count(*)::int from ${schema.customer} c where c.workspace_id = ${schema.workspace.id})`.mapWith(Number),
      openInvoices: sql<number>`(select count(*)::int from ${schema.invoice} i where i.workspace_id = ${schema.workspace.id} and i.status = 'open')`.mapWith(Number),
    })
    .from(schema.workspace)
    .leftJoin(schema.subscription, eq(schema.subscription.workspaceId, schema.workspace.id))
    .leftJoin(schema.stripeConnection, eq(schema.stripeConnection.workspaceId, schema.workspace.id))
    .orderBy(desc(schema.workspace.createdAt))

  const all = rows
    .map((row) => ({ ...row, lastActivityAt: new Date(row.lastActivityAt) }))
    .sort((a, b) => b.lastActivityAt.getTime() - a.lastActivityAt.getTime())

  const needle = search.trim().toLowerCase()
  const visible = needle
    ? all.filter((row) => [row.id, row.ownerEmail, row.ownerName, row.companyName].some((value) => value.toLowerCase().includes(needle)))
    : all

  const totals: AdminTotals = {
    workspaces: all.length,
    live: all.filter((row) => row.wentLiveAt).length,
    trialing: all.filter((row) => row.planStatus === 'trialing').length,
    paying: all.filter((row) => row.planStatus === 'active' || row.planStatus === 'past_due').length,
    signups7: all.filter((row) => row.createdAt > since7).length,
    sent30: all.reduce((sum, row) => sum + row.sent30, 0),
    replies30: all.reduce((sum, row) => sum + row.replies30, 0),
  }

  const actions = await db
    .select({
      id: schema.auditLog.id,
      at: schema.auditLog.at,
      workspaceId: schema.auditLog.workspaceId,
      companyName: schema.workspace.companyName,
      ownerEmail: schema.workspace.ownerEmail,
      actor: schema.auditLog.actor,
      action: schema.auditLog.action,
      details: schema.auditLog.details,
    })
    .from(schema.auditLog)
    .innerJoin(schema.workspace, eq(schema.workspace.id, schema.auditLog.workspaceId))
    .orderBy(desc(schema.auditLog.at))
    .limit(50)

  const usage = await db
    .select({
      id: schema.event.id,
      at: schema.event.at,
      workspaceId: schema.event.workspaceId,
      companyName: schema.workspace.companyName,
      ownerEmail: schema.workspace.ownerEmail,
      name: schema.event.name,
      props: schema.event.props,
    })
    .from(schema.event)
    .innerJoin(schema.workspace, eq(schema.workspace.id, schema.event.workspaceId))
    .orderBy(desc(schema.event.at))
    .limit(50)

  const allLeads = await db.select().from(schema.auditLead).orderBy(desc(schema.auditLead.createdAt))
  const leadTotals: AdminLeadTotals = {
    total: allLeads.length,
    unhandled: allLeads.filter((lead) => !lead.handledAt).length,
    new7: allLeads.filter((lead) => lead.createdAt > since7).length,
  }

  return { at, totals, workspaces: visible, actions, usage, leads: allLeads.slice(0, 20), leadTotals }
}

export async function adminWorkspace(adminEmail: string, workspaceId: string) {
  guard(adminEmail)
  if (!UUID.test(workspaceId)) return null
  const db = system()
  const at = now()
  const since30 = new Date(at.getTime() - 30 * DAY).toISOString()

  const [row] = await db
    .select({
      id: schema.workspace.id,
      ownerEmail: schema.workspace.ownerEmail,
      ownerName: schema.workspace.ownerName,
      companyName: schema.workspace.companyName,
      replyToEmail: schema.workspace.replyToEmail,
      planStatus: schema.workspace.planStatus,
      testMode: schema.workspace.testMode,
      wentLiveAt: schema.workspace.wentLiveAt,
      setupDoneAt: schema.workspace.setupDoneAt,
      createdAt: schema.workspace.createdAt,
      timezone: schema.workspace.timezone,
      currency: schema.workspace.currency,
      trialEnd: schema.subscription.trialEnd,
      founder: schema.subscription.founder,
      stripeStatus: schema.stripeConnection.status,
      stripeLivemode: schema.stripeConnection.livemode,
      accountName: schema.stripeConnection.accountName,
      firstSyncAt: schema.stripeConnection.firstSyncAt,
      lastSyncAt: schema.stripeConnection.lastSyncAt,
      checkedAt: schema.stripeConnection.checkedAt,
      lastError: schema.stripeConnection.lastError,
    })
    .from(schema.workspace)
    .leftJoin(schema.subscription, eq(schema.subscription.workspaceId, schema.workspace.id))
    .leftJoin(schema.stripeConnection, eq(schema.stripeConnection.workspaceId, schema.workspace.id))
    .where(eq(schema.workspace.id, workspaceId))
    .limit(1)

  if (!row) return null

  const [counts] = await db
    .select({
      customers: sql<number>`(select count(*)::int from ${schema.customer} c where c.workspace_id = ${workspaceId})`.mapWith(Number),
      invoices: sql<number>`(select count(*)::int from ${schema.invoice} i where i.workspace_id = ${workspaceId})`.mapWith(Number),
      openInvoices: sql<number>`(select count(*)::int from ${schema.invoice} i where i.workspace_id = ${workspaceId} and i.status = 'open')`.mapWith(Number),
      openCents: sql<number>`(select coalesce(sum(i.amount_remaining_cents), 0)::bigint from ${schema.invoice} i where i.workspace_id = ${workspaceId} and i.status = 'open' and i.currency = ${row.currency})`.mapWith(Number),
      messages: sql<number>`(select count(*)::int from ${schema.touch} t where t.workspace_id = ${workspaceId})`.mapWith(Number),
      queued: sql<number>`(select count(*)::int from ${schema.touch} t where t.workspace_id = ${workspaceId} and t.status = 'queued')`.mapWith(Number),
      sent: sql<number>`(select count(*)::int from ${schema.touch} t where t.workspace_id = ${workspaceId} and t.status = 'sent' and not t.is_test)`.mapWith(Number),
      sent30: sql<number>`(select count(*)::int from ${schema.touch} t where t.workspace_id = ${workspaceId} and t.status = 'sent' and not t.is_test and t.sent_at > ${since30})`.mapWith(Number),
      replies30: sql<number>`(select count(*)::int from ${schema.clientEvent} c where c.workspace_id = ${workspaceId} and c.type = 'reply' and not c.is_test and c.created_at > ${since30})`.mapWith(Number),
      clientAnswers: sql<number>`(select count(*)::int from ${schema.clientEvent} c where c.workspace_id = ${workspaceId} and not c.is_test)`.mapWith(Number),
      payments: sql<number>`(select count(*)::int from ${schema.payment} p where p.workspace_id = ${workspaceId})`.mapWith(Number),
    })
    .from(schema.workspace)
    .where(eq(schema.workspace.id, workspaceId))

  if (!counts) return null

  const clientRows = await db
    .select({
      id: schema.customer.id,
      name: schema.customer.name,
      contactName: schema.customer.contactName,
      email: schema.customer.email,
      tier: schema.customer.tier,
      muted: schema.customer.muted,
    })
    .from(schema.customer)
    .where(eq(schema.customer.workspaceId, workspaceId))
    .orderBy(desc(schema.customer.totalInvoicedCents))
    .limit(50)

  const open = await db
    .select({
      customerId: schema.invoice.customerId,
      openCount: sql<number>`count(*)::int`.mapWith(Number),
      openCents: sql<number>`coalesce(sum(${schema.invoice.amountRemainingCents}), 0)::bigint`.mapWith(Number),
    })
    .from(schema.invoice)
    .where(and(eq(schema.invoice.workspaceId, workspaceId), eq(schema.invoice.status, 'open'), eq(schema.invoice.currency, row.currency)))
    .groupBy(schema.invoice.customerId)

  const openByClient = new Map(open.map((row) => [row.customerId, row]))
  const clients = clientRows.map((client) => ({
    ...client,
    openCount: openByClient.get(client.id)?.openCount ?? 0,
    openCents: openByClient.get(client.id)?.openCents ?? 0,
  }))

  const messages = await db
    .select({
      id: schema.touch.id,
      status: schema.touch.status,
      tone: schema.touch.tone,
      step: schema.touch.step,
      subject: schema.touch.subject,
      recipients: schema.touch.recipients,
      createdAt: schema.touch.createdAt,
      sentAt: schema.touch.sentAt,
      isTest: schema.touch.isTest,
      approvedBy: schema.touch.approvedBy,
      abortReason: schema.touch.abortReason,
      invoiceNumber: schema.invoice.number,
      customerName: schema.customer.name,
    })
    .from(schema.touch)
    .leftJoin(schema.invoice, eq(schema.invoice.id, schema.touch.invoiceId))
    .leftJoin(schema.customer, eq(schema.customer.id, schema.invoice.customerId))
    .where(eq(schema.touch.workspaceId, workspaceId))
    .orderBy(desc(schema.touch.createdAt))
    .limit(30)

  const answers = await db
    .select({
      id: schema.clientEvent.id,
      type: schema.clientEvent.type,
      source: schema.clientEvent.source,
      isTest: schema.clientEvent.isTest,
      note: schema.clientEvent.note,
      createdAt: schema.clientEvent.createdAt,
      invoiceNumber: schema.invoice.number,
      customerName: schema.customer.name,
    })
    .from(schema.clientEvent)
    .leftJoin(schema.invoice, eq(schema.invoice.id, schema.clientEvent.invoiceId))
    .leftJoin(schema.customer, eq(schema.customer.id, schema.invoice.customerId))
    .where(eq(schema.clientEvent.workspaceId, workspaceId))
    .orderBy(desc(schema.clientEvent.createdAt))
    .limit(30)

  const payments = await db
    .select({
      id: schema.payment.id,
      amountCents: schema.payment.amountCents,
      currency: schema.payment.currency,
      paidAt: schema.payment.paidAt,
      invoiceNumber: schema.invoice.number,
      customerName: schema.customer.name,
    })
    .from(schema.payment)
    .leftJoin(schema.invoice, eq(schema.invoice.id, schema.payment.invoiceId))
    .leftJoin(schema.customer, eq(schema.customer.id, schema.invoice.customerId))
    .where(eq(schema.payment.workspaceId, workspaceId))
    .orderBy(desc(schema.payment.paidAt))
    .limit(20)

  const actions = await db
    .select({
      id: schema.auditLog.id,
      at: schema.auditLog.at,
      actor: schema.auditLog.actor,
      action: schema.auditLog.action,
      details: schema.auditLog.details,
    })
    .from(schema.auditLog)
    .where(eq(schema.auditLog.workspaceId, workspaceId))
    .orderBy(desc(schema.auditLog.at))
    .limit(60)

  const usage = await db
    .select({ id: schema.event.id, at: schema.event.at, name: schema.event.name, props: schema.event.props })
    .from(schema.event)
    .where(eq(schema.event.workspaceId, workspaceId))
    .orderBy(desc(schema.event.at))
    .limit(60)

  return { at, workspace: row, counts, clients, messages, answers, payments, actions, usage }
}

export type AdminOverview = Awaited<ReturnType<typeof adminOverview>>
export type AdminWorkspace = NonNullable<Awaited<ReturnType<typeof adminWorkspace>>>
