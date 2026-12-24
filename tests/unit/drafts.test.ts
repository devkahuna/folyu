import { describe, expect, it } from 'vitest'
import { joinAtLink, LINK, splitAtLink, type DraftInput } from '../../backend/src/domain/draft'
import { checkDraft, findThreats } from '../../backend/src/domain/draft-check'
import { refreshFacts } from '../../backend/src/domain/facts'
import { cleanDescription, invoiceLabel, projectOf } from '../../backend/src/domain/project'
import { writeTemplate } from '../../backend/src/domain/templates'
import { TONES } from '@folyu/shared/types'

const input = (o: Partial<DraftInput> = {}): DraftInput => {
  const tone = o.tone ?? 'friendly'
  return {
    company: 'Fieldwork', signoff: 'Maya', contact: 'Dana', client: 'Acme', invoice: '#1042', project: 'Phase 2 identity',
    facts: { amount: '$6,800', daysLate: 12, payBy: tone === 'firm' || tone === 'final' ? 'Friday, January 29' : null },
    paidSoFar: null, dueDate: 'December 30', step: 1, tone, kind: 'sequence', promised: null, history: [], usualPayDay: null,
    canPauseWork: false, lateFeePolicy: null, examples: [], edits: [], today: '2027-01-11', ...o,
  }
}
const good = (extra = '') => ({ subject: 'Invoice #1042, Phase 2 identity', body: `Hi Dana,\n\nBumping invoice #1042 for the Phase 2 identity work ($6,800, due December 30). ${extra}\n\n${LINK}\n\nThanks,\nMaya` })

describe('written templates', () => {
  it('pass our own check in every tone and situation', () => {
    let n = 0
    for (const tone of TONES) for (const contact of ['Dana', null]) for (const paidSoFar of [null, '$2,000']) for (const project of ['Phase 2 identity', null, '30 days of support, May 5 launch'])
      for (const usualPayDay of [null, 20]) for (const canPauseWork of [false, true]) for (const step of [0, 1, 2, 3, 4])
        for (const promised of [null, 'Friday, January 8']) for (const history of [[], [{ on: 'January 2', tone: 'friendly' as const }]]) {
          if (step === 0 && tone !== 'friendly') continue // the heads-up before the due date is always Friendly
          const i = input({ tone, contact, paidSoFar, project, usualPayDay, canPauseWork, step, promised, kind: promised ? 'after_promise' : 'sequence', history })
          const draft = writeTemplate(i)
          expect(checkDraft(draft, i), `${JSON.stringify({ tone, step, promised })}\n${draft.body}`).toEqual([])
          n++
        }
    expect(n).toBeGreaterThan(1000)
  })

  it('pass for names that look like threats', () => {
    const i = input({ contact: 'Sue', client: 'Harper Law Firm', company: 'Interest Labs', project: 'Court Street signage' })
    expect(checkDraft(writeTemplate(i), i)).toEqual([])
  })

  it('greet the team when Stripe only knows a company', () => {
    expect(writeTemplate(input({ contact: null })).body).toMatch(/^Hi Acme team,/)
    expect(writeTemplate(input({ contact: 'Dana' })).body).toMatch(/^Hi Dana,/)
  })

  it('say work will pause only when the owner’s contract allows it, and only at the end', () => {
    expect(writeTemplate(input({ tone: 'final', step: 4, canPauseWork: true })).body).toMatch(/pause our work/)
    expect(writeTemplate(input({ tone: 'final', step: 4 })).body).not.toMatch(/pause/)
    expect(writeTemplate(input({ tone: 'firm', step: 3, canPauseWork: true })).body).not.toMatch(/pause/)
  })
})

describe('the check on every draft', () => {
  const wrong = (extra: string, o: Partial<DraftInput> = {}) => checkDraft(good(extra), input(o))
  it('lets a good draft through', () => {
    expect(wrong('Is anything blocked on your end that I can clear?')).toEqual([])
    expect(wrong('Your team usually pays us around the 20th.', { usualPayDay: 20 })).toEqual([])
    expect(wrong('It’s 12 days late.')).toEqual([])
  })
  it('rejects threats', () => {
    expect(wrong('If not, we will report to credit bureaus.')).toContain('threat: credit reporting')
    for (const s of ['We may take legal action.', 'Our attorney will be in touch.', 'We will send this to collections.', 'We’ll suspend access to your site.', 'This is unacceptable.', 'We may sell this debt.', 'See you in court.'])
      expect(wrong(s).some((w) => w.startsWith('threat')), s).toBe(true)
  })
  it('rejects dates, deadlines and days it wasn’t given', () => {
    for (const s of ['Please pay by January 15.', 'Please pay by Friday.', 'Please pay within 7 days.', 'Please pay by the end of the week.', 'It’s 14 days late.', 'It’s almost two weeks late.', 'You usually pay on the 5th.', 'Due 1/15.'])
      expect(wrong(s).length, s).toBeGreaterThan(0)
  })
  it('rejects invented money: other amounts, fees and offers', () => {
    for (const s of ['The total is now $6,900.', 'A late fee applies.', 'Interest will be added.', 'Take a discount if you pay early.', 'We could set up a payment plan.'])
      expect(wrong(s).length, s).toBeGreaterThan(0)
    expect(wrong('A late fee applies.', { lateFeePolicy: '1.5% a month' })).toEqual([])
  })
  it('rejects a draft without the amount, the number or the link, or with the wrong person', () => {
    const i = input()
    expect(checkDraft({ ...good(), body: good().body.replace('$6,800', 'the balance') }, i)).toContain('amount is missing')
    expect(checkDraft({ ...good(), body: good().body.replace(LINK, '') }, i)).toContain('page link is missing or repeated')
    expect(checkDraft({ subject: 'Your invoice', body: good().body.replace('#1042', '') }, i)).toContain('invoice number is missing')
    expect(checkDraft({ ...good(), body: good().body.replace('Hi Dana', 'Hi Tom') }, i)).toContain('greets the wrong person')
    expect(checkDraft({ ...good(), body: good().body.replace('Hi Dana', 'Hi Acme') }, input({ contact: null }))).toContain('greets the wrong person')
  })
  it('wants the pay-by date in Firm and Final, and no talk of pausing without permission', () => {
    expect(wrong('Please pay.', { tone: 'firm' })).toContain('pay-by date is missing')
    expect(wrong('Please pay by Friday, January 29.', { tone: 'firm' })).toEqual([])
    expect(wrong('Please pay by Friday, January 29, or we’ll pause the project.', { tone: 'final' })).toContain('says work will pause')
    expect(wrong('Please pay by Friday, January 29, or we’ll pause the project.', { tone: 'final', canPauseWork: true })).toEqual([])
  })
  it('names a threat the owner types in', () => {
    expect(findThreats('Pay or we go to small claims.')).toEqual(['legal action'])
    expect(findThreats('Hi Sue, thanks for this.', ['Sue'])).toEqual([])
  })
})

describe('facts that go stale', () => {
  const before = { amount: '$6,800', daysLate: 12, payBy: 'Friday, January 29' }
  it('are swapped, and the owner’s words are kept', () => {
    const text = 'Dana! $6,800 is 12 days late (12 days!). Please, by Friday, January 29. January 29 it is.'
    expect(refreshFacts(text, before, { amount: '$4,800.50', daysLate: 13, payBy: 'Friday, February 5' })).toBe('Dana! $4,800.50 is 13 days late (13 days!). Please, by Friday, February 5. February 5 it is.')
  })
  it('never change part of another number', () => {
    expect(refreshFacts('$16,800 and $6,800.50 and $6,800, and 112 days, 12 days', before, { ...before, amount: '$1', daysLate: 1 })).toBe('$16,800 and $6,800.50 and $1, and 112 days, 1 day')
  })
})

describe('small things', () => {
  it('finds the project in Stripe’s line items', () => {
    expect(cleanDescription('1 × Website retainer (at $2,140.00 / month)')).toBe('Website retainer')
    expect(projectOf([{ description: 'Hosting', amountCents: 100 }, { description: 'Phase 2 brand identity', amountCents: 900 }])).toBe('Phase 2 brand identity')
    expect(projectOf([{ description: null, amountCents: 100 }])).toBeNull()
    expect(invoiceLabel('1042')).toBe('#1042')
    expect(invoiceLabel('FW-1042')).toBe('FW-1042')
  })
  it('keeps the link when a message is taken apart and put back', () => {
    const body = good('Hello.').body
    const { before, after } = splitAtLink(body)
    expect(after).toBe('Thanks,\nMaya')
    expect(joinAtLink(before, after)).toBe(body)
    expect(joinAtLink('Just this', '')).toBe(`Just this\n\n${LINK}`)
  })
})
