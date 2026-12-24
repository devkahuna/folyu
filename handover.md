# Handover

For whoever takes Folyu over. It says where things stand, what's been decided, what hasn't, and what will surprise you. To run it, see [`README.md`](README.md). To find your way in the code, see [`architecture.md`](architecture.md).

## Where it stands, December 2026

**Folyu** reads an agency's late Stripe invoices, writes a follow-up for each one, and sends it once the owner approves. A Dial on each client (VIP, Standard, Auto) says how much may go out without them. Agencies pay $39 a month.

Version 1 is built: all 14 must-haves in [`docs/prd.md`](docs/prd.md) §6. Every check passes. **It isn't live, and it has never touched a real Stripe account, a real inbox or a real host.** No outside account has been opened yet.

| | State |
|---|---|
| The app: sign-in, setup, inbox, editor, Dial, clients, results, settings | Built, tested in a browser |
| What an agency's client sees: pay, promise, problem, paperwork, stop | Built, tested in a browser |
| The jobs: reading Stripe, sending, Monday email, clearing up | Built, tested on a real Postgres. Never deployed |
| The front page, with the form for a free audit | Built, tested in a browser. Its names and amounts are made up |
| Drafts from a language model | Built, off until there's a key. Until then drafts are written templates |
| Billing | Built, off until Folyu has its own Stripe account. Until then it's free, and trials don't run out |
| Sign-in with Google, alerts in Sentry | Built, off until they're set up |
| Terms and privacy pages | Written. No lawyer has read them |
| Hosting, domain, email domains | Not started: [`docs/launch.md`](docs/launch.md) |
| The two weeks with real owners that the PRD asks for before building (§15) | No record that it was done |
| Version 1.1: the agency's own sending domain, reading replies, SMS, team seats | Not started |

## Your first day

1. **Run it.** `npm install`, then `npm run stack`. Connect the pretend Stripe, approve a message, move the clock a week. The README takes you through it in 15 minutes.
2. **Read [`AGENTS.md`](AGENTS.md).** Ten rules that must not break. It's one page.
3. **Read `architecture.md` §1 to §6.** After that you can find anything.
4. **Run the checks.** `npm run typecheck && npm test && npm run test:db` takes a minute or two. `npm run build && npm run test:e2e` takes 10 to 15, with nothing else running.
5. **Read [`docs/launch.md`](docs/launch.md).** It's the way from here to the first agency.

## What only real accounts can show

Step 9 of the launch guide has these as a list to tick off:

- Connecting a live Stripe key. The link that opens Stripe's key page filled in isn't documented by Stripe.
- Real sending, and replies from Gmail, Outlook and Apple Mail. Each message carries two reply addresses, and some apps answer only the first. The README has an empty table for what you find.
- The jobs on Trigger.dev, the database behind Supabase's pooler, the site on Vercel, and the checks on GitHub.
- Restoring a backup.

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

## Still open

These belong to Folyu's owner. The build works with the assumption on the right until somebody decides.

| Question | The build assumes |
|---|---|
| $39 a month, when some rivals are free, and a trial of 14 or 30 days | $39, 14 days |
| A pasted read-only key, or a one-click Stripe App | A pasted key. The app would replace one file and one step of setup |
| Rename the *Standard* tone to *Direct*, because Standard is also a Dial setting | Unchanged |
| The headline. The front page says "Follow up on late invoices without becoming the collections department". The brand guide (page 15) and PRD P01 still say "Get paid without…", which is close to a rival's | The front page's |
| May the logo move on the website? The brand guide says no (pages 5 and 8), and the front page does it | It moves |

## What will surprise you

**On your machine**

- It needs Node 24. Older versions fail in odd ways. Keep `@types/node` at 24 too.
- Don't run `npm audit fix --force`. It replaces `drizzle-kit` with a version from years ago. What's reported there never leaves your machine: `npm audit --omit=dev` finds nothing.
- After `npm run landing`, restart a running app. Its files get new names, and until then the front page comes without its styles.
- `npm run stack -- --fresh` wipes the local data. Without it, everything in `.local` stays.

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

## Accounts

None exist yet. Fill in who holds each one as it's made. Passwords and keys go in a password manager, never in here.

| Account | What for | Who has it |
|---|---|---|
| Domain, getfolyu.com if it's still free | Everything hangs on it | |
| GitHub | The code and its checks | |
| Vercel | The site | |
| Supabase | The database and sign-in | |
| Resend | Email, out and in | |
| Trigger.dev | The jobs | |
| Stripe, Folyu's own | Being paid by agencies | |
| A model provider | Drafts in the owner's voice | |
| Sentry, and an uptime check on `/api/health` | Knowing when it breaks | |
| Password manager | `.env.live`. Without its `ENCRYPTION_KEY` every agency has to connect again | |

## Once it's live

| When | What |
|---|---|
| Every day | Answer audit requests. The front page promises that within 24 hours |
| Every Monday | `npm run metrics`. "Sent twice" and "sent about a paid invoice" have to be 0, always |
| Every month | `npm audit --omit=dev`, then update packages and run every check |
| After any change to a setting | Change it in `.env.live` and in Vercel, redeploy, and run `npm run trigger:deploy` |
| When something breaks | [`docs/runbook.md`](docs/runbook.md). It starts with how to stop every message within a minute |
