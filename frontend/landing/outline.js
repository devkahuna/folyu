// Until the scene is ready, the name lies on the ground as a plain print, drawn through the same camera. The letters then stand up exactly on top of it.
import { LETTERS, flatten, polar } from './three/geo.js';
import { X, Y } from './three/stage.js';
const NS = 'http://www.w3.org/2000/svg';
export function outline(canvas, rig) {
  const svg = document.createElementNS(NS, 'svg'), name = document.createElementNS(NS, 'path'), dial = document.createElementNS(NS, 'path'); svg.setAttribute('class', 'print'); svg.setAttribute('aria-hidden', 'true'); dial.setAttribute('class', 'd'); svg.append(name, dial); canvas.before(svg);
  const letters = Object.values(LETTERS).map((d) => flatten(d, 8).map(([x, y]) => [X(x), Y(y)])), disc = Array.from({ length: 60 }, (_, i) => polar(i * 6, 1));
  const path = (p) => 'M' + p.map(([x, y]) => rig.project(x, y).map((n) => n.toFixed(1)).join(' ')).join('L') + 'Z';
  return { ...rig, resize: rig.size, render() { name.setAttribute('d', letters.map(path).join('')); dial.setAttribute('d', path(disc)); return rig.light().night; }, remove() { svg.remove(); } };
}
