import { beforeEach, expect, it, vi } from 'vitest'
import { network } from '../../frontend/src/lib/network'

/** Rate limits count by network, so nobody may be able to pick their own. */
let sent = new Headers()
vi.mock('next/headers', () => ({ headers: async () => sent }))
beforeEach(() => void (sent = new Headers()))

it('believes the header Fly sets over one a visitor can write', async () => {
  sent = new Headers({ 'fly-client-ip': '203.0.113.7', 'x-real-ip': '1.2.3.4', 'x-forwarded-for': '1.2.3.4, 203.0.113.7' })
  expect(await network()).toBe('203.0.113.7')
})
it('doesn’t take a forwarded list on its own', async () => {
  sent = new Headers({ 'x-forwarded-for': ' 198.51.100.4 , 10.0.0.1' })
  expect(await network()).toBe('unknown')
})
it('puts everybody it can’t place in one bucket', async () => expect(await network()).toBe('unknown'))
