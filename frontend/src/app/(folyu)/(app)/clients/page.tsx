import type { Metadata } from 'next'
import { CallLink } from '@/components/ui/button'
import { listClients } from '@folyu/backend/use-cases/clients'
import { requireOwner } from '@/lib/session'
import { ClientList } from './list'

export const metadata: Metadata = { title: 'Clients' }

export default async function ClientsPage() {
  const { workspace: w, db } = await requireOwner()
  const { rows, quiet } = await db((d) => listClients(d, w))
  const open = rows.length - quiet
  if (!rows.length)
    return (
      <>
        <h1 className="text-title">No clients yet</h1>
        <p className="mb-6 mt-3 max-w-[36rem] text-muted-foreground">They come from your Stripe customers, so there’s nothing to type in.</p>
        <CallLink href="/setup">Connect Stripe</CallLink>
      </>
    )
  return (
    <>
      <h1 className="text-title">{open ? `${open} ${open === 1 ? 'client has' : 'clients have'} something open` : 'Nobody owes you anything'}</h1>
      <p className="mt-1.5 max-w-[44rem] text-muted-foreground">Each client has a Dial. It decides how much may go out without you. Open one to turn it.</p>
      <ClientList rows={rows} />
    </>
  )
}
