import { expect, openDesk, test, text, world } from './helpers'

test('Our own billing: trial, founder price, a failed payment, the end, and leaving', async ({ page }) => {
  const dana = 'dana@acme-plan.example'
  const desk = await openDesk(page, [{ name: 'Acme', person: 'Dana Reyes', email: dana, open: [{ late: 5, amount: 680_000, what: ['Phase 2 identity'] }] }])

  await test.step('subscribe at the founder price', async () => {
    await page.goto('/billing')
    await expect(page.getByRole('heading', { level: 1, name: /Your trial has 14 days left/ })).toBeVisible()
    await expect(text(page, '$29 a month')).toBeVisible()
    await page.getByRole('button', { name: 'Subscribe' }).click()
    await expect(text(page, '$29.00')).toBeVisible()
    await page.getByRole('button', { name: 'Subscribe' }).click()
    await expect(page.getByRole('heading', { level: 1, name: /You’re subscribed, and your trial runs until/ })).toBeVisible({ timeout: 20_000 })
    await expect(text(page, /\$29 a month, the founder price/)).toBeVisible()
  })

  await test.step('a failed payment is one email and changes nothing else', async () => {
    await page.getByRole('button', { name: 'Manage your plan' }).click()
    await page.getByRole('button', { name: 'The next payment fails' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Your last payment didn’t go through' })).toBeVisible()
    expect(await desk.toMe(/payment to Folyu didn’t go through/)).toHaveLength(1)
  })

  await test.step('when the plan ends nothing is sent, and the data is still mine', async () => {
    await page.goto('/inbox')
    await (await desk.card('Acme')).getByRole('button', { name: 'Approve' }).click()
    await expect(text(page, /Going to Dana in 15 minutes\./)).toBeVisible()
    await page.goto('/billing')
    await page.getByRole('button', { name: 'Update your card' }).click()
    await page.getByRole('button', { name: 'It ends today' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Your plan has ended' })).toBeVisible()
    await world.forward(30)
    expect(await world.mail(dana)).toHaveLength(0)
    expect(await (await page.request.get('/api/export/invoices')).text()).toContain('Acme')
  })

  await test.step('delete everything', async () => {
    await page.goto('/settings#delete')
    await page.getByRole('button', { name: 'Delete everything' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByLabel('Type DELETE to confirm').fill('DELETE')
    await dialog.getByRole('button', { name: /^Delete/ }).click()
    await expect(page).toHaveURL(/\/sign-in\?gone=1/)
    await expect(text(page, /Your workspace is deleted, along with your Stripe key/)).toBeVisible()
    await page.goto('/inbox')
    await expect(page).toHaveURL(/\/sign-in/)
  })
})
