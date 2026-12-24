import { describe, expect, it } from 'vitest'
import { dayLine, placeOf } from '../../backend/src/domain/day-line'
import { isBusinessDay } from '../../backend/src/domain/business-time'
import { addDays } from '@folyu/shared/dates'
import type { InvoicePosition } from '../../backend/src/domain/sequence'
import { DEFAULT_SEQUENCE } from '@folyu/shared/types'

const DUE = '2026-12-14'
const base: InvoicePosition = { status: 'open', dueDate: DUE, lateAtConnect: false, currentStep: 0, lastOverdueOn: null, lastTone: null, missedPromise: null }
const line = (change: Partial<InvoicePosition>, daysAfterDue: number, done: Parameters<typeof dayLine>[3] = []) => dayLine({ ...base, ...change }, { courtesyOn: false }, DEFAULT_SEQUENCE, done, addDays(DUE, daysAfterDue))!

describe('the day line', () => {
  it('shows what went out, what is next and what is still to come', () => {
    const { stops } = line({ currentStep: 2, lastOverdueOn: '2026-12-17' }, 5, [{ step: 1, how: 'sent', on: '2026-12-17' }])
    expect(stops.map((s) => s.state)).toEqual(['sent', 'current', 'ahead', 'ahead'])
    expect(stops[0]!.day).toBe('2026-12-17')
    expect(stops[1]!.day).toBe('2026-12-24')
  })

  it('never plans a message for a weekend, a holiday or a day that has passed', () => {
    for (const late of [0, 5, 12, 25, 40, 90])
      for (const change of [{}, { lateAtConnect: true }, { currentStep: 3, lastOverdueOn: addDays(DUE, late - 1) }]) {
        const today = addDays(DUE, late)
        for (const s of line(change, late).stops.filter((x) => x.state === 'current' || x.state === 'ahead')) {
          expect(isBusinessDay(s.day!), `${s.day}`).toBe(true)
          expect(s.day! >= today, `${s.day} is before ${today}`).toBe(true)
        }
      }
  })

  it('keeps planned messages at least a week apart when the first one is late', () => {
    const days = line({ lateAtConnect: true }, 60).stops.filter((s) => s.day).map((s) => Date.parse(s.day!))
    for (let n = 1; n < days.length; n++) expect(days[n]! - days[n - 1]!).toBeGreaterThanOrEqual(7 * 86_400_000)
  })

  it('marks a step nobody took as not needed', () => {
    expect(line({ lateAtConnect: true }, 12).stops.map((s) => s.state)).toEqual(['passed', 'current', 'ahead', 'ahead'])
  })

  it('puts today between the two stops it falls between', () => {
    const offsets = [3, 10, 21, 35]
    expect(placeOf(-4, offsets)).toBe(0)
    expect(placeOf(3, offsets)).toBeCloseTo(0.25)
    expect(placeOf(6.5, offsets)).toBeCloseTo(0.375)
    expect(placeOf(35, offsets)).toBe(1)
    expect(placeOf(80, offsets)).toBe(1)
  })
})
