// world.js — destructible world: buildings fracture cell by cell with structural support, props of ~45 kinds,
// rigid-body debris, rubble, craters, spreading fires, persistent smoke and battle haze
import { THREE, V3, W, scene, camera, tex, buildingMat, propMat, roofMat, stdMat, rr, ri, rnd, pick, clamp, lerp, sstep, vn, Q, PSys, flash, foliageMat, registerShock, LODU, preRender } from './engine.js';
import { SPECIES, floraParts, floraLod, floraCells, floraTop, floraStump } from './flora.js';
export { SPECIES };

export const ADD = new PSys(Q.add, true), SMK = new PSys(Q.smoke, false); SMK.dw = 0.55; /* all smoke and dust drifts with the wind unless a spawn says otherwise */
export const FX = { explode: null, boom: null, onCollapse: null }; // hooks set by game.js
export const STATE = { haze: 0, destroyed: 0, collapsed: 0, burning: 0, objects: 0 };

const _v = new V3(), _v2 = new V3(), _v3 = new V3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _s = new V3(), _c = new THREE.Color(), _e = new THREE.Euler();
const _lc = new THREE.Color();
const UP = new V3(0, 1, 0), ZERO_M = new THREE.Matrix4().makeScale(0, 0, 0);
const rdir = (o) => { const u = rr(-1, 1), a = rr(0, 6.283), s = Math.sqrt(1 - u * u); return o.set(s * Math.cos(a), u, s * Math.sin(a)); };

/* =================== geometry builder (merged, vertex coloured, roughness in alpha) =================== */
class GB {
  constructor() { this.p = []; this.n = []; this.c = []; this.u = []; }
  add(geo, color, rough = 0.8, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    _e.set(rx, ry, rz); _q.setFromEuler(_e); _m.compose(_v.set(x, y, z), _q, _s.set(sx, sy, sz)); g.applyMatrix4(_m);
    const P = g.attributes.position.array, N = g.attributes.normal.array, U = g.attributes.uv ? g.attributes.uv.array : null; _c.set(color);
    for (let i = 0; i < P.length / 3; i++) { this.p.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); this.n.push(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]); this.c.push(_c.r, _c.g, _c.b, rough); this.u.push(U ? U[i * 2] : 0, U ? U[i * 2 + 1] : 0); }
    if (g !== geo) g.dispose(); geo.dispose(); return this;
  }
  box(w, h, d, x, y, z, col, r, rx = 0, ry = 0, rz = 0) { return this.add(new THREE.BoxGeometry(w, h, d), col, r, x, y, z, rx, ry, rz); }
  cyl(rt, rb, h, seg, x, y, z, col, r, rx = 0, ry = 0, rz = 0) { return this.add(new THREE.CylinderGeometry(rt, rb, h, seg), col, r, x, y, z, rx, ry, rz); }
  sph(rad, x, y, z, col, r, sx = 1, sy = 1, sz = 1, ws = 10, hs = 7, tl = Math.PI) { return this.add(new THREE.SphereGeometry(rad, ws, hs, 0, Math.PI * 2, 0, tl), col, r, x, y, z, 0, 0, 0, sx, sy, sz); }
  // a wing: tapered, swept slab. Root at the origin (chord c0 centred on z = 0), tip at x = s * span with chord c1, swept back by sw and raised by dih
  wing(s, span, c0, c1, sw, dih, t0, t1, x, y, z, col, r, rx = 0, ry = 0, rz = 0) {
    const X = s * span, V = [[0, t0 / 2, c0 / 2], [0, t0 / 2, -c0 / 2], [0, -t0 / 2, -c0 / 2], [0, -t0 / 2, c0 / 2], [X, dih + t1 / 2, c1 / 2 - sw], [X, dih + t1 / 2, -c1 / 2 - sw], [X, dih - t1 / 2, -c1 / 2 - sw], [X, dih - t1 / 2, c1 / 2 - sw]], P = [];
    for (const q of [[0, 1, 5, 4], [3, 7, 6, 2], [0, 4, 7, 3], [1, 2, 6, 5], [4, 5, 6, 7], [0, 3, 2, 1]]) for (const i of (s > 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3])) P.push(...V[q[i]]);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); return this.add(g, col, r, x, y, z, rx, ry, rz);
  }
  cone(rad, h, seg, x, y, z, col, r, rx = 0, ry = 0, rz = 0) { return this.add(new THREE.ConeGeometry(rad, h, seg), col, r, x, y, z, rx, ry, rz); }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 4)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.computeBoundingSphere(); return g;
  }
}
const GLASS = 0x1b2329, TIRE = 0x151515, DARK = 0x2a2a28, METAL = 0x8a8c8e, RUST = 0x7a4a2c, WOOD = 0x8a6a45, CONC = 0xb9b2a4, WHITE = 0xffffff;
function wheels(g, xs, zs, r, w = 0.26) { for (const x of xs) for (const z of zs) g.cyl(r, r, w, 12, x, r, z, TIRE, 0.95, 0, 0, Math.PI / 2); }
function lattice(g, w, h, col, legs = 4, bands = 8) {
  const hw = w / 2;
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) g.box(0.14, h, 0.14, sx * hw * 0.7, h / 2, sz * hw * 0.7, col, 0.6, sz * 0.03, 0, -sx * 0.03);
  for (let i = 1; i <= bands; i++) { const y = h * i / bands, s = hw * (0.7 - 0.06 * i / bands) * 2; g.box(s, 0.08, 0.08, 0, y, -s / 2, col, 0.6); g.box(s, 0.08, 0.08, 0, y, s / 2, col, 0.6); g.box(0.08, 0.08, s, -s / 2, y, 0, col, 0.6); g.box(0.08, 0.08, s, s / 2, y, 0, col, 0.6); g.box(0.05, h / bands * 1.4, 0.05, 0, y - h / bands / 2, s / 2, col, 0.6, 0, 0, 0.7); g.box(0.05, h / bands * 1.4, 0.05, s / 2, y - h / bands / 2, 0, col, 0.6, 0.7, 0, 0); }
}


/* ---- car bodies: side-profile extrusions with wheel arches, glass greenhouse, pillars, lights, rims ---- */
const LITE = 0xeef1f2, TAIL = 0x9a1810, PLAST = 0x262628, RIM = 0xb4b8bc;
function extrudeSide(g, pts, arches, width, col, rough, bev = 0.045) {
  const s = new THREE.Shape(); let first = true;
  for (const p of pts) {
    if (p.arch) { const [cx, cy, r] = p.arch; s.lineTo(cx - r, cy); s.absarc(cx, cy, r, Math.PI, 0, true); continue; }
    if (first) { s.moveTo(p[0], p[1]); first = false; } else s.lineTo(p[0], p[1]);
  }
  const lo = Q.level === 'bassa';
  const geo = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.05, width - bev * 2), bevelEnabled: true, bevelThickness: bev, bevelSize: bev * 0.8, bevelSegments: lo ? 1 : 2, curveSegments: lo ? 4 : 7 });
  geo.translate(0, 0, -width / 2 + bev); geo.rotateY(-Math.PI / 2); // shape x -> car z (nose at +z), extrusion -> car width
  geo.computeVertexNormals(); g.add(geo, col, rough);
}
function rimWheels(g, xs, zs, r, w = 0.24, rim = RIM) {
  const lo = Q.level === 'bassa';
  for (const x of xs) for (const z of zs) { g.cyl(r, r, w, lo ? 10 : 14, x, r, z, TIRE, 0.95, 0, 0, Math.PI / 2); g.cyl(r * 0.6, r * 0.6, w + 0.025, lo ? 6 : 10, x, r, z, rim, 0.25, 0, 0, Math.PI / 2); if (!lo) g.cyl(r * 0.16, r * 0.16, w + 0.04, 6, x, r, z, 0x3a3a3c, 0.4, 0, 0, Math.PI / 2); }
}
// o: L W r wb sill belt roof zA zB zC zD hood(front height) deck(trunk height) fl(front bumper top)
function carKit(g, o) {
  const { L, W, r, wb } = o, fa = wb / 2 + (o.shift || 0), ra = -wb / 2 + (o.shift || 0), aR = r + 0.07, sill = o.sill ?? 0.24, belt = o.belt, roof = o.roof;
  const body = [[-L / 2 + 0.06, sill + 0.06], [ra - aR - 0.05, sill], { arch: [ra, r + 0.03, aR] }, [fa - aR, sill], { arch: [fa, r + 0.03, aR] }, [L / 2 - 0.1, sill + 0.02], [L / 2 - 0.01, (o.fl ?? 0.56) - 0.12], [L / 2, o.fl ?? 0.56],
    [L / 2 - 0.1, o.hood], [(L / 2 + o.zA) / 2, (o.hood + belt) / 2 + 0.03], [o.zA, belt], [o.zD, belt + 0.02], [Math.max(o.zD - 0.05, -L / 2 + 0.3), o.deck], [-L / 2 + 0.03, o.deck - 0.05], [-L / 2, (o.deck + sill) / 2]];
  extrudeSide(g, body, true, W, WHITE, 0.28);
  const Wg = W - 0.16, rr2 = 0.06;
  extrudeSide(g, [[o.zA + 0.02, belt - 0.02], [o.zB + rr2, roof - 0.02], [o.zB - rr2, roof], [o.zC + rr2, roof], [o.zC - rr2 * 0.7, roof - 0.03], [o.zD - 0.02, belt + 0.01]], false, Wg, GLASS, 0.05, 0.03);
  g.box(Wg + 0.03, 0.05, o.zB - o.zC + 0.04, 0, roof + 0.012, (o.zB + o.zC) / 2, WHITE, 0.28);                                  // roof skin
  const aL = Math.hypot(o.zA - o.zB, roof - belt), aAng = Math.atan2(o.zA - o.zB, roof - belt), cL = Math.hypot(o.zC - o.zD, roof - belt), cAng = Math.atan2(o.zC - o.zD, roof - belt);
  for (const s of [-1, 1]) {
    g.box(0.06, aL, 0.09, s * (Wg / 2 + 0.005), (belt + roof) / 2, (o.zA + o.zB) / 2, WHITE, 0.3, -aAng, 0, 0);                         // A pillar
    g.box(0.06, roof - belt, 0.11, s * (Wg / 2 + 0.006), (belt + roof) / 2, o.zB - (o.zB - o.zC) * (o.bp ?? 0.48), PLAST, 0.5);          // B pillar
    g.box(0.06, cL, o.cw ?? 0.22, s * (Wg / 2 + 0.005), (belt + roof) / 2, (o.zC + o.zD) / 2 + 0.05, WHITE, 0.3, cAng, 0, 0);           // C pillar
    g.box(0.16, 0.09, 0.1, s * (W / 2 + 0.05), belt + 0.06, o.zA - 0.12, WHITE, 0.3);                                                     // mirror
    g.box(0.34, 0.11, 0.06, s * (W / 2 - 0.27), (o.fl ?? 0.56) + 0.06, L / 2 - 0.05, LITE, 0.08);                                         // headlight
    g.box(0.3, 0.12, 0.05, s * (W / 2 - 0.22), o.deck - 0.14, -L / 2 - 0.005, TAIL, 0.2);                                                 // tail light
    g.box(0.012, 0.035, 0.16, s * (W / 2 + 0.01), (sill + belt) / 2 + 0.12, o.zA - 0.6, PLAST, 0.4);                                     // door handle
  }
  g.box(W * 0.42, 0.13, 0.05, 0, (o.fl ?? 0.56) - 0.08, L / 2 + 0.005, PLAST, 0.6);                                                        // grille
  g.box(W - 0.04, 0.17, 0.1, 0, sill + 0.12, L / 2 - 0.02, PLAST, 0.75); g.box(W - 0.04, 0.17, 0.1, 0, sill + 0.14, -L / 2 + 0.02, PLAST, 0.75); // bumpers
  g.box(0.5, 0.11, 0.02, 0, sill + 0.24, L / 2 + 0.04, 0xe6e6de, 0.4); g.box(0.5, 0.11, 0.02, 0, o.deck - 0.3, -L / 2 - 0.01, 0xe6e6de, 0.4); // plates
  g.box(W + 0.012, 0.07, fa - ra - aR * 2 - 0.1, 0, sill + 0.07, (fa + ra) / 2, PLAST, 0.7);                                               // sill trim
  rimWheels(g, [-(W / 2 - 0.13), W / 2 - 0.13], [fa, ra], r, 0.23, o.rim ?? RIM);
}
const CARCOLS = [0xe8e8e4, 0xf4f4f0, 0xc8ccd0, 0x9fa3a8, 0x6a6e72, 0x3a3d40, 0x1d1e20, 0x8a1e1a, 0xb02a22, 0x2f4c7a, 0x1e2f4f, 0x5a7ea8, 0x3f6b4a, 0x2a3a2a, 0xd9cfb8, 0xa89a80, 0x6a4a3a, 0xd88a2a, 0xe0c040, 0x7a8a9a];

/* =================== prop types =================== */
// size: bounding [w,h,d] at scale 1, base at y=0.  beh: wreck | fracture | topple | burn | explode
const T = {};
const def = (name, o, build) => { T[name] = Object.assign({ name, hp: 40, flam: 0, beh: 'fracture', shadow: true, deb: 0x9a9184, size: [1, 1, 1], tints: null }, o); T[name].build = build; };
export const defProp = def; // kit2.js adds its own things to the chest
def('sedan', { size: [1.82, 1.46, 4.55], hp: 35, flam: 0.7, beh: 'wreck', boom: 0.25, tints: CARCOLS }, (g) => {
  carKit(g, { L: 4.55, W: 1.8, r: 0.32, wb: 2.7, belt: 0.9, roof: 1.44, zA: 0.82, zB: 0.12, zC: -0.95, zD: -1.48, hood: 0.78, deck: 0.94, fl: 0.6 });
});
def('hatch', { size: [1.74, 1.5, 3.95], hp: 30, flam: 0.7, beh: 'wreck', boom: 0.2, tints: CARCOLS }, (g) => {
  carKit(g, { L: 3.95, W: 1.72, r: 0.31, wb: 2.5, belt: 0.9, roof: 1.48, zA: 0.78, zB: 0.22, zC: -1.55, zD: -1.9, hood: 0.8, deck: 0.92, fl: 0.6, cw: 0.32 });
});
def('van', { size: [2.0, 2.3, 5.1], hp: 45, flam: 0.6, beh: 'wreck', boom: 0.2, tints: [0xeeeeea, 0xf4f4f0, 0xdedad0, 0xb7b0a0, 0x7f8a92, 0x2f4c7a, 0xc8ccd0, 0x8a1e1a] }, (g) => {
  const L = 5.1, W = 2.0, r = 0.36;
  extrudeSide(g, [[-L / 2, 0.42], [-1.6 - 0.43, 0.34], { arch: [-1.6, 0.39, 0.43] }, [1.65 - 0.43, 0.34], { arch: [1.65, 0.39, 0.43] }, [L / 2 - 0.08, 0.36], [L / 2, 0.78], [L / 2 - 0.3, 1.12], [L / 2 - 1.05, 2.15], [L / 2 - 1.3, 2.28], [-L / 2 + 0.06, 2.28], [-L / 2, 2.2]], true, W, WHITE, 0.32);
  const sl = Math.hypot(0.75, 1.03), ang = Math.atan2(0.75, 1.03); g.box(W - 0.2, sl - 0.08, 0.04, 0, 1.64, L / 2 - 0.67, GLASS, 0.05, -ang, 0, 0);
  for (const s of [-1, 1]) { g.box(0.03, 0.6, 0.85, s * (W / 2 + 0.01), 1.72, 1.32, GLASS, 0.05); g.box(0.03, 0.5, 1.6, s * (W / 2 + 0.01), 1.8, -0.4, GLASS, 0.05); g.box(0.16, 0.22, 0.08, s * (W / 2 + 0.07), 1.55, 1.72, PLAST, 0.5); g.box(0.36, 0.14, 0.06, s * (W / 2 - 0.3), 0.92, L / 2 - 0.02, LITE, 0.08); g.box(0.16, 0.5, 0.05, s * (W / 2 - 0.12), 1.0, -L / 2 - 0.01, TAIL, 0.2); }
  g.box(W * 0.5, 0.16, 0.05, 0, 0.72, L / 2 + 0.01, PLAST, 0.6); g.box(W - 0.04, 0.2, 0.12, 0, 0.45, L / 2 - 0.02, PLAST, 0.75); g.box(W - 0.04, 0.2, 0.12, 0, 0.45, -L / 2 + 0.02, PLAST, 0.75);
  g.box(0.01, 1.6, 0.02, W / 2 + 0.012, 1.2, 0.5, PLAST, 0.5); g.box(0.5, 0.11, 0.02, 0, 0.55, L / 2 + 0.04, 0xe6e6de, 0.4);
  rimWheels(g, [-(W / 2 - 0.15), W / 2 - 0.15], [1.65, -1.6], r, 0.25, 0x9a9ea2);
});
def('bus', { size: [2.6, 3.1, 11], hp: 80, flam: 0.6, beh: 'wreck', tints: [0xe8d9a0, 0xd8d8d0, 0x5e8fb0, 0xcfa15a] }, (g) => {
  g.box(2.55, 2.6, 10.8, 0, 1.75, 0, WHITE, 0.45); g.box(2.58, 0.9, 9.6, 0, 2.3, -0.4, GLASS, 0.08); g.box(2.4, 1.1, 0.06, 0, 2.2, 5.41, GLASS, 0.06); wheels(g, [-1.15, 1.15], [3.8, -3.6], 0.5, 0.32);
});
def('pickup_civ', { size: [1.92, 1.85, 5.3], hp: 35, flam: 0.6, beh: 'wreck', boom: 0.2, tints: [0xe8e8e4, 0xc9c0a8, 0x6b6e5a, 0x8a3324, 0x1d1e20, 0x2f4c7a, 0x9fa3a8, 0xb02a22] }, (g) => {
  const L = 5.3, W = 1.9;
  extrudeSide(g, [[-L / 2, 0.45], [-1.55 - 0.47, 0.38], { arch: [-1.55, 0.43, 0.47] }, [1.6 - 0.47, 0.38], { arch: [1.6, 0.43, 0.47] }, [L / 2 - 0.08, 0.4], [L / 2, 0.92], [L / 2 - 0.12, 1.08], [0.8, 1.14], [0.7, 1.14], [-0.35, 1.12], [-L / 2, 1.12]], true, W, WHITE, 0.32);
  extrudeSide(g, [[0.72, 1.1], [0.2, 1.78], [-0.55, 1.8], [-0.62, 1.12]], false, W - 0.12, GLASS, 0.05, 0.03);
  g.box(W - 0.1, 0.05, 0.75, 0, 1.81, -0.18, WHITE, 0.3); for (const s of [-1, 1]) { g.box(0.06, 0.82, 0.09, s * (W / 2 - 0.055), 1.46, 0.47, WHITE, 0.3, -0.66, 0, 0); g.box(0.07, 0.68, 0.14, s * (W / 2 - 0.055), 1.46, -0.55, WHITE, 0.3); g.box(0.34, 0.13, 0.06, s * (W / 2 - 0.27), 0.98, L / 2 - 0.05, LITE, 0.08); g.box(0.12, 0.3, 0.05, s * (W / 2 - 0.1), 0.95, -L / 2 - 0.01, TAIL, 0.2); g.box(0.16, 0.1, 0.1, s * (W / 2 + 0.05), 1.22, 0.55, WHITE, 0.3); }
  g.box(W - 0.2, 0.1, 2.0, 0, 1.08, -1.55, PLAST, 0.85); g.box(W * 0.55, 0.22, 0.05, 0, 0.8, L / 2 + 0.01, PLAST, 0.5); g.box(W - 0.04, 0.2, 0.12, 0, 0.5, L / 2 - 0.02, METAL, 0.4); g.box(W - 0.04, 0.16, 0.12, 0, 0.5, -L / 2 + 0.02, METAL, 0.4);
  rimWheels(g, [-(W / 2 - 0.14), W / 2 - 0.14], [1.6, -1.55], 0.4, 0.26, 0x9a9ea2);
});
def('container', { size: [2.44, 2.6, 6.06], hp: 90, flam: 0.15, beh: 'wreck', tints: [0xa8432e, 0x2f5f8a, 0x3f7a4a, 0xc9a23a, 0x8a8f94, 0xb35a24, 0x6b4a8a], deb: 0x8a5040 }, (g) => {
  g.box(2.44, 2.6, 6.06, 0, 1.3, 0, WHITE, 0.55);
  for (let z = -2.8; z <= 2.8; z += 0.35) { g.box(2.5, 2.4, 0.08, 0, 1.3, z, WHITE, 0.55); }
  g.box(2.46, 0.12, 6.1, 0, 2.6, 0, 0xdddddd, 0.6); g.box(0.06, 2.3, 0.06, -0.4, 1.3, 3.05, DARK, 0.5); g.box(0.06, 2.3, 0.06, 0.4, 1.3, 3.05, DARK, 0.5);
});
def('roof_tank', { size: [1.7, 2.2, 1.7], hp: 20, beh: 'fracture', deb: 0xdddddd, tints: [0xf2f2ee, 0x2a2a2a, 0x3f5f8a, 0xdedede] }, (g) => {
  for (const [x, z] of [[-0.6, -0.6], [0.6, -0.6], [0.6, 0.6], [-0.6, 0.6]]) g.box(0.08, 1.0, 0.08, x, 0.5, z, METAL, 0.5);
  g.cyl(0.78, 0.78, 1.2, 16, 0, 1.6, 0, WHITE, 0.5);
});
def('ac_unit', { size: [1.0, 0.8, 0.7], hp: 10, beh: 'fracture', shadow: false, deb: 0xcfcfcf }, (g) => { g.box(1.0, 0.75, 0.7, 0, 0.38, 0, 0xd5d5d0, 0.6); g.cyl(0.28, 0.28, 0.04, 14, 0, 0.4, 0.36, 0x333333, 0.7, Math.PI / 2); });
def('dish', { core: 0.6, size: [1.2, 1.6, 1.2], hp: 8, beh: 'topple', shadow: false }, (g) => { g.box(0.06, 1.0, 0.06, 0, 0.5, 0, METAL, 0.5); g.sph(0.6, 0, 1.2, 0.05, 0xe8e8e8, 0.4, 1, 1, 0.35, 14, 6, Math.PI / 2); });
def('antenna', { core: 0.25, size: [0.6, 7, 0.6], hp: 8, beh: 'topple', shadow: false }, (g) => { g.box(0.07, 7, 0.07, 0, 3.5, 0, METAL, 0.4); for (let y = 3; y < 7; y += 1) g.box(1.4 - y * 0.12, 0.04, 0.04, 0, y, 0, METAL, 0.4); });
def('power_pole', { core: 0.35, size: [1.8, 9.5, 0.5], hp: 25, beh: 'topple' }, (g) => {
  g.cyl(0.12, 0.2, 9.2, 8, 0, 4.6, 0, CONC, 0.85); g.box(1.8, 0.14, 0.14, 0, 8.6, 0, 0x6b6b66, 0.6); for (const x of [-0.8, 0, 0.8]) g.cyl(0.05, 0.07, 0.25, 6, x, 8.82, 0, 0x7a8a6a, 0.3);
  g.box(0.5, 0.7, 0.4, 0, 7.6, 0.25, 0x707070, 0.5);
});
def('lamp', { core: 0.3, size: [0.4, 8, 2.2], hp: 18, beh: 'topple', shadow: false }, (g) => { g.cyl(0.07, 0.11, 8, 8, 0, 4, 0, 0x6f7377, 0.5); g.box(0.08, 0.08, 2.0, 0, 7.9, 0.95, 0x6f7377, 0.5); g.box(0.35, 0.15, 0.7, 0, 7.82, 1.9, 0xd8d8d0, 0.3); });
def('stall', { size: [3.2, 2.7, 2.4], hp: 15, flam: 0.9, beh: 'burn', tints: [0xd9483b, 0x2f7fb8, 0xe8c040, 0x3f9a5a, 0xf0f0e8, 0xd97a2b], deb: WOOD }, (g) => {
  for (const [x, z] of [[-1.5, -1.1], [1.5, -1.1], [1.5, 1.1], [-1.5, 1.1]]) g.box(0.08, 2.5, 0.08, x, 1.25, z, WOOD, 0.9);
  g.box(3.0, 0.08, 1.6, 0, 0.9, 0.3, WOOD, 0.9); g.box(3.3, 0.05, 2.6, 0, 2.55, 0, WHITE, 0.95, 0.18);
  for (let i = 0; i < 9; i++) g.box(rr(0.2, 0.4), rr(0.15, 0.3), rr(0.2, 0.4), rr(-1.3, 1.3), 1.05, rr(-0.3, 0.9), pick([0xd8a040, 0x9a4030, 0x6a8a40, 0xe8e0c0, 0xb07030]), 0.8);
});
def('barrels', { size: [1.7, 1.0, 1.3], hp: 8, flam: 0.9, beh: 'explode', boom: 1, blast: 5, shadow: false, deb: RUST }, (g) => {
  for (const [x, z, c] of [[-0.45, -0.25, 0x2f5f8a], [0.45, -0.25, 0x8a3324], [0, 0.4, RUST]]) { g.cyl(0.3, 0.3, 0.9, 12, x, 0.45, z, c, 0.6); g.cyl(0.31, 0.31, 0.04, 12, x, 0.3, z, DARK, 0.6); g.cyl(0.31, 0.31, 0.04, 12, x, 0.6, z, DARK, 0.6); }
});
def('crates', { size: [1.7, 1.6, 1.7], hp: 10, flam: 0.8, beh: 'burn', shadow: false, deb: WOOD }, (g) => { g.box(0.8, 0.8, 0.8, -0.4, 0.4, -0.3, WOOD, 0.9); g.box(0.8, 0.8, 0.8, 0.45, 0.4, 0.2, 0x9a7a50, 0.9); g.box(0.7, 0.7, 0.7, 0, 1.15, -0.1, 0x7a5a38, 0.9); });
def('gas_cyl', { size: [1.1, 1.3, 0.7], hp: 6, flam: 0.9, beh: 'explode', boom: 1, blast: 4, shadow: false, deb: 0xd96a20 }, (g) => { for (let i = 0; i < 4; i++) { const x = -0.38 + i * 0.25; g.cyl(0.12, 0.12, 1.1, 10, x, 0.55, 0, i % 2 ? 0xd96a20 : 0x8a8f94, 0.4); g.sph(0.12, x, 1.1, 0, i % 2 ? 0xd96a20 : 0x8a8f94, 0.4, 1, 0.7, 1, 8, 5); } });
def('generator', { size: [2.2, 1.6, 1.2], hp: 30, flam: 0.6, beh: 'wreck', boom: 0.3, tints: [0xd9c040, 0x5f7a4a, 0x8a8f94] }, (g) => { g.box(2.2, 1.2, 1.1, 0, 0.75, 0, WHITE, 0.5); g.box(0.6, 0.9, 1.12, -0.6, 0.75, 0, DARK, 0.7); g.box(2.3, 0.15, 1.2, 0, 0.08, 0, DARK, 0.7); g.cyl(0.06, 0.06, 0.5, 6, 0.8, 1.55, 0.3, DARK, 0.5); });
def('billboard', { size: [6, 7.5, 0.6], hp: 30, beh: 'topple', tints: [0xd9483b, 0x2f7fb8, 0xe8c040, 0x3f9a5a] }, (g) => {
  g.box(0.25, 5, 0.25, -2, 2.5, 0, METAL, 0.5); g.box(0.25, 5, 0.25, 2, 2.5, 0, METAL, 0.5); g.box(6, 3, 0.2, 0, 6, 0, 0xf2efe6, 0.6);
  g.box(5.6, 2.6, 0.05, 0, 6, 0.11, WHITE, 0.4); g.box(2.4, 1.4, 0.06, -1.2, 6.2, 0.13, 0x222222, 0.4); g.box(2.2, 0.5, 0.06, 1.4, 5.5, 0.13, 0xffffff, 0.4);
});
def('tent', { size: [4.2, 2.6, 4.2], hp: 8, flam: 1, beh: 'burn', tints: [0xd8ccb0, 0x8a8a6a, 0xe8e0d0, 0x6a7a5a], deb: 0xc8b890 }, (g) => { g.cone(2.9, 2.5, 4, 0, 1.25, 0, WHITE, 0.95, 0, Math.PI / 4, 0); g.box(0.06, 2.6, 0.06, 0, 1.3, 0, WOOD, 0.9); });
def('boat', { size: [2.6, 2.2, 7.5], hp: 40, flam: 0.5, beh: 'wreck', sink: true, tints: [0xe8e8e4, 0x2f6f9a, 0x9a3a2a, 0xd8c070] }, (g) => {
  g.box(2.4, 1.0, 6, 0, 0.5, -0.4, WHITE, 0.5); g.box(1.7, 1.0, 1.6, 0, 0.5, 3.2, WHITE, 0.5, 0, Math.PI / 4, 0); g.box(2.45, 0.12, 6.1, 0, 1.02, -0.4, 0x8a6a45, 0.8);
  g.box(1.5, 1.0, 1.8, 0, 1.55, -1.2, 0xf0f0ea, 0.5); g.box(1.52, 0.4, 1.6, 0, 1.75, -1.2, GLASS, 0.1);
});
def('barrier', { size: [1.3, 2.7, 0.9], hp: 60, beh: 'fracture', deb: CONC }, (g) => { g.box(1.25, 2.5, 0.25, 0, 1.45, 0, CONC, 0.95); g.box(1.25, 0.35, 0.9, 0, 0.18, 0, CONC, 0.95); });
def('sandbags', { size: [3, 1.1, 1.0], hp: 70, beh: 'fracture', shadow: false, deb: 0xb09a70 }, (g) => { for (let r = 0; r < 3; r++) for (let i = 0; i < 5; i++) g.sph(0.32, -1.2 + i * 0.6 + (r % 2) * 0.3, 0.17 + r * 0.32, 0, 0xb5a073, 0.95, 1, 0.5, 0.7, 8, 5); });
def('guard_tower', { size: [3.2, 8.5, 3.2], hp: 50, flam: 0.4, beh: 'topple', deb: WOOD }, (g) => {
  for (const [x, z] of [[-1.3, -1.3], [1.3, -1.3], [1.3, 1.3], [-1.3, 1.3]]) g.box(0.18, 6, 0.18, x, 3, z, WOOD, 0.9);
  g.box(3.2, 0.2, 3.2, 0, 6, 0, WOOD, 0.9); g.box(3.2, 1.1, 0.1, 0, 6.6, 1.55, WOOD, 0.9); g.box(3.2, 1.1, 0.1, 0, 6.6, -1.55, WOOD, 0.9); g.box(0.1, 1.1, 3.2, 1.55, 6.6, 0, WOOD, 0.9); g.box(0.1, 1.1, 3.2, -1.55, 6.6, 0, WOOD, 0.9);
  for (const [x, z] of [[-1.5, -1.5], [1.5, -1.5], [1.5, 1.5], [-1.5, 1.5]]) g.box(0.1, 1.6, 0.1, x, 7.9, z, WOOD, 0.9); g.box(3.6, 0.15, 3.6, 0, 8.4, 0, 0x6a6a60, 0.7);
});
def('water_tower', { core: 3.2, size: [7, 24, 7], hp: 140, beh: 'topple', deb: 0xcfcfc8 }, (g) => { lattice(g, 6, 16, 0x8a8f94, 4, 6); g.cyl(3.3, 3.3, 5, 20, 0, 18.5, 0, 0xe8e6de, 0.5); g.cone(3.4, 1.6, 20, 0, 21.8, 0, 0xcfcfc8, 0.5); g.cone(3.3, 1.2, 20, 0, 15.4, 0, 0xcfcfc8, 0.5, Math.PI); });
def('radio_tower', { core: 1.1, size: [3.2, 46, 3.2], hp: 120, beh: 'topple', deb: 0xc84030 }, (g) => { const segs = 6; for (let i = 0; i < segs; i++) { const sub = new GB(); lattice(sub, 2.8, 46 / segs, i % 2 ? 0xd8d8d0 : 0xc84030, 4, 3); const gg = sub.geo(); gg.translate(0, i * 46 / segs, 0); g.add(gg, WHITE, 0.6); } g.sph(0.4, 0, 46.2, 0, 0xff3020, 0.3); });
def('minaret', { size: [3.4, 32, 3.4], hp: 160, beh: 'topple', deb: 0xd8ccb0 }, (g) => {
  g.cyl(1.5, 1.7, 3, 8, 0, 1.5, 0, 0xd8ccb0, 0.85); g.cyl(1.25, 1.4, 18, 12, 0, 12, 0, 0xe2d8c0, 0.85); g.cyl(1.9, 1.6, 0.8, 12, 0, 21.4, 0, 0xc8b898, 0.85);
  g.cyl(1.0, 1.1, 6, 12, 0, 25, 0, 0xe2d8c0, 0.85); g.cyl(1.4, 1.2, 0.5, 12, 0, 28.2, 0, 0xc8b898, 0.85); g.cone(1.05, 3.2, 12, 0, 30, 0, 0x3f7a6a, 0.4); g.cyl(0.05, 0.05, 1.2, 6, 0, 32, 0, 0xd4b040, 0.2);
  for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; g.box(0.12, 0.9, 0.12, Math.cos(a) * 1.75, 22.2, Math.sin(a) * 1.75, 0xc8b898, 0.85); }
});
def('dome', { size: [13, 10, 13], hp: 220, beh: 'fracture', deb: 0xd8ccb0, tints: [0x3f8a7a, 0x4a7ab0, 0xc8a040, 0xd8d0c0] }, (g) => {
  g.cyl(6.2, 6.4, 3.4, 24, 0, 1.7, 0, 0xe2d8c0, 0.85); for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283; g.box(0.9, 1.6, 0.2, Math.cos(a) * 6.25, 2, Math.sin(a) * 6.25, 0x2a2c30, 0.1, 0, -a + Math.PI / 2, 0); }
  g.sph(6.1, 0, 3.4, 0, WHITE, 0.35, 1, 1.05, 1, 24, 12, Math.PI / 2); g.cyl(0.08, 0.15, 1.6, 6, 0, 10.4, 0, 0xd4b040, 0.2);
});
def('fuel_tank', { size: [18.5, 11.6, 18.5], hp: 120, flam: 1, beh: 'explode', boom: 1, blast: 30, deb: 0xe0ded6 }, (g) => { g.cyl(9, 9, 11, 32, 0, 5.5, 0, 0xe9e7e0, 0.4); g.cyl(9.1, 9.1, 0.6, 32, 0, 11, 0, 0xbfbab0, 0.5); for (let i = 0; i < 8; i++) g.box(0.12, 11, 0.12, Math.cos(i * 0.8) * 9.05, 5.5, Math.sin(i * 0.8) * 9.05, 0x8a8a84, 0.5); g.cyl(0.6, 0.6, 2.5, 10, 9.6, 1.25, 0, 0x8a8a84, 0.4); });
def('bush', { size: [2.4, 1.6, 2.4], hp: 4, flam: 0.9, beh: 'burn', shadow: false, flora: 'bush', tints: [0x5a6a38, 0x6b7040, 0x4a5a30, 0x7a7a48] }, (g) => { g.add(new THREE.IcosahedronGeometry(1, 1), WHITE, 0.95, 0, 0.7, 0, 0, 0, 0, 1.1, 0.75, 1.0); g.add(new THREE.IcosahedronGeometry(0.7, 1), WHITE, 0.95, 0.6, 0.6, 0.3, 0, 0, 0, 1, 0.8, 1); });
def('hedge', { size: [9, 2.3, 2.2], hp: 9, flam: 0.9, beh: 'burn', shadow: false, flora: 'hedge', tints: [0x4f5f33, 0x5a6a38, 0x465430, 0x64703c, 0x566236] }, (g) => { // un tratto di siepe di campo: cinque ciuffi bassi invece di due cespugli ogni quattro metri
  const I = () => new THREE.IcosahedronGeometry(1, 0);
  g.add(I(), WHITE, 0.95, -3.4, 0.95, 0.1, 0, 0.4, 0, 1.5, 1.15, 1.05); g.add(I(), WHITE, 0.95, -1.7, 1.1, -0.14, 0.3, 1.1, 0, 1.45, 1.35, 1.12); g.add(I(), WHITE, 0.95, 0.1, 0.9, 0.12, 0, 2.0, 0.2, 1.5, 1.1, 1.0); g.add(I(), WHITE, 0.95, 1.8, 1.15, -0.06, 0.2, 0.7, 0, 1.4, 1.4, 1.1); g.add(I(), WHITE, 0.95, 3.5, 0.9, 0.08, 0.1, 2.6, 0, 1.45, 1.1, 1.02); });
def('wall', { size: [8, 1.25, 0.7], hp: 60, beh: 'fracture', shadow: false, deb: 0x9a8e7c, tints: [0xa89c88, 0x9a8e7a, 0xb0a48e, 0x8e8474] }, (g) => { // muretto a secco
  g.box(8, 1.0, 0.62, 0, 0.5, 0, WHITE, 0.95); for (let x = -3.6; x <= 3.6; x += 0.9) g.box(0.78, 0.22 + 0.1 * Math.abs(Math.sin(x * 3.1)), 0.66, x, 1.08, 0.02 * Math.sin(x * 7), WHITE, 0.95); });
def('fence', { size: [6, 2.1, 0.25], hp: 12, beh: 'fracture', shadow: false, deb: 0x6a6a66 }, (g) => { for (let x = -3; x <= 3; x += 1.5) g.box(0.08, 2.1, 0.08, x, 1.05, 0, 0x5a5c5e, 0.5); g.box(6, 0.05, 0.05, 0, 2.0, 0, 0x5a5c5e, 0.5); g.box(6, 1.8, 0.02, 0, 1.05, 0, 0x7a7c7e, 0.6); });
def('kiosk', { size: [2.6, 2.9, 2.6], hp: 30, flam: 0.7, beh: 'burn', tints: [0x2f7fb8, 0xd9483b, 0xe8c040, 0x3f9a5a], deb: 0xb0a890 }, (g) => { g.box(2.4, 2.4, 2.4, 0, 1.2, 0, 0xe8e2d4, 0.7); g.box(2.0, 1.0, 0.05, 0, 1.5, 1.22, GLASS, 0.06); g.box(2.8, 0.25, 2.8, 0, 2.55, 0, WHITE, 0.6); g.box(2.6, 0.5, 0.06, 0, 2.2, 1.25, WHITE, 0.5); });
def('sign', { core: 0.25, size: [0.8, 3, 0.1], hp: 6, beh: 'topple', shadow: false }, (g) => { g.cyl(0.04, 0.04, 2.4, 6, 0, 1.2, 0, METAL, 0.4); g.box(0.7, 0.7, 0.04, 0, 2.55, 0, pick([0x2060a0, 0xc03020, 0x208040]), 0.4); g.box(0.6, 0.6, 0.05, 0, 2.55, 0.01, WHITE, 0.4); });
def('haystack', { size: [3.2, 2.2, 3.2], hp: 6, flam: 1, beh: 'burn', shadow: false, deb: 0xc8a860 }, (g) => { g.cyl(1.4, 1.6, 1.6, 12, 0, 0.8, 0, 0xc9a85a, 1); g.cone(1.45, 1.0, 12, 0, 2.0, 0, 0xb8984e, 1); });
def('cart', { size: [1.6, 1.3, 3.2], hp: 10, flam: 0.8, beh: 'fracture', shadow: false, deb: WOOD }, (g) => { g.box(1.4, 0.5, 2.0, 0, 0.9, 0, WOOD, 0.9); g.cyl(0.55, 0.55, 0.08, 12, -0.75, 0.55, 0, 0x5a4530, 0.9, 0, 0, Math.PI / 2); g.cyl(0.55, 0.55, 0.08, 12, 0.75, 0.55, 0, 0x5a4530, 0.9, 0, 0, Math.PI / 2); g.box(0.08, 0.08, 1.6, -0.4, 0.7, 1.7, WOOD, 0.9); g.box(0.08, 0.08, 1.6, 0.4, 0.7, 1.7, WOOD, 0.9); });
def('well', { size: [1.8, 2.4, 1.8], hp: 50, beh: 'fracture', shadow: false, deb: 0xa89070 }, (g) => { g.cyl(0.85, 0.9, 0.9, 12, 0, 0.45, 0, 0xa89070, 0.95); g.box(0.1, 2.2, 0.1, -0.8, 1.1, 0, WOOD, 0.9); g.box(0.1, 2.2, 0.1, 0.8, 1.1, 0, WOOD, 0.9); g.box(1.8, 0.12, 0.12, 0, 2.2, 0, WOOD, 0.9); });
def('tractor', { size: [2.0, 2.6, 3.8], hp: 50, flam: 0.5, beh: 'wreck', tints: [0xc03a2a, 0x3a7a3a, 0x2f5f9a] }, (g) => { g.box(1.0, 1.0, 2.2, 0, 1.2, 0.5, WHITE, 0.5); g.box(1.4, 1.4, 1.2, 0, 1.8, -0.6, WHITE, 0.5); g.box(1.3, 1.0, 1.1, 0, 2.2, -0.6, GLASS, 0.1); g.cyl(0.85, 0.85, 0.45, 14, -0.85, 0.85, -0.9, TIRE, 0.95, 0, 0, Math.PI / 2); g.cyl(0.85, 0.85, 0.45, 14, 0.85, 0.85, -0.9, TIRE, 0.95, 0, 0, Math.PI / 2); g.cyl(0.5, 0.5, 0.3, 12, -0.6, 0.5, 1.3, TIRE, 0.95, 0, 0, Math.PI / 2); g.cyl(0.5, 0.5, 0.3, 12, 0.6, 0.5, 1.3, TIRE, 0.95, 0, 0, Math.PI / 2); g.cyl(0.07, 0.07, 1.2, 6, 0.3, 2.3, 1.2, DARK, 0.5); });
def('radar', { size: [6, 8, 6], hp: 60, beh: 'topple', deb: 0xb8b8b0 }, (g) => { g.box(3, 2.5, 3, 0, 1.25, 0, 0x8a8a7a, 0.7); g.cyl(0.3, 0.3, 3, 8, 0, 4, 0, METAL, 0.4); g.box(5.6, 1.8, 0.15, 0, 6, 0, 0xd8d8d0, 0.5, -0.3); });
def('shed', { size: [4.2, 3.0, 3.2], hp: 35, flam: 0.4, beh: 'fracture', tints: [0x9aa0a4, 0x8a6a45, 0xa8432e, 0x6b7a5a], deb: 0x8a8f94 }, (g) => { g.box(4, 2.4, 3, 0, 1.2, 0, WHITE, 0.6); for (let x = -1.9; x <= 1.9; x += 0.3) g.box(0.05, 2.4, 3.04, x, 1.2, 0, WHITE, 0.6); g.box(4.4, 0.1, 3.4, 0, 2.7, 0, 0x8a8f94, 0.5, 0.12); g.box(0.9, 1.9, 0.05, 0.8, 0.95, 1.52, DARK, 0.8); });
def('pillar', { size: [3, 1, 5], hp: 160, beh: 'fracture', deb: CONC }, (g) => { g.box(3, 1, 5, 0, 0.5, 0, CONC, 0.95); });
def('span', { size: [1, 1, 14], hp: 170, beh: 'fracture', deb: CONC, bigDebris: true }, (g) => { g.box(1, 1, 14, 0, 0.5, 0, CONC, 0.9); g.box(1, 0.06, 13.6, 0, 1.03, 0, 0x5a5854, 0.95); g.box(1, 0.9, 0.3, 0, 1.45, 6.85, 0x6d6a62, 0.6); g.box(1, 0.9, 0.3, 0, 1.45, -6.85, 0x6d6a62, 0.6); });

/* ---- bridges: stone arches, steel truss, concrete girders (geometry built for a nominal 30 m span; scaled to fit) ---- */
const STONE = 0xc4b497, STONE2 = 0xa99a7e, STONE3 = 0xb6a688, ASPH = 0x4b4a48, STEEL = 0x4d6b5e, RAIL = 0x3a3d40;
function extrudeXY(g, pts, depth, col, rough, z = 0, seg = 10) {
  const s = new THREE.Shape(); let first = true;
  for (const p of pts) { if (p.arc) { const [cx, cy, r, a0, a1, cw] = p.arc; s.absarc(cx, cy, r, a0, a1, cw); continue; } if (first) { s.moveTo(p[0], p[1]); first = false; } else s.lineTo(p[0], p[1]); }
  const geo = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: seg }); geo.translate(0, 0, z - depth / 2); geo.computeVertexNormals(); g.add(geo, col, rough);
}
// segmental arch through two springing points (±a, ys) with the crown at yc
function archArc(a, ys, yc) { const f = yc - ys, R = (a * a + f * f) / (2 * f), cy = yc - R, t0 = Math.asin((ys - cy) / R); return { R, cy, t0 }; }
def('span_arch', { size: [30, 11.6, 14.6], hp: 420, beh: 'fracture', deb: STONE, bigDebris: true, shadow: true }, (g) => {
  // local y 0 = river bed (world -6.5); deck at 10.1 (world 3.6)
  const a = 12.4, ys = 4.6, yc = 9.25, A = archArc(a, ys, yc), lo = Q.level === 'bassa';
  extrudeXY(g, [[-15, 0], [-a, 0], [-a, ys], { arc: [0, A.cy, A.R, Math.PI - A.t0, A.t0, true] }, [a, ys], [a, 0], [15, 0], [15, 10.0], [-15, 10.0]], 13.6, STONE, 0.92, 0, lo ? 8 : 16);
  const A2 = archArc(a + 0.6, ys, yc + 0.42);
  for (const s of [-1, 1]) { // voussoir ring, string course, cornice and balustrade on each face
    extrudeXY(g, [[-a - 0.6, ys], { arc: [0, A2.cy, A2.R, Math.PI - A2.t0, A2.t0, true] }, [a + 0.6, ys], [a, ys], { arc: [0, A.cy, A.R, A.t0, Math.PI - A.t0, false] }], 0.3, STONE2, 0.9, s * 6.9, lo ? 8 : 16);
    g.box(30, 0.32, 0.45, 0, 9.86, s * 6.95, STONE3, 0.85); g.box(30, 0.2, 0.55, 0, 4.4, s * 6.95, STONE3, 0.85);
    g.box(30, 0.3, 0.6, 0, 10.45, s * 6.75, STONE3, 0.85); g.box(30, 0.22, 0.55, 0, 11.45, s * 6.75, STONE3, 0.8);
    if (!lo) for (let x = -14.5; x <= 14.5; x += 0.75) g.cyl(0.1, 0.13, 0.78, 6, x, 10.98, s * 6.75, STONE, 0.85);
    else g.box(30, 0.78, 0.25, 0, 10.98, s * 6.75, STONE, 0.85);
    g.box(0.7, 1.5, 0.7, -15, 10.9, s * 6.75, STONE3, 0.85); g.cyl(0.08, 0.08, 4.2, 6, 0, 13.2, s * 6.75, RAIL, 0.5); g.box(0.5, 0.6, 0.5, 0, 15.45, s * 6.75, 0x2a2c2e, 0.3); g.box(0.36, 0.4, 0.36, 0, 15.4, s * 6.75, 0xf2e6b8, 0.2);
  }
  g.box(30, 0.1, 10.2, 0, 10.05, 0, ASPH, 0.95); for (const s of [-1, 1]) g.box(30, 0.25, 1.7, 0, 10.12, s * 5.95, 0x8d877c, 0.9);
});
def('cutwater', { size: [4.6, 10, 18], hp: 400, beh: 'fracture', deb: STONE2, shadow: true }, (g) => {
  for (const s of [-1, 1]) { g.cyl(2.35, 2.35, 3.6, 4, 0, 1.8, s * 6.8, STONE2, 0.95, 0, Math.PI / 4, 0); g.cone(2.35, 1.6, 4, 0, 4.4, s * 6.8, STONE3, 0.9, 0, Math.PI / 4, 0);
    g.cyl(1.3, 1.3, 5.8, 10, 0, 7.1, s * 7.4, STONE, 0.92); g.cyl(1.55, 1.55, 0.35, 12, 0, 10.2, s * 7.4, STONE3, 0.85); }
});
def('span_truss', { size: [30, 9, 14], hp: 300, beh: 'fracture', deb: STEEL, bigDebris: true, shadow: true }, (g) => {
  g.box(30, 1.1, 12.6, 0, 0.55, 0, CONC, 0.9); g.box(30, 0.1, 9.6, 0, 1.4, 0, ASPH, 0.95); for (const s of [-1, 1]) g.box(30, 0.28, 1.4, 0, 1.38, s * 5.5, 0x8d877c, 0.9);
  for (const s of [-1, 1]) { const z = s * 6.6;
    g.box(30, 0.6, 0.5, 0, 1.2, z, STEEL, 0.55); g.box(30, 0.55, 0.55, 0, 8.2, z, STEEL, 0.55);
    for (let k = 0; k <= 6; k++) { const x = -15 + k * 5; g.box(0.4, 7.0, 0.4, x, 4.7, z, STEEL, 0.55); if (k < 6) { const dl = Math.hypot(5, 7), ang = Math.atan2(5, 7) * (k < 3 ? 1 : -1); g.box(0.32, dl, 0.32, x + 2.5, 4.7, z, STEEL, 0.55, 0, 0, ang); } }
    g.box(30, 0.1, 0.1, 0, 2.4, s * 6.25, RAIL, 0.5); }
  for (let k = 0; k <= 6; k++) { const x = -15 + k * 5; g.box(0.3, 0.4, 13.2, x, 8.35, 0, STEEL, 0.55); if (k < 6) for (const s of [-1, 1]) g.box(0.18, 0.18, Math.hypot(5, 13.2), x + 2.5, 8.45, 0, STEEL, 0.55, 0, s * Math.atan2(5, 13.2), 0); }
});
def('pier_conc', { size: [3.4, 9, 12], hp: 420, beh: 'fracture', deb: CONC, shadow: true }, (g) => {
  g.box(3, 8.7, 8, 0, 4.35, 0, CONC, 0.95); for (const s of [-1, 1]) g.cyl(1.5, 1.5, 8.7, 14, 0, 4.35, s * 4, CONC, 0.95); g.box(3.6, 0.9, 12.4, 0, 8.25, 0, 0xa8a49c, 0.9);
});
def('span_girder', { size: [30, 3.4, 15], hp: 260, beh: 'fracture', deb: CONC, bigDebris: true, shadow: true }, (g) => {
  g.box(30, 0.5, 15, 0, 1.15, 0, 0xb2aea6, 0.9); for (const s of [-1, 1]) { g.box(30, 1.9, 3, 0, -0.05, s * 3.6, 0xa8a49c, 0.92); g.box(30, 0.3, 1.6, 0, 1.52, s * 6.6, 0x9d978c, 0.9); }
  g.box(30, 0.1, 10, 0, 1.45, 0, ASPH, 0.95);
  for (const s of [-1, 1]) { const z = s * 7.35; g.box(30, 0.12, 0.12, 0, 2.55, z, 0x9aa0a6, 0.35); g.box(30, 0.08, 0.08, 0, 2.05, z, 0x9aa0a6, 0.35); for (let x = -14.5; x <= 14.5; x += 2) g.box(0.08, 1.0, 0.08, x, 2.15, z, 0x9aa0a6, 0.35); }
  for (const [x, s] of [[-7.5, 1], [7.5, -1]]) { g.cyl(0.09, 0.11, 8.5, 6, x, 5.9, s * 7.0, 0x8a9096, 0.4); g.box(1.6, 0.14, 0.3, x, 10.1, s * 6.3, 0x8a9096, 0.4); g.box(0.7, 0.16, 0.36, x, 10.0, s * 5.6, 0xf0f0e8, 0.2); }
});
def('pier_twin', { size: [3.2, 8, 12], hp: 400, beh: 'fracture', deb: CONC, shadow: true }, (g) => {
  for (const s of [-1, 1]) g.cyl(1.05, 1.15, 6.6, 16, 0, 3.3, s * 3.6, 0xa8a49c, 0.92); g.box(3.2, 1.3, 11.8, 0, 7.0, 0, 0xa09a90, 0.9); g.box(2.6, 0.25, 11.0, 0, 7.75, 0, 0x6a6660, 0.8);
});

def('embank', { size: [1.4, 1, 1], hp: 200, beh: 'fracture', shadow: true, deb: 0xb3ab9a }, (g) => { g.box(1.4, 1, 1, 0, 0.5, 0, 0xb3ab9a, 0.95); });
def('market_awning', { size: [4, 0.4, 2], hp: 6, flam: 1, beh: 'burn', shadow: true, tints: [0xd9483b, 0x2f7fb8, 0xe8c040, 0x3f9a5a, 0xf0ece0] }, (g) => { g.box(4, 0.06, 2, 0, 0.2, 1, WHITE, 0.95, 0.25); for (let x = -1.9; x <= 1.9; x += 0.5) g.box(0.25, 0.07, 2.02, x, 0.21, 1, 0xf6f3ea, 0.95, 0.25); });
def('solar', { size: [2.2, 1.4, 1.4], hp: 8, beh: 'fracture', shadow: false, deb: 0x30405a }, (g) => { g.box(2, 0.05, 1.2, 0, 1.0, 0, 0x1e2c48, 0.15, -0.6); g.cyl(0.35, 0.35, 1.5, 12, 0, 1.4, -0.5, 0xdddddd, 0.5, 0, 0, Math.PI / 2); g.box(0.06, 1, 0.06, -0.9, 0.5, 0.4, METAL, 0.5); g.box(0.06, 1, 0.06, 0.9, 0.5, 0.4, METAL, 0.5); });
def('stairhouse', { size: [3.2, 2.8, 3.2], hp: 40, beh: 'fracture', deb: 0xc8bba0 }, (g) => { g.box(3.2, 2.6, 3.2, 0, 1.3, 0, 0xffffff, 0.9); g.box(1, 2, 0.06, 0, 1.0, 1.61, 0x3a3028, 0.7); g.box(3.4, 0.15, 3.4, 0, 2.65, 0, 0xd0c8b8, 0.9); });
def('hangar', { size: [22, 10, 30], hp: 300, beh: 'fracture', deb: 0x9aa0a4 }, (g) => { const a = new THREE.CylinderGeometry(11, 11, 30, 24, 1, false, 0, Math.PI); g.add(a, 0xb0b4b0, 0.5, 0, 0, 0, Math.PI / 2, 0, Math.PI / 2, 1, 1, 0.9); g.box(20, 8, 0.2, 0, 4, 15, 0x7a7e80, 0.6); });
def('balcony', { size: [3, 1.2, 1.3], hp: 8, beh: 'fracture', shadow: true, deb: 0xbdb4a4 }, (g) => { g.box(3, 0.18, 1.3, 0, 0.09, 0, 0xd8d0c0, 0.9); for (let x = -1.4; x <= 1.41; x += 0.35) g.box(0.04, 0.95, 0.04, x, 0.6, 0.6, 0x3a3a3a, 0.5); g.box(3, 0.05, 0.06, 0, 1.08, 0.6, 0x3a3a3a, 0.5); g.box(0.05, 0.05, 1.2, -1.48, 1.08, 0, 0x3a3a3a, 0.5); g.box(0.05, 0.05, 1.2, 1.48, 1.08, 0, 0x3a3a3a, 0.5); });
// vegetation (two parts: trunk + foliage)
def('palm', { size: [8, 1, 8], hp: 12, flam: 0.4, beh: 'tree', shadow: true, veg: 'palm' }, null);
def('tree', { size: [6, 1, 6], hp: 14, flam: 0.5, beh: 'tree', shadow: true, veg: 'tree', flora: 'broad', vs: [2.5, 1.05] }, null); /* the plain tree of the maps is a broadleaf: its old measures (crown radius, height) are turned into the new ones */
for (const sp in SPECIES) if (!SPECIES[sp].shrub) def('tree_' + sp, { size: [6, 1, 6], hp: 14, flam: sp === 'dead' ? 0.7 : 0.45, beh: 'tree', shadow: true, veg: 'tree2', sp, flora: sp }, null);
export const TYPES = T;

/* vegetation geometry */

def('suv', { size: [1.92, 1.8, 4.75], hp: 40, flam: 0.7, beh: 'wreck', boom: 0.2, tints: CARCOLS }, (g) => {
  carKit(g, { L: 4.75, W: 1.9, r: 0.38, wb: 2.82, sill: 0.36, belt: 1.12, roof: 1.76, zA: 0.98, zB: 0.36, zC: -1.92, zD: -2.2, hood: 1.02, deck: 1.1, fl: 0.82, cw: 0.3, rim: 0x8a8e92 });
  g.box(1.5, 0.04, 1.8, 0, 1.8, -0.5, PLAST, 0.6); for (const s of [-1, 1]) g.box(0.05, 0.06, 1.9, s * 0.72, 1.79, -0.5, 0x9a9ea2, 0.3); // roof rails
});
def('truck_civ', { size: [2.5, 3.4, 8.2], hp: 75, flam: 0.5, beh: 'wreck', boom: 0.1, tints: [0xd8d4c8, 0x9a3a2a, 0x2f5a8a, 0xd8b030, 0x5a6a48, 0xeeeeea] }, (g) => {
  g.box(2.4, 2.1, 2.0, 0, 1.55, 3.0, WHITE, 0.4); g.box(2.3, 0.8, 0.06, 0, 2.05, 4.01, GLASS, 0.06); g.box(2.0, 0.4, 7.8, 0, 0.75, 0, DARK, 0.8);
  g.box(2.5, 2.6, 5.6, 0, 2.25, -1.1, 0xc8c2b4, 0.7); wheels(g, [-1.05, 1.05], [3.0, -1.6, -2.9], 0.48, 0.34);
});
def('taxi', { size: [1.82, 1.6, 4.55], hp: 35, flam: 0.7, beh: 'wreck', boom: 0.25, tints: [0xe8c020, 0xf2f2ee, 0xe0b818] }, (g) => {
  carKit(g, { L: 4.55, W: 1.8, r: 0.32, wb: 2.7, belt: 0.9, roof: 1.44, zA: 0.82, zB: 0.12, zC: -0.95, zD: -1.48, hood: 0.78, deck: 0.94, fl: 0.6 });
  g.box(0.62, 0.16, 0.24, 0, 1.55, -0.3, 0xf6f0d0, 0.3); g.box(0.64, 0.04, 0.26, 0, 1.47, -0.3, PLAST, 0.5); for (const s of [-1, 1]) g.box(0.012, 0.12, 1.2, s * 0.905, 0.72, 0.1, PLAST, 0.5);
});
def('wagon', { size: [1.82, 1.5, 4.7], hp: 35, flam: 0.7, beh: 'wreck', boom: 0.25, tints: CARCOLS }, (g) => {
  carKit(g, { L: 4.7, W: 1.8, r: 0.32, wb: 2.75, belt: 0.92, roof: 1.48, zA: 0.86, zB: 0.18, zC: -1.95, zD: -2.2, hood: 0.8, deck: 0.96, fl: 0.6, cw: 0.26 });
  for (const s of [-1, 1]) g.box(0.04, 0.05, 2.0, s * 0.74, 1.52, -0.9, 0x9a9ea2, 0.3);
});
def('minibus', { size: [2.0, 2.5, 6.0], hp: 55, flam: 0.6, beh: 'wreck', boom: 0.2, tints: [0xf2f2ee, 0xe8d9a0, 0x5e8fb0, 0xd8d8d0, 0xcfa15a] }, (g) => {
  const L = 6.0, W = 2.0;
  extrudeSide(g, [[-L / 2, 0.42], [-1.9 - 0.43, 0.34], { arch: [-1.9, 0.39, 0.43] }, [1.9 - 0.43, 0.34], { arch: [1.9, 0.39, 0.43] }, [L / 2 - 0.08, 0.36], [L / 2, 0.8], [L / 2 - 0.25, 1.1], [L / 2 - 0.95, 2.4], [L / 2 - 1.15, 2.5], [-L / 2 + 0.06, 2.5], [-L / 2, 2.42]], true, W, WHITE, 0.32);
  const sl = Math.hypot(0.7, 1.3), ang = Math.atan2(0.7, 1.3); g.box(W - 0.2, sl - 0.1, 0.04, 0, 1.75, L / 2 - 0.6, GLASS, 0.05, -ang, 0, 0);
  for (const s of [-1, 1]) { g.box(0.03, 0.62, L - 1.5, s * (W / 2 + 0.01), 1.85, -0.3, GLASS, 0.05); for (let k = 0; k < 4; k++) g.box(0.035, 0.64, 0.08, s * (W / 2 + 0.012), 1.85, 1.9 - k * 1.2, WHITE, 0.3); g.box(0.36, 0.14, 0.06, s * (W / 2 - 0.3), 0.95, L / 2 - 0.02, LITE, 0.08); g.box(0.16, 0.5, 0.05, s * (W / 2 - 0.12), 1.05, -L / 2 - 0.01, TAIL, 0.2); g.box(0.16, 0.22, 0.08, s * (W / 2 + 0.07), 1.7, 2.2, PLAST, 0.5); }
  g.box(W - 0.04, 0.2, 0.12, 0, 0.45, L / 2 - 0.02, PLAST, 0.75); g.box(W - 0.04, 0.2, 0.12, 0, 0.45, -L / 2 + 0.02, PLAST, 0.75); g.box(W * 0.5, 0.16, 0.05, 0, 0.72, L / 2 + 0.01, PLAST, 0.6);
  rimWheels(g, [-(W / 2 - 0.15), W / 2 - 0.15], [1.9, -1.9], 0.36, 0.25, 0x9a9ea2);
});
def('moto', { size: [0.7, 1.75, 2.0], hp: 10, flam: 0.8, beh: 'wreck', shadow: false, tints: [0xb02a22, 0x1f1f22, 0x2f5a8a, 0xe8e8e4, 0x3f3f3a] }, (g) => {
  g.cyl(0.31, 0.31, 0.1, 12, 0, 0.31, 0.68, TIRE, 0.9, 0, 0, Math.PI / 2); g.cyl(0.31, 0.31, 0.12, 12, 0, 0.31, -0.68, TIRE, 0.9, 0, 0, Math.PI / 2);
  g.box(0.28, 0.34, 1.0, 0, 0.62, 0, WHITE, 0.35); g.box(0.24, 0.12, 0.6, 0, 0.85, -0.2, DARK, 0.7); g.box(0.6, 0.05, 0.05, 0, 1.05, 0.55, METAL, 0.3);
  g.cyl(0.075, 0.06, 0.62, 5, 0.13, 0.78, 0.05, 0x2a2a30, 0.9, 1.1, 0, 0); g.cyl(0.075, 0.06, 0.62, 5, -0.13, 0.78, 0.05, 0x2a2a30, 0.9, 1.1, 0, 0);
  g.cyl(0.17, 0.15, 0.56, 6, 0, 1.2, -0.1, 0x6a7480, 0.9, -0.35, 0, 0); g.cyl(0.05, 0.05, 0.55, 5, 0.2, 1.2, 0.2, 0x6a7480, 0.9, 1.0, 0, 0); g.cyl(0.05, 0.05, 0.55, 5, -0.2, 1.2, 0.2, 0x6a7480, 0.9, 1.0, 0, 0);
  g.sph(0.13, 0, 1.6, 0.0, 0x1c1c1e, 0.3);
});
def('bicycle', { size: [0.6, 1.75, 1.8], hp: 4, flam: 0.2, beh: 'fracture', shadow: false, tints: [0xffffff] }, (g) => {
  for (const z of [0.55, -0.55]) g.add(new THREE.TorusGeometry(0.33, 0.025, 5, 14), TIRE, 0.9, 0, 0.35, z, 0, Math.PI / 2, 0);
  g.cyl(0.02, 0.02, 1.0, 4, 0, 0.6, 0, METAL, 0.4, Math.PI / 2.4, 0, 0); g.cyl(0.02, 0.02, 0.6, 4, 0, 0.62, -0.25, METAL, 0.4, 0.3, 0, 0);
  g.cyl(0.07, 0.06, 0.6, 5, 0.1, 0.72, -0.05, 0x3a3a40, 0.9, 0.6, 0, 0); g.cyl(0.07, 0.06, 0.6, 5, -0.1, 0.72, -0.05, 0x3a3a40, 0.9, -0.3, 0, 0);
  g.cyl(0.16, 0.14, 0.55, 6, 0, 1.2, 0.05, 0x8a6a4a, 0.9, -0.4, 0, 0); g.sph(0.11, 0, 1.6, 0.2, 0xc09070, 0.7); g.sph(0.115, 0, 1.63, 0.18, 0x222222, 0.7, 1, 0.6, 1);
});
def('pitch', { size: [70, 0.3, 108], hp: 1e9, beh: 'none', shadow: false, fixed: true, deb: 0x4f7a3a }, (g) => {
  g.box(70, 0.16, 108, 0, 0.08, 0, 0x4d7a3c, 1); for (let k = -5; k <= 5; k += 2) g.box(70, 0.165, 9.8, 0, 0.082, k * 9.8, 0x598845, 1);
  const L = (w, d, x, z) => g.box(w, 0.17, d, x, 0.09, z, 0xf2f2ea, 0.9);
  L(64, 0.14, 0, 50); L(64, 0.14, 0, -50); L(0.14, 100, 32, 0); L(0.14, 100, -32, 0); L(64, 0.14, 0, 0); g.add(new THREE.TorusGeometry(9.15, 0.07, 3, 40), 0xf2f2ea, 0.9, 0, 0.09, 0, Math.PI / 2, 0, 0);
  for (const s of [-1, 1]) { L(40, 0.14, 0, s * 33.5); L(0.14, 16.5, 20, s * 41.75); L(0.14, 16.5, -20, s * 41.75); }
});
def('goal', { size: [7.4, 2.5, 2.2], hp: 15, beh: 'fracture', shadow: true, deb: WHITE }, (g) => { g.cyl(0.06, 0.06, 2.44, 6, -3.66, 1.22, 0, WHITE, 0.4); g.cyl(0.06, 0.06, 2.44, 6, 3.66, 1.22, 0, WHITE, 0.4); g.cyl(0.06, 0.06, 7.4, 6, 0, 2.44, 0, WHITE, 0.4, 0, 0, Math.PI / 2); g.box(7.3, 2.4, 0.02, 0, 1.2, -1.8, 0xdddddd, 0.9); });
def('stands', { size: [46, 8, 10], hp: 300, beh: 'fracture', bigDebris: true, deb: CONC, tints: [0xb02a22, 0x2f5a8a, 0xd8b030, 0x3f7a4a] }, (g) => {
  for (let k = 0; k < 6; k++) { g.box(46, 1.25, 10 - k * 1.6, 0, 0.62 + k * 1.25, k * 0.8, CONC, 0.95); g.box(45, 0.45, 0.5, 0, 1.42 + k * 1.25, -5 + k * 1.6 + 0.6, WHITE, 0.6); }
  for (let x = -22; x <= 22; x += 11) g.cyl(0.18, 0.18, 9, 6, x, 4.5, 4.6, METAL, 0.5); g.box(47, 0.3, 7, 0, 9, 2.5, 0xd8d8d4, 0.5, -0.12);
});
def('fountain', { size: [9, 2.4, 9], hp: 90, beh: 'fracture', deb: CONC }, (g) => { g.cyl(4.5, 4.6, 0.7, 24, 0, 0.35, 0, CONC, 0.9); g.cyl(4.1, 4.1, 0.1, 24, 0, 0.66, 0, 0x4a7a86, 0.1); g.cyl(0.6, 0.8, 1.6, 10, 0, 1.4, 0, CONC, 0.9); g.cyl(1.4, 0.4, 0.3, 14, 0, 2.2, 0, CONC, 0.9); });
def('ammo_crates', { size: [2.6, 1.9, 2.6], hp: 14, flam: 0.9, beh: 'explode', boom: 1, blast: 7, ammo: 1, shadow: false, deb: 0x4a5236 }, (g) => {
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) g.box(1.15, 0.55, 0.62, -0.6 + j * 1.2, 0.28 + i * 0.58, rr(-0.3, 0.3), 0x4f5838, 0.8); g.box(1.2, 0.6, 1.2, 0.6, 0.3, 0.8, 0x5a5a40, 0.8); g.cyl(0.25, 0.25, 1.1, 8, -0.7, 0.55, 0.9, 0x3c4630, 0.6);
});
def('ammo_bunker', { size: [11, 4.4, 18], hp: 320, beh: 'explode', blast: 18, ammo: 3, deb: CONC, bigDebris: true }, (g) => {
  g.add(new THREE.CylinderGeometry(5.2, 5.2, 18, 20, 1, false, -Math.PI / 2, Math.PI), 0x9a9688, 0.95, 0, -0.8, 0, Math.PI / 2, 0, 0); g.box(10.6, 4.6, 0.6, 0, 1.6, 9.0, CONC, 0.95);
  g.box(3.2, 3.0, 0.2, 0, 1.5, 9.32, 0x4a4f3a, 0.6); g.add(new THREE.CylinderGeometry(5.6, 5.6, 17, 20, 1, false, -Math.PI / 2, Math.PI), 0x8a7a5a, 1, 0, -1.2, -0.6, Math.PI / 2, 0, 0);
});
// hardened aircraft shelter: concrete arch under a sand berm, flat front face with two sliding blast doors
def('shelter', { size: [27, 13, 42], hp: 1e6, beh: 'fracture', deb: 0x8f8a7e, bigDebris: true }, (g) => {
  g.add(new THREE.CylinderGeometry(13.4, 13.4, 36, 28, 1, false, -Math.PI / 2, Math.PI), 0xa49a86, 1, 0, -0.6, -1.6, Math.PI / 2, 0, 0);
  g.add(new THREE.CylinderGeometry(12.6, 12.6, 38.6, 28, 1, false, -Math.PI / 2, Math.PI), 0x9a958a, 0.95, 0, 0, 0, Math.PI / 2, 0, 0);
  g.box(26, 12.4, 1.4, 0, 6.2, 19.6, 0x8c887e, 0.95); g.box(26.4, 1.2, 2.2, 0, 12.6, 19.6, 0x7e7a70, 0.95);
  for (const s of [-1, 1]) g.box(11.8, 9.4, 0.5, s * 6.1, 4.7, 20.5, 0x5e6256, 0.55);
  g.box(0.5, 9.4, 0.7, 0, 4.7, 20.6, 0x3e403a, 0.6); g.box(24, 0.6, 1.6, 0, 0.3, 21.2, 0x6a6860, 0.9);
  g.box(4.2, 3.2, 3, 0, 1.6, -20.4, CONC, 0.95);
});
// missile silo: hexagonal concrete apron, armoured collar and a sliding lid on rails, sensor masts
def('silo_pad', { size: [20, 4, 20], hp: 1e6, beh: 'fracture', deb: CONC, bigDebris: true }, (g) => {
  g.cyl(9.6, 10.2, 0.8, 6, 0, 0.4, 0, 0xa09e96, 0.95); g.cyl(3.8, 4.1, 1.5, 28, 0, 1.15, 0, 0x8c8a82, 0.9);
  g.cyl(3.1, 3.1, 0.55, 28, 0, 2.05, 0, 0x55604f, 0.6); g.cyl(0.7, 0.7, 0.3, 12, 0, 2.45, 0, 0x4a5246, 0.5);
  for (const s of [-1, 1]) g.box(0.6, 0.7, 10, s * 3.4, 0.95, 4.2, 0x6c6c66, 0.7);
  g.box(7.8, 0.5, 1.2, 0, 1.1, 8.6, 0x6c6c66, 0.7);
  for (const s of [-1, 1]) { g.cyl(0.13, 0.13, 6, 6, s * 7.2, 3, -5.8, METAL, 0.5); g.box(0.8, 0.5, 0.3, s * 7.2, 6.1, -5.8, 0xd8d8d0, 0.5); }
  g.box(2, 1.5, 1.4, -6.6, 0.75, 6.2, 0x5a6250, 0.7);
});
// frigate: grey hull and bow, superstructure with bridge, mast and radar, funnel, gun, missile cells, hangar
def('warship', { size: [16, 30, 126], hp: 520, beh: 'wreck', sink: true, deb: 0x5a6068, bigDebris: true, tints: [0x6c747c, 0x5f676f, 0x767e84] }, (g) => {
  g.box(14, 8, 104, 0, 0, -6, WHITE, 0.6); g.cone(7, 20, 4, 0, 0, 56, WHITE, 0.6, Math.PI / 2, Math.PI / 4, 0);
  g.box(13.6, 0.3, 103, 0, 4.1, -6, 0x4a4e52, 0.9); g.box(14.1, 0.5, 104.2, 0, -1.9, -6, 0x2e3236, 0.8);
  g.box(11, 7, 26, 0, 7.6, -10, WHITE, 0.6); g.box(8.4, 4, 11, 0, 13, -4, WHITE, 0.6); g.box(8, 1, 0.3, 0, 13.6, 1.6, GLASS, 0.1);
  g.cyl(0.45, 0.7, 13, 8, 0, 21.5, -7, 0x55595e, 0.5); g.box(5.5, 0.35, 0.35, 0, 24.5, -7, 0x55595e, 0.5); g.box(3.4, 1.5, 0.6, 0, 27.6, -7, 0xd8dcdc, 0.5); g.sph(1.1, 0, 17.4, -1.5, 0xe8e8e4, 0.5);
  g.cyl(2.2, 2.7, 6.5, 12, 0, 13.5, -19, 0x3a3e42, 0.6);
  g.cyl(2.1, 2.5, 1.7, 16, 0, 5.05, 30, WHITE, 0.5); g.cyl(0.22, 0.22, 7, 8, 0, 5.4, 34.5, 0x3a3e42, 0.5, Math.PI / 2, 0, 0);
  g.box(6.4, 1.1, 8.5, 0, 4.7, 19, 0x50565c, 0.7); for (let i = 0; i < 4; i++) g.box(5.8, 0.08, 0.15, 0, 5.27, 15.6 + i * 2.2, 0x2a2e30, 0.8);
  g.box(11, 5.5, 14, 0, 6.8, -30, WHITE, 0.6); g.box(13, 0.4, 18, 0, 4.4, -47, 0x3e4246, 0.9);
  // bridge windows, radars, close-in guns, missile cells, boats, rails, helicopter deck markings, anchors and the waterline
  for (const s of [-1, 1]) { g.box(0.3, 1, 9, s * 4.25, 13.6, -4, GLASS, 0.1); for (let i = 0; i < 9; i++) g.box(0.15, 0.7, 0.9, s * 5.55, 8.6, -20 + i * 2.4, 0x1a1e22, 0.3);
    g.box(1.6, 1.3, 5.5, s * 5.6, 5.4, -14, 0xd8582a, 0.7); g.cyl(0.08, 0.08, 3, 6, s * 6.3, 6.4, -14, 0x55595e, 0.5, 0, 0, s * 0.6);                    // boat on its davit
    for (let i = 0; i < 40; i++) g.box(0.06, 1.0, 0.06, s * 6.75, 4.75, -55 + i * 2.6, 0x8a9096, 0.6); g.box(0.05, 0.05, 102, s * 6.75, 5.25, -5, 0x8a9096, 0.6); // guard rail
    g.box(0.4, 1.6, 1.2, s * 6.2, 2.6, 46, 0x2a2c2e, 0.7); g.cyl(0.9, 0.9, 2.2, 10, s * 3.5, 6.0, -24, 0xe8e8e4, 0.5); g.cyl(0.07, 0.07, 1.6, 6, s * 3.5, 7.4, -23.2, 0x2a2a2a, 0.5, 1.0, 0, 0);  // anchor, close-in gun
    for (let i = 0; i < 4; i++) g.cyl(0.35, 0.35, 5.5, 8, s * 3.6, 9.6, -33 + i * 0.01 + (i % 2) * 2.2, 0x50565c, 0.6, Math.PI / 2 - 0.35, s * (0.5 + Math.floor(i / 2) * 0.4), 0); } // anti-ship missile canisters
  for (let ix = 0; ix < 4; ix++) for (let iz = 0; iz < 4; iz++) g.box(1.2, 0.08, 1.6, -2.25 + ix * 1.5, 5.3, 16.2 + iz * 1.9, 0x7a8086, 0.6);                 // vertical-launch hatches
  g.box(4.6, 2.6, 0.5, 0, 18.2, -7, 0x9a9ea0, 0.5, 0.2); g.cyl(1.5, 1.5, 0.25, 14, 0, 26.2, -7, 0x9a9ea0, 0.5); g.cyl(0.03, 0.03, 9, 4, 0, 28, -9, 0x2a2a2a, 0.5, 0.25, 0, 0);
  g.box(2.2, 3, 2.2, 0, 16.5, -19, 0x2a2c2e, 0.7); for (let i = 0; i < 3; i++) g.box(4.5, 0.12, 0.12, 0, 21 + i * 1.2, -7, 0x55595e, 0.5);
  g.cyl(4.6, 4.6, 0.06, 24, 0, 4.63, -47, 0xe8e4c0, 0.6); g.cyl(4.2, 4.2, 0.07, 24, 0, 4.63, -47, 0x3e4246, 0.9); g.box(0.4, 0.07, 5, 0, 4.66, -47, 0xe8e4c0, 0.6); g.box(3, 0.07, 0.4, 0, 4.66, -47, 0xe8e4c0, 0.6);
  g.box(14.15, 1.2, 104.3, 0, -0.9, -6, 0x5a1c18, 0.8); g.box(0.2, 2.2, 5, 0, 3.4, -57.9, 0xf2f2ee, 0.6);
});
// aircraft carrier: hull, flight deck with markings and parked jets, island superstructure on the starboard side
def('carrier', { size: [42, 46, 310], hp: 1e7, beh: 'fracture', deb: 0x5a6068, bigDebris: true, tints: [0x6a7078] }, (g) => {
  g.box(36, 16, 280, 0, 2, -6, WHITE, 0.6); g.cone(18, 34, 4, 0, 2, 150, WHITE, 0.6, Math.PI / 2, Math.PI / 4, 0);
  g.box(42, 1.2, 306, 0, 10.6, -2, 0x3c4044, 0.85); g.box(0.6, 0.05, 280, -4, 11.25, -2, 0xe8e4c0, 0.6); g.box(0.4, 0.05, 160, 8, 11.25, 40, 0xe8e4c0, 0.6, 0, -0.16, 0);
  for (let z = -140; z < 150; z += 12) g.box(0.4, 0.05, 6, 0, 11.25, z, 0xf0f0f0, 0.6);
  g.box(9, 16, 34, 15, 19, -30, WHITE, 0.6); g.box(7, 5, 14, 15, 29.5, -26, WHITE, 0.6); g.box(7.2, 1, 0.3, 15, 30, -18.9, GLASS, 0.1);
  g.cyl(0.6, 0.9, 16, 8, 15, 40, -30, 0x55595e, 0.5); g.box(6, 0.4, 0.4, 15, 44, -30, 0x55595e, 0.5); g.box(4, 2, 0.6, 15, 47, -30, 0xd8dcdc, 0.5); g.sph(1.6, 15, 36, -36, 0xe8e8e4, 0.5);
  for (let k = 0; k < 6; k++) { const x = -12 + (k % 2) * 8, z = 60 + Math.floor(k / 2) * 22; g.box(1.6, 1.4, 14, x, 12, z, 0x7a8288, 0.5); g.box(11, 0.3, 4, x, 12, z + 1, 0x7a8288, 0.5); g.box(0.3, 2.4, 2.4, x, 13.4, z - 6, 0x7a8288, 0.5); }
  for (let k = 0; k < 4; k++) { const z = -100 + k * 18; g.box(1.6, 1.4, 14, 8, 12, z, 0x7a8288, 0.5); g.box(11, 0.3, 4, 8, 12, z + 1, 0x7a8288, 0.5); g.box(0.3, 2.4, 2.4, 8, 13.4, z - 6, 0x7a8288, 0.5); }
  // deck-edge lifts, catwalks, island windows and radars, catapult tracks, arrestor wires, tractors, hull number, waterline
  for (const [x, z] of [[21.5, 30], [21.5, -75], [-21.5, -40]]) { g.box(9, 1, 22, x + Math.sign(x) * 3, 10.5, z, 0x45494d, 0.85); g.box(8.4, 0.06, 0.4, x + Math.sign(x) * 3, 11.05, z, 0xd8c020, 0.6); }
  for (const s of [-1, 1]) { g.box(1.6, 0.3, 270, s * 21.8, 8.6, -6, 0x3a3e42, 0.8); for (let i = 0; i < 44; i++) g.box(0.08, 1.2, 0.08, s * 22.5, 9.3, -138 + i * 6.2, 0x8a9096, 0.6);
    g.box(0.5, 0.06, 95, s * 5 - 2, 11.26, 92, 0x202224, 0.7, 0, s * 0.03, 0); g.box(36.1, 2.4, 0.4, 0, -4.8, -146 + (s > 0 ? 0 : 280), 0x5a1c18, 0.8); }
  for (let i = 0; i < 4; i++) g.box(30, 0.06, 0.18, -3, 11.26, -92 + i * 11, 0x1a1a1a, 0.6, 0, -0.16, 0);
  for (let i = 0; i < 8; i++) g.box(0.3, 1.1, 2.6, 19.56, 30, -31 + i * 1.5 - 1, GLASS, 0.1); g.box(7.2, 1, 0.3, 15, 30, -33.1, GLASS, 0.1);
  g.box(5.5, 3.2, 0.5, 15, 41, -30, 0x9a9ea0, 0.5, 0.2); g.cyl(2.2, 2.2, 0.3, 14, 15, 49, -30, 0x9a9ea0, 0.5); g.cyl(1.8, 2.2, 5, 10, 15, 30, -40, 0x2e3236, 0.6); g.box(0.3, 6, 12, 19.56, 20, -30, 0xf2f2ee, 0.6);
  for (const [x, z] of [[-6, 20], [3, -20], [12, 5]]) { g.box(1.8, 1.0, 3.2, x, 11.7, z, 0xd8c020, 0.6); g.box(1.4, 0.6, 1.2, x, 12.4, z - 0.6, 0x2a2c2e, 0.7); }
  g.box(36.15, 2.2, 280.2, 0, -5.2, -6, 0x5a1c18, 0.8);
});
def('crane', { size: [9, 46, 9], core: 2.4, hp: 240, beh: 'topple', deb: 0xd8a020 }, (g) => { lattice(g, 4, 36, 0xd8a020, 4, 9); g.box(2.2, 2.2, 44, 0, 37, 12, 0xd8a020, 0.5); g.box(3, 3, 6, 0, 36.5, -9, CONC, 0.9); g.box(2.6, 2.4, 2.6, 0, 34.5, 1.5, 0xe8e6de, 0.4); g.cyl(0.05, 0.05, 20, 4, 0, 27, 30, METAL, 0.4); g.box(1.5, 0.8, 2.4, 0, 17, 30, 0x3a3a3a, 0.6); });
def('ship', { size: [22, 16, 130], hp: 1200, beh: 'wreck', sink: true, deb: 0x50585e, bigDebris: true, tints: [0x3a4a5a, 0x6a2a22, 0x2a3a2a] }, (g) => {
  g.box(22, 9, 120, 0, 0.5, 0, WHITE, 0.6); g.cone(11, 14, 4, 0, 0.5, 66, WHITE, 0.6, Math.PI / 2, Math.PI / 4, 0); g.box(21.6, 0.4, 119, 0, 5.1, 0, 0x7a2a22, 0.9);
  g.box(18, 10, 12, 0, 10, -50, 0xe8e6de, 0.6); g.box(16, 0.8, 0.3, 0, 13, -43.9, GLASS, 0.1); g.cyl(1.6, 1.8, 7, 10, 0, 18, -54, 0x2a2a2a, 0.6);
  const cc = [0xa8432e, 0x2f5f8a, 0x3f7a4a, 0xc8a040, 0x8a8a8a, 0x6a3a5a]; for (let z = -38; z < 52; z += 6.4) for (let x = -7.5; x <= 7.5; x += 2.5) for (let y = 0; y < ri(1, 4); y++) g.box(2.4, 2.5, 6.06, x, 6.6 + y * 2.55, z, pick(cc), 0.7);
});
def('plane', { size: [28, 7, 26], hp: 60, flam: 0.95, beh: 'wreck', boom: 0.9, deb: 0x9aa0a4, tints: [0x9aa0a4, 0x6a7058, 0xc8ccc8] }, (g) => {
  g.cyl(1.4, 1.2, 22, 14, 0, 2.6, 0, WHITE, 0.4, Math.PI / 2, 0, 0); g.cone(1.4, 4, 14, 0, 2.6, 13, WHITE, 0.4, Math.PI / 2, 0, 0); g.box(28, 0.4, 5, 0, 2.4, 1, WHITE, 0.4); g.box(10, 0.3, 3, 0, 3.2, -9.5, WHITE, 0.4); g.box(0.4, 5, 3.6, 0, 5.2, -9.2, WHITE, 0.4);
  g.box(1.9, 0.9, 3.4, 0, 3.4, 10, GLASS, 0.06); for (const x of [-6, 6]) g.cyl(0.8, 0.8, 3.4, 10, x, 1.7, 2, 0x5a5e60, 0.4, Math.PI / 2, 0, 0); for (const [x, z] of [[0, 9], [-2.6, 0], [2.6, 0]]) g.cyl(0.4, 0.4, 0.3, 8, x, 0.4, z, TIRE, 0.9, 0, 0, Math.PI / 2);
});
def('chimney', { size: [5, 64, 5], core: 2.2, hp: 280, beh: 'topple', deb: 0xa05040 }, (g) => { g.cyl(1.7, 2.4, 64, 16, 0, 32, 0, 0xb8a894, 0.95); for (let k = 0; k < 3; k++) g.cyl(1.78 - k * 0.02, 1.78, 3, 16, 0, 56 - k * 7, 0, 0xb03a2a, 0.8); });
def('fir', { size: [4.5, 14, 4.5], core: 0.4, hp: 30, flam: 0.75, beh: 'topple', deb: 0x2f4a2a, shadow: true, flora: 'fir', vs: [14, 14], tints: [0xffffff, 0xe8f0e8, 0xd8e0d0] }, (g) => {
  g.cyl(0.18, 0.28, 3, 6, 0, 1.5, 0, 0x5a4434, 0.95); for (let k = 0; k < 5; k++) g.cone(2.2 - k * 0.38, 3.6, 9, 0, 3 + k * 2.1, 0, k % 2 ? 0x2c4a2e : 0x34553a, 0.95); g.cone(1.3, 1.0, 9, 0, 10.6, 0, 0x4a6a48, 0.9); /* the leader: this year's lighter growth, not a cap of snow in midsummer */
});
def('pipe', { size: [1.6, 1.6, 30], hp: 60, flam: 0.6, beh: 'explode', blast: 7, deb: METAL }, (g) => { g.cyl(0.7, 0.7, 30, 12, 0, 0.9, 0, 0xa8aca8, 0.4, Math.PI / 2, 0, 0); for (const z of [-12, 0, 12]) g.box(1.6, 0.9, 0.4, 0, 0.45, z, CONC, 0.9); });
def('streetlight', { size: [0.5, 9, 2.4], core: 0.2, hp: 12, beh: 'topple', shadow: false, deb: METAL }, (g) => { g.cyl(0.09, 0.13, 9, 6, 0, 4.5, 0, 0x6a6e70, 0.5); g.box(0.1, 0.1, 2.2, 0, 8.9, 1.1, 0x6a6e70, 0.5); g.box(0.4, 0.15, 0.7, 0, 8.8, 2.1, 0xf8f0d8, 0.3); });
def('boulder', { size: [3, 2.2, 3], hp: 900, beh: 'fracture', deb: 0x8a8076, shadow: true, tints: [0xffffff, 0xe8e0d8, 0xd8d0c4, 0xf0e4d4] }, (g) => { g.add(chunkGeo(3, 0.3, 0.7), WHITE, 0.95, 0, 0.9, 0, 0, 0, 0, 3, 2.2, 3); });
def('tree_pot', { size: [1.6, 1.0, 1.6], hp: 30, beh: 'fracture', deb: CONC }, (g) => { g.box(1.5, 0.9, 1.5, 0, 0.45, 0, CONC, 0.9); });


const gableGeo = (() => { const s = new THREE.Shape(); s.moveTo(-0.54, 0); s.lineTo(0.54, 0); s.lineTo(0, 1); s.lineTo(-0.54, 0); const e = new THREE.ExtrudeGeometry(s, { depth: 1.06, bevelEnabled: false }); e.translate(0, 0, -0.53); return e; })();
// Roofs: three shapes (two slopes with gable ends, four slopes hipped at the ends, one slope for a lean-to) and six coverings.
// The shape is a unit solid stretched over the house; the covering is drawn by the roof material in real metres.
const hipGeo = (() => { const x = 0.54, z = 0.53, r = 0.2, P = [-x, 0, -z, x, 0, -z, x, 0, z, -x, 0, z, 0, 1, -r, 0, 1, r], F = [[0, 4, 1], [1, 4, 5], [1, 5, 2], [2, 5, 3], [3, 5, 4], [3, 4, 0], [0, 1, 2], [0, 2, 3]], v = [];
  for (const f of F) for (const i of f) v.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(v.length / 3 * 2), 2)); g.computeVertexNormals(); return g; })();
const monoGeo = (() => { const s2 = new THREE.Shape(); s2.moveTo(-0.53, 0); s2.lineTo(0.53, 0); s2.lineTo(-0.53, 1); s2.lineTo(-0.53, 0); const e = new THREE.ExtrudeGeometry(s2, { depth: 1.06, bevelEnabled: false }); e.translate(0, 0, -0.53); return e; })();
const ROOFT = { coppi: [0xb5563a, 0xa84a32, 0x9a4030, 0xc06a44, 0x8a3a2a, 0xb8704a, 0xa85a3a], tile: [0xa84a32, 0x9a4030, 0x8a3a2a, 0x7a2a22, 0x6a4a3e, 0x9a5a48], tin: [0x9aa0a4, 0x8a8f94, 0xa8aeb2, 0x8a4a3a, 0x4a6a54, 0x4a6a8a, 0x9a6a4a, 0x7a7e82], slate: [0x4a4e56, 0x5a5a5e, 0x3f444c, 0x50545a], thatch: [0xb89a5a, 0xa88a50, 0x8a7a50, 0xc0a468], shingle: [0x6a5a48, 0x7a6a58, 0x5a5048, 0x8a7460] };
const ROOFK = { coppi: 0, tile: 1, tin: 2, slate: 3, thatch: 4, shingle: 5 }, ROOFDEB = { coppi: 0x8a3a2a, tile: 0x8a3a2a, tin: 0x8a8f94, slate: 0x4a4e56, thatch: 0xa88a50, shingle: 0x6a5a48 };
for (const [shape, geo] of [['', gableGeo], ['h_', hipGeo], ['m_', monoGeo]]) for (const cover in ROOFK) { if (shape === 'h_' && cover === 'thatch') continue;
  def(shape === '' && cover === 'coppi' ? 'roof_gable' : 'roof_' + shape + cover, { size: [1, 1, 1], hp: cover === 'tin' || cover === 'thatch' ? 40 : 70, flam: cover === 'thatch' ? 0.9 : cover === 'shingle' ? 0.6 : 0.25, beh: 'fracture', deb: ROOFDEB[cover], tints: ROOFT[cover], roofKind: ROOFK[cover], roofShape: shape }, (g) => { g.add(geo.clone(), WHITE, 0.82); }); }
// which covering goes with which country: the generators ask for "a roof" and get what is built there
const ROOFPICK = { euro: [[0.6, 'coppi'], [0.22, 'tile'], [0.1, 'slate'], [0.08, 'tin']], alpine: [[0.34, 'slate'], [0.3, 'shingle'], [0.2, 'tile'], [0.16, 'tin']], siberia: [[0.55, 'tin'], [0.25, 'slate'], [0.2, 'shingle']], modern: [[0.5, 'tile'], [0.26, 'tin'], [0.24, 'slate']], africa: [[0.72, 'tin'], [0.28, 'thatch']], arab: [[0.6, 'tin'], [0.4, 'coppi']] };
const LOOK = { theme: 'euro' }; export function setLook(theme) { LOOK.theme = ROOFPICK[theme] ? theme : 'euro'; }
function roofFor(o, sx, sz) { const L = ROOFPICK[LOOK.theme]; let r = rnd(), cover = L[L.length - 1][1]; for (const [p, c] of L) { if (r < p) { cover = c; break; } r -= p; }
  const long = Math.max(sx, sz) / Math.max(1, Math.min(sx, sz)), hip = cover !== 'thatch' && long < 1.8 && rnd() < (LOOK.theme === 'modern' ? 0.5 : LOOK.theme === 'euro' ? 0.32 : 0.18);
  return hip ? 'roof_h_' + cover : cover === 'coppi' ? 'roof_gable' : 'roof_' + cover; }
// what a wall is made of (the tenths of the building's style number): 0 plaster, 1 bare brick, 2 stone, 3 concrete panels, 4 boards
const WALLPICK = { euro: [0.56, 0.22, 0.16, 0.04, 0.02], alpine: [0.42, 0.06, 0.3, 0.02, 0.2], siberia: [0.14, 0.26, 0.02, 0.3, 0.28], modern: [0.38, 0.2, 0.02, 0.4, 0], africa: [0.6, 0.25, 0, 0.15, 0], arab: [0.7, 0.12, 0.1, 0.08, 0] };
function wallFor(kind, w, d, h) { if (kind === 'night') return 3; const big = w * d > 330 || h > 14, L = WALLPICK[LOOK.theme] || WALLPICK.euro; let r = rnd(), k = 0; for (let i = 0; i < 5; i++) { if (r < L[i]) { k = i; break; } r -= L[i]; }
  if (big && (k === 4 || k === 2)) k = LOOK.theme === 'siberia' || LOOK.theme === 'modern' ? 3 : 0; if (!big && k === 3 && LOOK.theme !== 'modern' && rnd() < 0.6) k = 0; if (kind === 'mud' && (k === 4 || k === 2)) k = 0; return k; }
def('hut', { size: [5.8, 4.8, 5.8], hp: 25, flam: 0.85, beh: 'burn', deb: 0x9a7a4a, tints: [0xffffff, 0xf0e8d8] }, (g) => { g.cyl(2.2, 2.3, 2.4, 16, 0, 1.2, 0, 0xa8784a, 0.95); g.cone(2.95, 2.5, 16, 0, 3.6, 0, 0xb89a5a, 1); g.box(0.9, 1.6, 0.2, 0, 0.8, 2.22, 0x2a2018, 0.9); });
def('shack', { size: [4.4, 2.8, 3.4], hp: 22, flam: 0.4, beh: 'fracture', deb: 0x7a6a5a, tints: [0x9a8a7a, 0x8a6a4a, 0x7a8a8a, 0xa8743a, 0x6a7a6a] }, (g) => { g.box(4.2, 2.3, 3.2, 0, 1.15, 0, WHITE, 0.6); g.box(4.6, 0.08, 3.8, 0, 2.5, 0, 0x8a8a84, 0.4, 0.12); g.box(0.9, 1.8, 0.1, -1, 0.9, 1.62, 0x3a2a1a, 0.9); });
def('cypress', { size: [1.8, 13, 1.8], core: 0.25, hp: 28, flam: 0.5, beh: 'topple', deb: 0x2a3a26, shadow: true, flora: 'cypress', vs: [13, 13], tints: [0xffffff, 0xe0e8e0] }, (g) => { g.cyl(0.12, 0.2, 2, 6, 0, 1, 0, 0x5a4434, 0.95); g.sph(0.9, 0, 6.5, 0, 0x2a4228, 0.95, 1, 6.2, 1, 9, 9); g.sph(0.7, 0.1, 9.5, 0.1, 0x304a2c, 0.95, 1, 3.2, 1, 8, 7); });
def('birch', { size: [4.4, 13, 4.4], core: 0.25, hp: 24, flam: 0.6, beh: 'topple', deb: 0xe0ddd2, shadow: true, flora: 'birch', vs: [13, 13], tints: [0xffffff, 0xf0f4e0] }, (g) => { g.cyl(0.13, 0.2, 9, 7, 0, 4.5, 0, 0xe8e4da, 0.8); for (let k = 0; k < 6; k++) g.box(0.27, 0.1, 0.27, 0, 1 + k * 1.3, 0, 0x2a2a28, 0.9); for (let k = 0; k < 5; k++) g.sph(rr(1.1, 1.7), rr(-1.2, 1.2), rr(7, 11.5), rr(-1.2, 1.2), pick([0x7a9a4a, 0x8aa858, 0x6a8a40, 0xc8b048]), 0.95, 1, 0.8, 1, 7, 6); });
def('pine_u', { size: [10, 14, 10], core: 0.35, hp: 40, flam: 0.6, beh: 'topple', deb: 0x3a4a2a, shadow: true, flora: 'pine', vs: [14, 14] }, (g) => { g.cyl(0.25, 0.4, 11, 7, 0.4, 5.5, 0, 0x6a4a34, 0.95, 0, 0, -0.06); for (let k = 0; k < 5; k++) g.sph(rr(2.4, 3.6), rr(-2.5, 2.5), rr(11, 12.5), rr(-2.5, 2.5), pick([0x3a5a2e, 0x445e34, 0x34522a]), 0.95, 1, 0.42, 1, 9, 6); });
def('silo', { size: [6, 16, 6], core: 2.8, hp: 140, beh: 'topple', deb: 0xb8b8b0, tints: [0xd8d8d0, 0xc8ccd0, 0xb8a888] }, (g) => { g.cyl(2.9, 2.9, 13, 18, 0, 6.5, 0, WHITE, 0.5); g.sph(2.9, 0, 13, 0, WHITE, 0.5, 1, 0.6, 1, 18, 7, Math.PI / 2); for (let k = 0; k < 5; k++) g.cyl(2.95, 2.95, 0.15, 18, 0, 2 + k * 2.5, 0, 0x8a8a84, 0.4); });
def('traffic_light', { size: [0.5, 6.2, 4.6], core: 0.2, hp: 12, beh: 'topple', shadow: false, deb: METAL }, (g) => { g.cyl(0.09, 0.12, 6, 6, 0, 3, 0, 0x3a3d40, 0.5); g.box(0.1, 0.1, 4.2, 0, 5.9, 2.1, 0x3a3d40, 0.5); for (const z of [0.25, 4.0]) { g.box(0.36, 1.0, 0.3, 0, z > 1 ? 5.3 : 3.2, z, 0x1c1c1c, 0.6); g.cyl(0.11, 0.11, 0.06, 8, 0.19, (z > 1 ? 5.3 : 3.2) + 0.32, z, 0xe02a20, 0.3, 0, 0, Math.PI / 2); g.cyl(0.11, 0.11, 0.06, 8, 0.19, z > 1 ? 5.3 : 3.2, z, 0xe8b020, 0.3, 0, 0, Math.PI / 2); g.cyl(0.11, 0.11, 0.06, 8, 0.19, (z > 1 ? 5.3 : 3.2) - 0.32, z, 0x28c050, 0.3, 0, 0, Math.PI / 2); } });
def('bin', { size: [0.6, 1, 0.6], hp: 5, beh: 'fracture', shadow: false, deb: 0x3a5a3a }, (g) => { g.cyl(0.26, 0.22, 0.85, 10, 0, 0.5, 0, 0x2f5a3a, 0.7); g.cyl(0.29, 0.29, 0.08, 10, 0, 0.95, 0, 0x1c1c1c, 0.6); g.cyl(0.04, 0.04, 0.3, 6, 0, 0.15, 0, 0x3a3d40, 0.5); });
def('hydrant', { size: [0.4, 0.8, 0.4], hp: 8, beh: 'fracture', shadow: false, deb: 0xc02a20 }, (g) => { g.cyl(0.12, 0.14, 0.6, 8, 0, 0.3, 0, 0xc82a20, 0.5); g.sph(0.13, 0, 0.62, 0, 0xc82a20, 0.5); g.cyl(0.06, 0.06, 0.36, 6, 0, 0.42, 0, 0xc82a20, 0.5, 0, 0, Math.PI / 2); });
def('bus_stop', { size: [3.6, 2.7, 1.5], hp: 14, beh: 'fracture', shadow: false, deb: METAL }, (g) => { g.box(3.6, 0.08, 1.5, 0, 2.6, 0, 0x3a3d40, 0.5); for (const x of [-1.7, 1.7]) g.cyl(0.05, 0.05, 2.6, 6, x, 1.3, -0.65, 0x3a3d40, 0.5); g.box(3.4, 1.9, 0.05, 0, 1.5, -0.68, GLASS, 0.1); g.box(0.05, 1.9, 1.3, -1.72, 1.5, 0, 0xe0a820, 0.5); g.box(2.4, 0.06, 0.4, 0, 0.5, -0.4, WOOD, 0.8); g.box(0.9, 0.6, 0.05, 1.2, 2.2, -0.66, 0x1f6fa8, 0.5); });
def('dumpster', { size: [2.0, 1.4, 1.1], hp: 30, beh: 'fracture', shadow: false, deb: 0x2a5a3a }, (g) => { g.box(2.0, 1.1, 1.1, 0, 0.7, 0, pick([0x2a6a3a, 0x2a4a7a, 0x6a6a6a]), 0.7); g.box(2.05, 0.1, 1.15, 0, 1.3, 0, 0x1c1c1c, 0.7, 0.1); for (const x of [-0.8, 0.8]) g.cyl(0.1, 0.1, 0.08, 6, x, 0.1, 0.4, TIRE, 0.9, 0, 0, Math.PI / 2); });
def('bench', { size: [1.8, 0.9, 0.6], hp: 8, beh: 'fracture', shadow: false, deb: WOOD }, (g) => { g.box(1.8, 0.06, 0.45, 0, 0.45, 0, WOOD, 0.8); g.box(1.8, 0.4, 0.05, 0, 0.7, -0.22, WOOD, 0.8); for (const x of [-0.8, 0.8]) g.box(0.06, 0.45, 0.45, x, 0.22, 0, DARK, 0.6); });
def('izba', { size: [8, 5.5, 7], hp: 45, flam: 0.85, beh: 'burn', deb: 0x6a4a2a, tints: [0x8a5a34, 0x7a4a2a, 0x9a6a3a, 0x6a4a3a] }, (g) => { for (let k = 0; k < 10; k++) g.cyl(0.14, 0.14, 8, 6, 0, 0.15 + k * 0.29, 3.4, WHITE, 0.9, 0, 0, Math.PI / 2); for (let k = 0; k < 10; k++) g.cyl(0.14, 0.14, 8, 6, 0, 0.15 + k * 0.29, -3.4, WHITE, 0.9, 0, 0, Math.PI / 2); g.box(7.6, 2.9, 6.6, 0, 1.45, 0, WHITE, 0.9); // the walls take the tint of the logs; the roof, the painted window frames and the chimney are given colours that survive it
  const RF = new THREE.Color(0.47, 1.47, 4.1), FR = new THREE.Color(3.0, 7.5, 22), BK = new THREE.Color(1.5, 1.0, 1.4); g.add(gableGeo.clone(), RF, 0.7, 0, 2.9, 0, 0, Math.PI / 2, 0, 7.6, 2.4, 8.2);
  for (const x of [-2, 2]) { g.box(1.0, 1.0, 0.08, x, 1.6, 3.45, 0x2a3440, 0.2); g.box(1.3, 0.14, 0.1, x, 2.2, 3.47, FR, 0.7); g.box(1.3, 0.12, 0.1, x, 1.02, 3.47, FR, 0.7); g.box(0.12, 1.1, 0.1, x - 0.58, 1.6, 3.47, FR, 0.7); g.box(0.12, 1.1, 0.1, x + 0.58, 1.6, 3.47, FR, 0.7); g.box(0.04, 1.0, 0.1, x, 1.6, 3.47, FR, 0.7); g.box(0.5, 0.25, 0.1, x, 2.4, 3.47, FR, 0.7, 0, 0, 0.785); }
  g.box(0.6, 1.5, 0.6, 1.4, 4.6, -0.4, BK, 0.9); g.box(0.72, 0.1, 0.72, 1.4, 5.38, -0.4, BK, 0.9); g.box(1.9, 2.1, 1.3, -3.0, 1.05, -4.0, WHITE, 0.9); g.box(2.2, 0.08, 1.7, -3.0, 2.3, -4.1, RF, 0.7, -0.3); g.box(0.8, 1.7, 0.08, -3.0, 0.9, -4.66, 0x2a2018, 0.9); g.box(1.2, 0.2, 0.6, -3.0, 0.1, -5.0, WHITE, 0.9); });


// twin-engine airliner: rounded nose with a wrap-round windscreen, rows of cabin windows and doors, belly fairing, swept tapered wings with winglets,
// turbofans on pylons, flap-track fairings, swept tail, landing gear. Pure white parts (fin, cheat line, engine lips, winglets) take the airline's colour in flight.
def('airliner', { size: [58, 17, 60], core: 4, hp: 140, flam: 0.95, beh: 'wreck', boom: 1, blast: 22, deb: 0xd8dce0, tints: [0xffffff, 0xf4f6fa, 0xfaf6f0] }, (g) => {
  const F = 0xf2f3f1, B = 0xc4c8cc, WG = 0xe2e4e6, WIN = 0x0e141a, MET = 0x8e9296;
  g.cyl(2.9, 2.9, 44, 24, 0, 4.2, 0, F, 0.3, Math.PI / 2, 0, 0); g.sph(2.9, 0, 4.2, 22, F, 0.3, 1, 1, 2.5, 20, 12); g.cyl(2.9, 0.75, 12.2, 24, 0, 4.75, -27.9, F, 0.3, Math.PI / 2 + 0.09, 0, 0); g.sph(0.75, 0, 5.3, -33.9, MET, 0.4, 1, 1, 1.4, 8, 6);
  g.add(new THREE.SphereGeometry(2.94, 28, 3, Math.PI + 0.62, Math.PI - 1.24, 1.0, 0.2), WIN, 0.08, 0, 4.2, 22, Math.PI / 2, 0, 0, 1, 2.5, 1);                       // windscreen
  g.sph(3.1, 0, 3.2, 1, B, 0.4, 1.06, 0.55, 5.4, 14, 8); g.box(5.84, 0.3, 43, 0, 3.55, 0, WHITE, 0.35);                                                       // belly fairing, cheat line
  for (const sd of [-1, 1]) {
    for (let z = -19.6; z <= 19.6; z += 0.82) if (Math.abs(Math.abs(z) - 18.2) > 1.1 && Math.abs(z - 1.5) > 0.7) g.box(0.1, 0.42, 0.3, sd * 2.79, 5.0, z, WIN, 0.08);
    for (const z of [18.2, -18.2]) { g.box(0.06, 1.95, 0.98, sd * 2.88, 4.55, z, 0xd2d6da, 0.4, 0, 0, sd * 0.06); g.box(0.08, 0.3, 0.25, sd * 2.84, 5.0, z, WIN, 0.08); }
    g.wing(sd, 25.5, 9.6, 2.3, 9.6, 2.3, 1.15, 0.28, sd * 2.3, 2.95, 3.6, WG, 0.4); g.wing(sd, 2.7, 2.3, 0.9, 1.7, 0, 0.22, 0.1, sd * 27.75, 5.2, -6.0, WHITE, 0.4, 0, 0, sd * 1.3);   // wing, winglet
    g.box(0.5, 0.14, 0.2, sd * 27.8, 5.35, -5.0, sd > 0 ? 0xd02020 : 0x20c040, 0.3);                                                                        // navigation light
    for (let k = 0; k < 3; k++) { const u = (4.6 + k * 6.2) / 25.5; g.box(0.5, 0.55, 3.4, sd * (2.3 + 4.6 + k * 6.2), 2.95 + 2.3 * u - 0.5, 3.6 - 9.6 * u - (9.6 - 7.3 * u) * 0.42, B, 0.4); } // flap-track fairings
    const ex = sd * 9.6, ey = 1.8, ez = 6.2;
    g.cyl(1.48, 1.3, 5.0, 18, ex, ey, ez, 0xe6e8ea, 0.3, Math.PI / 2, 0, 0); g.cyl(1.53, 1.5, 0.9, 18, ex, ey, ez + 2.2, WHITE, 0.3, Math.PI / 2, 0, 0); g.cyl(1.3, 1.3, 0.1, 18, ex, ey, ez + 2.62, 0x0b0d0f, 0.5, Math.PI / 2, 0, 0);
    g.cone(0.36, 0.8, 10, ex, ey, ez + 2.6, 0xb4b8bc, 0.3, Math.PI / 2, 0, 0); g.cyl(1.0, 0.6, 1.9, 14, ex, ey, ez - 3.3, MET, 0.35, Math.PI / 2, 0, 0); g.cone(0.52, 1.3, 10, ex, ey, ez - 4.7, 0x2a2c2e, 0.5, -Math.PI / 2, 0, 0);
    g.box(0.36, 1.5, 4.6, ex, 3.0, ez - 0.9, WG, 0.4, 0.12);                                                                                                // pylon
    g.wing(sd, 9.6, 5.2, 1.8, 5.6, 0.7, 0.42, 0.18, sd * 0.9, 6.0, -27.3, WG, 0.4);                                                                          // tailplane
    g.cyl(0.18, 0.18, 2.5, 8, sd * 3.6, 1.75, -0.4, MET, 0.4); g.box(0.9, 0.2, 1.7, sd * 3.6, 0.65, -0.4, 0x3a3d40, 0.5); for (const [ox, oz] of [[-0.42, -0.7], [0.42, -0.7], [-0.42, 0.7], [0.42, 0.7]]) g.cyl(0.62, 0.62, 0.36, 12, sd * 3.6 + ox, 0.62, -0.4 + oz, TIRE, 0.9, 0, 0, Math.PI / 2);
    g.cyl(0.5, 0.5, 0.26, 10, sd * 0.28, 0.5, 19, TIRE, 0.9, 0, 0, Math.PI / 2);
  }
  g.wing(1, 10.8, 7.8, 2.7, 7.4, 0, 0.5, 0.22, 0, 6.3, -26.6, WHITE, 0.35, 0, 0, Math.PI / 2); g.wing(1, 2.6, 6.0, 2.0, 5.5, 0, 0.3, 0.2, 0, 6.6, -21.5, F, 0.35, 0, 0, Math.PI / 2);   // fin and its dorsal fillet
  g.cyl(0.13, 0.13, 2.3, 8, 0, 1.6, 19, MET, 0.4); g.box(0.12, 0.2, 0.12, 0, 7.2, 2, 0xd02020, 0.3); g.box(0.04, 0.5, 0.3, 0, 7.3, 10, 0xe0e0e0, 0.4); g.box(0.04, 0.4, 0.3, 0, 1.1, -8, 0xe0e0e0, 0.4);
});
// light civil helicopter: egg-shaped cabin with a glass nose, engine cowl and exhausts, slender boom, shrouded tail rotor, swept fin, stabiliser with end plates, skids, camera ball
def('heli_civ', { size: [2.2, 3.2, 10.5], hp: 40, flam: 0.9, beh: 'wreck', boom: 0.5, deb: 0xd8d8d8, tints: [0xd03a2a, 0xf2f2ee, 0x2a4a8a, 0xe8c020, 0x1d1e20] }, (g) => {
  const K = 0x2c2e30;
  g.sph(1.0, 0, 1.45, 0.3, WHITE, 0.3, 1.0, 0.98, 1.9, 16, 10); g.add(new THREE.SphereGeometry(1.03, 16, 6, 0, Math.PI * 2, 0, 1.12), GLASS, 0.05, 0, 1.5, 0.36, 1.27, 0, 0, 1, 1.9, 1);
  g.sph(0.62, 0, 2.22, -0.55, WHITE, 0.35, 0.95, 0.6, 2.0, 12, 8); g.cyl(0.34, 0.15, 5.5, 10, 0, 1.72, -4.3, WHITE, 0.35, Math.PI / 2, 0, 0); g.box(0.37, 0.12, 3.0, 0, 1.74, -3.6, 0x1d1e20, 0.4);
  g.cyl(0.72, 0.72, 0.3, 18, 0, 1.85, -7.3, WHITE, 0.35, 0, 0, Math.PI / 2); g.cyl(0.52, 0.52, 0.32, 14, 0, 1.85, -7.3, 0x141516, 0.5, 0, 0, Math.PI / 2);
  g.wing(1, 1.5, 1.3, 0.55, 0.85, 0, 0.12, 0.07, 0, 2.45, -7.15, WHITE, 0.35, 0, 0, Math.PI / 2); g.box(0.1, 0.5, 0.6, 0, 0.95, -7.35, WHITE, 0.35, -0.3);
  g.cyl(0.1, 0.12, 0.5, 8, 0, 2.6, 0, K, 0.5); g.cyl(0.22, 0.22, 0.12, 10, 0, 2.85, 0, K, 0.5); g.box(0.08, 0.08, 0.08, 0, 2.6, -1.5, 0xd02020, 0.3);
  g.sph(0.17, 0, 0.6, 1.5, 0x17191b, 0.25); g.cyl(0.012, 0.012, 0.7, 4, 0, 2.2, -4.0, K, 0.5, 0.3); g.cyl(0.015, 0.015, 0.5, 4, 0.3, 0.75, 1.9, K, 0.5, Math.PI / 2, 0, 0);
  for (const sd of [-1, 1]) {
    g.box(0.06, 0.5, 0.95, sd * 0.94, 1.68, -0.4, GLASS, 0.05); g.box(0.02, 0.95, 0.03, sd * 1.0, 1.4, 0.2, 0x55585c, 0.5); g.box(0.24, 0.2, 0.1, sd * 0.33, 2.32, 0.5, 0x101112, 0.5);
    g.cyl(0.1, 0.1, 0.5, 8, sd * 0.3, 2.38, -1.75, 0x3a3530, 0.6, Math.PI / 2 - 0.35, 0, 0);
    g.wing(sd, 0.9, 0.6, 0.45, 0.15, 0, 0.07, 0.05, 0, 1.76, -5.6, WHITE, 0.35); g.box(0.05, 0.5, 0.5, sd * 0.9, 1.76, -5.76, WHITE, 0.35, -0.25);
    g.cyl(0.05, 0.05, 3.4, 6, sd * 1.0, 0.08, 0.1, K, 0.5, Math.PI / 2, 0, 0); g.cyl(0.05, 0.05, 0.5, 6, sd * 1.0, 0.2, 1.97, K, 0.5, Math.PI / 2 - 0.55, 0, 0);
    for (const z of [0.95, -0.7]) g.box(0.82, 0.06, 0.06, sd * 0.72, 0.37, z, K, 0.5, 0, 0, -sd * 0.8);
    g.box(0.3, 0.04, 0.9, sd * 0.98, 0.5, 0.3, K, 0.5);
  }
});
def('heli_mil', { size: [3.2, 4, 16], hp: 90, flam: 0.9, beh: 'wreck', boom: 0.8, deb: 0x4a5040, tints: [0x4b5235, 0x5a5f5c, 0x3a3f2c] }, (g) => {
  g.box(2.3, 1.9, 6.2, 0, 1.55, 0.2, WHITE, 0.55); g.cone(1.2, 1.8, 10, 0, 1.4, 4.2, WHITE, 0.55, Math.PI / 2, 0, 0); g.box(1.9, 0.9, 1.0, 0, 1.95, 3.6, GLASS, 0.05); g.box(1.6, 0.8, 2.6, 0, 2.85, 0.0, WHITE, 0.55);
  g.cyl(0.45, 0.25, 7.5, 8, 0, 2.0, -6.4, WHITE, 0.55, Math.PI / 2, 0, 0); g.box(0.2, 2.2, 1.3, 0, 3.0, -10.0, WHITE, 0.55); g.box(3.6, 0.08, 0.7, 0, 2.2, -9.4, WHITE, 0.55); g.cyl(0.1, 0.1, 0.6, 6, 0, 3.3, 0.2, 0x2a2a2a, 0.5);
  for (const s of [-1, 1]) { g.box(1.3, 0.1, 0.8, s * 1.75, 1.6, 0.0, WHITE, 0.55); g.cyl(0.22, 0.22, 1.6, 8, s * 2.2, 1.3, 0.1, 0x2c2e2a, 0.6, Math.PI / 2, 0, 0); g.box(0.12, 0.8, 0.9, s * 1.18, 1.6, 1.3, GLASS, 0.05); g.cyl(0.32, 0.32, 0.25, 10, s * 1.1, 0.32, 2.6, TIRE, 0.9, 0, 0, Math.PI / 2); }
  g.cyl(0.22, 0.22, 0.2, 8, 0, 0.6, -8.8, TIRE, 0.9, 0, 0, Math.PI / 2);
  // stepped tandem canopy, engines with exhausts, weapons on the stub wings, chin gun and sight, tail rotor, aerials
  g.box(1.5, 0.75, 1.5, 0, 2.55, 2.3, GLASS, 0.05, -0.25); g.box(1.3, 0.6, 1.2, 0, 2.2, 3.5, GLASS, 0.05, -0.45); g.box(1.6, 0.08, 3.0, 0, 3.0, 2.0, WHITE, 0.55, -0.12);
  for (const s of [-1, 1]) { g.cyl(0.42, 0.42, 2.6, 10, s * 0.95, 2.75, -0.6, WHITE, 0.55, Math.PI / 2, 0, 0); g.cyl(0.3, 0.36, 0.5, 10, s * 0.95, 2.75, 0.85, 0x1c1c1c, 0.6, Math.PI / 2, 0, 0); g.cyl(0.26, 0.3, 0.7, 8, s * 1.1, 2.85, -2.1, 0x2a2522, 0.7, Math.PI / 2, 0, s * 0.5);
    g.cyl(0.26, 0.26, 1.7, 10, s * 1.55, 1.25, 0.2, 0x3a3d38, 0.6, Math.PI / 2, 0, 0); for (let k = 0; k < 6; k++) g.cyl(0.05, 0.05, 0.06, 6, s * 1.55 + Math.cos(k) * 0.14, 1.25 + Math.sin(k) * 0.14, 1.07, 0x111111, 0.6, Math.PI / 2, 0, 0); // rocket pod
    for (const o of [-0.16, 0.16]) { g.cyl(0.07, 0.07, 1.5, 6, s * 2.25 + o, 1.15, 0.3, 0x8a8c86, 0.5, Math.PI / 2, 0, 0); g.cone(0.07, 0.2, 6, s * 2.25 + o, 1.15, 1.15, 0x222222, 0.5, Math.PI / 2, 0, 0); }                      // missiles
    g.box(0.06, 0.5, 0.06, s * 1.1, 0.75, 2.6, 0x2c2e2a, 0.6); g.box(0.9, 0.06, 0.06, s * 0.7, 1.0, 2.6, 0x2c2e2a, 0.6); }
  g.cyl(0.05, 0.05, 1.3, 6, 0, 0.75, 4.3, 0x1c1c1c, 0.5, Math.PI / 2, 0, 0); g.box(0.3, 0.3, 0.5, 0, 0.85, 3.7, 0x2c2e2a, 0.6); g.sph(0.28, 0, 1.25, 4.9, 0x2a2c30, 0.3);
  g.cyl(1.25, 1.25, 0.03, 12, 0.22, 3.55, -10.0, 0x1c1c1c, 0.6, 0, 0, Math.PI / 2); g.cyl(0.1, 0.1, 0.3, 6, 0.2, 3.55, -10.0, 0x2a2a2a, 0.5, 0, 0, Math.PI / 2);
  g.cyl(0.25, 0.3, 0.5, 8, 0, 3.3, 0.2, 0x2a2a2a, 0.5); g.cyl(0.015, 0.015, 1.6, 4, 0, 2.9, -5.0, 0x1c1c1c, 0.5, 0.2, 0, 0); g.box(0.8, 0.03, 0.4, 0, 2.3, -6.5, 0x2c2e2a, 0.6);
});
// fighter-bomber: pointed nose, bubble canopy, side intakes, swept wings, twin canted fins, two engines, missiles and bombs
def('fighter', { size: [10.5, 4.6, 16], hp: 60, flam: 0.95, beh: 'wreck', boom: 0.9, deb: 0x8a9096, tints: [0x8a9096, 0x6a7058] }, (g) => {
  g.cyl(0.85, 0.95, 9, 12, 0, 2.0, 0.5, WHITE, 0.45, Math.PI / 2, 0, 0); g.cone(0.85, 4.2, 12, 0, 2.0, 7.1, WHITE, 0.45, Math.PI / 2, 0, 0); g.cone(0.3, 1.2, 8, 0, 2.0, 9.0, 0x3a3d40, 0.5, Math.PI / 2, 0, 0);
  g.sph(0.62, 0, 2.6, 3.4, GLASS, 0.05, 0.9, 0.9, 2.6, 10, 7); g.box(0.9, 0.5, 4.0, 0, 2.45, 0.2, WHITE, 0.45);
  for (const s of [-1, 1]) {
    g.box(0.9, 1.0, 5.0, s * 1.1, 1.75, 0.0, WHITE, 0.45); g.box(0.86, 0.9, 0.1, s * 1.1, 1.75, 2.52, 0x151617, 0.6);                                  // intake trunks
    g.box(4.2, 0.16, 3.6, s * 3.1, 1.9, -1.4, WHITE, 0.45, 0, s * -0.42, 0); g.box(1.6, 0.14, 2.2, s * 1.9, 1.92, 1.6, WHITE, 0.45, 0, s * -0.7, 0);      // swept wing and its root extension
    g.box(2.2, 0.12, 1.7, s * 2.1, 1.95, -6.0, WHITE, 0.45, 0, s * -0.35, 0); g.box(0.12, 2.3, 1.9, s * 1.0, 3.2, -5.2, WHITE, 0.45, -0.3, 0, s * -0.22);  // tailplane, fin
    g.cyl(0.6, 0.66, 1.6, 12, s * 0.62, 1.9, -5.3, 0x3a3c3e, 0.5, Math.PI / 2, 0, 0); g.cyl(0.48, 0.56, 0.7, 12, s * 0.62, 1.9, -6.4, 0x1a1a1a, 0.6, Math.PI / 2, 0, 0); // engines and nozzles
    g.cyl(0.08, 0.08, 2.4, 6, s * 5.15, 1.9, -1.9, 0xd8dcdc, 0.5, Math.PI / 2, 0, 0); g.cone(0.08, 0.3, 6, s * 5.15, 1.9, -0.55, 0x444444, 0.5, Math.PI / 2, 0, 0); // wingtip missiles
    for (const x of [2.2, 3.4]) { g.cyl(0.2, 0.2, 1.7, 8, s * x, 1.45, -1.0, 0x4a5040, 0.6, Math.PI / 2, 0, 0); g.cone(0.2, 0.5, 8, s * x, 1.45, 0.1, 0x4a5040, 0.6, Math.PI / 2, 0, 0); g.box(0.06, 0.3, 0.5, s * x, 1.7, -1.0, 0x55595e, 0.5); } // bombs on pylons
    g.cyl(0.06, 0.06, 1.1, 6, s * 0.9, 0.75, -0.8, 0x55595e, 0.5); g.cyl(0.3, 0.3, 0.18, 8, s * 0.9, 0.3, -0.8, TIRE, 0.9, 0, 0, Math.PI / 2); }
  g.cyl(0.05, 0.05, 1.2, 6, 0, 0.8, 4.4, 0x55595e, 0.5); g.cyl(0.24, 0.24, 0.16, 8, 0, 0.26, 4.4, TIRE, 0.9, 0, 0, Math.PI / 2); g.cyl(0.36, 0.36, 3.4, 10, 0, 1.25, -1.0, 0x8a9096, 0.5, Math.PI / 2, 0, 0); g.cone(0.36, 0.9, 10, 0, 1.25, 1.15, 0x8a9096, 0.5, Math.PI / 2, 0, 0);
});
// high-wing light aircraft: tapered wing with struts, cowling, spinner and propeller, cabin windows, swept fin, spatted wheels. White parts take the owner's colour in flight.
def('cessna', { size: [11, 2.8, 8.3], hp: 25, flam: 0.95, beh: 'wreck', boom: 0.4, deb: 0xe8e8e8, tints: [0xffffff, 0xf4f0e8, 0xeef2f8] }, (g) => {
  const F = 0xf0f0ec;
  g.cyl(0.62, 0.3, 6.2, 12, 0, 1.3, -0.6, F, 0.4, Math.PI / 2, 0, 0); g.cyl(0.52, 0.62, 0.9, 12, 0, 1.3, 2.9, F, 0.4, Math.PI / 2, 0, 0); g.cone(0.2, 0.45, 8, 0, 1.3, 3.55, 0x2a2a2a, 0.4, Math.PI / 2, 0, 0);
  g.box(1.12, 0.55, 1.5, 0, 1.85, 1.25, GLASS, 0.05); g.box(1.16, 0.1, 3.2, 0, 1.38, 0.6, WHITE, 0.4); g.box(1.9, 0.12, 0.05, 0, 1.3, 3.42, 0x1a1a1a, 0.5); g.box(0.12, 1.9, 0.05, 0, 1.3, 3.42, 0x1a1a1a, 0.5);
  g.wing(1, 1.35, 1.3, 0.6, 0.75, 0, 0.09, 0.06, 0, 1.5, -3.45, WHITE, 0.4, 0, 0, Math.PI / 2);
  for (const sd of [-1, 1]) {
    g.wing(sd, 5.5, 1.6, 1.15, 0.12, 0.12, 0.16, 0.1, 0, 2.22, 1.1, F, 0.4); g.box(0.5, 0.12, 1.2, sd * 5.3, 2.34, 0.98, WHITE, 0.4); g.wing(sd, 1.7, 0.95, 0.6, 0.2, 0, 0.07, 0.05, 0, 1.45, -3.5, F, 0.4);
    g.box(0.06, 1.15, 0.08, sd * 1.4, 1.62, 1.2, 0x8a8c8e, 0.4, 0, 0, sd * 0.55); g.box(0.05, 0.6, 0.05, sd * 0.78, 0.6, 0.6, 0x8a8c8e, 0.4, 0, 0, -sd * 0.6);
    g.cyl(0.22, 0.22, 0.14, 8, sd * 1.0, 0.25, 0.6, TIRE, 0.9, 0, 0, Math.PI / 2); g.sph(0.26, sd * 1.0, 0.33, 0.6, WHITE, 0.4, 0.5, 0.75, 1.6, 8, 6);
  }
  g.cyl(0.18, 0.18, 0.12, 8, 0, 0.22, 2.2, TIRE, 0.9, 0, 0, Math.PI / 2); g.box(0.05, 0.6, 0.05, 0, 0.5, 2.2, 0x8a8c8e, 0.4);
});
def('jetbridge', { size: [3.2, 4, 24], hp: 60, beh: 'fracture', deb: 0xa8acb0 }, (g) => { g.box(3, 3, 22, 0, 4.5, 0, 0xb8bcc0, 0.5); g.cyl(0.4, 0.4, 3, 8, 0, 1.5, 8, 0x5a5e60, 0.5); });
def('wreck_tank', { size: [3.6, 2.6, 7.5], hp: 400, beh: 'fracture', deb: 0x2a2826, tints: [0xffffff] }, (g) => { g.box(3.4, 1.3, 7, 0, 0.95, 0, 0x2a2a26, 0.9); g.box(2.2, 0.8, 3, 0, 2.0, -0.4, 0x24241f, 0.9, 0, 0.6, 0); g.cyl(0.12, 0.12, 4.5, 8, 0.6, 2.0, 1.8, 0x1e1e1a, 0.8, 1.35, 0.6, 0); for (const x of [-1.5, 1.5]) g.box(0.6, 0.9, 7.2, x, 0.45, 0, 0x1a1a18, 0.95); });
def('stump', { size: [1.2, 5, 1.2], core: 0.3, hp: 25, flam: 0.4, beh: 'topple', shadow: true, deb: 0x3a3028 }, (g) => { g.cyl(0.25, 0.4, 4.5, 7, 0, 2.25, 0, 0x2e2620, 0.95); g.cyl(0.08, 0.14, 1.8, 5, 0.3, 3.6, 0, 0x2e2620, 0.95, 0, 0, -0.7); g.cone(0.26, 0.6, 7, 0, 4.8, 0, 0x2e2620, 0.95); });
def('hedgehog', { size: [1.8, 1.4, 1.8], hp: 120, beh: 'fracture', shadow: false, deb: METAL }, (g) => { for (let k = 0; k < 3; k++) g.box(0.12, 0.12, 2.0, 0, 0.7, 0, 0x4a4440, 0.5, k * Math.PI / 3, k * 1.1, 0.6); });

// ---- what stands round a house: the things that make a yard, a garden or a farm court look lived in ----
def('garage', { size: [3.8, 2.9, 6.2], hp: 60, beh: 'fracture', deb: 0xb9b2a4, tints: [0xe8e2d4, 0xd8cfc0, 0xc9bfae, 0xb8ada0, 0xd9c8a8, 0xbfc4c4, 0xcdb49a] }, (g) => {
  g.box(3.6, 2.5, 6.0, 0, 1.25, 0, WHITE, 0.85); g.box(4.0, 0.16, 6.4, 0, 2.62, 0, 0x5a5a5e, 0.7, 0.04);
  g.box(2.7, 2.05, 0.06, 0, 1.03, 3.02, 0x8f9498, 0.5); for (let y = 0.3; y < 2; y += 0.34) g.box(2.7, 0.03, 0.07, 0, y, 3.03, 0x6f7478, 0.5);
  g.box(0.05, 0.5, 0.8, 1.82, 1.7, -1.2, GLASS, 0.1); });
def('carport', { size: [3.6, 2.5, 5.6], hp: 14, beh: 'fracture', shadow: true, deb: WOOD }, (g) => { for (const x of [-1.6, 1.6]) for (const z of [-2.5, 2.5]) g.box(0.12, 2.3, 0.12, x, 1.15, z, WOOD, 0.9); g.box(3.8, 0.1, 5.8, 0, 2.38, 0, 0x7a7e82, 0.5, 0.05); });
def('greenhouse', { size: [3, 2.4, 5], hp: 8, beh: 'fracture', shadow: false, deb: 0xcfd8dc }, (g) => { g.box(2.9, 1.7, 4.9, 0, 0.85, 0, 0xa9c4c6, 0.08); g.box(1.75, 0.06, 5.0, -0.73, 2.08, 0, 0xb8d0d2, 0.08, 0, 0, 0.5); g.box(1.75, 0.06, 5.0, 0.73, 2.08, 0, 0xb8d0d2, 0.08, 0, 0, -0.5);
  for (const z of [-2.45, 0, 2.45]) for (const x of [-1.45, 1.45]) g.box(0.05, 1.7, 0.05, x, 0.85, z, 0xf0f0f0, 0.5); g.box(2.95, 0.05, 0.05, 0, 1.7, 2.45, 0xf0f0f0, 0.5); g.box(2.95, 0.05, 0.05, 0, 1.7, -2.45, 0xf0f0f0, 0.5); });
def('woodpile', { size: [2.4, 1.2, 0.8], hp: 12, flam: 0.9, beh: 'burn', shadow: false, deb: WOOD }, (g) => { for (let r = 0; r < 4; r++) for (let i = 0; i < 8 - (r % 2); i++) g.cyl(0.13, 0.13, 0.75, 6, -1.0 + i * 0.28 + (r % 2) * 0.14, 0.14 + r * 0.25, 0, r % 2 ? 0x7a5a3a : 0x8a6a45, 0.95, Math.PI / 2); });
def('clothesline', { size: [4.2, 2, 0.6], hp: 4, flam: 1, beh: 'fracture', shadow: false, deb: 0xe8e8e8 }, (g) => { for (const x of [-2, 2]) g.cyl(0.04, 0.04, 2, 6, x, 1, 0, 0x8a8c8e, 0.5); g.box(4, 0.015, 0.015, 0, 1.9, 0, 0xdddddd, 0.6);
  const C = [0xe8e4da, 0x4a6a9a, 0xc8483a, 0xe0c050, 0x6a8a5a, 0xf0f0f0]; for (let i = 0; i < 6; i++) g.box(0.5, 0.75 - (i % 3) * 0.15, 0.02, -1.6 + i * 0.64, 1.5 + (i % 3) * 0.07, 0, C[i], 0.95); });
def('doghouse', { size: [0.9, 0.9, 1.1], hp: 8, beh: 'fracture', shadow: false, deb: WOOD, tints: [0x9a5a3a, 0x7a8a6a, 0x8a6a45, 0xa84a32] }, (g) => { g.box(0.8, 0.55, 1.0, 0, 0.28, 0, WHITE, 0.9); g.box(0.62, 0.05, 1.1, -0.24, 0.72, 0, 0x4a4a4e, 0.8, 0, 0, 0.7); g.box(0.62, 0.05, 1.1, 0.24, 0.72, 0, 0x4a4a4e, 0.8, 0, 0, -0.7); g.box(0.3, 0.36, 0.03, 0, 0.2, 0.51, 0x1a1a1a, 0.9); });
def('swing', { size: [2.4, 2.2, 1.8], hp: 8, beh: 'fracture', shadow: false, deb: 0x8a8c8e, tints: [0xc8483a, 0x3a7ab8, 0x4a9a5a, 0xe0b040] }, (g) => { for (const x of [-1.1, 1.1]) { g.cyl(0.035, 0.035, 2.3, 6, x, 1.05, 0.5, WHITE, 0.5, 0.45); g.cyl(0.035, 0.035, 2.3, 6, x, 1.05, -0.5, WHITE, 0.5, -0.45); } g.cyl(0.035, 0.035, 2.3, 6, 0, 2.08, 0, WHITE, 0.5, 0, 0, Math.PI / 2);
  for (const x of [-0.45, 0.45]) { g.box(0.012, 1.5, 0.012, x - 0.18, 1.3, 0, 0x555555, 0.5); g.box(0.012, 1.5, 0.012, x + 0.18, 1.3, 0, 0x555555, 0.5); g.box(0.42, 0.03, 0.16, x, 0.55, 0, 0x2a2a2a, 0.8); } });
def('playset', { size: [3.2, 2.6, 1.4], hp: 10, beh: 'fracture', shadow: false, deb: WOOD, tints: [0xe0b040, 0xc8483a, 0x3a7ab8, 0x4a9a5a] }, (g) => { for (const x of [-1.4, -0.4]) for (const z of [-0.5, 0.5]) g.box(0.1, 2.4, 0.1, x, 1.2, z, WOOD, 0.9); g.box(1.1, 0.08, 1.1, -0.9, 1.3, 0, WOOD, 0.9); g.cone(0.95, 0.6, 4, -0.9, 2.65, 0, WHITE, 0.8, 0, Math.PI / 4, 0); g.box(2.1, 0.05, 0.6, 0.55, 0.68, 0, WHITE, 0.5, 0, 0, -0.62); for (const z of [-0.3, 0.3]) g.box(2.1, 0.14, 0.04, 0.55, 0.75, z, WHITE, 0.5, 0, 0, -0.62); });
def('gtable', { size: [2.6, 2.4, 2.6], hp: 6, beh: 'fracture', shadow: false, deb: 0xe8e8e8, tints: [0xd8483a, 0x3a7ab8, 0xe8e0c8, 0x4a8a5a, 0xe0b040, 0xf0f0f0] }, (g) => { g.cyl(0.55, 0.55, 0.04, 12, 0, 0.72, 0, 0xe8e6e0, 0.6); g.cyl(0.04, 0.04, 0.72, 6, 0, 0.36, 0, 0x9a9a9a, 0.5);
  for (let i = 0; i < 4; i++) { const a = i * 1.5708 + 0.4; g.box(0.4, 0.04, 0.4, Math.cos(a) * 0.95, 0.44, Math.sin(a) * 0.95, 0xe8e6e0, 0.6); g.box(0.4, 0.4, 0.04, Math.cos(a) * 1.13, 0.66, Math.sin(a) * 1.13, 0xe8e6e0, 0.6, 0, -a + Math.PI / 2, 0); } g.cyl(0.025, 0.025, 2.2, 6, 0, 1.1, 0, 0x8a8a8a, 0.5); g.cone(1.25, 0.45, 8, 0, 2.1, 0, WHITE, 0.9); });
def('flowerbed', { size: [2.6, 0.5, 1.0], hp: 3, beh: 'fracture', shadow: false, deb: 0x5a4030 }, (g) => { g.box(2.6, 0.16, 1.0, 0, 0.08, 0, 0x4a3626, 1); const C = [0xd83a4a, 0xf0c030, 0xe86aa0, 0xf4f0e8, 0x9a5ad0, 0xf08030]; for (let i = 0; i < 14; i++) { const x = -1.15 + (i % 7) * 0.38, z = i < 7 ? -0.25 : 0.25; g.cone(0.14, 0.24, 5, x, 0.28, z, 0x3a6a2a, 0.9); g.box(0.13, 0.1, 0.13, x, 0.43, z, C[(i * 5 + 2) % 6], 0.8); } });
def('planter', { size: [1.3, 1.0, 0.55], hp: 6, beh: 'fracture', shadow: false, deb: 0x9a8a78, tints: [0x9a5a44, 0xb9b2a4, 0x6a6a6a, 0xa87a5a] }, (g) => { g.box(1.3, 0.42, 0.5, 0, 0.21, 0, WHITE, 0.9); g.add(new THREE.IcosahedronGeometry(0.42, 0), 0x3f6f2f, 0.95, -0.3, 0.68, 0, 0, 0, 0, 1, 0.8, 0.9); g.add(new THREE.IcosahedronGeometry(0.38, 0), 0x4a7a34, 0.95, 0.33, 0.64, 0, 0, 0.6, 0, 1, 0.8, 0.9); });
def('beanpoles', { size: [3.2, 1.9, 1.4], hp: 3, flam: 0.6, beh: 'burn', shadow: false, deb: WOOD }, (g) => { for (let i = 0; i < 6; i++) { const x = -1.4 + i * 0.56; g.cyl(0.02, 0.02, 1.9, 4, x, 0.92, 0.3, WOOD, 0.9, -0.3); g.cyl(0.02, 0.02, 1.9, 4, x, 0.92, -0.3, WOOD, 0.9, 0.3); g.cone(0.22, 1.3, 5, x, 0.75, 0, 0x3f7a2c, 0.95); } g.cyl(0.02, 0.02, 3.2, 4, 0, 1.78, 0, WOOD, 0.9, 0, 0, Math.PI / 2); });
def('mailbox', { core: 0.2, size: [0.3, 1.2, 0.45], hp: 3, beh: 'topple', shadow: false, tints: [0xc8483a, 0x2a4a7a, 0x3a3a3a, 0xe8c040, 0x4a7a4a] }, (g) => { g.box(0.07, 1.0, 0.07, 0, 0.5, 0, 0x6a5a48, 0.9); g.box(0.24, 0.2, 0.42, 0, 1.08, 0, WHITE, 0.5); });
def('picket', { size: [4, 1.05, 0.14], hp: 5, flam: 0.7, beh: 'fracture', shadow: false, deb: 0xe8e4da, tints: [0xf0ece2, 0xf0ece2, 0x7a5a3a, 0x4a6a44, 0xd8d0c0, 0x8a4a34, 0x5a4634] }, (g) => { for (let i = 0; i < 20; i++) g.box(0.09, i % 2 ? 0.95 : 1.0, 0.025, -1.9 + i * 0.2, 0.5, 0, WHITE, 0.8); g.box(4, 0.07, 0.04, 0, 0.3, -0.03, WHITE, 0.8); g.box(4, 0.07, 0.04, 0, 0.75, -0.03, WHITE, 0.8); for (const x of [-2, 2]) g.box(0.1, 1.05, 0.1, x, 0.52, -0.03, WHITE, 0.8); });
def('gate', { size: [3.2, 1.6, 0.3], hp: 12, beh: 'fracture', shadow: false, deb: 0x5a5a5a, tints: [0x2a2a2a, 0x3a5a3a, 0x7a2a22, 0xe8e4da, 0x4a3a2a] }, (g) => { for (const x of [-1.55, 1.55]) { g.box(0.28, 1.5, 0.28, x, 0.75, 0, 0xb9b2a4, 0.9); g.box(0.36, 0.08, 0.36, x, 1.54, 0, 0x9a9488, 0.9); } for (let i = 0; i < 14; i++) g.box(0.03, 1.1, 0.03, -1.3 + i * 0.2, 0.65, 0, WHITE, 0.5); g.box(2.7, 0.05, 0.05, 0, 0.15, 0, WHITE, 0.5); g.box(2.7, 0.05, 0.05, 0, 1.15, 0, WHITE, 0.5); });
def('pergola', { size: [3.4, 2.6, 3], hp: 10, flam: 0.7, beh: 'fracture', shadow: true, deb: WOOD }, (g) => { for (const x of [-1.5, 1.5]) for (const z of [-1.3, 1.3]) g.box(0.12, 2.3, 0.12, x, 1.15, z, WOOD, 0.9); for (let i = 0; i < 8; i++) g.box(3.5, 0.08, 0.06, 0, 2.35, -1.4 + i * 0.4, WOOD, 0.9); g.box(3.3, 0.16, 2.8, 0, 2.47, 0, 0x4a7a34, 1); });
def('pool', { size: [4.4, 1.2, 4.4], hp: 8, beh: 'fracture', shadow: false, deb: 0x4a8ab8 }, (g) => { g.cyl(2.1, 2.1, 1.05, 18, 0, 0.53, 0, 0x3a6a9a, 0.6); g.cyl(2.02, 2.02, 0.04, 18, 0, 1.07, 0, 0x4ab0d8, 0.05); g.box(0.08, 1.4, 0.5, 2.2, 0.7, 0, 0xe8e8e8, 0.5); });
def('trough', { size: [2.2, 0.7, 0.7], hp: 20, beh: 'fracture', shadow: false, deb: 0x8a8c8e }, (g) => { g.box(2.2, 0.5, 0.7, 0, 0.45, 0, 0x7a8086, 0.5); g.box(2.0, 0.03, 0.5, 0, 0.71, 0, 0x4a6a7a, 0.1); for (const x of [-0.9, 0.9]) g.box(0.08, 0.25, 0.6, x, 0.12, 0, 0x5a5e62, 0.6); });
def('beehives', { size: [2.6, 1.1, 0.7], hp: 6, flam: 0.7, beh: 'fracture', shadow: false, deb: WOOD }, (g) => { const C = [0xe8d070, 0x7aa0c8, 0xe8e4da, 0x8ab87a]; for (let i = 0; i < 4; i++) { const x = -0.98 + i * 0.65; g.box(0.5, 0.6, 0.5, x, 0.6, 0, C[i], 0.85); g.box(0.58, 0.06, 0.58, x, 0.93, 0, 0x5a5a5e, 0.7); g.box(0.08, 0.3, 0.08, x - 0.18, 0.15, 0, WOOD, 0.9); g.box(0.08, 0.3, 0.08, x + 0.18, 0.15, 0, WOOD, 0.9); } });
def('porch', { size: [2.6, 2.9, 1.7], hp: 14, beh: 'fracture', shadow: true, deb: 0xb9b2a4, tints: [0xa84a32, 0x5a5a5e, 0x7a2a22, 0x8a8680, 0x3f6a4a, 0x6a4a3a] }, (g) => { g.box(2.6, 0.18, 1.5, 0, 0.09, 0.75, 0xb9b2a4, 0.9); g.box(2.2, 0.1, 0.5, 0, 0.0, 1.7, 0xa9a294, 0.9); for (const x of [-1.15, 1.15]) g.box(0.12, 2.4, 0.12, x, 1.38, 1.38, 0xe8e4da, 0.8); g.box(2.8, 0.1, 1.75, 0, 2.72, 0.8, WHITE, 0.8, 0.22); g.box(1.0, 2.05, 0.06, 0, 1.2, 0.03, 0x4a3626, 0.8); });
def('chimney_s', { size: [0.7, 1.7, 0.7], hp: 20, beh: 'fracture', shadow: true, deb: 0x9a5a44, tints: [0x9a5a44, 0xb9b2a4, 0x8a4a3a, 0xa8a094, 0x7a4a3a] }, (g) => { g.box(0.6, 1.6, 0.6, 0, 0.8, 0, WHITE, 0.9); g.box(0.74, 0.1, 0.74, 0, 1.62, 0, 0x4a4a4a, 0.9); });
def('trailer', { size: [1.6, 1.0, 3.2], hp: 15, beh: 'fracture', shadow: false, deb: 0x8a8c8e, tints: [0x8a9096, 0x4a5a6a, 0x6a5a4a, 0x3a4a3a] }, (g) => { g.box(1.5, 0.45, 2.2, 0, 0.62, -0.3, WHITE, 0.6); g.box(0.06, 0.06, 1.2, 0, 0.45, 1.3, 0x4a4a4a, 0.6); for (const x of [-0.8, 0.8]) g.cyl(0.28, 0.28, 0.16, 10, x, 0.28, -0.3, TIRE, 0.9, 0, 0, Math.PI / 2); });
def('watertank', { size: [1.7, 3.0, 1.7], hp: 20, beh: 'fracture', shadow: true, deb: 0x3a3a3a, tints: [0x1c1c1c, 0x2a4a8a, 0x6a6a6a, 0xe8e4da] }, (g) => { for (const x of [-0.6, 0.6]) for (const z of [-0.6, 0.6]) g.box(0.08, 1.6, 0.08, x, 0.8, z, 0x6a5a48, 0.8); g.box(1.5, 0.08, 1.5, 0, 1.62, 0, 0x6a5a48, 0.8); g.cyl(0.72, 0.75, 1.25, 12, 0, 2.3, 0, WHITE, 0.6); g.cyl(0.25, 0.25, 0.08, 8, 0, 2.96, 0, WHITE, 0.6); });
def('oven', { size: [1.5, 1.4, 1.5], hp: 40, beh: 'fracture', shadow: false, deb: 0xa8784a, tints: [0xb88a5a, 0xa87a4a, 0xc8a070, 0x9a8a7a] }, (g) => { g.cyl(0.75, 0.8, 0.5, 10, 0, 0.25, 0, WHITE, 1); g.sph(0.72, 0, 0.5, 0, WHITE, 1, 1, 0.9, 1, 10, 6); g.box(0.42, 0.36, 0.1, 0, 0.68, 0.68, 0x141210, 1); });
def('jars', { size: [1.4, 0.9, 1.0], hp: 4, beh: 'fracture', shadow: false, deb: 0xa8643a }, (g) => { const P = [[-0.45, 0, 0.34, 0.8], [0.1, 0.1, 0.3, 0.7], [0.5, -0.15, 0.26, 0.6], [-0.1, -0.3, 0.22, 0.5]]; for (const [x, z, r, h] of P) { g.cyl(r * 0.55, r, h, 8, x, h / 2, z, 0xa8643a, 0.9); g.cyl(r * 0.4, r * 0.55, 0.08, 8, x, h + 0.03, z, 0x8a4e2c, 0.9); } });
def('tyres', { size: [1.3, 0.8, 1.3], hp: 10, flam: 0.9, beh: 'burn', shadow: false, deb: TIRE }, (g) => { for (let i = 0; i < 3; i++) g.cyl(0.36, 0.36, 0.22, 10, (i % 2) * 0.06, 0.11 + i * 0.22, 0, TIRE, 0.95); g.cyl(0.36, 0.36, 0.22, 10, 0.75, 0.36, 0.1, TIRE, 0.95, 0, 0, 1.2); });
def('scrap', { size: [2.2, 0.9, 1.6], hp: 20, beh: 'fracture', shadow: false, deb: RUST }, (g) => { g.box(1.6, 0.05, 1.0, 0, 0.3, 0, RUST, 0.8, 0.2, 0.3, 0.1); g.box(1.1, 0.05, 0.8, 0.3, 0.5, 0.2, 0x8a8c8e, 0.5, -0.3, 0.9, 0.15); g.cyl(0.3, 0.3, 0.9, 8, -0.6, 0.3, -0.3, 0x5a6a7a, 0.6, Math.PI / 2, 0.5); g.box(0.5, 0.4, 0.5, 0.7, 0.2, -0.4, 0x4a4a4a, 0.7, 0, 0.4); });
/* ---- v79: more of what stands about in a town and out in the country ---- */
// --- the street ---
def('phonebox', { size: [1.0, 2.5, 1.0], core: 0.5, hp: 15, beh: 'topple', deb: 0x8a8c8e, tints: [0xb8281e, 0x2a5a8a, 0xd8c030, 0x8a9094] }, (g) => { g.box(0.98, 0.1, 0.98, 0, 0.05, 0, 0x3a3a3a, 0.7); for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) g.box(0.08, 2.2, 0.08, x * 0.43, 1.2, z * 0.43, WHITE, 0.5); g.box(0.82, 1.9, 0.03, 0, 1.3, -0.43, GLASS, 0.06); g.box(0.03, 1.9, 0.82, -0.43, 1.3, 0, GLASS, 0.06); g.box(0.03, 1.9, 0.82, 0.43, 1.3, 0, GLASS, 0.06); g.box(1.0, 0.24, 1.0, 0, 2.38, 0, WHITE, 0.5); g.box(0.3, 0.45, 0.14, 0, 1.4, -0.33, 0x202022, 0.5); g.box(0.5, 0.03, 0.2, 0, 1.05, -0.3, 0x8a8c8e, 0.4); });
def('postbox', { size: [0.55, 1.5, 0.55], core: 0.27, hp: 12, beh: 'topple', shadow: false, deb: 0x9a2a20, tints: [0xb8281e, 0xd8c030, 0x2a4a8a] }, (g) => { g.cyl(0.26, 0.26, 0.1, 12, 0, 0.05, 0, 0x1a1a1a, 0.7); g.cyl(0.21, 0.23, 1.2, 12, 0, 0.7, 0, WHITE, 0.5); g.cyl(0.25, 0.22, 0.07, 12, 0, 1.32, 0, WHITE, 0.5); g.sph(0.23, 0, 1.34, 0, WHITE, 0.5, 1, 0.5, 1); g.box(0.2, 0.03, 0.02, 0, 1.1, 0.215, 0x111111, 0.6); g.box(0.16, 0.2, 0.01, 0, 0.8, 0.225, 0xe8e4d8, 0.6); });
def('bollards', { size: [3.3, 0.95, 0.3], hp: 30, beh: 'fracture', shadow: false, deb: 0x5a5e62 }, (g) => { for (const x of [-1.5, 0, 1.5]) { g.cyl(0.08, 0.1, 0.85, 8, x, 0.43, 0, 0x34383c, 0.5); g.sph(0.1, x, 0.88, 0, 0x34383c, 0.5); g.cyl(0.088, 0.088, 0.08, 8, x, 0.66, 0, 0xe8e4d8, 0.5); } for (const x of [-0.75, 0.75]) g.box(1.4, 0.03, 0.03, x, 0.6, 0, 0x2a2a2a, 0.5, 0, 0, 0.0); });
def('bikerack', { size: [2.6, 0.9, 0.8], hp: 10, beh: 'fracture', shadow: false, deb: 0x6a6e70 }, (g) => { for (let i = 0; i < 4; i++) { const x = -0.98 + i * 0.65; g.box(0.045, 0.8, 0.045, x, 0.4, -0.3, 0x9a9ea2, 0.35); g.box(0.045, 0.8, 0.045, x, 0.4, 0.3, 0x9a9ea2, 0.35); g.box(0.045, 0.045, 0.64, x, 0.8, 0, 0x9a9ea2, 0.35); } g.box(2.5, 0.04, 0.08, 0, 0.02, -0.3, 0x6a6e70, 0.5); g.box(2.5, 0.04, 0.08, 0, 0.02, 0.3, 0x6a6e70, 0.5); });
def('cafe_set', { size: [3.0, 2.5, 3.0], hp: 6, flam: 0.5, beh: 'fracture', shadow: true, deb: 0xd8d0c0, tints: [0xc8402e, 0xe8e0c8, 0x2f6f4a, 0xe0b030, 0x2f5f9a, 0xd87030] }, (g) => { g.cyl(0.42, 0.42, 0.04, 14, 0, 0.74, 0, 0xdedad0, 0.4); g.cyl(0.04, 0.04, 0.72, 6, 0, 0.37, 0, 0x4a4a4a, 0.5); g.cyl(0.25, 0.27, 0.03, 10, 0, 0.02, 0, 0x4a4a4a, 0.5);
  for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.5, x = Math.sin(a) * 0.85, z = Math.cos(a) * 0.85; g.box(0.42, 0.04, 0.42, x, 0.45, z, 0x5a4634, 0.7, 0, a); g.box(0.42, 0.42, 0.04, x + Math.sin(a) * 0.2, 0.68, z + Math.cos(a) * 0.2, 0x5a4634, 0.7, 0, a); for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) g.box(0.03, 0.45, 0.03, x + u * 0.18, 0.22, z + v * 0.18, 0x8a8c8e, 0.4); }
  g.cyl(0.03, 0.03, 2.4, 6, 0.55, 1.2, -0.45, 0xd8d8d0, 0.4); g.cone(1.45, 0.5, 8, 0.55, 2.3, -0.45, WHITE, 0.85); g.cyl(0.28, 0.3, 0.12, 8, 0.55, 0.06, -0.45, 0x5a5a5a, 0.7); });
def('monument', { size: [3.6, 8.2, 3.6], core: 1.3, hp: 260, beh: 'fracture', deb: 0xb8b0a0, bigDebris: true }, (g) => { g.box(3.6, 0.3, 3.6, 0, 0.15, 0, 0xa8a094, 0.9); g.box(2.8, 0.3, 2.8, 0, 0.45, 0, 0xb0a89c, 0.9); g.box(1.7, 1.7, 1.7, 0, 1.45, 0, 0xc4bcae, 0.85); g.box(2.0, 0.18, 2.0, 0, 2.38, 0, 0xb0a89c, 0.85); g.cyl(0.32, 0.6, 5.0, 4, 0, 4.95, 0, 0xcfc8ba, 0.8, 0, Math.PI / 4); g.cone(0.45, 0.6, 4, 0, 7.75, 0, 0xcfc8ba, 0.8, 0, Math.PI / 4); g.box(1.1, 0.8, 0.04, 0, 1.5, 0.86, 0x4a4438, 0.5); g.cyl(0.38, 0.38, 0.08, 12, 0, 0.75, 1.0, 0x2f5a34, 0.9, 1.1); for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) g.cyl(0.07, 0.09, 0.7, 6, x * 1.65, 0.65, z * 1.65, 0x2a2a2c, 0.5); });
def('statue', { size: [1.7, 4.4, 1.7], core: 0.8, hp: 160, beh: 'topple', deb: 0x8a9a8a }, (g) => { g.box(1.7, 0.25, 1.7, 0, 0.12, 0, 0xa8a094, 0.9); g.box(1.2, 1.7, 1.2, 0, 1.1, 0, 0xc0b8aa, 0.85); g.box(1.4, 0.14, 1.4, 0, 2.02, 0, 0xa8a094, 0.85); const B = 0x4a6a5a; g.cyl(0.24, 0.3, 1.0, 8, 0, 2.6, 0, B, 0.45); g.cyl(0.28, 0.24, 0.75, 8, 0, 3.45, 0, B, 0.45); g.sph(0.17, 0, 4.02, 0, B, 0.45); g.cyl(0.07, 0.08, 0.8, 6, 0.36, 3.5, 0.05, B, 0.45, 0, 0, -0.5); g.cyl(0.07, 0.08, 0.75, 6, -0.3, 3.35, 0.1, B, 0.45, 0.4, 0, 0.25); g.box(0.7, 0.4, 0.03, 0, 1.2, 0.61, 0x3a3428, 0.5); });
def('flagpole', { size: [1.6, 9, 0.4], core: 0.15, hp: 10, beh: 'topple', shadow: false, deb: 0xc8c8c8, tints: [0xc8402e, 0x2f5f9a, 0xe8e0c8, 0x2f7a4a, 0xe0b030] }, (g) => { g.cyl(0.05, 0.08, 9, 6, 0, 4.5, 0, 0xd8d8d4, 0.35); g.sph(0.1, 0, 9.05, 0, 0xd8b040, 0.3); g.box(1.5, 0.95, 0.02, 0.8, 8.3, 0, WHITE, 0.9, 0, 0, -0.05); g.cyl(0.22, 0.25, 0.25, 8, 0, 0.12, 0, 0x8a8a84, 0.9); });
def('signpost', { size: [1.5, 3.1, 0.3], core: 0.15, hp: 6, beh: 'topple', shadow: false, deb: 0xe8e8e8 }, (g) => { g.cyl(0.045, 0.045, 3.0, 6, 0, 1.5, 0, 0x8a8c8e, 0.4); g.box(1.1, 0.24, 0.03, 0.55, 2.8, 0, 0xf0f0ea, 0.5); g.box(1.0, 0.24, 0.03, -0.5, 2.5, 0, 0x2a5a9a, 0.5, 0, 0.5); g.box(0.9, 0.22, 0.03, 0.45, 2.2, 0, 0xe0c040, 0.5, 0, -0.9); g.box(0.6, 0.02, 0.035, 0.55, 2.8, 0, 0x1a1a1a, 0.6); });
def('adcolumn', { size: [1.4, 3.6, 1.4], core: 0.7, hp: 60, beh: 'fracture', deb: 0xb8b0a0, tints: [0xd8c8a0, 0xc8d0d8, 0xd8b0a0, 0xb8c8a8] }, (g) => { g.cyl(0.7, 0.72, 0.3, 14, 0, 0.15, 0, 0x5a5a56, 0.8); g.cyl(0.62, 0.62, 2.5, 14, 0, 1.55, 0, WHITE, 0.8); g.cyl(0.74, 0.66, 0.16, 14, 0, 2.88, 0, 0x3a4a3e, 0.6); g.cone(0.7, 0.55, 14, 0, 3.22, 0, 0x3a4a3e, 0.6); g.sph(0.09, 0, 3.52, 0, 0x3a4a3e, 0.5);
  const C = [0xc8402e, 0x2f5f9a, 0xf0e8d0, 0xe0b030, 0x2f7a4a, 0x1a1a1a]; for (let i = 0; i < 7; i++) { const a = i * 0.9; g.box(0.5, 0.7 + (i % 3) * 0.15, 0.02, Math.sin(a) * 0.625, 1.0 + (i % 2) * 0.9 + (i % 3) * 0.1, Math.cos(a) * 0.625, C[i % 6], 0.85, 0, a); } });
def('hoop', { size: [1.3, 3.7, 1.7], core: 0.2, hp: 15, beh: 'topple', shadow: false, deb: 0x8a8c8e }, (g) => { g.cyl(0.07, 0.07, 3.1, 6, 0, 1.55, -0.6, 0x5a5e62, 0.4); g.box(0.07, 0.07, 0.9, 0, 3.1, -0.2, 0x5a5e62, 0.4); g.box(1.2, 0.85, 0.04, 0, 3.25, 0.25, 0xf0f0ea, 0.5); g.box(0.45, 0.33, 0.045, 0, 3.1, 0.255, 0xc8402e, 0.5); g.cyl(0.23, 0.23, 0.03, 12, 0, 3.02, 0.52, 0xd85020, 0.4); g.cyl(0.2, 0.14, 0.35, 8, 0, 2.84, 0.52, 0xe8e8e8, 0.9); });
def('bandstand', { size: [6.6, 5.2, 6.6], hp: 90, flam: 0.4, beh: 'fracture', deb: 0xc8c0b0, tints: [0x3a5a4a, 0x7a3a2a, 0x4a4a52, 0x2f4a6a] }, (g) => { g.cyl(3.0, 3.15, 0.7, 8, 0, 0.35, 0, 0xb8b0a2, 0.9); g.cyl(2.9, 2.9, 0.06, 8, 0, 0.72, 0, 0x8a6a45, 0.8); for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283 + 0.3927, x = Math.sin(a) * 2.75, z = Math.cos(a) * 2.75; g.cyl(0.07, 0.08, 2.7, 6, x, 2.05, z, 0xe8e4d8, 0.5); if (i !== 0) { const a2 = a + 0.3927, r2 = 2.75 * 0.924; g.box(2.1, 0.05, 0.05, Math.sin(a2) * r2, 1.6, Math.cos(a2) * r2, 0xe8e4d8, 0.5, 0, a2); g.box(2.1, 0.4, 0.02, Math.sin(a2) * r2, 1.25, Math.cos(a2) * r2, 0xd8d4c8, 0.6, 0, a2); } }
  g.cyl(3.35, 3.35, 0.14, 8, 0, 3.45, 0, 0xe8e4d8, 0.6); g.cone(3.5, 1.5, 8, 0, 4.25, 0, WHITE, 0.6, 0, 0.3927); g.sph(0.15, 0, 5.05, 0, 0xd8b040, 0.3); g.box(1.4, 0.7, 1.0, 0, 0.35, 3.3, 0xb8b0a2, 0.9); });
// --- a building site ---
def('scaffold', { size: [6, 6.4, 1.5], hp: 40, beh: 'fracture', deb: 0x8a8c8e }, (g) => { const S = 0x9a9ea2; for (const x of [-2.9, 0, 2.9]) for (const z of [-0.6, 0.6]) g.cyl(0.035, 0.035, 6.4, 5, x, 3.2, z, S, 0.4); for (const y of [2, 4, 6]) { g.box(5.9, 0.05, 0.05, 0, y, -0.6, S, 0.4); g.box(5.9, 0.05, 0.05, 0, y, 0.6, S, 0.4); for (const x of [-2.9, 0, 2.9]) g.box(0.05, 0.05, 1.2, x, y, 0, S, 0.4); g.box(5.8, 0.05, 1.0, 0, y + 0.04, 0, 0xb89a68, 0.9); g.box(5.9, 0.04, 0.04, 0, y + 1.0, 0.6, S, 0.4); g.box(5.9, 0.15, 0.03, 0, y + 0.14, 0.62, 0xb89a68, 0.9); }
  g.box(0.04, 3.5, 0.04, -1.45, 1.0, 0.62, S, 0.4, 0, 0, 0.96); g.box(0.04, 3.5, 0.04, 1.45, 3.0, 0.62, S, 0.4, 0, 0, -0.96); g.box(0.5, 2.3, 0.05, 2.5, 1.0, 0, 0xc8a040, 0.6, 0.5); g.box(0.5, 2.3, 0.05, -2.5, 3.0, 0, 0xc8a040, 0.6, 0.5); g.box(2.8, 1.9, 0.02, -1.45, 5.0, 0.65, 0x3a6a4a, 0.95); });
def('skip', { size: [1.9, 1.5, 3.6], hp: 80, beh: 'fracture', deb: 0x8a8070, tints: [0xd8a020, 0x2f5f8a, 0x8a3a2a, 0x4a6a4a] }, (g) => { g.box(1.7, 1.1, 2.4, 0, 0.65, 0, WHITE, 0.6); g.box(1.7, 0.05, 0.9, 0, 0.72, 1.5, WHITE, 0.6, 0.85); g.box(1.7, 0.05, 0.9, 0, 0.72, -1.5, WHITE, 0.6, -0.85); for (const s of [-1, 1]) { g.box(0.08, 0.12, 3.5, s * 0.86, 1.2, 0, WHITE, 0.5); g.box(0.1, 0.3, 0.1, s * 0.9, 0.9, 0.7, 0x3a3a3a, 0.5); g.box(0.1, 0.3, 0.1, s * 0.9, 0.9, -0.7, 0x3a3a3a, 0.5); }
  g.box(1.5, 0.3, 2.6, 0, 1.2, 0, 0x8a8478, 1, 0.05, 0.1); g.box(0.7, 0.3, 0.5, 0.3, 1.4, 0.4, 0xa89888, 1, 0.3, 0.6, 0.2); g.box(0.9, 0.08, 0.2, -0.2, 1.45, -0.6, 0x8a6a45, 0.9, 0.1, 1.0, 0.3); g.box(0.5, 0.25, 0.4, -0.4, 1.38, 0.9, 0xb85a3a, 1, 0.4, 0.2); });
def('mixer', { size: [1.3, 1.6, 2.0], hp: 25, beh: 'fracture', shadow: false, deb: 0xd87020 }, (g) => { const O = 0xd87020; g.box(0.9, 0.08, 1.6, 0, 0.45, 0, O, 0.5); g.box(0.08, 0.9, 0.08, -0.4, 0.9, 0.2, O, 0.5); g.box(0.08, 0.9, 0.08, 0.4, 0.9, 0.2, O, 0.5); g.cyl(0.34, 0.48, 0.75, 12, 0, 1.15, 0.1, O, 0.5, 0.95); g.cyl(0.3, 0.3, 0.02, 12, 0, 1.38, 0.42, 0x3a3a3a, 0.9, 0.95); g.box(0.4, 0.4, 0.5, 0, 0.75, -0.6, 0x4a4a4a, 0.6); for (const s of [-1, 1]) g.cyl(0.24, 0.24, 0.1, 10, s * 0.52, 0.24, -0.3, TIRE, 0.95, 0, 0, Math.PI / 2); g.box(0.05, 0.45, 0.05, 0, 0.22, 0.7, O, 0.5); g.box(0.04, 0.04, 0.7, 0, 0.85, 1.0, O, 0.5); });
def('pallets', { size: [2.7, 1.5, 1.3], hp: 30, flam: 0.3, beh: 'fracture', shadow: false, deb: 0xb85a3a }, (g) => { for (const [x, c, h] of [[-0.7, 0xb85a3a, 1.0], [0.7, 0xb8b4a8, 0.75]]) { for (const z of [-0.45, 0, 0.45]) g.box(1.2, 0.1, 0.1, x, 0.05, z, 0xa88a5a, 0.9); g.box(1.2, 0.03, 1.1, x, 0.12, 0, 0xb89a68, 0.9); g.box(1.12, h, 1.02, x, 0.14 + h / 2, 0, c, 0.9); for (let y = 0.34; y < h; y += 0.2) g.box(1.14, 0.015, 1.04, x, y, 0, 0x6a5a50, 1); g.box(1.14, 0.03, 0.04, x, 0.14 + h * 0.6, 0.51, 0x1a1a1a, 0.5); }
  g.box(0.5, 0.14, 0.75, 0.7, 0.98, 0.05, 0xd8d4c8, 0.9, 0, 0.2); g.box(0.5, 0.14, 0.75, 0.75, 1.12, -0.05, 0xd8d4c8, 0.9, 0, -0.15); });
def('sandpile', { size: [4.2, 1.4, 4.2], hp: 400, beh: 'fracture', shadow: false, deb: 0xc8b080, fixed: true, tints: [0xd8c090, 0xb0aaa0, 0xc8a878] }, (g) => { g.cone(2.1, 1.35, 12, 0, 0.67, 0, WHITE, 1); g.cone(1.2, 0.7, 9, 1.3, 0.35, 0.8, WHITE, 1); g.box(0.04, 1.3, 0.04, -0.9, 0.9, 0.9, 0x8a6a45, 0.8, 0.3, 0, 0.25); g.box(0.22, 0.3, 0.03, -1.05, 0.3, 0.72, 0x5a5e62, 0.5, 0.3, 0, 0.25); });
def('pipes', { size: [3.2, 2.0, 2.6], hp: 120, beh: 'fracture', shadow: true, deb: 0xa8a49a }, (g) => { const rows = [[-1.05, 0, 1.05], [-0.52, 0.52], [0]]; rows.forEach((r, k) => { for (const x of r) { g.cyl(0.5, 0.5, 2.5, 12, x, 0.5 + k * 0.87, 0, 0xb0aca2, 0.9, Math.PI / 2); g.cyl(0.4, 0.4, 2.52, 10, x, 0.5 + k * 0.87, 0, 0x3a3a38, 1, Math.PI / 2); } }); for (const z of [-0.8, 0.8]) g.box(3.2, 0.1, 0.12, 0, 0.05, z, 0x8a6a45, 0.9); });
def('cable_drum', { size: [1.3, 2.1, 2.1], hp: 40, flam: 0.4, beh: 'fracture', deb: 0x9a7a50 }, (g) => { for (const s of [-1, 1]) { g.cyl(1.05, 1.05, 0.08, 16, s * 0.55, 1.05, 0, 0xa8875a, 0.9, 0, 0, Math.PI / 2); g.cyl(0.14, 0.14, 0.1, 8, s * 0.6, 1.05, 0, 0x3a3a3a, 0.5, 0, 0, Math.PI / 2); } g.cyl(0.78, 0.78, 1.0, 14, 0, 1.05, 0, 0x1c1c1e, 0.6, 0, 0, Math.PI / 2); g.box(0.5, 0.12, 0.3, 0, 0.06, 0.85, 0x8a6a45, 0.9); g.box(0.5, 0.12, 0.3, 0, 0.06, -0.85, 0x8a6a45, 0.9); });
def('portaloo', { size: [1.2, 2.4, 1.2], core: 0.6, hp: 12, beh: 'topple', deb: 0x3a7ab0, tints: [0x2f7fb8, 0x3f9a5a, 0x7a8a92] }, (g) => { g.box(1.15, 2.1, 1.15, 0, 1.1, 0, WHITE, 0.6); g.box(1.25, 0.14, 1.25, 0, 2.25, 0, 0xe8e8e4, 0.6); g.box(0.75, 1.8, 0.03, 0, 1.05, 0.585, 0xe8e8e4, 0.6); g.box(0.08, 0.12, 0.05, 0.28, 1.1, 0.61, 0x2a2a2a, 0.5); g.box(1.25, 0.1, 1.25, 0, 0.05, 0, 0x3a3a3a, 0.7); g.cyl(0.07, 0.07, 0.35, 6, -0.35, 2.45, -0.35, 0x3a3a3a, 0.6); });
def('site_fence', { size: [3.5, 2.1, 0.5], hp: 8, beh: 'topple', shadow: false, deb: 0x9a9ea2 }, (g) => { const S = 0xa8acb0; g.box(0.05, 2.0, 0.05, -1.7, 1.05, 0, S, 0.4); g.box(0.05, 2.0, 0.05, 1.7, 1.05, 0, S, 0.4); g.box(3.4, 0.05, 0.05, 0, 2.05, 0, S, 0.4); g.box(3.4, 0.05, 0.05, 0, 0.2, 0, S, 0.4); g.box(3.4, 0.04, 0.04, 0, 1.1, 0, S, 0.4); for (let x = -1.5; x <= 1.5; x += 0.25) g.box(0.014, 1.85, 0.014, x, 1.1, 0, S, 0.4); for (let y = 0.45; y < 2; y += 0.3) g.box(3.4, 0.014, 0.014, 0, y, 0, S, 0.4); for (const x of [-1.7, 1.7]) g.box(0.25, 0.14, 0.5, x, 0.07, 0, 0x9a968c, 0.9); });
def('site_cabin', { size: [2.5, 2.7, 6.1], hp: 70, flam: 0.4, beh: 'wreck', deb: 0xc8c8c0, tints: [0xe8e6de, 0xd8c040, 0x6a8aa0, 0x9aa49a] }, (g) => { g.box(2.44, 2.5, 6.0, 0, 1.4, 0, WHITE, 0.55); for (let z = -2.8; z <= 2.8; z += 0.4) g.box(2.48, 2.3, 0.05, 0, 1.4, z, WHITE, 0.55); g.box(2.5, 0.1, 6.06, 0, 2.68, 0, 0xd0d0cc, 0.5); g.box(0.04, 0.9, 1.3, 1.23, 1.75, 1.4, GLASS, 0.06); g.box(0.04, 0.9, 1.3, 1.23, 1.75, -0.4, GLASS, 0.06); g.box(0.04, 1.95, 0.85, 1.23, 1.15, -2.2, 0x5a6a72, 0.5); g.box(0.6, 0.15, 0.9, 1.5, 0.08, -2.2, 0x8a6a45, 0.9); for (const z of [-2.6, 2.6]) g.box(2.3, 0.15, 0.3, 0, 0.08, z, 0x8a8478, 0.9); });
def('frame', { size: [12, 10.4, 9], hp: 900, beh: 'fracture', deb: 0xb0aca2, bigDebris: true }, (g) => { const C = 0xb4b0a6; for (let f = 0; f < 3; f++) { g.box(12, 0.26, 9, 0, 3.2 * (f + 1) - 0.13, 0, f === 2 ? 0xa8a49a : C, 0.95); for (const x of [-5.7, -1.9, 1.9, 5.7]) for (const z of [-4.2, 0, 4.2]) g.box(0.36, 3.0, 0.36, x, 3.2 * f + 1.5, z, C, 0.95); }
  g.box(2.6, 9.6, 3.2, 3.8, 4.8, -2.6, 0xa8a49a, 0.95); g.box(1.0, 2.1, 0.1, 3.8, 1.05, -0.98, 0x2a2a2a, 0.9); for (const x of [-5.7, -1.9, 1.9, 5.7]) for (const z of [-4.2, 0, 4.2]) for (const [u, v] of [[-0.1, -0.1], [0.1, 0.1], [-0.1, 0.1], [0.1, -0.1]]) g.box(0.025, 0.8, 0.025, x + u, 10.0, z + v, 0x6a3a24, 0.7);
  for (let x = -5; x < 2; x += 1.2) g.box(0.08, 2.8, 0.08, x, 7.8, 4.3, 0x8a6a45, 0.9); g.box(7.4, 0.12, 0.05, -1.6, 7.5, 4.36, 0xd8a020, 0.6); g.box(12, 0.9, 0.04, 0, 3.75, 4.52, 0xd87020, 0.9); g.box(3.6, 0.5, 2.2, -3.5, 6.65, 1.2, 0xb85a3a, 1); g.box(1.6, 0.4, 1.6, 1.0, 3.4, 2.5, 0xb8b4a8, 1); });
def('digger', { size: [2.6, 3.2, 7.4], hp: 70, flam: 0.5, beh: 'wreck', boom: 0.2, deb: 0xd8a020, tints: [0xd8a020, 0xd87020, 0xc8c020] }, (g) => { for (const s of [-1, 1]) { g.box(0.5, 0.7, 3.4, s * 1.0, 0.36, -0.8, 0x1c1c1c, 0.9); g.cyl(0.35, 0.35, 0.52, 10, s * 1.0, 0.36, 0.9, 0x1c1c1c, 0.9, 0, 0, Math.PI / 2); g.cyl(0.35, 0.35, 0.52, 10, s * 1.0, 0.36, -2.5, 0x1c1c1c, 0.9, 0, 0, Math.PI / 2); }
  g.cyl(0.6, 0.6, 0.3, 12, 0, 0.85, -0.8, 0x3a3a3a, 0.7); g.box(2.5, 1.0, 3.2, 0, 1.5, -1.2, WHITE, 0.5); g.box(1.0, 1.3, 1.5, -0.7, 2.5, -0.2, WHITE, 0.5); g.box(1.02, 0.8, 1.3, -0.7, 2.65, -0.15, GLASS, 0.06); g.box(2.5, 0.5, 0.6, 0, 1.4, -2.9, 0x3a3a3a, 0.7);
  g.box(0.36, 0.42, 3.6, 0.5, 3.05, 1.6, WHITE, 0.5, -0.6); g.box(0.3, 0.34, 2.6, 0.5, 2.9, 4.05, WHITE, 0.5, 0.95); g.box(0.9, 0.7, 0.8, 0.5, 1.5, 4.9, 0x3a3a3a, 0.6, 0.4); g.cyl(0.07, 0.07, 1.8, 6, 0.5, 2.6, 1.2, 0xc8c8c8, 0.3, 0.75); g.cyl(0.06, 0.06, 1.5, 6, 0.5, 3.5, 3.3, 0xc8c8c8, 0.3, 1.9); });
def('forklift', { size: [1.3, 2.2, 3.0], hp: 40, flam: 0.5, beh: 'wreck', boom: 0.15, deb: 0xd8a020, tints: [0xd8a020, 0xc8402e, 0xd87020] }, (g) => { g.box(1.2, 0.8, 1.9, 0, 0.7, -0.3, WHITE, 0.5); g.box(1.2, 0.5, 0.6, 0, 1.2, -1.0, 0x2a2a2a, 0.6); for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) g.box(0.06, 1.2, 0.06, x * 0.52, 1.6, -0.2 + z * 0.55, 0x2a2a2a, 0.5); g.box(1.15, 0.05, 1.25, 0, 2.2, -0.2, 0x2a2a2a, 0.5); g.box(0.5, 0.5, 0.5, 0, 1.0, -0.1, 0x1a1a1a, 0.8);
  for (const s of [-1, 1]) { g.box(0.1, 2.1, 0.12, s * 0.4, 1.15, 0.75, 0x3a3a3a, 0.5); g.box(0.12, 0.05, 1.1, s * 0.3, 0.14, 1.35, 0x5a5e62, 0.4); g.cyl(0.28, 0.28, 0.22, 10, s * 0.55, 0.28, 0.45, TIRE, 0.95, 0, 0, Math.PI / 2); g.cyl(0.22, 0.22, 0.18, 10, s * 0.5, 0.22, -0.95, TIRE, 0.95, 0, 0, Math.PI / 2); } g.box(0.9, 0.5, 0.05, 0, 0.5, 0.82, 0x3a3a3a, 0.5); });
// --- fuel and power ---
def('fuel_canopy', { size: [14, 5.8, 8], hp: 140, beh: 'fracture', deb: 0xd8d8d0, bigDebris: true, tints: [0xc8302a, 0x2f6fb0, 0x2f8a4a, 0xe0b020, 0xd86020] }, (g) => { for (const x of [-4.5, 4.5]) { g.box(0.45, 4.9, 0.45, x, 2.45, 0, 0xe8e8e4, 0.5); g.box(1.4, 0.2, 3.6, x, 0.1, 0, 0xb8b4aa, 0.9); g.box(0.5, 0.8, 0.5, x, 0.5, 0, WHITE, 0.5); } g.box(14, 0.7, 8, 0, 5.25, 0, 0xe8e8e4, 0.5); g.box(14.06, 0.42, 8.06, 0, 5.3, 0, WHITE, 0.45); g.box(13.6, 0.03, 7.6, 0, 4.88, 0, 0xf4f4ee, 0.3); for (const x of [-4.5, 0, 4.5]) for (const z of [-2.4, 2.4]) g.box(1.2, 0.04, 0.4, x, 4.86, z, 0xfffbe0, 0.2); });
def('fuel_pump', { size: [1.0, 2.0, 0.6], core: 0.5, hp: 20, flam: 0.9, beh: 'explode', boom: 1.2, blast: 5, shadow: false, deb: 0xd8d8d0, tints: [0xc8302a, 0x2f6fb0, 0x2f8a4a, 0xe0b020, 0xe8e8e4] }, (g) => { g.box(0.9, 1.5, 0.5, 0, 0.9, 0, 0xe8e8e4, 0.45); g.box(0.92, 0.35, 0.52, 0, 1.75, 0, WHITE, 0.45); g.box(0.92, 0.25, 0.52, 0, 0.28, 0, WHITE, 0.45); for (const s of [-1, 1]) { g.box(0.6, 0.35, 0.02, 0, 1.3, s * 0.26, 0x1a2028, 0.2); g.box(0.07, 0.3, 0.1, 0.3, 0.9, s * 0.3, 0x1a1a1a, 0.6); g.box(0.07, 0.3, 0.1, -0.3, 0.9, s * 0.3, 0x2f8a4a, 0.6); g.cyl(0.02, 0.02, 0.7, 5, 0.38, 0.75, s * 0.3, 0x1a1a1a, 0.8, 0, 0, 0.3); } });
def('totem', { size: [1.9, 7.4, 0.5], core: 0.5, hp: 60, beh: 'topple', deb: 0xd8d8d0, tints: [0xc8302a, 0x2f6fb0, 0x2f8a4a, 0xe0b020, 0xd86020] }, (g) => { g.box(0.5, 2.6, 0.3, 0, 1.3, 0, 0xc8c8c4, 0.5); g.box(1.8, 4.8, 0.44, 0, 5.0, 0, WHITE, 0.45); g.box(1.5, 1.2, 0.46, 0, 6.5, 0, 0xf4f4ee, 0.4); for (let i = 0; i < 4; i++) { g.box(1.5, 0.6, 0.46, 0, 5.3 - i * 0.75, 0, 0x16181c, 0.3); g.box(0.6, 0.3, 0.47, 0.35, 5.3 - i * 0.75, 0, i === 1 ? 0x40d860 : 0xf0e060, 0.3); } });
def('pylon', { size: [15, 33, 6], core: 2.6, hp: 260, beh: 'topple', deb: 0x8a9094 }, (g) => { const S = 0x8e9498; for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { g.box(0.16, 20.3, 0.16, sx * 1.85, 10, sz * 1.85, S, 0.5, sz * 0.118, 0, -sx * 0.118); g.box(0.12, 13.1, 0.12, sx * 0.45, 26.4, sz * 0.45, S, 0.5, sz * 0.03, 0, -sx * 0.03); }
  for (let i = 0; i < 6; i++) { const y = 2 + i * 3.4, hw = 3.05 - 2.4 * (y / 20), dy = 3.4; for (const s of [-1, 1]) { g.box(hw * 2, 0.08, 0.08, 0, y, s * hw, S, 0.5); g.box(0.08, 0.08, hw * 2, s * hw, y, 0, S, 0.5); const L = Math.hypot(hw * 2, dy), a = Math.atan2(dy, hw * 2); g.box(L, 0.06, 0.06, 0, y - dy / 2, s * hw * 1.07, S, 0.5, 0, 0, (i % 2 ? 1 : -1) * a); g.box(0.06, 0.06, L, s * hw * 1.07, y - dy / 2, 0, S, 0.5, (i % 2 ? 1 : -1) * a, 0, 0); } }
  for (let y = 21.5; y < 33; y += 2.3) for (const s of [-1, 1]) { g.box(1.0, 0.06, 0.06, 0, y, s * 0.5, S, 0.5); g.box(0.06, 0.06, 1.0, s * 0.5, y, 0, S, 0.5); g.box(1.3, 0.05, 0.05, 0, y + 1.15, s * 0.5, S, 0.5, 0, 0, 1.1); }
  [[22.5, 7.2], [26.5, 5.6], [30.5, 4.2]].forEach(([y, L]) => { for (const s of [-1, 1]) { g.box(L, 0.1, 0.1, s * L / 2, y + 0.55, 0.3, S, 0.5, 0, 0, s * 0.15); g.box(L, 0.1, 0.1, s * L / 2, y + 0.55, -0.3, S, 0.5, 0, 0, s * 0.15); g.box(L, 0.08, 0.08, s * L / 2, y, 0, S, 0.5); g.cyl(0.07, 0.07, 1.5, 6, s * (L - 0.2), y - 0.8, 0, 0x6a4a3a, 0.4); for (let k = 0; k < 4; k++) g.cyl(0.14, 0.14, 0.05, 8, s * (L - 0.2), y - 0.3 - k * 0.32, 0, 0x7a5a48, 0.3); } });
  g.cone(0.5, 1.4, 4, 0, 33.4, 0, S, 0.5, 0, Math.PI / 4); for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) g.box(0.9, 0.5, 0.9, sx * 3.05, 0.2, sz * 3.05, 0xa8a49a, 0.9); });
def('transformer', { size: [3.2, 3.8, 2.4], hp: 90, flam: 0.7, beh: 'burn', deb: 0x6a7a74 }, (g) => { const G = 0x7a8a84; g.box(3.2, 0.25, 2.4, 0, 0.12, 0, 0xa8a49a, 0.9); g.box(2.0, 2.0, 1.3, 0, 1.3, 0, G, 0.5); for (const s of [-1, 1]) for (let x = -0.85; x <= 0.86; x += 0.17) g.box(0.04, 1.6, 0.42, x, 1.3, s * 0.86, 0x6a7a74, 0.5); for (const x of [-0.6, 0, 0.6]) { g.cyl(0.09, 0.12, 0.9, 8, x, 2.75, 0.2, 0x7a5a48, 0.3); for (let k = 0; k < 4; k++) g.cyl(0.17, 0.17, 0.05, 8, x, 2.5 + k * 0.2, 0.2, 0x7a5a48, 0.3); g.cyl(0.06, 0.08, 0.5, 6, x * 0.7, 2.55, -0.4, 0xd8d0c0, 0.3); }
  g.cyl(0.3, 0.3, 1.5, 10, 0, 2.75, -0.1, G, 0.5, 0, 0, Math.PI / 2); g.box(0.5, 0.7, 0.3, 1.2, 1.0, 0, 0x5a6a64, 0.5); g.box(0.4, 0.3, 0.02, -0.4, 1.4, 0.66, 0xe0c040, 0.5); });
def('gantry', { size: [10.5, 8.6, 1.4], core: 0.6, hp: 120, beh: 'topple', deb: 0x8a9094 }, (g) => { const S = 0x8e9498; for (const s of [-1, 1]) { g.box(0.16, 8.2, 0.16, s * 4.9, 4.1, 0.5, S, 0.5, -0.06); g.box(0.16, 8.2, 0.16, s * 4.9, 4.1, -0.5, S, 0.5, 0.06); for (let y = 1.5; y < 8; y += 1.6) g.box(0.07, 0.07, 1.0 - y * 0.09, s * 4.9, y, 0, S, 0.5); }
  g.box(10.2, 0.14, 0.14, 0, 8.2, 0.25, S, 0.5); g.box(10.2, 0.14, 0.14, 0, 7.5, -0.0, S, 0.5); g.box(10.2, 0.14, 0.14, 0, 8.2, -0.25, S, 0.5); for (let x = -4.6; x < 4.6; x += 1.15) g.box(0.06, 0.95, 0.06, x + 0.57, 7.85, 0.12, S, 0.5, 0.3, 0, (Math.round(x * 10) % 2 ? 0.7 : -0.7));
  for (const x of [-3, 0, 3]) { g.cyl(0.05, 0.05, 1.5, 6, x, 6.7, 0, 0x6a4a3a, 0.4); for (let k = 0; k < 5; k++) g.cyl(0.13, 0.13, 0.05, 8, x, 7.2 - k * 0.28, 0, 0x7a5a48, 0.3); g.box(0.04, 0.04, 2.4, x, 5.95, 0, 0x9a9ea2, 0.3); } });
def('wind_turbine', { size: [5, 74, 5], core: 2.2, hp: 500, beh: 'topple', deb: 0xe8e8e4, bigDebris: true }, (g) => { const Wt = 0xecece8; g.cyl(1.3, 2.2, 70, 16, 0, 35, 0, Wt, 0.45); g.cyl(2.6, 2.8, 0.5, 16, 0, 0.25, 0, 0xa8a49a, 0.9); g.box(0.9, 2.0, 0.08, 0, 1.3, 2.18, 0x8a8e92, 0.5); g.box(3.2, 3.4, 9.5, 0, 71.6, -1.2, Wt, 0.45); g.cone(1.5, 3.2, 12, 0, 71.6, 5.0, Wt, 0.45, Math.PI / 2); g.cyl(1.5, 1.5, 1.0, 12, 0, 71.6, 3.3, Wt, 0.45, Math.PI / 2);
  for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.35, L = 34; g.box(1.5, L, 0.5, Math.sin(a) * (L / 2 + 1), 71.6 + Math.cos(a) * (L / 2 + 1), 3.6, Wt, 0.4, 0, 0.12, -a); g.box(2.6, L * 0.3, 0.6, Math.sin(a) * (L * 0.15 + 1.2), 71.6 + Math.cos(a) * (L * 0.15 + 1.2), 3.6, Wt, 0.4, 0, 0.3, -a); g.box(1.52, 2.5, 0.52, Math.sin(a) * (L + 0.4), 71.6 + Math.cos(a) * (L + 0.4), 3.6, 0xc8402e, 0.4, 0, 0.12, -a); } g.box(0.3, 0.3, 0.3, 0, 73.5, -4.5, 0xe03020, 0.3); });
def('lpg_tank', { size: [1.5, 1.9, 4.0], hp: 30, flam: 0.9, beh: 'explode', boom: 2.2, blast: 8, deb: 0xe8e8e4 }, (g) => { g.cyl(0.62, 0.62, 2.7, 14, 0, 1.1, 0, 0xecece6, 0.4, Math.PI / 2); g.sph(0.62, 0, 1.1, 1.35, 0xecece6, 0.4, 1, 1, 0.7); g.sph(0.62, 0, 1.1, -1.35, 0xecece6, 0.4, 1, 1, 0.7); for (const z of [-0.9, 0.9]) g.box(1.1, 0.5, 0.3, 0, 0.25, z, 0xa8a49a, 0.9); g.cyl(0.14, 0.14, 0.3, 8, 0, 1.82, 0, 0x8a2a20, 0.5); g.box(0.3, 0.2, 0.02, 0.0, 1.2, 1.78, 0xc8302a, 0.5); g.cyl(0.02, 0.02, 1.2, 5, 0.3, 1.2, -1.7, 0xd8c040, 0.5); });
def('oil_tank', { size: [1.2, 1.7, 2.3], hp: 25, flam: 0.8, beh: 'burn', shadow: false, deb: 0x3a5a3e, tints: [0x3a5a3e, 0x5a5e62, 0x6a3a2a] }, (g) => { g.cyl(0.52, 0.52, 2.0, 12, 0, 1.05, 0, WHITE, 0.5, Math.PI / 2); for (const z of [-0.7, 0.7]) { g.box(1.0, 0.06, 0.08, 0, 0.5, z, 0x3a3a3a, 0.6); for (const s of [-1, 1]) g.box(0.06, 0.55, 0.06, s * 0.45, 0.25, z, 0x3a3a3a, 0.6); } g.cyl(0.06, 0.06, 0.2, 6, 0, 1.62, 0.5, 0x8a8c8e, 0.4); g.cyl(0.015, 0.015, 1.0, 4, 0.3, 1.0, -1.02, 0x8a6a45, 0.5); });
def('solar_row', { size: [6.2, 2.6, 3.2], hp: 20, beh: 'fracture', deb: 0x2a3a5a }, (g) => { g.box(6.0, 0.06, 3.3, 0, 1.55, 0, 0x1c2a48, 0.15, -0.5); for (let x = -2; x <= 2.01; x += 1) g.box(0.02, 0.065, 3.3, x, 1.553, 0, 0xc8ccd0, 0.3, -0.5); for (const z of [-0.55, 0.55]) g.box(6.0, 0.065, 0.02, 0, 1.553 - z * 0.546, z * 0.878, 0xc8ccd0, 0.3, -0.5); g.box(6.06, 0.08, 0.04, 0, 0.77, 1.46, 0xc8ccd0, 0.3); g.box(6.06, 0.08, 0.04, 0, 2.36, -1.44, 0xc8ccd0, 0.3);
  for (const x of [-2.4, 0, 2.4]) { g.box(0.07, 2.2, 0.07, x, 1.1, -1.0, 0x9a9ea2, 0.4); g.box(0.07, 1.0, 0.07, x, 0.5, 1.0, 0x9a9ea2, 0.4); g.box(0.05, 0.05, 2.3, x, 1.3, 0, 0x9a9ea2, 0.4, -0.5); } });
// --- the farm ---
def('haybale', { size: [1.3, 1.5, 1.5], hp: 8, flam: 0.9, beh: 'burn', deb: 0xc8a860, tints: [0xd8b868, 0xc8a858, 0xb89a50, 0xe0c478] }, (g) => { g.cyl(0.74, 0.74, 1.22, 16, 0, 0.74, 0, WHITE, 1, 0, 0, Math.PI / 2); for (const s of [-1, 1]) { g.cyl(0.5, 0.5, 0.02, 12, s * 0.615, 0.74, 0, 0xb09048, 1, 0, 0, Math.PI / 2); g.cyl(0.25, 0.25, 0.025, 10, s * 0.62, 0.74, 0, 0x98783a, 1, 0, 0, Math.PI / 2); } for (const x of [-0.35, 0, 0.35]) g.cyl(0.745, 0.745, 0.015, 16, x, 0.74, 0, 0xe8dcb0, 0.8, 0, 0, Math.PI / 2); });
def('bale_wrap', { size: [4.2, 1.4, 1.4], hp: 8, flam: 0.5, beh: 'fracture', deb: 0xe8e8e4, tints: [0xe8ece8, 0xb8d8b0, 0x2a2c2e, 0xe8ece8] }, (g) => { for (const x of [-1.35, 0, 1.35]) { g.cyl(0.66, 0.66, 1.2, 14, x, 0.66, 0, WHITE, 0.3, Math.PI / 2); g.sph(0.66, x, 0.66, 0.6, WHITE, 0.3, 1, 1, 0.18); g.sph(0.66, x, 0.66, -0.6, WHITE, 0.3, 1, 1, 0.18); } });
def('bale_stack', { size: [4.9, 2.9, 2.5], hp: 20, flam: 0.9, beh: 'burn', deb: 0xc8a860 }, (g) => { const Hy = 0xd0b060; for (let r = 0; r < 3; r++) for (let i = 0; i < 4 - (r === 2 ? 1 : 0); i++) for (const z of [-0.6, 0.6]) { const x = -1.8 + i * 1.2 + (r === 2 ? 0.6 : 0); g.box(1.16, 0.78, 1.16, x, 0.4 + r * 0.8, z, (i + r) % 2 ? Hy : 0xc4a456, 1); g.box(1.17, 0.02, 0.02, x, 0.6 + r * 0.8, z + 0.3, 0x4a6a9a, 0.6); }
  g.box(3.9, 0.05, 2.6, 0.0, 2.44, 0, 0x34527a, 0.5); g.box(0.05, 1.0, 2.6, -1.95, 1.95, 0, 0x2e4a70, 0.5); g.box(0.05, 1.0, 2.6, 1.95, 1.95, 0, 0x2e4a70, 0.5); g.box(3.9, 0.7, 0.05, 0, 2.1, -1.3, 0x2e4a70, 0.5); for (const x of [-1.5, 0, 1.5]) g.cyl(0.33, 0.33, 0.2, 10, x, 2.56, 0.6 * (x ? 1 : -1), TIRE, 0.95); });
def('hay_barn', { size: [10.5, 7.2, 7.6], hp: 110, flam: 0.7, beh: 'fracture', deb: 0x8a8c8e, bigDebris: true }, (g) => { for (const x of [-5, 0, 5]) for (const z of [-3.5, 3.5]) g.box(0.22, 5.4, 0.22, x, 2.7, z, 0x5a5e62, 0.5); for (const z of [-3.5, 3.5]) g.box(10.2, 0.2, 0.12, 0, 5.3, z, 0x5a5e62, 0.5); for (const x of [-5, 0, 5]) { g.box(0.12, 0.2, 3.9, x, 6.05, -1.85, 0x5a5e62, 0.5, 0.39); g.box(0.12, 0.2, 3.9, x, 6.05, 1.85, 0x5a5e62, 0.5, -0.39); }
  g.box(10.6, 0.08, 4.1, 0, 6.2, -1.9, 0x7c6a60, 0.5, 0.39); g.box(10.6, 0.08, 4.1, 0, 6.2, 1.9, 0x84726a, 0.5, -0.39); for (let x = -5.2; x <= 5.2; x += 0.35) { g.box(0.05, 0.1, 4.1, x, 6.22, -1.9, (Math.round(x * 3) % 5 === 0) ? 0x6a4030 : 0x8a7870, 0.5, 0.39); g.box(0.05, 0.1, 4.1, x, 6.22, 1.9, (Math.round(x * 3) % 4 === 0) ? 0x6a4030 : 0x8a7870, 0.5, -0.39); }
  g.box(10.2, 2.0, 0.06, 0, 4.3, -3.56, 0x7c6a60, 0.6); const Hy = 0xd0b060; for (let r = 0; r < 4; r++) for (let i = 0; i < 4; i++) for (const z of [-2.2, -1.0, 0.2]) { if (r === 3 && (i === 3 || z > 0)) continue; g.box(1.16, 0.78, 1.16, -4.2 + i * 1.2, 0.4 + r * 0.8, z, (i + r) % 2 ? Hy : 0xc4a456, 1); } for (const [x, z] of [[2.2, -1.5], [3.6, -1.6], [2.9, -0.3]]) g.cyl(0.74, 0.74, 1.22, 14, x, 0.74, z, 0xcfb060, 1, 0, 0, Math.PI / 2); g.cyl(0.74, 0.74, 1.22, 14, 2.9, 2.0, -1.5, 0xcfb060, 1, 0, 0, Math.PI / 2); });
def('polytunnel', { size: [4.6, 2.4, 16], hp: 8, flam: 0.3, beh: 'fracture', shadow: true, deb: 0xdfe6e0 }, (g) => { g.cyl(2.2, 2.2, 15.6, 16, 0, 0.1, 0, 0xdde6e0, 0.22, Math.PI / 2); for (let z = -7.8; z <= 7.81; z += 1.95) g.cyl(2.23, 2.23, 0.06, 16, 0, 0.1, z, 0xa8b0ac, 0.4, Math.PI / 2); for (const s of [-1, 1]) { g.box(1.3, 2.0, 0.05, 0, 1.0, s * 7.83, 0x8a9a8e, 0.5); g.box(4.3, 0.06, 0.06, 0, 0.1, s * 7.83, 0x8a8c8e, 0.4); g.box(0.05, 2.0, 0.06, -0.68, 1.0, s * 7.84, 0x8a8c8e, 0.4); g.box(0.05, 2.0, 0.06, 0.68, 1.0, s * 7.84, 0x8a8c8e, 0.4); g.box(15.6, 0.3, 0.04, 0, 0.12, 0, 0x8a6a45, 0.9, 0, Math.PI / 2 + (s > 0 ? 0 : 0), 0); } g.box(0.04, 0.3, 15.6, -2.18, 0.15, 0, 0x8a6a45, 0.9); g.box(0.04, 0.3, 15.6, 2.18, 0.15, 0, 0x8a6a45, 0.9); });
def('glasshouse', { size: [8.2, 4.6, 20], hp: 25, beh: 'fracture', deb: 0xcfd8dc, bigDebris: true }, (g) => { const Gl = 0xa9c4c6, Fr = 0xecece6; g.box(8, 2.6, 19.8, 0, 1.4, 0, Gl, 0.08); g.box(8.1, 0.5, 19.9, 0, 0.25, 0, 0xb8b0a0, 0.9); g.box(4.45, 0.06, 19.9, -2.0, 3.55, 0, Gl, 0.08, 0, 0, 0.45); g.box(4.45, 0.06, 19.9, 2.0, 3.55, 0, Gl, 0.08, 0, 0, -0.45); g.box(0.1, 0.1, 20, 0, 4.52, 0, Fr, 0.5);
  for (let z = -9.9; z <= 9.91; z += 2.2) { for (const s of [-1, 1]) { g.box(0.07, 2.7, 0.07, s * 4.0, 1.35, z, Fr, 0.5); g.box(4.5, 0.07, 0.07, s * 2.0, 3.58, z, Fr, 0.5, 0, 0, -s * 0.45); } } for (const s of [-1, 1]) { g.box(0.07, 0.07, 20, s * 4.0, 2.7, 0, Fr, 0.5); for (const x of [-2, 0, 2]) g.box(0.07, 2.7 + (2 - Math.abs(x)) * 0.48, 0.07, x, 1.35 + (2 - Math.abs(x)) * 0.24, s * 9.9, Fr, 0.5); } g.box(1.4, 2.1, 0.06, 0, 1.05, 9.93, 0x8a9a8e, 0.4); for (const x of [-2.4, 0, 2.4]) g.box(1.2, 0.5, 18, x, 0.8, 0, 0x3f6a3a, 1); });
def('scarecrow', { size: [1.7, 2.3, 0.5], core: 0.2, hp: 4, flam: 0.9, beh: 'topple', shadow: false, deb: 0x8a6a45, tints: [0x6a4a8a, 0x8a3a2a, 0x3a5a8a, 0x5a6a3a] }, (g) => { g.box(0.07, 2.1, 0.07, 0, 1.05, 0, 0x8a6a45, 0.9); g.box(1.6, 0.06, 0.06, 0, 1.6, 0, 0x8a6a45, 0.9); g.box(0.55, 0.75, 0.22, 0, 1.4, 0, WHITE, 0.95); g.box(0.5, 0.16, 0.18, -0.52, 1.58, 0, WHITE, 0.95, 0, 0, 0.12); g.box(0.5, 0.16, 0.18, 0.52, 1.58, 0, WHITE, 0.95, 0, 0, -0.12); g.sph(0.17, 0, 1.96, 0, 0xd8c8a0, 1); g.cone(0.28, 0.3, 10, 0, 2.2, 0, 0xb89a50, 1); g.cyl(0.36, 0.36, 0.025, 10, 0, 2.07, 0, 0xb89a50, 1); for (const s of [-1, 1]) g.box(0.1, 0.25, 0.08, s * 0.85, 1.5, 0, 0xc8b060, 1); });
def('logstack', { size: [2.6, 1.7, 4.3], hp: 80, flam: 0.5, beh: 'fracture', deb: 0x7a5a3a }, (g) => { const rows = [[-0.9, -0.45, 0, 0.45, 0.9], [-0.68, -0.23, 0.23, 0.68], [-0.45, 0, 0.45], [-0.2, 0.25]]; rows.forEach((r, k) => { r.forEach((x, i) => { const rad = 0.21 + ((i * 7 + k * 3) % 5) * 0.008, len = 4.0 + ((i * 5 + k) % 4) * 0.08; g.cyl(rad, rad * 0.94, len, 9, x, 0.23 + k * 0.39, ((i + k) % 3 - 1) * 0.05, (i + k) % 3 ? 0x6a4e34 : 0x7a5a3c, 0.95, Math.PI / 2); g.cyl(rad * 0.9, rad * 0.9, len + 0.012, 8, x, 0.23 + k * 0.39, ((i + k) % 3 - 1) * 0.05, 0xc8a878, 0.9, Math.PI / 2); }); }); for (const s of [-1, 1]) for (const z of [-1.2, 1.2]) g.box(0.09, 1.7, 0.09, s * 1.22, 0.85, z, 0x5a4634, 0.9, 0, 0, -s * 0.06); });
def('hunting_stand', { size: [2.4, 5.8, 2.4], core: 1.0, hp: 30, flam: 0.7, beh: 'topple', deb: 0x7a5a3a }, (g) => { const Wd = 0x6e5438; for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) g.box(0.12, 3.75, 0.12, sx * 0.95, 1.85, sz * 0.95, Wd, 0.9, sz * 0.1, 0, -sx * 0.1); for (const y of [1.2, 2.6]) for (const s of [-1, 1]) { const w = 2.1 - y * 0.2; g.box(w, 0.07, 0.07, 0, y, s * w / 2, Wd, 0.9); g.box(0.07, 0.07, w, s * w / 2, y, 0, Wd, 0.9); }
  g.box(1.7, 0.08, 1.7, 0, 3.7, 0, Wd, 0.9); g.box(1.6, 0.75, 0.05, 0, 4.1, -0.8, 0x5a6a3e, 0.9); g.box(0.05, 0.75, 1.6, -0.8, 4.1, 0, 0x5a6a3e, 0.9); g.box(0.05, 0.75, 1.6, 0.8, 4.1, 0, 0x5a6a3e, 0.9); g.box(1.6, 0.75, 0.05, 0, 4.1, 0.8, 0x5a6a3e, 0.9); for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) g.box(0.07, 1.9, 0.07, sx * 0.78, 4.65, sz * 0.78, Wd, 0.9); g.box(2.0, 0.06, 2.1, 0, 5.62, 0, 0x4a4a44, 0.8, 0.1);
  g.box(0.06, 4.0, 0.06, -0.25, 1.85, 1.35, Wd, 0.9, -0.27); g.box(0.06, 4.0, 0.06, 0.25, 1.85, 1.35, Wd, 0.9, -0.27); for (let k = 0; k < 9; k++) g.box(0.5, 0.04, 0.05, 0, 0.3 + k * 0.4, 1.86 - k * 0.11, Wd, 0.9); });
def('shrine', { size: [1.0, 2.9, 1.0], core: 0.5, hp: 90, beh: 'topple', shadow: false, deb: 0xd8d0c0, tints: [0xe8e2d4, 0xd8c8a8, 0xc8c8c4, 0xe0b8a0] }, (g) => { g.box(1.0, 0.25, 1.0, 0, 0.12, 0, 0xa8a094, 0.9); g.box(0.7, 1.5, 0.6, 0, 1.0, 0, WHITE, 0.85); g.box(0.8, 0.7, 0.66, 0, 2.0, 0, WHITE, 0.85); g.box(0.46, 0.5, 0.05, 0, 2.0, 0.32, 0x2a3a5a, 0.5); g.box(0.52, 0.06, 0.5, -0.24, 2.48, 0, 0x8a4a34, 0.8, 0, 0, 0.6); g.box(0.52, 0.06, 0.5, 0.24, 2.48, 0, 0x8a4a34, 0.8, 0, 0, -0.6); g.box(0.04, 0.3, 0.04, 0, 2.8, 0, 0x2a2a2a, 0.5); g.box(0.16, 0.04, 0.04, 0, 2.84, 0, 0x2a2a2a, 0.5); g.cyl(0.06, 0.05, 0.14, 6, 0.2, 1.82, 0.36, 0xc8402e, 0.7); });
def('cross', { size: [1.5, 3.8, 0.9], core: 0.3, hp: 60, beh: 'topple', shadow: false, deb: 0x8a8478, tints: [0x6a5440, 0xb0aaa0, 0x4a3a2c] }, (g) => { g.box(0.9, 0.3, 0.9, 0, 0.15, 0, 0xa8a094, 0.9); g.box(0.6, 0.35, 0.6, 0, 0.47, 0, 0xb0a89c, 0.9); g.box(0.2, 3.1, 0.16, 0, 2.2, 0, WHITE, 0.85); g.box(1.4, 0.2, 0.16, 0, 3.0, 0, WHITE, 0.85); });
def('graves', { size: [5.6, 1.5, 4.8], hp: 150, beh: 'fracture', shadow: false, deb: 0xa8a49a }, (g) => { const St = [0xb8b4aa, 0x8a8880, 0xd0ccc4, 0x5a5a5c, 0xa8a090]; let k = 0; for (const z of [-1.3, 1.3]) for (const x of [-1.9, 0, 1.9]) { const c = St[k % 5], t = k % 4; g.box(0.9, 0.16, 2.0, x, 0.08, z, c, 0.8); g.box(0.8, 0.06, 1.9, x, 0.19, z, t === 1 ? 0x6a5a48 : c, t === 1 ? 1 : 0.6);
      if (t === 0) { g.box(0.14, 1.2, 0.1, x, 0.75, z - 0.95, c, 0.8); g.box(0.6, 0.14, 0.1, x, 1.0, z - 0.95, c, 0.8); } else if (t === 1) { g.box(0.75, 0.9, 0.12, x, 0.6, z - 0.95, c, 0.8); g.cyl(0.375, 0.375, 0.12, 10, x, 1.05, z - 0.95, c, 0.8, Math.PI / 2); } else if (t === 2) { g.box(0.8, 1.1, 0.14, x, 0.7, z - 0.95, c, 0.6); g.box(0.9, 0.1, 0.2, x, 1.28, z - 0.95, c, 0.6); } else g.box(0.5, 0.8, 0.3, x, 0.55, z - 0.9, c, 0.8, -0.08);
      if (k % 2) g.cyl(0.09, 0.07, 0.2, 6, x + 0.25, 0.3, z - 0.6, 0xc8402e, 0.8); if (k % 3 === 0) g.sph(0.14, x - 0.2, 0.3, z - 0.55, 0xd8a8c0, 1, 1, 0.6, 1); k++; } });
def('tomb', { size: [2.6, 3.6, 3.2], hp: 260, beh: 'fracture', deb: 0xb8b4aa, tints: [0xd0ccc4, 0xb8b4aa, 0xc8bca8] }, (g) => { g.box(2.6, 0.3, 3.2, 0, 0.15, 0, 0xa8a49a, 0.9); g.box(2.2, 2.3, 2.8, 0, 1.45, 0, WHITE, 0.8); g.box(2.5, 0.16, 3.1, 0, 2.66, 0, 0xa8a49a, 0.85); g.box(1.5, 0.1, 3.1, -0.62, 3.05, 0, 0x8a8880, 0.8, 0, 0, 0.5); g.box(1.5, 0.1, 3.1, 0.62, 3.05, 0, 0x8a8880, 0.8, 0, 0, -0.5); g.box(0.8, 1.6, 0.06, 0, 1.1, 1.41, 0x2a3a34, 0.5); g.box(0.06, 0.4, 0.05, 0, 3.5, 1.3, 0x2a2a2a, 0.5); g.box(0.22, 0.05, 0.05, 0, 3.56, 1.3, 0x2a2a2a, 0.5); for (const s of [-1, 1]) g.cyl(0.11, 0.13, 2.0, 8, s * 0.7, 1.3, 1.5, 0xc8c4ba, 0.7); });
def('jetty', { size: [2.2, 1.6, 12], hp: 60, flam: 0.4, beh: 'fracture', shadow: true, deb: 0x7a6248 }, (g) => { const Wd = 0x7e684e; for (let z = -5.8; z <= 5.81; z += 0.29) g.box(2.0, 0.05, 0.25, 0, 0.72 + (Math.round(z * 10) % 3) * 0.006, z, (Math.round(z * 7) % 2) ? Wd : 0x8a735a, 0.95); for (const s of [-1, 1]) { g.box(0.1, 0.16, 11.9, s * 0.85, 0.62, 0, 0x5e4c38, 0.95); for (let z = -5.6; z <= 5.61; z += 2.8) g.cyl(0.11, 0.12, 3.6, 7, s * 0.98, -0.7, z, 0x54442f, 0.95); } for (const z of [5.6, 2.8]) for (const s of [-1, 1]) g.cyl(0.1, 0.1, 0.5, 7, s * 0.98, 1.3, z, 0x54442f, 0.95); g.cyl(0.12, 0.12, 0.35, 8, -0.7, 0.9, 4.8, 0x2a2a2c, 0.5); g.cyl(0.25, 0.25, 0.1, 10, 0.5, 0.8, 3.5, 0xc8b890, 0.95); });
def('rowboat', { size: [1.5, 0.8, 3.8], hp: 15, flam: 0.5, beh: 'fracture', shadow: false, deb: 0x7a6248, tints: [0x2f6f9a, 0xe8e8e4, 0x9a3a2a, 0x3a7a5a, 0xd8c070] }, (g) => { g.sph(0.7, 0, 0.42, 0, WHITE, 0.6, 1, 0.55, 2.6, 10, 6); g.box(1.2, 0.06, 3.2, 0, 0.5, 0, 0x4a3a2c, 0.9); for (const z of [-0.8, 0.2, 1.1]) g.box(1.25, 0.05, 0.25, 0, 0.58, z, 0xa88a5a, 0.85); g.box(0.04, 0.04, 2.4, 0.5, 0.66, 0.2, 0xa88a5a, 0.85, 0, 0.12); g.box(0.04, 0.04, 2.4, -0.5, 0.66, 0.2, 0xa88a5a, 0.85, 0, -0.12); });
def('windpump', { size: [3.2, 11.5, 3.2], core: 0.9, hp: 50, beh: 'topple', deb: 0x8a9094 }, (g) => { lattice(g, 2.6, 9, 0x8e9498, 4, 6); g.cyl(1.55, 1.55, 0.04, 18, 0, 9.6, 0.5, 0xb8bcc0, 0.35, Math.PI / 2); g.cyl(0.5, 0.5, 0.06, 12, 0, 9.6, 0.52, 0x5a5e62, 0.5, Math.PI / 2); for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283; g.box(0.03, 1.5, 0.05, Math.sin(a) * 0.8, 9.6 + Math.cos(a) * 0.8, 0.54, 0x6a6e72, 0.5, 0, 0, -a); } g.box(0.06, 0.06, 2.6, 0, 9.6, -1.0, 0x8e9498, 0.5); g.box(0.04, 1.1, 1.2, 0, 9.6, -2.4, 0xc8402e, 0.6); g.cyl(0.03, 0.03, 9, 5, 0, 4.8, 0, 0x5a5e62, 0.5); g.cyl(1.3, 1.3, 1.1, 14, 2.6, 0.55, 0, 0x7a8086, 0.5); g.cyl(1.22, 1.22, 0.04, 14, 2.6, 1.08, 0, 0x3a6a7a, 0.1); g.cyl(0.04, 0.04, 2.0, 5, 1.2, 0.9, 0, 0x5a5e62, 0.5, 0, 0, Math.PI / 2); });
def('feeder', { size: [2.5, 1.4, 2.5], hp: 20, flam: 0.6, beh: 'fracture', shadow: false, deb: 0x8a8c8e }, (g) => { const S = 0x7a8a92; for (const y of [0.25, 1.15]) for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283 + 0.26; g.box(0.62, 0.05, 0.05, Math.sin(a) * 1.15, y, Math.cos(a) * 1.15, S, 0.4, 0, a); } for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; g.box(0.04, 0.95, 0.04, Math.sin(a) * 1.18, 0.7, Math.cos(a) * 1.18, S, 0.4, 0, a, 0.25); } g.cyl(0.8, 0.85, 0.85, 12, 0, 0.45, 0, 0xcfb060, 1); g.cone(0.8, 0.35, 12, 0, 1.03, 0, 0xc4a456, 1); });
def('coop', { size: [3.8, 2.0, 1.9], hp: 15, flam: 0.8, beh: 'fracture', deb: 0x8a6a45, tints: [0x8a3a2a, 0x6e5438, 0x4a6a4a, 0xd8d0c0] }, (g) => { for (const [x, z] of [[-1.8, -0.8], [-0.6, -0.8], [-0.6, 0.8], [-1.8, 0.8]]) g.box(0.08, 0.6, 0.08, x, 0.3, z, 0x5a4634, 0.9); g.box(1.4, 0.9, 1.8, -1.2, 1.05, 0, WHITE, 0.9); g.box(1.6, 0.06, 1.1, -1.2, 1.72, -0.45, 0x5a5e62, 0.6, 0.45); g.box(1.6, 0.06, 1.1, -1.2, 1.72, 0.45, 0x5a5e62, 0.6, -0.45); g.box(0.3, 0.35, 0.04, -0.49, 0.85, 0, 0x1a1a1a, 0.9, 0, Math.PI / 2); g.box(0.3, 0.03, 0.9, -0.05, 0.38, 0, 0x8a6a45, 0.9, 0, Math.PI / 2, 0.7);
  for (const z of [-0.85, 0.85]) { g.box(2.3, 0.05, 0.05, 0.7, 1.2, z, 0x8a6a45, 0.9); g.box(2.3, 0.05, 0.05, 0.7, 0.05, z, 0x8a6a45, 0.9); for (let x = -0.4; x <= 1.85; x += 0.25) g.box(0.012, 1.15, 0.012, x, 0.62, z, 0x9a9ea2, 0.4); } for (const z of [-0.85, 0.85]) g.box(0.06, 1.2, 0.06, 1.85, 0.6, z, 0x8a6a45, 0.9); g.box(0.05, 0.05, 1.7, 1.85, 1.2, 0, 0x8a6a45, 0.9); for (let z = -0.6; z <= 0.61; z += 0.3) g.box(0.012, 1.15, 0.012, 1.85, 0.62, z, 0x9a9ea2, 0.4); });
def('dungheap', { size: [4.4, 1.2, 3.4], hp: 400, beh: 'fracture', shadow: false, fixed: true, deb: 0x4a3a28 }, (g) => { g.sph(1.0, 0, 0, 0, 0x4e3e2a, 1, 2.1, 1.05, 1.6, 12, 6, Math.PI / 2); g.sph(0.7, 1.0, 0, 0.6, 0x5a4830, 1, 1.6, 0.9, 1.4, 10, 5, Math.PI / 2); for (let i = 0; i < 9; i++) g.box(0.5, 0.03, 0.06, Math.sin(i * 2.3) * 1.2, 0.72 - Math.abs(Math.sin(i * 2.3)) * 0.3, Math.cos(i * 1.7) * 0.8, 0xc8b060, 1, 0.3, i * 0.9, 0.2); g.box(0.04, 1.3, 0.04, -0.6, 1.3, 0.2, 0x8a6a45, 0.9, 0.2, 0, 0.15); });
def('feed_silo', { size: [2.8, 7.4, 2.8], core: 1.3, hp: 70, beh: 'topple', deb: 0xb8bcc0, tints: [0xc8ccd0, 0xd8d8d0, 0x9aa8a0, 0x6a8a6a] }, (g) => { for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) g.box(0.1, 3.2, 0.1, sx * 0.9, 1.6, sz * 0.9, 0x7a7e82, 0.5); for (const s of [-1, 1]) { g.box(1.9, 0.06, 0.06, 0, 1.4, s * 0.9, 0x7a7e82, 0.5); g.box(0.06, 0.06, 1.9, s * 0.9, 1.4, 0, 0x7a7e82, 0.5); } g.cone(1.3, 1.9, 14, 0, 2.15, 0, WHITE, 0.4, Math.PI); g.cyl(1.3, 1.3, 3.4, 14, 0, 4.8, 0, WHITE, 0.4); for (let y = 3.4; y < 6.5; y += 0.68) g.cyl(1.32, 1.32, 0.04, 14, 0, y, 0, 0x8a8e92, 0.4); g.cone(1.34, 0.75, 14, 0, 6.87, 0, WHITE, 0.4); g.cyl(0.2, 0.2, 0.2, 8, 0, 7.3, 0, 0x7a7e82, 0.5); g.box(0.4, 5.6, 0.04, 0, 3.6, 1.36, 0x7a7e82, 0.5); g.cyl(0.1, 0.1, 1.6, 6, 0, 0.9, 0.5, 0x7a7e82, 0.5, 0.6); });
def('plough', { size: [2.2, 1.3, 3.0], hp: 40, beh: 'fracture', shadow: false, deb: 0x7a4a2c, tints: [0x2f5f9a, 0xc03a2a, 0x3a7a3a, 0x7a4a2c] }, (g) => { g.box(0.12, 0.12, 2.8, 0, 0.8, 0, WHITE, 0.5, 0, 0.5); g.box(1.6, 0.1, 0.1, 0, 0.95, 1.2, WHITE, 0.5); for (let i = 0; i < 4; i++) { const t = i / 3 - 0.5; g.box(0.06, 0.7, 0.1, t * 1.3, 0.45, -t * 2.3, WHITE, 0.5); g.box(0.04, 0.4, 0.6, t * 1.3 + 0.1, 0.22, -t * 2.3 - 0.2, 0x9a9ea2, 0.3, 0.3, 0.4, 0.3); } g.cyl(0.3, 0.3, 0.12, 10, 0.9, 0.3, -1.0, TIRE, 0.95, 0, 0, Math.PI / 2); g.box(0.08, 0.5, 0.08, 0, 1.1, 1.3, WHITE, 0.5); });
def('farm_trailer', { size: [2.3, 2.0, 5.6], hp: 50, flam: 0.3, beh: 'wreck', deb: 0x7a8086, tints: [0x3a7a3a, 0xc03a2a, 0x2f5f9a, 0x8a8a80, 0xd8a020] }, (g) => { g.box(2.2, 0.12, 4.4, 0, 0.95, -0.4, 0x4a4a48, 0.7); for (const s of [-1, 1]) g.box(0.06, 0.8, 4.4, s * 1.08, 1.4, -0.4, WHITE, 0.55); g.box(2.2, 0.8, 0.06, 0, 1.4, 1.78, WHITE, 0.55); g.box(2.2, 0.8, 0.06, 0, 1.4, -2.58, WHITE, 0.55); for (let z = -2.2; z <= 1.5; z += 0.9) for (const s of [-1, 1]) g.box(0.08, 0.86, 0.08, s * 1.12, 1.4, z, WHITE, 0.55);
  for (const s of [-1, 1]) for (const z of [-0.9, 0.1]) g.cyl(0.5, 0.5, 0.3, 12, s * 0.95, 0.5, z - 0.4, TIRE, 0.95, 0, 0, Math.PI / 2); g.box(0.1, 0.1, 1.9, 0, 0.8, 2.6, 0x4a4a48, 0.6, 0.08); g.box(0.08, 0.6, 0.08, 0, 0.4, 2.3, 0x4a4a48, 0.6); g.box(2.0, 0.5, 4.2, 0, 1.3, -0.4, 0x5a4a34, 1); });
def('handpump', { size: [1.5, 1.6, 1.5], hp: 40, beh: 'fracture', shadow: false, deb: 0xa8a49a, tints: [0x2f5f9a, 0x3a7a5a, 0x5a5e62] }, (g) => { g.box(1.5, 0.16, 1.5, 0, 0.08, 0, 0xb0aca2, 0.9); g.cyl(0.09, 0.11, 1.1, 8, 0, 0.7, 0, WHITE, 0.5); g.cyl(0.13, 0.13, 0.25, 8, 0, 1.3, 0, WHITE, 0.5); g.box(0.06, 0.06, 0.5, 0, 1.15, 0.3, WHITE, 0.5, 0.3); g.box(0.05, 0.05, 1.0, 0, 1.45, -0.45, WHITE, 0.5, -0.5); g.box(0.5, 0.05, 0.5, 0, 0.18, 0.5, 0x8a8478, 0.9); g.cyl(0.17, 0.14, 0.3, 8, 0.1, 0.32, 0.5, 0xd8c040, 0.6); });
def('well_crane', { size: [2.2, 5.6, 7.6], core: 1.0, hp: 40, flam: 0.4, beh: 'topple', deb: 0x7a5a3a }, (g) => { const Wd = 0x6e5438; g.box(1.5, 0.9, 1.5, 0, 0.45, 2.2, 0x7a6248, 0.95); g.box(1.2, 0.05, 1.2, 0, 0.88, 2.2, 0x14181a, 0.4); g.box(1.7, 0.1, 0.2, 0, 0.95, 1.45, Wd, 0.9); g.box(1.7, 0.1, 0.2, 0, 0.95, 2.95, Wd, 0.9); g.cyl(0.11, 0.14, 4.2, 7, 0, 2.1, -0.6, Wd, 0.95); g.box(0.1, 0.5, 0.1, -0.12, 4.3, -0.6, Wd, 0.95, 0, 0, 0.3); g.box(0.1, 0.5, 0.1, 0.12, 4.3, -0.6, Wd, 0.95, 0, 0, -0.3);
  g.cyl(0.06, 0.09, 7.6, 6, 0, 4.3, -0.4, Wd, 0.95, 1.22); g.box(0.35, 0.35, 0.5, 0, 2.95, -3.9, 0x6a6a66, 0.95); g.cyl(0.015, 0.015, 3.6, 4, 0, 3.75, 3.15, 0x8a8c8e, 0.5); g.cyl(0.16, 0.13, 0.3, 8, 0, 1.85, 3.15, 0x7a6248, 0.9); });
def('hayrick', { size: [3.8, 4.8, 3.8], core: 1.6, hp: 15, flam: 1, beh: 'burn', deb: 0xc8a860, tints: [0xc9a85a, 0xb8984e, 0xd0b468, 0xa89048] }, (g) => { g.cyl(1.75, 1.5, 1.6, 12, 0, 0.8, 0, WHITE, 1); g.cyl(1.2, 1.78, 1.5, 12, 0, 2.35, 0, WHITE, 1); g.cone(1.22, 1.5, 12, 0, 3.85, 0, WHITE, 1); g.cyl(0.05, 0.05, 1.0, 5, 0, 4.4, 0, 0x6e5438, 0.9); for (let i = 0; i < 4; i++) { const a = i * 1.571 + 0.4; g.box(0.07, 3.6, 0.07, Math.sin(a) * 1.5, 1.7, Math.cos(a) * 1.5, 0x6e5438, 0.9, Math.cos(a) * 0.32, 0, -Math.sin(a) * 0.32); } });
def('granary', { size: [2.4, 3.6, 2.4], core: 1.1, hp: 30, flam: 0.7, beh: 'burn', deb: 0x9a6a44, tints: [0xb07a4e, 0x9a6a44, 0xc08a5a, 0xa87850] }, (g) => { for (let i = 0; i < 5; i++) { const a = i / 5 * 6.283; g.sph(0.28, Math.sin(a) * 0.75, 0.15, Math.cos(a) * 0.75, 0x7a7468, 1, 1, 0.8, 1, 7, 5); } g.cyl(1.0, 1.0, 0.1, 10, 0, 0.42, 0, 0x6e5438, 0.95); g.cyl(1.05, 0.8, 0.9, 12, 0, 0.92, 0, WHITE, 1); g.cyl(0.85, 1.05, 0.9, 12, 0, 1.82, 0, WHITE, 1); g.cone(1.35, 1.3, 12, 0, 2.9, 0, 0xb89a5a, 1); g.cyl(0.05, 0.05, 0.3, 5, 0, 3.6, 0, 0x6e5438, 0.9); g.box(0.06, 2.3, 0.06, 0.2, 1.15, 1.15, 0x6e5438, 0.9, -0.3); for (let k = 0; k < 4; k++) g.box(0.4, 0.05, 0.05, 0.2, 0.4 + k * 0.5, 1.4 - k * 0.16, 0x6e5438, 0.9); });
def('kraal', { size: [4.2, 1.5, 1.1], hp: 10, flam: 0.9, beh: 'burn', shadow: false, deb: 0x6a5a48 }, (g) => { for (let i = 0; i < 26; i++) { const x = -2 + (i * 0.618 % 1) * 4, a = (i * 2.4) % 3.14 - 1.57, b = (i * 1.7) % 1.2 - 0.6; g.box(0.035, 1.1 + (i % 4) * 0.2, 0.035, x, 0.55 + (i % 3) * 0.12, ((i * 0.37) % 1 - 0.5) * 0.7, i % 3 ? 0x6a5a48 : 0x8a7a64, 1, b, 0, a * 0.55); } for (let i = 0; i < 5; i++) g.box(0.07, 1.3, 0.07, -2 + i, 0.65, 0, 0x5a4634, 0.95, 0, 0, (i % 2 - 0.5) * 0.15); });
def('termite', { size: [2.4, 3.0, 2.4], core: 0.9, hp: 200, beh: 'fracture', fixed: true, deb: 0x9a6a48, tints: [0xb07a50, 0xa87048, 0xc08a5c, 0x9a7458, 0xb8926a] }, (g) => { // earth piled grain by grain: lumps on lumps, buttresses, a leaning spire or two, never a clean cone
  g.sph(1.15, 0, 0.05, 0, WHITE, 1, 1.0, 0.75, 0.92, 7, 5, Math.PI / 2); g.sph(0.72, 0.1, 0.75, -0.05, WHITE, 1, 1.0, 1.35, 0.9, 6, 5); g.sph(0.5, -0.08, 1.6, 0.06, WHITE, 1, 1.0, 1.3, 1.0, 6, 4); g.cone(0.36, 1.0, 5, 0.04, 2.5, 0.0, WHITE, 1, 0.06, 0.4, -0.1);
  g.sph(0.5, 0.75, 0.35, 0.35, WHITE, 1, 0.9, 1.5, 0.8, 5, 4); g.cone(0.26, 0.9, 5, 0.82, 1.35, 0.38, WHITE, 1, 0.1, 0, -0.22); g.sph(0.45, -0.7, 0.3, -0.4, WHITE, 1, 0.9, 1.3, 1.0, 5, 4); g.cone(0.22, 0.7, 4, -0.78, 1.05, -0.45, WHITE, 1, -0.1, 0.5, 0.2);
  g.sph(0.4, -0.25, 0.25, 0.85, WHITE, 1, 1.1, 1.1, 0.8, 5, 4); g.sph(0.33, 0.35, 0.2, -0.9, WHITE, 1, 1.0, 1.0, 1.0, 5, 4); for (let i = 0; i < 5; i++) g.box(0.07, 0.05, 0.07, Math.sin(i * 2.3) * 0.5, 0.9 + i * 0.3, Math.cos(i * 1.9) * 0.45, 0x3a2a1c, 1); });
def('ruin', { size: [7.4, 4.6, 6.2], hp: 500, beh: 'fracture', deb: 0xa89c88, bigDebris: true, tints: [0xb0a48e, 0x9a8e7a, 0xb8ac98, 0xc8b8a0] }, (g) => { g.box(7.2, 2.6, 0.6, 0, 1.3, -2.8, WHITE, 0.95); g.box(2.6, 1.6, 0.6, -2.3, 3.4, -2.8, WHITE, 0.95); g.box(1.2, 0.8, 0.6, -0.5, 3.0, -2.8, WHITE, 0.95); g.box(1.0, 1.1, 0.62, 1.5, 1.7, -2.8, 0x1c1a18, 1); g.box(0.6, 3.2, 5.6, -3.3, 1.6, 0, WHITE, 0.95); g.box(0.6, 1.2, 2.2, -3.3, 3.8, -1.7, WHITE, 0.95); g.box(0.62, 1.2, 0.9, -3.3, 1.8, 0.8, 0x1c1a18, 1); g.box(0.6, 1.5, 3.0, 3.3, 0.75, -1.3, WHITE, 0.95); g.box(0.6, 0.7, 1.3, 3.3, 1.85, -2.1, WHITE, 0.95); g.box(2.4, 0.9, 0.6, -2.1, 0.45, 2.8, WHITE, 0.95);
  for (let i = 0; i < 14; i++) { const x = Math.sin(i * 2.1) * 2.6, z = Math.cos(i * 1.3) * 2.0 + 0.4, s = 0.3 + (i % 4) * 0.14; g.box(s * 1.4, s * 0.8, s, x, s * 0.35, z, i % 3 ? 0xa89c88 : 0x8e8474, 1, i * 0.4, i * 0.9, i * 0.3); } g.box(0.2, 0.2, 3.4, 0.6, 0.5, 0.2, 0x4a3a2c, 0.95, 0.25, 0.6, 0.1); g.box(0.2, 0.2, 2.6, -1.2, 1.5, -1.6, 0x4a3a2c, 0.95, -0.7, 0.2, 0); });
def('railfence', { size: [4.0, 1.25, 0.25], hp: 10, flam: 0.5, beh: 'fracture', shadow: false, deb: 0x7a6248, tints: [0x7e684e, 0x6a5440, 0x9a8a78, 0x5e4c38] }, (g) => { for (const x of [-1.95, 0, 1.95]) g.box(0.12, 1.25, 0.12, x, 0.62, 0, WHITE, 0.95, 0, 0, (x * 0.02)); g.box(4.0, 0.1, 0.05, 0, 1.0, 0.06, WHITE, 0.95, 0, 0, 0.012); g.box(4.0, 0.1, 0.05, 0, 0.6, 0.06, WHITE, 0.95, 0, 0, -0.01); g.box(4.0, 0.09, 0.05, 0, 0.25, 0.06, WHITE, 0.95, 0, 0, 0.008); });
def('fieldgate', { size: [3.8, 1.5, 0.3], hp: 12, flam: 0.4, beh: 'fracture', shadow: false, deb: 0x8a8c8e, tints: [0x8a9094, 0x7e684e, 0x4a6a4a] }, (g) => { for (const x of [-1.8, 1.8]) g.box(0.16, 1.5, 0.16, x, 0.75, 0, 0x6a5440, 0.95); for (let k = 0; k < 5; k++) g.box(3.4, 0.05, 0.04, 0, 0.25 + k * 0.24, 0, WHITE, 0.5); g.box(0.05, 1.05, 0.04, -1.65, 0.72, 0, WHITE, 0.5); g.box(0.05, 1.05, 0.04, 1.65, 0.72, 0, WHITE, 0.5); g.box(3.5, 0.05, 0.04, 0, 0.72, 0.02, WHITE, 0.5, 0, 0, 0.29); });
def('dovecote', { size: [3.6, 8.0, 3.6], core: 1.7, hp: 260, beh: 'fracture', deb: 0xb0a48e, bigDebris: true, tints: [0xd8ceb8, 0xc4b497, 0xb8ac98, 0xe0d4c0] }, (g) => { g.cyl(1.7, 1.8, 5.4, 14, 0, 2.7, 0, WHITE, 0.9); g.cyl(1.82, 1.82, 0.14, 14, 0, 3.6, 0, 0xa89c88, 0.9); g.cyl(1.95, 1.75, 0.22, 14, 0, 5.5, 0, 0xa89c88, 0.9); g.cone(2.05, 2.1, 14, 0, 6.65, 0, 0x9a4a34, 0.8); g.cyl(0.35, 0.4, 0.5, 8, 0, 7.75, 0, 0xd8ceb8, 0.9); g.cone(0.48, 0.5, 8, 0, 8.2, 0, 0x9a4a34, 0.8); g.box(0.8, 1.7, 0.1, 0, 0.85, 1.74, 0x4a3a2c, 0.9); for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283 + 0.4; g.box(0.3, 0.3, 0.1, Math.sin(a) * 1.7, 4.5, Math.cos(a) * 1.7, 0x1c1a18, 1, 0, a); g.box(0.4, 0.04, 0.2, Math.sin(a) * 1.78, 4.33, Math.cos(a) * 1.78, 0xa89c88, 0.9, 0, a); } });
def('caravan', { size: [2.2, 2.7, 5.4], hp: 30, flam: 0.7, beh: 'wreck', boom: 0.2, deb: 0xe8e8e4, tints: [0xf0f0ea, 0xe8e4d4, 0xd8e0e4] }, (g) => { g.box(2.1, 1.9, 4.2, 0, 1.55, -0.3, WHITE, 0.4); g.box(2.0, 0.35, 3.9, 0, 2.62, -0.3, WHITE, 0.4); g.box(2.12, 0.12, 4.22, 0, 1.2, -0.3, 0x8a9aa8, 0.4); for (const s of [-1, 1]) { g.box(0.04, 0.6, 1.1, s * 1.06, 1.85, 0.6, GLASS, 0.06); g.box(0.04, 0.6, 0.8, s * 1.06, 1.85, -1.3, GLASS, 0.06); g.cyl(0.33, 0.33, 0.2, 12, s * 0.95, 0.33, -0.5, TIRE, 0.95, 0, 0, Math.PI / 2); } g.box(1.3, 0.6, 0.04, 0, 1.85, 1.81, GLASS, 0.06); g.box(0.04, 1.7, 0.65, 1.06, 1.5, -0.35, 0xd8d8d0, 0.5); g.box(0.08, 0.08, 1.4, 0, 0.6, 2.4, 0x4a4a48, 0.5); g.box(0.6, 0.45, 0.35, 0, 0.95, 1.98, 0xd8d8d0, 0.5); g.cyl(0.04, 0.04, 0.55, 5, 0, 0.28, 2.9, 0x4a4a48, 0.5); });
def('car_stack', { size: [2.0, 2.4, 4.6], hp: 120, flam: 0.3, beh: 'fracture', deb: 0x7a4a2c }, (g) => { const C = [0x7a4a2c, 0x3a5a7a, 0x8a8a84, 0x6a2a20, 0x4a5a3a]; for (let k = 0; k < 4; k++) { const y = 0.3 + k * 0.56, o = ((k * 7) % 3 - 1) * 0.12; g.box(1.8, 0.36, 4.3 - (k % 2) * 0.3, o, y, -o, C[k % 5], 0.75, 0, o * 0.4, o * 0.2); g.box(1.6, 0.16, 2.0, o, y + 0.24, -o - 0.2, C[(k + 2) % 5], 0.75, 0, o * 0.4); for (const s of [-1, 1]) for (const z of [-1.4, 1.4]) g.cyl(0.26, 0.26, 0.14, 8, o + s * 0.86, y - 0.02, z, 0x1a1a1a, 0.95, 0, 0, Math.PI / 2); } });
def('heap', { size: [10, 4.2, 10], hp: 2000, beh: 'fracture', shadow: true, fixed: true, deb: 0x8a8880, tints: [0x9a9890, 0xc8b080, 0x2e2c2a, 0x9a5a38, 0xb8b4aa] }, (g) => { g.cone(5.0, 4.0, 14, 0, 2.0, 0, WHITE, 1); g.cone(3.2, 2.4, 11, 2.6, 1.2, 1.6, WHITE, 1); g.cone(2.4, 1.6, 10, -2.9, 0.8, -1.2, WHITE, 1); });
def('conveyor', { size: [1.8, 7.6, 15], hp: 80, beh: 'fracture', deb: 0x8a8c8e, bigDebris: true }, (g) => { const S = 0x6a7a8a, a = 0.42; g.box(1.2, 0.3, 15.4, 0, 3.8, 0, S, 0.5, -a); g.box(1.0, 0.06, 15.4, 0, 3.98, 0.07, 0x1c1c1c, 0.9, -a); for (const s of [-1, 1]) g.box(0.06, 0.5, 15.4, s * 0.62, 4.0, 0.08, S, 0.5, -a); for (const [z, h] of [[-3.5, 2.2], [1.5, 4.4], [5.5, 6.2]]) for (const s of [-1, 1]) { g.box(0.12, h, 0.12, s * 0.75, h / 2, z, S, 0.5, 0, 0, -s * 0.08); g.box(1.6, 0.07, 0.07, 0, h * 0.5, z, S, 0.5); }
  g.box(2.2, 1.4, 2.2, 0, 1.6, -6.6, 0x8a7a40, 0.6); g.box(1.2, 0.9, 1.2, 0, 0.6, -6.6, 0x8a7a40, 0.6); for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) g.box(0.1, 1.2, 0.1, sx * 0.95, 0.6, -6.6 + sz * 0.95, S, 0.5); g.box(0.6, 0.5, 0.7, 0.7, 6.9, 6.6, 0x3a3a3a, 0.6); });
def('lumber', { size: [1.3, 1.5, 4.2], hp: 40, flam: 0.6, beh: 'fracture', shadow: false, deb: 0xc8a878 }, (g) => { for (let k = 0; k < 4; k++) { const y = 0.16 + k * 0.34; for (const z of [-1.4, 0, 1.4]) g.box(1.2, 0.07, 0.08, 0, y - 0.11, z, 0x8a6a45, 0.9); for (let i = 0; i < 5; i++) g.box(0.22, 0.24, 4.0 + ((i + k) % 3) * 0.08, -0.48 + i * 0.24, y + 0.05, ((i * 3 + k) % 4 - 1.5) * 0.03, (i + k) % 2 ? 0xd8b888 : 0xcfae7c, 0.85); } g.box(1.25, 0.03, 0.05, 0, 1.36, 0.9, 0x2a5a8a, 0.6); g.box(1.25, 0.03, 0.05, 0, 1.36, -0.9, 0x2a5a8a, 0.6); });
def('saw_shed', { size: [12.5, 5.6, 7.4], hp: 110, flam: 0.7, beh: 'fracture', deb: 0x7a6248, bigDebris: true }, (g) => { const Wd = 0x6e5438; for (const x of [-6, -2, 2, 6]) { g.box(0.2, 4.9, 0.2, x, 2.45, -3.4, Wd, 0.95); g.box(0.2, 3.5, 0.2, x, 1.75, 3.4, Wd, 0.95); g.box(0.14, 0.2, 7.2, x, 4.2, 0, Wd, 0.95, 0.2); } g.box(12.4, 0.18, 0.14, 0, 4.85, -3.4, Wd, 0.95); g.box(12.4, 0.18, 0.14, 0, 3.45, 3.4, Wd, 0.95);
  g.box(12.9, 0.07, 7.7, 0, 4.36, 0, 0x7a8086, 0.5, 0.2); for (let x = -6.4; x <= 6.4; x += 0.4) g.box(0.05, 0.1, 7.7, x, 4.38, 0, (Math.round(x * 5) % 7 === 0) ? 0x6a4030 : 0x868c92, 0.5, 0.2); g.box(12.2, 2.6, 0.06, 0, 3.4, -3.5, 0x7e684e, 0.95); for (let x = -6; x < 6; x += 0.3) g.box(0.02, 2.6, 0.07, x, 3.4, -3.5, 0x5e4c38, 1);
  g.box(5.0, 0.12, 1.1, -1.5, 0.95, 0, 0x8a8c8e, 0.5); for (const x of [-3.8, -1.5, 0.8]) for (const z of [-0.45, 0.45]) g.box(0.1, 0.9, 0.1, x, 0.45, z, 0x5a5e62, 0.5); g.cyl(0.55, 0.55, 0.03, 16, -1.5, 1.2, 0, 0xc8ccd0, 0.3, Math.PI / 2); g.box(0.7, 0.7, 0.5, -1.5, 0.45, 0.2, 0x3a6a4a, 0.5); g.cyl(0.24, 0.26, 4.2, 9, -1.5, 1.25, -0.25, 0x6a4e34, 0.95, 0, 0, Math.PI / 2);
  for (let i = 0; i < 3; i++) for (let k = 0; k < 3 - i; k++) g.box(1.1, 0.3, 3.6, 3.4 + k * 1.2 + i * 0.6, 0.2 + i * 0.32, 0.6, (i + k) % 2 ? 0xd8b888 : 0xcfae7c, 0.85); g.cone(1.3, 0.9, 10, 4.6, 0.45, -2.0, 0xd0b078, 1); });
// --- on the house itself ---
def('dormer', { size: [1.5, 1.8, 1.9], hp: 30, beh: 'fracture', shadow: false, deb: 0x6a7074 }, (g) => { const Z = 0x7a8086, R = 0x4e4a48; g.box(1.3, 1.15, 1.9, 0, 0.57, -0.25, Z, 0.6); g.box(0.95, 0.07, 2.05, -0.37, 1.38, -0.25, R, 0.7, 0, 0, 0.62); g.box(0.95, 0.07, 2.05, 0.37, 1.38, -0.25, R, 0.7, 0, 0, -0.62); g.box(0.9, 0.3, 0.06, 0, 1.3, 0.67, Z, 0.6); g.box(0.4, 0.3, 0.06, 0, 1.5, 0.67, Z, 0.6);
  g.box(0.82, 0.78, 0.05, 0, 0.62, 0.71, GLASS, 0.06); g.box(0.96, 0.07, 0.07, 0, 1.04, 0.72, 0xe8e4d8, 0.5); g.box(0.96, 0.07, 0.07, 0, 0.2, 0.72, 0xe8e4d8, 0.5); for (const x of [-0.45, 0, 0.45]) g.box(x ? 0.07 : 0.04, 0.85, 0.07, x, 0.62, 0.72, 0xe8e4d8, 0.5); g.box(1.1, 0.05, 0.14, 0, 0.14, 0.76, 0x8a8478, 0.8); });
def('downpipe', { size: [0.2, 1, 0.2], hp: 5, beh: 'fracture', shadow: false, deb: 0x6a6e70, tints: [0x8a8e92, 0x6a6e70, 0x7a5a40, 0xd8d8d0, 0x3a3c3e] }, (g) => { g.cyl(0.05, 0.05, 0.95, 7, 0, 0.5, 0, WHITE, 0.45); g.cyl(0.09, 0.055, 0.035, 7, 0, 0.985, 0, WHITE, 0.45); for (const y of [0.2, 0.5, 0.8]) g.box(0.14, 0.006, 0.14, 0, y, 0, WHITE, 0.45); g.cyl(0.05, 0.05, 0.02, 7, 0.05, 0.012, 0, WHITE, 0.45, 0, 0, 0.9); });
// --- the dry south ---
def('marabout', { size: [4.4, 5.4, 4.4], hp: 320, beh: 'fracture', deb: 0xe8e4da, bigDebris: true, tints: [0xf2efe6, 0xe8e0cc, 0xe0d8c4] }, (g) => { g.box(4.2, 3.0, 4.2, 0, 1.5, 0, WHITE, 0.9); g.box(4.4, 0.25, 4.4, 0, 3.1, 0, WHITE, 0.9); for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) g.cone(0.3, 0.6, 4, sx * 1.95, 3.5, sz * 1.95, WHITE, 0.9, 0, Math.PI / 4); g.sph(1.75, 0, 3.2, 0, WHITE, 0.85, 1, 1.1, 1, 14, 7, Math.PI / 2); g.cyl(0.04, 0.04, 0.7, 5, 0, 5.4, 0, 0xc8a040, 0.4); g.sph(0.1, 0, 5.5, 0, 0xc8a040, 0.4); g.box(0.9, 1.8, 0.1, 0, 0.9, 2.08, 0x2f6a5a, 0.7); g.cyl(0.45, 0.45, 0.1, 10, 0, 1.8, 2.08, 0x2f6a5a, 0.7, Math.PI / 2); g.box(0.4, 0.5, 0.1, 1.3, 2.0, 2.08, 0x1c1a18, 1); });
def('cistern', { size: [5.4, 1.7, 5.4], hp: 200, beh: 'fracture', shadow: false, deb: 0xb8b0a0, tints: [0xc8bca8, 0xb8b0a0, 0xd8cdb4] }, (g) => { g.cyl(2.6, 2.7, 1.3, 18, 0, 0.65, 0, WHITE, 0.95); g.cyl(2.35, 2.35, 0.05, 18, 0, 1.2, 0, 0x3a6a6a, 0.1); g.cyl(2.62, 2.62, 0.12, 18, 0, 1.33, 0, WHITE, 0.95); g.cyl(2.36, 2.36, 0.14, 18, 0, 1.335, 0, 0x3a6a6a, 0.1); g.cyl(0.06, 0.06, 2.4, 6, 2.2, 1.5, 0, 0x5a5e62, 0.5, 0, 0, 1.2); g.box(0.9, 0.5, 0.5, 3.0, 0.25, 0, 0x7a8086, 0.6); });
def('bedouin_tent', { size: [8.4, 2.6, 4.8], hp: 10, flam: 1, beh: 'burn', deb: 0x3a3028 }, (g) => { const D = 0x3a3028, D2 = 0x4a3c30, Lt = 0x9a8a6c; // black goat hair with the pale bands woven in, open along the front
  g.box(8.0, 0.05, 2.6, 0, 2.05, -1.1, D, 1, -0.38); g.box(8.0, 0.05, 2.6, 0, 2.05, 1.1, D2, 1, 0.38); g.box(8.0, 1.4, 0.05, 0, 0.8, -2.3, D, 1, 0.1); for (const s of [-1, 1]) g.box(0.05, 1.5, 4.4, s * 4.0, 0.8, 0, D2, 1); g.box(0.05, 1.5, 4.2, 0.6, 0.8, -0.1, 0x6a3a2c, 1);
  for (const x of [-3, 0, 3]) { g.cyl(0.05, 0.05, 2.55, 5, x, 1.27, 0, 0x8a6a45, 0.9); g.cyl(0.04, 0.04, 1.6, 5, x, 0.8, 2.25, 0x8a6a45, 0.9); } for (const z of [-1.7, -0.6]) g.box(8.02, 0.06, 0.22, 0, 2.5 + z * 0.4, z, Lt, 1, -0.38); for (const z of [0.6, 1.7]) g.box(8.02, 0.06, 0.22, 0, 2.5 - z * 0.4, z, Lt, 1, 0.38); g.box(8.02, 0.18, 0.06, 0, 1.3, -2.34, Lt, 1, 0.1);
  for (const x of [-4.2, 0, 4.2]) for (const s of [-1, 1]) g.cyl(0.012, 0.012, 2.4, 4, x, 0.85, s * 3.0, 0xc8b890, 0.9, s * 0.95); g.box(2.6, 0.04, 1.6, -1.8, 0.03, 0.5, 0x8a2a24, 1); g.box(2.2, 0.04, 1.4, 2.6, 0.03, 0.4, 0x2f4a6a, 1); g.box(0.5, 0.3, 0.5, -3.2, 0.15, 1.0, 0xc8402e, 1); g.cyl(0.14, 0.1, 0.3, 8, 2.0, 0.15, 1.3, 0xb89040, 0.4); g.cyl(0.3, 0.34, 0.12, 8, 3.0, 2.3 - 2.2, 2.9, 0x2a2a2a, 0.9); });
// --- a church tower or a chapel's bell tower, to stand against a nave ---
def('steeple', { size: [3.4, 17.5, 3.4], core: 1.7, hp: 420, beh: 'fracture', deb: 0xb8b0a0, bigDebris: true, tints: [0xe8e2d4, 0xd8ceb8, 0xc4b497, 0xcfc8c0] }, (g) => { g.box(3.2, 11, 3.2, 0, 5.5, 0, WHITE, 0.9); g.box(3.4, 0.25, 3.4, 0, 8.2, 0, 0xa8a094, 0.9); g.box(3.5, 0.3, 3.5, 0, 11.1, 0, 0xa8a094, 0.9); for (const [nx, nz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { g.box(nx ? 0.08 : 0.9, 1.6, nz ? 0.08 : 0.9, nx * 1.6, 9.6, nz * 1.6, 0x1c1a18, 1); g.box(nx ? 0.1 : 0.6, 1.2, nz ? 0.1 : 0.6, nx * 1.6, 5.5, nz * 1.6, 0x1c2428, 0.3); } g.box(1.1, 2.2, 0.1, 0, 1.1, 1.61, 0x4a3424, 0.9);
  g.cone(2.45, 5.6, 4, 0, 14.05, 0, 0x4e5a58, 0.7, 0, Math.PI / 4); g.sph(0.16, 0, 16.9, 0, 0xc8a040, 0.3); g.box(0.07, 0.8, 0.07, 0, 17.3, 0, 0xc8a040, 0.3); g.box(0.4, 0.07, 0.07, 0, 17.4, 0, 0xc8a040, 0.3); g.cyl(0.45, 0.45, 0.04, 14, 0, 7.2, 1.62, 0xf0ece0, 0.5, Math.PI / 2); });

function palmTrunkGeo() {
  const g = new THREE.CylinderGeometry(0.19, 0.3, 1, 8, 6); g.translate(0, 0.5, 0);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) + 0.12 * y * y); uv.setY(i, uv.getY(i) * 9); }
  g.computeVertexNormals(); return g;
}
function palmCrownGeo() {
  const pos = [], uv = [], col = [], idx = []; const F = 14, SEG = 4;
  for (let f = 0; f < F; f++) {
    const dead = f >= 11, ang = f / (dead ? 3 : 11) * Math.PI * 2 + (dead ? 0.5 : (f % 2) * 0.25), up = dead ? -0.9 : f % 3 === 0 ? 0.95 : f % 3 === 1 ? 0.45 : 0.15, L = dead ? 2.6 : f % 3 === 0 ? 3.6 : 4.8, Wd = dead ? 1.0 : 1.6;
    const ca = Math.cos(ang), sa = Math.sin(ang); const base = pos.length / 3;
    for (let s = 0; s <= SEG; s++) {
      const t = s / SEG, r = t * L, y = Math.sin(up) * r - (dead ? 0.2 : 1.1) * t * t * L * 0.45;
      const rx = Math.cos(up) * r; const w = Wd * (0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, t * 1.1 + 0.05)));
      for (const side of [-1, 1]) {
        const lx = rx, lz = side * w / 2, ly = y - 0.12 * t;
        pos.push(lx * ca - lz * sa, ly, lx * sa + lz * ca); uv.push(side < 0 ? 0 : 1, t);
        if (dead) col.push(0.75, 0.55, 0.32); else col.push(1, 1, 1);
      }
    }
    for (let s = 0; s < SEG; s++) { const a = base + s * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
  g.computeVertexNormals();
  const n = g.attributes.normal; for (let i = 0; i < n.count; i++) { const y = Math.abs(n.getY(i)); n.setXYZ(i, n.getX(i) * 0.4, 0.8 + y * 0.2, n.getZ(i) * 0.4); }
  g.normalizeNormals(); return g;
}
/* =================== registry =================== */
let VP = null; let PROPS = [], BLD = [], SETS = {}, BSETS = {}, CELLS = {}, ANIM = [], SINK = [], DEB = null, RUB = null, SCORCH = null, FIRES = [], QUEUE = [], SHOCK = [];
export const LISTS = () => ({ PROPS, BLD, SETS, BSETS });
export { T as PROP_TYPES, GB };
for (const [k, v] of [['sedan', 'car'], ['hatch', 'car'], ['suv', 'car'], ['taxi', 'car'], ['wagon', 'car'], ['van', 'car'], ['minibus', 'car'], ['pickup_civ', 'car'], ['truck_civ', 'truck'], ['bus', 'bus'], ['tractor', 'car']]) if (T[k]) T[k].car = v;
export function propGeo(type) { const t = T[type]; if (!t.geo) { const b = new GB(); t.build(b); t.geo = b.geo(); } return t.geo; }
// low-detail stand-in for distant traffic: a tinted body, a dark glasshouse and four wheels
const LOWG = {};
export function lowCarGeo(type) {
  if (LOWG[type]) return LOWG[type]; const t = T[type], [w, h, l] = t.size, b = new GB(), tall = h > 2;
  b.box(w, h * (tall ? 0.75 : 0.42), l, 0, (tall ? h * 0.375 : h * 0.21) + 0.2, 0, WHITE, 0.35);
  if (!tall) b.box(w * 0.84, h * 0.34, l * 0.5, 0, h * 0.42 + 0.2 + h * 0.17, -l * 0.04, GLASS, 0.08); else b.box(w * 1.01, h * 0.2, l * 0.7, 0, h * 0.62, -l * 0.05, GLASS, 0.08);
  for (const x of [-w / 2 + 0.1, w / 2 - 0.1]) for (const z of [l * 0.32, -l * 0.32]) b.box(0.24, 0.62, 0.62, x, 0.31, z, TIRE, 0.9);
  return (LOWG[type] = b.geo());
}
export function propMaterial() { return propMatShared ||= propMat(); }
export function bulletHit(x, y, z, dmg) {
  const b = hitWorld(x, y, z); if (!b) return null;
  if (b.k === 'p' && b.ref.t.flora && b.ref.st < 2) { const P = b.ref, Sp = SPECIES[P.t.flora], H = Sp.shrub ? P.t.size[1] * P.sy : treeH(P); // a round through a tree: clipped leaves drift down from the crown, pale chips fly off the trunk
    if (camera.position.distanceToSquared(_bh.set(x, y, z)) < 700 * 700) { if (Sp.shrub || y > P.y + H * 0.36) leafBurst(x, y, z, 0.5, dmg > 30 ? 7 : 3, P, null);
      else for (let i = 0; i < (dmg > 30 ? 6 : 3); i++) SMK.spawn({ x, y, z, vx: rr(-2.5, 2.5), vy: rr(0, 3), vz: rr(-2.5, 2.5), life: rr(0.5, 1.2), s0: rr(0.03, 0.07), s1: 0.03, c0: [0.78, 0.68, 0.48, 1], c1: [0.78, 0.68, 0.48, 0.8], tile: 3, drag: 0.6, grav: 9.8 }); }
    if (dmg > 30 && rnd() < 0.05) stripCrown(P, 1, null, true); }
  if (b.k === 'p') { const P = b.ref; if (!P.t.veg && !P.t.fixed) { P.hp -= dmg; if (P.hp <= 0) hitProp(P, _bh.set(x, y + 0.5, z), 1, 0, 0.35); else if (P.t.flam && rnd() < 0.004 * P.t.flam * (TINDER[P.t.name] || P.t.beh === 'explode' ? 3 : 1)) { const c = propCenter(P, _bh); ignite(c.x, c.y, c.z, 0.7, rr(20, 40), P); } } }
  return b;
}
const _bh = new V3();
// is the building still standing at this point (used by people standing in it)
export function standingAt(B, x, y, z) {
  if (!B || B.st === 'gone' || B.st === 'sinking') return false; if (B.st === 'intact') return true;
  const C = B.cells, i = clamp(Math.floor((x - (B.x - B.w / 2)) / C.cw), 0, C.nx - 1), j = clamp(Math.floor((y - B.y) / C.ch), 0, C.ny - 1), k = clamp(Math.floor((z - (B.z - B.d / 2)) / C.cd), 0, C.nz - 1);
  return !!C.alive[(j * C.nz + k) * C.nx + i];
}
let propMatShared = null;
const VMAT = {};
const SINKP = [];
const DIRTY = new Set();
export function begin() {
  PROPS = []; BLD = []; SETS = {}; BSETS = {}; CELLS = {}; ANIM = []; SINK = []; FIRES = []; QUEUE = []; SHOCK = []; SINKP.length = 0; DEB = RUB = SCORCH = null; CH = null; HEAPS.length = 0; WEAK.length = 0; WEAKP.length = 0; CLOUDS.length = 0; DIRTY.clear();
  FALLC.length = 0; WAVES.length = 0; TOPF.length = 0; TOPP.clear(); LITTER = null; STUMPS = null; FGROUP = null; FLORA.grid.clear(); FLORA.pools.clear(); FLORA.cam.set(1e9, 0, 0); FLORA.caps = floraCaps(); { const L = floraLod(false), F = floraLod(true); FLORA.range = [L, F]; LODU.lod.value.set(L[0], L[1], 1, 0.14); LODU.lodF.value.set(F[0], F[1], 1, 0.14); LODU.cone.value.set(0, 0, 1, 1e9); LODU.cosT.value = -2; }
  STATE.haze = 0; STATE.destroyed = 0; STATE.collapsed = 0; STATE.burning = 0; ADD.clear(); SMK.clear();
  ADD.budget = Q.add; SMK.budget = Q.smoke;
}
export function addProp(type, x, y, z, ry = 0, s = 1, o = {}) {
  const sx = o.sx ?? s, sy = o.sy ?? s, sz = o.sz ?? s;
  if (type === 'roof_gable' && !o.keep) { type = roofFor(o, sx, sz); const tn = T[type].tints, was = o.tint; o = Object.assign({}, o, { tint: tn.includes(was) ? was : pick(tn) }); } // "a roof": the shape and the covering that are built in this country
  const t = T[type]; if (!t) throw new Error('prop ' + type);
  if (!o.parent && !t.veg && W.H && Math.max(t.size[0] * sx, t.size[2] * sz) > 3.5 && Math.abs(y - W.H(x, z)) < 0.35) { // anything built that stands on sloping ground is dug in to its lowest side
    const r = Math.min(12, Math.max(t.size[0] * sx, t.size[2] * sz) * 0.4); let mn = y; for (const [ox, oz] of [[r, 0], [-r, 0], [0, r], [0, -r]]) mn = Math.min(mn, W.H(x + ox, z + oz)); y = Math.max(mn, y - 2.5); }
  const p = { t, x, y, z, ry, sx, sy, sz, hp: t.hp * (o.hpMul || 1), hp0: t.hp * (o.hpMul || 1), st: 0, tint: o.tint ?? (t.tints ? pick(t.tints) : null), parent: o.parent || null, q: new THREE.Quaternion().setFromAxisAngle(UP, ry), char: 0, depot: !!o.depot, idx: -1, tag: o.tag ?? null };
  const hw = (Math.abs(Math.cos(ry)) * t.size[0] * sx + Math.abs(Math.sin(ry)) * t.size[2] * sz) / 2, hd = (Math.abs(Math.sin(ry)) * t.size[0] * sx + Math.abs(Math.cos(ry)) * t.size[2] * sz) / 2;
  const top = t.veg ? sy + (t.veg === 'palm' ? 2.5 * sx : 0.3 * sy) : t.size[1] * sy;
  p.box = { x0: x - hw, x1: x + hw, z0: z - hd, z1: z + hd, y0: y - 0.3, y1: y + top, k: 'p', ref: p };
  if (t.veg) { p.cbox = { r: (t.veg === 'palm' ? 3 : t.veg === 'tree2' ? 0.45 : 1.2) * sx }; const r = p.cbox.r; p.box.x0 = x - r; p.box.x1 = x + r; p.box.z0 = z - r; p.box.z1 = z + r; }
  W.grid.add(p.box);
  (SETS[type] ||= []).push(p); PROPS.push(p);
  if (p.parent) (p.parent.roof ||= []).push(p);
  return p;
}
export function addBuilding(x, z, w, d, h, col, kind = 'city', o = {}) {
  let y = o.y;
  if (y === undefined) { // on a slope the walls go down to the lowest corner: a foundation on the downhill side, never a corner in the air
    const c = W.H(x, z); let mn = c; for (const sx of [-0.5, 0.5]) for (const sz of [-0.5, 0.5]) mn = Math.min(mn, W.H(x + sx * w, z + sz * d));
    const drop = Math.min(c - mn, 14); y = c - drop - 0.6; h += drop; }
  const floors = Math.max(1, Math.round(h / 3.2));
  const b = { x, y, z, w, d, h: h + 0.6, floors, col: new THREE.Color(col), kind, para: o.parapet ?? (kind === 'city' && rnd() < 0.8), st: 'intact', cells: null, idx: -1, pidx: -1, roof: null, rubble: 0, style: o.style ?? ri(0, 3), kids: null }; b.wm = o.wm ?? (o.parentB && o.parentB.wm !== undefined && rnd() < 0.7 ? o.parentB.wm : wallFor(kind, w, d, h));
  if (o.parentB) { b.parentB = o.parentB; (o.parentB.kids ||= []).push(b); }
  b.box = { x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, y0: y - 4, y1: y + b.h + (b.para ? 1 : 0), k: 'b', ref: b };
  W.grid.add(b.box); BLD.push(b); (BSETS[kind] ||= []).push(b);
  return b;
}
export function counts() { return { props: PROPS.length, buildings: BLD.length, types: Object.keys(SETS).length + Object.keys(BSETS).length }; }

/* ---------- trees ----------
   Every tree always exists as an instance of its species' far mesh, in a large square of the map: that instance holds its place, its size and its colour.
   The trees around the camera are copied, a few times a second, into two small pools per species — the close tree and the middle tree —
   and the shaders are told the distances, so the far mesh folds those trees away and nothing is drawn twice or left out. */
const FLORA = { grid: new Map(), pools: new Map(), dirty: false, warm: 0, cam: new V3(1e9, 0, 0), dir: new V3(), k: 0, range: [[0, 0], [0, 0]], caps: [[0, 0], [0, 0]] };
const FB = 64, _lref = new THREE.Color(0x55603a), _lt = new THREE.Color(), _fd = new V3();
// the maps hand trees a dark far-away green; here it only nudges the species' own colour
function leafTint(tint, out) { if (tint == null) return out.setRGB(1, 1, 1); _lt.set(tint); if (_lt.r + _lt.g + _lt.b > 1.5) return out.copy(_lt); return out.setRGB(clamp(_lt.r / _lref.r, 0.74, 1.3), clamp(_lt.g / _lref.g, 0.74, 1.3), clamp(_lt.b / _lref.b, 0.7, 1.3)); }
// items: things with x, y, z. Each gets it.fm (its far mesh), it.fi (its place in it), and goes on the grid the pools are filled from
function floraPlant(items, sp, group, cast, set, fill) {
  const parts = floraParts(sp, set === 1), far = parts[parts.length - 1], cs = floraCells()[2], recv = Q.level !== 'bassa' && Q.hi, cells = new Map(), made = [];
  for (const it of items) { const k = Math.floor(it.x / cs) * 4099 + Math.floor(it.z / cs); let a = cells.get(k); if (!a) cells.set(k, (a = [])); a.push(it); }
  for (const list of cells.values()) { const m = new THREE.InstancedMesh(far.geo, far.mat, list.length); m.castShadow = cast; m.receiveShadow = recv; m.customDepthMaterial = far.depth; m.userData = { part: far.part, lv: far.lv }; group.add(m); made.push(m);
    list.forEach((it, i) => { it.fm = m; it.fi = i; it.fl = sp; it.fs = set; fill(it, m, i); const g = Math.floor(it.x / FB) * 8192 + Math.floor(it.z / FB); let a = FLORA.grid.get(g); if (!a) FLORA.grid.set(g, (a = [])); a.push(it); }); }
  for (const m of made) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; m.computeBoundingSphere(); m.boundingSphere.radius += 25; }
  if (parts.length > 1 && !FLORA.pools.has(sp + set)) { // the pools of this species: close tree (wood and leaves) and middle tree, or the middle tree alone
    const caps = FLORA.caps[set], P = { lv: [null, null], hero: parts[0].lv === 0 };
    for (const pt of parts) { if (pt.lv === 2) continue; const cap = pt.lv === 0 ? caps[0] : caps[1], m = new THREE.InstancedMesh(pt.geo, pt.mat, cap); m.count = 0; m.frustumCulled = false; m.castShadow = cast; m.receiveShadow = Q.level !== 'bassa'; m.customDepthMaterial = pt.depth; m.userData = { part: pt.part, lv: pt.lv }; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.setColorAt(0, _lc.setRGB(1, 1, 1)); m.instanceColor.setUsage(THREE.DynamicDrawUsage); m.visible = false; group.add(m); (P.lv[pt.lv] ||= []).push(m); }
    FLORA.pools.set(sp + set, P); }
  FLORA.dirty = true; FLORA.cam.set(1e9, 0, 0); FLORA.warm = 4;
}
// how many trees the pools may hold, per set (fields, woods): [close, middle]
function floraCaps() { const l = Q.level; return l === 'ultra' ? [[640, 3800], [380, 2800]] : l === 'alta' ? [[360, 2400], [200, 1700]] : [[0, 900], [0, 600]]; }
const _zero16 = new Float32Array(16);
function poolWrite(P, lv, j, it) { // copy one tree from its far instance into place j of a pool
  const ms = P.lv[lv]; if (!ms) return; const src = it.fm.instanceMatrix.array, o = it.fi * 16, c = it.fm.instanceColor.array, co = it.fi * 3, bare = c[co] < 0;
  for (const m of ms) { if (j >= m.instanceMatrix.count) continue; const pt = m.userData.part, d = m.instanceMatrix.array, dc = m.instanceColor.array;
    if (pt === 'l' && bare) d.set(_zero16, j * 16); else for (let q = 0; q < 16; q++) d[j * 16 + q] = src[o + q];
    if (pt === 'w') { const v = bare ? 0.3 : 1; dc[j * 3] = v; dc[j * 3 + 1] = v; dc[j * 3 + 2] = v; } else { dc[j * 3] = pt === 'l' ? Math.abs(c[co]) : c[co]; dc[j * 3 + 1] = pt === 'l' ? Math.abs(c[co + 1]) : c[co + 1]; dc[j * 3 + 2] = pt === 'l' ? Math.abs(c[co + 2]) : c[co + 2]; } }
}
function poolsFlush() { for (const P of FLORA.pools.values()) for (let lv = 0; lv < 2; lv++) if (P.lv[lv]) for (const m of P.lv[lv]) { const n = Math.min(P.n[lv] || 0, m.instanceMatrix.count); m.count = n; m.visible = n > 0; if (n) { m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, n * 16); m.instanceMatrix.needsUpdate = true; m.instanceColor.clearUpdateRanges(); m.instanceColor.addUpdateRange(0, n * 3); m.instanceColor.needsUpdate = true; } } }
const _cand = [[], []];
function floraSync() {
  if (!FLORA.pools.size) { LODU.cam.value.copy(camera.position); return; }
  if (FLORA.warm > 0) { // the first pictures of a map draw one empty tree from every pool, so the shaders of the close and middle trees are built while the map is still loading and not at the first step into an orchard
    FLORA.warm--; for (const P of FLORA.pools.values()) for (let lv = 0; lv < 2; lv++) if (P.lv[lv]) for (const m of P.lv[lv]) { m.instanceMatrix.array.set(_zero16, 0); m.instanceMatrix.needsUpdate = true; m.count = 1; m.visible = true; }
    FLORA.cam.set(1e9, 0, 0); LODU.cam.value.copy(camera.position); return; }
  const cp = camera.position, k = clamp(Math.tan(camera.fov * Math.PI / 360) / 0.7002, 0.04, 1.3); camera.getWorldDirection(_fd);
  const moved = cp.distanceToSquared(FLORA.cam) > 16 || Math.abs(k - FLORA.k) > 0.03 * k || _fd.dot(FLORA.dir) < 0.994;
  if (!moved) { if (FLORA.dirty) { FLORA.dirty = false; for (const P of FLORA.pools.values()) for (let lv = 0; lv < 2; lv++) { const L = P.list && P.list[lv]; if (L) for (let j = 0; j < L.length; j++) poolWrite(P, lv, j, L[j]); } poolsFlush(); } return; }
  FLORA.dirty = false; FLORA.cam.copy(cp); FLORA.dir.copy(_fd); FLORA.k = k;
  // the part of the world that gets close and middle trees: everything near, and a cone around where the camera looks (wider than the picture, so a turn of the head finds them already there)
  const w = LODU.lod.value.w, hv = Math.atan(Math.tan(camera.fov * Math.PI / 360) * Math.hypot(1, camera.aspect)), half = hv + Math.min(0.38, hv * 0.9 + 0.06), cosT = half >= Math.PI ? -2 : Math.cos(half);
  const R = FLORA.range, RM = Math.min(2600, Math.max(R[0][1], R[1][1]) / k), rall = Math.max(R[0][0] / k, 0.3 * Math.min(RM, R[0][1] / k));
  _cand[0].length = 0; _cand[1].length = 0;
  const bx0 = Math.floor((cp.x - RM) / FB), bx1 = Math.floor((cp.x + RM) / FB), bz0 = Math.floor((cp.z - RM) / FB), bz1 = Math.floor((cp.z + RM) / FB), lim = [Math.min(2600, R[0][1] / k), Math.min(2600, R[1][1] / k)];
  for (let bx = bx0; bx <= bx1; bx++) for (let bz = bz0; bz <= bz1; bz++) {
    const list = FLORA.grid.get(bx * 8192 + bz); if (!list) continue; const cx = (bx + 0.5) * FB - cp.x, cz = (bz + 0.5) * FB - cp.z, ch = Math.hypot(cx, cz); if (ch - 46 > RM) continue;
    for (const it of list) { const dx = it.x - cp.x, dy = it.y - cp.y, dz = it.z - cp.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz); if (d >= lim[it.fs]) continue; if (d >= rall && dx * _fd.x + dy * _fd.y + dz * _fd.z <= cosT * d) continue; it.fd = d; _cand[it.fs].push(it); } }
  for (const P of FLORA.pools.values()) { P.n = [0, 0]; P.list = [[], []]; }
  for (let set = 0; set < 2; set++) { const C = _cand[set], caps = FLORA.caps[set], U = set ? LODU.lodF.value : LODU.lod.value; let Lx = R[set][0], Ly = Math.min(R[set][1], 2600 * k);
    if (C.length > caps[1] || (caps[0] && C.length > caps[0])) C.sort((a, b) => a.fd - b.fd);
    if (C.length > caps[1]) { Ly = Math.min(Ly, C[caps[1]].fd * k * 0.995); C.length = caps[1]; }
    if (Lx > 0) { let nh = 0; for (const it of C) if (it.fd * k < Lx) nh++; if (nh > caps[0]) Lx = Math.min(Lx, C[caps[0]].fd * k * 0.995); }
    for (const it of C) { const P = FLORA.pools.get(it.fl + set); if (!P) continue; const td = it.fd * k;
      if (P.hero && td < Lx) { poolWrite(P, 0, P.n[0], it); P.list[0][P.n[0]++] = it; if (td <= Lx * (1 - w)) continue; }
      poolWrite(P, 1, P.n[1], it); P.list[1][P.n[1]++] = it; }
    U.x = Lx; U.y = Ly; U.z = k; }
  poolsFlush();
  LODU.cam.value.copy(cp); LODU.cone.value.set(_fd.x, _fd.y, _fd.z, rall); LODU.cosT.value = cosT;
}
preRender.push(floraSync);
// trees that are not props (the woods): list of { x, y, z, ry, w, h, sp, c: [r, g, b] }
export function treeField(list, group) {
  const by = new Map(); for (const p of list) { let a = by.get(p.sp); if (!a) by.set(p.sp, (a = [])); a.push(p); }
  for (const [sp, L] of by) floraPlant(L, sp, group, Q.hi, 1, (p, m, i) => { _q.setFromAxisAngle(UP, p.ry); _m.compose(_v.set(p.x, p.y, p.z), _q, _s.set(p.w, p.h, p.w)); m.setMatrixAt(i, _m); m.setColorAt(i, _c.setRGB(p.c[0], p.c[1], p.c[2])); });
}

/* ---------- instancing ---------- */
const _root = new THREE.Matrix4(), _loc = new THREE.Matrix4(), _one = new V3(1, 1, 1);
function localMatrix(p, k, out) {
  if (p.t.flora) { const vs = p.t.vs; return vs ? out.makeScale(p.sx * vs[0], p.sy * vs[1], p.sz * vs[0]) : out.makeScale(p.sx, p.sy, p.sz); }
  if (p.t.veg === 'palm') return k === 0 ? out.makeScale(1, p.sy, 1) : out.compose(_v3.set(0.12, p.sy, 0), _q2.identity(), _s.set(p.sx, p.sx, p.sx));
  return out.makeScale(p.sx, p.sy, p.sz);
}
function partsOf(type) {
  const t = T[type];
  const A2C = Q.msaa > 0;
  if (t.flora) return floraParts(t.flora);
  if (t.veg === 'palm') return [{ geo: palmTrunkGeo(), mat: VMAT.bark ||= foliageMat(new THREE.MeshStandardMaterial({ map: tex('barkPalm'), roughness: 0.95 }), 'bark') }, { geo: palmCrownGeo(), mat: VMAT.frond ||= foliageMat(new THREE.MeshStandardMaterial({ map: tex('frond'), vertexColors: true, alphaTest: 0.32, alphaToCoverage: A2C, side: THREE.DoubleSide, roughness: 0.85 }), 'frond') }];
  if (!t.geo) { const g = new GB(); t.build(g); t.geo = g.geo(); }
  if (t.roofKind !== undefined) return [{ geo: t.geo, mat: roofMat(t.roofKind) }];
  return [{ geo: t.geo, mat: propMatShared ||= propMat() }];
}
function setPropMatrix(p, k, m) { p.ms[k].setMatrixAt(p.idx, m); dirty(p.ms[k], p.idx); if (p.fm) FLORA.dirty = true; }
function refreshProp(p) {
  _root.compose(_v.set(p.x, p.y, p.z), p.q, _one);
  for (let k = 0; k < p.ms.length; k++) { localMatrix(p, k, _loc); _m.multiplyMatrices(_root, _loc); setPropMatrix(p, k, _m); }
  if (p.leafless && p.fm) leafWrite(p); /* bark and leaves of a tree are one mesh: a colour below zero tells the shader to drop the leaves */
}
const _neg = new THREE.Color(-1, -1, -1);
function leafWrite(p) { FLORA.dirty = true; if (p.leafless) p.fm.setColorAt(p.idx, _neg); else p.fm.setColorAt(p.idx, _lc.setRGB(p.lr + 2 * (p.thin || 0), p.lg, p.lb)); dirtyC(p.fm, p.idx); } /* the red also carries how much of the crown is gone: the shader takes it apart again */
function hideProp(p) { for (let k = 0; k < p.ms.length; k++) setPropMatrix(p, k, ZERO_M); }
function colorProp(p, col, part = -1) { // part 0: the wood of a tree, 1: its leaves
  if (p.fm) { if (part === 0) return; p.lr = Math.min(1.9, col.r); p.lg = col.g; p.lb = col.b; leafWrite(p); return; } /* a tree: its one colour is that of the leaves; burnt wood is the shader's doing */
  for (let k = 0; k < p.ms.length; k++) { if (part >= 0 && k !== part) continue; p.ms[k].setColorAt(p.idx, col); dirtyC(p.ms[k], p.idx); } }
function dirty(mesh, i) { const u = mesh.userData; if (u.d0 === undefined || u.d0 > i) u.d0 = i; if (u.d1 === undefined || u.d1 < i) u.d1 = i; DIRTY.add(mesh); }
function dirtyC(mesh, i) { const u = mesh.userData; if (u.c0 === undefined || u.c0 > i) u.c0 = i; if (u.c1 === undefined || u.c1 < i) u.c1 = i; DIRTY.add(mesh); }
function flush() {
  for (const mesh of DIRTY) {
    const u = mesh.userData;
    if (u.d0 !== undefined) { mesh.instanceMatrix.addUpdateRange(u.d0 * 16, (u.d1 - u.d0 + 1) * 16); mesh.instanceMatrix.needsUpdate = true; u.d0 = u.d1 = undefined; }
    if (u.c0 !== undefined && mesh.instanceColor) { mesh.instanceColor.addUpdateRange(u.c0 * 3, (u.c1 - u.c0 + 1) * 3); mesh.instanceColor.needsUpdate = true; u.c0 = u.c1 = undefined; }
    if (u.b0 !== undefined && u.aBlast) { u.aBlast.addUpdateRange(u.b0 * 4, (u.b1 - u.b0 + 1) * 4); u.aBlast.needsUpdate = true; u.b0 = u.b1 = undefined; }
    if (u.a0 !== undefined && u.aBase) { for (const at of [u.aBase, u.aStyle, u.aExt, u.aDmg]) if (at) { at.addUpdateRange(u.a0, u.a1 - u.a0 + 1); at.needsUpdate = true; } u.a0 = u.a1 = undefined; }
  }
  DIRTY.clear();
}
const BMATS = {}, PARAMAT = {};
const CMATS = {};
function cMat(kind) { return CMATS[kind] ||= kind === 'night' ? buildingMat({ kind: 'night', roof: tex('roof'), em: tex('wallNightEm'), emStr: 2.6, cells: true }) : buildingMat({ kind, roof: tex('roof'), rough: kind === 'mud' ? 1 : 0.92, cells: true }); }
function bMat(kind) {
  if (!BMATS[kind]) BMATS[kind] = kind === 'night' ? buildingMat({ kind: 'night', roof: tex('roof'), em: tex('wallNightEm'), emStr: 2.6 }) : buildingMat({ kind, roof: tex('roof'), rough: kind === 'mud' ? 1 : 0.92 });
  return BMATS[kind];
}
function parapetGeo() { const b = new GB(), t = 0.035; b.box(1, 1, t, 0, 0.5, 0.5 - t / 2, WHITE, 0.9); b.box(1, 1, t, 0, 0.5, -0.5 + t / 2, WHITE, 0.9); b.box(t, 1, 1, 0.5 - t / 2, 0.5, 0, WHITE, 0.9); b.box(t, 1, 1, -0.5 + t / 2, 0.5, 0, WHITE, 0.9); return b.geo(); }
function baseBoxGeo(n) { const g = new THREE.BoxGeometry(1, 1, 1); g.translate(0, 0.5, 0); const a = new THREE.InstancedBufferAttribute(new Float32Array(n), 1); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aBase', a); const s = new THREE.InstancedBufferAttribute(new Float32Array(n), 1); s.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aStyle', s); const bl = new Float32Array(n * 4); for (let i = 3; i < bl.length; i += 4) bl[i] = 1; const ab = new THREE.InstancedBufferAttribute(bl, 4); ab.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aBlast', ab); return g; }
function vegHeight(p) { return p.t.veg === 'tree2' ? p.sy * SPECIES[p.t.sp].trunk : p.t.veg === 'palm' ? p.sy - 0.5 : p.sy * 0.22; }
export function finalize(group) {
  const bySp = new Map(); FGROUP = group;
  // props
  for (const type in SETS) {
    const all = SETS[type], t = T[type], parts = t.flora ? null : partsOf(type);
    // numerous props are instanced per 1.5 km square of the map, so the squares out of view — and outside the shadow map — are not drawn at all
    if (t.flora) { let a = bySp.get(t.flora); if (!a) bySp.set(t.flora, (a = [])); for (const p of all) a.push(p); SETS[type].meshes = null; continue; } /* trees are planted further down, species by species, whatever name the map gave them */
    const cells = new Map(); if (all.length >= 700) for (const p of all) { const k = Math.floor(p.x / 1500) * 1009 + Math.floor(p.z / 1500); let a = cells.get(k); if (!a) cells.set(k, (a = [])); a.push(p); } else cells.set(0, all);
    SETS[type].meshes = null;
    for (const list of cells.values()) {
    const meshes = parts.map((pt) => { const m = new THREE.InstancedMesh(pt.geo, pt.mat, list.length); m.castShadow = t.shadow; m.receiveShadow = !t.veg || Q.level !== 'bassa'; group.add(m); return m; });
    if (!SETS[type].meshes) SETS[type].meshes = meshes;
    list.forEach((p, i) => {
      p.idx = i; p.ms = meshes; refreshProp(p);
      _c.set(p.tint ?? 0xffffff);
      if (t.veg === 'palm') { const g = rr(0.75, 1.02); meshes[1].setColorAt(i, _c.setRGB(0.8 * g, 0.88 * g, 0.66 * g)); meshes[0].setColorAt(i, _c.setRGB(1, 1, 1)); }
      else if (t.veg === 'tree') { meshes[1].setColorAt(i, _c.set(p.tint ?? 0x55603a)); meshes[0].setColorAt(i, _c.setRGB(1, 1, 1)); }
      else if (t.veg === 'tree2') { const g = rr(0.8, 1.1); meshes[1].setColorAt(i, _c.setRGB(g, g, g * rr(0.9, 1.05))); meshes[0].setColorAt(i, _c.setRGB(1, 1, 1)); }
      else for (const m of meshes) m.setColorAt(i, _c);
    });
    for (const m of meshes) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; m.computeBoundingSphere(); m.boundingSphere.radius += 25; m.userData = {}; }
    }
  }
  for (const [sp, all] of bySp) floraPlant(all, sp, group, !SPECIES[sp].shrub || Q.hi, 0, (p, m, i) => { p.ms = [m]; p.idx = i; refreshProp(p); leafTint(p.tint, _c).multiplyScalar(rr(0.84, 1.1)); _c.b *= rr(0.9, 1.06); p.lr = _c.r; p.lg = _c.g; p.lb = _c.b; m.setColorAt(i, _c); });
  { const L = floraLod(false), F = floraLod(true); FLORA.range = [L, F]; LODU.lod.value.x = L[0]; LODU.lod.value.y = L[1]; LODU.lodF.value.x = F[0]; LODU.lodF.value.y = F[1]; }
  // buildings
  for (const kind in BSETS) {
    const list = BSETS[kind], geo = baseBoxGeo(list.length);
    const mesh = new THREE.InstancedMesh(geo, bMat(kind), list.length); mesh.castShadow = true; mesh.receiveShadow = true; mesh.userData = { aBase: geo.attributes.aBase, aStyle: geo.attributes.aStyle, aBlast: geo.attributes.aBlast };
    PARAMAT[kind] ||= new THREE.MeshStandardMaterial({ map: tex('plaster'), roughness: 0.9 });
    const npar = list.filter((b) => b.para).length;
    const pmesh = npar ? new THREE.InstancedMesh(parapetGeo(), PARAMAT[kind], npar) : null; if (pmesh) { pmesh.castShadow = true; pmesh.receiveShadow = true; pmesh.userData = {}; }
    let pi = 0;
    list.forEach((b, i) => {
      b.idx = i; _m.compose(_v.set(b.x, b.y, b.z), _q.identity(), _s.set(b.w, b.h, b.d)); mesh.setMatrixAt(i, _m); mesh.setColorAt(i, b.col); geo.attributes.aBase.array[i] = b.y; geo.attributes.aStyle.array[i] = b.style + (b.wm || 0) * 0.1;
      if (b.para) { b.pidx = pi; _m.compose(_v.set(b.x, b.y + b.h, b.z), _q.identity(), _s.set(b.w, 0.9, b.d)); pmesh.setMatrixAt(pi, _m); pmesh.setColorAt(pi, _c.copy(b.col).multiplyScalar(0.96)); pi++; }
    });
    mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true; mesh.computeBoundingSphere(); group.add(mesh);
    if (pmesh) { pmesh.instanceMatrix.needsUpdate = true; pmesh.instanceColor.needsUpdate = true; pmesh.computeBoundingSphere(); group.add(pmesh); }
    BSETS[kind].mesh = mesh; BSETS[kind].pmesh = pmesh;
  }
  // dynamic pools: debris, rubble, scorch
  const dg = chunkGeo(3, 0.2, 0.55);
  const dcap = Q.debris * 5;
  DEB = { mesh: new THREE.InstancedMesh(dg, new THREE.MeshStandardMaterial({ map: tex('concrete'), roughness: 0.95 }), dcap), bodies: [], free: [], all: [] };
  DEB.mesh.count = 0; DEB.mesh.frustumCulled = false; DEB.mesh.castShadow = true; DEB.mesh.receiveShadow = true; DEB.mesh.userData = {};
  for (let i = dcap - 1; i >= 0; i--) { DEB.mesh.setMatrixAt(i, ZERO_M); DEB.mesh.setColorAt(i, _c.set(0x999999)); DEB.free.push(i); }
  DEB.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); group.add(DEB.mesh);
  { // vehicle parts: painted panels (unit box) and wheels (tyre + rim)
    const pcap = Q.ultra ? 1400 : Q.hi ? 900 : Q.level === 'media' ? 600 : 300, wcap = Math.round(pcap / 3);
    const mk = (geo, mat, cap) => { const m = new THREE.InstancedMesh(geo, mat, cap); m.count = cap; m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true; m.userData = {}; for (let i = 0; i < cap; i++) { m.setMatrixAt(i, ZERO_M); m.setColorAt(i, _c.set(0xffffff)); } m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); group.add(m); return { mesh: m, cap, next: 0, slot: [] }; };
    const wg = new GB(); wg.cyl(0.5, 0.5, 1, 14, 0, 0, 0, TIRE, 0.95, 0, 0, Math.PI / 2); wg.cyl(0.3, 0.3, 1.04, 10, 0, 0, 0, 0xa8acb0, 0.3, 0, 0, Math.PI / 2);
    VP = { box: mk(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0.12 }), pcap), wheel: mk(wg.geo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), wcap) };
  }
  const rg = new THREE.IcosahedronGeometry(1, Q.level === 'bassa' ? 2 : 3); const rp = rg.attributes.position;
  for (let i = 0; i < rp.count; i++) { let x = rp.getX(i), y = rp.getY(i), z = rp.getZ(i); const n = 0.62 + 0.42 * vn(x * 2.6 + 5, z * 2.6 + y * 2) + 0.2 * vn(x * 7 + 1, z * 7 + y * 5) + 0.12 * vn(x * 17 + 9, z * 17 + y * 11), yn = 0.55 + 0.75 * vn(x * 4.2 + 31, z * 4.2 + 7) * vn(x * 9 + 3, z * 9 + 17) * 1.6; y = Math.max(-0.05, y); rp.setXYZ(i, x * n, y * 0.55 * Math.min(1.25, yn), z * n); }
  rg.computeVertexNormals();
  const rmat = new THREE.MeshStandardMaterial({ map: tex('rubble'), roughness: 1, flatShading: true });
  rmat.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n#ifdef USE_MAP\n{ vec4 rw = modelMatrix * instanceMatrix * vec4( transformed, 1.0 ); vMapUv = rw.xz * 0.14 + rw.y * vec2( 0.09, 0.05 ); }\n#endif'); };
  RUB = { mesh: new THREE.InstancedMesh(rg, rmat, 1600), n: 0 };
  RUB.mesh.count = 0; RUB.mesh.castShadow = true; RUB.mesh.receiveShadow = true; RUB.mesh.frustumCulled = false; RUB.mesh.userData = {}; group.add(RUB.mesh);
  const sg = new THREE.PlaneGeometry(1, 1); sg.rotateX(-Math.PI / 2);
  SCORCH = { mesh: new THREE.InstancedMesh(sg, new THREE.MeshStandardMaterial({ map: tex('scorch'), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, roughness: 1 }), 700), n: 0 };
  SCORCH.mesh.count = 0; SCORCH.mesh.frustumCulled = false; SCORCH.mesh.receiveShadow = true; SCORCH.mesh.renderOrder = 1; SCORCH.mesh.userData = {}; group.add(SCORCH.mesh);
  STATE.objects = PROPS.length + BLD.length;
  // static rubble detail: chunks, bricks, beams, rebar — thousands of shapes by scale, rotation and colour
  const cap = Q.ultra ? 42000 : Q.hi ? 26000 : Q.level === 'media' ? 12000 : 3000, rd = [];
  const rock = new THREE.IcosahedronGeometry(0.5, 1); { const p = rock.attributes.position, hh = (x, y, z) => { const q = Math.sin(Math.round(x * 20) * 127.1 + Math.round(y * 20) * 311.7 + Math.round(z * 20) * 74.7) * 43758.5453; return q - Math.floor(q); }; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = 0.55 + 0.7 * hh(x, y, z); p.setXYZ(i, x * n, y * n * 0.75, z * n); } rock.computeVertexNormals(); }
  const slab = chunkGeo(3, 0.22, 0.6);
  const brick = new THREE.BoxGeometry(0.25, 0.08, 0.12), beam = new THREE.BoxGeometry(0.14, 0.14, 1), rebar = new THREE.CylinderGeometry(0.012, 0.012, 1, 4).rotateX(Math.PI / 2);
  for (const [geo, mat] of [[rock, new THREE.MeshStandardMaterial({ map: tex('concrete'), roughness: 0.95 })], [brick, new THREE.MeshStandardMaterial({ roughness: 0.9 })], [beam, new THREE.MeshStandardMaterial({ map: tex('concrete'), roughness: 0.9 })], [rebar, new THREE.MeshStandardMaterial({ color: 0x5a3a2a, roughness: 0.7, metalness: 0.4 })], [slab, new THREE.MeshStandardMaterial({ map: tex('concrete'), roughness: 0.95 })]]) {
    const m = new THREE.InstancedMesh(geo, mat, Math.round(cap / 5)); m.count = 0; m.frustumCulled = false; m.castShadow = Q.hi; m.receiveShadow = true; m.userData = {}; group.add(m); rd.push(m);
  }
  RUBD = { meshes: rd, n: [0, 0, 0, 0, 0] };
  { // flying chunks: thousands of broken pieces of every size, thrown out by blasts and shed by collapsing buildings, that land, bounce and stay
    const cap = Q.ultra ? 28000 : Q.hi ? 16000 : Q.level === 'media' ? 8000 : 3000, mat = new THREE.MeshStandardMaterial({ map: tex('concrete'), roughness: 0.96, flatShading: true });
    const mesh = new THREE.InstancedMesh(chunkGeo(1, 0.24, 0.62), mat, cap); mesh.count = 0; mesh.frustumCulled = false; mesh.castShadow = Q.hi; mesh.receiveShadow = true; mesh.userData = {};
    for (let i = 0; i < cap; i++) { mesh.setMatrixAt(i, ZERO_M); mesh.setColorAt(i, _c.set(0x999999)); } mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); group.add(mesh);
    CH = { mesh, cap, next: 0, P: new Float32Array(cap * 3), V: new Float32Array(cap * 3), W: new Float32Array(cap * 3), R: new Float32Array(cap * 4), S: new Float32Array(cap * 3), T: new Float32Array(cap), st: new Uint8Array(cap), act: [], budget: 0, k: Q.ultra ? 1.5 : Q.hi ? 1 : Q.level === 'media' ? 0.55 : 0.25 };
  }
}
let RUBD = null, CH = null; const HEAPS = [];
// a broken piece of masonry inside the unit box: sheared corners, chipped edges, rough faces. Stretched, turned and tinted it never looks the same twice.
function chunkGeo(seg, amp, cut) {
  const g = new THREE.BoxGeometry(1, 1, 1, seg, seg, seg).toNonIndexed(), p = g.attributes.position;
  const H = (x, y, z, k) => { const q = Math.sin(Math.round(x * 12) * 127.1 + Math.round(y * 12) * 311.7 + Math.round(z * 12) * 74.7 + k * 19.3) * 43758.5453; return q - Math.floor(q); };
  const cuts = [[0.5, 0.5, 0.5, 0.75 * cut], [-0.5, 0.5, -0.5, cut], [0.5, -0.5, -0.5, 0.6 * cut], [-0.5, -0.5, 0.5, 0.85 * cut], [-0.5, 0.5, 0.5, 0.4 * cut]];
  for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const x0 = x, y0 = y, z0 = z;
    for (const [cx, cy, cz, r] of cuts) { const d = Math.hypot(x0 - cx, y0 - cy, z0 - cz); if (d < r) { const t = (1 - d / r) * r * 0.75; x -= Math.sign(cx) * t; y -= Math.sign(cy) * t * 0.8; z -= Math.sign(cz) * t; } }
    const e = (Math.abs(x0) > 0.49 ? 1 : 0) + (Math.abs(y0) > 0.49 ? 1 : 0) + (Math.abs(z0) > 0.49 ? 1 : 0), k = e >= 2 ? 1 : e === 1 ? 0.55 : 0;
    x += (H(x0, y0, z0, 1) - 0.5) * amp * k - Math.sign(x0) * (e >= 2 ? H(x0, y0, z0, 4) * amp * 0.7 : 0); y += (H(x0, y0, z0, 2) - 0.5) * amp * k; z += (H(x0, y0, z0, 3) - 0.5) * amp * k - Math.sign(z0) * (e >= 2 ? H(x0, y0, z0, 5) * amp * 0.7 : 0);
    p.setXYZ(i, clamp(x, -0.5, 0.5), clamp(y, -0.5, 0.5), clamp(z, -0.5, 0.5)); }
  g.computeVertexNormals(); return g;
}
function scatterRubble(x, z, w, d, h, col) {
  if (!RUBD) return; const dens = Q.ultra ? 0.75 : Q.hi ? 1.1 : Q.level === 'media' ? 1.8 : 3, n = clamp(Math.round(w * d / dens), 8, Q.ultra ? 950 : Q.hi ? 620 : Q.level === 'media' ? 360 : 180), big = clamp(Math.min(w, d) / 9, 0.22, 1);
  for (let k = 0; k < n; k++) {
    const u = rnd(), t = u < 0.4 ? 0 : u < 0.6 ? 1 : u < 0.74 ? 2 : u < 0.84 ? 3 : 4, M = RUBD.meshes[t], i = RUBD.n[t]++ % M.instanceMatrix.count;
    const a = rr(0, 6.283), r = Math.pow(rnd(), 0.6) * 0.62, px = x + Math.cos(a) * r * w, pz = z + Math.sin(a) * r * d, surf = h * Math.sqrt(Math.max(0, 1 - (r / 0.5) ** 2)) * 0.8; /* r: 0.5 is the foot of the heap, beyond it pieces lie scattered on the street */
    let top = W.H(px, pz) + surf * rr(0.78, 1.02), s;
    if (t === 4) { _e.set(rr(-0.55, 0.55), rr(0, 6.283), rr(-0.55, 0.55)); s = _s.set(rr(1.3, 4.4) * big, rr(0.16, 0.34), rr(1.1, 3.2) * big); top += 0.15 + Math.abs(_e.x) * s.z * 0.3; } /* a piece of floor or wall, lying tilted on the heap */
    else if (t === 2) { _e.set(rr(-0.45, 0.45), rr(0, 6.283), 0); s = _s.set(rr(0.7, 1.6), rr(0.7, 1.6), rr(1.2, 4.5) * Math.max(0.4, big)); top += 0.2; }
    else if (t === 3) { _e.set(rr(-1.2, 0.2), rr(0, 6.283), 0); s = _s.set(1, 1, rr(0.8, 2.6)); top += 0.25; }
    else { _e.set(rr(0, 3), rr(0, 6), rr(0, 3)); s = t === 0 ? _s.set(rr(0.25, 1.7), rr(0.25, 1.1), rr(0.25, 1.7)).multiplyScalar(rnd() < 0.12 ? 1.8 : 1) : _s.setScalar(rr(0.8, 1.3)); top += 0.05; }
    _q.setFromEuler(_e); _m.compose(_v.set(px, top, pz), _q, s); M.setMatrixAt(i, _m);
    M.setColorAt(i, t === 1 ? _c.set(pick([0x9a4a32, 0xa85a3a, 0xb8a890, 0x8a3a2a])) : t === 4 && rnd() < 0.5 ? _c.copy(col).multiplyScalar(rr(0.75, 1.05)) : _c.copy(col).multiplyScalar(rr(0.6, 1.05)).lerp(_lc.setRGB(0.55, 0.53, 0.5), rr(0, 0.6)));
    M.count = Math.min(M.instanceMatrix.count, Math.max(M.count, i + 1)); M.instanceMatrix.needsUpdate = true; if (M.instanceColor) M.instanceColor.needsUpdate = true;
  }
}



/* =================== slow failure: what a blast leaves standing may still come down =================== */
const WEAK = [], WEAKP = [];
const storeyThr = (per) => (per <= 2 ? 0.5 : per <= 4 ? 0.45 : 0.4);
function weakest(b) { // the storey closest to giving way: its strength (damaged walls count less), the margin left, how many storeys it carries
  const C = b.cells, per = C.nx * C.nz, thr = storeyThr(per); let best = null;
  for (let j = 0; j < C.ny - 1; j++) { let a = 0; for (let c = 0; c < per; c++) { const id = j * per + c; if (C.alive[id]) a += Math.min(1, 0.3 + C.hp[id]); }
    let up = 0; for (let c = (j + 1) * per; c < C.alive.length; c++) up += C.alive[c]; if (!up) continue; const m = a / per - thr; if (!best || m < best.m) best = { j, m, up: up / per }; }
  return best;
}
function noteWeak(b) {
  if (!b.cells || b.st !== 'voxel' || b.blk) return; const w = weakest(b); if (!w) return; const o = b.weak;
  if (o) { if (w.m > o.m0 - 0.03) return; } /* already cracked: only fresh damage that weakens it further reopens the question */
  else { let dmg = 0; for (let c = 0; c < b.cells.alive.length; c++) if (b.cells.alive[c] && b.cells.hp[c] < 1) dmg++; if (!dmg && w.m > 0.25) return; }
  // whether it will still come down, and when: the closer the weakest storey is to its limit, the likelier and the sooner
  const fire = (b.fires || 0) > 0, pf = clamp(0.8 - w.m * 3.5 + (fire ? 0.15 : 0) + w.up * 0.008, 0.04, 0.88), fail = rnd() < pf;
  if (o) { const T2 = o.t + rr(4, 14) + Math.max(0, w.m) * rr(40, 120) + (fire ? rr(20, 60) : 0); o.m0 = w.m; /* hit again: it may now be doomed, or doomed sooner */
    if (fail) { o.T = o.fail ? Math.min(o.T, T2) : T2; o.fail = true; } else if (!o.fail) o.life = Math.max(o.life, o.t + rr(45, 150)); return; }
  b.weak = { t: 0, tick: rr(0.8, 1.6), fail, T: fail ? rr(4, 14) + w.m * rr(40, 120) + (fire ? rr(20, 60) : 0) : 0, life: rr(45, 150), m0: w.m }; WEAK.push(b);
}
function updateWeak(dt) {
  for (let n = WEAKP.length - 1; n >= 0; n--) { const p = WEAKP[n]; if (p.st >= 2) { WEAKP.splice(n, 1); continue; } p.weakT -= dt;
    if (p.weakT < 3 && rnd() < dt * 2) { const c = propCenter(p, _v); SMK.spawn({ x: c.x + rr(-1, 1) * p.sx, y: c.y + rr(-0.3, 0.6) * p.sy * p.t.size[1], z: c.z + rr(-1, 1) * p.sz, vx: rr(-0.5, 0.5), vy: rr(-1.5, 0), vz: rr(-0.5, 0.5), life: rr(4, 9), s0: 0.8, s1: rr(3, 5), c0: [0.66, 0.61, 0.53, 0.5], c1: [0.7, 0.66, 0.59, 0], tile: ri(0, 1), drag: 0.6, wind: 1 }); if (FX.creak && rnd() < 0.08) FX.creak(c.clone()); } /* creaking and trickles of dust before it goes */
    if (p.weakT <= 0) { WEAKP.splice(n, 1); if (p.t.beh === 'topple') topple(p, p.weakFrom, 0.5); else propToDebris(p, p.weakFrom, 0.5); STATE.destroyed++; } }
  for (let n = WEAK.length - 1; n >= 0; n--) {
    const b = WEAK[n], w = b.weak; if (!w || !b.cells || b.st !== 'voxel' || b.blk) { WEAK.splice(n, 1); if (b.weak) b.weak = null; continue; }
    w.t += dt; if ((w.tick -= dt) > 0) continue; w.tick = rr(0.7, 1.5);
    const C = b.cells, per = C.nx * C.nz, W0 = weakest(b); if (!W0) { WEAK.splice(n, 1); b.weak = null; continue; }
    const crit = W0.m < 0.12, tk = 1.1; let k;
    if (w.fail) k = (Math.max(0, W0.m) * 1.6 + 0.12) * tk / Math.max(1.5, w.T - w.t) * rr(0.7, 1.3); /* it is going: the storey loses strength steadily until it gives way */
    else { k = 0; if (w.t > w.life) { WEAK.splice(n, 1); b.weak = null; continue; } } /* it will stand: only loose pieces and dust still come away from its wounds */
    // the damaged walls of the weakest storey, and the cells around every hole, crack a little further under their load
    let lost = 0; const near = camera.position.distanceTo(_cv.set(b.x, b.y + b.h * 0.5, b.z)) < 2400;
    if (w.fail) for (let c = 0; c < per; c++) { const id = W0.j * per + c; if (C.alive[id] && C.hp[id] >= 1 && rnd() < 0.35) C.hp[id] = 0.99; } /* the cracks spread across the storey */
    for (let j = Math.max(0, W0.j - 1); j <= Math.min(C.ny - 1, W0.j + 1); j++) for (let c = 0; c < per; c++) { const id = j * per + c; if (!C.alive[id] || C.hp[id] >= 1) continue;
      C.hp[id] -= k * rr(0.6, 1.4) * (j === W0.j ? 1 : 0.35); const i = c % C.nx, kk = Math.floor(c / C.nx);
      if (C.hp[id] <= 0) { removeCell(b, id, 'fallDeb', cellCenter(b, i, j, kk, _cc)); lost++; continue; }
      if (near && rnd() < 0.18) { cellCenter(b, i, j, kk, _cc); const ex = i === 0 ? -1 : i === C.nx - 1 ? 1 : 0, ez = kk === 0 ? -1 : kk === C.nz - 1 ? 1 : 0; if (ex || ez) { const px = _cc.x + ex * C.cw * 0.5, pz = _cc.z + ez * C.cd * 0.5, py = _cc.y + rr(-0.4, 0.4) * C.ch;
          chunkSize(0.6, _csz, 0); spawnChunk(px, py, pz, ex * rr(0.3, 1.2), rr(-0.5, 0.5), ez * rr(0.3, 1.2), _csz.x, _csz.y, _csz.z, chunkCol(b.col)); /* bits of facade drop off */
          if (rnd() < 0.5) SMK.spawn({ x: px, y: py, z: pz, vx: ex * rr(0.3, 1), vy: rr(-1.2, 0), vz: ez * rr(0.3, 1), life: rr(5, 12), s0: 0.6, s1: rr(2.5, 4.5), c0: [0.66, 0.61, 0.53, 0.55], c1: [0.7, 0.66, 0.59, 0], tile: ri(0, 1), drag: 0.6, wind: 1 }); } } }
    if (crit && FX.creak && rnd() < 0.3) FX.creak(new V3(b.x, b.y + C.ch * (W0.j + 0.5), b.z)); /* the groan of a storey about to go */
    if (lost) { const from = _cv.set(b.x, b.y + C.ch * W0.j, b.z).clone(); const fell = supportCheck(b, from); b.fallLeft = (b.fallLeft || 0) + fell; integrity(b, from); updateRubble(b); }
  }
}

/* =================== chunks: the small and middle-sized debris of every collapse =================== */
const _cq = new THREE.Quaternion(), _cq2 = new THREE.Quaternion(), _ce = new THREE.Euler(), _cp = new V3(), _csz = new V3();
// one piece: position, velocity, size (metres) and colour
export function spawnChunk(x, y, z, vx, vy, vz, sx, sy, sz, col) {
  if (!CH) return; const i = CH.next; CH.next = (CH.next + 1) % CH.cap; const i3 = i * 3, i4 = i * 4;
  CH.P[i3] = x; CH.P[i3 + 1] = y; CH.P[i3 + 2] = z; CH.V[i3] = vx; CH.V[i3 + 1] = vy; CH.V[i3 + 2] = vz;
  const spin = clamp(2.2 / (0.25 + Math.max(sx, sy, sz)), 0.6, 12); CH.W[i3] = rr(-spin, spin); CH.W[i3 + 1] = rr(-spin, spin); CH.W[i3 + 2] = rr(-spin, spin);
  _cq.setFromEuler(_ce.set(rr(0, 6.28), rr(0, 6.28), rr(0, 6.28))); CH.R[i4] = _cq.x; CH.R[i4 + 1] = _cq.y; CH.R[i4 + 2] = _cq.z; CH.R[i4 + 3] = _cq.w;
  CH.S[i3] = sx; CH.S[i3 + 1] = sy; CH.S[i3 + 2] = sz; CH.T[i] = 0;
  if (CH.st[i] !== 1) CH.act.push(i); CH.st[i] = 1; if (i + 1 > CH.mesh.count) CH.mesh.count = i + 1;
  CH.mesh.setColorAt(i, col); dirtyC(CH.mesh, i);
}
// a size drawn from a long-tailed spread: a few slabs, more blocks, a great many fragments. `big` scales the largest pieces to the thing that broke
function chunkSize(big, out, slabby = 0.1) {
  const u = rnd();
  if (u < slabby) { const B = Math.min(big, 2.4), L = rr(0.4, 1) * B; return out.set(L * rr(0.6, 1.1), Math.max(0.1, B * rr(0.07, 0.15)), L * rr(0.5, 0.95)); } /* a piece of slab or wall, never more than a couple of metres */
  if (u < slabby + 0.24) { const L = rr(0.3, 0.95) * Math.min(1.2, big * 0.45); return out.set(L * rr(0.7, 1.3), L * rr(0.5, 1), L * rr(0.7, 1.3)); } /* a block */
  const L = 0.05 + Math.pow(rnd(), 1.8) * 0.3; return out.set(L * rr(0.6, 1.4), L * rr(0.5, 1.1), L * rr(0.6, 1.4)); /* fragments */
}
const _cc2 = new THREE.Color(), _ccg = new THREE.Color(0.56, 0.55, 0.52), _ccr = new THREE.Color(0.55, 0.3, 0.22);
function chunkCol(col) { return _cc2.copy(col).multiplyScalar(rr(0.62, 1.04)).lerp(rnd() < 0.08 ? _ccr : _ccg, rr(0.1, 0.65)); } /* painted faces, broken concrete, the odd brick */
// a volume of masonry breaking up: n pieces spread through the box, thrown with velocity v plus a scatter
function shatter(cx, cy, cz, hx, hy, hz, vx, vy, vz, scat, col, n, big, slabby) {
  if (!CH) return; n = Math.round(n * CH.k); if (n < 1) return;
  for (let q = 0; q < n; q++) { chunkSize(big, _csz, slabby);
    spawnChunk(cx + rr(-hx, hx), cy + rr(-hy, hy), cz + rr(-hz, hz), vx + rr(-scat, scat), vy + rr(-scat * 0.4, scat), vz + rr(-scat, scat), _csz.x, _csz.y, _csz.z, chunkCol(col)); }
}
// height of the rubble heaps at a point: a piece lands on the heap, not under it
function heapAt(x, z) { let h = 0; for (const b of HEAPS) { const rx = (x - b.x) / (b.w * 0.6), rz = (z - b.z) / (b.d * 0.6), r2 = rx * rx + rz * rz; if (r2 < 1) { const hh = (b.hh || 0) * Math.sqrt(1 - r2); if (hh > h) h = hh; } } return h; }
function updateChunks(dt) {
  if (CH) { CH.budget = Math.round(140 * CH.k); CH.tick = (CH.tick || 0) + 1; }
  if (!CH || !CH.act.length) return; const A = CH.act, P = CH.P, V = CH.V, Wv = CH.W, R = CH.R, S = CH.S, M = CH.mesh; let lo = 1e9, hi = -1;
  const drag = Math.exp(-0.06 * dt);
  for (let n = A.length - 1; n >= 0; n--) {
    const i = A[n], i3 = i * 3, i4 = i * 4; if (CH.st[i] !== 1) { A[n] = A[A.length - 1]; A.pop(); continue; }
    CH.T[i] += dt; V[i3 + 1] -= 9.81 * dt; V[i3] *= drag; V[i3 + 2] *= drag;
    let x = P[i3] + V[i3] * dt, y = P[i3 + 1] + V[i3 + 1] * dt, z = P[i3 + 2] + V[i3 + 2] * dt;
    const hs = S[i3 + 1] * 0.42; let g = W.H(x, z); const wet = W.hasWater && g < 0;
    if (wet) { if (y < -0.3) { CH.st[i] = 0; M.setMatrixAt(i, ZERO_M); lo = Math.min(lo, i); hi = Math.max(hi, i); A[n] = A[A.length - 1]; A.pop(); if (rnd() < 0.15) SMK.spawn({ x, y: 0.2, z, vx: 0, vy: rr(1, 3), vz: 0, life: rr(0.6, 1.2), s0: 0.3, s1: 1.5, c0: [0.9, 0.93, 0.96, 0.6], c1: [0.9, 0.93, 0.96, 0], tile: 0, grav: 6 }); continue; } }
    else if (y < g + 12 && HEAPS.length) g += heapAt(x, z);
    if (((n + CH.tick) & 3) === 0 && S[i3] > 0.45 && y - hs > g + 0.3) { const sp2 = V[i3] * V[i3] + V[i3 + 1] * V[i3 + 1] + V[i3 + 2] * V[i3 + 2]; // a lump of masonry in flight is a projectile: what it meets is broken, or loses leaves
      if (sp2 > 64) { const hb = W.grid.hit(x, y, z, testHit); if (hb && hb.k === 'p') { const Pp = hb.ref; if (Pp.st < 2 && !Pp.t.fixed) { const en = S[i3] * S[i3 + 1] * S[i3 + 2] * sp2 * 0.6;
        if (Pp.t.veg || Pp.t.flora) { if (en > 25 && rnd() < 0.35) stripCrown(Pp, 1, null); } else { Pp.hp -= en; if (Pp.hp <= 0) hitProp(Pp, _v.set(x - V[i3], y, z - V[i3 + 2]), 1, 0, 0.3, 0); } V[i3] *= 0.45; V[i3 + 2] *= 0.45; } } } }
    _cq.set(R[i4], R[i4 + 1], R[i4 + 2], R[i4 + 3]);
    if (!wet && y - hs <= g) { // touching down: a dull bounce, friction, then rest
      y = g + hs; const vy = V[i3 + 1];
      if (vy < -2.2 && CH.T[i] < 9) { V[i3 + 1] = -vy * rr(0.12, 0.3); V[i3] *= 0.55; V[i3 + 2] *= 0.55; Wv[i3] *= 0.5; Wv[i3 + 1] *= 0.5; Wv[i3 + 2] *= 0.5;
        if (S[i3] > 0.5 && rnd() < 0.5) SMK.spawn({ x, y: g + 0.3, z, vx: rr(-1.5, 1.5), vy: rr(0.3, 1.2), vz: rr(-1.5, 1.5), life: rr(5, 12), s0: S[i3], s1: S[i3] * rr(3, 5), c0: [0.62, 0.57, 0.49, 0.45], c1: [0.68, 0.63, 0.55, 0], tile: ri(0, 1), drag: 0.8, wind: 0.8 }); }
      else { // settles: turned to lie on a broad face, and stays
        const ny = 2 * (_cq.x * _cq.y + _cq.w * _cq.z), up = Math.abs(ny); CH.st[i] = 2; V[i3] = V[i3 + 1] = V[i3 + 2] = 0;
        if (S[i3 + 1] < Math.min(S[i3], S[i3 + 2]) * 0.6) { _cq.setFromEuler(_ce.set(rr(-0.25, 0.25), rr(0, 6.28), rr(-0.25, 0.25))); } else if (up < 0.5) _cq.multiply(_cq2.setFromEuler(_ce.set(rr(-0.4, 0.4), 0, rr(-0.4, 0.4))));
        y = g + hs * 0.8; A[n] = A[A.length - 1]; A.pop(); }
    } else { _cq.multiply(_cq2.setFromEuler(_ce.set(Wv[i3] * dt, Wv[i3 + 1] * dt, Wv[i3 + 2] * dt))); }
    P[i3] = x; P[i3 + 1] = y; P[i3 + 2] = z; R[i4] = _cq.x; R[i4 + 1] = _cq.y; R[i4 + 2] = _cq.z; R[i4 + 3] = _cq.w;
    _m.compose(_cp.set(x, y, z), _cq, _s.set(S[i3], S[i3 + 1], S[i3 + 2])); M.setMatrixAt(i, _m); if (i < lo) lo = i; if (i > hi) hi = i;
  }
  if (hi >= 0) { const a = M.instanceMatrix; a.clearUpdateRanges(); a.addUpdateRange(lo * 16, (hi - lo + 1) * 16); a.needsUpdate = true; }
}
export function chunkMesh() { return CH ? CH.mesh : null; }
export function chunkStats() { return CH ? { live: CH.act.length, used: CH.mesh.count, cap: CH.cap } : null; }

/* =================== debris rigid bodies =================== */
const _R = new THREE.Matrix3(), _r = new V3(), _vc = new V3(), _t = new V3(), _ii = new V3(), _wn = new V3();
function invIWorld(b, vec, out) { // out = R * diag(invI) * R^T * vec
  _R.setFromMatrix4(_m.makeRotationFromQuaternion(b.q)); const e = _R.elements;
  const lx = e[0] * vec.x + e[1] * vec.y + e[2] * vec.z, ly = e[3] * vec.x + e[4] * vec.y + e[5] * vec.z, lz = e[6] * vec.x + e[7] * vec.y + e[8] * vec.z;
  const ax = lx * b.iI.x, ay = ly * b.iI.y, az = lz * b.iI.z;
  return out.set(e[0] * ax + e[3] * ay + e[6] * az, e[1] * ax + e[4] * ay + e[7] * az, e[2] * ax + e[5] * ay + e[8] * az);
}
export function spawnDebris(pos, half, vel, ang, color, opts = {}) {
  if (!DEB) return null;
  let i;
  if (DEB.free.length) i = DEB.free.pop();
  else { const old = DEB.all.find((d) => !d.active) || DEB.all[0]; if (!old) return null; DEB.all.splice(DEB.all.indexOf(old), 1); const bi = DEB.bodies.indexOf(old); if (bi >= 0) DEB.bodies.splice(bi, 1); i = old.i; }
  if (i + 1 > DEB.mesh.count) DEB.mesh.count = i + 1; /* only the pieces that have ever flown are drawn */
  const m = 8 * half.x * half.y * half.z * 2 + 0.05;
  const b = { trail: opts.trail ? 1 : 0, tt: 0, i, p: pos.clone(), v: vel.clone(), q: opts.q ? opts.q.clone() : new THREE.Quaternion().setFromEuler(_e.set(rr(0, 3), rr(0, 3), rr(0, 3))), w: ang.clone(), h: half.clone(), iM: 1 / m, iI: new V3(3 / (m * (half.y ** 2 + half.z ** 2)), 3 / (m * (half.x ** 2 + half.z ** 2)), 3 / (m * (half.x ** 2 + half.y ** 2))), active: true, rest: 0, life: 0, hit: 0 };
  DEB.mesh.setColorAt(i, _c.copy(color).multiplyScalar(rr(0.74, 1.06)).lerp(_lc.setRGB(0.58, 0.56, 0.53), rr(0, 0.3))); dirtyC(DEB.mesh, i); /* no two pieces the same shade: dust and broken faces */
  DEB.all.push(b);
  if (opts.fire) b.trail = 2;
  if (DEB.bodies.length < Q.debris) DEB.bodies.push(b); else { b.active = false; settle(b); }
  writeDeb(b); return b;
}
function spawnPart(kind, pos, half, vel, ang, color, opts = {}) {
  if (!VP || !DEB) return null; const P = VP[kind], i = P.next++ % P.cap, old = P.slot[i];
  if (old) { const bi = DEB.bodies.indexOf(old); if (bi >= 0) DEB.bodies.splice(bi, 1); }
  const m = 8 * half.x * half.y * half.z * (opts.dens || 1.2) + 0.05;
  const b = { pool: P, trail: opts.fire ? 2 : 0, tt: 0, i, p: pos.clone(), v: vel.clone(), q: opts.q ? opts.q.clone() : new THREE.Quaternion().setFromEuler(_e.set(rr(0, 3), rr(0, 3), rr(0, 3))), w: ang.clone(), h: half.clone(), iM: 1 / m, iI: new V3(3 / (m * (half.y ** 2 + half.z ** 2)), 3 / (m * (half.x ** 2 + half.z ** 2)), 3 / (m * (half.x ** 2 + half.y ** 2))), active: true, rest: 0, life: 0, hit: 0 };
  P.slot[i] = b; P.mesh.setColorAt(i, _c.copy(color)); dirtyC(P.mesh, i);
  if (DEB.bodies.length < Q.debris + 120) DEB.bodies.push(b); else { b.active = false; settle(b); }
  writeDeb(b); return b;
}
// a vehicle coming apart: panels, doors, wheels, engine, seats, glass and the burnt chassis, thrown away from the blast
export function breakVehicle(o) {
  if (!VP) return; const [w, h, l] = o.size, cy = Math.cos(o.yaw), sy = Math.sin(o.yaw), from = o.from || new V3(o.p.x, o.p.y - 1, o.p.z), pw = clamp(o.power ?? 1, 0.3, 3), full = !!o.full;
  const body = (o.color ? o.color.clone() : new THREE.Color(0x8a8a8a)), burnt = new THREE.Color(0.07, 0.065, 0.06), dark = new THREE.Color(0.18, 0.18, 0.19), glass = new THREE.Color(0.55, 0.62, 0.66);
  const at = (x, y, z) => new V3(o.p.x + x * cy + z * sy, o.p.y + y, o.p.z - x * sy + z * cy);
  const throwP = (kind, lx, ly, lz, hx, hy, hz, col, k = 1, op = {}) => {
    const p = at(lx, ly, lz), d = p.clone().sub(from); d.y = Math.max(d.y, 0.3); d.normalize();
    const sp = pw * rr(5, 13) * k, v = d.multiplyScalar(sp); v.y += rr(2, 8) * pw * k;
    const qv = new THREE.Quaternion().setFromAxisAngle(UP, o.yaw);
    return spawnPart(kind, p, new V3(hx, hy, hz), v, new V3(rr(-9, 9), rr(-9, 9), rr(-9, 9)).multiplyScalar(k), col, Object.assign({ q: qv }, op));
  };
  const paint = () => body.clone().multiplyScalar(rr(0.35, 0.8)).lerp(burnt, rnd() < 0.4 ? rr(0.3, 0.9) : 0);
  const tank = o.kind === 'tank' || o.kind === 'apc', big = o.kind === 'bus' || o.kind === 'truck';
  const parts = [];
  if (tank) {
    parts.push(['box', 0, h * 0.82, -l * 0.05, w * 0.33, h * 0.17, l * 0.2, paint(), 0.55, { fire: true, dens: 3 }]);  // turret
    parts.push(['box', 0, h * 0.85, l * 0.35, 0.07, 0.07, l * 0.25, dark, 0.8]);                                         // gun barrel
    for (const s of [-1, 1]) { for (const z of [-0.25, 0.25]) parts.push(['box', s * w * 0.42, h * 0.25, z * l, w * 0.08, h * 0.2, l * 0.2, dark, 0.6]); for (const z of [-0.3, 0, 0.3]) parts.push(['wheel', s * w * 0.4, 0.4, z * l, 0.12, 0.35, 0.35, dark, 0.9]); }
    for (let k = 0; k < 4; k++) parts.push(['box', rr(-0.3, 0.3) * w, h * 0.6, rr(-0.4, 0.4) * l, rr(0.2, 0.45), 0.03, rr(0.2, 0.5), paint(), 1.2]);
  } else {
    const r = big ? 0.5 : 0.33, wz = big ? [l * 0.35, -l * 0.15, -l * 0.35] : [l * 0.32, -l * 0.32];
    for (const s of [-1, 1]) for (const z of wz) parts.push(['wheel', s * (w / 2 - 0.12), r, z, 0.12, r, r, dark, 1.1]);
    parts.push(['box', 0, h * 0.55, l * 0.32, w * 0.45, 0.03, l * 0.13, paint(), 1.3]);                 // bonnet
    parts.push(['box', 0, h * 0.97, -l * 0.05, w * 0.42, 0.03, l * (big ? 0.42 : 0.2), paint(), 1.1]); // roof
    parts.push(['box', 0, h * 0.55, -l * 0.42, w * 0.45, 0.03, l * 0.08, paint(), 1.2]);                // boot lid / tailgate
    for (const s of [-1, 1]) for (const z of big ? [l * 0.3, 0, -l * 0.3] : [l * 0.13, -l * 0.12]) parts.push(['box', s * w / 2, h * 0.45, z, 0.03, h * 0.24, l * (big ? 0.14 : 0.12), paint(), 1.3]); // doors / side panels
    for (const z of [l / 2, -l / 2]) parts.push(['box', 0, 0.35, z, w * 0.48, 0.09, 0.06, dark, 1.2]);   // bumpers
    parts.push(['box', 0, 0.55, l * (o.kind === 'bus' ? -0.35 : 0.3), 0.32, 0.28, 0.35, dark, 0.6, { fire: true, dens: 4 }]); // engine block
    for (let k = 0; k < (big ? 4 : 2); k++) parts.push(['box', (k % 2 ? 0.4 : -0.4) * w * 0.5, 0.65, -l * 0.05 + (k >> 1) * 1.2, 0.24, 0.3, 0.24, dark, 0.9]); // seats
    for (let k = 0; k < 6; k++) parts.push(['box', rr(-0.4, 0.4) * w, h * 0.8, rr(-0.3, 0.3) * l, rr(0.05, 0.14), 0.005, rr(0.05, 0.16), glass, 1.6]); // glass
  }
  let list = parts;
  if (!full) { // partial: a few panels and the glass come off, the shell stays
    const light = parts.filter((q) => q[0] === 'box' && q[7] !== dark && q[7] !== glass && Math.min(q[4], q[5], q[6]) < 0.06); list = light.sort(() => rnd() - 0.5).slice(0, ri(2, 4)).concat(parts.filter((q) => q[7] === glass));
  }
  if (o.shed && !full) list = parts.slice(tank ? 2 : 0).filter((q) => q[7] !== glass).sort(() => rnd() - 0.5).slice(0, o.shed).map((q) => { q = q.slice(); if (q[0] === 'box') { q[4] = Math.min(q[4], 0.75); q[5] = Math.min(q[5], 0.4); q[6] = Math.min(q[6], 0.95); } q[7] = q[0] === 'wheel' ? dark.clone().multiplyScalar(0.25) : rnd() < 0.7 ? burnt.clone().multiplyScalar(rr(0.3, 0.9)) : q[7].clone().multiplyScalar(0.35); return q; }); // scoppio secondario: ruote, portelli, sportelli, parafanghi, blocco motore
  for (const q of list) throwP(...q);
  if (full) { // what is left of the chassis: heavy, burnt, barely moves
    const p = at(0, 0.4, 0); spawnPart('box', p, new V3(w * 0.47, tank ? h * 0.3 : 0.22, l * 0.47), p.clone().sub(from).setY(0).normalize().multiplyScalar(rr(0.5, 2) * pw).add(new V3(0, rr(1, 3) * pw, 0)), new V3(rr(-0.6, 0.6), rr(-0.4, 0.4), rr(-0.6, 0.6)), burnt, { q: new THREE.Quaternion().setFromAxisAngle(UP, o.yaw), fire: true, dens: 4 });
  }
}
function settle(b) { const g = W.H(b.p.x, b.p.z); b.p.y = Math.max(b.p.y, g + b.h.y * 0.6); if (b.p.y > g + b.h.y * 0.6 + 0.1) b.p.y = g + b.h.y * 0.6; writeDeb(b); }
function writeDeb(b) { const mesh = b.pool ? b.pool.mesh : DEB.mesh; _m.compose(b.p, b.q, _s.copy(b.h).multiplyScalar(2)); mesh.setMatrixAt(b.i, _m); dirty(mesh, b.i); }
const corners = [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]];
function stepBody(b, dt) {
  b.life += dt;
  if (b.trail && b.life < 2.6) { b.tt -= dt; const sp2 = b.v.lengthSq(); if (b.tt <= 0 && sp2 > 30) { b.tt = 0.045; if (SMK.free() > 900) SMK.spawn({ x: b.p.x, y: b.p.y, z: b.p.z, vy: 0.4, life: rr(1.6, 3.2), s0: 0.5 + b.h.x, s1: 2.5 + b.h.x * 5, c0: [0.08, 0.075, 0.07, 0.75], c1: [0.32, 0.3, 0.28, 0], tile: ri(0, 1), drag: 1.2, wind: 0.6 }); if (b.trail > 1 && ADD.free() > 300) ADD.spawn({ x: b.p.x, y: b.p.y, z: b.p.z, life: 0.25, s0: 0.9 + b.h.x * 2, s1: 0.3, c0: [6, 2.6, 0.7, 1], c1: [2, 0.4, 0.05, 0], tile: 2 }); } }
  b.v.y -= 9.81 * dt;
  const g0 = W.H(b.p.x, b.p.z); const inWater = W.hasWater && g0 < 0 && b.p.y < 0;
  if (inWater && !b.wet) { b.wet = true; if (FX.splash) FX.splash(b.p, b.h.x * b.h.y * b.h.z * 8, b.v.length()); }
  if (inWater) { const k = Math.exp(-dt * 2.5); b.v.multiplyScalar(k); b.w.multiplyScalar(k); b.v.y += 6 * dt; }
  b.p.addScaledVector(b.v, dt);
  const wl = b.w.length(); if (wl > 1e-6) { _q.setFromAxisAngle(_t.copy(b.w).divideScalar(wl), wl * dt); b.q.premultiply(_q).normalize(); }
  _R.setFromMatrix4(_m.makeRotationFromQuaternion(b.q));
  let maxPen = 0, contacts = 0;
  for (const c of corners) {
    _r.set(c[0] * b.h.x, c[1] * b.h.y, c[2] * b.h.z).applyMatrix3(_R);
    const cx = b.p.x + _r.x, cy = b.p.y + _r.y, cz = b.p.z + _r.z, gy = W.H(cx, cz);
    const pen = gy - cy; if (pen <= 0) continue;
    contacts++; if (pen > maxPen) maxPen = pen;
    _vc.copy(b.w).cross(_r).add(b.v);
    if (_vc.y < 0) {
      _t.copy(_r).cross(UP); invIWorld(b, _t, _ii); _wn.copy(_ii).cross(_r);
      const k = b.iM + _wn.dot(UP); const j = -(1.25) * _vc.y / k / 2;
      b.v.y += j * b.iM; _t.copy(_r).cross(_v.set(0, j, 0)); invIWorld(b, _t, _ii); b.w.add(_ii);
      // friction
      _v2.set(_vc.x, 0, _vc.z); const vt = _v2.length();
      if (vt > 1e-4) { const jt = Math.min(vt / (k * 2), 0.6 * j); _v2.multiplyScalar(-jt / vt); b.v.addScaledVector(_v2, b.iM); _t.copy(_r).cross(_v2); invIWorld(b, _t, _ii); b.w.add(_ii); }
    }
  }
  if (maxPen > 0) {
    b.p.y += maxPen * 0.85; b.w.multiplyScalar(0.985); b.v.x *= 0.995; b.v.z *= 0.995;
    if (b.hit < 1 && Math.abs(b.v.y) + b.v.length() > 6 && b.h.x + b.h.y + b.h.z > 1.5) { b.hit++; dustPuff(b.p, b.h.x + b.h.z); }
  }
  const sp = b.v.lengthSq() + b.w.lengthSq() * 0.3;
  if (contacts && sp < 0.25) b.rest += dt; else b.rest = 0;
  if (b.rest > 0.5 || b.life > 14 || b.p.y < -60) { b.active = false; if (b.p.y < -60) { b.p.y = -200; } }
  writeDeb(b);
}
function dustPuff(p, s) { for (let k = 0; k < 3; k++) SMK.spawn({ x: p.x + rr(-1, 1) * s, y: p.y, z: p.z + rr(-1, 1) * s, vx: rr(-2, 2), vy: rr(0.5, 2), vz: rr(-2, 2), life: rr(5, 10), s0: s * 1.5, s1: s * rr(4, 6), c0: [0.62, 0.56, 0.47, 0.4], c1: [0.66, 0.6, 0.52, 0], tile: ri(0, 1), drag: 0.6, wind: 1 }); }

/* =================== rubble, scorch =================== */
function addRubble(x, z, w, d, h, col) {
  if (!RUB || RUB.n >= 1600) return;
  const y = W.H(x, z) - 0.2; _e.set(0, rr(0, 6.28), 0); _q.setFromEuler(_e);
  _m.compose(_v.set(x, y, z), _q, _s.set(w / 2, h / 0.55, d / 2)); RUB.mesh.setMatrixAt(RUB.n, _m);
  RUB.mesh.setColorAt(RUB.n, _c.copy(col).lerp(_lc.setRGB(0.62, 0.6, 0.56), 0.4)); RUB.n++; RUB.mesh.count = RUB.n;
  RUB.mesh.instanceMatrix.needsUpdate = true; RUB.mesh.instanceColor.needsUpdate = true;
  scatterRubble(x, z, w, d, h, col);
}
export function scorch(p, r) {
  if (!SCORCH || (W.onDeck && W.onDeck(p.x, p.z))) return; /* no mark left hanging in the air where a span may fall */ const i = SCORCH.n % 700; SCORCH.n++;
  _e.set(0, rr(0, 6.28), 0); _q.setFromEuler(_e); _m.compose(_v.set(p.x, W.H(p.x, p.z) + 0.12, p.z), _q, _s.set(r * 2, 1, r * 2));
  SCORCH.mesh.setMatrixAt(i, _m); SCORCH.mesh.count = Math.min(700, SCORCH.n); SCORCH.mesh.instanceMatrix.needsUpdate = true;
}

/* =================== buildings: voxel fracture with structural support =================== */
function cellsPool(kind) {
  if (CELLS[kind]) return CELLS[kind];
  const cap = kind === 'city' ? Q.cells : Math.round(Q.cells / 2);
  const geo = baseBoxGeo(cap);
  for (const nm of ['aExt', 'aDmg']) { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(nm, a); }
  const mesh = new THREE.InstancedMesh(geo, cMat(kind), cap);
  mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.userData = { aBase: geo.attributes.aBase, aStyle: geo.attributes.aStyle, aExt: geo.attributes.aExt, aDmg: geo.attributes.aDmg };
  const free = []; for (let i = cap - 1; i >= 0; i--) { mesh.setMatrixAt(i, ZERO_M); free.push(i); }
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.setColorAt(0, _c.set(0xffffff));
  W.group.add(mesh); CELLS[kind] = { mesh, free }; return CELLS[kind];
}
/* ---------------- building detail: cornices, plinths, balconies, fins, shop fronts, roof plant ----------------
   Thousands of small boxes in instanced meshes, one per 700 m square so whatever is off screen is not drawn. Each building knows its
   range: the facade pieces go when it is first broken, the roof pieces when its top goes. Placement uses a hash of the position,
   never the game's random stream, so every player and every quality level builds exactly the same map. */
const BDET = { meshes: [], mat: null };
export function buildDetails(group, fx = 0, fz = 0) {
  for (const m of BDET.meshes) { m.geometry.dispose(); } BDET.meshes = [];
  const cap = Q.ultra ? 170000 : Q.hi ? 110000 : Q.level === 'media' ? 56000 : 0; if (!cap) return;
  const hsh = (a, b, c = 0) => { const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return s - Math.floor(s); };
  const cells = new Map(); let total = 0; const col = new THREE.Color();
  const plan = (b, lite) => { // list of [x, y, z, w, h, d, colour factor or hex, roof?]; lite = far from the action: just the silhouette pieces
    const L = [], h1 = hsh(b.x, b.z), h2 = hsh(b.z, b.x, 3), top = b.y + b.h, mud = b.kind === 'mud', tall = b.h > 38, wall = (f) => -f;
    const F = (x, y, z, w, h, d, c) => L.push([x, y, z, w, h, d, c, 0]), R = (x, y, z, w, h, d, c) => L.push([x, y, z, w, h, d, c, 1]);
    if (b.w < 5 || b.d < 5 || b.h < 4) return L;
    // base plinth and a cornice under the roof line
    if (!mud) { F(b.x, b.y + 1.0, b.z, b.w + 0.3, 0.9, b.d + 0.3, wall(0.62)); if (h1 > 0.25) { R(b.x, top - 0.25, b.z, b.w + 0.7, 0.35, b.d + 0.7, wall(1.08)); if (tall) R(b.x, top - 4.2, b.z, b.w + 0.35, 0.25, b.d + 0.35, wall(0.8)); } }
    else if (h1 > 0.5) R(b.x, top + 0.2, b.z, b.w + 0.3, 0.5, b.d + 0.3, wall(0.9));
    if (lite) { L.length = 0; if (h1 > 0.25) R(b.x, top - 0.25, b.z, b.w + 0.7, 0.35, b.d + 0.7, wall(1.08)); if (b.w > 9 && b.d > 9) R(b.x + (h1 - 0.5) * (b.w - 8), top + 1.5, b.z + (h2 - 0.5) * (b.d - 8), 4.2, 3.0, 4.6, wall(0.9)); else if (h2 > 0.5) R(b.x + (h1 - 0.5) * 2, top + 0.8, b.z + (h2 - 0.5) * 2, 1.6, 1.5, 1.6, 0x8a8c8a); return L; }
    // the four faces: axis 0 = faces looking along x, axis 1 = along z
    for (let f = 0; f < 4; f++) { const ax = f < 2 ? 0 : 1, sg = f % 2 ? 1 : -1, len = ax ? b.w : b.d, half = (ax ? b.d : b.w) / 2, hf = hsh(b.x + f * 13.1, b.z - f * 7.7), c0 = (ax ? b.x : b.z) - len / 2, c1 = c0 + len;
      const P = (u, y, out, wu, h, dp, c) => (ax ? F(u, y, b.z + sg * (half + out), wu, h, dp, c) : F(b.x + sg * (half + out), y, u, dp, h, wu, c));
      const bays = []; for (let u = Math.ceil((c0 + 1.2 - 2) / 4) * 4 + 2; u < c1 - 1.2; u += 4) bays.push(u); // bay centres on the same 4 m grid the window texture uses
      if (tall && !mud) { // towers: vertical fins between the bays and a band every few floors
        if (hf > 0.35) for (let u = Math.ceil(c0 / 4) * 4; u <= c1 + 0.01; u += (len > 40 ? 8 : 4)) if (u > c0 + 0.5 && u < c1 - 0.5) P(u, b.y + b.h / 2 + 2, 0.18, 0.35, b.h - 5, 0.4, wall(hf > 0.7 ? 0.7 : 1.12));
        if (h2 > 0.4) for (let y = b.y + 16; y < top - 6; y += 16) P((c0 + c1) / 2, y, 0.14, len + 0.3, 0.45, 0.3, wall(0.78));
        P((c0 + c1) / 2, b.y + 4.3, 0.9, len * 0.7, 0.3, 2.0, wall(0.55)); // canopy over the entrance level
        if (h1 > 0.6) P((c0 + c1) / 2, top - 2.2, 0.16, len * 0.5, 1.6, 0.2, [0x1f6fa8, 0xc8321f, 0x2f8a4a, 0xe0a820][Math.floor(h2 * 4)]); // company sign under the roof line
      } else { // houses and blocks: balconies with their railings, air conditioners, awnings and shop signs
        const floors = Math.min(6, Math.floor((b.h - 1) / 3.2)); if (bays.length > 5) bays.length = 5;
        if (hf > (mud ? 0.55 : 0.4) && floors >= 2) for (let k = 0; k < bays.length; k++) { if (hsh(bays[k], f, b.x) < 0.45) continue;
          const pc = hsh(b.x, b.z, 11) > 0.45 ? [0xb8452f, 0x2f6f95, 0x3f8a55, 0xd0a030, 0xe6e0d0, 0x7d4a8a, 0xc96a2a][Math.floor(hsh(b.z, b.x, 12) * 7)] : (mud ? 0x6b4a2e : 0x2c2f33); // many blocks have painted balcony fronts
          for (let j = 1; j < floors; j++) { const y = b.y + 0.6 + j * 3.2; P(bays[k], y - 0.1, 0.95, 3.0, 0.2, 1.9, wall(0.82)); P(bays[k], y + 0.5, 1.86, 3.0, 1.0, 0.08, pc); P(bays[k] - 1.46, y + 0.5, 0.95, 0.07, 1.0, 1.9, 0x2c2f33); P(bays[k] + 1.46, y + 0.5, 0.95, 0.07, 1.0, 1.9, 0x2c2f33);
            if (hsh(bays[k] + j, f, 21) > 0.7) P(bays[k] + 0.6, y + 1.5, 1.7, 1.3, 0.9, 0.05, [0xe8e8e0, 0xc23a3a, 0x3a6ac2, 0xe0c040][Math.floor(hsh(j, bays[k], 22) * 4)]); } } // washing hung out to dry
        else if (floors >= 1) for (let k = 0; k < bays.length; k++) for (let j = 1; j <= Math.min(floors, 5); j++) if (hsh(bays[k] + j * 3.3, f, b.z) > 0.78) P(bays[k] + 1.1, b.y + 0.6 + j * 3.2 - 2.3, 0.3, 0.9, 0.6, 0.55, 0xb9bcbc);
        if (hf > 0.3 && len > 9 && !mud || mud && hf > 0.7) { const cs = [0xc8321f, 0x1f6fa8, 0x2f8a4a, 0xe0a820, 0x8a3a8a, 0xe86a20][Math.floor(hsh(b.x, f, b.z) * 6)];
          for (let k = 0; k < bays.length; k++) if (hsh(bays[k], b.z + f, 9) > 0.4) { P(bays[k], b.y + 3.4, 0.85, 3.6, 0.12, 1.7, cs); P(bays[k], b.y + 3.15, 1.66, 3.6, 0.4, 0.06, cs); if (!mud) P(bays[k], b.y + 4.3, 0.14, 3.4, 0.9, 0.16, hsh(bays[k], f, 5) > 0.5 ? 0xf0ecdc : cs); } }
      }
    }
    // roof: lift and stair housings, air handlers, tanks, pipes, masts, dishes
    const n = Math.max(1, Math.min(tall ? 9 : 5, Math.round(b.w * b.d / 180))), m = b.para ? 1.6 : 1.0, ry = top + 0.02;
    if (b.w > 9 && b.d > 9) { R(b.x + (h1 - 0.5) * (b.w - 8), ry + 1.5, b.z + (h2 - 0.5) * (b.d - 8), 4.2, 3.0, 4.6, wall(0.9)); R(b.x + (h1 - 0.5) * (b.w - 8), ry + 3.1, b.z + (h2 - 0.5) * (b.d - 8), 4.6, 0.2, 5.0, wall(0.6)); }
    for (let i = 0; i < n; i++) { const u = hsh(b.x + i, b.z, 1), v = hsh(b.x, b.z + i, 2), t = hsh(i, b.x + b.z, 4), x = b.x + (u - 0.5) * Math.max(0, b.w - 2 * m - 3), z = b.z + (v - 0.5) * Math.max(0, b.d - 2 * m - 3);
      if (mud) { if (t < 0.45) { R(x, ry + 1.0, z, 1.3, 1.5, 1.3, 0x2a3440); R(x, ry + 0.2, z, 1.5, 0.4, 1.5, 0x5a5048); } else if (t < 0.7) R(x, ry + 0.5, z, 0.9, 0.9, 0.12, 0xd8d8d4); else R(x, ry + 0.35, z, 2.2, 0.7, 1.4, wall(0.8)); continue; }
      if (t < 0.45) { R(x, ry + 0.75, z, 2.4, 1.5, 1.8, 0x9a9ea0); R(x, ry + 1.55, z, 1.4, 0.12, 1.4, 0x2a2c2e); }           // air handler with its fan grille
      else if (t < 0.6) { R(x, ry + 1.6, z, 2.2, 2.2, 2.2, 0x6a5a48); for (const [ox, oz] of [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]]) R(x + ox, ry + 0.3, z + oz, 0.15, 0.6, 0.15, 0x3a3a3a); } // water tank on legs
      else if (t < 0.8) R(x, ry + 0.2, z, 0.3, 0.3, Math.min(b.d * 0.5, 9), 0x8a8c8a);                                     // duct run
      else { R(x, ry + (tall ? 5 : 2.5), z, 0.14, tall ? 10 : 5, 0.14, 0x3a3c3e); R(x, ry + (tall ? 8 : 4), z, 1.4, 0.08, 0.08, 0x3a3c3e); } // aerial mast
    }
    if (b.h > 70 && !b.kids) { R(b.x, ry + 2.5, b.z, b.w * 0.45, 5, b.d * 0.45, wall(0.75)); R(b.x, ry + 13, b.z, 0.35, 16, 0.35, 0xd8d8d8); R(b.x, ry + 21.2, b.z, 0.5, 0.5, 0.5, 0xc82a20); }
    return L;
  };
  const plans = [], order = BLD.filter((b) => b.st === 'intact').sort((p, q) => Math.hypot(p.x - fx, p.z - fz) - p.h * 6 - (Math.hypot(q.x - fx, q.z - fz) - q.h * 6)); // nearest the action and tallest first
  for (const b of order) { if (total >= cap) break; const L = plan(b, total > cap * 0.72); if (L.length) { plans.push([b, L]); total += L.length; } }
  for (const [b, L] of plans) { const k = Math.floor(b.x / 700) + ',' + Math.floor(b.z / 700); let c = cells.get(k); if (!c) cells.set(k, (c = [])); L.sort((p, q) => p[7] - q[7]); c.push([b, L]); }
  BDET.mat ||= new THREE.MeshStandardMaterial({ map: tex('plaster'), roughness: 0.88, metalness: 0.02 });
  const geo = new THREE.BoxGeometry(1, 1, 1);
  for (const list of cells.values()) { const n = list.reduce((a, e) => a + e[1].length, 0), mesh = new THREE.InstancedMesh(geo, BDET.mat, n); let i = 0;
    for (const [b, L] of list) { const f0 = i; let r0 = -1;
      for (const d of L) { if (d[7] && r0 < 0) r0 = i; _m.compose(_v.set(d[0], d[1], d[2]), _q.identity(), _s.set(d[3], d[4], d[5])); mesh.setMatrixAt(i, _m);
        if (d[6] < 0) col.copy(b.col).multiplyScalar(-d[6]); else col.set(d[6]); mesh.setColorAt(i, col); i++; }
      b.det = { mesh, f0, r0: r0 < 0 ? i : r0, r1: i }; }
    mesh.castShadow = Q.hi; mesh.receiveShadow = true; mesh.userData = {}; mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true; mesh.computeBoundingSphere(); group.add(mesh); BDET.meshes.push(mesh); }
}
function hideDetail(b, roof) { const d = b.det; if (!d) return; const a = roof ? d.r0 : d.f0, e = roof ? d.r1 : d.r0; for (let i = a; i < e; i++) { d.mesh.setMatrixAt(i, ZERO_M); dirty(d.mesh, i); } if (roof) d.r1 = d.r0; else d.f0 = d.r0; }
function hideBuildingInstance(b) { const S = BSETS[b.kind]; S.mesh.setMatrixAt(b.idx, ZERO_M); dirty(S.mesh, b.idx); hideParapet(b); }
function hideParapet(b) { hideDetail(b, false); hideDetail(b, true); if (b.pidx >= 0) { const S = BSETS[b.kind]; S.pmesh.setMatrixAt(b.pidx, ZERO_M); dirty(S.pmesh, b.pidx); b.pidx = -1; } }
function voxelize(b) {
  if (b.cells) return true;
  let ny = b.floors; if (ny > 40) ny = Math.ceil(ny / Math.ceil(ny / 40)); /* very tall towers: a cell spans two or three storeys */
  const per = 960 / ny, cs = (b.w / 4) * (b.d / 4) > per ? Math.sqrt(b.w * b.d / per) : 4; /* big footprints: larger cells rather than no cells at all */
  const nx = Math.max(1, Math.round(b.w / cs)), nz = Math.max(1, Math.round(b.d / cs)), n = nx * ny * nz;
  const pool = cellsPool(b.kind); if (pool.free.length < n || n > 1150) return false;
  const C = { nx, ny, nz, cw: b.w / nx, ch: b.h / ny, cd: b.d / nz, alive: new Uint8Array(n).fill(1), inst: new Int32Array(n), left: n, hp: new Float32Array(n).fill(1) };
  const aB = pool.mesh.userData.aBase, aS = pool.mesh.userData.aStyle;
  for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
    const id = (j * nz + k) * nx + i, ii = pool.free.pop(); C.inst[id] = ii;
    _m.compose(_v.set(b.x - b.w / 2 + C.cw * (i + 0.5), b.y + C.ch * j, b.z - b.d / 2 + C.cd * (k + 0.5)), _q.identity(), _s.set(C.cw * 1.003, C.ch * 1.001, C.cd * 1.003));
    pool.mesh.setMatrixAt(ii, _m); pool.mesh.setColorAt(ii, b.col); aB.array[ii] = b.y; aS.array[ii] = b.style + (b.wm || 0) * 0.1;
    pool.mesh.userData.aExt.array[ii] = (i === nx - 1 ? 1 : 0) + (i === 0 ? 2 : 0) + (j === ny - 1 ? 4 : 0) + (j === 0 ? 8 : 0) + (k === nz - 1 ? 16 : 0) + (k === 0 ? 32 : 0); pool.mesh.userData.aDmg.array[ii] = 0;
    dirty(pool.mesh, ii); dirtyC(pool.mesh, ii); const u = pool.mesh.userData; if (u.a0 === undefined || u.a0 > ii) u.a0 = ii; if (u.a1 === undefined || u.a1 < ii) u.a1 = ii;
  }
  const S = BSETS[b.kind]; S.mesh.setMatrixAt(b.idx, ZERO_M); dirty(S.mesh, b.idx);
  b.cells = C; b.st = 'voxel'; hideDetail(b, false); return true;
}
function cellCenter(b, i, j, k, out) { const C = b.cells; return out.set(b.x - b.w / 2 + C.cw * (i + 0.5), b.y + C.ch * (j + 0.5), b.z - b.d / 2 + C.cd * (k + 0.5)); }
const _cc = new V3();
function removeCell(b, id, mode, from, power = 1) {
  const C = b.cells; if (!C.alive[id]) return; C.alive[id] = 0; C.left--;
  const pool = CELLS[b.kind];
  if (mode === 'fall' || mode === 'none') { startFall(b, id, from); }
  else { pool.mesh.setMatrixAt(C.inst[id], ZERO_M); dirty(pool.mesh, C.inst[id]); pool.free.push(C.inst[id]); }
  const i = id % C.nx, k = Math.floor(id / C.nx) % C.nz, j = Math.floor(id / (C.nx * C.nz));
  damageAround(b, i, j, k, mode === 'blast' ? 0.45 * power : 0.04);
  cellCenter(b, i, j, k, _cc);
  if (j === C.ny - 1) { hideParapet(b); if (b.kids) for (const kb of b.kids) if (kb.st === 'intact' || kb.st === 'voxel') { if (Math.abs(kb.x - _cc.x) < kb.w / 2 + C.cw / 2 && Math.abs(kb.z - _cc.z) < kb.d / 2 + C.cd / 2) QUEUE.push({ t: rr(0.1, 0.5), fn: () => (kb.cells ? collapseAll(kb, from) : cheapCollapse(kb, from)) }); } }
  if (b.roof) { const y0 = b.y + C.ch * j - 0.6, y1 = b.y + C.ch * (j + 1) + 0.6; for (const p of b.roof) if (p.st < 2 && p.y >= y0 && p.y <= y1 && Math.abs(p.x - _cc.x) < C.cw * 0.5 + 1.8 && Math.abs(p.z - _cc.z) < C.cd * 0.5 + 1.8) propToDebris(p, from, 0.5); }
  if (mode === 'fall' || mode === 'none') return;
  const dcol = _c.copy(b.col).multiplyScalar(0.82);
  const near = camera.position.distanceTo(_cc) < 2600;
  if (mode === 'blast') {
    _v.copy(_cc).sub(from); const dist = _v.length() + 0.5; _v.normalize();
    if (near) { const sp0 = clamp(55 / dist, 4, 30) * power; shatter(_cc.x, _cc.y, _cc.z, C.cw * 0.4, C.ch * 0.4, C.cd * 0.4, _v.x * sp0 * 0.8, _v.y * sp0 * 0.8 + 3, _v.z * sp0 * 0.8, sp0 * 0.55 + 2, b.col, clamp(C.cw * C.ch * C.cd * 0.55, 14, 46), Math.max(C.cw, C.cd) * 0.6, 0.035); }
    const n = near ? ri(2, 4) : 1;
    for (let q = 0; q < n; q++) {
      const hs = _v2.set(C.cw * rr(0.12, 0.3), C.ch * rr(0.1, 0.25), C.cd * rr(0.12, 0.3));
      const sp = clamp(55 / dist, 4, 30) * power * rr(0.5, 1.2);
      spawnDebris(_v3.set(_cc.x + rr(-0.4, 0.4) * C.cw, _cc.y + rr(-0.3, 0.3) * C.ch, _cc.z + rr(-0.4, 0.4) * C.cd), hs, _t.copy(_v).multiplyScalar(sp).add(_ii.set(rr(-3, 3), rr(1, 6), rr(-3, 3))), _wn.set(rr(-6, 6), rr(-6, 6), rr(-6, 6)), dcol, { trail: q < 2, fire: q === 0 && power > 1.2 });
    }
  } else if (mode === 'fallDeb') {
    if (near && DEB.bodies.length < Q.debris - 4) {
      const split = C.ch > 2.5 && rnd() < 0.5 ? 2 : 1;
      for (let s = 0; s < split; s++) spawnDebris(_v3.set(_cc.x, _cc.y - C.ch * 0.25 + s * C.ch * 0.5, _cc.z), _v2.set(C.cw * 0.47, C.ch * 0.47 / split, C.cd * 0.47), _t.set(rr(-1, 1), rr(-2, 0), rr(-1, 1)), _wn.set(rr(-1.2, 1.2), rr(-0.5, 0.5), rr(-1.2, 1.2)), dcol);
    } else b.rubble += C.cw * C.ch * C.cd;
  }
  if (rnd() < 0.35) dustPuff(_cc, Math.max(C.cw, C.cd) * 0.5);
}
// a blast that does not bring the cell down: its face is blown in and chunks and dust are thrown out of the hole
function spallCell(b, id, i, j, k, p, dmg) {
  const C = b.cells, pool = CELLS[b.kind], ii = C.inst[id], aD = pool.mesh.userData.aDmg.array, u = pool.mesh.userData;
  aD[ii] = Math.min(1, aD[ii] + dmg * 0.9); if (u.a0 === undefined || u.a0 > ii) u.a0 = ii; if (u.a1 === undefined || u.a1 < ii) u.a1 = ii; DIRTY.add(pool.mesh);
  if (camera.position.distanceTo(cellCenter(b, i, j, k, _cc)) > 2600) return;
  // the point on the cell's surface nearest the blast, and the way out of it
  const hx = clamp(p.x, _cc.x - C.cw / 2, _cc.x + C.cw / 2), hy = clamp(p.y, _cc.y - C.ch / 2, _cc.y + C.ch / 2), hz = clamp(p.z, _cc.z - C.cd / 2, _cc.z + C.cd / 2);
  _v.set(p.x - _cc.x, 0, p.z - _cc.z); if (_v.lengthSq() < 0.01) _v.set(rr(-1, 1), 0, rr(-1, 1)); _v.normalize();
  const sp = 3 + dmg * 9, big = clamp(Math.sqrt(dmg) * 2.2, 0.4, 1.6);
  shatter(hx, hy, hz, 0.6, 0.6, 0.6, _v.x * sp, sp * 0.35, _v.z * sp, sp * 0.6, b.col, clamp(dmg * 26, 4, 22), big, 0.04);
  for (let q = 0; q < 2; q++) SMK.spawn({ x: hx, y: hy, z: hz, vx: _v.x * rr(2, 5), vy: rr(0.3, 1.5), vz: _v.z * rr(2, 5), life: rr(8, 20), s0: 1.2, s1: rr(4, 7), c0: [0.64, 0.6, 0.53, 0.6], c1: [0.7, 0.66, 0.59, 0], tile: ri(0, 1), drag: 0.7, wind: 1 });
}
// a building too big or too far to be broken into cells: the blast leaves its mark and its debris, and nothing more
function surfaceHit(b, p, r, power) {
  if (b.st !== 'intact' && b.st !== 'voxel') return; STATE.destroyed++;
  if (camera.position.distanceTo(p) > 2600) return;
  const hx = clamp(p.x, b.x - b.w / 2, b.x + b.w / 2), hy = clamp(p.y, b.y, b.y + b.h), hz = clamp(p.z, b.z - b.d / 2, b.z + b.d / 2);
  _v.set(p.x - b.x, 0, p.z - b.z).normalize(); const sp = 4 + power * r * 1.5;
  shatter(hx, hy, hz, r * 0.3, r * 0.3, r * 0.3, _v.x * sp, sp * 0.3, _v.z * sp, sp * 0.6, b.col, clamp(r * power * 6, 8, 40), clamp(r * 0.35, 0.5, 2), 0.05);
  dustPuff(_cc.set(hx, hy, hz), r * 0.8);
}
function damageAround(b, i, j, k, amt) {
  const C = b.cells, pool = CELLS[b.kind], aD = pool.mesh.userData.aDmg.array, u = pool.mesh.userData;
  for (let dj = -1; dj <= 1; dj++) for (let dk = -1; dk <= 1; dk++) for (let di = -1; di <= 1; di++) {
    const a = i + di, bj = j + dj, c = k + dk; if (a < 0 || bj < 0 || c < 0 || a >= C.nx || bj >= C.ny || c >= C.nz) continue;
    const id2 = (bj * C.nz + c) * C.nx + a; if (!C.alive[id2]) continue; const ii = C.inst[id2];
    aD[ii] = Math.min(1, aD[ii] + amt * (Math.abs(di) + Math.abs(dj) + Math.abs(dk) > 1 ? 0.45 : 1) * rr(0.6, 1.2));
    if (u.a0 === undefined || u.a0 > ii) u.a0 = ii; if (u.a1 === undefined || u.a1 < ii) u.a1 = ii; DIRTY.add(pool.mesh);
  }
}
// cells that lost support: they keep their instance and fall under gravity until they hit the ground or the pile
const FALLC = [];
function startFall(b, id, from) {
  const C = b.cells, i = id % C.nx, k = Math.floor(id / C.nx) % C.nz, j = Math.floor(id / (C.nx * C.nz));
  const near = camera.position.distanceTo(cellCenter(b, i, j, k, _cc)) < 2600;
  const T0 = b.tilt || null, h = j / Math.max(1, C.ny - 1);
  if (b.blk && j >= b.blk.base) { const p0 = new V3(_cc.x, b.y + C.ch * j, _cc.z); FALLC.push({ b, inst: C.inst[id], p: p0, prev: p0.clone(), off: p0.clone().sub(b.blk.pivot), v: new V3(), s: new V3(C.cw, C.ch, C.cd), near, j, ext: i === 0 || k === 0 || i === C.nx - 1 || k === C.nz - 1, rigid: true, delay: 0 }); return; }
  FALLC.push({ b, inst: C.inst[id], p: new V3(_cc.x, b.y + C.ch * j, _cc.z), v: new V3(T0 ? T0.x * h * rr(2, 6) : rr(-0.22, 0.22), rr(-0.5, 0), T0 ? T0.z * h * rr(2, 6) : rr(-0.22, 0.22)), q: new THREE.Quaternion(), w: new V3(rr(-0.07, 0.07), rr(-0.03, 0.03), rr(-0.07, 0.07)).add(T0 ? _t.set(T0.z, 0, -T0.x).multiplyScalar(0.45 * h) : _t.set(0, 0, 0)),
    delay: (b.fallBase !== undefined ? Math.max(0, j - b.fallBase) * 0.006 : 0) + rr(0, 0.05), g: b.fallG || 9.81, s: new V3(C.cw, C.ch, C.cd), near, j, ext: i === 0 || k === 0 || i === C.nx - 1 || k === C.nz - 1 });
}
const _fq = new THREE.Quaternion(), _fe = new THREE.Euler(); let FFRAME = 0;
// a building coming down as a whole: the part above the failure drops as one block, leaning a little, and the storeys under it are crushed one after another
function startBlock(b, base, from) {
  const C = b.cells, y0 = b.y + C.ch * base; let T = b.tilt ? b.tilt.clone().setY(0) : null; const lean = !!T; if (!T || T.lengthSq() < 1e-4) { const a = rr(0, 6.283); T = new V3(Math.cos(a), 0, Math.sin(a)); } T.normalize();
  b.blk = { t: 0, g: rr(7.4, 8.8), pivot: new V3(b.x + T.x * b.w * 0.5, y0, b.z + T.z * b.d * 0.5), axis: new V3(T.z, 0, -T.x), alpha: lean ? rr(0.07, 0.15) : rr(0.008, 0.03), theta: 0, d: 0, q: new THREE.Quaternion(), next: base - 1, base, frame: -1 };
  bigCloud(b, Math.max(1, Math.sqrt(2 * Math.max(3, base * (b.cells ? b.cells.ch : 3)) / 8))); /* dust rolls out once the first floors hit the ground */
  // whatever stands on top of it (penthouse, upper tower, roof shack) goes down with it, leaning the same way, instead of hanging in the air
  if (b.kids) { const fp = from ? from.clone() : new V3(b.x, b.y, b.z); for (const kb of b.kids) if (kb.st === 'intact' || kb.st === 'voxel') { kb.tilt = T.clone(); QUEUE.push({ t: rr(0.02, 0.12), fn: () => { if (kb.st !== 'intact' && kb.st !== 'voxel') return; if (kb.cells || voxelize(kb)) collapseAll(kb, fp); else cheapCollapse(kb, fp); } }); } }
}
function stepBlock(b, dt) {
  const B = b.blk, C = b.cells; if (B.frame === FFRAME) return; B.frame = FFRAME; B.t += dt; B.d = 0.5 * B.g * B.t * B.t; B.theta = Math.min(0.7, 0.5 * B.alpha * B.t * B.t); B.q.setFromAxisAngle(B.axis, B.theta);
  while (C && B.next >= 0 && B.d >= (B.base - 1 - B.next) * C.ch) { crushRow(b, B.next); B.next--; } /* the block reaches the next storey down and crushes it */
}
function crushRow(b, j) {
  const C = b.cells, per = C.nx * C.nz, pool = CELLS[b.kind]; let n = 0; const near = camera.position.distanceTo(_cv.set(b.x, b.y + C.ch * j, b.z)) < 2600;
  for (let c = j * per; c < (j + 1) * per; c++) { if (!C.alive[c]) continue; C.alive[c] = 0; C.left--; pool.mesh.setMatrixAt(C.inst[c], ZERO_M); dirty(pool.mesh, C.inst[c]); pool.free.push(C.inst[c]); n++;
    const i = c % C.nx, k = Math.floor(c / C.nx) % C.nz, ext = i === 0 || k === 0 || i === C.nx - 1 || k === C.nz - 1; if (!near) continue; cellCenter(b, i, j, k, _cc); _v.set(_cc.x - b.x, 0, _cc.z - b.z); if (_v.lengthSq() < 0.01) _v.set(1, 0, 0); _v.normalize();
    shatter(_cc.x, _cc.y, _cc.z, C.cw * 0.45, C.ch * 0.4, C.cd * 0.45, _v.x * (ext ? rr(3, 8) : 1), rr(-2, 2), _v.z * (ext ? rr(3, 8) : 1), 3, b.col, clamp(C.cw * C.ch * C.cd * 0.35, 8, 30), Math.max(C.cw, C.cd) * 0.55, ext ? 0.08 : 0.04);
    if (ext && rnd() < 0.5) SMK.spawn({ x: _cc.x + _v.x * C.cw * 0.5, y: _cc.y, z: _cc.z + _v.z * C.cd * 0.5, vx: _v.x * rr(9, 18), vy: rr(-0.5, 1.5), vz: _v.z * rr(9, 18), life: rr(12, 30), s0: C.ch * 0.5, s1: C.ch * rr(2, 3.4), c0: [0.66, 0.61, 0.53, 0.8], c1: [0.72, 0.67, 0.59, 0], tile: ri(0, 1), drag: 0.8, wind: 1 }); }
  if (b.cloud && n && near && SMK.free() > 600) { /* each storey the tower crushes blows a skirt of dust out of every side */
    const y = b.y + C.ch * (j + 0.5), m = Math.round(clamp(Math.sqrt(b.w * b.d) / 6, 4, 12) * (Q.ultra ? 1.3 : Q.hi ? 1 : Q.level === 'media' ? 0.6 : 0.35));
    for (let s = 0; s < m; s++) { const a = s / m * 6.283 + rr(-0.3, 0.3), ex = Math.cos(a), ez = Math.sin(a), rx = b.w * 0.5, rz = b.d * 0.5, t = 1 / Math.max(Math.abs(ex) / rx, Math.abs(ez) / rz), sp = rr(10, 24), cc = rr(0.58, 0.68);
      SMK.spawn({ x: b.x + ex * t, y: y + rr(-1, 1) * C.ch, z: b.z + ez * t, vx: ex * sp, vy: rr(-2.5, 1), vz: ez * sp, drag: 0.55, life: rr(50, 110), s0: C.ch * rr(1.5, 2.5), s1: C.ch * rr(6, 11), c0: [cc, cc * 0.98, cc * 0.93, 0.8], c1: [cc * 1.08, cc * 1.06, cc, 0], tile: ri(0, 1), wind: 0.4 }); }
  }
  b.rubble += n * C.cw * C.ch * C.cd * 0.3; b.pile = clamp(b.rubble / (b.w * b.d) * 1.4, 0, 6); if (C.left / (per * C.ny) < 0.25 && b.st !== 'gone') { b.st = 'gone'; b.box.dead = true; STATE.collapsed++; hideParapet(b); if (FX.onCollapse) FX.onCollapse(b); }
}
function updateFalling(dt) {
  if (!FALLC.length) return; FFRAME++;
  for (let n = FALLC.length - 1; n >= 0; n--) {
    const f = FALLC[n]; if ((f.delay -= dt) > 0) continue;
    const b = f.b, pool = CELLS[b.kind];
    if (f.rigid) { stepBlock(b, dt); const B = b.blk; f.prev.copy(f.p); f.p.copy(f.off).applyQuaternion(B.q).add(B.pivot); f.p.y -= B.d; f.v.copy(f.p).sub(f.prev).divideScalar(Math.max(dt, 1e-4)); f.q = B.q; }
    else { f.v.y -= f.g * dt; f.p.addScaledVector(f.v, dt);
    _fe.set(f.w.x * dt, f.w.y * dt, f.w.z * dt); f.q.multiply(_fq.setFromEuler(_fe)); }
    if (f.near && f.ext && CH && CH.budget > 0 && rnd() < dt * 3.2 * CH.k) { CH.budget--; const fx = rr(-0.5, 0.5), fz = rr(-0.5, 0.5); _v.set(f.p.x - b.x, 0, f.p.z - b.z).normalize(); chunkSize(Math.max(f.s.x, f.s.z) * 0.5, _csz, 0.08); spawnChunk(f.p.x + fx * f.s.x + _v.x * f.s.x * 0.5, f.p.y + rr(0, f.s.y), f.p.z + fz * f.s.z + _v.z * f.s.z * 0.5, f.v.x + _v.x * rr(0.5, 2.5), f.v.y + rr(-0.5, 1), f.v.z + _v.z * rr(0.5, 2.5), _csz.x, _csz.y, _csz.z, chunkCol(b.col)); }
    const floorY = W.H(f.p.x, f.p.z) + (b.pile || 0) * 0.6 - 0.4;
    if (f.p.y <= floorY) {
      pool.mesh.setMatrixAt(f.inst, ZERO_M); dirty(pool.mesh, f.inst); pool.free.push(f.inst);
      b.rubble += f.s.x * f.s.y * f.s.z * 0.35; b.pile = clamp(b.rubble / (b.w * b.d) * 1.4, 0, 6);
      if (f.near) {
        { _v.set(f.p.x - b.x, 0, f.p.z - b.z); if (_v.lengthSq() < 0.01) _v.set(rr(-1, 1), 0, rr(-1, 1)); _v.normalize(); const out = f.ext ? rr(2, 6) : rr(0.5, 2), vol = f.s.x * f.s.y * f.s.z;
          shatter(f.p.x, floorY + f.s.y * 0.35, f.p.z, f.s.x * 0.45, f.s.y * 0.3, f.s.z * 0.45, f.v.x * 0.4 + _v.x * out, rr(1.5, 4.5), f.v.z * 0.4 + _v.z * out, 3.2, b.col, clamp(vol * 0.5, 12, 48), Math.max(f.s.x, f.s.z) * 0.6, f.ext ? 0.09 : 0.05);
          if (f.ext && rnd() < 0.3) SMK.spawn({ x: f.p.x + _v.x * f.s.x * 0.5, y: floorY + f.s.y * rr(0.3, 0.9), z: f.p.z + _v.z * f.s.z * 0.5, vx: _v.x * rr(7, 15), vy: rr(0, 2), vz: _v.z * rr(7, 15), life: rr(12, 30), s0: f.s.y * 0.5, s1: f.s.y * rr(2, 3.2), c0: [0.66, 0.61, 0.53, 0.75], c1: [0.72, 0.67, 0.59, 0], tile: ri(0, 1), drag: 0.7, wind: 1 }); } /* the floors being crushed blow their dust out of the windows */
        if ((b.landN = (b.landN || 0) + 1) % 14 === 0) updateRubble(b); /* the heap grows as the storeys come down */
        if (rnd() < 0.22 && DEB.bodies.length < Q.debris - 6) { const dcol = _c.copy(b.col).multiplyScalar(0.78); for (let q = 0; q < 2; q++) spawnDebris(_v3.set(f.p.x + rr(-1, 1), floorY + 1, f.p.z + rr(-1, 1)), _v2.set(f.s.x * rr(0.12, 0.3), f.s.y * rr(0.08, 0.2), f.s.z * rr(0.12, 0.3)), _t.set(f.v.x + rr(-4, 4), rr(1, 4), f.v.z + rr(-4, 4)), _wn.set(rr(-5, 5), rr(-5, 5), rr(-5, 5)), dcol); }
        if (rnd() < 0.3) SMK.spawn({ x: f.p.x, y: floorY + 1, z: f.p.z, vx: rr(-6, 6), vy: rr(0.5, 3), vz: rr(-6, 6), life: rr(20, 60), s0: Math.max(f.s.x, f.s.z) * 1.2, s1: Math.max(f.s.x, f.s.z) * rr(3, 5), c0: [0.62, 0.57, 0.49, 0.75], c1: [0.68, 0.63, 0.55, 0], tile: ri(0, 1), drag: 0.6, wind: 1 });
      }
      FALLC.splice(n, 1); if (!b.fallLeft || --b.fallLeft <= 0) { updateRubble(b); }
      if (b.fallLeft === 0 && FX.boom) FX.boom(_v.set(b.x, b.y, b.z), 0.5);
      continue;
    }
    _m.compose(f.p, f.q, _s.set(f.s.x * 1.003, f.s.y * 1.001, f.s.z * 1.003)); pool.mesh.setMatrixAt(f.inst, _m); dirty(pool.mesh, f.inst);
  }
}
// structural integrity: weak storeys bring down everything above them; heavy damage brings down the whole building
function integrity(b, from) {
  const C = b.cells, per = C.nx * C.nz, total = per * C.ny; if (C.left / total < 0.25 && b.st === 'voxel' && !b.blk) { markGone(b, from); return; } if (!C.left) return;
  let weak = -1, above = 0, cx = 0, cz = 0, n0 = 0;
  for (let j = 0; j < C.ny; j++) {
    let a = 0; for (let c = 0; c < per; c++) if (C.alive[j * per + c]) { a += C.hp ? Math.min(1, 0.3 + C.hp[j * per + c]) : 1; if (j === 0) { cx += c % C.nx; cz += Math.floor(c / C.nx); n0++; } } /* badly damaged walls carry less: repeated hits weaken a storey */
    if (weak < 0 && a / per < (per <= 2 ? 0.5 : per <= 4 ? 0.45 : 0.4) && j < C.ny - 1) { /* a storey gives way only when most of its walls are gone */ let up = 0; for (let c = (j + 1) * per; c < total; c++) up += C.alive[c]; if (up > 0) { weak = j; above = up; } }
  }
  const lostFrac = 1 - C.left / total;
  if (n0 && per > 2) { const ox = cx / n0 - (C.nx - 1) / 2, oz = cz / n0 - (C.nz - 1) / 2, off = Math.hypot(ox / C.nx, oz / C.nz); if (off > 0.18) b.tilt = new V3(-ox, 0, -oz).normalize(); }
  b.why = 'integrity lost ' + lostFrac.toFixed(2) + ' weak ' + weak + ' t' + (b.weak ? b.weak.t.toFixed(1) : '-');
  if (lostFrac > 0.5 || (weak >= 0 && weak <= 1 && above > per)) { QUEUE.push({ t: rr(0.3, 1.2), fn: () => collapseAll(b, from, weak >= 0 ? weak : 0) }); return; }
  if (weak >= 0) QUEUE.push({ t: rr(0.25, 0.9), fn: () => collapseFrom(b, from, weak) });
}
function markGone(b, from) { // blown away all at once: what little is left is rubble
  bigCloud(b, 0.3); const C = b.cells; b.st = 'gone'; b.box.dead = true; STATE.collapsed++; hideParapet(b); if (b.roof) for (const pr of b.roof) if (pr.st < 2) propToDebris(pr, from, 0.3);
  if (C) for (let c = 0; c < C.alive.length; c++) if (C.alive[c]) removeCell(b, c, 'fallDeb', from);
  if (b.kids) for (const kb of b.kids) QUEUE.push({ t: rr(0.05, 0.4), fn: () => (kb.cells ? collapseAll(kb, from) : cheapCollapse(kb, from)) });
  if (FX.onCollapse) FX.onCollapse(b); updateRubble(b);
}
function collapseFrom(b, from, j0) {
  if (!b.cells || b.st !== 'voxel' || b.blk) return; const C = b.cells, per = C.nx * C.nz; b.fallBase = j0; b.fallG = rr(7.2, 8.6); let n = 0; peelFacade(b, j0); startBlock(b, j0, from); dustSurge(b, Math.sqrt(2 * Math.max(4, b.h) / 8) * 0.8);
  creak(b);
  for (let c = j0 * per; c < C.alive.length; c++) if (C.alive[c]) { removeCell(b, c, 'fall', from); n++; }
  b.fallLeft = (b.fallLeft || 0) + n; hideParapet(b);
  if (b.roof) for (const pr of b.roof) if (pr.st < 2) propToDebris(pr, from, 0.3);
  if (C.left / (per * C.ny) < 0.25) { b.st = 'gone'; b.box.dead = true; STATE.collapsed++; if (FX.onCollapse) FX.onCollapse(b); }
  QUEUE.push({ t: 1.2, fn: () => bigDust(_cv.set(b.x, b.y + 3, b.z), Math.max(b.w, b.d) * 1.2) });
}
function peelFacade(b, j0) {
  const C = b.cells; if (!CH || camera.position.distanceTo(_cv.set(b.x, b.y + b.h * 0.5, b.z)) > 2400) return; let n = 0; const lim = Math.round(90 * CH.k);
  for (let j = j0; j < C.ny && n < lim; j++) for (let k = 0; k < C.nz && n < lim; k++) for (let i = 0; i < C.nx && n < lim; i++) {
    const ex = i === 0 ? -1 : i === C.nx - 1 ? 1 : 0, ez = k === 0 ? -1 : k === C.nz - 1 ? 1 : 0; if (!ex && !ez) continue; if (!C.alive[(j * C.nz + k) * C.nx + i] || rnd() > 0.1) continue;
    cellCenter(b, i, j, k, _cc); const ax = ex && (!ez || rnd() < 0.5), sx = ax ? rr(0.2, 0.35) : Math.min(2.6, C.cw * rr(0.3, 0.6)), sz = ax ? Math.min(2.6, C.cd * rr(0.3, 0.6)) : rr(0.2, 0.35), sy = C.ch * rr(0.35, 0.7), out = rr(1, 3.5);
    const px = _cc.x + (ax ? ex * C.cw * 0.5 : rr(-0.3, 0.3) * C.cw), pz = _cc.z + (ax ? rr(-0.3, 0.3) * C.cd : ez * C.cd * 0.5);
    spawnChunk(px, _cc.y + rr(-0.2, 0.2) * C.ch, pz, (ax ? ex : 0) * out, rr(-0.5, 0.5), (ax ? 0 : ez) * out, sx, sy, sz, _c.copy(b.col).multiplyScalar(rr(0.8, 1.02))); n++;
  }
}
function creak(b) { if (FX.creak) FX.creak(new V3(b.x, b.y + b.h * 0.5, b.z)); for (let q = 0; q < 6; q++) SMK.spawn({ x: b.x + rr(-0.5, 0.5) * b.w, y: b.y + rr(0.2, 0.9) * b.h, z: b.z + rr(-0.5, 0.5) * b.d, vx: rr(-1, 1), vy: rr(-2, 0), vz: rr(-1, 1), life: rr(4, 9), s0: 2, s1: rr(6, 10), c0: [0.66, 0.61, 0.53, 0.6], c1: [0.7, 0.65, 0.57, 0], tile: ri(0, 1), drag: 0.6, grav: 1.5, wind: 1 }); }
function supportCheck(b, from) {
  const C = b.cells, { nx, ny, nz } = C, sup = new Uint8Array(nx * ny * nz); let fell = 0;
  const id = (i, j, k) => (j * nz + k) * nx + i;
  for (let j = 0; j < ny; j++) {
    for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) { const c = id(i, j, k); if (C.alive[c] && (j === 0 || sup[id(i, j - 1, k)])) sup[c] = 1; }
    if (j > 0) for (let pass = 0; pass < 3; pass++) for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
      const c = id(i, j, k); if (!C.alive[c] || sup[c]) continue;
      let n = 0; if (i > 0 && sup[id(i - 1, j, k)]) n++; if (i < nx - 1 && sup[id(i + 1, j, k)]) n++; if (k > 0 && sup[id(i, j, k - 1)]) n++; if (k < nz - 1 && sup[id(i, j, k + 1)]) n++;
      if (n >= 2 || (n === 1 && pass === 2 && rnd() < 0.35)) sup[c] = 1;
    }
  }
  const per = nx * nz; let jmin = ny, cnt = 0; for (let c = 0; c < sup.length; c++) if (C.alive[c] && !sup[c]) { cnt++; jmin = Math.min(jmin, Math.floor(c / per)); }
  if (cnt > Math.max(2 * per, 6) && !b.blk) { b.why = 'support ' + cnt + ' t' + (b.weak ? b.weak.t.toFixed(1) : '-'); startBlock(b, jmin, from); creak(b); peelFacade(b, jmin); dustSurge(b, Math.sqrt(2 * Math.max(4, (ny - jmin) * C.ch) / 8) * 0.8); } /* a big part has lost its footing: it comes down as one block, not as a rain of loose boxes */
  for (let c = 0; c < sup.length; c++) if (C.alive[c] && !sup[c]) { removeCell(b, c, 'fall', from); fell++; }
  if (b.blk && C.left / (per * ny) < 0.25 && b.st !== 'gone') { b.st = 'gone'; b.box.dead = true; STATE.collapsed++; hideParapet(b); if (b.roof) for (const pr of b.roof) if (pr.st < 2) propToDebris(pr, from, 0.3); if (FX.onCollapse) FX.onCollapse(b); QUEUE.push({ t: 0.8 + ny * 0.1, fn: () => bigDust(_cv.set(b.x, b.y + 3, b.z), Math.max(b.w, b.d) * 1.4) }); }
  return fell;
}
const _cv = new V3();
function carve(b, p, r, power = 1) {
  if (b.st === 'sinking' || b.st === 'gone') return;
  const far = camera.position.distanceTo(_cv.set(b.x, b.y, b.z)) > 3200;
  if (far || !voxelize(b)) { if (r > Math.max(6, 0.3 * Math.min(b.w, b.d)) || (r > 3 && Math.max(b.w, b.d) < 12)) cheapCollapse(b, p); else surfaceHit(b, p, r, power); return; } /* a whole building does not come down for a hole in one wall */
  const C = b.cells, s3 = Math.cbrt(C.cw * C.ch * C.cd); let removed = 0, hurt = 0;
  for (let j = 0; j < C.ny; j++) for (let k = 0; k < C.nz; k++) for (let i = 0; i < C.nx; i++) {
    const id = (j * C.nz + k) * C.nx + i; if (!C.alive[id]) continue;
    cellCenter(b, i, j, k, _cc);
    const dx = Math.max(Math.abs(p.x - _cc.x) - C.cw / 2, 0), dy = Math.max(Math.abs(p.y - _cc.y) - C.ch / 2, 0), dz = Math.max(Math.abs(p.z - _cc.z) - C.cd / 2, 0), d2 = dx * dx + dy * dy + dz * dz;
    if (d2 < r * r) { const kk = 1 - Math.sqrt(d2) / r, dmg = power * (r / s3) ** 2 * (0.35 + 0.65 * kk); C.hp[id] -= dmg;
      if (C.hp[id] <= 0) { removeCell(b, id, 'blast', p, power); removed++; } else { spallCell(b, id, i, j, k, p, dmg); hurt++; } }
  }
  if (!removed) { if (hurt) { STATE.destroyed++; noteWeak(b); } return; }
  STATE.destroyed++; if (FX.onCellsLost) FX.onCellsLost(b, removed / (C.nx * C.ny * C.nz));
  const fell = supportCheck(b, p);
  b.fallLeft = (b.fallLeft || 0) + fell;
  integrity(b, p); noteWeak(b);
  if (fell + removed > 6) { b.rubble += (fell + removed) * C.cw * C.ch * C.cd * 0.3; bigDust(_cv.set(b.x, b.y + 2, b.z), Math.max(b.w, b.d)); }
  updateRubble(b);
}
function collapseAll(b, p, base = 0) {
  if (!b.cells || b.st !== 'voxel' || b.blk) return; /* already coming down: the falling block will crush what is left */
  const C = b.cells; let n = 0; b.fallBase = base; b.fallG = rr(7.2, 8.6); creak(b); peelFacade(b, base); dustSurge(b, Math.sqrt(2 * Math.max(4, C.ny * C.ch - base * C.ch) / b.fallG) * 0.75);
  if (!b.tilt && rnd() < 0.5) { _v.set(b.x - p.x, 0, b.z - p.z); if (_v.lengthSq() > 1) b.tilt = _v.normalize().clone().multiplyScalar(rr(0.3, 0.8)); }
  startBlock(b, 0, p);
  for (let c = 0; c < C.alive.length; c++) if (C.alive[c]) { removeCell(b, c, 'fall', p); n++; }
  b.fallLeft = (b.fallLeft || 0) + n;
  b.st = 'gone'; b.box.dead = true; STATE.collapsed++; hideParapet(b); QUEUE.push({ t: 0.8 + C.ny * 0.12, fn: () => bigDust(_cv.set(b.x, b.y + 3, b.z), Math.max(b.w, b.d) * 1.4) });
  if (b.roof) for (const pr of b.roof) if (pr.st < 2) propToDebris(pr, p, 0.3);
  if (b.kids) for (const kb of b.kids) QUEUE.push({ t: rr(0.05, 0.4), fn: () => (kb.cells ? collapseAll(kb, p) : cheapCollapse(kb, p)) });
  if (FX.onCollapse) FX.onCollapse(b);
}
function updateRubble(b) {
  if (b.rubble < 4) return;
  const h = clamp(b.rubble / (b.w * b.d) * 1.4, 0.4, 6); b.hh = h * 1.2; if (!HEAPS.includes(b)) { HEAPS.push(b); if (HEAPS.length > 40) HEAPS.shift(); }
  if (b.rIdx === undefined) { b.rIdx = RUB.n; addRubble(b.x, b.z, b.w * 1.1, b.d * 1.1, h, b.col); }
  else { _e.set(0, 0.3, 0); _q.setFromEuler(_e); _m.compose(_v.set(b.x, W.H(b.x, b.z) - 0.2, b.z), _q, _s.set(b.w * 0.55, h / 0.55, b.d * 0.55)); RUB.mesh.setMatrixAt(b.rIdx, _m); RUB.mesh.instanceMatrix.needsUpdate = true; }
}
function cheapCollapse(b, p) {
  bigCloud(b, 0.8);
  if (b.st === 'sinking' || b.st === 'gone') return;
  if (b.cells) { collapseAll(b, p); return; }
  b.st = 'sinking'; b.box.dead = true; hideParapet(b); STATE.collapsed++; STATE.destroyed++; if (FX.onCollapse) FX.onCollapse(b);
  if (b.roof) for (const pr of b.roof) if (pr.st < 2) { pr.st = 3; pr.box.dead = true; hideProp(pr); }
  if (b.kids) for (const kb of b.kids) cheapCollapse(kb, p);
  _v.set(b.x - p.x, 0, b.z - p.z).normalize();
  SINK.push({ b, t: 0, dur: rr(2.5, 4.5), ax: new V3(_v.z, 0, -_v.x), tilt: rr(0.05, 0.25) });
  dustSurge(b, 1.6);
  bigDust(_v.set(b.x, b.y + 2, b.z), Math.max(b.w, b.d) * 1.2);
}
function updateSink(dt) {
  for (let s = SINK.length - 1; s >= 0; s--) {
    const S = SINK[s], b = S.b; S.t += dt; const k = clamp(S.t / S.dur, 0, 1), e = k * k;
    _q.setFromAxisAngle(S.ax, S.tilt * e);
    _m.compose(_v.set(b.x, b.y - b.h * 0.92 * e, b.z), _q, _s.set(b.w, b.h * (1 - 0.4 * e), b.d)); const M = BSETS[b.kind].mesh; M.setMatrixAt(b.idx, _m); dirty(M, b.idx);
    if (CH && k < 0.9 && (S.near ??= camera.position.distanceTo(_cv.set(b.x, b.y, b.z)) < 2600)) { const side = ri(0, 3), u = rr(-0.5, 0.5), px = b.x + (side < 2 ? u * b.w : (side === 2 ? -0.5 : 0.5) * b.w), pz = b.z + (side < 2 ? (side === 0 ? -0.5 : 0.5) * b.d : u * b.d); _v.set(px - b.x, 0, pz - b.z).normalize(); shatter(px, W.H(px, pz) + rr(1, 4), pz, 1, 1.5, 1, _v.x * rr(2, 6), rr(1, 4), _v.z * rr(2, 6), 2.5, b.col, 10, Math.min(2.5, b.h * 0.06), 0.12); }
    if (rnd() < 0.5 && k < 0.9) SMK.spawn({ x: b.x + rr(-0.5, 0.5) * b.w, y: b.y + 1, z: b.z + rr(-0.5, 0.5) * b.d, vx: rr(-3, 3), vy: rr(2, 6), vz: rr(-3, 3), life: rr(15, 40), s0: Math.max(b.w, b.d) * 0.5, s1: Math.max(b.w, b.d) * rr(1.5, 2.5), c0: [0.6, 0.55, 0.47, 0.7], c1: [0.65, 0.6, 0.52, 0], tile: ri(0, 1), drag: 0.5, wind: 1 });
    if (k >= 1) { M.setMatrixAt(b.idx, ZERO_M); dirty(M, b.idx); b.st = 'gone'; b.rubble += b.w * b.d * b.h * 0.12; updateRubble(b); SINK.splice(s, 1); }
  }
}
function dustSurge(b, t) {
  QUEUE.push({ t, fn: () => {
    const R = Math.max(b.w, b.d) * 0.6, n = clamp(Math.round(10 + b.h * 0.35), 12, 30), y = W.H(b.x, b.z) + 1.5;
    for (let i = 0; i < n; i++) { const a = i / n * 6.283 + rr(-0.15, 0.15), sp = rr(9, 18) * clamp(b.h / 25, 0.7, 1.8);
      SMK.spawn({ x: b.x + Math.cos(a) * R, y: y + rr(0, 3), z: b.z + Math.sin(a) * R, vx: Math.cos(a) * sp, vy: rr(0.3, 1.6), vz: Math.sin(a) * sp, drag: 0.55, life: rr(30, 70), s0: R * 0.5, s1: R * rr(1.6, 2.6), c0: [0.66, 0.6, 0.51, 0.7], c1: [0.72, 0.67, 0.58, 0], tile: ri(0, 1) }); }
    for (let i = 0; i < 6; i++) SMK.spawn({ x: b.x + rr(-0.4, 0.4) * b.w, y: y + rr(4, Math.max(6, b.h * 0.5)), z: b.z + rr(-0.4, 0.4) * b.d, vx: rr(-2, 2), vy: rr(3, 7), vz: rr(-2, 2), life: rr(40, 90), s0: R, s1: R * rr(2.5, 4), c0: [0.62, 0.56, 0.48, 0.6], c1: [0.7, 0.65, 0.57, 0], tile: ri(0, 1) });
    if (FX.boom) FX.boom(_v.set(b.x, b.y, b.z), Math.min(2, b.h / 20));
  } });
}
/* =================== the collapse cloud =================== */
/* A big building coming down turns into a wall of dust as tall as a few storeys that rolls out along the streets like a flood: it pours round the
   blocks, goes over the low houses, is stopped by the towers and by hills, slows down over a minute or two and then hangs over the district.
   The streets are mapped once, at the moment of the collapse, on a grid round the building: the cloud travels the shortest way along them. */
const CLOUDS = [];
function heapPush(H, key, val) { let i = H.n++; while (i > 0) { const p = (i - 1) >> 1; if (H.k[p] <= key) break; H.k[i] = H.k[p]; H.v[i] = H.v[p]; i = p; } H.k[i] = key; H.v[i] = val; }
function heapPop(H) { const top = H.v[0], key = H.k[--H.n], val = H.v[H.n]; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= H.n) break; if (c + 1 < H.n && H.k[c + 1] < H.k[c]) c++; if (H.k[c] >= key) break; H.k[i] = H.k[c]; H.v[i] = H.v[c]; i = c; } H.k[i] = key; H.v[i] = val; return top; }
function bigCloud(b, delay = 0) {
  if (b.cloud || b.parentB || CLOUDS.length >= 5) return; const h = b.h, V = b.w * b.d * h; if (h < 20 || V < 8000) return; b.cloud = true; /* a nuke flattening a whole district makes its own dust: no more than five street clouds at once */
  const lvl = Q.ultra ? 1.3 : Q.hi ? 1 : Q.level === 'media' ? 0.6 : 0.3, foot = Math.sqrt(b.w * b.d);
  const Rmax = clamp(5.5 * h + 3 * foot, 140, 1400), g = clamp(Rmax / 150, 4, 8), half = Math.ceil(Rmax / g), n = half * 2 + 1, N = n * n;
  const x0 = b.x - half * g, z0 = b.z - half * g, gy0 = W.H(b.x, b.z), Hc0 = clamp(0.45 * h + 12, 16, 150);
  const occ = new Uint8Array(N); /* 0 street or open ground, 1 low houses the dust climbs over, 2 towers or high ground that stop it */
  const lowTop = Math.min(16, Hc0 * 0.7);
  for (const o of BLD) {
    if (o === b || o.parentB === b || o.st === 'gone' || o.st === 'sinking' || o.blk) continue;
    if (Math.abs(o.x - b.x) > Rmax + o.w || Math.abs(o.z - b.z) > Rmax + o.d) continue;
    const v = o.y + o.h - gy0 > lowTop ? 2 : 1;
    const i0 = Math.max(0, Math.ceil((o.x - o.w / 2 - x0) / g)), i1 = Math.min(n - 1, Math.floor((o.x + o.w / 2 - x0) / g));
    const j0 = Math.max(0, Math.ceil((o.z - o.d / 2 - z0) / g)), j1 = Math.min(n - 1, Math.floor((o.z + o.d / 2 - z0) / g));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const q = j * n + i; if (occ[q] < v) occ[q] = v; }
  }
  for (let j = 0; j < n; j += 2) for (let i = 0; i < n; i += 2) if (W.H(x0 + i * g, z0 + j * g) - gy0 > Hc0 * 0.8) { for (let jj = j; jj < Math.min(n, j + 2); jj++) for (let ii = i; ii < Math.min(n, i + 2); ii++) occ[jj * n + ii] = 2; }
  const D = new Float32Array(N).fill(-1), par = new Int32Array(N).fill(-1), H = { k: new Float32Array(N * 2), v: new Int32Array(N * 2), n: 0 };
  const sx = b.w / 2 + g, sz = b.d / 2 + g;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = x0 + i * g - b.x, z = z0 + j * g - b.z; if (Math.abs(x) <= sx && Math.abs(z) <= sz) { const q = j * n + i; occ[q] = 0; D[q] = 0; heapPush(H, 0, q); } }
  const lim = Rmax * 1.2, NB = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]], done = new Uint8Array(N);
  while (H.n) {
    const q = heapPop(H); if (done[q]) continue; done[q] = 1; const i = q % n, j = (q / n) | 0, dq = D[q];
    for (const [di, dj, w] of NB) {
      const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue; const r = jj * n + ii, o = occ[r]; if (o === 2 || done[r]) continue;
      if (di && dj && (occ[j * n + ii] === 2 || occ[jj * n + i] === 2)) continue; /* no slipping diagonally between two walls */
      const nd = dq + w * g * (o === 1 ? 2.6 : 1); if (nd > lim || ((ii - half) ** 2 + (jj - half) ** 2) * g * g > Rmax * Rmax) continue;
      if (D[r] < 0 || nd < D[r]) { D[r] = nd; par[r] = q; heapPush(H, nd, r); }
    }
  }
  /* where the puffs go: a lattice over every place the dust reaches, thinned to what the device can draw */
  let L = lvl === 1 ? 3 : lvl > 0.5 ? 4 : 5, lat = [];
  for (;;) { lat = []; for (let j = 0; j < n; j += L) for (let i = 0; i < n; i += L) { const q = j * n + i; if (D[q] >= 0) lat.push(q); } if (lat.length * 2.4 <= 3200 * lvl * clamp(h / 120, 0.15, 1) || L > 14) break; L++; } /* a ten-storey block gets a cloud to match, a skyscraper the full one */
  lat.sort((a, c) => D[a] - D[c]);
  const Tf = Math.sqrt(2 * h / 8);
  CLOUDS.push({ b, x0, z0, g, n, half, D, par, occ, lat: Int32Array.from(lat), ptr: 0, L, t: -delay, Rmax, Hc0, gy0, foot, h,
    v0: clamp(6 + 0.13 * h, 8, 32), tau: 20, col: Math.round(clamp(h * 1.6, 30, 360) * lvl), colT: Tf + 14, colAcc: 0, colN: 0,
    hz: clamp(h / 600, 0.02, 0.3) / 30, cc: rr(0.58, 0.66), warm: rr(0.9, 0.96) });
}
function cloudPuff(c, q) {
  const n = c.n, i = q % n, j = (q / n) | 0, step = c.L * c.g, x = c.x0 + i * c.g + rr(-0.45, 0.45) * step, z = c.z0 + j * c.g + rr(-0.45, 0.45) * step;
  let a = q; for (let s = 0; s < 5 && c.par[a] >= 0; s++) a = c.par[a]; /* flow direction: from a few cells back along the path the dust took */
  let dx = i - a % n, dz = j - ((a / n) | 0); const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
  const Dm = c.D[q], f = Dm / c.Rmax, Hc = c.Hc0 * (0.5 + 0.5 * Math.exp(-f / 0.4)), v = c.v0 / (1 + c.t / c.tau), gy = W.H(x, z);
  const s1 = Math.max(step * 2.8, Hc * rr(1.3, 1.8)), sp = v * rr(0.35, 0.75), on = c.occ[q] === 1 ? 0.3 : 0, layers = Math.min(3, 1 + Math.floor(Hc / (step * 1.2))); /* over rooftops it rides higher */
  for (let l = 0; l < layers; l++) { const cc = c.cc * rr(0.94, 1.05), hy = layers > 1 ? (l + rr(0.15, 0.85)) / layers : rr(0.3, 0.55);
    SMK.spawn({ x: x + rr(-0.2, 0.2) * step, y: gy + Hc * (hy + on), z: z + rr(-0.2, 0.2) * step, vx: dx * sp, vy: rr(0.05, 0.4) + (1 - f) * 0.5, vz: dz * sp, drag: 0.4, life: rr(170, 300) * (1 - 0.3 * f),
      s0: s1 * rr(0.6, 0.75), s1, c0: [cc, cc * 0.98, cc * c.warm, rr(0.85, 0.95)], c1: [cc * 1.08, cc * 1.06, cc * 1.02 * c.warm, 0], tile: ri(0, 1), wind: 0.3, vrot: rr(-0.08, 0.08) }); }
  if (rnd() < 0.15 + 0.5 * (1 - f)) { const cc = c.cc * 1.04; SMK.spawn({ x: x + dx * step * 0.5, y: gy + Hc * rr(0.8, 1.2), z: z + dz * step * 0.5, vx: dx * sp * 1.2, vy: rr(0.4, 1.4), vz: dz * sp * 1.2, drag: 0.5, life: rr(80, 160),
    s0: s1 * 0.6, s1: s1 * rr(1.2, 1.6), c0: [cc, cc * 0.98, cc * c.warm, 0.8], c1: [cc * 1.06, cc * 1.04, cc * c.warm, 0], tile: ri(0, 1), wind: 0.4, vrot: rr(-0.1, 0.1) }); } /* the rolling head of the front, taller than the rest */
}
function updateClouds(dt) {
  for (let k = CLOUDS.length - 1; k >= 0; k--) {
    const c = CLOUDS[k]; c.t += dt; if (c.t < 0) continue;
    if (c.t < 30) STATE.haze = Math.min(1.4, STATE.haze + c.hz * dt);
    if (c.colN < c.col) { /* a dome of dust boiling up over the site, as high as the building was, swelling outward for the first half minute */
      c.colAcc += c.col / c.colT * dt; const R0 = Math.max(c.foot, c.h * 0.9);
      while (c.colAcc >= 1 && c.colN < c.col) { c.colAcc--; c.colN++; const u = c.colN / c.col, cc = c.cc * rr(0.92, 1.06), a = rr(0, 6.283), r = Math.pow(rnd(), 0.7) * (0.35 + 1.1 * u) * R0, ex = Math.cos(a), ez = Math.sin(a);
        SMK.spawn({ x: c.b.x + ex * r, y: c.gy0 + rr(0.08, 0.95) * c.h * (0.6 + 0.4 * (1 - u)), z: c.b.z + ez * r, vx: ex * rr(1, 4), vy: rr(0.5, 2.5), vz: ez * rr(1, 4), drag: 0.2, grav: -0.04,
          life: rr(180, 320), s0: clamp(c.h * rr(0.25, 0.4), 20, 120), s1: clamp(c.h * rr(0.6, 1.0), 40, 260), c0: [cc, cc * 0.98, cc * c.warm, rr(0.8, 0.92)], c1: [cc * 1.1, cc * 1.08, cc * c.warm, 0], tile: ri(0, 1), wind: 0.45, vrot: rr(-0.05, 0.05) }); }
    }
    const r = c.v0 * c.tau * Math.log(1 + c.t / c.tau), room = SMK.free() - 400;
    let m = 0; while (c.ptr < c.lat.length && c.D[c.lat[c.ptr]] <= r) { if (m < room) cloudPuff(c, c.lat[c.ptr]); c.ptr++; m += 3; }
    if (c.ptr >= c.lat.length && c.colN >= c.col) CLOUDS.splice(k, 1);
  }
}
export function cloudStats() { return CLOUDS.map((c) => ({ t: +c.t.toFixed(1), r: Math.round(c.v0 * c.tau * Math.log(1 + Math.max(0, c.t) / c.tau)), Rmax: Math.round(c.Rmax), lat: c.lat.length, ptr: c.ptr, col: c.colN + '/' + c.col })); }
function bigDust(p, s) {
  const n = Math.min(10, Math.ceil(s / 3));
  for (let i = 0; i < n; i++) SMK.spawn({ x: p.x + rr(-0.6, 0.6) * s, y: p.y + rr(0, 4), z: p.z + rr(-0.6, 0.6) * s, vx: rr(-4, 4), vy: rr(1, 5), vz: rr(-4, 4), life: rr(35, 90), s0: s * 0.6, s1: s * rr(2.2, 3.5), c0: [0.64, 0.58, 0.49, 0.5], c1: [0.7, 0.65, 0.57, 0], tile: ri(0, 1), drag: 0.35, grav: -0.05, wind: 1 });
  STATE.haze = Math.min(1.0, STATE.haze + 0.0015 * s);
}

/* =================== props: damage & behaviours =================== */
function propCenter(p, out) { return out.set(p.x, p.y + (p.t.veg ? p.sy * 0.6 : p.t.size[1] * p.sy * 0.5), p.z); }
function propToDebris(p, from, power = 1) {
  if (p.st >= 2) return; p.st = 3; p.box.dead = true; hideProp(p); STATE.destroyed++;
  const t = p.t, W0 = t.size[0] * p.sx, H0 = t.size[1] * p.sy, D0 = t.size[2] * p.sz, vol = W0 * H0 * D0;
  const near = camera.position.distanceTo(_v.set(p.x, p.y, p.z)) < 2400;
  if (t.name === 'dome' && near) { shatterDome(p, from, power); return; }
  const n = vol > 40 ? clamp(Math.round(vol / 6), 8, 34) : clamp(Math.round(vol / 1.6), 2, t.bigDebris ? 8 : 10);
  const col = _c.set(p.tint ?? t.deb).lerp(_lc.setRGB(0.5, 0.48, 0.45), 0.2);
  _v.set(p.x - from.x, 0, p.z - from.z).normalize();
  const cnt = near ? n : 1;
  for (let i = 0; i < cnt; i++) {
    const hx = Math.max(0.12, W0 / Math.cbrt(n) * rr(0.25, 0.5)), hy = Math.max(0.1, H0 / Math.cbrt(n) * rr(0.25, 0.5)), hz = Math.max(0.12, D0 / Math.cbrt(n) * rr(0.25, 0.5));
    _e.set(0, p.ry, 0); _q.setFromEuler(_e);
    const off = _v3.set(rr(-0.4, 0.4) * W0, rr(0.1, 0.9) * H0, rr(-0.4, 0.4) * D0).applyQuaternion(_q);
    spawnDebris(off.add(_t.set(p.x, p.y, p.z)), _ii.set(hx, hy, hz), _wn.copy(_v).multiplyScalar(rr(2, 12) * power).add(_v2.set(rr(-2, 2), rr(2, 8) * power, rr(-2, 2))), _ab.set(rr(-5, 5), rr(-5, 5), rr(-5, 5)), col);
  }
  if (vol > 20) { const h = clamp(vol / (W0 * D0) * 0.15, 0.3, 2.5); addRubble(p.x, p.z, W0, D0, h, col); }
  if (vol > 120) bigDust(_v3.set(p.x, p.y + 2, p.z), Math.min(30, Math.cbrt(vol) * 1.5));
  dustPuff(_v.set(p.x, p.y + 0.5, p.z), Math.max(1, Math.min(W0, 6) * 0.5));
}
const _ab = new V3();
function shatterDome(p, from, power) {
  const R = p.t.size[0] * p.sx * 0.5, cy = p.y + p.t.size[1] * p.sy * 0.25, col = _c.set(p.tint ?? p.t.deb), inner = _lc.setRGB(0.75, 0.72, 0.66);
  const N = 34; _v.set(p.x - from.x, 0, p.z - from.z).normalize();
  for (let i = 0; i < N; i++) {
    const th = rr(0, 6.283), ph = Math.acos(rr(0.05, 1)), dir = _ii.set(Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th));
    const q = new THREE.Quaternion().setFromUnitVectors(UP, dir);
    const pos = _v3.set(p.x + dir.x * R, cy + dir.y * R * 0.95, p.z + dir.z * R);
    const side = _wn.copy(_v).dot(dir) > 0 ? 1 : -0.4;
    spawnDebris(pos, _v2.set(R * rr(0.12, 0.22), rr(0.18, 0.35), R * rr(0.12, 0.22)), _t.set(dir.x * rr(1, 5) * side + _v.x * rr(2, 9) * power, rr(-2, 4), dir.z * rr(1, 5) * side + _v.z * rr(2, 9) * power), _ab.set(rr(-3, 3), rr(-3, 3), rr(-3, 3)), i % 4 ? col : inner, { q, trail: i < 4 });
  }
  addRubble(p.x, p.z, R * 1.6, R * 1.6, R * 0.25, col); bigDust(_v.set(p.x, cy, p.z), R * 1.4);
}
// a toppled tall structure breaks into segments along its length when it hits the ground
function shatterFallen(p) {
  const a = p.anim, L = a.L, t = p.t, w = Math.max(0.5, t.size[0] * p.sx * (t.core ? 0.35 : 0.8)), d = Math.max(0.5, t.size[2] * p.sz * (t.core ? 0.35 : 0.8));
  const k = clamp(Math.round(L / 2.6), 3, 16), ax = _ii.set(0, 1, 0).applyQuaternion(p.q), col = _c.set(p.tint ?? t.deb);
  hideProp(p); p.st = 3; p.box.dead = true; STATE.destroyed++;
  for (let s = 0; s < k; s++) {
    const pos = _v3.set(p.x, p.y, p.z).addScaledVector(ax, (s + 0.5) * L / k); pos.y = Math.max(pos.y, W.H(pos.x, pos.z) + Math.min(w, d) * 0.5);
    const q = p.q.clone().multiply(_fq.setFromEuler(_fe.set(rr(-0.25, 0.25), rr(-0.3, 0.3), rr(-0.25, 0.25))));
    spawnDebris(pos, _v2.set(w * 0.5 * rr(0.7, 1), L / k * 0.48, d * 0.5 * rr(0.7, 1)), _t.set(rr(-2, 2), rr(0.5, 3), rr(-2, 2)), _ab.set(rr(-1.5, 1.5), rr(-1.5, 1.5), rr(-1.5, 1.5)), col, { q });
    if (s % 2 === 0) dustPuff(pos, Math.max(1.5, w));
  }
}
function charProp(p, amount = 1) {
  p.char = Math.max(p.char, amount);
  if (p.t.veg) { colorProp(p, _c.setRGB(0.16, 0.13, 0.1), 1); colorProp(p, _c.setRGB(0.25, 0.22, 0.2), 0); return; }
  _c.set(p.tint ?? 0xffffff).lerp(_lc.setRGB(0.12, 0.11, 0.1), 0.85 * amount); colorProp(p, _c);
}
// waves: a floating prop rides the swell; what the water reaches is capsized, swept away or knocked down
const _eP = new THREE.Euler();
export function poseProp(p, dy, pitch, roll) { if (p.st >= 2) return; if (p.y0 === undefined) p.y0 = p.y; p.y = p.y0 + dy; _eP.set(pitch, p.ry, roll, 'YXZ'); p.q.setFromEuler(_eP); refreshProp(p); }
export function floodProp(p, f, from) {
  if (p.st >= 2) return; const t = p.t;
  if (t.veg) { if (f > 1.6) topple(p, from || new V3(p.x - 1, p.y, p.z), 1); return; }
  if (t.fixed || t.hp > 5000) return;
  if (t.sink || t.beh === 'wreck') wreckProp(p, from, 0.5); else if (t.beh === 'topple') topple(p, from || new V3(p.x - 1, p.y, p.z), 1); else if (f > 1.2 && t.hp < 400) propToDebris(p, from || new V3(p.x - 1, p.y, p.z), 0.6);
}
function wreckProp(p, from, s = 0.5) {
  if (p.st >= 2) return;
  if (p.t.car) { const c = propCenter(p, new V3()), col = new THREE.Color(p.tint ?? 0x888888), o = { p: new V3(p.x, p.y, p.z), yaw: p.ry, size: [p.t.size[0] * p.sx, p.t.size[1] * p.sy, p.t.size[2] * p.sz], color: col, from: from ? from.clone() : c.clone().setY(c.y - 1), power: s * 1.2, kind: p.t.car };
    if (s > 0.85) { p.st = 3; p.box.dead = true; hideProp(p); STATE.destroyed++; breakVehicle(Object.assign(o, { full: true })); if (rnd() < 0.5 + INC) ignite(c.x, p.y + 0.4, c.z, clamp(p.t.size[0] * p.sx * 0.5, 0.8, 2.2), rr(40, 100), null); if (FX.explode && p.t.boom && rnd() < 0.5) FX.explode(c, 1, 'veh'); return; }
    breakVehicle(o); }
  p.st = 2; STATE.destroyed++;
  const fire = rnd() < catches(p.t, INC, 1); charProp(p, fire ? 1 : 0.35); /* a wreck that did not burn keeps its paint under the dust */
  _e.set(rr(-0.08, 0.08), p.ry + rr(-0.15, 0.15), rr(-0.1, 0.1)); p.q.setFromEuler(_e); p.sy *= 0.9; refreshProp(p);
  const c = propCenter(p, _v);
  if (fire) ignite(c.x, c.y + 0.5, c.z, clamp(p.t.size[0] * p.sx * 0.55, 0.8, 2.5), rr(40, 110), p); else ignite(c.x, c.y + 0.5, c.z, 0.5, rr(3, 6), null, { noFlame: true, wisp: true, smolder: rr(6, 14) });
  if (p.t.sink) SINKP.push({ p, t: 0 });
  if (p.t.boom && rnd() < p.t.boom) QUEUE.push({ t: rr(0.6, 4), fn: () => { if (FX.explode) FX.explode(propCenter(p, new V3()), 1.2, 'veh'); blast(propCenter(p, new V3()), 4, { power: 0.7, secondary: true }); } });
}
function topple(p, from, power = 1) {
  if (p.st >= 1 && p.anim) return; p.st = 1; p.box.dead = true;
  _v.set(p.x - from.x, 0, p.z - from.z); if (_v.lengthSq() < 0.01) _v.set(rr(-1, 1), 0, rr(-1, 1)); _v.normalize();
  const L = p.t.veg ? p.sy : p.t.size[1] * p.sy;
  p.anim = { ax: new V3(_v.z, 0, -_v.x), th: 0, w: rr(0.3, 1.2) * power + 0.15, L, q0: p.q.clone(), done: false, bounce: 0 };
  ANIM.push(p); STATE.destroyed++;
}
function updateAnim(dt) {
  for (let i = ANIM.length - 1; i >= 0; i--) {
    const p = ANIM[i], a = p.anim;
    const alpha = 1.5 * 9.81 / Math.max(1.5, a.L) * Math.sin(Math.max(a.th, 0.02));
    a.w += alpha * dt; a.th += a.w * dt;
    const lim = Math.PI / 2 - 0.05 - Math.max(0, (W.H(p.x - a.ax.z * a.L * 0.8, p.z + a.ax.x * a.L * 0.8) - p.y) / a.L);
    if (a.th >= lim) {
      a.th = lim; a.w = -a.w * 0.25; a.bounce++;
      if (a.bounce === 1) { dustPuff(_v.set(p.x - a.ax.z * a.L * 0.7, p.y + 0.5, p.z + a.ax.x * a.L * 0.7), clamp(a.L * 0.15, 1, 5));
        if (p.fm && !p.leafless) { const ex = p.x - a.ax.z * a.L * 0.72, ez = p.z + a.ax.x * a.L * 0.72, cr = crownR(p); leafBurst(ex, W.H(ex, ez) + cr * 0.5, ez, cr, 34, p, null); litter(ex, ez, cr * 1.5, p); p.thin = Math.min(2, (p.thin || 0) + 1); leafWrite(p); } if (a.L > 15 && FX.boom) FX.boom(_v, 0.4); if (!p.t.veg && a.L > 6) { shatterFallen(p); a.done = true; ANIM.splice(i, 1); continue; } }
      if (a.bounce > 2 || Math.abs(a.w) < 0.2) { a.done = true; ANIM.splice(i, 1); }
    }
    _q.setFromAxisAngle(a.ax, a.th); p.q.copy(_q).multiply(a.q0); refreshProp(p);
  }
}
function hitProp(p, from, R, d, power, inc = 0) {
  if (p.st >= 2) return;
  if (p.tag === 'bridge' && power < 0.8) return; // a bridge shrugs off anything light: only heavy shells, bombs and missiles tell on it, and several of them
  if (p.t.fixed) { if (power > 1.5 && !p.char) charProp(p, 0.5); return; }
  const t = p.t, dmg = power * 120 * clamp(1 - d / (R * 2.2), 0, 1), close = clamp(1.15 - d / R, 0, 1); INC = inc;
  if (t.veg || (t.flora && !SPECIES[t.flora].shrub)) { // a tree: felled close in, stripped of part of its crown further out; it burns only if something really sets it alight
    if (p.st >= 1) return;
    if (d < R * 0.75 || (!t.veg && dmg > p.hp * 2.5)) fellTree(p, from, power, close, inc, d < Math.max(1.3, R * 0.36));
    else { if (d < R * 2.4) stripCrown(p, d < R * 1.4 ? 2 : 1, from); if (rnd() < catches(t, inc, close)) ignite(p.x, p.y + treeH(p) * 0.8, p.z, t.veg === 'palm' ? 1.1 : 1.3, rr(25, 60), p); }
    return;
  }
  p.hp -= dmg;
  if (t.flora) { // a bush, a stretch of hedge: torn up by the blast, thinned by a near one
    if (p.hp > 0) { stripCrown(p, 1, from); if (rnd() < catches(t, inc, close)) { const c = propCenter(p, _v); ignite(c.x, c.y, c.z, 0.9, rr(20, 50), p); } return; }
    if (rnd() < catches(t, inc, close)) { p.st = 2; const c = propCenter(p, _v); ignite(c.x, c.y, c.z, clamp(t.size[0] * p.sx * 0.45, 0.7, 2), rr(30, 70), p); } else shredShrub(p, from, power);
    return;
  }
  if (p.hp > 0 && (t.beh === 'fracture' || t.beh === 'topple') && !p.weakT && p.hp < (p.hp0 || t.hp) * 0.5 && Math.max(...t.size) * Math.max(p.sx, p.sy, p.sz) > 6) { const k = 1 - p.hp / ((p.hp0 || t.hp) * 0.5); if (rnd() < 0.25 + 0.6 * k) { p.weakT = rr(3, 22) * (1.2 - k * 0.6); p.weakFrom = from.clone(); WEAKP.push(p); } }
  if (p.hp > 0) { if (t.flam && d < R * 1.4 && t.beh !== 'explode' && rnd() < catches(t, inc, close)) { const c = propCenter(p, _v); ignite(c.x, c.y, c.z, 0.9, rr(20, 50), p); } return; }
  const beh = t.beh;
  if (beh === 'wreck') wreckProp(p, from, power * clamp(1.5 - d / R, 0.2, 1.5));
  else if (beh === 'topple') topple(p, from, power);
  else if (beh === 'explode') { const c = propCenter(p, new V3()); if (t.ammo && FX.ammo) FX.ammo(p, c); propToDebris(p, from, 1.2); if (FX.explode) FX.explode(c, clamp((t.blast || 4) / 4, 0.8, 6), 'veh'); QUEUE.push({ t: 0.08, fn: () => blast(c, t.blast || 4, { power: 1, secondary: true, inc: t.ammo ? 0.15 : 0.7 }) }); ignite(c.x, W.H(c.x, c.z) + 0.5, c.z, clamp((t.blast || 4) / 5, 0.8, 5), rr(60, 160), null); }
  else if (beh === 'burn') { if (d < R * 0.7 || rnd() > catches(t, inc, Math.max(close, 0.5))) propToDebris(p, from, power); else { p.st = 2; const c = propCenter(p, _v); ignite(c.x, c.y, c.z, clamp(t.size[0] * p.sx * 0.45, 0.7, 2), rr(30, 70), p); } }
  else propToDebris(p, from, power);
}

/* =================== trees: broken, stripped, scattered =================== */
const treeH = (p) => (p.t.vs ? p.sy * p.t.vs[1] : p.sy), treeW = (p) => (p.t.vs ? p.sx * p.t.vs[0] : p.sx), crownR = (p) => { const S = SPECIES[p.t.flora]; return S.shrub ? p.t.size[0] * p.sx * 0.5 : treeW(p) / S.wf * S.W; };
let FGROUP = null, LITTER = null, STUMPS = null; const TOPP = new Map(), TOPF = [];
const _lf = new THREE.Color();
// leaves in the air: torn off by a blast, a splinter, a fall. They come down slowly and drift with the wind
function leafBurst(x, y, z, r, n, p, push) {
  const cd = camera.position.distanceToSquared(_v3.set(x, y, z)); if (cd > 2200 * 2200) return; if (cd > 700 * 700) n = Math.ceil(n * 0.35);
  const lr = p && p.lr ? p.lr : 1, lg = p && p.lg ? p.lg : 1, lb = p && p.lb ? p.lb : 1;
  for (let i = 0; i < n; i++) { rdir(_v2); const k = rr(0.55, 1.2), br = rnd() < 0.12, c = br ? [0.3 * k, 0.24 * k, 0.1 * k] : [0.13 * k * lr, 0.24 * k * lg, 0.06 * k * lb], sz = rr(0.06, 0.13), v = rr(0.5, 5);
    SMK.spawn({ x: x + _v2.x * r * rnd(), y: y + _v2.y * r * rnd() * 0.7, z: z + _v2.z * r * rnd(), vx: _v2.x * v + (push ? push.x * rr(1, 5) : 0), vy: Math.abs(_v2.y) * v * 0.6 + rr(-0.5, 2.5), vz: _v2.z * v + (push ? push.z * rr(1, 5) : 0), life: rr(2.5, 6.5), s0: sz, s1: sz, c0: [c[0], c[1], c[2], 1], c1: [c[0], c[1], c[2], 0.35], tile: 3, drag: 1.7, grav: 3, wind: 1.7 }); }
}
// leaves and twigs left on the ground
function litter(x, z, r, p) {
  if (!FGROUP || (W.hasWater && W.H(x, z) < 0.2)) return;
  if (!LITTER) { const g = new THREE.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2); const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ map: tex('litter'), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5, roughness: 1 }), 600); m.count = 0; m.frustumCulled = false; m.receiveShadow = true; m.renderOrder = 1; m.userData = {}; m.setColorAt(0, _lf.setRGB(1, 1, 1)); FGROUP.add(m); LITTER = { mesh: m, n: 0 }; }
  const i = LITTER.n % 600; LITTER.n++; _e.set(0, rr(0, 6.28), 0); _q.setFromEuler(_e); _m.compose(_v3.set(x, W.H(x, z) + 0.1, z), _q, _s.set(r * 2, 1, r * 2));
  const k = rr(0.8, 1.1); LITTER.mesh.setMatrixAt(i, _m); LITTER.mesh.setColorAt(i, _lf.setRGB(k * (p && p.lr ? p.lr : 1), k * (p && p.lg ? p.lg : 1), k * (p && p.lb ? p.lb : 1))); LITTER.mesh.count = Math.min(600, LITTER.n); LITTER.mesh.instanceMatrix.needsUpdate = true; LITTER.mesh.instanceColor.needsUpdate = true;
}
// a near blast, a hail of splinters or a fall takes part of the crown away: one step thins it, two leave little, three leave it bare
function stripCrown(p, lv, from, quiet) {
  if (!p.fm || p.leafless || p.st >= 2) return; const was = p.thin || 0; if (was >= 2 && lv < 2) return;
  if (was + lv >= 3 && !SPECIES[p.t.flora].shrub) { p.leafless = true; p.thin = 2; } else p.thin = Math.min(2, was + lv);
  leafWrite(p); if (quiet) return;
  const shrub = SPECIES[p.t.flora].shrub, H = shrub ? p.t.size[1] * p.sy : treeH(p), cy = p.y + (shrub ? H * 0.5 : H * 0.66), cr = crownR(p) * 0.9;
  if (from) _v2.set(p.x - from.x, 0, p.z - from.z).normalize(); else _v2.set(0, 0, 0);
  const px = _v2.x, pz = _v2.z; leafBurst(p.x, cy, p.z, cr, shrub ? 10 * lv : 26 * lv, p, from ? { x: px, z: pz } : null);
  litter(p.x + px * cr * 0.6, p.z + pz * cr * 0.6, cr * (shrub ? 1.1 : 1.25), p);
}
function shredShrub(p, from, power) { // a bush or a hedge torn up: leaves in the air and on the ground, a few sticks thrown about
  if (p.st >= 2) return; const c = propCenter(p, new V3()); p.st = 3; p.box.dead = true; hideProp(p); STATE.destroyed++;
  _v2.set(p.x - from.x, 0, p.z - from.z).normalize(); const px = _v2.x, pz = _v2.z, w = p.t.size[0] * p.sx * 0.5;
  leafBurst(c.x, c.y, c.z, w, 16 + w * 6, p, { x: px, z: pz }); litter(c.x + px * 1.2, c.z + pz * 1.2, w * 1.3 + 0.6, p);
  if (camera.position.distanceToSquared(c) < 900 * 900) for (let i = 0; i < 3; i++) spawnDebris(_t.set(c.x + rr(-1, 1) * w, c.y, c.z + rr(-1, 1) * w), _ii.set(0.03, rr(0.25, 0.6), 0.03), _wn.set(px * rr(2, 8) * power + rr(-2, 2), rr(2, 7), pz * rr(2, 8) * power + rr(-2, 2)), _ab.set(rr(-8, 8), rr(-8, 8), rr(-8, 8)), _c.setRGB(0.3, 0.24, 0.17));
}
function stumpAt(x, y, z, rad, h, ry) {
  if (!FGROUP) return;
  if (!STUMPS) { const T = floraStump(), m = new THREE.InstancedMesh(T.geo, T.mat, 700); m.customDepthMaterial = T.depth; m.count = 0; m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true; m.userData = {}; m.setColorAt(0, _lf.setRGB(1, 1, 1)); FGROUP.add(m); STUMPS = { mesh: m, n: 0 }; }
  const i = STUMPS.n % 700; STUMPS.n++; _e.set(rr(-0.05, 0.05), ry, rr(-0.05, 0.05)); _q.setFromEuler(_e); _m.compose(_v3.set(x, y, z), _q, _s.set(rad, h, rad)); STUMPS.mesh.setMatrixAt(i, _m); STUMPS.mesh.setColorAt(i, _lf.setRGB(1, 1, 1)); STUMPS.mesh.count = Math.min(700, STUMPS.n); STUMPS.mesh.instanceMatrix.needsUpdate = true; STUMPS.mesh.instanceColor.needsUpdate = true;
}
// how a tree goes down: thrown over whole, snapped so that the top comes down hinged on the stump, or blown apart into lengths of trunk
function fellTree(p, from, power, close, inc, pit) {
  if (p.st >= 1) return; const t = p.t, fire = rnd() < catches(t, inc, close), H = treeH(p);
  if (!p.fm || t.veg === 'palm') { topple(p, from, power * clamp(0.4 + close, 0.4, 1.5)); if (fire) ignite(p.x, p.y + H * 0.8, p.z, t.veg === 'palm' ? 1.1 : 1.4, rr(25, 60), p); return; }
  const mode = pit || (close > 0.6 && power >= 0.45) ? 2 : rnd() < 0.3 + 0.55 * close ? 1 : 0;
  if (mode === 0) { topple(p, from, power * (0.5 + close)); if (fire) ignite(p.x, p.y + H * 0.8, p.z, 1.4, rr(25, 60), p); return; }
  breakTree(p, from, power, mode, fire, pit);
}
function breakTree(p, from, power, mode, fire, pit) { // pit: the tree stood where the crater now is, so nothing of it is left standing
  const sp = p.t.flora, S = SPECIES[sp], T = floraTop(sp), H = treeH(p), cutH = T.cut * H, rad = Math.max(0.08, S.r0 * H * 1.05), cr = crownR(p);
  _v2.set(p.x - from.x, 0, p.z - from.z); if (_v2.lengthSq() < 0.01) _v2.set(rr(-1, 1), 0, rr(-1, 1)); _v2.normalize(); const dx = _v2.x, dz = _v2.z;
  const near = camera.position.distanceToSquared(_v3.set(p.x, p.y, p.z)) < 1800 * 1800, thin = p.thin || 0, lr = p.lr, lg = p.lg, lb = p.lb, bare = p.leafless;
  p.st = 3; p.box.dead = true; hideProp(p); STATE.destroyed++;
  if (!pit) stumpAt(p.x, p.y - 0.05, p.z, rad, cutH * rr(0.72, 0.86), p.ry);
  SMK.spawn({ x: p.x, y: p.y + cutH, z: p.z, vx: dx * 2, vy: 1.5, vz: dz * 2, life: rr(2, 4), s0: rad * 3, s1: rad * 14 + 2, c0: [0.72, 0.64, 0.48, 0.5], c1: [0.74, 0.68, 0.56, 0], tile: ri(0, 1), drag: 1, wind: 1 }); /* a puff of pale sawdust where the wood tears */
  if (near) for (let i = 0; i < 4; i++) spawnDebris(_t.set(p.x + rr(-1, 1) * rad, p.y + cutH + rr(0, 0.5), p.z + rr(-1, 1) * rad), _ii.set(0.03, rr(0.12, 0.4), 0.05), _wn.set(dx * rr(3, 10) + rr(-3, 3), rr(3, 9), dz * rr(3, 10) + rr(-3, 3)), _ab.set(rr(-12, 12), rr(-12, 12), rr(-12, 12)), _c.setRGB(0.82, 0.7, 0.48));
  if (mode === 1) { // snapped: the top comes over, turning on the stump, until the crown is on the ground
    let P = TOPP.get(sp); if (!P) { const m = new THREE.InstancedMesh(T.geo, T.mat, 14); m.customDepthMaterial = T.depth; m.castShadow = true; m.receiveShadow = Q.level !== 'bassa'; m.frustumCulled = false; m.count = 0; m.userData = {}; for (let i = 0; i < 14; i++) { m.setMatrixAt(i, ZERO_M); m.setColorAt(i, _lf.setRGB(1, 1, 1)); } if (FGROUP) FGROUP.add(m); P = { mesh: m, n: 0 }; TOPP.set(sp, P); }
    const i = P.n % 14; P.n++; P.mesh.count = Math.min(14, P.n); const L = H * (1 - T.cut);
    for (let k = TOPF.length - 1; k >= 0; k--) if (TOPF[k].m === P.mesh && TOPF[k].i === i) TOPF.splice(k, 1);
    TOPF.push({ m: P.mesh, i, x: p.x, y: p.y + cutH, z: p.z, q0: p.q.clone(), sx: treeW(p), sy: H, sz: p.t.vs ? p.sz * p.t.vs[0] : p.sz, ax: new V3(dz, 0, -dx), th: 0.04, w: rr(0.25, 0.7) * power + 0.2, lim: Math.acos(clamp((cr * 0.45 - cutH) / (L * 0.72), -0.85, 0.2)), L, cr, bounce: 0, thin, bare, lr, lg, lb, dx, dz, fire });
  } else { // blown apart: lengths of trunk and broken boughs thrown out, the leaves in the air
    if (near) { const nl = H > 9 ? 3 : 2; for (let i = 0; i < nl; i++) { const len = H * rr(0.09, 0.15); spawnDebris(_t.set(p.x + dx * i, p.y + cutH + H * 0.16 * (i + 0.6), p.z + dz * i), _ii.set(rad * 0.8, len, rad * 0.8), _wn.set(dx * rr(3, 9) * power + rr(-2, 2), rr(3, 8), dz * rr(3, 9) * power + rr(-2, 2)), _ab.set(rr(-4, 4), rr(-2, 2), rr(-4, 4)), _c.setRGB(S.bark[0] * 0.8, S.bark[1] * 0.8, S.bark[2] * 0.8)); }
      for (let i = 0; i < 6; i++) spawnDebris(_t.set(p.x + rr(-1, 1) * cr * 0.6, p.y + H * rr(0.45, 0.85), p.z + rr(-1, 1) * cr * 0.6), _ii.set(0.05, rr(0.4, 1.1), 0.05), _wn.set(dx * rr(2, 11) * power + rr(-4, 4), rr(2, 9), dz * rr(2, 11) * power + rr(-4, 4)), _ab.set(rr(-7, 7), rr(-7, 7), rr(-7, 7)), _c.setRGB(S.bark[0] * 0.75, S.bark[1] * 0.75, S.bark[2] * 0.75)); }
    if (!bare) { leafBurst(p.x, p.y + H * 0.66, p.z, cr, Math.round(70 * (1 - thin * 0.3)), p, { x: dx, z: dz }); litter(p.x + dx * cr * 0.8, p.z + dz * cr * 0.8, cr * 1.6, p); if (H > 8) litter(p.x + dx * cr * 2.2 + rr(-2, 2), p.z + dz * cr * 2.2 + rr(-2, 2), cr * 1.1, p); }
    if (fire) ignite(p.x + dx * 2, W.H(p.x + dx * 2, p.z + dz * 2) + 0.4, p.z + dz * 2, 0.9, rr(20, 45), null);
  }
}
function updateTops(dt) {
  for (let n = TOPF.length - 1; n >= 0; n--) {
    const a = TOPF[n]; a.w += 1.5 * 9.81 / Math.max(1.5, a.L) * Math.sin(Math.max(a.th, 0.05)) * dt; a.th += a.w * dt;
    if (a.th >= a.lim) { a.th = a.lim; a.w = -a.w * 0.22; a.bounce++;
      if (a.bounce === 1) { // the crown hits the ground: part of it stays there as leaves and broken twigs
        const ex = a.x + a.dx * a.L * 0.75, ez = a.z + a.dz * a.L * 0.75, ey = W.H(ex, ez); dustPuff(_v.set(ex, ey + 0.4, ez), clamp(a.L * 0.14, 0.8, 3));
        if (!a.bare) { leafBurst(ex, ey + a.cr * 0.5, ez, a.cr, 36, a, null); litter(ex, ez, a.cr * 1.5, a); a.thin = Math.min(2, a.thin + 1); }
        if (a.L > 12 && FX.boom) FX.boom(_v, 0.3);
        if (a.fire) ignite(ex, ey + 0.5, ez, 1.1, rr(25, 55), null); }
      if (a.bounce > 2 || Math.abs(a.w) < 0.15) { TOPF.splice(n, 1); a.done = true; } }
    _q.setFromAxisAngle(a.ax, a.th).multiply(a.q0); _m.compose(_v.set(a.x, a.y, a.z), _q, _s.set(a.sx, a.sy, a.sz)); a.m.setMatrixAt(a.i, _m);
    a.m.setColorAt(a.i, a.bare ? _neg : _lf.setRGB(a.lr + 2 * a.thin, a.lg, a.lb)); a.m.instanceMatrix.needsUpdate = true; a.m.instanceColor.needsUpdate = true;
  }
}

/* =================== the blast wave, the splinters =================== */
// The front leaves the charge several times faster than sound and slows to it within a few lengths of the fireball:
// the radius it has reached after t seconds, for a blast whose heavy damage ends at R
export const waveR = (t, R) => 343 * t + 2.2 * R * (1 - Math.exp(-t * 467.7 / R));
const WAVES = [];
function startWave(p, R, power, inc) {
  const Rw = Math.min(Math.max(280, R * 3), R * 6.5), list = [];
  W.grid.query(p.x - Rw, p.z - Rw, p.x + Rw, p.z + Rw, (b) => { const d = distToBox(p, b); if (d > R * 0.9 && d < Rw) list.push([d, b]); });
  if (!list.length) return; list.sort((a, b) => a[0] - b[0]);
  WAVES.push({ p: p.clone(), R, power, inc, t: 0, list, i: 0 });
}
function updateWaves(dt) {
  for (let s = WAVES.length - 1; s >= 0; s--) {
    const S = WAVES[s]; S.t += dt; const r = waveR(S.t, S.R); let work = 0;
    while (S.i < S.list.length && S.list[S.i][0] <= r && work < 70) {
      const [d, b] = S.list[S.i++]; work++; if (b.dead) continue; const P = S.power * Math.pow(S.R / Math.max(d, S.R), 1.8); // what is left of the pressure at this distance
      if (b.k === 'b') { const B = b.ref; if (P > 0.02) blastMark(B, S.p, clamp(P * 1.15, 0.03, 1)); }
      else if (b.k === 'p') { const pr = b.ref, t = pr.t; if (pr.st >= 1 || d <= S.R * 2.2) continue; // nearer than that the blast itself has already dealt with it
        if (pr.fm) { if (P > 0.06 && rnd() < P * 2.4) stripCrown(pr, 1, S.p); else if (P > 0.02 && rnd() < 0.5) leafBurst(pr.x, pr.y + treeH(pr) * 0.66, pr.z, 1.5, 4, pr, null); }
        else if (!t.veg && !t.fixed && P * 60 > pr.hp * 0.5) { pr.hp -= P * 60; if (pr.hp <= 0) hitProp(pr, S.p, 1, 0, 0.3, 0); } }
    }
    if (S.i >= S.list.length) WAVES.splice(s, 1);
  }
}
// a face of a building swept by a blast wave: windows go, plaster comes off; the harder the blow the more
export function blastMark(B, from, amt) {
  if (!(B.idx >= 0) || B.st !== 'intact') return; const S = BSETS[B.kind]; if (!S || !S.mesh || !S.mesh.userData.aBlast) return;
  const dx = from.x - B.x, dz = from.z - B.z, side = Math.abs(dx) / B.w > Math.abs(dz) / B.d ? (dx > 0 ? 0 : 1) : (dz > 0 ? 2 : 3), u = S.mesh.userData, A = u.aBlast.array, o = B.idx * 4;
  const get = (k) => (k === 3 ? 1 - A[o + 3] : A[o + k]), set = (k, v) => { A[o + k] = k === 3 ? 1 - v : v; };
  const old = get(side), now = Math.min(1, old + amt * (1 - old * 0.5)); if (now - old < 0.012) return;
  set(side, now); for (let k = 0; k < 4; k++) if ((k >> 1) !== (side >> 1)) set(k, Math.min(1, get(k) + amt * 0.25));
  if (u.b0 === undefined || u.b0 > B.idx) u.b0 = B.idx; if (u.b1 === undefined || u.b1 < B.idx) u.b1 = B.idx; DIRTY.add(S.mesh);
  if (camera.position.distanceToSquared(_v3.set(B.x, B.y + B.h * 0.5, B.z)) > 1300 * 1300) return;
  const wide = side < 2 ? B.d : B.w, n = Math.round(clamp((now - old) * wide * Math.min(B.h, 40) * 0.22, 3, 34)), ox = side === 0 ? 1 : side === 1 ? -1 : 0, oz = side === 2 ? 1 : side === 3 ? -1 : 0;
  for (let i = 0; i < n; i++) { // glass and plaster come down the face
    const along = rr(-0.46, 0.46) * wide, x = side < 2 ? B.x + ox * (B.w / 2 + 0.25) : B.x + along, z = side < 2 ? B.z + along : B.z + oz * (B.d / 2 + 0.25), y = B.y + rr(1.4, Math.max(2, B.h - 0.6));
    for (let k = 0; k < 3; k++) SMK.spawn({ x: x + rr(-0.5, 0.5), y: y + rr(-0.4, 0.4), z: z + rr(-0.5, 0.5), vx: ox * rr(0.5, 3.5) + rr(-0.6, 0.6), vy: rr(-1, 1.5), vz: oz * rr(0.5, 3.5) + rr(-0.6, 0.6), life: rr(1.2, 2.6), s0: rr(0.04, 0.09), s1: 0.04, c0: [0.72, 0.8, 0.84, 1], c1: [0.72, 0.8, 0.84, 0.9], tile: 3, drag: 0.2, grav: 9.8 });
    if (i % 3 === 0) SMK.spawn({ x, y, z, vx: ox * rr(0.5, 2), vy: rr(-0.6, 0.2), vz: oz * rr(0.5, 2), life: rr(3, 7), s0: 0.6, s1: rr(2.5, 4.5), c0: [0.7, 0.67, 0.6, 0.32], c1: [0.72, 0.69, 0.63, 0], tile: ri(0, 1), drag: 0.8, grav: 0.6, wind: 0.8 }); }
  if (B.roof && now - old > 0.12) { const pr = B.roof.find((q) => q.st < 2 && q.t.roofKind !== undefined); // tiles shaken loose slide off the eave on the side that took the wave
    if (pr) { const nt = Math.round(clamp((now - old) * wide * 0.9, 2, 12)), col = new THREE.Color(pr.t.deb ?? 0x8a3a2a); for (let i = 0; i < nt; i++) { const along = rr(-0.48, 0.48) * wide;
      _v.set(side < 2 ? B.x + ox * (B.w / 2 + 0.35) : B.x + along, B.y + B.h + rr(0, 0.5), side < 2 ? B.z + along : B.z + oz * (B.d / 2 + 0.35));
      spawnDebris(_v, _v2.set(rr(0.1, 0.17), 0.012, rr(0.14, 0.2)), _v3.set(ox * rr(0.4, 2.2) + rr(-0.4, 0.4), rr(-0.5, 1.2), oz * rr(0.4, 2.2) + rr(-0.4, 0.4)), new THREE.Vector3(rr(-7, 7), rr(-7, 7), rr(-7, 7)), col, { life: rr(14, 30) }); } } }
  if (FX.glass) FX.glass(_v3.set(B.x + ox * B.w / 2, B.y + Math.min(B.h, 12) * 0.5, B.z + oz * B.d / 2), now - old);
}
// splinters: a shell throws them much further than its blast reaches. Each is followed until it meets the ground, a wall, a tree or a thing
function fragments(p, R, power) {
  const cd = camera.position.distanceTo(p); if (cd > 3200) return;
  const n = Math.round(clamp(8 + 5 * R * Math.sqrt(power), 10, cd > 1300 ? 14 : 42));
  for (let k = 0; k < n; k++) {
    const a = rr(0, 6.283), el = rr(-0.1, 0.5) * (rnd() < 0.7 ? 0.45 : 1), ce = Math.cos(el), dx = Math.cos(a) * ce, dy = Math.sin(el), dz = Math.sin(a) * ce, range = R * rr(3, 8) + 6;
    for (let q = R * 0.9 + 0.8; q < range; q += 1.7) {
      const x = p.x + dx * q, y = p.y + 0.6 + dy * q - 0.0009 * q * q, z = p.z + dz * q, g = W.H(x, z);
      if (y < g + 0.05) { if (cd < 1500 && rnd() < 0.55 && !(W.hasWater && g < 0.2)) SMK.spawn({ x, y: g + 0.15, z, vx: dx * 1.5, vy: rr(1, 2.6), vz: dz * 1.5, life: rr(0.8, 1.8), s0: 0.2, s1: rr(0.9, 1.6), c0: [0.56, 0.5, 0.42, 0.5], c1: [0.6, 0.55, 0.47, 0], tile: ri(0, 1), drag: 1.5 }); break; }
      const b = W.grid.hit(x, y, z, testHit); if (!b) continue;
      if (b.k === 'b') { if (FX.fragMark) FX.fragMark(_v3.set(x, y, z), b.ref, _v2.set(dx, dy, dz), power); }
      else { const P = b.ref, t = P.t;
        if (t.veg || t.flora) { if (cd < 1200) { leafBurst(x, y, z, 0.5, 4, P, null); SMK.spawn({ x, y, z, vx: -dx, vy: 0.6, vz: -dz, life: rr(0.8, 1.6), s0: 0.15, s1: 0.8, c0: [0.62, 0.55, 0.42, 0.5], c1: [0.64, 0.58, 0.46, 0], tile: ri(0, 1), drag: 1.5 }); }
          P.fragN = (P.fragN || 0) + 1; if (P.fragN >= 3 && !(P.thin > 0)) stripCrown(P, 1, p, cd > 900); }
        else if (!t.fixed && P.st < 2) { P.hp -= 16 + 26 * power; if (cd < 1500) ADD.spawn({ x, y, z, vx: -dx * rr(2, 6), vy: rr(1, 5), vz: -dz * rr(2, 6), life: rr(0.15, 0.4), s0: 0.16, s1: 0.04, c0: [8, 5, 2, 1], c1: [3, 1, 0.2, 0], tile: 3, grav: 9.8 }); if (P.hp <= 0) hitProp(P, p, 1, 0, 0.35, 0); } }
      break;
    }
  }
}

/* =================== fire & smoke =================== */
// A fire needs something that burns and something that lights it. Blast and splinters light almost nothing: green wood is half water,
// masonry does not burn. What starts fires is burning fuel — incendiaries, a vehicle's tank, a depot — on dry or oily things.
export const FIRECOND = { dry: 0.25, wet: 0 }; // set by the game for each map: how parched the country is (0 lush … 1 dry season), and rain or snow on the ground
export function setFireCond(dry, wet) { FIRECOND.dry = clamp(dry, 0, 1); FIRECOND.wet = clamp(wet, 0, 1); }
const TINDER = { haystack: 1, tent: 1, market_awning: 1, hut: 1, stall: 1 };
let INC = 0; // how incendiary the blow being worked out is: 0 a shell, 1 napalm
// chance that a thing takes fire. inc: burning fuel thrown on it (0 … 1); close: 1 inside the fireball … 0 at its edge
function catches(t, inc, close) {
  const dry = FIRECOND.dry; let p;
  if (t.flora || t.veg) p = t.flora === 'dead' || t.name === 'stump' ? 0.02 * (0.5 + dry) * close + 0.75 * inc : (0.002 + 0.025 * dry * dry * dry) * close + inc * (0.3 + 0.55 * dry); // green wood does not light from a shell burst; in a parched country, once in a long while
  else if (t.beh === 'explode') p = 1;
  else if (TINDER[t.name]) p = 0.12 * close + 0.9 * inc;
  else if (t.beh === 'wreck') p = t.flam >= 0.9 ? 0.5 * close + 0.9 * inc : (0.3 * close + 0.7 * inc) * (t.flam || 0) / 0.7;
  else p = (0.06 * close + 0.75 * inc) * (t.flam || 0);
  return p * (1 - 0.75 * FIRECOND.wet);
}
// chance, every couple of seconds, that a fire passes to a neighbour
function spreads(t) {
  const dry = FIRECOND.dry; let p;
  if (t.flora || t.veg) p = t.flora === 'dead' ? 0.05 : 0.03 * dry * dry * dry;
  else if (t.beh === 'explode') p = 0.15; else if (TINDER[t.name]) p = 0.12; else if (t.beh === 'wreck') p = 0.02; else p = 0.035 * (t.flam || 0);
  return p * (1 - 0.8 * FIRECOND.wet);
}
export function ignite(x, y, z, s, dur, ref, o = {}) {
  if (ref) { if (ref.burning) return; ref.burning = true; }
  const active = FIRES.filter((f) => f.t < f.dur).length;
  FIRES.push({ x, y, z, s, t: active > (Q.level === 'bassa' ? 25 : 80) ? dur : 0, dur, smolder: o.smolder ?? rr(180, 420), ref, af: 0, as: 0, sp: rr(0, 1.5), noFlame: !!o.noFlame, wisp: !!o.wisp, blk: o.black ?? (o.wisp ? 0 : o.bld ? 1 : ref && ref.t ? (ref.t.veg || ref.t.flora ? 0.3 : ref.t.beh === 'wreck' || ref.t.beh === 'explode' || ref.t.car ? 1 : 0.55) : 1), bld: o.bld || null, climb: o.bld ? rr(50, 120) : 0, gen: o.gen || 0 });
}
function updateFires(dt) {
  let active = 0;
  const budget = clamp(SMK.free() / 1500, 0.15, 1);
  for (let i = FIRES.length - 1; i >= 0; i--) {
    const f = FIRES[i]; f.t += dt;
    const burning = f.t < f.dur, k = burning ? Math.min(1, f.t / 2) * (f.t > f.dur - 8 ? (f.dur - f.t) / 8 : 1) : 0;
    if (burning) active++;
    if (!burning && f.t > f.dur + f.smolder) { FIRES.splice(i, 1); continue; }
    if (f.bld && burning && (f.climb -= dt) < 0) { f.climb = rr(60, 140); if ((f.bld.fires || 0) < 4 && f.bld.st !== 'gone') igniteBuilding(f.bld, { y: f.y + f.bld.h / f.bld.floors }); }
    if (f.ref && !f.charred && f.t > f.dur * 0.5) { f.charred = true; charProp(f.ref, 1); if (f.ref.t.veg || (f.ref.t.flora && !SPECIES[f.ref.t.flora].shrub)) { if (f.ref.t.veg === 'palm') { if (f.ref.st < 1) f.ref.sx *= 0.8; } else f.ref.leafless = true; refreshProp(f.ref); } }
    const fr = f.noFlame ? 0 : 14 * f.s * k * budget, sr = 0.45 * (f.wisp ? (burning ? 1.6 : 0.5 * Math.max(0, 1 - (f.t - f.dur) / f.smolder)) * Math.sqrt(f.s) : burning ? 4 * Math.sqrt(f.s) * (0.4 + 0.6 * k) : 0.45 * Math.sqrt(f.s) * Math.max(0, 1 - (f.t - f.dur) / f.smolder)) * budget;
    f.af += dt * fr; f.as += dt * sr;
    if (burning && k > 0.3 && rnd() < dt * 3 * f.s * budget) ADD.spawn({ x: f.x + rr(-1, 1) * f.s, y: f.y + rr(0, 2) * f.s, z: f.z + rr(-1, 1) * f.s, vx: rr(-1.5, 1.5), vy: rr(3, 9), vz: rr(-1.5, 1.5), life: rr(1.2, 3), s0: 0.18, s1: 0.05, c0: [8, 3.4, 0.8, 1], c1: [2, 0.4, 0.05, 0], tile: 3, drag: 0.4, grav: -1.2, wind: 1.2 });
    while (f.af >= 1) { f.af--; ADD.spawn({ x: f.x + rr(-1, 1) * f.s, y: f.y + rr(-0.5, 0.8), z: f.z + rr(-1, 1) * f.s, vx: rr(-0.6, 0.6), vy: rr(2.5, 5) * Math.sqrt(f.s), vz: rr(-0.6, 0.6), life: rr(0.45, 0.95), s0: rr(1.4, 2.6) * f.s, s1: rr(0.5, 1.2) * f.s, c0: [5.5, 2.3, 0.6, 1], c1: [2, 0.4, 0.05, 0], tile: 2, drag: 1, grav: -1, wind: 0.3 }); }
    while (f.as >= 1) { f.as--; // black and thick while fuel or a building burns; grey-brown over wood and straw; once the flames are out only a thin pale thread, and over bare ground a wisp that is gone in seconds
      const lt = 1 - f.blk, g = f.wisp ? 0.46 : burning ? 0.065 + lt * 0.3 : 0.2 + lt * 0.22, al = f.wisp ? 0.3 : burning ? 0.95 - lt * 0.3 : 0.4, sz = f.wisp ? 0.16 : burning ? 1 - lt * 0.35 : 0.4, lf = f.wisp ? 0.2 : burning ? 1 - lt * 0.3 : 0.45;
      SMK.spawn({ x: f.x + rr(-1, 1) * f.s, y: f.y + (f.wisp ? 0.4 : 1.5) * f.s, z: f.z + rr(-1, 1) * f.s, vx: rr(-0.8, 0.8), vy: rr(3, 6) * Math.sqrt(f.s) * (f.wisp ? 0.35 : burning ? 1 : 0.6), vz: rr(-0.8, 0.8), life: rr(38, 70) * lf, s0: rr(2.6, 4) * f.s * (f.wisp ? 0.5 : 1), s1: rr(42, 75) * f.s * sz * (f.s < 1 ? 0.35 + 0.65 * f.s : 1), c0: [g * 1.03, g, g * 0.95, al], c1: [0.5, 0.5, 0.52, 0], tile: ri(0, 1), drag: 0.12, grav: -0.32, wind: 1.3 }); }
    // spreading
    if (burning && k > 0.5 && !f.noFlame && f.gen < (FIRECOND.dry > 0.6 ? 4 : 2)) { f.sp -= dt; if (f.sp <= 0) { f.sp = rr(1.2, 2.5); const r = 4 + 3 * f.s; W.grid.query(f.x - r, f.z - r, f.x + r, f.z + r, (o) => { if (o.k !== 'p') return; const p = o.ref; if (p.burning || !p.t.flam || p.st >= 3) return; if (Math.hypot(p.x - f.x, p.z - f.z) > r) return; if (rnd() < spreads(p.t)) { const c = propCenter(p, _v); ignite(c.x, c.y, c.z, p.t.veg || p.t.flora ? 1.1 : 0.9, rr(25, 70), p, { gen: f.gen + 1 }); } }); } } /* a fire passes on only to what really burns, and not for ever */
  }
  STATE.burning = active;
  if ((bldSpreadT -= dt) <= 0) { bldSpreadT = 1.5; for (const f of FIRES) { if (f.t >= f.dur || f.noFlame || f.s < 1 || f.t < 14) continue; const r = 3 + 2.5 * f.s; W.grid.query(f.x - r, f.z - r, f.x + r, f.z + r, (o) => { if (o.k !== 'b') return; const B = o.ref; if (B.st === 'gone' || B.st === 'sinking' || (B.fires || 0) > 5) return; if (distToBox(_v.set(f.x, f.y, f.z), o) > r || rnd() > 0.02 * f.s * (B.kind === 'mud' ? 0.3 : 1) * (1 - 0.7 * FIRECOND.wet)) return; igniteBuilding(B, f); }); } } /* a wall takes a long, big fire against it before the rooms behind catch */
}
let bldSpreadT = 2;
function igniteBuilding(B, from) {
  B.fires = (B.fires || 0) + 1; if (B.cells) noteWeak(B); const fl = Math.min(B.floors - 1, Math.max(0, Math.floor(((from ? from.y : B.y) - B.y) / (B.h / B.floors)) + (B.fires > 1 ? 1 : 0)));
  const side = ri(0, 3), x = side < 2 ? B.x + rr(-0.4, 0.4) * B.w : B.x + (side === 2 ? -1 : 1) * (B.w / 2 + 0.3), z = side < 2 ? B.z + (side ? 1 : -1) * (B.d / 2 + 0.3) : B.z + rr(-0.4, 0.4) * B.d;
  ignite(x, B.y + (fl + 0.5) * B.h / B.floors, z, rr(1.0, 1.8), rr(150, 320), null, { bld: B });
  if (B.idx >= 0 && B.st === 'intact') { const S = BSETS[B.kind]; _c.copy(B.col).multiplyScalar(Math.max(0.35, 1 - 0.13 * B.fires)); S.mesh.setColorAt(B.idx, _c); S.mesh.instanceColor.needsUpdate = true; }
  if (FX.onBuildingFire) FX.onBuildingFire(B);
}
export function fireList() { return FIRES; }
// burning fuel over an area (napalm, the fireball of a fuel-air bomb): what can burn there catches, the rest is only scorched
export function burnArea(p, R, inc = 1) {
  W.grid.query(p.x - R, p.z - R, p.x + R, p.z + R, (b) => { const d = distToBox(p, b); if (d > R) return;
    if (b.k === 'p') { const P = b.ref; if (P.st >= 3 || P.burning || P.t.fixed) return; if (rnd() < catches(P.t, inc, 1 - 0.5 * d / R)) { const c = propCenter(P, _v); ignite(c.x, c.y, c.z, P.t.veg || P.t.flora ? 1.2 : 0.9, rr(30, 80), P); } else if (P.fm && rnd() < 0.5) stripCrown(P, 1, null, true); }
    else if (b.k === 'b') { const B = b.ref; if (B.st !== 'gone' && B.st !== 'sinking' && (B.fires || 0) < 3 && rnd() < 0.3 * inc * (B.kind === 'mud' ? 0.3 : 1)) igniteBuilding(B, { y: B.y + 1 }); } });
}
export function ruinBuilding(b, k) {
  if (k > 0.75 || !voxelize(b)) { if (b.idx >= 0) { hideBuildingInstance(b); } b.st = 'gone'; b.box.dead = true; b.rubble += b.w * b.d * b.h * 0.1; updateRubble(b); if (b.roof) for (const p of b.roof) if (p.st < 2) { p.st = 3; p.box.dead = true; hideProp(p); } return; }
  const C = b.cells; for (let c = 0; c < C.alive.length; c++) { const j = Math.floor(c / (C.nx * C.nz)); if (rnd() < k * (0.4 + j / C.ny)) { C.alive[c] = 0; C.left--; const pool = CELLS[b.kind]; pool.mesh.setMatrixAt(C.inst[c], ZERO_M); dirty(pool.mesh, C.inst[c]); pool.free.push(C.inst[c]); } }
  hideParapet(b); if (b.roof) for (const p of b.roof) if (p.st < 2) { p.st = 3; p.box.dead = true; hideProp(p); }
  const sup = new Uint8Array(C.alive.length); for (let c = 0; c < C.alive.length; c++) if (C.alive[c]) { const i = c % C.nx, kk = Math.floor(c / C.nx) % C.nz, j = Math.floor(c / (C.nx * C.nz)); if (j === 0 || C.alive[c - C.nx * C.nz]) sup[c] = 1; }
  for (let c = 0; c < C.alive.length; c++) if (C.alive[c] && !sup[c]) { C.alive[c] = 0; C.left--; const pool = CELLS[b.kind]; pool.mesh.setMatrixAt(C.inst[c], ZERO_M); dirty(pool.mesh, C.inst[c]); pool.free.push(C.inst[c]); }
  for (let c = 0; c < C.alive.length; c++) if (C.alive[c]) { const ii = C.inst[c], aD = CELLS[b.kind].mesh.userData.aDmg.array; aD[ii] = rr(0.2, 0.8); const u = CELLS[b.kind].mesh.userData; if (u.a0 === undefined || u.a0 > ii) u.a0 = ii; if (u.a1 === undefined || u.a1 < ii) u.a1 = ii; DIRTY.add(CELLS[b.kind].mesh); }
  b.rubble += b.w * b.d * b.h * 0.06 * k; updateRubble(b); STATE.destroyed++;
}
export function douse(x, z, r, amount) { for (const f of FIRES) { if (f.t >= f.dur) continue; if (Math.hypot(f.x - x, f.z - z) > r + f.s * 2) continue; f.dur = Math.max(f.t, f.dur - amount * (4 + 6 / f.s)); if (rnd() < 0.2) SMK.spawn({ x: f.x, y: f.y + 1, z: f.z, vx: rr(-1, 1), vy: rr(2, 5), vz: rr(-1, 1), life: rr(4, 8), s0: 1.5 * f.s, s1: 8 * f.s, c0: [0.85, 0.86, 0.88, 0.5], c1: [0.9, 0.9, 0.92, 0], tile: ri(0, 1), drag: 0.5, wind: 1 }); } }
export function spray(x, y, z, vx, vy, vz) { SMK.spawn({ x, y, z, vx: vx * rr(0.9, 1.1), vy: vy * rr(0.9, 1.1), vz: vz * rr(0.9, 1.1), life: rr(0.9, 1.4), s0: 0.15, s1: rr(0.8, 1.6), c0: [0.8, 0.86, 0.92, 0.55], c1: [0.9, 0.93, 0.95, 0], tile: ri(0, 1), drag: 0.25, grav: 9.8 }); }
export function dustAt(x, y, z, s) { dustPuff(_v.set(x, y, z), s); }
export function clearDebrisNear(x, z, r, n) {
  let k = 0; if (DEB) for (const b of DEB.all) { if (k >= n) break; if (b.active || b.gone) continue; if (Math.abs(b.p.x - x) > r || Math.abs(b.p.z - z) > r) continue; b.gone = true; DEB.mesh.setMatrixAt(b.i, ZERO_M); dirty(DEB.mesh, b.i); k++; }
  if (RUBD && k < n) for (const M of RUBD.meshes) { for (let i = 0; i < M.count && k < n; i++) { M.getMatrixAt(i, _m); _v.setFromMatrixPosition(_m); if (_m.elements[0] === 0 && _m.elements[5] === 0) continue; if (Math.abs(_v.x - x) < r && Math.abs(_v.z - z) < r) { M.setMatrixAt(i, ZERO_M); M.instanceMatrix.needsUpdate = true; k++; } } }
  return k;
}
export function shrinkRubble(b, k) { if (b.rIdx === undefined || !RUB) return; RUB.mesh.getMatrixAt(b.rIdx, _m); _m.decompose(_v, _q, _s); _s.y *= k; _s.x *= Math.sqrt(k); _s.z *= Math.sqrt(k); _m.compose(_v, _q, _s); RUB.mesh.setMatrixAt(b.rIdx, _m); RUB.mesh.instanceMatrix.needsUpdate = true; b.rubble *= k; }

/* =================== blasts & shockwaves =================== */
function distToBox(p, b) { const dx = Math.max(b.x0 - p.x, 0, p.x - b.x1), dy = Math.max(b.y0 - p.y, 0, p.y - b.y1), dz = Math.max(b.z0 - p.z, 0, p.z - b.z1); return Math.sqrt(dx * dx + dy * dy + dz * dz); }
export function blast(p, R, o = {}) {
  if (FX.onBlast && !o.secondary) FX.onBlast(p, R, o);
  const power = o.power ?? 1, Rq = R * 2.4, inc = o.inc || 0;
  W.grid.query(p.x - Rq, p.z - Rq, p.x + Rq, p.z + Rq, (b) => {
    const d = distToBox(p, b); if (d > Rq) return;
    if (b.k === 'b') { if (d < R) carve(b.ref, p, R * 0.95, power); }
    else if (b.k === 'p') hitProp(b.ref, p, R, d, power, inc);
  });
  if (o.clean) return;
  if (R >= 1.8) { startWave(p, R, power, inc); if (!o.secondary && !o.nofrag) fragments(p, R, power); } /* the wave goes on past the blast; the splinters further still */
  if (p.y - W.H(p.x, p.z) < R) scorch(p, R * 0.8); // soot close round the burst: the wider mark on the ground is thrown earth and dust, which the crater draws
  // lingering dust over the impact
  SMK.spawn({ x: p.x + rr(-R, R), y: p.y + rr(0, 2), z: p.z + rr(-R, R), vx: rr(-1, 1), vy: rr(0.4, 1.5), vz: rr(-1, 1), life: rr(50, 120), s0: R * 2, s1: R * rr(5, 8), c0: [0.6, 0.55, 0.47, 0.2], c1: [0.66, 0.61, 0.53, 0], tile: ri(0, 1), drag: 0.3, wind: 1.2 });
  STATE.haze = Math.min(1.0, STATE.haze + 0.006 * power * (o.secondary ? 0.5 : 1));
}
export function megaBlast(p, R, o = {}) {
  const list = [];
  W.grid.query(p.x - R, p.z - R, p.x + R, p.z + R, (b) => { const d = distToBox(p, b); if (d < R) list.push([d, b]); });
  list.sort((a, b) => a[0] - b[0]);
  SHOCK.push({ p: p.clone(), R, r: 0, t: 0, list, i: 0, near: 0, speed: o.speed ?? 343, power: o.power ?? 3, carve: !!o.carve, inc: o.inc || 0 });
  if (R < 400) startWave(p, R * 0.45, (o.power ?? 3) * 0.6, o.inc || 0); // beyond the ground it wrecks, the wave still breaks windows, strips plaster and shakes the trees
  STATE.haze = Math.min(1.0, STATE.haze + clamp(R / 900, 0.03, 0.5));
}
function updateShock(dt) {
  for (let s = SHOCK.length - 1; s >= 0; s--) {
    const S = SHOCK[s]; S.t += dt; S.r = waveR(S.t, S.R * 0.25) * S.speed / 343; // faster than sound near the burst, slowing to it
    let work = 0;
    while (S.i < S.list.length && S.list[S.i][0] <= S.r && work < 90) {
      const [d, b] = S.list[S.i++]; work++; if (b.dead) continue; const k = d / S.R;
      if (b.k === 'b') {
        const B = b.ref;
        if (S.carve) { const hit = new V3(clamp(S.p.x, b.x0, b.x1), clamp(S.p.y, B.y, B.y + B.h), clamp(S.p.z, b.z0, b.z1)); carve(B, d < S.R * 0.15 ? S.p : hit, Math.max(3.5, S.R * 0.62 - d * 0.6), S.power); continue; }
        if (k < 0.32 || rnd() > Math.pow(k, 1.3)) { const nearCam = camera.position.distanceTo(_v.set(B.x, B.y, B.z)) < 1700; if (nearCam && S.near < 10 && voxelize(B)) { S.near++; collapseAll(B, S.p); } else cheapCollapse(B, S.p); }
        else { // blown-out facade on the side facing the blast
          carve(B, new V3(clamp(S.p.x, b.x0, b.x1), B.y + B.h * rr(0.2, 0.8), clamp(S.p.z, b.z0, b.z1)), 4.5, 1.5);
        }
      } else if (b.k === 'p') {
        const P = b.ref; if (P.st >= 2) continue;
        if (P.t.veg || (P.t.flora && !SPECIES[P.t.flora].shrub)) { if (P.st >= 1) continue;
          if (k < 0.6 || (S.R > 200 && k < 0.85)) { if (P.fm && k < 0.3 && rnd() < 0.35) breakTree(P, S.p, 1.5, 1, false); else topple(P, S.p, 2 - k); if (rnd() < catches(P.t, S.inc || 0, 1 - k)) ignite(P.x, P.y + treeH(P) * 0.8, P.z, 1.2, rr(30, 80), P); }
          else stripCrown(P, k < 0.8 ? 2 : 1, S.p, rnd() > 0.08); }
        else if (P.t.fixed) { if (k < 0.5) charProp(P, 0.6); }
        else if (S.carve) hitProp(P, S.p, S.R * 0.45, d, S.power, S.inc);
        else { P.hp = 0; hitProp(P, S.p, 1, 0, 2 - k, S.inc); }
      }
    }
    if (S.i >= S.list.length) SHOCK.splice(s, 1);
  }
}

const FRONTS = [];
export function shockFront(p, R, strength, speed = 343, ext = 3) {
  registerShock(p, speed, strength, R, ext);
  FRONTS.push({ p: p.clone(), r: 0, R, max: R * ext, s: strength, speed });
}
function updateFronts(dt) {
  for (let i = FRONTS.length - 1; i >= 0; i--) {
    const f = FRONTS[i]; f.t = (f.t || 0) + dt; f.r = waveR(f.t, f.R); if (f.r > f.max) { FRONTS.splice(i, 1); continue; }
    const fade = 1 - f.r / f.max, budget = clamp(SMK.free() / 2500, 0, 1);
    const n = Math.min(45, Math.ceil(f.r * 0.05 * Math.sqrt(f.s) * budget));
    for (let k = 0; k < n; k++) {
      const a = rr(0, 6.283), x = f.p.x + Math.cos(a) * f.r, z = f.p.z + Math.sin(a) * f.r, y = W.H(x, z);
      if (W.hasWater && y < 0) continue;
      const big = Math.sqrt(f.s), sp = rr(3, 10) * big * fade;
      SMK.spawn({ x, y: y + 0.5, z, vx: Math.cos(a) * sp, vy: rr(0.6, 3) * big * fade, vz: Math.sin(a) * sp, life: rr(5, 12) * (0.6 + big * 0.4), s0: 1.5 + big * 2, s1: (5 + big * 7) * (1 + 0.5 * f.r / f.R), c0: [0.62, 0.56, 0.47, 0.5 * fade + 0.08], c1: [0.68, 0.62, 0.54, 0], tile: ri(0, 1), drag: 0.6, wind: 1 });
    }
  }
}
export function thermal(p, R) {
  let n = 0;
  W.grid.query(p.x - R, p.z - R, p.x + R, p.z + R, (o) => {
    const d = distToBox(p, o); if (d > R) return; const k = 1 - d / R;
    if (o.k === 'p') { const P = o.ref; if (P.st >= 3) return; if ((P.t.flam || P.t.veg) && !P.burning && n < 110 && rnd() < 0.25 + 0.6 * k) { const c = propCenter(P, _v); ignite(c.x, c.y, c.z, P.t.veg ? 1.2 : 1, rr(30, 90), P); n++; } else charProp(P, 0.4 + 0.5 * k); }
    else if (o.k === 'b') { const B = o.ref, S = BSETS[B.kind]; if (!S || B.st === 'gone') return; B.col.multiplyScalar(0.35 + 0.65 * (1 - k * 0.9)); S.mesh.setColorAt(B.idx, B.col); dirtyC(S.mesh, B.idx); }
  });
}
// scaled detonation: small warheads carve, large ones send a staged shockwave
export function detonate(p, R, power = 1, o = {}) {
  if (R < 12) { blast(p, R, { power, inc: o.inc || 0 }); return; }
  megaBlast(p, R, { speed: o.speed ?? 343, power, carve: R < 90, inc: o.inc || 0 });
  scorch(p, Math.min(R * 0.6, 120));
}

/* =================== queries for gameplay =================== */
function testHit(b, x, y, z) {
  if (b.k === 'b') {
    const B = b.ref; if (B.st === 'intact') return true; if (B.st !== 'voxel') return false;
    const C = B.cells, i = Math.floor((x - (B.x - B.w / 2)) / C.cw), j = Math.floor((y - B.y) / C.ch), k = Math.floor((z - (B.z - B.d / 2)) / C.cd);
    if (i < 0 || j < 0 || k < 0 || i >= C.nx || j >= C.ny || k >= C.nz) return false; return !!C.alive[(j * C.nz + k) * C.nx + i];
  }
  const P = b.ref; if (P.st >= 3 || P.anim) return false;
  if (P.t.veg) {
    const c0 = P.y + vegHeight(P), d = Math.hypot(x - P.x, z - P.z);
    return y < c0 + 0.5 && d < (P.t.veg === 'tree2' ? 0.25 + 0.05 * P.sx : 0.45);   // foliage does not stop a missile, trunks do
  }
  if (P.t.core) return Math.hypot(x - P.x, z - P.z) < P.t.core;
  return true;
}
// battle: the simulation decided a building is gone (shelled flat, stormed and burnt out): bring the real one down
export function knockDown(b, p) { if (!b || b.st === 'gone' || b.st === 'sinking' || b.blk) return; const q = p || new THREE.Vector3(b.x, b.y + 2, b.z); if (b.cells || voxelize(b)) collapseAll(b, q); else cheapCollapse(b, q); }
export function hitWorld(x, y, z) { return W.grid ? W.grid.hit(x, y, z, testHit) : null; }
// take things back out of the world before it is made final (a tree that turned out to stand inside a house or on a road)
export const typeSize = (n) => T[n].size;
export function dropProps(set) { if (!set || !set.size) return 0; for (const p of set) { p.box.dead = true; p.st = 3; if (p.parent && p.parent.roof) { const i = p.parent.roof.indexOf(p); if (i >= 0) p.parent.roof.splice(i, 1); } }
  for (const k in SETS) { const a = SETS[k]; let w = 0; for (let i = 0; i < a.length; i++) if (!set.has(a[i])) a[w++] = a[i]; a.length = w; } let w = 0; for (let i = 0; i < PROPS.length; i++) if (!set.has(PROPS[i])) PROPS[w++] = PROPS[i]; const n = PROPS.length - w; PROPS.length = w; return n; }

/* =================== per-frame =================== */
export function update(dt) {
  for (let i = QUEUE.length - 1; i >= 0; i--) { const q = QUEUE[i]; q.t -= dt; if (q.t <= 0) { QUEUE.splice(i, 1); q.fn(); } }
  updateShock(dt); updateWaves(dt); updateFronts(dt); updateAnim(dt); updateTops(dt); updateSink(dt); updateFires(dt); updateFalling(dt); updateChunks(dt); updateWeak(dt); updateClouds(dt);
  for (let i = SINKP.length - 1; i >= 0; i--) { const s = SINKP[i]; s.t += dt; s.p.y -= dt * 0.25; if (s.t > 10) SINKP.splice(i, 1); refreshProp(s.p); }
  if (DEB) {
    const sub = dt > 1 / 45 ? 2 : 1, h = dt / sub;
    for (let i = DEB.bodies.length - 1; i >= 0; i--) { const b = DEB.bodies[i]; for (let s = 0; s < sub; s++) stepBody(b, h); if (!b.active) DEB.bodies.splice(i, 1); }
  }
  STATE.haze *= Math.exp(-dt / 1500);
  ADD.update(dt); SMK.update(dt);
  flush();
}
export function stats() { return { chunks: CH ? CH.act.length + "/" + CH.mesh.count : 0, active: DEB ? DEB.bodies.length : 0, debris: DEB ? DEB.all.length : 0, fires: STATE.burning, smoke: SMK.n, add: ADD.n, haze: +STATE.haze.toFixed(3), destroyed: STATE.destroyed, collapsed: STATE.collapsed, objects: STATE.objects, rubble: RUB ? RUB.n : 0 }; }
