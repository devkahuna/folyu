import { expect, test as base, type Locator, type Page } from '@playwright/test'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import type { SentMail } from '../../dev/pretend-outbox'
import type { AgencyClient, Made } from '../../dev/sample-agency'
import { isBusinessDay, nextOpen } from '../../backend/src/domain/business-time'
import { addDays, dayIn, daysBetween, mondayOf, type Day } from '@folyu/shared/dates'

export { expect }
export const NY = 'America/New_York'
const WORLD = 'http://localhost:3100/world'
const HOURS = { timezone: NY, businessHours: { start: '09:00', end: '17:00' } }

/** Everything outside Folyu: Stripe, email and time. */
export const world = {
  async agency(name: string, clients: AgencyClient[], permissions?: { invoices: 'write' | 'none' }): Promise<Omit<Made, 'account'> & { of: (client: string) => string }> {
    const response = await fetch(`${WORLD}/api/agency`, { method: 'POST', body: JSON.stringify({ name, clients, permissions }) })
    const made = (await response.json()) as Omit<Made, 'account'>
    return { ...made, of: (client) => made.invoices.find((i) => i.client === client && i.open)!.id }
  },
  press: async (what: string, fields: Record<string, string>) => void (await fetch(`${WORLD}/do/${what}`, { method: 'POST', body: new URLSearchParams(fields), redirect: 'manual' })),
  mail: async (to: string) => (await (await fetch(`${WORLD}/api/mail?to=${encodeURIComponent(to)}`)).json()) as SentMail[],
  clock: async () => (await (await fetch(`${WORLD}/api/clock`)).json()) as { now: string; busy: boolean },
  now: async () => new Date((await world.clock()).now),
  today: async (): Promise<Day> => dayIn(await world.now(), NY),
  async moveTo(at: Date) {
    await world.press('clock', { to: String(at.getTime()) })
    await expect.poll(async () => (await world.clock()).busy, { timeout: 150_000, intervals: [100, 250, 500] }).toBe(false)
  },
  forward: async (minutes: number) => world.moveTo(new Date((await world.now()).getTime() + minutes * 60_000)),
  days: async (n: number) => world.forward(n * 1440),
  /** The next Monday that isn't a holiday, and how many days off it is. */
  async nextMonday(): Promise<{ day: Day; away: number }> {
    const today = await world.today()
    let day = addDays(mondayOf(today), 7)
    while (!isBusinessDay(day)) day = addDays(day, 7)
    return { day, away: daysBetween(today, day) }
  },
  /** 9:01 on the next day people work, or right now if it's already that kind of moment. */
  async toWorkingHours() {
    const now = await world.now()
    const open = nextOpen(now, HOURS)
    // Leave the test some of the day: an approval at 16:50 would only go out tomorrow
    const late = open.getTime() === now.getTime() && nextOpen(new Date(now.getTime() + 3 * 3_600_000), HOURS).getTime() !== now.getTime() + 3 * 3_600_000
    const to = late ? nextOpen(new Date(now.getTime() + 9 * 3_600_000), HOURS) : open
    if (to > now) await world.moveTo(new Date(to.getTime() + 60_000))
  },
}

export const text = (page: Page, words: string | RegExp) => page.getByText(words).first()
/** The page behind the link in a message. */
export const linkIn = (mail: SentMail, path: '/p/' | '/stop/' | '/sign-in/open') => mail.html.match(new RegExp(`href="([^"]*${path}[^"]*)"`))![1]!.replaceAll('&amp;', '&')

export async function signIn(page: Page, email: string) {
  await page.goto('/sign-in')
  await page.getByLabel('Work email').fill(email)
  await page.getByRole('button', { name: 'Email me a link' }).click()
  await expect(page.getByRole('heading', { name: 'Your link is ready' })).toBeVisible()
  await expect(page.getByText(email.toLowerCase())).toBeVisible()
  const [mail] = await world.mail(email.toLowerCase())
  await page.goto(linkIn(mail!, '/sign-in/open'))
  await page.getByRole('button', { name: 'Open Folyu' }).click()
}

export async function fillCompany(page: Page) {
  await page.getByLabel('Company name').fill('Fieldwork')
  await page.getByLabel('Your name').fill('Maya Cole')
  await page.getByLabel('Postal address').fill('12 Canal St, Suite 4\nNew York, NY 10013')
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByLabel('Your Stripe key')).toBeVisible()
}

export async function goLive(page: Page) {
  await page.getByRole('button', { name: 'Go live' }).first().click()
  await page.getByRole('dialog').getByRole('button', { name: 'Go live' }).click()
  await expect(page.getByText('Test Mode is on')).toBeHidden()
}

export const newEmail = () => `maya-${randomBytes(4).toString('hex')}@fieldwork.example`

export type Desk = Awaited<ReturnType<typeof openDesk>>
/** An owner who has finished setting up, on a working morning. */
export async function openDesk(page: Page, clients: AgencyClient[], { live = true } = {}) {
  await world.toWorkingHours()
  const agency = await world.agency('Fieldwork LLC', clients)
  const email = newEmail()
  await signIn(page, email)
  await fillCompany(page)
  await page.getByLabel('Your Stripe key').fill(agency.key)
  await page.getByRole('button', { name: 'Connect', exact: true }).click()
  await page.getByLabel('Stripe’s own reminders are off').check()
  await page.getByRole('button', { name: 'Open my inbox' }).click()
  await expect(page.getByRole('heading', { level: 1, name: /need you|needs you|All clear/ })).toBeVisible({ timeout: 30_000 })
  if (live) await goLive(page)
  return {
    email,
    agency,
    /** The card of one client in the inbox, opened. */
    async card(client: string): Promise<Locator> {
      const row = page.getByRole('button', { name: new RegExp(`^${client}`) }).first()
      if ((await row.getAttribute('aria-expanded')) !== 'true') await row.click()
      return page.getByRole('article', { name: new RegExp(`^${client}`) })
    },
    /** Emails that reached this client, newest first. */
    toClient: async (address: string, since?: Date) => (await world.mail(address)).filter((m) => / via Folyu" </.test(m.from) && (!since || new Date(m.at) >= since)),
    toMe: async (subject: RegExp) => (await world.mail(email)).filter((m) => subject.test(m.subject)),
  }
}

/** What Folyu and its jobs logged as an error, line by line. */
const errorsLogged = () => readFileSync('.local/e2e/log', 'utf8').split('\n').filter((line) => line.includes('"level":"error"'))

/** A page can be read a moment before it listens to clicks and keys. People don't notice, tests do. */
async function listens(page: Page) {
  await page.waitForFunction(() => {
    const main = document.querySelector('main') ?? document.body
    return !document.querySelector('script[src*="/_next/"]') || Object.keys(main).some((key) => key.startsWith('__reactProps$'))
  })
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done))))
}

/** Fails a test when a page logs an error, an answer comes back broken, or Folyu itself says something went wrong. */
export const test = base.extend<{ watch: void }>({
  page: async ({ page }, use) => {
    const goto = page.goto.bind(page)
    const reload = page.reload.bind(page)
    page.goto = async (...to) => {
      const answer = await goto(...to)
      await listens(page)
      return answer
    }
    page.reload = async (...how) => {
      const answer = await reload(...how)
      await listens(page)
      return answer
    }
    await use(page)
  },
  watch: [
    async ({ page }, use) => {
      const wrong: string[] = []
      const before = errorsLogged().length
      page.on('pageerror', (e) => wrong.push(String(e)))
      page.on('console', (m) => m.type() === 'error' && !/status of 404/.test(m.text()) && wrong.push(m.text().slice(0, 300)))
      page.on('response', (r) => r.status() >= 500 && wrong.push(`${r.status()} ${r.url()}`))
      await use()
      expect([...wrong, ...errorsLogged().slice(before)]).toEqual([])
    },
    { auto: true },
  ],
})
