# Launch: what only you can do

The site and the jobs are built, and tested against stand-ins for Stripe, email and sign-in. What's left needs your name, your money or your accounts. Do it in this order. `npm run launch:check` tells you at any moment what's still missing.

**What it costs:** about $75 a month for hosting (Supabase $25, Vercel $20, Resend $20, Trigger.dev $10), and a domain. PRD §14 has the sums. All four have free plans that are fine for trying things out, but not for real agencies: Supabase's has no backups, and Vercel's doesn't allow commercial use.

---

## 1. Decide first, because it can take days

| | Why it can't wait |
|---|---|
| **Ask a trademark lawyer about the name.** FOLYO, one letter away, is registered in the US for cloud software (number 8294046). Ask about the dial in the logo at the same time | Changing the name costs little now and a lot once agencies know it |
| **Register the domain,** getfolyu.com if it's still free | Everything below hangs on it |
| **Have a lawyer read the terms and the privacy page** (`/terms`, `/privacy`), and check that you can keep the promises listed below | They describe what the app really does, but I'm not a lawyer |
| **Choose where your company is registered** | Only for charging money. Folyu runs without it: everything is free and trials don't end until billing is on |

**What the site promises in your name:**

- A personal audit within 24 hours for everyone who fills in the form on the front page.
- 30 days' notice before a price goes up or Folyu closes.
- An answer within 30 days to anyone who asks about their data.
- Everything of a deleted workspace gone at once, and gone from backups within 30 days. An audit request goes after 12 months if that person never makes a workspace.
- If something goes wrong, you owe an agency at most what it paid you in the last 12 months.
- The companies that handle data are the ones the privacy page names. It adds Stripe, Sentry and the model by itself once they're switched on. If you swap Vercel, Supabase, Trigger.dev or Resend for another, change the page.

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

- `APP_URL`: `https://getfolyu.com`, or whatever you registered.
- `ENCRYPTION_KEY`: run `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"` and paste what it prints. **Keep a copy in your password manager.** Without it no agency's Stripe key can be opened, and everyone has to connect again.

And who you are: `COMPANY_LEGAL_NAME`, `COMPANY_ADDRESS`, `SUPPORT_EMAIL`. US email law wants a real postal address in our own emails too. A PO box is fine. Requests from the form on the front page are emailed to `SUPPORT_EMAIL`, or to `LEADS_TO` if you set it.

## 4. Supabase: the database and sign-in

1. Make a project on the **Pro** plan. Pick a region on the US East Coast, next to where Vercel runs.
2. **Connect** (top of the page), **Transaction pooler**: copy it to `DATABASE_URL` and put your database password in. Characters like `&`, `#` or `?` in the password have to be percent-encoded, so a password of letters and digits is easiest.
3. **Settings, API Keys:** copy the project URL, the publishable key and the secret key.
4. Leave *Allow new users to sign up* on. You don't have to set up Supabase's own email: Folyu sends the links itself.
5. *Optional, Google sign-in:* switch Google on under **Authentication**, add `https://your-domain/sign-in/google` to the redirect URLs, and set `GOOGLE_SIGN_IN=1`.

Then: `npm run db:migrate`

## 5. Resend: email

1. Add two domains, `mail.your-domain` for sending and `reply.your-domain` for receiving. Switch **receiving** on for the second. Add the DNS records Resend shows.
2. Add one more TXT record yourself. Name: `_dmarc.your-domain`. Value: `v=DMARC1; p=none; rua=mailto:you@your-domain`. Gmail and Yahoo want it.
3. Leave open and click tracking **off**. The privacy page says we don't track.
4. Make an API key with **Full access**. "Sending access" can't read clients' replies.
5. Add a webhook to `https://your-domain/api/webhooks/resend` with these events: `email.received`, `email.bounced`, `email.complained`, `email.suppressed`, `email.failed`. Its signing secret is `RESEND_WEBHOOK_SECRET`.

New domains get into spam folders easily. Send a few dozen messages a day in the first two weeks, not hundreds.

## 6. Trigger.dev: the jobs

1. Make a project. Its ref goes in `TRIGGER_PROJECT_REF`.
2. Make an API key in the **Production** environment with **Trigger only** access, and set it to **never** expire. The default is 90 days. After that Folyu would still work, but an inbox would take up to a minute longer to show what's new, and nobody would know why. It goes in `TRIGGER_SECRET_KEY`.

## 7. Vercel: the site

1. Import the GitHub repository. Under **Root Directory** choose `frontend`. Leave everything else as it is: Vercel sees that it's Next.js, and takes the `backend` and `shared` folders along by itself.
2. Paste the whole of `.env.live` into **Environment Variables**, for Production.
3. Deploy, then add your domain.
4. `npm run trigger:deploy`. The first time it opens a page to sign in. It gives the jobs their settings from `.env.live`.
5. `npm run launch:check`. Everything you want should have a tick.

From this moment the front page is public. Anyone can ask for an audit, which you've promised within 24 hours, and anyone can start a trial.

**After any change to a setting:** change `.env.live`, change it in Vercel and redeploy, and run `npm run trigger:deploy`. The app and the jobs each have their own copy.

## 8. When you want more

| | Set | Then |
|---|---|---|
| **Charge money** | Your own Stripe account: `STRIPE_SECRET_KEY` | `npm run billing:setup` makes the prices and the founder coupon. Add a webhook to `https://your-domain/api/webhooks/stripe` (`launch:check` lists its events) and set `STRIPE_WEBHOOK_SECRET`. Save the Customer portal settings once in Stripe. From then on trials end after 14 days, so tell whoever is already in. This company is registered in Nigeria, and Stripe doesn't open accounts for a Nigerian company (Nigeria is an "Extended network" country, pointed to Paystack), so use one of PRD §14's two routes |
| **Drafts in an owner's own voice** | `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL`, from any provider with the chat-completions format | Switch off training on your data there, and set `LLM_PROVIDER_NAME`. After the next deploy the front page promises "Drafts in your voice" and the privacy page names the provider. Until then everyone gets the written templates, and the front page says "Drafts in four tones" |
| **Alerts** | `SENTRY_DSN` | In Sentry, send yourself an email for anything tagged `alert: yes` |
| **Know when it's down** | Any uptime service, on `https://your-domain/api/health` | It turns red when the database is gone, or when syncs or messages are stuck |

## 9. Try it yourself with real accounts

I couldn't test these without your accounts. Allow an hour or two.

- [ ] **Connect a Stripe account.** Your own live one with two small invoices to yourself is simplest, because Folyu can only read. Without one, use a test account on a Vercel preview, with the settings pasted for Preview too: the live site refuses test keys. Does *Open Stripe* open the key page with the name and three permissions filled in? Stripe doesn't document that link. If it doesn't work, the written steps beside it do, and the link is in `frontend/src/lib/stripe-links.ts`.
- [ ] **Paste a key that can write,** on purpose. Folyu must refuse it, and nothing may change in that Stripe account. It checks by asking Stripe to change an invoice that doesn't exist.
- [ ] **Compare the inbox with Stripe:** the same open invoices, the same amounts.
- [ ] **Send yourself a real message** to Gmail, Outlook and Apple Mail. Is it in the inbox and not in spam? Do the links work?
- [ ] **Reply from each of them.** Does the invoice pause? Then switch on an out-of-office answer and check that it doesn't. Write what you find in the table in `README.md`.
- [ ] **Pay a test invoice** from the client page.
- [ ] **Restore a backup** once, into a new project (`docs/runbook.md`).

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
