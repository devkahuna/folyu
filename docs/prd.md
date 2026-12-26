# Folyu product requirements (PRD)

**Invoice follow-ups you approve, for agencies and consultancies that bill through Stripe**

- **Version:** 1.1, 22 December 2026. Replaces v1.0 of 21 December, and idea 6 ("PromptPay") in the startup-ideas brief.
- **Owner:** solo founder, AI and software engineer
- **Build:** six part-time weeks at 20 to 30 hours a week, after a two-week validation sprint
- **Readers:** the founder, and the AI coding agent that builds from the prompts in §19

Section numbers match v1.0, and Appendix C lists what changed. Facts about rivals, Stripe and prices come from each company's own pages, read on 22 December 2026, unless the text says otherwise.

**Words used here.** An *owner* runs the agency and pays for Folyu. A *client* owes the agency money; the code calls them `Customer`, as Stripe does. A *message* is one email about one invoice; the code calls it a `Touch`. The *Dial* is a client's setting: VIP, Standard or Auto. The *client page* is what a client opens from a message.

## Decisions for you

The spec can be built as it stands. These seven points are yours to settle.

| # | Question | What the spec assumes | Suggested |
|---|---|---|---|
| 1 | FOLYO, one letter away, became a registered US trademark for cloud software on 9 June 2026 (§0) | The name stays Folyu | Have a trademark lawyer check before the landing page goes live |
| 2 | Five rivals that read Stripe have a free plan or cost $7 to $19 a month (§2) | $39 a month, $290 a year, $29 for the first 50, and a 14-day trial | Keep $39 for the concierge test, show owners the cheaper tools, and see who still pays (§15). Make the trial 30 days (§14) |
| 3 | How do owners connect Stripe? (§13) | They paste a read-only key | A one-click Stripe App, unless owners in the concierge test are happy to paste a key. Prompt P03-B is ready |
| 4 | Where will Folyu's own company be registered? Stripe doesn't open accounts in every country (§14) | A country Stripe supports | Settle it before P09, or before P03-B if you choose the app |
| 5 | Should a client's reply pause the chase in v1? (§6) | Yes. v1.0 left replies for v1.1 | Keep it |
| 6 | "Standard" is both a Dial setting and a tone, so one inbox card can show it with two meanings (§9) | Unchanged | Rename the tone "Direct" |
| 7 | The landing headline and the tagline each resemble a rival's (§11) | Unchanged | Keep the tagline and change the headline |

---

## 0. Name and domains

**Folyu**, said *FOL-yoo*, from "follow up" and "you". Final by founder decision, 21 December 2026.

- Always write it with a capital F, and show the tagline "Invoice follow-ups you approve" the first time it appears. Flowlu, project and invoicing software that also markets to agencies, looks and sounds close.
- **Trademark.** The US Patent and Trademark Office shows [FOLYO registered on 9 June 2026](https://tsdr.uspto.gov/statusview/sn99497136), number 8294046, to Phanco, LLC, for subscription cloud software that gives access to other companies' AI tools. That is one letter from Folyu, and both are cloud software, so a conflict is possible. A search for FOLYU itself and a company-name search are still to do.
- **Proposed:** do the trademark check before the landing page goes live. v1.0 had it before public launch. A new name is cheap now and expensive once owners know this one.
- **Ruled out:** PromptPay ([a live invoicing app](https://promptpayapp.com/pricing) for the same buyers, Thailand's payment network, and a [Stripe payment method](https://docs.stripe.com/payments/promptpay)), Folyo (the trademark above, [invoicing for Canadian contractors](https://folyo.ca/) and [website leads for US agencies](https://folyo.me/)), and Foloyu (an online store and a Georgia company).
- **Domains.** getfolyu.xyz is registered and is used for the site, sender and reply addresses, and client pages: `mail.getfolyu.xyz` sends, `reply.mail.getfolyu.xyz` receives, and `admin@getfolyu.xyz` is the support mailbox the owner forwards. The root domain's MX records must never point at Outbox Stack: `mail.` and `reply.mail.` are dedicated to it. The `.xyz` address carries a deliverability risk (PRD §17).

## 1. Summary

**Problem.** Owners of agencies and consultancies with 3 to 15 people chase late payments themselves. They write awkward nudges, try to remember who promised what, and worry that automatic reminders will hurt client relationships. Stripe's own reminders are [email only](https://docs.stripe.com/invoicing/send-email), use one template however late the invoice is, and stop when the schedule runs out.

**Product.** Folyu reads the owner's open Stripe invoices and ranks the ones that need a nudge in a weekly **Money Inbox**. It drafts each message about the actual project, in the owner's voice, and the owner approves, edits, snoozes or skips it. Each client has an **Autonomy Dial** that decides how much goes out without a look. Firm and final messages always wait for the owner. A payment, a promise, a problem or a reply pauses the chase.

**Why Folyu.** Six products already read Stripe, draft messages and let the owner approve them, and a seventh has opened a waitlist (§2.2). Folyu is for the owner who would rather wait a week than upset a good client. Each client earns automatic nudges from its own record, firm messages never send themselves, and the client can answer in one click.

**Targets**

- $39 a month, $29 for the first 50 workspaces, and no percentage of what is collected.
- At most $3 per customer a month in variable cost. At today's published prices it comes to about $2.50 (§14).
- A gross margin of 90% or more. With the fixed bills included, that takes about 55 customers.
- The first paying customer comes from the concierge test, before the full product exists (§15).

## 2. Market

### 2.1 What we know

- **Late payment is normal for agencies.** In [Ignition's 2025 survey](https://www.ignitionapp.com/news/2025-agency-pricing-cashflow-report) of 273 US agencies, 71% said at least one invoice in four is paid late, and 84% spend 3 to more than 10 hours a month chasing. Ignition sells billing software, so treat it as a vendor's survey.
- **Businesses already pay to fix it.** [Chaser](https://www.chaserhq.com/pricing) starts at $259 a month, [Paidnice](https://www.paidnice.com/blog/invoice-chasing-software-stripe) at $69, and [DebtAgent](https://debtagent.ai/pricing) and [InvoiceSherpa](https://www.invoicesherpa.com/pricing) at $49.
- **Stripe's own reminders run out.** Paidnice's blog puts the limit at three emails. The payment link in a Stripe invoice email also [expires 30 days after the due date](https://docs.stripe.com/invoicing/hosted-invoice-page), so a client who finally gets round to paying has to request a fresh one.
- **Not known yet:** how many hours our exact owner spends chasing, and how much is overdue. Measure both in §15, and quote no figure of our own until then.

### 2.2 Direct rivals: they read Stripe and ask for approval

None of these seven was in v1.0.

| Product | Price a month | What can send without a look | Worth knowing |
|---|---|---|---|
| [Invoice Butler](https://www.invoicebutler.com/for/founders) | Free plan with no end date; business plan by quote | The owner chooses, "customer by customer". Disputes and large accounts come back to them | The strongest. Finds the right contact, drafts replies, tracks promised dates, 100+ integrations. Pitches the free plan to founders: "Right now the person chasing invoices is you" |
| [Collections Copilot](https://www.getcollectionscopilot.com/how-it-works) | Drafts free; sending $7 or $15 | Nothing, the first reminder or everything, "per-customer if you want" | The closest to Folyu. For solo Stripe users, installed in one click from Stripe's marketplace. A reply pauses the chase. Invoices already late at connection stay as drafts |
| [PaidBump](https://www.paidbump.com/) | $49 | Nothing | "Built for small agencies". Tone follows each client's payment record. Sends from the agency's domain |
| [PayPester](https://paypester.com/) | Free in beta | Nothing | For freelancers. One link opens Stripe's key page already filled in, and keys that can do more than read invoices are refused |
| [BumpPay](https://bumppay.app/) | $19, billed yearly | Nothing, or everything on autopilot | Still a waitlist. Stripe and QuickBooks |
| [Bump](https://bumppaid.com/) | Free for 3 clients; paid price not found | Nothing, everything after the first message to a client, or everything | Freelancers and agencies. Email and WhatsApp. Reads replies and tracks promises |
| [Squad](https://squad.so/use-cases/invoice-chaser) | [$99](https://squad.so/pricing), plus $10 for an email inbox | Routine reminders, once the owner says so. Large ones wait | A general AI teammate. Writes one reminder per client, from its own address |

### 2.3 Others an owner may compare

| Product | Price a month | Invoices come from | Worth knowing |
|---|---|---|---|
| Stripe's own reminders | Included with Stripe Invoicing | Stripe | What owners use today. They must be off while Folyu is on (§7, F1) |
| [DebtAgent](https://debtagent.ai/pricing) | $49, $149, $499 or $898; half that if paid yearly | CSV on every plan; QuickBooks or Xero from $499 | Has the nearest thing to our client page: pay, promise a date, dispute, or ask to stop. Written as debt-collection software |
| [Larkwell](https://larkwell.app/) | $29 or $79 | Uploaded files, or created in Larkwell | "Get paid. Keep the client." Final notices wait for approval, accounts start in test mode, Monday email, cash forecast |
| [SendDue](https://senddue.com/) | Free for 3 invoices; $9 for the first 25 customers, then $15 | Typed in or CSV | For studios and solo designers. Approval by default |
| [Trove](https://trove.works/) | $90, $185 or $410; from £65 in the UK | Stripe, Xero, QuickBooks or FreeAgent | For UK finance teams. Reminders go out on a schedule, and drafted replies wait for approval. Logs promised dates and disputes |
| [Paidnice](https://www.paidnice.com/) | From $69 | Xero or QuickBooks | Adds late fees and interest to the ledger. Softer reminders for key accounts, and a payment portal |
| [InvoiceSherpa](https://www.invoicesherpa.com/pricing) | $49, $99 or $199, plus 1% of payments | QuickBooks, Xero or Clio | The 1% comes to $7,200 a year on $60,000 a month |
| [PromptPay App](https://promptpayapp.com/pricing) | $19.99 or $39.99 | Its own invoicing | The owner has to move their invoicing into it |
| [Chaser](https://www.chaserhq.com/integrations/stripe) | $259, $779 or $1,169 | Xero, QuickBooks, Sage, NetSuite or Stripe | For finance teams. Has a payment portal |
| [Upflow](https://upflow.io/pricing) and [LedgerUp](https://www.ledgerup.ai/) | By quote | Stripe Billing, QuickBooks, NetSuite and others | For finance teams |

### 2.4 What this means for Folyu

- **Reminders, AI drafts, approval and a choice per client are no longer reasons to pick us.** Build them well, and lead with something else.
- **Lead with what no page we read offers together:** live Stripe invoices, a page where the client can answer, firm and final messages that always wait, and automatic nudges that follow each client's own payment record.
- **Show how, because others make the same promise.** "Get paid. Keep the client." is already Larkwell's line. The lock on firm messages and the client page are what prove ours.
- **The client page is the least contested part.** None of the seven direct rivals mentions one on the pages we read. Chaser and Paidnice have payment portals. DebtAgent's page also takes promises and disputes, but DebtAgent doesn't read Stripe invoices.
- **Free tools raise the hardest question:** why pay $39 when Invoice Butler costs nothing? §15 now puts it to owners directly.
- Leave "only", "first" and "nobody else" out of public copy, and read a rival's page again on the day you publish a comparison.

## 3. Target users

**Primary: the owner who chases.** Runs an agency or consultancy with 3 to 15 staff and $500,000 to $2 million in revenue. Emails invoices of $5,000 to $50,000 through Stripe Invoicing or Billing for the client to pay (`send_invoice`). May have a bookkeeper for month-end, but nobody who chases. Clients are businesses with accounts-payable contacts, purchase orders and set payment days. The pain peaks on Monday morning and at month-end. Can spend $39 a month without asking anyone. Found on Indie Hackers, in agency Slacks and Discords, and on r/freelance.

**Later:** solo consultants with five or more business clients, and studios that bill retainers through Stripe subscriptions with manual payment.

**Not for v1:** firms that start from QuickBooks or Xero, finance teams, anyone invoicing consumers (different rules and tone), and anyone who wants legal collections, credit reporting or legal threats.

## 4. Principles

1. **The owner approves, Folyu drafts.** We save the owner's judgment for where it counts.
2. **Relationships come before recovery.** A $20,000 client who pays in 40 days is worth more than one we chased away. Guardrails are features.
3. **Show what worked.** Every paid invoice shows which message came before the payment and what the owner did. Without that, nobody has a reason to renew. Say a payment came *after* a message, never *because of* it.
4. **Live truth or no send.** Folyu only writes about invoices that Stripe says are still open at that moment.
5. **Fixed rules decide whether and when anything sends.** The model only writes drafts. A draft goes out unseen only where the owner has set the Dial to allow it, and never when it is firm, final or large.
6. **Ten-minute setup, ten-minute Mondays.** If setup needs a webinar, or 25 open invoices take much more than ten minutes to review, we have built a finance tool by accident.

## 5. Features, in order of priority

### 5.1 Autonomy Dial: automatic nudges, earned client by client

- **VIP.** Every message waits for the owner. The three clients with the highest total invoiced start here.
- **Standard.** Everyone else starts here. Friendly nudges go out on their own once the owner has approved three for that client. Everything else waits.
- **Auto.** Friendly nudges and the follow-up go out on their own. Folyu suggests this when a client has paid at least four invoices on time or after the first nudge, and the owner confirms.

On every setting, firm and final messages wait, and so does anything over the amount limit. §9 has the full rules.

**Why it matters.** The owner's biggest fear is that automation will upset a client. The likeliest reason to leave is that the Monday inbox turns into a chore. The Dial answers both. Invoice Butler and Collections Copilot already let the owner choose per client. Their pages don't describe a setting that follows the client's own payment record, or a promise that firm and final messages always wait.

### 5.2 Monday Money Inbox: one ranked queue

One screen, refreshed weekly and whenever the owner opens it, with every invoice that needs a message, grouped by client, most pressing first. FR-03 has the formula. A Monday email brings the owner to it.

Each card shows the client and Dial setting, the project from the invoice's line items, the amount, days late, the last message, who the next one goes to, and the draft. There are four actions, **Approve, Edit, Snooze** and **Skip** ("I handled it"), also on the A, E, S and K keys. Friendly nudges can be approved in bulk.

*Design target: a first-time owner clears 15 cards in under 10 minutes.*

### 5.3 Drafts about the project, in the owner's voice

Folyu writes from the invoice's line items ("Phase 2 brand identity"), the amount and due date, how the client usually pays, the messages so far, the chosen tone (Friendly, Standard, Firm or Final), and three to five past emails the owner pastes in during setup.

- A template says: "Reminder: invoice #1042 of $6,800 is overdue."
- Folyu says: "Hi Dana, bumping invoice #1042 for the Phase 2 identity work ($6,800, due 12 days ago). Your team usually pays us around the 20th. Is anything blocked on your end that I can clear?"

The owner can change any draft in place. If the model fails, or a draft breaks the rules in §10, a written template takes its place. Short SMS versions come in v1.1.

### 5.4 Client page: pay, promise or raise a problem

Every message links to a private page with no login, in the agency's own branding. The client can choose:

- **Pay invoice.** Folyu fetches the current Stripe link at that moment, because Stripe's links expire 30 days after the due date and our final message goes out on day 35.
- **Pick a date to pay.** The chase pauses until then.
- **Send me the PO or paperwork.** The chase pauses and the owner gets a task.
- **There's a problem with this invoice.** The chase pauses until the owner has dealt with it. The hint in the text box also covers invoices already paid another way.

A separate link at the foot of each message stops reminders to that address.

Answers arrive as cards in the same inbox: "Acme promised $4,200 by Friday, January 15. If it hasn't arrived by Monday, we'll draft the next message."

### 5.5 Test Mode and safety net

Every workspace starts in Test Mode, where messages go to the owner and never to a client. Anything on its way out waits 15 minutes and can be undone. Any client can be muted for good. A log records who approved what, and when.

This gives a careful owner a reason to connect Stripe on the first day. Larkwell also starts accounts in test mode, so don't present it as new.

### 5.6 What came in

A strip above the inbox shows recovered this month, promised this week, and expected. Each invoice tells its story: "Paid two days after your second message." Everything exports to CSV for the bookkeeper.

Once the backlog is cleared, this weekly view of cash coming in is the reason to stay. *Assumption: check second-month retention in the concierge cohort.*

**Build these, but don't sell them:** scheduled sequences, amounts and dates in messages, stopping on payment, late-fee mentions (text only), dashboards and charts.

---

## 6. Scope

### Must have for v1

1. Sign-in with an emailed link or Google. One owner per workspace.
2. A read-only Stripe connection, synced every 15 minutes, with each invoice checked again right before a message goes out.
3. The Monday Money Inbox, with approve, edit, snooze, skip, a tone slider, keyboard shortcuts and a Monday email.
4. A sequence of messages: 3 days before the due date (optional, per client), then 3, 10, 21 and 35 days after. The owner can change the days. Overdue messages about one invoice stay at least 7 days apart.
5. Drafts from the model, with templates as the fallback. The owner's edits are saved and shape later drafts.
6. Email from Folyu's domain under the owner's name, with replies passed to the owner. **A reply pauses the chase.** The undo window is 15 minutes and can be set from 0 to 120. Every message is logged.
7. The client page: pay, promise, paperwork, problem, stop. No login.
8. The Dial per client, the amount limit, and the locks on firm and final messages.
9. Test Mode, mute per client, skip per invoice.
10. Every reason not to send, checked before every send (§9).
11. The "what came in" strip, message history per invoice, and CSV export.
12. Folyu's own billing: $39 a month or $290 a year (38% off), $29 for the first 50 workspaces, a 14-day trial, and a customer portal.
13. Setup in under 10 minutes, ending with the owner's real invoices in the inbox and nothing sent (§7, F1).
14. An audit log, error alerts, no double sends, and emails to the owner when a client promises, replies, reports a problem or pays.

### Should have: v1.1, before any paid marketing, in this order

1. **Sending from the agency's own domain.** PaidBump already does this. Outbox Stack can already send from any verified domain, so the work is a screen for an agency to add its own.
2. **Reading replies.** Sort each reply into promise, paperwork, problem, already paid or wrong person, pull out the date, and make a card. Invoice Butler, Bump and Trove already read replies, so this now comes before SMS.
3. **SMS through Twilio,** only to clients who have agreed to texts. Start the US carrier registration during v1, because it takes time (§17).
4. **Team seats** for a bookkeeper or assistant who can approve, and a Slack digest of Monday's queue.
5. **Sending through the owner's Gmail or Outlook** for those who insist on it.

### Could have: v2

- QuickBooks or Xero sync, only if Stripe customers keep asking.
- Payment plans, and early-payment discounts mentioned in the text.
- A better cash forecast from each client's record, once a workspace has six months of data.
- Late fees worked out and shown in the draft, with a switch for the owner. Nothing is written to a ledger.
- A thank-you note, drafted when a client pays.

### Won't have in v1 or v2

Legal threats or attorney language, collections placement, credit reporting, consumer debts, negotiating part payments, automatic calls, and more than one currency per workspace. The interface is in English.

## 7. Flows

**F1 Setup**

1. Sign up, then enter the company name and postal address. The address goes in the footer of every message.
2. Connect Stripe. Folyu's button opens Stripe's key page with the name and read permissions already filled in. The owner creates the key and pastes it back. Folyu refuses keys that can change anything.
3. Check two Stripe settings that Folyu can't see. Stripe's own reminders should be off, or clients will be chased twice. Stripe can also mark overdue invoices uncollectible after 30, 60 or 90 days, and the chase stops when it does.
4. Folyu syncs and opens the inbox: "We found 11 open invoices, and $38,400 is overdue. Nothing has been sent."
5. Paste up to five past emails for tone (optional), and send a test to yourself.
6. Go live.

*Accept when* the median setup takes under 10 minutes, nothing reaches a client before the owner goes live, and the key never appears in logs, on screen or in an API response once saved.

**F2 Monday review.** The owner opens the inbox, often from the Monday email. For each card they read the draft, change the tone if needed, then approve, edit, snooze or skip. Approved messages wait out the undo window and go. Outside business hours they wait for the next working morning. The header counts progress: "7 of 11 done."

*Accept when* the whole queue can be cleared from the keyboard, bulk approval covers only friendly messages to Standard and Auto clients under the amount limit, and a draft whose invoice has changed is refreshed and marked.

**F3 A message goes out,** approved by the owner or allowed by the Dial. Folyu gets the invoice from Stripe again, runs the checks in §9, builds the email and sends it. Then it records the provider's ID and works out the next step.

**F4 The client promises a date.** They pick a day and can add a note. The chase pauses, and the owner gets a card and an email with *Looks right*, *Chase now* and *Snooze longer*. If the invoice is still open on the first business day at least 24 hours after that date, Folyu drafts the next message. It mentions the promise, is no firmer than the last one, and always waits for the owner.

**F5 The client reports a problem or asks for paperwork.** The chase pauses, and the owner gets a task with the client's note. When they mark it handled, they choose which step to carry on from.

**F6 The client pays.** The chase stops, waiting drafts are cancelled, and the invoice shows which message came last before the payment. After a part payment, the next draft asks for the rest. Nothing is sent while a bank payment is still clearing, which for ACH can take [up to four business days](https://docs.stripe.com/payments/ach-direct-debit/accept-a-payment).

**F7 The client replies, or asks us to stop.** Every message's Reply-To is Folyu's address for that invoice. Folyu receives the reply, pauses the chase ("Dana replied. Paused until you decide.") and passes the reply to the owner's inbox. Out-of-office replies don't pause anything and aren't passed on. "Stop reminders to this address" ends messages to that address and tells the owner, who can still write to the client themselves.

## 8. Functional requirements

| ID | Requirement | Accept when |
|---|---|---|
| FR-01 | **Stripe sync** every 15 minutes, when the inbox opens, and on request | Changes in Stripe show within 15 minutes. 1,000 or more invoices page through correctly. Test keys are refused in production with a clear message |
| FR-02 | **Check before sending.** The dispatcher gets the invoice from Stripe again and runs checks 1 to 4 in §9, whoever approved it | Nothing goes out for an invoice that has been paid, closed or paused, or has a payment processing, and the reason is logged. If Stripe can't be reached, nothing is sent |
| FR-03 | **Inbox order.** `score = amount_remaining * clamp(days_late - usual_days_late, 1, 30)`, highest first. `usual_days_late` is the client's median over the last 12 months, or 0 with no history | The same data always gives the same order. Ties go to the older due date |
| FR-04 | **Drafts** from the inputs in §10, in four tones, editable | A failed or rule-breaking draft falls back to the template |
| FR-05 | **Approval** starts the undo window, then the message sends. Every action is logged with who and when | One approval sends exactly one email, even if the job runs twice |
| FR-06 | **Dial.** One function applies §9 before anything is queued | No path in the code can send a Firm or Final message without the owner's approval |
| FR-07 | **Client page.** Every choice except Pay pauses the invoice and records why. A promise also records its date | The page closes when the invoice does. It isn't indexed by search engines and is rate-limited. The Pay button works on day 35 |
| FR-08 | **Sequence** with adjustable days, ending after the last step | Overdue messages about one invoice are at least 7 days apart. Nothing goes out at weekends, on US public holidays, or outside 9:00 to 17:00 in the owner's timezone (hours adjustable) |
| FR-09 | **What came in.** Each payment is linked to the last message before it | CSV totals match the screen to the cent |
| FR-10 | **Billing.** Trial to paid, emails when our own subscription payment fails, portal link | The founder price holds for 12 months |
| FR-11 | **Security.** Stripe keys encrypted at rest (AES-GCM), least access, logged use, no card data | Nothing we publish claims SOC 2 |
| FR-12 | **Email delivery.** The sending domain passes SPF and DKIM, and a bounce pauses that address | Every message has the agency's postal address and a working stop link |
| FR-13 | **Replies and stops** (F7) | A real reply pauses its invoice, an out-of-office reply doesn't, and a stopped address gets nothing more |

## 9. Sequence and Dial rules

This section is the only source for what may send. P08 builds it as one function.

| Step | When | Tone | VIP | Standard | Auto |
|---|---|---|---|---|---|
| 0 Courtesy (switched on per client) | 3 days before the due date | Friendly | Waits | Sends after 3 approvals | Sends |
| 1 First nudge | 3 days after | Friendly | Waits | Sends after 3 approvals | Sends |
| 2 Follow-up | 10 days after | Standard | Waits | Waits | Sends |
| 3 Firm | 21 days after | Firm | Waits | Waits | Waits |
| 4 Final | 35 days after | Final | Waits | Waits | Waits |

Tone follows how late the invoice is, never the amount. After the last step, the owner can put an invoice back in the queue by hand.

**Checks, in this order**

Don't send if:

1. The client is muted, or the address has bounced or asked us to stop.
2. The invoice is snoozed, or paused by a promise, a problem, a paperwork request or a reply nobody has handled.
3. Stripe says it is paid, void or uncollectible, or nothing is left to pay.
4. A payment is processing.

Wait for the owner if:

5. The tone is Firm or Final. This is fixed in code, with no setting to change it.
6. The client is on VIP.
7. The amount left is over the limit, which is $10,000 unless the owner changes it.
8. It is the first message about an invoice that was already late when Stripe was connected, or the first after a missed promise.

Otherwise:

9. A Friendly message sends if the client is on Auto. It also sends if the client is on Standard, the owner has approved three Friendly messages to them, and the invoice is no more than 14 days late.
10. A Standard message sends if the client is on Auto.
11. Anything else waits.

Checks 1 to 4 run again right before sending, including for messages the owner approved.

**Invoices already late on day one.** The first message is Friendly if the invoice is under 10 days late, and Standard if it is 10 or more. It is never Firm or Final, because the client may not have heard from the agency yet. The sequence then carries on from that step.

**Spacing.** Each overdue message goes out on the later of two dates: its own day in the table, or 7 days after the last overdue message about that invoice. The courtesy message doesn't count. A skipped message does, because the owner has handled that step. Without this rule, an invoice that is 40 days late would get every remaining step at once.

**Automatic sends** are logged and wait out the undo window, with Undo in the inbox. On any day one goes out, the owner gets a single email at the end of business hours that lists them.

**Moving to Auto.** When a client qualifies (§5.1), the inbox asks: "Acme has paid after the first nudge four times. Move them to Auto?"

**Proposed:** rename the Standard *tone* to Direct. A card for a client on Standard can now show a tone also called Standard. Only the labels would change.

## 10. AI

In v1 the model does one job: it writes drafts.

- **Input:** company name, owner's first name for the sign-off, contact's first name, invoice number, amount left, due date, line items, days late, tone, messages so far, how the client usually pays, and the owner's sample emails. If Stripe has only a company name, the draft greets the team ("Hi Acme team") and the card asks the owner for a contact.
- **Output:** subject and body as structured data. Every provider is asked for a JSON object with those two string fields, because DeepSeek's chat-completions API offers JSON mode but not a JSON schema. Folyu parses it and runs the same checks.
- **Fallback:** the main model is tried first. If its request fails or its draft breaks a rule, a second configured model is tried; only if that also fails does the written template take over. The fallback receives the same invoice facts and obeys the same rules. Both providers are named on the privacy page when configured.
- **Never allowed,** by the prompt and by a check on the result: legal threats, credit reporting, selling the debt, invented fees, discounts or deadlines, guilt or shame. Late fees appear only if the owner has written a policy.
- **Pay-by dates.** Firm and Final messages can name a day. Code works it out, as the Friday of the week after the message goes out, and again if the draft waits into another week. The model never picks a date.
- **Pausing work.** A Final message says work will pause only if the owner has confirmed that their contract allows it.
- **Learning the owner's voice.** Edits are kept as before-and-after pairs to guide later drafts, up to a fixed number. The owner can delete them.
- **Cost.** One draft per card, reused until something changes. Aim for under 1 cent a draft on a small model.
- **Privacy.** Clients' emails never go to the model, main or fallback, in v1. Notes left on the client page can, once the terms say so (§17). Keep names and addresses out of logs where practical.
- **In v1.1** the model also sorts replies. It makes cards and never answers a client by itself.

## 11. UX and interface

**Brand.** The identity is finished, in `folyu-brand/`. Copy that folder into the repo as `brand/`.

| For | Use |
|---|---|
| Colours, type and corners | `folyu-tokens.css`, pasted into `globals.css` |
| Tab icon, Apple icon, link preview | The files in `web/`, copied into `app/` |
| Logo in the app | `logo/svg/folyu-wordmark.svg`, or `folyu-symbol-small.svg` under 32 px |
| How the Dial moves | `dial-demo.html` |
| Screens and wording | `folyu-brand-guidelines.pdf`: copy on page 14, landing page on 15, inbox on 16, email and client page on 17 |

**Rules that affect code**

- Green is only for what the owner can do: buttons, links and the Dial.
- Amounts are always ink. Never green when paid, never red when late.
- Red appears once, on the Final tone. There is no dark theme yet.
- Hanken Grotesk for the interface, Newsreader for any text a client will read.
- Print the Dial's setting next to it, always.
- On screen, say "message" or "nudge", never "touch", "dunning" or "AI".
- Never say that nothing is sent without approval, because the Dial can send nudges. Say "Firm and final messages always wait for you."
- Clients see the agency's name, logo and colour. Apart from web addresses, the only mention of Folyu is "via Folyu" in the sender name.
- If a screen needs an accountant to read it, redesign it.

**Copy to use as it is**

| Where | Text |
|---|---|
| Test Mode | Test Mode is on. Every message comes to you, not to your clients. |
| Monday email subject | 7 invoices need a nudge this week |
| After approving | Going to Dana in 15 minutes. Undo |
| After approving, out of hours | Going to Dana on Monday at 9:00. Undo |
| A client pays | Acme paid $6,800, two days after your second message. |
| Empty inbox | All clear. Nothing needs a nudge. $12,450 collected this month. |
| Stripe is down | We can't reach Stripe, so nothing will be sent until we can. Last checked at 8:40. |

**Proposed:** change the landing headline. v1.0 has "Get paid without becoming the collections department", and Larkwell and SendDue both open with "Get paid" and "without". Suggested: "Follow up on late invoices without becoming the collections department". Invoice Butler's page for founders has a similar thought, "You started a company. Not a collections desk.", but not the same line. The tagline is also close to PayPester's page title, "overdue invoice reminders you approve". Keep it anyway, because it says exactly what the product does.

**Screens**

1. **Landing page and audit offer.** The headline, a working Dial, and "Audit my overdue Stripe list, free", which collects an email address and starts the concierge test (§15).
2. **Sign-in** by emailed link or Google. The workspace is created automatically.
3. **Connect Stripe.** The filled-in key link, written steps with screenshots, a live check of the key, and "Read-only, encrypted, and you can revoke it any time." Then the two settings from F1:
   - Reminders for one-off invoices: Settings, Billing, [Invoices](https://dashboard.stripe.com/settings/billing/invoice), under *Manage advanced invoicing features*.
   - Reminders for recurring invoices: Settings, Billing, [Subscriptions and emails](https://dashboard.stripe.com/settings/billing/automatic), under *Manage invoices sent to customers*. The setting that marks overdue invoices uncollectible is in the same place.
4. **Money Inbox.** The "what came in" strip, progress, the queue grouped by client, cards as in §5.2, and "Approve all friendly nudges".
5. **Draft editor.** The email exactly as the client will see it, with sender, recipients and links. Edit in place, change the tone, write it again, or send a test to yourself.
6. **Client detail.** The Dial, the courtesy-message switch, how they usually pay, contact name and addresses, mute, and a timeline of messages, payments, promises and problems.
7. **Invoice detail.** What Stripe says, where it is in the sequence, the next message, and what happened after each one.
8. **Settings.** Company name, postal address, logo and colour, sender name, reply address (the sign-in email unless changed), sequence days, undo window, business hours and timezone, amount limit, sample emails, "my contract lets me pause work", Test Mode, stopped addresses.
9. **Analytics, kept light.** Recovered, promised, average days to pay, messages per recovery, CSV export.
10. **Client page.** The agency's logo and colour, the invoice, the four choices, and a clear confirmation after each.
11. **Billing.** Plan, days left in the trial, founder-price note, portal link.

---

## 12. Data model

Every table has `workspace_id` except `AuditLead`. Money is integer cents plus a currency code.

| Entity | Fields |
|---|---|
| `Workspace` | owner_user_id, company_name, reply_to_email, postal_address, logo_url, brand_color, timezone, business_hours, currency, test_mode (starts true), went_live_at, undo_minutes (15), amount_limit_cents (1000000), can_pause_work, plan_status |
| `WorkspaceMember` | user_id, role: owner, approver or viewer |
| `StripeConnection` | encrypted_key, account_name, livemode, status, checked_at, last_sync_at, last_error |
| `Customer` | stripe_customer_id, name, contact_name, email, cc_emails, phone, tier: vip, standard or auto, tier_set_by, courtesy_on (starts false), muted, friendly_approvals, usual_days_late, usual_pay_day, good_payments, total_invoiced_cents |
| `Invoice` | stripe_invoice_id, customer_id, number, currency, amount_total_cents, amount_remaining_cents, due_date, status, payment_processing, hosted_invoice_url, line_items, paid_at, late_at_connect, current_step, last_sent_at, snoozed_until, pause_reason: promise, problem, paperwork or reply, promise_date, reply_token |
| `SequenceStep` | step, offset_days, tone, channel |
| `Touch` | invoice_id, step, tone, channel, recipients, subject, body, edited_body, status: draft, approved, queued, sending, sent, aborted, skipped or snoozed, approved_by: owner or dial, actor_user_id, scheduled_for, sent_at, provider_message_id, abort_reason, idempotency_key (unique) |
| `ClientEvent` | invoice_id, type: promise, paperwork, problem, reply or stop, note, promised_date, source: page, email or owner, handled_at |
| `ToneProfile` | examples, edit_pairs, signoff_name |
| `Suppression` | email, reason: bounce, complaint, client_asked or owner |
| `AuditLog` | actor, action, entity, details, time |
| `Subscription` | our own billing: provider_customer_id, price_id, status, trial_end |
| `AuditLead` | landing-page form: email, company, rough amount overdue |

`Attribution` is a view: each paid invoice joined to the last message sent before the payment.

**Notes**

- `usual_days_late` is the median of payment date minus due date, so it compares directly with days late. `usual_pay_day` is the day of the month, set only when payments cluster within five days.
- `good_payments` counts invoices paid on time or after the first nudge. For invoices from before Folyu was connected, count those paid within 3 days of the due date, when a first nudge would have gone.
- `cc_emails` matters because extra billing contacts in Stripe are [managed in its Dashboard](https://docs.stripe.com/invoicing/send-email) and may not come through the API. The owner can add them in Folyu.
- Match records by Stripe ID and never delete on sync. Mark closed invoices by status.
- A workspace has one currency. Invoices in other currencies are listed and marked as not chased.

## 13. Architecture

- **App:** one Next.js app in TypeScript (App Router, Tailwind v4, shadcn/ui). No separate services. Scripts from the concierge stage stay in `/scripts` and are thrown away.
- **Data and sign-in:** Supabase Postgres and Auth, with row-level security per workspace. Drizzle ORM.
- **Jobs:** Trigger.dev, for sync, sending, promises that fall due and summaries. v1.0 left the choice open. Inngest's [free plan](https://www.inngest.com/pricing) allows 50,000 executions a month, a dispatcher that runs every minute with one step uses about 86,000, and the next plan is $99. [Trigger.dev's](https://trigger.dev/pricing) first paid plan is $10. No job runs inside a web request, and every job is safe to run twice.
- **Model:** one module, `generateDraft(input)`, with structured output, a timeout and the template fallback, so the provider can be swapped in one place.
- **Hosting:** Fly.io, Supabase and Trigger.dev, all managed.
- **Watching it:** structured logs, Sentry, a view of failed jobs, and an uptime check on sync. Alert when over 2% of sends fail, sync is more than an hour old, or webhooks fail.

### Stripe, with a pasted key

- **Permissions:** Read on Invoices, Customers and PaymentIntents, and nothing else. PaymentIntents shows whether a payment is processing.
- **Current labels:** Stripe's button is now [Create secret key](https://docs.stripe.com/keys), followed by *Assign permissions to your key*. Limited keys start with `rk_` and full ones with `sk_`. Folyu refuses `sk_` keys.
- **Filled-in link:** `https://dashboard.stripe.com/apikeys/create?name=Folyu&permissions[]=rak_invoice_read&permissions[]=rak_customer_read&permissions[]=rak_payment_intent_read`. We didn't find it in Stripe's docs, but [Email Bump](https://emailbump.com/docs/stripe-api) documents the same kind of link and PayPester says it uses one. Test it before relying on it.
- **Checking a key:** call `/v1/invoices`, `/v1/customers` and `/v1/payment_intents` with `limit=1`. v1.0's test, `/v1/charges`, fails for a key that can't read charges. Take the company name from `account_name` on an invoice, because reading the account needs another permission.
- **Which invoices:** open ones with `collection_method=send_invoice`, both one-off and from subscriptions. On the first sync, also read the last 12 months of paid ones. Without them there is no "usually pays around the 20th", no top three and no suggestion to move to Auto.
- **Pay link:** never put `hosted_invoice_url` in an email. Link to the client page, fetch the invoice when the client clicks Pay, and redirect to the URL Stripe returns then, which works for [at least 10 days](https://docs.stripe.com/invoicing/hosted-invoice-page).
- **Payments on their way:** get the invoice with `payments` expanded. If one is `open`, look up its PaymentIntent. `processing` means the money is coming.
- **API version:** pin it in one place.

### Proposed: a Stripe App instead of a pasted key

- **Why:** the first risk in Appendix B is that owners won't paste a key. An app installs in one click, as Collections Copilot's and Trove's do. Stripe then tells us when an invoice is paid, which closes the 15-minute gap, and a marketplace listing can bring owners in.
- **What it asks for:** `invoice_read`, `customer_read`, `payment_intent_read` and `event_read`.
- **What it costs:** access tokens [expire every hour](https://docs.stripe.com/stripe-apps/api-authentication/oauth) and have to be refreshed, Stripe reviews the app before listing it, and Folyu needs its own live Stripe account (§14). Before review, [up to 25 outside testers](https://docs.stripe.com/stripe-apps/test-app) can install it, enough for the first ten owners. Stripe allows that for testing only, and we have to tell them it hasn't reviewed the app.
- **When to decide:** ask in the concierge calls (§15). All code that uses an owner's Stripe access sits in one module, so switching later changes that module and screen 3.

### Email

- **Out:** Outbox Stack, from `mail.getfolyu.xyz`. Sender name: "{owner} ({company}) via Folyu". Open and click tracking stay off.
- **Replies:** Reply-To is one address per invoice at `reply.mail.getfolyu.xyz`, and nothing else. Outbox Stack [receives mail for any address on a domain](https://outboxstack.app/docs/receiving) and calls our webhook with the message. Folyu skips replies whose `auto_reply` flag or own check says they are machine-sent, matches the reply token to the invoice, records that a reply came, and passes the text to the workspace's reply address with the client as Reply-To. The database never keeps the text. Outbox Stack keeps the raw message for 30 days and doesn't pass on attachment contents.
- **No doubles:** Outbox Stack returns the same result for a repeated idempotency key. Our unique key in the database covers the rest. After 23 hours of not knowing, the message goes back to the owner rather than risk sending twice.
- **Our own emails** to owners go through Outbox Stack as well. Marketing never goes out from the domain that sends client messages, and always has one-click unsubscribe.

### Internal admin

Folyu's operator needs to run the service without signing in as an owner. `/admin` is a read-only view of every workspace, owner, plan, Stripe connection, clients, messages and recent actions and usage. Only the sign-in addresses in `ADMIN_EMAILS` can open it; the page uses the service role to read across workspaces because the operator is not a member of them. It never writes, sends or shows an owner's Stripe key, and it reads itself again every 15 seconds. This is not part of an owner's account.

**Security, no exceptions.** Keys encrypted and decrypted only in the job that needs them. Row-level security on every table, and the service-role key only on the server. Rate limits on sign-in and the client page. Page links that cover one invoice and close with it. A full audit log. Owners can export their data and delete the workspace themselves, keys included. Never claim SOC 2 or HIPAA.

## 14. Pricing and costs

**Price.** $39 a month or $290 a year. The first 50 workspaces pay $29 a month for 12 months.

**Cost per customer a month, at $39**

| Item | Cost | Basis |
|---|---|---|
| Card fees | $1.70 | [Stripe](https://stripe.com/pricing): 2.9% + 30¢, plus 0.7% for Billing. Missing from v1.0 |
| Jobs | about $0.50 | A sync every 15 minutes at about 4 seconds a run (assumption), at Trigger.dev's rates |
| Drafts | about $0.30 | 30 drafts at 1 cent or less (assumption) |
| Email | about $0.00 | 40 messages, within [Outbox Stack's](https://outboxstack.app/pricing) free 3,000 a month; credit packs after that |
| **Total** | **about $2.50** | **A margin of about 94% before fixed bills** |

**Fixed bills** start at about $0 a month on the free plans: [Fly.io](https://fly.io/docs/about/free-plan/) gives $5 of usage once you add a card (one 512 MB machine is about $3.69), but going over it bills the whole month at the paid rate; [Supabase](https://supabase.com/pricing)'s Free plan has no backups; [Trigger.dev](https://trigger.dev/pricing)'s Free plan gives $5 of run credit and stops the jobs when it runs out; Outbox Stack's Free plan sends 3,000 emails a month, then sells credit packs. On entry paid plans they come to about $40 a month plus email credits: Supabase $25, Trigger.dev $10, Fly.io usage. v1.0 expected $0 to $40. Three paying customers cover them. With them included, the margin is about 89% at 25 customers, 92% at 55 and 93% at 100. Replace these estimates with real invoices every month.

**Customers for $10,000 a month:** 257 at $39, 345 at $29, 527 at $19.

**Is $39 right?** It is more than Collections Copilot, SendDue, BumpPay and Larkwell's first plan, and less than PaidBump. Invoice Butler has a free plan. Keep $39 for the concierge test and let owners decide (§15). If price turns out to be the objection, fall back to $29 with a $19 founder price. Growth then has to come from communities, because the margin won't pay for ads.

**Proposed: a 30-day trial.** Fourteen days may end before an owner sees a payment come in. Collections Copilot gives 30 days without a card.

**Folyu's own company.** Stripe opens accounts for companies registered in the [countries it supports](https://stripe.com/global). Some others, Nigeria among them, are served through Paystack instead. If yours can't open a Stripe account, there are two routes:

- **Form a US company.** [Stripe Atlas](https://stripe.com/atlas) costs $500, then $100 a year for a registered agent, plus Delaware's yearly tax and US filings. Stripe Billing and the Stripe App both stay possible.
- **Sell through [Paddle](https://www.paddle.com/pricing).** It acts as the seller, handles sales tax and charges 5% + 50¢, or $2.45 on $39. It works with software companies everywhere except its [listed countries](https://www.paddle.com/help/start/intro-to-paddle/which-countries-are-supported-by-paddle), and Nigeria isn't on that list. A pasted key still works, but a Stripe App doesn't.

Owners' own Stripe accounts aren't affected, because Folyu only reads from them.

## 15. Validation before the build (two weeks)

**1. Run the service by hand.** The landing page offers: "Send me your oldest overdue Stripe invoice. Get three drafted messages and a Monday list, free." Owners export or screenshot their invoices. You draft in Google Docs or Sheets, they approve and send from their own inbox, and you track replies and payments for two cycles. A cycle is one message about an invoice and the seven days after it, so two fit the sprint. The first is free. At the end, offer: "$29 a month, founder price, and I'll run your backlog this month."

**2. Find owners.** Build in public on Indie Hackers, r/freelance and agency Slacks and Discords. Send cold email to agencies of 5 to 15 people that visibly use Stripe, reusing the scripts in the ideas brief. Cold email is marketing under [US law](https://www.ftc.gov/business-guidance/resources/can-spam-act-compliance-guide-business), so it needs a postal address and a way to opt out.

**3. Ask every owner**

- How many hours did you spend chasing last week, and how much is overdue today?
- Would you rather paste a read-only key or click Install in Stripe? Watch them do one.
- Invoice Butler has a free plan and Collections Copilot costs $7. Why would you pay for this instead?
- Which clients would you never automate, and why?
- When a client has three late invoices, do you send one email or three?

**4. Build if** at least 8 owners take part, at least 3 finish both cycles, at least 2 pay $29 after seeing the cheaper tools (by card, or a signed letter and a paid pilot), at least one payment follows a drafted message, and the median owner spends 15 minutes a week or less.

**Stop if** owners won't share or connect invoice data, payments arrive whether or not we write, most say a free tool would do, or most ask for QuickBooks first.

**5. First ten subscribers.** Sit with each through their first Monday inbox and fix the drafts with them. Collect testimonials and sample emails here, with permission.

## 16. Metrics and gates

| Stage | Measure | Act when |
|---|---|---|
| Activation | From connecting Stripe to the first approved message in under 24 hours; setup under 10 minutes | Under 50% get there: fix setup before adding features |
| Value | Dollars that came in after a message, per workspace a month; share of promises kept | Median under $1,000 a month: wrong customer |
| Retention | Still paying in month two | Under 60%: make the cash view (§5.6) the main feature, or stop |
| Behaviour | Share of messages sent by the Dial, share of drafts edited, minutes a week approving | Over 60% edited: drafts are off. Over 20 minutes a week: the inbox is wrong |
| Client page | Share of messages answered on the page and by reply | Most clients reply: build reply reading first |
| Quality | Bounces, complaints, double sends, sends about closed invoices | Any double send or closed-invoice send: stop sending and fix it |

## 17. Risks and rules

- **Crowded market.** Seven direct rivals, and five of them have a free plan or cost under $20. Folyu has to win on how it treats clients (§2.4). Check their pages again before launch.
- **Name.** The FOLYO trademark (§0). Get advice before spending on the name in public.
- **Deliverability.** Sending from our domain in v1 risks spam folders and "who is this?" Counter it with the owner's name, the agency's postal address, low volume at first, and never a bought list. Move to agency domains in v1.1 before any marketing.
- **Email law (US).** Email about an agreed transaction is [mostly exempt from CAN-SPAM](https://www.ftc.gov/business-guidance/resources/can-spam-act-compliance-guide-business), but the FTC reads that category narrowly, and penalties run up to $53,088 an email. So every message has an honest subject and sender, the agency's postal address, and a stop link that opens one page with one button. Link scanners open pages by themselves, so opening the page alone must not stop anything.
- **SMS (v1.1).** US rules need consent and carrier registration (TCPA and A2P 10DLC). A phone number in Stripe isn't consent. Ask the owner to confirm it per client, and honour STOP.
- **Data protection.** Stripe access is the most sensitive thing we hold. Write a plan for a leaked key. For EU clients, publish processor terms that list Outbox Stack, Supabase, Trigger.dev, Fly.io and the model provider, and say plainly where data is stored.
- **Platforms.** Stripe or Outbox Stack can change their rules. Keep providers behind one module each, and always allow CSV export.
- **Conduct.** Folyu isn't a collection agency or a law firm. Messages stay informative, with no threats of credit reporting, lawsuits or cut-off service. If an owner types one in, warn them, and log it if they send it anyway.
- **One founder.** Helping owners connect Stripe is what limits growth at around 50 customers, so the setup screens have to carry that work. Set expectations with the founder cohort.

Have a lawyer review the email footer, the terms and the name before public launch. This document isn't legal advice.

## 18. Build plan: six part-time weeks, after §15 passes

| Week | Build | Prompts | Done when |
|---|---|---|---|
| 1 | Scaffold, brand files, landing page, sign-in, database | P01, P02 | A new user reaches an empty inbox, and the landing page collects leads |
| 2 | Stripe connection, first sync with history | P03 or P03-B | Three Stripe test accounts sync correctly, part payments included |
| 3 | Money Inbox, drafts, editor | P04, P05 | An owner can approve, edit, snooze and skip from start to finish |
| 4 | Sending, Test Mode, replies, client page | P06, P07 | No double sends when jobs are made to fail; Test Mode sends clients nothing; a promise pauses and comes back; a reply pauses |
| 5 | Dial, what came in, CSV, our own billing | P08, P09 | Every combination in §9 has a test; the founder plan can be bought |
| 6 | Security review, full tests, alerts, moving concierge owners in | P10 | Ten concierge owners are live, and every measure in §16 is recorded |

Building before §15 passes is the mistake the ideas brief warned about.

---

## 19. Build prompts

**How to use them.** Put this file in the repo as `docs/prd.md` and the brand folder as `brand/`. Paste P00 first and keep it in context. Then run P01 to P10 in order, one at a time. After each one, read the diff, run its tests and commit. If the result surprises you, stop and ask again. Don't let the agent add features.

### P00: Master context (paste once, keep pinned)

```
You are building Folyu, a SaaS run by one founder. The spec is docs/prd.md and the brand kit is brand/. Read the PRD before writing code. If a prompt and the PRD disagree, stop and ask.
Stack: Next.js (TypeScript, App Router), Tailwind v4 + shadcn/ui, Supabase (Postgres, Auth, RLS), Drizzle ORM, Trigger.dev for jobs, Outbox Stack for email out and in, Stripe SDK, one provider-neutral LLM module.
Hard rules:
(1) Build only the prompt's scope. No extra features, no mock data in committed code.
(2) Every send to a client is idempotent and checked against Stripe right before it goes. Firm and Final messages NEVER send without the owner's approval. Enforce this in code, not in settings.
(3) No card data anywhere. Stripe keys and tokens are encrypted with AES-GCM, never logged, never returned to the browser.
(4) Money is integer cents plus a currency code, never floats.
(5) Every table has workspace_id and RLS, except AuditLead, which only the server can read or write. The service-role key stays on the server.
(6) Nothing goes to a client outside the workspace's business hours, at weekends or on US public holidays.
(7) Pin the Stripe API version in one place.
(8) In code a message is a Touch and a client is a Customer. On screen and in email say "message", "nudge" and "client". Never show the words touch, dunning or AI.
(9) Prefer boring, typed, tested code over clever abstractions.
(10) End every task with the files changed, how to run it, and the acceptance tests you ran.
Design: brand/folyu-tokens.css and PRD §11. Green only for what the owner can do. Amounts always in ink. Red only on the Final tone. No dark theme.
```

### P01: Scaffold, design system and landing page

```
Using P00: scaffold the Next.js app with Tailwind v4, shadcn/ui and a Supabase client. Document every variable in .env.example: DATABASE_URL, NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY, STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, OUTBOX_API_KEY, OUTBOX_WEBHOOK_SECRET, OUTBOX_BASE_URL, FROM_ADDRESS, REPLY_DOMAIN, LLM_API_KEY, LLM_BASE_URL, LLM_MODEL, LLM_PROVIDER_NAME, LLM_FALLBACK_API_KEY, LLM_FALLBACK_BASE_URL, LLM_FALLBACK_MODEL, LLM_FALLBACK_PROVIDER_NAME, ENCRYPTION_KEY, TRIGGER_SECRET_KEY.
Install the brand: follow the steps at the top of brand/folyu-tokens.css, copy brand/web/* into app/, and use brand/logo/svg for the logo. Build the shared pieces: Button, Card, Badge, TonePill and Dial. The Dial has three stops at -15, 30 and 75 degrees from 12 o'clock (VIP, Standard, Auto), prints its setting beside it, works from the keyboard, and moves like brand/dial-demo.html.
Build the landing page (PRD §11 screen 1): the headline "Get paid without becoming the collections department"; a Dial visitors can turn, with a list of the four messages after the due date that shows which go out and which wait, using PRD §9; the button "Audit my overdue Stripe list, free"; how it works in four steps (Connect Stripe, Monday Money Inbox, You approve, Clients pay); pricing ($39 a month, $29 for the first 50 workspaces) without naming rivals; and a footer with a postal address placeholder.
The audit button opens a form that saves email, company and a rough overdue amount as an AuditLead, then promises a personal audit within 24 hours. Keep app routes out of search engines. Add Sentry and a structured logger.
Acceptance: npm run dev works; the landing page works on a phone; the form saves a row; missing LLM or Outbox Stack keys don't crash any page; the Dial works with arrow keys and a screen reader.
```

### P02: Sign-in, workspaces, database and settings

```
Using P00 and P01: add Supabase Auth (emailed link and Google), create a Workspace on first sign-in, and add a WorkspaceMember row with the role owner.
Create the full Drizzle schema from PRD §12 with the defaults it lists, foreign keys, indexes on invoice status and due date and on Touch scheduled_for and status, and a unique idempotency_key. Turn on RLS so members see only their own workspace. The client page and webhook routes use the service role on the server only.
Build Settings: company name, postal address, logo and colour, owner's name for the sign-off, reply address (the sign-in email by default), timezone, business hours, undo_minutes, sequence days (defaults in PRD §9), amount limit, can_pause_work, and Test Mode. Log every change. Going live needs a postal address.
Acceptance: two test users can't see each other's rows; settings save and reload; migrations are committed; the seed script makes an empty workspace with no fake customers.
```

### P03: Stripe connection with a pasted key, and sync

```
Using P00 to P02: build the Connect Stripe screen (PRD §11 screen 3) and the sync engine. Follow "Stripe, with a pasted key" in PRD §13.
Put every call that uses an owner's Stripe access in one module, lib/stripe-source, with verify, listInvoices, getInvoice and isPaymentProcessing. Nothing else touches the key.
Connect screen:
1. A button that opens the filled-in key link, with written steps as the fallback. Check Stripe's current labels.
2. A field for the key. Refuse sk_ keys: "This key can move money. Create a read-only one instead." Refuse rk_test_ keys in production. Call the three endpoints with limit=1 and name the missing permission if one fails. Also refuse keys that can write: try to update a made-up invoice ID and expect a permission error. Confirm in test mode that this check is safe before shipping it.
3. Encrypt with ENCRYPTION_KEY, store, and never send the key back. Show the account name found on an invoice.
4. The two Stripe settings from PRD §7 F1, each with its link and a tick box.
Sync: one Trigger.dev schedule every 15 minutes that starts syncWorkspace(workspaceId) for each workspace, plus a button. Page through open send_invoice invoices, one-off and subscription. Upsert Invoice and Customer rows by Stripe ID, refresh hosted_invoice_url each time, set payment_processing on invoices with a message due, and mark invoices that are no longer open.
On the first sync only: also read the last 12 months of paid send_invoice invoices, work out usual_days_late, usual_pay_day, good_payments and total_invoiced_cents for each client, set the top three by total to VIP, and set late_at_connect on invoices already overdue. After that, update the client figures whenever an invoice is paid.
Store last_sync_at and errors, and show a banner after an hour without a good sync.
Acceptance, with Stripe test data: create, pay, part-pay and void all show up; charge_automatically invoices are ignored; a wrong or expired key gives a clear fix and never a crash; no key appears in logs or responses (grep test); more than 100 invoices page correctly; client figures match a worked example.
```

### P03-B: Stripe App, in place of P03 (only if you choose it in §13)

```
Using P00 to P02: build everything in P03 except the pasted key, with these differences. Read Stripe's current docs on Stripe Apps with OAuth first.
- Create a Stripe App with stripe_api_access_type oauth, distribution_type public, and the permissions invoice_read, customer_read, payment_intent_read and event_read. Give each a one-line reason the owner will see.
- Replace the key field with a Connect Stripe button that opens the install link with a one-time state value. On return, check the state, exchange the code within 5 minutes, and store the account ID and both tokens encrypted. Extend StripeConnection for this.
- Access tokens last an hour, and the refresh token changes at every exchange. Refresh under a lock so two jobs can't use the same one.
- Receive webhooks for invoice.finalized, invoice.updated, invoice.paid, invoice.voided, invoice.marked_uncollectible, payment_intent.processing and account.application.deauthorized. Verify signatures and ignore repeats. Run the full sync once a day as a safety net.
- When an owner disconnects, stop all sends and show Reconnect.
Acceptance: P03's tests that don't involve a pasted key, plus: a wrong or missing state is refused; an expired token refreshes without a failed send; a paid invoice cancels its waiting message within a minute; disconnecting in Stripe stops all sends.
```

### P04: Money Inbox

```
Using P00 to P03: build the Money Inbox as the first screen after sign-in (PRD §5.2 and §11 screen 4).
Write two pure functions with unit tests:
- nextMessage(invoice, customer, sequence) returns the step, tone and date, including the rules for invoices already late on day one and the 7-day gap, where a skipped message counts as sent (PRD §9). The courtesy step applies only when courtesy_on is true.
- inboxScore(invoice, customer) is the formula in FR-03.
Show invoices whose next message is due today or earlier, leaving out any that checks 1 to 4 in PRD §9 would stop. Group by client, order by score, and explain the order in a small "why this order" tooltip.
Card: client and Dial setting, invoice number, project from the line items, amount left, due date and days late, "Usually pays around the 20th" or "Usually pays 10 days late" (only with 3 or more past payments), last message, who the next one goes to (editable), and the tone pill.
Actions: Approve, Edit, Snooze (a date, next Monday, or in 7 days) and Skip ("I handled it", with an optional note). A, E, S and K act on the focused card, and the up and down arrows move between cards.
Header: "7 of 11 done", a placeholder for the "what came in" strip (P09), and the Test Mode banner. Use the copy in PRD §11, including the empty state.
Acceptance: five cards can be cleared from the keyboard; a snoozed card returns on its date; a skip is logged with who did it; the order changes when a client's usual lateness changes; an invoice that was 40 days late at connection gets one message, not four.
```

### P05: Draft engine and editor

```
Using P00 to P04: write generateDraft(input) in one provider-neutral module that returns {subject, body} as structured output. Inputs, limits and the contact-name fallback are in PRD §10. Use the owner's sample emails from ToneProfile as style guidance.
Code works out the pay-by date for Firm and Final (the Friday of the week after sending) and passes it in. If a draft waits into another week, work the date out again and refresh the draft. Pass permission to mention pausing work only when can_pause_work is true.
Check every result: it must contain the right amount, invoice number and page-link placeholder, and must contain no legal threat, credit-reporting or debt-sale wording, shaming, or any fee, discount or date that wasn't passed in. On an error, a timeout or a failed check, use a template. Write four good templates, one per tone. Many clients will read them.
Build the editor (PRD §11 screen 5): the email exactly as the client will see it, from "{owner_name} ({company}) via Folyu", with recipients and links; editing in place; a tone slider that writes a new draft; "Send test to me", which goes to the owner only and is logged. Saving stores edited_body and adds a before-and-after pair to ToneProfile. If an edit adds a threat from the conduct rule in PRD §17, warn the owner, and log it if they keep it.
Save every draft as a Touch with status draft, so inbox actions work on records.
Acceptance: a fixture draft with "we will report to credit bureaus" is rejected and replaced; a draft with an invented date is rejected; a client with only a company name gets a team greeting; forcing templates makes no LLM calls. P06 will assert that the edited text is what gets sent.
```

### P06: Approval, sending and replies

```
Using P00 to P05: build the life of a Touch (draft, approved, queued, sending, sent, and snoozed, skipped or aborted) with optimistic locking, so a double click or a job that runs twice can't send twice.
Dispatcher, a Trigger.dev job every minute: pick queued messages whose undo window has passed and that fall inside business hours. Undo works until a message goes out. Get the invoice from Stripe again and run checks 1 to 4 in PRD §9. If one applies, abort and log why. If Stripe can't be reached, leave the message queued and try later.
Email through Outbox Stack, from FROM_ADDRESS, with tracking off:
- Sender name "{owner_name} ({company}) via Folyu".
- Reply-To: only r-{reply_token}@REPLY_DOMAIN, so every reply comes back to Folyu.
- The text from the Touch, a link to the client page, and never a direct Stripe link.
- Footer: the agency's postal address and "Stop reminders to this address" (P07 builds both pages).
- Pass our idempotency_key to Outbox Stack as well.
On success, save the provider's ID, set last_sent_at and move to the next step. A bounce or complaint adds a Suppression.
Replies: receive Outbox Stack's email.received webhook at REPLY_DOMAIN, verify it, and match the reply token in its To address to the invoice. Deduplicate on inbound_id. Skip mail that Outbox Stack's auto_reply flag or Folyu's own machine-mail check marks automatic. For a real one, add a ClientEvent of type reply, set pause_reason, cancel queued messages, and pass the text to the workspace's reply address with the client as Reply-To. Outbox Stack doesn't pass on attachment contents, so say what files came. Show the card "Dana replied. Paused until you decide." with Carry on, Handled and Set a promise date. Record that a reply came, not its text, and never send it to the LLM.
Monday email: at the start of business hours each Monday, tell the owner "7 invoices need a nudge this week" with a link to the inbox. Send nothing when the inbox is empty.
Test Mode: everything goes to the owner, marked as a test. Clients get nothing.
Acceptance, with failures injected: a paid invoice aborts even when the job runs twice at once; an invoice with a processing payment aborts; undo inside the window prevents the send; an edited draft sends the edited text; hours, weekends and holidays hold across timezones; Test Mode sends no client email; a reply pauses and an automatic reply doesn't; a suppressed address gets nothing. By hand, reply from Gmail, Outlook and Apple Mail, and check the forwarded reply reaches the owner.
```

### P07: Client page and promises

```
Using P00 to P06: build /p/[token]. The token is signed and covers one invoice. The page isn't indexed, is rate-limited, and shows the agency's logo and colour from Workspace. No Folyu logo, no Folyu green and no Dial.
Choices:
- "Pay invoice" goes to /p/[token]/pay, which gets the invoice from Stripe and redirects to its current hosted_invoice_url. If Stripe can't be reached, use the last URL we stored.
- "Pick a date to pay", with an optional note.
- "Send me the PO or paperwork".
- "There's a problem with this invoice", with a text box. Its hint covers invoices already paid another way: "For example, we paid this by bank transfer on Tuesday."
Each choice except Pay saves a ClientEvent, sets pause_reason, cancels queued messages, emails the owner and adds an inbox card. A promise card offers Looks right, Chase now and Snooze longer. Paperwork and problem cards show the note and "Mark handled", which carries on at a step the owner picks.
Stop page, from the email footer: one page with one button. Pressing it adds a Suppression and a ClientEvent of type stop, and tells the owner. Opening the page alone changes nothing, because link scanners open pages.
Promise job: on the first business day at least 24 hours after promise_date, if the invoice is still open, draft the next message. It mentions the promise, is no firmer than the last message and always waits for the owner.
A part payment updates the amount everywhere and refreshes waiting drafts.
Acceptance: promise, pause and return work from start to finish; a problem stays paused until the owner acts; a paid invoice shows "Already paid, thank you"; Pay works for an invoice 35 days overdue; loading the stop page without pressing the button stops nothing; the page shows no owner data beyond company, branding and this invoice.
```

### P08: Autonomy Dial

```
Using P00 to P07: write PRD §9 as ONE pure function, evaluateTouch({invoice, customer, touch, workspace}), that returns {mode: 'blocked' | 'needs-approval' | 'auto-send', reasons[]}. Follow the eleven checks in their order.
Add the Dial and the courtesy-message switch to Client detail. The first sync already set the top three clients to VIP, and everyone else starts on Standard. Count friendly_approvals each time the owner approves a Friendly message to that client.
Messages that may send are still drafted, checked, logged and held for the undo window. Show them in the inbox under "Going out on their own", with Undo while the window is open. On any day one goes out, email the owner a single list at the end of business hours. Bulk approval covers only Friendly messages to Standard and Auto clients under the amount limit, and says why the rest are left out.
When a client on Standard reaches good_payments of 4, show "Acme has paid after the first nudge four times. Move them to Auto?" (or "on time", whichever is true). The owner confirms, and it is logged.
Acceptance: a table of tests covers every setting, tone, amount and pause, plus days late, invoices late on day one and missed promises; a grep and a test show no path that sends Firm or Final without the owner; the suggestion appears and disappears with the client's record.
```

### P09: What came in, export and our own billing

```
Using P00 to P08: when an invoice is paid, link it to the last message sent before the payment, with its tone and the days between. Share part payments in proportion. Say "after", never "because of".
Strip and light Analytics page: recovered this month (amount and count), promised this week, expected (promises plus what usually comes in, marked as an estimate), average days to pay, messages per recovery.
CSV export: invoices, messages, payments and client events, with cents in one column and formatted amounts in another.
Our billing: Stripe Checkout, Customer Portal and webhooks, with prices of $39 a month and $290 a year. The $29 founder price is one Stripe coupon: $10 off the monthly price, repeating for 12 months, max_redemptions 50. Stripe then enforces both the limit and the end date. Trial of 14 days with no card, set in one constant. Keep it in one module, separate from owners' Stripe access, so that Paddle could replace it (PRD §14). When a trial or plan ends, the workspace becomes read-only: nothing sends, data stays, export works.
Record the measures in PRD §16 in a simple events table.
Acceptance: trial to paid and lapse to read-only both work in test mode; CSV totals match the screen to the cent; a webhook with a bad signature is refused; workspace 51 is offered $39 and sees no error.
```

### P10: Hardening and launch checklist

```
Using P00 to P09: review security and reliability. Script a check that every table refuses other workspaces. Add rate limits on sign-in, the client page and the lead form. Search logs and the repo for secrets. Audit dependencies. Add error boundaries and Sentry alerts for sync older than an hour, a rise in failed sends and failed jobs. Add an uptime check and a note on Supabase backups. Build workspace deletion that removes keys, clients, invoices and tokens after the owner types DELETE.
Write end-to-end tests for flows F1 to F7 in PRD §7 with Stripe and Outbox Stack in test mode: setup to first send; a paid invoice aborting; a processing payment aborting; promise and return; problem and restart; reply pausing; the stop link; Dial sends that never include Firm or Final; Test Mode isolation. Fix failures. Don't skip them.
Write a README (setup, variables, Stripe permissions, job list), a RUNBOOK (leaked key, stuck queue, model or Stripe outage), and a launch checklist that shows where each measure in PRD §16 appears.
Acceptance: all tests pass from a clean checkout; deleting a workspace leaves no rows and no keys; someone new can run the app from the README in under 15 minutes.
```

**After the build, by hand.** Move the concierge owners in, sit with each through their first Monday inbox, and fix only draft quality. Write up their results, with permission. Then take the v1.1 list in §6, in order.

## Appendix A: Before P01

1. Have a trademark lawyer check Folyu against FOLYO, and search for FOLYU and the company name (§0).
2. getfolyu.xyz is registered.
3. Decide where the company is registered and how Folyu gets paid (§14).
4. Choose a pasted key or a Stripe App (§13). For the key, test the filled-in link and take screenshots of Stripe's current screens.
5. Set up `mail.` and `reply.mail.` on getfolyu.xyz in Outbox Stack. Choose a postal address for our own emails, and draft a terms page that lists the companies that handle data.
6. Pick a model provider and turn off training on our data. Write the four templates whatever you pick.

## Appendix B: Questions the concierge test should answer

- **Will owners paste a key?** If not, build the Stripe App. As a stopgap for the beta, accept a CSV export from Stripe.
- **Will they pay when free tools exist?** Two of eight paying after seeing them is the bar (§15).
- **One email or several** when a client has more than one late invoice? The spec sends one per invoice. Squad sends one per client. If most owners would send one, change this before P04.
- **Do clients use the page or just reply?** If they reply, build reply reading first.
- **Will they stay after the backlog clears?** Month-two behaviour in the concierge group is the most useful thing we can learn. The cash view (§5.6) is our bet, so don't rush past this to build P08 to P10.

## Appendix C: What changed from v1.0

**Market**

- Seven rivals that read Stripe and ask for approval are added, plus SendDue. "Nobody owns the combination" is gone, because it no longer holds.
- Prices come from the vendors' own pages, and an agency survey replaces a rival's blog.

**Product**

- A client's reply pauses the chase in v1. v1.0's footer told clients to reply to opt out, but the reply would never have reached Folyu. A stop link replaces it.
- Setup covers Stripe's own reminders, uncollectible invoices and the postal address.
- Nothing sends while a payment is processing.
- The Pay button fetches a fresh Stripe link, because the old one is dead by day 35.
- The Monday email moves into v1, because F2 depends on it. Reading replies moves ahead of SMS in v1.1.
- Open and click tracking stays off. The thank-you card moves to v2, because no prompt built it.

**Rules**

- One table and one ordered list decide what sends. v1.0 gave three different answers for Standard clients.
- New rules cover invoices already late on day one, a 7-day gap between messages, weekends and holidays.
- The inbox formula is written out. "Likelihood to pay" is gone, because there is no data for it at launch.
- The first sync reads a year of paid invoices. Without them, the Dial's suggestions and the "usually pays" line had nothing to work from.
- VIP is the starting setting for the top three clients. v1.0 said this in one place and only suggested it in another.

**Stripe, costs and stack**

- The key test, permissions and button names match Stripe today. A Stripe App is written up as an option, with its own prompt.
- Card fees are added, and fixed bills go from $0–50 to about $75 a month.
- Trigger.dev is chosen over Inngest, and one coupon handles the founder price.
- v1.0 planned webhooks from owners' Stripe accounts for v1.1. They now come only with the Stripe App (P03-B). With a pasted key, Folyu keeps checking every 15 minutes.
- The cost estimate for SMS is out, because SMS isn't part of v1. Work it out again when SMS is planned.

**Corrections**

- The yearly discount is 38%, not 20%. The $290 price is unchanged.
- There is one sender name throughout: "{owner} ({company}) via Folyu".
- Skip and "move up" no longer share the K key.
- Sample dates match the calendar, Test Mode sits in the week that builds it, ten wrong section references are fixed, and the repeated ending is removed.
- The finished brand replaces the placeholder design notes.
