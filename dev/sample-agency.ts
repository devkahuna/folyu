import { now } from '../backend/src/lib/clock'
import type { FakeAccount, PretendStripe } from './pretend-stripe'

/** An invented agency for the pretend Stripe, so there is something to read when you try Folyu. It never touches our database. */
export const SAMPLE_KEY = 'rk_test_pretend_fieldwork_0000000000000000'
const DAY = 86_400_000

/** An invoice paid `late` days after it was due, `ago` days ago. */
type Past = { ago: number; late: number; amount: number; what: string }
/** An open invoice, due `late` days ago. Below zero it's still to come. */
type Open = { late: number; amount: number; what: string[]; currency?: string; part?: number }
export type AgencyClient = { name: string; person: string | null; email: string | null; past?: Past[]; open: Open[] }

const every = (months: number, late: number, amount: number, what: string): Past[] => Array.from({ length: months }, (_, n) => ({ ago: 32 + n * 30, late, amount, what }))

const CLIENTS: AgencyClient[] = [
  { name: 'Acme', person: 'Dana Reyes', email: 'dana@acme.example', past: every(4, 6, 4200_00, 'Brand retainer'), open: [{ late: 12, amount: 6800_00, what: ['Phase 2 identity'] }, { late: -2, amount: 1450_00, what: ['Business cards and stationery'] }] },
  { name: 'Northline Freight', person: 'Theo Marsh', email: 'theo@northline.example', past: every(8, 9, 11_500_00, 'Fleet livery'), open: [{ late: 24, amount: 14_200_00, what: ['Depot signage, stage 1', 'Depot signage, stage 2'] }] },
  { name: 'Bright & Co', person: 'Priya Nair', email: 'priya@brightco.example', past: every(6, 1, 950_00, 'Social templates'), open: [{ late: 3, amount: 1250_00, what: ['January social templates'] }] },
  { name: 'Halden Partners', person: 'Joan Halden', email: 'accounts@halden.example', past: every(3, 18, 3600_00, 'Annual report'), open: [{ late: 38, amount: 5200_00, what: ['Annual report, final artwork'], part: 2000_00 }] },
  { name: 'Osprey Labs', person: null, email: 'finance@osprey.example', past: [], open: [{ late: 11, amount: 3900_00, what: ['Launch site design'] }] },
  { name: 'Marigold Dental', person: 'Sam Okoro', email: 'sam@marigold.example', past: every(5, 0, 780_00, 'Website care'), open: [{ late: 4, amount: 780_00, what: ['Website care, December'] }] },
  { name: 'Cobalt Studios', person: 'Ines Vidal', email: 'ines@cobalt.example', past: every(2, 4, 2100_00, 'Title sequence'), open: [{ late: 5, amount: 2100_00, what: ['Title sequence, episode 3'] }, { late: 20, amount: 2100_00, what: ['Title sequence, episode 2'] }] },
  { name: 'Fernweh Travel', person: 'Lukas Brandt', email: 'lukas@fernweh.example', past: [], open: [{ late: 9, amount: 1800_00, what: ['Campaign illustration'], currency: 'eur' }] },
  { name: 'Quill Publishing', person: 'Ada Quill', email: 'ada@quill.example', past: every(4, 2, 1300_00, 'Cover design'), open: [{ late: -9, amount: 1300_00, what: ['Cover design, spring list'] }] },
]

export type Made = { account: FakeAccount; key: string; invoices: { id: string; number: string; client: string; open: boolean }[] }

export const addSampleAgency = (stripe: PretendStripe) => addAgency(stripe, 'Fieldwork LLC', CLIENTS, SAMPLE_KEY)

export function addAgency(stripe: PretendStripe, name: string, clients: AgencyClient[], withKey?: string): Made {
  const { account, key } = stripe.addAccount(name, withKey)
  const invoices: Made['invoices'] = []
  const at = now().getTime()
  let number = 1001
  const past = clients.flatMap((c) => (c.past ?? []).map((p) => ({ c, p }))).sort((a, b) => b.p.ago - a.p.ago)
  const ids = new Map(clients.map((c) => [c.name, stripe.addCustomer(account, { name: c.person ?? c.name, business_name: c.name, individual_name: c.person, email: c.email }).id]))
  for (const { c, p } of past) {
    const due = new Date(at - p.ago * DAY - p.late * DAY)
    const invoice = stripe.addInvoice(account, { customer: ids.get(c.name)!, amount: p.amount, due, number: String(number++), lines: [{ description: p.what, amount: p.amount }] })
    stripe.pay(account, invoice.id, { at: new Date(due.getTime() + p.late * DAY) })
    invoices.push({ id: invoice.id, number: invoice.number, client: c.name, open: false })
  }
  for (const c of clients)
    for (const o of c.open) {
      const share = Math.round(o.amount / o.what.length)
      const invoice = stripe.addInvoice(account, { customer: ids.get(c.name)!, amount: o.amount, due: new Date(at - o.late * DAY), number: String(number++), lines: o.what.map((description) => ({ description, amount: share })), ...(o.currency ? { currency: o.currency } : {}) })
      if (o.part) stripe.pay(account, invoice.id, { amount: o.part, at: new Date(at - 3 * DAY) })
      invoices.push({ id: invoice.id, number: invoice.number, client: c.name, open: true })
    }
  return { account, key, invoices }
}
