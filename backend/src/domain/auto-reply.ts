/**
 * Out-of-office notes and machine mail must not pause anything (PRD §7, F7).
 * Header names are lower case. The headers come from RFC 3834 and from what Exchange, Gmail and older servers add.
 */
export function isAutomatic(mail: { headers: Record<string, string>; subject: string; from: string }): boolean {
  const h = (name: string) => mail.headers[name]?.trim().toLowerCase()
  const submitted = h('auto-submitted')
  if (submitted && submitted !== 'no') return true
  if (h('x-autoreply') || h('x-autorespond') || h('x-auto-response-suppress')?.includes('all')) return true
  if (['bulk', 'junk', 'auto_reply', 'list'].includes(h('precedence') ?? '')) return true
  if (h('content-type')?.startsWith('multipart/report') || h('return-path') === '<>') return true
  if (/^(mailer-daemon|postmaster|no-?reply|do-?not-?reply)@/i.test(mail.from.match(/<([^>]+)>/)?.[1] ?? mail.from)) return true
  return /^\s*(automatic reply|auto(matic)?[ -]?(reply|response)|out of (the )?office|ooo\b|on (vacation|leave|holiday))/i.test(mail.subject)
}
