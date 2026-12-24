import { DateTime } from 'luxon'
import { addDays, dayIn, instantAt, weekday, type Day } from '@folyu/shared/dates'

export type BusinessHours = { start: string; end: string }
export type Calendar = { timezone: string; businessHours: BusinessHours }

const pad = (n: number) => String(n).padStart(2, '0')
const on = (y: number, m: number, d: number): Day => `${y}-${pad(m)}-${pad(d)}`

/** The nth given weekday of a month. n = -1 is the last one. */
function nth(year: number, month: number, wanted: number, n: number): Day {
  if (n > 0) {
    const first = on(year, month, 1)
    return addDays(first, ((wanted - weekday(first) + 7) % 7) + (n - 1) * 7)
  }
  const last = addDays(month === 12 ? on(year + 1, 1, 1) : on(year, month + 1, 1), -1)
  return addDays(last, -((weekday(last) - wanted + 7) % 7))
}

const cache = new Map<number, Set<Day>>()

/** US federal holidays, on the day offices observe them. */
export function usHolidays(year: number): Set<Day> {
  const known = cache.get(year)
  if (known) return known
  // One that falls on a Saturday is observed on Friday, one on a Sunday on Monday.
  const observed = (day: Day) => (weekday(day) === 6 ? addDays(day, -1) : weekday(day) === 7 ? addDays(day, 1) : day)
  const days = [
    observed(on(year, 1, 1)),
    nth(year, 1, 1, 3), // Martin Luther King Jr. Day
    nth(year, 2, 1, 3), // Presidents' Day
    nth(year, 5, 1, -1), // Memorial Day
    observed(on(year, 6, 19)),
    observed(on(year, 7, 4)),
    nth(year, 9, 1, 1), // Labor Day
    nth(year, 10, 1, 2), // Columbus Day
    observed(on(year, 11, 11)),
    nth(year, 11, 4, 4), // Thanksgiving
    observed(on(year, 12, 25)),
    observed(on(year + 1, 1, 1)), // New Year's Day can be observed on December 31
  ]
  const set = new Set(days)
  cache.set(year, set)
  return set
}

export const isBusinessDay = (day: Day): boolean => weekday(day) < 6 && !usHolidays(Number(day.slice(0, 4))).has(day)

/** That day if it's a working day, otherwise the next one. */
export function nextBusinessDay(day: Day): Day {
  let d = day
  while (!isBusinessDay(d)) d = addDays(d, 1)
  return d
}

/** Is this a moment when a message may reach a client? */
export function isOpen(instant: Date, { timezone, businessHours }: Calendar): boolean {
  if (!isBusinessDay(dayIn(instant, timezone))) return false
  const time = DateTime.fromJSDate(instant, { zone: timezone }).toFormat('HH:mm')
  return time >= businessHours.start && time < businessHours.end
}

/** That instant if it's inside business hours, otherwise the next opening. */
export function nextOpen(instant: Date, calendar: Calendar): Date {
  if (isOpen(instant, calendar)) return instant
  const { timezone, businessHours } = calendar
  const today = dayIn(instant, timezone)
  const opening = instantAt(today, businessHours.start, timezone)
  if (isBusinessDay(today) && instant < opening) return opening
  return instantAt(nextBusinessDay(addDays(today, 1)), businessHours.start, timezone)
}

/** The first working day at least 24 hours after a promised date (PRD §7, F4). */
export const promiseCheckDay = (promised: Day): Day => nextBusinessDay(addDays(promised, 1))

/**
 * The day a Firm or Final message asks to be paid by: the Friday of the week after it goes out (PRD §10).
 * If that Friday is a holiday, the next working day.
 */
export function payByDay(sendDay: Day): Day {
  return nextBusinessDay(addDays(sendDay, 5 - weekday(sendDay) + 7))
}
