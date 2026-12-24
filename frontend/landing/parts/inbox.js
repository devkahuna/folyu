// The Monday Money Inbox, working. Sample clients are the ones in the brand guide. Rules follow PRD 5.2, F2 and section 9.
import { $, $$, esc, miniDial, refuse, NEXT, BACK, calm } from './ui.js';
import { SETTINGS } from './rules.js';
const TONES = ['Friendly', 'Standard', 'Firm', 'Final'], W = [380, 500, 680, 850], BY = 'Friday, January 22';
const CLIENTS = [
  { id: 'acme', name: 'Acme', who: 'Dana', no: 1042, job: 'Phase 2 identity', amt: '$6,800.00', late: 12, due: 'December 30', set: 1, tone: 0, more: 'Usually pays around the 20th.' },
  { id: 'north', name: 'Northline', who: 'Sam', no: 1038, job: 'website retainer', amt: '$2,140.00', late: 22, due: 'December 20', set: 0, tone: 2, more: 'Usually pays within a week.' },
  { id: 'bright', name: 'Bright & Co', who: 'Priya', no: 1029, job: 'launch film', amt: '$1,271.50', late: 36, due: 'December 6', set: 2, tone: 3, more: 'Final always waits for you.' },
  { id: 'halden', name: 'Halden Partners', who: 'Tom', no: 1035, job: 'annual report', amt: '$4,200.00', late: 9, due: 'January 2', set: 1, tone: 0, promise: 'Friday, January 15' },
];
const short = (c) => c.amt.replace('.00', '');
const DRAFT = [
  (c) => (c.id === 'acme' ? 'Hi Dana, bumping invoice #1042 for the Phase 2 identity work ($6,800, due 12 days ago). Your team usually pays us around the 20th. Is anything blocked on your end that I can clear?' : `Hi ${c.who}, a quick nudge on invoice #${c.no} for the ${c.job} (${short(c)}, due ${c.late} days ago). Is anything blocked on your end that I can clear?`),
  (c) => `Hi ${c.who}, invoice #${c.no} for ${short(c)} was due on ${c.due} and is still open. Which day should I expect it?`,
  (c) => `Hi ${c.who}, invoice #${c.no} is now ${c.late} days late. Please pay the ${short(c)} by ${BY}, or call me so we can fix what’s holding it up.`,
  (c) => `${c.who}, this is my last reminder about invoice #${c.no}. If the ${short(c)} isn’t paid by ${BY}, I’ll pause our work until it is.`,
];
const NUM = ['No', '1', '2', '3', '4'];

export function inbox(root, { split = false } = {}) {
  const st = CLIENTS.map((c) => ({ set: c.set, tone: c.tone, done: null, text: null })); let at = 0, edit = false, timer = 0;
  const text = (i) => st[i].text ?? DRAFT[st[i].tone](CLIENTS[i]), left = () => st.filter((s) => !s.done).length;
  const key = (k) => `<kbd aria-hidden="true">${k}</kbd>`;
  const said = (i) => { const c = CLIENTS[i], d = st[i].done; return { approve: `Going to ${c.who} in 15 minutes.`, snooze: 'Snoozed until Thursday, January 14.', skip: 'Skipped. You handled it.', right: `Waiting for ${c.promise}.`, chase: `Going to ${c.who} in 15 minutes.` }[d]; };
  const pill = (i) => `<span class="pill${st[i].tone === 3 ? ' red' : ''}" style="font-weight:${W[st[i].tone]}">${TONES[st[i].tone]}</span>`;
  function detail(i) {
    const c = CLIENTS[i], s = st[i];
    if (s.done) return `<div class="ib-done"><p>${said(i)}</p><button class="ib-link" data-do="undo">Undo</button></div>`;
    if (c.promise) return `<p class="ib-draft plain">${c.who} promised ${short(c)} by ${c.promise}. The chase is paused until then.</p><div class="ib-acts"><button class="ib-btn main" data-do="right">Looks right</button><button class="ib-btn" data-do="chase">Chase now</button></div>`;
    return `${edit ? `<textarea class="ib-draft" aria-label="Message to ${c.who}" rows="5">${esc(text(i))}</textarea>` : `<p class="ib-draft">${esc(text(i))}</p>`}
      <div class="ib-acts"><button class="ib-btn main" data-do="approve">Approve${key('A')}</button><button class="ib-btn" data-do="edit">${edit ? 'Save' : 'Edit'}${key('E')}</button><button class="ib-btn" data-do="snooze">Snooze${key('S')}</button><button class="ib-btn" data-do="skip">Skip${key('K')}</button>
      <div class="ib-tones" role="group" aria-label="Tone">${TONES.map((t, k) => `<button data-tone="${k}" aria-pressed="${k === s.tone}" class="${k === 3 ? 'red' : ''}" style="font-weight:${W[k]}">${t}</button>`).join('')}</div></div>`;
  }
  const head = (i) => { const c = CLIENTS[i], s = st[i]; return `<button class="ib-dial" data-dial aria-label="${esc(c.name)} is on ${SETTINGS[s.set].name}. Turn the dial">${miniDial(s.set)}<span>${SETTINGS[s.set].name}</span></button>`; };
  const meta = (c) => (c.promise ? `Promised to pay by ${c.promise}.` : `Invoice #${c.no}, ${c.job}. ${c.late} days late.`);
  function row(i) {
    const c = CLIENTS[i], s = st[i], on = i === at;
    return `<li class="ib-row${on ? ' on' : ''}${s.done ? ' done' : ''}" data-i="${i}"><button class="ib-open" data-open="${i}" ${split ? `aria-current="${on}"` : `aria-expanded="${on}"`}><span class="ib-md">${miniDial(s.set)}</span><span class="ib-name"><b>${esc(c.name)}</b> <i>${SETTINGS[s.set].name}</i><small>${s.done && (split || !on) ? said(i) : meta(c)}</small></span>${c.promise || s.done ? '' : pill(i)}<span class="ib-amt num">${c.amt}</span></button>${s.done && !on ? `<button class="ib-link ib-un" data-undo="${i}" aria-label="Undo, ${esc(c.name)}">Undo</button>` : ''}${!split && on ? `<div class="ib-in">${head(i)}<div class="ib-body"><p class="ib-more">${c.more || ''}</p>${detail(i)}</div></div>` : ''}</li>`;
  }
  root.innerHTML = `<div class="ib-top"><div><h3 class="ib-h" aria-live="polite"></h3><p class="ib-date">Monday, January 11</p></div><dl class="ib-sums num"><div><dt>recovered this month</dt><dd>$12,450</dd></div><div><dt>promised this week</dt><dd>$4,200</dd></div></dl></div><ol class="ib-list"></ol>${split ? '<div class="ib-card" aria-live="polite"></div>' : ''}<div class="ib-foot"><div class="turn"><button class="arrow back" data-nav="-1" aria-label="Previous invoice">${BACK}</button><button class="arrow" data-nav="1" aria-label="Next invoice">${NEXT}</button></div><p class="ib-pos num"></p><button class="ib-link ib-again" data-again hidden>Start again</button></div>`;
  function draw(focus, move) {
    const n = left(); $('.ib-h', root).textContent = n ? `${NUM[n]} ${n === 1 ? 'invoice needs' : 'invoices need'} you this week` : 'All clear. Nothing needs a nudge.';
    $('.ib-list', root).innerHTML = CLIENTS.map((_, i) => row(i)).join(''); $('.ib-pos', root).textContent = `${at + 1} of ${CLIENTS.length}`; $('.ib-again', root).hidden = n > 0;
    $$('[data-nav]', root).forEach((b) => b.setAttribute('aria-disabled', String((+b.dataset.nav < 0 && at === 0) || (+b.dataset.nav > 0 && at === CLIENTS.length - 1))));
    if (split) {
      const c = CLIENTS[at], card = $('.ib-card', root); card.innerHTML = `<article class="ib-sheet${move ? ' ' + move : ''}" data-i="${at}"><header>${head(at)}<div class="ib-who"><b>${esc(c.name)}</b><span>${meta(c)} ${c.more || ''}</span></div><b class="ib-amt num">${c.amt}</b></header>${detail(at)}</article>`;
    }
    if (focus) { const f = $(focus, root); f?.focus({ preventScroll: true }); if (f?.matches('textarea')) f.setSelectionRange(f.value.length, f.value.length); }
  }
  const go = (i, move) => { clearTimeout(timer); at = Math.max(0, Math.min(CLIENTS.length - 1, i)); edit = false; draw(null, move); };
  function act(what, focus) {
    const s = st[at], c = CLIENTS[at];
    if (what === 'undo') { s.done = null; clearTimeout(timer); return draw(focus && '[data-do=approve],[data-do=right]'); }
    if (s.done) return; if (what === 'edit' && !c.promise) { if (edit) s.text = $('textarea', root).value.trim() || null; edit = !edit; draw(edit ? 'textarea' : focus && '[data-do=edit]'); return; }
    if (c.promise && !['right', 'chase'].includes(what)) return; if (edit) { s.text = $('textarea', root).value.trim() || null; edit = false; }
    s.done = what; draw(focus && '[data-do=undo]'); clearTimeout(timer);
    if (split && !calm.matches) $('.ib-sheet', root)?.classList.add(what === 'approve' || what === 'chase' ? 'sent' : 'put');
    const next = st.findIndex((x, k) => k > at && !x.done), any = st.findIndex((x) => !x.done), to = next >= 0 ? next : any; if (to >= 0) timer = setTimeout(() => { const f = root.contains(document.activeElement); go(to, 'deal'); if (f) $('[data-do]', root)?.focus({ preventScroll: true }); }, 1700);
  }
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.open) { const i = +d.open; go(i, 'deal'); $(`[data-open="${i}"]`, root)?.focus({ preventScroll: true }); }
    else if (d.do) act(d.do, true);
    else if (d.undo) { go(+d.undo, 'deal'); act('undo', true); }
    else if (d.tone) { st[at].tone = +d.tone; st[at].text = null; edit = false; draw(`[data-tone="${d.tone}"]`); }
    else if ('dial' in d) { st[at].set = (st[at].set + 1) % 3; draw('[data-dial]'); }
    else if (d.nav) { if (b.getAttribute('aria-disabled') === 'true') return refuse(b); go(at + +d.nav, 'deal'); }
    else if ('again' in d) { st.forEach((s, i) => Object.assign(s, { set: CLIENTS[i].set, tone: CLIENTS[i].tone, done: null, text: null })); go(0, 'deal'); }
  });
  root.addEventListener('keydown', (e) => {
    if (e.target.matches('textarea') || e.metaKey || e.ctrlKey || e.altKey) return; const k = e.key.toLowerCase(), m = { a: 'approve', e: 'edit', s: 'snooze', k: 'skip' }[k];
    if (m) { e.preventDefault(); act(m, true); } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const i = Math.max(0, Math.min(CLIENTS.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1))); go(i, 'deal'); $(`[data-open="${i}"]`, root)?.focus({ preventScroll: true }); }
  });
  draw();
}
