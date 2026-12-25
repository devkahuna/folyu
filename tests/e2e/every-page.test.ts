import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, linkIn, openDesk, signIn, test, world } from './helpers'

/** Every page on a desk and on a phone: no accessibility faults, nothing cut off at the side or lying over something else, a title that says what it's for. */
const SIZES = [
  { name: 'desk', width: 1360, height: 900 },
  { name: 'phone', width: 375, height: 812 },
  { name: 'small phone', width: 320, height: 640 },
]

async function faultsOf(page: Page, path: string, size: string, first?: () => Promise<unknown>): Promise<string[]> {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(path)
  await page.waitForLoadState('networkidle')
  await first?.()
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze()
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  // Words that run off the side, unless they end in "…" on purpose
  const cut = await page.evaluate(() => {
    const out: string[] = []
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const parent = n.parentElement!
      if (!n.textContent!.trim() || !parent.checkVisibility({ visibilityProperty: true, opacityProperty: true }) || parent.closest('.sr-only, .sr')) continue
      const range = document.createRange()
      range.selectNodeContents(n)
      const box = range.getBoundingClientRect()
      const trimmed = getComputedStyle(parent.closest('.truncate, .sm\\:truncate') ?? parent).textOverflow === 'ellipsis'
      if (box.width > 1 && box.right > innerWidth + 1 && !trimmed) out.push(n.textContent!.trim().slice(0, 50))
    }
    // The same for boxes. The page clips what sticks out, so nothing else would tell us
    for (const e of document.querySelectorAll('.sheet, .page, input, select, textarea, button, img, svg, a.btn')) if (e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !e.closest('.sr-only, .sr') && e.getBoundingClientRect().right > innerWidth + 1) out.push(`${e.tagName.toLowerCase()} ${e.getAttribute('name') ?? (e as HTMLElement).innerText?.slice(0, 40) ?? ''}`)
    return out
  })
  // Neighbors in a row or a grid that lie over each other. Parts placed by hand (position: absolute) are left out.
  const over = await page.evaluate(() => {
    const drawn: { box: DOMRect; of: Element }[] = []
    const look = (e: Element) => {
      if (/absolute|fixed|sticky/.test(getComputedStyle(e).position) || !e.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return
      // Words that end in "…" on purpose take no more room than their box
      if (/^(svg|img|input|textarea|select|button)$/i.test(e.tagName) || getComputedStyle(e).textOverflow === 'ellipsis') return void drawn.push({ box: e.getBoundingClientRect(), of: e })
      for (const n of e.childNodes) {
        if (n instanceof Element) look(n)
        else if (n.nodeType === Node.TEXT_NODE && n.textContent!.trim()) {
          const range = document.createRange()
          range.selectNodeContents(n)
          for (const box of range.getClientRects()) drawn.push({ box, of: e })
        }
      }
    }
    look(document.body)
    const out = new Set<string>()
    for (let i = 0; i < drawn.length; i++)
      for (let k = i + 1; k < drawn.length; k++) {
        const [a, b] = [drawn[i]!, drawn[k]!]
        // Letters of a tight heading reach a few pixels past their line, so that much is allowed
        if (Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left) <= 3 || Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top) <= 6) continue
        let both = a.of
        while (!both.contains(b.of)) both = both.parentElement!
        if (/flex|grid/.test(getComputedStyle(both).display)) out.add((both as HTMLElement).innerText.replace(/\s+/g, ' ').slice(0, 70))
      }
    return [...out]
  })
  // Links with the class `tap` have a larger invisible area around them
  const small = await page.locator('button:not(.tap):visible, a.btn:visible, a.call:visible, input:visible:not([type=radio]):not([type=checkbox]), select:visible').evaluateAll((all) => all.filter((e) => e.getBoundingClientRect().height < 24).map((e) => e.outerHTML.slice(0, 90)))
  const at = `${path.replace(/[\w-]{30,}/, '…')} on a ${size}`
  return [...violations.map((v) => `${at}: ${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`), ...(wide > 0 ? [`${at}: ${wide} px too wide`] : []), ...(await page.title() ? [] : [`${at}: no title`]), ...small.map((s) => `${at}: too small to press: ${s}`), ...cut.map((c) => `${at}: cut off: ${c}`), ...over.map((o) => `${at}: lies over its neighbor: ${o}`)]
}

test('every page is sound, on a desk and on a phone', async ({ page }) => {
  test.setTimeout(15 * 60_000) // Nineteen pages in three sizes, a few seconds each
  const faults = await faultsOf(page, '/sign-in', 'desk')
  const dana = 'dana@acme-pages.example'
  const desk = await openDesk(page, [
    { name: 'Acme', person: 'Dana Reyes', email: dana, past: [{ ago: 40, late: 3, amount: 420_000, what: 'Retainer' }], open: [{ late: 5, amount: 680_000, what: ['Phase 2 identity'] }, { late: -6, amount: 90_000, what: ['Stationery'] }] },
    { name: 'A very long client name that goes on, Partners & Associates International', person: 'Maximiliana Featherstonehaugh', email: 'maximiliana.featherstonehaugh@a-very-long-domain-name-for-a-client.example', open: [{ late: 38, amount: 123_456_789, what: ['A project with a rather long description that doesn’t fit on one line anywhere'] }] },
    { name: 'Nobody Known', person: null, email: null, open: [{ late: 12, amount: 50_000, what: ['Workshop'] }] },
    // The three biggest start on VIP, so this one is on Standard, whose words beside the Dial are longer
    { name: 'Kestrel', person: 'Ola', email: 'ola@kestrel.example', open: [{ late: 13, amount: 20_000, what: ['Icons'] }] },
  ])
  await (await desk.card('Acme')).getByRole('button', { name: 'Approve' }).click()
  await expect(page.getByText('Going to Dana in 15 minutes.').first()).toBeVisible()
  await world.forward(20)
  const [mail] = await world.mail(dana)
  await page.goto('/clients')
  const clients = await page.getByRole('link', { name: /Acme|A very long client name/ }).evaluateAll((all) => all.map((a) => a.getAttribute('href')!))
  const invoices: string[] = []
  for (const path of clients) {
    await page.goto(path)
    invoices.push((await page.locator('a[href^="/invoices/"]').first().getAttribute('href'))!)
  }
  await page.goto('/inbox')
  const message = await page.getByRole('article').first().getByRole('link', { name: 'Edit' }).getAttribute('href')

  for (const { name, width, height } of SIZES)
    await test.step(name, async () => {
      await page.setViewportSize({ width, height })
      const theirs = [linkIn(mail!, '/p/'), linkIn(mail!, '/stop/')].map((u) => new URL(u).pathname)
      for (const path of ['/inbox', message!, '/clients', ...clients, ...invoices, '/results', '/settings', '/billing', '/setup', '/terms', '/privacy', ...theirs, '/p/not-a-link', '/not-a-page']) faults.push(...(await faultsOf(page, path, name)))
      faults.push(...(await faultsOf(page, '/inbox', `${name}, with another card open`, () => desk.card('Kestrel'))))
      faults.push(...(await faultsOf(page, theirs[0]!, `${name}, with a form open`, () => page.getByText('Pick a date to pay').click())))
    })
  await page.context().clearCookies()
  await signIn(page, 'admin@folyu.example')
  await expect(page).toHaveURL(/\/admin$/)
  const workspace = (await page.locator('li', { hasText: desk.email }).locator('a[href^="/admin/"]').first().getAttribute('href'))!
  for (const { name, width, height } of SIZES) {
    await test.step(`${name}, admin`, async () => {
      await page.setViewportSize({ width, height })
      faults.push(...(await faultsOf(page, '/admin', name)))
      faults.push(...(await faultsOf(page, workspace, name)))
    })
  }
  expect(faults).toEqual([])
})
