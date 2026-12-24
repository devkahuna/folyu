import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { COPIES } from '../../brand/apply'

/** brand/ is the original. Everything the app shows of it has to be the same thing. */
const read = (path: string) => readFileSync(path, 'utf8')
/** What stands in the :root block, name by name. */
const values = (css: string) => Object.fromEntries([...css.match(/^:root ?\{([^}]*)/m)![1]!.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim().toUpperCase()]))
const outlines = (svg: string) => [...svg.matchAll(/\bd="([^"]+)"/g)].map((m) => m[1]!).join('')

const tokens = values(read('brand/folyu-tokens.css'))

it.each(Object.entries(COPIES))('%s is what the app uses (if not: npm run brand)', (from, to) => {
  expect(readFileSync(to).equals(readFileSync(from))).toBe(true)
})

it('the app has the brand’s colors', () => {
  const app = values(read('frontend/src/app/globals.css'))
  const shared = Object.keys(app).filter((name) => name in tokens)
  expect(shared.length).toBeGreaterThan(20)
  expect(Object.fromEntries(shared.map((name) => [name, app[name]]))).toEqual(Object.fromEntries(shared.map((name) => [name, tokens[name]])))
})

it('so does the front page', () => {
  const page = values(read('frontend/landing/parts/base.css'))
  const same = { paper: 'background', ink: 'foreground', green: 'primary', hover: 'primary-hover', deep: 'deep', pale: 'pale', wash: 'accent', muted: 'muted-foreground', line: 'border', rest: 'rest', final: 'final', 'final-wash': 'final-wash' }
  for (const [here, there] of Object.entries(same)) expect(`${here} ${page[here]}`).toBe(`${here} ${tokens[there]}`)
})

it('the name is drawn from one set of outlines', () => {
  const original = outlines(read('brand/logo/svg/folyu-wordmark.svg'))
  expect(original.length).toBeGreaterThan(900)
  for (const file of ['frontend/src/components/folyu/logo.tsx', 'frontend/landing/parts/logo.html', 'frontend/landing/parts/logo-light.html']) expect(outlines(read(file)), file).toBe(original)
  const letters = [...read('frontend/landing/three/geo.js').matchAll(/^\s+([Flyu]): '([^']+)'/gm)].map((m) => m[2]).join('')
  expect(letters.length).toBeGreaterThan(700)
  expect(original.startsWith(letters)).toBe(true)
})
