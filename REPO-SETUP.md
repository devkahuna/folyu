# Repo setup guide

How to turn the downloaded workspace into a working git repository, and how to put it on a remote host so the checks run on every push. For what the project is and how to work in it, see [`AGENT-PROMPT.md`](AGENT-PROMPT.md). For installing and running the app itself, see [`folyu/README.md`](folyu/README.md).

## What you have

| Path | Part of the repo? | What it is |
|---|---|---|
| `folyu/` | yes — the repository itself | The app, every file committed, but no `.git` yet |
| `folyu-history.bundle` | it *is* the history | All 11 commits; newest `abd4a00`, "The name and the company's country, decided" |
| `archive/`, `uploads/` | no | The old page designs and the original PRD. Never committed |
| `AGENT-PROMPT.md`, `REPO-SETUP.md` | no | Notes for whoever takes over. Keep them beside the repo |

## 1. Attach the history

Run from the workspace root. Safe to repeat — if `folyu/` already has a working `.git`, it does nothing.

```bash
cd folyu
if ! git log -1 >/dev/null 2>&1; then
  git clone ../folyu-history.bundle .attach
  mv .attach/.git . && rm -rf .attach && git remote remove origin
fi
git status -sb        # expect: clean tree on 'main', HEAD = abd4a00
git log --oneline     # expect: 11 commits
```

## 2. Install, then run every check once

Node 24 is required (`.nvmrc` says so; older versions fail in odd ways).

```bash
npm install
npx playwright install chromium-headless-shell    # once, for the browser tests
npm run typecheck && npm test && npm run test:db && npm run build && npm run test:e2e
```

About two minutes for the first three, 10–15 for the last two with nothing else running. Green here means the repository is exactly in the state the previous session left it.

## 3. Put it on a remote host

A **private** repository is recommended — the PRD, pricing and strategy live in these commits. Create an empty repository first (no README, no `.gitignore`: you already have both). When GitHub asks for a description, use this — it fits the 350-character limit and follows the public-wording rules in `folyu/docs/design.md` §12:

> Invoice follow-ups you approve. Folyu reads an agency's late Stripe invoices, drafts a follow-up for each one, and sends it once the owner approves. Every client has a Dial for how much goes out unattended.

Then pick one:

**With the GitHub CLI** (`gh`, already signed in):

```bash
cd folyu
gh repo create folyu --private --source=. --remote=origin --push
```

**By hand:**

```bash
cd folyu
git remote add origin https://github.com/YOUR-NAME/folyu.git
git push -u origin main
```

Any other host is the same shape: add the remote, push `main`. Keep `folyu-history.bundle` until the remote has accepted the push — after that it's only an offline backup.

Optional, with the GitHub CLI — the topics make the repo findable later:

```bash
gh repo edit YOUR-NAME/folyu --description "Invoice follow-ups you approve. Folyu reads an agency's late Stripe invoices, drafts a follow-up for each one, and sends it once the owner approves. Every client has a Dial for how much goes out unattended." \
  --add-topic stripe --add-topic invoicing --add-topic nextjs --add-topic postgres --add-topic saas
```

## 4. What the first push runs

`.github/workflows/checks.yml` runs on every push to `main` and every pull request. It needs no secrets: everything outside Folyu is played by `dev/`.

`npm ci` → typecheck → 109 unit → 103 database → build → the 30 browser tests (Playwright installs its own Chromium) → `npm audit --omit=dev --audit-level=high`.

That is the same check line as step 2, so a green local run means a green push. Expect 10–15 minutes. When something fails, the screenshots and traces are uploaded as an artifact named `what-went-wrong`.

## 5. What never goes into the repository

`.gitignore` already refuses all of these — don't override it with `git add -f`:

- `.local/` — the local stack's database and data.
- `.env` and `.env.*` — including `.env.live`, the live settings. That file belongs in a password manager, not in git; without its `ENCRYPTION_KEY` every agency would have to connect again.
- `node_modules/`, `.next/`, `frontend/public/landing/` (it's built by `npm run landing`), `test-results/`.

If a secret ever lands in a commit, rotate it — deleting the file later does not remove it from history.

## 6. Day to day

- Work inside `folyu/`, commit on `main`, messages in the style of the existing ones: short and plain ("Tests wait until a page listens").
- Before saying a change is done, run the check line in [`folyu/AGENTS.md`](folyu/AGENTS.md).
- On a new machine, clone the remote instead of attaching the bundle: `git clone https://github.com/YOUR-NAME/folyu.git`.
- To change what CI runs, edit `.github/workflows/checks.yml` and keep it equal to the local check line.
