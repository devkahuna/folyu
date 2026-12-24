import { describe, expect, it } from 'vitest'
import { addDays } from '@folyu/shared/dates'
import { afterMessage, nextMessage, sequenceProblem, type InvoicePosition } from '../../backend/src/domain/sequence'
import { DEFAULT_SEQUENCE } from '@folyu/shared/types'

const DUE = '2026-12-30'
const base: InvoicePosition = { status: 'open', dueDate: DUE, lateAtConnect: false, currentStep: 0, lastOverdueOn: null, lastTone: null, missedPromise: null }
const next = (invoice: Partial<InvoicePosition>, daysAfterDue: number, courtesyOn = false) =>
  nextMessage({ ...base, ...invoice }, { courtesyOn }, DEFAULT_SEQUENCE, addDays(DUE, daysAfterDue))

describe('the sequence', () => {
  it('sends each step on its own day', () => {
    expect(next({}, 0)).toMatchObject({ step: 1, tone: 'friendly', date: '2027-01-02' })
    expect(next({ currentStep: 2, lastOverdueOn: '2027-01-02' }, 5)).toMatchObject({ step: 2, tone: 'standard', date: '2027-01-09' })
    expect(next({ currentStep: 3, lastOverdueOn: '2027-01-09' }, 12)).toMatchObject({ step: 3, tone: 'firm', date: '2027-01-20' })
    expect(next({ currentStep: 4, lastOverdueOn: '2027-01-20' }, 25)).toMatchObject({ step: 4, tone: 'final', date: '2027-02-03' })
    expect(next({ currentStep: 5, lastOverdueOn: '2027-02-03' }, 60)).toBeNull()
  })

  it('writes before the due date only when the owner switched that on for the client', () => {
    expect(next({}, -3)).toMatchObject({ step: 1, date: '2027-01-02' })
    expect(next({}, -3, true)).toMatchObject({ step: 0, tone: 'friendly', date: '2026-12-27' })
    expect(next({}, 0, true)).toMatchObject({ step: 1 })
    // the courtesy message doesn't push the first nudge back
    expect(next({ currentStep: 1, lastTone: 'friendly' }, 3, true)).toMatchObject({ step: 1, date: '2027-01-02' })
  })

  it('keeps overdue messages 7 days apart, and a skipped one counts', () => {
    expect(next({ currentStep: 2, lastOverdueOn: '2027-01-08' }, 10)).toMatchObject({ step: 2, date: '2027-01-15' })
    const skipped = afterMessage({ ...base, currentStep: 1 }, { step: 1, tone: 'friendly' }, '2027-01-07')
    expect(skipped).toMatchObject({ currentStep: 2, lastOverdueOn: '2027-01-07' })
    expect(next(skipped, 10)).toMatchObject({ step: 2, date: '2027-01-14' })
  })

  it('starts softly with an invoice that was already late on day one', () => {
    expect(next({ lateAtConnect: true }, 9)).toMatchObject({ step: 1, tone: 'friendly' })
    expect(next({ lateAtConnect: true }, 10)).toMatchObject({ step: 2, tone: 'standard' })
    expect(next({ lateAtConnect: true }, 200)).toMatchObject({ step: 2, tone: 'standard' })
  })

  it('gives an invoice that is 40 days late at connection one message, not four', () => {
    let invoice: InvoicePosition = { ...base, lateAtConnect: true }
    const seen: [number, string][] = []
    for (let day = 40; day < 80; day++) {
      const today = addDays(DUE, day)
      const message = nextMessage(invoice, { courtesyOn: false }, DEFAULT_SEQUENCE, today)
      if (message && message.date <= today) {
        seen.push([day, message.tone])
        invoice = { ...invoice, ...afterMessage(invoice, message, today) }
      }
    }
    expect(seen).toEqual([[40, 'standard'], [47, 'firm'], [54, 'final']])
  })

  it('repeats the last step after a missed promise, no firmer than before, and jumps nothing', () => {
    const waiting = { currentStep: 3, lastOverdueOn: '2027-01-11', lastTone: 'standard', missedPromise: '2027-01-15' } as const
    // January 15 is a Friday. The Monday after is Martin Luther King Jr. Day, so it comes back on Tuesday.
    const message = next(waiting, 20)
    expect(message).toEqual({ step: 2, tone: 'standard', kind: 'after_promise', date: '2027-01-19', earliest: '2027-01-19' })
    const after = afterMessage({ ...base, ...waiting }, message!, '2027-01-19')
    expect(after).toEqual({ currentStep: 3, lastOverdueOn: '2027-01-19', lastTone: 'standard', missedPromise: null })
    expect(next(after, 21)).toMatchObject({ step: 3, tone: 'firm', date: '2027-01-26' })
  })

  it('shows a missed promise on time but holds the message until 7 days have passed', () => {
    expect(next({ currentStep: 2, lastOverdueOn: '2027-01-04', lastTone: 'friendly', missedPromise: '2027-01-05' }, 7)).toMatchObject({
      step: 1, tone: 'friendly', date: '2027-01-06', earliest: '2027-01-11',
    })
  })

  it('has nothing to say about a closed invoice', () => {
    for (const status of ['paid', 'void', 'uncollectible', 'draft'] as const) expect(next({ status }, 10)).toBeNull()
    expect(next({ dueDate: null }, 10)).toBeNull()
  })

  it('checks days the owner types in', () => {
    expect(sequenceProblem([-3, 3, 10, 21, 35])).toBeNull()
    expect(sequenceProblem([-3, 3, 9, 21, 35])).toMatch(/7 days/)
    expect(sequenceProblem([3, 3, 10, 21, 35])).toMatch(/before the due date/)
    expect(sequenceProblem([-3, 0, 10, 21, 35])).toMatch(/at least 1 day/)
  })
})
