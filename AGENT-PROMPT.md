# Take over Folyu

You are continuing work that earlier agents built and verified. This workspace is the whole project — nothing outside it is needed. Everything you must follow is written in the files below; this prompt only orients you and says what those files can't.

## What Folyu is

An app for agencies and studios: it reads their late Stripe invoices, drafts a follow-up for each one, and sends it only after the owner approves. Every client has a Dial (VIP, Standard, Auto) saying how much may go out without the owner. Agencies pay $39 a month. **Version 1 is built and fully tested. It is not live.**

The workspace:

| Path | What it is |
|---|---|
| `folyu/` | The app. Everything else in this prompt lives here. |
| `folyu-history.bundle` | The full git history of `folyu/`. Attach it first (below). |
| `archive/` | The two old page designs. Unused; delete whenever. |
| `uploads/` | The original PRD and the reference images the owner sent. |
| `REPO-SETUP.md` | How to attach the history and push the repository to a remote host. |

## Read these first, in order

1. **`folyu/handover.md`** — where it stands, what is decided, what is still open, what will surprise you. This is the baton; treat its "Decided" section as final and its "Still open" table as questions for the owner.
2. **`folyu/AGENTS.md`** — ten rules that must never break, and the check line you run before saying anything is done. One page.
3. **`folyu/README.md`** — how to run it in 15 minutes with no accounts, and every command.
4. **`folyu/architecture.md`** — §1–6 for the folders, §5 for which way imports may point, §14 for where new code goes.
5. **`folyu/docs/`** — `prd.md` (what to build and why), `design.md` (how it looks and talks), `launch.md` (the way to the first agency), `runbook.md` (when something breaks).

If the owner asks for something those guides rule out, ask rather than guess.

## Where things stood on 23 December 2026

- **Every check passes on the committed tree:** `npm run typecheck`, 109 unit + 103 database + 30 browser tests (242 in all), `npm run build`, and `npm audit --omit=dev` with 0 findings. The last full run finished at 23:38 UTC that day. `.github/` runs the same checks on a push.
- **Not live.** Never run against a real Stripe account, a real inbox or a real host. No outside account exists yet — the list is in `handover.md` under "Accounts".
- **Two owner decisions are recorded** in `handover.md` under "Decided": the name is **Folyu** (not FOLYO), and the company is **registered in Nigeria**. The consequence: a Nigerian company cannot open a standard Stripe account — Stripe lists Nigeria as an "Extended network" country and points to Paystack — so Folyu's own billing must eventually use one of the two routes in PRD §14: a US company through Stripe Atlas, or Paddle as the seller. Agencies' own Stripe keys are unaffected; Folyu only reads them.
- **Five decisions are still open** (`handover.md`, "Still open"): trial length, pasted key vs Stripe App, renaming *Standard* to *Direct*, the headline, and whether the logo may move on the site. These belong to the owner — ask, don't decide.
- **The front page is done and checked** at desktop, tablet and upright-phone sizes, on phones held sideways, and with scripts off. Its known rough edges are at the end of this prompt.

## Set up on this machine

```bash
# 1. Attach the git history (safe to run even if folyu/ already has a working .git).
cd folyu
if ! git log -1 >/dev/null 2>&1; then
  git clone ../folyu-history.bundle .attach
  mv .attach/.git . && rm -rf .attach && git remote remove origin
fi
git status -sb        # expect: clean tree on 'main', HEAD = abd4a00

# 2. Install. Node 24 is required (.nvmrc); older versions fail in odd ways.
npm install
npx playwright install chromium-headless-shell    # once, for the browser tests

# 3. Run it.
npm run stack
# Folyu:            http://localhost:3000
# The pretend world: http://localhost:3000/world   (mailbox, Stripe, clock)
# Sign in with any email; the link arrives in the mailbox on /world.
```

To put the repository on a remote host (GitHub or similar) so the checks run on every push, follow `REPO-SETUP.md` beside this file.

`node_modules/`, `.local/` and the built front page (`frontend/public/landing/`) are not part of the download — install and build recreate them. Any earlier local data (sign-ups, test invoices) is gone; start fresh. `npm run stack -- --fresh` wipes `.local` — never run it on data you want to keep.

## Before saying any change is done

```bash
npm run typecheck && npm test && npm run test:db && npm run build && npm run test:e2e
```

Typecheck, unit and database take about two minutes. Build and the browser tests take 10–15 with nothing else running: stop other servers first (a stray `next-server` makes them 3–5× slower until they fail on timeouts). Details and per-file shortcuts are in `AGENTS.md` and `README.md`.

## How to work

- Make all changes inside `folyu/`, and commit as you go. Match the history's style: short, plain sentences ("Tests wait until a page listens").
- The front page lives in `folyu/frontend/landing/`; `npm run landing` rebuilds it into `frontend/public/landing`. After that, restart a running app or it serves the page without styles.
- Money, the name, going live, and the five open decisions: ask the owner first.
- Never run `npm audit fix --force`.

## Known rough edges on the front page

Measured and unfixed; none of them blocks anything. Fix them if the owner asks, and add a test for each.

1. **Footer on very short landscape phones** (844×390, 320×460): the height-saving rules only apply up to 640 px wide, so those two sizes were never re-measured after the last fix and are probably still too tall.
2. **Every script blocked** (including the `plain.js` fallback): three `.stills img` pictures in "How it works" stretch the page to about 570 px in a 390 px window. Measured on an older build; it may still happen.
3. **A pale strip under the audit bar:** once the sticky bar scrolls away, a thin sliver of its background can linger at the top edge of the footer.
4. **`COMPANY_ADDRESS` is read two ways:** the front page's build turns `|` and line breaks into commas (`frontend/landing/`), while `frontend/src/app/(folyu)/(site)/layout.tsx`, `who.tsx` beside it, and `backend/src/integrations/email/owner-mail.ts` print it exactly as written. Make them consistent when you touch them. The three settings only appear once `SUPPORT_EMAIL`, `COMPANY_LEGAL_NAME` and `COMPANY_ADDRESS` are set at build time.

## Not proven yet (also in `handover.md`)

The app has never run on a real host or with real accounts, and the 3D front page has only been seen in a test browser, never on a real phone. The first real Stripe connection, the first real send and a backup restore are all things only live accounts can show — `docs/launch.md` step 9 lists them.
