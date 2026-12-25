import Link from 'next/link'
import type { ReactNode } from 'react'

export type ActionItem = {
  id: string
  at: Date
  workspaceId?: string
  workspaceName?: string
  actor: string
  action: string
  details: Record<string, unknown>
}

export type UsageItem = {
  id: string
  at: Date
  workspaceId?: string
  workspaceName?: string
  name: string
  props: Record<string, unknown>
}

const PLANS: Record<string, string> = { trialing: 'Trial', active: 'Paying', past_due: 'Past due', ended: 'Ended' }
const ACTORS: Record<string, string> = { owner: 'Owner', folyu: 'Folyu', client: 'Client' }
const USAGE: Record<string, string> = {
  signed_up: 'Signed up',
  stripe_connected: 'Connected Stripe',
  setup_done: 'Finished setup',
  first_approval: 'First approval',
  went_live: 'Went live',
  approved: 'Approved a message',
  sent: 'Sent a message',
  edited: 'Edited a message',
  skipped: 'Skipped a message',
  inbox_minutes: 'Spent time in the inbox',
  page_opened: 'Client opened the page',
  page_answer: 'Client answered on the page',
  pay_pressed: 'Client pressed Pay',
  reply: 'Client replied',
  stop: 'Client pressed Stop',
  bounced: 'A message bounced',
  complained: 'A client complained',
  send_failed: 'A send failed',
  aborted: 'A send was aborted',
  paid: 'An invoice was paid',
  promise_kept: 'A promise was kept',
  promise_missed: 'A promise was missed',
  subscribed: 'Subscribed',
  plan_ended: 'Plan ended',
}

export const human = (value: string) => value.replaceAll('_', ' ').replace(/^./, (first) => first.toUpperCase())
export const planLabel = (status: string) => PLANS[status] ?? human(status)
export const actorLabel = (actor: string) => ACTORS[actor] ?? human(actor)
export const modeLabel = (testMode: boolean) => (testMode ? 'Test Mode' : 'Live')
export const usageLabel = (name: string) => USAGE[name] ?? human(name)

export const workspaceName = (workspace: { companyName: string; ownerName: string; ownerEmail: string }) =>
  workspace.companyName.trim() || workspace.ownerName.trim() || workspace.ownerEmail

const detail = (props: Record<string, unknown>) =>
  Object.entries(props)
    .filter(([, value]) => value !== null && value !== undefined && value !== '')
    .map(([key, value]) => `${key.replaceAll('_', ' ')}: ${typeof value === 'string' ? value : JSON.stringify(value)}`)
    .join(' · ')

export function absolute(at: Date) {
  return `${at.toISOString().slice(0, 16).replace('T', ' ')} UTC`
}

export function day(at: Date, today: Date) {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    ...(at.getUTCFullYear() === today.getUTCFullYear() ? {} : { year: 'numeric' }),
    timeZone: 'UTC',
  }).format(at)
}

/** How long ago, in the fewest words that still tell the truth. */
export function ago(at: Date, now: Date) {
  const minutes = Math.max(0, Math.round((now.getTime() - at.getTime()) / 60_000))
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  const days = Math.round(hours / 24)
  if (days < 14) return `${days} d ago`
  return day(at, now)
}

export function Time({ at, now }: { at: Date; now: Date }) {
  return (
    <time dateTime={at.toISOString()} title={absolute(at)}>
      {ago(at, now)}
    </time>
  )
}

export function Stat({ label, value, text }: { label: string; value: ReactNode; text: ReactNode }) {
  return (
    <div className="sheet p-5">
      <dt className="text-small text-muted-foreground">{label}</dt>
      <dd>
        <span className="num mt-1 block text-[1.75rem] font-[540] leading-tight tracking-[-.02em]">{value}</span>
        <span className="mt-2 block text-small text-muted-foreground">{text}</span>
      </dd>
    </div>
  )
}

export function Field({ label, value, text }: { label: string; value: ReactNode; text?: ReactNode }) {
  return (
    <div className="sheet min-w-0 p-4">
      <dt className="text-small text-muted-foreground">{label}</dt>
      <dd className="mt-1 min-w-0">
        <span className="block break-words font-semibold">{value}</span>
        {text && <span className="mt-1 block break-words text-small text-muted-foreground">{text}</span>}
      </dd>
    </div>
  )
}

export function ActionList({ items, at }: { items: ActionItem[]; at: Date }) {
  if (!items.length) return <p className="mt-3 text-muted-foreground">Nothing has been done yet.</p>
  return (
    <ol className="mt-3">
      {items.map((item) => {
        const extra = detail(item.details)
        return (
          <li key={item.id} className="border-t border-border py-3 first:border-t-0">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="font-semibold">{human(item.action)}</span>
              <span className="text-small text-muted-foreground">{actorLabel(item.actor)}</span>
              <span className="ml-auto whitespace-nowrap text-small text-muted-foreground">
                <Time at={item.at} now={at} />
              </span>
            </div>
            {item.workspaceId && item.workspaceName && (
              <p className="mt-0.5 min-w-0 text-small text-muted-foreground">
                in{' '}
                <Link href={`/admin/${item.workspaceId}`} className="link-quiet inline-block max-w-full truncate align-bottom" title={item.workspaceName}>
                  {item.workspaceName}
                </Link>
              </p>
            )}
            {extra && (
              <p className="mt-0.5 truncate text-small text-muted-foreground" title={extra}>
                {extra}
              </p>
            )}
          </li>
        )
      })}
    </ol>
  )
}

export function UsageList({ items, at }: { items: UsageItem[]; at: Date }) {
  if (!items.length) return <p className="mt-3 text-muted-foreground">No usage has been counted yet.</p>
  return (
    <ol className="mt-3">
      {items.map((item) => {
        const extra = detail(item.props)
        return (
          <li key={item.id} className="border-t border-border py-3 first:border-t-0">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="font-semibold">{usageLabel(item.name)}</span>
              <span className="ml-auto whitespace-nowrap text-small text-muted-foreground">
                <Time at={item.at} now={at} />
              </span>
            </div>
            {item.workspaceId && item.workspaceName && (
              <p className="mt-0.5 min-w-0 text-small text-muted-foreground">
                in{' '}
                <Link href={`/admin/${item.workspaceId}`} className="link-quiet inline-block max-w-full truncate align-bottom" title={item.workspaceName}>
                  {item.workspaceName}
                </Link>
              </p>
            )}
            {extra && (
              <p className="mt-0.5 truncate text-small text-muted-foreground" title={extra}>
                {extra}
              </p>
            )}
          </li>
        )
      })}
    </ol>
  )
}
