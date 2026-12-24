import { ownLogo } from '@folyu/backend/use-cases/settings'
import { session } from '@/lib/session'

/** The owner's own logo, for Settings. */
export async function GET() {
  const me = await session()
  if (!me) return new Response(null, { status: 401 })
  const logo = await me.db((db) => ownLogo(db, me.workspace.id))
  if (!logo) return new Response(null, { status: 404 })
  return new Response(new Uint8Array(logo.bytes), { headers: { 'Content-Type': logo.mime, 'Cache-Control': 'private, max-age=600', 'Content-Security-Policy': "default-src 'none'" } })
}
