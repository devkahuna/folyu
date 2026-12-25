import { and, eq, sql } from 'drizzle-orm'
import { schema, system } from '../db'
import { isAutomatic } from '../domain/auto-reply'
import { bare, toPlainText } from '../integrations/email/format'
import type { MessageEvent, ReceivedEmail } from '../integrations/email/send'
import { now } from '../lib/clock'
import { readReplyAddress } from '../lib/links'
import { log } from '../lib/log'
import { cancelForAddress, recordAnswer } from './answers'
import { audit, measure } from './record'

/**
 * What Outbox Stack tells us: replies, bounces and complaints.
 * We record that a reply came, never what it says. A real reply is passed to the owner and is never sent to the model.
 */
const { invoice, workspace, touch, suppression } = schema

export async function handleReply(mail: ReceivedEmail): Promise<'paused' | 'automatic' | 'own' | 'unknown' | 'closed'> {
  // The provider gives us only the recipients on our own reply hostname. Read the invoice's token from those.
  const token = readReplyAddress(mail.to)
  if (!token) return 'unknown'
  const db = system()
  const [row] = await db.select({ i: invoice, w: workspace }).from(invoice).innerJoin(workspace, eq(workspace.id, invoice.workspaceId)).where(eq(invoice.replyToken, token))
  if (!row) return 'unknown'

  const headers = Object.fromEntries(mail.headers.map((h) => [h.name.toLowerCase(), h.value]))
  if (mail.auto_reply.detected || isAutomatic({ headers, subject: mail.subject, from: mail.from.address })) return 'automatic'
  const from = bare(mail.from.address)
  const owners = [row.w.ownerEmail, row.w.replyToEmail].map((e) => e.toLowerCase())
  // The owner answering their client with everyone on copy isn't a reply from the client. In Test Mode they play the client.
  if (owners.includes(from) && !row.w.testMode) return 'own'

  const ownerGotIt = [...mail.to, ...mail.cc].map(bare).some((a) => owners.includes(a))
  const text = mail.text || toPlainText(mail.html)
  const result = await recordAnswer({
    workspaceId: row.w.id,
    invoiceId: row.i.id,
    type: 'reply',
    source: 'email',
    externalId: mail.inbound_id,
    ...(ownerGotIt || owners.includes(from)
      ? {}
      : { reply: { text, from: mail.reply_to[0] ? bare(mail.reply_to[0]) : from, files: mail.attachments.map((a) => a.filename) } }),
  })
  return result.ok ? 'paused' : 'closed'
}

/** The message a delivery event is about: by our own metadata first, then by the provider's id. */
async function touchFor(data: MessageEvent) {
  const db = system()
  if (data.metadata?.message) {
    const [found] = await db.select().from(touch).where(eq(touch.id, data.metadata.message))
    if (found) return found
  }
  const [found] = await db.select().from(touch).where(eq(touch.providerMessageId, data.message_id))
  return found
}

/** An address that can't be reached, or that reported us, gets nothing more. */
export async function handleUndelivered(kind: 'bounce' | 'complaint', data: MessageEvent): Promise<boolean> {
  const db = system()
  const t = await touchFor(data)
  if (!t || t.isTest) return false
  // Outbox Stack gives each recipient its own message, so this event names the one that failed.
  const failed = [data.to ? bare(data.to) : t.recipients[0]?.toLowerCase()].filter((a): a is string => Boolean(a))
  if (!failed.length) return false
  for (const email of failed) {
    await db.insert(suppression).values({ workspaceId: t.workspaceId, email, reason: kind }).onConflictDoUpdate({ target: [suppression.workspaceId, suppression.email], set: { reason: sql`case when ${suppression.reason} in ('client_asked', 'complaint') then ${suppression.reason} else excluded.reason end` } })
    await cancelForAddress(db, t.workspaceId, email, now())
  }
  await audit(db, { workspaceId: t.workspaceId, actor: 'folyu', action: 'address_stopped', entity: 'message', entityId: t.id, details: { reason: kind, addresses: failed.length } })
  await measure(db, t.workspaceId, kind === 'bounce' ? 'bounced' : 'complained')
  return true
}

/** The provider took the message and then couldn't send it. Rare, and always our problem, so we get an alert. */
export async function noteFailed(data: MessageEvent): Promise<void> {
  const t = await touchFor(data)
  log.alert('email.failed_later', { touchId: t?.id ?? null })
  if (t) await measure(system(), t.workspaceId, 'send_failed', { reason: 'failed_later' })
}

/** True the first time we see a webhook, false for a repeat. */
export async function isNewWebhook(id: string): Promise<boolean> {
  const [row] = await system().insert(schema.webhookEvent).values({ id }).onConflictDoNothing().returning()
  return Boolean(row)
}
export const forgetWebhook = (id: string) => system().delete(schema.webhookEvent).where(and(eq(schema.webhookEvent.id, id)))
