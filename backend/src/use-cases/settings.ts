import { and, eq, inArray, isNull } from 'drizzle-orm'
import sharp from 'sharp'
import { schema, type Db } from '../db'
import type { Workspace } from '../db/schema'
import { isHex } from '@folyu/shared/color'
import { clockTime, dayIn, isTimezone, longDay } from '@folyu/shared/dates'
import { sequenceProblem } from '../domain/sequence'
import { findThreats } from '../domain/draft-check'
import type { BlockReason, Tone } from '@folyu/shared/types'
import { minutesAfter, now } from '../lib/clock'
import { loadSequence, signoffOf, todayIn } from './cases'
import { readEmail } from './clients'
import { audit, measure } from './record'

const { workspace, toneProfile, sequenceStep, suppression, stripeConnection, workspaceLogo } = schema
type Who = { userId: string; workspaceId: string }

export type StripeView = { accountName: string | null; livemode: boolean; working: boolean; lastSync: string | null; syncing: boolean; firstSyncDone: boolean; lastError: string | null; /** Not read for over an hour, so what we show may be out of date. */ stale: boolean; /** Worth reading again when the owner opens the inbox. */ worthChecking: boolean }
export async function loadStripe(db: Db, w: Workspace): Promise<StripeView | null> {
  const c = stripeConnection
  const [row] = await db.select({ accountName: c.accountName, livemode: c.livemode, status: c.status, lastSyncAt: c.lastSyncAt, firstSyncAt: c.firstSyncAt, syncStartedAt: c.syncStartedAt, syncWantedAt: c.syncWantedAt, lastError: c.lastError }).from(c).where(eq(c.workspaceId, w.id))
  if (!row) return null
  const at = now()
  return { accountName: row.accountName, livemode: row.livemode, working: row.status === 'active', lastSync: row.lastSyncAt ? whenSynced(row.lastSyncAt, w) : null, syncing: row.syncStartedAt !== null || row.syncWantedAt !== null, firstSyncDone: row.firstSyncAt !== null, lastError: row.lastError, stale: row.lastSyncAt !== null && row.lastSyncAt < minutesAfter(at, -60), worthChecking: row.status === 'active' && row.syncStartedAt === null && row.syncWantedAt === null && (row.lastSyncAt === null || row.lastSyncAt < minutesAfter(at, -5)) }
}
/** "8:40", or "8:40 on December 21" when it wasn't today. */
export function whenSynced(at: Date, w: Workspace, today = todayIn(w, now())): string {
  const day = dayIn(at, w.timezone)
  return day === today ? clockTime(at, w.timezone) : `${clockTime(at, w.timezone)} on ${longDay(day, today)}`
}

export type SettingsView = {
  workspace: Pick<Workspace, 'companyName' | 'ownerName' | 'ownerEmail' | 'postalAddress' | 'replyToEmail' | 'brandColor' | 'logoVersion' | 'timezone' | 'businessHours' | 'undoMinutes' | 'amountLimitCents' | 'currency' | 'canPauseWork' | 'lateFeePolicy' | 'testMode' | 'remindersOffAt' | 'uncollectibleOffAt'>
  signoff: string
  signoffDefault: string
  sequence: { step: number; offsetDays: number; tone: Tone }[]
  examples: string[]
  editsKept: number
  stripe: StripeView | null
  stopped: { id: string; email: string; reason: BlockReason; on: string }[]
}

export async function loadSettings(db: Db, w: Workspace): Promise<SettingsView> {
  const [[profile], sequence, stripe, stopped] = await Promise.all([
    db.select().from(toneProfile).where(eq(toneProfile.workspaceId, w.id)),
    loadSequence(db, w.id),
    loadStripe(db, w),
    db.select().from(suppression).where(eq(suppression.workspaceId, w.id)).orderBy(suppression.email),
  ])
  return {
    workspace: w,
    signoff: profile?.signoffName ?? '',
    signoffDefault: signoffOf(w, undefined),
    sequence,
    examples: profile?.examples ?? [],
    editsKept: profile?.editPairs.length ?? 0,
    stripe,
    stopped: stopped.map((s) => ({ id: s.id, email: s.email, reason: s.reason, on: longDay(dayIn(s.createdAt, w.timezone), todayIn(w, now())) })),
  }
}

/** One answer per form: saved, or which fields need another look and why. */
export type Saved = { ok: true } | { ok: false; problems: Record<string, string> }
const bad = (problems: Record<string, string>): Saved => ({ ok: false, problems })
const line = (text: string, max: number) => text.replace(/\s+/g, ' ').trim().slice(0, max)
const lines = (text: string, max: number) => text.replace(/\r\n/g, '\n').split('\n').map((l) => l.trim()).filter(Boolean).join('\n').slice(0, max)

const changed = (db: Db, who: Who, what: string) => audit(db, { workspaceId: who.workspaceId, actor: 'owner', userId: who.userId, action: 'settings_changed', entity: 'workspace', entityId: who.workspaceId, details: { what } })
const mine = (who: Who) => eq(workspace.id, who.workspaceId)

/** Characters that could break out of an email's From line are taken out where it is built. Here we only ask for something to show. */
export async function saveCompany(db: Db, who: Who, input: { companyName: string; ownerName: string; postalAddress: string; replyToEmail?: string; /** The browser's own, used once while setting up. */ timezone?: string }): Promise<Saved> {
  const companyName = line(input.companyName, 80)
  const ownerName = line(input.ownerName, 80)
  const postalAddress = lines(input.postalAddress, 300)
  const replyToEmail = input.replyToEmail === undefined ? undefined : readEmail(input.replyToEmail)
  const problems: Record<string, string> = {}
  if (!companyName) problems.companyName = 'Add your company’s name. Clients see it as the sender.'
  if (!ownerName) problems.ownerName = 'Add your name. Clients see who is writing.'
  if (postalAddress.length < 10) problems.postalAddress = 'Add the full address, with the street, city and ZIP code. A PO box is fine.'
  if (replyToEmail === null) problems.replyToEmail = 'That doesn’t look like an email address.'
  if (Object.keys(problems).length) return bad(problems)
  await db.update(workspace).set({ companyName, ownerName, postalAddress, ...(replyToEmail ? { replyToEmail } : {}) }).where(mine(who))
  // A browser that hides where it is says UTC, so that one isn't a hint
  if (input.timezone && !/^(Etc\/)?(UTC|GMT)$/.test(input.timezone) && isTimezone(input.timezone)) await db.update(workspace).set({ timezone: input.timezone }).where(and(mine(who), isNull(workspace.setupDoneAt)))
  await changed(db, who, 'company')
  return { ok: true }
}

export async function saveStripeSettings(db: Db, who: Who, input: { remindersOff: boolean; uncollectibleOff: boolean }, at: Date): Promise<Saved> {
  await db.update(workspace).set({ remindersOffAt: input.remindersOff ? at : null, uncollectibleOffAt: input.uncollectibleOff ? at : null }).where(mine(who))
  await changed(db, who, 'stripe_settings')
  return { ok: true }
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/

export async function saveTimes(db: Db, who: Who, input: { timezone: string; start: string; end: string; undoMinutes: string; days: string[] }): Promise<Saved> {
  const problems: Record<string, string> = {}
  if (!input.timezone || !isTimezone(input.timezone)) problems.timezone = 'Pick a timezone from the list.'
  if (!TIME.test(input.start) || !TIME.test(input.end)) problems.hours = 'Use times like 9:00 AM.'
  else if (input.start >= input.end) problems.hours = 'The end of the day has to come after the start.'
  const undoMinutes = Number(input.undoMinutes)
  if (!/^\d+$/.test(input.undoMinutes.trim()) || undoMinutes > 120) problems.undoMinutes = 'Use a number of minutes from 0 to 120.'
  const days = input.days.map((d) => (/^\d+$/.test(d.trim()) ? Number(d) : Number.NaN))
  const offsets = [-(days[0] ?? Number.NaN), ...days.slice(1)]
  const wrong = days.length === 5 ? sequenceProblem(offsets) : 'Fill in all five.'
  if (wrong) problems.days = wrong
  if (Object.keys(problems).length) return bad(problems)

  await db.update(workspace).set({ timezone: input.timezone, businessHours: { start: input.start, end: input.end }, undoMinutes }).where(mine(who))
  for (const [step, offsetDays] of offsets.entries()) await db.update(sequenceStep).set({ offsetDays }).where(and(eq(sequenceStep.workspaceId, who.workspaceId), eq(sequenceStep.step, step)))
  await changed(db, who, 'times')
  return { ok: true }
}

export async function saveLimits(db: Db, who: Who, input: { amountLimit: string; canPauseWork: boolean; lateFeePolicy: string }): Promise<Saved> {
  const dollars = input.amountLimit.replace(/[$,\s]/g, '')
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(dollars)) return bad({ amountLimit: 'Use an amount like 10,000.' })
  const [whole, part = ''] = dollars.split('.')
  const amountLimitCents = Number(whole) * 100 + Number(part.padEnd(2, '0'))
  const lateFeePolicy = lines(input.lateFeePolicy, 400) || null
  const threats = lateFeePolicy ? findThreats(lateFeePolicy) : []
  if (threats.length) return bad({ lateFeePolicy: `This mentions ${threats.join(' and ')}. Keep it to the fee itself.` })
  await db.update(workspace).set({ amountLimitCents, canPauseWork: input.canPauseWork, lateFeePolicy }).where(mine(who))
  await changed(db, who, 'limits')
  return { ok: true }
}

export const EXAMPLES_MAX = 5
export async function saveVoice(db: Db, who: Who, input: { signoff: string; examples: string[] }): Promise<Saved> {
  const examples = input.examples.map((e) => e.replace(/\r\n/g, '\n').trim().slice(0, 3000)).filter(Boolean).slice(0, EXAMPLES_MAX)
  if (examples.some((e) => e.length < 40)) return bad({ examples: 'One of these is very short. Paste a whole email, from the greeting to your name.' })
  await db.update(toneProfile).set({ signoffName: line(input.signoff, 60), examples }).where(eq(toneProfile.workspaceId, who.workspaceId))
  await changed(db, who, 'voice')
  return { ok: true }
}
export async function forgetEdits(db: Db, who: Who): Promise<Saved> {
  await db.update(toneProfile).set({ editPairs: [] }).where(eq(toneProfile.workspaceId, who.workspaceId))
  await changed(db, who, 'edits_deleted')
  return { ok: true }
}

export async function ownLogo(db: Db, workspaceId: string): Promise<{ mime: string; bytes: Buffer } | null> {
  const [logo] = await db.select().from(workspaceLogo).where(eq(workspaceLogo.workspaceId, workspaceId))
  return logo ?? null
}

export async function saveLook(db: Db, who: Who, input: { brandColor: string; logo: Buffer | null; removeLogo: boolean }): Promise<Saved> {
  const color = input.brandColor.trim()
  if (color && !isHex(color)) return bad({ brandColor: 'Use a color code with six digits, like #1F4E8C.' })
  let version: number | null | undefined
  if (input.removeLogo) {
    await db.delete(workspaceLogo).where(eq(workspaceLogo.workspaceId, who.workspaceId))
    version = null
  } else if (input.logo) {
    if (input.logo.length > 3_000_000) return bad({ logo: 'That file is over 3 MB. Use a smaller one.' })
    let bytes: Buffer
    try {
      // Always redrawn as a small PNG, so nothing hidden in the upload is ever served
      bytes = await sharp(input.logo, { limitInputPixels: 40_000_000 }).rotate().trim().resize({ width: 480, height: 160, fit: 'inside', withoutEnlargement: true }).png({ compressionLevel: 9 }).toBuffer()
    } catch {
      return bad({ logo: 'We can’t read that file. Use a PNG, JPG, WebP or SVG.' })
    }
    const at = now()
    await db.insert(workspaceLogo).values({ workspaceId: who.workspaceId, mime: 'image/png', bytes, updatedAt: at }).onConflictDoUpdate({ target: workspaceLogo.workspaceId, set: { mime: 'image/png', bytes, updatedAt: at } })
    version = Math.floor(at.getTime() / 1000)
  }
  await db.update(workspace).set({ brandColor: color || null, ...(version !== undefined ? { logoVersion: version } : {}) }).where(mine(who))
  await changed(db, who, 'look')
  return { ok: true }
}

export async function stopAddressByOwner(db: Db, who: Who, text: string): Promise<Saved> {
  const email = readEmail(text)
  if (!email) return bad({ email: 'That doesn’t look like an email address.' })
  const [added] = await db.insert(suppression).values({ workspaceId: who.workspaceId, email, reason: 'owner' }).onConflictDoNothing().returning({ id: suppression.id })
  if (!added) return bad({ email: 'That address is already on the list.' })
  await audit(db, { workspaceId: who.workspaceId, actor: 'owner', userId: who.userId, action: 'address_stopped', entity: 'address', details: { reason: 'owner' } })
  return { ok: true }
}

/** A bounce or the owner's own stop can be lifted. What a client asked for can't: Postgres refuses it as well. */
export async function allowAddress(db: Db, who: Who, id: string): Promise<Saved> {
  const [gone] = await db.delete(suppression).where(and(eq(suppression.id, id), eq(suppression.workspaceId, who.workspaceId), inArray(suppression.reason, ['owner', 'bounce']))).returning({ email: suppression.email })
  if (!gone) return bad({ email: 'This address asked us to stop, so it stays on the list. You can still write to them yourself.' })
  await audit(db, { workspaceId: who.workspaceId, actor: 'owner', userId: who.userId, action: 'address_allowed', entity: 'address' })
  return { ok: true }
}

/** Setup is over once the company and Stripe are in. The two Stripe settings can wait, and the inbox reminds the owner. */
export async function finishSetup(db: Db, who: Who, at: Date) {
  const [first] = await db.update(workspace).set({ setupDoneAt: at }).where(and(mine(who), isNull(workspace.setupDoneAt))).returning({ createdAt: workspace.createdAt })
  if (first) await measure(db, who.workspaceId, 'setup_done', { minutes: Math.round((at.getTime() - first.createdAt.getTime()) / 60_000) })
}

