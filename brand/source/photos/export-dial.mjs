// Writes the web dial as an OBJ so the photographs show exactly the same object. Run: npx tsx export-dial.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { makeDial } from '../../../frontend/landing/three/dial.js';
const g = makeDial({}); g.updateMatrixWorld(true); let out = '', base = 1; const names = ['wall', 'shoulder', 'face', 'inlay']; let k = 0;
g.traverse((m) => { if (!m.isMesh) return; const G = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry, p = G.attributes.position, n = G.attributes.normal; out += `o ${names[k++]}\n`; const o = m.position;
  for (let i = 0; i < p.count; i++) out += `v ${(p.getX(i) + o.x).toFixed(5)} ${(p.getY(i) + o.y).toFixed(5)} ${(p.getZ(i) + o.z).toFixed(5)}\n`;
  for (let i = 0; i < p.count; i += 3) out += `f ${base + i} ${base + i + 1} ${base + i + 2}\n`; base += p.count; });
mkdirSync(new URL('./work/', import.meta.url), { recursive: true }); writeFileSync(new URL('./work/dial.obj', import.meta.url), out); console.log(k, 'parts', Math.round(out.length / 1024), 'KB');
