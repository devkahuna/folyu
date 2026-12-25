# When something breaks

Start with `https://getfolyu.xyz/api/health`. It says whether the database answers, how many syncs are over an hour old, how many messages are stuck, and how many sends failed in the last day. It names nobody.

When an owner writes in, open `/admin` and find their workspace. It shows their clients, messages, answers and recent actions without signing in as them, and it is read-only. Only the sign-in addresses in `ADMIN_EMAILS` can open it.

**Stop everything first?** If messages are going out wrong, stop them and think afterwards:

1. In Trigger.dev, open **Environment variables**, press **Add new**, choose **Production**, and add `STOP_SENDING` with the value `1`. From the next minute on nothing leaves. Approved messages wait. A deploy sends only the settings in its own list, so it leaves this one alone, but look again after one.
2. Find and fix the cause.
3. Delete `STOP_SENDING` again. Before each message goes, Folyu asks Stripe once more, so what became outdated is dropped, not sent.

## Alerts, and what to do

| Alert in Sentry | What it means | What to do |
|---|---|---|
| `health.sync_is_old` | An agency's Stripe hasn't been read for over an hour. Nothing wrong is sent, but drafts get old | Trigger.dev, Runs, `sync-workspace`. One agency: their key, below. All of them: Stripe or the jobs are down |
| `health.messages_stuck` | A message is over two hours late, or has been half sent for half an hour | Trigger.dev, Runs: is `dispatch` running? Is `STOP_SENDING` still set? Outbox Stack: is it up? They go by themselves once it is |
| `health.sends_failing` | More than 2% of messages failed today | Outbox Stack, Messages, Failed. Usually the domain or the plan's limit |
| `email.failed_later` | Outbox Stack took a message and couldn't send it | The same place, one message |
| `job.failed` | A job failed for good, after its retries | Open the run it names |
| `dispatch.gave_up` | We couldn't tell for 23 hours whether a message went. It's back with the owner | Look in Outbox Stack whether that client got it, then tell the owner |
| `dispatch.refused` | Outbox Stack won't take a message: an address or something in it is wrong | The run in Trigger.dev says which message. The owner has it back |
| `dispatch.firm_without_owner` | A Firm or Final message was about to go without the owner. The second lock caught it | Stop everything. There's a bug in who may approve |
| `sign_in.not_sent`, `sign_in.not_set_up` | People can't sign in | Outbox Stack, then `npm run launch:check` |
| `lead.not_passed_on` | Somebody asked for an audit and you didn't get the email | It's saved: `select * from app.audit_lead order by created_at desc` |

## A key has leaked

**An owner's Stripe key.** It can only read, but it reads their customers. Ask them to delete it in Stripe (Developers, API keys) and connect a new one in Settings. Delete it here at once with `delete from app.stripe_connection where workspace_id = '…'`.

**`ENCRYPTION_KEY`.** Whoever has it still needs the database to do anything. Make a new one, put it in `.env.live`, run `npm run deploy` and `npm run trigger:deploy`, and run `update app.stripe_connection set status = 'revoked'`. Every owner is asked to connect again. Links in messages already sent stop working too, because they're signed with it.

**`DATABASE_URL`.** Supabase, Settings, Database, reset the password. Then change it in `.env.live`, run `npm run deploy`, and run `npm run trigger:deploy`.

**`SUPABASE_SECRET_KEY`, `OUTBOX_API_KEY`, `STRIPE_SECRET_KEY`, `TRIGGER_SECRET_KEY`, `LLM_API_KEY`.** Make a new one where the old one came from, put it in `.env.live`, then run `npm run deploy` and `npm run trigger:deploy`. Delete the old one. A setting you take out of `.env.live` stays in Trigger.dev until you delete it there too.

Afterwards run `npm run launch:check`.

## Something outside is down

| Down | What happens by itself | What you do |
|---|---|---|
| Stripe | Nothing is sent. Owners see "We can't reach Stripe" | Nothing. It catches up |
| Outbox Stack | Messages wait and are tried again for 23 hours. Never twice | Nothing, unless it lasts a day |
| The model | Written templates take over | Nothing. If it lasts, tell owners their drafts sound plainer |
| Trigger.dev | Nothing syncs, nothing sends. After an hour owners see a notice | Check their status page |
| Supabase | The app is down | Check their status page. Messages wait |
| Fly.io | The app and the client pages are down. Jobs go on: messages still go out, and their links don't open | Set `STOP_SENDING` if it lasts |

## An owner says a client got a message they shouldn't have

Everything is on record. Find the message, then what was done about it:

```sql
select t.id, t.status, t.approved_by, t.approved_at, t.sent_at, t.tone, t.is_test, i.number, i.status, i.paid_at
from app.touch t join app.invoice i on i.id = t.invoice_id
where t.workspace_id = '…' and i.number = '1042' order by t.created_at;

select at, actor, action, details from app.audit_log where workspace_id = '…' order by at desc limit 50;
```

`approved_by` is `owner` or `dial`. If a Firm or Final message says `dial`, that's a bug in the one rule that matters most: stop everything and find it.

`npm run metrics` counts messages sent twice and messages about paid invoices. Both have to be 0, always.

## A client's reply didn't pause anything

Outbox Stack, Receiving, shows whether the hostname is active, and Developers shows each webhook delivery and what we answered. The reply may have looked machine-sent: the log line `reply.received` says which result it got. Handling one twice does no harm. The owner can pause the invoice on its page meanwhile.

## Backups

Supabase's Free plan has no backups. While on it, take a weekly `pg_dump` and keep the file somewhere safe. Use the **Session pooler** (port 5432) or the direct connection, not the transaction pooler the app uses:

```sh
pg_dump "<session or direct connection>" --file=folyu-backup.sql
```

Supabase's Pro plan makes a backup every day and keeps the last 7. Point-in-time recovery is an add-on that loses minutes instead of a day, and worth it once agencies pay you.

Try a restore once before launch: restore into a new project, point `DATABASE_URL` at it on your machine, and open the app. **Before a restore, set `STOP_SENDING`.** Messages sent since the backup look unsent afterwards. Compare with Outbox Stack's message history, set the ones it accepted to `sent`, and only then take the brake off. A weekly dump can be up to a week old; Supabase's daily backups are up to a day old.

## Going back to an earlier version

Fly.io, Releases, shows each image. Deploy the last good one with `fly deploy --image <that image> --rollback --ha=false`. Trigger.dev, Deployments, does the same for the jobs. The database stays: migrations only add things, so an older app keeps working.
