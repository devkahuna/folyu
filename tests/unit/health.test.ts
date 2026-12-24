import { afterAll, beforeEach, expect, it, vi } from 'vitest'

/**
 * /api/health is open to anybody, and its answer is four queries over the biggest tables. These say a burst costs the
 * database one read, and that a failure is never handed out twice because it was remembered.
 */
const reads = vi.fn()
vi.mock('../../backend/src/use-cases/health', () => ({ checkHealth: () => reads() }))

const healthy = { ok: true, staleSyncs: 0, stuckMessages: 0, failedSends: { failed: 0, sent: 0 } }
const level = process.env.LOG_LEVEL

/** A fresh copy of the endpoint each time, so one test's remembered answer doesn't settle the next one */
const fresh = async () => (await import('../../backend/src/http/health')).GET

beforeEach(() => {
  process.env.LOG_LEVEL = 'silent'
  vi.resetModules()
  reads.mockReset().mockResolvedValue(healthy)
})
afterAll(() => {
  if (level === undefined) delete process.env.LOG_LEVEL
  else process.env.LOG_LEVEL = level
})

it('answers a burst of checks from one read of the database', async () => {
  const GET = await fresh()
  const answers = await Promise.all([GET(), GET(), GET(), GET(), GET()])
  expect(answers.map((a) => a.status)).toEqual([200, 200, 200, 200, 200])
  expect(await answers[0]!.json()).toEqual(healthy)
  expect(reads).toHaveBeenCalledTimes(1)
})

it('answers a monitor asking again a moment later from the same read, and reads again after ten seconds', async () => {
  const GET = await fresh()
  await GET()
  await GET()
  expect(reads).toHaveBeenCalledTimes(1)
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(Date.now() + 11_000)
  try {
    await GET()
    expect(reads).toHaveBeenCalledTimes(2)
  } finally {
    vi.useRealTimers()
  }
})

it('says the database is gone at once, and doesn’t keep saying it once it is back', async () => {
  const GET = await fresh()
  reads.mockRejectedValueOnce(new Error('no database'))
  const down = await GET()
  expect(down.status).toBe(503)
  expect(await down.json()).toEqual({ ok: false, database: false })
  const back = await GET()
  expect(back.status).toBe(200)
  expect(reads).toHaveBeenCalledTimes(2)
})

it('passes on a workspace it is unhappy about, with a status an uptime check will not miss', async () => {
  const GET = await fresh()
  reads.mockResolvedValueOnce({ ...healthy, ok: false, stuckMessages: 3 })
  const answer = await GET()
  expect(answer.status).toBe(503)
  expect(await answer.json()).toMatchObject({ ok: false, stuckMessages: 3 })
  expect(answer.headers.get('Cache-Control')).toBe('no-store')
})
