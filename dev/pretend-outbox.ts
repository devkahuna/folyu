import { createHmac, randomUUID } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { now } from '../backend/src/lib/clock'

/** A stand-in for Outbox Stack: a mailbox you can read, with replies and bounces you can send back. */
export type SentMail = { id: string; at: string; from: string; to: string[]; cc: string[]; replyTo: string[]; subject: string; text: string; html: string; headers: Record<string, string>; key: string | null; metadata: Record<string, string> | null; attachments: { filename: string }[] }
export type ReceivedMail = { from: string; to: string[]; cc?: string[]; replyTo?: string[]; subject: string; text?: string; html?: string; headers?: Record<string, string>; attachments?: { filename: string; content_type?: string; size?: number }[] }
export type InboundData = {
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
  header_message_id: string
  in_reply_to: string
  references: string[]
  auto_reply: { detected: boolean; reason?: string }
  verdicts: { spam: string; virus: string; spf: string; dkim: string; dmarc: string }
  attachments: { filename: string; content_type: string; size: number }[]
  truncated: boolean
}

const list = (value: unknown): string[] => (Array.isArray(value) ? value.map(String) : value ? [String(value)] : [])
const named = (value: string) => {
  const match = value.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/)
  return match ? { name: match[1]!.trim(), address: match[2]!.trim() } : { name: '', address: value.trim() }
}

/** What the vendor's auto_reply flag would say, from the headers it checks. */
function machineSent(headers: Record<string, string>): { detected: boolean; reason?: string } {
  const h = (name: string) => headers[name]?.trim().toLowerCase()
  const auto = h('auto-submitted')
  if (auto && auto !== 'no') return { detected: true, reason: 'auto_submitted' }
  if (h('x-autoreply') || h('x-autorespond') || h('x-autoresponder')) return { detected: true, reason: 'x_autoreply' }
  const suppress = h('x-auto-response-suppress') ?? ''
  if (/^(all|oof|autoreply)$/.test(suppress)) return { detected: true, reason: 'ms_auto_response' }
  if (['bulk', 'junk', 'list', 'auto_reply'].includes(h('precedence') ?? '')) return { detected: true, reason: 'precedence' }
  if (h('return-path') === '<>' || h('content-type')?.startsWith('multipart/report')) return { detected: true, reason: 'bounce' }
  if (h('list-id') || h('list-unsubscribe')) return { detected: true, reason: 'mailing_list' }
  return { detected: false }
}

export class PretendOutbox {
  sent: SentMail[] = []
  /** 'refuse' answers with an error. 'lose' accepts the email and then drops the connection, like a crash at the worst moment. */
  trouble: 'none' | 'refuse' | 'invalid' | 'lose' = 'none'
  byId = new Map<string, SentMail>()
  private keys = new Map<string, { id: string; body: string }>()

  constructor(readonly options: { baseUrl: string; webhook?: { url: string; secret: string }; replyDomain?: string }) {}

  async handle(request: IncomingMessage, response: ServerResponse, path: string, body: string) {
    const reply = (status: number, data: unknown) => {
      response.writeHead(status, { 'content-type': 'application/json' })
      response.end(JSON.stringify(data))
    }
    if (request.method === 'POST' && path === '/v1/messages') {
      if (this.trouble === 'refuse') return reply(500, { error: 'Something went wrong', code: 'internal_error', request_id: 'req_pretend' })
      let mail: Record<string, unknown>
      try {
        mail = JSON.parse(body) as Record<string, unknown>
      } catch {
        return reply(400, { error: 'The body is not JSON', code: 'invalid_request', request_id: 'req_pretend' })
      }
      if (this.trouble === 'invalid' || !list(mail.to).every((a) => a.includes('@'))) return reply(422, { error: 'Invalid `to` field', code: 'invalid_request', request_id: 'req_pretend' })
      const key = (request.headers['idempotency-key'] as string | undefined) ?? null
      const known = key ? this.keys.get(key) : undefined
      if (known) {
        if (known.body !== body) return reply(409, { error: 'This key was used with different details', code: 'conflict', request_id: 'req_pretend' })
        const original = this.byId.get(known.id)
        return reply(200, { id: known.id, status: 'queued', duplicate: true, recipients: recipientsOf(original) })
      }
      const to = list(mail.to)
      const cc = list(mail.cc)
      const recipients = [...to, ...cc].map((email) => ({ email, id: randomUUID(), status: 'queued', duplicate: false }))
      const id = recipients[0]?.id ?? randomUUID()
      if (key) this.keys.set(key, { id, body })
      const from = String(mail.from)
      const sent: SentMail = {
        id,
        at: now().toISOString(),
        from: mail.fromName ? `"${String(mail.fromName)}" <${from}>` : from,
        to,
        cc,
        replyTo: mail.replyTo ? [String(mail.replyTo)] : [],
        subject: String(mail.subject ?? ''),
        text: String(mail.text ?? ''),
        html: String(mail.html ?? ''),
        headers: (mail.headers as Record<string, string>) ?? {},
        key,
        metadata: (mail.metadata as Record<string, string>) ?? null,
        attachments: (mail.attachments as { filename: string }[]) ?? [],
      }
      this.sent.unshift(sent)
      this.byId.set(id, sent)
      if (this.trouble === 'lose') return response.destroy()
      return reply(202, { id, status: 'queued', duplicate: false, recipients })
    }
    if (request.method === 'GET' && path === '/v1/org') return reply(403, { error: 'This key cannot do this', code: 'forbidden', request_id: 'req_pretend' })
    if (request.method === 'GET' && path === '/v1/inbound/domains') {
      const host = this.options.replyDomain
      return reply(200, { domains: host ? [{ id: 'pretend', hostname: host, domain: host.split('.').slice(-2).join('.'), status: 'active', mx_checked_at: now().toISOString(), last_received_at: null, created_at: now().toISOString(), records: [{ type: 'MX', name: host, value: 'inbound-smtp.eu-west-2.amazonaws.com', priority: 10, found: true }] }] : [] })
    }
    if (request.method === 'GET' && path.startsWith('/v1/messages')) {
      return reply(200, { messages: this.sent.map((m) => ({ id: m.id, stream: 'transactional', to_email: m.to[0] ?? '', subject: m.subject, status: 'sent', created_at: m.at })), next: null })
    }
    return reply(404, { error: 'The requested endpoint does not exist', code: 'not_found', request_id: 'req_pretend' })
  }

  /** Somebody writes to us. The event is built the way Outbox Stack builds one. */
  async receive(mail: ReceivedMail): Promise<{ id: string; status: number; event: { type: 'email.received'; created_at: string; data: InboundData } }> {
    const id = randomUUID()
    const headers = mail.headers ?? {}
    const lower = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]))
    const from = named(mail.from)
    const data: InboundData = {
      inbound_id: id,
      received_at: now().toISOString(),
      from: { address: from.address.toLowerCase(), name: from.name },
      to: mail.to,
      cc: mail.cc ?? [],
      reply_to: mail.replyTo ?? [],
      subject: mail.subject,
      text: mail.text ?? '',
      html: mail.html ?? '',
      headers: Object.entries(headers).map(([name, value]) => ({ name, value })),
      header_message_id: `<${id}@pretend>`,
      in_reply_to: '',
      references: [],
      auto_reply: machineSent(lower),
      verdicts: { spam: 'PASS', virus: 'PASS', spf: 'PASS', dkim: 'PASS', dmarc: 'PASS' },
      attachments: (mail.attachments ?? []).map((a) => ({ filename: a.filename, content_type: a.content_type ?? 'application/octet-stream', size: a.size ?? 0 })),
      truncated: false,
    }
    const status = await this.webhook('email.received', data as unknown as Record<string, unknown>)
    return { id, status, event: { type: 'email.received', created_at: now().toISOString(), data } }
  }

  /** A hard bounce for a message we sent. */
  bounce(mail: SentMail, to = mail.to[0]): Promise<number> {
    return this.webhook('message.bounced', { ...feedback(mail, to), bounce_type: 'hard', bounce_subtype: 'General', diagnostic: '550 5.1.1 The address doesn’t exist', suppressed: true })
  }

  /** The recipient marked the message as spam. */
  complain(mail: SentMail, to = mail.to[0]): Promise<number> {
    return this.webhook('message.complained', feedback(mail, to))
  }

  async webhook(type: string, data: Record<string, unknown>, { secret = this.options.webhook?.secret, eventId = `evt_${randomUUID()}` } = {}): Promise<number> {
    if (!this.options.webhook) return 0
    const payload = JSON.stringify({ type, created_at: now().toISOString(), data })
    const timestamp = String(Math.floor(Date.now() / 1000)) // The real time, whatever the stack's clock says
    const signature = createHmac('sha256', Buffer.from(secret!.replace(/^whsec_/, ''), 'base64')).update(`${eventId}.${timestamp}.${payload}`).digest('base64')
    const response = await fetch(this.options.webhook.url, { method: 'POST', headers: { 'content-type': 'application/json', 'webhook-id': eventId, 'webhook-timestamp': timestamp, 'webhook-signature': `v1,${signature}` }, body: payload })
    return response.status
  }
}

const feedback = (mail: SentMail, to: string | undefined) => ({
  message_id: mail.id,
  to,
  subject: mail.subject,
  stream: 'transactional',
  campaign_id: null,
  metadata: mail.metadata,
  recipients: mail.to,
  occurred_at: now().toISOString(),
})
const recipientsOf = (mail: SentMail | undefined) => (mail ? [...mail.to, ...mail.cc].map((email) => ({ email, id: mail.id, status: 'queued', duplicate: true })) : [])
