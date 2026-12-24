export type LineItem = { description: string | null; amountCents: number }

const LIMIT = 70

/** Stripe writes "1 × Website retainer (at $2,140.00 / month)". A person would say "Website retainer". */
export function cleanDescription(text: string | null): string | null {
  if (!text) return null
  const clean = text
    .replace(/\s+/g, ' ')
    .replace(/^\s*[\d.,]+\s*[×x]\s*/i, '')
    .replace(/\s*\((?:Tier \d+ )?at [^)]*\/[^)]*\)\s*$/i, '')
    .replace(/[\s.,;:–—-]+$/, '')
    .trim()
  if (!clean) return null
  return clean.length > LIMIT ? `${clean.slice(0, LIMIT).replace(/\s+\S*$/, '')}…` : clean
}

/** What the invoice is for, in a few words: its largest line item. */
export function projectOf(items: LineItem[]): string | null {
  const [largest] = items.filter((i) => cleanDescription(i.description)).sort((a, b) => b.amountCents - a.amountCents)
  return largest ? cleanDescription(largest.description) : null
}

/** "#1042" for plain numbers, "FW-1042" as it is. */
export const invoiceLabel = (number: string | null) => (!number ? null : /^\d+$/.test(number) ? `#${number}` : number)
