import { headers } from 'next/headers'

/** The network a request comes from. Vercel sets this header itself, so a visitor can't make one up. */
export async function network(): Promise<string> {
  const h = await headers()
  return h.get('x-real-ip') ?? h.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown'
}
