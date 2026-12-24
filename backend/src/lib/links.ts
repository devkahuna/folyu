import { same, sign } from './crypto'
import { appUrl, env } from './env'

/** The addresses a client gets: a page for one invoice, a stop link, a reply address. */

export const newPageToken = (pageId: string) => `${pageId}${sign('client-page', pageId)}`
export const pageUrl = (pageId: string) => `${appUrl()}/p/${newPageToken(pageId)}`

const PAGE_ID = 16
export const PAGE_ID_LENGTH = PAGE_ID
export function readPageToken(token: string): string | null {
  if (!/^[\w-]{40}$/.test(token)) return null
  const pageId = token.slice(0, PAGE_ID)
  return same(token.slice(PAGE_ID), sign('client-page', pageId)) ? pageId : null
}

/** One per message thread. The page behind it lists the addresses that message went to. */
export const stopUrl = (pageId: string, isTest: boolean) => `${appUrl()}/stop/${pageId}${sign(isTest ? 'stop-test' : 'stop', pageId)}`
export function readStopToken(token: string): { pageId: string; isTest: boolean } | null {
  if (!/^[\w-]{40}$/.test(token)) return null
  const pageId = token.slice(0, PAGE_ID)
  const signature = token.slice(PAGE_ID)
  if (same(signature, sign('stop', pageId))) return { pageId, isTest: false }
  if (same(signature, sign('stop-test', pageId))) return { pageId, isTest: true }
  return null
}

export const replyAddress = (replyToken: string) => {
  const domain = env().REPLY_DOMAIN
  return domain ? `r-${replyToken}@${domain}` : null
}
/** Finds our reply token among a message's recipients. */
export function readReplyAddress(recipients: string[]): string | null {
  const domain = env().REPLY_DOMAIN?.toLowerCase()
  if (!domain) return null
  for (const recipient of recipients) {
    const address = (recipient.match(/<([^>]+)>/)?.[1] ?? recipient).trim().toLowerCase()
    const [local, host] = address.split('@')
    if (host === domain && local?.startsWith('r-')) return local.slice(2)
  }
  return null
}
