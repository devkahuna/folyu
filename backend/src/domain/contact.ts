const TITLES = /^(mr|mrs|ms|mx|miss|dr|prof)\.?\s+/i
const COMPANY = /\b(inc|llc|ltd|limited|corp|co|company|gmbh|group|studio|studios|agency|partners|labs?|foundation|holdings|collective|media|design|digital|consulting|services|solutions|ventures|capital|clinic|school|university|church|hotel|restaurant|cafe|shop|store)\b\.?|[&@\d]/i

/** "Dana" from "Dana Reyes" or "Dr. Dana Reyes". */
export function firstName(name: string | null | undefined): string | null {
  const first = name?.trim().replace(TITLES, '').split(/\s+/)[0]?.replace(/,$/, '')
  return first ? first : null
}

/**
 * Stripe has one name field that holds a company or a person. It's a person only when the email address agrees:
 * "Dana Reyes" with dana@ or d.reyes@. Otherwise we greet the team and ask the owner who to write to.
 */
export function personIn(customer: { name: string | null; individualName: string | null; email: string | null }): string | null {
  if (customer.individualName?.trim()) return customer.individualName.trim()
  const name = customer.name?.trim().replace(TITLES, '')
  if (!name || COMPANY.test(name)) return null
  const words = name.toLowerCase().split(/\s+/)
  if (words.length < 2 || words.length > 4) return null
  const local = customer.email?.split('@')[0]?.toLowerCase().replace(/[^a-z]/g, '') ?? ''
  const [first, last] = [words[0]!, words.at(-1)!]
  const agrees = local.length > 1 && (local === first || local === last || local.startsWith(first + last) || local === `${first[0]}${last}` || local === `${first}${last[0]}`)
  return agrees ? name : null
}
