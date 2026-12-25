import type { Outgoing } from '../../db/schema'
import { env } from '../../lib/env'
import { address, bare, escapeHtml, paragraphs } from './format'

/** Our own emails, to owners: paper, one white sheet, a sentence and one green button. */
export type OwnerMail = {
  to: string
  subject: string
  /** Blank lines separate paragraphs. */
  text: string
  list?: { title: string; detail: string }[]
  button?: { label: string; url: string }
  after?: string
  replyTo?: string
  /** A client's own words, shown as a quote. */
  quote?: string
}

export function buildOwnerMail(m: OwnerMail): Outgoing {
  const text = [m.text, m.quote && m.quote.split('\n').map((l) => `> ${l}`).join('\n'), m.list?.map((l) => `- ${l.title}: ${l.detail}`).join('\n'), m.button && `${m.button.label}: ${m.button.url}`, m.after, `Folyu. Invoice follow-ups you approve.${env().COMPANY_ADDRESS ? `\n${env().COMPANY_ADDRESS}` : ''}`]
    .filter(Boolean)
    .join('\n\n')
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${escapeHtml(m.subject)}</title></head>
<body style="margin:0;background:#F3F0E7;font-family:'Hanken Grotesk',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:16px;line-height:1.55;color:#171E15">
<div style="max-width:560px;margin:0 auto;padding:36px 20px">
<p style="margin:0 0 18px;font-size:24px;font-weight:700;letter-spacing:-0.02em">Folyu</p>
<div style="background:#ffffff;border:1px solid #D9D6CA;border-radius:14px;padding:26px 26px 12px">
${paragraphs(m.text)}
${m.quote ? `<blockquote style="margin:0 0 18px;padding:2px 0 2px 16px;border-left:2px solid #171E15;font-family:Newsreader,Georgia,serif;font-size:18px">${escapeHtml(m.quote).replace(/\n/g, '<br>')}</blockquote>` : ''}
${m.list?.length ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 18px;border-collapse:collapse">${m.list.map((l) => `<tr><td style="padding:10px 0;border-top:1px solid #D9D6CA"><strong style="font-weight:600">${escapeHtml(l.title)}</strong><br><span style="color:#5D6358">${escapeHtml(l.detail)}</span></td></tr>`).join('')}</table>` : ''}
${m.button ? `<p style="margin:4px 0 20px"><a href="${m.button.url}" style="display:inline-block;background:#2C6617;color:#ffffff;text-decoration:none;font-weight:600;padding:13px 20px;border-radius:10px">${escapeHtml(m.button.label)}</a></p>` : ''}
${m.after ? paragraphs(m.after) : ''}
</div>
<p style="margin:18px 0 0;font-size:13px;color:#5D6358">Invoice follow-ups you approve.${env().COMPANY_ADDRESS ? `<br>${escapeHtml(env().COMPANY_ADDRESS!)}` : ''}</p>
</div></body></html>`
  return { from: address('Folyu', bare(env().FROM_ADDRESS ?? '')), to: [m.to], cc: [], replyTo: m.replyTo ? [bare(m.replyTo)] : env().SUPPORT_EMAIL ? [bare(env().SUPPORT_EMAIL!)] : [], subject: m.subject, text, html, headers: {} }
}
