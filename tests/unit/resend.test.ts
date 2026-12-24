import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest'
import type { Outgoing } from '../../backend/src/db/schema'
import { sendEmail } from '../../backend/src/integrations/email/send'

/**
 * `npm run stack` and the database tests send email to dev/'s stand-in, and RESEND_BASE_URL is the setting that says
 * where that is. It is passed to Resend from our own settings rather than left for the package to find in the
 * environment by itself, so what the app talks to is declared, trimmed and checked like every other setting.
 */
let server: Server
let base = ''
let trouble: 'none' | 'refuse' | 'invalid' = 'none'
const asked: { path: string; key: string | null; auth: string; body: Record<string, unknown> }[] = []

const mail: Outgoing = {
  from: '"Maya Cole (Fieldwork) via Folyu" <hello@mail.test>',
  to: ['dana@acme.test'],
  cc: [],
  replyTo: ['maya@fieldwork.test'],
  subject: 'Invoice #1042, Phase 2 identity',
  text: 'Hi Dana, $6,800 is 12 days late.',
  html: '<p>Hi Dana, $6,800 is 12 days late.</p>',
  headers: {},
}
const NAMES = ['RESEND_API_KEY', 'RESEND_BASE_URL', 'FROM_ADDRESS', 'LOG_LEVEL']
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
      if (trouble === 'refuse') return replied(500, { statusCode: 500, name: 'internal_server_error', message: 'Something went wrong' })
      if (trouble === 'invalid') return replied(422, { statusCode: 422, name: 'validation_error', message: 'Invalid `to` field.' })
      asked.push({ path: request.url ?? '', key: (request.headers['idempotency-key'] as string | undefined) ?? null, auth: String(request.headers.authorization ?? ''), body: JSON.parse(body) as Record<string, unknown> })
      return replied(200, { id: 'a-made-up-id' })
    })
  })
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  Object.assign(process.env, { LOG_LEVEL: 'silent', RESEND_API_KEY: 're_test_key_for_this_test', FROM_ADDRESS: 'hello@mail.test', RESEND_BASE_URL: base })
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
  asked.length = 0
  process.env.RESEND_BASE_URL = base
})

it('sends to wherever RESEND_BASE_URL says, which is how the stand-in gets every message', async () => {
  expect(await sendEmail(mail, 'message-1')).toEqual({ ok: true, id: 'a-made-up-id' })
  expect(asked).toHaveLength(1)
  expect(asked[0]).toMatchObject({ path: '/emails', key: 'message-1', auth: 'Bearer re_test_key_for_this_test' })
  expect(asked[0]!.body).toMatchObject({ from: mail.from, to: ['dana@acme.test'], subject: mail.subject, text: mail.text })
})

it('trims the setting, so a value pasted with a stray space still sends instead of quietly failing', async () => {
  process.env.RESEND_BASE_URL = `  ${base}  `
  expect(await sendEmail(mail, 'message-2')).toEqual({ ok: true, id: 'a-made-up-id' })
  expect(asked).toHaveLength(1)
})

it('sends nothing at all while the email settings are missing, and says it is worth trying again', async () => {
  delete process.env.RESEND_API_KEY
  try {
    expect(await sendEmail(mail, 'message-3')).toEqual({ ok: false, kind: 'retry', reason: 'Email isn’t set up yet' })
    expect(asked).toHaveLength(0)
  } finally {
    process.env.RESEND_API_KEY = 're_test_key_for_this_test'
  }
})

it('says a message that can never go is finished with, so the owner gets it back, and one that might go is retried', async () => {
  trouble = 'invalid'
  expect(await sendEmail(mail, 'message-4')).toEqual({ ok: false, kind: 'rejected', reason: 'validation_error' })
  trouble = 'refuse'
  expect(await sendEmail(mail, 'message-5')).toEqual({ ok: false, kind: 'retry', reason: 'internal_server_error' })
})
