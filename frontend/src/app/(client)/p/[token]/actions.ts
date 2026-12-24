'use server'

import { notFound, redirect } from 'next/navigation'
import { recordAnswer } from '@folyu/backend/use-cases/answers'
import { findPage } from '@folyu/backend/use-cases/client-page'
import { allow } from '@folyu/backend/use-cases/rate-limit'

/** What went wrong, with everything the client typed, so the form can show it again. */
export type Unsaved = { problem: string; note: string; day: string; other: string }

/** A client's answer. It works without scripts too: the page comes back with the answer on it, or with the form as they left it. */
export async function answer(token: string, type: 'promise' | 'paperwork' | 'problem', _: Unsaved | null, form: FormData): Promise<Unsaved | null> {
  const found = await findPage(token)
  if (!found) notFound()
  const text = (name: string) => {
    const value = form.get(name)
    return typeof value === 'string' ? value.trim().slice(0, 2000) : ''
  }
  const typed = { note: text('note'), day: text('day'), other: text('other') }
  if (!(await allow('page-answer', token, 20, 60))) return { problem: 'That was a lot of answers in a short time. Try again in an hour.', ...typed }
  if (type === 'problem' && !typed.note) return { problem: 'Say what’s wrong first, so they can fix it.', ...typed }
  const promisedDate = type === 'promise' ? (typed.day === 'another' ? typed.other : typed.day) : null
  const result = await recordAnswer({ workspaceId: found.w.id, invoiceId: found.i.id, type, source: 'page', note: typed.note || null, promisedDate })
  if (!result.ok && result.wrong === 'day') return { problem: result.problem, ...typed }
  // Paid or closed in the meantime? The page says so itself
  redirect(`/p/${token}?said=${result.ok ? 1 : 0}`)
}
