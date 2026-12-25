import { readWebhook, type MessageEvent, type ReceivedEmail } from '../integrations/email/send'
import { env } from '../lib/env'
import { log } from '../lib/log'
import { forgetWebhook, handleReply, handleUndelivered, isNewWebhook, noteFailed } from '../use-cases/replies'

/** Replies from clients, and what became of the messages we sent. */
export async function POST(request: Request) {
  if (!env().OUTBOX_WEBHOOK_SECRET) return new Response('Replies aren’t set up', { status: 503 })
  const event = readWebhook(await request.text(), request.headers)
  if (!event) {
    log.warn('webhook.bad_signature', { from: 'outbox' })
    return new Response('Bad signature', { status: 400 })
  }
  const inbound = event.type === 'email.received' ? (event.data as unknown as ReceivedEmail).inbound_id : null
  // A reply is deduplicated by its own inbound id; every other event by the delivery's webhook id.
  const id = inbound ? `outbox-inbound-${inbound}` : `outbox-${request.headers.get('webhook-id')}`
  if (!(await isNewWebhook(id))) return new Response('Already handled')
  try {
    switch (event.type) {
      case 'email.received':
        log.info('reply.received', { result: await handleReply(event.data as unknown as ReceivedEmail) })
        break
      case 'message.bounced':
        await handleUndelivered('bounce', event.data as unknown as MessageEvent)
        break
      case 'message.complained':
        await handleUndelivered('complaint', event.data as unknown as MessageEvent)
        break
      case 'message.suppressed': {
        const data = event.data as unknown as MessageEvent
        await handleUndelivered(data.reason === 'complaint' ? 'complaint' : 'bounce', data)
        break
      }
      case 'message.failed':
        await noteFailed(event.data as unknown as MessageEvent)
    }
    return new Response('Thanks')
  } catch (error) {
    await forgetWebhook(id)
    log.error('webhook.failed', error, { from: 'outbox', type: event.type })
    return new Response('Try again', { status: 500 })
  }
}
