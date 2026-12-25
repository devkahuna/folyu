import { createHmac, timingSafeEqual } from 'node:crypto'
import type { Outgoing } from '../../db/schema'
import { env, features } from '../../lib/env'
import { log } from '../../lib/log'
import { bare } from './format'

/**
 * The only code that talks to Outbox Stack. Open and click tracking stay off in its dashboard: our privacy promise
 * says we don't track them.
 * OUTBOX_BASE_URL points it at dev/'s stand-in on your own machine. It's our own setting, trimmed and checked like
 * every other one, so what the app talks to is never a surprise.
 */
const outbox = () => (env().OUTBOX_BASE_URL ?? 'https://outboxstack.app').replace(/\/$/, '')

export type Attachment = { filename: string; content: string; contentType: string }
export type SendResult =
  | { ok: true; id: string | null; repeated?: boolean }
  /** retry: nothing went out, or we can't tell. Trying again with the same key is safe. rejected: it never will. */
  | { ok: false; kind: 'retry' | 'rejected'; reason: string }

/** Errors about the message or the address. The same bytes would fail again, so the owner gets it back. */
const REFUSED = new Set([
  'invalid_request',
  'invalid_address',
  'missing_content',
  'invalid_header',
  'invalid_metadata',
  'invalid_attachment',
  'too_many_recipients',
  'payload_too_large',
  'missing_template_data',
  'not_found',
  'method_not_allowed',
  'gone',
  'unsupported_media_type',
])

/** "Name" <address> -> the parts Outbox Stack asks for separately. */
function splitFrom(value: string): { email: string; name?: string } {
  const match = value.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/)
  if (!match) return { email: value.trim() }
  const name = match[1]!.trim()
  return name ? { email: match[2]!.trim(), name } : { email: match[2]!.trim() }
}

type Sent = { id?: string; duplicate?: boolean }

export async function sendEmail(mail: Outgoing & { attachments?: Attachment[] }, idempotencyKey: string): Promise<SendResult> {
  if (!features().email) return { ok: false, kind: 'retry', reason: 'Email isn’t set up yet' }
  const from = splitFrom(mail.from)
  // Outbox Stack takes one Reply-To only. Every message we build has one, or none.
  if (mail.replyTo.length > 1) log.warn('email.too_many_reply_to', { count: mail.replyTo.length })
  const payload = {
    from: from.email,
    ...(from.name ? { fromName: from.name } : {}),
    to: mail.to.length === 1 ? mail.to[0] : mail.to,
    ...(mail.cc.length ? { cc: mail.cc } : {}),
    ...(mail.replyTo.length ? { replyTo: bare(mail.replyTo[0]!) } : {}),
    subject: mail.subject,
    text: mail.text,
    html: mail.html,
    ...(Object.keys(mail.headers).length ? { headers: mail.headers } : {}),
    ...(mail.attachments?.length ? { attachments: mail.attachments.map((a) => ({ filename: a.filename, content: a.content, contentType: a.contentType })) } : {}),
    ...(mail.metadata && Object.keys(mail.metadata).length ? { metadata: mail.metadata } : {}),
  }
  try {
    const response = await fetch(`${outbox()}/v1/messages`, {
      method: 'POST',
      headers: { authorization: `Bearer ${env().OUTBOX_API_KEY}`, 'content-type': 'application/json', 'idempotency-key': idempotencyKey },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15_000),
    })
    const data = (await response.json().catch(() => null)) as (Sent & { code?: string }) | null
    if (response.ok && data?.id) return { ok: true, id: data.id, ...(data.duplicate ? { repeated: true } : {}) }
    // The same key was used for an earlier send with different details. That one is already on its way.
    if (response.status === 409) {
      log.warn('email.already_sent', { code: data?.code ?? 'conflict' })
      return { ok: true, id: null, repeated: true }
    }
    const code = data?.code ?? `http_${response.status}`
    log.warn('email.not_sent', { code, status: response.status })
    return { ok: false, kind: REFUSED.has(code) ? 'rejected' : 'retry', reason: code }
  } catch (error) {
    log.warn('email.not_sent', { error })
    return { ok: false, kind: 'retry', reason: 'network' }
  }
}

/** What an email.received event carries about the mail. Outbox Stack sends the body in the webhook itself. */
export type ReceivedEmail = {
  inbound_id: string
  received_at: string
  from: { address: string; name: string }
  to: string[]
  cc: string[]
  reply_to: string[]
  subject: string
  text: string
  html: string
  headers: { name: string; value: string }[]
  auto_reply: { detected: boolean; reason?: string }
  verdicts: { spam: string; virus: string; spf: string; dkim: string; dmarc: string }
  attachments: { filename: string; content_type: string; size: number }[]
  truncated: boolean
}

/** What a message.* event carries. Each recipient of a send has its own message id. */
export type MessageEvent = {
  message_id: string
  to?: string
  subject?: string
  metadata?: Record<string, string> | null
  recipients?: string[]
  reason?: string
  test?: boolean
}

export type WebhookEvent = { type: string; created_at?: string; data: Record<string, unknown> }

/**
 * Checks a Standard Webhooks signature and returns the event. Null when the signature is wrong or old.
 * Pass the raw request body, exactly as it arrived.
 */
export function readWebhook(payload: string, headers: Headers): WebhookEvent | null {
  const secret = env().OUTBOX_WEBHOOK_SECRET
  if (!secret) return null
  const id = headers.get('webhook-id')
  const timestamp = headers.get('webhook-timestamp')
  const signatures = headers.get('webhook-signature')
  if (!id || !timestamp || !signatures) return null
  const sentAt = Number(timestamp)
  if (!Number.isInteger(sentAt) || Math.abs(Date.now() / 1000 - sentAt) > 300) return null
  try {
    const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64')
    const expected = createHmac('sha256', key).update(`${id}.${timestamp}.${payload}`).digest()
    for (const candidate of signatures.split(' ')) {
      const [version, encoded] = candidate.split(',')
      if (version !== 'v1' || !encoded) continue
      const given = Buffer.from(encoded, 'base64')
      if (given.length === expected.length && timingSafeEqual(given, expected)) {
        const event = JSON.parse(payload) as unknown
        if (event && typeof event === 'object' && typeof (event as WebhookEvent).type === 'string') return event as WebhookEvent
        return null
      }
    }
  } catch (error) {
    log.warn('webhook.bad_signature', { from: 'outbox', error })
  }
  return null
}
