// town.js — what makes a house a home and a street a place: every house gets a way in from the road (a path, a drive, or a
// track across the fields if it stands alone), a front yard and a back garden with what people keep there, a boundary, a garage
// or a place for the car; blocks of flats get parking, bins and a court. No two lots are laid out alike. A last pass takes away
// whatever ended up standing where it cannot: a tree inside a house or in the middle of a road.
import { THREE, W, Q, rr, ri, rnd, pick, clamp, seed } from './engine.js';
import { addProp, addBuilding, LISTS, dropProps } from './world.js';
import { plantTree } from './maps.js';

const H = (x, z) => W.H(x, z);
const RC = 24, BC = 32, OC = 8;
const T = { RH: null, BH: null };                        // the roads and the buildings of the map in hand, kept for whoever plants later (the woods)
const rkey = (cx, cz) => cx * 73856093 ^ cz * 19349663;
function roadHash() { return new Map(); }
function addRoad(RH, st) {
  const P = st.pts, hw = (st.w || 8) / 2;
  for (let i = 0; i < P.length - 1; i++) { const ax = P[i][0], az = P[i][1], bx = P[i + 1][0], bz = P[i + 1][1], L = Math.hypot(bx - ax, bz - az) || 1, n = Math.max(1, Math.ceil(L / 3));
    for (let j = 0; j <= n; j++) { const x = ax + (bx - ax) * j / n, z = az + (bz - az) * j / n, k = rkey(Math.floor(x / RC), Math.floor(z / RC)); let a = RH.get(k); if (!a) RH.set(k, (a = [])); a.push(x, z, hw, (bx - ax) / L, (bz - az) / L); } }
}
const NR = { d: 1e9, x: 0, z: 0, hw: 0, dx: 1, dz: 0 };
// the nearest road: d is the distance to its EDGE (negative on the carriageway)
function nearRoad(RH, x, z, R) {
  NR.d = 1e9; const c0 = Math.floor((x - R) / RC), c1 = Math.floor((x + R) / RC), e0 = Math.floor((z - R) / RC), e1 = Math.floor((z + R) / RC);
  for (let cx = c0; cx <= c1; cx++) for (let cz = e0; cz <= e1; cz++) { const a = RH.get(rkey(cx, cz)); if (!a) continue;
    for (let i = 0; i < a.length; i += 5) { const d = Math.hypot(a[i] - x, a[i + 1] - z) - a[i + 2]; if (d < NR.d) { NR.d = d; NR.x = a[i]; NR.z = a[i + 1]; NR.hw = a[i + 2]; NR.dx = a[i + 3]; NR.dz = a[i + 4]; } } }
  return NR.d < R ? NR : null;
}
function addBox(BH, box) { for (let cx = Math.floor(box.x0 / BC); cx <= Math.floor(box.x1 / BC); cx++) for (let cz = Math.floor(box.z0 / BC); cz <= Math.floor(box.z1 / BC); cz++) { const k = rkey(cx, cz); let a = BH.get(k); if (!a) BH.set(k, (a = [])); a.push(box); } }
function hitBox(BH, x0, z0, x1, z1, skip) {
  for (let cx = Math.floor(x0 / BC); cx <= Math.floor(x1 / BC); cx++) for (let cz = Math.floor(z0 / BC); cz <= Math.floor(z1 / BC); cz++) { const a = BH.get(rkey(cx, cz)); if (!a) continue;
    for (const b of a) if (b !== skip && !b.dead && x1 > b.x0 && x0 < b.x1 && z1 > b.z0 && z0 < b.z1) return b; }
  return null;
}
// for the woods and anything else planted after the town is laid out
export function onRoad(x, z, m = 0.6) { return !!(T.RH && nearRoad(T.RH, x, z, 14) && NR.d < m); }
export function nearHouse(x, z, m = 2.5) { return !!(T.BH && hitBox(T.BH, x - m, z - m, x + m, z + m, null)); }

const CARS = ['sedan', 'hatch', 'suv', 'van', 'pickup_civ'];
export function dressTown(info, M) {
  const L = LISTS(), BL = L.BLD, th = M.theme || 'arab', dry = th === 'arab' || th === 'africa', north = th === 'siberia' || th === 'alpine';
  const streets = info.streets || (info.streets = []), patches = info.patches = [], smokes = info.smokes = [];
  const lk = (info.cam && info.cam.look) || info.cam || { x: 0, z: 0 }, RMAX = 4300, size = (M.size || 12000) / 2 - 60;
  const kq = Q.ultra ? 1 : Q.hi ? 0.85 : Q.level === 'media' ? 0.5 : 0.22, CAP = Q.ultra ? 30000 : Q.hi ? 20000 : Q.level === 'media' ? 9000 : 3200; let made = 0;
  seed(7331 + BL.length * 13);
  const RH = T.RH = roadHash(), BH = T.BH = new Map(), OH = new Map();
  for (const s of streets) if (s.pts && s.pts.length > 1) addRoad(RH, s);
  for (const b of BL) if (b.box) addBox(BH, b.box);
  const own = (x0, z0, x1, z1) => { for (let cx = Math.floor(x0 / OC); cx <= Math.floor(x1 / OC); cx++) for (let cz = Math.floor(z0 / OC); cz <= Math.floor(z1 / OC); cz++) { const a = OH.get(rkey(cx, cz)); if (!a) continue; for (let i = 0; i < a.length; i += 4) if (x1 > a[i] && x0 < a[i + 2] && z1 > a[i + 1] && z0 < a[i + 3]) return true; } return false; };
  const take = (x0, z0, x1, z1) => { for (let cx = Math.floor(x0 / OC); cx <= Math.floor(x1 / OC); cx++) for (let cz = Math.floor(z0 / OC); cz <= Math.floor(z1 / OC); cz++) { const k = rkey(cx, cz); let a = OH.get(k); if (!a) OH.set(k, (a = [])); a.push(x0, z0, x1, z1); } };
  let propHit = false, q0 = 0, q1 = 0, q2 = 0, q3 = 0; const anyProp = (bb) => { if (bb.k === 'p' && !bb.dead && bb.x1 > q0 && bb.x0 < q2 && bb.z1 > q1 && bb.z0 < q3) propHit = true; };
  const props = (x0, z0, x1, z1) => { q0 = x0; q1 = z0; q2 = x1; q3 = z1; propHit = false; W.grid.query(x0, z0, x1, z1, anyProp); return propHit; }; // the grid hands back everything in its squares: what really overlaps is sorted out here
  // is this patch of ground free: no house, nothing already standing, no road, dry and not too steep
  const free = (x0, z0, x1, z1, skip, roadM = 0.3) => {
    if (Math.abs(x0) > size || Math.abs(x1) > size || Math.abs(z0) > size || Math.abs(z1) > size) return false;
    if (hitBox(BH, x0, z0, x1, z1, skip) || own(x0, z0, x1, z1)) return false;
    if (props(x0, z0, x1, z1)) return false;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, h = H(cx, cz); if (W.hasWater && h < 1.2) return false;
    if (Math.max(Math.abs(H(x0, cz) - H(x1, cz)), Math.abs(H(cx, z0) - H(cx, z1))) > 0.9 + 0.12 * Math.max(x1 - x0, z1 - z0)) return false;
    for (let x = x0; x <= x1 + 0.01; x += Math.max(1.5, (x1 - x0) / 3)) for (let z = z0; z <= z1 + 0.01; z += Math.max(1.5, (z1 - z0) / 3)) if (nearRoad(RH, x, z, 12) && NR.d < roadM) return false;
    return true;
  };
  // a track from a house that no road passes: out from the wall, then as straight as the other houses allow to the nearest road
  const makeLane = (bx0, bz0, bw, bd, box) => {
    const far = nearRoad(RH, bx0, bz0, 700); if (!far) return null; const tgt = [far.x, far.z];
    const tryFrom = (sx, sz, ox, oz) => { const a = [sx + ox * 2.2, sz + oz * 2.2], m = [sx + ox * rr(7, 11), sz + oz * rr(7, 11)], pts = [a, m]; const Ln = Math.hypot(tgt[0] - m[0], tgt[1] - m[1]), n = Math.max(2, Math.ceil(Ln / 14)), bend = rr(-0.08, 0.08) * Ln, ux = (tgt[0] - m[0]) / (Ln || 1), uz = (tgt[1] - m[1]) / (Ln || 1);
      for (let i = 1; i <= n; i++) { const t = i / n, sb = bend * Math.sin(t * 3.1416); pts.push([m[0] + (tgt[0] - m[0]) * t - uz * sb, m[1] + (tgt[1] - m[1]) * t + ux * sb]); }
      let bad = 0, tot = 0; for (let i = 1; i < pts.length; i++) { const [px, pz] = pts[i - 1], [qx, qz] = pts[i], k = Math.max(1, Math.ceil(Math.hypot(qx - px, qz - pz) / 2.5)); for (let j = 0; j <= k; j++) { const x = px + (qx - px) * j / k, z = pz + (qz - pz) * j / k; tot++; if (hitBox(BH, x - 1.6, z - 1.6, x + 1.6, z + 1.6, box) || (W.hasWater && H(x, z) < 0.9)) bad++; } }
      return { pts, bad: bad / tot, len: Ln }; };
    const cands = []; for (let s = 0; s < 4; s++) { const ox = s === 0 ? 1 : s === 1 ? -1 : 0, oz = s === 2 ? 1 : s === 3 ? -1 : 0, e = s < 2 ? bw / 2 : bd / 2, c = tryFrom(bx0 + ox * e, bz0 + oz * e, ox, oz); c.sc = c.bad * 2000 + c.len + ((tgt[0] - bx0) * ox + (tgt[1] - bz0) * oz < 0 ? 25 : 0); cands.push(c); }
    cands.sort((p, q) => p.sc - q.sc); if (cands[0].bad >= 0.02 || cands[0].len >= 680) return null;
    const lane = { pts: cands[0].pts.map(([x, z]) => [Math.round(x * 10) / 10, Math.round(z * 10) / 10]), w: 3.6, dirt: true, main: false, walk: false, lot: true }; streets.push(lane); addRoad(RH, lane); return lane;
  };
  for (const [idx, b] of BL.map((b, i) => [i, b]).filter(([, b]) => !b.parentB && b.st === 'intact' && Math.hypot(b.x - lk.x, b.z - lk.z) < RMAX).sort((p, q) => Math.hypot(p[1].x - lk.x, p[1].z - lk.z) - Math.hypot(q[1].x - lk.x, q[1].z - lk.z))) {
    const lite = made > CAP; void idx; // past the budget only the way in is laid: every house is still reached by a road
    const area = b.w * b.d, tower = b.h > 13.5 && area < 70, barn = b.h < 8.2 && Math.max(b.w, b.d) > 17.5, big = !tower && (area > 330 || b.h > 13.6), mud = b.kind === 'mud';
    b.col.offsetHSL(rr(-0.012, 0.012), rr(-0.05, 0.04), rr(-0.045, 0.045)); // no two walls quite the same shade
    if (tower) continue;
    // the four faces: which one looks on a road
    let best = null;
    for (let s = 0; s < 4; s++) { const nx = s === 0 ? 1 : s === 1 ? -1 : 0, nz = s === 2 ? 1 : s === 3 ? -1 : 0, hn = s < 2 ? b.w / 2 : b.d / 2, fl = s < 2 ? b.d : b.w, cx = b.x + nx * hn, cz = b.z + nz * hn;
      const r = nearRoad(RH, cx + nx, cz + nz, 80); let gap = 1e9, front = false, rx = 0, rz = 0;
      if (r) { const vx = r.x - cx, vz = r.z - cz, vl = Math.hypot(vx, vz) || 1; front = (vx * nx + vz * nz) / vl > 0.45; gap = r.d + 1; rx = r.x; rz = r.z; }
      const sc = (r ? gap : 200) + (front ? 0 : 60) + rr(0, 2); if (!best || sc < best.sc) best = { s, nx, nz, hn, fl, cx, cz, gap, front, rx, rz, sc, has: !!r, hw: r ? r.hw : 0 }; }
    const F = best, nx = F.nx, nz = F.nz, tx = -nz, tz = nx, ryN = Math.atan2(nx, nz), gy = H(F.cx + nx, F.cz + nz);
    if (W.hasWater && gy < 1.2) continue;
    const loc = (lx, lz) => [b.x + tx * lx + nx * lz, b.z + tz * lx + nz * lz]; // lx along the front, lz out towards the road (0 = the middle of the house)
    const rect = (lx, lz, wx, wz) => { const [x, z] = loc(lx, lz), ex = Math.abs(tx) * wx / 2 + Math.abs(nx) * wz / 2, ez = Math.abs(tz) * wx / 2 + Math.abs(nz) * wz / 2; return [x - ex, z - ez, x + ex, z + ez, x, z]; };
    const put = (type, lx, lz, wx, wz, ry = 0, s = 1, o) => { const R = rect(lx, lz, wx, wz); if (!free(R[0], R[1], R[2], R[3], b.box)) return null; const p = addProp(type, R[4], H(R[4], R[5]), R[5], ryN + ry, s, o); take(R[0], R[1], R[2], R[3]); made++; return p; };
    const patch = (ax, az, bx, bz, w, surf) => { if (Math.hypot(bx - ax, bz - az) < 0.8) return; patches.push({ pts: [[ax, az], [bx, bz]], w, surf, walk: false }); };
    const tree = (lx, lz, h, sp) => { const R = rect(lx, lz, 2.4, 2.4); if (!free(R[0], R[1], R[2], R[3], b.box, 1.5) || hitBox(BH, R[4] - 2.6, R[5] - 2.6, R[4] + 2.6, R[5] + 2.6, null)) return; if (th === 'arab') addProp('palm', R[4], H(R[4], R[5]) - 0.2, R[5], rr(0, 6), rr(1, 1.3), { sy: h * 1.3 }); else if (th === 'siberia' && rnd() < 0.6) addProp('birch', R[4], H(R[4], R[5]), R[5], rr(0, 6.28), h / 9); else plantTree(R[4], R[5], h, sp || (th === 'africa' ? 'acacia' : pick(['olive', 'broad', 'olive', 'poplar'])), lk.x, lk.z); take(R[0] + 0.7, R[1] + 0.7, R[2] - 0.7, R[3] - 0.7); made++; };
    const door = [F.cx + nx * 0.25, F.cz + nz * 0.25], hn = F.hn, fl = F.fl, hb = (F.s < 2 ? b.d : b.w) / 2; void hb;
    // ---------- the way in ----------
    let lane = null;                                   // a track of its own, when no road passes the door
    if (!F.has || !F.front || F.gap > 16) { lane = makeLane(b.x, b.z, b.w, b.d, b.box);
    } else if (F.gap > 1.6 && F.gap <= 16 && !barn) { // a path from the door to the road
      const [ex, ez] = [F.cx + nx * (F.gap + 0.5), F.cz + nz * (F.gap + 0.5)]; patch(door[0], door[1], ex, ez, big ? 2.6 : rnd() < 0.5 ? 1.3 : 1.7, dry ? 'earth' : pick(['pave', 'pave', 'gravel', 'cobble']));
    }
    if (lite || b.ind) continue;
    if (barn) { if (!dry && rnd() < 0.7) { const [ax, az] = loc(-fl * 0.3, hn + 1), [bx, bz] = loc(fl * 0.3, hn + 1); patch(ax, az, bx, bz, Math.min(9, Math.max(4, F.gap)), 'gravel'); } continue; }
    const df = clamp((F.has && F.front ? F.gap : 9) - 0.8, 0, 9), db = rr(7, 13), ms = rr(2.6, 5.5); // front depth, back depth, side margin
    // ---------- the building itself: what breaks the box ----------
    const roof = (b.roof || []).find((p) => p.t.name === 'roof_gable');
    if (!big && !mud && rnd() < (north ? 0.7 : th === 'euro' ? 0.6 : 0.2) && df > 1.9) { const p = addProp('porch', door[0] - nx * 0.25, gy, door[1] - nz * 0.25, ryN, rr(0.9, 1.1), roof ? { tint: roof.tint } : undefined); if (p) made++; }
    if (roof && rnd() < 0.75) { const along = b.w > b.d ? [1, 0] : [0, 1], o = rr(0.15, 0.36) * (rnd() < 0.5 ? -1 : 1) * Math.max(b.w, b.d), side = rr(-0.2, 0.2) * Math.min(b.w, b.d); const ch = addProp('chimney_s', b.x + along[0] * o + along[1] * side, b.y + b.h + roof.sy * (0.5 - Math.abs(side) / Math.min(b.w, b.d)) - 0.3, b.z + along[1] * o + along[0] * side, 0, rr(0.9, 1.3), { parent: b }); made++; if (rnd() < (north ? 0.6 : 0.28)) smokes.push(ch); }
    if (b.floors >= 2 && rnd() < (big ? 0.7 : 0.3) * kq) { const cols = big ? ri(2, Math.max(2, Math.floor(fl / 5))) : 1, f1 = Math.min(b.floors - 1, big ? 5 : 1); for (let c = 0; c < cols; c++) { const lx = cols === 1 ? rr(-0.25, 0.25) * fl : (c + 0.5) / cols * fl - fl / 2; for (let f = 1; f <= f1; f++) { const [x, z] = loc(lx, hn + 0.66); addProp('balcony', x, b.y + 0.6 + f * 3.2 - 0.1, z, ryN, 1, { parent: b }); made++; } } }
    if (!big && rnd() < 0.24 && db > 6) { // a lean-to at the back or the side: the plan is no longer a plain rectangle
      const side = rnd() < 0.6, w2 = side ? rr(2.8, 4.2) : rr(3.5, Math.max(3.6, fl * 0.6)), d2 = side ? rr(3.5, Math.max(3.6, hn * 1.4)) : rr(2.6, 4.2), lx = side ? (rnd() < 0.5 ? -1 : 1) * (fl / 2 + w2 / 2) : rr(-0.2, 0.2) * fl, lz = side ? rr(-0.3, 0.2) * hn : -hn - d2 / 2, R = rect(lx, lz, w2, d2);
      if (free(R[0] + 0.1, R[1] + 0.1, R[2] - 0.1, R[3] - 0.1, b.box)) { const a = addBuilding(R[4], R[5], R[2] - R[0], R[3] - R[1], rr(2.5, 3.1), '#' + b.col.clone().offsetHSL(0, rr(-0.06, 0.02), rr(-0.1, 0.04)).getHexString(), b.kind, { style: b.style, parapet: false, parentB: b }); addBox(BH, a.box); take(R[0], R[1], R[2], R[3]); made++; } }
    if (big) { // ---------- a block of flats: an apron, parking, bins, a court ----------
      const [ax, az] = loc(-fl / 2 + 1, hn + 1.6), [bx, bz] = loc(fl / 2 - 1, hn + 1.6); if (df > 3) patch(ax, az, bx, bz, 3, 'pave');
      for (const s of [-1, 1]) if (rnd() < 0.6) put('planter', s * 1.7, hn + 0.6, 1.3, 0.6, 0, 1);
      if (rnd() < 0.7) put('bench', rr(-0.3, 0.3) * fl, hn + 2.6, 1.8, 0.7, Math.PI);
      const side = rnd() < 0.5 ? -1 : 1, nC = ri(2, 5), plx = side * (fl / 2 + 3.4), plz0 = -hn + 2; // parking at the side: a strip of paving, cars nose to the wall
      { const [px, pz] = loc(plx, plz0 - 1.2), [qx, qz] = loc(plx, plz0 + nC * 2.7 - 1.2), Rr = rect(plx, plz0 + nC * 1.35 - 1.2, 5.6, nC * 2.7); if (free(Rr[0], Rr[1], Rr[2], Rr[3], b.box)) { patch(px, pz, qx, qz, 5.4, dry ? 'earth' : 'pave'); for (let i = 0; i < nC; i++) if (rnd() < 0.62) put(pick(CARS), plx, plz0 + i * 2.7, 4.6, 2.1, side > 0 ? Math.PI / 2 : -Math.PI / 2); } }
      put('dumpster', -side * (fl / 2 + 1.4), -hn + 1.5, 1.2, 2.1, Math.PI / 2); if (rnd() < 0.6) put('dumpster', -side * (fl / 2 + 1.4), -hn + 3.8, 1.2, 2.1, Math.PI / 2); if (rnd() < 0.7) put('bicycle', rr(-0.4, 0.4) * fl, hn + 0.5, 1.8, 0.6, Math.PI / 2);
      if (rnd() < 0.5 * kq) { const cz = -hn - rr(6, 9); put(rnd() < 0.5 ? 'playset' : 'swing', rr(-0.2, 0.2) * fl, cz, 3.4, 2, rr(0, 6)); put('bench', rr(-0.2, 0.2) * fl + 4, cz, 0.7, 1.8, Math.PI / 2); for (let i = 0; i < 2; i++) tree(rr(-0.45, 0.45) * fl, cz - rr(2, 5), rr(6, 9)); }
      if (rnd() < 0.5 * kq) for (let lx = -fl / 2 + 1.5; lx < fl / 2 - 1; lx += 2.3) if (Math.abs(lx) > 2 && rnd() < 0.8) put('bush', lx, -hn - 1.2, 1.7, 1.7, rr(0, 6), rr(0.6, 0.85));
      continue;
    }
    // ---------- a house: the car, the boundary, the garden ----------
    const gs = rnd() < 0.5 ? -1 : 1; let carAt = null, carIn = false, gar = null, glx = 0; const pG = mud ? 0.08 : th === 'africa' ? 0.05 : north ? 0.38 : 0.45;
    if (rnd() < pG) { const type = rnd() < (mud || th === 'africa' ? 0.9 : 0.25) ? 'carport' : 'garage', glz = clamp(hn - 3.1 - rr(0, 2), -hn, hn); glx = gs * (fl / 2 + 2.2 + rr(0.2, 1)); gar = put(type, glx, glz, 4, 6.4, 0, rr(0.94, 1.06), type === 'garage' ? { tint: rnd() < 0.5 ? b.col.getHex() : undefined } : undefined);
      if (gar) { const fz = glz + 3.3, [sx, sz] = loc(glx, fz), r = nearRoad(RH, sx + nx * 2, sz + nz * 2, 26), rd = r ? r.d : 99; if (rd < 22) patch(sx, sz, sx + nx * (rd + 2.6), sz + nz * (rd + 2.6), 3, dry ? 'earth' : pick(['gravel', 'gravel', 'pave']));
        if (type === 'carport' && rnd() < 0.6) { carAt = [glx, glz]; carIn = true; } else if (rnd() < 0.45 && rd > 5.5 && rd < 22) carAt = [glx, fz + 2.9]; } }
    if (!gar && rnd() < (dry ? 0.12 : 0.34)) carAt = [gs * (fl / 2 + 2.1), rr(-0.3, 0.5) * hn];
    if (carAt) { const R = rect(carAt[0], carAt[1], 2.1, 4.7); if (carIn || free(R[0], R[1], R[2], R[3], b.box, -0.5)) { addProp(pick(dry ? ['pickup_civ', 'sedan', 'hatch'] : CARS), R[4], H(R[4], R[5]), R[5], ryN + (rnd() < 0.8 ? 0 : Math.PI)); take(R[0], R[1], R[2], R[3]); made++; } }
    // the boundary: a fence, a hedge or a wall round the lot, open where the path and the drive come in
    const x0 = -fl / 2 - ms - (gar && gs < 0 ? 4.6 : 0), x1 = fl / 2 + ms + (gar && gs > 0 ? 4.6 : 0), z0 = -hn - db, z1 = hn + Math.min(df, 7);
    const kind = mud ? (rnd() < 0.6 ? 'wall' : null) : th === 'africa' ? (rnd() < 0.35 ? 'picket' : null) : rnd() < 0.72 ? pick(north ? ['picket', 'picket', 'picket', 'wall'] : ['picket', 'picket', 'hedge', 'wall', 'hedge']) : null;
    if (kind && rnd() < 0.5 + 0.5 * kq) { const tint = kind === 'picket' ? pick(th === 'africa' || th === 'siberia' ? [0x7a5a3a, 0x5a4634, 0x4a6a44] : [0xf0ece2, 0xf0ece2, 0x7a5a3a, 0x4a6a44, 0xd8d0c0, 0x8a4a34]) : kind === 'wall' && mud ? b.col.getHex() : undefined, sy = kind === 'picket' ? (th === 'siberia' ? rr(1.3, 1.6) : rr(0.9, 1.15)) : kind === 'wall' ? (mud ? rr(1.3, 1.7) : rr(0.7, 0.95)) : 1;
      const seg = kind === 'picket' ? 4 : kind === 'wall' ? 4 : 2.1, run = (ax, az, bx, bz, gate) => { const Ln = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(Ln / seg)), along = Math.abs(bx - ax) > Math.abs(bz - az);
          for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, lx = ax + (bx - ax) * t, lz = az + (bz - az) * t; if (gate && (Math.abs(lx) < seg * 0.75 || (gar && Math.abs(lx - glx) < seg * 0.5 + 1.6))) continue; const [x, z] = loc(lx, lz);
            if (hitBox(BH, x - 0.4, z - 0.4, x + 0.4, z + 0.4, null) || own(x - 0.3, z - 0.3, x + 0.3, z + 0.3) || (nearRoad(RH, x, z, 10) && NR.d < 0.5) || (W.hasWater && H(x, z) < 1.2) || props(x - 0.5, z - 0.5, x + 0.5, z + 0.5)) continue;
            const ry = ryN + (along ? 0 : Math.PI / 2);
            if (kind === 'hedge') addProp('bush', x, H(x, z), z, rr(0, 6.28), rr(0.72, 0.9), { sy: rr(0.75, 1.0) }); else if (kind === 'wall') addProp('wall', x, H(x, z), z, ry, 1, { sx: Ln / n / 8 + 0.01, sy, tint }); else addProp('picket', x, H(x, z), z, ry, 1, { sx: Ln / n / 4 + 0.005, sy, tint }); made++; } };
      run(x0, z0, x1, z0); run(x0, z0, x0, z1); run(x1, z0, x1, z1); if (df >= 3.2 && rnd() < 0.7) { run(x0, z1, x1, z1, true); if (rnd() < 0.5 && !mud) { const [gx, gz] = loc(0, z1); if (!(nearRoad(RH, gx, gz, 10) && NR.d < 0.4)) { addProp('gate', gx, H(gx, gz), gz, ryN, rr(0.8, 0.95), { sy: 0.8 }); made++; } } } }
    // by the door and the road
    if (df > 2.4 && rnd() < 0.5 * kq && !dry) put('flowerbed', (rnd() < 0.5 ? -1 : 1) * rr(2.2, Math.max(2.3, fl / 2 - 1.5)), hn + 0.7, 2.6, 1, 0, rr(0.8, 1.1));
    if (df > 2.4 && rnd() < 0.3 * kq && !mud) put('planter', (rnd() < 0.5 ? -1 : 1) * 1.5, hn + 0.5, 1.3, 0.6);
    if (df > 3.5 && rnd() < 0.4 * kq && !dry) put('mailbox', rr(1, 2), hn + df - 0.4, 0.5, 0.5, Math.PI);
    if (rnd() < 0.3 * kq) put('bin', -gs * (fl / 2 + 0.8), hn - 0.6, 0.7, 0.7);
    if (rnd() < 0.2 * kq) put('bicycle', rr(-0.3, 0.3) * fl, hn + 0.45, 1.8, 0.5, Math.PI / 2);
    if (rnd() < 0.3 * kq && !dry) put('bench', rr(-0.35, 0.35) * fl, hn + 0.55, 1.8, 0.7, 0);
    // the garden behind: a different mix for every house
    const bz = (f) => -hn - db * f, bx = (f) => (x0 + x1) / 2 + (x1 - x0) * (f - 0.5);
    if (dry) {
      if (rnd() < 0.5) put('oven', bx(rr(0.2, 0.8)), bz(rr(0.3, 0.7)), 1.6, 1.6, rr(0, 6), 1, { tint: b.col.getHex() });
      if (rnd() < 0.45) put('jars', bx(rr(0.1, 0.9)), -hn - 0.8, 1.5, 1.1, rr(0, 6));
      if (rnd() < 0.35) put('watertank', -gs * (fl / 2 + 1.2), rr(-0.5, 0.5) * hn, 1.8, 1.8);
      if (rnd() < 0.4 * kq) put('clothesline', bx(rr(0.3, 0.7)), bz(rr(0.4, 0.8)), 4.3, 0.8, rnd() < 0.5 ? 0 : Math.PI / 2);
      if (rnd() < 0.25 * kq) put(pick(['tyres', 'scrap', 'barrels', 'crates', 'cart']), bx(rr(0.1, 0.9)), bz(rr(0.5, 0.95)), 2.3, 1.8, rr(0, 6));
      if (rnd() < 0.3 && mud) put('market_awning', rr(-0.2, 0.2) * fl, hn, 4, 2.2, 0, 1); // shade over the door
      if (rnd() < 0.45) tree(bx(rr(0.15, 0.85)), bz(rr(0.4, 0.9)), rr(5, 8));
      if (th === 'africa' && rnd() < 0.3) { const R = rect(bx(rr(0.2, 0.8)), bz(0.6), 4, 4); patch(R[0] + 0.5, R[5], R[2] - 0.5, R[5], 3.4, 'soil'); }
    } else {
      const R0 = rect((x0 + x1) / 2, -hn - db / 2, x1 - x0 - 1.2, db - 1.2); let lawn = false;
      if (rnd() < (th === 'siberia' ? 0.25 : 0.6)) { lawn = true; const along = Math.abs(tx) > 0.5; if (along) patch(R0[0], R0[5], R0[2], R0[5], R0[3] - R0[1], 'lawn'); else patch(R0[4], R0[1], R0[4], R0[3], R0[2] - R0[0], 'lawn'); }
      const items = []; const add = (p, fn) => { if (rnd() < p) items.push(fn); };
      add(north ? 0.6 : 0.3, () => { const R = rect(bx(rr(0.15, 0.85)), bz(rr(0.55, 0.9)), 3.2, 5.2); if (free(R[0], R[1], R[2], R[3], b.box)) { const along = Math.abs(tx) > 0.5; if (along) patch(R[0], R[5], R[2], R[5], R[3] - R[1], 'soil'); else patch(R[4], R[1], R[4], R[3], R[2] - R[0], 'soil'); take(R[0], R[1], R[2], R[3]); if (rnd() < 0.6) { const p = addProp('beanpoles', R[4], H(R[4], R[5]), R[5], ryN + (rnd() < 0.5 ? 0 : Math.PI / 2), rr(0.8, 1)); if (p) made++; } } });
      add(0.3, () => put('shed', bx(rnd() < 0.5 ? 0.12 : 0.88), bz(rr(0.6, 0.85)), 4.4, 3.4, rnd() < 0.5 ? 0 : Math.PI / 2, rr(0.55, 0.8)));
      add(0.12, () => put('greenhouse', bx(rr(0.2, 0.8)), bz(rr(0.5, 0.8)), 3.2, 5.2, 0, rr(0.8, 1)));
      add(north ? 0.6 : 0.22, () => put('woodpile', -gs * (fl / 2 + 0.7), rr(-0.6, 0.6) * hn, 1, 2.6, Math.PI / 2, rr(0.8, 1.1)));
      add(0.4 * kq, () => put('clothesline', bx(rr(0.3, 0.7)), bz(rr(0.3, 0.6)), 4.3, 0.8, rnd() < 0.5 ? 0 : Math.PI / 2));
      add(0.34 * kq, () => put('gtable', bx(rr(0.25, 0.75)), -hn - rr(2, 3.5), 2.6, 2.6, rr(0, 6), rr(0.85, 1)));
      add(0.2 * kq, () => put(rnd() < 0.5 ? 'swing' : 'playset', bx(rr(0.2, 0.8)), bz(rr(0.5, 0.85)), 3.3, 2, rr(0, 6)));
      add(0.16 * kq, () => put('doghouse', bx(rr(0.1, 0.9)), bz(rr(0.2, 0.5)), 1, 1.2, rr(-0.5, 0.5)));
      add(0.16, () => put('pergola', rr(-0.25, 0.25) * fl, -hn - 1.6, 3.5, 3.1));
      add(th === 'modern' ? 0.14 : 0.05, () => put('pool', bx(rr(0.3, 0.7)), bz(rr(0.45, 0.7)), 4.6, 4.6));
      add(0.07, () => put('beehives', bx(rr(0.2, 0.8)), bz(0.92), 2.7, 0.8));
      add(0.1, () => put('trailer', gs * (fl / 2 + 2.2), -hn - rr(1, 3), 1.8, 3.4, rr(-0.2, 0.2)));
      add(0.12, () => put(pick(['barrels', 'crates', 'cart', 'tyres']), bx(rr(0.1, 0.9)), bz(rr(0.6, 0.95)), 2.3, 1.8, rr(0, 6)));
      add(0.1, () => put('well', bx(rr(0.3, 0.7)), bz(rr(0.3, 0.6)), 1.9, 1.9));
      for (let i = items.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [items[i], items[j]] = [items[j], items[i]]; } for (const fn of items.slice(0, Q.hi ? 5 : 3)) fn();
      const nT = rnd() < 0.75 ? ri(1, lawn ? 3 : 2) : 0; for (let i = 0; i < nT; i++) tree(bx(rr(0.08, 0.92)), bz(rr(0.35, 0.95)), rr(4.5, 7.5));
      if (rnd() < 0.4 * kq) for (let i = 0; i < ri(2, 4); i++) put('bush', x0 + 1 + i * 2.2, bz(0.97), 1.7, 1.7, rr(0, 6), rr(0.55, 0.8));
    }
  }
  for (const p of L.PROPS) { const n = p.t.name; if (n !== 'hut' && n !== 'shack' && n !== 'izba' && n !== 'hangar') continue; if (Math.hypot(p.x - lk.x, p.z - lk.z) > RMAX || (W.hasWater && H(p.x, p.z) < 1.2)) continue;
    const bw = p.box.x1 - p.box.x0, bd = p.box.z1 - p.box.z0, r = nearRoad(RH, p.x, p.z, 60); if (r && r.d - Math.max(bw, bd) / 2 < 12) continue; makeLane(p.x, p.z, bw, bd, p.box); }
  return { made, lanes: streets.filter((s) => s.lot).length, patches: patches.length, smokes: smokes.length };
}
// Last of all: nothing that grows stands inside a house or on a road, and nothing that was dropped in a field lies across one.
const LOOSE = new Set(['haystack', 'shed', 'well', 'silo', 'hut', 'shack', 'izba', 'boulder', 'tent', 'woodpile', 'greenhouse', 'garage', 'carport', 'pool', 'gtable', 'swing', 'playset', 'clothesline', 'beanpoles', 'pergola', 'oven', 'beehives', 'doghouse']);
export function tidyWorld(info) {
  const L = LISTS(), RH = T.RH || (T.RH = roadHash()), BH = T.BH || (T.BH = new Map()), kill = new Set();
  if (!RH.size) for (const s of info.streets || []) if (s.pts && s.pts.length > 1) addRoad(RH, s);
  if (!BH.size) for (const b of L.BLD) if (b.box) addBox(BH, b.box);
  for (const p of L.PROPS) { if (p.parent || p.st >= 2) continue; const t = p.t, grow = t.flora || t.veg;
    if (grow) { const hedge = t.name === 'hedge', shrub = hedge || t.name === 'bush', m = shrub ? 0.35 : t.name === 'cypress' ? 1.0 : 2.3, rm = shrub ? 0.15 : 0.9; // a tree needs room for its crown: not against a wall, not at the very edge of the carriageway
      const pts = hedge ? [[p.x + Math.cos(p.ry) * 3.6 * p.sx, p.z - Math.sin(p.ry) * 3.6 * p.sx], [p.x, p.z], [p.x - Math.cos(p.ry) * 3.6 * p.sx, p.z + Math.sin(p.ry) * 3.6 * p.sx]] : [[p.x, p.z]];
      for (const [x, z] of pts) if (hitBox(BH, x - m, z - m, x + m, z + m, null) || (nearRoad(RH, x, z, 16) && NR.d < rm)) { kill.add(p); break; } }
    else if (LOOSE.has(t.name)) { const hb = hitBox(BH, p.x - 0.3, p.z - 0.3, p.x + 0.3, p.z + 0.3, null); if ((hb && p.y < hb.y1 - 1.5) || (nearRoad(RH, p.x, p.z, 16) && NR.d < -0.3)) kill.add(p); } }
  return dropProps(kill);
}
