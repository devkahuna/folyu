import {
  alwaysWaits,
  APPROVALS_NEEDED,
  NUDGE_MAX_DAYS_LATE,
  type BlockReason,
  type InvoiceStatus,
  type MessageKind,
  type PauseReason,
  type Tier,
  type Tone,
} from '@folyu/shared/types'

export type Mode = 'blocked' | 'needs-approval' | 'auto-send'
/** `check` is the number of the rule in PRD §9. `text` is written for the owner. */
export type Reason = { check: number; code: string; text: string }
export type Verdict = { mode: Mode; reasons: Reason[] }

export type EvaluateInput = {
  invoice: {
    status: InvoiceStatus
    amountRemainingCents: number
    paymentProcessing: boolean
    snoozed: boolean
    pauseReason: PauseReason | null
    lateAtConnect: boolean
    /** Has a message about this invoice gone out before? One the owner skipped doesn't count. */
    hasHistory: boolean
    daysLate: number
  }
  customer: { muted: boolean; blocked: BlockReason | null; tier: Tier; friendlyApprovals: number }
  touch: {
    tone: Tone
    kind: MessageKind
    /** The owner edited it or took it back, so it's theirs now. */
    held: boolean
  }
  workspace: { amountLimitCents: number }
}

const BLOCKED: Record<BlockReason, string> = {
  bounce: 'Email to this address bounced.',
  complaint: 'This address reported a message as spam.',
  client_asked: 'This address asked us to stop.',
  owner: 'You stopped messages to this address.',
}
const PAUSED: Record<PauseReason, string> = {
  promise: 'The client picked a date to pay.',
  problem: 'The client reported a problem.',
  paperwork: 'The client asked for paperwork.',
  reply: 'The client replied.',
}

/** Checks 1 to 4. They run when a draft is made and again right before it goes, whoever approved it. */
export function blockers({ invoice, customer }: Pick<EvaluateInput, 'invoice' | 'customer'>): Reason[] {
  const reasons: Reason[] = []
  // 1. Muted, bounced or asked to stop
  if (customer.muted) reasons.push({ check: 1, code: 'muted', text: 'This client is muted.' })
  if (customer.blocked) reasons.push({ check: 1, code: `blocked_${customer.blocked}`, text: BLOCKED[customer.blocked] })
  // 2. Snoozed or paused
  if (invoice.snoozed) reasons.push({ check: 2, code: 'snoozed', text: 'You snoozed this invoice.' })
  if (invoice.pauseReason) reasons.push({ check: 2, code: `paused_${invoice.pauseReason}`, text: PAUSED[invoice.pauseReason] })
  // 3. Closed in Stripe, or nothing left to pay
  if (invoice.status !== 'open') reasons.push({ check: 3, code: `closed_${invoice.status}`, text: `Stripe says this invoice is ${invoice.status}.` })
  else if (invoice.amountRemainingCents <= 0) reasons.push({ check: 3, code: 'nothing_left', text: 'Nothing is left to pay.' })
  // 4. Money on its way
  if (invoice.paymentProcessing) reasons.push({ check: 4, code: 'payment_processing', text: 'A payment is on its way.' })
  return reasons
}

/**
 * PRD §9, all eleven checks in their order. The only place that decides whether a message may go out,
 * has to wait for the owner, or can go on its own.
 */
export function evaluateTouch(input: EvaluateInput): Verdict {
  const { invoice, customer, touch, workspace } = input

  const stops = blockers(input)
  if (stops.length) return { mode: 'blocked', reasons: stops }

  const waits: Reason[] = []
  // 5. Firm and Final always wait. Fixed here, with no setting to change it.
  if (alwaysWaits(touch.tone)) waits.push({ check: 5, code: 'firm_or_final', text: 'Firm and final messages always wait for you.' })
  // 6. VIP
  if (customer.tier === 'vip') waits.push({ check: 6, code: 'vip', text: 'Every message to a VIP client waits for you.' })
  // 7. Large
  if (invoice.amountRemainingCents > workspace.amountLimitCents) waits.push({ check: 7, code: 'over_limit', text: 'It’s over your amount limit.' })
  // 8. First contact about something old, first contact after a missed promise, or already in the owner's hands
  if (invoice.lateAtConnect && !invoice.hasHistory) waits.push({ check: 8, code: 'late_on_day_one', text: 'It was already late when you started, so the first message waits for you.' })
  if (touch.kind === 'after_promise') waits.push({ check: 8, code: 'missed_promise', text: 'They missed the date they promised.' })
  if (touch.held) waits.push({ check: 8, code: 'held', text: 'You changed this one, so it waits for you.' })
  if (waits.length) return { mode: 'needs-approval', reasons: waits }

  // 9. Friendly
  if (touch.tone === 'friendly') {
    if (customer.tier === 'auto') return { mode: 'auto-send', reasons: [{ check: 9, code: 'auto_friendly', text: 'Nudges go out on their own for this client.' }] }
    if (customer.friendlyApprovals < APPROVALS_NEEDED) {
      const left = APPROVALS_NEEDED - customer.friendlyApprovals
      return { mode: 'needs-approval', reasons: [{ check: 9, code: 'approvals_missing', text: `Approve ${left === 1 ? 'one more nudge' : `${left} more nudges`} to this client and they’ll go out on their own.` }] }
    }
    if (invoice.daysLate > NUDGE_MAX_DAYS_LATE) return { mode: 'needs-approval', reasons: [{ check: 9, code: 'too_late_for_nudge', text: `It’s more than ${NUDGE_MAX_DAYS_LATE} days late, so it waits for you.` }] }
    return { mode: 'auto-send', reasons: [{ check: 9, code: 'standard_friendly', text: 'You’ve approved three nudges to this client, so this one goes on its own.' }] }
  }
  // 10. Standard tone, client on Auto
  if (touch.tone === 'standard' && customer.tier === 'auto') return { mode: 'auto-send', reasons: [{ check: 10, code: 'auto_follow_up', text: 'Follow-ups go out on their own for this client.' }] }
  // 11. Anything else
  return { mode: 'needs-approval', reasons: [{ check: 11, code: 'waits', text: 'Follow-ups wait for you unless the client is on Auto.' }] }
}

/** Who can be in "Approve all friendly nudges", and why the others can't (PRD §7, F2). */
export function bulkProblem(input: Pick<EvaluateInput, 'customer' | 'touch' | 'workspace' | 'invoice'>): string | null {
  if (input.touch.tone !== 'friendly') return 'not a friendly nudge'
  if (input.customer.tier === 'vip') return 'VIP client'
  if (input.invoice.amountRemainingCents > input.workspace.amountLimitCents) return 'over your amount limit'
  return null
}

const LEFT: Record<string, [one: string, many: string]> = {
  'not a friendly nudge': ['isn’t a friendly nudge', 'aren’t friendly nudges'],
  'VIP client': ['is for a VIP client', 'are for VIP clients'],
  'over your amount limit': ['is over your amount limit', 'are over your amount limit'],
  'no email address': ['has no email address', 'have no email address'],
}
/** "3 approved. The rest stay with you: 2 are for VIP clients, 1 isn't a friendly nudge." */
export function bulkText(approved: number, left: { reason: string; count: number }[]): string {
  const rest = left.map(({ reason, count }) => `${count} ${(LEFT[reason] ?? ['can’t go out right now', 'can’t go out right now'])[count === 1 ? 0 : 1]}`)
  return `${approved} approved.${rest.length ? ` The rest stay with you: ${rest.join(', ')}.` : ''}`
}
