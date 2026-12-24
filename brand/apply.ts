/**
 * Puts the brand where the app needs it: npm run brand
 * brand/ holds the originals. Next.js wants its icons next to the pages, so those five are copies, and tests/unit/brand.test.ts fails when one differs.
 * The front page needs no copies: its build reads brand/web itself (frontend/landing/build.ts).
 */
import { copyFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')

export const COPIES: Record<string, string> = {
  'brand/web/favicon.ico': 'frontend/public/favicon.ico',
  'brand/web/icon.svg': 'frontend/src/app/(folyu)/icon.svg',
  'brand/web/apple-icon.png': 'frontend/src/app/(folyu)/apple-icon.png',
  'brand/web/opengraph-image.png': 'frontend/src/app/(folyu)/opengraph-image.png',
  'brand/web/opengraph-image.alt.txt': 'frontend/src/app/(folyu)/opengraph-image.alt.txt',
}

if (process.argv[1]?.endsWith('brand/apply.ts')) {
  for (const [from, to] of Object.entries(COPIES)) copyFileSync(join(ROOT, from), join(ROOT, to))
  console.log(`${Object.keys(COPIES).length} files copied from brand/web into frontend/. The front page picks up its own at the next build.`)
}
