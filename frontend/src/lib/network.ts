import { headers } from 'next/headers'

/** The network a request comes from. Fly Proxy sets this header itself, so a visitor can't make one up. */
export async function network(): Promise<string> {
  const h = await headers()
  return h.get('fly-client-ip') ?? 'unknown'
}
