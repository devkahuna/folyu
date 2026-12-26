import { z } from 'zod'
import { ordinal } from '@folyu/shared/dates'
import { LINK, type Draft, type DraftInput } from '../domain/draft'
import { checkDraft } from '../domain/draft-check'
import { writeTemplate } from '../domain/templates'
import type { Tone } from '@folyu/shared/types'
import { env } from '../lib/env'
import { log } from '../lib/log'

/**
 * Writes drafts. Any provider that speaks the common chat-completions format works.
 * The main provider is tried first; if its request fails or its draft breaks a rule, the configured fallback is
 * tried; without a usable draft a written template takes its place.
 */
export type Written = { draft: Draft; source: 'model' | 'template'; provider?: 'primary' | 'fallback' }

const TIMEOUT = 10_000
const answer = z.object({ subject: z.string(), body: z.string() })

const TONE_GUIDE: Record<Tone, string> = {
  friendly: 'Friendly. Assume they forgot or something is in the way. Offer to help. Two or three short sentences.',
  standard: 'Direct and polite. Say what is open and how many days late it is. Ask which day to expect it.',
  firm: 'Firm and calm. Say it is still unpaid. Ask for payment by the pay-by date. Offer to sort out whatever is holding it up.',
  final: 'Final and calm. Say this is the last reminder. Ask for payment by the pay-by date. Leave a way to talk.',
}

const RULES = `You write short emails for the owner of a small company to a client who owes them money. You write as the owner, in the first person.
Rules, without exception:
- Use only the facts given. Copy the amount, the invoice number, every date and the number of days exactly as they are written. Do not add, reword or work out any other date, deadline, amount or count.
- Never mention legal action, courts, lawyers, credit reports, debt collectors, selling the debt, or cutting off a service. No guilt, no shame, no sarcasm.
- Never mention a fee, interest, a discount or a payment plan, unless a late-fee policy is given.
- Put ${LINK} on a line of its own once, after the request and before the sign-off. It becomes the link where the client can pay, pick a date or report a problem. Do not describe it.
- The body is plain text. No markup, no links, no placeholders, no emoji, no exclamation marks. US spelling.
- Start with a greeting line. End with the sign-off name on its own line.
- Say what the work was, in the client's words, so it reads like someone who did the work wrote it.
- Reply with one JSON object only, with exactly two string fields: "subject" and "body". The body follows these rules. Do not use markdown or add any other text.`

function brief(i: DraftInput): string {
  const lines = [
    `From: ${i.signoff}, ${i.company}`,
    i.contact ? `To: ${i.contact} at ${i.client}. Greet them as ${i.contact}.` : `To: ${i.client}. We don't know a person there, so greet the team: "Hi ${i.client} team,"`,
    `Invoice number: ${i.invoice}`,
    i.project && `For: ${i.project}`,
    `Still to pay: ${i.facts.amount}`,
    i.paidSoFar && `Already paid: ${i.paidSoFar}. Thank them for it.`,
    `Due date: ${i.dueDate}`,
    i.facts.daysLate > 0 ? `Days late: ${i.facts.daysLate}` : 'It is not due yet. This is a friendly heads-up. Ask if they need anything from us to get it paid.',
    i.usualPayDay && `This client usually pays around the ${ordinal(i.usualPayDay)}. You may mention it once.`,
    i.promised && `They said they would pay by ${i.promised}, and it has not arrived. Mention that, without blame.`,
    i.history.length ? `Messages already sent about it: ${i.history.map((h) => `${h.on} (${h.tone})`).join(', ')}` : 'This is the first message about it.',
    i.facts.payBy && `Pay-by date to ask for: ${i.facts.payBy}`,
    i.tone === 'final' && (i.canPauseWork ? 'You may say that work will pause until it is paid.' : 'Do not say that work will pause.'),
    i.lateFeePolicy && `Late-fee policy, which you may mention: ${i.lateFeePolicy}`,
    `Tone: ${TONE_GUIDE[i.tone]}`,
  ]
  const voice = i.examples.slice(0, 5).map((e, n) => `Example ${n + 1} of how the owner writes. Copy the voice, not the facts:\n"""\n${e.slice(0, 1500)}\n"""`)
  const edits = i.edits.slice(-5).map((e) => `The owner changed this:\n"""\n${e.before.slice(0, 900)}\n"""\nto this:\n"""\n${e.after.slice(0, 900)}\n"""\nLearn from it.`)
  return [lines.filter(Boolean).join('\n'), ...voice, ...edits].join('\n\n')
}

/** 401 is a wrong key, 404 a wrong model or address, 400 mostly a model that can't answer in a set shape. */
class Refused extends Error {}

type Provider = { role: 'primary' | 'fallback'; name: string; apiKey: string; baseUrl: string; model: string }

function providers(): Provider[] {
  const e = env()
  const primary: Provider | null = e.LLM_API_KEY && e.LLM_BASE_URL && e.LLM_MODEL ? { role: 'primary', name: e.LLM_PROVIDER_NAME ?? 'Primary model', apiKey: e.LLM_API_KEY, baseUrl: e.LLM_BASE_URL, model: e.LLM_MODEL } : null
  const fallback: Provider | null =
    primary && e.LLM_FALLBACK_API_KEY && e.LLM_FALLBACK_BASE_URL && e.LLM_FALLBACK_MODEL
      ? { role: 'fallback', name: e.LLM_FALLBACK_PROVIDER_NAME ?? 'Fallback model', apiKey: e.LLM_FALLBACK_API_KEY, baseUrl: e.LLM_FALLBACK_BASE_URL, model: e.LLM_FALLBACK_MODEL }
      : null
  return [primary, fallback].filter(Boolean) as Provider[]
}

async function ask(provider: Provider, input: DraftInput): Promise<Draft> {
  const response = await fetch(`${provider.baseUrl.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${provider.apiKey}` },
    signal: AbortSignal.timeout(TIMEOUT),
    body: JSON.stringify({
      model: provider.model,
      messages: [{ role: 'system', content: RULES }, { role: 'user', content: brief(input) }],
      // DeepSeek's chat-completions API accepts JSON mode but not a JSON schema. Keep the shape in the prompt and
      // validate every answer here with zod and checkDraft, so the same request works for every provider.
      response_format: { type: 'json_object' },
    }),
  })
  if (!response.ok) throw new Refused(`The model answered ${response.status}`)
  const data = (await response.json()) as { choices?: { message?: { content?: string } }[] }
  const text = data.choices?.[0]?.message?.content ?? ''
  const { subject, body } = answer.parse(JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, '')))
  return { subject: subject.trim(), body: body.trim().replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n') }
}

export async function generateDraft(input: DraftInput, options: { only?: 'primary' | 'fallback' } = {}): Promise<Written> {
  for (const provider of providers().filter((candidate) => !options.only || candidate.role === options.only)) {
    try {
      const draft = await ask(provider, input)
      const wrong = checkDraft(draft, input)
      if (!wrong.length) return { draft, source: 'model', provider: provider.role }
      log.warn('draft.rejected', { provider: provider.name, reasons: wrong, tone: input.tone, step: input.step })
    } catch (error) {
      // Other errors can quote what the model wrote, so only their name is kept
      log.warn('draft.failed', { provider: provider.name, reason: error instanceof Refused ? error.message : error instanceof Error ? error.name : 'unknown' })
    }
  }
  return { draft: writeTemplate(input), source: 'template' }
}
