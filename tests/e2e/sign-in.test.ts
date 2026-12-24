import { expect, fillCompany, linkIn, newEmail, signIn, test, text, world } from './helpers'

test('Signing in: a link that works once, coming back, and Google staying away until it’s set up', async ({ page, context }) => {
  const me = newEmail()

  await test.step('what’s wrong is said at the field', async () => {
    await page.goto('/sign-in')
    await expect(page.getByRole('button', { name: /Google/ })).toHaveCount(0)
    await page.getByLabel('Work email').fill('maya@fieldwork')
    await page.getByRole('button', { name: 'Email me a link' }).click()
    await expect(text(page, /That doesn’t look like an email address/)).toBeVisible()
  })

  await test.step('the try-out copy says where the link really is', async () => {
    await page.getByLabel('Work email').fill(newEmail())
    await page.getByRole('button', { name: 'Email me a link' }).click()
    await page.getByRole('link', { name: 'Open the pretend mailbox' }).click()
    await expect(page.getByRole('heading', { name: 'Mailbox' })).toBeVisible()
  })

  await test.step('nobody gets in without signing in', async () => {
    for (const path of ['/inbox', '/clients', '/settings', '/billing', '/setup', '/results']) {
      await page.goto(path)
      await expect(page).toHaveURL(/\/sign-in$/)
    }
    expect((await page.request.get('/api/export/invoices')).status()).toBe(401)
    expect((await page.request.get('/api/logo')).status()).toBe(401)
  })

  await test.step('sign up, and the link is used up', async () => {
    await signIn(page, me)
    await expect(page).toHaveURL(/\/setup$/)
    await fillCompany(page)
    const [mail] = await world.mail(me)
    const link = linkIn(mail!, '/sign-in/open')
    await context.clearCookies()
    // A mail scanner that opens the page doesn't use the link up. Pressing the button does, and it was pressed once already.
    await page.goto(link)
    await page.getByRole('button', { name: 'Open Folyu' }).click()
    await expect(page).toHaveURL(/\/sign-in\?used=1/)
    await expect(text(page, /That link has been used/)).toBeVisible()
  })

  await test.step('come back with a new link, to the same workspace', async () => {
    await signIn(page, me.toUpperCase())
    await expect(page).toHaveURL(/\/setup$/)
    await expect(text(page, 'Fieldwork, Maya Cole')).toBeVisible()
  })

  await test.step('sign out', async () => {
    await page.locator('header').getByText('Fieldwork', { exact: true }).click()
    await page.getByRole('button', { name: 'Sign out' }).click()
    await expect(page).toHaveURL(/\/sign-in$/)
    await page.goto('/inbox')
    await expect(page).toHaveURL(/\/sign-in$/)
  })
})
