import { describe, expect, it } from 'vitest'
import { autoSuggestion, clientFigures, likelyPayDay, median, usuallyPays, usualPayDay } from '../../backend/src/domain/client-figures'
import { nextDayOfMonth, ordinal } from '@folyu/shared/dates'
import { decimal, money, moneyShort, share } from '@folyu/shared/money'
import { byPressing, groupByClient, inboxScore } from '../../backend/src/domain/score'

describe('how a client usually pays', () => {
  it('works through an example by hand', () => {
    // Due → paid: 5 late, on time, 2 late, 11 late. Sorted: -1, 2, 5, 11. The middle is 3.5, rounded to 4.
    const paid = [['2026-03-15', '2026-03-20'], ['2026-04-20', '2026-04-19'], ['2026-05-19', '2026-05-21'], ['2026-06-08', '2026-06-19']] as const
    const f = clientFigures(paid.map(([dueDate, paidOn]) => ({ dueDate, paidOn, overdueMessages: 0, beforeFolyu: true })), 3)
    expect(f).toEqual({ usualDaysLate: 4, usualPayDay: 20, paidCount: 4, goodPayments: 2, goodOnTime: 1, goodAfterNudge: 0 })
    expect(usuallyPays(f, ordinal)).toBe('Usually pays around the 20th')
  })
  it('counts a payment after the first nudge as good, and one after two messages as not', () => {
    const p = (overdueMessages: number) => ({ dueDate: '2027-01-01', paidOn: '2027-01-06', overdueMessages, beforeFolyu: false })
    expect(clientFigures([p(1), p(2), p(0)], 3)).toMatchObject({ goodPayments: 1, goodAfterNudge: 1 })
  })
  it('names a day only when payments cluster, month-end included', () => {
    expect(usualPayDay([20, 21])).toBeNull()
    expect(usualPayDay([18, 20, 22])).toBe(20)
    expect(usualPayDay([3, 12, 25])).toBeNull()
    expect(usualPayDay([30, 31, 1])).toBe(31)
    expect(usualPayDay([20, 20, 21, 19, 5])).toBe(20)
  })
  it('says nothing with fewer than three payments', () => {
    expect(usuallyPays({ paidCount: 2, usualPayDay: 20, usualDaysLate: 3 }, ordinal)).toBeNull()
    expect(usuallyPays({ paidCount: 3, usualPayDay: null, usualDaysLate: 10 }, ordinal)).toBe('Usually pays 10 days late')
    expect(usuallyPays({ paidCount: 3, usualPayDay: null, usualDaysLate: -2 }, ordinal)).toBe('Usually pays on time')
  })
  it('suggests Auto only when it’s true, and says why truthfully', () => {
    const c = { name: 'Acme', tier: 'standard' as const, goodPayments: 4, goodOnTime: 0, goodAfterNudge: 4 }
    expect(autoSuggestion(c)).toBe('Acme has paid after the first nudge four times. Move them to Auto?')
    expect(autoSuggestion({ ...c, goodOnTime: 4, goodAfterNudge: 0 })).toBe('Acme has paid on time four times. Move them to Auto?')
    expect(autoSuggestion({ ...c, goodPayments: 3 })).toBeNull()
    expect(autoSuggestion({ ...c, tier: 'vip' })).toBeNull()
    expect(autoSuggestion({ ...c, tier: 'auto' })).toBeNull()
  })
  it('guesses when an open invoice comes in, from the habit first and then from their pay day', () => {
    const acme = { paidCount: 4, usualDaysLate: 6, usualPayDay: 22 }
    expect(likelyPayDay('2026-12-11', acme, '2026-12-12')).toBe('2026-12-17')
    expect(likelyPayDay('2026-12-11', acme, '2026-12-23')).toBe('2027-01-22') // Later than usual: the next 22nd
    expect(likelyPayDay('2026-12-11', acme, '2027-01-17')).toBe('2027-01-22')
    expect(likelyPayDay('2026-12-11', acme, '2027-01-18')).toBeNull() // A month past the habit is no habit
    expect(likelyPayDay('2026-12-11', { ...acme, usualPayDay: null }, '2026-12-23')).toBeNull()
    expect(likelyPayDay('2026-12-11', { ...acme, paidCount: 2 }, '2026-12-12')).toBeNull()
    expect(likelyPayDay(null, acme, '2026-12-12')).toBeNull()
  })
  it('knows that months end on different days', () => {
    expect(nextDayOfMonth(22, '2027-01-22')).toBe('2027-01-22')
    expect(nextDayOfMonth(5, '2026-12-23')).toBe('2027-01-05')
    expect(nextDayOfMonth(31, '2027-02-01')).toBe('2027-02-28')
    expect(nextDayOfMonth(30, '2027-01-31')).toBe('2027-02-28')
  })
  it('finds a middle', () => expect([median([]), median([3]), median([1, 9, 4])]).toEqual([null, 3, 4]))
})

describe('inbox order (FR-03)', () => {
  const c = (usualDaysLate: number | null) => ({ usualDaysLate })
  it('is what is owed times how unusually late it is, from 1 to 30', () => {
    expect(inboxScore({ amountRemainingCents: 100, daysLate: 12 }, c(2))).toBe(1000)
    expect(inboxScore({ amountRemainingCents: 100, daysLate: 12 }, c(20))).toBe(100)
    expect(inboxScore({ amountRemainingCents: 100, daysLate: 90 }, c(null))).toBe(3000)
  })
  it('changes when a client’s usual lateness changes', () => {
    const a = { amountRemainingCents: 500_000, daysLate: 12 }, b = { amountRemainingCents: 400_000, daysLate: 12 }
    expect(inboxScore(a, c(0))).toBeGreaterThan(inboxScore(b, c(0)))
    expect(inboxScore(a, c(10))).toBeLessThan(inboxScore(b, c(0)))
  })
  it('always gives the same order: ties go to the older due date, then the ID', () => {
    const i = (id: string, score: number, dueDate: string, customerId = 'x') => ({ id, customerId, score, dueDate })
    const list = [i('b', 5, '2027-01-02'), i('a', 5, '2027-01-02'), i('c', 5, '2027-01-01'), i('d', 9, '2027-01-05')]
    expect([...list].sort(byPressing).map((x) => x.id)).toEqual(['d', 'c', 'a', 'b'])
    expect([...list].reverse().sort(byPressing).map((x) => x.id)).toEqual(['d', 'c', 'a', 'b'])
    expect(groupByClient([i('1', 5, '2027-01-01', 'A'), i('2', 9, '2027-01-01', 'B'), i('3', 8, '2027-01-01', 'A')]).map((g) => [g.customerId, g.items.map((x) => x.id)])).toEqual([['B', ['2']], ['A', ['3', '1']]])
  })
})

describe('money', () => {
  it('is written from whole cents', () => {
    expect([money(680000, 'usd'), moneyShort(680000, 'usd'), moneyShort(680050, 'usd'), decimal(680005, 'usd'), decimal(7, 'usd'), decimal(500, 'jpy')]).toEqual(['$6,800.00', '$6,800', '$6,800.50', '6800.05', '0.07', '500'])
  })
  it('shares without losing a cent', () => {
    expect(share(100, [1, 1, 1])).toEqual([34, 33, 33])
    expect(share(1001, [2, 1]).reduce((a, b) => a + b)).toBe(1001)
  })
})
