import { expect, openDesk, test, text, world } from './helpers'

const client = (tag: string) => ({ name: 'Acme', person: 'Dana Reyes', email: `dana@acme-${tag}.example`, open: [{ late: 5, amount: 680_000, what: ['Phase 2 identity'] }] })

test('F3: an approved message never goes out about an invoice that was just paid', async ({ page }) => {
  const desk = await openDesk(page, [client('f3a')])
  await (await desk.card('Acme')).getByRole('button', { name: 'Approve' }).click()
  await expect(text(page, /Going to Dana in 15 minutes\./)).toBeVisible()
  await world.press('pay', { id: desk.agency.of('Acme') })
  await world.forward(30)
  expect(await world.mail('dana@acme-f3a.example')).toHaveLength(0)
  await page.goto('/clients')
  await page.getByRole('link', { name: /Acme/ }).click()
  await expect(text(page, /because the invoice was paid/)).toBeVisible()
})

test('F3: nothing goes out while a bank payment is on its way, and it starts again if the payment fails', async ({ page }) => {
  const desk = await openDesk(page, [client('f3b')])
  await (await desk.card('Acme')).getByRole('button', { name: 'Approve' }).click()
  await expect(text(page, /Going to Dana in 15 minutes\./)).toBeVisible()
  await world.press('bank', { id: desk.agency.of('Acme') })
  await world.forward(30)
  expect(await world.mail('dana@acme-f3b.example')).toHaveLength(0)
  await world.press('settle', { id: desk.agency.of('Acme'), ok: '' })
  await world.forward(20)
  await page.goto('/inbox')
  await expect(await desk.card('Acme')).toContainText('$6,800')
})

test('F3: when Stripe can’t be reached nothing is sent, and it goes out once when Stripe is back', async ({ page }) => {
  const desk = await openDesk(page, [client('f3c')])
  await (await desk.card('Acme')).getByRole('button', { name: 'Approve' }).click()
  await expect(text(page, /Going to Dana in 15 minutes\./)).toBeVisible()
  await world.press('stripe', { down: '1' })
  await world.forward(30)
  expect(await world.mail('dana@acme-f3c.example')).toHaveLength(0)
  await page.goto('/inbox')
  await expect(text(page, /can’t reach Stripe/)).toBeVisible()
  await world.press('stripe', { down: '' })
  await world.forward(30)
  expect(await world.mail('dana@acme-f3c.example')).toHaveLength(1)
})
