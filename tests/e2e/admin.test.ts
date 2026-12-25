import { expect, newEmail, signIn, test } from './helpers'

test('only an allowlisted sign-in opens the admin view', async ({ page }) => {
  const owner = newEmail()
  await signIn(page, owner)
  await expect(page).toHaveURL(/\/setup$/)
  const denied = await page.goto('/admin')
  expect(denied?.status()).toBe(404)

  await page.context().clearCookies()
  await signIn(page, 'admin@folyu.example')
  await expect(page).toHaveURL(/\/admin$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Admin' })).toBeVisible()
  await expect(page.getByText(owner).first()).toBeVisible()
})
