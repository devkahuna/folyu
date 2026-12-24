import { instantAt } from '@folyu/shared/dates'
import { expect, linkIn, NY, openDesk, test, text, world } from './helpers'

test('F2: the Monday email, and a whole queue cleared from the keyboard', async ({ page }) => {
  await world.toWorkingHours()
  const monday = await world.nextMonday()
  const late = (onMonday: number) => onMonday - monday.away
  const today = async (to: string) => (await world.mail(to)).filter((m) => m.at.startsWith(monday.day))
  const desk = await openDesk(page, [
    { name: 'Northline', person: 'Theo Marsh', email: 'theo@north-f2.example', past: [{ ago: 40, late: 1, amount: 900_000, what: 'Livery' }], open: [{ late: late(18), amount: 900_000, what: ['Depot signage'] }] },
    { name: 'Acme', person: 'Dana Reyes', email: 'dana@acme-f2.example', past: [{ ago: 41, late: 1, amount: 800_000, what: 'Retainer' }], open: [{ late: late(17), amount: 700_000, what: ['Phase 2 identity'] }] },
    { name: 'Halden', person: 'Joan Halden', email: 'joan@halden-f2.example', past: [{ ago: 42, late: 1, amount: 700_000, what: 'Report' }], open: [{ late: late(16), amount: 500_000, what: ['Annual report'] }] },
    { name: 'Marigold', person: 'Sam Okoro', email: 'sam@marigold-f2.example', open: [{ late: late(9), amount: 78_000, what: ['Website care'] }] },
    { name: 'Bright & Co', person: 'Priya Nair', email: 'priya@bright-f2.example', open: [{ late: late(8), amount: 125_000, what: ['Social templates'] }] },
    { name: 'Cobalt', person: 'Ines Vidal', email: 'ines@cobalt-f2.example', open: [{ late: late(8), amount: 210_000, what: ['Title sequence'] }] },
  ])

  await test.step('on Monday morning one email says how many wait', async () => {
    await world.moveTo(instantAt(monday.day, '09:20', NY))
    const mails = (await desk.toMe(/need a nudge this week/)).filter((m) => m.at.startsWith(monday.day))
    expect(mails).toHaveLength(1)
    expect(mails[0]!.subject).toBe('6 invoices need a nudge this week')
    expect(mails[0]!.html).toContain('/inbox')
    await page.goto('/inbox')
    await expect(page.getByRole('heading', { level: 1, name: '6 invoices need you this week' })).toBeVisible()
  })

  await test.step('the arrows move between messages', async () => {
    const [first, second] = [page.getByRole('button', { name: /^Northline/ }), page.getByRole('button', { name: /^Acme/ })]
    await page.keyboard.press('ArrowDown')
    await expect(second).toHaveAttribute('aria-expanded', 'true')
    await page.keyboard.press('ArrowUp')
    await expect(first).toHaveAttribute('aria-expanded', 'true')
    await expect(second).toHaveAttribute('aria-expanded', 'false')
  })

  await test.step('A approves, E edits, S snoozes, K skips', async () => {
    await page.keyboard.press('a')
    await expect(page.getByRole('heading', { level: 1, name: '5 invoices need you this week' })).toBeVisible()
    await expect(text(page, /1 of 6 done/)).toBeVisible()
    await page.keyboard.press('k')
    await expect(page.getByRole('heading', { level: 1, name: '4 invoices need you this week' })).toBeVisible()
    // Rows you've dealt with keep their name and amount
    await expect(page.getByText('$9,000.00')).toBeVisible()
    await expect(page.getByText('$7,000.00')).toBeVisible()
    await page.keyboard.press('s')
    await page.getByRole('button', { name: 'For a week' }).click()
    await expect(page.getByRole('heading', { level: 1, name: '3 invoices need you this week' })).toBeVisible()
    await page.keyboard.press('e')
    await expect(page.getByRole('heading', { name: 'Make it sound like you' })).toBeVisible()
    await page.getByLabel('Message, above the link').fill('Hi there,\n\nA small nudge from me. Shall I resend the invoice?')
    await page.getByRole('button', { name: 'Save and approve' }).click()
    await expect(page.getByRole('heading', { level: 1, name: '2 invoices need you this week' })).toBeVisible()
  })

  await test.step('the last two at once, with what the button covers', async () => {
    await page.getByRole('button', { name: 'Approve all 2 friendly nudges' }).click()
    await expect(page.getByRole('heading', { level: 1, name: /^All clear|0 invoices/ })).toBeVisible()
    await world.forward(25)
    const sent = (await Promise.all(['theo@north-f2.example', 'dana@acme-f2.example', 'joan@halden-f2.example', 'sam@marigold-f2.example', 'priya@bright-f2.example', 'ines@cobalt-f2.example'].map(today))).map((m) => m.length)
    // One approved, one skipped, one snoozed, three more approved
    expect(sent.reduce((a, b) => a + b)).toBe(4)
    expect(sent.slice(0, 3).sort()).toEqual([0, 0, 1])
  })

  await test.step('what I wrote is what they get', async () => {
    const mails = (await Promise.all(['sam@marigold-f2.example', 'priya@bright-f2.example', 'ines@cobalt-f2.example'].map(today))).flat()
    const mine = mails.filter((m) => m.text.includes('A small nudge from me. Shall I resend the invoice?'))
    expect(mine).toHaveLength(1)
    expect(linkIn(mine[0]!, '/p/')).toBeTruthy()
  })
})

test('F2: a draft whose invoice changed is brought up to date and says so', async ({ page }) => {
  const desk = await openDesk(page, [{ name: 'Acme', person: 'Dana Reyes', email: 'dana@acme-f2b.example', open: [{ late: 5, amount: 680_000, what: ['Phase 2 identity'] }] }])
  const card = await desk.card('Acme')
  await expect(card).toContainText('$6,800')
  await world.press('pay', { id: desk.agency.of('Acme'), half: '1' })
  await world.forward(1)
  await page.goto('/inbox')
  await expect(await desk.card('Acme')).toContainText(/\$3,400/)
  await expect(await desk.card('Acme')).toContainText('$3,400.00 of $6,800.00 has come in')
})
