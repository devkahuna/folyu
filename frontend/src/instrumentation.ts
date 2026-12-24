/** Runs once when the server starts, and for every error a page or a route throws. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  const { watchErrors } = await import('@folyu/backend/errors')
  watchErrors()
}

export async function onRequestError(error: unknown, request: { path: string; method: string }, context: { routePath: string; routeType: string }) {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  const { log } = await import('@folyu/backend/log')
  log.error('request.failed', error, { route: context.routePath, kind: context.routeType, method: request.method })
}
