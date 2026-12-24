// What the client sees, and what the owner sees because of it. PRD 5.4 and flows F4 to F6.
import { $, $$, esc, miniDial, enable, refuse, calm } from './ui.js';
const DATES = ['Friday, January 15', 'Wednesday, January 20', 'Friday, January 22'];
export const CHOICES = [
  { id: 'pay', label: 'Pay invoice', title: 'Your own Stripe page opens', body: 'Fieldwork’s invoice page on Stripe takes the payment. Folyu never handles the money.', back: 'Back', own: ['Acme paid $6,800, two days after your second message.', 'Drafts still waiting for this invoice are cancelled.', []] },
  { id: 'date', label: 'Pick a date to pay', title: 'When will you pay?', body: '', back: 'Back', own: (d) => [`Acme promised $6,800 by ${DATES[d]}.`, 'The chase is paused until then. If the money hasn’t arrived, we’ll draft the next message.', ['Looks right', 'Chase now', 'Snooze longer']] },
  { id: 'po', label: 'Send me the PO or paperwork', title: 'Thanks, Dana', body: 'Maya will send you what you need for invoice #1042.', back: 'Back', own: ['Dana needs paperwork for invoice #1042.', 'The chase is paused until you’ve sent it.', ['Mark as handled']] },
  { id: 'problem', label: 'There’s a problem with this invoice', title: 'Thanks for telling us', body: 'Maya will read your note and get back to you.', back: 'Back', own: ['Dana says there’s a problem with invoice #1042.', '“It still has our old billing address.” The chase is paused until you’ve dealt with it.', ['Mark as handled']] },
];
export function client(root) {
  const page = $('.cp', root), own = $('.own', root), [back, next] = $$('.arrow', root); let i = -1, d = 2, did = null;
  const brand = '<p class="cp-b"><i></i>Fieldwork</p>';
  function draw(focus) {
    const c = CHOICES[i]; root.dataset.pick = c ? c.id : '';
    page.innerHTML = !c ? `${brand}<p class="cp-m">Invoice #1042, Phase 2 identity</p><p class="cp-a num">$6,800.00</p><p class="cp-m">Due December 30</p><div class="cp-c">${CHOICES.map((x, k) => `<button data-c="${k}" class="${k ? '' : 'main'}">${x.label}</button>`).join('')}</div>`
      : `${brand}<div class="cp-v"><p class="cp-t">${c.title}</p>${c.id === 'date' ? `<div class="cp-c dates" role="group" aria-label="Date to pay">${DATES.map((x, k) => `<button data-d="${k}" aria-pressed="${k === d}">${x}</button>`).join('')}</div><p class="cp-m">Invoice #1042, $6,800.00</p>` : `<p class="cp-p">${c.body}</p>`}</div><button class="cp-back" data-back>${c.back}</button>`;
    const o = c && (typeof c.own === 'function' ? c.own(d) : c.own);
    own.innerHTML = !o ? `<div class="own-e">${miniDial(1)}<p>Pick an answer on Dana’s page and see what reaches you.</p></div>` : `<div class="own-c"><div class="own-h">${miniDial(1)}<span><b>Acme</b><small>Standard</small></span></div><p class="own-t">${esc(o[0])}</p><p class="own-p">${esc(o[1])}</p>${o[2].length ? `<div class="own-a">${o[2].map((t, k) => `<button data-o="${k}" class="${did === k ? 'did' : ''}" aria-pressed="${did === k}">${t}</button>`).join('')}</div>` : ''}</div>`;
    enable(back, i >= 0); enable(next, i < CHOICES.length - 1); if (focus) $(focus, root)?.focus({ preventScroll: true });
  }
  // on a phone the answer lands below the page, so bring it into view
  const show = () => { const r = own.getBoundingClientRect(); if (r.bottom > innerHeight) scrollBy({ top: r.bottom - innerHeight + 24, behavior: calm.matches ? 'auto' : 'smooth' }); };
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return; const x = b.dataset;
    if (x.c) { i = +x.c; did = null; draw(i === 1 ? '[data-d="2"]' : '[data-back]'); show(); } else if (x.d) { d = +x.d; did = null; draw(`[data-d="${d}"]`); } else if ('back' in x) { const k = i; i = -1; draw(`[data-c="${k}"]`); } else if (x.o) { did = +x.o; draw(`[data-o="${x.o}"]`); }
    else if (b === back || b === next) { if (b.getAttribute('aria-disabled') === 'true') return refuse(b); i += b === next ? 1 : -1; did = null; draw(); }
  });
  draw();
}
