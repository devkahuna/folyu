import { makeRig, makeStage2 } from './three/stage.js';
import { prepared } from './three/dial.js';
import { polar, STOPS, LOGO } from './three/geo.js';
import { outline } from './outline.js';
import { flatStage2 } from './flat.js';
import { dialControl } from './parts/dialcontrol.js';
import { SETTINGS, MESSAGES, goesOut, status } from './parts/rules.js';
import { $, $$, calm, wire, clamp, lerp, smooth, enable, refuse, afterWords } from './parts/ui.js';
import { inbox } from './parts/inbox.js';
import { client } from './parts/client.js';
import { audit } from './parts/money.js';
import { bigName } from './parts/name.js';
import { menu } from './parts/menu.js';
import { steps } from './parts/steps.js';
import { finale } from './parts/finale.js';
wire();

// ---------- the sundial ----------
const sec = $('.sundial'), stick = $('.stick'), V = $('.view'), canvas = $('canvas', V), story = $('.story'), pin = $('.pin'), nav = $('.nav'), intro = $('.intro'), readout = $('.readout'), links = menu(nav), linked = ['inbox', 'steps', 'pricing'].map((id) => $('#' + id)), foot = $('.end');
const tall = matchMedia('(max-width:900px),(max-aspect-ratio:1/1),(max-height:599px)'); // phones and upright tablets: the scene stays at the top and the words scroll below it
const beside = matchMedia('(max-height:599px) and (min-aspect-ratio:5/4)'); // a phone held sideways: they scroll beside it
const rig = makeRig(); let stage = outline(canvas, rig); // the name as a print on the ground, until the scene is built (see the end of this part)

// Camera. WIDE shows the whole name, NEAR stands beside the dial, END goes back out for the payment.
const SHOT = {
  desk: { wide: { cam: [1.74, -9.5, 8.9], look: [1.74, -0.05, 0], fov: 26, shift: [0, -0.142], fit: 1.6 }, near: { cam: [1.5, -7.0, 6.7], look: [1.72, 0.1, 0], fov: 27, shift: [-0.02, 0.045], fit: 1.76 }, end: { cam: [1.74, -9.5, 8.9], look: [1.74, -0.05, 0], fov: 26, shift: [0, -0.142], fit: 1.6 } },
  tall: { wide: { cam: [1.74, -9.5, 8.9], look: [1.74, 0.1, 0], fov: 26, shift: [0, 0.06], fit: 1.67 }, near: { cam: [0.7, -7.6, 7.2], look: [0.62, 0.32, 0], fov: 26, shift: [0, 0.06], fit: 1.02 }, end: { cam: [1.74, -9.5, 8.9], look: [1.74, 0.1, 0], fov: 26, shift: [0, 0.06], fit: 1.67 } },
};
const vec = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
// step back far enough for the shot to fit a narrow window
const fitted = (s) => { const k = Math.max(1, s.fit / (V.clientWidth / Math.max(1, V.clientHeight))); return { ...s, cam: s.look.map((v, i) => v + (s.cam[i] - v) * k) }; };
const between = (a, b, t) => { a = fitted(a); b = fitted(b); return { cam: vec(a.cam, b.cam, t), look: vec(a.look, b.look, t), fov: lerp(a.fov, b.fov, t), shift: vec(a.shift, b.shift, t) }; };

const DAYS = [null, ...MESSAGES, { id: 'paid', name: 'Paid', day: 37 }];
let day = 0, step = 0, setting = 1, dark = false;
const open = { t: 1 }, aim = [0, 0], hand = [0, 0]; // the opening sunrise, and the sun leaning after the pointer

function sheet() {
  const d = DAYS[step], paid = d.id === 'paid';
  $('.days').innerHTML = paid ? '<b>Paid</b>' : `<b class="num">${d.day}</b><span>days late</span>`; $('.late p').innerHTML = paid ? '37 days after the due date.' : 'The later the invoice,<br>the lower the sun.';
  $('.mail').innerHTML = paid ? '<article class="sheet out"><h3>Acme paid $6,800</h3><p class="plain">Two days after your final message.</p></article>'
    : `<article class="sheet"><p class="from"><b>Maya Cole (Fieldwork) via Folyu</b>to dana@acme.example</p><h3 class="${d.id === 'final' ? 'red' : ''}" style="font-weight:${d.wght}">${d.name}</h3><p class="body">${d.text}</p><p class="st"></p></article>`; mark();
}
const mark = () => { const d = DAYS[step], s = $('.mail .st'); if (!s) return; s.textContent = status(d, setting); s.parentNode.classList.toggle('out', goesOut(d, setting)); };

// where the settings' names go: on one line above the letters, each with a thin line down to its stud
const studs = () => STOPS.map((a, i) => stage.project(...polar(a, 1.48), i === 2 ? 0.34 : 0.05));
const above = (at) => Math.min(stage.project(1.43, LOGO.cy / LOGO.R, 0.3)[1], ...at.map((p) => p[1])) - Math.max(10, V.clientHeight * 0.022);
function labels() {
  const at = studs(), top = above(at), lead = $$('.lead path');
  $$('.lb', V).forEach((l, i) => { l.style.left = at[i][0].toFixed(1) + 'px'; l.style.top = top.toFixed(1) + 'px'; lead[i].setAttribute('d', `M${at[i][0].toFixed(1)} ${(top + 3).toFixed(1)}V${(at[i][1] - 7).toFixed(1)}`); });
  V.classList.toggle('tight', at[2][0] - at[1][0] < 66);
  const c = stage.project(0, 0, 0.3), r = stage.project(1, 0, 0.3)[0] - c[0], t = stage.project(0, 1, 0.3)[1], b = stage.project(0, -1, 0.3)[1], g = $('.grab', V).style; g.left = c[0] - r + 'px'; g.width = 2 * r + 'px'; g.top = t + 'px'; g.height = b - t + 'px';
}

function draw() {
  const S = SHOT[tall.matches ? 'tall' : 'desk'], near = smooth(clamp(day)), shot = day <= 4 ? between(S.wide, S.near, near) : between(S.near, S.end, smooth(clamp(day - 4))), calmly = 1 - clamp(day * 2), o = 1 - (1 - open.t) ** 4;
  if (!tall.matches) shot.shift[1] += Math.max(0, 82 / V.clientHeight - 0.087) * (1 - near + smooth(clamp(day - 4))); // in a short window, keep the labels clear of the menu
  stage.set({ ...shot, day, daz: 78 * (1 - o) + hand[0] * -30 * calmly, del: -25 * (1 - o) + hand[1] * -7 * calmly, expo: lerp(0.78, 1, o) });
  if (beside.matches) stage.set({ shift: [shot.shift[0], shot.shift[1] + Math.max(0, 92 - above(studs())) / V.clientHeight] }); // and here, clear of the logo
  const night = stage.render(); labels();
  sec.style.setProperty('--floor', '#' + stage.background().getHexString()); dark = night > 0.42; sec.classList.toggle('night', dark);
  if (!tall.matches) { const f = clamp(1 - day * 2.8); intro.style.opacity = f; intro.style.transform = `translateY(${(-day * 80).toFixed(1)}px)`; intro.style.visibility = f ? '' : 'hidden'; readout.style.opacity = day < 0.3 ? clamp(1 - day * 5) : clamp((day - 0.72) * 5) * clamp((4.3 - day) * 5); readout.style.visibility = +readout.style.opacity ? '' : 'hidden'; } else [intro, readout].forEach((e) => { e.style.cssText = ''; });
  sec.classList.toggle('told', day > 0.5); story.classList.toggle('on', day > 0.6); $('.when', story).style.setProperty('--p', clamp((day - 1) / 4)); shade();
}

// One drawing per frame however many things moved. If this machine can't keep up, the scene is drawn with fewer pixels while it moves
// and once more in full as soon as it stops.
const FULL = Math.min(2, devicePixelRatio || 1); let raf = 0, asked = 0, was = 0, seen = 0, slow = 0, quick = FULL, res = FULL, rest = 0;
const sharp = (v) => { if (v !== res) { res = v; stage.resize(V.clientWidth, V.clientHeight, v); } };
const need = () => { if (!raf) { asked = performance.now(); raf = requestAnimationFrame(frame); } };
function frame(now) {
  raf = 0; let more = false; if (seen && sec.getBoundingClientRect().bottom < -40) return shade();
  if (open.t < 1) { open.t0 ??= now; open.t = clamp((now - open.t0) / 2300); more = true; }
  const pull = 1 - Math.exp(-Math.min(300, now - (seen ? was : now - 16)) / 170); was = now; hand.forEach((v, i) => { const d = aim[i] - v; hand[i] += d * pull; if (Math.abs(d) > 0.006) more = true; });
  const wait = performance.now() - asked; if (++seen > 4) { slow = wait > 30 ? slow + (wait > 120 ? 3 : 1) : Math.max(0, slow - 1); if (slow > 5 && quick > 0.5) { quick = Math.max(0.5, quick * 0.7); slow = 0; } } // the first frames are always slow
  sharp(quick); draw(); clearTimeout(rest); if (quick < FULL) rest = setTimeout(() => { sharp(FULL); draw(); }, 180); if (more) need();
}

// how far through the 35 days we are: `first` is the scroll position of the first message, `span` the distance between two messages
function track() {
  const y = (el) => el.getBoundingClientRect().top + scrollY;
  if (tall.matches) return { first: y(story) - parseFloat(getComputedStyle(pin).top), span: (story.offsetHeight - pin.offsetHeight) / 4.35 };
  const span = (sec.offsetHeight - innerHeight) / 5.15; return { first: y(sec) + span, span };
}
function scrolled() {
  const { first, span } = track(), p = clamp(scrollY < first ? scrollY / first : 1 + (scrollY - first) / span, 0, 5), i = Math.min(4, Math.floor(p)); day = i + smooth(clamp((p - i - 0.22) / 0.56));
  const s = Math.max(1, Math.round(day)); if (s !== step) { step = s; $$('.when li').forEach((l, k) => { l.classList.toggle('on', k + 1 === s); $('button', l).toggleAttribute('aria-current', k + 1 === s); }); story.classList.toggle('paid', s === 5); enable($('[data-step="1"]'), s < 5); sheet(); }
  if (sec.getBoundingClientRect().bottom < -40) { clearTimeout(rest); return shade(); } // past the scene: nothing to draw
  need();
}
let goal = 0, goalAt = -1e4; // where the arrows are heading, so quick clicks add up while the page is still moving
const goStep = (n) => { const { first, span } = track(); goal = n; goalAt = performance.now(); scrollTo({ top: n ? first + span * (n - 1) + 1 : 0, behavior: calm.matches ? 'auto' : 'smooth' }); };
$$('[data-step]').forEach((b) => b.addEventListener('click', () => { if (b.getAttribute('aria-disabled') === 'true') return refuse(b); goStep(clamp((performance.now() - goalAt < 1100 ? goal : step) + +b.dataset.step, 0, 5)); }));
$$('[data-go]').forEach((b) => b.addEventListener('click', () => goStep(+b.dataset.go)));
$$('a[href="#story"]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); goStep(1); }));

const dial = dialControl({ value: 1, grab: $('.grab', V), radios: $$('.lb input', V), arrows: $$('.turn .arrow', readout), toDesk: (x, y) => stage.toDesk(x, y), onTurn: (angle, stop) => { stage.set({ angle, stop }); need(); },
  onChange: (i) => { setting = i; $('b', readout).textContent = SETTINGS[i].name; $('span', readout).textContent = SETTINGS[i].line; $$('.lead path').forEach((p, k) => p.classList.toggle('on', k === i)); mark(); } });

// the sun leans after the pointer, so the shadows move when you do
if (matchMedia('(hover:hover)').matches && !calm.matches) { stick.addEventListener('pointermove', (e) => { if (day > 0.5) return; aim[0] = (e.clientX / innerWidth) * 2 - 1; aim[1] = (e.clientY / innerHeight) * 2 - 1; need(); }); stick.addEventListener('pointerleave', () => { aim[0] = aim[1] = 0; need(); }); }

// The bar at the top: which ground it's on, and which part of the page you're in. It leaves when the footer arrives, unless somebody is in it with the keyboard
function shade() {
  const r = sec.getBoundingClientRect(), over = r.bottom > innerHeight - 60, end = foot.getBoundingClientRect().top < 90, low = end && !!$(':focus-visible', nav), away = end && !low, mid = innerHeight * 0.45;
  nav.classList.toggle('night', (dark && over) || low); nav.classList.toggle('low', low); nav.classList.toggle('page', !over); nav.classList.toggle('down', scrollY > 40); nav.classList.toggle('away', away); if (away) links.close();
  const part = linked.find((s) => { const b = s.getBoundingClientRect(); return b.top <= mid && b.bottom > mid; }); links.here(part ? '#' + part.id : r.bottom > mid && day > 0.5 ? '#story' : '');
}
nav.addEventListener('focusin', shade); nav.addEventListener('focusout', () => setTimeout(shade, 0));
const size = () => { stage.resize(V.clientWidth, V.clientHeight, res); scrolled(); };
size(); dial.start(); addEventListener('resize', size); addEventListener('scroll', scrolled, { passive: true });

// The words come first and never wait for the scene. Once they're on screen the scene is built, its shaders are prepared in the background
// where the browser allows it, and then the letters stand up on their print as the sun comes up.
async function build() {
  const print = stage; let real; try { real = makeStage2(canvas, rig); rig.frame(); await prepared(real); canvas.addEventListener('webglcontextrestored', need); } catch { real = flatStage2(canvas); real.set(rig.st); print.remove(); }
  stage = real; seen = slow = 0; quick = FULL; stage.resize(V.clientWidth, V.clientHeight, res);
  if (!calm.matches && scrollY < 60) { open.t = 0; dial.jump(-62); setTimeout(() => dial.sweep(STOPS[dial.value], 1250), 320); }
  if (sec.getBoundingClientRect().bottom > 0) draw(); need(); requestAnimationFrame(() => { sec.classList.add('ready'); setTimeout(() => print.remove(), 1500); });
}
afterWords($('.side', intro), build);

// ---------- the rest of the page ----------
inbox($('.ib')); client($('#clientbox')); steps($('.steps')); audit($('.sent')); finale(); bigName($('#foot'), { id: 'foot2' }).start();

// All of it ran. Without this mark plain.js shows the page the way it is without scripts
document.documentElement.classList.add('ran');
