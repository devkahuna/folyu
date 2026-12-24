import { schema, system } from '../db'
import { env } from '../lib/env'
import { buildOwnerMail } from '../integrations/email/owner-mail'
import { sendEmail } from '../integrations/email/send'
import { log } from '../lib/log'
import { readEmail } from './clients'

/** The landing page's request for an audit. Saved first, then passed on to whoever answers it within 24 hours. */
export type LeadInput = { email: string; company: string; amount: string }
export type LeadResult = { ok: true } | { ok: false; field: 'email' | 'company' | 'amount'; problem: string }

export async function saveLead(input: LeadInput): Promise<LeadResult> {
  const email = readEmail(input.email)
  if (!email) return { ok: false, field: 'email', problem: 'That doesn’t look like an email address.' }
  const company = input.company.replace(/\s+/g, ' ').trim().slice(0, 120)
  if (!company) return { ok: false, field: 'company', problem: 'Add your company’s name.' }
  const amount = input.amount.replace(/\s+/g, ' ').trim().slice(0, 60)
  if (!amount) return { ok: false, field: 'amount', problem: 'A rough amount is enough.' }
  const [lead] = await system().insert(schema.auditLead).values({ email, company, roughOverdue: amount }).returning({ id: schema.auditLead.id })

  const to = env().LEADS_TO ?? env().SUPPORT_EMAIL
  if (to) {
    const result = await sendEmail(
      buildOwnerMail({ to, subject: `Audit request from ${company}`, text: `${company} would like an audit. They have roughly ${amount} overdue.\n\nWe promised an answer within 24 hours. Reply to this email and it goes to them.`, replyTo: email }),
      `lead-${lead!.id}`,
    )
    if (!result.ok) log.alert('lead.not_passed_on', { leadId: lead!.id, reason: result.reason })
  } else log.warn('lead.nobody_told', { leadId: lead!.id })
  return { ok: true }
}
