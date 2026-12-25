import { and, eq } from 'drizzle-orm'
import { schema, type Db } from '../db'
import type { Workspace } from '../db/schema'
import { joinAtLink, LINK_TEXT, splitAtLink } from '../domain/draft'
import { alwaysWaits, type Tone, type TouchStatus } from '@folyu/shared/types'
import { now } from '../lib/clock'
import { buildClientMessage } from '../integrations/email/client-message'
import { features } from '../lib/env'
import { sendEmail } from '../integrations/email/send'
import { pageUrl, replyAddress, stopUrl } from '../lib/links'
import { judge, loadCase, sendTime, todayIn, whoIs } from './cases'
import { textOf, type Problem } from './drafts'
import { audit } from './record'
import { viewInvoice, type InvoiceView } from './view'
import { whenText } from './words'

/** One message, the way the client will see it (PRD §11, screen 5). */
const { touch } = schema

export type MessageView = {
  id: string
  version: number
  status: TouchStatus
  tone: Tone
  step: number
  invoice: InvoiceView
  client: { id: string; name: string }
  from: string
  to: string | null
  cc: string[]
  replyTo: string
  subject: string
  before: string
  after: string
  /** The link between the two, in every message the same. */
  linkText: string
  footer: string[]
  edited: boolean
  changed: string | null
  why: string
  /** What happens if it's approved now: "Going to Dana in 15 minutes." */
  going: string
  alwaysWaits: boolean
  testMode: boolean
}

export async function loadMessage(db: Db, w: Workspace, id: string): Promise<MessageView | null> {
  const at = now()
  const [t] = await db.select().from(touch).where(and(eq(touch.id, id), eq(touch.workspaceId, w.id)))
  const found = t && (await loadCase(db, w.id, t.invoiceId))
  if (!t || !found) return null
  const { customer: c, invoice: i } = found
  const text = textOf(t)
  return {
    id: t.id,
    version: t.version,
    status: t.status,
    tone: t.tone,
    step: t.step,
    invoice: viewInvoice(i, todayIn(w, at)),
    client: { id: c.id, name: c.name },
    from: `${w.ownerName || w.companyName} (${w.companyName}) via Folyu`,
    to: c.email,
    cc: c.ccEmails,
    replyTo: replyAddress(i.replyToken) ?? w.replyToEmail,
    subject: text.subject,
    ...splitAtLink(text.body),
    linkText: LINK_TEXT,
    footer: [w.companyName, ...(w.postalAddress ?? '').split('\n')].filter(Boolean),
    edited: t.editedBody !== null || t.editedSubject !== null,
    changed: t.changed,
    why: judge(found, t, at).reasons[0]!.text,
    going: whenText({ who: whoIs(c), at: t.status === 'queued' && t.scheduledFor ? t.scheduledFor : sendTime(w, t.earliest, at), now: at, timezone: w.timezone, test: w.testMode }),
    alwaysWaits: alwaysWaits(t.tone),
    testMode: w.testMode,
  }
}

/** Sends this draft to the owner and nobody else, straight away. It changes nothing about the message itself. */
export async function sendTest(db: Db, w: Workspace, who: { userId: string; workspaceId: string }, id: string, text: { subject: string; before: string; after: string }): Promise<{ ok: true; text: string } | Problem> {
  if (!features().email) return { ok: false, problem: 'Email isn’t set up on this server yet, so no test can go out.' }
  const [t] = await db.select().from(touch).where(and(eq(touch.id, id), eq(touch.workspaceId, w.id)))
  const found = t && (await loadCase(db, w.id, t.invoiceId))
  if (!t || !found) return { ok: false, problem: 'We can’t find that message.' }
  const { customer: c, invoice: i } = found
  const mail = buildClientMessage({ ownerName: w.ownerName || w.companyName, company: w.companyName, replyAddress: replyAddress(i.replyToken), postalAddress: w.postalAddress ?? '', to: c.email ?? 'no address yet', cc: c.ccEmails, subject: text.subject, body: joinAtLink(text.before, text.after), pageUrl: pageUrl(i.pageId), stopUrl: stopUrl(i.pageId, true), test: { ownerEmail: w.ownerEmail } })
  const result = await sendEmail(mail, `test-${crypto.randomUUID()}`)
  if (!result.ok) return { ok: false, problem: 'The email service didn’t take it. Try again in a minute.' }
  await audit(db, { workspaceId: w.id, actor: 'owner', userId: who.userId, action: 'test_sent', entity: 'message', entityId: t.id, details: { tone: t.tone } })
  return { ok: true, text: `Sent to ${w.ownerEmail}.` }
}
