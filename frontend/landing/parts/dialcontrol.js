// Turning the dial: drag it, click a stop, use the arrow buttons or the arrow keys. 220 ms, no bounce, as the brand guide asks.
import { STOPS } from '../three/geo.js';
import { calm } from './ui.js';
const ease = (t) => 1 - (1 - t) ** 3.6;

const buzz = () => { try { if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(8); } catch { /* not allowed here */ } };

export function dialControl({ value = 1, grab, radios, arrows, toDesk, onTurn, onChange }) {
  let i = value, angle = STOPS[i], from = angle, to = angle, t0 = 0, dur = 0, drag = null, raf = 0, stop = STOPS.map((_, k) => +(k === i));
  const emit = () => onTurn(angle, stop);
  const loop = (now) => {
    raf = 0; let busy = false;
    if (dur) { const p = Math.min(1, (now - t0) / dur); angle = from + (to - from) * ease(p); if (p < 1) busy = true; else dur = 0; }
    stop = stop.map((v, k) => { const g = +(k === i), n = v + (g - v) * 0.28; if (Math.abs(g - n) > 0.004) busy = true; return Math.abs(g - n) > 0.004 ? n : g; });
    emit(); if (busy || drag) raf = requestAnimationFrame(loop);
  };
  const wake = () => { if (!raf) raf = requestAnimationFrame(loop); };
  const turnTo = (a, ms) => { from = angle; to = a; t0 = performance.now(); dur = calm.matches ? 1 : ms; wake(); };
  function set(k, { ms = 220, quiet = false } = {}) {
    k = Math.max(0, Math.min(2, k)); const changed = k !== i; i = k; turnTo(STOPS[k], ms);
    radios.forEach((r, n) => { r.checked = n === k; }); arrows.forEach((b) => b.setAttribute('aria-disabled', String((+b.dataset.turn < 0 && k === 0) || (+b.dataset.turn > 0 && k === 2))));
    if (changed && !quiet) buzz(); onChange(k, changed);
  }
  radios.forEach((r, k) => r.addEventListener('change', () => set(k)));
  arrows.forEach((b) => b.addEventListener('click', () => { if (b.getAttribute('aria-disabled') === 'true') { b.classList.remove('no'); void b.offsetWidth; b.classList.add('no'); return; } set(i + +b.dataset.turn); }));
  const at = (e) => { const r = grab.offsetParent.getBoundingClientRect(); const [x, y] = toDesk(e.clientX - r.left, e.clientY - r.top); return (Math.atan2(x, y) * 180) / Math.PI; };
  grab.addEventListener('pointerdown', (e) => { if (e.button) return; drag = { a: at(e) - angle, moved: 0, x: e.clientX, y: e.clientY }; dur = 0; try { grab.setPointerCapture(e.pointerId); } catch { /* fine without */ } grab.classList.add('on'); wake(); });
  grab.addEventListener('pointermove', (e) => {
    if (!drag) return; drag.moved = Math.max(drag.moved, Math.hypot(e.clientX - drag.x, e.clientY - drag.y)); if (drag.moved < 4) return;
    let a = at(e) - drag.a; a = ((((a + 180) % 360) + 360) % 360) - 180; a = Math.max(STOPS[0] - 5, Math.min(STOPS[2] + 5, a)); a = a < STOPS[0] ? STOPS[0] + (a - STOPS[0]) * 0.4 : a > STOPS[2] ? STOPS[2] + (a - STOPS[2]) * 0.4 : a;
    const n = STOPS.reduce((b, v, k) => (Math.abs(v - a) < Math.abs(STOPS[b] - a) ? k : b), 0), d = a - STOPS[n]; angle = STOPS[n] + d * Math.min(1, 0.35 + Math.abs(d) / 16);
    if (n !== i) { i = n; radios.forEach((r, k) => { r.checked = k === n; }); buzz(); arrows.forEach((b) => b.setAttribute('aria-disabled', String((+b.dataset.turn < 0 && n === 0) || (+b.dataset.turn > 0 && n === 2)))); onChange(n, true); }
  });
  const up = () => { if (!drag) return; const tap = drag.moved < 4; drag = null; grab.classList.remove('on'); set(tap ? (i + 1) % 3 : i); radios[i].focus({ preventScroll: true }); };
  grab.addEventListener('pointerup', up); grab.addEventListener('pointercancel', up); grab.addEventListener('lostpointercapture', up);
  return { set, get value() { return i; }, get angle() { return angle; }, jump(a) { angle = from = to = a; dur = 0; emit(); }, sweep(a, ms) { turnTo(a, ms); }, start() { set(i, { ms: 1, quiet: true }); } };
}
