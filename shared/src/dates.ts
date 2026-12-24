import { DateTime } from 'luxon'

/** A calendar day in the workspace's timezone, as YYYY-MM-DD. */
export type Day = string

const MS = 86_400_000
const utc = (day: Day) => Date.parse(`${day}T00:00:00Z`)
const iso = (ms: number): Day => new Date(ms).toISOString().slice(0, 10)

export const addDays = (day: Day, n: number): Day => iso(utc(day) + n * MS)
/** How many days `to` is after `from`. Negative if it comes before. */
export const daysBetween = (from: Day, to: Day): number => Math.round((utc(to) - utc(from)) / MS)
export const laterOf = (a: Day, b: Day | null): Day => (b && b > a ? b : a)
/** 1 is Monday, 7 is Sunday. */
export const weekday = (day: Day): number => new Date(utc(day)).getUTCDay() || 7
export const mondayOf = (day: Day): Day => addDays(day, 1 - weekday(day))
/** The next time that day of the month comes round, today included. In a shorter month it's the last day. */
export function nextDayOfMonth(day: number, today: Day): Day {
  const inMonth = (months: number) => {
    const first = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1 + months, 1))
    const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate()
    return iso(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(day, last)))
  }
  return inMonth(0) >= today ? inMonth(0) : inMonth(1)
}
export const isDay = (s: unknown): s is Day => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && iso(utc(s)) === s

/** The calendar day an instant falls on, in a timezone. */
export const dayIn = (instant: Date, timezone: string): Day =>
  DateTime.fromJSDate(instant, { zone: timezone }).toISODate() ?? iso(instant.getTime())

/** The instant a clock in that timezone shows `time` (HH:MM) on that day. */
export const instantAt = (day: Day, time: string, timezone: string): Date =>
  DateTime.fromISO(`${day}T${time}`, { zone: timezone }).toJSDate()

export const isTimezone = (zone: string) => DateTime.local().setZone(zone).isValid

const fmt = (day: Day, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...options }).format(utc(day))

/** "December 30". Adds the year only when leaving it out could mislead. */
export function longDay(day: Day, today?: Day): string {
  const far = today !== undefined && Math.abs(daysBetween(day, today)) > 300
  return fmt(day, { month: 'long', day: 'numeric', ...(far ? { year: 'numeric' } : {}) })
}
/** "Friday, January 15" */
export const fullDay = (day: Day) => fmt(day, { weekday: 'long', month: 'long', day: 'numeric' })
/** "Jan 15" */
export const shortDay = (day: Day) => fmt(day, { month: 'short', day: 'numeric' })
export const weekdayName = (day: Day) => fmt(day, { weekday: 'long' })
/** "9:00" or "4:30 PM". Only the morning hours people work in go without AM. */
export function clockTime(instant: Date, timezone: string): string {
  const t = DateTime.fromJSDate(instant, { zone: timezone })
  return t.hour >= 7 && t.hour < 12 ? t.toFormat('h:mm') : t.toFormat('h:mm a')
}

/** 1 → "1st", 22 → "22nd" */
export function ordinal(n: number): string {
  const tail = n % 100 > 10 && n % 100 < 14 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')
  return `${n}${tail}`
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`

const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
/** Small numbers read better as words: "two days after". */
export const inWords = (n: number) => WORDS[n] ?? n.toLocaleString('en-US')
const ORDINALS = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth']
export const ordinalWord = (n: number) => ORDINALS[n] ?? ordinal(n)
