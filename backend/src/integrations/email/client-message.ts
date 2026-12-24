import type { Outgoing } from '../../db/schema'
import { LINK_TEXT, splitAtLink } from '../../domain/draft'
import { env } from '../../lib/env'
import { address, bare, escapeHtml, paragraphs } from './format'

/**
 * A message to a client. It looks like a note a person wrote: no logo, no button, one link in the text.
 * The company's postal address and a stop link are at the foot of every one.
 */
export type ClientMessage = {
  ownerName: string
  company: string
  replyTo: string
  replyAddress: string | null
  postalAddress: string
  to: string
  cc: string[]
  subject: string
  body: string
  pageUrl: string
  stopUrl: string
  /** In Test Mode it goes to the owner, with a line on top that says who would have got it. */
  test: { ownerEmail: string } | null
}

export function buildClientMessage(m: ClientMessage): Outgoing {
  const { before, after } = splitAtLink(m.body)
  const from = address(`${m.ownerName} (${m.company}) via Folyu`, bare(env().FROM_ADDRESS ?? ''))
  const intended = [m.to, ...m.cc].join(', ')
  const testLine = m.test ? `This is a test, sent to you only. In real life it goes to ${intended}.` : null

  const text = [testLine, before, `${LINK_TEXT}:\n${m.pageUrl}`, after, `--\n${m.company}\n${m.postalAddress}\nStop reminders to this address: ${m.stopUrl}`].filter(Boolean).join('\n\n')

  const font = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif"
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(m.subject)}</title></head>
<body style="margin:0;padding:0;background:#ffffff"><div style="max-width:600px;padding:20px;${font};font-size:16px;line-height:1.55;color:#1a1a1a">
${testLine ? `<p style="margin:0 0 20px;padding:10px 12px;border:1px solid #c9c9c9;border-radius:6px;font-size:14px;color:#444444">${escapeHtml(testLine)}</p>` : ''}
${paragraphs(before)}
<p style="margin:0 0 16px"><a href="${m.pageUrl}" style="color:#1a1a1a;text-decoration:underline">${escapeHtml(LINK_TEXT)}</a></p>
${paragraphs(after)}
<div style="margin-top:28px;padding-top:12px;border-top:1px solid #dddddd;font-size:13px;line-height:1.5;color:#666666">${escapeHtml(m.company)}<br>${escapeHtml(m.postalAddress).replace(/\n/g, '<br>')}<br><a href="${m.stopUrl}" style="color:#666666;text-decoration:underline">Stop reminders to this address</a></div>
</div></body></html>`

  return {
    from,
    to: [m.test ? m.test.ownerEmail : m.to],
    cc: m.test ? [] : m.cc,
    // The owner first: some mail apps only use the first address, and an owner must never miss a reply.
    replyTo: [m.replyTo, ...(m.replyAddress ? [address(m.company, m.replyAddress)] : [])],
    subject: m.test ? `[Test] ${m.subject}` : m.subject,
    text,
    html,
    headers: {},
  }
}
