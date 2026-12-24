/**
 * Builds the front page from this folder into public/landing: npm run landing (npm run build does it too).
 * Files get their content's hash in their name, so browsers can keep them for good. The prices come from the same file
 * the billing page uses. What isn't set yet, like the company's address, is left out and not shown as a gap.
 */
import { build } from 'esbuild'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { basename, extname, join, relative, resolve } from 'node:path'
import { FOUNDER, PRICES, TRIAL_DAYS } from '@folyu/shared/prices'
import { appUrl, features } from '@folyu/backend/env'
import { loadEnv } from '@folyu/backend/load-env'
import { who } from './who'

const FROM = import.meta.dirname
const BRAND = join(FROM, '../../brand/web')
const PUBLIC = join(FROM, '../public')
const TO = join(PUBLIC, 'landing')
const ASSETS = `${TO}/assets`
const dollars = (cents: number) => `$${(cents / 100).toLocaleString('en-US')}`

export async function buildLanding(): Promise<{ page: number; script: number }> {
  rmSync(TO, { recursive: true, force: true })
  mkdirSync(ASSETS, { recursive: true })

  const css = ['parts/base.css', 'parts/app.css', 'style.css'].map((f) => `@import "./${f}";`).join('\n')
  const result = await build({
    entryPoints: { page: `${FROM}/main.js`, plain: `${FROM}/plain.js` },
    bundle: true,
    minify: true,
    format: 'esm',
    target: ['es2022', 'chrome111', 'firefox114', 'safari16.4'],
    legalComments: 'none',
    outdir: ASSETS,
    entryNames: '[name]-[hash]',
    metafile: true,
  })
  const styles = await build({
    stdin: { contents: css, loader: 'css', resolveDir: FROM, sourcefile: 'page.css' },
    bundle: true,
    minify: true,
    target: ['chrome111', 'firefox114', 'safari16.4'],
    loader: { '.woff2': 'file' },
    outdir: ASSETS,
    entryNames: 'page-[hash]',
    assetNames: '[name]-[hash]',
    metafile: true,
  })
  const plain = await build({ entryPoints: [`${FROM}/plain.css`], minify: true, outdir: ASSETS, entryNames: '[name]-[hash]', metafile: true })
  const url = (file: string) => `/${relative(PUBLIC, resolve(file))}`
  const made = (outputs: object, ending: string, name = '') => url(Object.keys(outputs).find((f) => f.endsWith(ending) && basename(f).startsWith(name))!)
  const image = (name: string) => {
    const own = join(FROM, 'images', name)
    const from = existsSync(own) ? own : join(BRAND, name) // the icon and the link picture come straight from the brand
    const hashed = `${basename(name, extname(name))}-${createHash('sha256').update(readFileSync(from)).digest('hex').slice(0, 8)}${extname(name)}`
    copyFileSync(from, join(ASSETS, hashed))
    return `/landing/assets/${hashed}`
  }

  const facts: Record<string, string> = {
    url: appUrl(),
    month: dollars(PRICES.month.cents),
    year: dollars(PRICES.year.cents),
    founder: dollars(PRICES.month.cents - FOUNDER.offCents),
    founderMonths: String(FOUNDER.months),
    founderPlaces: String(FOUNDER.places),
    yearSaves: dollars(PRICES.month.cents * 12 - PRICES.year.cents),
    trialDays: String(TRIAL_DAYS),
    thisYear: String(new Date().getFullYear()),
    ...who(process.env),
    // Only a language model can learn from past emails. Without one the page doesn't promise it
    voice: features().model ? '<b>Drafts in your voice</b>Learned from your past emails' : '<b>Drafts in four tones</b>Friendly, Standard, Firm and Final',
  }
  const include = (text: string): string => text.replace(/<!--\s*@include\s+(\S+)\s*-->/g, (_, file: string) => include(readFileSync(join(FROM, file), 'utf8').trim()))
  const html = include(readFileSync(join(FROM, 'index.html'), 'utf8'))
    .replace(/\{\{(\w+)\}\}/g, (_, name: string) => {
      const fact = facts[name]
      if (fact === undefined) throw new Error(`The landing page asks for {{${name}}}, which landing/build.ts doesn’t know`)
      return fact
    })
    .replace(/@img\/([\w.-]+)/g, (_, name: string) => image(name))
    .replace('@font/hanken.woff2', made(styles.metafile.outputs, '.woff2', 'hanken'))
    .replace('@css', made(styles.metafile.outputs, '.css'))
    .replace('@js', made(result.metafile.outputs, '.js', 'page'))
    .replace('@plain.css', made(plain.metafile.outputs, '.css'))
    .replace('@plain.js', made(result.metafile.outputs, '.js', 'plain'))
  writeFileSync(join(TO, 'index.html'), html)
  return { page: html.length, script: Object.values(result.metafile.outputs).reduce((all, file) => all + file.bytes, 0) }
}

if (process.argv[1]?.endsWith('landing/build.ts')) {
  loadEnv()
  const { page, script } = await buildLanding()
  console.log(`The landing page is built: ${Math.round(page / 1024)} KB, and ${Math.round(script / 1024)} KB of script.`)
}
