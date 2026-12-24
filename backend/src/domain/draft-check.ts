import { LINK, type Draft, type DraftInput } from './draft'
import { ordinal } from '@folyu/shared/dates'

/** Things a message must never do (PRD §10 and the conduct rule in §17). */
const THREATS: { what: string; pattern: RegExp }[] = [
  { what: 'legal action', pattern: /\b(legal (action|proceedings?|steps|remed\w+|counsel|team|department|recourse|options?)|law(yers?|suits?| firm)|attorneys?|solicitors?|litigat\w*|sue|suing|sued|(in|to) court|small claims|court (order|case|date|action)|subpoena|liens?)\b/i },
  { what: 'credit reporting', pattern: /\bcredit (bureaus?|agenc\w+|report\w*|rating|score|history|file)\b/i },
  { what: 'debt collection', pattern: /\b(debt (collect\w*|buyers?|agency|agencies|recovery|purchasers?)|collections? (agency|agencies|agents?|firm|company|process)|(send|sent|sending|hand|handed|handing|pass|passed|passing|refer\w*|turn\w*|goes?|going|transfer\w*|escalat\w*)\b.{0,30}\b(to|into) collections?|(sell|sold|selling) (this|the|your) (debt|invoice|account))\b/i },
  { what: 'cutting off service', pattern: /\b(cut(ting)? (you |your )?(off|access)|(suspend|disconnect|terminat|revok|disabl|deactivat)\w*\b.{0,30}\b(service|access|account|site|website|hosting)|shut(ting)? (off|down))\b/i },
  { what: 'shaming', pattern: /\b(asham\w+|shame\w*|disappoint\w*|embarrass\w*|unacceptable|unprofessional|irresponsib\w+|disrespect\w*|appalling|ridiculous|dishonest\w*|how dare|taking advantage)\b/i },
]

/** Names can look like threats: a contact called Sue, a client called Harper Law Firm. They don't count. */
const without = (text: string, names: (string | null)[]) =>
  names.filter((n): n is string => !!n && n.length > 1).sort((a, b) => b.length - a.length).reduce((t, n) => t.replaceAll(n, '·'), text)

/** Threats in a text, in words the owner will recognize. Used on drafts and on the owner's own edits. */
export const findThreats = (text: string, names: (string | null)[] = []): string[] => {
  const plain = without(text, names)
  return THREATS.filter((t) => t.pattern.test(plain)).map((t) => t.what)
}

const FEES = /\b(late fees?|interest|penalt\w+|surcharges?|admin(istration)? fees?|fees? of)\b/i
const OFFERS = /\b(discounts?|\d+\s?% off|waive\w*|write off|settle for|part(ial)? payments?|installments?|payment plan)\b/i
const PAUSING = /\b(paus\w+|halt\w*|stop\w*|suspend\w*|hold\w*|down tools)\b.{0,24}\b(work|project|deliver\w+|sprint)\b|\bwork\b.{0,20}\bon hold\b/i
const RELATIVE = /\b(within|in) (the next )?(\d+|one|two|three|four|five|six|seven|ten|fourteen|a few|a couple of) ?(business |working )?(hours?|days?|weeks?)\b|\b(by|before) (today|tomorrow|tonight|noon|eod|cob|close of business|(the )?end of|next week|the weekend)\b|\bimmediately\b|\basap\b|\bright away\b/i
const IN_WORDS = /\b(an?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|several|(a )?few|(a )?couple of) (days?|weeks?|months?)\b|\b\d+ (weeks?|months?)\b/i
const WEEKDAY = /\b(mon|tues|wednes|thurs|fri|satur|sun)day\b/gi
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
const NAMED_DATE = /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.? (\d{1,2})(?:st|nd|rd|th)?\b/gi
const NUMERIC_DATE = /\b\d{1,2}[/.]\d{1,2}(?:[/.]\d{2,4})?\b|\b\d{4}-\d{2}-\d{2}\b/g
const AMOUNT = /(?:[$€£¥]|\b(?:US|CA|A|NZ)\$)\s?\d[\d,]*(?:\.\d+)?/g

const dateKey = (month: string, day: string) => `${MONTHS.findIndex((m) => m.startsWith(month.toLowerCase().slice(0, 3)))}-${Number(day)}`
const datesIn = (text: string) => [...text.matchAll(NAMED_DATE)].map((m) => dateKey(m[1]!, m[2]!))

/**
 * Reads a draft before anyone else does. Returns what's wrong with it, or an empty list.
 * A draft with anything in this list is thrown away and a written template takes its place.
 */
export function checkDraft(draft: Draft, input: DraftInput): string[] {
  const wrong: string[] = []
  const { subject, body } = draft
  const names = [input.company, input.client, input.contact, input.signoff, input.project]
  const whole = `${subject}\n${body.replaceAll(LINK, '')}`
  const text = without(whole, names)

  if (!subject.trim() || subject.length > 140 || /[\r\n]/.test(subject)) wrong.push('subject is missing or too long')
  if (body.length < 40 || body.length > 1800) wrong.push('message is too short or too long')
  if (body.split(LINK).length !== 2) wrong.push('page link is missing or repeated')
  if (/https?:|www\.|\{\{|\[[^\]]*\]|<[a-z/]/i.test(text)) wrong.push('contains a link, a blank or markup')
  if (/\b(folyu|as an ai|language model)\b/i.test(text)) wrong.push('mentions how it was written')

  // Facts: they must be there, and they must be the ones we passed in
  if (!body.includes(input.facts.amount)) wrong.push('amount is missing')
  if (!whole.includes(input.invoice.replace(/^#/, ''))) wrong.push('invoice number is missing')
  const amounts = new Set([input.facts.amount, input.paidSoFar].filter(Boolean))
  if ([...text.matchAll(AMOUNT)].some((m) => !amounts.has(m[0]!.replace(/[.,]$/, '')))) wrong.push('invented amount')
  const days = Math.abs(input.facts.daysLate)
  if ([...text.matchAll(/(?<![\d.,])(\d+) days?\b/gi)].some((m) => Number(m[1]) !== days)) wrong.push('invented number of days')

  const allowedText = [input.dueDate, input.facts.payBy, input.promised, ...input.history.map((h) => h.on)].filter(Boolean).join('\n')
  const allowed = new Set(datesIn(allowedText))
  if (datesIn(text).some((d) => !allowed.has(d))) wrong.push('invented date')
  if ([...text.matchAll(NUMERIC_DATE)].some((m) => !allowedText.includes(m[0]) && !input.invoice.includes(m[0]))) wrong.push('invented date')
  if ([...text.matchAll(WEEKDAY)].some((m) => !allowedText.toLowerCase().includes(m[0].toLowerCase()))) wrong.push('invented day')
  const ordinals = [...text.matchAll(/\bthe (\d{1,2}(?:st|nd|rd|th))\b/gi)].map((m) => m[1]!)
  if (ordinals.some((o) => !input.usualPayDay || o.toLowerCase() !== ordinal(input.usualPayDay))) wrong.push('invented day of the month')
  if (RELATIVE.test(text)) wrong.push('invented deadline')
  if (IN_WORDS.test(text)) wrong.push('counts time in words, which would go stale')
  if ((input.tone === 'firm' || input.tone === 'final') && input.facts.payBy && !body.includes(input.facts.payBy)) wrong.push('pay-by date is missing')

  // Conduct
  for (const threat of findThreats(text)) wrong.push(`threat: ${threat}`)
  if (FEES.test(text) && !input.lateFeePolicy) wrong.push('mentions a fee')
  if (OFFERS.test(text)) wrong.push('makes an offer')
  if (PAUSING.test(text) && !(input.canPauseWork && input.tone === 'final')) wrong.push('says work will pause')

  // The right person, or the team when Stripe only knows a company
  const greeting = body.split('\n')[0] ?? ''
  if (input.contact ? !greeting.includes(input.contact) : !/\b(team|there|all|everyone)\b/i.test(greeting)) wrong.push('greets the wrong person')
  return [...new Set(wrong)]
}
