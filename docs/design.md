# Folyu design guide

How every screen in the app looks, moves and talks. It carries Design 2, the sundial, from the landing page through the product.

- **Read it with:** `brand/folyu-brand-guidelines.pdf` for the identity, `docs/prd.md` §11 for what each screen must do. If this file and the PRD disagree about behavior, the PRD wins.
- **In code:** colors, type and corners live in `frontend/src/app/globals.css`, and their values come from `brand/`. Shared pieces live in `frontend/src/components/ui` and `frontend/src/components/folyu`. The front page has its own files in `frontend/landing`. Don't write a hex color or a pixel shadow in a screen.

---

## 1. The idea: paper on a desk, in one sun

Folyu is a desk in daylight. Invoices and messages are sheets of paper on it. One sun stands at the upper left, and one green dial decides what may leave the desk without you.

Three rules follow, and they do most of the design work.

1. **Green is for your hand.** Buttons, links and the Dial are green. Nothing else is. If it's green, you can press it or turn it.
2. **The sun tells how late it is.** The sheet you are working on stands up and casts a hard shadow. The later the invoice, the lower the sun and the longer the shadow. Lateness is never shown with red, and never with the shadow alone: the days are always printed.
3. **Words for clients look different from words for you.** Folyu talks in Hanken Grotesk. Anything a client will read is set in Newsreader, on a white sheet.

If a screen needs an accountant to read it, redesign it.

---

## 2. Color

| Role | Token | Value | Use it for | Never for |
|---|---|---|---|---|
| Paper | `background` | `#F3F0E7` | The desk: every page's ground | Text |
| Sheet | `card` | `#FFFFFF` | Cards, rows, fields, dialogs | |
| Ink | `foreground` | `#171E15` | Text, **every amount**, borders of the open card, delete buttons | |
| Quiet ink | `muted-foreground` | `#5D6358` | Second lines, labels, dates | Amounts, errors |
| Green | `primary` | `#2C6617` | Buttons, links, the Dial, focus rings | "Paid", "good", charts, icons that aren't buttons |
| Wash | `accent` | `#E3EED9` | Test Mode, the chosen tone, a selected row | Success messages |
| Line | `border` | `#D9D6CA` | Hairlines round sheets at rest | |
| Rest | `rest` | `#C1BEB1` | Dial stops not in use, steps not reached | Text |
| Deep | `deep` | `#1D3A14` | The closing section of the landing page, the sign-in panel | Text blocks in the app |
| Pale | `pale` | `#B8D6A4` | Buttons and the Dial **on** deep green | On paper or white |
| Final | `final` / `final-wash` | `#9D2E1C` / `#FBE8E3` | The word **Final** on a tone pill. Once, and nowhere else | Errors, late amounts, delete, warnings |

- Money in is ink. Money late is ink. Money paid is ink.
- Errors are ink with a heavier weight and a plain sentence. They are never red.
- Text on paper or white is ink or quiet ink. Both pass 4.5:1.
- There is no dark theme.

**On client pages and in client email** all of this is off. The agency's own color takes green's place, and nothing green, no Dial and no Folyu logo appears.

---

## 3. Type

| Style | Class | Size, line, weight | Use |
|---|---|---|---|
| Page title | `text-title` | 32 / 1.12, 560, −0.028em | One a page: "4 invoices need you this week" |
| Section title | `text-subtitle` | 20 / 1.3, 600 | "Answers", "Going out on their own" |
| Amount, large | `text-amount` | 32 / 1.2, 520, tabular | Invoice and client pages |
| Body | `text-body` | 16 / 1.5, 400 | Everything Folyu says |
| Small | `text-small` | 14–15 / 1.45, 400 | Labels, dates. Never below 14 px in the app |
| Message | `text-draft font-letter` | 19–21 / 1.5, 400, Newsreader | Subject and text a client will read |

- Numbers that sit in columns use tabular figures.
- Amounts show cents in rows and headers ("$6,800.00"). In messages, whole amounts drop them ("$6,800").
- **Tone is shown by weight.** Friendly 350, Standard 500, Firm 680, Final 850. The heavier the word, the firmer the message.
- Titles are sentences, not labels. "4 invoices need you this week", not "Inbox".

---

## 4. Space, corners and the shadow

**Space.** Steps of 4: 8, 12, 16, 24, 32, 48, 72. Inside a card 16–24. Between rows 10. Between sections 48. Page width is 1120 at most, with 20 px at the sides on a phone.

**Corners.** 10 for buttons and fields, 14 for rows and cards, 6 for a sheet of paper (a message), round for pills.

**At rest, paper lies flat:** a 1 px line, no blur, no shadow. Only one thing on a screen stands up at a time: the open card, the message in the editor, or a dialog.

**The shadow** is hard-edged and falls right and down at one angle, 32 degrees. Use `<Cast days={n}>`.

```
length across = 8 + 62 × min(days late, 35) ÷ 35      px
length down   = 0.63 × length across
on a phone, both × 0.37
```

| Days late | Not due | 3 | 12 | 21 | 35 or more |
|---|---|---|---|---|---|
| Across, down | 8, 5 | 13, 8 | 29, 18 | 45, 28 | 70, 44 |

It lands on the desk, never on the next sheet: `.cast` keeps that much room below itself. Leave room on the right too. It's clipped at the page edge, so it never makes a page scroll sideways. Dialogs cast 28 across.

---

## 5. The Dial

The Dial is the logo's `o`, and the most important control in the product.

- **Three stops:** VIP at −15°, Standard at 30°, Auto at 75°, measured from 12 o'clock.
- **Always print the setting beside it.** Position alone is not a label.
- **It turns** in 220 ms with `cubic-bezier(.3, 0, .1, 1)` and doesn't bounce. Dragging pulls towards the nearest stop.
- **Four ways to turn it:** drag, click a stop, arrow keys, or a tap on the knob, which moves it one stop on. Underneath it is a group of three radio buttons, so a screen reader hears "Acme's setting, Standard, 2 of 3".
- **Say what it does** next to any Dial that can be turned:

| Setting | The line beside it |
|---|---|
| VIP | Every message waits for you. |
| Standard | First nudges go out on their own once you've approved three for this client. Everything else waits for you. |
| Auto | First nudges and follow-ups go out on their own. Firm, final and large ones still wait for you. |

| Size | Where | Can be turned |
|---|---|---|
| 132 px | Client page in the app | Yes |
| 84 px | The open card in the inbox | Yes |
| 38 px | Rows | No, it's a picture with the setting printed |
| Under 32 px | Nowhere. Print the word instead | |

The Dial never spins as a loader, never decorates, and never appears on anything a client sees.

---

## 6. The day line

The landing page's row of days (3, 10, 21, 35, Paid) becomes the way the app shows where an invoice is.

```
 Due ───●───────●─────────◐──────────────○
        3       10        21             35
        Jan 2   Jan 9     goes today     Jan 24... 
```

- A line from the due date to the last message, with one stop per message, at the workspace's own days.
- **Filled dot:** sent. **Ring with a filled center:** the one you're looking at. **Hollow dot:** still to come.
- A small half-sun sits on the line at today's day, and the line up to it is ink. The rest is `rest`.
- Under each stop: the date it went, or what will happen ("Waits for you", "Goes out on its own").
- Screen readers get the same thing as an ordered list.

It appears on the invoice page in full, and in the open card as a thin version without the second line of labels.

---

## 7. Pieces

### Buttons

| Kind | Looks like | Use |
|---|---|---|
| **Call** | Green pill ending in a white tile with the Dial's pointer. On hover the pointer turns and becomes an arrow | The one step that moves you on: *Continue*, *Connect Stripe*, *Go live*, *Subscribe*. At most one on a screen |
| **Main** | Green, 10 px corners | The answer to the card in front of you: *Approve*, *Save* |
| **Plain** | White with a 1.5 px line | The other choices |
| **Ink** | Ink ground, white text | Deleting. The words say what goes |
| **Link** | Green, underlined 4 px below | Small actions in a sentence: *Undo* |
| **Arrow** | Round, outlined, 44 px | Stepping back and forward |

- Labels are verbs: *Approve*, *Skip*, *Mark handled*. Never *OK*, *Submit* or *Yes*.
- Every target is at least 44 px high on touch.
- While it works, the label changes ("Sending…") and the button can't be pressed again. No spinners.
- If a button can't be used, say why beside it. Don't hide it, and don't just gray it out.

### Pills
**Tone pill:** outline, weight carries the tone, `final` on `final-wash` for Final only. **Setting:** the word in quiet ink after the client's name. No other pills. Status is a sentence.

### Cards and rows
Rows are white, flat, 14 px corners, 10 px apart. One row is open at a time. The open one gets a 1.5 px ink outline and the shadow.

### A message
A white sheet with 6 px corners: sender and recipient, subject, text in Newsreader, the link the client will press, the agency's footer. A status line below says what happens, with a filled dot when it goes out and a hollow one when it waits.

### Banners
One at a time, under the top bar, in this order: Stripe can't be reached, the plan has ended, Test Mode is on. Test Mode uses the wash. The other two are white with an ink outline. Each is one sentence and one action.

### Fields
56 px high in setup, 48 px elsewhere, white, 1.5 px `rest` outline, label above and always visible. An error sits under its field, in ink, and says how to fix it. The field keeps what was typed.

### Dialogs
Only to confirm something that can't be undone, or to pick a date. White, 14 px corners, standing up. Focus moves in, Escape closes, focus goes back.

### Waiting, empty and broken
- **Waiting:** say what is happening ("Reading your invoices…"). If it takes over 10 seconds, say that nothing is being sent.
- **Empty:** a sentence that tells the truth and one thing to do.
- **Broken:** what happened, what it means for their clients, what to do. "We can't reach Stripe, so nothing will be sent until we can."

---

## 8. Movement

| What | How long | Curve |
|---|---|---|
| Dial, pointer, day line | 220 ms | `turn` · .3, 0, .1, 1 |
| Hover, press, color | 150 ms | `turn` |
| A card opening, its shadow stretching | 260 ms | `out` · .16, 1, .3, 1 |
| A page or message arriving | 450 ms, once | `out` |

Things move because you did something. Nothing loops, nothing pulses, and numbers don't count up in the app. With reduced motion on, everything simply appears.

---

## 9. The frame

```
┌───────────────────────────────────────────────────────────────┐
│ Folyu   Inbox  Clients  Results  Settings          Fieldwork ▾ │  white, 1 px line below
├───────────────────────────────────────────────────────────────┤
│ Test Mode is on. Every message comes to you…          Go live  │  one banner at most
│                                                               │
│   4 invoices need you this week            $12,450   $4,200   │  title is a sentence
│   Monday, January 11                       came in   promised │
│                                                               │
│   (one column of sheets, 1120 px at most)                     │  paper
└───────────────────────────────────────────────────────────────┘
```

- **Wide (1024 and up):** as drawn.
- **Tablet (640 to 1023):** the same, sums drop below the title.
- **Phone:** the links move to a bar at the bottom with a word under each picture. The open card's main button takes the full width, with the other three in a row under it. Keyboard hints disappear.

The company's name at the right opens a small menu: the address you're signed in with, *Plan and billing* and *Sign out*.

There is no sidebar. Five places don't need one.

---

## 10. The screens

Every screen below has one job, and the title says it.

### 1. Landing page (`/`)
Design 2 as approved. Two additions: *Sign in* in the menu, and *Start free* on the first step of the prices. The form saves the request and promises an audit within 24 hours. Prices come from `shared/src/prices.ts`, never from the page itself.

- **The bar.** From 880 px wide the links stand in it, always on one line. Below that there's a button, *Menu* with a small v, and the links open in a sheet under it, each with a line about where it leads. Up to 640 px *Sign in* is in there too. It closes on a choice, on Escape, on a tap beside it and when the keyboard leaves it. On a phone the small audit button waits until you scroll, because the large one is in view.
- **Follow-ups.** The big name stays in view while the messages go by. On a phone or an upright tablet the words pass below it. In a short, wide window, like a phone held sideways, they pass beside it. The big button is in view down to 280 px of height.
- **How it works.** The section stays put while you scroll. Each step opens in turn and its picture slides in from the right while the last one leaves. A click or an arrow scrolls to that step, so there's one way things move. On a phone the picture stands above the list. In a window under 560 px high there's no room to stay put, so a click opens a step.
- **The end.** The audit form stays put and the footer climbs over it until all of it is there: one window high, with the name filling what's left and our address in the last line. On a small phone the words beside the setting make room for that, and in the lowest windows the second link to the audit does too. The bar leaves when the footer arrives, unless somebody is in it with the keyboard.
- **Without movement** (the visitor's own setting) pictures change without sliding. **Without scripts** everything stands open, one thing below the other, and what only a script could fill is left out. Visitors get the same page when ours doesn't arrive or stops halfway (`plain.css` and `plain.js`).

### 2. Sign-in (`/sign-in`)
**Job:** get in without a password. A sheet with one field and one button, and Google below it when it's set up. After sending: "Check your email. We sent a link to maya@fieldwork.com. It works once, for one hour." The address stands in the text, where a long one can wrap. The link opens a page with one button, *Open Folyu*, because mail scanners open links by themselves and would use it up.

### 3. Setup (`/setup`)
**Job:** real invoices in the inbox in under ten minutes, with nothing sent. Three steps on one page, the current one open, finished ones folded to a line.
1. **Your company.** Name, your name, postal address ("It goes at the foot of every message. US email law asks for it").
2. **Connect Stripe.** The Call button opens Stripe's key page filled in. Written steps beside it. A field for the key, checked live. "Read-only, encrypted, and you can revoke it any time."
3. **Two settings in Stripe.** Each with a link and a tick box, and one line on what goes wrong otherwise.

Then: "Reading your invoices… Nothing will be sent." And the inbox: "We found 11 open invoices, and $38,400 is overdue. Nothing has been sent." Below it, what's worth doing before going live: approve one and read it in your own inbox, and paste a few past emails.

### 4. Money Inbox (`/inbox`)
**Job:** clear the week in ten minutes. This is the home screen.
- **Top:** the title counts what's left, with "7 of 11 done" beside the date. On the right, what came in.
- **Answers** first: clients who promised, replied, reported a problem or asked for paperwork. Each card is a sentence, the client's own words if any, and two or three actions. An action that needs an answer (a date, a step to carry on with) asks for it in place of the buttons, with *Back* beside it, so there is one green button at a time. Once you've decided, it folds to one line that says what happens next, and stays until you leave the page.
- **The queue,** grouped by client, most pressing first. A small "Why this order?" explains it in one sentence.
- **On their way:** every message that's approved and hasn't left yet, each with *Undo* and who let it go: "You approved it." or "It goes out on its own."
- **Open card:** Dial and setting on the left. Then client, invoice and project, days late, how they usually pay, the last message, who it goes to, the thin day line, the draft, the four actions, the tones.
- **Keys:** A, E, S, K, and the up and down arrows. They do nothing while you type in a field.
- **After approving,** the row folds to one line, "Going to Dana in 15 minutes. *Undo*", and the next card opens.
- **Empty:** "All clear. Nothing needs a nudge. $12,450 collected this month."

### 5. Message editor (`/messages/[id]`)
**Job:** make it sound like you. The message as the client will see it, on a sheet, edited in place. Beside it: the tone as four steps, *Write it again*, *Send test to me*. The link and the footer are shown and can't be edited away. If a threat is typed in, we say so and let the owner decide.

### 6. Clients (`/clients`) and one client (`/clients/[id]`)
**Job:** decide how much this client may get without you. The large Dial and its line come first. Then how they usually pay, who we write to, the reminder before the due date, mute, their open invoices, and everything that happened, newest first.

### 7. One invoice (`/invoices/[id]`)
**Job:** where is this, and what happens next? Amount, what Stripe says, the day line in full, the next message, and the story so far.

### 8. Settings (`/settings`)
Short sections in the order an owner meets them: Your company, Your page for clients, When we write, Limits, Your voice, Stripe, Test Mode, Stopped addresses, Delete this workspace. Each saves on its own and says "Saved" beside the button.

### 9. Results (`/results`)
**Job:** is this working? Five numbers with a sentence each, then every payment as a line: "Acme paid $6,800, two days after your second message." No charts in v1. Export as CSV.

### 10. The client page (`/p/…`)
**Job:** let the client answer in one press. The agency's logo and color, the invoice, the amount, four choices. After each, a plain confirmation. Paid: "Already paid, thank you." A form that can't be saved stays open, says why, and keeps what was typed. Works without JavaScript, on a phone, in one hand. No Folyu, no green, no Dial.

### 11. Billing (`/billing`)
What you're on, when it ends, what it costs next, and one Call button.

---

## 11. Email

**To clients:** looks like a note a person wrote. System font, left-aligned, no header, no logo, no button. One link in the text: "Pay it, pick a date, or tell me what's wrong". Then the sign-off, a hairline, the agency's address and "Stop reminders to this address". Every one also has a plain-text version.

**To owners:** paper ground, white sheet, the wordmark at the top, one sentence and one green button.

---

## 12. Words

| Say | Not |
|---|---|
| message, nudge | touch, dunning, reminder sequence |
| Folyu writes a draft | AI, agent, generate, smart |
| Firm and final messages always wait for you. | Nothing is ever sent without your approval |
| Acme paid $6,800, two days **after** your second message. | Your message recovered $6,800 |
| What came in | Recovery analytics |
| 12 days late | Overdue: 12d |

- Name the client, the amount and the day. "Acme owes $6,800. It was due 12 days ago."
- Write to the owner as *you*. Folyu is *we* only when something is our fault or our job.
- US spelling, US dates ("Friday, January 15"), 12-hour times.
- No exclamation marks, no "Oops", no jokes about money.
- In public, no "only", "first" or "nobody else", no rival's name, no figure of our own, no SOC 2.

---

## 13. Everyone can use it

- Text contrast 4.5:1 or better, lines and rings that matter 3:1.
- Everything works from the keyboard, in reading order, with a 3 px green ring that is never removed.
- Color, weight and shadow always have a word beside them.
- Changes are announced politely: "Approved. Going to Dana in 15 minutes."
- Works at 320 px wide and at 200% zoom without scrolling sideways.
- Reduced motion is honored everywhere, the landing page included.

---

## 14. Before you call a new screen done

1. Does the title say what's here or what to do, as a sentence?
2. Is everything green something you can press or turn? Is every amount ink?
3. Does only one sheet stand up?
4. Could a client ever see this? Then no Folyu look at all.
5. Are waiting, empty and broken all designed?
6. Can you do it with the keyboard alone, on a phone, and with motion turned off?
7. Read every sentence aloud. Would a good assistant say it?
