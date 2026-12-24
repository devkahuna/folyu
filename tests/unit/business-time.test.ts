import { describe, expect, it } from 'vitest'
import { isBusinessDay, isOpen, nextOpen, payByDay, promiseCheckDay, usHolidays } from '../../backend/src/domain/business-time'

const NY = { timezone: 'America/New_York', businessHours: { start: '09:00', end: '17:00' } }
const LA = { ...NY, timezone: 'America/Los_Angeles' }
const at = (iso: string) => new Date(iso)

describe('business time', () => {
  it('knows the US federal holidays, on the days they are observed', () => {
    expect([...usHolidays(2027)].sort()).toEqual([
      '2027-01-01', '2027-01-18', '2027-02-15', '2027-05-31', '2027-06-18', '2027-07-05',
      '2027-09-06', '2027-10-11', '2027-11-11', '2027-11-25', '2027-12-24', '2027-12-31',
    ])
    expect(isBusinessDay('2026-12-25')).toBe(false)
    expect(isBusinessDay('2026-11-26')).toBe(false)
    expect(isBusinessDay('2026-12-24')).toBe(true)
  })

  it('opens at 9 and closes at 5, in the workspace’s own timezone', () => {
    expect(isOpen(at('2027-01-11T14:00:00Z'), NY)).toBe(true) // 9:00 in New York
    expect(isOpen(at('2027-01-11T14:00:00Z'), LA)).toBe(false) // 6:00 in Los Angeles
    expect(isOpen(at('2027-01-11T21:59:00Z'), NY)).toBe(true)
    expect(isOpen(at('2027-01-11T22:00:00Z'), NY)).toBe(false) // 17:00 is closed
  })

  it('moves anything outside hours to the next working morning', () => {
    const next = (iso: string, cal = NY) => nextOpen(at(iso), cal).toISOString()
    expect(next('2027-01-11T15:30:00Z')).toBe('2027-01-11T15:30:00.000Z')
    expect(next('2027-01-11T11:00:00Z')).toBe('2027-01-11T14:00:00.000Z') // early morning → same day
    expect(next('2027-01-15T23:00:00Z')).toBe('2027-01-19T14:00:00.000Z') // Friday night → Tuesday, Monday is a holiday
    expect(next('2026-12-24T23:00:00Z')).toBe('2026-12-28T14:00:00.000Z') // Christmas Day is a Friday
    expect(next('2027-01-16T18:00:00Z', LA)).toBe('2027-01-19T17:00:00.000Z')
  })

  it('keeps 9:00 at 9:00 when the clocks change', () => {
    // March 14, 2027 is the Sunday the US moves to daylight time
    expect(nextOpen(at('2027-03-12T23:00:00Z'), NY).toISOString()).toBe('2027-03-15T13:00:00.000Z')
    expect(nextOpen(at('2027-03-11T23:00:00Z'), NY).toISOString()).toBe('2027-03-12T14:00:00.000Z')
  })

  it('asks to be paid by the Friday of the week after, or the next working day if that is a holiday', () => {
    expect(payByDay('2027-01-20')).toBe('2027-01-29')
    expect(payByDay('2027-02-03')).toBe('2027-02-12')
    expect(payByDay('2027-02-05')).toBe('2027-02-12') // a Friday
    expect(payByDay('2026-12-16')).toBe('2026-12-28') // Christmas Day
    expect(payByDay('2026-12-22')).toBe('2027-01-04') // New Year's Day
  })

  it('comes back on the first working day at least 24 hours after a promised date', () => {
    expect(promiseCheckDay('2027-01-08')).toBe('2027-01-11') // Friday → Monday
    expect(promiseCheckDay('2027-01-13')).toBe('2027-01-14') // Wednesday → Thursday
    expect(promiseCheckDay('2027-01-15')).toBe('2027-01-19') // Friday before a holiday → Tuesday
  })
})
