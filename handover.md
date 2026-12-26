# Handover

For whoever takes Folyu over. It says where things stand, what's been decided, what hasn't, and what will surprise you. To run it, see [`README.md`](README.md). To find your way in the code, see [`architecture.md`](architecture.md).

## Where it stands, December 2026

**Folyu** reads an agency's late Stripe invoices, writes a follow-up for each one, and sends it once the owner approves. A Dial on each client (VIP, Standard, Auto) says how much may go out without them. Agencies pay $39 a month.

Version 1 is built: all 14 must-haves in [`docs/prd.md`](docs/prd.md) §6. Every check passes. The email and hosting swap to Outbox Stack and Fly.io is in. **It isn't live, and it has never touched a real Stripe account, a real inbox or a real host.** The domain is bought and the Outbox Stack account exists; the owner is setting up its domains, receiving, tracking and keys.

| | State |
|---|---|
| The app: sign-in, setup, inbox, editor, Dial, clients, results, settings | Built, tested in a browser |
| What an agency's client sees: pay, promise, problem, paperwork, stop | Built, tested in a browser |
| The jobs: reading Stripe, sending, Monday email, clearing up | Built on Trigger.dev, tested on a real Postgres. Project ref linked; local worker needs login and keys. Never deployed |
| The front page, with the form for a free audit | Built, tested in a browser. Its names and amounts are made up |
| Drafts from a language model | Built; DeepSeek `deepseek-flash` first, OpenAI `gpt-6-luna` fallback, off until keys. Until then drafts are written templates |
| Billing | Built, off until Folyu has its own Stripe account. Until then it's free, and trials don't run out |
| Sign-in with Google, alerts in Sentry | Built; Google needs a Google Cloud OAuth client and the Supabase provider. Both are off until set up |
| The internal admin view: every workspace, owner and live activity, read-only | Built, open only to the sign-in addresses in `ADMIN_EMAILS` |
| Terms and privacy pages | Written. No lawyer has read them |
| Hosting, domain, email domains | Fly.io and Outbox Stack are wired in. getfolyu.xyz is bought and the Outbox Stack account exists; the rest of the accounts are still to open: [`docs/launch.md`](docs/launch.md) |
| The two weeks with real owners that the PRD asks for before building (§15) | No record that it was done |
| Version 1.1: the agency's own sending domain, reading replies, SMS, team seats | Not started |

## Your first day

1. **Run it.** `npm install`, then `npm run stack`. Connect the pretend Stripe, approve a message, move the clock a week. The README takes you through it in 15 minutes. Sign in as `admin@folyu.example` to see `/admin`.
2. **Read [`AGENTS.md`](AGENTS.md).** Eleven rules that must not break. It's one page.
3. **Read `architecture.md` §1 to §6.** After that you can find anything.
4. **Run the checks.** `npm run typecheck && npm test && npm run test:db` takes a minute or two. `npm run build && npm run test:e2e` takes 10 to 15, with nothing else running.
5. **Read [`docs/launch.md`](docs/launch.md).** It's the way from here to the first agency.

## What only real accounts can show

Step 9 of the launch guide has these as a list to tick off:

- Connecting a live Stripe key. The link that opens Stripe's key page filled in isn't documented by Stripe.
- Real sending, and replies from Gmail, Outlook and Apple Mail. Each message carries one reply address, `r-<token>@reply.mail.getfolyu.xyz`. Folyu receives the reply, pauses the chase and passes it to the owner's reply address. Outbox Stack's sender review takes about one working day after the domain is verified.
- The jobs on Trigger.dev, the database behind Supabase's pooler, the site on Fly.io, and the checks on GitHub.
- Signing in with the address in `ADMIN_EMAILS` and opening `/admin`. It should show every workspace and its live activity, and no change made there should touch one.
- Google sign-in with a real Google Cloud client, and the right email arriving in Supabase. For the admin, that email must also be in `ADMIN_EMAILS`.
- Restoring a backup, or a weekly `pg_dump` while Supabase's Free plan is in use.

## Decided

Please don't reopen these by accident. The reasons are in the PRD, the brand guide and `architecture.md` §15.

- **The name is Folyu,** with a capital F. It's shown with "Invoice follow-ups you approve" the first time, because Flowlu sounds like it and sells invoicing.
- **The logo is the dial,** and the front page is the design called the sundial.
- **Firm and final messages always wait for the owner.** The code locks this three times, and it's the product's promise.
- **No answer from Stripe, no send.** Late is better than wrong.
- **A client sees the agency, not us.** Nothing of Folyu's look on those pages.
- **Words:** "message" or "nudge", never "touch", "dunning" or "AI". A payment came after a message, never because of it. In public, no "only", "first" or "nobody else", no rival's name, no SOC 2.
- **Green is for what the owner can do.** Amounts are always ink. There's no dark theme.
- **The name is Folyu,** confirmed by the owner on 23 December 2026. FOLYO, one letter away and registered in the US for cloud software, isn't it. No trademark search was done: USPTO's search API refused, so a lawyer should still look at the name and the dial before launch.
- **The company is registered in Nigeria,** decided on 23 December 2026. Stripe lists Nigeria as an "Extended network" country and points to Paystack, so a Nigerian company can't open a standard Stripe account. PRD §14 has the two routes: a US company through Stripe Atlas, or Paddle as the seller. Owners' own Stripe accounts aren't affected, because Folyu only reads from them.
- **The email provider is Outbox Stack,** replacing Resend. Reply-To is one address per message, `r-<token>@reply.mail.getfolyu.xyz`: Outbox Stack rejects a list. Folyu receives real replies in the `email.received` webhook, skips anything their `auto_reply` flag or our own check marks machine-sent, pauses the chase and passes the reply to the owner's reply address. The event carries the text, so there is no fetching; deduplicate on `inbound_id`. The app uses a Sending only key; keep the Full access key for setup only. The Free plan is 3,000 emails a month at 150 a day, then naira credit packs. Sender review takes about one working day after domain verification; test keys work before approval. Open and click tracking must stay off. The vendor guide is at https://outboxstack.app/docs/receiving.
- **The site runs on Fly.io,** replacing Vercel, whose Free plan bans commercial use. The Free plan is the personal organization only, gives $5 of usage a month once a card is added, and one 512 MB machine is about $3.69: stay under $5 or the whole month bills from zero. `npm run deploy` runs `fly deploy --ha=false` with the settings from `.env.live`.
- **Drafts are written by DeepSeek `deepseek-flash`, with OpenAI `gpt-6-luna` as the fallback.** `deepseek-flash` is DeepSeek's API alias for the V4.1-Flash-1214 model. The fallback is tried only when the main provider errors or its draft breaks a rule; if both fail, a written template is used. Both use JSON mode and the same checks, and both are named on the privacy page when configured.
- **The admin view is read-only and allowlisted.** `/admin` reads every workspace with `system()`, because Folyu's operator is not a member of them. It is only for the sign-in addresses in `ADMIN_EMAILS`, never writes, sends or shows an owner's Stripe key, and reads itself again every 15 seconds. The rule is `AGENTS.md` 11.
- **The first month or two costs about $1.50: the domain,** getfolyu.xyz, already registered. Supabase's Free plan has no backups, so run a weekly `pg_dump`; it pauses after a week without activity, and the per-minute jobs keep it awake. Trigger.dev's Free plan gives $5 of run credit and stops the jobs when it runs out, so watch it weekly. Outbox Stack, Fly.io and Sentry's optional plan are free within their limits. The root domain's MX records must never point at Outbox Stack: `mail.` and `reply.mail.` are dedicated to it. `.xyz` carries a deliverability risk (PRD §17).

## Still open

These belong to Folyu's owner. The build works with the assumption on the right until somebody decides.

| Question | The build assumes |
|---|---|
| $39 a month, when some rivals are free, and a trial of 14 or 30 days | $39, 14 days |
| A pasted read-only key, or a one-click Stripe App | A pasted key. The app would replace one file and one step of setup |
| Rename the *Standard* tone to *Direct*, because Standard is also a Dial setting | Unchanged |
| The headline. The front page says "Follow up on late invoices without becoming the collections department". The brand guide (page 15) and PRD P01 still say "Get paid without…", which is close to a rival's | The front page's |
| May the logo move on the website? The brand guide says no (pages 5 and 8), and the front page does it | It moves |

Also still the owner's: the billing route (Stripe Atlas or Paddle), a lawyer on the name and the terms, and PRD §15's two weeks with real owners.

## What will surprise you

**On your machine**

- It needs Node 24. Older versions fail in odd ways. Keep `@types/node` at 24 too.
- Don't run `npm audit fix --force`. It replaces `drizzle-kit` with a version from years ago. What's reported there never leaves your machine: `npm audit --omit=dev` finds nothing.
- After `npm run landing`, restart a running app. Its files get new names, and until then the front page comes without its styles.
- `npm run stack -- --fresh` wipes the local data. Without it, everything in `.local` stays.
- Browser tests need nothing else running. A stray `next-server` makes them three to five times slower: `pkill -f "[n]ext-server"` (the brackets matter).
- `node_modules/`, `.local/` and `frontend/public/landing/` are not in the download. `npm install` and a build recreate them.

**On Fly**

- `npm run deploy` puts `.env.live` on Fly as secrets, passes the build-time settings (the company footer and whether the landing page says "Drafts in your voice"), and runs `fly deploy --ha=false`. A plain `fly deploy` builds without those settings.
- One machine only. `--ha=false` matters: a second machine would use up the Free plan's $5.

**In the app**

- `asOwner` hides other workspaces by itself. `system()` doesn't, so every query there has to name its workspace.
- One query at a time inside a transaction. Supabase's pooler can hang on a second one. `backend/src/db/index.ts` sees to it, so don't open connections any other way than `openClient`.
- Our own text sizes are listed in `frontend/src/lib/cn.ts`. A new one that isn't there gets dropped without a word.
- A form that should work without scripts needs its action bound on the server page, not inside a client component.
- The site allows no inline scripts and no fonts from data URIs. `frontend/src/proxy.ts` sets that.
- A Monday can be a US holiday, also in a test. `world.nextMonday()` knows.

**On the front page**

- *How it works* and the audit form stick by CSS. A parent with `overflow: hidden` would quietly stop that.
- The 3D name starts after the headline has landed, or the headline stutters. If 3D isn't available, `frontend/landing/flat.js` draws it flat.
- The last line of `frontend/landing/main.js` marks the page as `ran`, and has to stay last. Without that mark `plain.js` shows the page the way it is without scripts, so a visitor whose connection drops our script still gets one that works.
- It hasn't been tried on a real phone or an older laptop. How smoothly it moves there is worth a look.
- The footer shows our email, company name and address only if `SUPPORT_EMAIL`, `COMPANY_LEGAL_NAME` and `COMPANY_ADDRESS` are set when the site is built.
- Requests for an audit are emailed to `LEADS_TO`, or else `SUPPORT_EMAIL`. With neither they're saved, and nobody is told.

## Known rough edges on the front page

These were measured, are unfixed, and none block.

- The footer at very short landscape sizes (844×390, 320×460): the height-saving rules only apply at 640 px wide or less, and those two were never re-measured after the fix.
- With every script blocked (including `plain.js`), the three `.stills` pictures in *How it works* can stretch the page to about 570 px at 390 px wide. Measured on an older build.
- After the sticky audit bar scrolls away, a pale strip of its background can linger at the footer's top edge.
- `COMPANY_ADDRESS` is read two ways: the front-page build turns `|` and line breaks into commas, while the site layout, `who.tsx` and `backend/src/integrations/email/owner-mail.ts` print it as written.

## Accounts

The domain is bought and the Outbox Stack account exists; the owner is doing Outbox Stack's dashboard setup. Fill in who holds the rest as they are made. Passwords and keys go in a password manager, never in here.

| Account | What for | Who has it |
|---|---|---|
| Domain: getfolyu.xyz | Everything hangs on it | Owner |
| GitHub | The code and its checks | |
| Fly.io | The site | |
| Supabase | The database and sign-in | |
| Outbox Stack | Email, out and in | Owner |
| Trigger.dev | The jobs | |
| Stripe, Folyu's own | Being paid by agencies | |
| A model provider | Drafts in the owner's voice | |
| Google Cloud (optional) | Google sign-in | |
| Sentry, and an uptime check on `/api/health` | Knowing when it breaks | |
| Password manager | `.env.live`. Without its `ENCRYPTION_KEY` every agency has to connect again | |

## Once it's live

| When | What |
|---|---|
| Every day | Answer audit requests. The front page promises that within 24 hours |
| Every Monday | `npm run metrics`. "Sent twice" and "sent about a paid invoice" have to be 0, always |
| Every month | `npm audit --omit=dev`, then update packages and run every check |
| After any change to a setting | Change it in `.env.live`, run `npm run deploy`, and run `npm run trigger:deploy` |
| When something breaks | [`docs/runbook.md`](docs/runbook.md). It starts with how to stop every message within a minute |
