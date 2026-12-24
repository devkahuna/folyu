import { readFileSync } from 'node:fs'
import postgres from 'postgres'
import { EXPORTS } from '../../backend/src/use-cases/export'
import { expect, linkIn, openDesk, test, text, world } from './helpers'

/** P10: "Search logs for secrets." The stack writes everything the app and the jobs log to a file, and this reads it after real use. */
test('the logs hold no key, no address, no link and nothing a client wrote', async ({ page, context }) => {
  const dana = 'dana.reyes@acme-secrets.example'
  const desk = await openDesk(page, [{ name: 'Acme', person: 'Dana Reyes', email: dana, open: [{ late: 5, amount: 680_000, what: ['Phase 2 identity'] }] }])
  await (await desk.card('Acme')).getByRole('button', { name: 'Approve' }).click()
  await expect(text(page, 'Going to Dana in 15 minutes.')).toBeVisible()
  await world.forward(20)
  const [mail] = await world.mail(dana)
  const link = linkIn(mail!, '/p/')
  const theirs = await context.newPage()
  await theirs.goto(link)
  await theirs.getByText('There’s a problem with this invoice').click()
  await theirs.getByLabel('What’s wrong?').fill('A very private sentence about our finances.')
  await theirs.getByRole('button', { name: 'Tell Fieldwork' }).click()
  await expect(theirs.getByText('Your message is in')).toBeVisible()
  await world.press('reply', { id: mail!.id, text: 'Another private sentence.' })
  await world.press('stripe', { down: '1' })
  await world.forward(20)
  await world.press('stripe', { down: '' })
  await theirs.goto('/p/not-a-link-at-all')

  const log = readFileSync('.local/e2e/log', 'utf8')
  expect(log).toContain('sync.done')
  expect(log).toContain('dispatch.done')
  const signIn = (await world.mail(desk.email)).at(-1)!
  const secrets = [desk.agency.key, dana, desk.email, new URL(link).pathname.split('/').at(-1)!, new URL(linkIn(signIn, '/sign-in/open')).searchParams.get('t')!, 'A very private sentence', 'Another private sentence', 'Dana Reyes', '6,800']
  for (const secret of secrets) expect(log.includes(secret), `the log has ${secret.slice(0, 12)}…`).toBe(false)
})

/** P00, rule 3: keys are "never returned to the browser". This asks for everything a browser can get, and reads it. */
test('nothing Folyu answers holds a key, its own or the owner’s', async ({ page, context }) => {
  const heard: { from: string; body: string }[] = []
  // What the forms answer while a key is being pasted
  const answers: Promise<unknown>[] = []
  page.on('response', (r) => r.request().method() === 'POST' && answers.push(r.text().then((body) => heard.push({ from: `POST ${r.url()}`, body }), () => {})))
  const dana = 'dana@acme-answers.example'
  const desk = await openDesk(page, [{ name: 'Acme', person: 'Dana Reyes', email: dana, open: [{ late: 5, amount: 680_000, what: ['Phase 2 identity'] }, { late: 9, amount: 90_000, what: ['Stationery'] }] }])
  await (await desk.card('Acme')).getByRole('button', { name: 'Approve' }).click()
  await expect(text(page, 'Going to Dana in 15 minutes.')).toBeVisible()
  await world.forward(20)
  await Promise.all(answers)
  expect(heard.length).toBeGreaterThan(3)

  const get = async (path: string, headers = {}) => {
    const answer = await context.request.get(path, { headers, maxRedirects: 0 })
    const body = `${JSON.stringify(answer.headers())}\n${await answer.text()}`
    heard.push({ from: path, body })
    return body
  }
  const [mail] = await world.mail(dana)
  const theirs = [linkIn(mail!, '/p/'), linkIn(mail!, '/stop/')].map((u) => new URL(u).pathname)
  const pages = ['/', '/sign-in', '/inbox', '/clients', '/results', '/settings', '/billing', '/setup', '/privacy', '/terms', '/not-a-page', ...theirs, `${theirs[0]}/pay`, '/api/health', '/api/inbox-time', ...EXPORTS.map((name) => `/api/export/${name}`)]
  const files = new Set<string>()
  const more = new Set<string>()
  for (const path of pages) {
    const body = await get(path)
    for (const [file] of body.matchAll(/\/_next\/static\/[\w./~-]+\.js/g)) files.add(file)
    for (const [link] of body.matchAll(/\/(clients|invoices|messages)\/[0-9a-f-]{36}/g)) more.add(link)
    // The same page as Next.js asks for it when a link is pressed
    await get(path, { RSC: '1' })
  }
  expect(more.size).toBeGreaterThan(2)
  expect(files.size).toBeGreaterThan(5)
  for (const path of [...more, ...files]) await get(path)

  const own = Object.fromEntries(readFileSync('.local/e2e/env', 'utf8').split('\n').map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]))
  const db = postgres(own.DATABASE_URL!, { max: 1 })
  const sealed = (await db`select encrypted_key from app.stripe_connection`).map((row) => String(row.encrypted_key))
  await db.end()
  expect(sealed.length).toBeGreaterThan(0)
  const keys = [desk.agency.key, ...sealed, ...['ENCRYPTION_KEY', 'SUPABASE_SECRET_KEY', 'STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'RESEND_API_KEY', 'RESEND_WEBHOOK_SECRET', 'DATABASE_URL'].map((name) => own[name]!)]
  for (const { from, body } of heard) {
    for (const key of keys) expect(body.includes(key), `${from} has ${key.slice(0, 8)}…`).toBe(false)
    expect(body.match(/\b(?:[rs]k|whsec|sb_secret)_(?:live_|test_)?[A-Za-z0-9]{12,}/)?.[0] ?? null, from).toBeNull()
  }
})
