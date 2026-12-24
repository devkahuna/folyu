/** Money is integer minor units (cents) plus a currency code. Never a float. */

const digitsOf = (currency: string) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2

/** "$6,800.00" for rows and headers. */
export function money(cents: number, currency: string): string {
  const digits = digitsOf(currency)
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cents / 10 ** digits)
}

/** "$6,800" in a sentence, "$6,800.50" when there are cents. */
export function moneyShort(cents: number, currency: string): string {
  const digits = digitsOf(currency)
  const whole = cents % 10 ** digits === 0
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: whole ? 0 : digits,
    maximumFractionDigits: digits,
  }).format(cents / 10 ** digits)
}

/** A plain decimal for spreadsheets: "6800.00". Built from the integer, so no rounding can creep in. */
export function decimal(cents: number, currency: string): string {
  const digits = digitsOf(currency)
  const sign = cents < 0 ? '-' : ''
  const s = String(Math.abs(cents)).padStart(digits + 1, '0')
  return digits === 0 ? sign + s : `${sign}${s.slice(0, -digits)}.${s.slice(-digits)}`
}

/** Splits a whole into parts in proportion, so the parts always add up to the whole. */
export function share(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0)
  if (sum === 0) return weights.map(() => 0)
  const parts = weights.map((w) => Math.floor((total * w) / sum))
  let left = total - parts.reduce((a, b) => a + b, 0)
  for (let i = 0; left > 0; i = (i + 1) % parts.length, left--) parts[i]! += 1
  return parts
}
