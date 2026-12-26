# Launch: what only you can do

The site and the jobs are built, and tested against stand-ins for Stripe, email and sign-in. What's left needs your name, your money or your accounts. Do it in this order. `npm run launch:check` tells you at any moment what's still missing.

On Windows PowerShell, PowerShell blocks `npm.ps1` by default. Use `npm.cmd` (and `npx.cmd`) for every command here, or allow local scripts for your user with `Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned`.

**What it costs:** the `getfolyu.xyz` domain is registered, for about $1.50 the first year, and nothing else at first. Fly.io's Free plan gives $5 of usage a month once you add a card (one 512 MB machine is about $3.69), but go over it and the whole month bills at the paid rate. Supabase's Free plan has no backups; Trigger.dev's Free plan gives $5 of run credit and stops the jobs when it runs out; Outbox Stack's Free plan sends 3,000 emails a month at 150 a day, then credit packs. PRD §14 has the sums.

---

## 1. Decide first, because it can take days

| | Why it can't wait |
|---|---|
| **Ask a trademark lawyer about the name.** FOLYO, one letter away, is registered in the US for cloud software (number 8294046). Ask about the dial in the logo at the same time | Changing the name costs little now and a lot once agencies know it |
| **Have a lawyer read the terms and the privacy page** (`/terms`, `/privacy`), and check that you can keep the promises listed below | They describe what the app really does, but I'm not a lawyer |
| **Choose the billing route:** a US company through Stripe Atlas, or Paddle as the seller | Only for charging money. Folyu runs without it: everything is free and trials don't end until billing is on |

**What the site promises in your name:**

- A personal audit within 24 hours for everyone who fills in the form on the front page.
- 30 days' notice before a price goes up or Folyu closes.
- An answer within 30 days to anyone who asks about their data.
- Everything of a deleted workspace gone at once, and gone from backups within 30 days. An audit request goes after 12 months if that person never makes a workspace.
- If something goes wrong, you owe an agency at most what it paid you in the last 12 months.
- The companies that handle data are the ones the privacy page names. It adds Stripe, Sentry, Google (when Google sign-in is on) and each configured model provider by itself once they're switched on. If you swap Fly.io, Supabase, Trigger.dev or Outbox Stack for another, change the page.

**Not required, but the PRD asks for it (§15):** two weeks doing the job by hand for a few agencies, to see whether they pay when cheaper tools exist. The form on the front page collects agencies for exactly that.

## 2. Put the code on GitHub

Make a new, empty, **private** repository on github.com. Then, in the `folyu` folder, where `package.json` is:

```
git init -b main
git add .
git commit -m "Folyu, first version"
git remote add origin https://github.com/YOUR-NAME/folyu.git
git push -u origin main
```

The checks in `.github/workflows` run by themselves from then on. They take about 20 minutes and need no settings.

## 3. Make one file with your settings

```
npm install
cp .env.example .env.live
```

`.env.live` never goes to GitHub. Fill it in as you go through the next steps. Two values you can set now:

- `APP_URL`: `https://getfolyu.xyz`.
- `ENCRYPTION_KEY`: run `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"` and paste what it prints. **Keep a copy in your password manager.** Without it no agency's Stripe key can be opened, and everyone has to connect again.

And who you are: `COMPANY_LEGAL_NAME`, `COMPANY_ADDRESS`, `SUPPORT_EMAIL` and `LEADS_TO`. Use `admin@getfolyu.xyz` for the last two; the owner forwards that mailbox to their own inbox. US email law wants a real postal address in our own emails too. A PO box is fine. Requests from the form on the front page are emailed to `LEADS_TO`, or else `SUPPORT_EMAIL`.

Set `ADMIN_EMAILS` to the sign-in address or addresses you will use for `/admin`; `admin@getfolyu.xyz` is the example. The admin view is read-only, and only those addresses can open it.

## 4. Supabase: the database and sign-in

1. Make a project. Pick a region on the US East Coast, next to Fly.io's default `iad`. The **Free** plan is fine for the first month or two: it has no backups, so run a weekly `pg_dump` (`docs/runbook.md`), and it pauses after a week without activity; the jobs every minute keep it awake. Move to Pro when real agencies depend on it.
2. **Connect** (top of the page), **Transaction pooler**: copy it to `DATABASE_URL` and put your database password in. Use the pooler host, not the Direct connection (`db.<project-ref>.supabase.co`): the app needs port 6543 and the pooler. This password is separate from the API keys below; if you lost it, reset it under **Database Settings**. Characters like `&`, `#` or `?` in the password have to be percent-encoded, so a password of letters and digits is easiest.
3. **Settings → API Keys.** Open the **Publishable and secret API keys** tab. Copy the project URL and the **publishable key** (`sb_publishable_…`), then create or copy a **secret key** (`sb_secret_…`) into `SUPABASE_SECRET_KEY`. The secret key is server-only and bypasses row-level security. If your project only shows the legacy `anon`/`service_role` keys, create the new API keys on that tab first. Supabase is retiring the legacy keys in early 2027.
4. Leave *Allow new users to sign up* on. You don't have to set up Supabase's own email: Folyu sends the links itself. The first sign-in with an address in `ADMIN_EMAILS` makes that account and lands on `/admin`.
5. *Optional, Google sign-in:* give Supabase a Google OAuth **Web application** client. In Google Cloud, create the OAuth consent screen for Folyu (External, authorised domain `getfolyu.xyz`), then create a Web application client with:
   - **Authorized JavaScript origins:** `https://getfolyu.xyz` (and `http://localhost:3000` for local work)
   - **Authorized redirect URI:** the **Callback URL** shown on Supabase's Google provider, `https://<project-ref>.supabase.co/auth/v1/callback`

   Copy the **Client ID** and **Client Secret** into Supabase → **Authentication → Providers → Google**, switch it on, and save. Leave **Skip nonce checks** and **Allow users without an email** off. In **Authentication → URL Configuration**, set the Site URL to `https://getfolyu.xyz` and add `https://getfolyu.xyz/sign-in/google` to the redirect URLs. Then set `GOOGLE_SIGN_IN=1` in `.env.live` and redeploy.

Then: `npm run db:migrate`

## 5. Outbox Stack: email

1. Under **API keys & SMTP**, create three keys and put each in its place: **Folyu production** (Sending only, Send from `mail.getfolyu.xyz`) goes in `.env.live` as `OUTBOX_API_KEY`; **Folyu setup** (Full access) is for the Outbox dashboard and setup only, so keep it in your password manager and never in `.env.live`; **Folyu smoke test** (Test: sends nothing) is optional and never for the live app. A Test key starts `mk_test_` and delivers nothing. `npm run launch:check` refuses a test key and a full-access key.
2. Under **Domains**, add `mail.getfolyu.xyz` for sending and add the DNS records it shows. Wait until it is verified. Outbox Stack reviews a new sender in about one working day after that.
3. In the sending settings, switch **open and click tracking off**. The privacy page says we don't track.
4. Add `reply.mail.getfolyu.xyz` as a receiving hostname (**Receive replies**). Outbox only accepts `mail.getfolyu.xyz` or a name ending in `.mail.getfolyu.xyz`, so this is the one to use. Add the MX record Outbox shows: `inbound-smtp.eu-west-2.amazonaws.com`, priority 10. The root domain's MX records must never point at Outbox Stack: `mail.` and `reply.mail.` are dedicated to it, and your own mail stays at your own mailbox.
5. Add a TXT record yourself. Name: `_dmarc.getfolyu.xyz`. Value: `v=DMARC1; p=none; rua=mailto:admin@getfolyu.xyz`. Gmail and Yahoo want it.
6. In **Developer tools → Webhooks**, add a webhook to `https://getfolyu.xyz/api/webhooks/outbox`. Set **Receives** to **Live events (real email)** and leave every event box unticked. Outbox's page says that gets everything; tick only the visible boxes and you will miss `email.received`, which Folyu needs for replies. Folyu handles `email.received`, `message.bounced`, `message.complained`, `message.suppressed` and `message.failed`; it ignores the rest. Its signing secret goes in `OUTBOX_WEBHOOK_SECRET`.
7. Set `FROM_ADDRESS=reminders@mail.getfolyu.xyz` and `REPLY_DOMAIN=reply.mail.getfolyu.xyz` in `.env.live`.

New domains get into spam folders easily. Send a few dozen messages a day in the first two weeks, not hundreds.

## 6. Trigger.dev: the jobs

1. Make a project. Its ref goes in `TRIGGER_PROJECT_REF`; this repository's is `proj_jxeotsdtvtapywhkwqcv`. The **Free** plan gives $5 of run credit a month; when it runs out, the jobs stop until the next month, so look at the usage every Monday (`docs/runbook.md`).
2. Make an API key in the **Production** environment with **Trigger only** access, and set it to **never** expire. The default is 90 days. After that Folyu would still work, but an inbox would take up to a minute longer to show what's new, and nobody would know why. It goes in `TRIGGER_SECRET_KEY` in `.env.live`. It starts with `tr_prod_`.
3. For local work, run `npx trigger.dev@latest login` once. Then `npm run trigger:dev` starts the worker from `backend/`, and the dev environment's dashboard lists the tasks. To let the app on your machine trigger them, put the **Dev** key (starts `tr_dev_`) in `frontend/.env.local` as `TRIGGER_SECRET_KEY`, along with `TRIGGER_PROJECT_REF`. Keep the production key in `.env.live` only.

## 7. Fly.io: the site

1. Install `flyctl` and sign in. Use your **personal** organization: it's the only one on the Free plan. Add a card, which gives the $5 of monthly usage; without one, a machine stops after five minutes.
2. If `getfolyu` is taken as an app name, pick another and change `app` at the top of `fly.toml`. Then make the app with that name: `fly apps create getfolyu` (or the name you chose).
3. `npm run deploy`. It puts `.env.live` on Fly, passes the public settings and the model's settings to the build, and runs `fly deploy --ha=false`. That last flag matters: a second machine would use up the $5. The image comes from `Dockerfile` at the top of the repository.
4. Add your domain: `fly certs add getfolyu.xyz` prints the DNS records to add at your registrar. If it says the app has no public IPs, run `fly ips allocate` first. Then `fly certs check getfolyu.xyz`.
5. `npm run trigger:deploy`. The first time it opens a page to sign in. It gives the jobs their settings from `.env.live`.
6. `npm run launch:check`. Everything you want should have a tick.

From this moment the front page is public. Anyone can ask for an audit, which you've promised within 24 hours, and anyone can start a trial.

**After any change to a setting:** change `.env.live`, run `npm run deploy`, and run `npm run trigger:deploy`. The app and the jobs each have their own copy.

## 8. When you want more

| | Set | Then |
|---|---|---|
| **Charge money** | Your own Stripe account: `STRIPE_SECRET_KEY` | `npm run billing:setup` makes the prices and the founder coupon. Add a webhook to `https://getfolyu.xyz/api/webhooks/stripe` (`launch:check` lists its events) and set `STRIPE_WEBHOOK_SECRET`. Save the Customer portal settings once in Stripe. From then on trials end after 14 days, so tell whoever is already in. This company is registered in Nigeria, and Stripe doesn't open accounts for a Nigerian company (Nigeria is an "Extended network" country, pointed to Paystack), so use one of PRD §14's two routes |
| **Drafts in an owner's own voice** | Main: DeepSeek `LLM_BASE_URL=https://api.deepseek.com`, `LLM_MODEL=deepseek-flash`, `LLM_API_KEY`, `LLM_PROVIDER_NAME=DeepSeek`. Fallback: OpenAI `LLM_FALLBACK_BASE_URL=https://api.openai.com/v1`, `LLM_FALLBACK_MODEL=gpt-6-luna`, `LLM_FALLBACK_API_KEY`, `LLM_FALLBACK_PROVIDER_NAME=OpenAI` | Switch off training on your data at both providers. After `npm run deploy` the front page promises "Drafts in your voice" and the privacy page names both providers when the fallback is set. The main model is tried first; the fallback only if it fails or its draft breaks a rule; then the written template. Until the main key is set everyone gets the templates, and the front page says "Drafts in four tones" |
| **Alerts** | `SENTRY_DSN` | In Sentry, send yourself an email for anything tagged `alert: yes` |
| **Know when it's down** | Any uptime service, on `https://getfolyu.xyz/api/health` | It turns red when the database is gone, or when syncs or messages are stuck |

## 9. Try it yourself with real accounts

I couldn't test these without your accounts. Allow an hour or two.

- [ ] **Connect a Stripe account.** Your own live one with two small invoices to yourself is simplest, because Folyu can only read. Without one, run `npm run dev` on your own machine against a Stripe test account (it reads `frontend/.env.local`); the live site refuses test keys. Does *Open Stripe* open the key page with the name and three permissions filled in? Stripe doesn't document that link. If it doesn't work, the written steps beside it do, and the link is in `frontend/src/lib/stripe-links.ts`.
- [ ] **Paste a key that can write,** on purpose. Folyu must refuse it, and nothing may change in that Stripe account. It checks by asking Stripe to change an invoice that doesn't exist.
- [ ] **Compare the inbox with Stripe:** the same open invoices, the same amounts.
- [ ] **Send yourself a real message** to Gmail, Outlook and Apple Mail. Is it in the inbox and not in spam? Do the links work?
- [ ] **Reply from each of them.** Does the invoice pause, and does the reply reach the address you set in Settings, with the client as Reply-To? Then switch on an out-of-office answer and check that it doesn't pause or forward.
- [ ] **Pay a test invoice** from the client page.
- [ ] **Sign in with the address in `ADMIN_EMAILS`** and open `/admin`. It should show every workspace and its live activity, and nothing you do there should change one.
- [ ] **If Google sign-in is on, use Continue with Google.** Confirm the email that arrives is the one you expected. For the admin, that email must also be in `ADMIN_EMAILS`.
- [ ] **Restore a backup or a `pg_dump`** once, into a new project (`docs/runbook.md`).

## 10. Let the first agencies in

1. Start with two or three you know. Everyone begins in Test Mode, where every message goes to them and not to their clients.
2. Sit with each of them on their first Monday.
3. Run `npm run metrics` every Monday. It prints every measure in PRD §16 and says when to act:

| Measure | In the report under | Act when |
|---|---|---|
| Approved a message within a day of connecting, minutes to set up | Getting started | Under 50%, over 10 minutes |
| Dollars that came in after a message, promises kept | Worth it | Under $1,000 a workspace |
| Still paying after a month | Staying | Under 60% |
| Sent by the Dial, drafts edited, minutes a week in the inbox | Using it | Over 60% edited, over 20 minutes |
| Answered on the page or by reply | Clients | Most reply |
| Bounces, complaints, sent twice, sent about a paid invoice | Safety | **The last two: anything above 0. Set `STOP_SENDING` and look** |

If something goes wrong, `docs/runbook.md` starts with how to stop every message within a minute.
