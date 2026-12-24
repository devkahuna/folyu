'use server'

import { notFound, redirect } from 'next/navigation'
import { stopAddress } from '@folyu/backend/use-cases/answers'
import { loadStopPage } from '@folyu/backend/use-cases/client-page'

/** Only an address this thread was sent to can be stopped from its link. */
export async function stop(token: string, form: FormData): Promise<void> {
  const loaded = await loadStopPage(token)
  if (!loaded) notFound()
  const chosen = String(form.get('address') ?? '').toLowerCase()
  const address = loaded.page.addresses.find((a) => a.email === chosen)
  if (!address) redirect(`/stop/${token}`)
  await stopAddress(loaded.found.w.id, loaded.found.i.id, address.email, loaded.page.isTest)
  redirect(`/stop/${token}?done=1`)
}
