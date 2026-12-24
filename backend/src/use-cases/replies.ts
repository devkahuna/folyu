import { and, eq, sql } from 'drizzle-orm'
import { schema, system } from '../db'
import { isAutomatic } from '../domain/auto-reply'
import { bare } from '../integrations/email/format'
import { getReceivedEmail, type Attachment } from '../integrations/email/send'
import { now } from '../lib/clock'
import { readReplyAddress } from '../lib/links'
import { log } from '../lib/log'
import { cancelForAddress, recordAnswer } from './answers'
import { audit, measure } from './record'

/**
 * What Resend tells us: replies, bounces and complaints.
 * We record that a reply came, never what it says, and it never goes to the model.
 */
const { invoice, workspace, touch, suppression } = schema

export async function handleReply(data: { email_id: string; to?: string[]; cc?: string[]; received_for?: string[] }): Promise<'paused' | 'automatic' | 'own' | 'unknown' | 'closed'> {
  const token = readReplyAddress([...(data.received_for ?? []), ...(data.to ?? []), ...(data.cc ?? [])])
  if (!token) return 'unknown'
  const db = system()
  const [row] = await db.select({ i: invoice, w: workspace }).from(invoice).innerJoin(workspace, eq(workspace.id, invoice.workspaceId)).where(eq(invoice.replyToken, token))
  if (!row) return 'unknown'

  const mail = await getReceivedEmail(data.email_id)
  if (isAutomatic(mail)) return 'automatic'
  const from = bare(mail.from)
  const owners = [row.w.ownerEmail, row.w.replyToEmail].map((e) => e.toLowerCase())
  // The owner answering their client with everyone on copy isn't a reply from the client. In Test Mode they play the client.
  if (owners.includes(from) && !row.w.testMode) return 'own'

  const ownerGotIt = [...mail.to, ...mail.cc].map(bare).some((a) => owners.includes(a))
  const result = await recordAnswer({
    workspaceId: row.w.id,
    invoiceId: row.i.id,
    type: 'reply',
    source: 'email',
    externalId: data.email_id,
    ...(ownerGotIt || owners.includes(from) ? {} : { reply: { text: mail.text, from: mail.replyTo[0] ?? mail.from, attachments: await original(mail.rawUrl) } }),
  })
  return result.ok ? 'paused' : 'closed'
}

/** The whole message as a file, attachments included, so nothing a client sends gets lost. */
async function original(url: string | null): Promise<Attachment[]> {
  if (!url) return []
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(15_000) })
    if (!response.ok) return []
    const bytes = Buffer.from(await response.arrayBuffer())
    return bytes.length > 20_000_000 ? [] : [{ filename: 'original-message.eml', content: bytes.toString('base64'), contentType: 'message/rfc822' }]
  } catch (error) {
    log.warn('reply.no_original', { error })
    return []
  }
}

/** An address that can't be reached, or that reported us, gets nothing more. */
export async function handleUndelivered(kind: 'bounce' | 'complaint', data: { email_id: string; to?: string[] }): Promise<boolean> {
  const db = system()
  const [t] = await db.select().from(touch).where(eq(touch.providerMessageId, data.email_id))
  if (!t || t.isTest) return false
  // With several recipients the provider names the one that failed. Without that, it's the main address.
  const named = (data.to ?? []).map(bare)
  const sentTo = [...t.recipients, ...t.cc].map((a) => a.toLowerCase())
  const failed = named.length && named.length < sentTo.length ? named.filter((a) => sentTo.includes(a)) : t.recipients.map((a) => a.toLowerCase())
  for (const email of failed) {
    await db.insert(suppression).values({ workspaceId: t.workspaceId, email, reason: kind }).onConflictDoUpdate({ target: [suppression.workspaceId, suppression.email], set: { reason: sql`case when ${suppression.reason} in ('client_asked', 'complaint') then ${suppression.reason} else excluded.reason end` } })
    await cancelForAddress(db, t.workspaceId, email, now())
  }
  await audit(db, { workspaceId: t.workspaceId, actor: 'folyu', action: 'address_stopped', entity: 'message', entityId: t.id, details: { reason: kind, addresses: failed.length } })
  await measure(db, t.workspaceId, kind === 'bounce' ? 'bounced' : 'complained')
  return true
}

/** The provider took the message and then couldn't send it. Rare, and always our problem, so we get an alert. */
export async function noteFailed(emailId: string): Promise<void> {
  const db = system()
  const [t] = await db.select({ id: touch.id, workspaceId: touch.workspaceId }).from(touch).where(eq(touch.providerMessageId, emailId))
  log.alert('email.failed_later', { touchId: t?.id ?? null })
  if (t) await measure(db, t.workspaceId, 'send_failed', { reason: 'failed_later' })
}

/** True the first time we see a webhook, false for a repeat. */
export async function isNewWebhook(id: string): Promise<boolean> {
  const [row] = await system().insert(schema.webhookEvent).values({ id }).onConflictDoNothing().returning()
  return Boolean(row)
}
export const forgetWebhook = (id: string) => system().delete(schema.webhookEvent).where(and(eq(schema.webhookEvent.id, id)))
