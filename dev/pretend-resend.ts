import { createHmac, randomUUID } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { now } from '../backend/src/lib/clock'

/** A stand-in for Resend: a mailbox you can read, with replies and bounces you can send back. */
export type SentMail = { id: string; at: string; from: string; to: string[]; cc: string[]; replyTo: string[]; subject: string; text: string; html: string; headers: Record<string, string>; key: string | null; attachments: { filename: string }[] }
export type ReceivedMail = { id: string; from: string; to: string[]; cc: string[]; subject: string; text: string; headers: Record<string, string> }

const list = (value: unknown): string[] => (Array.isArray(value) ? value : value ? [String(value)] : [])

export class PretendResend {
  sent: SentMail[] = []
  received = new Map<string, ReceivedMail>()
  private keys = new Map<string, { id: string; body: string }>()
  /** 'refuse' answers with an error. 'lose' accepts the email and then drops the connection, like a crash at the worst moment. */
  trouble: 'none' | 'refuse' | 'invalid' | 'lose' = 'none'

  constructor(readonly options: { baseUrl: string; webhook?: { url: string; secret: string } }) {}

  async handle(request: IncomingMessage, response: ServerResponse, path: string, body: string) {
    const reply = (status: number, data: unknown) => {
      response.writeHead(status, { 'content-type': 'application/json' })
      response.end(JSON.stringify(data))
    }
    if (request.method === 'POST' && path === '/emails') {
      if (this.trouble === 'refuse') return reply(500, { statusCode: 500, name: 'internal_server_error', message: 'Something went wrong' })
      const mail = JSON.parse(body) as Record<string, unknown>
      if (this.trouble === 'invalid' || !list(mail.to).every((a) => a.includes('@'))) return reply(422, { statusCode: 422, name: 'validation_error', message: 'Invalid `to` field.' })
      const key = (request.headers['idempotency-key'] as string | undefined) ?? null
      const known = key ? this.keys.get(key) : undefined
      if (known) return known.body === body ? reply(200, { id: known.id }) : reply(409, { statusCode: 409, name: 'invalid_idempotent_request', message: 'This key was used with a different payload' })
      const id = randomUUID()
      if (key) this.keys.set(key, { id, body })
      this.sent.unshift({ id, at: now().toISOString(), from: String(mail.from), to: list(mail.to), cc: list(mail.cc), replyTo: list(mail.reply_to), subject: String(mail.subject), text: String(mail.text ?? ''), html: String(mail.html ?? ''), headers: (mail.headers as Record<string, string>) ?? {}, key, attachments: (mail.attachments as { filename: string }[]) ?? [] })
      if (this.trouble === 'lose') return response.destroy()
      return reply(200, { id })
    }
    const receiving = path.match(/^\/emails\/receiving\/([\w-]+)$/)
    if (receiving) {
      const mail = this.received.get(receiving[1]!)
      if (!mail) return reply(404, { statusCode: 404, name: 'not_found', message: 'Email not found' })
      return reply(200, { object: 'email', id: mail.id, from: mail.from, to: mail.to, cc: mail.cc, bcc: [], reply_to: [], subject: mail.subject, text: mail.text, html: null, headers: mail.headers, message_id: `<${mail.id}@pretend>`, created_at: now().toISOString(), attachments: [], raw: { download_url: `${this.options.baseUrl}/raw/${mail.id}`, expires_at: now().toISOString() } })
    }
    const raw = path.match(/^\/raw\/([\w-]+)$/)
    if (raw && this.received.has(raw[1]!)) {
      const mail = this.received.get(raw[1]!)!
      response.writeHead(200, { 'content-type': 'message/rfc822' })
      return response.end(`From: ${mail.from}\r\nTo: ${mail.to.join(', ')}\r\nSubject: ${mail.subject}\r\n\r\n${mail.text}`)
    }
    return reply(404, { statusCode: 404, name: 'not_found', message: 'The requested endpoint does not exist' })
  }

  /** Somebody writes to us. */
  async receive(mail: Omit<ReceivedMail, 'id' | 'cc' | 'headers'> & { cc?: string[]; headers?: Record<string, string> }): Promise<{ id: string; status: number }> {
    const id = randomUUID()
    const full = { id, cc: [], headers: {}, ...mail }
    this.received.set(id, full)
    return { id, status: await this.webhook('email.received', { email_id: id, from: full.from, to: full.to, cc: full.cc, received_for: full.to, subject: full.subject, message_id: `<${id}@pretend>`, attachments: [] }) }
  }

  async webhook(type: string, data: Record<string, unknown>, { secret = this.options.webhook?.secret, eventId = `msg_${randomUUID()}` } = {}): Promise<number> {
    if (!this.options.webhook) return 0
    const payload = JSON.stringify({ type, created_at: now().toISOString(), data })
    const timestamp = String(Math.floor(Date.now() / 1000)) // The real time, whatever the stack's clock says
    const signature = createHmac('sha256', Buffer.from(secret!.replace(/^whsec_/, ''), 'base64')).update(`${eventId}.${timestamp}.${payload}`).digest('base64')
    const response = await fetch(this.options.webhook.url, { method: 'POST', headers: { 'content-type': 'application/json', 'svix-id': eventId, 'svix-timestamp': timestamp, 'svix-signature': `v1,${signature}` }, body: payload })
    return response.status
  }
}
