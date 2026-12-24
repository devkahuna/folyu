import { expect, linkIn, openDesk, test, text, world } from './helpers'

test('F5: a problem stays paused until the owner deals with it, and they choose where to carry on', async ({ page, context }) => {
  const dana = 'dana@acme-f5.example'
  const desk = await openDesk(page, [{ name: 'Acme', person: 'Dana Reyes', email: dana, open: [{ late: 5, amount: 680_000, what: ['Phase 2 identity'] }] }])
  await (await desk.card('Acme')).getByRole('button', { name: 'Approve' }).click()
  await expect(text(page, /Going to Dana in 15 minutes\./)).toBeVisible()
  await world.forward(20)

  const theirs = await context.newPage()
  await theirs.goto(linkIn((await world.mail(dana))[0]!, '/p/'))
  // The same slip as in F4, now with scripts
  await theirs.getByText('Pick a date to pay').click()
  await theirs.getByText('Another day').click()
  await theirs.getByLabel(/Anything they should know/).fill('It depends on the address.')
  await theirs.getByRole('button', { name: 'Save this date' }).click()
  await expect(theirs.getByText('Pick a day in the next 90 days.')).toBeVisible()
  await expect(theirs.getByLabel('Another day')).toBeChecked()
  await expect(theirs.getByLabel(/Anything they should know/)).toHaveValue('It depends on the address.')
  await theirs.getByText('There’s a problem with this invoice').click()
  await theirs.getByLabel('What’s wrong?').fill('It still has our old billing address on it.')
  await theirs.getByRole('button', { name: 'Tell Fieldwork' }).click()
  await expect(theirs.getByText('Your message is in')).toBeVisible()

  expect(await desk.toMe(/problem/i)).toHaveLength(1)
  await world.days(14)
  await page.goto('/inbox')
  await expect(text(page, 'It still has our old billing address on it.')).toBeVisible()
  expect(await world.mail(dana)).toHaveLength(1)

  await page.getByRole('button', { name: 'Mark handled' }).click()
  await page.getByLabel(/carry on with/).selectOption({ label: 'the firm message' })
  await page.getByRole('button', { name: 'Handled', exact: true }).click()
  await expect(text(page, /Back on\. The next message, a firm one, is due on/)).toBeVisible()
  await world.days(10)
  await world.toWorkingHours()
  await page.goto('/inbox')
  const card = await desk.card('Acme')
  await expect(card.getByRole('button', { name: 'Firm', pressed: true })).toBeVisible()
  expect(await world.mail(dana)).toHaveLength(1)
})
