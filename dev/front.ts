import { createServer, request as ask, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { connect } from 'node:net'
import { readBody } from './world'

/** Where the mailbox, the agency's Stripe and the clock live, beside the app and on the same address. */
export const WORLD_PATH = '/world'

type Options = { port: number; appUrl: string; appPort: number; world: (request: IncomingMessage, response: ServerResponse, url: URL, body: string) => Promise<boolean> }

/**
 * One address for the whole stack: Folyu itself, and everybody else under /world.
 * A cloud workspace can show the page under a name we don't know. So links back to us are made relative, and the app
 * sees every request as if it came to APP_URL.
 */
export async function startFront({ port, appUrl, appPort, world }: Options): Promise<Server> {
  const { host, origin, protocol } = new URL(appUrl)
  const headersFor = (request: IncomingMessage) => ({ ...request.headers, host, 'x-forwarded-host': host, 'x-forwarded-proto': protocol.slice(0, -1), ...(request.headers.origin ? { origin } : {}) })
  const wait = (response: ServerResponse) => {
    response.writeHead(503, { 'content-type': 'text/html; charset=utf-8', 'retry-after': '2' })
    response.end('<!doctype html><meta http-equiv="refresh" content="2"><title>Starting</title><p style="font:18px system-ui;padding:40px">Folyu is starting…')
  }

  const server = createServer(async (request, response) => {
    const url = new URL(request.url!, appUrl)
    if (url.pathname === WORLD_PATH || url.pathname.startsWith(`${WORLD_PATH}/`)) {
      url.pathname = url.pathname.slice(WORLD_PATH.length) || '/'
      try {
        if (await world(request, response, url, await readBody(request))) return
        response.writeHead(404).end('Nothing here')
      } catch (error) {
        console.error(error)
        if (!response.headersSent) response.writeHead(500)
        response.end('The pretend world broke. The reason is in its log.')
      }
      return
    }
    const passed = ask({ host: '127.0.0.1', port: appPort, path: request.url, method: request.method, headers: headersFor(request) }, (answer) => {
      const headers = { ...answer.headers }
      if (headers.location?.startsWith(appUrl)) headers.location = headers.location.slice(appUrl.length) || '/'
      response.writeHead(answer.statusCode ?? 502, headers)
      answer.pipe(response)
    })
    passed.on('error', () => (response.headersSent ? response.destroy() : wait(response)))
    request.pipe(passed)
  })
  // The development server reloads pages over a socket
  server.on('upgrade', (request, socket, head) => {
    const app = connect(appPort, '127.0.0.1', () => {
      app.write(`${request.method} ${request.url} HTTP/1.1\r\n${Object.entries(headersFor(request)).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`).join('\r\n')}\r\n\r\n`)
      app.write(head)
      app.pipe(socket).pipe(app)
    })
    for (const s of [app, socket]) s.on('error', () => (app.destroy(), socket.destroy()))
  })
  await new Promise<void>((done) => server.listen(port, '0.0.0.0', done))
  return server
}
