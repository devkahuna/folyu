import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { isId } from '@/lib/ids'
import { features } from '@folyu/backend/env'
import { loadMessage } from '@folyu/backend/use-cases/editor'
import { requireOwner } from '@/lib/session'
import { EditorScreen } from './editor'

export const metadata: Metadata = { title: 'Message' }

export default async function MessagePage({ params }: { params: Promise<{ id: string }> }) {
  const { workspace: w, db } = await requireOwner()
  const { id } = await params
  const message = isId(id) ? await db((d) => loadMessage(d, w, id)) : null
  if (!message) notFound()
  return <EditorScreen message={message} learns={features().model} />
}
