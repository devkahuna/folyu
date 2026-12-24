/**
 * The measures in PRD §16, and when to act on them: npm run metrics
 * Counts and shares over all workspaces. It names no client and changes nothing.
 */
import { openClient } from '../src/db/connect'
import { plural } from '@folyu/shared/dates'
import { loadEnv } from './load-env'

export type Measures = Record<string, number | null>

export async function readMeasures(url: string): Promise<Measures> {
  const sql = openClient(url, { max: 1 })
  try {
    const [r] = await sql<Measures[]>`
      with live as (select id from app.workspace where went_live_at is not null),
      sent as (select t.* from app.touch t where t.status = 'sent' and not t.is_test and t.sent_at > now() - interval '30 days'),
      paid as (select a.workspace_id, sum(a.amount_cents) as cents from app.attribution a where a.messages_before > 0 and a.paid_at > now() - interval '30 days' group by 1),
      connected as (select workspace_id, min(at) as at from app.event where name = 'stripe_connected' group by 1),
      approved as (select workspace_id, min(at) as at from app.event where name = 'first_approval' group by 1),
      weeks as (select workspace_id, date_trunc('week', at) as week, sum((props ->> 'minutes')::numeric) as minutes from app.event where name = 'inbox_minutes' and at > now() - interval '30 days' group by 1, 2),
      subscribed as (select workspace_id, min(at) as at from app.event where name = 'subscribed' group by 1),
      answers as (select e.source, count(*) as n from app.client_event e where not e.is_test and e.type <> 'stop' and e.created_at > now() - interval '30 days' group by 1)
      select
        (select count(*) from app.workspace)::int as workspaces,
        (select count(*) from live)::int as live,
        (select round(100.0 * count(*) filter (where a.at < c.at + interval '24 hours') / nullif(count(*), 0))::int from connected c left join approved a using (workspace_id) where c.at < now() - interval '24 hours') as activated,
        (select percentile_cont(0.5) within group (order by (props ->> 'minutes')::numeric)::float from app.event where name = 'setup_done') as setup_minutes,
        (select (percentile_cont(0.5) within group (order by coalesce(p.cents, 0)) / 100)::float from live l left join paid p on p.workspace_id = l.id) as recovered,
        (select round(100.0 * count(*) filter (where name = 'promise_kept') / nullif(count(*), 0))::int from app.event where name in ('promise_kept', 'promise_missed')) as promises,
        (select round(100.0 * count(*) filter (where w.plan_status in ('active', 'past_due')) / nullif(count(*), 0))::int from subscribed s join app.workspace w on w.id = s.workspace_id where s.at < now() - interval '30 days') as month_two,
        (select round(100.0 * count(*) filter (where approved_by = 'dial') / nullif(count(*), 0))::int from sent) as by_dial,
        (select round(100.0 * count(*) filter (where edited_body is not null or edited_subject is not null) / nullif(count(*), 0))::int from sent) as edited,
        (select percentile_cont(0.5) within group (order by minutes)::float from weeks) as weekly_minutes,
        (select coalesce(sum(n), 0) from answers where source = 'page')::int as on_page,
        (select coalesce(sum(n), 0) from answers where source <> 'page')::int as by_reply,
        (select count(*) from sent)::int as sent,
        (select count(*) from app.event where name = 'bounced' and at > now() - interval '30 days')::int as bounced,
        (select count(*) from app.event where name = 'complained' and at > now() - interval '30 days')::int as complained,
        (select count(*) from (select 1 from app.touch where status = 'sent' and not is_test group by invoice_id, step, sent_at::date having count(*) > 1) d)::int as doubles,
        (select count(*) from app.touch t join app.invoice i on i.id = t.invoice_id where t.status = 'sent' and not t.is_test and i.paid_at is not null and t.sent_at > i.paid_at + interval '2 minutes')::int as after_paid
    `
    return r!
  } finally {
    await sql.end()
  }
}

const show = (value: number | null | undefined, unit = '') => (value === null || value === undefined ? 'no data yet' : unit === '$' ? `$${Math.round(value).toLocaleString('en-US')}` : `${Math.round(value * 10) / 10}${unit}`)
const act = (value: number | null | undefined, wrong: (n: number) => boolean, what: string) => (value !== null && value !== undefined && wrong(value) ? `  ← ${what}` : '')
export function report(v: Measures): string {
  const answered = (v.on_page ?? 0) + (v.by_reply ?? 0)
  const pageShare = answered ? Math.round((100 * (v.on_page ?? 0)) / answered) : null

  return `
Folyu, last 30 days unless it says otherwise. ${plural(v.workspaces ?? 0, 'workspace')}, ${v.live} live, ${plural(v.sent ?? 0, 'message')} sent.

Getting started
  Approved a message within a day of connecting   ${show(v.activated, '%')}${act(v.activated, (n) => n < 50, 'under half: fix setup before adding features')}
  Setup takes, median                             ${show(v.setup_minutes, ' min')}${act(v.setup_minutes, (n) => n > 10, 'over 10 minutes')}
Worth it
  Came in after a message, per workspace, median  ${show(v.recovered, '$')}${act(v.recovered, (n) => n < 1000, 'under $1,000: wrong customer')}
  Promises kept, ever                             ${show(v.promises, '%')}
Staying
  Still paying after a month                      ${show(v.month_two, '%')}${act(v.month_two, (n) => n < 60, 'under 60%: make the cash view the main feature, or stop')}
Using it
  Sent by the Dial                                ${show(v.by_dial, '%')}
  Drafts edited before sending                    ${show(v.edited, '%')}${act(v.edited, (n) => n > 60, 'over 60%: the drafts are off')}
  Minutes a week in the inbox, median             ${show(v.weekly_minutes, ' min')}${act(v.weekly_minutes, (n) => n > 20, 'over 20: the inbox is wrong')}
Clients
  Answered on the page, not by reply              ${show(pageShare, '%')} of ${answered}${act(pageShare, (n) => n < 50, 'most reply: build reply reading first')}
Safety
  Bounced / marked as spam                        ${v.bounced} / ${v.complained}
  Sent twice, ever                                ${v.doubles}${act(v.doubles, (n) => n > 0, 'STOP SENDING and fix it (docs/runbook.md)')}
  Sent about a paid invoice, ever                 ${v.after_paid}${act(v.after_paid, (n) => n > 0, 'STOP SENDING and look into it (docs/runbook.md)')}
`
}

if (process.argv[1]?.endsWith('metrics.ts')) {
  loadEnv()
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL is not set. See .env.example.')
    process.exit(1)
  }
  console.log(report(await readMeasures(process.env.DATABASE_URL)))
}
