'use server'

import { refresh, revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { after } from 'next/server'
import { z } from 'zod'
import { TIERS, TONES } from '@folyu/shared/types'
import { now } from '@folyu/backend/clock'
import { signInClient } from '@/lib/supabase'
import { chooseStep, decideAnswer, setPromise, type Decision } from '@folyu/backend/use-cases/answers'
import { openPortal, startCheckout } from '@folyu/backend/use-cases/billing'
import { declineAuto, saveContact, setSwitch, turnDial, type ContactInput } from '@folyu/backend/use-cases/clients'
import { approve, approveFriendly, noteSkip, skip, snooze, undo } from '@folyu/backend/use-cases/decide'
import { refreshClient, refreshInvoice, refreshQueue, rewrite, rewriteWaiting, saveEdit } from '@folyu/backend/use-cases/drafts'
import { sendTest } from '@folyu/backend/use-cases/editor'
import { deleteAccount, deleteWorkspace } from '@folyu/backend/use-cases/leave'
import { allow } from '@folyu/backend/use-cases/rate-limit'
import { requireOwner } from '@/lib/session'
import { allowAddress, finishSetup, forgetEdits, saveCompany, saveLimits, saveLook, saveStripeSettings, saveTimes, saveVoice, stopAddressByOwner, type Saved } from '@folyu/backend/use-cases/settings'
import { startSync } from '@folyu/backend/use-cases/start'
import { backToTestMode, connectStripe, disconnectStripe, goLive } from '@folyu/backend/use-cases/workspaces'

/**
 * Everything an owner can press. Each one checks who is asking, checks what came in, does one thing, and shows the page again.
 * What the browser sends is never trusted: the types below are only what it should send.
 * A change that touches every waiting draft carries on after the page has answered, because writing them can take a while.
 */
export type Answered = { ok: true; text: string } | { ok: false; problem: string }

const id = z.uuid()
const version = z.number().int().nonnegative()
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const words = (max: number) => z.string().max(max)
const WAIT = { ok: false, problem: 'That was a lot in a short time. Try again in a few minutes.' } as const

// ─── The inbox ───────────────────────────────────────────────────────────────

export async function approveMessage(input: { touchId: string; version: number }): Promise<Answered> {
  const me = await requireOwner()
  const ask = z.object({ touchId: id, version }).parse(input)
  const result = await me.db((db) => approve(db, me.who, ask))
  refresh()
  return result.ok ? { ok: true, text: result.going } : result
}

export async function approveAllFriendly(): Promise<{ text: string }> {
  const me = await requireOwner()
  const { text } = await me.db((db) => approveFriendly(db, me.who))
  refresh()
  return { text }
}

export async function undoMessage(input: { touchId: string }): Promise<Answered> {
  const me = await requireOwner()
  const touchId = id.parse(input.touchId)
  const result = await me.db((db) => undo(db, me.who, touchId))
  refresh()
  return result.ok ? { ok: true, text: 'Back with you.' } : result
}

export async function skipMessage(input: { touchId: string; version: number }): Promise<Answered> {
  const me = await requireOwner()
  const ask = z.object({ touchId: id, version }).parse(input)
  const result = await me.db((db) => skip(db, me.who, ask))
  refresh()
  return result.ok ? { ok: true, text: 'Skipped. You handled it.' } : result
}

export async function noteOnSkip(input: { touchId: string; note: string }): Promise<Answered> {
  const me = await requireOwner()
  const ask = z.object({ touchId: id, note: words(2000) }).parse(input)
  const result = await me.db((db) => noteSkip(db, me.who, ask.touchId, ask.note))
  return result.ok ? { ok: true, text: 'Note saved.' } : result
}

export async function snoozeMessage(input: { touchId: string; version: number; choice: string }): Promise<Answered> {
  const me = await requireOwner()
  const ask = z.object({ touchId: id, version, choice: z.union([z.literal('week'), z.literal('monday'), day]) }).parse(input)
  const result = await me.db((db) => snooze(db, me.who, ask))
  refresh()
  return result.ok ? { ok: true, text: `${result.text}.` } : result
}

export async function changeTone(input: { touchId: string; tone: string }): Promise<Answered> {
  const me = await requireOwner()
  const ask = z.object({ touchId: id, tone: z.enum(TONES) }).parse(input)
  if (!(await allow('rewrite', me.workspace.id, 120, 60))) return WAIT
  const result = await rewrite(me.db, me.userId, me.workspace.id, ask.touchId, ask.tone)
  refresh()
  return result.ok ? { ok: true, text: 'Written again.' } : result
}

export async function answerClient(input: { eventId: string; decision: Decision }): Promise<Answered> {
  const me = await requireOwner()
  const ask = z
    .object({
      eventId: id,
      decision: z.discriminatedUnion('kind', [
        z.object({ kind: z.literal('looks_right') }),
        z.object({ kind: z.literal('seen') }),
        z.object({ kind: z.literal('carry_on') }),
        z.object({ kind: z.literal('later'), date: day }),
        z.object({ kind: z.literal('promise'), date: day }),
        z.object({ kind: z.literal('handled'), step: z.number().int() }),
      ]),
    })
    .parse(input)
  const result = await me.db((db) => decideAnswer(db, me.who, ask.eventId, ask.decision))
  if (result.ok) await refreshInvoice(me.workspace.id, result.invoiceId)
  refresh()
  return result.ok ? { ok: true, text: result.text } : result
}

export async function checkStripeNow(): Promise<void> {
  const me = await requireOwner()
  if (await allow('sync', me.workspace.id, 20, 10)) await startSync(me.workspace.id)
  refresh()
}

// ─── The editor ──────────────────────────────────────────────────────────────

type Text = { subject: string; before: string; after: string }
const text = { subject: words(400), before: words(8000), after: words(4000) }

export async function saveMessage(input: Text & { touchId: string; version: number; keepThreat: boolean }): Promise<{ ok: true; version: number } | { ok: false; problem: string; threats?: string[] }> {
  const me = await requireOwner()
  const ask = z.object({ ...text, touchId: id, version, keepThreat: z.boolean() }).parse(input)
  const result = await me.db((db) => saveEdit(db, { ...me.who, ...ask }))
  if (!result.ok) return result
  refresh()
  return { ok: true, version: result.touch.version }
}

export async function sendTestToMe(input: Text & { touchId: string }): Promise<Answered> {
  const me = await requireOwner()
  const ask = z.object({ ...text, touchId: id }).parse(input)
  if (!(await allow('test-send', me.workspace.id, 20, 60))) return WAIT
  if (!ask.subject.trim() || !ask.before.trim()) return { ok: false, problem: 'The message needs a subject and some text first.' }
  return me.db((db) => sendTest(db, me.workspace, me.who, ask.touchId, { subject: ask.subject.trim(), before: ask.before, after: ask.after }))
}

// ─── Clients and invoices ────────────────────────────────────────────────────

export async function turnTheDial(input: { customerId: string; tier: string; suggested?: boolean }): Promise<Answered> {
  const me = await requireOwner()
  const ask = z.object({ customerId: id, tier: z.enum(TIERS), suggested: z.boolean().optional() }).parse(input)
  const result = await me.db((db) => turnDial(db, me.who, ask.customerId, ask.tier, ask.suggested ? 'suggestion' : 'owner'))
  if (result.ok) await refreshClient(me.workspace.id, ask.customerId)
  refresh()
  return result
}

export async function notNow(input: { customerId: string }): Promise<void> {
  const me = await requireOwner()
  const customerId = id.parse(input.customerId)
  await me.db((db) => declineAuto(db, me.who, customerId))
  refresh()
}

export async function changeContact(input: ContactInput & { customerId: string }): Promise<Answered & { field?: string }> {
  const me = await requireOwner()
  const ask = z.object({ customerId: id, contactName: words(200), email: words(400), cc: words(2000) }).parse(input)
  const result = await me.db((db) => saveContact(db, me.who, ask.customerId, ask))
  if (result.ok) {
    await refreshClient(me.workspace.id, ask.customerId)
    await rewriteWaiting(me.workspace.id, ask.customerId)
  }
  refresh()
  return result
}

export async function flipSwitch(input: { customerId: string; name: 'muted' | 'courtesyOn'; on: boolean }): Promise<void> {
  const me = await requireOwner()
  const ask = z.object({ customerId: id, name: z.enum(['muted', 'courtesyOn']), on: z.boolean() }).parse(input)
  await me.db((db) => setSwitch(db, me.who, ask.customerId, ask.name, ask.on))
  await refreshClient(me.workspace.id, ask.customerId)
  refresh()
}

export async function chooseNextStep(input: { invoiceId: string; step: number }): Promise<Answered> {
  const me = await requireOwner()
  const ask = z.object({ invoiceId: id, step: z.number().int() }).parse(input)
  const result = await me.db((db) => chooseStep(db, me.who, ask.invoiceId, ask.step))
  if (result.ok) await refreshInvoice(me.workspace.id, ask.invoiceId)
  refresh()
  return result
}

export async function notePromise(input: { invoiceId: string; date: string }): Promise<Answered> {
  const me = await requireOwner()
  const ask = z.object({ invoiceId: id, date: words(20) }).parse(input)
  const result = await me.db((db) => setPromise(db, me.who, ask.invoiceId, ask.date))
  if (result.ok) await refreshInvoice(me.workspace.id, ask.invoiceId)
  refresh()
  return result
}

// ─── Setup and settings ──────────────────────────────────────────────────────

const field = (form: FormData, name: string, max = 4000) => {
  const value = form.get(name)
  return typeof value === 'string' ? value.slice(0, max) : ''
}

export async function saveCompanyForm(_: Saved | null, form: FormData): Promise<Saved> {
  const me = await requireOwner()
  const saved = await me.db((db) => saveCompany(db, me.who, { companyName: field(form, 'companyName'), ownerName: field(form, 'ownerName'), postalAddress: field(form, 'postalAddress'), ...(form.has('replyToEmail') ? { replyToEmail: field(form, 'replyToEmail') } : {}), ...(form.has('timezone') ? { timezone: field(form, 'timezone', 60) } : {}) }))
  if (saved.ok) after(() => rewriteWaiting(me.workspace.id))
  refresh()
  return saved
}

export async function connectStripeForm(_: Saved | null, form: FormData): Promise<Saved> {
  const me = await requireOwner()
  if (!(await allow('connect', me.workspace.id, 20, 60))) return { ok: false, problems: { key: WAIT.problem } }
  const result = await connectStripe(me.who, field(form, 'key', 400).trim())
  if (!result.ok) return { ok: false, problems: { key: result.problem } }
  await startSync(me.workspace.id)
  refresh()
  return { ok: true }
}

export async function disconnect(): Promise<void> {
  const me = await requireOwner()
  await disconnectStripe(me.who)
  refresh()
}

export async function saveStripeSettingsForm(_: Saved | null, form: FormData): Promise<Saved> {
  const me = await requireOwner()
  const saved = await me.db((db) => saveStripeSettings(db, me.who, { remindersOff: form.has('remindersOff'), uncollectibleOff: form.has('uncollectibleOff') }, now()))
  if (form.has('finish')) {
    await me.db((db) => finishSetup(db, me.who, now()))
    revalidatePath('/', 'layout') // The frame around the inbox now has to say that Test Mode is on
    redirect('/inbox')
  }
  refresh()
  return saved
}

export async function saveTimesForm(_: Saved | null, form: FormData): Promise<Saved> {
  const me = await requireOwner()
  const saved = await me.db((db) => saveTimes(db, me.who, { timezone: field(form, 'timezone'), start: field(form, 'start'), end: field(form, 'end'), undoMinutes: field(form, 'undoMinutes'), days: [0, 1, 2, 3, 4].map((n) => field(form, `day${n}`, 5)) }))
  if (saved.ok) await refreshQueue(me.workspace.id)
  refresh()
  return saved
}

export async function saveLimitsForm(_: Saved | null, form: FormData): Promise<Saved> {
  const me = await requireOwner()
  const saved = await me.db((db) => saveLimits(db, me.who, { amountLimit: field(form, 'amountLimit', 40), canPauseWork: form.has('canPauseWork'), lateFeePolicy: field(form, 'lateFeePolicy') }))
  if (saved.ok)
    after(async () => {
      await rewriteWaiting(me.workspace.id)
      await refreshQueue(me.workspace.id)
    })
  refresh()
  return saved
}

export async function saveVoiceForm(_: Saved | null, form: FormData): Promise<Saved> {
  const me = await requireOwner()
  const examples = form.getAll('example').filter((e): e is string => typeof e === 'string').slice(0, 5)
  const saved = await me.db((db) => saveVoice(db, me.who, { signoff: field(form, 'signoff', 200), examples }))
  if (saved.ok) after(() => rewriteWaiting(me.workspace.id))
  refresh()
  return saved
}

export async function forgetMyEdits(): Promise<void> {
  const me = await requireOwner()
  await me.db((db) => forgetEdits(db, me.who))
  refresh()
}

export async function saveLookForm(_: Saved | null, form: FormData): Promise<Saved> {
  const me = await requireOwner()
  const file = form.get('logo')
  const logo = file instanceof File && file.size > 0 ? Buffer.from(await file.arrayBuffer()) : null
  const saved = await me.db((db) => saveLook(db, me.who, { brandColor: field(form, 'brandColor', 20), logo, removeLogo: form.has('removeLogo') }))
  refresh()
  return saved
}

export async function stopAddressForm(_: Saved | null, form: FormData): Promise<Saved> {
  const me = await requireOwner()
  const saved = await me.db((db) => stopAddressByOwner(db, me.who, field(form, 'email', 400)))
  if (saved.ok) await refreshQueue(me.workspace.id)
  refresh()
  return saved
}

export async function allowAgain(input: { suppressionId: string }): Promise<Saved> {
  const me = await requireOwner()
  const suppressionId = id.parse(input.suppressionId)
  const saved = await me.db((db) => allowAddress(db, me.who, suppressionId))
  if (saved.ok) await refreshQueue(me.workspace.id)
  refresh()
  return saved
}

export async function switchMode(input: { live: boolean }): Promise<Answered> {
  const me = await requireOwner()
  if (z.boolean().parse(input.live)) {
    const result = await goLive(me.who)
    if (!result.ok) return result
    await refreshQueue(me.workspace.id)
    refresh()
    return { ok: true, text: 'You’re live. Nothing goes to a client until you approve it, or a client’s Dial allows it.' }
  }
  await backToTestMode(me.who)
  refresh()
  return { ok: true, text: 'Test Mode is on. Every message comes to you.' }
}

// ─── Billing, leaving ────────────────────────────────────────────────────────

export async function subscribe(form: FormData): Promise<void> {
  const me = await requireOwner()
  redirect(await startCheckout(me.workspace, form.get('interval') === 'year' ? 'year' : 'month'))
}

export async function managePlan(): Promise<void> {
  const me = await requireOwner()
  redirect((await openPortal(me.workspace)) ?? '/billing')
}

export async function signOut(): Promise<void> {
  await (await signInClient()).auth.signOut()
  redirect('/sign-in')
}

export async function deleteEverything(_: Saved | null, form: FormData): Promise<Saved> {
  const me = await requireOwner()
  if (field(form, 'confirm', 20).trim() !== 'DELETE') return { ok: false, problems: { confirm: 'Type DELETE in capitals to confirm.' } }
  await deleteWorkspace(me.who)
  await (await signInClient()).auth.signOut()
  await deleteAccount(me.userId)
  redirect('/sign-in?gone=1')
}
