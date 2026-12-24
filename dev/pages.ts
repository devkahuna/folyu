import type { IncomingMessage, ServerResponse } from 'node:http'
import { DateTime, IANAZone } from 'luxon'
import { now } from '../backend/src/lib/clock'
import type { SentMail } from './pretend-resend'
import type { FakeAccount, FakeInvoice } from './pretend-stripe'
import { addAgency, SAMPLE_KEY, type AgencyClient } from './sample-agency'
import { WORLD_PATH as AT } from './front'
import type { World } from './world'

/**
 * Pages for people: a mailbox, the agency's Stripe, and a clock you can move.
 * They play everybody outside Folyu, so you can try every flow without one real account.
 */
export type Moves = { forward: (to: Date) => Promise<void>; reset: () => Promise<void>; busy: () => string | null; pressed: () => Promise<void>; /** Times are shown, and days are counted, where the person looking is. */ zone: string }

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const money = (cents: number, currency = 'usd') => new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cents / 100)
/** A press that does something, then comes back. */
const button = (action: string, label: string, hidden: Record<string, string> = {}, main = false) => `<form method="post" action="${AT}${esc(action)}">${Object.entries(hidden).map(([k, v]) => `<input type="hidden" name="${k}" value="${esc(v)}">`).join('')}<button${main ? ' class="main"' : ''}>${label}</button></form>`

const CSS = `*{box-sizing:border-box}body{margin:0;font:16px/1.5 system-ui,sans-serif;color:#1c1c1f;background:#e8eaed}a{color:#1f4fa3}
header{background:#1c1c1f;color:#fff;padding:14px 20px}header .in,main{max-width:1180px;margin:0 auto}header .in{display:flex;flex-wrap:wrap;gap:8px 28px;align-items:center}header a{color:#fff}header b{font-size:18px}header .now{margin-left:auto;font-variant-numeric:tabular-nums}
main{padding:22px 20px 80px;display:grid;gap:18px}.two{display:grid;gap:18px;align-items:start}@media(min-width:980px){.two{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}}
section{background:#fff;border-radius:10px;padding:18px 20px}h1{font-size:24px;line-height:1.25;margin:0 0 6px}h2{font-size:19px;margin:0 0 4px}p{margin:0 0 10px}.quiet{color:#5c6068}small{font-size:14px;color:#5c6068}
button,.b{font:600 15px/1.2 system-ui,sans-serif;min-height:40px;padding:8px 14px;border-radius:8px;border:1.5px solid #8b9099;background:#fff;color:#1c1c1f;cursor:pointer;display:inline-flex;align-items:center;text-decoration:none}button.main,.b.main{background:#1f4fa3;border-color:#1f4fa3;color:#fff}button:hover,.b:hover{border-color:#1c1c1f}form{display:inline}.row{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px;align-items:center}
input,select,textarea{font:inherit;width:100%;min-height:42px;padding:8px 10px;border:1.5px solid #8b9099;border-radius:8px;background:#fff}textarea{min-height:96px}label{display:block;font-weight:600;font-size:14px}label>*{margin-top:4px;font-weight:400;font-size:16px}
ul.list{list-style:none;margin:10px 0 0;padding:0}ul.list>li{border-top:1px solid #dfe2e6}ul.mail a{display:grid;grid-template-columns:86px minmax(0,1fr) auto;gap:2px 12px;padding:11px 0;color:inherit;text-decoration:none}ul.mail a:hover b{text-decoration:underline}ul.mail span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}ul.mail .sub{grid-column:2/-1;color:#5c6068}
.tag{justify-self:start;align-self:start;font-size:13px;font-weight:600;padding:2px 9px;border-radius:99px;background:#e2e8f5}.tag.owner{background:#efe6d2}.inv{padding:12px 0;display:grid;gap:2px}.inv .top{display:flex;justify-content:space-between;gap:12px}.late{color:#9a3412}
iframe{width:100%;border:1px solid #dfe2e6;border-radius:8px;background:#fff;min-height:420px}code{font:15px ui-monospace,monospace;background:#eef0f3;padding:3px 7px;border-radius:6px;overflow-wrap:anywhere}.note{background:#fdf3d7;padding:10px 14px;border-radius:8px}.big{font-size:34px;font-weight:650;margin:6px 0}dl{display:grid;grid-template-columns:auto 1fr;gap:4px 14px;margin:0 0 14px}dt{color:#5c6068}dd{margin:0;overflow-wrap:anywhere}`

function layout(title: string, content: string, busy: string | null, home: boolean, zone: string) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${busy ? '<meta http-equiv="refresh" content="2">' : ''}<title>${esc(title)}</title><link rel="icon" href="data:,"><style>${CSS}</style></head><body>
<header><div class="in"><b>The pretend world</b>${home ? `<a href="${AT}">Mailbox, Stripe and clock</a>` : ''}<a href="/inbox">Go to Folyu</a><span class="now">${DateTime.fromJSDate(now(), { zone }).toFormat('cccc, LLLL d, yyyy, h:mm a')} in ${zone.split('/').at(-1)!.replaceAll('_', ' ')}</span></div></header><main>${content}</main><script>{const zone=Intl.DateTimeFormat().resolvedOptions().timeZone;if(zone&&zone!=='${zone}')fetch('${AT}/do/zone',{method:'POST',body:new URLSearchParams({zone})}).then(r=>r.text()).then(t=>t==='changed'&&location.reload())}</script></body></html>`
}

const CLOSED = ['paid', 'void', 'uncollectible']
const left = (i: FakeInvoice) => i.total - i.payments.filter((p) => p.status === 'paid').reduce((sum, p) => sum + p.amount, 0)

export function pages(world: () => World, moves: Moves, appUrl: string) {
  const owners = () => new Set(world().resend.sent.filter((m) => /^"?Folyu"? </.test(m.from)).flatMap((m) => m.to))
  const forOwner = (m: SentMail) => m.to.some((t) => owners().has(t))
  const account = (): FakeAccount => world().stripe.accounts[0]!
  const day = (d: Date) => DateTime.fromJSDate(d, { zone: moves.zone })
  const page = (title: string, content: string, busy: string | null, home = true) => layout(title, content, busy, home, moves.zone)
  const nameOf = (i: FakeInvoice) => account().customers.get(i.customer)?.business_name ?? 'Somebody'

  const home = () => {
    const { resend, stripe } = world()
    const invoices = [...account().invoices.values()].sort((a, b) => a.due! - b.due!)
    const open = invoices.filter((i) => !CLOSED.includes(i.status))
    const today = day(now()).startOf('day')
    const next = nextMorning()
    const works = account().keys.get(SAMPLE_KEY)?.working
    const mail = resend.sent.slice(0, 60).map((m) => `<li><a href="${AT}/mail/${m.id}"><span class="tag ${forOwner(m) ? 'owner' : ''}">${forOwner(m) ? 'To you' : 'To a client'}</span><span><b>${esc(m.subject)}</b></span><small>${day(new Date(m.at)).toFormat('LLL d, h:mm a')}</small><span class="sub">${esc(m.to.join(', '))}</span></a></li>`)
    const rows = open.map((i) => {
      const late = Math.floor(today.diff(day(new Date(i.due! * 1000)).startOf('day'), 'days').days)
      const waiting = i.payments.some((p) => p.status === 'open')
      const id = { id: i.id }
      return `<li class="inv"><div class="top"><span><b>${esc(nameOf(i))}</b> #${esc(i.number)}</span><b>${money(left(i), i.currency)}</b></div><small class="${late > 0 ? 'late' : ''}">${esc(i.lines[0]?.description)} · ${late > 0 ? `${late} ${late === 1 ? 'day' : 'days'} late` : late === 0 ? 'due today' : `due in ${-late} days`}${waiting ? ' · a bank payment is on its way' : ''}</small><div class="row">${waiting ? button('/do/settle', 'The bank payment lands', { ...id, ok: '1' }) + button('/do/settle', 'It fails', { ...id, ok: '' }) : button('/do/pay', 'They pay', id) + button('/do/pay', 'Half of it', { ...id, half: '1' }) + button('/do/bank', 'By bank', id) + button('/do/close', 'Void it', id)}</div></li>`
    })
    return page(
      'The pretend world',
      `${moves.busy() ? `<p class="note"><b>Time is moving.</b> ${esc(moves.busy())}</p>` : ''}
<section><h1>Here you play everybody but the owner</h1><p class="quiet">The clients, their email, the agency’s Stripe, and time. Nothing here is real and nothing leaves this machine.</p>
<ol style="margin:0;padding-left:20px"><li><a href="/sign-in">Open Folyu</a> and sign in with any email address, a made-up one is fine. The link arrives in the mailbox here, not in your real one.</li><li>When it asks for a Stripe key, paste this one: <code>${SAMPLE_KEY}</code></li><li>Approve a message, come back here, move the clock an hour, and read what arrived. Then answer as the client. The black bar on top of every page brings you back.</li></ol></section>
<div class="two"><section><h2>Mailbox</h2><p class="quiet">Every email Folyu sent, to you and to clients.</p>${mail.length ? `<ul class="list mail">${mail.join('')}</ul>` : '<p>Nothing yet.</p>'}</section>
<div style="display:grid;gap:18px"><section><h2>Clock</h2><p class="quiet">Folyu’s jobs run hour by hour on the way.</p><div class="row">${button('/do/clock', 'One hour', { minutes: '60' })}${button('/do/clock', next.toFormat("'To' ccc h a"), { to: String(next.toMillis()) }, true)}${button('/do/clock', 'One week', { minutes: String(7 * 1440) })}${button('/do/clock', 'Back to now', { reset: '1' })}</div></section>
<section><h2>The agency’s Stripe</h2><p class="quiet">Folyu reads it every minute here. In real life it’s every 15.</p><div class="row">${button('/do/stripe', stripe.down ? 'Stripe is down. Bring it back' : 'Take Stripe down', { down: stripe.down ? '' : '1' })}${button('/do/key', works ? 'Delete Folyu’s key' : 'Bring the key back', { working: works ? '' : '1' })}</div>
<details style="margin-top:14px"><summary>Add an invoice</summary><form method="post" action="${AT}/do/invoice" style="display:grid;gap:10px;margin-top:10px"><label>Client<select name="customer">${[...account().customers.values()].map((c) => `<option value="${c.id}">${esc(c.business_name)}</option>`).join('')}</select></label><label>What for<input name="what" value="Logo refresh"></label><label>Amount in dollars<input name="amount" inputmode="decimal" value="2400"></label><label>Days late (use -5 for “due in 5 days”)<input name="late" inputmode="numeric" value="2"></label><span><button class="main">Add it</button></span></form></details>
<ul class="list">${rows.join('')}</ul></section></div></div>`,
      moves.busy(),
      false,
    )
  }

  const nextMorning = () => {
    const at = day(now())
    let d = at.set({ hour: 9, minute: 1, second: 0, millisecond: 0 })
    while (d <= at || d.weekday > 5) d = d.plus({ days: 1 })
    return d
  }

  const mailPage = (m: SentMail) => {
    const client = !forOwner(m)
    // Our own addresses become plain paths, so a link works wherever this page is shown
    const body = (m.html || `<pre style="font:15px/1.5 system-ui;white-space:pre-wrap">${esc(m.text)}</pre>`).replaceAll(appUrl, '')
    const reply = m.replyTo.length
      ? `<div class="two"><section><h2>${client ? 'Reply as the client' : 'Reply, as the client would'}</h2><form method="post" action="${AT}/do/reply" style="display:grid;gap:10px;margin-top:8px"><input type="hidden" name="id" value="${m.id}"><textarea name="text" aria-label="The reply">Hi, this is with our accounts team. You should see it on Friday.</textarea><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="only" value="1" style="width:auto;min-height:0;margin:0"> Their mail app answers only the first address</label><span><button class="main">Send the reply</button></span></form></section>
<section><h2>Or something goes wrong</h2><div class="row">${button('/do/bounce', 'The address doesn’t exist', { id: m.id })}${button('/do/complain', 'They mark it as spam', { id: m.id })}${button('/do/away', 'An out-of-office answer', { id: m.id })}</div></section></div>`
      : ''
    return page(m.subject, `<section><h1>${esc(m.subject)}</h1><dl><dt>From</dt><dd>${esc(m.from)}</dd><dt>To</dt><dd>${esc(m.to.join(', '))}</dd>${m.cc.length ? `<dt>Copy</dt><dd>${esc(m.cc.join(', '))}</dd>` : ''}${m.replyTo.length ? `<dt>Replies go to</dt><dd>${esc(m.replyTo.join(', '))}</dd>` : ''}<dt>Sent</dt><dd>${day(new Date(m.at)).toFormat('cccc, LLLL d, h:mm a')}</dd>${m.attachments.length ? `<dt>Attached</dt><dd>${esc(m.attachments.map((a) => a.filename).join(', '))}</dd>` : ''}</dl><iframe title="The email" sandbox="allow-same-origin" srcdoc="${esc(body)}"></iframe><script>const mail=document.querySelector('iframe');const ready=()=>{const d=mail.contentDocument;mail.style.height=d.documentElement.scrollHeight+20+'px';d.addEventListener('click',e=>{const a=e.target.closest('a[href]');if(a){e.preventDefault();location.href=a.getAttribute('href')}})};mail.contentDocument?.readyState==='complete'&&mail.contentDocument.body?.innerHTML?ready():mail.addEventListener('load',ready)</script><details style="margin-top:12px"><summary>Plain text version</summary><pre style="white-space:pre-wrap">${esc(m.text)}</pre></details></section>${reply}`, null)
  }

  const box = (title: string, content: string) => page(title, `<section style="max-width:560px;margin:3vh auto;width:100%"><p class="quiet">Pretend Stripe</p>${content}</section>`, null)
  const payPage = (i: FakeInvoice) =>
    box(
      `Invoice ${i.number}`,
      CLOSED.includes(i.status)
        ? `<h1>${i.status === 'paid' ? 'Paid. Thank you.' : 'This invoice is closed'}</h1><p>Invoice #${esc(i.number)}, ${money(i.total, i.currency)}.</p><p class="quiet">Folyu reads Stripe within a minute here, and stops writing about it.</p>`
        : i.payments.some((p) => p.status === 'open')
          ? '<h1>Your bank payment is on its way</h1><p>It takes a few days. You can make it land from the page with the mailbox.</p>'
          : `<h1>Invoice #${esc(i.number)}</h1><p>${esc(i.lines.map((l) => l.description).join(', '))}</p><p class="big">${money(left(i), i.currency)}</p><div class="row">${button('/do/pay', 'Pay by card', { id: i.id, back: '1' }, true)}${button('/do/bank', 'Pay by bank', { id: i.id, back: '1' })}</div>`,
    )

  return async (request: IncomingMessage, response: ServerResponse, url: URL, body: string): Promise<boolean> => {
    const { stripe, resend } = world()
    const html = (text: string, status = 200) => {
      response.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
      response.end(text)
      return true
    }
    /** Paths here are our own, unless they lead back to Folyu. */
    const go = (to: string) => {
      response.writeHead(303, { location: to.startsWith(appUrl) ? to.slice(appUrl.length) || '/' : AT + to })
      response.end()
      return true
    }
    const json = (data: unknown) => {
      response.writeHead(200, { 'content-type': 'application/json' })
      response.end(JSON.stringify(data))
      return true
    }
    const path = url.pathname
    if (request.method === 'GET') {
      if (path === '/') return html(home())
      // For the browser tests: the same things as data
      if (path === '/api/mail') return json(resend.sent.filter((m) => !url.searchParams.get('to') || m.to.includes(url.searchParams.get('to')!)))
      if (path === '/api/clock') return json({ now: now().toISOString(), busy: moves.busy() !== null })
      const mail = resend.sent.find((m) => path === `/mail/${m.id}`)
      if (mail) return html(mailPage(mail))
      const pay = path.match(/^\/pay\/(\w+)$/)
      const invoice = pay && stripe.find(pay[1]!)
      if (invoice) return html(payPage(invoice.invoice))
      const session = stripe.sessions.get(path.match(/^\/checkout\/(\w+)$/)?.[1] ?? '')
      if (session) {
        const price = stripe.prices.get(session.price)!
        const off = session.coupon ? (stripe.coupons.get(session.coupon)?.off ?? 0) : 0
        return html(box('Checkout', `<h1>Folyu, by the ${price.interval}</h1><p class="big">${money(price.amount - off)}</p>${off ? `<p>That’s ${money(price.amount)} with ${money(off)} off for a year.</p>` : ''}<p>${session.trialEnd ? `Nothing to pay until ${day(new Date(session.trialEnd * 1000)).toFormat('LLLL d')}.` : 'The first payment is today.'}</p><div class="row">${button('/do/subscribe', 'Subscribe', { id: session.id }, true)}<a class="b" href="${esc(session.cancelUrl.replace(appUrl, ''))}">Go back</a></div>`))
      }
      const portal = path.match(/^\/portal\/(\w+)$/)
      if (portal) {
        const s = [...stripe.subscriptions.values()].reverse().find((x) => x.customer === portal[1])
        const back = (url.searchParams.get('back') ?? '/').replace(appUrl, '')
        const hidden = { id: s?.id ?? '', back }
        return html(box('Your plan', s ? `<h1>Your Folyu plan</h1><p>${money(stripe.prices.get(s.price)?.amount ?? 0)} a ${s.interval}. It is ${esc(s.status.replace('_', ' '))}${s.cancelAtPeriodEnd ? ' and ends when the time you paid for is over' : ''}.</p><div class="row">${button('/do/plan', s.cancelAtPeriodEnd ? 'Keep it after all' : 'Cancel at the end of the period', { ...hidden, what: s.cancelAtPeriodEnd ? 'keep' : 'cancel' })}${button('/do/plan', 'The next payment works', { ...hidden, what: 'paid' })}${button('/do/plan', 'The next payment fails', { ...hidden, what: 'failed' })}${button('/do/plan', 'It ends today', { ...hidden, what: 'ended' })}</div><p style="margin-top:16px"><a href="${esc(back)}">Back to Folyu</a></p>` : '<h1>No plan yet</h1>'))
      }
      return false
    }
    if (request.method === 'POST' && path === '/api/agency') {
      const input = JSON.parse(body) as { name: string; clients: AgencyClient[]; permissions?: { invoices?: 'write' | 'none' } }
      const { account: made, key, invoices } = addAgency(stripe, input.name, input.clients)
      Object.assign(made.keys.get(key)!, input.permissions)
      return json({ key, invoices })
    }
    if (request.method !== 'POST' || !path.startsWith('/do/')) return false
    const form = new URLSearchParams(body)
    const get = (name: string) => form.get(name) ?? ''
    const mail = resend.sent.find((m) => m.id === get('id'))
    const reply = (text: string, to: string[], headers: Record<string, string> = {}) => resend.receive({ from: mail!.to[0]!, to, subject: `Re: ${mail!.subject}`, text, headers })
    switch (path.slice(4)) {
      case 'pay':
      case 'bank': {
        const found = stripe.find(get('id'))
        if (found) stripe.pay(found.account, get('id'), { processing: path.endsWith('bank'), ...(get('half') ? { amount: Math.round(left(found.invoice) / 2) } : {}) })
        await moves.pressed()
        return go(get('back') ? `/pay/${get('id')}` : '/')
      }
      case 'settle':
        stripe.settle(stripe.find(get('id'))!.account, get('id'), Boolean(get('ok')))
        await moves.pressed()
        return go('/')
      case 'close':
        stripe.close(stripe.find(get('id'))!.account, get('id'), 'void')
        await moves.pressed()
        return go('/')
      case 'invoice': {
        const amount = Math.round(Number(get('amount').replace(/[$,]/g, '')) * 100)
        const late = Math.trunc(Number(get('late')))
        if (amount > 0 && Number.isFinite(late) && account().customers.has(get('customer'))) stripe.addInvoice(account(), { customer: get('customer'), amount, due: new Date(now().getTime() - late * 86_400_000), created: new Date(now().getTime() - (Math.max(late, 0) + 14) * 86_400_000), lines: [{ description: get('what') || 'Design work', amount }] })
        await moves.pressed()
        return go('/')
      }
      case 'stripe':
        stripe.down = Boolean(get('down'))
        await moves.pressed()
        return go('/')
      case 'key':
        Object.assign(account().keys.get(SAMPLE_KEY)!, { working: Boolean(get('working')) })
        await moves.pressed()
        return go('/')
      case 'reply':
        await reply(get('text'), get('only') ? mail!.replyTo.slice(0, 1) : mail!.replyTo)
        return go('/')
      case 'away':
        await reply('I’m out of the office until January 4.', mail!.replyTo, { 'auto-submitted': 'auto-replied' })
        return go('/')
      case 'bounce':
        await resend.webhook('email.bounced', { email_id: mail!.id, to: mail!.to.slice(0, 1), bounce: { type: 'Permanent', subType: 'General', message: 'The address doesn’t exist' } })
        return go('/')
      case 'complain':
        await resend.webhook('email.complained', { email_id: mail!.id, to: mail!.to.slice(0, 1) })
        return go('/')
      case 'zone': {
        const known = IANAZone.isValidZone(get('zone')) && !/^(Etc\/)?(UTC|GMT)$/.test(get('zone'))
        if (known) moves.zone = get('zone')
        response.end(known ? 'changed' : 'kept')
        return true
      }
      case 'clock':
        if (get('reset')) await moves.reset()
        // Runs on in the background. The page reloads itself until it's done
        else if (!moves.busy()) void moves.forward(get('to') ? new Date(Number(get('to'))) : new Date(now().getTime() + Number(get('minutes')) * 60_000))
        return go('/')
      case 'subscribe':
        return go((await stripe.completeCheckout(get('id'))).successUrl)
      case 'plan': {
        const what = get('what')
        if (what === 'cancel' || what === 'keep') await stripe.changeSubscription(get('id'), { cancelAtPeriodEnd: what === 'cancel' })
        if (what === 'paid') await stripe.changeSubscription(get('id'), { status: 'active', trialEnd: null, periodEnd: Math.floor(now().getTime() / 1000) + 30 * 86_400 })
        if (what === 'failed') {
          await stripe.changeSubscription(get('id'), { status: 'past_due' })
          await stripe.changeSubscription(get('id'), {}, 'invoice.payment_failed')
        }
        if (what === 'ended') await stripe.changeSubscription(get('id'), { status: 'canceled' }, 'customer.subscription.deleted')
        response.writeHead(303, { location: get('back') || '/' })
        response.end()
        return true
      }
    }
    return false
  }
}
