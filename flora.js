// flora.js — trees and shrubs: a skeleton of trunk, limbs and branches, crowns built lobe by lobe out of leaf cards,
// three levels of detail for every species, and the materials that light them
import { THREE, V3, Q, tex, treeMat } from './engine.js';

const TAU = Math.PI * 2;
// each species has its own dice: the same tree grows on every visit, and the map's dice are left alone
function dice(seed) { let s = seed >>> 0; const f = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; f.r = (a, b) => a + (b - a) * f(); return f; }
const cl = (x, a, b) => (x < a ? a : x > b ? b : x);

/* A tree is 1 tall; every other measure is a fraction of its height.
   trunk: height of the clear bole (also used by the game: where the crown begins) · wf: usual width scale the maps plant it with
   W: radius of the crown · top: where the trunk ends inside the crown · r0: radius of the trunk at breast height
   row: leaf tiles of the atlas · card: size of a leaf card at the three levels of detail · dens: how full the crown is
   ex, ey: how a limb travels from trunk to lobe (out first, or up first) · rise: how steeply limbs climb · droop: leaves hang */
export const SPECIES = {
  broad: { shape: 'round', trunk: 0.3, wf: 0.92, W: 0.43, top: 0.7, r0: 0.022, lean: 0.03, row: 0, card: [0.13, 0.2, 0.3], dens: 1, ex: 0.72, ey: 0.3, rise: 0.75, tint: [0.82, 0.96, 0.72], bark: [0.36, 0.32, 0.27] },
  forest: { shape: 'round', trunk: 0.46, wf: 0.92, W: 0.29, top: 0.82, r0: 0.018, lean: 0.03, row: 0, card: [0.12, 0.18, 0.27], dens: 1, ex: 0.6, ey: 0.4, rise: 1.2, tint: [0.72, 0.9, 0.66], bark: [0.38, 0.36, 0.33] },
  olive: { shape: 'low', trunk: 0.24, wf: 0.92, W: 0.46, top: 0.5, r0: 0.032, lean: 0.07, row: 1, card: [0.12, 0.19, 0.29], dens: 0.85, ex: 0.7, ey: 0.35, rise: 0.6, tint: [0.8, 0.86, 0.78], bark: [0.42, 0.39, 0.35], gnarl: 1 },
  acacia: { shape: 'umbrella', trunk: 0.5, wf: 1.12, W: 0.6, top: 0.56, r0: 0.02, lean: 0.06, row: 2, card: [0.12, 0.19, 0.3], dens: 0.9, ex: 0.4, ey: 0.85, rise: 0.5, tint: [0.92, 0.94, 0.6], bark: [0.36, 0.3, 0.25] },
  poplar: { shape: 'column', trunk: 0.1, wf: 0.52, W: 0.125, top: 0.9, r0: 0.016, lean: 0.015, row: 2, card: [0.085, 0.13, 0.2], dens: 1, ex: 0.25, ey: 0.5, rise: 3, tint: [0.76, 0.94, 0.66], bark: [0.48, 0.46, 0.4] },
  euca: { shape: 'open', trunk: 0.42, wf: 0.92, W: 0.4, top: 0.78, r0: 0.02, lean: 0.05, row: 1, card: [0.12, 0.18, 0.27], dens: 0.75, ex: 0.5, ey: 0.6, rise: 1.3, droop: 1, tint: [0.74, 0.86, 0.74], bark: [0.86, 0.82, 0.74] },
  birch: { shape: 'open', trunk: 0.3, wf: 1, W: 0.24, top: 0.86, r0: 0.012, lean: 0.03, row: 2, card: [0.085, 0.13, 0.2], dens: 0.8, ex: 0.45, ey: 0.6, rise: 1.6, droop: 1, tint: [0.86, 1.0, 0.62], bark: [1.25, 1.22, 1.14], patch: 1 },
  cypress: { shape: 'column', trunk: 0.06, wf: 1, W: 0.075, top: 0.92, r0: 0.012, lean: 0.01, row: 3, card: [0.06, 0.09, 0.14], dens: 1.2, ex: 0.25, ey: 0.5, rise: 4, tint: [0.84, 0.96, 0.8], bark: [0.36, 0.3, 0.26] },
  pine: { shape: 'umbrella', trunk: 0.6, wf: 1, W: 0.36, top: 0.72, r0: 0.02, lean: 0.08, row: 3, card: [0.11, 0.17, 0.26], dens: 1, ex: 0.4, ey: 0.8, rise: 0.6, tint: [0.86, 1.0, 0.8], bark: [0.46, 0.31, 0.24] },
  fir: { shape: 'cone', trunk: 0.1, wf: 1, W: 0.2, top: 1, r0: 0.014, lean: 0.01, row: 3, card: [0, 0, 0.2], dens: 1, tint: [0.78, 0.92, 0.84], bark: [0.34, 0.28, 0.24] },
  dead: { shape: 'open', trunk: 0.36, wf: 0.92, W: 0.34, top: 0.74, r0: 0.022, lean: 0.07, row: 3, card: [0.1, 0.16, 0.26], dens: 1, bare: 1, ex: 0.55, ey: 0.5, rise: 1.1, tint: [0.9, 0.86, 0.8], bark: [0.33, 0.3, 0.27] },
  oak: { shape: 'round', trunk: 0.26, wf: 1.1, W: 0.52, top: 0.66, r0: 0.03, lean: 0.03, row: 0, card: [0.14, 0.21, 0.32], dens: 1.1, ex: 0.8, ey: 0.28, rise: 0.6, tint: [0.72, 0.88, 0.6], bark: [0.3, 0.27, 0.23], gnarl: 1 }, // broad and heavy, the lowest limbs almost level
  willow: { shape: 'round', trunk: 0.28, wf: 1.1, W: 0.5, top: 0.62, r0: 0.026, lean: 0.06, row: 2, card: [0.1, 0.16, 0.25], dens: 0.95, ex: 0.6, ey: 0.45, rise: 0.9, droop: 1, tint: [0.86, 1.02, 0.6], bark: [0.4, 0.37, 0.31] }, // by the water, its leaves hanging
  larch: { shape: 'cone', trunk: 0.14, wf: 1, W: 0.19, top: 1, r0: 0.013, lean: 0.01, row: 3, card: [0, 0, 0.2], dens: 0.85, tint: [1.22, 1.18, 0.56], bark: [0.4, 0.3, 0.24] }, // the pale, yellowing conifer among the dark firs
  baobab: { shape: 'low', trunk: 0.5, wf: 1.1, W: 0.46, top: 0.62, r0: 0.085, lean: 0.02, row: 2, card: [0.1, 0.16, 0.26], dens: 0.5, ex: 0.75, ey: 0.3, rise: 0.5, tint: [0.9, 0.95, 0.6], bark: [0.52, 0.46, 0.42], gnarl: 1 }, // a barrel of a trunk under a thin crown
  // shrubs are measured in metres: a bush about 2.4 wide and 1.6 high, a stretch of field hedge 9 long
  bush: { shape: 'bush', trunk: 0, wf: 1, W: 1.2, row: 0, card: [0, 0.95, 1.4], dens: 0.62, tint: [0.86, 0.94, 0.72], bark: [0.42, 0.36, 0.3], shrub: 1 },
  hedge: { shape: 'hedge', trunk: 0, wf: 1, W: 1.1, row: 2, card: [0, 1.0, 1.5], dens: 0.62, tint: [0.8, 0.9, 0.68], bark: [0.42, 0.36, 0.3], shrub: 1 },
};

/* ---------- geometry ---------- */
class Geo {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.k = []; this.i = []; }
  v(x, y, z, nx, ny, nz, u, v, r, g, b, kind) { const i = this.p.length / 3; this.p.push(x, y, z); this.n.push(nx, ny, nz); this.u.push(u, v); this.c.push(r, g, b); this.k.push(kind); return i; }
  add(o) { const b = this.p.length / 3; for (const a of ['p', 'n', 'u', 'c', 'k']) for (const x of o[a]) this[a].push(x); for (const x of o.i) this.i.push(x + b); return this; }
  build(sxz, kind) {
    const g = new THREE.BufferGeometry(), P = new Float32Array(this.p.length ? this.p : [0, 0, 0, 0, 0, 0, 0, 0, 0]);
    for (let i = 0; i < P.length; i += 3) { P[i] *= sxz; P[i + 2] *= sxz; }
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n.length ? this.n : [0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u.length ? this.u : [0, 0, 0, 0, 0, 0], 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c.length ? this.c : [1, 1, 1, 1, 1, 1, 1, 1, 1], 3));
    if (kind) g.setAttribute('aKind', new THREE.Float32BufferAttribute(this.k.length ? this.k : [0, 0, 0], 1));
    const n = P.length / 3; g.setIndex(this.i.length ? (n > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1)) : [0, 1, 2]);
    g.computeBoundingSphere(); g.computeBoundingBox(); return g;
  }
}
const _T = new V3(), _N = new V3(), _B = new V3();
// a tube along a line of points: bark wraps around it, the texture runs along it
function tube(G, pts, rad, sides, col, o = {}) {
  const n = pts.length, rings = []; let vAcc = o.v0 || 0, first = true;
  for (let j = 0; j < n; j++) {
    const a = pts[Math.max(0, j - 1)], b = pts[Math.min(n - 1, j + 1)], P = pts[j];
    _T.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    if (first) { _N.set(1, 0, 0); if (Math.abs(_T.x) > 0.9) _N.set(0, 0, 1); first = false; }
    _N.addScaledVector(_T, -_N.dot(_T)).normalize(); _B.crossVectors(_T, _N);
    if (j > 0) vAcc += Math.hypot(P[0] - pts[j - 1][0], P[1] - pts[j - 1][1], P[2] - pts[j - 1][2]) * (o.vs || 3.5);
    const ring = [], sh = o.shade ? o.shade(P, j / (n - 1)) : 1;
    for (let i = 0; i <= sides; i++) {
      const an = i / sides * TAU, ca = Math.cos(an), sa = Math.sin(an); let r = rad[j];
      if (o.flare && j === 0) r *= 1 + 0.24 * Math.sin(an * 3 + o.flare) + 0.12 * Math.sin(an * 5 + o.flare * 2.3);
      if (o.gnarl && j > 0 && j < n - 1) r *= 1 + 0.2 * Math.sin(an * 2 + j * 1.9 + o.gnarl);
      const nx = _N.x * ca + _B.x * sa, ny = _N.y * ca + _B.y * sa, nz = _N.z * ca + _B.z * sa, k = sh * (o.patch ? o.patch(j, i) : 1);
      ring.push(G.v(P[0] + nx * r, P[1] + ny * r, P[2] + nz * r, nx, ny, nz, i / sides * (o.ur || 1), vAcc, col[0] * k, col[1] * k, col[2] * k, 0));
    }
    rings.push(ring);
  }
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < sides; i++) { const a = rings[j][i], b = rings[j][i + 1], c = rings[j + 1][i + 1], d = rings[j + 1][i]; G.i.push(a, b, c, a, c, d); }
}
const bez = (A, C, B, n) => { const out = []; for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t; out.push([u * u * A[0] + 2 * u * t * C[0] + t * t * B[0], u * u * A[1] + 2 * u * t * C[1] + t * t * B[1], u * u * A[2] + 2 * u * t * C[2] + t * t * B[2]]); } return out; };
const at = (pts, t) => { const f = cl(t, 0, 1) * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(f)), k = f - i, a = pts[i], b = pts[i + 1]; return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; };
const _f = new V3(), _r = new V3(), _u = new V3(), _h = new V3(), _nb = new V3(), _q = new THREE.Quaternion();
// one leaf card: a square of the atlas, its foot at the twig and its tip along `tip`; lit by `nrm`, the direction out of the crown, not by its own face
function card(G, R, c, face, tip, nrm, s, tx, ty, col, bend) {
  _f.set(face[0], face[1], face[2]).normalize(); _h.set(tip[0], tip[1], tip[2]);
  _r.crossVectors(_h, _f); if (_r.lengthSq() < 1e-4) _r.crossVectors(_h.set(0.3, 0.2, 1), _f); _r.normalize(); _u.crossVectors(_f, _r).normalize();
  const roll = R.r(-0.45, 0.45); _q.setFromAxisAngle(_f, roll); _r.applyQuaternion(_q); _u.applyQuaternion(_q);
  const h = s / 2, flip = R() < 0.5 ? 1 : 0, u0 = (tx + 0.02) / 4, u1 = (tx + 0.98) / 4, vt = (ty + 0.02) / 4, vb = (ty + 0.98) / 4, cols = bend ? [-1, 0, 1] : [-1, 1], idx = [], rid = 1 + ((G.cards = (G.cards || 0) + 1) * 0.61803398875 % 1) * 0.999;
  for (const row of [-1, 1]) for (const cx of cols) {
    const lift = cx === 0 ? s * bend : 0, x = c[0] + _r.x * cx * h + _u.x * row * h + _f.x * lift, y = c[1] + _r.y * cx * h + _u.y * row * h + _f.y * lift, z = c[2] + _r.z * cx * h + _u.z * row * h + _f.z * lift;
    _nb.set(nrm[0] + (_r.x * cx + _u.x * row) * 0.3, nrm[1] + (_r.y * cx + _u.y * row) * 0.3, nrm[2] + (_r.z * cx + _u.z * row) * 0.3).normalize();
    const uu = (cx + 1) / 2, k = row < 0 ? 0.9 : 1.06;
    idx.push(G.v(x, y, z, _nb.x, _nb.y, _nb.z, u0 + (u1 - u0) * (flip ? 1 - uu : uu), row < 0 ? vb : vt, col[0] * k, col[1] * k, col[2] * k, rid));
  }
  const w = cols.length; for (let i = 0; i < w - 1; i++) G.i.push(idx[i], idx[i + 1], idx[w + i + 1], idx[i], idx[w + i + 1], idx[w + i]);
}

/* ---------- crowns: where the masses of foliage sit ---------- */
const LOBES = {
  round(R, S) { // a spreading crown: a cap, a ring of big lobes around it, a ring of smaller ones underneath
    const L = [], W = S.W, y0 = S.trunk + 0.05, H = 1 - y0;
    L.push({ c: [R.r(-0.03, 0.03), 1 - W * 0.4, R.r(-0.03, 0.03)], r: [W * 0.52, W * 0.4, W * 0.52] });
    let a0 = R.r(0, TAU); for (let i = 0; i < 5; i++) { const a = a0 + i / 5 * TAU + R.r(-0.25, 0.25), d = W * R.r(0.5, 0.62); L.push({ c: [Math.cos(a) * d, y0 + H * R.r(0.42, 0.6), Math.sin(a) * d], r: [W * R.r(0.42, 0.52), W * R.r(0.36, 0.44), W * R.r(0.42, 0.52)] }); }
    a0 = R.r(0, TAU); for (let i = 0; i < 4; i++) { const a = a0 + i / 4 * TAU + R.r(-0.3, 0.3), d = W * R.r(0.6, 0.78); L.push({ c: [Math.cos(a) * d, y0 + H * R.r(0.13, 0.27), Math.sin(a) * d], r: [W * R.r(0.3, 0.4), W * R.r(0.24, 0.32), W * R.r(0.3, 0.4)] }); }
    return L; },
  low(R, S) { // wide and low, an olive: big lobes side by side, a small cap
    const L = [], W = S.W, y0 = S.trunk + 0.04, H = 1 - y0;
    L.push({ c: [R.r(-0.06, 0.06), 1 - W * 0.3, R.r(-0.06, 0.06)], r: [W * 0.5, W * 0.3, W * 0.5] });
    const a0 = R.r(0, TAU); for (let i = 0; i < 6; i++) { const a = a0 + i / 6 * TAU + R.r(-0.3, 0.3), d = W * R.r(0.48, 0.66); L.push({ c: [Math.cos(a) * d, y0 + H * R.r(0.3, 0.62), Math.sin(a) * d], r: [W * R.r(0.38, 0.5), W * R.r(0.3, 0.4), W * R.r(0.38, 0.5)] }); }
    return L; },
  umbrella(R, S) { // flat-topped: thin wide lobes laid side by side on top of rising limbs
    const L = [], W = S.W;
    L.push({ c: [R.r(-0.04, 0.04), 0.93, R.r(-0.04, 0.04)], r: [W * 0.5, 0.075, W * 0.5] });
    const a0 = R.r(0, TAU); for (let i = 0; i < 6; i++) { const a = a0 + i / 6 * TAU + R.r(-0.28, 0.28), d = W * R.r(0.5, 0.68); L.push({ c: [Math.cos(a) * d, R.r(0.84, 0.9), Math.sin(a) * d], r: [W * R.r(0.36, 0.46), R.r(0.055, 0.075), W * R.r(0.36, 0.46)] }); }
    return L; },
  column(R, S) { // a poplar, a cypress: lobes stacked up the trunk, thicker in the lower middle
    const L = [], W = S.W, y0 = S.trunk, n = 9, hh = (1 - y0) / n;
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, w = W * (0.46 + 0.66 * Math.sin(Math.PI * cl(t * 0.84 + 0.1, 0, 1))) * R.r(0.92, 1.1) * (i === n - 1 ? 0.55 : 1), a = i * 2.4, o = W * 0.16; L.push({ c: [Math.cos(a) * o, y0 + (1 - y0) * t, Math.sin(a) * o], r: [w, hh * 1.25, w] }); }
    return L; },
  open(R, S) { // an airy crown: separate lobes at every height, the sky between them
    const L = [], W = S.W, y0 = S.trunk + 0.05, H = 1 - y0, n = 7, a0 = R.r(0, TAU);
    L.push({ c: [R.r(-0.04, 0.04), 1 - W * 0.4, R.r(-0.04, 0.04)], r: [W * 0.5, W * 0.4, W * 0.5] });
    for (let i = 0; i < n; i++) { const a = a0 + i * 2.4 + R.r(-0.3, 0.3), t = (i + 0.5) / n, d = W * R.r(0.42, 0.72) * (1 - t * 0.3), k = R.r(0.34, 0.56) * (1 - t * 0.15); L.push({ c: [Math.cos(a) * d, y0 + H * (0.08 + t * 0.74), Math.sin(a) * d], r: [W * k, W * k * R.r(0.85, 1.25), W * k] }); }
    return L; },
  cone(R, S) { // a fir on the far hillside: clumps of needles stacked into a cone
    const L = [], y0 = S.trunk, n = 6, hh = (1 - y0) / n; for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, w = S.W * (1.04 - t) * R.r(0.92, 1.08) + 0.012; L.push({ c: [R.r(-0.01, 0.01), y0 + (1 - y0) * t, R.r(-0.01, 0.01)], r: [w, hh * 1.2, w] }); } return L; },
  bush(R) { const L = [{ c: [0, 0.75, 0], r: [1.0, 0.85, 1.0] }]; const a0 = R.r(0, TAU); for (let i = 0; i < 3; i++) { const a = a0 + i / 3 * TAU + R.r(-0.4, 0.4), d = R.r(0.5, 0.75); L.push({ c: [Math.cos(a) * d, R.r(0.45, 0.6), Math.sin(a) * d], r: [R.r(0.55, 0.7), R.r(0.5, 0.62), R.r(0.55, 0.7)] }); } return L; },
  hedge(R) { const L = []; for (let i = 0; i < 6; i++) L.push({ c: [-3.75 + i * 1.5 + R.r(-0.2, 0.2), R.r(0.95, 1.2), R.r(-0.15, 0.15)], r: [R.r(1.0, 1.25), R.r(0.95, 1.15), R.r(0.85, 1.05)] }); return L; },
};

// leaf cards over the lobes: most on the outside and on top, a few dark ones inside to stop the eye going through
function foliage(G, R, S, lobes, lv, far) {
  let yb = 9, yt = -9, wr = 0.001; for (const L of lobes) { yb = Math.min(yb, L.c[1] - L.r[1]); yt = Math.max(yt, L.c[1] + L.r[1]); wr = Math.max(wr, Math.hypot(L.c[0], L.c[2]) + Math.max(L.r[0], L.r[2])); }
  const cy = (yb + yt) / 2, size = S.card[lv] * (lv === 0 && Q.ultra ? 0.8 : 1), cover = [1.75, 1.5, 1.2][lv] * (S.dens || 1) * (lv === 2 ? far : 1), fill = [0.6, 0.68, 0.74][lv];
  for (const L of lobes) { // enough cards to cover the skin of the lobe more than once: a crown is something you cannot see through
    const a = L.r[0], b = L.r[1], c = L.r[2], area = 4 * Math.PI * Math.pow((Math.pow(a * b, 1.6) + Math.pow(a * c, 1.6) + Math.pow(b * c, 1.6)) / 3, 1 / 1.6);
    const n = S.bare ? (lv === 0 ? 4 : 0) : Math.max(2, Math.round(cover * area / (size * size * fill)));
    for (let k = 0; k < n; k++) {
      let dx = 0, dy = 1, dz = 0; for (let t = 0; t < 8; t++) { const u = R.r(-1, 1), a = R.r(0, TAU), q = Math.sqrt(1 - u * u); dx = q * Math.cos(a); dy = u; dz = q * Math.sin(a); if (dy > -0.2 || R() < 0.3) break; }
      const inner = !S.bare && lv < 2 && k >= n * 0.88, rad = inner ? R.r(0.3, 0.62) : R.r(0.84, 1.04), px = L.c[0] + dx * L.r[0] * rad, py = L.c[1] + dy * L.r[1] * rad, pz = L.c[2] + dz * L.r[2] * rad;
      if (S.shrub && py < 0.25) continue;
      if (!inner) { let hid = false; for (const M of lobes) if (M !== L) { const ex = (px - M.c[0]) / M.r[0], ey = (py - M.c[1]) / M.r[1], ez = (pz - M.c[2]) / M.r[2]; if (ex * ex + ey * ey + ez * ez < 0.55) { hid = true; break; } } if (hid && R() < 0.85) continue; }
      const tl = 0.75, face = [dx + R.r(-tl, tl), dy + R.r(-tl, tl) + 0.15, dz + R.r(-tl, tl)], tip = S.droop ? [dx * 0.5, -1, dz * 0.5] : S.shape === 'cone' ? [dx, -0.5, dz] : S.shape === 'column' ? [dx * 0.25, 1, dz * 0.25] : [dx * 0.7 + R.r(-0.3, 0.3), 0.75, dz * 0.7 + R.r(-0.3, 0.3)];
      const ox = px, oy = py - cy, oz = pz, ol = Math.hypot(ox, oy, oz) || 1, nrm = [0.7 * dx + 0.3 * ox / ol, 0.7 * dy + 0.3 * oy / ol + 0.28, 0.7 * dz + 0.3 * oz / ol];
      const hgt = cl((py - yb) / Math.max(0.001, yt - yb), 0, 1), out = cl(Math.hypot(px, pz) / wr, 0, 1);
      let ao = 0.5 + 0.5 * cl(0.42 * hgt + 0.42 * out + 0.26 * dy + 0.08, 0, 1); if (inner) ao *= 0.62;
      const b = ao * R.r(0.84, 1.14), warm = R() < 0.16 ? R.r(0.02, 0.08) : R() < 0.15 ? -0.05 : 0, col = [S.tint[0] * (b + warm), S.tint[1] * b, S.tint[2] * (b - warm * 0.6)];
      const clump = lv > 0 || inner || R() < 0.22, tx = S.bare ? 3 : S.row === 3 ? 1 : clump ? (R() < 0.5 ? 2 : 3) : (R() < 0.5 ? 0 : 1);
      card(G, R, [px, py, pz], face, tip, nrm, size * R.r(0.82, 1.28) * (inner ? 1.2 : 1), tx, S.row, col, 0);
    }
  }
}

// a conifer close by: whorls of boughs, each a steep roof of two fans of needles with a curtain of twigs hanging under the ridge; longer and more drooping lower down
function conifer(GW, GL, R, S, lv) {
  const sides = [8, 5][lv], seg = [6, 3][lv], pts = [], rad = []; let ox = 0, oz = 0;
  for (let j = 0; j <= seg; j++) { const t = j / seg; ox += R.r(-1, 1) * S.lean * 0.4; oz += R.r(-1, 1) * S.lean * 0.4; pts.push([j ? ox : 0, t, j ? oz : 0]); rad.push(S.r0 * (j === 0 ? 1.5 : 1.06 - t) + 0.0012); }
  tube(GW, pts, rad, sides, S.bark, { ur: 2, flare: 1.3 });
  const levels = [18, 11][lv], per = [7, 6][lv], T = S.tint;
  const bough = (y, a, L, droop, w, shade, curtain) => {
    const ca = Math.cos(a), sa = Math.sin(a), cd = Math.cos(droop), sd = Math.sin(droop), ax = at(pts, y), b = [ax[0] + ca * 0.01, y, ax[2] + sa * 0.01], t = [ax[0] + ca * L * cd, y - L * sd + L * 0.1, ax[2] + sa * L * cd];
    const sx = -sa, sz = ca, eave = w * 0.8, idx = [], fl = R() < 0.5 ? 1 : 0, rid = 1 + ((GL.cards = (GL.cards || 0) + 1) * 0.61803398875 % 1) * 0.999;
    for (const [P, kk, vv, ww] of [[b, 0.46 * shade, 0.98, 1], [t, shade, 0.02, 0.8]]) for (const cx of [-1, 0, 1]) {
      const nx = ca * 0.45 + sx * cx * 0.55, ny = 0.8, nz = sa * 0.45 + sz * cx * 0.55, nl = Math.hypot(nx, ny, nz), k = kk * R.r(0.9, 1.1) * (cx ? 0.9 : 1.05), uu = (cx + 1) / 2;
      idx.push(GL.v(P[0] + sx * cx * w * ww, P[1] - (cx ? eave * ww : 0), P[2] + sz * cx * w * ww, nx / nl, ny / nl, nz / nl, ((fl ? 1 - uu : uu) * 0.96 + 0.02) / 4, (3 + vv) / 4, T[0] * k, T[1] * k, T[2] * k, rid)); }
    for (let i = 0; i < 2; i++) GL.i.push(idx[i], idx[i + 1], idx[3 + i + 1], idx[i], idx[3 + i + 1], idx[3 + i]);
    if (curtain) { const hb = w * 1.25, ht = w * 0.55, nl = Math.hypot(ca * 0.7, 0.55, sa * 0.7), c = [];
      for (const [P, kk, vv, hh] of [[b, 0.42 * shade, 0.98, hb], [t, 0.9 * shade, 0.02, ht]]) for (const lo of [0, 1]) { const k = kk * (lo ? 0.72 : 1); c.push(GL.v(P[0], P[1] - lo * hh, P[2], ca * 0.7 / nl, 0.55 / nl, sa * 0.7 / nl, (lo ? 0.03 : 0.5) / 4, (3 + vv) / 4, T[0] * k, T[1] * k, T[2] * k, rid)); }
      GL.i.push(c[0], c[1], c[3], c[0], c[3], c[2]); }
    return [b, t];
  };
  for (let i = 0; i < levels; i++) {
    const t = i / (levels - 1), y = S.trunk + (0.975 - S.trunk) * t, len = S.W * (0.2 + 0.8 * Math.pow(1 - t, 0.82)), a0 = R.r(0, TAU), droop = 0.36 - 0.42 * t, shade = 0.78 + 0.26 * t;
    for (let j = 0; j < per; j++) { const a = a0 + j / per * TAU + R.r(-0.22, 0.22), L = len * R.r(0.84, 1.1), bt = bough(y + R.r(-0.012, 0.012), a, L, droop, L * 0.4, shade, true);
      if (lv === 0 && t < 0.8) tube(GW, [bt[0], [(bt[0][0] + bt[1][0]) / 2, (bt[0][1] + bt[1][1]) / 2 - L * 0.03, (bt[0][2] + bt[1][2]) / 2], bt[1]], [0.0045 * (1.2 - t), 0.003 * (1.2 - t), 0.0008], 3, S.bark, { shade: () => 0.7 });
      if (lv === 0) bough(y + (0.965 - S.trunk) / levels * 0.5, a + Math.PI / per, L * 0.66, droop * 0.7, L * 0.3, shade * 0.82, false); }
  }
  for (let j = 0; j < 2; j++) { const a = j * Math.PI / 2 + R.r(0, 0.5); card(GL, R, [0, 0.972, 0], [Math.cos(a), 0, Math.sin(a)], [0, 1, 0], [Math.cos(a) * 0.4, 0.9, Math.sin(a) * 0.4], 0.07, 0, 3, [T[0] * 1.05, T[1] * 1.05, T[2] * 1.05], 0); }
}

// trunk, limbs, branches, and the leaf cards on them. lv 0: a tree to stand next to; 1: a tree across the field; 2: a tree on the far hillside
function grow(spk, lv, far) {
  const S = SPECIES[spk], R = dice(7919 * (spk.length * 131 + spk.charCodeAt(0) * 17 + spk.charCodeAt(spk.length - 1)) + 11), GW = new Geo(), GL = new Geo();
  if (S.shape === 'cone' && lv < 2) { conifer(GW, GL, R, S, lv); return { GW, GL }; }
  const lobes = LOBES[S.shape](R, S);
  if (S.shrub) { // no trunk: a few stems close by, then only leaves
    if (lv < 2) for (const L of lobes) for (let k = 0; k < 1; k++) { const b = [L.c[0] * 0.3 + R.r(-0.15, 0.15), 0, L.c[2] * 0.6 + R.r(-0.1, 0.1)], e = [L.c[0] + R.r(-0.4, 0.4), L.c[1] + L.r[1] * R.r(0.2, 0.7), L.c[2] + R.r(-0.3, 0.3)]; tube(GW, [b, e], [0.035, 0.008], 3, S.bark, { vs: 1.2 }); }
    foliage(GL, R, S, lobes, lv, far); return { GW, GL };
  }
  // trunk: a lean, a slow double bend, a flare at the foot
  const tn = [9, 4, 2][lv], sides = [10, 5, 4][lv], la = R.r(0, TAU), tp = [], tr = [];
  for (let j = 0; j <= tn; j++) { const t = j / tn, y = j === 0 ? -0.012 : t * S.top, bend = S.lean * (Math.sin(t * 3.4 + la) * 0.6 + t * 0.9) + (S.gnarl ? 0.03 * Math.sin(t * 9 + la * 2) : 0); tp.push([Math.cos(la) * bend, y, Math.sin(la * 1.7) * bend * 0.8]); tr.push(S.r0 * (j === 0 ? 1.7 : (1.06 - 0.62 * t) * (t < 0.12 ? 1.18 : 1))); }
  const patch = S.patch ? (j, i) => (((j * 7 + i * 13) % 5 === 0 || (j * 3 + i * 5) % 7 === 0) ? 0.3 : 1) : null; /* a birch: dark scars on the white */
  tube(GW, tp, tr, sides, S.bark, { ur: 2, flare: lv < 2 ? 1 + la : 0, gnarl: S.gnarl ? la + 1 : 0, patch, shade: (P, t) => 0.86 + 0.14 * t });
  const trunkAt = (y) => at(tp, y / S.top), radAt = (y) => S.r0 * (1.06 - 0.62 * cl(y / S.top, 0, 1));
  // limbs: from the trunk to the heart of every lobe; branches: from the limb to the skin of the lobe
  const ls = [6, 3, 3][lv], lseg = [5, 2, 1][lv], nb = S.bare ? [7, 3, 2][lv] : [4, 0, 0][lv];
  lobes.forEach((L, li) => {
    if (S.shape === 'cone' || (lv === 2 && !S.bare && S.shape !== 'umbrella' && S.shape !== 'open')) return; /* far away only the open crowns show their limbs */
    const rd = Math.hypot(L.c[0], L.c[2]), hA = cl(L.c[1] - rd * S.rise - 0.04, S.trunk * 0.92, S.top), A = trunkAt(hA), C = [L.c[0], L.c[1] - L.r[1] * 0.15, L.c[2]];
    const ctl = [A[0] + (C[0] - A[0]) * S.ex + R.r(-0.02, 0.02), A[1] + (C[1] - A[1]) * S.ey, A[2] + (C[2] - A[2]) * S.ex + R.r(-0.02, 0.02)], lp = bez(A, ctl, C, lseg), r0 = radAt(hA) * cl(0.42 + 0.5 * (L.r[0] + L.r[2]) / (2 * S.W), 0.4, 0.7), lr = lp.map((_, i) => r0 * (1 - 0.72 * i / lseg) + 0.0012);
    tube(GW, lp, lr, ls, S.bark, { shade: (P, t) => 0.8 - 0.2 * t, v0: li * 0.37, gnarl: S.gnarl ? li + 0.5 : 0 });
    for (let k = 0; k < nb; k++) {
      let dx, dy, dz; const u = R.r(-0.3, 1), a = R.r(0, TAU), q = Math.sqrt(1 - u * u); dx = q * Math.cos(a); dy = u; dz = q * Math.sin(a);
      const t0 = R.r(0.45, 0.95), P0 = at(lp, t0), E = [L.c[0] + dx * L.r[0] * 0.86, L.c[1] + dy * L.r[1] * 0.86, L.c[2] + dz * L.r[2] * 0.86], mid = [(P0[0] + E[0]) / 2 + R.r(-0.02, 0.02), (P0[1] + E[1]) / 2 + (S.droop ? -0.02 : 0.025), (P0[2] + E[2]) / 2 + R.r(-0.02, 0.02)];
      const bs = lv === 0 ? 3 : 2, bp = bez(P0, mid, E, bs), br = r0 * (1 - 0.72 * t0) * 0.55 + 0.001; tube(GW, bp, bp.map((_, i) => br * (1 - 0.85 * i / bs) + 0.0006), 3, S.bark, { shade: () => 0.62, v0: k * 0.21 });
      if (S.bare && lv === 0) for (let m = 0; m < 2; m++) { const s0 = at(bp, R.r(0.4, 0.95)), e2 = [s0[0] + R.r(-0.07, 0.07), s0[1] + R.r(-0.02, 0.08), s0[2] + R.r(-0.07, 0.07)]; tube(GW, [s0, e2], [0.0022, 0.0005], 3, S.bark, { shade: () => 0.6 }); }
    }
  });
  if (!S.bare || lv === 0) foliage(GL, R, S, lobes, lv, far);
  return { GW, GL };
}

/* ---------- materials ---------- */
const MATS = {}, GEOS = {};
function mats(kind, band, set) { // kind: w wood, l leaves, m both in one mesh (far)
  const k = kind + band + (set ? 'f' : ''); if (MATS[k]) return MATS[k];
  let m, d;
  if (kind === 'w') {
    m = new THREE.MeshStandardMaterial({ map: tex('bark'), vertexColors: true, roughness: 0.93 }); if (Q.hi && (band === 0 || band === 3)) { m.normalMap = tex('barkN'); m.normalScale.set(1.3, 1.3); }
    d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    treeMat(m, { tier: band, set }); treeMat(d, { tier: band, depth: true, set });
  } else {
    m = new THREE.MeshStandardMaterial({ map: tex('leafAtlas'), vertexColors: true, alphaTest: 0.36, alphaToCoverage: Q.msaa > 0, side: THREE.DoubleSide, roughness: 0.84, metalness: 0, envMapIntensity: 0.35 });
    if (Q.hi && band === 0) { m.bumpMap = tex('leafAtlas'); m.bumpScale = 1.0; }
    d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: tex('leafAtlas'), alphaTest: 0.36, side: THREE.DoubleSide });
    treeMat(m, { tier: band, leaf: true, merged: kind === 'm', set }); treeMat(d, { tier: band, leaf: true, merged: kind === 'm', depth: true, set });
  }
  return (MATS[k] = { m, d });
}
// distances at which a tree changes level of detail, and how full the farthest level is, for the quality in use
export function floraLod(forest) {
  const l = Q.level;
  if (forest) return l === 'ultra' ? [75, 300] : l === 'alta' ? [48, 190] : l === 'media' ? [0, 80] : [0, 0];
  return l === 'ultra' ? [115, 520] : l === 'alta' ? [62, 290] : l === 'media' ? [0, 130] : [0, 0];
}
// side of the squares of map the far trees are instanced in
export function floraCells() { return [0, 0, Q.level === 'bassa' ? 1500 : 1200]; }
// the meshes a species is drawn with, nearest level first: { geo, mat, depth, part, lv } with part w (wood), l (leaves) or m (both in one mesh: the middle and the far tree)
export function floraParts(sp, forest = false) {
  const S = SPECIES[sp], l = Q.level, key = sp + '|' + l + (forest ? 'f' : ''), far = (l === 'ultra' ? 0.88 : l === 'alta' ? 0.8 : l === 'media' ? 0.66 : 0.58) * (forest ? 0.62 : 1), set = forest ? 1 : 0; /* in a wood the crowns close on each other: each one can be thinner */
  const G = (GEOS[key] ||= (() => {
    const out = {}, lv = S.shrub ? (l === 'bassa' ? [2] : [1, 2]) : l === 'ultra' || l === 'alta' ? [0, 1, 2] : l === 'media' ? [1, 2] : [2];
    for (const v of lv) { const g = grow(sp, v, far); if (v > 0) { const M = new Geo(); M.add(g.GW).add(g.GL); out[v] = { m: M.build(1 / S.wf, true) }; } else out[v] = { w: g.GW.build(1 / S.wf, false), l: g.GL.build(1 / S.wf, true) }; }
    out.lv = lv; return out; })());
  const parts = [], two = G.lv.length === 2, one = G.lv.length === 1;
  for (const v of G.lv) {
    const band = one ? -1 : v === 2 ? 2 : (two || S.shrub) ? 3 : v;
    if (v > 0) { const M = mats('m', band, set); parts.push({ geo: G[v].m, mat: M.m, depth: M.d, part: 'm', lv: v }); }
    else { const Wm = mats('w', band, set), Lm = mats('l', band, set); parts.push({ geo: G[v].w, mat: Wm.m, depth: Wm.d, part: 'w', lv: v }, { geo: G[v].l, mat: Lm.m, depth: Lm.d, part: 'l', lv: v }); }
  }
  return parts;
}

/* ---------- a tree broken by a blast: the top that comes down, the stump that stays ---------- */
const TOPS = {};
// the part of a tree above the break, with the break at the origin: { geo, mat, depth, cut } (cut: height of the break as a fraction of the tree)
export function floraTop(sp) {
  const S = SPECIES[sp], key = sp + '|' + Q.level; if (TOPS[key]) return TOPS[key];
  const parts = floraParts(sp), src = (parts.find((p) => p.lv === 1) || parts[parts.length - 1]).geo, cut = S.shape === 'cone' ? 0.14 : S.shape === 'column' ? 0.16 : Math.max(0.1, S.trunk * 0.55);
  const P = src.attributes.position.array, N = src.attributes.normal.array, U = src.attributes.uv.array, C = src.attributes.color.array, K = src.attributes.aKind.array, I = src.index.array, G = new Geo(), map = new Map();
  const put = (i) => { let j = map.get(i); if (j === undefined) { j = G.v(P[i * 3], Math.max(0, P[i * 3 + 1] - cut), P[i * 3 + 2], N[i * 3], N[i * 3 + 1], N[i * 3 + 2], U[i * 2], U[i * 2 + 1], C[i * 3], C[i * 3 + 1], C[i * 3 + 2], K[i]); map.set(i, j); } return j; };
  for (let t = 0; t < I.length; t += 3) { const a = I[t], b = I[t + 1], c = I[t + 2]; if (Math.max(P[a * 3 + 1], P[b * 3 + 1], P[c * 3 + 1]) <= cut) continue; G.i.push(put(a), put(b), put(c)); }
  const M = mats('m', -1, 0);
  return (TOPS[key] = { geo: G.build(1, true), mat: M.m, depth: M.d, cut });
}
let STUMP = null;
// a stump: 1 high and 1 in radius, torn open at the top, pale splinters standing up from the bark
export function floraStump() {
  if (STUMP) return STUMP;
  const G = new Geo(), R = dice(4711), n = 9, bark = [0.42, 0.36, 0.3], pale = [0.9, 0.76, 0.52];
  tube(G, [[0, -0.05, 0], [0, 0.12, 0], [0, 0.8, 0]], [1.7, 1.2, 1], n, bark, { ur: 2, flare: 2.1, vs: 1 });
  for (let i = 0; i < n; i++) { // the torn edge: a tooth of split wood on every side, and the pale heart
    const a0 = i / n * TAU, a1 = (i + 1) / n * TAU, am = (a0 + a1) / 2, h = R.r(0.95, 1.5), r = R.r(0.55, 0.95);
    const A = G.v(Math.cos(a0), 0.8, Math.sin(a0), Math.cos(am), 0.3, Math.sin(am), 0, 0, pale[0] * 0.8, pale[1] * 0.8, pale[2] * 0.8, 0), B = G.v(Math.cos(a1), 0.8, Math.sin(a1), Math.cos(am), 0.3, Math.sin(am), 0.2, 0, pale[0] * 0.8, pale[1] * 0.8, pale[2] * 0.8, 0), T = G.v(Math.cos(am) * r, h, Math.sin(am) * r, Math.cos(am), 0.5, Math.sin(am), 0.1, 0.3, pale[0], pale[1], pale[2], 0), O = G.v(0, 0.72, 0, 0, 1, 0, 0.1, 0.1, pale[0] * 0.7, pale[1] * 0.7, pale[2] * 0.7, 0);
    G.i.push(A, T, B, B, T, A, A, B, O); }
  const M = mats('w', -1, 0);
  return (STUMP = { geo: G.build(1, false), mat: M.m, depth: M.d });
}
