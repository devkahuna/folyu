// Design 2: the wordmark as a sundial. White letters rise from white ground, the o is the working dial,
// and one sun lights the scene. The later the invoice, the lower the sun.
import * as THREE from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LETTERS, LOGO, STOPS, flatten, toShape, polar, rad } from './geo.js';
import { makeDial, makeTent, TOP } from './dial.js';

const K = 1 / LOGO.R;                                                   // one unit = the dial's radius
export const X = (x) => (x - LOGO.cx) * K, Y = (y) => (LOGO.cy - y) * K; // logo grid -> scene, dial at the origin
const HL = 0.3, LAMP = 1.48, LAMP_R = 0.115, FLAT = 0.82;                          // letter height, lamp distance and size

// light through the life of one invoice: 0 hero, 1 to 4 the four messages, 5 paid
export const LIGHT = [
  { az: 146, el: 34, sun: 2.55, col: '#fff8ee', env: 0.86, sky: '#ffffff', ground: '#f3f0e7', hemi: 0.0, bg: '#F3F0E7', night: 0, flat: 1 },
  { az: 132, el: 30, sun: 2.6, col: '#fff4e2', env: 0.80, sky: '#ffffff', ground: '#f3f0e7', hemi: 0.0, bg: '#F1EDE2', night: 0, flat: 1 },
  { az: 104, el: 20, sun: 2.9, col: '#ffe9c8', env: 0.56, sky: '#e6e8d8', ground: '#c4c2a6', hemi: 0.16, bg: '#E2DDCB', night: 0.06, flat: 0.96 },
  { az: 60, el: 11.5, sun: 2.7, col: '#ffa463', env: 0.09, sky: '#3f7a35', ground: '#1f4417', hemi: 0.5, bg: '#284D1C', night: 0.84, flat: 0.09 },
  { az: 27, el: 6.6, sun: 2.9, col: '#ff6a34', env: 0.05, sky: '#2a5f25', ground: '#112609', hemi: 0.46, bg: '#14300D', night: 1, flat: 0.03 },
  { az: 150, el: 40, sun: 2.6, col: '#fff9f0', env: 0.9, sky: '#ffffff', ground: '#f3f0e7', hemi: 0.0, bg: '#F3F0E7', night: 0, flat: 1 },
];

// distance to the nearest letter edge, on a grid the shaders can read. It gives soft shadows for the price of a texture lookup.
function letterField(polys) {
  const x0 = X(-420), x1 = X(2692), y0 = Y(1340), y1 = Y(-420), w = 520, h = Math.round((w * (y1 - y0)) / (x1 - x0)), hf = new Uint16Array(w * h);
  const segs = []; polys.forEach((p) => p.forEach((a, i) => { const b = p[(i + 1) % p.length]; segs.push(a[0], a[1], b[0] - a[0], b[1] - a[1]); })); const S = new Float64Array(segs), N = S.length;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const px = x0 + ((i + 0.5) / w) * (x1 - x0), py = y0 + ((j + 0.5) / h) * (y1 - y0); let m = 1e9, inside = false;
    for (let s = 0; s < N; s += 4) {
      const ay = S[s + 1], ex = S[s + 2], ey = S[s + 3], qx = px - S[s], qy = py - ay; let t = (qx * ex + qy * ey) / (ex * ex + ey * ey); t = t < 0 ? 0 : t > 1 ? 1 : t;
      const rx = qx - ex * t, ry = qy - ey * t, dd = rx * rx + ry * ry; if (dd < m) m = dd;
      if ((ay > py) !== (ay + ey > py) && qx < (ex * qy) / ey) inside = !inside;
    }
    hf[j * w + i] = THREE.DataUtils.toHalfFloat(Math.sqrt(m) * (inside ? -1 : 1));
  }
  const t = new THREE.DataTexture(hf, w, h, THREE.RedFormat, THREE.HalfFloatType); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return { t, rect: new THREE.Vector4(x0, y0, x1 - x0, y1 - y0) };
}

const LIB = `
  uniform sampler2D uField; uniform vec4 uRect; uniform vec3 uSun; uniform float uSoft, uFlat; varying vec3 vP;
  float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
  float field(vec2 p){ vec2 q=(p-uRect.xy)/uRect.zw; vec2 c=clamp(q,vec2(.002),vec2(.998)); return texture2D(uField,c).r+length((q-c)*uRect.zw); }
  float sunlight(vec3 p, float t0){
    float el=max(uSun.z,.03), run=length(uSun.xy)/el; vec2 dir=uSun.xy/max(1e-4,length(uSun.xy)); float vis=1.;
    float tm=max(0.,${HL.toFixed(3)}-p.z)*run; if(tm>.002){ float st=tm/20., t=t0+st*ign(gl_FragCoord.xy); for(int i=0;i<20;i++){ float d=field(p.xy+dir*t); float w=.007+t*uSoft; vis=min(vis,smoothstep(-w,w,d)); t+=clamp(d*.7,st,.45); if(t>tm||vis<.003) break; } }
    float td=max(0.,${(TOP * FLAT).toFixed(3)}-p.z)*run; float tc=clamp(-dot(p.xy,dir),0.,td); float dd=length(p.xy+dir*tc)-.985; float wd=.007+tc*uSoft; if(td>.002) vis=min(vis,smoothstep(-wd,wd,dd));
    return vis;
  }
  float openness(vec3 p){ float k=1.-clamp(p.z/${HL.toFixed(3)},0.,1.); float a=max(0.,field(p.xy)); float b=max(0.,length(p.xy)-1.); float kd=1.-clamp(p.z/${(TOP * FLAT).toFixed(3)},0.,1.); return (1.-k*(.5*exp(-a*9.)+.2*exp(-a*2.4)))*(1.-kd*(.5*exp(-b*9.)+.2*exp(-b*2.4))); }
`;
const GRAIN = {
  fns: 'float h3(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); } float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h3(i),h3(i+vec2(1,0)),f.x),mix(h3(i+vec2(0,1)),h3(i+vec2(1,1)),f.x),f.y); }',
  normal: '{ float px=max(length(dFdx(vP.xy)),length(dFdy(vP.xy))); float k=1.-smoothstep(.007,.034,px); vec2 q=vP.xy*120.+vP.z*vec2(163.,191.); vec2 g=vec2(vn(q+.7)-vn(q-.7),vn(q.yx+3.7)-vn(q.yx+2.3)); normal=normalize(normal+(viewMatrix*vec4(g,0.,0.)).xyz*.11*k); }',
};

// Where the camera stands and what the light is doing. Nothing is drawn here, so the page can lay itself out long before the scene is ready.
export function makeRig() {
  const cam = new THREE.PerspectiveCamera(24, 1, 0.5, 90); cam.up.set(0, 0, 1);
  const st = { angle: 30, day: 0, daz: 0, del: 0, stop: [0, 1, 0], cam: [1.75, -12.6, 9.8], look: [1.75, 0.55, 0], fov: 24, shift: [0, 0], expo: 1 }, v = new THREE.Vector3(), bg = new THREE.Color('#F3F0E7'), to = new THREE.Color(); let W = 1, H = 1;
  const frame = () => { cam.fov = st.fov; cam.aspect = W / H; cam.position.set(...st.cam); cam.lookAt(...st.look); cam.setViewOffset(W, H, -st.shift[0] * W, -st.shift[1] * H, W, H); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); };
  return {
    st, cam, frame, size(w, h) { W = w; H = h; }, set(o) { Object.assign(st, o); }, background: () => bg,
    project(x, y, z = 0) { frame(); v.set(x, y, z).project(cam); return [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H]; },
    toDesk(px, py) { frame(); v.set((px / W) * 2 - 1, 1 - (py / H) * 2, 0.5).unproject(cam).sub(cam.position); const t = (TOP * FLAT - cam.position.z) / v.z; return [cam.position.x + v.x * t, cam.position.y + v.y * t]; },
    light() { const i = Math.min(LIGHT.length - 2, Math.max(0, Math.floor(st.day))), f = Math.min(1, Math.max(0, st.day - i)), A = LIGHT[i], B = LIGHT[i + 1]; bg.set(A.bg).lerp(to.set(B.bg), f); return { A, B, f, night: A.night + (B.night - A.night) * f }; },
  };
}

export function makeStage2(canvas, rig = makeRig()) {
  const { st, cam } = rig;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.NeutralToneMapping;
  const scene = new THREE.Scene(); scene.background = rig.background(); scene.fog = new THREE.Fog('#F3F0E7', 15, 30);
  scene.environment = makeTent(renderer, { sky: '#e6e4dc', floor: '#a9a596', panels: [{ at: [-9, 6, 7], size: [6, 3], power: 5 }, { at: [9, 7, 5], size: [3, 7], power: 2.6 }, { at: [0, 11, 2.6], size: [18, 1.6], power: 4 }] });
  const polys = Object.values(LETTERS).map((d) => flatten(d, 5).map(([x, y]) => [X(x), Y(y)])); const F = letterField(polys);
  const U = { uField: { value: F.t }, uRect: { value: F.rect }, uSun: { value: new THREE.Vector3() }, uSoft: { value: 0.075 }, uFlat: { value: 1 } };
  const patch = (m, grain) => { m.dithering = true; m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP=(modelMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + LIB + GRAIN.fns)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + (grain ? GRAIN.normal : ''))
      .replace('#include <lights_fragment_begin>', 'vec3 wn=inverseTransformDirection(nonPerturbedNormal, viewMatrix);\n' + THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= sunlight(vP + wn*.03, wn.z>.5 ? .004 : .16)*mix(1.,uFlat,smoothstep(.55,.95,wn.z));'))
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n float opn=openness(vP); reflectedLight.indirectDiffuse*=opn; reflectedLight.indirectSpecular*=mix(.3,1.,opn);');
  }; return m; };
  const paper = '#EEEFED';
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(80, 80), patch(new THREE.MeshStandardMaterial({ color: paper, roughness: 0.92 }), true)));
  const letterMat = patch(new THREE.MeshStandardMaterial({ color: paper, roughness: 0.8 }), true);
  polys.forEach((p) => { let g = new THREE.ExtrudeGeometry(toShape(p), { depth: HL - 0.022, bevelEnabled: true, bevelThickness: 0.022, bevelSize: 0.018, bevelOffset: -0.018, bevelSegments: 4, curveSegments: 1 }); g = toCreasedNormals(g, rad(34)); scene.add(new THREE.Mesh(g, letterMat)); });
  const dial = makeDial({ body: '#35692A', inlay: '#F3F0E7', metal: 0.76, rough: 0.36, glow: 0.12 }); dial.scale.z = FLAT; scene.add(dial);
  // the three settings: small studs where the logo has its stops. Auto lands on the stem of the l.
  const dome = new THREE.LatheGeometry([[1, 0], [1, 0.22], [0.95, 0.32], [0.76, 0.43], [0.4, 0.5], [0, 0.52]].map(([x, y]) => new THREE.Vector2(x * LAMP_R, y * LAMP_R)), 56); dome.rotateX(Math.PI / 2);
  const lamps = STOPS.map((deg, k) => { const [x, y] = polar(deg, LAMP), z = k === 2 ? HL : 0;
    const m = new THREE.Mesh(dome, new THREE.MeshPhysicalMaterial({ roughness: 0.5, clearcoat: 0.4, clearcoatRoughness: 0.35 })); m.position.set(x, y, z); scene.add(m);
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { k: { value: 0 } }, vertexShader: 'varying vec2 u; void main(){ u=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'uniform float k; varying vec2 u; void main(){ float g=pow(max(0.,1.-length(u)),2.8)*.55; gl_FragColor=vec4(vec3(.62,.86,.5)*g*k,1.); }' })); halo.position.set(x, y, z + 0.006); scene.add(halo); return { m, halo }; });
  const sun = new THREE.DirectionalLight(); scene.add(sun, sun.target); const hemi = new THREE.HemisphereLight(); hemi.position.set(0, 0, 1); scene.add(hemi);
  const v = new THREE.Vector3(), c1 = new THREE.Color(), c2 = new THREE.Color(), mix = (a, b, t) => a + (b - a) * t, mc = (o, a, b, t) => o.copy(c1.set(a)).lerp(c2.set(b), t);
  const rest = new THREE.Color('#C1BEB1'), ink = new THREE.Color('#171E15'), glow = new THREE.Color('#F4FFEA'), dim = new THREE.Color('#5d7a4f');
  return {
    ...rig, renderer, scene,
    resize(w, h, dpr) { rig.size(w, h); renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); },
    render() {
      rig.frame(); dial.userData.setAngle(st.angle); renderer.toneMappingExposure = st.expo; const { A, B, f, night } = rig.light();
      const a = rad(mix(A.az, B.az, f) + st.daz), e = rad(Math.max(4, mix(A.el, B.el, f) + st.del)); U.uSun.value.set(Math.cos(a) * Math.cos(e), Math.sin(a) * Math.cos(e), Math.sin(e));
      sun.position.copy(U.uSun.value).multiplyScalar(20); sun.intensity = mix(A.sun, B.sun, f); mc(sun.color, A.col, B.col, f);
      scene.environmentIntensity = mix(A.env, B.env, f); hemi.intensity = mix(A.hemi, B.hemi, f) * 3; mc(hemi.color, A.sky, B.sky, f); mc(hemi.groundColor, A.ground, B.ground, f);
      scene.fog.color.copy(scene.background); U.uFlat.value = mix(A.flat, B.flat, f);
      const far = cam.position.distanceTo(v.set(...st.look)); scene.fog.near = far * 1.16; scene.fog.far = far * 2.35;
      const s = U.uSun.value, t = rad(st.angle), c = Math.cos(t), n = Math.sin(t); dial.userData.inlay.uniforms.L.value.set(s.x * c - s.y * n, s.x * n + s.y * c, s.z); dial.userData.inlay.uniforms.k.value = mix(0.12, 0.02, night);
      lamps.forEach((l, k) => { const on = st.stop[k]; l.m.material.color.copy(rest).lerp(ink, on).lerp(c1.copy(dim).lerp(glow, on), night); l.m.material.emissive.copy(glow).multiplyScalar(on * night * 0.8); l.halo.material.uniforms.k.value = on * night; });
      renderer.render(scene, cam); return night;
    },
  };
}
