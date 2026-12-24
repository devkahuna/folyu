import { addDays, fullDay, weekday } from '@folyu/shared/dates'
import { nextBusinessDay } from '../../backend/src/domain/business-time'
import { expect, linkIn, openDesk, test, text, world } from './helpers'

test('F4: a client promises a date, the chase pauses, and comes back if the money doesn’t', async ({ page, browser }) => {
  const dana = 'dana@acme-f4.example'
  const desk = await openDesk(page, [{ name: 'Acme', person: 'Dana Reyes', email: dana, open: [{ late: 5, amount: 680_000, what: ['Phase 2 identity'] }] }])
  await (await desk.card('Acme')).getByRole('button', { name: 'Approve' }).click()
  await expect(text(page, /Going to Dana in 15 minutes\./)).toBeVisible()
  await world.forward(20)
  const [first] = await world.mail(dana)

  // The client's browser: no scripts, and not signed in anywhere
  const phone = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } })
  const theirs = await phone.newPage()
  await theirs.goto(linkIn(first!, '/p/'))
  await expect(theirs.getByRole('heading', { level: 1 })).toContainText('Phase 2 identity')
  const html = await theirs.content()
  for (const hidden of ['Folyu', desk.email, '2C6617', 'VIP', 'Standard']) expect(html).not.toContain(hidden)
  let promised = addDays(await world.today(), 6)
  while (weekday(promised) !== 5) promised = addDays(promised, 1)
  await theirs.getByText('Pick a date to pay').click()
  await theirs.getByText('Another day').click()
  await theirs.getByLabel(/Anything they should know/).fill('Our accounts team pays on Fridays.')
  await theirs.getByRole('button', { name: 'Save this date' }).click()
  // They forgot the day. The form is still open, and what they wrote is still in it
  await expect(theirs.getByText('Pick a day in the next 90 days.')).toBeVisible()
  await expect(theirs.getByLabel('Another day')).toBeChecked()
  await expect(theirs.getByLabel(/Anything they should know/)).toHaveValue('Our accounts team pays on Fridays.')
  await theirs.getByLabel('The day you’ll pay').fill(promised)
  await theirs.getByRole('button', { name: 'Save this date' }).click()
  await expect(theirs.getByText('Thank you, that’s noted')).toBeVisible()
  await expect(theirs.getByText(`You told us you’ll pay by ${fullDay(promised)}.`)).toBeVisible()

  await test.step('the owner hears about it, by email and in the inbox', async () => {
    expect((await desk.toMe(/promised/i)).length).toBe(1)
    await page.goto('/inbox')
    await expect(text(page, /promised/)).toBeVisible()
    await expect(text(page, 'Our accounts team pays on Fridays.')).toBeVisible()
    for (const name of ['Looks right', 'Set another date', 'Chase now']) await expect(page.getByRole('button', { name })).toBeVisible()
    await page.getByRole('button', { name: 'Looks right' }).click()
    await expect(text(page, new RegExp(`Paused until ${fullDay(promised)}`))).toBeVisible()
  })

  await test.step('nothing until then, and then a draft that mentions the promise and waits', async () => {
    const back = nextBusinessDay(addDays(promised, 1))
    await world.moveTo(new Date(`${promised}T17:30:00-05:00`))
    await page.goto('/inbox')
    await expect(page.getByRole('heading', { level: 1, name: 'All clear' })).toBeVisible()
    await world.moveTo(new Date(`${back}T10:00:00-05:00`))
    await page.goto('/inbox')
    const card = await desk.card('Acme')
    await expect(card).toContainText(/You’d planned to pay invoice/)
    await expect(card.getByRole('button', { name: 'Friendly', pressed: true })).toBeVisible()
    expect(await world.mail(dana)).toHaveLength(1)
  })
})
