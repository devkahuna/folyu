import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { who } from '../../frontend/landing/who'

/** The front page, on its own: the bar at the top, the steps that stay put while you scroll, and the footer that climbs over the audit. */
const APP = '/'
const open = async (page: Page, width: number, height: number) => {
  await page.setViewportSize({ width, height })
  await page.goto(APP)
  await expect(page.locator('html')).toHaveClass(/js/)
}
const scrollTo = (page: Page, y: number) => page.evaluate((top) => window.scrollTo({ top, behavior: 'instant' }), y)
const top = (page: Page, selector: string) => page.locator(selector).evaluate((e) => e.getBoundingClientRect().top)
const settled = async (page: Page) => {
  let last = -1
  await expect.poll(async () => { const now = await page.evaluate(() => scrollY), same = now === last; last = now; return same }, { intervals: [150] }).toBe(true)
}

test('the bar stays on one line at every width, and nothing hangs off the side', async ({ page }) => {
  for (const [width, height] of [[1440, 900], [1024, 768], [915, 800], [880, 800], [820, 1180], [768, 1024], [390, 844], [320, 640]] as const) {
    await open(page, width, height)
    const bar = await page.locator('.nav').evaluate((nav) => {
      const shown = [...nav.querySelectorAll('.logo, .links a, .menu, .in, .btn')].filter((e) => e.checkVisibility({ visibilityProperty: true }) && e.getBoundingClientRect().width > 0).map((e) => e.getBoundingClientRect()).sort((a, b) => a.left - b.left)
      return { tallest: Math.max(...shown.map((r) => r.height)), overlap: shown.some((r, i) => i > 0 && r.left < shown[i - 1]!.right - 1), right: Math.max(...shown.map((r) => r.right)) }
    })
    expect(bar.tallest, `${width} px`).toBeLessThanOrEqual(46)
    expect(bar.overlap, `${width} px`).toBe(false)
    expect(bar.right, `${width} px`).toBeLessThanOrEqual(width)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${width} px`).toBe(0)
  }
})

test('on a phone, Menu shows the links and puts them away again', async ({ page }) => {
  await open(page, 390, 844)
  const menu = page.getByRole('button', { name: 'Menu' })
  const links = page.getByRole('navigation', { name: 'Main' }).getByRole('link')
  await expect(menu).toHaveAttribute('aria-expanded', 'false')
  await expect(links).toHaveCount(0)

  await menu.click()
  await expect(menu).toHaveAttribute('aria-expanded', 'true')
  await expect(links).toHaveText([/Follow-ups/, /Money Inbox/, /How it works/, /Pricing/, /Sign in/])
  await page.locator('h1').click()
  await expect(menu).toHaveAttribute('aria-expanded', 'false')

  // With the keyboard: open, walk in, leave with Escape, and you're back on the button
  await menu.focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  await expect(links.first()).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(menu).toBeFocused()
  await expect(links).toHaveCount(0)

  await menu.click()
  await links.filter({ hasText: 'Pricing' }).click()
  await expect(menu).toHaveAttribute('aria-expanded', 'false')
  await settled(page)
  expect(Math.abs(await top(page, '#pricing'))).toBeLessThan(120)
})

for (const [name, width, height] of [['a desktop', 1366, 768], ['a tablet', 820, 1180], ['a phone', 390, 844]] as const) {
  test(`how it works stays put on ${name} while the steps open and their pictures slide in`, async ({ page }) => {
    await open(page, width, height)
    const { from, share } = await page.locator('#steps').evaluate((e: HTMLElement) => ({ from: e.getBoundingClientRect().top + scrollY, share: (e.offsetHeight - e.querySelector<HTMLElement>('.hold')!.offsetHeight) / 3.55 }))
    const steps = page.locator('.stp button')
    const pictures = page.locator('.stills img')
    for (const [i, name] of ['Connect Stripe', 'Monday Money Inbox', 'You approve', 'Clients pay'].entries()) {
      await scrollTo(page, from + (i + 0.2) * share)
      await expect(steps.nth(i)).toHaveAttribute('aria-expanded', 'true')
      await expect(page.locator('.stp button[aria-expanded="true"]')).toHaveText([name])
      expect(Math.abs(await top(page, '.hold')), `${name}, at ${await page.evaluate(() => scrollY)}`).toBeLessThan(1)
      await expect.poll(() => pictures.evaluateAll((all) => all.map((e) => getComputedStyle(e).visibility === 'visible'))).toEqual([0, 1, 2, 3].map((n) => n === i))
      await expect(page.locator('.hold')).toBeInViewport({ ratio: 0.99 })
    }
    // Halfway between two steps, both pictures are on screen
    await scrollTo(page, from + 0.76 * share)
    await expect.poll(() => pictures.evaluateAll((all) => all.filter((e) => getComputedStyle(e).visibility === 'visible').length)).toBe(2)

    // A click goes to its step, wherever you are
    await steps.nth(2).click()
    await settled(page)
    await expect(steps.nth(2)).toHaveAttribute('aria-expanded', 'true')
    await expect(page.locator('.stp li').nth(2).locator('p')).toBeVisible()
  })

  test(`the audit stays put on ${name} until the whole footer is over it`, async ({ page }) => {
    await open(page, width, height)
    const at = await page.locator('#audit').evaluate((e) => e.getBoundingClientRect().top + scrollY)
    await scrollTo(page, at + height * 0.3)
    expect(Math.abs(await top(page, 'section.audit'))).toBeLessThan(1)
    expect(Math.abs((await top(page, '.end')) - height * 0.7)).toBeLessThan(2)
    await scrollTo(page, 1e6)
    await expect.poll(async () => Math.abs(await top(page, '.end'))).toBeLessThan(1)
    await expect(page.locator('.end')).toBeInViewport({ ratio: 0.99 })
    await expect(page.getByRole('link', { name: 'Terms' })).toBeInViewport()
    await expect(page.locator('.nav')).toHaveClass(/away/)
  })
}

test('every link to a part of the page lands on it', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const [width, height] of [[1366, 768], [390, 844]] as const) {
    await open(page, width, height)
    const parts = await page.locator('a[href^="#"]').evaluateAll((all) => [...new Set(all.map((a) => a.getAttribute('href')!))].filter((h) => h.length > 1))
    expect(parts).toEqual(expect.arrayContaining(['#story', '#inbox', '#steps', '#pricing', '#audit']))
    for (const part of parts) {
      await page.locator(`a[href="${part}"]`).first().evaluate((a: HTMLAnchorElement) => a.click())
      await settled(page)
      // The follow-ups play in front of the big name, so that link goes to the first of them and not to the top of a part
      if (part === '#story') await expect(page.locator('.story .mail')).toBeInViewport({ ratio: 0.99 })
      else expect(Math.abs(await top(page, part)), `${part} at ${width} px`).toBeLessThan(150)
      if (part === '#audit') await expect(page.locator('section.audit form')).toBeInViewport({ ratio: 0.99 })
    }
  }
})

test('the whole footer fits in one window, once our address is in it too', async ({ page }) => {
  const { contact, address } = who({ SUPPORT_EMAIL: 'support@folyu.example', COMPANY_ADDRESS: '548 Market Street, Suite 100|San Francisco, CA 94104' })
  // On phones, with the browser's own bars and without
  for (const [width, height] of [[1440, 900], [1024, 768], [915, 800], [768, 1024], [430, 932], [390, 844], [390, 664], [375, 553], [360, 616], [320, 568]] as const) {
    await open(page, width, height)
    const over = () => page.locator('.end').evaluate((e) => Math.round(e.getBoundingClientRect().height - innerHeight))
    expect(await over(), `${width} × ${height}`).toBe(0)
    await page.evaluate(([contact, address]) => {
      document.querySelector('.foot address')?.remove()
      if (!document.querySelector('.foot a[href^="mailto:"]')) document.querySelector('.foot .cols')!.insertAdjacentHTML('beforeend', contact!)
      document.querySelector('.last p')!.insertAdjacentHTML('afterend', address!)
    }, [contact, address])
    await expect(page.locator('.foot').getByRole('link', { name: /@/ })).toBeVisible()
    expect(await over(), `${width} × ${height} with the address`).toBe(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${width} × ${height}`).toBe(0)
  }
})

test('held sideways, a phone shows the whole message, with the timeline beside it', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  // The last three are what a browser's own bars leave
  for (const [width, height] of [[667, 375], [844, 390], [932, 430], [568, 320], [640, 300], [800, 304]] as const) {
    await open(page, width, height)
    await expect(page.locator('.intro h1')).toBeInViewport({ ratio: 1 })
    await expect(page.locator('.intro .btn')).toBeInViewport({ ratio: 1 })
    // The words under the name start below the scene and end above the window's edge
    expect(await page.evaluate(() => {
      const [scene, name, line] = ['.view', '.readout b', '.readout span'].map((s) => document.querySelector(s)!.getBoundingClientRect())
      return name!.top >= scene!.bottom && line!.bottom <= innerHeight
    }), `${width} px`).toBe(true)
    await page.locator('a[href="#story"]').first().evaluate((a: HTMLAnchorElement) => a.click())
    await settled(page)
    for (const step of [1, 2, 3, 4, 5]) {
      await page.locator(`[data-go="${step}"]`).click()
      await settled(page)
      for (const part of ['.days', '.sheet', '.when']) await expect(page.locator(`.story ${part}`), `${part} of step ${step} at ${width} px`).toBeInViewport({ ratio: 0.99 })
      expect(await page.evaluate(() => {
        const [nav, days, sheet, when] = ['.nav .wrap', '.days', '.sheet', '.when'].map((s) => document.querySelector(s)!.getBoundingClientRect())
        return days!.top >= nav!.bottom - 12 && sheet!.top >= days!.bottom && when!.right <= sheet!.left
      }), `step ${step} at ${width} px`).toBe(true)
    }
  }
})

test('somebody asks for an audit', async ({ page }) => {
  await open(page, 390, 844)
  const form = page.locator('section.audit form')
  await form.scrollIntoViewIfNeeded()
  await form.getByLabel('Company').fill('Fieldwork')
  await form.getByLabel('Email').fill('not an address')
  await form.getByRole('button').click()
  await expect(form.getByRole('alert')).toHaveText(/email/i)
  await form.getByLabel('Email').fill('maya@fieldwork.test')
  await form.getByLabel('Roughly how much is overdue?').selectOption('$20,000 to $50,000')
  await form.getByRole('button').click()
  await expect(page.locator('.a-ok')).toContainText('24 hours')
  await expect(page.locator('.a-ok')).toBeInViewport()
})

test('it has no accessibility faults, with the menu open too', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const faults = async () => (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)
  await open(page, 1440, 900)
  expect(await faults()).toEqual([])
  await open(page, 390, 844)
  await page.getByRole('button', { name: 'Menu' }).click()
  await expect(page.locator('.links b').first()).toBeVisible()
  expect(await faults()).toEqual([])
})

test('it all reads without scripts, and when ours never arrives or stops halfway', async ({ browser }) => {
  for (const [scripts, ours] of [['off', ''], ['on', 'lost'], ['on', 'document.documentElement.classList.add("js"); throw new Error("halfway")']] as const) {
    const context = await browser.newContext({ javaScriptEnabled: scripts === 'on', viewport: { width: 390, height: 844 } })
    const page = await context.newPage()
    if (ours) await page.route('**/landing/assets/page-*.js', (route) => (ours === 'lost' ? route.abort() : route.fulfill({ contentType: 'text/javascript', body: ours })))
    await page.goto(APP)
    for (const words of ['Connect Stripe', 'Folyu gets a read-only key.', 'Clients pay', 'What you pay, and when']) await expect(page.getByText(words).first()).toBeVisible()
    const bar = page.getByRole('navigation', { name: 'Main' })
    await expect(bar.getByRole('link', { name: 'Pricing' })).toBeVisible()
    // What only a script can fill isn't there, and neither is a link to it
    await expect(bar.getByRole('link', { name: 'Follow-ups' })).toBeHidden()
    await expect(page.locator('.view')).toBeHidden()
    await page.getByText('Yearly', { exact: true }).click()
    await expect(page.getByText('a year', { exact: true })).toBeVisible()
    expect(await page.evaluate('document.documentElement.scrollWidth - innerWidth')).toBe(0)
    await context.close()
  }
})
