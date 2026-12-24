import type { Day } from '@folyu/shared/dates'
import type { Facts } from './facts'
import type { MessageKind, Tone } from '@folyu/shared/types'

/** Everything a draft may be written from (PRD §10). Code works these out. The model never does. */
export type DraftInput = {
  company: string
  signoff: string
  /** The contact's first name, or null when Stripe only knows a company. */
  contact: string | null
  client: string
  /** "#1042" */
  invoice: string
  project: string | null
  facts: Facts
  /** "$2,000" when part has been paid already */
  paidSoFar: string | null
  /** "December 30" */
  dueDate: string
  step: number
  tone: Tone
  kind: MessageKind
  /** "Friday, January 8", after a promise that wasn't kept */
  promised: string | null
  /** Messages about this invoice that already went out, oldest first */
  history: { on: string; tone: Tone }[]
  usualPayDay: number | null
  canPauseWork: boolean
  lateFeePolicy: string | null
  examples: string[]
  edits: { before: string; after: string }[]
  /** Kept for sorting out which dates may appear. */
  today: Day
}

export type Draft = { subject: string; body: string }

/** Where the link to the client's page goes. Every message has exactly one. */
export const LINK = '{{link}}'
export const LINK_TEXT = 'Pay it, pick a date, or tell me what’s wrong'

/** Splits a message at its link, so the parts can be edited and the link can't be lost. */
export function splitAtLink(body: string): { before: string; after: string } {
  const i = body.indexOf(LINK)
  if (i < 0) return { before: body.trim(), after: '' }
  return { before: body.slice(0, i).trim(), after: body.slice(i + LINK.length).trim() }
}
export const joinAtLink = (before: string, after: string) => [before.trim(), LINK, after.trim()].filter(Boolean).join('\n\n')

/** The words above the link, paragraph by paragraph, for a card in the inbox. The link and the sign-off are the same in every message. */
export const preview = (body: string) =>
  splitAtLink(body)
    .before.split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
