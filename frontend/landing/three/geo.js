// Folyu geometry, taken from brand/source/geo.py. Shapes lie in the XY plane, y up, and rise along +Z.
import * as THREE from 'three';

export const STOPS = [-15, 30, 75];                       // degrees from 12 o'clock: VIP, Standard, Auto
export const rad = (d) => (d * Math.PI) / 180;
export const polar = (deg, r) => [Math.sin(rad(deg)) * r, Math.cos(rad(deg)) * r];

// wordmark outlines in the 2272 x 924 logo grid (y down). The o is the dial: centre 676,474, radius 262.
export const LETTERS = {
  F: 'M6 24L446 24A6 6 0 0 1 452 30L452 118A6 6 0 0 1 446 124L112 124L112 319L396.92 319Q402.92 319 399.6 325A314 314 0 0 0 368.59 410Q367.4 416 361.4 416L112 416L112 718A6 6 0 0 1 106 724L6 724A6 6 0 0 1 0 718L0 30A6 6 0 0 1 6 24Z',
  l: 'M1004 0L1104 0A6 6 0 0 1 1110 6L1110 718A6 6 0 0 1 1104 724L1004 724A6 6 0 0 1 998 718L998 6A6 6 0 0 1 1004 0Z',
  y: 'M1152.39 224L1263.54 224A6 6 0 0 1 1268.73 227L1432 509.79L1595.27 227A6 6 0 0 1 1600.46 224L1711.61 224A6 6 0 0 1 1716.8 233L1319.59 921A6 6 0 0 1 1314.39 924L1203.25 924A6 6 0 0 1 1198.05 915L1369.5 618.04L1147.2 233A6 6 0 0 1 1152.39 224Z',
  u: 'M1754 224L1854 224A6 6 0 0 1 1860 230L1860 474A150 158 0 0 0 2160 474L2160 230A6 6 0 0 1 2166 224L2266 224A6 6 0 0 1 2272 230L2272 474A262 262 0 0 1 1748 474L1748 230A6 6 0 0 1 1754 224Z',
};
export const LOGO = { w: 2272, h: 924, cx: 676, cy: 474, R: 262 };

// svg path -> list of points (M L Q A Z only, which is all the logo uses)
export function flatten(d, step = 5) {
  const t = d.match(/[MLQAZ]|-?\d*\.?\d+/g); const out = []; let i = 0, x = 0, y = 0, c = '';
  const num = () => parseFloat(t[i++]);
  while (i < t.length) {
    if (/[MLQAZ]/.test(t[i])) c = t[i++];
    if (c === 'Z') continue;
    if (c === 'M' || c === 'L') { x = num(); y = num(); out.push([x, y]); }
    else if (c === 'Q') { const x1 = num(), y1 = num(), x2 = num(), y2 = num(); for (let k = 1; k <= 5; k++) { const s = k / 5, m = 1 - s; out.push([m * m * x + 2 * m * s * x1 + s * s * x2, m * m * y + 2 * m * s * y1 + s * s * y2]); } x = x2; y = y2; }
    else if (c === 'A') {
      let rx = num(), ry = num(); num(); const large = num(), sweep = num(), X = num(), Y = num();
      const dx = (x - X) / 2, dy = (y - Y) / 2, l = (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry); if (l > 1) { rx *= Math.sqrt(l); ry *= Math.sqrt(l); }
      const q = Math.max(0, (rx * rx * ry * ry - rx * rx * dy * dy - ry * ry * dx * dx) / (rx * rx * dy * dy + ry * ry * dx * dx)), k = (large === sweep ? -1 : 1) * Math.sqrt(q);
      const cx = (k * rx * dy) / ry, cy = (-k * ry * dx) / rx, CX = cx + (x + X) / 2, CY = cy + (y + Y) / 2;
      const a0 = Math.atan2((dy - cy) / ry, (dx - cx) / rx); let da = Math.atan2((-dy - cy) / ry, (-dx - cx) / rx) - a0;
      if (sweep && da < 0) da += 2 * Math.PI; if (!sweep && da > 0) da -= 2 * Math.PI;
      const n = Math.max(3, Math.ceil((Math.abs(da) * Math.max(rx, ry)) / step));
      for (let j = 1; j <= n; j++) { const a = a0 + (da * j) / n; out.push([CX + rx * Math.cos(a), CY + ry * Math.sin(a)]); }
      x = X; y = Y;
    }
  }
  const a = out[0], b = out[out.length - 1]; if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.01) out.pop();
  return out;
}

export function toShape(points) { const s = new THREE.Shape(); points.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); s.closePath(); return s; }

// the pointer: a capsule from r0 to r1 along +Y, half-width h
export function capsule(r0, r1, h, seg = 28, Path = THREE.Path) {
  const p = new Path(); const pts = [];
  for (let i = 0; i <= seg; i++) { const a = -Math.PI / 2 + (Math.PI * i) / seg; pts.push([Math.sin(a) * h, r1 - h + Math.cos(a) * h]); }
  for (let i = 0; i <= seg; i++) { const a = Math.PI / 2 + (Math.PI * i) / seg; pts.push([Math.sin(a) * h, r0 + h + Math.cos(a) * h]); }
  pts.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y))); p.closePath(); return p;
}
