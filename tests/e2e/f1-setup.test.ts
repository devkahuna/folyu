import { expect, fillCompany, goLive, linkIn, newEmail, signIn, test, text, world } from './helpers'

const CLIENTS = [
  { name: 'Acme', person: 'Dana Reyes', email: 'dana@acme-f1.example', past: [{ ago: 40, late: 2, amount: 420_000, what: 'Retainer' }], open: [{ late: 4, amount: 680_000, what: ['Phase 2 identity'] }] },
  { name: 'Bright & Co', person: 'Priya Nair', email: 'priya@bright-f1.example', open: [{ late: -9, amount: 125_000, what: ['Social templates'] }] },
]

test('F1: from sign-up to the first message to a client', async ({ page }) => {
  await world.toWorkingHours()
  const [agency, writer, blind] = [await world.agency('Fieldwork LLC', CLIENTS), await world.agency('Writer LLC', [], { invoices: 'write' }), await world.agency('Blind LLC', [], { invoices: 'none' })]
  const me = newEmail()
  await signIn(page, me)

  await test.step('company, with what’s missing pointed out', async () => {
    await expect(page).toHaveURL(/\/setup$/)
    await page.getByRole('button', { name: 'Continue' }).click()
    await expect(text(page, 'Add your company’s name.')).toBeVisible()
    await fillCompany(page)
  })

  await test.step('a key that can do harm is refused', async () => {
    const field = page.getByLabel('Your Stripe key')
    const connect = page.getByRole('button', { name: 'Connect', exact: true })
    const tryKey = async (key: string, answer: RegExp) => {
      await field.fill(key)
      await connect.click()
      await expect(text(page, answer)).toBeVisible()
    }
    await tryKey('sk_live_51Abcdefghijklmnop', /This key can move money\. Create a read-only one instead\./)
    await tryKey(writer.key, /can change|only read/i)
    await tryKey(blind.key, /Invoices/)
    await field.fill(agency.key)
    await connect.click()
    await expect(text(page, 'Connected to Fieldwork LLC')).toBeVisible()
    await page.getByRole('button', { name: 'Open my inbox' }).click()
  })

  await test.step('the inbox, and nothing sent', async () => {
    await expect(text(page, /We found 2 open invoices, and \$6,800\.00 is overdue\. Nothing has been sent\./)).toBeVisible({ timeout: 30_000 })
  })

  await test.step('the key is never shown again', async () => {
    for (const path of ['/inbox', '/settings', '/setup', '/clients']) expect(await (await page.request.get(path)).text()).not.toContain(agency.key)
  })

  await test.step('past emails, and a test to myself', async () => {
    await page.goto('/settings#voice')
    await page.getByLabel('Email 1').fill('Hey Sam, just checking in on the March invoice. No stress, but could you let me know when it’s going out? Cheers, Maya')
    await page.locator('#voice').getByRole('button', { name: 'Save' }).click()
    await expect(page.locator('#voice').getByText('Saved')).toBeVisible()
    await page.goto('/inbox')
    await page.getByRole('article', { name: /^Acme/ }).getByRole('link', { name: 'Edit' }).click()
    await page.getByRole('button', { name: 'Send test to me' }).click()
    await expect(text(page, `Sent to ${me}.`)).toBeVisible()
    const [mail] = await world.mail(me)
    expect(mail!.subject).toBe('[Test] Invoice #1002, Phase 2 identity')
  })

  await test.step('in Test Mode an approved message comes to me', async () => {
    await page.goto('/inbox')
    await page.getByRole('article', { name: /^Acme/ }).getByRole('button', { name: 'Approve' }).click()
    await expect(text(page, /Going to you in 15 minutes, as a test\./)).toBeVisible()
    await world.forward(20)
    expect((await world.mail(me)).filter((m) => m.subject.startsWith('[Test] Invoice'))).toHaveLength(2)
    expect(await world.mail('dana@acme-f1.example')).toHaveLength(0)
  })

  await test.step('live, and the first real message', async () => {
    await page.goto('/inbox')
    await goLive(page)
    // What was tried out is undone, so the same message is back and waits
    await page.getByRole('article', { name: /^Acme/ }).getByRole('button', { name: 'Approve' }).click()
    await expect(text(page, /Going to Dana in 15 minutes\./)).toBeVisible()
    expect(await world.mail('dana@acme-f1.example')).toHaveLength(0)
    await world.forward(20)
    const mails = await world.mail('dana@acme-f1.example')
    expect(mails).toHaveLength(1)
    const [m] = mails
    expect(m!.from).toMatch(/^"Maya Cole \(Fieldwork\) via Folyu" </)
    expect(m!.replyTo).toHaveLength(1)
    expect(m!.replyTo[0]).toMatch(/^r-[\w-]+@reply\.folyu\.example$/)
    expect(m!.subject).toBe('Invoice #1002, Phase 2 identity')
    for (const words of ['Hi Dana,', '$6,800', '12 Canal St, Suite 4', 'Stop reminders to this address']) expect(m!.text).toContain(words)
    expect(linkIn(m!, '/p/')).toContain('/p/')
  })
})
