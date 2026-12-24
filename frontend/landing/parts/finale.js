// The end of the page. The audit stays put while the footer climbs over it. The CSS does the sticking, this does the rest.
import { $, calm, clamp } from './ui.js';

export function finale() {
  const at = $('#audit'), ask = $('.audit'), end = $('.end'), box = $('.wrap', ask);
  const size = () => ask.style.setProperty('--stuck', `${Math.min(0, innerHeight - ask.offsetHeight)}px`); // taller than the window: it sticks once its last line has been seen
  const scrolled = () => { const c = clamp(1 - end.getBoundingClientRect().top / innerHeight); box.style.setProperty('--c', calm.matches ? 0 : c.toFixed(4)); end.style.setProperty('--c', c.toFixed(4)); };
  // Somebody going back through the form by keyboard shouldn't end up in a field under the footer
  ask.addEventListener('focusin', (e) => { if (e.target.getBoundingClientRect().bottom > end.getBoundingClientRect().top - 16) at.scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth' }); });
  new ResizeObserver(size).observe(ask); addEventListener('resize', () => { size(); scrolled(); }); addEventListener('scroll', scrolled, { passive: true }); size(); scrolled();
}
