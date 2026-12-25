import { expect, openDesk, test, text, world } from './helpers'

test('The Dial: on Auto the first two go out by themselves, firm and final never do', async ({ page }) => {
  const priya = 'priya@bright-dial.example'
  const desk = await openDesk(page, [
    { name: 'Acme', person: 'Dana Reyes', email: 'dana@acme-dial.example', past: [{ ago: 40, late: 1, amount: 900_000, what: 'Retainer' }], open: [{ late: -1, amount: 680_000, what: ['Phase 2 identity'] }] },
    { name: 'Northline', person: 'Theo Marsh', email: 'theo@north-dial.example', past: [{ ago: 40, late: 1, amount: 900_000, what: 'Livery' }], open: [] },
    { name: 'Halden', person: 'Joan Halden', email: 'joan@halden-dial.example', past: [{ ago: 40, late: 1, amount: 900_000, what: 'Report' }], open: [] },
    { name: 'Bright & Co', person: 'Priya Nair', email: priya, open: [{ late: -1, amount: 125_000, what: ['Social templates'] }] },
  ])
  await page.goto('/clients')
  await page.getByRole('link', { name: /Bright & Co/ }).click()

  await test.step('turned with the arrow keys, and read out', async () => {
    const dial = page.getByRole('group', { name: /setting/ })
    await dial.getByRole('radio', { name: 'Standard' }).focus()
    await page.keyboard.press('ArrowRight')
    await expect(dial.getByRole('radio', { name: 'Auto' })).toBeChecked()
    await expect(text(page, 'First nudges and follow-ups go out on their own. Firm, final and large ones still wait for you.')).toBeVisible()
    await page.reload()
    await expect(page.getByRole('radio', { name: 'Auto' })).toBeChecked()
  })

  await test.step('five weeks', async () => {
    // A holiday can push the first nudge and its end-of-day list a little later. Eight days still leaves the second one due.
    await world.days(8)
    expect(await world.mail(priya)).toHaveLength(1)
    expect(await world.mail('dana@acme-dial.example')).toHaveLength(0) // VIP
    expect(await desk.toMe(/went out on (its|their) own today/)).toHaveLength(1)
    await world.days(9)
    expect(await world.mail(priya)).toHaveLength(2)
    await world.days(13)
    await world.toWorkingHours()
    await page.goto('/inbox')
    const card = await desk.card('Bright & Co')
    await expect(card.getByRole('button', { name: 'Firm', pressed: true })).toBeVisible()
    await expect(card).toContainText(/always wait/i)
    await world.days(20)
    expect(await world.mail(priya)).toHaveLength(2)
    expect(await world.mail('dana@acme-dial.example')).toHaveLength(0)
  })
})
