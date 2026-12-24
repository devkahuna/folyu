import { dayIn } from '@folyu/shared/dates'
import { now } from '@folyu/backend/clock'
import { exportCsv, EXPORTS } from '@folyu/backend/use-cases/export'
import { audit } from '@folyu/backend/use-cases/record'
import { session } from '@/lib/session'

/** An owner's own data as a CSV file. It works after a plan has ended, too. */
export async function GET(_: Request, { params }: { params: Promise<{ name: string }> }) {
  const me = await session()
  if (!me) return new Response('Sign in first', { status: 401 })
  const { name } = await params
  const file = EXPORTS.find((e) => e === name)
  if (!file) return new Response('There’s no file called that', { status: 404 })
  const csv = await me.db(async (db) => {
    await audit(db, { workspaceId: me.workspace.id, actor: 'owner', userId: me.userId, action: 'data_exported', entity: 'workspace', entityId: me.workspace.id, details: { file } })
    return exportCsv(db, me.workspace, file)
  })
  return new Response(csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="folyu-${file}-${dayIn(now(), me.workspace.timezone)}.csv"`, 'Cache-Control': 'no-store' } })
}
