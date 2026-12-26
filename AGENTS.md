# Rules for anyone changing this code, people and agents alike

Read `docs/prd.md` for what, `architecture.md` for where, `docs/design.md` for how it looks and talks. If they disagree with a request, ask.

**Never break these**

1. **Nothing firm without the owner.** A Firm or Final message goes out only when the owner approved that very message. It's locked in three places: `evaluateTouch`, the dispatcher, and a `CHECK` in the database. Don't loosen any of them.
2. **One function decides what may send:** `backend/src/domain/evaluate-touch.ts`. Don't write a second rule somewhere else.
3. **Ask Stripe right before every send.** No answer, no send.
4. **Never twice.** Claims, versions and idempotency keys stay.
5. **An owner's Stripe key is opened only in `backend/src/integrations/owner-stripe.ts`.** It's never logged, never returned, never sent to the browser.
6. **Owner pages use `asOwner`.** `system()` skips row-level security, so every query there names its workspace.
7. **Money is integer cents with a currency.** No floats, and never add two currencies.
8. **Client emails and replies never go to a language model, main or fallback.** The model picks no date, amount or recipient, and every draft passes `backend/src/domain/draft-check.ts`.
9. **A client sees the agency, not us.** Nothing of Folyu's look or name in `frontend/src/app/(client)`.
10. **No sample data in the app.** Pretend things live in `dev/`, and neither `frontend/` nor `backend/` ever imports it.
11. **The admin view is read-only and allowlisted.** `/admin` is only for the sign-in addresses in `ADMIN_EMAILS`. It reads across workspaces with `system()`; it never writes there, never sends, and never shows an owner's Stripe key.

**Where code goes.** What somebody sees is in `frontend/`. What decides, saves or sends is in `backend/`. Pages call `backend/src/use-cases`, and only what `exports` in `backend/package.json` lists. `architecture.md` §5 and §14 have the rest, and `tests/unit/structure.test.ts` fails when an import points the wrong way. The logo and the colors are changed in `brand/`, never in a copy.

**Before you say it's done:** `npm run typecheck && npm test && npm run test:db && npm run build && npm run test:e2e`. A new rule gets a test in `tests/unit`, a new use case one in `tests/db`, a new screen a line in `tests/e2e/every-page.test.ts`. The front page has its own in `tests/e2e/front-page.test.ts`.

**Words.** Say "message" or "nudge", never "touch", "dunning" or "AI". A payment came *after* a message, never because of it. `docs/design.md` §12 has the list.
