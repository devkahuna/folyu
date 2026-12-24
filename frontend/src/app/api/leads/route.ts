import { log } from '@folyu/backend/log'
import { saveLead } from '@folyu/backend/use-cases/leads'
import { network } from '@/lib/network'
import { allow } from '@folyu/backend/use-cases/rate-limit'

/** The landing page's form: "Audit my overdue Stripe list, free". */
export async function POST(request: Request) {
  if (!(await allow('lead', await network(), 10, 60))) return Response.json({ ok: false, problem: 'That was a lot of requests. Try again in an hour.' }, { status: 429 })
  // Without scripts the browser sends the form itself, and gets a line of text back
  const plain = !request.headers.get('content-type')?.includes('json')
  let input: Record<string, unknown>
  try {
    const body = (await request.text()).slice(0, 4000)
    input = plain ? Object.fromEntries(new URLSearchParams(body)) : (JSON.parse(body) as Record<string, unknown>)
  } catch {
    return Response.json({ ok: false, problem: 'We couldn’t read that. Reload the page and try again.' }, { status: 400 })
  }
  const text = (name: string) => (typeof input[name] === 'string' ? (input[name] as string) : '')
  try {
    const result = await saveLead({ email: text('email'), company: text('company'), amount: text('amount') })
    if (plain) return new Response(result.ok ? 'Thanks. We’ve got it from here. A personal audit will reach you within 24 hours.' : `${result.problem} Go back and try again.`, { status: result.ok ? 200 : 422, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
    return Response.json(result, { status: result.ok ? 200 : 422 })
  } catch (error) {
    log.error('lead.not_saved', error)
    return Response.json({ ok: false, problem: 'We couldn’t save that just now. Try again in a minute.' }, { status: 500 })
  }
}
