/**
 * Pages in the owner's own Stripe dashboard.
 * The key page opens with the name and the three read permissions filled in (PRD §13). Stripe doesn't document this link,
 * so docs/launch.md has a step to try it with a real account. If it ever stops working, the written steps beside it still do.
 */
const query = ['name=Folyu', 'permissions[]=rak_invoice_read', 'permissions[]=rak_customer_read', 'permissions[]=rak_payment_intent_read'].join('&')

export const KEY_PAGE = `https://dashboard.stripe.com/apikeys/create?${query}`
export const INVOICE_REMINDERS = 'https://dashboard.stripe.com/settings/billing/invoice'
export const SUBSCRIPTION_REMINDERS = 'https://dashboard.stripe.com/settings/billing/automatic'
