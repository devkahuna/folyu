// Small helpers the parts of the page share.
export const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const calm = matchMedia('(prefers-reduced-motion: reduce)');
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t, smooth = (t) => t * t * (3 - 2 * t);
export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const A = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 12h15M13 5.5l6.5 6.5-6.5 6.5"/></svg>', B = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19.5 12h-15M11 5.5L4.5 12l6.5 6.5"/></svg>';
export const NEXT = A + A, BACK = B + B;

// the small dial that sits beside every client, with its three stops
export const miniDial = (set) => `<svg class="mini" viewBox="-100 -160 260 260" aria-hidden="true"><circle class="mk" r="100"/><rect class="mp" x="-10" y="-80" width="20" height="71" rx="10" style="transform:rotate(${[-15, 30, 75][set]}deg)"/>${[[-38.31, -142.96], [74, -128.17], [142.96, -38.31]].map(([x, y], i) => `<circle class="ms${i === set ? ' on' : ''}" cx="${x}" cy="${y}" r="17"/>`).join('')}</svg>`;

// Heavy work waits until the opening words have landed, so it can't freeze them halfway.
export const afterWords = (el, job) => { let done = false; const go = () => { if (!done) { done = true; requestAnimationFrame(() => setTimeout(job, 0)); } }; const a = calm.matches ? null : el.getAnimations?.()[0]; if (a) a.finished.then(go, go); else go(); setTimeout(go, 1600); };

export const refuse = (b) => { b.classList.remove('no'); void b.offsetWidth; b.classList.add('no'); };
export const enable = (b, ok) => b.setAttribute('aria-disabled', String(!ok));

export function wire() {
  document.documentElement.classList.add('js');
  // links inside the page, done here so they also work in a sandboxed preview
  document.addEventListener('click', (e) => {
    const a = e.target.closest?.('a[href^="#"]'); if (!a) return; e.preventDefault(); const t = document.getElementById(a.getAttribute('href').slice(1)); if (!t) return;
    if (t.id === 'top') scrollTo({ top: 0, behavior: calm.matches ? 'auto' : 'smooth' }); else t.scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth' });
    const part = t.matches('.at') ? t.nextElementSibling : t, h = part.matches('main,section') ? $('h1,h2', part) || part : part; h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true });
  });
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -12% 0px', threshold: 0.05 });
  $$('.rise,.wipe').forEach((el) => io.observe(el));
}

// a row of pictures moved by arrows, swipe or keyboard
export function rail(root) {
  const track = $('.track', root), items = $$('.track>*', root), [back, next] = $$('.arrow', root), count = $('.count b', root), bar = $('.bar i', root);
  const step = () => (items[1] ? items[1].offsetLeft - items[0].offsetLeft : track.clientWidth), max = () => track.scrollWidth - track.clientWidth;
  const sync = () => { const m = max(), x = track.scrollLeft; enable(back, x > 4); enable(next, x < m - 4); const i = m < 8 ? items.length : x > m - 4 ? items.length : Math.round(x / step()) + 1; if (count) count.textContent = i; if (bar) bar.style.transform = `scaleX(${m < 8 ? 1 : clamp((x + track.clientWidth) / track.scrollWidth, 0.08, 1)})`; };
  const go = (d, b) => { if (b.getAttribute('aria-disabled') === 'true') return refuse(b); track.scrollBy({ left: d * step(), behavior: calm.matches ? 'auto' : 'smooth' }); };
  back.addEventListener('click', () => go(-1, back)); next.addEventListener('click', () => go(1, next)); track.addEventListener('scroll', sync, { passive: true }); addEventListener('resize', sync); sync();
}
