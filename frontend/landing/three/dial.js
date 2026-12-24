// The dial as an object: a turned metal knob with an inlaid pointer. Radius 1, resting on z = 0, pointing up the +Y axis at 0 degrees.
import * as THREE from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { capsule, rad } from './geo.js';

export const TOP = 0.36;                                    // height of the face above the desk
const FACE_R = 0.936;

// direction map for turned metal: every point on the face is brushed around the centre
function turnedMap(size = 256) {
  const d = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const x = (i + 0.5) / size * 2 - 1, y = (j + 0.5) / size * 2 - 1, l = Math.hypot(x, y) || 1, k = (j * size + i) * 4;
    d[k] = (-y / l * 0.5 + 0.5) * 255; d[k + 1] = (x / l * 0.5 + 0.5) * 255; d[k + 2] = Math.min(1, l * 5) * 255; d[k + 3] = 255;
  }
  const t = new THREE.DataTexture(d, size, size, THREE.RGBAFormat); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

function planarUV(g, R) { const p = g.attributes.position, uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) / R / 2 + 0.5; uv[i * 2 + 1] = p.getY(i) / R / 2 + 0.5; } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g; }

export function makeDial({ body = '#35692A', inlay = '#F3F0E7', metal = 0.78, rough = 0.34, r0 = 0.09, r1 = 0.8, half = 0.1, glow = 0.25, knurl = 210 } = {}) {
  const g = new THREE.Group(); const knob = new THREE.Group(); g.add(knob);
  const base = { color: new THREE.Color(body), metalness: metal, roughness: rough };

  // side wall, turned on a lathe with fine ridges
  const prof = [[0.90, 0], [0.90, 0.022], [0.985, 0.03], [1.0, 0.045], [1.0, 0.262], [0.992, 0.276]]; const seg = knurl * 6;
  const pos = [], idx = [];
  prof.forEach(([r, z], j) => { for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI * 2, ridge = j === 3 || j === 4 ? 1 - 0.007 * (0.5 + 0.5 * Math.cos(a * knurl)) : 1; pos.push(Math.sin(a) * r * ridge, Math.cos(a) * r * ridge, z); } });
  for (let j = 0; j < prof.length - 1; j++) for (let i = 0; i < seg; i++) { const a = j * (seg + 1) + i, b = a + 1, c = a + seg + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  let wall = new THREE.BufferGeometry(); wall.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); wall.setIndex(idx); wall = toCreasedNormals(wall, rad(24));
  knob.add(new THREE.Mesh(wall, new THREE.MeshStandardMaterial({ ...base, metalness: metal, roughness: 0.5 })));

  // polished shoulder between wall and face
  const sh = []; const n = 14; for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI / 2; sh.push(new THREE.Vector2(0.94 + 0.052 * Math.cos(a), 0.276 + (TOP - 0.276) * Math.sin(a))); } sh.push(new THREE.Vector2(0.92, TOP - 0.004));
  const lathe = new THREE.LatheGeometry(sh, 200); lathe.rotateX(Math.PI / 2);
  const shoulder = new THREE.Mesh(lathe, new THREE.MeshPhysicalMaterial({ ...base, metalness: Math.min(1, metal + 0.2), roughness: 0.22, clearcoat: 0.6, clearcoatRoughness: 0.2, side: THREE.DoubleSide })); knob.add(shoulder);

  // face with the pointer milled out of it
  const face = new THREE.Shape(); face.absarc(0, 0, FACE_R - 0.012, 0, Math.PI * 2); face.holes.push(capsule(r0, r1, half));
  let fg = new THREE.ExtrudeGeometry(face, { depth: 0.09, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelOffset: 0, bevelSegments: 5, curveSegments: 160 }); fg.translate(0, 0, TOP - 0.09 - 0.012);
  fg = planarUV(toCreasedNormals(fg, rad(32)), FACE_R);
  const faceMat = new THREE.MeshPhysicalMaterial({ ...base, anisotropy: 0.92, anisotropyMap: turnedMap(), clearcoat: 0.18, clearcoatRoughness: 0.3 });
  const time = { value: 0 };
  faceMat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vObj;
      float hsh(float n){ return fract(sin(n*127.1)*43758.5453); }
      float rings(float r){ float i=floor(r), f=fract(r); f=f*f*(3.-2.*f); return mix(hsh(i),hsh(i+1.),f); }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      { float r=length(vObj.xy); float px=fwidth(r)*170.; float g1=rings(r*170.)-.5, g2=rings(r*46.)-.5; float k=1.-smoothstep(.35,1.1,px);
        roughnessFactor=clamp(roughnessFactor+g1*.16*k+g2*.07,.12,1.); diffuseColor.rgb*=1.+g1*.10*k+g2*.05; }`);
  };
  const top = new THREE.Mesh(fg, faceMat); knob.add(top);

  // inlay at the bottom of the pointer slot, shaded by its own walls
  const inl = new THREE.Mesh(new THREE.ShapeGeometry(capsule(r0 - 0.012, r1 + 0.012, half + 0.012, 28, THREE.Shape), 24), new THREE.ShaderMaterial({
    uniforms: { c: { value: new THREE.Color(inlay) }, L: { value: new THREE.Vector3(-0.4, 0.5, 0.8) }, a: { value: r0 + half }, b: { value: r1 - half }, h: { value: half }, k: { value: glow } },
    vertexShader: 'varying vec2 p; void main(){ p=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform vec3 c,L; uniform float a,b,h,k; varying vec2 p;
      float cap(vec2 q){ q.y-=clamp(q.y,a,b); return length(q)-h; }
      void main(){ vec2 o=L.xy/max(.25,L.z)*.075; float lit=smoothstep(.03,-.03,cap(p+o)); float ao=smoothstep(.02,-.075,cap(p)); vec3 col=c*(mix(.34,1.,lit)*mix(.6,1.,ao)+k); gl_FragColor=vec4(col,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
  }));
  inl.position.z = TOP - 0.075; knob.add(inl);
  g.userData = { knob, face: faceMat, inlay: inl.material, shoulder: shoulder.material, setAngle(deg) { knob.rotation.z = -rad(deg); } };
  return g;
}

// a photographic lighting tent: soft panels around the object, used for reflections
export function makeTent(renderer, { sky = '#e9e6dc', floor = '#cfcabb', panels }) {
  const s = new THREE.Scene(); const geo = new THREE.SphereGeometry(20, 48, 24);
  s.add(new THREE.Mesh(geo, new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { a: { value: new THREE.Color(sky) }, b: { value: new THREE.Color(floor) } }, vertexShader: 'varying vec3 n; void main(){ n=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'uniform vec3 a,b; varying vec3 n; void main(){ gl_FragColor=vec4(mix(b,a,smoothstep(-.3,.6,n.z)),1.); }' })));
  panels.forEach(({ at, size, power, color = '#ffffff' }) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(size[0], size[1]), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide })); m.position.set(...at); m.lookAt(0, 0, 0); s.add(m); });
  const p = new THREE.PMREMGenerator(renderer); const rt = p.fromScene(s, 0.012); p.dispose(); return rt.texture;
}

// gets a scene's shaders ready in the background, in browsers that can do that, so the first drawing doesn't hold up the page
export const prepared = ({ renderer, scene, cam }) => renderer.extensions.has('KHR_parallel_shader_compile') && Promise.race([renderer.compileAsync(scene, cam), new Promise((r) => setTimeout(r, 6000))]);
