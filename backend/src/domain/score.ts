import type { Day } from '@folyu/shared/dates'

const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n))

/** FR-03. What is owed, times how unusually late it is for this client. */
export function inboxScore(
  invoice: { amountRemainingCents: number; daysLate: number },
  customer: { usualDaysLate: number | null },
): number {
  return invoice.amountRemainingCents * clamp(invoice.daysLate - (customer.usualDaysLate ?? 0), 1, 30)
}

type Ranked = { id: string; customerId: string; score: number; dueDate: Day | null }

/** Highest score first. Ties go to the older due date, then to the ID, so the same data always gives the same order. */
export function byPressing(a: Ranked, b: Ranked): number {
  return b.score - a.score || (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999') || a.id.localeCompare(b.id)
}

/** Groups by client. A group sits where its most pressing invoice would. */
export function groupByClient<T extends Ranked>(items: T[]): { customerId: string; items: T[] }[] {
  const groups = new Map<string, T[]>()
  for (const item of [...items].sort(byPressing)) {
    const group = groups.get(item.customerId)
    if (group) group.push(item)
    else groups.set(item.customerId, [item])
  }
  return [...groups].map(([customerId, list]) => ({ customerId, items: list }))
}
