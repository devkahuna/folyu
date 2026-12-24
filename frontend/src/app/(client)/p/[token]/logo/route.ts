import { pageLogo } from '@folyu/backend/use-cases/client-page'

/** The agency's logo for its client's page. It was drawn again when it was uploaded, so it is always a plain picture. */
export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const logo = await pageLogo((await params).token)
  if (!logo) return new Response(null, { status: 404 })
  return new Response(new Uint8Array(logo.bytes), { headers: { 'Content-Type': logo.mime, 'Cache-Control': 'private, max-age=600', 'Content-Security-Policy': "default-src 'none'" } })
}
