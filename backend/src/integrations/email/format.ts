export const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

/** Blank lines make paragraphs, single line breaks stay. */
export const paragraphs = (text: string) =>
  text
    .split(/\n{2,}/)
    .filter((p) => p.trim())
    .map((p) => `<p style="margin:0 0 16px">${escapeHtml(p.trim()).replace(/\n/g, '<br>')}</p>`)
    .join('\n')

/** "mail@x.com" out of "Folyu <mail@x.com>" */
export const bare = (value: string) => (value.match(/<([^>]+)>/)?.[1] ?? value).trim().toLowerCase()

/** A readable plain-text version of an HTML-only reply. Outbox Stack leaves `text` empty when only HTML came. */
export const toPlainText = (html: string) =>
  html
    .replace(/<(style|script)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>|<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .trim()

/** A name can't smuggle in a second address or a header. */
export const address = (name: string, email: string) => `"${name.replace(/[\r\n"\\<>]/g, ' ').replace(/\s+/g, ' ').trim()}" <${email}>`

export const isEmail = (value: string) => /^[^\s@<>"',;:]+@[^\s@<>"',;:]+\.[^\s@<>"',;:.]{2,}$/.test(value) && value.length <= 254
