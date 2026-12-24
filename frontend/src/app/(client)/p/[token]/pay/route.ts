import { payUrl } from '@folyu/backend/use-cases/client-page'
import { network } from '@/lib/network'
import { allow } from '@folyu/backend/use-cases/rate-limit'
import { appUrl } from '@folyu/backend/env'

/** Pay: we ask Stripe for the invoice's address at this moment and send the client there (PRD P07). */
export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const go = (url: string) => new Response(null, { status: 303, headers: { Location: url, 'Cache-Control': 'no-store' } })
  const page = `${appUrl()}/p/${encodeURIComponent(token)}`
  if (!(await allow('pay', await network(), 60, 10))) return go(page)
  const to = await payUrl(token)
  return go(to?.to === 'stripe' ? to.url : page)
}
