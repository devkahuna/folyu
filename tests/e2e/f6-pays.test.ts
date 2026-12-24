import { expect, linkIn, openDesk, test, text, world } from './helpers'

test('F6: a client pays from the page, part first and then the rest', async ({ page, context }) => {
  const dana = 'dana@acme-f6.example'
  const desk = await openDesk(page, [{ name: 'Acme', person: 'Dana Reyes', email: dana, open: [{ late: 5, amount: 680_000, what: ['Phase 2 identity'] }] }])
  await (await desk.card('Acme')).getByRole('button', { name: 'Approve' }).click()
  await expect(text(page, /Going to Dana in 15 minutes\./)).toBeVisible()
  await world.forward(20)
  const link = linkIn((await world.mail(dana))[0]!, '/p/')

  const theirs = await context.newPage()
  await theirs.goto(link)
  await theirs.getByRole('link', { name: 'Pay invoice' }).click()
  await expect(theirs.getByRole('heading', { name: /^Invoice #/ })).toBeVisible()
  await expect(theirs.getByText('$6,800.00')).toBeVisible()

  await world.press('pay', { id: desk.agency.of('Acme'), half: '1' })
  await world.forward(20)
  await theirs.goto(link)
  await expect(theirs.getByText('$3,400.00').first()).toBeVisible()
  await expect(theirs.getByText(/has come in already/)).toBeVisible()

  // Ten days on, the next message asks for the rest
  await world.days(8)
  await world.toWorkingHours()
  await page.goto('/inbox')
  await expect(await desk.card('Acme')).toContainText('$3,400')

  await theirs.goto(link)
  await theirs.getByRole('link', { name: 'Pay invoice' }).click()
  await theirs.getByRole('button', { name: 'Pay by card' }).click()
  await expect(theirs.getByRole('heading', { name: 'Paid. Thank you.' })).toBeVisible()
  await world.forward(20)
  await theirs.goto(link)
  await expect(theirs.getByRole('heading', { name: 'Already paid, thank you.' })).toBeVisible()

  await test.step('the chase stops and the results add up, on screen and in the file', async () => {
    await page.goto('/inbox')
    await expect(page.getByRole('heading', { level: 1, name: 'All clear' })).toBeVisible()
    await page.goto('/results')
    await expect(text(page, /Acme paid (the last )?\$3,400/)).toBeVisible()
    const csv = await (await page.request.get('/api/export/payments')).text()
    const cents = csv.trim().split('\r\n').slice(1).map((line) => Number(line.split(',').at(4)))
    expect(cents).toEqual([340_000, 340_000])
    expect(await world.mail(dana)).toHaveLength(1)
  })
})
