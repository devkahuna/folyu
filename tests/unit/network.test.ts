import { beforeEach, expect, it, vi } from 'vitest'
import { network } from '../../frontend/src/lib/network'

/** Rate limits count by network, so nobody may be able to pick their own. */
let sent = new Headers()
vi.mock('next/headers', () => ({ headers: async () => sent }))
beforeEach(() => void (sent = new Headers()))

it('believes the header Vercel sets over the one a visitor can write', async () => {
  sent = new Headers({ 'x-real-ip': '203.0.113.7', 'x-forwarded-for': '1.2.3.4, 203.0.113.7' })
  expect(await network()).toBe('203.0.113.7')
})
it('takes the first address where there is only a list', async () => {
  sent = new Headers({ 'x-forwarded-for': ' 198.51.100.4 , 10.0.0.1' })
  expect(await network()).toBe('198.51.100.4')
})
it('puts everybody it can’t place in one bucket', async () => expect(await network()).toBe('unknown'))
