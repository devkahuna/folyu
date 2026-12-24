import { randomBytes } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { blind, decrypt, encrypt, randomId, readKey, same, sign } from '../../backend/src/lib/crypto'
import { newPageToken, pageUrl, readPageToken, readReplyAddress, readStopToken, replyAddress, stopUrl } from '../../backend/src/lib/links'

/** The one key behind every owner's Stripe key, every client page and every stop link. */
const saved = process.env.ENCRYPTION_KEY
const KEY = randomBytes(32).toString('base64')
beforeAll(() => void (process.env.ENCRYPTION_KEY = KEY))
afterAll(() => {
  if (saved === undefined) delete process.env.ENCRYPTION_KEY
  else process.env.ENCRYPTION_KEY = saved
})

const PAGE = randomId(16)
const OTHER_PAGE = randomId(16)
const tokenIn = (url: string) => url.split('/stop/')[1]!

describe('the key that is read from a setting', () => {
  it('reads 32 bytes, written either way, and says how to make one when it isn’t', () => {
    expect(readKey(randomBytes(32).toString('base64')).length).toBe(32)
    expect(readKey(randomBytes(32).toString('hex')).length).toBe(32)
    expect(() => readKey(randomBytes(16).toString('base64'))).toThrow(/openssl rand -base64 32/)
    expect(() => readKey('')).toThrow(/openssl rand -base64 32/)
    expect(() => readKey('too short')).toThrow(/32 bytes/)
  })
})

describe('an owner’s Stripe key, sealed', () => {
  // Deliberately not shaped like a real key: tests/unit/structure.test.ts fails the build for anything that is
  const secret = 'a-restricted-stripe-key-as-the-owner-pastes-it'

  it('comes back exactly as it went in, and is not in the sealed value', () => {
    const sealed = encrypt(secret, 'workspace-a')
    expect(sealed.startsWith('v1.')).toBe(true)
    expect(sealed).not.toContain(secret)
    expect(decrypt(sealed, 'workspace-a')).toBe(secret)
  })

  it('looks different every time, so the same key can’t be spotted by comparing rows', () => {
    expect(encrypt(secret, 'workspace-a')).not.toBe(encrypt(secret, 'workspace-a'))
  })

  it('can’t be opened in another workspace’s row', () => {
    const sealed = encrypt(secret, 'workspace-a')
    expect(() => decrypt(sealed, 'workspace-b')).toThrow()
    expect(() => decrypt(sealed, '')).toThrow()
  })

  it('can’t be opened once it has been changed', () => {
    const sealed = encrypt(secret, 'workspace-a')
    const [version, iv, tag, body] = sealed.split('.')
    const flip = (part: string) => `${part.slice(0, 4)}${part[4] === 'A' ? 'B' : 'A'}${part.slice(5)}`
    expect(() => decrypt([version, flip(iv!), tag, body].join('.'), 'workspace-a')).toThrow()
    expect(() => decrypt([version, iv, flip(tag!), body].join('.'), 'workspace-a')).toThrow()
    expect(() => decrypt([version, iv, tag, flip(body!)].join('.'), 'workspace-a')).toThrow()
    expect(() => decrypt([version, iv, tag].join('.'), 'workspace-a')).toThrow(/not made by encrypt/)
    expect(() => decrypt('hello', 'workspace-a')).toThrow(/not made by encrypt/)
  })
})

describe('a signature', () => {
  it('is the same every time for the same thing, and short enough to sit in a link', () => {
    expect(sign('client-page', PAGE)).toBe(sign('client-page', PAGE))
    expect(sign('client-page', PAGE)).toHaveLength(24)
  })

  it('is worthless for anything else, even with the same page behind it', () => {
    expect(sign('client-page', PAGE)).not.toBe(sign('stop', PAGE))
    expect(sign('stop', PAGE)).not.toBe(sign('stop-test', PAGE))
    expect(sign('client-page', PAGE)).not.toBe(sign('client-page', OTHER_PAGE))
  })

  it('compares without leaking where the first difference is, and never throws on a length change', () => {
    expect(same('abc', 'abc')).toBe(true)
    expect(same('abc', 'abd')).toBe(false)
    expect(same('abc', 'abcd')).toBe(false)
    expect(same('', 'a')).toBe(false)
  })
})

describe('a client’s page link', () => {
  it('reads back the page it was made for', () => {
    const token = newPageToken(PAGE)
    expect(token).toHaveLength(40)
    expect(readPageToken(token)).toBe(PAGE)
    expect(pageUrl(PAGE)).toContain(`/p/${token}`)
  })

  it('is refused when it was made for another page, cut short, or made up', () => {
    expect(readPageToken(`${PAGE}${'x'.repeat(24)}`)).toBeNull()
    expect(readPageToken(OTHER_PAGE + newPageToken(PAGE).slice(16))).toBeNull()
    expect(readPageToken(newPageToken(PAGE).slice(0, 39))).toBeNull()
    expect(readPageToken(`${newPageToken(PAGE)}extra`)).toBeNull()
    expect(readPageToken('')).toBeNull()
    expect(readPageToken('../../etc/passwd')).toBeNull()
  })

  it('is not a stop link, and a stop link is not a page link', () => {
    expect(readStopToken(newPageToken(PAGE))).toBeNull()
    expect(readPageToken(tokenIn(stopUrl(PAGE, false)))).toBeNull()
  })
})

describe('a stop link', () => {
  it('knows whether it came from a real message or a test one', () => {
    expect(readStopToken(tokenIn(stopUrl(PAGE, false)))).toEqual({ pageId: PAGE, isTest: false })
    expect(readStopToken(tokenIn(stopUrl(PAGE, true)))).toEqual({ pageId: PAGE, isTest: true })
    expect(readStopToken(tokenIn(stopUrl(OTHER_PAGE, false)))).toEqual({ pageId: OTHER_PAGE, isTest: false })
  })

  it('is refused with another page’s signature, or one that isn’t ours', () => {
    const real = tokenIn(stopUrl(PAGE, false))
    expect(readStopToken(OTHER_PAGE + real.slice(16))).toBeNull()
    expect(readStopToken(`${PAGE}${'x'.repeat(24)}`)).toBeNull()
    expect(readStopToken(PAGE)).toBeNull()
    expect(readStopToken('not-a-link')).toBeNull()
  })
})

describe('the address a client replies to', () => {
  const domain = process.env.REPLY_DOMAIN
  beforeAll(() => void (process.env.REPLY_DOMAIN = 'reply.folyu.test'))
  afterAll(() => {
    if (domain === undefined) delete process.env.REPLY_DOMAIN
    else process.env.REPLY_DOMAIN = domain
  })

  it('is made from the reply token, and only where there is a domain', () => {
    expect(replyAddress('abc')).toBe('r-abc@reply.folyu.test')
    delete process.env.REPLY_DOMAIN
    expect(replyAddress('abc')).toBeNull()
    process.env.REPLY_DOMAIN = 'reply.folyu.test'
  })

  it('is found among the recipients, whoever else is on the message', () => {
    expect(readReplyAddress(['dana@acme.test', 'r-abc123@reply.folyu.test'])).toBe('abc123')
    expect(readReplyAddress(['"Fieldwork" <r-ABC123@Reply.Folyu.Test>'])).toBe('abc123')
    expect(readReplyAddress([' r-abc123@reply.folyu.test '])).toBe('abc123')
  })

  it('is not found in another domain, another address, or an empty list', () => {
    expect(readReplyAddress(['r-abc123@reply.evil.test'])).toBeNull()
    expect(readReplyAddress(['dana@acme.test', 'reminders@reply.folyu.test'])).toBeNull()
    expect(readReplyAddress([])).toBeNull()
  })
})

describe('an id', () => {
  it('is lower case and has no look-alikes, because addresses lose their case on the way', () => {
    for (let n = 0; n < 200; n++) {
      const id = randomId(16)
      expect(id).toHaveLength(16)
      expect(id).toMatch(/^[abcdefghjkmnpqrstuvwxyz23456789]+$/)
      expect(id).not.toMatch(/[ilo01]/)
      expect(id).toBe(id.toLowerCase())
    }
  })

  it('is not the one before it', () => {
    expect(new Set(Array.from({ length: 500 }, () => randomId(20))).size).toBe(500)
  })
})

describe('the blind key that a rate limit counts by', () => {
  const leaks = (value: string) => value.includes('203.0.113') || value.includes('dana@')

  it('is 24 characters, the same each time, and never the address itself', () => {
    const a = blind('page:203.0.113.9')
    expect(a).toHaveLength(24)
    expect(blind('page:203.0.113.9')).toBe(a)
    expect(blind('page:203.0.113.10')).not.toBe(a)
    expect(blind('lead:dana@acme.test')).not.toBe(blind('page:dana@acme.test'))
    expect(leaks(a)).toBe(false)
    expect(leaks(blind('lead:dana@acme.test'))).toBe(false)
  })

  it('still counts before ENCRYPTION_KEY is set, so the front page works on its first day', () => {
    const withKey = blind('page:203.0.113.9')
    delete process.env.ENCRYPTION_KEY
    const before = blind('page:203.0.113.9')
    expect(before).toHaveLength(24)
    expect(blind('page:203.0.113.9')).toBe(before)
    expect(leaks(before)).toBe(false)
    process.env.ENCRYPTION_KEY = KEY
    expect(blind('page:203.0.113.9')).toBe(withKey)
  })
})
