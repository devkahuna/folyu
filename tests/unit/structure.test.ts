import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, normalize } from 'node:path'
import { describe, expect, it } from 'vitest'

/** Which way imports may point (architecture.md, "Which way imports point"). A folder that isn't in this list can't be imported from. */
const MAY_USE: Record<string, string[]> = {
  shared: ['shared'],
  'backend/domain': ['backend/domain', 'shared'],
  'backend/lib': ['backend/lib', 'backend/domain', 'shared'],
  'backend/db': ['backend/db', 'backend/lib', 'backend/domain', 'shared'],
  'backend/integrations': ['backend/integrations', 'backend/lib', 'backend/domain', 'shared'],
  'backend/use-cases': ['backend/use-cases', 'backend/integrations', 'backend/db', 'backend/lib', 'backend/domain', 'shared'],
  'backend/jobs': ['backend/jobs', 'backend/use-cases', 'backend/integrations', 'backend/db', 'backend/lib', 'backend/domain', 'shared'],
  'backend/trigger': ['backend/jobs', 'backend/integrations', 'backend/lib'],
  'backend/http': ['backend/use-cases', 'backend/integrations', 'backend/lib'],
  'frontend/lib': ['frontend/lib', 'backend/use-cases', 'backend/lib', 'shared'],
  'frontend/components': ['frontend/components', 'frontend/lib', 'shared'],
  'frontend/app': ['frontend/app', 'frontend/components', 'frontend/lib', 'backend/use-cases', 'backend/http', 'backend/lib', 'shared'],
}
/** What every type may be taken from: a type is gone once the code runs. */
const TYPES_FROM = ['backend/use-cases', 'backend/db']

const doors = (JSON.parse(readFileSync('backend/package.json', 'utf8')) as { exports: Record<string, string> }).exports
/** Windows hands back backslashes; the rules in this file are written with slashes. */
const posix = (path: string) => path.replaceAll('\\', '/')
const files = ['shared', 'backend', 'frontend'].flatMap((part) => readdirSync(`${part}/src`, { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f)).map((f) => posix(join(part, 'src', f))))
type Import = { from: string; to: string; typeOnly: boolean }

/** The file behind an import of our own, or null for a package from outside. */
function target(from: string, spec: string): string | null {
  if (spec.startsWith('.')) return posix(normalize(join(dirname(from), spec)))
  if (spec.startsWith('@/')) return posix(join('frontend/src', spec.slice(2)))
  if (spec.startsWith('@folyu/shared/')) return posix(join('shared/src', spec.slice('@folyu/shared/'.length)))
  if (!spec.startsWith('@folyu/backend/')) return null
  const door = `./${spec.slice('@folyu/backend/'.length)}`
  const [pattern, path] = Object.entries(doors).find(([p]) => p === door || (p.endsWith('/*') && door.startsWith(p.slice(0, -1)))) ?? []
  if (!pattern || !path) return `closed: ${spec}`
  return posix(join('backend', path.replace('*', door.slice(pattern.length - 1))))
}
const imports: Import[] = files.flatMap((from) =>
  [...readFileSync(from, 'utf8').matchAll(/^\s*(?:import|export)\s+(type\s+)?[^'"]*?from\s+'([^']+)'|^\s*import\s+'([^']+)'|import\('([^']+)'\)/gm)].flatMap((m) => {
    const to = target(from, (m[2] ?? m[3] ?? m[4])!)
    return to ? [{ from, to, typeOnly: Boolean(m[1]) }] : []
  }),
)
const layer = (file: string) => {
  const [part, , folder] = file.split('/')
  return part === 'shared' ? 'shared' : `${part}/${folder?.replace(/\.tsx?$/, '')}`
}
const show = (list: Import[]) => list.map((i) => `${i.from} → ${i.to}`)

describe('imports point one way', () => {
  it.each(Object.entries(MAY_USE))('%s', (from, allowed) => {
    const all = imports.filter((i) => layer(i.from) === from)
    expect(files.some((f) => layer(f) === from)).toBe(true)
    expect(show(all.filter((i) => !allowed.includes(layer(i.to)) && !(i.typeOnly && from !== 'backend/domain' && from !== 'shared' && TYPES_FROM.includes(layer(i.to)))))).toEqual([])
  })

  it('every folder has a rule', () => {
    const beside = ['frontend/proxy', 'frontend/instrumentation'] // Next.js wants these two next to app/
    expect([...new Set(files.map(layer))].filter((l) => !MAY_USE[l] && !beside.includes(l))).toEqual([])
  })

  it('the frontend uses only the doors the backend has opened, and the backend never knows the frontend', () => {
    expect(show(imports.filter((i) => i.to.startsWith('closed:')))).toEqual([])
    expect(show(imports.filter((i) => !i.from.startsWith('frontend/') && i.to.startsWith('frontend/')))).toEqual([])
    expect(files.filter((f) => f.startsWith('backend/') && /from 'next(\/|')|from 'react/.test(readFileSync(f, 'utf8')))).toEqual([])
  })

  it('nothing we ship imports the stand-ins, the tests or the scripts', () => {
    expect(show(imports.filter((i) => !/^(shared|backend|frontend)\/src\//.test(i.to)))).toEqual([])
  })

  it('browser code never pulls in the backend', () => {
    const inBrowser = files.filter((f) => /^['"]use client['"]/.test(readFileSync(f, 'utf8')))
    expect(inBrowser.length).toBeGreaterThan(10)
    expect(show(imports.filter((i) => inBrowser.includes(i.from) && !i.typeOnly && i.to.startsWith('backend/')))).toEqual([])
  })
})

describe('one place for each thing that could do harm', () => {
  const using = (pattern: RegExp) => files.filter((f) => pattern.test(readFileSync(f, 'utf8'))).sort()
  it('only one module opens an owner’s Stripe key', () => {
    expect(using(/\bopenKey\(|\bdecrypt\(/)).toEqual(['backend/src/integrations/owner-stripe.ts', 'backend/src/lib/crypto.ts'])
  })
  it('only one module sends email, and only the dispatcher sends to clients', () => {
    expect(using(/\/v1\/messages/)).toEqual(['backend/src/integrations/email/send.ts'])
    expect(using(/buildClientMessage\(/)).toEqual(['backend/src/integrations/email/client-message.ts', 'backend/src/use-cases/dispatch.ts', 'backend/src/use-cases/editor.ts'])
  })
  it('a message is put in the queue by the owner, by the Dial, or back by the dispatcher', () => {
    expect(using(/status: 'queued'/)).toEqual(['backend/src/use-cases/decide.ts', 'backend/src/use-cases/dispatch.ts', 'backend/src/use-cases/drafts.ts'])
  })
  it('only the backend asks for the secret keys', () => {
    expect(using(/SECRET_KEY|ENCRYPTION_KEY|WEBHOOK_SECRET|DATABASE_URL/).filter((f) => !f.startsWith('backend/'))).toEqual([])
  })
})

it('every path the guides name is there', () => {
  const guides = ['README.md', 'AGENTS.md', 'architecture.md', 'handover.md', 'docs/design.md', 'docs/launch.md', 'docs/runbook.md', 'brand/README.md']
  const made = /^(node_modules|\.local|\.env\.live|\.env\.local|test-results|frontend\/(\.next|\.env\.local|public\/landing))/ // Not in git, or made by a build
  const missing = guides.flatMap((guide) =>
    [...readFileSync(guide, 'utf8').matchAll(/`((?:frontend|backend|shared|brand|docs|dev|tests|\.github)\/[\w()[\]./ -]*?)`|\]\((?!https?:|#|mailto:)([^)#]+)(?:#[^)]*)?\)/g)].flatMap(([, named, linked]) => {
      const path = named ?? join(dirname(guide), linked!)
      return made.test(path) || existsSync(path) ? [] : [`${guide}: ${path}`]
    }),
  )
  expect(missing).toEqual([])
})

it('no real keys are in the repository', () => {
  const SKIP = /(^|\/)(node_modules|\.next|\.local|\.git|\.trigger|test-results|public\/landing|package-lock\.json)(\/|$)/
  // `.env.live` and the other local settings files hold real keys by design and are ignored by git. `.env.example` is checked.
  const localSettings = /(^|\/)\.env(?!\.example$)(?:\.[^/]+)?$/
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
      const path = join(dir, e.name)
      if (SKIP.test(path) || localSettings.test(path)) return []
      return e.isDirectory() ? walk(path) : /\.(ts|tsx|js|mjs|md|json|sql|html|css)$|^\.env/.test(e.name) ? [path] : []
    })
  const keys = /\b(?:[rsp]k_live_[A-Za-z0-9]{24}|whsec_[A-Za-z0-9+/]{32}|sb_secret_[\w-]{20}|tr_(?:dev|prod)_[A-Za-z0-9]{16}|re_[A-Za-z0-9]{8}_[A-Za-z0-9]{16})/g
  const files = walk('.')
  expect(files.length).toBeGreaterThan(100)
  expect(files.flatMap((f) => [...readFileSync(f, 'utf8').matchAll(keys)].map((m) => `${f}: ${m[0].slice(0, 12)}…`))).toEqual([])
})
