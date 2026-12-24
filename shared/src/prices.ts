/** What Folyu costs (PRD §14). The landing page, the billing page and the Stripe setup script all read it from here. */
export const PRICES = {
  month: { cents: 39_00, lookup: 'folyu_month' },
  year: { cents: 290_00, lookup: 'folyu_year' },
} as const
export type Interval = keyof typeof PRICES

/** The first 50 workspaces pay $29 a month for their first 12 months: one Stripe coupon, so Stripe enforces both limits. */
export const FOUNDER = { coupon: 'folyu-founder', offCents: 10_00, months: 12, places: 50 } as const
export const TRIAL_DAYS = 14
