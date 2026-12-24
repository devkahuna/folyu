import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes, timingSafeEqual } from 'node:crypto'
import { env, need } from './env'

/** ENCRYPTION_KEY is 32 random bytes in base64 or hex: `openssl rand -base64 32`. */
export function readKey(value: string): Buffer {
  const key = /^[0-9a-f]{64}$/i.test(value) ? Buffer.from(value, 'hex') : Buffer.from(value, 'base64')
  if (key.length !== 32) throw new Error('ENCRYPTION_KEY must be 32 bytes. Make one with: openssl rand -base64 32')
  return key
}
const master = () => readKey(need('ENCRYPTION_KEY'))

/** AES-256-GCM. `owner` is bound in, so a value copied to another workspace's row can't be opened there. */
export function encrypt(plain: string, owner: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', master(), iv)
  cipher.setAAD(Buffer.from(owner))
  const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  return ['v1', iv, cipher.getAuthTag(), body].map((p) => (typeof p === 'string' ? p : p.toString('base64url'))).join('.')
}

export function decrypt(sealed: string, owner: string): string {
  const [version, iv, tag, body] = sealed.split('.')
  if (version !== 'v1' || !iv || !tag || !body) throw new Error('This value was not made by encrypt()')
  const decipher = createDecipheriv('aes-256-gcm', master(), Buffer.from(iv, 'base64url'), { authTagLength: 16 })
  decipher.setAAD(Buffer.from(owner))
  decipher.setAuthTag(Buffer.from(tag, 'base64url'))
  return Buffer.concat([decipher.update(Buffer.from(body, 'base64url')), decipher.final()]).toString('utf8')
}

type Purpose = 'client-page' | 'stop' | 'stop-test' | 'rate-limit'

/** A short signature. Each purpose gets its own key, so a signature for one is worthless for another. */
export function sign(purpose: Purpose, value: string): string {
  const key = Buffer.from(hkdfSync('sha256', master(), 'folyu', purpose, 32))
  return createHmac('sha256', key).update(value).digest('base64url').slice(0, 24)
}

const spare = randomBytes(32)
/** Turns an address into something we can count but not read back. Before ENCRYPTION_KEY is set a key of this process will do, so the front page can take requests from its first day. */
export const blind = (value: string): string => (env().ENCRYPTION_KEY ? sign('rate-limit', value) : createHmac('sha256', spare).update(value).digest('base64url').slice(0, 24))

export function same(a: string, b: string): boolean {
  const [x, y] = [Buffer.from(a), Buffer.from(b)]
  return x.length === y.length && timingSafeEqual(x, y)
}

const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'
/** Lower case and without look-alikes, because email addresses lose their capitals on the way. */
export function randomId(length: number): string {
  let out = ''
  while (out.length < length) for (const b of randomBytes(length * 2)) if (b < 248 && out.length < length) out += ALPHABET[b % 31]
  return out
}
