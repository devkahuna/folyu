// How it works. The section stays on screen while you scroll: each step opens in turn, its line fills, and its picture slides in from the right.
// Where the window is too low for that, the CSS lets the section go and the steps open on a click.
import { $, $$, calm, clamp, smooth, enable, refuse } from './ui.js';

const LAST = 0.55; // the last step needs no room for a next one
const OPENS = 0.76; // how far through a step's share of the scroll the next one opens
const SLIDE = [0.56, 0.96]; // the part of that share in which the pictures change places

export function steps(root) {
  const hold = $('.hold', root), items = $$('.stp li', root), stills = $$('.stills img', root), [back, next] = $$('.turn .arrow', root), end = items.length - 1;
  let on = -1, goal = 0, goalAt = -1e4;
  const stuck = () => getComputedStyle(hold).position === 'sticky';
  const share = () => (root.offsetHeight - hold.offsetHeight) / (end + LAST);

  // `at` is where we are among the pictures: 1.5 is halfway between the second and the third
  const place = (at) => stills.forEach((s, k) => { const x = k - at, far = Math.abs(x) >= 1; s.style.setProperty('--x', x.toFixed(4)); s.style.visibility = far ? 'hidden' : ''; s.setAttribute('aria-hidden', String(Math.abs(x) > 0.5)); });
  const open = (i) => {
    if (i === on) return; on = i;
    items.forEach((l, k) => { l.classList.toggle('on', k === i); $('button', l).setAttribute('aria-expanded', String(k === i)); });
    enable(back, i > 0); enable(next, i < end);
  };
  const fill = (p) => items.forEach((l, k) => { const from = k ? k - 1 + OPENS : 0, to = k < end ? k + OPENS : end + LAST; l.style.setProperty('--f', clamp((p - from) / (to - from)).toFixed(4)); });

  function scrolled() {
    if (!stuck()) return;
    const r = root.getBoundingClientRect(); if (r.top > innerHeight || r.bottom < 0) return;
    const p = clamp(-r.top / share(), 0, end + LAST), i = Math.min(end, Math.floor(p)), f = p - i, now = f >= OPENS && i < end ? i + 1 : i;
    place(calm.matches ? now : i + (i < end ? smooth(clamp((f - SLIDE[0]) / (SLIDE[1] - SLIDE[0]))) : 0)); open(now); fill(p);
  }
  function go(i) {
    i = clamp(i, 0, end); goal = i; goalAt = performance.now();
    if (!stuck()) { open(i); place(i); return; }
    scrollTo({ top: root.getBoundingClientRect().top + scrollY + (i ? i + 0.08 : 0) * share(), behavior: calm.matches ? 'auto' : 'smooth' });
  }
  const from = () => (performance.now() - goalAt < 900 ? goal : on); // quick clicks add up while the page is still moving
  items.forEach((l, i) => $('button', l).addEventListener('click', () => go(i)));
  back.addEventListener('click', () => (from() > 0 ? go(from() - 1) : refuse(back))); next.addEventListener('click', () => (from() < end ? go(from() + 1) : refuse(next)));
  const words = $$('.stp span', root), measure = () => { root.style.setProperty('--tall', '0px'); root.style.setProperty('--tall', `${Math.ceil(Math.max(...words.map((w) => { const r = document.createRange(); r.selectNodeContents(w); return r.getBoundingClientRect().height; })))}px`); };
  const size = () => { measure(); if (stuck()) scrolled(); else { const i = Math.max(0, on); on = -1; open(i); place(i); fill(-1); } };
  open(0); place(0); size(); document.fonts?.ready.then(size); addEventListener('scroll', scrolled, { passive: true }); addEventListener('resize', size);
}
