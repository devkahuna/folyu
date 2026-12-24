import * as Sentry from '@sentry/node'

/** Structured logs: one line of JSON each. Anything that looks like a key, a token or an address is taken out. */
const SECRETS: [RegExp, string][] = [
  [/\b(?:rk|sk|pk)_(?:live|test)_\w+/g, '[key]'],
  [/\b(?:re|whsec|tr_dev|tr_prod|tr_stg|sb_secret|sb_publishable)_[\w-]+/g, '[key]'],
  [/\bBearer\s+\S+/gi, 'Bearer [key]'],
  [/\beyJ[\w-]+\.[\w-]+\.[\w-]*/g, '[token]'],
  [/\/(p|stop)\/[\w-]{20,}/g, '/$1/[token]'],
  [/([?&](?:t|token|token_hash|code)=)[^&\s"]+/gi, '$1[token]'],
  [/postgres(?:ql)?:\/\/[^\s"]+/g, '[database]'],
  [/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email]'],
]
const NAMES = /key|secret|token|password|authorization|cookie|email|body|subject|note/i

export const scrub = (text: string) => SECRETS.reduce((t, [pattern, to]) => t.replace(pattern, to), text)

function clean(value: unknown, depth = 0): unknown {
  if (typeof value === 'string') return scrub(value)
  if (value instanceof Error) return { name: value.name, message: scrub(value.message), ...('code' in value ? { code: value.code } : {}), stack: depth === 0 ? scrub(value.stack ?? '').split('\n').slice(1, 6).map((l) => l.trim()) : undefined }
  if (value instanceof Date) return value.toISOString()
  if (Array.isArray(value)) return depth > 3 ? '[…]' : value.slice(0, 20).map((v) => clean(v, depth + 1))
  if (value && typeof value === 'object') {
    if (depth > 3) return '[…]'
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, NAMES.test(k) && typeof v === 'string' ? '[hidden]' : clean(v, depth + 1)]))
  }
  return value
}

type Data = Record<string, unknown>
function write(level: 'info' | 'warn' | 'error', event: string, data: Data) {
  if (process.env.LOG_LEVEL === 'silent') return
  const line = JSON.stringify({ level, event, at: new Date().toISOString(), ...(clean(data) as Data) })
  if (level === 'info') console.log(line)
  else console.error(line)
}

export const log = {
  info: (event: string, data: Data = {}) => write('info', event, data),
  warn: (event: string, data: Data = {}) => write('warn', event, data),
  /** Also goes to Sentry, when it's set up. */
  error: (event: string, error: unknown, data: Data = {}) => {
    write('error', event, { ...data, error })
    Sentry.captureException(error instanceof Error ? error : new Error(event), { tags: { event }, extra: clean(data) as Data })
  },
  /** Something a person has to look at now: a double send, a stuck queue. */
  alert: (event: string, data: Data = {}) => {
    write('error', event, { ...data, alert: true })
    Sentry.captureMessage(event, { level: 'fatal', tags: { event, alert: 'yes' }, extra: clean(data) as Data })
  },
}

/** The same cleaning for anything Sentry collects by itself. */
export const scrubEvent = <T>(value: T): T => JSON.parse(scrub(JSON.stringify(value))) as T
