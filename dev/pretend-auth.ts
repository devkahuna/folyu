import { createHmac, randomBytes, randomUUID } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'

/**
 * A stand-in for Supabase's sign-in server: the eight calls Folyu makes, with the same shapes and the same refusals.
 * To run against the real one on Linux, give its path in STACK_AUTH_BIN (see README.md).
 */
type User = { id: string; email: string; created: string }
const seconds = () => Math.floor(Date.now() / 1000)
const encode = (value: unknown) => Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)).toString('base64url')

export function signToken(claims: Record<string, unknown>, secret: string): string {
  const text = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(claims)}`
  return `${text}.${createHmac('sha256', secret).update(text).digest('base64url')}`
}

export class PretendAuth {
  private users = new Map<string, User>()
  private links = new Map<string, { userId: string; until: number }>()
  private refresh = new Map<string, string>()
  constructor(
    private readonly secret: string,
    private readonly adminKey: string,
  ) {}

  keep = () => ({ users: this.users, links: this.links, refresh: this.refresh })
  restore(kept: ReturnType<PretendAuth['keep']>) {
    Object.assign(this, kept)
  }

  handle(request: IncomingMessage, response: ServerResponse, url: URL, body: string) {
    const path = url.pathname
    const reply = (status: number, data: unknown) => {
      response.writeHead(status, { 'content-type': 'application/json' })
      response.end(JSON.stringify(data))
    }
    const refuse = (status: number, code: string, msg: string) => reply(status, { code: status, error_code: code, msg })
    const bearer = request.headers.authorization?.replace(/^Bearer /, '') ?? ''
    const input = body ? (JSON.parse(body) as Record<string, string>) : {}

    if (path === '/.well-known/jwks.json') return reply(200, { keys: [] })
    if (path.startsWith('/admin/')) {
      if (bearer !== this.adminKey) return refuse(401, 'no_authorization', 'This endpoint requires a valid Bearer token')
      if (path === '/admin/generate_link') {
        const email = input.email!.toLowerCase()
        let user = [...this.users.values()].find((u) => u.email === email)
        const isNew = !user
        if (!user) this.users.set((user = { id: randomUUID(), email, created: new Date().toISOString() }).id, user)
        const hash = randomBytes(28).toString('hex')
        this.links.set(hash, { userId: user.id, until: seconds() + 3600 })
        return reply(200, { ...this.shape(user), action_link: `${url.origin}/verify`, email_otp: '000000', hashed_token: hash, verification_type: isNew ? 'signup' : 'magiclink', redirect_to: '' })
      }
      const id = path.match(/^\/admin\/users\/([\w-]+)$/)?.[1]
      const known = id && this.users.get(id)
      if (id && !known) return refuse(404, 'user_not_found', 'User not found')
      if (known && request.method === 'GET') return reply(200, this.shape(known)) // Supabase's library looks before it deletes
      if (known && request.method === 'DELETE') return this.users.delete(known.id) && reply(200, {})
    }
    if (path === '/verify') {
      const link = this.links.get(input.token_hash ?? '')
      this.links.delete(input.token_hash ?? '')
      const user = link && link.until > seconds() ? this.users.get(link.userId) : undefined
      return user ? reply(200, this.session(user)) : refuse(403, 'otp_expired', 'Email link is invalid or has expired')
    }
    if (path === '/token' && url.searchParams.get('grant_type') === 'refresh_token') {
      const user = this.users.get(this.refresh.get(input.refresh_token ?? '') ?? '')
      this.refresh.delete(input.refresh_token ?? '')
      return user ? reply(200, this.session(user)) : refuse(400, 'refresh_token_not_found', 'Invalid Refresh Token: Refresh Token Not Found')
    }
    const user = this.reader(bearer)
    if (path === '/user') return user ? reply(200, this.shape(user)) : refuse(403, 'bad_jwt', 'invalid JWT')
    if (path === '/logout') {
      for (const [token, id] of this.refresh) if (id === user?.id) this.refresh.delete(token)
      response.writeHead(204)
      return response.end()
    }
    return refuse(404, 'not_found', `Nothing at ${path}`)
  }

  private reader(token: string): User | null {
    const [head, claims, signature] = token.split('.')
    if (!head || !claims || createHmac('sha256', this.secret).update(`${head}.${claims}`).digest('base64url') !== signature) return null
    const { sub, exp } = JSON.parse(Buffer.from(claims, 'base64url').toString()) as { sub: string; exp: number }
    return exp > seconds() ? (this.users.get(sub) ?? null) : null
  }
  private session(user: User) {
    const token = randomBytes(12).toString('base64url')
    this.refresh.set(token, user.id)
    const exp = seconds() + 3600
    const access = signToken({ aud: 'authenticated', role: 'authenticated', sub: user.id, email: user.email, iat: seconds(), exp, session_id: randomUUID(), app_metadata: { provider: 'email' }, user_metadata: {} }, this.secret)
    return { access_token: access, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: token, user: this.shape(user) }
  }
  private shape = (u: User) => ({ id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, phone: '', email_confirmed_at: u.created, confirmed_at: u.created, app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: {}, identities: [], created_at: u.created, updated_at: u.created })
}
