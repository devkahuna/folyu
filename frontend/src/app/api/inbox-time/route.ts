import { measure } from '@folyu/backend/use-cases/record'
import { session } from '@/lib/session'

/** How long the inbox was open and in view. PRD §16 wants to know whether a week's messages take under 20 minutes. */
export async function POST(request: Request) {
  const me = await session()
  const minutes = Number((await request.text()).slice(0, 12))
  if (!me || !Number.isFinite(minutes) || minutes < 0.1 || minutes > 240) return new Response(null, { status: 204 })
  await me.db((db) => measure(db, me.workspace.id, 'inbox_minutes', { minutes: Math.round(minutes * 10) / 10 }))
  return new Response(null, { status: 204 })
}
