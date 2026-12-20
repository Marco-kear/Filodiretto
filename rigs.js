// rigs.js — everything at the firing end of a filmed shot: the soldier behind the weapon and the post he stands on, the sandbags
// the rifle rests on, the TOW tripod, the mortar pit, the 155 mm howitzer, the rocket-launcher truck, the strike jet, the cruise-missile
// launcher. All of it is built at real size, from many small parts welded into one mesh per material (as the first-person weapons are),
// and only exists while the film needs it: the game itself never sees it.
import { THREE, V3, tex } from './engine.js';
import { VB, mats, canvasTex, MSM } from './vm.js';

const HP = Math.PI / 2, A3 = (v) => [v.x, v.y, v.z];
let RM = null;
// woodland-desert pattern for uniforms: big soft blobs in four colours over a tan-green base
function camoTex(base, cols, seed = 1) {
  let q = seed * 7919 + 13; const r = () => { q = (q * 16807) % 2147483647; return q / 2147483647; };
  return canvasTex(256, 256, (g, w, h) => { g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (const [c, n, sz] of cols) { g.fillStyle = c; for (let i = 0; i < n; i++) { const x = r() * w, y = r() * h, a = sz * (0.6 + r());
      for (let k = 0; k < 4; k++) { const ex = x + (r() - 0.5) * a, ey = y + (r() - 0.5) * a * 0.6, rx = a * (0.4 + 0.5 * r()), ry = rx * (0.45 + 0.3 * r()), rot = r() * 3.14;
        for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) { g.beginPath(); g.ellipse(ex + ox, ey + oy, rx, ry, rot, 0, 6.283); g.fill(); } } } }
    const d = g.getImageData(0, 0, w, h), p = d.data; for (let i = 0; i < p.length; i += 4) { const n = (r() - 0.5) * 16; p[i] += n; p[i + 1] += n; p[i + 2] += n; } g.putImageData(d, 0, 0); }, { rep: true });
}
function rmats() {
  if (RM) return RM; const M = mats();
  const cam = camoTex('#8a8463', [['#6b6a48', 26, 22], ['#5a4b36', 20, 18], ['#3f4230', 14, 14], ['#b3a682', 16, 12]]); cam.repeat.set(3, 3);
  const camT = camoTex('#9b8d6c', [['#7d7254', 22, 20], ['#6b6248', 16, 14], ['#b9a985', 18, 12]], 3); camT.repeat.set(2, 2);
  const burlap = canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#9d8a64'; g.fillRect(0, 0, w, h); for (let i = 0; i < w; i += 3) { g.fillStyle = `rgba(60,48,30,${0.12 + Math.random() * 0.12})`; g.fillRect(i, 0, 1, h); g.fillRect(0, i, w, 1); }
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(70,55,35,${Math.random() * 0.25})`; g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, 4 + Math.random() * 14, 3 + Math.random() * 8, Math.random() * 3, 0, 6.283); g.fill(); } }, { rep: true });
  const conc = tex('concrete');
  RM = Object.assign({}, M, {
    uni: MSM(0xffffff, 0.92, 0, { map: cam }), gear: MSM(0xffffff, 0.86, 0, { map: camT }), webT: MSM(0x6e6448, 0.9), boot: MSM(0x3a3026, 0.82), sole: MSM(0x1a1714, 0.95),
    glove: MSM(0x4a4232, 0.88), skin: MSM(0xa07458, 0.62), helm: MSM(0xffffff, 0.8, 0, { map: cam }), lens: MSM(0x0c0d10, 0.08, 0.6, { envMapIntensity: 1.6 }),
    bag: MSM(0xffffff, 0.97, 0, { map: burlap }), conc: MSM(0xb8b2a6, 0.95, 0, { map: conc }), gal: MSM(0x8a9094, 0.5, 0.7), rust: MSM(0x5a4a3a, 0.85, 0.3),
    od: MSM(0x4b5134, 0.62, 0.15, { map: tex('olive') }), odD: MSM(0x33372a, 0.7, 0.2), tire: MSM(0x1b1b1b, 0.92), jet: MSM(0x7e868c, 0.52, 0.35), jetD: MSM(0x5c6368, 0.55, 0.35),
    canopy: MSM(0x1a2a36, 0.04, 0.85, { envMapIntensity: 2.4, transparent: true, opacity: 0.78 }), nozzle: MSM(0x3a3632, 0.45, 0.8), wood: MSM(0x6e5136, 0.85),
    hot: new THREE.MeshBasicMaterial({ color: 0xffb070, toneMapped: false }),
  });
  return RM;
}

/* ---------- two-bone reach: where the elbow (or knee) goes so the hand (or foot) lands on its mark ---------- */
function ik2(a, b, la, lb, pole) {
  const d = b.clone().sub(a); let L = d.length(); const dir = d.divideScalar(L || 1);
  L = Math.min(Math.max(L, Math.abs(la - lb) + 1e-3), (la + lb) * 0.999);
  const x = (la * la - lb * lb + L * L) / (2 * L), y = Math.sqrt(Math.max(0, la * la - x * x));
  const p = pole.clone().addScaledVector(dir, -pole.dot(dir)); if (p.lengthSq() < 1e-6) p.set(0, -1, 0); p.normalize();
  const m = a.clone().addScaledVector(dir, x).addScaledVector(p, y); return [m, m.clone().add(b.clone().sub(m).normalize().multiplyScalar(lb))];
}
const _m4 = new THREE.Matrix4(), _eu = new THREE.Euler();
function frameOf(b, o, right, up) { const u = up.clone().normalize(), r = right.clone().addScaledVector(u, -right.dot(u)).normalize(), z = new V3().crossVectors(r, u); _m4.makeBasis(r, u, z); _eu.setFromRotationMatrix(_m4); b.frame(o.x, o.y, o.z, _eu.x, _eu.y, _eu.z); }

/* ======================= the soldier =======================
   Built in the frame of the post: origin on the floor, +x right, −z towards the target. P gives the points that matter:
   eye, the two hands, where each foot stands, an optional kneeling leg, the way the head and the chest face. */
export function soldier(P) {
  const M = rmats(), b = new VB(), g = new THREE.Group(), up = new V3(0, 1, 0);
  const look = (P.look || new V3(0, 0, -1)).clone().normalize(), flat = new V3(look.x, 0, look.z).normalize();
  const yaw = P.twist || 0, fw = flat.clone().applyAxisAngle(up, yaw), rt = new V3(-fw.z, 0, fw.x);          // chest facing: bladed a little to the right for a rifle
  const hc = P.eye.clone().addScaledVector(look, -0.075).add(new V3(0, 0.03, 0));                         // centre of the head, behind the eyes
  const nTop = hc.clone().add(new V3(0, -0.11, 0)).addScaledVector(flat, 0.015), nb = nTop.clone().add(new V3(0, -0.08, 0)).addScaledVector(flat, 0.02);
  const T = 0.52, hipH = P.hipH ?? 0.93, dy = Math.max(0.05, nb.y - hipH), back = Math.sqrt(Math.max(0, T * T - dy * dy));
  const hp = P.hips ? P.hips.clone() : nb.clone().addScaledVector(fw, -Math.min(back, 0.42)).setY(nb.y - Math.min(dy, T));
  const tu = nb.clone().sub(hp).normalize(), tc = nb.clone().add(hp).multiplyScalar(0.5), tl = nb.distanceTo(hp);
  // torso: shirt, plate carrier with its pouches, belt, pelvis
  frameOf(b, tc, rt, tu);
  b.rbox(0.33, tl, 0.2, 0, 0, 0, M.uni, 0.07);
  b.rbox(0.355, tl * 0.64, 0.27, 0, tl * 0.1, 0, M.gear, 0.035);
  for (const x of [-0.085, 0, 0.085]) { b.rbox(0.072, 0.13, 0.05, x, tl * 0.0, -0.15, M.gear, 0.012); b.rbox(0.074, 0.03, 0.052, x, tl * 0.0 + 0.07, -0.152, M.webT, 0.008); }
  b.rbox(0.12, 0.17, 0.06, -0.1, tl * 0.1, 0.16, M.gear, 0.02); b.cy(0.008, 0.28, -0.14, tl * 0.1 + 0.2, 0.17, M.rub, 6);       // radio on the back, its aerial
  for (const s of [-1, 1]) b.rbox(0.07, 0.04, 0.3, s * 0.12, tl * 0.48, 0, M.gear, 0.015);                                   // shoulder straps
  b.rbox(0.35, 0.065, 0.24, 0, -tl * 0.5 + 0.04, 0, M.webT, 0.02); b.rbox(0.07, 0.09, 0.06, 0.15, -tl * 0.5 + 0.02, -0.08, M.gear, 0.012); b.rbox(0.09, 0.1, 0.07, -0.16, -tl * 0.5, 0.06, M.gear, 0.015);
  b.rbox(0.32, 0.15, 0.21, 0, -tl * 0.5 - 0.06, 0.01, M.uni, 0.06);
  b.frame();
  // head: face, shemagh over mouth and neck, glasses, helmet with its cover, rim, night-vision shroud and rails, ear defenders
  b.rod(A3(nb), A3(nTop.clone().add(new V3(0, 0.03, 0))), 0.055, M.gear, 10, 0.05);
  frameOf(b, hc, new V3(-look.z, 0, look.x), up.clone().addScaledVector(look, -0.1));
  b.sph(0.093, 0, -0.005, 0, M.skin, 0.86, 1.08, 1.0, 16, 12);
  b.add(new THREE.SphereGeometry(0.1, 16, 8, 0, Math.PI * 2, Math.PI * 0.52, Math.PI * 0.48), M.gear, 0, 0.0, 0.002, 0, 0, 0, 0.92, 1.1, 1.04);
  b.rbox(0.165, 0.038, 0.05, 0, 0.012, -0.072, M.lens, 0.015); b.box(0.17, 0.008, 0.02, 0, 0.012, -0.03, M.rub);
  b.add(new THREE.SphereGeometry(0.132, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), M.helm, 0, 0.03, 0.012, 0, 0, 0, 1, 0.92, 1.08);
  b.tor(0.13, 0.008, 0, 0.032, 0.012, M.helm, HP, 0, 0, Math.PI * 2, 6, 28);
  b.rbox(0.07, 0.05, 0.03, 0, 0.1, -0.13, M.dark, 0.008); for (const s of [-1, 1]) { b.rbox(0.012, 0.025, 0.12, s * 0.128, 0.07, 0.0, M.dark, 0.004); b.cx(0.045, 0.04, s * 0.11, 0.0, 0.005, M.rub, 14); }
  b.frame();
  // arms: upper arm, elbow, forearm, glove; legs: thigh, knee pad, shin, boot
  const sh = [nb.clone().addScaledVector(rt, -0.175).add(new V3(0, -0.055, 0)), nb.clone().addScaledVector(rt, 0.175).add(new V3(0, -0.055, 0))];
  for (const [i, H] of [[0, P.hL], [1, P.hR]]) { if (!H) continue; const s = i ? 1 : -1, S = sh[i];
    const pole = rt.clone().multiplyScalar(s * (P.elbowOut ?? 0.5)).add(new V3(0, -1, 0)).addScaledVector(fw, 0.15);
    const [E, Wr] = ik2(S, H, 0.3, 0.27, pole);
    b.sph(0.066, S.x, S.y, S.z, M.uni); b.rod(A3(S), A3(E), 0.056, M.uni, 10, 0.048); b.sph(0.05, E.x, E.y, E.z, M.uni);
    b.rod(A3(E), A3(Wr), 0.047, M.uni, 10, 0.04); const hd = Wr.clone().sub(E).normalize(), hc2 = Wr.clone().addScaledVector(hd, 0.05);
    b.add(new THREE.SphereGeometry(0.046, 12, 8), M.glove, hc2.x, hc2.y, hc2.z, 0, 0, 0, 0.8, 1.1, 0.9); }
  const hipJ = [hp.clone().addScaledVector(rt, -0.1).add(new V3(0, -0.07, 0)), hp.clone().addScaledVector(rt, 0.1).add(new V3(0, -0.07, 0))];
  for (const i of [0, 1]) { const s = i ? 1 : -1, F = (i ? P.fR : P.fL) || hp.clone().addScaledVector(rt, s * 0.16).setY(0), kneel = P.kneel === (i ? 'R' : 'L');
    let K, A; if (kneel) { K = new V3(F.x, 0.07, F.z); A = K.clone().addScaledVector(fw, -0.4).setY(0.12); } else { A = F.clone().setY(0.1); [K] = ik2(hipJ[i], A, 0.45, 0.44, fw.clone().add(rt.clone().multiplyScalar(s * 0.15))); }
    b.sph(0.08, hipJ[i].x, hipJ[i].y, hipJ[i].z, M.uni); b.rod(A3(hipJ[i]), A3(K), 0.08, M.uni, 10, 0.064); b.sph(0.062, K.x, K.y, K.z, M.uni);
    const kd = K.clone().sub(hipJ[i]).normalize(), kp = K.clone().addScaledVector(fw, 0.05).addScaledVector(kd, -0.02); b.rbox(0.1, 0.12, 0.05, kp.x, kp.y, kp.z, M.webT, 0.02, 0, Math.atan2(-fw.x, -fw.z), 0);
    b.rod(A3(K), A3(A), 0.062, M.uni, 10, 0.05);
    const toe = kneel ? fw.clone().negate() : fw.clone().applyAxisAngle(up, -s * 0.25), ry = Math.atan2(-toe.x, -toe.z), bc = A.clone().addScaledVector(toe, 0.07).setY(kneel ? A.y : 0.065);
    b.rbox(0.11, 0.12, 0.29, bc.x, bc.y, bc.z, M.boot, 0.035, kneel ? 0.5 : 0, ry, 0); if (!kneel) b.rbox(0.115, 0.025, 0.3, bc.x, 0.013, bc.z, M.sole, 0.01, 0, ry, 0); }
  b.build(g); g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = true; } });
  return g;
}

/* ======================= sandbags ======================= */
function bagRow(b, M, x0, x1, y, z, d = 0.34, rot = 0, seed = 0) { // a course of bags from x0 to x1, at height y, centred on z
  const n = Math.max(1, Math.round((x1 - x0) / 0.56)), w = (x1 - x0) / n; let s = seed;
  for (let i = 0; i < n; i++) { s = (s * 16807 + 11) % 2147483647; const j = (s % 1000) / 1000 - 0.5; b.rbox(w * 0.98, 0.15, d, x0 + (i + 0.5) * w + j * 0.03, y + 0.075, z + j * 0.04, M.bag, 0.05, j * 0.06, rot + j * 0.08, j * 0.05); }
}
function bagWall(b, M, x0, x1, y0, y1, z, d = 0.34, rot = 0) { let k = 0; for (let y = y0; y < y1 - 0.02; y += 0.15, k++) { const o = (k % 2) * 0.27; bagRow(b, M, x0 - o * 0.5, x1 + o * 0.5 - 0.27 * (k % 2), y, z, d, rot, k * 31 + 7); } }

/* ======================= the post: a steel observation platform with its sandbag wall =======================
   W wide, D deep, at floor height 0 in its own frame; legs go down `drop` metres to whatever is underneath. */
export function post({ W = 3.4, D = 3.4, drop = 0, front = 'low', restY = 0, restZ = -1.2, cz = 0.3 }) {
  const M = rmats(), b = new VB(), g = new THREE.Group();
  b.box(W, 0.22, D, 0, -0.11, cz, M.conc); b.box(W + 0.1, 0.08, D + 0.1, 0, -0.26, cz, M.gal);
  for (let x = -W / 2 + 0.3; x < W / 2; x += 0.6) b.box(0.05, 0.12, D, x, -0.36, cz, M.gal);                     // the steel deck under the slab
  const legs = [[-W / 2 + 0.15, -D / 2 + 0.15 + cz], [W / 2 - 0.15, -D / 2 + 0.15 + cz], [-W / 2 + 0.15, D / 2 - 0.15 + cz], [W / 2 - 0.15, D / 2 - 0.15 + cz]];
  const dl = Math.min(drop, 220);
  if (dl > 0.4) { for (const [x, z] of legs) { b.box(0.2, dl, 0.2, x, -0.3 - dl / 2, z, M.gal); b.box(0.5, 0.04, 0.5, x, -0.3 - dl + 0.02, z, M.gal); }
    const step = 2.6; let n = 0; for (let y = -0.3; y > -0.3 - dl + step * 0.5 && n < 40; y -= step, n++) for (const [a, c] of [[0, 1], [2, 3], [0, 2], [1, 3]]) { const p = legs[a], q = legs[c], y2 = Math.max(y - step, -0.3 - dl);
      b.rod([p[0], y, p[1]], [q[0], y2, q[1]], 0.03, M.gal, 6); b.rod([q[0], y, q[1]], [p[0], y2, p[1]], 0.03, M.gal, 6); b.box(Math.hypot(q[0] - p[0], 0) || 0.06, 0.06, Math.abs(q[1] - p[1]) || 0.06, (p[0] + q[0]) / 2, y2, (p[1] + q[1]) / 2, M.gal); } }
  // rail at the back and sides
  for (const [x, z] of [[-W / 2 + 0.05, D / 2 + cz - 0.05], [W / 2 - 0.05, D / 2 + cz - 0.05], [-W / 2 + 0.05, cz], [W / 2 - 0.05, cz], [0, D / 2 + cz - 0.05]]) b.box(0.05, 1.0, 0.05, x, 0.5, z, M.gal);
  b.box(W, 0.05, 0.05, 0, 1.0, D / 2 + cz - 0.05, M.gal); b.box(W, 0.04, 0.04, 0, 0.5, D / 2 + cz - 0.05, M.gal);
  for (const s of [-1, 1]) { b.box(0.05, 0.05, D / 2 + 0.1, s * (W / 2 - 0.05), 1.0, cz + D / 4, M.gal); b.box(0.04, 0.04, D / 2 + 0.1, s * (W / 2 - 0.05), 0.5, cz + D / 4, M.gal); }
  // the front: a sandbag wall up to the rifle's rest, or a low wall to crouch behind, with short returns on both sides
  const fy = front === 'rest' ? restY : front === 'low' ? 0.6 : 0, fz = front === 'rest' ? restZ : -D / 2 + cz + 0.2;
  if (fy > 0.1) bagWall(b, M, -W / 2 + 0.1, W / 2 - 0.1, 0, fy, fz, 0.36);
  b.build(g);
  // the side returns are laid along z: done as a second pass with a turned frame
  if (fy > 0.1) { const b2 = new VB(); for (const s of [-1, 1]) { b2.frame(s * (W / 2 - 0.25), 0, fz + 0.75, 0, HP, 0); bagWall(b2, M, -0.55, 0.55, 0, Math.min(fy, 0.9), 0, 0.34); } b2.frame(); b2.build(g); }
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}
// a few things lying about a post: ammunition boxes, a water bottle, spent cases
export function clutter(seed = 1) {
  const M = rmats(), b = new VB(), g = new THREE.Group(); let s = seed; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  b.rbox(0.3, 0.18, 0.16, 0.9, 0.09, 0.7, M.od, 0.01, 0, 0.3); b.rbox(0.3, 0.18, 0.16, 0.95, 0.27, 0.72, M.od, 0.01, 0, 0.25); b.box(0.12, 0.02, 0.04, 0.95, 0.37, 0.72, M.dark, 0, 0.25);
  b.cy(0.04, 0.22, -1.0, 0.11, 0.9, M.odD, 12); b.cy(0.025, 0.03, -1.0, 0.235, 0.9, M.rub, 10);
  for (let i = 0; i < 6; i++) b.cz(0.008, 0.07, 0.3 + r() * 0.6, 0.008, 0.2 + r() * 0.5, M.brass, 8, 0.008);
  b.build(g); g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); return g;
}

/* ======================= TOW tripod: from the traversing unit's pedestal down to the deck ======================= */
export function tripod(top, floorY) { // top: pedestal foot in post space
  const M = rmats(), b = new VB(), g = new THREE.Group(), h = top.y - floorY;
  b.cy(0.05, Math.max(0.1, h * 0.45), top.x, top.y - h * 0.225, top.z, M.od, 14); b.cy(0.07, 0.08, top.x, top.y - h * 0.45, top.z, M.dark, 14);
  for (let k = 0; k < 3; k++) { const a = k / 3 * 6.283 + 0.5, f = [top.x + Math.cos(a) * h * 0.62, floorY + 0.03, top.z + Math.sin(a) * h * 0.62];
    b.rod([top.x, top.y - h * 0.42, top.z], f, 0.028, M.od, 8, 0.024); b.cy(0.06, 0.03, f[0], floorY + 0.015, f[2], M.dark, 10); b.rod([top.x, top.y - h * 0.7, top.z], [(top.x + f[0]) / 2, (top.y - h * 0.42 + f[1]) / 2, (top.z + f[2]) / 2], 0.012, M.steel, 6); }
  b.build(g); g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); return g;
}

/* ======================= 120 mm mortar in its pit =======================
   origin: centre of the baseplate on the ground; the tube rises towards −z at elevation `el`. */
export function mortarPit(el) {
  const M = rmats(), b = new VB(), g = new THREE.Group(), ol = M.od, L = 1.75, ca = Math.cos(el), sa = Math.sin(el);
  const at = (d) => new V3(0, 0.1 + sa * d, -ca * d);
  b.cy(0.42, 0.05, 0, 0.025, 0, ol, 30, 0.4); for (let k = 0; k < 10; k++) { const a = k / 10 * 6.283; b.rbox(0.02, 0.07, 0.32, Math.cos(a) * 0.22, 0.07, Math.sin(a) * 0.22, ol, 0.005, 0, -a + HP, 0); }
  b.cy(0.1, 0.06, 0, 0.08, 0, M.steel, 18); b.sph(0.075, 0, 0.1, 0, M.steel);
  b.frame(0, 0.1, 0, el, 0, 0);
  b.cz(0.09, 0.2, 0, 0, -0.12, M.steel, 24, 0.07); b.cz(0.075, L - 0.2, 0, 0, -L / 2 - 0.05, ol, 30); b.cz(0.088, 0.09, 0, 0, -L + 0.06, ol, 30);
  b.ring(0.088, 0.062, 0, 0, -L + 0.015, M.steel, false, 30); b.cz(0.062, 0.6, 0, 0, -L + 0.32, M.bore, 24, 0.062, true); b.box(0.01, 0.003, L - 0.4, 0, 0.076, -L / 2, M.white);
  b.cz(0.1, 0.09, 0, 0, -1.05, M.steel, 26); for (const s of [-1, 1]) b.cz(0.022, 0.24, s * 0.12, -0.03, -1.05, M.steel, 12);
  b.frame();
  const c = at(1.05), yoke = c.clone().add(new V3(0, -0.14, -0.05));
  b.rod(A3(c), A3(yoke), 0.02, M.steel, 10); b.cx(0.024, 0.44, yoke.x, yoke.y, yoke.z, M.steel, 12); b.cx(0.04, 0.015, 0.25, yoke.y, yoke.z, M.dark, 16);
  for (const s of [-1, 1]) { const foot = [s * 0.42, 0.02, yoke.z - 0.38]; b.rod([s * 0.12, yoke.y, yoke.z], foot, 0.018, ol, 10); b.cy(0.05, 0.015, foot[0], 0.01, foot[2], M.steel, 12); }
  b.rod([-0.25, yoke.y * 0.45, yoke.z - 0.24], [0.25, yoke.y * 0.45, yoke.z - 0.24], 0.008, M.steel, 6);
  b.rbox(0.06, 0.08, 0.07, -0.22, yoke.y + 0.07, yoke.z + 0.02, M.dark, 0.01); b.cz(0.016, 0.08, -0.22, yoke.y + 0.13, yoke.z + 0.04, M.dark, 12);
  // the pit: a ring of sandbags open at the back, ammunition boxes, rounds standing ready
  for (let k = 0; k < 3; k++) for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283 + (k % 2) * 0.2; if (Math.cos(a - HP) > 0.75) continue; const R0 = 2.1; b.rbox(0.62, 0.16, 0.34, Math.cos(a) * R0, 0.08 + k * 0.155, Math.sin(a) * R0, M.bag, 0.05, 0, -a + HP, 0); }
  for (const [x, z, r] of [[1.0, 1.1, 0.2], [1.25, 0.8, 0.5]]) { b.rbox(0.36, 0.22, 0.52, x, 0.11, z, ol, 0.01, 0, r); b.box(0.2, 0.02, 0.04, x, 0.23, z, M.dark, 0, r); }
  for (const [x, z] of [[0.75, 0.55], [0.85, 0.42], [0.62, 0.42]]) { b.sph(0.062, x, 0.42, z, ol, 1, 2.6, 1, 14, 10); b.cy(0.022, 0.2, x, 0.16, z, M.steel, 10); for (let k = 0; k < 6; k++) { const a = k / 6 * 6.283; b.box(0.055, 0.08, 0.004, x + Math.cos(a) * 0.04, 0.1, z + Math.sin(a) * 0.04, M.steel, 0, -a, 0); } b.cy(0.025, 0.06, x, 0.6, z, M.alu, 10, 0.008); }
  b.build(g); g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  const mz = at(L).add(new V3(0, 0.0, 0)), dir = new V3(0, sa, -ca);
  return { g, muzzles: [mz], dir };
}

/* ======================= 155 mm towed howitzer =======================
   origin: firing base on the ground under the trunnions; the barrel (a group of its own, so it can recoil) points at −z. */
export function howitzer(el) {
  const M = rmats(), b = new VB(), g = new THREE.Group(), ol = M.od, d = M.odD;
  const tr = new V3(0, 1.32, 0.35);                                                                                   // trunnions
  b.cy(0.75, 0.12, 0, 0.06, -0.3, d, 6); b.box(1.6, 0.18, 1.2, 0, 0.18, -0.2, ol);                                      // firing base
  b.box(1.5, 0.42, 2.0, 0, 0.6, 0.4, ol); b.box(1.2, 0.5, 0.6, 0, 0.95, 0.4, ol);                                        // lower and upper carriage
  for (const s of [-1, 1]) { b.box(0.12, 0.9, 0.7, s * 0.62, 1.1, 0.35, ol); b.cx(0.11, 0.14, s * 0.68, tr.y, tr.z, M.steel, 16); }                 // trunnion cheeks
  for (const s of [-1, 1]) { const end = [s * 2.1, 0.12, 4.6]; b.rod([s * 0.55, 0.5, 1.2], end, 0.12, ol, 8, 0.08); b.rod([s * 0.55, 0.7, 1.2], [s * 1.9, 0.28, 4.2], 0.06, ol, 6); // split trails
    b.box(0.9, 0.55, 0.08, end[0], 0.05, end[2] + 0.12, d, -0.3, -s * 0.44, 0); b.box(0.5, 0.1, 0.6, end[0] * 0.95, 0.2, end[2] - 0.2, ol, 0, -s * 0.44, 0); }   // spades
  for (const s of [-1, 1]) { b.cx(0.5, 0.28, s * 1.15, 0.62, 0.7, M.tire, 22); b.cx(0.3, 0.3, s * 1.15, 0.62, 0.7, M.steel, 14); b.box(0.3, 0.12, 0.9, s * 0.95, 0.62, 0.7, ol); }   // road wheels, raised to fire
  for (const s of [-1, 1]) b.rod([s * 0.6, 0.35, -0.9], [s * 1.25, 0.06, -1.55], 0.07, ol, 8);                         // front outriggers
  b.box(0.7, 0.04, 0.5, 0, 1.25, 1.25, M.steel); b.rbox(0.3, 0.32, 0.22, -0.55, 1.45, 0.05, d, 0.03);                    // loading tray, sight box
  b.build(g);
  const bar = new THREE.Group(); bar.position.copy(tr); bar.rotation.x = el; g.add(bar); const slide = new THREE.Group(); bar.add(slide);
  const c = new VB(); c.box(0.62, 0.42, 3.3, 0, -0.18, -0.35, ol); for (const s of [-1, 1]) c.cz(0.09, 2.8, s * 0.22, 0.1, -0.5, M.steel, 14); c.cz(0.1, 2.6, 0, -0.42, -0.55, M.steel, 14); c.build(bar); // cradle, recuperators
  const t = new VB(); t.cz(0.17, 1.6, 0, 0, 0.3, M.steel, 28, 0.2); t.rbox(0.44, 0.44, 0.5, 0, 0, 1.25, d, 0.04);       // breech ring and block
  t.cz(0.115, 4.3, 0, 0, -2.6, ol, 28, 0.15); t.cz(0.13, 0.08, 0, 0, -4.7, M.steel, 24);
  t.rbox(0.36, 0.3, 0.62, 0, 0, -5.1, d, 0.03); for (const z of [-4.95, -5.28]) for (const s of [-1, 1]) t.box(0.04, 0.26, 0.12, s * 0.2, 0, z, M.rub); t.ring(0.11, 0.078, 0, 0, -5.41, M.dark, false, 24); // muzzle brake with its ports
  t.cz(0.078, 0.5, 0, 0, -5.16, M.bore, 20, 0.078, true); t.build(slide);
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  const muz = new V3(0, 0, -5.42);
  return { g, bar, slide, tr, el, muzzleLocal: muz,
    muzzle(out) { g.updateMatrixWorld(true); return slide.localToWorld(out.copy(muz)); }, dirW(out) { g.updateMatrixWorld(true); return out.set(0, 0, -1).transformDirection(slide.matrixWorld); } };
}

/* ======================= rocket artillery: a 6×6 truck with two pods of six ======================= */
export function mlrsTruck(el, az) {
  const M = rmats(), b = new VB(), g = new THREE.Group(), ol = M.od, d = M.odD;
  b.box(2.5, 0.5, 7.2, 0, 1.0, 0, d); b.rbox(2.5, 1.7, 2.2, 0, 1.95, -2.75, ol, 0.08); b.box(2.3, 0.6, 0.05, 0, 2.3, -3.86, M.glass); for (const s of [-1, 1]) b.box(0.05, 0.55, 1.0, s * 1.26, 2.3, -2.9, M.glass);
  b.box(2.6, 0.3, 0.3, 0, 0.9, -3.75, d); for (const s of [-1, 1]) b.cz(0.1, 0.05, s * 0.9, 1.25, -3.86, M.white, 12);
  for (const z of [-2.6, 0.6, 2.2]) for (const s of [-1, 1]) { b.cx(0.55, 0.42, s * 1.12, 0.55, z, M.tire, 22); b.cx(0.3, 0.44, s * 1.12, 0.55, z, M.steel, 12); }
  b.box(2.5, 0.25, 4.6, 0, 1.38, 1.1, ol); b.cy(0.8, 0.3, 0, 1.65, 1.3, d, 20);
  b.build(g);
  const tur = new THREE.Group(); tur.position.set(0, 1.8, 1.3); tur.rotation.y = az; g.add(tur); const ele = new THREE.Group(); ele.position.set(0, 0.2, 1.6); ele.rotation.x = el; tur.add(ele);
  const p = new VB(), muzzles = [];
  p.box(0.5, 0.9, 1.2, 0, 0, -0.2, d);
  for (const sx of [-0.62, 0.62]) { p.box(1.0, 0.95, 4.1, sx, 0.25, -2.0, ol); p.box(1.02, 0.97, 0.06, sx, 0.25, -4.06, d); p.box(1.02, 0.97, 0.06, sx, 0.25, 0.06, d);
    for (let r = 0; r < 2; r++) for (let cI = 0; cI < 3; cI++) { const x = sx + (cI - 1) * 0.3, y = 0.25 + (r - 0.5) * 0.42; p.ring(0.125, 0.1, x, y, -4.1, M.dark, false, 16); p.disc(0.1, x, y, -4.085, M.bore, false, 16); muzzles.push(new V3(x, y, -4.1)); } }
  p.build(ele);
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return { g, ele, tur, muzzlesLocal: muzzles, muzzle(i, out) { g.updateMatrixWorld(true); return ele.localToWorld(out.copy(muzzles[i % muzzles.length])); }, dirW(out) { g.updateMatrixWorld(true); return out.set(0, 0, -1).transformDirection(ele.matrixWorld); } };
}

/* ======================= cruise missile launcher: four canisters on a truck ======================= */
export function cruiseTEL(el) {
  const M = rmats(), b = new VB(), g = new THREE.Group(), ol = M.od, d = M.odD;
  b.box(2.6, 0.5, 9.5, 0, 1.0, 0, d); b.rbox(2.6, 1.8, 2.3, 0, 2.0, -3.7, ol, 0.08); b.box(2.4, 0.6, 0.05, 0, 2.4, -4.86, M.glass);
  for (const z of [-3.5, -1.8, 1.8, 3.5]) for (const s of [-1, 1]) { b.cx(0.6, 0.45, s * 1.15, 0.6, z, M.tire, 22); b.cx(0.32, 0.47, s * 1.15, 0.6, z, M.steel, 12); }
  b.box(2.2, 0.3, 1.2, 0, 1.4, 3.9, ol); for (const s of [-1, 1]) b.rod([s * 1.0, 1.4, 4.4], [s * 1.6, 0.05, 5.1], 0.07, ol, 8);
  b.build(g);
  const ele = new THREE.Group(); ele.position.set(0, 1.9, 3.8); ele.rotation.x = el; g.add(ele); const p = new VB(), muzzles = [];
  for (const [x, y] of [[-0.55, 0.35], [0.55, 0.35], [-0.55, 1.0], [0.55, 1.0]]) { p.box(0.62, 0.62, 6.6, x, y, -3.0, ol); p.ring(0.3, 0.24, x, y, -6.31, M.dark, false, 4); p.disc(0.24, x, y, -6.305, M.bore, false, 16); muzzles.push(new V3(x, y, -6.3)); }
  p.box(1.5, 0.12, 6.4, 0, 0.0, -3.0, d); p.build(ele);
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return { g, ele, muzzle(i, out) { g.updateMatrixWorld(true); return ele.localToWorld(out.copy(muzzles[i % muzzles.length])); }, dirW(out) { g.updateMatrixWorld(true); return out.set(0, 0, -1).transformDirection(ele.matrixWorld); } };
}

/* ======================= strike jet =======================
   A two-seat strike fighter, nose at −z: lofted fuselage, bubble canopy, side intakes, swept wings with pylons, twin canted fins,
   two engines with their nozzles. `store` is where the weapon hangs (under the centreline). */
function lathe(pts, seg = 20) { const g = new THREE.LatheGeometry(pts.map(([r, z]) => new THREE.Vector2(r, z)), seg); g.rotateX(HP); return g; } // revolved round z: the profile's second number is the z it ends up at
function plan(pts, t) { const s = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, z))), g = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: true, bevelThickness: t * 0.4, bevelSize: t * 0.6, bevelSegments: 1 }); g.rotateX(HP); g.translate(0, t / 2, 0); return g; }
export function strikeJet(scale = 1) {
  const M = rmats(), b = new VB(), g = new THREE.Group(), J = M.jet, D = M.jetD;
  b.add(lathe([[0, -9.6], [0.18, -9.2], [0.42, -8.4], [0.7, -7.2], [0.92, -5.6], [1.02, -3.8], [1.05, -1], [1.05, 3.6], [0.98, 5.4], [0.82, 6.6], [0, 6.62]], 24), J);
  b.add(new THREE.SphereGeometry(0.62, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), M.canopy, 0, 0.72, -5.2, 0, 0, 0, 0.95, 0.72, 2.9);
  b.add(lathe([[0, -9.62], [0.08, -9.62], [0.08, -10.3], [0, -10.5]], 8), D);                                                                 // pitot probe
  for (const s of [-1, 1]) {
    b.rbox(0.9, 1.05, 6.2, s * 1.22, -0.18, -0.6, J, 0.2); b.box(0.82, 0.98, 0.06, s * 1.22, -0.18, -3.7, M.rub);              // intake trunks
    b.add(plan([[0, -2.6], [5.8 * s, 1.6], [5.8 * s, 3.0], [0, 3.4]], 0.16), J, s * 1.5, -0.05, 0);                       // wing
    b.add(plan([[0, 4.4], [2.6 * s, 6.3], [2.6 * s, 7.1], [0, 6.8]], 0.12), J, s * 1.0, -0.15, 0);                        // tailplane
    b.add(plan([[0, 3.6], [2.6, 5.6], [2.6, 6.6], [0, 6.6]], 0.11), D, s * 0.95, 0.75, 0, 0, 0, HP - s * 0.22);                // canted fin
    b.add(lathe([[0.62, 5.8], [0.6, 7.0], [0.52, 7.35]], 20), M.nozzle, s * 0.66, -0.05, 0); b.disc(0.46, s * 0.66, -0.05, 7.2, M.hot, true, 18);   // nozzle
    for (const x of [3.0, 4.6]) { b.box(0.08, 0.4, 1.4, s * x, -0.32, 0.9, D); b.add(lathe([[0, -1.6], [0.18, -1.1], [0.2, 0.9], [0.12, 1.3], [0, 1.3]], 10), D, s * x, -0.7, 0.9); }   // pylons with their bombs
    b.add(lathe([[0, -1.3], [0.07, -1.0], [0.07, 1.2], [0, 1.2]], 8), M.white, s * 7.4, 0.0, 2.3); }                               // wingtip missiles
  b.box(0.12, 0.35, 2.4, 0, -1.05, -0.6, D);                                                                                     // centre pylon
  b.build(g); g.scale.setScalar(scale);
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } });
  return { g, store: new V3(0, -1.55, -0.6).multiplyScalar(scale), nozzles: [new V3(-0.66, -0.05, 7.3).multiplyScalar(scale), new V3(0.66, -0.05, 7.3).multiplyScalar(scale)] };
}

/* ======================= the shooter's pose for each first-person weapon =======================
   Points in the weapon's own space (as vm.js builds it): where the eye goes, where each hand grips, and how the body stands. */
export const HOLD = {
  sniper: { eye: [0, 0.118, 0.11], hR: [0.01, -0.075, 0.03], hL: [-0.02, -0.04, -0.42], rest: [0, -0.055, -0.6], stance: 'rest', twist: 0.38 },
  barrett: { eye: [0, 0.114, 0.1], hR: [0.01, -0.09, 0.04], hL: [-0.02, -0.06, -0.38], rest: [0, -0.07, -0.72], stance: 'rest', twist: 0.38 },
  rpg: { eye: [-0.085, 0.112, 0.03], hR: [0.0, -0.13, -0.41], hL: [0.0, -0.11, -0.12], stance: 'shoulder', twist: 0.28 },
  jav: { eye: [-0.2, 0.03, -0.02], hR: [-0.07, 0.0, -0.26], hL: [-0.33, 0.0, -0.26], stance: 'kneel', twist: 0.1 },
  tow1: { eye: [-0.085, 0.1, -0.02], hR: [0.15, 0.066, -0.2], hL: [-0.23, 0.066, -0.2], pedestal: [0.02, -0.33, -0.5], stance: 'tow', twist: 0 },
  tow2: { eye: [0.005, 0.1, -0.02], hR: [0.24, 0.066, -0.2], hL: [-0.1, 0.066, -0.2], pedestal: [0, -0.33, -0.5], stance: 'tow', twist: 0 },
  mg: { eye: [0.0, 0.13, 0.45], hR: [0.078, 0.0, 0.215], hL: [-0.078, 0.0, 0.215], pedestal: [0, -0.36, -0.26], stance: 'tow', twist: 0 },
  agl: { eye: [0.05, 0.15, 0.4], hR: [0.075, -0.01, 0.1], hL: [-0.075, -0.01, 0.1], pedestal: [0, -0.4, -0.26], stance: 'tow', twist: 0 },
};

/* ======================= rounds the game never draws, at their real size, for the camera that rides with them ======================= */
export function rounds() {
  const M = rmats(), cu = MSM(0xb87442, 0.26, 0.92), mk = (fn) => { const b = new VB(), g = new THREE.Group(); fn(b); b.build(g); g.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.frustumCulled = false; } }); return g; };
  return {
    bullet: mk((b) => { b.add(lathe([[0, -0.021], [0.0016, -0.0195], [0.0031, -0.0155], [0.0041, -0.008], [0.0043, -0.002], [0.0043, 0.012], [0.0036, 0.0168], [0, 0.0168]], 18), cu); b.cz(0.00435, 0.0016, 0, 0, 0.004, M.dark, 18); }),
    shell: mk((b) => { b.add(lathe([[0, -0.43], [0.022, -0.4], [0.052, -0.3], [0.071, -0.16], [0.0775, -0.05], [0.0775, 0.3], [0.07, 0.4], [0, 0.4]], 22), M.od); b.cz(0.0795, 0.04, 0, 0, 0.27, cu, 22);
      b.add(lathe([[0, -0.5], [0.012, -0.49], [0.024, -0.44], [0.03, -0.42], [0, -0.42]], 14), M.yel); b.cz(0.0778, 0.03, 0, 0, -0.1, M.yel, 22); }),
    mbomb: mk((b) => { b.add(lathe([[0, -0.34], [0.03, -0.32], [0.05, -0.26], [0.061, -0.16], [0.06, 0.0], [0.042, 0.12], [0.022, 0.18], [0, 0.18]], 20), M.od); b.cz(0.02, 0.2, 0, 0, 0.28, M.steel, 12);
      for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283; b.box(0.003, 0.05, 0.1, Math.cos(a) * 0.035, Math.sin(a) * 0.035, 0.34, M.steel, 0, 0, a + HP); } b.cz(0.0612, 0.02, 0, 0, -0.08, M.yel, 20); b.add(lathe([[0, -0.4], [0.015, -0.37], [0.024, -0.33], [0, -0.33]], 12), M.alu); }),
    rocket: mk((b) => { b.add(lathe([[0, -1.45], [0.028, -1.32], [0.052, -1.12], [0.061, -0.95], [0.061, 1.4], [0.05, 1.45], [0, 1.45]], 18), M.od); b.cz(0.0615, 0.05, 0, 0, -0.9, M.yel, 18);
      for (let k = 0; k < 4; k++) { const a = k / 4 * 6.283 + 0.785; b.box(0.004, 0.16, 0.3, Math.cos(a) * 0.12, Math.sin(a) * 0.12, 1.25, M.steel, 0, 0, a + HP); } b.ring(0.05, 0.03, 0, 0, 1.452, M.dark, true, 16); }),
    g40: mk((b) => { b.add(lathe([[0, -0.05], [0.008, -0.048], [0.015, -0.041], [0.0195, -0.03], [0.02, -0.022], [0, -0.022]], 16), M.yel); b.cz(0.02, 0.034, 0, 0, -0.005, M.od, 16); b.cz(0.0205, 0.004, 0, 0, 0.008, cu, 16); b.cz(0.019, 0.005, 0, 0, 0.0135, M.dark, 16); }),
    rpg: mk((b) => { b.add(lathe([[0, -0.52], [0.006, -0.5], [0.03, -0.36], [0.0425, -0.24], [0.0425, -0.16], [0.02, -0.1], [0.02, 0.0], [0, 0.0]], 18), M.od); b.cz(0.0215, 0.36, 0, 0, 0.18, M.dark, 14);
      for (let k = 0; k < 6; k++) { const a = k / 6 * 6.283; b.box(0.002, 0.05, 0.07, Math.cos(a) * 0.04, Math.sin(a) * 0.04, 0.32, M.steel, 0, 0, a + HP); } b.cz(0.0428, 0.02, 0, 0, -0.2, M.steel, 18); }),
  };
}
