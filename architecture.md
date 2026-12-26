# Folyu architecture

Where everything is, how the parts work together, and why it's built this way. What Folyu should do is in `docs/prd.md`. If you're taking the project over, start with `handover.md`.

**The one promise everything here protects:** nothing reaches a client twice, late by surprise, about a paid invoice, or firm without the owner's say-so.

[1 Where things are](#1-where-things-are) · [2 The whole system](#2-the-whole-system) · [3 Inside the frontend](#3-inside-the-frontend) · [4 Inside the backend](#4-inside-the-backend) · [5 Which way imports point](#5-which-way-imports-point) · [6 One click, start to finish](#6-one-click-start-to-finish) · [7 The life of a message](#7-the-life-of-a-message) · [8 Data](#8-data) · [9 Jobs](#9-jobs) · [10 Time and drafts](#10-time-and-drafts) · [11 Security](#11-security) · [12 When something outside is down](#12-when-something-outside-is-down) · [13 From your machine to production](#13-from-your-machine-to-production) · [14 Where new code goes](#14-where-new-code-goes) · [15 Choices, and what would change them](#15-choices-and-what-would-change-them)

---

## 1. Where things are

```
folyu/
├─ frontend/         everything somebody sees: the app, the front page, the client pages
├─ backend/          everything that decides, saves, reads Stripe or sends: rules, database, jobs
├─ shared/           the few small things both need: money, dates, prices, types
├─ brand/            the one home of the logo, colors, fonts and pictures
├─ dev/              plays Stripe, Outbox Stack and sign-in, so Folyu runs on your machine without accounts
├─ tests/            unit/ for the rules, db/ for the use cases, e2e/ in a browser
├─ docs/             prd.md, design.md, launch.md, runbook.md
├─ scripts/          deploy, and other one-off tools
├─ Dockerfile        the image Fly.io builds
├─ fly.toml          one 512 MB machine on Fly.io's Free plan
├─ README.md         run it in 15 minutes
├─ architecture.md   this file
├─ handover.md       take the project over
├─ AGENTS.md         the rules nobody may break
└─ package.json      every command, and the list of parts
```

| Part | Uses | Where it runs |
|---|---|---|
| `frontend/` | `backend/`, `shared/` | Fly.io: this is the site |
| `backend/` | `shared/` | Inside the site, and on Trigger.dev, where it runs the jobs |
| `shared/` | nothing | Inside both |
| `brand/`, `dev/`, `tests/`, `docs/` | whatever they need | Your machine, and the checks on GitHub. Nothing we ship imports them |

It's one repository with one lockfile and three npm workspaces. `npm install` at the top installs everything, and every command is run from there.

**There is no separate API server.** Pages are made on a server, and that server calls the backend's functions directly, the way one file calls another. That's one thing less to run, secure and keep in step. The border is real all the same: `exports` in `backend/package.json` lists what the frontend may use, and a test fails when it reaches past that.

---

## 2. The whole system

```
        OWNER'S BROWSER                                   CLIENT'S BROWSER AND INBOX
              │                                                  │            ▲
              │ pages, server actions                            │ /p/… /stop │ email
              ▼                                                  ▼            │
 ┌────────────────────────────  Next.js on Fly.io  ──────────────────────┐    │
 │  (site)            (app)              /p  /stop         /api          │    │
 │  landing, terms    inbox, clients…    client pages      webhooks,     │    │
 │                                                         export, health│    │
 └──────┬───────────────┬─────────────────────┬───────────────┬──────────┘    │
        │ sign-in       │ as the owner (RLS)  │ as the system │               │
        ▼               ▼                     ▼               │               │
 ┌──────────────────────────  Supabase  ────────────────┐     │               │
 │  Auth                 Postgres, schema `app`         │     │               │
 └───────────────────────────────▲──────────────────────┘     │               │
                                 │ as the system              │               │
 ┌───────────────  Trigger.dev  ─┴──────────────┐             │               │
 │  sync (15 min)   dispatch (1 min)            │             │               │
 │  summaries (15 min)   housekeeping (hourly)  │             │               │
 └──────┬───────────────┬──────────────┬────────┘             │               │
        │ read only     │ drafts       │ send                 │               │
        ▼               ▼              ▼                      │               │
 ┌────────────┐  ┌────────────┐  ┌──────────────┐  replies,   │               │
 │ The OWNER'S│  │ A language │  │ Outbox Stack │  bounces ───┘               │
 │ Stripe     │  │ model, any │  │ out and in   ├─────────────────────────────┘
 └────────────┘  └────────────┘  └──────────────┘
 ┌────────────┐
 │ FOLYU'S own│  checkout, portal, webhooks. A separate module: never mixed with the owner's Stripe.
 │ Stripe     │
 └────────────┘
```

One site and one set of background jobs. They share the backend's code and one database. There are no other services to run.

---

## 3. Inside the frontend

```
frontend/
├─ src/
│  ├─ app/               one folder for each address
│  │  ├─ (folyu)/        everything in Folyu's own look
│  │  │  ├─ (site)/      /terms, /privacy
│  │  │  ├─ (auth)/      /sign-in
│  │  │  └─ (app)/       the owner's screens
│  │  │     ├─ actions.ts    everything an owner can press
│  │  │     └─ _parts/       what several screens share
│  │  ├─ (client)/       /p/… and /stop/…, what an agency's client sees. A layout of its own, so nothing of ours gets in
│  │  ├─ api/            addresses that machines call: webhooks, health, export, the audit form
│  │  └─ globals.css     the brand's colors and type
│  ├─ components/        ui/ (button, field, dialog) and folyu/ (Dial, day line, sheet of paper)
│  ├─ lib/               who is signed in, and small helpers
│  ├─ fonts/             the brand's fonts, cut to what a browser needs
│  └─ proxy.ts           runs before every page: keeps the sign-in fresh, sets what a page may load
├─ landing/              the front page
│  ├─ index.html, style.css, main.js
│  ├─ plain.css, plain.js   the page without scripts, and when main.js doesn't arrive
│  ├─ parts/             a script for each part: menu, steps, finale (audit and footer), inbox, name…
│  ├─ three/             the name in 3D, with the Dial you can turn
│  ├─ who.ts             the email, company and address in the footer
│  └─ build.ts           makes public/landing
└─ public/
```

Folders in round brackets group pages and don't show in the address. That's how Next.js works.

**Which backend file is behind which screen**

| Address | Folder in `frontend/src/app/` | Files in `backend/src/use-cases/` |
|---|---|---|
| `/sign-in` | `(folyu)/(auth)/sign-in` | `sign-in` |
| `/setup` | `(folyu)/(app)/setup` | `settings`, `workspaces` |
| `/inbox` | `(folyu)/(app)/inbox` | `inbox`, `decide`, `answers`, `start` |
| `/messages/…` | `(folyu)/(app)/messages` | `editor`, `drafts` |
| `/clients`, `/invoices/…` | `(folyu)/(app)/clients`, `(folyu)/(app)/invoices` | `clients` |
| `/results` | `(folyu)/(app)/results` | `results`, `export` |
| `/settings` | `(folyu)/(app)/settings` | `settings`, `workspaces`, `leave` |
| `/billing` | `(folyu)/(app)/billing` | `billing`, `plan` |
| `/p/…`, `/stop/…` | `(client)` | `client-page`, `answers` |

**The front page is separate on purpose.** It's one HTML file with a script of its own and no React, so its words are on screen before any script has loaded. `npm run landing` builds it, `npm run build` does so too, and `next.config.ts` serves it at `/`. Prices, the contact details in the footer and the icon are filled in at that moment.

---

## 4. Inside the backend

```
backend/
├─ src/
│  ├─ domain/            the rules, as pure functions. No database, no network, no clock
│  ├─ use-cases/         what Folyu can do, one file for each: sync, draft, approve, dispatch, answer, bill
│  ├─ db/                the tables, the connection, and the two ways in
│  ├─ integrations/      one module for each outside service
│  │  ├─ owner-stripe.ts     the agency's Stripe. The only place its key is opened
│  │  ├─ billing.ts          Folyu's own Stripe
│  │  ├─ email/              Outbox Stack, and every email we write
│  │  ├─ model.ts            drafts from a language model, from any provider
│  │  ├─ accounts.ts         sign-in links and deleted accounts, at Supabase
│  │  └─ sentry.ts           alerts
│  ├─ http/              answers the webhooks of Outbox Stack and Stripe, and the health check
│  ├─ jobs/              what runs on a schedule, as plain functions
│  ├─ trigger/           a few lines each, handing jobs/ to Trigger.dev
│  └─ lib/               the clock, settings, encryption, links, logs
├─ migrations/           SQL, in order
└─ scripts/              migrate, seed, billing setup, launch check, metrics
```

Why it's split like this: the rules that could hurt a client (what may send, when, in which tone) are pure functions you can test in milliseconds. The code around them only fetches, calls and saves.

---

## 5. Which way imports point

```
 frontend     app ─────► components ─────► lib
               │                            │
               └─────────────┬──────────────┘
                             ▼   only what backend/package.json has opened
 backend      trigger ──► jobs ──┐
              http ──────────────┴──► use-cases ──► integrations, db ──► lib ──► domain
 shared       everybody may use it. It uses nothing of ours
```

`tests/unit/structure.test.ts` has the exact list, folder by folder, and fails when:

- an import points the wrong way, or a new folder has no rule yet,
- the frontend uses something the backend hasn't opened, or the backend knows about the frontend, Next.js or React,
- code that runs in the browser pulls in the backend,
- anything we ship imports `dev/`, `tests/` or a script,
- a second file opens an owner's Stripe key, sends email or queues a message.

Types are the exception: a file may take a type from `use-cases` or `db`, because types are gone once the code runs.

---

## 6. One click, start to finish

An owner presses **Approve** in the inbox.

| | Where | What happens |
|---|---|---|
| 1 | `frontend/src/app/(folyu)/(app)/inbox/card.tsx` | The browser calls `approveMessage` with the message's ID and the version on screen |
| 2 | `frontend/src/app/(folyu)/(app)/actions.ts` | On the server: who's asking? Is this what it should be? Then the use case runs, inside the owner's own transaction |
| 3 | `backend/src/use-cases/decide.ts` | `approve` reads message and invoice, asks the rules, works out when it goes, and queues it, if it's still the version the owner read |
| 4 | `backend/src/domain/evaluate-touch.ts` | Says whether it may go, and if not, why |
| 5 | The page again | "Going to Dana in 15 minutes." |

At its time, on Trigger.dev:

| | Where | What happens |
|---|---|---|
| 6 | `backend/src/trigger/jobs.ts`, `backend/src/jobs/dispatch.ts` | Every minute: is anything due? |
| 7 | `backend/src/use-cases/dispatch.ts` | Claims the message, so no other run can take it |
| 8 | `backend/src/integrations/owner-stripe.ts` | Asks the agency's Stripe about this invoice, this minute. No answer, no send |
| 9 | `backend/src/integrations/email/send.ts` | Sends it, and the use case writes down that it went |

Every other click has the same shape: page, action, use case, rules and database, page.

---

## 7. The life of a message

A message is a `touch` row. There is one live message per invoice at most, and the database enforces that.

```
                    the owner presses Undo, or the invoice changed
                 ┌──────────────────────────────────────────────────┐
                 ▼                                                  │
  due ──────► draft ────── owner approves, or the Dial allows ───► queued ──claimed──► sending ──► sent
               │  ▲                                                 │  ▲                  │
        snooze │  │ its date comes                     check fails  │  └── Outbox Stack ──┤
               ▼  │                                                 ▼      down: retry    ▼
             snoozed              skip ──► skipped               aborted ◄──────── gave up, alert
```

`approved` from the PRD isn't stored as its own state. Approving and queueing are one write, so `approved_by`, `approved_at` and `scheduled_for` always appear together.

### What may send: one function

`backend/src/domain/evaluate-touch.ts` is PRD §9, all eleven checks in order. It returns `blocked`, `needs-approval` or `auto-send`, with reasons. Nothing else in the code decides this.

### Firm and Final are locked three times

1. `evaluateTouch` never returns `auto-send` for them.
2. The dispatcher refuses one that the owner didn't approve.
3. The database refuses to store one: a `CHECK` on `touch` says a Firm or Final row can't be queued, sending or sent unless `approved_by = 'owner'` and a person is named.

### Never twice

| Danger | What stops it |
|---|---|
| Double click on Approve | The update only matches a row that is still a draft at the same version |
| The job runs twice at once | A message is claimed with one update from `queued` to `sending`. The second job gets no row |
| We crash after Outbox Stack accepted it, before saving | It's retried with the same idempotency key, which returns the original result. After 23 hours we don't retry, we alert |
| Two drafts for one invoice | A unique index on live messages per invoice |

### A reply comes back

Every message's Reply-To is one address for its invoice: `r-<replyToken>@<REPLY_DOMAIN>`. Outbox Stack receives mail there and calls `/api/webhooks/outbox` with `email.received`. The handler checks the signature, deduplicates on `inbound_id`, ignores machine mail (Outbox Stack's `auto_reply` flag or our own check), pauses the invoice and passes the text to the owner's reply address with the client as Reply-To. The text isn't saved. Outbox Stack keeps the raw message for 30 days and doesn't forward attachment contents.

### Right before it goes

The dispatcher (every minute) takes queued messages whose time has come, and for each one:

1. Is it still business hours, is the plan active, and does the message have an owner's approval if it needs one?
2. Claim it.
3. Get the invoice from the owner's Stripe again, with its payments. **No answer from Stripe, no send.** It goes back in the queue.
4. Run checks 1 to 4 on fresh data. If one applies, abort and log why.
5. Has the amount changed since the owner read it? Back to draft, marked with what changed.
6. Bring days late and the pay-by date up to date, build the email, send.
7. Save the provider's ID, move the sequence on, write the log.

### Test Mode

A message sent in Test Mode is marked `is_test` and goes to the owner. When the owner goes live:

- anything approved during the test goes back to being a draft, so nothing leaves by surprise,
- every invoice goes back to where it stood when it was last live, or to the start. Edited drafts, Dials and contacts stay,
- invoices late on that day count as late on day one, so their first message waits.

---

## 8. Data

Everything lives in the Postgres schema **`app`**, which Supabase's public data API doesn't expose. Money is integer cents with a currency code. Dates like a due date are plain dates in the workspace's timezone.

```
 workspace ─┬─ workspace_member        who may see it
            ├─ stripe_connection       the encrypted key, last sync, last error
            ├─ sequence_step           five steps: days and tone
            ├─ tone_profile            sample emails, edits, sign-off
            ├─ subscription            our own billing
            ├─ suppression             addresses that bounced or said stop
            ├─ customer ─── invoice ─┬─ touch          every message, sent or not
            │                        ├─ client_event   promise, problem, paperwork, reply, stop
            │                        └─ payment        what came in, and when
            ├─ audit_log               who did what, when
            ├─ event                   the measures in PRD §16
            ├─ owner_email             which summary went out, so none goes twice
            └─ workspace_logo          the agency's logo

 audit_lead       landing-page requests. No workspace
 rate_limit       counters, keyed by a hash. No personal data
 webhook_event    IDs already handled
```

`attribution` is a view: each payment with the last real message sent before it.

**Added to the PRD's list,** each because something in the PRD needs it: `payment` (part payments and the payments CSV), `event` (P09's measures), `owner_email` (one Monday email, not two), `workspace_logo` (no storage bucket to set up), `rate_limit` and `webhook_event`.

### Two ways into the database

| | `asOwner(userId, …)` | `system` |
|---|---|---|
| Used by | Every owner page and action | Jobs, webhooks, the client page |
| Postgres role | `authenticated`, with the user's ID in the request | The connection's own role |
| Row-level security | On | Doesn't apply |
| Can read the encrypted Stripe key | **No.** The column isn't granted | Yes |
| Can change plan or owner | **No.** The columns aren't granted | Yes |

So a forgotten `where workspace_id = …` on an owner's page returns nothing instead of someone else's clients.

---

## 9. Jobs

Plain functions in `backend/src/jobs`, so they run the same way in a test, on your machine and on Trigger.dev. Each is safe to run twice.

| Job | When | What it does | Safe twice because |
|---|---|---|---|
| `sync-all` | Every 15 minutes | Starts `sync-workspace` for each connected workspace | One run per workspace at a time |
| `sync-workspace` | From the above, and when an owner opens the inbox or asks for it | Reads Stripe, records payments, updates client figures, returns missed promises, writes and refreshes drafts, queues what the Dial allows | Rows are matched by Stripe's IDs |
| `dispatch` | Every minute | Sends what is due | Claims, and idempotency keys |
| `summaries` | Every 15 minutes | Monday email, end-of-day list, trial notices | A unique row per email in `owner_email` |
| `housekeeping` | Every hour | Clears old counters, webhook IDs and audit requests, raises alerts for what's stuck | Deletes by age |

No job runs inside a web request. Opening the inbox starts a sync in the background, and the page refreshes when it lands.

---

## 10. Time and drafts

- One clock: `backend/src/lib/clock.ts`. On your machine it can be moved forward to watch a sequence play out. In production it can't.
- **Business time** (`backend/src/domain/business-time.ts`): the workspace's own hours and timezone, no weekends, no US federal holidays, including the days they are observed on.
- "Going to Dana on Monday at 9:00" is worked out from the undo window and the calendar when the owner approves, and checked again when it goes.
- **Facts in a draft go stale.** Amount, days late and the pay-by date are saved beside each draft. When one changes, code swaps that fact in the text and leaves the owner's wording alone. If it can't, the draft is written again.

```
 facts from the database ──► generateDraft(input) ──► model ──► check ──► saved as a draft
                                     │                  │          │
                                     │   no key, error, │   threat, invented date,
                                     │   10 s timeout   │   wrong amount, a fee…
                                     └────────► written template ◄─┘
```

- `backend/src/integrations/model.ts` speaks the common chat-completions format. The main provider is `LLM_BASE_URL` and `LLM_MODEL`; an optional `LLM_FALLBACK_*` provider is tried if the main fails or its draft breaks a rule. Both use JSON mode and the same validation. With no key, everything runs on the templates.
- The model never picks a date, an amount or a recipient. Code passes them in, and `backend/src/domain/draft-check.ts` makes sure they came back unchanged and that nothing was added.
- Client emails and replies are never sent to the model.

---

## 11. Security

| Thing | How it's kept |
|---|---|
| The owner's Stripe key | AES-256-GCM with `ENCRYPTION_KEY`, tied to its workspace so it can't be moved to another. Decrypted in one module, in memory, for one call. Never logged, never sent back, not readable by owner pages |
| Which keys we accept | `rk_` only. We check that it can read what we need and that it can't write |
| Links to client pages | A random ID per invoice plus a signature. Closed when the invoice closes, never indexed, never passed on to the next site, rate-limited |
| Stop links | Signed, one for each invoice's messages. The page lists the addresses those went to and asks which one, if there are several. Opening it changes nothing. Pressing the button does |
| Webhooks | Signature checked on the raw body, repeats ignored |
| Sign-in | One-time links behind a button, Google if configured. Limited per address and per network |
| Admin | `/admin` is read-only and only for the sign-in addresses in `ADMIN_EMAILS`. It uses `system()` to read across workspaces; it never writes there, never sends, and never decrypts a Stripe key |
| Other workspaces | Row-level security on every table, tested table by table |
| Logs | JSON lines through `backend/src/lib/log.ts`, which strips anything that looks like a key, token or email |
| Leaving | Owners export everything as CSV, and delete the workspace and its keys themselves |
| The way to the database | Encrypted, always. One query at a time on a connection, because Supabase's pooler can hang on a second (`backend/src/db`) |
| The brake | `STOP_SENDING` in Trigger.dev stops every message within a minute (`docs/runbook.md`) |

We store no card data, and what we publish claims no SOC 2.

---

## 12. When something outside is down

| Down | What the owner sees | What clients get |
|---|---|---|
| Owner's Stripe | "We can't reach Stripe, so nothing will be sent until we can. Last checked at 8:40." | Nothing new. The Pay button falls back to the last link we have |
| Stripe key revoked | The same place, with *Reconnect* | Nothing |
| The main model | The fallback tries; if it also fails, the written template takes over | The template |
| Outbox Stack | Messages stay queued and are retried | Late, never twice |
| Trigger.dev | "Last checked" gets older, then a banner after an hour | Nothing |
| Folyu's own billing | The billing page says so. Nothing else changes | No effect |

`/api/health` answers 200 only if the database answers, no sync is over an hour old and no message is stuck. Point an uptime check at it.

---

## 13. From your machine to production

```
 your machine                          every push                 production
 npm run stack   Postgres, sign-in,    typecheck                  npm run db:migrate
                 pretend Stripe        unit, database, browser    npm run deploy
                 and mailbox           npm run build              npm run trigger:deploy
                                       npm audit                  npm run launch:check
```

- **Your machine** needs no accounts. `dev/` stands in for Stripe, Outbox Stack and Supabase's sign-in server, beside a real Postgres. Everything has one address: the app itself, and under `/world` a page where you play the clients, their mail, Stripe and time. On Linux the real sign-in server can take its place: `STACK_AUTH_BIN=/path/to/auth npm run stack`.
- **Every push** runs `.github/workflows/checks.yml`.
- **Fly.io** builds `Dockerfile` from the repository root, so `backend/` and `shared/` come along, and runs one 512 MB machine in the personal organization. `npm run deploy` stages `.env.live` as secrets, passes the build-time settings, and runs `fly deploy --ha=false`.
- **Order matters:** database first, then the site, then the jobs. Migrations only add, so the old version keeps working in between.
- `npm run launch:check` tests every key and setting and says what's missing. `docs/launch.md` has every step.

---

## 14. Where new code goes

| You want to | Do this |
|---|---|
| Change what may be sent, or when | The rule in `backend/src/domain/`, with a test in `tests/unit/` first |
| Let an owner do something new | A function in `backend/src/use-cases/` with a test in `tests/db/`, an action in `actions.ts`, a button on the page |
| Add a screen | A folder in `frontend/src/app/(folyu)/(app)/`, and a line in `tests/e2e/every-page.test.ts`. `docs/design.md` §14 has the checklist |
| Change the internal admin view | `frontend/src/app/(folyu)/(admin)/`, read-only data in `backend/src/use-cases/admin.ts`. Only `ADMIN_EMAILS` may open it; it uses `system()` and never writes |
| Change a table | `backend/src/db/schema.ts`, then `npm run db:generate -- --name what-changed`. A new table also needs row-level security: the README says how |
| Run something on a schedule | A plain function in `backend/src/jobs/`, and a few lines in `backend/src/trigger/jobs.ts` |
| Use another outside service | One module in `backend/src/integrations/`, its settings in `backend/src/lib/env.ts` and `.env.example`, a stand-in in `dev/` |
| Change a price | `shared/src/prices.ts`, then `npm run billing:setup` |
| Change the front page | `frontend/landing/`, then `npm run landing` |
| Change the logo, a color or a font | `brand/`. Its README says what to run after |

---

## 15. Choices, and what would change them

| Choice | Why | Change it when |
|---|---|---|
| Frontend and backend in two folders, but no separate API | One person runs it. One thing to deploy, one version of everything | A second product needs the backend: put an API in front of the same use cases |
| The front page is plain HTML with its own build | It reads without scripts, and it can change without touching the app | It needs to know who's signed in |
| Rules as pure functions | They're the part that can hurt a client | Never |
| Drizzle over the data API | Owner pages and jobs share one typed schema, and the tables stay private | |
| Postgres for rate limits and queues | No Redis to run. The dispatcher sees a few messages a minute | Thousands of sends a minute |
| Logos in Postgres | A few KB each, and one less thing to set up | Files or attachments arrive |
| A pasted read-only key | PRD assumption. All of it sits in `backend/src/integrations/owner-stripe.ts` | You choose the Stripe App (P03-B): swap that module and the Connect step |
| Trial without billing set up | If Folyu's Stripe isn't connected, trials don't run out, so the first owners can start before the company question is settled | Billing is switched on |

**Where this differs from the PRD, on purpose**

| The PRD says | Built | Why |
|---|---|---|
| Firm and Final ask for payment by the Friday of the week after | The same, but a Friday that is a US holiday moves to the next working day | December 25, 2026 and January 1, 2027 are both Fridays |
| After a missed promise, the next message | It repeats the last step and doesn't use up the next one | A client should never jump from Standard to Final |
| *Snooze longer* on a promise card | *Set another date* | It says what you're about to do |
| "Going out on their own" lists what the Dial lets go | "On their way" lists every approved message and says who let it go | One place to undo anything |
| Skip, with an optional note | Skip first, then add a note if you like | Skipping stays one key |
| Past emails and a test to yourself are part of setup | The inbox points to both before you go live | Setup stays at three steps |
| Test Mode | Going live also undoes approvals, skips, snoozes and answers that were only tests. Edited drafts, Dials and contacts stay | A test must never decide what a real client gets |
| shadcn/ui | Four small components of our own, in the same style (`frontend/src/components/ui`) | It's all the app needs, and there's no library to keep up with |
| `anon` and `service_role` keys | Supabase's publishable and secret keys | The old ones are being retired in early 2027 |
| A trial of 14 days | It doesn't run out until Folyu's own Stripe is connected | The first agencies can start before the company question is settled |
| Drafts are in the owner's voice, and the landing page says so | Until a model is set, drafts come from written templates and the page says "Drafts in four tones" | It's only true with a model |
| No way to stop everything | `STOP_SENDING` holds every message back while it's set | A job in code can't be switched off in Trigger.dev's dashboard |
| The tables in §12 | Six more: `payment`, `event`, `owner_email`, `workspace_logo`, `rate_limit`, `webhook_event` | Payment history, the measures in §16, and doing things once |

**Rules we chose where the PRD left room**

- **Drafts.** One that the owner edited, took back or gave another tone always waits for them, whatever the Dial says. If the amount changes after approval, the message comes back with a note.
- **Keys.** A key that can change anything is refused, and so is a test key in production.
- **First sync.** It reads a year of paid invoices and takes the currency used most. Invoices in another currency are shown, but get no messages.
- **Going live.** Invoices that are late that day count as late on day one, so their first message waits.
- **Answers.** A promise can be 90 days away at most. A problem outweighs a later promise until the owner lifts it. A reply's text is never saved. Folyu passes it to the owner at the workspace's reply address.
- **Sending.** After 23 hours of failed tries a message goes back to the owner, rather than risk sending it twice. An owner can lift a bounce, but not a stop the client asked for.
- **Results.** "Came in this month" is what was paid after a message. "Expected in 30 days" is promised money, plus open invoices of clients with three or more past payments on the day they usually pay. Invoices with a problem don't count.
- **Moving to Auto.** If the owner says no, the question comes back after two more good payments.
- **Founder price.** A Stripe coupon with 50 places. If the last one goes while somebody is paying, they're offered $39 and see no error.

**Left for v1.1,** with the seams ready: the agency's own sending domain (`backend/src/integrations/email`), reading replies (`backend/src/use-cases/replies.ts` records that one came), SMS (`channel` on steps and messages), team seats (`workspace_member.role`).
