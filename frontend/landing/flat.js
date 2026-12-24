// If the browser can't draw 3D, the name is drawn flat from the logo's outlines. The dial, the steps and the change of light all still work.
import * as THREE from 'three';
import { LETTERS, LOGO, STOPS, polar } from './three/geo.js';
import { LIGHT } from './three/stage.js';
const NS = 'http://www.w3.org/2000/svg', K = 1 / LOGO.R, SLANT = 0.82; // the letters lie on the ground, so they look a little shorter than in the logo
export function flatStage2(canvas) {
  const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('aria-hidden', 'true'); svg.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none'; canvas.style.display = 'none'; canvas.after(svg);
  const shapes = Object.values(LETTERS).map((d) => `<path d="${d}"/>`).join('');
  svg.innerHTML = `<g class="all"><g class="cast" fill="#3f3d2a" opacity=".2">${shapes}<circle cx="${LOGO.cx}" cy="${LOGO.cy}" r="${LOGO.R}"/></g><g fill="#fff" stroke="#d9d6ca" stroke-width="3">${shapes}</g><g transform="translate(${LOGO.cx} ${LOGO.cy})"><circle r="${LOGO.R}" fill="#2C6617"/><rect class="p" x="-26" y="-210" width="52" height="186" rx="26" fill="#F3F0E7"/>${STOPS.map((a) => { const [x, y] = polar(a, 1.48 * LOGO.R); return `<circle class="s" cx="${x}" cy="${-y}" r="30"/>`; }).join('')}</g></g>`;
  const all = svg.querySelector('.all'), cast = svg.querySelector('.cast'), p = svg.querySelector('.p'), s = [...svg.querySelectorAll('.s')], bg = new THREE.Color('#F3F0E7'), to = new THREE.Color();
  const st = { angle: 30, stop: [0, 1, 0], day: 0, daz: 0, look: [1.74, 0, 0], shift: [0, 0] }; let W = 1, H = 1;
  // px per unit, and where the dial's centre lands
  const view = () => { const near = Math.min(1, Math.abs(st.look[0] - 1.74) * 40), k = Math.min((W * 0.86) / 8.67, (H * 0.36) / 3.5) * (1 + near * 0.25); return { k, x: W / 2 - 1.74 * k, y: H * (0.5 + st.shift[1]) }; };
  return {
    set(o) { Object.assign(st, o); }, resize(w, h) { W = w; H = h; }, background: () => bg,
    project(x, y) { const v = view(); return [v.x + x * v.k, v.y - y * v.k * SLANT]; }, toDesk(px, py) { const v = view(); return [(px - v.x) / v.k, (v.y - py) / v.k / SLANT]; },
    render() {
      const i = Math.min(LIGHT.length - 2, Math.floor(st.day)), f = Math.min(1, st.day - i), A = LIGHT[i], B = LIGHT[i + 1], m = (a, b) => a + (b - a) * f, night = m(A.night, B.night), az = ((m(A.az, B.az) + st.daz) * Math.PI) / 180, long = 34 / Math.tan((m(A.el, B.el) * Math.PI) / 180);
      bg.set(A.bg).lerp(to.set(B.bg), f); canvas.parentNode.style.background = '#' + bg.getHexString(); const v = view(); all.setAttribute('transform', `translate(${v.x} ${v.y}) scale(${v.k * K} ${v.k * K * SLANT}) translate(${-LOGO.cx} ${-LOGO.cy})`);
      cast.setAttribute('transform', `translate(${-Math.cos(az) * long} ${Math.sin(az) * long})`); cast.setAttribute('fill', night > 0.4 ? '#000' : '#3f3d2a'); p.setAttribute('transform', `rotate(${st.angle})`); s.forEach((c, k) => c.setAttribute('fill', night > 0.4 && k < 2 ? (st.stop[k] > 0.5 ? '#F4FFEA' : '#5d7a4f') : st.stop[k] > 0.5 ? '#171E15' : '#C1BEB1')); return night;
    },
  };
}
