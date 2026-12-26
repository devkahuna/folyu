import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { LINK, type DraftInput } from '../../backend/src/domain/draft'
import { writeTemplate } from '../../backend/src/domain/templates'
import { generateDraft } from '../../backend/src/integrations/model'

/** The part that talks to a language model, against a server that answers what the test tells it to. */
type Asked = { path: string; key: string | undefined; body: { model: string; messages: { role: string; content: string }[]; response_format?: { type: string } } }
let answer: { status?: number; text: string } | 'silence'
let byModel: Record<string, { status?: number; text: string } | 'silence'> = {}
let asked: Asked[] = []
const server = createServer((request, response) => {
  let body = ''
  request.on('data', (chunk: Buffer) => (body += chunk))
  request.on('end', () => {
    const parsed = JSON.parse(body) as Asked['body']
    asked.push({ path: request.url!, key: request.headers.authorization, body: parsed })
    const given = byModel[parsed.model] ?? answer
    if (given === 'silence') return
    response.writeHead(given.status ?? 200, { 'content-type': 'application/json' }).end(given.text)
  })
})
const says = (content: string) => ({ text: JSON.stringify({ choices: [{ message: { content } }] }) })
const writes = (extra: string, more: { subject?: string; link?: string } = {}) => says(JSON.stringify({ subject: more.subject ?? 'Invoice #1042, Phase 2 identity', body: `Hi Dana,\n\nBumping invoice #1042 for the Phase 2 identity work ($6,800, due December 30). ${extra}\n\n${more.link ?? LINK}\n\nThanks,\nMaya` }))

const input: DraftInput = {
  company: 'Fieldwork', signoff: 'Maya', contact: 'Dana', client: 'Acme', invoice: '#1042', project: 'Phase 2 identity',
  facts: { amount: '$6,800', daysLate: 12, payBy: null },
  paidSoFar: null, dueDate: 'December 30', step: 1, tone: 'friendly', kind: 'sequence', promised: null, history: [], usualPayDay: null,
  canPauseWork: false, lateFeePolicy: null, examples: ['Hey Sam, quick one about last month’s invoice.'], edits: [{ before: 'Kindly remit.', after: 'Could you pay it?' }], today: '2027-01-11',
}
const template = { draft: writeTemplate(input), source: 'template' }

beforeAll(async () => {
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready))
})
beforeEach(() => {
  asked = []
  byModel = {}
  for (const name of ['LLM_FALLBACK_API_KEY', 'LLM_FALLBACK_MODEL', 'LLM_FALLBACK_BASE_URL', 'LLM_FALLBACK_PROVIDER_NAME']) delete process.env[name]
  Object.assign(process.env, { LLM_API_KEY: 'test-key', LLM_MODEL: 'test-model', LLM_BASE_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1/` })
})
afterAll(() => {
  for (const name of ['LLM_API_KEY', 'LLM_MODEL', 'LLM_BASE_URL', 'LLM_FALLBACK_API_KEY', 'LLM_FALLBACK_MODEL', 'LLM_FALLBACK_BASE_URL', 'LLM_FALLBACK_PROVIDER_NAME']) delete process.env[name]
  server.closeAllConnections()
  server.close()
})

describe('a draft from a language model', () => {
  it('is used when it’s good, and is asked for with the facts and the owner’s own voice', async () => {
    answer = writes('Is anything blocked on your end that I can clear?')
    expect(await generateDraft(input)).toMatchObject({ source: 'model', draft: { subject: 'Invoice #1042, Phase 2 identity', body: expect.stringContaining('Is anything blocked on your end') } })
    expect(asked).toHaveLength(1)
    expect(asked[0]).toMatchObject({ path: '/v1/chat/completions', key: 'Bearer test-key', body: { model: 'test-model', response_format: { type: 'json_object' } } })
    const brief = asked[0]!.body.messages[1]!.content
    for (const fact of ['#1042', '$6,800', 'December 30', 'Days late: 12', 'quick one about last month’s invoice', 'Could you pay it?']) expect(brief).toContain(fact)
    // It isn't told who to write to, only what to call them
    expect(JSON.stringify(asked[0]!.body)).not.toContain('@')
  })

  it.each([
    ['threatens', writes('If not, we will report to credit bureaus.')],
    ['makes up a date', writes('Please pay by January 15.')],
    ['makes up an amount', writes('The total is now $6,900.')],
    ['leaves out the link', writes('Is anything blocked?', { link: 'Click below.' })],
    ['isn’t in the shape we asked for', says('Sure! Here’s a friendly email for Dana.')],
    ['is empty', says('')],
    ['is an error', { status: 429, text: '{"error":"slow down"}' }],
    ['isn’t JSON at all', { text: '<html>Bad gateway</html>' }],
  ])('is replaced by a template when it %s', async (_, given) => {
    answer = given
    expect(await generateDraft(input)).toEqual(template)
    expect(asked).toHaveLength(1)
  })

  it('says in the log what the model’s server answered, and nothing the model wrote', async () => {
    const lines: string[] = []
    const say = vi.spyOn(console, 'error').mockImplementation((line: string) => void lines.push(line))
    answer = { status: 401, text: '{"error":"bad key"}' }
    await generateDraft(input)
    answer = says('Dear Dana, you owe us')
    await generateDraft(input)
    say.mockRestore()
    expect(lines.join('')).toContain('The model answered 401')
    expect(lines.join('')).not.toMatch(/Dana|test-key/)
  })

  it('is given up on after ten seconds', async () => {
    answer = 'silence'
    const wait = AbortSignal.timeout.bind(AbortSignal)
    const limit = vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => wait(60)) // The test doesn't sit it out
    expect(await generateDraft(input)).toEqual(template)
    expect(limit).toHaveBeenCalledWith(10_000)
    limit.mockRestore()
  })

  it('uses the fallback when the main provider fails, and reports which one wrote it', async () => {
    process.env.LLM_BASE_URL = 'http://127.0.0.1:1/v1/'
    Object.assign(process.env, {
      LLM_FALLBACK_API_KEY: 'fallback-key',
      LLM_FALLBACK_MODEL: 'gpt-6-luna',
      LLM_FALLBACK_BASE_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1/`,
    })
    answer = writes('Is anything blocked on your end that I can clear?')
    expect(await generateDraft(input)).toMatchObject({ source: 'model', provider: 'fallback', draft: { subject: 'Invoice #1042, Phase 2 identity' } })
    expect(asked).toHaveLength(1)
    expect(asked[0]).toMatchObject({ key: 'Bearer fallback-key', body: { model: 'gpt-6-luna', response_format: { type: 'json_object' } } })
  })

  it('falls back when the main draft breaks a rule', async () => {
    process.env.LLM_MODEL = 'main-model'
    Object.assign(process.env, {
      LLM_FALLBACK_API_KEY: 'fallback-key',
      LLM_FALLBACK_MODEL: 'gpt-6-luna',
      LLM_FALLBACK_BASE_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1/`,
    })
    byModel = {
      'main-model': writes('If not, we will report to credit bureaus.'),
      'gpt-6-luna': writes('Is anything blocked on your end that I can clear?'),
    }
    expect(await generateDraft(input)).toMatchObject({ source: 'model', provider: 'fallback', draft: { body: expect.stringContaining('Is anything blocked') } })
    expect(asked.map((request) => request.body.model)).toEqual(['main-model', 'gpt-6-luna'])
  })

  it('can test the fallback on its own, as launch:check does', async () => {
    Object.assign(process.env, {
      LLM_FALLBACK_API_KEY: 'fallback-key',
      LLM_FALLBACK_MODEL: 'gpt-6-luna',
      LLM_FALLBACK_BASE_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1/`,
    })
    answer = writes('Is anything blocked on your end that I can clear?')
    expect(await generateDraft(input, { only: 'fallback' })).toMatchObject({ source: 'model', provider: 'fallback' })
    expect(asked).toHaveLength(1)
    expect(asked[0]!.body.model).toBe('gpt-6-luna')
  })

  it('is never asked for without a key', async () => {
    process.env.LLM_API_KEY = ''
    expect(await generateDraft(input)).toEqual(template)
    expect(asked).toHaveLength(0)
  })
})
