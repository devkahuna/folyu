import { describe, expect, it } from 'vitest'
import { bulkProblem, bulkText, evaluateTouch, type EvaluateInput } from '../../backend/src/domain/evaluate-touch'
import { BLOCK_REASONS, PAUSE_REASONS, TIERS, TONES, type Tier, type Tone } from '@folyu/shared/types'

type Overrides = { [K in keyof EvaluateInput]?: Partial<EvaluateInput[K]> }
const LIMIT = 1_000_000
const build = (o: Overrides = {}): EvaluateInput => ({
  invoice: { status: 'open', amountRemainingCents: 680_000, paymentProcessing: false, snoozed: false, pauseReason: null, lateAtConnect: false, hasHistory: true, daysLate: 12, ...o.invoice },
  customer: { muted: false, blocked: null, tier: 'standard', friendlyApprovals: 0, ...o.customer },
  touch: { tone: 'friendly', kind: 'sequence', held: false, ...o.touch },
  workspace: { amountLimitCents: LIMIT, ...o.workspace },
})
const mode = (o: Overrides = {}) => evaluateTouch(build(o)).mode
const codes = (o: Overrides = {}) => evaluateTouch(build(o)).reasons.map((r) => r.code)

/** The table in PRD §9, copied by hand. "3" means: sends after three approvals. */
const TABLE: Record<Tone, Record<Tier, 'waits' | 'sends' | '3'>> = {
  friendly: { vip: 'waits', standard: '3', auto: 'sends' },
  standard: { vip: 'waits', standard: 'waits', auto: 'sends' },
  firm: { vip: 'waits', standard: 'waits', auto: 'waits' },
  final: { vip: 'waits', standard: 'waits', auto: 'waits' },
}

describe('what may send (PRD §9)', () => {
  it('matches the table for every setting, tone, amount, approval count, age and history', () => {
    let checked = 0
    for (const tier of TIERS) for (const tone of TONES)
      for (const amount of [1, LIMIT, LIMIT + 1]) for (const approvals of [0, 2, 3, 9])
        for (const daysLate of [-3, 3, 14, 15, 90]) for (const lateAtConnect of [false, true])
          for (const hasHistory of [false, true]) for (const kind of ['sequence', 'after_promise'] as const)
            for (const held of [false, true]) {
              const rule = TABLE[tone][tier]
              const firstOfOld = lateAtConnect && !hasHistory
              const waitsAnyway = amount > LIMIT || firstOfOld || kind === 'after_promise' || held
              const sends = !waitsAnyway && (rule === 'sends' || (rule === '3' && approvals >= 3 && daysLate <= 14))
              const got = mode({ invoice: { amountRemainingCents: amount, daysLate, lateAtConnect, hasHistory }, customer: { tier, friendlyApprovals: approvals }, touch: { tone, kind, held } })
              expect(got, JSON.stringify({ tier, tone, amount, approvals, daysLate, lateAtConnect, hasHistory, kind, held })).toBe(sends ? 'auto-send' : 'needs-approval')
              checked++
            }
    expect(checked).toBe(3 * 4 * 3 * 4 * 5 * 2 * 2 * 2 * 2)
  })

  it('never sends Firm or Final by itself, whatever else is true', () => {
    for (const tone of ['firm', 'final'] as const) for (const tier of TIERS) for (const approvals of [0, 3, 1000])
      expect(mode({ customer: { tier, friendlyApprovals: approvals }, touch: { tone }, invoice: { amountRemainingCents: 1 }, workspace: { amountLimitCents: Number.MAX_SAFE_INTEGER } })).toBe('needs-approval')
  })

  it('blocks before anything else, on every setting and tone', () => {
    const blockers: [Overrides, string][] = [
      [{ customer: { muted: true } }, 'muted'],
      ...BLOCK_REASONS.map((blocked): [Overrides, string] => [{ customer: { blocked } }, `blocked_${blocked}`]),
      [{ invoice: { snoozed: true } }, 'snoozed'],
      ...PAUSE_REASONS.map((pauseReason): [Overrides, string] => [{ invoice: { pauseReason } }, `paused_${pauseReason}`]),
      [{ invoice: { status: 'paid' } }, 'closed_paid'],
      [{ invoice: { status: 'void' } }, 'closed_void'],
      [{ invoice: { status: 'uncollectible' } }, 'closed_uncollectible'],
      [{ invoice: { amountRemainingCents: 0 } }, 'nothing_left'],
      [{ invoice: { paymentProcessing: true } }, 'payment_processing'],
    ]
    for (const [o, code] of blockers) for (const tier of TIERS) for (const tone of TONES) {
      const all = { ...o, customer: { tier, friendlyApprovals: 9, ...o.customer }, touch: { tone } }
      expect(mode(all)).toBe('blocked')
      expect(codes(all)).toEqual([code])
    }
  })

  it('gives reasons in the order of the checks', () => {
    const { reasons } = evaluateTouch(build({ customer: { muted: true }, invoice: { snoozed: true, status: 'paid', paymentProcessing: true } }))
    expect(reasons.map((r) => r.check)).toEqual([1, 2, 3, 4])
    expect(codes({ customer: { tier: 'vip' }, touch: { tone: 'final', kind: 'after_promise' }, invoice: { amountRemainingCents: LIMIT + 1 } })).toEqual(['firm_or_final', 'vip', 'over_limit', 'missed_promise'])
  })

  it('counts down to automatic nudges in words', () => {
    const text = (friendlyApprovals: number) => evaluateTouch(build({ customer: { friendlyApprovals } })).reasons[0]!.text
    expect(text(0)).toMatch(/3 more nudges/)
    expect(text(2)).toMatch(/one more nudge/)
  })

  it('lets bulk approval cover friendly nudges to Standard and Auto clients under the limit, and says why not', () => {
    expect(bulkProblem(build())).toBeNull()
    expect(bulkProblem(build({ customer: { tier: 'auto' } }))).toBeNull()
    expect(bulkProblem(build({ customer: { tier: 'vip' } }))).toBe('VIP client')
    expect(bulkProblem(build({ touch: { tone: 'standard' } }))).toBe('not a friendly nudge')
    expect(bulkProblem(build({ invoice: { amountRemainingCents: LIMIT + 1 } }))).toBe('over your amount limit')
    expect(bulkText(3, [{ reason: 'VIP client', count: 2 }, { reason: 'not a friendly nudge', count: 1 }])).toBe('3 approved. The rest stay with you: 2 are for VIP clients, 1 isn’t a friendly nudge.')
    expect(bulkText(2, [])).toBe('2 approved.')
  })
})
