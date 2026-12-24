import { and, desc, eq, inArray, isNotNull, isNull, lt, or } from 'drizzle-orm'
import { schema, system } from '../db'
import type { Invoice, Workspace } from '../db/schema'
import { promiseCheckDay } from '../domain/business-time'
import { nextMessage } from '../domain/sequence'
import { minutesAfter, now } from '../lib/clock'
import { log } from '../lib/log'
import { openSource, StripeSourceError, type Source, type SourceInvoice } from '../integrations/owner-stripe'
import { saveInvoices, settleClosed, updateFigures } from './apply'
import { loadSequence, positionOf, todayIn } from './cases'
import { cancelLive, refreshQueue } from './drafts'
import { tellOwnerPaid, tellOwnerStripeStopped } from './owner-mail'
import { audit, measure } from './record'

const { workspace, stripeConnection, invoice, customer, clientEvent } = schema

const LEASE_MINUTES = 5
export type SyncResult = 'done' | 'busy' | 'not_connected' | 'revoked' | 'unreachable'

/** Reads a workspace's Stripe account and brings the inbox up to date. One run at a time, safe to repeat. */
export async function syncWorkspace(workspaceId: string): Promise<SyncResult> {
  const db = system()
  const at = now()
  const [connection] = await db
    .update(stripeConnection)
    .set({ syncStartedAt: at, syncWantedAt: null })
    .where(and(eq(stripeConnection.workspaceId, workspaceId), eq(stripeConnection.status, 'active'), or(isNull(stripeConnection.syncStartedAt), lt(stripeConnection.syncStartedAt, minutesAfter(at, -LEASE_MINUTES)))))
    .returning()
  if (!connection) {
    const [row] = await db.select({ status: stripeConnection.status }).from(stripeConnection).where(eq(stripeConnection.workspaceId, workspaceId))
    return !row ? 'not_connected' : row.status === 'revoked' ? 'revoked' : 'busy'
  }

  try {
    const [w] = await db.select().from(workspace).where(eq(workspace.id, workspaceId))
    if (!w) return 'not_connected'
    const source = openSource(connection.encryptedKey, workspaceId)
    await readStripe(w, source, at, connection.firstSyncAt === null)
    await returnMissedPromises(w, at)
    await db.update(stripeConnection).set({ lastSyncAt: at, checkedAt: at, lastError: null, firstSyncAt: connection.firstSyncAt ?? at, syncStartedAt: null }).where(eq(stripeConnection.workspaceId, workspaceId))
    await refreshQueue(workspaceId)
    await tellOwnerPaid(w, at)
    log.info('sync.done', { workspaceId, ms: now().getTime() - at.getTime(), first: connection.firstSyncAt === null })
    return 'done'
  } catch (error) {
    const kind = error instanceof StripeSourceError ? error.kind : 'failed'
    await db
      .update(stripeConnection)
      .set({ syncStartedAt: null, lastError: kind, ...(kind === 'revoked' ? { status: 'revoked' as const } : {}) })
      .where(eq(stripeConnection.workspaceId, workspaceId))
    if (kind === 'revoked') {
      log.warn('sync.key_refused', { workspaceId })
      await tellOwnerStripeStopped(workspaceId, at)
      return 'revoked'
    }
    if (kind === 'unreachable') {
      log.warn('sync.unreachable', { workspaceId })
      return 'unreachable'
    }
    log.error('sync.failed', error, { workspaceId })
    return 'unreachable'
  }
}

async function readStripe(w: Workspace, source: Source, at: Date, firstSync: boolean) {
  const db = system()
  const openNow = new Map<string, SourceInvoice>()
  if (firstSync) {
    // A year of paid invoices tells us how each client usually pays
    const currencies = new Map<string, number>()
    const count = (list: SourceInvoice[]) => list.forEach((i) => currencies.set(i.currency, (currencies.get(i.currency) ?? 0) + 1))
    const yearAgo = minutesAfter(at, -365 * 24 * 60)
    for await (const page of source.listInvoices({ status: 'paid', since: yearAgo })) {
      count(page)
      await saveInvoices(db, w, page, at, { firstSync })
    }
    for await (const page of source.listInvoices({ status: 'open' })) {
      count(page)
      page.forEach((i) => openNow.set(i.id, i))
      await saveInvoices(db, w, page, at, { firstSync })
    }
    const [most] = [...currencies].sort((a, b) => b[1] - a[1])
    if (most && most[0] !== w.currency) {
      await db.update(workspace).set({ currency: most[0] }).where(eq(workspace.id, w.id))
      w.currency = most[0]
    }
    await updateFigures(db, w, at)
    const top = await db.select({ id: customer.id }).from(customer).where(and(eq(customer.workspaceId, w.id), eq(customer.tierSetBy, 'default'))).orderBy(desc(customer.totalInvoicedCents), customer.id).limit(3)
    if (top.length) await db.update(customer).set({ tier: 'vip', tierSetBy: 'first_sync' }).where(inArray(customer.id, top.map((c) => c.id)))
    await audit(db, { workspaceId: w.id, actor: 'folyu', action: 'first_sync', entity: 'workspace', entityId: w.id })
  } else {
    const wasOpen = await db.select({ id: invoice.id, stripeId: invoice.stripeInvoiceId }).from(invoice).where(and(eq(invoice.workspaceId, w.id), eq(invoice.status, 'open')))
    for await (const page of source.listInvoices({ status: 'open' })) {
      page.forEach((i) => openNow.set(i.id, i))
      await saveInvoices(db, w, page, at, { firstSync })
    }
    // No longer in the list, so paid, void or written off since last time
    const left = wasOpen.filter((i) => !openNow.has(i.stripeId))
    for (let n = 0; n < left.length; n += 5) {
      const fresh = await Promise.all(
        left.slice(n, n + 5).map(async (i) => {
          try {
            return await source.getInvoice(i.stripeId)
          } catch (error) {
            // Deleted in Stripe. Only drafts can be, but if it's gone it can't be chased.
            if (error instanceof StripeSourceError && error.kind === 'missing') {
              const [row] = await db.update(invoice).set({ status: 'void', amountRemainingCents: 0, syncedAt: at }).where(eq(invoice.id, i.id)).returning()
              await settleClosed(db, w, row ? [row] : [], at)
              return null
            }
            throw error
          }
        }),
      )
      const rows = await saveInvoices(db, w, fresh.filter((i) => i !== null), at, { firstSync })
      await settleClosed(db, w, rows.filter((r) => r.status !== 'open'), at)
    }
  }
  await checkPaymentsOnTheirWay(w, source, openNow, at)
}

/** Only for invoices with a message due: each check is a call to Stripe. */
async function checkPaymentsOnTheirWay(w: Workspace, source: Source, openNow: Map<string, SourceInvoice>, at: Date) {
  const db = system()
  const today = todayIn(w, at)
  const sequence = await loadSequence(db, w.id)
  const open = await db.select({ i: invoice, courtesyOn: customer.courtesyOn }).from(invoice).innerJoin(customer, eq(customer.id, invoice.customerId)).where(and(eq(invoice.workspaceId, w.id), eq(invoice.status, 'open')))
  const due = open.filter(({ i, courtesyOn }) => {
    const next = nextMessage(positionOf(i), { courtesyOn }, sequence, today)
    return i.paymentProcessing || (next !== null && next.date <= today && !i.pauseReason)
  })
  for (let n = 0; n < due.length; n += 5) {
    await Promise.all(
      due.slice(n, n + 5).map(async ({ i }) => {
        const processing = await source.isPaymentProcessing(openNow.get(i.stripeInvoiceId) ?? (await source.getInvoice(i.stripeInvoiceId)))
        if (processing !== i.paymentProcessing) await db.update(invoice).set({ paymentProcessing: processing }).where(eq(invoice.id, i.id))
      }),
    )
  }
}

/** A promised date passed and the invoice is still open: it comes back on the first working day at least 24 hours later. */
async function returnMissedPromises(w: Workspace, at: Date) {
  const db = system()
  const today = todayIn(w, at)
  const promised = await db.select().from(invoice).where(and(eq(invoice.workspaceId, w.id), eq(invoice.status, 'open'), eq(invoice.pauseReason, 'promise'), isNotNull(invoice.promiseDate)))
  for (const i of promised.filter((p) => !p.paymentProcessing && promiseCheckDay(p.promiseDate!) <= today)) await missPromise(w, i, at)
}

async function missPromise(w: Workspace, i: Invoice, at: Date) {
  await system().transaction(async (db) => {
    const [row] = await db.update(invoice).set({ pauseReason: null, promiseDate: null, missedPromise: i.promiseDate }).where(and(eq(invoice.id, i.id), eq(invoice.pauseReason, 'promise'))).returning()
    if (!row) return
    await db.update(clientEvent).set({ outcome: 'missed', handledAt: at }).where(and(eq(clientEvent.invoiceId, i.id), eq(clientEvent.type, 'promise'), or(isNull(clientEvent.handledAt), eq(clientEvent.outcome, 'looks_right'))))
    await cancelLive(db, w.id, [i.id], 'replaced', at)
    await audit(db, { workspaceId: w.id, actor: 'folyu', action: 'promise_missed', entity: 'invoice', entityId: i.id, details: { promised: i.promiseDate } })
    await measure(db, w.id, 'promise_missed')
  })
}

/** Workspaces with a working connection: all of them for the schedule, or the ones where somebody asked. */
export async function workspacesToSync({ wanted = false } = {}): Promise<string[]> {
  const rows = await system()
    .select({ id: stripeConnection.workspaceId })
    .from(stripeConnection)
    .where(and(eq(stripeConnection.status, 'active'), wanted ? isNotNull(stripeConnection.syncWantedAt) : undefined))
  return rows.map((r) => r.id)
}
