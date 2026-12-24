import { readFileSync } from 'node:fs'
import { isLocalStack } from './env'

/**
 * The one clock. On your own machine it can be moved forward (`npm run stack` serves a page for that),
 * to watch five weeks of messages play out in a minute. In production it is the real time, always.
 */
const FILE = `${process.env.LOCAL_DIR ?? '.local'}/clock`
let offset = 0
let readAt = 0

export function now(): Date {
  if (!isLocalStack()) return new Date()
  const real = Date.now()
  if (real - readAt > 200) {
    readAt = real
    try {
      offset = Number(readFileSync(FILE, 'utf8')) || 0
    } catch {
      offset = 0
    }
  }
  return new Date(real + offset)
}

export const minutesAfter = (date: Date, minutes: number) => new Date(date.getTime() + minutes * 60_000)
