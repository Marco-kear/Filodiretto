// vm.js — the weapons seen in first person. Each one is built from many small parts (tubes, rings, plates, screws, lenses,
// belts of cartridges) and then welded into a few meshes, one per material, so a detailed weapon costs a handful of draw calls.
import { THREE, V3, tex } from './engine.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const _e = new THREE.Euler(), _q = new THREE.Quaternion(), _p = new V3(), _s = new V3(), _m = new THREE.Matrix4(), _f = new THREE.Matrix4(), HP = Math.PI / 2;
const MSM = (color, roughness, metalness = 0, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color, roughness, metalness }, o));

/* ---------- materials shared by every weapon ---------- */
let MT = null;
function canvasTex(w, h, draw, o = {}) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; if (o.rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; } return t; }
function mats() {
  if (MT) return MT;
  const wood = canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#5e3c22'; g.fillRect(0, 0, w, h); for (let i = 0; i < 90; i++) { const y = Math.random() * h, a = 0.08 + Math.random() * 0.22; g.strokeStyle = Math.random() < 0.6 ? `rgba(34,18,8,${a})` : `rgba(150,105,64,${a * 0.6})`; g.lineWidth = 0.5 + Math.random() * 1.6; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(w * 0.3, y + (Math.random() - 0.5) * 7, w * 0.7, y + (Math.random() - 0.5) * 7, w, y + (Math.random() - 0.5) * 4); g.stroke(); } }, { rep: true });
  // worn steel: a fine scratch pattern in the roughness so highlights break up instead of looking like plastic
  const scratch = canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#8c8c8c'; g.fillRect(0, 0, w, h); for (let i = 0; i < 900; i++) { const x = Math.random() * w, y = Math.random() * h, l = 4 + Math.random() * 40, a = Math.random() * 6.28, v = 90 + Math.random() * 120; g.strokeStyle = `rgba(${v},${v},${v},${0.15 + Math.random() * 0.3})`; g.lineWidth = 0.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l * 0.25); g.stroke(); } for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(60,60,60,${Math.random() * 0.25})`; const r = 2 + Math.random() * 9; g.beginPath(); g.arc(Math.random() * w, Math.random() * h, r, 0, 6.28); g.fill(); } }, { rep: true });
  scratch.colorSpace = THREE.NoColorSpace;
  MT = {
    steel: MSM(0x4c4f52, 0.52, 0.55, { roughnessMap: scratch }),     // parkerised gun steel: grey in daylight, never a black hole
    dark: MSM(0x303336, 0.58, 0.45, { roughnessMap: scratch }),      // black oxide
    poly: MSM(0x1f2123, 0.8, 0.04),                                  // polymer furniture
    rub: MSM(0x141414, 0.95, 0),                                     // rubber, foam
    bore: MSM(0x030303, 1, 0, { side: THREE.BackSide }),             // the inside of a tube
    brass: MSM(0xc09a40, 0.3, 0.95), copper: MSM(0xb26a3c, 0.34, 0.92), alu: MSM(0xaeb2b6, 0.38, 0.9, { roughnessMap: scratch }),
    glass: MSM(0x101c2c, 0.03, 0.95, { envMapIntensity: 2.2 }), coat: MSM(0x3a1c4a, 0.05, 0.9, { envMapIntensity: 2.4 }), // lens, and a lens with its violet coating
    tan: MSM(0x8f7e5c, 0.8, 0.04), wood: MSM(0xffffff, 0.58, 0, { map: wood }), bake: MSM(0x4a2a1c, 0.45, 0.05),          // coyote polymer, wood, bakelite
    yel: MSM(0xd0a322, 0.6), brown: MSM(0x5c3b22, 0.7), web: MSM(0x3d3f2e, 0.98), white: MSM(0xd8d8d2, 0.7), red: MSM(0xa0261c, 0.6), green: MSM(0x39452c, 0.75),
  };
  return MT;
}
// stencilled markings: text painted on, with the broken letters of a stencil
function stencil(lines, color = '#d9cf9a', w = 512, h = 128) {
  const t = canvasTex(w, h, (g) => { g.clearRect(0, 0, w, h); g.fillStyle = color; g.textBaseline = 'middle'; const fs = Math.floor(h / (lines.length + 0.6)); g.font = `700 ${fs}px "Arial Narrow", Arial, sans-serif`;
    lines.forEach((s, i) => g.fillText(s, 8, (i + 0.5) * (h / lines.length), w - 16)); g.globalCompositeOperation = 'destination-out'; for (let x = 14; x < w; x += fs * 0.62) g.fillRect(x, 0, 1.6, h); for (let i = 0; i < 260; i++) g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 3, 1); });
  return MSM(0xffffff, 0.75, 0, { map: t, transparent: true, alphaTest: 0.35, polygonOffset: true, polygonOffsetFactor: -2 });
}

/* ---------- builder: parts are added in the weapon's own space (+x right, +y up, −z towards the target) ---------- */
class VB {
  constructor() { this.L = new Map(); this.F = null; }
  frame(x, y, z, rx = 0, ry = 0, rz = 0) { if (x === undefined) { this.F = null; return this; } this.F = new THREE.Matrix4().compose(new V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new V3(1, 1, 1)); return this; }
  add(g, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    if (g.index) { const n = g.toNonIndexed(); g.dispose(); g = n; }
    _e.set(rx, ry, rz); _q.setFromEuler(_e); _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz)); if (this.F) _m.premultiply(this.F); g.applyMatrix4(_m);
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    let a = this.L.get(mat); if (!a) this.L.set(mat, (a = [])); a.push(g); return this;
  }
  box(w, h, l, x, y, z, mat, rx, ry, rz) { return this.add(new THREE.BoxGeometry(w, h, l), mat, x, y, z, rx, ry, rz); }
  rbox(w, h, l, x, y, z, mat, r = 0.006, rx, ry, rz) { return this.add(new RoundedBoxGeometry(w, h, l, 2, Math.min(r, w / 2.02, h / 2.02, l / 2.02)), mat, x, y, z, rx, ry, rz); }
  cz(r, len, x, y, z, mat, seg = 20, r2 = r, open = false) { return this.add(new THREE.CylinderGeometry(r2, r, len, seg, 1, open), mat, x, y, z, HP, 0, 0); }   // along the bore: r in front, r2 behind
  cy(r, len, x, y, z, mat, seg = 16, r2 = r, rx = 0, rz = 0) { return this.add(new THREE.CylinderGeometry(r2, r, len, seg), mat, x, y, z, rx, 0, rz); }          // upright: r below, r2 above
  cx(r, len, x, y, z, mat, seg = 16, r2 = r) { return this.add(new THREE.CylinderGeometry(r2, r, len, seg), mat, x, y, z, 0, 0, -HP); }                           // sideways: r on the left, r2 on the right
  tube(ro, ri, len, x, y, z, mat, seg = 28) { const b = mats(); this.cz(ro, len, x, y, z, mat, seg, ro, true); this.cz(ri, len, x, y, z, b.bore, seg, ri, true); this.ring(ro, ri, x, y, z + len / 2, mat, true, seg); return this.ring(ro, ri, x, y, z - len / 2, mat, false, seg); }
  ring(ro, ri, x, y, z, mat, rear = true, seg = 28) { return this.add(new THREE.RingGeometry(ri, ro, seg), mat, x, y, z, 0, rear ? 0 : Math.PI, 0); }
  disc(r, x, y, z, mat, rear = true, seg = 24) { return this.add(new THREE.CircleGeometry(r, seg), mat, x, y, z, 0, rear ? 0 : Math.PI, 0); }
  sph(r, x, y, z, mat, sx = 1, sy = 1, sz = 1, ws = 14, hs = 10) { return this.add(new THREE.SphereGeometry(r, ws, hs), mat, x, y, z, 0, 0, 0, sx, sy, sz); }
  tor(R, r, x, y, z, mat, rx = 0, ry = 0, rz = 0, arc = Math.PI * 2, rs = 8, ts = 24) { return this.add(new THREE.TorusGeometry(R, r, rs, ts, arc), mat, x, y, z, rx, ry, rz); }
  rod(a, b, r, mat, seg = 10, r2 = r) { const d = new V3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), l = d.length(), g = new THREE.CylinderGeometry(r2, r, l, seg); const q = new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), d.normalize()), e = new THREE.Euler().setFromQuaternion(q); return this.add(g, mat, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, e.x, e.y, e.z); }
  cable(pts, r, mat, seg = 24) { return this.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new V3(p[0], p[1], p[2]))), seg, r, 6), mat); }
  // a patch wrapped round a tube lying along the bore, for stencils: a = where on the tube (0 top, + towards the right), w = how wide
  wrap(r, len, x, y, z, mat, a = 0, w = 0.9, flip = false) { const g = new THREE.CylinderGeometry(r, r, len, 14, 1, true, Math.PI + a - w / 2, w), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) { const u = uv.getX(i), v = uv.getY(i); uv.setXY(i, flip ? v : 1 - v, flip ? 1 - u : u); } return this.add(g, mat, x, y, z, HP, 0, 0); }
  plate(w, h, x, y, z, mat, rx = 0, ry = 0, rz = 0) { return this.add(new THREE.PlaneGeometry(w, h), mat, x, y, z, rx, ry, rz); }
  screws(list, r, mat, axis = 'y') { for (const [x, y, z] of list) { if (axis === 'y') this.cy(r, r * 0.6, x, y, z, mat, 8); else if (axis === 'x') this.cx(r, r * 0.6, x, y, z, mat, 8); else this.cz(r, r * 0.6, x, y, z, mat, 8); } return this; }
  build(g) { for (const [mat, a] of this.L) { const geo = a.length > 1 ? mergeGeometries(a, false) : a[0]; const m = new THREE.Mesh(geo, mat); m.castShadow = false; m.receiveShadow = false; m.frustumCulled = false; g.add(m); if (a.length > 1) for (const q of a) q.dispose(); } this.L.clear(); return g; }
}
const olive = (hex = 0x5c6633) => { const m = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.66, metalness: 0.12, map: tex('olive') }); (globalThis.__camo ||= []).push(m); return m; };
const finish = (g, x, y, z, rx = 0, ry = 0) => { g.position.set(x, y, z); g.rotation.set(rx, ry, 0); g.userData.base = g.position.clone(); g.visible = false; return g; };
// a telescopic sight lying along the bore: eyepiece towards the shooter at z0, objective at z0 − len
function scope(b, x, y, z0, len, k = 1) {
  const M = mats(), rt = 0.017 * k, zo = z0 - len;
  b.cz(rt, len - 0.16 * k, x, y, z0 - len / 2 + 0.01, M.dark, 20);                                                            // main tube
  b.cz(rt * 1.05, 0.05 * k, x, y, z0 - 0.105 * k, M.dark, 20, 0.0235 * k); b.cz(0.0235 * k, 0.075 * k, x, y, z0 - 0.045 * k, M.dark, 22); // eyepiece bell
  b.cz(0.0255 * k, 0.018 * k, x, y, z0 - 0.092 * k, M.poly, 18); for (let i = 0; i < 18; i++) { const a = i / 18 * 6.283; b.box(0.003 * k, 0.003 * k, 0.018 * k, x + Math.cos(a) * 0.0262 * k, y + Math.sin(a) * 0.0262 * k, z0 - 0.092 * k, M.poly, 0, 0, a); } // power ring, knurled
  b.tor(0.0225 * k, 0.005 * k, x, y, z0 - 0.004 * k, M.rub); b.disc(0.019 * k, x, y, z0 - 0.012 * k, M.glass, true); b.ring(0.0235 * k, 0.019 * k, x, y, z0 - 0.0075 * k, M.dark, true);
  const zt = z0 - len * 0.5;                                                                                                   // turret saddle, half way
  b.rbox(0.042 * k, 0.042 * k, 0.05 * k, x, y, zt, M.dark, 0.008 * k);
  b.cy(0.0175 * k, 0.03 * k, x, y + 0.036 * k, zt, M.dark, 18); b.cy(0.0185 * k, 0.012 * k, x, y + 0.056 * k, zt, M.poly, 18); b.cy(0.0178 * k, 0.003 * k, x, y + 0.047 * k, zt, M.white, 18); // elevation turret with its white index ring
  b.cx(0.0155 * k, 0.026 * k, x + 0.034 * k, y, zt, M.dark, 16); b.cx(0.0165 * k, 0.01 * k, x + 0.05 * k, y, zt, M.poly, 16); b.cx(0.016 * k, 0.03 * k, x - 0.036 * k, y, zt, M.dark, 16); // windage, parallax
  b.cz(0.031 * k, 0.09 * k, x, y, zo + 0.12 * k, M.dark, 22, rt * 1.05); b.cz(0.031 * k, 0.085 * k, x, y, zo + 0.0425 * k, M.dark, 22); b.ring(0.031 * k, 0.027 * k, x, y, zo, M.dark, false); b.disc(0.027 * k, x, y, zo + 0.012 * k, M.coat, false); // objective bell and lens
  for (const zr of [z0 - len * 0.3, z0 - len * 0.68]) { b.rbox(0.05 * k, 0.03 * k, 0.018 * k, x, y - 0.016 * k, zr, M.dark, 0.004 * k); b.rbox(0.046 * k, 0.026 * k, 0.018 * k, x, y + 0.016 * k, zr, M.dark, 0.008 * k); b.rbox(0.03 * k, 0.03 * k, 0.018 * k, x, y - 0.04 * k, zr, M.dark, 0.003 * k); // rings: lower half, cap, foot
    b.screws([[x - 0.019 * k, y + 0.03 * k, zr], [x + 0.019 * k, y + 0.03 * k, zr]], 0.0035 * k, M.steel); }
}
// a toothed accessory rail on top of a weapon
function rail(b, x, y, z0, len, mat, w = 0.021) { b.box(w * 0.75, 0.006, len, x, y, z0 - len / 2, mat); for (let z = z0 - 0.006; z > z0 - len; z -= 0.0105) b.box(w, 0.0045, 0.0055, x, y + 0.005, z, mat); }

/* ======================= TOW launcher (one or two tubes) ======================= */
function buildTOW(n) {
  const M = mats(), b = new VB(), g = new THREE.Group(), ol = olive(), muzzles = [];
  const R = n === 2 ? 0.11 : 0.15, L = n === 2 ? 1.9 : 1.75, xs = n === 2 ? [-0.25, 0.25] : [0.2], zr = 0.25, zf = -L + 0.25, mark = stencil(['GUIDED MISSILE  BGM-71', 'SURFACE ATTACK   LOT 0432-17'], '#d8cc8c');
  for (const x of xs) {
    b.cz(R, L - 0.26, x, 0, (zr + zf) / 2, ol, 36);                                                            // launch tube with the missile case inside
    for (const [z, s] of [[zr - 0.075, 1], [zf + 0.075, -1]]) { b.cz(R * 1.13, 0.11, x, 0, z, M.rub, 36); b.cz(s > 0 ? R * 1.13 : R * 1.02, 0.02, x, 0, z + 0.065, M.rub, 36, s > 0 ? R * 1.02 : R * 1.13); b.cz(s > 0 ? R * 1.02 : R * 1.13, 0.02, x, 0, z - 0.065, M.rub, 36, s > 0 ? R * 1.13 : R * 1.02);
      for (let k = 0; k < 12; k++) { const a = k / 12 * 6.283; b.box(0.012, 0.006, 0.11, x + Math.cos(a) * R * 1.135, Math.sin(a) * R * 1.135, z, M.rub, 0, 0, a + HP); } }   // shock rings at both ends, ribbed
    b.ring(R * 1.02, R * 0.8, x, 0, zr + 0.001, M.steel, true, 36); b.cz(R * 0.8, 0.3, x, 0, zr - 0.15, M.bore, 28, R * 0.8, true); b.disc(R * 0.8, x, 0, zr - 0.29, M.dark, true); b.tor(R * 0.5, 0.008, x, 0, zr - 0.288, M.steel); // rear: blast opening, the nozzle deep inside
    b.ring(R * 1.02, R * 0.9, x, 0, zf - 0.001, M.steel, false, 36); b.disc(R * 0.9, x, 0, zf + 0.025, M.rub, false); b.box(R * 1.7, 0.006, 0.004, x, 0, zf + 0.022, M.poly); b.box(0.006, R * 1.7, 0.004, x, 0, zf + 0.022, M.poly);   // front: the diaphragm the missile bursts through
    b.cz(R * 1.012, 0.085, x, 0, -0.1, M.yel, 36); b.cz(R * 1.012, 0.028, x, 0, -0.2, M.brown, 36);              // warhead colour bands
    for (const z of [-0.52, -1.08]) { b.cz(R * 1.022, 0.034, x, 0, z, M.steel, 36); b.rbox(0.052, 0.03, 0.06, x + R * 0.74, R * 0.74, z, M.steel, 0.005, 0, 0, -0.785); b.cz(0.006, 0.075, x + R * 0.79, R * 0.79, z, M.dark, 8); } // clamp bands with over-centre latches
    for (let k = 0; k < 4; k++) b.cz(R * 1.02, 0.012, x, 0, -0.7 - k * 0.19, ol, 36);
    b.wrap(R * 1.006, 0.62, x, 0, -0.33 - 0.31 - 0.02, mark, -0.55, 0.75);                                     // stencil on the gunner's side
    b.cy(0.02, 0.012, x - 0.035, R + 0.003, -0.02, M.alu, 14); b.cy(0.013, 0.014, x - 0.035, R + 0.005, -0.02, M.coat, 12);   // humidity indicator
    b.cy(0.026, 0.045, x + 0.02, R + 0.018, 0.13, M.steel, 14); b.cy(0.03, 0.012, x + 0.02, R + 0.036, 0.13, M.dark, 14);     // umbilical connector
    b.box(0.036, 0.005, 0.5, x + R * 0.45, R * 0.905, -0.78, M.web, 0, 0, -0.46); for (const z of [-0.54, -1.02]) b.rbox(0.045, 0.012, 0.025, x + R * 0.45, R * 0.905, z, M.steel, 0.003, 0, 0, -0.46); // carrying strap on its lugs
    muzzles.push(new V3(x, 0, zf));
  }
  const sx = n === 2 ? 0.05 : -0.04, bw = n === 2 ? 0.62 : 0.4, bx = n === 2 ? 0 : 0.02;
  b.rbox(bw, 0.07, 0.3, bx, -0.1, -0.5, ol, 0.014); b.rbox(bw * 0.5, 0.05, 0.42, bx, -0.15, -0.5, ol, 0.012); b.cy(0.07, 0.16, bx, -0.25, -0.5, ol, 20); b.cy(0.085, 0.03, bx, -0.19, -0.5, M.steel, 20);   // traversing unit and its pedestal
  for (const x of xs) { b.rbox(0.12, 0.05, 0.24, x, -R * 0.93, -0.5, ol, 0.01); b.screws([[x - 0.04, -R * 0.93 + 0.027, -0.42], [x + 0.04, -R * 0.93 + 0.027, -0.42], [x - 0.04, -R * 0.93 + 0.027, -0.58], [x + 0.04, -R * 0.93 + 0.027, -0.58]], 0.007, M.steel); }
  // optical sight: body, the eyepiece with its rubber cup towards the gunner, objective in front, knobs on the sides
  b.rbox(0.2, 0.17, 0.5, sx, 0.1, -0.45, ol, 0.018); b.rbox(0.15, 0.085, 0.4, sx, 0.225, -0.45, ol, 0.014);
  b.cz(0.034, 0.1, sx - 0.045, 0.1, -0.15, M.dark, 20); b.cz(0.04, 0.03, sx - 0.045, 0.1, -0.105, M.rub, 20, 0.047); b.tor(0.047, 0.008, sx - 0.045, 0.1, -0.09, M.rub); b.disc(0.03, sx - 0.045, 0.1, -0.112, M.glass, true);
  b.cz(0.027, 0.08, sx + 0.04, 0.225, -0.21, M.dark, 18); b.tor(0.03, 0.007, sx + 0.04, 0.225, -0.17, M.rub); b.disc(0.023, sx + 0.04, 0.225, -0.182, M.coat, true);                        // night-sight eyepiece
  b.rbox(0.09, 0.03, 0.02, sx - 0.045, 0.165, -0.19, M.rub, 0.008);                                                                                                                      // brow pad
  b.cz(0.062, 0.13, sx - 0.03, 0.1, -0.745, M.dark, 24); b.ring(0.062, 0.05, sx - 0.03, 0.1, -0.811, M.dark, false); b.disc(0.05, sx - 0.03, 0.1, -0.795, M.glass, false);
  b.rbox(0.12, 0.085, 0.09, sx + 0.005, 0.225, -0.68, M.dark, 0.01); b.plate(0.1, 0.065, sx + 0.005, 0.225, -0.7255, M.coat, 0, Math.PI, 0);
  for (const s of [-1, 1]) { b.cx(0.03, 0.045, sx + s * 0.12, 0.1, -0.36, M.dark, 18); b.cx(0.033, 0.012, sx + s * 0.146, 0.1, -0.36, M.poly, 18); for (let k = 0; k < 10; k++) { const a = k / 10 * 6.283; b.box(0.012, 0.004, 0.004, sx + s * 0.146, 0.1 + Math.cos(a) * 0.034, -0.36 + Math.sin(a) * 0.034, M.poly); } }
  b.cy(0.016, 0.02, sx - 0.05, 0.275, -0.4, M.dark, 12); b.cy(0.016, 0.02, sx + 0.03, 0.275, -0.52, M.dark, 12); b.cz(0.036, 0.24, sx + 0.115, 0.21, -0.5, M.alu, 16); b.cz(0.02, 0.03, sx + 0.115, 0.21, -0.365, M.brass, 12);   // boresight knobs, coolant bottle with its valve
  b.screws([[sx - 0.08, 0.186, -0.24], [sx + 0.08, 0.186, -0.24], [sx - 0.08, 0.186, -0.66], [sx + 0.08, 0.186, -0.66]], 0.006, M.steel);
  b.rbox(0.07, 0.035, 0.002, sx + 0.045, 0.09, -0.199, M.alu, 0.001); b.plate(0.066, 0.031, sx + 0.045, 0.09, -0.1975, stencil(['SIGHT OPTICAL', 'SER 20417'], '#1a1a1a', 256, 96));                 // data plate
  b.cable([[sx + 0.1, 0.12, -0.24], [sx + 0.16, 0.16, -0.1], [(xs[xs.length - 1] + 0.02 + sx) / 2 + 0.06, R + 0.12, 0.08], [xs[xs.length - 1] + 0.02, R + 0.045, 0.13]], 0.008, M.rub);            // cable from the sight to the tube
  for (const s of [-1, 1]) { const hx = sx + s * 0.17; b.rod([hx, -0.06, -0.26], [hx + s * 0.02, 0.06, -0.2], 0.021, M.rub, 12); b.sph(0.024, hx + s * 0.02, 0.066, -0.198, M.rub); b.rod([hx, -0.06, -0.26], [sx + s * 0.08, -0.09, -0.34], 0.012, M.steel, 8); } // control handles
  b.rbox(0.022, 0.012, 0.03, sx + 0.19, 0.075, -0.21, M.red, 0.003);                                                                                                                     // trigger guard cover
  b.build(g);
  return { g: finish(g, n === 2 ? 0.17 : 0.06, -0.5, -0.95, 0.02, n === 2 ? -0.05 : 0), muzzles };
}

/* ======================= heavy machine gun 12.7 mm ======================= */
function buildMG() {
  const M = mats(), b = new VB(), g = new THREE.Group(), ol = olive(0x4a4f3a), st = M.steel, y0 = 0.02;
  b.rbox(0.105, 0.14, 0.62, 0, 0, -0.2, st, 0.007);                                                             // receiver
  for (const s of [-1, 1]) { for (let k = 0; k < 8; k++) { b.sph(0.0055, s * 0.0535, 0.052, 0.08 - k * 0.082, M.dark, 1, 1, 1, 8, 6); b.sph(0.0055, s * 0.0535, -0.052, 0.08 - k * 0.082, M.dark, 1, 1, 1, 8, 6); } b.box(0.004, 0.06, 0.36, s * 0.0535, 0, -0.22, M.dark); }   // side plates and their rivets
  b.rbox(0.1, 0.03, 0.3, 0, 0.083, -0.335, st, 0.007); b.cx(0.0085, 0.118, 0, 0.083, -0.487, M.dark, 10); b.rbox(0.034, 0.02, 0.045, 0, 0.105, -0.2, M.dark, 0.004); b.box(0.07, 0.004, 0.2, 0, 0.0995, -0.36, M.dark);                         // top cover, hinge pin, latch
  b.rbox(0.056, 0.012, 0.075, 0, 0.076, -0.03, M.dark, 0.003); for (const s of [-1, 1]) b.rbox(0.006, 0.06, 0.03, s * 0.024, 0.108, -0.03, M.dark, 0.002); b.box(0.03, 0.075, 0.005, 0, 0.118, -0.03, st); b.box(0.008, 0.012, 0.007, 0, 0.142, -0.03, M.rub);
  b.cx(0.009, 0.024, 0.04, 0.1, -0.03, M.poly, 10); for (let k = 0; k < 6; k++) b.box(0.012, 0.0015, 0.006, 0.009, 0.092 + k * 0.009, -0.0265, M.white);                                                                                   // rear sight: ears, leaf with its range lines, windage knob
  b.rbox(0.11, 0.145, 0.03, 0, 0, 0.125, st, 0.006); b.cz(0.024, 0.09, 0, y0, 0.18, st, 16); b.cz(0.027, 0.015, 0, y0, 0.228, M.dark, 16);                                                                                                // back plate, buffer tube
  for (const s of [-1, 1]) { b.cy(0.018, 0.11, s * 0.078, 0, 0.215, M.wood, 14); b.rbox(0.014, 0.012, 0.1, s * 0.078, 0.062, 0.17, st, 0.004); b.rbox(0.014, 0.012, 0.1, s * 0.078, -0.062, 0.17, st, 0.004); }                               // spade grips
  b.rbox(0.06, 0.03, 0.012, 0, 0.0, 0.2, M.dark, 0.004);                                                                                                                                                                                  // butterfly trigger
  b.box(0.01, 0.028, 0.24, 0.058, -0.01, -0.2, M.dark); b.cx(0.011, 0.05, 0.088, -0.01, -0.13, st, 10); b.sph(0.016, 0.116, -0.01, -0.13, M.poly);                                                                                         // charging handle
  b.rbox(0.118, 0.152, 0.07, 0, 0, -0.525, st, 0.008);                                                                                                                                                                                    // trunnion block
  b.cz(0.041, 0.3, 0, y0, -0.7, st, 22); for (let r = 0; r < 4; r++) for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283 + (r % 2) * 0.39; b.sph(0.0115, Math.cos(a) * 0.0408, y0 + Math.sin(a) * 0.0408, -0.6 - r * 0.064, M.bore, 1, 1, 1, 8, 6); b.sph(0.0112, Math.cos(a) * 0.0402, y0 + Math.sin(a) * 0.0402, -0.6 - r * 0.064, M.rub, 1, 1, 1, 8, 6); } // barrel support, perforated
  b.cz(0.044, 0.02, 0, y0, -0.855, st, 22); b.cz(0.0205, 1.1, 0, y0, -1.4, st, 18, 0.0245); b.cz(0.027, 0.07, 0, y0, -1.94, st, 16); b.ring(0.027, 0.0085, 0, y0, -1.9755, st, false, 16); b.disc(0.0085, 0, y0, -1.96, M.rub, false, 10);     // barrel and muzzle
  b.cz(0.03, 0.03, 0, y0, -1.02, M.dark, 14); b.rod([0.028, y0 + 0.02, -1.02], [0.075, y0 + 0.06, -1.02], 0.006, M.dark, 8); b.cz(0.015, 0.1, 0.08, y0 + 0.064, -1.02, M.wood, 12);                                                         // barrel carrying handle
  b.rbox(0.034, 0.014, 0.045, 0, y0 + 0.047, -0.82, M.dark, 0.003); for (const s of [-1, 1]) b.rbox(0.004, 0.05, 0.034, s * 0.014, y0 + 0.074, -0.82, M.dark, 0.0015); b.box(0.004, 0.04, 0.004, 0, y0 + 0.07, -0.82, st);                    // front sight in its hood
  // the belt: cartridges lying along the bore, linked side by side, coming up out of the can and into the feedway
  b.rbox(0.07, 0.012, 0.12, -0.085, 0.058, -0.33, st, 0.003);
  for (let k = 0; k < 11; k++) { const x = -0.062 - k * 0.0265, d = Math.max(0, k - 4), y = 0.078 - d * d * 0.0048, tilt = d * 0.09;
    b.cz(0.0085, 0.092, x, y, -0.315, M.brass, 10, 0.0105); b.cz(0.0105, 0.004, x, y, -0.267, M.brass, 10, 0.0108); b.cz(0.0022, 0.05, x, y, -0.386, M.copper, 10, 0.0084); b.rbox(0.022, 0.007, 0.03, x + 0.013, y + 0.004 - tilt * 0.01, -0.3, M.dark, 0.002, 0, 0, -tilt); }
  b.rbox(0.165, 0.2, 0.31, -0.3, -0.115, -0.31, ol, 0.008); b.box(0.15, 0.004, 0.29, -0.3, -0.0135, -0.31, M.rub); b.rbox(0.17, 0.016, 0.315, -0.395, 0.06, -0.31, ol, 0.005, 0, 0, 1.25);                                                    // ammunition can, lid thrown open
  for (const z of [-0.2, -0.42]) b.rbox(0.004, 0.2, 0.02, -0.2165, -0.115, z, ol, 0.001); b.rbox(0.004, 0.05, 0.06, -0.2165, -0.06, -0.31, st, 0.001); b.plate(0.13, 0.05, -0.3, -0.1, -0.1545, stencil(['200 CART. CAL .50', 'LINKED  4 API-1 T'], '#d8cc8c', 256, 96));
  b.rbox(0.24, 0.02, 0.2, -0.2, -0.225, -0.31, ol, 0.005);                                                                                                                                                                                 // can tray
  b.rbox(0.09, 0.05, 0.42, 0, -0.1, -0.26, ol, 0.01); b.cx(0.018, 0.16, 0, -0.085, -0.4, st, 12); b.cy(0.032, 0.22, 0, -0.235, -0.26, ol, 18); b.cy(0.045, 0.03, 0, -0.14, -0.26, st, 18);                                                    // cradle, trunnion pin, pintle
  b.cy(0.009, 0.16, 0, -0.16, 0.04, st, 8); b.cz(0.034, 0.012, 0, -0.2, 0.04, M.dark, 16); b.cx(0.007, 0.05, 0.03, -0.2, 0.04, st, 8);                                                                                                       // elevating screw and handwheel
  b.build(g);
  return { g: finish(g, 0.12, -0.42, -0.75), muzzles: [new V3(0, y0, -1.98)] };
}

/* ======================= automatic grenade launcher 40 mm ======================= */
function buildAGL() {
  const M = mats(), b = new VB(), g = new THREE.Group(), ol = olive(0x4a4f3a), st = M.steel;
  b.rbox(0.2, 0.17, 0.56, 0, 0, -0.25, st, 0.01);                                                                                         // receiver
  b.rbox(0.19, 0.032, 0.38, 0, 0.1, -0.3, M.dark, 0.008); for (let k = 0; k < 5; k++) b.rbox(0.15, 0.008, 0.02, 0, 0.118, -0.17 - k * 0.06, M.dark, 0.003); b.cx(0.009, 0.205, 0, 0.098, -0.495, st, 10); b.rbox(0.04, 0.02, 0.04, 0, 0.122, -0.12, st, 0.004); // top cover, ribbed
  b.rbox(0.05, 0.012, 0.06, 0.05, 0.091, -0.03, M.dark, 0.003); b.box(0.036, 0.085, 0.005, 0.05, 0.135, -0.03, st); for (let k = 0; k < 7; k++) b.box(0.014, 0.0015, 0.006, 0.062, 0.1 + k * 0.009, -0.0265, M.white); b.box(0.006, 0.03, 0.004, 0.05, 0.11, -0.45, st); // leaf sight, front blade
  b.rbox(0.07, 0.085, 0.14, -0.13, 0.04, -0.3, st, 0.006);                                                                                // feed throat
  for (let k = 0; k < 7; k++) { const x = -0.12 - k * 0.047, d = Math.max(0, k - 2), y = 0.05 - d * d * 0.0075;                             // linked grenades: case, olive body, gold ogive
    b.cz(0.0205, 0.046, x, y, -0.262, M.brass, 14); b.cz(0.0212, 0.006, x, y, -0.2385, M.brass, 14); b.cz(0.0205, 0.03, x, y, -0.3, M.green, 14); b.cz(0.008, 0.034, x, y, -0.332, M.yel, 14, 0.0205); b.rbox(0.03, 0.008, 0.02, x + 0.0235, y + 0.012, -0.27, M.dark, 0.002); }
  b.rbox(0.23, 0.27, 0.44, -0.38, -0.14, -0.27, ol, 0.01); b.box(0.21, 0.004, 0.42, -0.38, -0.0035, -0.27, M.rub); b.rbox(0.235, 0.018, 0.445, -0.505, 0.085, -0.27, ol, 0.006, 0, 0, 1.3); b.plate(0.17, 0.06, -0.38, -0.12, -0.0485, stencil(['48 CTG 40MM HEDP', 'M430  LINKED'], '#d8cc8c', 256, 96));
  b.cz(0.035, 0.4, 0, 0.005, -0.72, st, 22); b.cz(0.04, 0.03, 0, 0.005, -0.545, st, 22); b.cz(0.047, 0.1, 0, 0.005, -0.95, M.dark, 22, 0.04); b.ring(0.047, 0.0215, 0, 0.005, -1.0005, M.dark, false, 22); b.cz(0.0215, 0.1, 0, 0.005, -0.95, M.bore, 16, 0.0215, true);
  for (let k = 0; k < 6; k++) { const a = k / 6 * 6.283; b.box(0.01, 0.012, 0.05, Math.cos(a) * 0.044, 0.005 + Math.sin(a) * 0.044, -0.955, M.rub, 0, 0, a + HP); }                       // flash suppressor slots
  for (const s of [-1, 1]) { b.cz(0.011, 0.34, s * 0.112, -0.035, -0.22, st, 10); b.rbox(0.03, 0.03, 0.03, s * 0.112, -0.035, -0.04, M.dark, 0.005); b.sph(0.017, s * 0.14, -0.035, -0.04, M.poly);     // charging handles
    b.cy(0.017, 0.1, s * 0.075, -0.01, 0.1, M.poly, 12); b.rbox(0.014, 0.012, 0.09, s * 0.075, 0.048, 0.07, st, 0.004); b.rbox(0.014, 0.012, 0.09, s * 0.075, -0.068, 0.07, st, 0.004); }                // grips
  b.rbox(0.07, 0.03, 0.012, 0, -0.01, 0.09, M.dark, 0.004); b.screws([[-0.08, 0.087, 0.0], [0.08, 0.087, 0.0], [-0.08, 0.087, -0.5], [0.08, 0.087, -0.5]], 0.007, M.dark);
  b.rbox(0.12, 0.05, 0.42, 0, -0.12, -0.26, ol, 0.01); b.cy(0.034, 0.22, 0, -0.25, -0.26, ol, 18); b.cy(0.048, 0.03, 0, -0.16, -0.26, st, 18); b.rbox(0.3, 0.02, 0.2, -0.2, -0.285, -0.27, ol, 0.005);
  b.build(g);
  return { g: finish(g, 0.14, -0.48, -0.8), muzzles: [new V3(0, 0.005, -1.02)] };
}

/* ======================= precision rifle and anti-materiel rifle ======================= */
function buildRifle(big) {
  const M = mats(), b = new VB(), g = new THREE.Group(), y0 = 0.02, body = big ? M.dark : M.tan, k = big ? 1.18 : 1;
  if (!big) {
    b.rbox(0.052, 0.058, 0.62, 0, 0, -0.55, M.tan, 0.012); for (let i = 0; i < 5; i++) { b.box(0.054, 0.012, 0.046, 0, 0.004, -0.33 - i * 0.105, M.rub); b.box(0.012, 0.06, 0.046, 0, 0, -0.33 - i * 0.105, M.rub); }    // handguard with its slots
    b.cz(0.027, 0.27, 0, 0.03, -0.1, M.steel, 20); b.box(0.02, 0.022, 0.085, 0.02, 0.036, -0.1, M.rub); b.cz(0.021, 0.05, 0, 0.03, 0.06, M.dark, 14); b.rod([0.022, 0.03, 0.02], [0.062, 0.0, 0.03], 0.0065, M.steel, 8); b.sph(0.0155, 0.068, -0.004, 0.032, M.poly); // action, ejection port, bolt handle
    rail(b, 0, 0.061, 0.03, 0.56, M.dark); scope(b, 0, 0.116, 0.035, 0.4);
    b.cz(0.0125, 0.62, 0, y0, -1.17, M.steel, 16, 0.016); for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; b.box(0.004, 0.003, 0.4, Math.cos(a) * 0.0145, y0 + Math.sin(a) * 0.0145, -1.1, M.dark, 0, 0, a + HP); }   // fluted barrel
    b.rbox(0.038, 0.03, 0.075, 0, y0, -1.515, M.dark, 0.005); for (const z of [-1.495, -1.53]) b.box(0.04, 0.014, 0.012, 0, y0, z, M.rub); b.ring(0.012, 0.0045, 0, y0, -1.553, M.dark, false, 12);                       // muzzle brake
    b.rbox(0.05, 0.11, 0.32, 0, -0.055, 0.22, M.tan, 0.012); b.rbox(0.042, 0.03, 0.17, 0, 0.03, 0.2, M.poly, 0.01); b.rbox(0.05, 0.12, 0.03, 0, -0.05, 0.385, M.rub, 0.008);                                            // stock, cheek piece, butt pad
    b.rbox(0.032, 0.1, 0.045, 0, -0.085, 0.02, M.poly, 0.01, 0.3); b.rbox(0.03, 0.09, 0.075, 0, -0.08, -0.13, M.dark, 0.006);                                                                                          // grip, magazine
    for (const s of [-1, 1]) { b.rod([s * 0.02, -0.035, -0.8], [s * 0.035, -0.05, -0.56], 0.008, M.dark, 8); b.rbox(0.014, 0.014, 0.03, s * 0.036, -0.052, -0.55, M.rub, 0.004); } b.rbox(0.05, 0.02, 0.04, 0, -0.035, -0.81, M.dark, 0.005);                   // bipod, folded back
  } else {
    b.rbox(0.062, 0.075, 0.82, 0, 0.01, -0.36, M.dark, 0.008); for (let i = 0; i < 6; i++) for (const s of [-1, 1]) b.rbox(0.004, 0.014, 0.05, s * 0.0305, 0.02, -0.5 - i * 0.045, M.rub, 0.002);                       // long sheet-steel receiver with cooling slots
    b.rbox(0.064, 0.06, 0.3, 0, -0.05, -0.05, M.dark, 0.008); b.rbox(0.05, 0.13, 0.1, 0, -0.11, -0.16, M.dark, 0.006); b.rbox(0.034, 0.1, 0.045, 0, -0.1, 0.04, M.poly, 0.01, 0.3);                                     // lower receiver, big magazine, grip
    b.cx(0.007, 0.05, 0.05, 0.02, -0.1, M.steel, 8); b.sph(0.013, 0.078, 0.02, -0.1, M.poly); b.box(0.004, 0.02, 0.1, 0.0315, 0.02, -0.14, M.rub);                                                                      // charging handle and its slot
    rail(b, 0, 0.051, 0.05, 0.6, M.dark, 0.022); scope(b, 0, 0.112, 0.03, 0.44, 1.12);
    b.rod([0, 0.052, -0.6], [0, 0.085, -0.66], 0.006, M.dark, 8); b.rod([0, 0.052, -0.74], [0, 0.085, -0.68], 0.006, M.dark, 8); b.cz(0.011, 0.07, 0, 0.088, -0.67, M.rub, 10);                                         // carrying handle
    b.cz(0.019, 0.56, 0, y0, -1.05, M.steel, 18, 0.022); for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283; b.box(0.005, 0.003, 0.36, Math.cos(a) * 0.0195, y0 + Math.sin(a) * 0.0195, -1.02, M.dark, 0, 0, a + HP); }
    for (const [z, s] of [[-1.37, 1], [-1.45, 0.82]]) { for (const q of [-1, 1]) b.rbox(0.06 * s, 0.045, 0.012, q * 0.035 * s, y0, z, M.dark, 0.003, 0, q * 0.6, 0); b.rbox(0.03, 0.045, 0.03, 0, y0, z + 0.02, M.dark, 0.004); } // arrowhead muzzle brake, two chambers
    b.cz(0.014, 0.05, 0, y0, -1.35, M.dark, 12); b.ring(0.014, 0.0065, 0, y0, -1.475, M.dark, false, 12);
    b.rbox(0.058, 0.09, 0.22, 0, -0.01, 0.2, M.dark, 0.01); b.rbox(0.06, 0.13, 0.03, 0, -0.03, 0.32, M.rub, 0.008); b.rbox(0.04, 0.02, 0.14, 0, 0.045, 0.16, M.poly, 0.008);
    for (const s of [-1, 1]) { b.rod([s * 0.03, -0.03, -0.72], [s * 0.05, -0.06, -0.42], 0.009, M.dark, 8); b.rbox(0.016, 0.016, 0.035, s * 0.051, -0.062, -0.41, M.rub, 0.004); } b.rbox(0.07, 0.025, 0.05, 0, -0.03, -0.73, M.dark, 0.005);
  }
  b.build(g);
  return { g: finish(g, 0.16, -0.36, -0.55), muzzles: [new V3(0, y0, big ? -1.48 : -1.56)] };
}

/* ======================= heavy mortar ======================= */
function buildMortar() {
  const M = mats(), b = new VB(), g = new THREE.Group(), ol = olive(0x4a4f3a), base = [0, -0.33, -0.52], el = 0.925, ca = Math.cos(el), sa = Math.sin(el), at = (d) => [0, base[1] + sa * d, base[2] - ca * d];
  b.cy(0.3, 0.03, 0, -0.375, -0.5, ol, 28, 0.28); b.cy(0.31, 0.008, 0, -0.392, -0.5, M.steel, 28); for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283; b.rbox(0.014, 0.028, 0.2, Math.cos(a) * 0.17, -0.348, -0.5 + Math.sin(a) * 0.17, ol, 0.003, 0, -a + HP, 0); } // base plate with its ribs
  b.cy(0.075, 0.03, 0, -0.35, -0.5, M.steel, 18); b.sph(0.055, base[0], base[1], base[2], M.steel);                                                          // socket and breech ball
  b.frame(base[0], base[1], base[2], el, 0, 0);
  b.cz(0.07, 0.14, 0, 0, -0.1, M.steel, 24, 0.05); b.cz(0.0685, 1.2, 0, 0, -0.74, ol, 30); b.cz(0.078, 0.07, 0, 0, -1.31, ol, 30); b.cz(0.0685, 0.012, 0, 0, -1.268, ol, 30, 0.078);                          // breech cap, barrel, muzzle reinforce
  b.ring(0.078, 0.061, 0, 0, -1.3455, M.steel, false, 30); b.cz(0.061, 0.5, 0, 0, -1.095, M.bore, 24, 0.061, true); b.disc(0.061, 0, 0, -0.86, M.rub, false);                                                    // the mouth: you look down the bore
  b.box(0.008, 0.002, 1.1, 0, 0.0692, -0.72, M.white);                                                                                                      // white line along the top, to lay the piece
  b.cz(0.082, 0.07, 0, 0, -0.86, M.steel, 26); for (const s of [-1, 1]) { b.cz(0.018, 0.18, s * 0.1, -0.02, -0.86, M.steel, 12); b.rbox(0.06, 0.03, 0.03, s * 0.075, -0.02, -0.86, M.steel, 0.006); }           // collar with its two recoil buffers
  b.rbox(0.024, 0.012, 0.12, 0, 0.09, -0.55, M.steel, 0.004); b.rod([0, 0.082, -0.5], [0, 0.11, -0.52], 0.006, M.steel, 6); b.rod([0, 0.082, -0.6], [0, 0.11, -0.58], 0.006, M.steel, 6); b.cz(0.012, 0.09, 0, 0.112, -0.55, M.rub, 10);                  // carrying handle
  b.plate(0.3, 0.05, -0.0688, 0.0, -0.45, stencil(['MORTAR 120MM  M120', 'TUBE NO 3317'], '#d8cc8c', 256, 64), 0, -HP, 0);
  b.frame();
  const c = at(0.86), yoke = [c[0], c[1] - 0.11, c[2] - 0.05];
  b.rod(c, yoke, 0.016, M.steel, 10); b.cx(0.02, 0.34, yoke[0], yoke[1], yoke[2], M.steel, 12); b.cx(0.03, 0.012, 0.19, yoke[1], yoke[2], M.dark, 16); b.sph(0.012, 0.215, yoke[1] + 0.02, yoke[2], M.poly);    // traversing screw and handwheel
  for (const s of [-1, 1]) { const foot = [s * 0.34, -0.39, c[2] - 0.3]; b.rod([s * 0.1, yoke[1], yoke[2]], foot, 0.014, ol, 10); b.cy(0.04, 0.012, foot[0], foot[1], foot[2], M.steel, 12); b.cy(0.012, 0.05, foot[0], foot[1] - 0.02, foot[2], M.steel, 8, 0.004); }  // bipod legs with spiked feet
  b.rod([-0.19, -0.14, c[2] - 0.2], [0.19, -0.14, c[2] - 0.2], 0.006, M.steel, 6); b.rod(yoke, [0, -0.2, c[2] - 0.22], 0.022, ol, 12); b.cz(0.034, 0.012, 0, -0.17, c[2] - 0.245, M.dark, 16, 0.034); b.sph(0.011, 0.03, -0.17, c[2] - 0.26, M.poly);  // spreader chain, elevating screw and its crank
  const sx = -0.17, sy = yoke[1] + 0.06, sz = yoke[2] + 0.02;                                                                                                // sight unit on the left
  b.rbox(0.05, 0.07, 0.06, sx, sy, sz, M.dark, 0.008); b.cz(0.014, 0.07, sx, sy + 0.05, sz + 0.02, M.dark, 12); b.tor(0.016, 0.005, sx, sy + 0.05, sz + 0.056, M.rub); b.disc(0.012, sx, sy + 0.05, sz + 0.052, M.glass, true);
  b.cy(0.016, 0.02, sx, sy + 0.047, sz - 0.01, M.poly, 12); b.cx(0.012, 0.03, sx - 0.036, sy, sz, M.poly, 12); b.cx(0.006, 0.036, sx, sy - 0.03, sz + 0.032, M.yel, 8); b.rod([sx + 0.025, sy, sz], [-0.1, yoke[1], yoke[2]], 0.008, M.steel, 6);                // elbow telescope, micrometer knobs, level vial
  // two bombs ready to hand, standing on their fins
  for (const [bx, bz] of [[-0.36, -0.36], [-0.5, -0.5]]) { b.sph(0.058, bx, -0.1, bz, ol, 1, 2.6, 1, 16, 12); b.cy(0.02, 0.14, bx, -0.32, bz, M.steel, 10); for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283; b.box(0.05, 0.07, 0.003, bx + Math.cos(a) * 0.036, -0.35, bz + Math.sin(a) * 0.036, M.steel, 0, -a, 0); }
    b.cy(0.022, 0.05, bx, 0.065, bz, M.alu, 12, 0.008); b.cy(0.059, 0.012, bx, -0.06, bz, M.yel, 16); b.cy(0.03, 0.04, bx, -0.24, bz, M.white, 10); }
  b.build(g);
  return { g: finish(g, 0.25, -0.55, -0.8), muzzles: [new V3(0, 0.75, -1.35)] };
}

/* ======================= Javelin: launch tube and command launch unit ======================= */
function buildJavelin() {
  const M = mats(), b = new VB(), g = new THREE.Group(), ol = olive(0x4a4f3a);
  b.cz(0.071, 1.02, 0, 0, -0.45, ol, 30);                                                                                                 // launch tube
  for (const [z, s] of [[-1.0, -1], [0.1, 1]]) { b.cz(0.108, 0.13, 0, 0, z, M.rub, 8); b.cz(s < 0 ? 0.09 : 0.108, 0.02, 0, 0, z - 0.075, M.rub, 8, s < 0 ? 0.108 : 0.09); b.cz(s < 0 ? 0.108 : 0.09, 0.02, 0, 0, z + 0.075, M.rub, 8, s < 0 ? 0.09 : 0.108); } // eight-sided foam end caps
  b.disc(0.088, 0, 0, 0.186, M.rub, true, 8); b.disc(0.088, 0, 0, -1.086, M.rub, false, 8); b.ring(0.05, 0.04, 0, 0, 0.187, M.poly, true, 16);
  for (const z of [-0.2, -0.75]) { b.cz(0.0725, 0.03, 0, 0, z, M.steel, 30); b.rbox(0.04, 0.02, 0.05, 0.052, 0.052, z, M.steel, 0.004, 0, 0, -0.785); }
  b.box(0.03, 0.005, 0.52, 0.03, 0.0665, -0.47, M.web, 0, 0, -0.42); b.cz(0.032, 0.17, 0.07, -0.075, -0.78, ol, 14); b.cz(0.02, 0.03, 0.07, -0.075, -0.68, M.steel, 10);          // sling, battery coolant unit
  b.wrap(0.0715, 0.46, 0, 0, -0.47, stencil(['GUIDED MISSILE AND LAUNCHER', 'SURFACE ATTACK  FGM-148'], '#d8cc8c'), -0.75, 1.0);
  b.cz(0.0718, 0.07, 0, 0, -0.9, M.yel, 30); b.rbox(0.1, 0.03, 0.14, 0, -0.085, 0.0, M.rub, 0.01);                                                                             // warhead band, shoulder pad
  // command launch unit on the left: lens housing in front, eyepiece behind, a hand grip on each side
  const cx = -0.2;
  b.rbox(0.06, 0.05, 0.13, -0.085, 0, -0.3, M.steel, 0.006);
  b.rbox(0.2, 0.17, 0.24, cx, 0.0, -0.3, ol, 0.02); for (const [dx, dy] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) b.rbox(0.05, 0.05, 0.27, cx + dx * 0.085, dy * 0.07, -0.3, M.rub, 0.018);   // body in its foam bumpers
  b.rbox(0.17, 0.12, 0.07, cx, 0.01, -0.45, M.rub, 0.015); b.plate(0.08, 0.08, cx - 0.035, 0.012, -0.4855, M.coat, 0, Math.PI, 0); b.disc(0.028, cx + 0.045, 0.012, -0.4855, M.glass, false);
  b.cz(0.03, 0.08, cx, 0.03, -0.15, M.rub, 18); b.cz(0.036, 0.03, cx, 0.03, -0.105, M.rub, 18, 0.045); b.tor(0.045, 0.007, cx, 0.03, -0.09, M.rub); b.disc(0.026, cx, 0.03, -0.118, M.glass, true);
  b.rbox(0.07, 0.006, 0.05, cx, 0.088, -0.28, M.dark, 0.002); b.plate(0.05, 0.03, cx, 0.0915, -0.28, MSM(0x1c3a22, 0.3, 0, { emissive: 0x143a1c, emissiveIntensity: 0.6 }), -HP, 0, 0);       // status display
  for (const s of [-1, 1]) { b.rod([cx + s * 0.125, -0.1, -0.27], [cx + s * 0.13, 0.03, -0.24], 0.022, M.rub, 12); b.sph(0.023, cx + s * 0.13, 0.036, -0.238, M.rub); b.rbox(0.02, 0.014, 0.03, cx + s * 0.13, 0.0, -0.275, M.dark, 0.004); }
  b.screws([[cx - 0.06, 0.086, -0.2], [cx + 0.06, 0.086, -0.2], [cx - 0.06, 0.086, -0.39], [cx + 0.06, 0.086, -0.39]], 0.006, M.steel);
  b.build(g);
  return { g: finish(g, 0.14, -0.44, -0.7), muzzles: [new V3(0, 0, -1.08)] };
}

/* ======================= RPG: launcher on the shoulder, the rocket standing out of the muzzle ======================= */
function buildRPG() {
  const M = mats(), b = new VB(), g = new THREE.Group(), st = M.steel;
  b.cz(0.031, 0.22, 0, 0, 0.42, st, 22, 0.066); b.ring(0.066, 0.058, 0, 0, 0.5305, st, true, 22); b.cz(0.041, 0.04, 0, 0, 0.29, st, 22, 0.031); b.cz(0.041, 0.16, 0, 0, 0.19, st, 22); b.cz(0.028, 0.05, 0, 0, 0.085, st, 22, 0.041);  // blast cone, expansion chamber
  b.cz(0.0445, 0.37, 0, 0, -0.125, M.wood, 22); for (const z of [0.055, -0.305]) b.cz(0.0465, 0.022, 0, 0, z, st, 22); b.box(0.004, 0.0895, 0.36, 0, 0, -0.125, M.dark);                                                              // wooden heat shield, its bands and seam
  b.cz(0.0275, 0.5, 0, 0, -0.56, st, 22); b.cz(0.032, 0.035, 0, 0, -0.795, st, 22);                                                                                                                                                 // tube forward of the grip, muzzle
  b.rbox(0.02, 0.012, 0.04, 0, 0.033, -0.63, M.dark, 0.003); b.box(0.004, 0.05, 0.004, 0, 0.062, -0.63, st); for (const s of [-1, 1]) b.rbox(0.003, 0.03, 0.02, s * 0.01, 0.05, -0.63, M.dark, 0.001);                               // front sight
  b.rbox(0.022, 0.012, 0.04, 0, 0.05, -0.33, M.dark, 0.003); b.box(0.02, 0.05, 0.004, 0, 0.078, -0.33, st);                                                                                                                         // rear leaf
  b.rbox(0.034, 0.12, 0.05, 0, -0.1, -0.4, M.bake, 0.012, 0.28); b.rbox(0.03, 0.05, 0.1, 0, -0.045, -0.4, st, 0.006); b.tor(0.026, 0.004, 0, -0.07, -0.445, st, 0, HP, 0, Math.PI, 6, 12); b.rbox(0.034, 0.11, 0.045, 0, -0.095, -0.12, M.bake, 0.012, 0.2); // trigger group, guard, rear grip
  // optical sight on its bracket, left of the tube
  const sx = -0.085, sy = 0.09, sz = -0.2;
  b.rbox(0.014, 0.05, 0.17, -0.05, 0.03, sz, st, 0.003); b.rbox(0.062, 0.095, 0.125, sx, sy, sz, M.green, 0.012); b.rbox(0.05, 0.05, 0.06, sx, sy + 0.055, sz - 0.02, M.green, 0.012);
  b.cz(0.021, 0.07, sx, sy + 0.02, sz + 0.09, M.dark, 16); b.cz(0.023, 0.05, sx, sy + 0.02, sz + 0.145, M.rub, 16, 0.034); b.disc(0.018, sx, sy + 0.02, sz + 0.122, M.glass, true);
  b.cz(0.024, 0.03, sx, sy + 0.03, sz - 0.075, M.dark, 16); b.disc(0.02, sx, sy + 0.03, sz - 0.091, M.coat, false); b.cy(0.014, 0.018, sx, sy + 0.09, sz - 0.02, M.poly, 12); b.cx(0.012, 0.02, sx - 0.04, sy, sz, M.poly, 12);
  b.box(0.028, 0.004, 0.5, 0.036, 0.03, -0.3, M.web, 0, 0, -0.9); for (const z of [-0.07, -0.53]) b.tor(0.012, 0.003, 0.04, 0.02, z, st, HP, 0, 0, 6.283, 6, 12);                                                                       // sling and its swivels
  b.build(g);
  // the rocket is its own mesh: it leaves when the weapon fires and a new one is pushed in while it reloads
  const rb = new VB(), rk = new THREE.Group(), gr = MSM(0x4e5a36, 0.62, 0.1, { map: tex('olive') });
  rb.cz(0.026, 0.06, 0, 0, -0.83, st, 20); rb.cz(0.056, 0.17, 0, 0, -0.945, gr, 24, 0.026); rb.cz(0.056, 0.07, 0, 0, -1.065, gr, 24); rb.cz(0.013, 0.27, 0, 0, -1.235, gr, 24, 0.056);
  rb.cz(0.0565, 0.012, 0, 0, -1.03, st, 24); rb.cz(0.012, 0.035, 0, 0, -1.3875, M.alu, 14, 0.014); rb.cz(0.006, 0.02, 0, 0, -1.415, M.alu, 12, 0.012); rb.wrap(0.0568, 0.06, 0, 0, -1.07, stencil(['ПГ-7ВЛ  52-87-254'], '#16160f', 256, 48), -0.9, 1.3);
  rb.build(rk); g.add(rk);
  return { g: finish(g, 0.15, -0.33, -0.62, 0.05), muzzles: [new V3(0, 0, -1.42)], rocket: rk };
}

export { VB, mats, stencil, canvasTex, MSM }; // shared with rigs.js, which builds the rest of the scene around a filmed shot
export function buildViewModels() {
  return { tow2: buildTOW(2), tow1: buildTOW(1), mg: buildMG(), sniper: buildRifle(false), barrett: buildRifle(true), agl: buildAGL(), mortar: buildMortar(), jav: buildJavelin(), rpg: buildRPG() };
}
