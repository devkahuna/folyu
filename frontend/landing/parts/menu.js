// The links behind the Menu button, on screens with no room for them in the bar. The CSS decides which screens those are.
import { $, $$ } from './ui.js';

export function menu(nav) {
  const button = $('.menu', nav), panel = $('nav', nav), links = $$('a[href^="#"]', panel);
  const isOpen = () => button.getAttribute('aria-expanded') === 'true';
  const set = (open) => { if (open === isOpen()) return; button.setAttribute('aria-expanded', String(open)); nav.classList.toggle('open', open); };
  button.addEventListener('click', () => set(!isOpen()));
  // It closes when you choose something, press Escape, tap beside it, tab out of it, or turn the tablet and the links fit again
  panel.addEventListener('click', (e) => { if (e.target.closest('a')) set(false); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOpen()) { set(false); button.focus(); } });
  document.addEventListener('pointerdown', (e) => { if (!e.target.closest('.mm')) set(false); });
  nav.addEventListener('focusout', (e) => { if (e.relatedTarget && !e.relatedTarget.closest('.mm')) set(false); });
  addEventListener('resize', () => { if (!button.offsetParent) set(false); });
  return { close: () => set(false), isOpen, here: (id) => links.forEach((a) => (a.hash === id ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'))) };
}
