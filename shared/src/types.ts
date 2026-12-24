/** The words the rules are written in. PRD §9 and §12. */

export const TONES = ['friendly', 'standard', 'firm', 'final'] as const
export type Tone = (typeof TONES)[number]

export const TIERS = ['vip', 'standard', 'auto'] as const
export type Tier = (typeof TIERS)[number]

export const INVOICE_STATUSES = ['draft', 'open', 'paid', 'void', 'uncollectible'] as const
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number]

export const PAUSE_REASONS = ['promise', 'problem', 'paperwork', 'reply'] as const
export type PauseReason = (typeof PAUSE_REASONS)[number]

export const BLOCK_REASONS = ['bounce', 'complaint', 'client_asked', 'owner'] as const
export type BlockReason = (typeof BLOCK_REASONS)[number]

export const TOUCH_STATUSES = ['draft', 'queued', 'sending', 'sent', 'aborted', 'skipped', 'snoozed'] as const
export type TouchStatus = (typeof TOUCH_STATUSES)[number]

export const EVENT_TYPES = ['promise', 'paperwork', 'problem', 'reply', 'stop'] as const
export type EventType = (typeof EVENT_TYPES)[number]

/** trialing: no card yet. past_due: Stripe is still trying the card. ended: read-only. */
export type PlanStatus = 'trialing' | 'active' | 'past_due' | 'ended'

/** Where a message comes from: its place in the sequence, or a promise that wasn't kept. */
export type MessageKind = 'sequence' | 'after_promise'

export type SequenceStep = { step: number; offsetDays: number; tone: Tone }

export const DEFAULT_SEQUENCE: readonly SequenceStep[] = [
  { step: 0, offsetDays: -3, tone: 'friendly' },
  { step: 1, offsetDays: 3, tone: 'friendly' },
  { step: 2, offsetDays: 10, tone: 'standard' },
  { step: 3, offsetDays: 21, tone: 'firm' },
  { step: 4, offsetDays: 35, tone: 'final' },
]

export const LAST_STEP = 4
/** Overdue messages about one invoice stay at least this many days apart (FR-08). */
export const GAP_DAYS = 7
/** On Standard, nudges go out on their own after this many approvals (§9, check 9). */
export const APPROVALS_NEEDED = 3
/** On Standard, a nudge about anything later than this waits (§9, check 9). */
export const NUDGE_MAX_DAYS_LATE = 14

export const TONE_NAMES: Record<Tone, string> = { friendly: 'Friendly', standard: 'Standard', firm: 'Firm', final: 'Final' }
export const TIER_NAMES: Record<Tier, string> = { vip: 'VIP', standard: 'Standard', auto: 'Auto' }

/** The line printed beside every Dial that can be turned. */
export const TIER_LINES: Record<Tier, string> = {
  vip: 'Every message waits for you.',
  standard: 'First nudges go out on their own once you’ve approved three for this client. Everything else waits for you.',
  auto: 'First nudges and follow-ups go out on their own. Firm, final and large ones still wait for you.',
}

export const toneRank = (tone: Tone) => TONES.indexOf(tone)
export const softer = (a: Tone, b: Tone): Tone => (toneRank(a) <= toneRank(b) ? a : b)
/** Firm and Final always wait for the owner. There is no setting for this. */
export const alwaysWaits = (tone: Tone) => tone === 'firm' || tone === 'final'
