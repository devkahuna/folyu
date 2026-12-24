const esc = (text: string) => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

/** Who we are, for the footer. What isn't set yet is left out and not shown as a gap. */
export function who({ SUPPORT_EMAIL: email, COMPANY_LEGAL_NAME: company, COMPANY_ADDRESS: address }: Record<string, string | undefined>) {
  return {
    company: esc(company || 'Folyu'),
    contact: email ? `<div><h2>Contact</h2><a href="mailto:${esc(email)}">${esc(email)}</a></div>` : '',
    address: address ? `<address>${address.split(/\s*[\n|]\s*/).filter(Boolean).map(esc).join(', ')}</address>` : '',
  }
}
