import { clockTime, dayIn, daysBetween, longDay, plural, weekdayName } from '@folyu/shared/dates'

/** "in 15 minutes", "today at 2:15 PM", "on Monday at 9:00" */
export function momentText(at: Date, now: Date, timezone: string): string {
  const minutes = Math.round((at.getTime() - now.getTime()) / 60_000)
  if (minutes < 1) return 'now'
  if (minutes <= 120) return `in ${plural(minutes, 'minute')}`
  const [day, today] = [dayIn(at, timezone), dayIn(now, timezone)]
  const time = clockTime(at, timezone)
  const away = daysBetween(today, day)
  if (away === 0) return `today at ${time}`
  if (away === 1) return `tomorrow at ${time}`
  return away < 7 ? `on ${weekdayName(day)} at ${time}` : `on ${longDay(day)} at ${time}`
}

/** "Going to Dana in 15 minutes." The line after approving. */
export const whenText = ({ who, at, now, timezone, test }: { who: string; at: Date; now: Date; timezone: string; test: boolean }) =>
  test ? `Going to you ${momentText(at, now, timezone)}, as a test.` : `Going to ${who} ${momentText(at, now, timezone)}.`
