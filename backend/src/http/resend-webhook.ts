import { readWebhook } from '../integrations/email/send'
import { env } from '../lib/env'
import { log } from '../lib/log'
import { forgetWebhook, handleReply, handleUndelivered, isNewWebhook, noteFailed } from '../use-cases/replies'

type Data = { email_id: string; to?: string[]; cc?: string[]; received_for?: string[]; bounce?: { type?: string } }

/** Replies from clients, and what became of the messages we sent. */
export async function POST(request: Request) {
  if (!env().RESEND_WEBHOOK_SECRET) return new Response('Replies aren’t set up', { status: 503 })
  const event = readWebhook(await request.text(), request.headers)
  if (!event) {
    log.warn('webhook.bad_signature', { from: 'resend' })
    return new Response('Bad signature', { status: 400 })
  }
  const id = `resend-${request.headers.get('svix-id')}`
  if (!(await isNewWebhook(id))) return new Response('Already handled')
  const data = event.data as Data
  try {
    switch (event.type) {
      case 'email.received':
        log.info('reply.received', { result: await handleReply(data) })
        break
      case 'email.bounced':
        // A full mailbox or a slow server passes. Only an address that doesn't exist is stopped.
        if (data.bounce?.type === 'Permanent') await handleUndelivered('bounce', data)
        break
      case 'email.suppressed':
        await handleUndelivered('bounce', data)
        break
      case 'email.complained':
        await handleUndelivered('complaint', data)
        break
      case 'email.failed':
        await noteFailed(data.email_id)
    }
    return new Response('Thanks')
  } catch (error) {
    await forgetWebhook(id)
    log.error('webhook.failed', error, { from: 'resend', type: event.type })
    return new Response('Try again', { status: 500 })
  }
}
