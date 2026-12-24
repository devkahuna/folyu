import { Resend } from 'resend'
import type { Outgoing } from '../../db/schema'
import { env, features } from '../../lib/env'
import { log } from '../../lib/log'

/**
 * The only code that talks to Resend. Open and click tracking stay off: they're set per domain, and docs/launch.md says so.
 * RESEND_BASE_URL points it at dev/'s stand-in on your own machine. It's passed here, and not left to the package to find
 * in the environment by itself, so that what the app talks to is one of our own settings and never a surprise.
 */
const resend = () => {
  const e = env()
  return new Resend(e.RESEND_API_KEY, e.RESEND_BASE_URL ? { baseUrl: e.RESEND_BASE_URL } : {})
}

export type Attachment = { filename: string; content: string; contentType: string }
export type SendResult =
  | { ok: true; id: string | null; repeated?: boolean }
  /** retry: nothing went out, or we can't tell. Trying again with the same key is safe. rejected: it never will. */
  | { ok: false; kind: 'retry' | 'rejected'; reason: string }

const FOR_GOOD = new Set(['validation_error', 'missing_required_field', 'invalid_parameter', 'invalid_attachment', 'invalid_idempotency_key', 'not_found', 'method_not_allowed'])

export async function sendEmail(mail: Outgoing & { attachments?: Attachment[] }, idempotencyKey: string): Promise<SendResult> {
  if (!features().email) return { ok: false, kind: 'retry', reason: 'Email isn’t set up yet' }
  try {
    const { data, error } = await resend().emails.send(
      {
        from: mail.from,
        to: mail.to,
        ...(mail.cc.length ? { cc: mail.cc } : {}),
        ...(mail.replyTo.length ? { replyTo: mail.replyTo } : {}),
        subject: mail.subject,
        text: mail.text,
        html: mail.html,
        headers: mail.headers,
        ...(mail.attachments?.length ? { attachments: mail.attachments } : {}),
      },
      { idempotencyKey },
    )
    if (data) return { ok: true, id: data.id }
    // The same key was used for a different text, so an earlier try did get through. It must not go again.
    if (error.name === 'invalid_idempotent_request') return { ok: true, id: null, repeated: true }
    log.warn('email.not_sent', { name: error.name, status: error.statusCode })
    return { ok: false, kind: FOR_GOOD.has(error.name) ? 'rejected' : 'retry', reason: error.name }
  } catch (error) {
    log.warn('email.not_sent', { error })
    return { ok: false, kind: 'retry', reason: 'network' }
  }
}

export type ReceivedEmail = { from: string; to: string[]; cc: string[]; replyTo: string[]; subject: string; text: string; headers: Record<string, string>; rawUrl: string | null }

export async function getReceivedEmail(id: string): Promise<ReceivedEmail> {
  const { data, error } = await resend().emails.receiving.get(id)
  if (!data) throw new Error(`Resend couldn’t give us the message: ${error.name}`)
  return {
    from: data.from,
    to: data.to,
    cc: data.cc ?? [],
    replyTo: data.reply_to ?? [],
    subject: data.subject,
    text: data.text ?? (data.html ?? '').replace(/<(style|script)[\s\S]*?<\/\1>/gi, '').replace(/<br\s*\/?>|<\/p>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim(),
    headers: Object.fromEntries(Object.entries(data.headers ?? {}).map(([k, v]) => [k.toLowerCase(), String(v)])),
    rawUrl: data.raw?.download_url ?? null,
  }
}

export type WebhookEvent = { type: string; data: Record<string, unknown> }
/** Null when the signature is wrong. */
export function readWebhook(payload: string, headers: Headers): WebhookEvent | null {
  const secret = env().RESEND_WEBHOOK_SECRET
  if (!secret) return null
  try {
    return resend().webhooks.verify({
      payload,
      headers: { id: headers.get('svix-id') ?? '', timestamp: headers.get('svix-timestamp') ?? '', signature: headers.get('svix-signature') ?? '' },
      webhookSecret: secret,
    }) as unknown as WebhookEvent
  } catch {
    return null
  }
}
