import { createHmac } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest'
import type { Outgoing } from '../../backend/src/db/schema'
import { readWebhook, sendEmail } from '../../backend/src/integrations/email/send'

/**
 * `npm run stack` and the database tests send email to dev/'s stand-in, and OUTBOX_BASE_URL is the setting that says
 * where that is. It is passed to Outbox Stack from our own settings rather than left for the client to find in the
 * environment by itself, so what the app talks to is declared, trimmed and checked like every other setting.
 */
let server: Server
let base = ''
let trouble: 'none' | 'refuse' | 'invalid' | 'conflict' = 'none'
let duplicate = false
const asked: { path: string; key: string | null; auth: string; body: Record<string, unknown> }[] = []
const webhookSecret = `whsec_${Buffer.from('outbox test webhook secret').toString('base64')}`

const mail: Outgoing = {
  from: '"Maya Cole (Fieldwork) via Folyu" <hello@mail.test>',
  to: ['dana@acme.test'],
  cc: [],
  replyTo: ['maya@fieldwork.test'],
  subject: 'Invoice #1042, Phase 2 identity',
  text: 'Hi Dana, $6,800 is 12 days late.',
  html: '<p>Hi Dana, $6,800 is 12 days late.</p>',
  headers: {},
  metadata: { message: 'm-1' },
}
const NAMES = ['OUTBOX_API_KEY', 'OUTBOX_BASE_URL', 'OUTBOX_WEBHOOK_SECRET', 'FROM_ADDRESS', 'LOG_LEVEL']
const saved = Object.fromEntries(NAMES.map((name) => [name, process.env[name]]))

beforeAll(async () => {
  server = createServer((request, response) => {
    let body = ''
    request.on('data', (chunk) => (body += chunk))
    request.on('end', () => {
      const replied = (status: number, data: unknown) => {
        response.writeHead(status, { 'content-type': 'application/json' })
        response.end(JSON.stringify(data))
      }
      if (trouble === 'refuse') return replied(500, { error: 'Something went wrong', code: 'internal_error', request_id: 'req_1' })
      if (trouble === 'invalid') return replied(422, { error: 'Invalid `to` field', code: 'invalid_request', request_id: 'req_1' })
      if (trouble === 'conflict') return replied(409, { error: 'This key was used with different details', code: 'conflict', request_id: 'req_1' })
      asked.push({ path: request.url ?? '', key: (request.headers['idempotency-key'] as string | undefined) ?? null, auth: String(request.headers.authorization ?? ''), body: JSON.parse(body) as Record<string, unknown> })
      return replied(202, { id: 'a-made-up-id', status: 'queued', duplicate, recipients: [{ email: 'dana@acme.test', id: 'a-made-up-id', status: 'queued', duplicate }] })
    })
  })
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  Object.assign(process.env, { LOG_LEVEL: 'silent', OUTBOX_API_KEY: 'mk_live_key_for_this_test', FROM_ADDRESS: 'hello@mail.test', OUTBOX_BASE_URL: base, OUTBOX_WEBHOOK_SECRET: webhookSecret })
})
afterAll(() => {
  for (const name of NAMES) {
    if (saved[name] === undefined) delete process.env[name]
    else process.env[name] = saved[name]
  }
  server.closeAllConnections()
  server.close()
})
beforeEach(() => {
  trouble = 'none'
  duplicate = false
  asked.length = 0
  process.env.OUTBOX_BASE_URL = base
})

it('sends to wherever OUTBOX_BASE_URL says, which is how the stand-in gets every message', async () => {
  expect(await sendEmail(mail, 'message-1')).toEqual({ ok: true, id: 'a-made-up-id' })
  expect(asked).toHaveLength(1)
  expect(asked[0]).toMatchObject({ path: '/v1/messages', key: 'message-1', auth: 'Bearer mk_live_key_for_this_test' })
  expect(asked[0]!.body).toMatchObject({
    from: 'hello@mail.test',
    fromName: 'Maya Cole (Fieldwork) via Folyu',
    to: 'dana@acme.test',
    replyTo: 'maya@fieldwork.test',
    subject: mail.subject,
    text: mail.text,
    metadata: { message: 'm-1' },
  })
})

it('trims the setting, so a value pasted with a stray space still sends instead of quietly failing', async () => {
  process.env.OUTBOX_BASE_URL = `  ${base}  `
  expect(await sendEmail(mail, 'message-2')).toEqual({ ok: true, id: 'a-made-up-id' })
  expect(asked).toHaveLength(1)
})

it('takes a repeated idempotency key as already sent, not as another email', async () => {
  duplicate = true
  expect(await sendEmail(mail, 'message-3')).toEqual({ ok: true, id: 'a-made-up-id', repeated: true })
  trouble = 'conflict'
  expect(await sendEmail(mail, 'message-4')).toEqual({ ok: true, id: null, repeated: true })
})

it('sends nothing at all while the email settings are missing, and says it is worth trying again', async () => {
  delete process.env.OUTBOX_API_KEY
  try {
    expect(await sendEmail(mail, 'message-5')).toEqual({ ok: false, kind: 'retry', reason: 'Email isn’t set up yet' })
    expect(asked).toHaveLength(0)
  } finally {
    process.env.OUTBOX_API_KEY = 'mk_live_key_for_this_test'
  }
})

it('says a message that can never go is finished with, so the owner gets it back, and one that might go is retried', async () => {
  trouble = 'invalid'
  expect(await sendEmail(mail, 'message-6')).toEqual({ ok: false, kind: 'rejected', reason: 'invalid_request' })
  trouble = 'refuse'
  expect(await sendEmail(mail, 'message-7')).toEqual({ ok: false, kind: 'retry', reason: 'internal_error' })
})

it('trusts a webhook only when its signature is right and its timestamp is fresh', () => {
  const payload = JSON.stringify({ type: 'email.received', data: { inbound_id: 'in-1' } })
  const id = 'evt_1'
  const timestamp = String(Math.floor(Date.now() / 1000))
  const signature = createHmac('sha256', Buffer.from(webhookSecret.replace(/^whsec_/, ''), 'base64')).update(`${id}.${timestamp}.${payload}`).digest('base64')
  const signed = new Headers({ 'webhook-id': id, 'webhook-timestamp': timestamp, 'webhook-signature': `v1,${signature}` })
  expect(readWebhook(payload, signed)).toMatchObject({ type: 'email.received', data: { inbound_id: 'in-1' } })
  expect(readWebhook(payload, new Headers({ ...Object.fromEntries(signed), 'webhook-signature': 'v1,AAAA' }))).toBeNull()
  const stale = String(Math.floor(Date.now() / 1000) - 301)
  const oldSignature = createHmac('sha256', Buffer.from(webhookSecret.replace(/^whsec_/, ''), 'base64')).update(`${id}.${stale}.${payload}`).digest('base64')
  expect(readWebhook(payload, new Headers({ 'webhook-id': id, 'webhook-timestamp': stale, 'webhook-signature': `v1,${oldSignature}` }))).toBeNull()
})
