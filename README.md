# Folyu

Invoice follow-ups you approve. Folyu reads an agency's late Stripe invoices, writes a follow-up for each one, and sends it once the owner approves. Every client has a Dial (VIP, Standard, Auto) that says how much may go out without them.

```
frontend/   everything somebody sees: the app, the front page, the client pages
backend/    everything that decides, saves, reads Stripe or sends
shared/     money, dates, prices and types, for both
brand/      the one home of the logo, colors, fonts and pictures
dev/        plays Stripe, email and sign-in on your machine
tests/      unit, database and browser tests
docs/       what to build, how it looks, how to launch it, what to do when it breaks
```

| You want to | Read |
|---|---|
| Take the project over | [`handover.md`](handover.md) |
| Know how it's built, and where new code goes | [`architecture.md`](architecture.md) |
| Know what it does, and why | [`docs/prd.md`](docs/prd.md) |
| Design a screen | [`docs/design.md`](docs/design.md) |
| Get it live | [`docs/launch.md`](docs/launch.md) |
| Fix something that broke | [`docs/runbook.md`](docs/runbook.md) |
| Use the logo, a color or a font | [`brand/README.md`](brand/README.md) |

## Run it in 15 minutes, with no accounts

You need [Node 24](https://nodejs.org) and nothing else. No Docker, no database to install.

```
npm install
npm run stack
```

On Windows PowerShell, PowerShell blocks `npm.ps1` by default. Use `npm.cmd` (and `npx.cmd`) for every command here, or allow local scripts for your user with `Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned`.

The first start takes a minute or two. Then open two pages, side by side if you can:

| | |
|---|---|
| **http://localhost:3000** | Folyu |
| **http://localhost:3000/world** | Everybody else: a mailbox, the agency's Stripe, and a clock you can move |

1. Sign in on the first with any email address. The link arrives in the mailbox on the second.
2. When it asks for a Stripe key, paste the one shown on the second.
3. Approve a message, move the clock an hour, and read what arrived. Answer as the client: open the page behind the link, or reply.
4. Move the clock a week at a time to watch a sequence play out.

In a cloud workspace, say where the browser finds it: `STACK_URL=https://… npm run stack`.

It's a real Postgres and the real app. Only Stripe, Outbox Stack and Supabase's sign-in server are played by `dev/`, and neither `frontend/` nor `backend/` knows it. Your data stays in `.local`. `npm run stack -- --fresh` starts again.

## Commands

All of them from this folder.

| | |
|---|---|
| `npm run stack` | Everything above, with the page reloading as you change code |
| `npm run dev` | Only the app, for working against real test accounts. It reads `frontend/.env.local`, and no jobs run |
| `npm run typecheck` | TypeScript |
| `npm test` | The rules, in seconds |
| `npm run test:db` | The use cases, on a Postgres of their own |
| `npm run build && npm run test:e2e` | Flows F1 to F7 and the front page in a browser, and an accessibility check of every page. The first time: `npx playwright install chromium-headless-shell` |
| `npm run landing` | The front page, from `frontend/landing` into `frontend/public/landing`. `npm run build` does it too |
| `npm run brand` | Copies the icons from `brand/` to where the app needs them |

These work on the live settings in `.env.live`. Add `-- --local` to try them on the running stack. A variable already exported in your terminal wins over `.env.live`; if `launch:check` names an old `REPLY_DOMAIN`, run `Remove-Item Env:REPLY_DOMAIN` or open a new terminal.

| | |
|---|---|
| `npm run deploy` | Puts the settings on Fly and deploys one machine |
| `npm run launch:check` | Tries every key and says what's missing |
| `npm run db:migrate` | Brings the database up to date. Before every deploy |
| `npm run billing:setup` | Makes Folyu's prices and founder coupon in Stripe. Safe to repeat |
| `npm run trigger:deploy` | Puts the jobs live, with their settings |
| `npm run trigger:dev` | Runs the jobs locally. Needs `npx trigger.dev@latest login` once |
| `npm run metrics` | The measures in PRD §16, and when to act |
| `npm run db:seed -- maya@fieldwork.com` | An empty workspace for somebody |

## Settings

Every one is explained in [`.env.example`](.env.example). Only the database is needed to start. Anything else that's missing switches its part off and never crashes a page: no model means written templates, no billing means nobody pays yet.

## Admin

`/admin` is Folyu's internal, read-only view: every workspace and owner, how they are using the app, and the recent actions and counts. It is not part of an owner's account. Only sign-in addresses in `ADMIN_EMAILS` can open it, and it reads itself again every 15 seconds.

In the local stack, sign in as `admin@folyu.example` and open `/admin`. In production, set `ADMIN_EMAILS` to the sign-in address or addresses you will use; signing in with one of them lands on `/admin`.

## The jobs

Plain functions in `backend/src/jobs`, scheduled in `backend/src/trigger/jobs.ts`. Every one is safe to run twice.

| Job | When | What |
|---|---|---|
| `sync-all` | Every 15 minutes | Starts `sync-workspace` for each agency |
| `sync-workspace` | From that, when an inbox opens, on request | Reads Stripe, records payments, writes drafts, queues what a Dial allows |
| `dispatch` | Every minute | Sends what's due, after asking Stripe again |
| `summaries` | Every 15 minutes | Monday email, end-of-day list, trial notices |
| `housekeeping` | Every hour | Clears what has run out, raises alerts |

## What an owner's Stripe key can do

A restricted key with **Read** on Invoices, Customers and PaymentIntents, and nothing else. Folyu refuses `sk_` keys, keys that can change anything, and test keys on the live site. It's encrypted with AES-256-GCM, tied to its workspace, opened in one module (`backend/src/integrations/owner-stripe.ts`), and never shown or logged.

## Changing the database

Edit `backend/src/db/schema.ts`, run `npm run db:generate -- --name what-changed`, and commit what it writes to `backend/migrations`. A new table also needs row-level security and grants, in a second migration (`npm run db:generate -- --custom --name what-changed-rules`). `tests/db/isolation.test.ts` fails until it has them.

## Replies

Every message carries Folyu's reply address for its invoice. A real reply comes back to Folyu, which pauses the chase and passes it to the reply address in Settings, with the client as Reply-To. Out-of-office and machine-sent replies aren't passed on. Outbox Stack doesn't pass on attachment contents; the forwarded email names the files.
