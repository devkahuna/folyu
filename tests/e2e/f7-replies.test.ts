import { expect, linkIn, openDesk, test, text, world } from './helpers'

test('F7: a reply pauses, an out-of-office answer doesn’t, and stop means stop', async ({ page, context }) => {
  const [dana, priya] = ['dana@acme-f7.example', 'priya@bright-f7.example']
  const desk = await openDesk(page, [
    { name: 'Acme', person: 'Dana Reyes', email: dana, open: [{ late: 5, amount: 680_000, what: ['Phase 2 identity'] }] },
    { name: 'Bright & Co', person: 'Priya Nair', email: priya, open: [{ late: 4, amount: 125_000, what: ['Social templates'] }] },
  ])
  for (const [client, person] of [['Acme', 'Dana'], ['Bright', 'Priya']] as const) {
    await (await desk.card(client)).getByRole('button', { name: 'Approve' }).click()
    await expect(text(page, `Going to ${person} in 15 minutes.`)).toBeVisible()
  }
  await world.forward(20)
  const [toDana] = await world.mail(dana)
  const [toPriya] = await world.mail(priya)

  await test.step('out of office changes nothing', async () => {
    await world.press('away', { id: toDana!.id })
    await page.goto('/inbox')
    await expect(page.getByRole('heading', { name: 'Answers' })).toBeHidden()
  })

  await test.step('a real reply pauses, and reaches me when their mail app left me out', async () => {
    await world.press('reply', { id: toDana!.id, text: 'Hi Maya, can you send the PO number again?' })
    await page.goto('/inbox')
    await expect(text(page, /Dana replied/)).toBeVisible()
    await expect(text(page, /Paused until you decide/)).toBeVisible()
    await page.getByRole('button', { name: 'Carry on' }).click()
    await expect(text(page, /Back on\. The next message, a standard one, is due on/)).toBeVisible()
  })

  await test.step('opening the stop page does nothing, pressing its button does', async () => {
    const theirs = await context.newPage()
    await theirs.goto(linkIn(toPriya!, '/stop/'))
    await expect(theirs.getByRole('heading', { name: 'Stop reminders from Fieldwork?' })).toBeVisible()
    await page.goto('/settings')
    await expect(page.getByText(priya)).toHaveCount(0)
    await theirs.getByRole('button', { name: `Stop reminders to ${priya}` }).click()
    await expect(theirs.getByRole('heading', { name: 'Reminders are off' })).toBeVisible()
    expect(await desk.toMe(/asked us to stop writing/)).toHaveLength(1)
    await page.goto('/inbox')
    await expect(text(page, 'Priya asked us to stop writing')).toBeVisible()
  })

  await test.step('nothing more goes to that address', async () => {
    await world.days(12)
    await world.toWorkingHours()
    await page.goto('/inbox')
    await expect(page.getByRole('button', { name: /^Bright & Co/ })).toHaveCount(0)
    expect(await world.mail(priya)).toHaveLength(1)
  })
})
