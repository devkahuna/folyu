import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { PretendOutbox } from './pretend-outbox'
import { PretendStripe } from './pretend-stripe'

/** One small server that plays Stripe and Outbox Stack for the app. Tests start their own, and `npm run stack` shows what's in it at /world. */
export type World = { url: string; stripe: PretendStripe; outbox: PretendOutbox; server: Server; stop: () => Promise<void> }
export type Extra = (request: IncomingMessage, response: ServerResponse, url: URL, body: string) => Promise<boolean>

export const readBody = async (request: IncomingMessage) => {
  const parts: Buffer[] = []
  for await (const part of request) parts.push(part as Buffer)
  return Buffer.concat(parts).toString('utf8')
}

export async function startWorld(options: { port?: number; /** Where people find the pretend Stripe's pages. */ publicUrl?: string; appUrl?: string; stripeWebhookSecret?: string; outboxWebhookSecret?: string; replyDomain?: string; extra?: Extra } = {}): Promise<World> {
  let stripe!: PretendStripe
  let outbox!: PretendOutbox
  const server = createServer(async (request, response) => {
    try {
      const url = new URL(request.url!, 'http://localhost')
      const body = await readBody(request)
      if (options.extra && (await options.extra(request, response, url, body))) return
      if (url.pathname.startsWith('/v1/')) return void (await stripe.handle(request, response, url, body))
      if (url.pathname.startsWith('/outbox/')) return void (await outbox.handle(request, response, url.pathname.slice('/outbox'.length), body))
      response.writeHead(404).end('Nothing here')
    } catch (error) {
      console.error(error)
      if (!response.headersSent) response.writeHead(500)
      response.end('The pretend world broke. The reason is in its log.')
    }
  })
  await new Promise<void>((done) => server.listen(options.port ?? 0, '127.0.0.1', done))
  const port = (server.address() as { port: number }).port
  const url = `http://127.0.0.1:${port}`
  const app = options.appUrl
  stripe = new PretendStripe({ publicUrl: options.publicUrl ?? url, ...(app && options.stripeWebhookSecret ? { webhook: { url: `${app}/api/webhooks/stripe`, secret: options.stripeWebhookSecret } } : {}) })
  outbox = new PretendOutbox({ baseUrl: `${url}/outbox`, ...(options.replyDomain ? { replyDomain: options.replyDomain } : {}), ...(app && options.outboxWebhookSecret ? { webhook: { url: `${app}/api/webhooks/outbox`, secret: options.outboxWebhookSecret } } : {}) })
  return {
    url,
    stripe,
    outbox,
    server,
    stop: () =>
      new Promise<void>((done) => {
        server.closeAllConnections()
        server.close(() => done())
      }),
  }
}
