// town.js — what makes a house a home and a street a place: every house gets a way in from the road (a path, a drive, or a
// track across the fields if it stands alone), a front yard and a back garden with what people keep there, a boundary, a garage
// or a place for the car; blocks of flats get parking, bins and a court. No two lots are laid out alike. A last pass takes away
// whatever ended up standing where it cannot: a tree inside a house or in the middle of a road.
import { THREE, W, Q, rr, ri, rnd, pick, clamp, seed, FOREST, RNG, mulberry32 } from './engine.js';
import { addProp, addBuilding, LISTS, dropProps, typeSize } from './world.js';
import { plantTree } from './maps.js';

const H = (x, z) => W.H(x, z);
const RC = 24, BC = 32, OC = 8;
const T = { RH: null, BH: null, CL: [] };                        // the roads and the buildings of the map in hand, kept for whoever plants later (the woods)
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
const PC = 24;
export function onPatch(x, z, m = 0) { const P = T.PR; if (!P) return false; const a = P.get(rkey(Math.floor(x / PC), Math.floor(z / PC))); if (!a) return false; for (const r of a) { const dx = x - r.cx, dz = z - r.cz; if (Math.abs(dx * r.ax + dz * r.az) < r.hl + m && Math.abs(dz * r.ax - dx * r.az) < r.hw + m) return true; } return false; }
export function nearHouse(x, z, m = 2.5) { return !!(T.BH && hitBox(T.BH, x - m, z - m, x + m, z + m, null)); }
// ground that was cleared for something built: the woods do not grow back over it
export function inClearing(x, z) { const C = T.CL; for (let i = 0; i < C.length; i += 4) if (x > C[i] && x < C[i + 2] && z > C[i + 1] && z < C[i + 3]) return true; return false; }

const CARS = ['sedan', 'hatch', 'suv', 'van', 'pickup_civ'];
export function dressTown(info, M) {
  const L = LISTS(), BL = L.BLD, th = M.theme || 'arab', dry = th === 'arab' || th === 'africa', north = th === 'siberia' || th === 'alpine';
  const streets = info.streets || (info.streets = []), patches = info.patches = [], smokes = info.smokes = [];
  const lk = (info.cam && info.cam.look) || info.cam || { x: 0, z: 0 }, RMAX = 4300, size = (M.size || 12000) / 2 - 60;
  const kq = Q.ultra ? 1 : Q.hi ? 0.85 : Q.level === 'media' ? 0.5 : 0.22, CAP = Q.ultra ? 30000 : Q.hi ? 20000 : Q.level === 'media' ? 9000 : 3200; let made = 0;
  seed(7331 + BL.length * 13);
  const RH = T.RH = roadHash(), BH = T.BH = new Map(), OH = new Map(), farms = []; T.CL = [];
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
    const far = nearRoad(RH, bx0, bz0, 700); if (!far) return null; const fd = Math.hypot(bx0 - far.x, bz0 - far.z) || 1, fo = Math.min(far.hw + 0.5, fd * 0.5), tgt = [far.x + (bx0 - far.x) / fd * fo, far.z + (bz0 - far.z) / fd * fo]; // the track ends at the edge of the road, not out on the carriageway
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
    if (barn || (lane && !big && rnd() < 0.8 && !hitBox(BH, b.x - 55, b.z - 55, b.x + 55, b.z + 55, b.box))) farms.push(b); // a barn, or a house out on its own track: a farm
    if (barn) { if (!dry && rnd() < 0.7) { const [ax, az] = loc(-fl * 0.3, hn + 1), [bx, bz] = loc(fl * 0.3, hn + 1); patch(ax, az, bx, bz, Math.min(9, Math.max(4, F.gap)), 'gravel'); } continue; }
    const df = clamp((F.has && F.front ? F.gap : 9) - 0.8, 0, 9), db = rr(7, 13), ms = rr(2.6, 5.5); // front depth, back depth, side margin
    // ---------- the building itself: what breaks the box ----------
    const roof = (b.roof || []).find((p) => p.t.roofKind !== undefined), hipR = roof && roof.t.roofShape === 'h_';
    if (!big && !mud && rnd() < (north ? 0.7 : th === 'euro' ? 0.6 : 0.2) && df > 1.9) { const p = addProp('porch', door[0] - nx * 0.25, gy, door[1] - nz * 0.25, ryN, rr(0.9, 1.1), roof ? { tint: roof.tint } : undefined); if (p) made++; }
    if (roof && rnd() < 0.75) { const along = b.w > b.d ? [1, 0] : [0, 1], o = (hipR ? rr(0.02, 0.1) : rr(0.15, 0.36)) * (rnd() < 0.5 ? -1 : 1) * Math.max(b.w, b.d), side = rr(-0.2, 0.2) * Math.min(b.w, b.d); const ch = addProp('chimney_s', b.x + along[0] * o + along[1] * side, b.y + b.h + roof.sy * (0.5 - Math.abs(side) / Math.min(b.w, b.d)) - 0.3, b.z + along[1] * o + along[0] * side, 0, rr(0.9, 1.3), { parent: b }); made++; if (rnd() < (north ? 0.6 : 0.28)) smokes.push(ch); }
    if (roof && roof.t.roofShape !== 'm_' && roof.sy > 2.2 && Math.min(b.w, b.d) > 6 && rnd() < (north ? 0.32 : 0.2)) { // a window in the roof: someone lives up there
      const W2 = Math.min(b.w, b.d), L2 = Math.max(b.w, b.d), aX = b.w > b.d, nD = L2 > 11 && rnd() < 0.5 ? 2 : 1, sd = rnd() < 0.5 ? -1 : 1; for (let i = 0; i < nD; i++) { const u = nD === 1 ? rr(-0.14, 0.14) * L2 : (i ? 0.19 : -0.19) * L2, off = sd * W2 * 0.27; addProp('dormer', b.x + (aX ? u : off), b.y + b.h + roof.sy * 0.46 - 0.25, b.z + (aX ? off : u), aX ? (sd > 0 ? 0 : Math.PI) : (sd > 0 ? Math.PI / 2 : -Math.PI / 2), rr(0.9, 1.1), { parent: b, tag: 'onroof' }); made++; } }
    if (roof && rnd() < 0.3 * kq) { const aX = b.w > b.d, u = rr(-0.3, 0.3) * Math.max(b.w, b.d) * (hipR ? 0.3 : 1); addProp('antenna', b.x + (aX ? u : 0), b.y + b.h + roof.sy - 0.5, b.z + (aX ? 0 : u), rr(0, 6.28), rr(0.34, 0.5), { parent: b, tag: 'onroof' }); made++; } // the aerial on the ridge
    if (!mud && rnd() < 0.55 * (0.4 + kq)) { const tint = pick([0x8a8e92, 0x6a6e70, 0x7a5a40, 0xd8d8d0, 0x3a3c3e]); for (const [cx, cz] of rnd() < 0.5 ? [[1, 1], [-1, -1]] : [[1, -1], [-1, 1]]) { if (rnd() < 0.25) continue; const x = b.x + cx * (b.w / 2 + 0.07), z = b.z + cz * (b.d / 2 - 0.3), g0 = H(x, z); addProp('downpipe', x, g0, z, 0, 1, { sy: Math.max(2, b.y + b.h - g0 - 0.1), parent: b, tint }); made++; } } // the rain has to come down somewhere
    if (b.floors >= 2 && rnd() < (big ? 0.7 : 0.3) * kq) { const cols = big ? ri(2, Math.max(2, Math.floor(fl / 5))) : 1, f1 = Math.min(b.floors - 1, big ? 5 : 1); for (let c = 0; c < cols; c++) { const lx = cols === 1 ? rr(-0.25, 0.25) * fl : (c + 0.5) / cols * fl - fl / 2; for (let f = 1; f <= f1; f++) { const [x, z] = loc(lx, hn + 0.66); addProp('balcony', x, b.y + 0.6 + f * 3.2 - 0.1, z, ryN, 1, { parent: b }); made++; } } }
    if (!mud && df > 2.4 && rnd() < 0.035 * (0.5 + kq)) { // being done up: scaffolding over the front, a skip and a heap of sand before it
      const nS = Math.max(1, Math.round(fl / 6)), R = rect(0, hn + 0.9, fl, 1.7); if (free(R[0], R[1], R[2], R[3], b.box, 0.2)) { for (let i = 0; i < nS; i++) { const [x, z] = loc((i + 0.5) / nS * fl - fl / 2, hn + 0.82); addProp('scaffold', x, gy, z, ryN, 1, { sx: fl / nS / 6, sy: Math.max(0.6, (b.y + b.h - gy) / 6.2), parent: b }); made++; } take(R[0], R[1], R[2], R[3]);
        put('skip', (rnd() < 0.5 ? -1 : 1) * (fl / 2 + 1.7), hn + 2.3, 2.1, 3.8); put('sandpile', rr(-0.3, 0.3) * fl, hn + 4.4, 3.6, 3.6, 0, 0.8); put('pallets', rr(-0.4, 0.4) * fl, hn + 3.0, 2.8, 1.4); } }
    if (!big && rnd() < 0.24 && db > 6) { // a lean-to at the back or the side: the plan is no longer a plain rectangle
      const side = rnd() < 0.6, w2 = side ? rr(2.8, 4.2) : rr(3.5, Math.max(3.6, fl * 0.6)), d2 = side ? rr(3.5, Math.max(3.6, hn * 1.4)) : rr(2.6, 4.2), lx = side ? (rnd() < 0.5 ? -1 : 1) * (fl / 2 + w2 / 2) : rr(-0.2, 0.2) * fl, lz = side ? rr(-0.3, 0.2) * hn : -hn - d2 / 2, R = rect(lx, lz, w2, d2);
      if (free(R[0] + 0.1, R[1] + 0.1, R[2] - 0.1, R[3] - 0.1, b.box)) { const a = addBuilding(R[4], R[5], R[2] - R[0], R[3] - R[1], rr(2.5, 3.1), '#' + b.col.clone().offsetHSL(0, rr(-0.06, 0.02), rr(-0.1, 0.04)).getHexString(), b.kind, { style: b.style, parapet: false, parentB: b, wm: rnd() < 0.5 ? b.wm : undefined }); addBox(BH, a.box); take(R[0], R[1], R[2], R[3]); made++;
        { const cov = roof ? roof.t.name.replace('roof_h_', '').replace('roof_', '') : 'tin', nm = 'roof_m_' + (cov === 'gable' ? 'coppi' : cov === 'thatch' ? 'tin' : cov), dx = a.x - b.x, dz = a.z - b.z, alongX = Math.abs(dx) / (b.w + a.w) > Math.abs(dz) / (b.d + a.d), ry = alongX ? (dx > 0 ? 0 : Math.PI) : (dz > 0 ? -Math.PI / 2 : Math.PI / 2);
          addProp(nm, a.x, a.y + a.h, a.z, ry, 1, { sx: (alongX ? a.w : a.d) * 1.06, sy: rr(0.7, 1.2), sz: (alongX ? a.d : a.w) * 1.06, parent: a, tint: roof ? roof.tint : undefined }); made++; } } }
    if (big) { // ---------- a block of flats: an apron, parking, bins, a court ----------
      const [ax, az] = loc(-fl / 2 + 1, hn + 1.6), [bx, bz] = loc(fl / 2 - 1, hn + 1.6); if (df > 3) patch(ax, az, bx, bz, 3, 'pave');
      for (const s of [-1, 1]) if (rnd() < 0.6) put('planter', s * 1.7, hn + 0.6, 1.3, 0.6, 0, 1);
      if (rnd() < 0.7) put('bench', rr(-0.3, 0.3) * fl, hn + 2.6, 1.8, 0.7, Math.PI);
      const side = rnd() < 0.5 ? -1 : 1, nC = ri(2, 5), plx = side * (fl / 2 + 3.4), plz0 = -hn + 2; // parking at the side: a strip of paving, cars nose to the wall
      { const [px, pz] = loc(plx, plz0 - 1.2), [qx, qz] = loc(plx, plz0 + nC * 2.7 - 1.2), Rr = rect(plx, plz0 + nC * 1.35 - 1.2, 5.6, nC * 2.7); if (free(Rr[0], Rr[1], Rr[2], Rr[3], b.box)) { patch(px, pz, qx, qz, 5.4, dry ? 'earth' : 'pave'); for (let i = 0; i < nC; i++) if (rnd() < 0.62) put(pick(CARS), plx, plz0 + i * 2.7, 4.6, 2.1, side > 0 ? Math.PI / 2 : -Math.PI / 2); } }
      put('dumpster', -side * (fl / 2 + 1.4), -hn + 1.5, 1.2, 2.1, Math.PI / 2); if (rnd() < 0.6) put('dumpster', -side * (fl / 2 + 1.4), -hn + 3.8, 1.2, 2.1, Math.PI / 2); if (rnd() < 0.7) put('bicycle', rr(-0.4, 0.4) * fl, hn + 0.5, 1.8, 0.6, Math.PI / 2);
      if (df > 4.4 && !mud && rnd() < 0.16 * (0.5 + kq)) { const n = ri(2, 4), s0 = rr(-0.35, 0.05) * fl; for (let i = 0; i < n; i++) put('cafe_set', s0 + i * 3.3, hn + 2.1, 2.9, 2.9, rr(0, 6)); } // tables out on the pavement
      if (rnd() < 0.1 * kq) { const cz = -hn - 17.5, R = rect(0, cz, 15, 26.5); if (free(R[0], R[1], R[2], R[3], b.box)) { const [ax, az] = loc(0, cz - 13), [bx, bz] = loc(0, cz + 13); patch(ax, az, bx, bz, 15, 'pave'); take(R[0], R[1], R[2], R[3]); for (const s of [-1, 1]) { const [x, z] = loc(0, cz + s * 12.3); addProp('hoop', x, H(x, z), z, ryN + (s > 0 ? Math.PI : 0), 1); made++; } } } // a ball court behind the block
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
  // ================= the land between the houses (v79) =================
  // What people have put there over the years: a farmyard round every barn, bales left in the mown fields, a petrol station on the way
  // into town, a building site, the cemetery behind its wall, a line of pylons striding across everything. Each place is laid out as
  // a whole (its ground, its fence, its things), only where the ground is free and level, and the woods are told to keep out of it.
  // ================= streets, squares and car parks (v84) =================
  // What a built-up place has besides houses: trees in a row down its avenues, a car park here and there with its bays marked,
  // a paved square with a fountain or a monument, benches and lamps, and a yard of hard standing before every workshop and depot.
  // Everything is set against a street and squared to it, on ground that is free and level.
  const civic = () => {
    if (Q.level === 'bassa' || !BL.length) return 0;
    const n0 = made, CCAP = Q.ultra ? 2800 : Q.hi ? 2000 : 800, full = () => made - n0 > CCAP, stat = { trees: 0, parks: 0, squares: 0, yards: 0 }, TCAP = Q.ultra ? 1100 : Q.hi ? 800 : 320;
    const GB = new Map(), GC = 70; for (const b of BL) { if (b.parentB || b.st !== 'intact') continue; const k = rkey(Math.floor(b.x / GC), Math.floor(b.z / GC)); let a = GB.get(k); if (!a) GB.set(k, (a = [])); a.push(b); }
    const dens = (x, z, r = 75) => { let n = 0; const c0 = Math.floor((x - r) / GC), c1 = Math.floor((x + r) / GC), e0 = Math.floor((z - r) / GC), e1 = Math.floor((z + r) / GC); for (let cx = c0; cx <= c1; cx++) for (let cz = e0; cz <= e1; cz++) { const a = GB.get(rkey(cx, cz)); if (a) for (const b of a) if (Math.hypot(b.x - x, b.z - z) < r) n++; } return n; };
    // on the carriageway of any street (the pavement is not carriageway)
    const carr = (x, z) => { const c0 = Math.floor((x - 14) / RC), c1 = Math.floor((x + 14) / RC), e0 = Math.floor((z - 14) / RC), e1 = Math.floor((z + 14) / RC); for (let cx = c0; cx <= c1; cx++) for (let cz = e0; cz <= e1; cz++) { const a = RH.get(rkey(cx, cz)); if (!a) continue; for (let i = 0; i < a.length; i += 5) { const hw = a[i + 2], lim = hw - (hw >= 5 ? Math.min(2.6, hw * 0.36) : 0) + 0.45; if (Math.hypot(a[i] - x, a[i + 1] - z) < lim) return true; } } return false; };
    const freeR = (cx, cz, ax, az, Ln, D, m = 1.5) => { const nx = -az, nz = ax, nu = Math.max(1, Math.ceil((Ln - 2 * m) / 3)), nv = Math.max(1, Math.ceil((D - 2 * m) / 3));
      for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const u = -Ln / 2 + m + (Ln - 2 * m) * i / nu, v = -D / 2 + m + (D - 2 * m) * j / nv, x = cx + ax * u + nx * v, z = cz + az * u + nz * v; if (!free(x - m, z - m, x + m, z + m, null, 0.15)) return false; } return true; };
    const takeR = (cx, cz, ax, az, Ln, D) => { const ex = Math.abs(ax) * Ln / 2 + Math.abs(az) * D / 2, ez = Math.abs(az) * Ln / 2 + Math.abs(ax) * D / 2; take(cx - ex, cz - ez, cx + ex, cz + ez); T.CL.push(cx - ex, cz - ez, cx + ex, cz + ez); };
    const AV = th === 'arab' ? null : th === 'africa' ? ['acacia', 'euca'] : th === 'siberia' ? ['birch', 'poplar'] : th === 'alpine' ? ['broad', 'larch', 'broad'] : ['broad', 'broad', 'oak', 'poplar'];
    const avTree = (x, z, sp, h) => { if (Math.hypot(x - lk.x, z - lk.z) > RMAX || (W.hasWater && H(x, z) < 1.3) || (W.onDeck && W.onDeck(x, z))) return false; if (hitBox(BH, x - 2.4, z - 2.4, x + 2.4, z + 2.4, null) || own(x - 0.6, z - 0.6, x + 0.6, z + 0.6) || props(x - 1.1, z - 1.1, x + 1.1, z + 1.1)) return false;
      if (sp) { const wf = sp === 'poplar' ? rr(0.45, 0.6) : rr(0.78, 0.98); addProp('tree_' + sp, x, H(x, z) - 0.1, z, rr(0, 6.28), 1, { sx: h * wf, sy: h, sz: h * wf * rr(0.92, 1.08), tag: 'avenue' }); } else addProp('palm', x, H(x, z) - 0.2, z, rr(0, 6), rr(1, 1.25), { sy: h * 1.15, tag: 'avenue' });
      take(x - 0.5, z - 0.5, x + 0.5, z + 0.5); made++; stat.trees++; return true; };
    // ---------- tree-lined avenues: the main streets and the wide ones, both sides, a tree every dozen metres ----------
    const avs = streets.filter((st) => st.pts && st.pts.length > 1 && !st.surf && !st.lot && !st.dirt && (st.main || (st.w || 8) >= 11)).map((st) => [st, (st.main ? 0 : 1) + rnd()]).sort((p, q) => p[1] - q[1]).map((p) => p[0]); // the main streets first, then the others as the dice fall: the trees are spread over the whole town, not spent on its first streets
    for (const st of avs) { if (full()) break; const w = st.w || 8; if (stat.trees > TCAP || rnd() > (st.main ? 0.9 : 0.32)) continue;
      const sp = AV ? pick(AV) : null, hw = w / 2, off = hw - 0.8, gap = sp === 'poplar' ? 9 : 12.5, ht = sp === 'poplar' ? rr(11, 14) : rr(7.5, 9.5); let acc = gap * 0.5, tot = 0; for (let i = 1; i < st.pts.length; i++) tot += Math.hypot(st.pts[i][0] - st.pts[i - 1][0], st.pts[i][1] - st.pts[i - 1][1]);
      let run = 0; for (let i = 1; i < st.pts.length; i++) { const a = st.pts[i - 1], b = st.pts[i], Ln = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, dx = (b[0] - a[0]) / Ln, dz = (b[1] - a[1]) / Ln;
        for (; acc < Ln; acc += gap) { const s0 = run + acc; if (s0 < 7 || s0 > tot - 7) continue; const px = a[0] + dx * acc, pz = a[1] + dz * acc; if (dens(px, pz, 90) < 3) continue;
          for (const sd of [-1, 1]) { const x = px - dz * off * sd, z = pz + dx * off * sd; if (carr(x, z)) continue; avTree(x, z, sp, ht * rr(0.9, 1.1)); } }
        acc -= Ln; run += Ln; } }
    // candidates beside the streets: a rectangle of free ground squared to the street, on one side of it
    const sites = []; for (const st of streets) { if (!st.pts || st.pts.length < 2 || st.surf || st.lot) continue; const hw = (st.w || 8) / 2; let acc = rr(6, 30);
      for (let i = 1; i < st.pts.length; i++) { const a = st.pts[i - 1], b = st.pts[i], Ln = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, dx = (b[0] - a[0]) / Ln, dz = (b[1] - a[1]) / Ln;
        for (; acc < Ln; acc += rr(24, 46)) { const px = a[0] + dx * acc, pz = a[1] + dz * acc; if (Math.hypot(px - lk.x, pz - lk.z) > RMAX * 0.9) continue; const d = dens(px, pz, 90); if (d < 3) continue; sites.push({ x: px, z: pz, dx, dz, hw, d, dirt: !!st.dirt, k: rnd() }); }
        acc -= Ln; } }
    sites.sort((p, q) => q.d + q.k * 4 - p.d - p.k * 4); // the busiest places first
    const nB = BL.length, maxPark = Math.min(Q.hi ? 26 : 10, 2 + Math.round(nB / 45)), maxSq = Math.min(Q.hi ? 9 : 4, 1 + Math.round(nB / 160));
    const spots = [], farFrom = (x, z, r) => { for (const q of spots) if (Math.hypot(q[0] - x, q[1] - z) < r) return false; return true; };
    const frame = (cx, cz, ax, az) => (u, v) => [cx + ax * u - az * v, cz + az * u + ax * v];
    const drop = (type, x, z, ry, sc = 1, o) => { if (Math.hypot(x - lk.x, z - lk.z) > RMAX) return null; const p = addProp(type, x, H(x, z), z, ry, sc, o); made++; return p; };
    // ---------- car parks: two rows of bays and the way between them, or a single row where there is less room ----------
    for (const c of sites) { if (full() || stat.parks >= maxPark) break; if (c.dirt && th !== 'africa' && th !== 'arab') continue; if (!farFrom(c.x, c.z, 95)) continue;
      for (const sd of rnd() < 0.5 ? [-1, 1] : [1, -1]) { const nx = -c.dz * sd, nz = c.dx * sd; let done = false;
        for (const [nb, D] of c.d >= 7 ? [[ri(7, 10), 17.4], [ri(5, 7), 17.4], [ri(5, 8), 5.6]] : [[ri(4, 6), 5.6]]) { const Ln = nb * 2.6, off = c.hw + 0.5 + D / 2, cx = c.x + nx * off, cz = c.z + nz * off; if (!freeR(cx, cz, c.dx, c.dz, Ln, D, 1.4)) continue;
          const F = frame(cx, cz, c.dx, c.dz), [ax, az] = F(-Ln / 2, 0), [bx, bz] = F(Ln / 2, 0); patches.push({ pts: [[ax, az], [bx, bz]], w: D, surf: dry ? 'earth' : 'park', walk: false }); takeR(cx, cz, c.dx, c.dz, Ln, D);
          const rows = D > 10 ? [-(D / 2 - 2.6), D / 2 - 2.6] : [0], fill = rr(0.35, 0.75);
          for (const v of rows) for (let i = 0; i < nb; i++) { if (rnd() > fill) continue; const [x, z] = F(-Ln / 2 + 1.3 + i * 2.6 + rr(-0.12, 0.12), v + rr(-0.25, 0.25)); drop(pick(dry ? ['pickup_civ', 'sedan', 'hatch', 'van'] : CARS), x, z, Math.atan2(-c.dz, c.dx) + (rnd() < 0.5 ? 0 : Math.PI) + rr(-0.04, 0.04)); }
          if (!dry) { const [lx, lz] = F(-Ln / 2 - 0.2, D > 10 ? 0 : D / 2 + 0.4); drop('streetlight', lx, lz, rr(0, 6)); if (D > 10) { const [l2x, l2z] = F(Ln / 2 + 0.2, 0); drop('streetlight', l2x, l2z, rr(0, 6)); } }
          if (rnd() < 0.5) { const [x, z] = F(Ln / 2 + 1.2, D / 2 - 1.2); if (free(x - 1, z - 1, x + 1, z + 1, null, 0.1)) drop('dumpster', x, z, Math.atan2(c.dx, c.dz)); }
          spots.push([cx, cz]); stat.parks++; done = true; break; }
        if (done) break; } }
    // ---------- squares: paving, something in the middle, benches, lamps, trees along two sides ----------
    for (const c of sites) { if (full() || stat.squares >= maxSq) break; if (c.d < 5 || !farFrom(c.x, c.z, 150)) continue;
      for (const sd of rnd() < 0.5 ? [-1, 1] : [1, -1]) { const nx = -c.dz * sd, nz = c.dx * sd; let done = false;
        for (const [Ln, D] of [[rr(30, 38), rr(24, 30)], [rr(24, 28), rr(18, 22)], [rr(17, 20), rr(14, 16)]]) { const off = c.hw + 0.4 + D / 2, cx = c.x + nx * off, cz = c.z + nz * off; if (!freeR(cx, cz, c.dx, c.dz, Ln, D, 1.5)) continue;
          const F = frame(cx, cz, c.dx, c.dz), [ax, az] = F(-Ln / 2, 0), [bx, bz] = F(Ln / 2, 0), ry0 = Math.atan2(c.dx, c.dz);
          patches.push({ pts: [[ax, az], [bx, bz]], w: D, surf: dry ? 'earth' : th === 'modern' || th === 'siberia' ? 'pave' : 'cobble', walk: false }); takeR(cx, cz, c.dx, c.dz, Ln, D);
          drop(dry ? pick(['well', 'well', 'monument']) : pick(Ln > 28 ? ['fountain', 'fountain', 'monument', 'statue', 'bandstand'] : ['fountain', 'statue', 'monument', 'well']), cx, cz, ry0);
          for (const [u, v, r] of [[-Ln * 0.28, -D * 0.28, 0.8], [Ln * 0.28, -D * 0.28, -0.8], [-Ln * 0.28, D * 0.28, 2.3], [Ln * 0.28, D * 0.28, -2.3]]) if (rnd() < 0.8) { const [x, z] = F(u, v); drop('bench', x, z, ry0 + r); }
          if (!dry) for (const [u, v] of [[-Ln / 2 + 1, -D / 2 + 1], [Ln / 2 - 1, -D / 2 + 1], [-Ln / 2 + 1, D / 2 - 1], [Ln / 2 - 1, D / 2 - 1]]) { const [x, z] = F(u, v); drop('streetlight', x, z, rr(0, 6)); }
          { const sp = AV ? pick(AV.filter((q) => q !== 'poplar')) : null; for (const v of [-D / 2 + 1.7, D / 2 - 1.7]) for (let u = -Ln / 2 + 4.5; u <= Ln / 2 - 4.4; u += 7) { if (v < 0 && Math.abs(u) < 3.5) continue; const [x, z] = F(u, v); if (sp) { const h = rr(6, 7.5), wf = rr(0.78, 0.95); addProp('tree_' + sp, x, H(x, z) - 0.1, z, rr(0, 6.28), 1, { sx: h * wf, sy: h, sz: h * wf, tag: 'avenue' }); } else addProp('palm', x, H(x, z) - 0.2, z, rr(0, 6), rr(1, 1.2), { sy: rr(7, 9), tag: 'avenue' }); made++; stat.trees++; } }
          if (!dry && Ln > 22) { const n = ri(2, 4); for (let i = 0; i < n; i++) { const [x, z] = F(-Ln * 0.3 + i * 3.4, D / 2 - 4.2); drop('cafe_set', x, z, rr(0, 6)); } }
          if (!dry && rnd() < 0.7) { const [x, z] = F(Ln / 2 - 2.2, -D / 2 + 3.5); drop(pick(['adcolumn', 'phonebox', 'postbox', 'bikerack', 'flagpole']), x, z, ry0); }
          for (let u = -Ln / 2 + 1.5; u <= Ln / 2 - 1.4; u += 3) { if (Math.abs(u) < 3) continue; const [x, z] = F(u, -D / 2 + 0.45); if (rnd() < 0.55) drop('planter', x, z, ry0); }
          spots.push([cx, cz]); (info.plazas || (info.plazas = [])).push({ x: cx, z: cz, r: Math.min(Ln, D) * 0.45, kind: 'square', civic: true }); stat.squares++; done = true; break; }
        if (done) break; } }
    // ---------- a yard of hard standing before every workshop, warehouse and depot, with what is handled there ----------
    for (const b of BL) { if (full()) break; if (!b.ind || b.parentB || b.st !== 'intact' || Math.hypot(b.x - lk.x, b.z - lk.z) > RMAX) continue;
      let best = null; for (let sI = 0; sI < 4; sI++) { const nx = sI === 0 ? 1 : sI === 1 ? -1 : 0, nz = sI === 2 ? 1 : sI === 3 ? -1 : 0, hn = sI < 2 ? b.w / 2 : b.d / 2, fl = sI < 2 ? b.d : b.w, r = nearRoad(RH, b.x + nx * (hn + 1), b.z + nz * (hn + 1), 60), sc = (r ? r.d : 80) + rr(0, 3); if (!best || sc < best.sc) best = { nx, nz, hn, fl, sc, gap: r ? r.d : 14 }; }
      const D = clamp(best.gap - 0.6, 7, 16), Ln = Math.max(8, best.fl - 1), cx = b.x + best.nx * (best.hn + 0.3 + D / 2), cz = b.z + best.nz * (best.hn + 0.3 + D / 2), ax = -best.nz, az = best.nx;
      if (!freeR(cx, cz, ax, az, Ln, D, 1.5)) continue; const F = frame(cx, cz, ax, az), [px, pz] = F(-Ln / 2, 0), [qx, qz] = F(Ln / 2, 0);
      patches.push({ pts: [[px, pz], [qx, qz]], w: D, surf: dry ? 'earth' : 'pave', walk: false }); takeR(cx, cz, ax, az, Ln, D); stat.yards++;
      const things = ['pallets', 'pallets', 'crates', 'barrels', 'cable_drum', 'pipes', 'forklift', 'container', 'skip', 'tyres', 'dumpster']; let n = ri(3, 6);
      for (let i = 0; i < n; i++) { const t = pick(things), big = t === 'container', [x, z] = F(rr(-0.42, 0.42) * Ln, rr(-0.38, 0.38) * D); if (props(x - (big ? 3.4 : 1.6), z - (big ? 3.4 : 1.6), x + (big ? 3.4 : 1.6), z + (big ? 3.4 : 1.6)) || hitBox(BH, x - 2, z - 2, x + 2, z + 2, null)) continue; drop(t, x, z, Math.atan2(ax, az) + (big ? 0 : rr(0, 6))); }
      if (rnd() < 0.5) { const [x, z] = F(rr(-0.3, 0.3) * Ln, 0); if (!props(x - 4, z - 4, x + 4, z + 4)) drop(pick(['truck_civ', 'van', 'pickup_civ']), x, z, Math.atan2(ax, az) + rr(-0.3, 0.3)); } }
    info.civic = Object.assign(stat, { made: made - n0, sites: sites.length });
    return made - n0;
  };
  const land = () => {
    const LCAP = Q.ultra ? 5000 : Q.hi ? 3700 : Q.level === 'media' ? 1600 : 420, n0 = made, full = () => made - n0 > LCAP;
    const wood = (x, z) => (FOREST.at ? FOREST.at(x, z) : 0), euro = th === 'euro' || th === 'modern', kill = new Set(), wires = info.wires = [];
    const frame = (cx, cz, a) => { const fx = Math.sin(a), fz = Math.cos(a); return (lx, lz) => [cx + fz * lx + fx * lz, cz - fx * lx + fz * lz]; };
    const flat = (cx, cz, r, tol) => { const h = H(cx, cz); if (W.hasWater && h < 1.6) return false; for (let i = 0; i < 8; i++) { const a = i * 0.785, hh = H(cx + Math.cos(a) * r, cz + Math.sin(a) * r); if (Math.abs(hh - h) > tol || (W.hasWater && hh < 1.3)) return false; } return true; };
    const ext = (type, ry, s, o, m) => { const sz = typeSize(type), sx = (o && o.sx) ?? s, s2 = (o && o.sz) ?? s, c = Math.abs(Math.cos(ry)), n = Math.abs(Math.sin(ry)); return [(c * sz[0] * sx + n * sz[2] * s2) / 2 + m, (n * sz[0] * sx + c * sz[2] * s2) / 2 + m]; };
    // one thing set down on free ground
    const drop = (type, x, z, ry = 0, s = 1, o, m = 0.2, roadM = 0.4) => { const [hw, hd] = ext(type, ry, s, o, m); if (!free(x - hw, z - hd, x + hw, z + hd, null, roadM)) return null; const p = addProp(type, x, H(x, z), z, ry, s, o); take(x - hw, z - hd, x + hw, z + hd); made++; return p; };
    // one thing set down inside a place that has already been found free and taken
    const set = (type, x, z, ry = 0, s = 1, o) => { if (W.hasWater && H(x, z) < 1.2) return null; const p = addProp(type, x, o && o.y !== undefined ? o.y : H(x, z), z, ry, s, o); made++; return p; };
    const pad = (F, lx, lz, wx, wz, surf) => { if (wx >= wz) patches.push({ pts: [F(lx - wx / 2, lz), F(lx + wx / 2, lz)], w: wz, surf, walk: false }); else patches.push({ pts: [F(lx, lz - wz / 2), F(lx, lz + wz / 2)], w: wx, surf, walk: false }); };
    // a site: a level, empty rectangle. Trees and bushes standing on it are grubbed up; anything built there means it is not free.
    let grub = null, built = false; const sift = (bb) => { if (bb.k !== 'p' || bb.dead || !(bb.x1 > q0 && bb.x0 < q2 && bb.z1 > q1 && bb.z0 < q3)) return; const t = bb.ref.t; if (t.flora || t.veg) grub.push(bb.ref); else built = true; };
    const site = (cx, cz, ex, ez, tol) => {
      const x0 = cx - ex, z0 = cz - ez, x1 = cx + ex, z1 = cz + ez; if (Math.abs(x0) > size || Math.abs(x1) > size || Math.abs(z0) > size || Math.abs(z1) > size) return false;
      if (hitBox(BH, x0, z0, x1, z1, null) || own(x0, z0, x1, z1) || !flat(cx, cz, Math.max(ex, ez), tol) || !flat(cx, cz, Math.max(ex, ez) * 0.5, tol * 0.7)) return false;
      for (let x = x0; x <= x1 + 0.01; x += (x1 - x0) / 5) for (let z = z0; z <= z1 + 0.01; z += (z1 - z0) / 5) if (nearRoad(RH, x, z, 14) && NR.d < 0.6) return false;
      grub = []; built = false; q0 = x0; q1 = z0; q2 = x1; q3 = z1; W.grid.query(x0, z0, x1, z1, sift); if (built || grub.length > 14) return false;
      for (const p of grub) { kill.add(p); p.box.dead = true; } take(x0, z0, x1, z1); T.CL.push(x0 - 2, z0 - 2, x1 + 2, z1 + 2); return true; };
    // a site beside a road, square to the compass (walls here are), its front towards the road
    const ROADS = streets.filter((s) => !s.lot && s.pts && s.pts.length > 1 && s.walk !== true), PAVED = ROADS.filter((s) => !s.dirt && (s.w || 8) >= 6);
    const roadSite = (list, wx, wz, gap, tol, tries, ok) => {
      if (!list.length) return null;
      for (let t = 0; t < tries; t++) { const st = pick(list), P = st.pts, i = ri(0, P.length - 2), a = P[i], b = P[i + 1], Ln = Math.hypot(b[0] - a[0], b[1] - a[1]); if (Ln < 3) continue;
        const u = rr(0.05, 0.95), dx = (b[0] - a[0]) / Ln, dz = (b[1] - a[1]) / Ln, sd = rnd() < 0.5 ? -1 : 1, nx = -dz * sd, nz = dx * sd, px = a[0] + (b[0] - a[0]) * u, pz = a[1] + (b[1] - a[1]) * u; if (Math.hypot(px - lk.x, pz - lk.z) > RMAX * 0.9) continue;
        const a4 = Math.round(Math.atan2(-nx, -nz) / (Math.PI / 2)) * (Math.PI / 2), sw = Math.abs(Math.cos(a4)) > 0.5, ex = (sw ? wx : wz) / 2, ez = (sw ? wz : wx) / 2, off = (st.w || 8) / 2 + gap + ex * Math.abs(nx) + ez * Math.abs(nz), cx = px + nx * off, cz = pz + nz * off;
        if (ok && !ok(cx, cz)) continue; if (!site(cx, cz, ex, ez, tol)) continue;
        return { cx, cz, a: a4, F: frame(cx, cz, a4), ex, ez, px, pz, nx, nz, st }; }
      return null; };
    const inTown = (x, z, r = 60) => !!hitBox(BH, x - r, z - r, x + r, z + r, null);
    const ring = (F, wx, wz, type, seg, gateAt, gw, o) => { // a fence round a rectangle, open at the gate
      const len = typeSize(type)[0], run = (ax, az, bx, bz, front) => { const Ln = Math.hypot(bx - ax, bz - az); let n = Math.max(1, Math.round(Ln / seg)); if (front && gateAt === 0 && n % 2 === 0) n++; for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, lx = ax + (bx - ax) * t, lz = az + (bz - az) * t; if (front && gateAt !== null && Math.abs(lx - gateAt) < gw) continue; const [x, z] = F(lx, lz), [x2, z2] = F(bx, bz), [x1, z1] = F(ax, az);
          set(type, x, z, Math.atan2(-(z2 - z1), x2 - x1), 1, Object.assign({ sx: Ln / n / len + 0.004 }, o)); } };
      run(-wx / 2, -wz / 2, wx / 2, -wz / 2); run(-wx / 2, -wz / 2, -wx / 2, wz / 2); run(wx / 2, -wz / 2, wx / 2, wz / 2); run(-wx / 2, wz / 2, wx / 2, wz / 2, true); };
    const car = (F, lx, lz, a) => { const [x, z] = F(lx, lz); return set(pick(dry ? ['pickup_civ', 'sedan', 'hatch'] : CARS), x, z, a + (rnd() < 0.5 ? Math.PI : 0)); };

    // ---------- a petrol station on the road into town ----------
    const fuel = () => { const S = roadSite(PAVED, 32, 21, 1.2, 1.1, 60, (x, z) => wood(x, z) < 0.3 && inTown(x, z, 260)); if (!S) return false; const { F, a } = S, tint = pick([0xc8302a, 0x2f6fb0, 0x2f8a4a, 0xe0b020, 0xd86020]);
      pad(F, 0, 0, 32, 21, dry ? 'earth' : 'pave'); { const [x, z] = F(-3, 3.5); set('fuel_canopy', x, z, a, 1, { tint }); } for (const lx of [-9, -6, 0, 3]) { const [x, z] = F(lx, 3.5); set('fuel_pump', x, z, a, 1, { tint }); }
      { const [x, z] = F(4, -6.2), sw = Math.abs(Math.cos(a)) > 0.5, b = addBuilding(x, z, sw ? 13 : 6.5, sw ? 6.5 : 13, 3.3, pick(['#e8e6de', '#d8d8d0', '#e8dcc8']), 'city', { style: 1, parapet: false, wm: pick([0, 3]) }); addBox(BH, b.box); made++; for (const lx of [0.5, 7.5]) { const [ax, az] = F(lx, -2.75); set('market_awning', ax, az, a, 0.8, { tint }); } const [ix, iz] = F(-3.1, -6); set('ac_unit', ix, iz, a + Math.PI / 2); }
      { const [x, z] = F(-13.5, 8.2); set('totem', x, z, a + Math.PI / 2, 1, { tint }); } { const [x, z] = F(-13, -7.5); set(rnd() < 0.5 ? 'lpg_tank' : 'gas_cyl', x, z, a + Math.PI / 2); } { const [x, z] = F(12.5, -7); set('tyres', x, z, rr(0, 6)); } { const [x, z] = F(13.5, 2); set('bin', x, z, 0); }
      { const [x, z] = F(-9, -5.5); set('dumpster', x, z, a + Math.PI / 2); } if (rnd() < 0.7) car(F, -7.6, 6.0, a + Math.PI / 2); if (rnd() < 0.5) car(F, 11, -2.5, a); if (rnd() < 0.4) { const [x, z] = F(1.6, 6.0); set(pick(['van', 'pickup_civ']), x, z, a + Math.PI / 2); } if (!dry) for (const lx of [-15, 15]) { const [x, z] = F(lx, -9.5); set('bush', x, z, rr(0, 6), rr(0.7, 0.9)); }
      { const [x, z] = F(14.5, 8.5); set('flagpole', x, z, a); } return true; };

    // ---------- a building going up ----------
    const building = () => { const S = roadSite(PAVED.length ? PAVED : ROADS, 36, 28, 2, 1.3, 60, (x, z) => wood(x, z) < 0.3 && inTown(x, z, 160)); if (!S) return false; const { F, a } = S, at = (type, lx, lz, ry = a, s = 1, o) => { const [x, z] = F(lx, lz); return set(type, x, z, ry, s, o); };
      pad(F, 0, 0, 35, 27, 'earth'); ring(F, 35, 27, 'site_fence', 3.5, 6, 2.6, null); at('frame', -4.5, -4, a, 1, { sx: rr(1, 1.2), sz: rr(0.95, 1.15) }); for (const lx of [-7.6, -1.4]) at('scaffold', lx, 1.95, a, 1, { sx: 1.03, sy: 1.6 });
      at('site_cabin', 14.5, 3); at('portaloo', 14.8, 8.5, a - Math.PI / 2); at('pallets', -10, 9.5, a + Math.PI / 2 + rr(-0.2, 0.2)); at('pallets', -6.2, 10, a + rr(-0.2, 0.2)); at('mixer', -2.6, 9.8, rr(0, 6)); at('sandpile', 2, 9.6, rr(0, 6), rr(0.9, 1.2)); at('sandpile', -14.6, 10, rr(0, 6), 0.8, { tint: 0xb0aaa0 });
      at('pipes', -14.5, 4); at('skip', -14.5, -3); at('cable_drum', 13, 11.5, rr(0, 6)); at('digger', 8.5, 1.5, rr(0, 6.28)); at('sign', 9.8, 14.6); if (Q.hi && rnd() < 0.6) at('crane', 9.5, -8.5, rr(0, 6.28), rr(0.75, 0.85)); else at('forklift', 9, -8, rr(0, 6.28)); return true; };

    // ---------- the cemetery ----------
    const cemetery = () => { const S = roadSite(ROADS, 40, 31, 2.5, 1.2, 80, (x, z) => wood(x, z) < 0.35 && inTown(x, z, 220) && !inTown(x, z, 26)); if (!S) return false; const { F, a } = S, at = (type, lx, lz, ry = a, s = 1, o) => { const [x, z] = F(lx, lz); return set(type, x, z, ry, s, o); };
      pad(F, 0, 0, 39, 30, 'lawn'); pad(F, 0, 2, 2.6, 26, 'gravel'); pad(F, 0, 1, 34, 2.2, 'gravel'); ring(F, 39.5, 30.5, 'wall', 4.4, 0, 2.3, { sy: rr(1.15, 1.5) }); at('gate', 0, 15.25);
      for (const sx of [-1, 1]) for (const lz of [10.6, 4.9, -3.5, -9.4]) for (let c = 0; c < 2; c++) { if (lz < -8 && c === 0) continue; if (rnd() < 0.88) at(rnd() < 0.08 ? 'tomb' : 'graves', sx * (5.2 + c * 7.6), lz, a + (rnd() < 0.5 ? Math.PI : 0)); }
      at('cross', 0, 1, a, 1.1); { const [x, z] = F(0, -9.5), sw = Math.abs(Math.cos(a)) > 0.5, w = sw ? 5.4 : 7.6, d = sw ? 7.6 : 5.4, b = addBuilding(x, z, w, d, 4.2, pick(['#e8e2d4', '#d8ceb8', '#e0d8c8']), 'city', { style: 1, parapet: false, wm: pick([0, 2]) }); addBox(BH, b.box); made++;
        addProp('roof_gable', x, b.y + b.h, z, w > d ? Math.PI / 2 : 0, 1, { sx: Math.min(w, d) * 1.1, sy: 2.6, sz: Math.max(w, d) * 1.05, parent: b }); at('steeple', 3.9, -7.2, a, 0.5, { tint: b.col.getHex() }); }
      for (const [lx, lz] of [[-17.5, 13], [17.5, 13], [-17.5, -13], [17.5, -13], [-7.5, -13], [7.5, -13], [-17.5, 0.5], [17.5, 0.5]]) if (rnd() < 0.8) { const [x, z] = F(lx, lz); if (th === 'siberia') addProp('birch', x, H(x, z), z, rr(0, 6.28), rr(0.9, 1.3)); else if (north) plantTree(x, z, rr(9, 13), 'fir', lk.x, lk.z); else addProp('cypress', x, H(x, z), z, rr(0, 6.28), rr(0.8, 1.2)); made++; }
      for (const lx of [-2.6, 2.6]) at('bench', lx, 8, a + (lx < 0 ? Math.PI / 2 : -Math.PI / 2)); return true; };

    // ---------- the substation where the line comes down ----------
    const substation = (near) => { const S = roadSite(ROADS, 30, 23, 2, 1.1, 110, (x, z) => wood(x, z) < 0.3 && !inTown(x, z, 22) && (!near || Math.hypot(x - near[0], z - near[1]) < near[2])); if (!S) return null; const { F, a } = S;
      pad(F, 0, 0, 29, 22, 'gravel'); ring(F, 29.5, 22.5, 'fence', 6, 8, 3.2, null); for (const lx of [-8, -1]) { const [x, z] = F(lx, -3); set('transformer', x, z, a); } for (const lz of [-7.5, 3.5]) { const [x, z] = F(-4.5, lz); set('gantry', x, z, a); }
      { const [x, z] = F(9, -5.5), sw = Math.abs(Math.cos(a)) > 0.5, b = addBuilding(x, z, sw ? 6 : 4.5, sw ? 4.5 : 6, 3.0, '#d8d4c8', 'city', { style: 1, parapet: false, wm: pick([1, 3]) }); addBox(BH, b.box); made++; } { const [x, z] = F(10, 4); set('cable_drum', x, z, rr(0, 6)); } { const [x, z] = F(12.5, 12.2); set('sign', x, z, a); } return S; };

    // ---------- a breaker's yard ----------
    const scrapyard = () => { const S = roadSite(ROADS, 32, 25, 2, 1.2, 60, (x, z) => wood(x, z) < 0.3 && inTown(x, z, 260) && !inTown(x, z, 18)); if (!S) return false; const { F, a } = S;
      pad(F, 0, 0, 31, 24, 'earth'); ring(F, 31.5, 24.5, 'fence', 6, 9, 3.2, null); for (let i = 0; i < 5; i++) { const [x, z] = F(-13 + i * 3.1, -8.5 + rr(-0.5, 0.5)); set('car_stack', x, z, a + rr(-0.12, 0.12), 1, { sy: rr(0.55, 1.05) }); } for (let i = 0; i < 3; i++) { const [x, z] = F(-12.9, -1.5 + i * 3.6); set('car_stack', x, z, a + Math.PI / 2 + rr(-0.1, 0.1), 1, { sy: rr(0.5, 1) }); }
      for (let i = 0; i < 5; i++) { const [x, z] = F(rr(-7, 5), rr(-4, 6)); set(pick(['scrap', 'tyres', 'scrap', 'barrels']), x, z, rr(0, 6.28)); } { const [x, z] = F(11.5, -8); set('site_cabin', x, z, a); } { const [x, z] = F(11.5, 0.5); set('container', x, z, a); } { const [x, z] = F(5.5, -7.5); set('forklift', x, z, rr(0, 6.28)); }
      for (let i = 0; i < 2; i++) { const [x, z] = F(rr(-8, 6), rr(-2, 8)); const p = set(pick(CARS), x, z, rr(0, 6.28), 1, { tint: pick([0x5a3a28, 0x4a4a48, 0x6a4a34]) }); void p; } { const [x, z] = F(13.5, 9); set('skip', x, z, a + Math.PI / 2); } return true; };

    // ---------- glass and plastic: a market garden ----------
    const nursery = () => { const S = roadSite(ROADS, 44, 30, 3, 1.3, 70, (x, z) => wood(x, z) < 0.25 && !inTown(x, z, 20)); if (!S) return false; const { F, a } = S;
      pad(F, 13, 9.5, 16, 8, 'gravel'); const gl = euro && rnd() < 0.75 ? 2 : 0; let lx = -19; for (let i = 0; i < gl; i++) { const [x, z] = F(lx + 4.2, -2); set('glasshouse', x, z, a); lx += 9.6; } while (lx < 17) { const [x, z] = F(lx + 2.4, -4.5); set('polytunnel', x, z, a, 1, { sz: rr(1.05, 1.25) }); lx += 5.6; }
      pad(F, -8, 11.5, 22, 5, 'soil'); { const [x, z] = F(17, 10); set('pallets', x, z, a); } { const [x, z] = F(11, 11.5); set(rnd() < 0.5 ? 'van' : 'pickup_civ', x, z, a + Math.PI / 2); } { const [x, z] = F(20.6, 7.4); set('watertank', x, z, 0); } { const [x, z] = F(6.5, 11.8); set('crates', x, z, rr(0, 6)); } return true; };

    // ---------- where the country is worked: a gravel pit's plant, or a sawmill up north ----------
    const works = () => { const S = roadSite(ROADS, 48, 34, 3, 1.5, 90, (x, z) => wood(x, z) < 0.35 && !inTown(x, z, 45)); if (!S) return false; const { F, a } = S, at = (type, lx, lz, ry = a, s = 1, o) => { const [x, z] = F(lx, lz); return set(type, x, z, ry, s, o); };
      pad(F, 0, 0, 47, 33, north ? 'earth' : 'gravel');
      if (north) { for (let i = 0; i < 5; i++) at('logstack', -19 + i * 3.4, -9, a + rr(-0.05, 0.05), rr(1, 1.25)); for (let i = 0; i < 3; i++) at('logstack', -19 + i * 3.4, 2, a + rr(-0.05, 0.05), rr(0.9, 1.15)); at('saw_shed', 9, -9.5, a, 1); at('conveyor', 17, 3.5, a + Math.PI, 0.6); at('heap', 17, 10.5, 0, 0.5, { tint: 0xc8a870 }); for (let i = 0; i < 4; i++) at('lumber', 1 + i * 2.2, 3.5, a + rr(-0.04, 0.04), 1, { sy: rr(0.6, 1.1) }); for (let i = 0; i < 3; i++) at('lumber', 2 + i * 2.2, 10, a + rr(-0.04, 0.04), 1, { sy: rr(0.5, 1) }); at('forklift', -3, 9, rr(0, 6.28)); at('truck_civ', -12, 11, a + Math.PI / 2); at('site_cabin', 20, -10); at('oil_tank', 20.5, -3); }
      else { at('heap', -13, -7, rr(0, 6), 1.1, { tint: 0x9a9890 }); at('heap', -1, -9, rr(0, 6), 0.85, { tint: dry ? 0xc8a878 : 0xc8b080 }); at('heap', -15, 7, rr(0, 6), 0.7, { tint: 0xb8b4aa }); at('conveyor', -3.5, 3, a + Math.PI * 0.75, 0.9); at('conveyor', 8, -6, a - Math.PI / 2, 0.8); at('heap', 15.5, -8.5, rr(0, 6), 0.6, { tint: 0x9a9890 }); at('digger', 6, 7, rr(0, 6.28)); at('truck_civ', 14, 9, a + Math.PI / 2); at('site_cabin', 20, 0); at('skip', 0, 12.5, a + Math.PI / 2); at('cable_drum', 19, 9, rr(0, 6)); at('pipes', -6, 12.5, a + Math.PI / 2); }
      at('sign', 21, 15.5); return true; };

    // ---------- sun and wind ----------
    const solar = () => { for (let t = 0; t < 40; t++) { const an = rr(0, 6.283), d = rr(500, RMAX * 0.8), cx = lk.x + Math.cos(an) * d, cz = lk.z + Math.sin(an) * d; if (wood(cx, cz) > 0.15 || inTown(cx, cz, 40) || !site(cx, cz, 23, 17, 1.4)) continue; const F = frame(cx, cz, 0);
        for (let r = 0; r < 5; r++) for (let c = 0; c < 7; c++) { const [x, z] = F(-19.5 + c * 6.5, -13 + r * 6.4); set('solar_row', x, z, 0); } ring(F, 46.5, 34.5, 'fence', 6, 0, 3.2, null); { const [x, z] = F(20.5, 15); set('transformer', x, z, 0, 0.6); } return true; } return false; };
    const turbines = () => { let best = null; for (let t = 0; t < 70; t++) { const an = rr(0, 6.283), d = rr(1300, Math.min(size - 200, 3800)), x = lk.x + Math.cos(an) * d, z = lk.z + Math.sin(an) * d, h = H(x, z); if (Math.abs(x) > size - 150 || Math.abs(z) > size - 150 || wood(x, z) > 0.3 || (W.hasWater && h < 3)) continue; if (!best || h > best.h) best = { x, z, h, an }; } if (!best) return 0;
      const n = ri(3, 6), dir = best.an + Math.PI / 2 + rr(-0.5, 0.5); let k = 0; const face = rr(0, 6.28); for (let i = 0; i < n; i++) { const t = (i - (n - 1) / 2) * rr(260, 330); for (let j = 0; j < 7; j++) { const x = best.x + Math.cos(dir) * t + rr(-30, 30) * (1 + j), z = best.z + Math.sin(dir) * t + rr(-30, 30) * (1 + j); if (Math.abs(x) > size - 100 || Math.abs(z) > size - 100 || wood(x, z) > 0.4 || inTown(x, z, 80) || !site(x, z, 6, 6, 3.2)) continue; set('wind_turbine', x, z, face + rr(-0.15, 0.15), rr(0.9, 1.1)); patches.push({ pts: [[x - 6, z], [x + 6, z]], w: 12, surf: 'gravel', walk: false }); k++; break; } } return k; };

    // ---------- the power line: pylons from one edge of the map to the other, the conductors sagging between them ----------
    const powerLine = () => { for (let t = 0; t < 12; t++) { const an = rr(0, 3.1416), off = rr(500, 1500) * (rnd() < 0.5 ? -1 : 1), dx = Math.cos(an), dz = Math.sin(an), ox = lk.x - dz * off, oz = lk.z + dx * off, ry = Math.atan2(dx, dz), run = []; let miss = 0, tot = 0;
        for (let s = -RMAX; s <= RMAX; s += 310) { let x = ox + dx * s, z = oz + dz * s; if (Math.abs(x) > size - 40 || Math.abs(z) > size - 40) continue; tot++; let ok = false; for (let j = 0; j < 5 && !ok; j++) { const xs = x + dx * j * 14 * (j % 2 ? 1 : -1), zs = z + dz * j * 14 * (j % 2 ? 1 : -1); if (flat(xs, zs, 5, 3.2) && !hitBox(BH, xs - 9, zs - 9, xs + 9, zs + 9, null) && !(nearRoad(RH, xs, zs, 20) && NR.d < 5) && !own(xs - 8, zs - 8, xs + 8, zs + 8)) { x = xs; z = zs; ok = true; } } if (ok) run.push([x, z]); else { miss++; run.push(null); } }
        if (tot < 6 || miss > tot * 0.25) continue; let prev = null;
        for (const q of run) { if (!q) { prev = null; continue; } const [x, z] = q; grub = []; built = false; q0 = x - 5; q1 = z - 5; q2 = x + 5; q3 = z + 5; W.grid.query(q0, q1, q2, q3, sift); if (built) { prev = null; continue; } for (const p of grub) { kill.add(p); p.box.dead = true; }
          const p = addProp('pylon', x, H(x, z), z, ry, 1); take(x - 4, z - 4, x + 4, z + 4); T.CL.push(x - 7, z - 7, x + 7, z + 7); made++; if (prev) wires.push({ a: prev, b: p }); prev = p; }
        return run.filter(Boolean); } return null; };

    // ---------- the farmyard ----------
    const yard = (b) => { const R = Math.max(b.w, b.d) / 2, around = (type, d0, d1, ry, s, o) => { for (let t = 0; t < 7; t++) { const an = rr(0, 6.283), d = R + rr(d0, d1), p = drop(type, b.x + Math.cos(an) * d, b.z + Math.sin(an) * d, ry ?? rr(0, 6.283), s, o, 0.4, 1.2); if (p) return p; } return null; }, P = (pr, ...a) => { if (rnd() < pr) around(...a); };
      if (th === 'siberia') { P(0.7, 'hayrick', 5, 16, 0, rr(0.85, 1.15)); P(0.35, 'hayrick', 5, 18, 0, rr(0.8, 1.1)); P(0.4, 'well_crane', 4, 10); P(0.6, 'logstack', 3, 12); P(0.35, 'coop', 3, 9); P(0.4, 'dungheap', 6, 14); P(0.3, 'farm_trailer', 4, 12); P(0.25, 'tractor', 4, 10); P(0.3, 'plough', 5, 12); }
      else if (dry) { P(0.3, 'farm_trailer', 4, 12); P(0.2, 'tractor', 4, 10); P(0.35, 'dungheap', 6, 14); P(0.3, 'handpump', 3, 9); P(th === 'arab' ? 0.35 : 0.1, 'cistern', 5, 12); P(0.25, 'windpump', 6, 16); P(0.3, 'trough', 4, 10); P(0.3, 'kraal', 5, 12); P(0.2, 'plough', 5, 12); if (th === 'africa') { P(0.6, 'granary', 3, 8); P(0.4, 'granary', 3, 9); } }
      else { P(0.5, 'hay_barn', 5, 14, rnd() < 0.5 ? 0 : Math.PI / 2); P(0.45, 'feed_silo', 2, 7, 0, rr(0.9, 1.15)); P(0.25, 'feed_silo', 2, 8, 0, rr(0.8, 1)); P(0.45, 'bale_stack', 4, 13); P(0.4, 'dungheap', 6, 15); P(0.35, 'plough', 5, 13); P(0.4, 'farm_trailer', 4, 13); P(0.35, 'tractor', 4, 11); P(0.3, 'coop', 3, 9); P(0.3, 'feeder', 7, 16); P(0.22, 'oil_tank', 1.2, 3); P(0.3, 'bale_wrap', 5, 14); P(th === 'alpine' ? 0.6 : 0.25, 'logstack', 4, 12); P(0.07, 'dovecote', 6, 14); P(0.2, 'trough', 5, 12); P(0.15, 'lpg_tank', 3, 8); } };

    // ---------- what is left in the fields ----------
    const fieldsOf = () => ((info.nature && info.nature.fields) || []).filter((f) => Math.hypot((f.x0 + f.x1) / 2 - lk.x, (f.z0 + f.z1) / 2 - lk.z) < RMAX);
    const mown = (f) => { const w = f.x1 - f.x0, d = f.z1 - f.z0, an = (rnd() < 0.5 ? 0 : Math.PI / 2) + rr(-0.12, 0.12), ca = Math.cos(an), sa = Math.sin(an), cx = (f.x0 + f.x1) / 2, cz = (f.z0 + f.z1) / 2, R = Math.hypot(w, d) / 2, rowG = rr(17, 26), tint = pick([0xd8b868, 0xc8a858, 0xe0c478]); let k = 0;
      for (let v = -R; v < R && k < 30; v += rowG) for (let u = -R + rr(0, 20); u < R && k < 30; u += rr(16, 34)) { const x = cx + ca * u - sa * v + rr(-2, 2), z = cz + sa * u + ca * v + rr(-2, 2); if (x < f.x0 + 4 || x > f.x1 - 4 || z < f.z0 + 4 || z > f.z1 - 4 || wood(x, z) > 0.3) continue; if (drop('haybale', x, z, -an + Math.PI / 2 + rr(-0.25, 0.25), rr(0.95, 1.1), { tint }, 0.1, 1.5)) k++; } return k; };
    const edge = (f, type, n, gapK) => { const alongX = rnd() < 0.5, s0 = rnd() < 0.5, sz = typeSize(type), stepL = sz[0] + gapK, ins = sz[2] / 2 + 2; let x = alongX ? rr(f.x0 + 8, Math.max(f.x0 + 9, f.x1 - 8 - n * stepL)) : (s0 ? f.x0 + ins : f.x1 - ins), z = alongX ? (s0 ? f.z0 + ins : f.z1 - ins) : rr(f.z0 + 8, Math.max(f.z0 + 9, f.z1 - 8 - n * stepL)); for (let i = 0; i < n; i++) { drop(type, x, z, alongX ? 0 : Math.PI / 2, 1, undefined, 0.1, 1.5); if (alongX) x += stepL; else z += stepL; } };

    // ---------- along the roads ----------
    const ENDS = new Map(); for (const s of ROADS) for (const q of [s.pts[0], s.pts[s.pts.length - 1]]) { const k = rkey(Math.round(q[0] / 10), Math.round(q[1] / 10)); ENDS.set(k, (ENDS.get(k) || 0) + 1); }
    const wayside = () => { for (const st of ROADS) { if (full()) return; const P = st.pts, hw = (st.w || 8) / 2; let acc = rr(10, 60);
        for (let i = 0; i < P.length - 1; i++) { const a = P[i], b = P[i + 1], Ln = Math.hypot(b[0] - a[0], b[1] - a[1]); if (Ln < 1) continue; const dx = (b[0] - a[0]) / Ln, dz = (b[1] - a[1]) / Ln;
          for (; acc < Ln; acc += rr(38, 80)) { const px = a[0] + dx * acc, pz = a[1] + dz * acc; if (Math.hypot(px - lk.x, pz - lk.z) > RMAX) continue; const sd = rnd() < 0.5 ? -1 : 1, nx = -dz * sd, nz = dx * sd, town = inTown(px, pz, 28), ryR = Math.atan2(-nx, -nz), at = (o) => [px + nx * (hw + o), pz + nz * (hw + o)], r = rnd();
            if (town && !st.dirt) { const [x, z] = at(1.1); if (r < 0.05) drop('postbox', x, z, ryR, 1, undefined, 0.05, 0.5); else if (r < 0.08 && !mudTown) drop('phonebox', x, z, ryR, 1, undefined, 0.05, 0.5); else if (r < 0.12) drop('bollards', x, z, ryR, 1, undefined, 0.05, 0.5); else if (r < 0.15 && !dry) { if (drop('bikerack', x, z, ryR, 1, undefined, 0.05, 0.5) && rnd() < 0.8) set('bicycle', x + dx * 0.33, z + dz * 0.33, ryR + 0.12); }
              else if (r < 0.17 && !dry) { const [x2, z2] = at(1.6); drop('adcolumn', x2, z2, rr(0, 6), 1, undefined, 0.05, 0.7); } else if (r < 0.185) drop('flagpole', x, z, ryR, 1, undefined, 0.05, 0.5); else if (r < 0.2) drop('signpost', x, z, ryR + rr(-0.4, 0.4), 1, undefined, 0.05, 0.5); }
            else if (!town) { const w = wood(px, pz);
              if (w > 0.45 && r < 0.2 && !dry) { const [x, z] = at(3.2); drop('logstack', x, z, Math.atan2(dx, dz) + rr(-0.08, 0.08), rr(0.9, 1.15), undefined, 0.2, 0.8); }
              else if (r < 0.035 && (euro || north)) { const [x, z] = at(2.2); drop(rnd() < 0.5 ? 'shrine' : 'cross', x, z, ryR, rr(0.9, 1.1), undefined, 0.1, 0.8); }
              else if (r < 0.1 && !dry && w < 0.2) { const n = ri(4, 9), g = ri(1, n - 2), tint = pick([0x7e684e, 0x6a5440, 0x9a8a78]); for (let k = 0; k < n; k++) { const x = px + nx * (hw + 2.4) + dx * (k - n / 2) * 4, z = pz + nz * (hw + 2.4) + dz * (k - n / 2) * 4; drop(k === g ? 'fieldgate' : 'railfence', x, z, Math.atan2(-dz, dx), 1, k === g ? undefined : { tint }, 0.02, 0.8); } }
              else if (r < 0.13 && w < 0.3) { const [x, z] = at(1.6); drop('signpost', x, z, ryR + rr(-0.5, 0.5), 1, undefined, 0.05, 0.6); }
              else if (r < 0.16 && th === 'africa') { const [x, z] = at(rr(4, 14)); drop('termite', x, z, rr(0, 6), rr(0.7, 1.3), undefined, 0.2, 1); } } }
          acc -= Ln; } } };
    const mudTown = BL.length > 0 && BL.filter((b) => b.kind === 'mud').length > BL.length * 0.5;

    // ---------- the open country: what stands alone ----------
    const scatter = (n, fn) => { for (let i = 0; i < n && !full(); i++) { const an = rr(0, 6.283), d = Math.sqrt(rnd()) * RMAX * 0.92, x = lk.x + Math.cos(an) * d, z = lk.z + Math.sin(an) * d; if (Math.abs(x) > size || Math.abs(z) > size) continue; fn(x, z, wood(x, z)); } };
    const woodEdge = (x, z, w) => w > 0.25 && w < 0.6 && (wood(x + 30, z) < 0.15 || wood(x - 30, z) < 0.15 || wood(x, z + 30) < 0.15 || wood(x, z - 30) < 0.15);

    // ---------- the water's edge ----------
    const shore = (n) => { let k = 0; const JT = []; for (let t = 0; t < 700 && k < n && BL.length; t++) { const b = BL[ri(0, BL.length - 1)]; if (Math.hypot(b.x - lk.x, b.z - lk.z) > RMAX || H(b.x, b.z) < 1.2) continue; const an = rr(0, 6.283), dx = Math.cos(an), dz = Math.sin(an); let s = 0, hit = -1; for (s = 8; s < 320; s += 3) { const h = H(b.x + dx * s, b.z + dz * s); if (h < 0.35) { hit = s; break; } } if (hit < 0) continue;
        const sx = b.x + dx * hit, sz = b.z + dz * hit; if (JT.some((q) => Math.hypot(q[0] - sx, q[1] - sz) < 150)) continue; if (H(sx + dx * 9, sz + dz * 9) > -0.2 || H(sx + dx * 14, sz + dz * 14) > -0.2 || H(sx - dx * 5, sz - dz * 5) < 0.4 || H(sx - dx * 5, sz - dz * 5) > 3.2) continue; if ((nearRoad(RH, sx, sz, 30) && NR.d < 8) || hitBox(BH, sx - 8, sz - 8, sx + 8, sz + 8, null) || props(sx - 7, sz - 7, sx + 7, sz + 7) || own(sx - 6, sz - 6, sx + 6, sz + 6)) continue;
        const ry = Math.atan2(dx, dz), jx = sx + dx * 4.5, jz = sz + dz * 4.5; { const jp = addProp('jetty', jx, 0.12, jz, ry, 1, { sx: rr(0.9, 1.15) }); jp.box.y1 += 0.12 - jp.y; jp.y = 0.12; JT.push([sx, sz]); } take(sx - 6, sz - 6, sx + 6, sz + 6); made++; k++; patches.push({ pts: [[sx - dx * 1.2, sz - dz * 1.2], [sx - dx * 9, sz - dz * 9]], w: 1.6, surf: 'earth', walk: false });
        { const s1 = rnd() < 0.5 ? -1 : 1; for (const sd of rnd() < 0.45 ? [s1, -s1] : [s1]) { const u = rr(4, 9); addProp('rowboat', jx + dx * (u - 4.5) - dz * sd * 1.9, -0.16, jz + dz * (u - 4.5) + dx * sd * 1.9, ry + rr(-0.25, 0.25) + (rnd() < 0.5 ? Math.PI : 0), rr(0.9, 1.1)); made++; } } if (rnd() < 0.4) { const p = drop('rowboat', sx - dx * 5 - dz * 3, sz - dz * 5 + dx * 3, rr(0, 6.28), 1, undefined, 0.1, 1); if (p) p.q.setFromEuler(new THREE.Euler(0, p.ry, 2.9)), p.y += 0.55; } } return k; };

    // ================= in order: the big places first, while there is room =================
    T.CL = [];
    const stats = { fuel: 0, site: 0, cem: 0, sub: 0, scrap: 0, nurs: 0, solar: 0, turb: 0, pyl: 0, farms: 0, bales: 0, jet: 0 };
    const towny = BL.length > 12, cityish = BL.filter((b) => b.h > 9).length > 10;
    if (towny && PAVED.length) { if (fuel()) stats.fuel++; if (kq > 0.4 && BL.length > 220 && fuel()) stats.fuel++; }
    if (towny && (cityish || th !== 'africa') && building()) stats.site++; if (cityish && kq > 0.4 && rnd() < 0.6 && building()) stats.site++;
    if (towny && !dry && cemetery()) stats.cem++;
    if (kq > 0.3) { const line = powerLine(); if (line) { stats.pyl = line.length; const mid = line[Math.floor(line.length / 2)]; if (substation([mid[0], mid[1], 900]) || substation([mid[0], mid[1], 2200]) || substation(null)) stats.sub++; } }
    if (towny && th !== 'africa' && kq > 0.3 && scrapyard()) stats.scrap++;
    if (kq > 0.3 && (euro || th === 'arab' || (th === 'alpine' && rnd() < 0.5)) && nursery()) stats.nurs++; if (euro && kq > 0.5 && rnd() < 0.6 && nursery()) stats.nurs++;
    if (kq > 0.3 && works()) stats.works = 1;
    if (kq > 0.4 && (th === 'modern' || th === 'arab' || (th === 'euro' && rnd() < 0.7)) && solar()) stats.solar++;
    if (th === 'modern' || th === 'euro' || (th === 'arab' && rnd() < 0.35)) stats.turb = turbines();
    for (const b of farms.slice(0, Q.hi ? 60 : Q.level === 'media' ? 26 : 10)) { if (full()) break; yard(b); stats.farms++; }
    // huts and cabins keep their own things by the door
    { let k = 0; const cap = Q.hi ? 260 : 90; for (const p of L.PROPS.slice()) { if (k > cap || full()) break; const n = p.t.name; if (n !== 'hut' && n !== 'izba' && n !== 'shack') continue; if (Math.hypot(p.x - lk.x, p.z - lk.z) > RMAX) continue; const R = 4, nearby = (type, pr, d0, d1, s) => { if (rnd() > pr) return; for (let t = 0; t < 5; t++) { const an = rr(0, 6.283), d = R + rr(d0, d1); if (drop(type, p.x + Math.cos(an) * d, p.z + Math.sin(an) * d, rr(0, 6.283), s ?? 1, undefined, 0.3, 1)) { k++; return; } } };
        if (n === 'hut') { nearby('granary', 0.42, 0.5, 4, rr(0.85, 1.15)); nearby('kraal', 0.16, 2, 7); nearby('handpump', 0.03, 3, 9); nearby('trough', 0.06, 2, 6); } else if (n === 'izba') { nearby('hayrick', 0.3, 3, 10, rr(0.8, 1.1)); nearby('logstack', 0.3, 1, 6, rr(0.8, 1)); nearby('well_crane', 0.12, 3, 8); nearby('coop', 0.14, 2, 6); nearby('railfence', 0.25, 2, 6); } else { nearby('tyres', 0.2, 1, 4); nearby('scrap', 0.15, 1, 5); nearby('oil_tank', 0.08, 0.5, 2); nearby('handpump', 0.05, 2, 6); } } }
    { const FL = fieldsOf(); for (let i = FL.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [FL[i], FL[j]] = [FL[j], FL[i]]; } let k = 0;
      for (const f of FL) { if (full() || k > (Q.hi ? 46 : 18)) break; const r = rnd(); k++; if (!dry && (f.crop === 'wheat' || !f.crop) && r < 0.4) stats.bales += mown(f); else if (!dry && r < 0.52) edge(f, 'bale_wrap', ri(2, 5), 0.3); else if (r < 0.62) { const x = rr(f.x0 + 10, f.x1 - 10), z = rr(f.z0 + 10, f.z1 - 10); drop('scarecrow', x, z, rr(0, 6.28), rr(0.9, 1.1), undefined, 0.1, 2); } else if (r < 0.7 && !north) { const x = rnd() < 0.5 ? f.x0 + 4 : f.x1 - 4, z = rr(f.z0 + 6, f.z1 - 6); drop('windpump', x, z, rr(0, 6.28), 1, undefined, 0.2, 2); }
        else if (r < 0.78 && !dry) edge(f, 'polytunnel', ri(2, 4), 1.0); else if (r < 0.84 && !dry) { const x = rr(f.x0 + 8, f.x1 - 8), z = rnd() < 0.5 ? f.z0 + 4 : f.z1 - 4; if (drop('farm_trailer', x, z, rr(0, 6.28), 1, undefined, 0.2, 1.5) && rnd() < 0.6) drop('tractor', x + rr(4, 7), z + rr(-2, 2), rr(0, 6.28), 1, undefined, 0.2, 1.5); } else if (r < 0.9 && !dry) edge(f, 'bale_stack', 1, 0); } }
    wayside();
    scatter(Math.round(900 * kq), (x, z, w) => { const r = rnd(), town = inTown(x, z, 45);
      if (town) return;
      if (th === 'africa') { if (r < 0.12 && w < 0.5) drop('termite', x, z, rr(0, 6), rr(0.6, 1.5), undefined, 0.2, 2); else if (r < 0.128) drop('ruin', x, z, pick([0, Math.PI / 2]), rr(0.8, 1.1), { tint: pick([0xb07a4e, 0xc08a5a]) }, 0.5, 3); else if (r < 0.14) drop('windpump', x, z, rr(0, 6), 1, undefined, 0.2, 2); return; }
      if (th === 'arab') { if (r < 0.012 && flat(x, z, 6, 0.9)) { const a = rr(0, 6.28), F = frame(x, z, a), nT = ri(1, 3); for (let i = 0; i < nT; i++) { const [tx, tz] = F((i - (nT - 1) / 2) * 11, rr(-1, 1)); drop('bedouin_tent', tx, tz, a + rr(-0.15, 0.15), rr(0.85, 1.1), undefined, 0.3, 3); } const [kx, kz] = F(rr(-6, 6), 9); for (let i = 0; i < 9; i++) { const q = i / 9 * 6.283; drop('kraal', kx + Math.cos(q) * 5.5, kz + Math.sin(q) * 5.5, -q + Math.PI / 2, 1, undefined, 0, 2); } const [px, pz] = F(rr(-10, 10), -7); drop('pickup_civ', px, pz, rr(0, 6.28), 1, undefined, 0.2, 2); }
        else if (r < 0.02) drop('marabout', x, z, pick([0, Math.PI / 2, Math.PI, -Math.PI / 2]), rr(0.85, 1.1), undefined, 0.5, 4); else if (r < 0.04) drop('cistern', x, z, rr(0, 6), rr(0.8, 1.1), undefined, 0.3, 2); else if (r < 0.055) drop('ruin', x, z, pick([0, Math.PI / 2]), rr(0.8, 1.15), { tint: pick([0xc8b090, 0xb8a078, 0xd0bc98]) }, 0.5, 3); else if (r < 0.07) drop('windpump', x, z, rr(0, 6), 1, undefined, 0.2, 2); return; }
      if (woodEdge(x, z, w)) { if (r < 0.3) drop('hunting_stand', x, z, rr(0, 6.28), rr(0.9, 1.15), undefined, 0.2, 3); else if (r < 0.42) drop('logstack', x, z, rr(0, 6.28), rr(0.9, 1.2), undefined, 0.2, 2); return; }
      if (w > 0.2) return;
      if (r < 0.012) drop('ruin', x, z, pick([0, Math.PI / 2]), rr(0.85, 1.15), undefined, 0.5, 3); else if (r < 0.03 && north) drop('hayrick', x, z, 0, rr(0.85, 1.2), undefined, 0.3, 3); else if (r < 0.022 && !north) drop('windpump', x, z, rr(0, 6), 1, undefined, 0.2, 3); else if (r < 0.04) drop('feeder', x, z, rr(0, 6), 1, undefined, 0.2, 3);
      else if (r < 0.05) { if (drop('trough', x, z, rr(0, 6), 1, undefined, 0.2, 3)) for (let i = 0; i < ri(3, 6); i++) drop('railfence', x + (i - 2) * 4, z + 5, 0, 1, undefined, 0.02, 2); } else if (r < 0.06) drop('caravan', x, z, rr(0, 6.28), 1, undefined, 0.3, 3); else if (r < 0.068) drop('shrine', x, z, rr(0, 6.28), 1, undefined, 0.2, 2); });
    if (W.hasWater) stats.jet = shore(Q.hi ? 9 : 4);
    // squares and parks: something to gather round
    for (const pz of info.plazas || []) { if (pz.kind === 'park' && pz.r > 14) { if (rnd() < 0.6) drop('bandstand', pz.x + rr(-3, 3), pz.z + rr(-3, 3), 0, 1, undefined, 0.5, 1); else drop('statue', pz.x, pz.z, rr(0, 6.28), rr(0.9, 1.2), undefined, 0.3, 1); } }
    for (const p of (L.SETS && L.SETS.fountain) || L.PROPS.filter((q) => q.t.name === 'fountain')) { let k = 0; const a0 = rr(0, 6.283); for (let i = 0; i < 16 && k < 5; i++) { const an = a0 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.24, d = 8.5 + (i % 3) * 3.2; if (drop('cafe_set', p.x + Math.cos(an) * d, p.z + Math.sin(an) * d, rr(0, 6.28), 1, undefined, 0.05, 0.8)) k++; } for (const s of [-1, 1]) drop('flagpole', p.x + s * 7.5, p.z + 7.5, 0, 1, undefined, 0.05, 0.5); }
    if (towny && !mudTown) { const S = roadSite(PAVED.length ? PAVED : ROADS, 9, 9, 1.5, 0.8, 50, (x, z) => inTown(x, z, 40)); if (S) { pad(S.F, 0, 0, 9, 9, 'cobble'); const [x, z] = S.F(0, 0); set(rnd() < 0.65 ? 'monument' : 'statue', x, z, S.a); for (const lx of [-3.4, 3.4]) { const [bx, bz] = S.F(lx, 3.6); set('flagpole', bx, bz, S.a); const [cx, cz] = S.F(lx, -3.2); set('bench', cx, cz, S.a); } const [qx, qz] = S.F(0, 4.2); set('bollards', qx, qz, S.a); } }
    // ================= more of everything (kit2.js): the shore, the roadside, the farm, works, what each country has of its own =================
    const more = () => { if (Q.level === 'bassa') return 0; const m0 = made, hi = Q.hi, sea = W.hasWater && (M.waterKind === 'costa' || (!M.waterKind && M.id !== 'fiume' && M.id !== 'periferia')), fresh = W.hasWater && !sea, far = (x, z) => Math.hypot(x - lk.x, z - lk.z) > RMAX;
      const afloat = (type, x, z, ry, y, need, s = 1, o) => { if (H(x, z) > -need || far(x, z)) return null; const p = addProp(type, x, y, z, ry, s, o); made++; return p; };
      // points on the water's edge: [x, z, dx, dz], (dx, dz) pointing out over the water
      const shorePts = (n, lo, hi2, ok) => { const out = []; for (let t = 0; t < 2600 && out.length < n; t++) { const an = rr(0, 6.283), d = Math.sqrt(rnd()) * RMAX * 0.95, x = lk.x + Math.cos(an) * d, z = lk.z + Math.sin(an) * d, h = H(x, z); if (h < lo || h > hi2) continue; let gx = H(x + 6, z) - H(x - 6, z), gz = H(x, z + 6) - H(x, z - 6); const gl = Math.hypot(gx, gz); if (gl < 0.04) continue; gx /= -gl; gz /= -gl; let w = 0; for (let s = 6; s < 96; s += 6) if (H(x + gx * s, z + gz * s) < -0.3) { w = s; break; } if (!w || (ok && !ok(x, z))) continue; if (out.some((q) => Math.hypot(q[0] - x, q[1] - z) < 90)) continue; out.push([x, z, gx, gz, w]); } return out; };
      if (W.hasWater) {
        // boats at the jetties, and the fishermen's things where the jetty meets the land
        let nj = 0; for (const p of L.PROPS.filter((q) => q.t.name === 'jetty')) { if (nj++ > (hi ? 9 : 4) || full()) break; const dx = Math.sin(p.ry), dz = Math.cos(p.ry), side = rnd() < 0.5 ? 1 : -1, r = rnd();
          /* the water shelves gently: the bigger boats lie at anchor where it is deep enough, only a dinghy comes alongside */
          const out = (need, d0) => { for (let d = d0; d < 140; d += 6) { const x = p.x + dx * d + dz * side * rr(-14, 14), z = p.z + dz * d - dx * side * rr(-14, 14); if (H(x, z) < -need) return [x, z]; } return null; };
          if (sea && r < 0.7) { const q = out(1.35, 14); if (q) afloat('fishing_boat', q[0], q[1], rr(0, 6.28), -0.42, 1.25); } if (r > 0.35) { const q = out(1.4, 20); if (q) afloat('sailboat', q[0], q[1], rr(0, 6.28), -0.3, 1.3); } afloat('dinghy', p.x + dx * 5 + dz * side * 2.2, p.z + dz * 5 - dx * side * 2.2, p.ry + rr(-0.3, 0.3), -0.22, 0.28);
          for (let k = 0; k < ri(2, 4); k++) afloat('mooring_buoy', p.x + dx * rr(14, 60) + dz * rr(-24, 24), p.z + dz * rr(14, 60) - dx * rr(-24, 24), rr(0, 6), -0.1, 0.7);
          const fx = p.x - dx * 8.5, fz = p.z - dz * 8.5, F = frame(fx, fz, p.ry), at = (type, lx, lz, ry, s, o) => { const [x, z] = F(lx, lz); if (H(x, z) < 0.45) return null; return drop(type, x, z, ry ?? rr(0, 6.28), s ?? 1, o, 0.2, 0.8); };
          if (sea) { if (rnd() < 0.7) at('net_rack', rr(4, 7) * side, rr(-3, 0), p.ry + Math.PI / 2 + rr(-0.3, 0.3)); if (rnd() < 0.6) at('lobster_pots', -side * rr(3, 5), rr(-2, 1)); if (rnd() < 0.6) at('fish_crates', -side * rr(1.5, 2.5), rr(-3, -1)); if (rnd() < 0.5) at('hauled_boat', side * rr(8, 12), rr(-5, -1), p.ry + rr(-0.4, 0.4)); if (rnd() < 0.4) at('boat_winch', side * 3, 1.5, p.ry); }
          else { if (rnd() < 0.6) at('canoe', side * rr(3, 6), rr(-2, 1), p.ry + rr(-0.5, 0.5)); if (rnd() < 0.3) at('net_rack', -side * rr(4, 7), rr(-3, 0), p.ry + Math.PI / 2); }
          if (rnd() < 0.35) at('boat_trailer', -side * rr(7, 11), rr(-7, -3)); for (const s of [-1, 1]) if (rnd() < 0.6) at('quay_bollard', s * 1.6, 0.6, 0); }
        if (sea) { // a bathing beach below the town: rows of umbrellas, cabins, the lifeguard
          for (const [x, z, dx, dz] of shorePts(hi ? 3 : 1, 0.75, 1.5, (x, z) => inTown(x, z, 340) && !inTown(x, z, 12) && wood(x, z) < 0.3)) { if (full()) break; const a = Math.atan2(dx, dz), F = frame(x, z, a), at = (type, lx, lz, ry, o) => { const [px, pz] = F(lx, lz), h = H(px, pz); if (h < 0.45 || h > 3) return null; return drop(type, px, pz, ry ?? a, 1, o, 0.15, 1); }, n = ri(5, 9), tint = pick([0xd84030, 0x2f7fc0, 0xe8c030, 0x3a9a6a, 0xe87a30]);
            for (let r = 0; r < 2; r++) for (let k = 0; k < n; k++) if (rnd() < 0.9) at('beach_umbrella', (k - (n - 1) / 2) * 4.7, -2.5 - r * 4.6, a + rr(-0.12, 0.12), { tint: rnd() < 0.8 ? tint : 0xf0f0ec });
            at('lifeguard_tower', rr(-3, 3), 2.2); at('beach_cabins', -n * 2.4 - 8, -9); at('beach_cabins', n * 2.4 + 8, -9); at('beach_kiosk', rr(-6, 6), -15.5); at('volley_net', n * 2.4 + 10, -1.5, a + Math.PI / 2); at('kayak_rack', -n * 2.4 - 7, -1.5, a + Math.PI / 2); for (let k = 0; k < 3; k++) at('pedalo', -n * 2.4 - 3 + k * 2.4, 3.6, a + rr(-0.3, 0.3)); }
          // a mole of rock reaching out from the shore, a sea mark on its head
          if (towny) for (const [x, z, dx, dz] of shorePts(1, 0.5, 1.6, (x, z) => inTown(x, z, 420) && !inTown(x, z, 20))) { const a = Math.atan2(dx, dz), n = hi ? 7 : 5; let last = null; for (let k = 0; k < n; k++) { const px = x + dx * (2 + k * 8.4), pz = z + dz * (2 + k * 8.4); last = addProp('breakwater', px, Math.max(-1.25, Math.min(0.2, H(px, pz))) - 0.1, pz, a + rr(-0.06, 0.06), 1, { sx: rr(0.9, 1.15) }); made++; if (k % 2) for (const s of [-1, 1]) { addProp('tetrapods', px - dz * s * 4.6, Math.max(-1.6, Math.min(0, H(px, pz))) - 0.5, pz + dx * s * 4.6, rr(0, 6.28), rr(0.85, 1.1)); made++; } }
            if (last) { addProp('seamark', last.x + dx * 3, last.y + 1.75, last.z + dz * 3, 0, 1, { tint: pick([0xc8302a, 0x2f8a4a]) }); made++; } take(x - 6, z - 6, x + 6, z + 6); }
          for (const [x, z] of shorePts(1, 1.5, 14, (x, z) => !inTown(x, z, 50) && wood(x, z) < 0.4)) { if (drop('lighthouse', x, z, 0, rr(0.9, 1.1), undefined, 1, 4)) { const a = rr(0, 6.28); drop('shed', x + Math.cos(a) * 9, z + Math.sin(a) * 9, 0, 1, undefined, 0.3, 2); } }
          for (let t = 0; t < (hi ? 16 : 6); t++) { const an = rr(0, 6.283), d = Math.sqrt(rnd()) * RMAX * 0.9, x = lk.x + Math.cos(an) * d, z = lk.z + Math.sin(an) * d, h = H(x, z); if (h > -2.5 || h < -9) continue; afloat('buoy', x, z, rr(0, 6), -0.28, 2, 1, { tint: pick([0xc8302a, 0x2f8a4a, 0xe0b020]) }); } }
        else for (const [x, z, dx, dz, w] of shorePts(hi ? 5 : 2, 0.35, 1.1, (x, z) => wood(x, z) < 0.5 && !inTown(x, z, 10))) { if (full()) break; const a = Math.atan2(dx, dz), r = rnd(); // fresh water: boat houses on piles, a hut to fish from, the mill on the river
          if (M.waterKind === 'fiume' && r < 0.3 && H(x - dx * 5, z - dz * 5) > 0.7) { if (drop('watermill', x - dx * 5, z - dz * 5, Math.atan2(-dz, dx), 1, undefined, 0.6, 3)) continue; }
          if (r < 0.65) { const p = afloat('boathouse', x + dx * (w + 2), z + dz * (w + 2), a, -0.25, 0.25, 1, { tint: pick([0x7a4a3a, 0x5a6a5a, 0x8a7a5a, 0x4a5a6a, 0x9a3a2a]) }); if (p) { take(p.x - 5, p.z - 5, p.x + 5, p.z + 5); if (rnd() < 0.6) drop('canoe', x - dx * 3 - dz * 3, z - dz * 3 + dx * 3, rr(0, 6.28), 1, undefined, 0.1, 1); } }
          else { const p = afloat('fishing_hut', x + dx * (w + 1), z + dz * (w + 1), a + Math.PI, 0.1, 0.2); if (p) take(p.x - 3, p.z - 3, p.x + 3, p.z + 3); } }
      }
      // ---------- along the roads, a second time round ----------
      const RS = ROADS.filter((s) => !s.dirt || rnd() < 0.5); let nCk = 0, nSd = 0;
      for (const st of RS) { if (full()) break; const P = st.pts, hw = (st.w || 8) / 2; let acc = rr(20, 90);
        for (let i = 0; i < P.length - 1; i++) { const a = P[i], b = P[i + 1], Ln = Math.hypot(b[0] - a[0], b[1] - a[1]); if (Ln < 1) continue; const dx = (b[0] - a[0]) / Ln, dz = (b[1] - a[1]) / Ln;
          for (; acc < Ln; acc += rr(60, 130)) { const px = a[0] + dx * acc, pz = a[1] + dz * acc; if (far(px, pz)) continue; const sd = rnd() < 0.5 ? -1 : 1, nx = -dz * sd, nz = dx * sd, town = inTown(px, pz, 28), ryR = Math.atan2(-nx, -nz), ryL = Math.atan2(dx, dz), at = (o) => [px + nx * (hw + o), pz + nz * (hw + o)], r = rnd(), D = (type, o, ry, s, op, m = 0.08, rm = 0.5) => { const [x, z] = at(o); return drop(type, x, z, ry ?? ryR, s ?? 1, op, m, rm); }, run = (type, n, o, step) => { let k = 0; for (let q = 0; q < n; q++) if (drop(type, px + nx * (hw + o) + dx * (q - n / 2) * step, pz + nz * (hw + o) + dz * (q - n / 2) * step, Math.atan2(-dz, dx) + (sd > 0 ? Math.PI : 0), 1, undefined, 0.02, 0.3)) k++; return k; };
            if (town && !st.dirt) {
              if (th === 'siberia') { if (r < 0.1) D('standpipe', 1.2); else if (r < 0.2) D('gas_pipe_arch', 2.6, ryL); else if (r < 0.27) { for (let q = 0; q < ri(2, 4); q++) drop('steel_garage', px + nx * (hw + 5.5) + dx * q * 3.5, pz + nz * (hw + 5.5) + dz * q * 3.5, ryR, 1, undefined, 0.1, 1); } else if (r < 0.33) D('bus_stop_concrete', 2.4, ryR, 1, undefined, 0.2, 0.8); else if (r < 0.38) { for (let q = 0; q < ri(2, 4); q++) drop('heat_pipes', px + nx * (hw + 4) + dx * q * 12.2, pz + nz * (hw + 4) + dz * q * 12.2, ryL, 1, undefined, 0.1, 1); } else if (r < 0.43) D('recycling_bins', 1.6); else if (r < 0.47) D('elec_box', 1.1); }
              else if (dry) { if (r < 0.07) D('tyre_stall', 3, ryR, 1, undefined, 0.2, 0.8); else if (r < 0.13) D('fuel_stall', 1.6); else if (r < 0.2) D('shade_shelter', 3.2, ryR, 1, undefined, 0.2, 0.8); else if (r < 0.3) D('market_mat', 2.2); else if (r < 0.35) D('kiosk_container', 2.6, ryR + Math.PI / 2, 1, undefined, 0.2, 0.8); else if (r < 0.4 && th === 'arab') D('carpet_rack', 1.6, ryR + Math.PI); else if (r < 0.46) D('fruit_stall', 2.2); else if (r < 0.5) D('market_cart', 1.6, rr(0, 6.28)); else if (r < 0.54) D('well_ring', 3.5, rr(0, 6.28), 1, undefined, 0.2, 1); }
              else { if (r < 0.06) D('recycling_bins', 1.6); else if (r < 0.1) D('elec_box', 1.0); else if (r < 0.13) D('street_clock', 1.0); else if (r < 0.17) D('drinking_fountain', 1.2); else if (r < 0.22) D(th === 'modern' ? 'parcel_lockers' : 'news_kiosk', 2.0, ryR, 1, undefined, 0.1, 0.8); else if (r < 0.26) D('bike_share', 1.7, ryR + Math.PI); else if (r < 0.3 && th !== 'alpine') D('ev_charger', 0.9); else if (r < 0.36) D(pick(['fruit_stall', 'flower_stall']), 2.2); else if (r < 0.39) D('market_cart', 1.6, rr(0, 6.28)); else if (r < 0.42 && th === 'modern') D('food_truck', 2.0, ryL, 1, undefined, 0.1, 0.8); else if (r < 0.45) D('sign_stop', 0.9, ryL + (sd > 0 ? 0 : Math.PI)); } }
            else if (!town) { const w = wood(px, pz), near = inTown(px, pz, 210);
              if (near && !st.dirt && nSd < 6 && r < 0.3) { if (D('sign_direction', 2.6, ryL + (sd > 0 ? 0 : Math.PI), 1, undefined, 0.1, 1)) nSd++; }
              else if (near && nCk < (hi ? 2 : 1) && r < 0.45 && !st.dirt && flat(px, pz, 8, 0.8)) { if (D('checkpoint_hut', 2.2, ryR, 1, undefined, 0.2, 0.8)) { nCk++; drop('boom_gate', px + nx * (hw + 0.7) + dx * 5, pz + nz * (hw + 0.7) + dz * 5, Math.atan2(-dz, dx), 1, undefined, 0.02, 0.2); for (let q = 0; q < 3; q++) drop('water_barrier', px + nx * (hw + 0.8) - dx * (3 + q * 2.1), pz + nz * (hw + 0.8) - dz * (3 + q * 2.1), Math.atan2(-dz, dx), 1, undefined, 0.02, 0.2); drop('sandbags', px - nx * (hw + 1.6) + dx * 2, pz - nz * (hw + 1.6) + dz * 2, ryL, 1, undefined, 0.1, 0.5); drop('jerrycans', px + nx * (hw + 4.6), pz + nz * (hw + 4.6), rr(0, 6), 1, undefined, 0.1, 0.5); drop('light_tower', px + nx * (hw + 3.2) - dx * 4, pz + nz * (hw + 3.2) - dz * 4, rr(0, 6), 1, undefined, 0.1, 0.5); } }
              else if (r < 0.05 && !st.dirt) D('sign_speed', 1.0, ryL + (sd > 0 ? 0 : Math.PI)); else if (r < 0.1) D('sign_warning', 1.0, ryL + (sd > 0 ? 0 : Math.PI)); else if (r < 0.17) D('km_stone', 0.8, ryL + (sd > 0 ? 0 : Math.PI));
              else if (r < 0.25 && !st.dirt) run('guardrail', ri(4, 9), 0.5, 4.02);
              else if (r < 0.28 && w < 0.5 && !dry) D(rnd() < 0.4 ? 'rest_shelter' : 'picnic_table', 4, rr(0, 6.28), 1, undefined, 0.3, 1.5);
              else if (r < 0.31) D('wreck_car', rr(1.6, 4), rr(0, 6.28), 1, undefined, 0.2, 0.6); else if (r < 0.325) D('wreck_truck', rr(2.5, 5), ryL + rr(-0.5, 0.5), 1, undefined, 0.3, 0.8);
              else if (r < 0.345 && !st.dirt) { for (let q = 0; q < 3; q++) drop('road_barrier', px + nx * (hw + 0.6) + dx * q * 2.4, pz + nz * (hw + 0.6) + dz * q * 2.4, Math.atan2(-dz, dx), 1, undefined, 0.02, 0.2); D('water_barrier', 0.7, Math.atan2(-dz, dx) + 0.3); }
              else if (th === 'siberia') { if (r < 0.39) D('bus_stop_concrete', 2.4, ryR, 1, undefined, 0.2, 0.8); else if (r < 0.47 && w < 0.3) run('snow_fence', ri(4, 8), 7, 4.05); }
              else if (th === 'alpine') { if (r < 0.42) D('trail_sign', 1.0, ryR + rr(-0.5, 0.5)); else if (r < 0.5 && w < 0.3) run('alp_fence', ri(4, 9), 2.2, 4.0); else if (r < 0.53) D('log_trough', 3, rr(0, 6.28)); else if (r < 0.55 && w < 0.3) run('snow_fence', ri(3, 6), 8, 4.05); }
              else if (dry) { if (r < 0.39) D('shade_shelter', 3.4, ryR, 1, undefined, 0.2, 1); else if (r < 0.42) D('well_ring', 5, rr(0, 6.28), 1, undefined, 0.2, 1); else if (r < 0.45) D('tyre_stall', 3.2, ryR, 1, undefined, 0.2, 1); } }
          } acc -= Ln; } }
      // ---------- farms: sheds, stores, machines standing about ----------
      { const KIT = dry ? [['corn_crib', 3], ['ibc_tank', 2], ['water_bowser', 2], ['loading_ramp', 1], ['raised_beds', 2], ['compost_bins', 1], ['fruit_crates', 2], ['pigsty', 1], ['brick_stacks', 1]] : [['grain_bin', 3], ['silage_clamp', 2], ['stable_block', 2], ['pigsty', 2], ['woodshed', 3], ['compost_bins', 2], ['raised_beds', 3], ['rabbit_hutch', 2], ['milk_churns', 2], ['ibc_tank', 2], ['loading_ramp', 1], ['baler', 2], ['seed_drill', 2], ['sprayer', 1], ['hay_tedder', 2], ['water_bowser', 1], ['irrigator', 1], ['fruit_crates', 2], ['corn_crib', th === 'euro' ? 2 : 0]], tot = KIT.reduce((a, k) => a + k[1], 0);
        for (const b of farms.slice(0, hi ? 50 : 18)) { if (full()) break; const R = Math.max(b.w, b.d) / 2; for (let n = ri(2, 4); n > 0; n--) { let u = rnd() * tot, type = KIT[0][0]; for (const [t, w] of KIT) { u -= w; if (u <= 0) { type = t; break; } } for (let t = 0; t < 6; t++) { const an = rr(0, 6.283), d = R + rr(6, 24) + typeSize(type)[2] / 2, x = b.x + Math.cos(an) * d, z = b.z + Math.sin(an) * d; if (!flat(x, z, Math.max(3, typeSize(type)[2] / 2), 1.2)) continue; const p = drop(type, x, z, pick([0, Math.PI / 2, Math.PI, -Math.PI / 2]) + rr(-0.1, 0.1), 1, undefined, 0.4, 1.5); if (p) { if (type === 'grain_bin' && rnd() < 0.6) drop('grain_auger', x + 6, z + rr(-2, 2), rr(0, 6.28), 1, undefined, 0.2, 1); break; } } } }
        if (!dry) { let k = 0; for (const f of fieldsOf()) { if (full() || k > (hi ? 8 : 3)) break; if (rnd() > 0.25) continue; const x = rr(f.x0 + 12, f.x1 - 12), z = rr(f.z0 + 12, f.z1 - 12); if (drop('combine', x, z, rr(0, 6.28), 1, undefined, 0.3, 3)) { k++; if (rnd() < 0.5) drop('farm_trailer', x + rr(6, 9), z + rr(-3, 3), rr(0, 6.28), 1, undefined, 0.2, 2); } }
          for (let t = 0, k = 0; t < 60 && k < (hi ? 3 : 1) && (euro || th === 'alpine'); t++) { const an = rr(0, 6.283), d = rr(200, RMAX * 0.8), x = lk.x + Math.cos(an) * d, z = lk.z + Math.sin(an) * d; if (wood(x, z) > 0.15 || inTown(x, z, 30) || !site(x, z, 22, 17, 2.2)) continue; const a = pick([0, Math.PI / 2]), F = frame(x, z, a); k++; // a vineyard: rows of vines on their wires
            for (let lz = -15; lz <= 15.1; lz += 2.75) for (let lx = -16.6; lx <= 16.7; lx += 8.3) { const [vx, vz] = F(lx, lz); set('vine_row', vx, vz, a); } const [cx, cz] = F(19.5, rr(-8, 8)); set('fruit_crates', cx, cz, rr(0, 6)); } } }
      // ---------- works and masts ----------
      if (kq > 0.3 && towny) {
        if (th !== 'africa') { const S = roadSite(PAVED.length ? PAVED : ROADS, 46, 34, 2, 1.3, 70, (x, z) => wood(x, z) < 0.3 && inTown(x, z, 420) && !inTown(x, z, 26)); if (S) { const { F, a } = S, at = (type, lx, lz, ry = a, s = 1, o) => { const [x, z] = F(lx, lz); return set(type, x, z, ry, s, o); }, tint = pick([0xe8e8e4, 0xd8d4c8, 0xb8c0c8]);
            pad(F, 0, 0, 45, 33, 'gravel'); ring(F, 45.5, 33.5, 'fence', 6, 12, 3.4, null); for (const lx of [-14, -2.5, 9]) at('tank_vertical', lx, -9, rr(0, 6.28), rr(0.85, 1), { tint }); at('pipe_rack', -2.5, 0.5, a + Math.PI / 2, 1, { sz: 2.4 }); at('weighbridge', 12, 9.5, a + Math.PI / 2); at('cell_tower', 19.5, -12); at('elec_box', 19, 2); at('ibc_tank', -19, 10); at('ibc_tank', -19, 8.6); at('sign', 14, 15.8); } }
        if (W.hasWater || th === 'modern' || th === 'euro') { const S = roadSite(ROADS, 42, 24, 2, 1.1, 60, (x, z) => wood(x, z) < 0.3 && inTown(x, z, 500) && !inTown(x, z, 30)); if (S) { const { F, a } = S; pad(F, 0, 0, 41, 23, 'gravel'); ring(F, 41.5, 23.5, 'fence', 6, 14, 3.2, null); for (const lx of [-10.5, 6.5]) { const [x, z] = F(lx, -1.5); set('clarifier', x, z, rr(0, 6.28)); } const [x, z] = F(17, 7); set('site_cabin', x, z, a); const [x2, z2] = F(17, -7); set('elec_box', x2, z2, a); } }
        for (let t = 0, k = 0; t < 12 && k < (cityish ? 3 : 1); t++) { const b = BL[ri(0, BL.length - 1)], an = rr(0, 6.28); if (far(b.x, b.z)) continue; if (drop('cell_tower', b.x + Math.cos(an) * (b.w + 8), b.z + Math.sin(an) * (b.d + 8), rr(0, 6.28), 1, undefined, 0.3, 1.5)) k++; } }
      { let best = null, bh = -1e9; for (let t = 0; t < 60; t++) { const an = rr(0, 6.283), d = rr(300, RMAX * 0.9), x = lk.x + Math.cos(an) * d, z = lk.z + Math.sin(an) * d, h = H(x, z); if (h > bh && wood(x, z) < 0.5 && !inTown(x, z, 40) && flat(x, z, 6, 2.5)) { bh = h; best = [x, z]; } } if (best && kq > 0.3) drop(th === 'alpine' && rnd() < 0.5 ? 'summit_cross' : 'telecom_mast', best[0], best[1], rr(0, 6.28), 1, undefined, 0.5, 4); }
      if (dry && towny) { const S = roadSite(ROADS, 26, 20, 2, 1.2, 50, (x, z) => inTown(x, z, 300) && !inTown(x, z, 20)); if (S) { const { F, a } = S; pad(F, 0, 0, 25, 19, 'earth'); const [x, z] = F(-4, -2); set('brick_kiln', x, z, a); for (const [lx, lz] of [[6, 4], [6, -1], [9.5, 2], [2, 6.5]]) { const [bx, bz] = F(lx, lz); set('brick_stacks', bx, bz, a + rr(-0.1, 0.1)); } const [sx, sz] = F(9, -6); set('sandpile', sx, sz, rr(0, 6), 1, { tint: 0xa86a48 }); } }
      // an army camp left standing: tents, a net over the stores, the kitchen, fuel
      for (let t = 0, k = 0; t < 80 && k < 1 && kq > 0.3; t++) { const an = rr(0, 6.283), d = rr(250, RMAX * 0.7), x = lk.x + Math.cos(an) * d, z = lk.z + Math.sin(an) * d; if (wood(x, z) > 0.45 || inTown(x, z, 60) || !site(x, z, 15, 12, 1.4)) continue; k++; const a = rr(0, 6.28), F = frame(x, z, a), at = (type, lx, lz, ry = a, s = 1, o) => { const [px, pz] = F(lx, lz); return set(type, px, pz, ry, s, o); }, tint = pick([0x4a5a34, 0x6a6a44, 0x8a7a54]);
        for (const lx of [-9, -3, 3]) at('tent', lx, -6, a, 1); at('camo_net', 8, -4, a, 1, { tint }); at('ammo_crates', 7, -4.5, rr(0, 6)); at('crates', 9.5, -3, rr(0, 6)); at('field_kitchen', -8, 4, a + rr(-0.5, 0.5), 1, { tint }); at('fuel_bladder', 6, 6, a, 1, { tint }); at('jerrycans', 1.5, 6.5, rr(0, 6), 1, { tint }); at('light_tower', -1.5, 1, rr(0, 6)); at('generator', -3.5, 7, rr(0, 6)); for (const lx of [-12, 12]) at('sandbags', lx, 9.5, a); at('flagpole', 0, -1.5); }
      // ---------- each country's own ----------
      scatter(Math.round(520 * kq), (x, z, w) => { const r = rnd(); if (inTown(x, z, 45)) return;
        if (th === 'arab') { if (r < 0.03 && w < 0.1) { if (drop('oil_pumpjack', x, z, rr(0, 6.28), 1, { tint: pick([0x2f6a4a, 0xc8a030, 0x8a2a22, 0x3a3a3c]) }, 0.4, 4) && rnd() < 0.5) drop('oil_tank', x + rr(8, 12), z + rr(-4, 4), rr(0, 6), 1, undefined, 0.3, 3); } else if (r < 0.05) drop('well_ring', x, z, rr(0, 6), 1, undefined, 0.3, 3); else if (r < 0.06 && inTown(x, z, 200)) drop('mud_arch', x, z, pick([0, Math.PI / 2]), rr(0.85, 1.05), { tint: pick([0xc8a070, 0xb08a60, 0xd0b488]) }, 0.5, 4); else if (r < 0.08) drop('shade_shelter', x, z, rr(0, 6), 1, undefined, 0.3, 3); return; }
        if (th === 'africa') { if (r < 0.06) drop('shade_shelter', x, z, rr(0, 6), 1, undefined, 0.3, 3); else if (r < 0.08) drop('well_ring', x, z, rr(0, 6), 1, undefined, 0.3, 3); else if (r < 0.1 && w > 0.2) drop('charcoal_kiln', x, z, rr(0, 6), rr(0.8, 1.1), undefined, 0.3, 3); else if (r < 0.12) drop('corn_crib', x, z, pick([0, Math.PI / 2]), 1, undefined, 0.3, 3); return; }
        if (woodEdge(x, z, w) && r < 0.12) { drop('charcoal_kiln', x, z, rr(0, 6), rr(0.8, 1.1), undefined, 0.3, 3); return; }
        if (w > 0.25) return;
        if (th === 'alpine') { if (r < 0.1) drop('hay_hut', x, z, pick([0, Math.PI / 2]), rr(0.85, 1.1), undefined, 0.4, 3); else if (r < 0.13) drop('log_trough', x, z, rr(0, 6), 1, undefined, 0.3, 3); else if (r < 0.19) { const sl = Math.hypot(H(x + 8, z) - H(x - 8, z), H(x, z + 8) - H(x, z - 8)) / 16; if (sl > 0.32) { const a = Math.atan2(H(x + 8, z) - H(x - 8, z), H(x, z + 8) - H(x, z - 8)); for (let q = -2; q <= 2; q++) drop('avalanche_fence', x + Math.cos(a) * q * 6.2, z - Math.sin(a) * q * 6.2, a + Math.PI, 1, undefined, 0.02, 2); } } else if (r < 0.2 && inTown(x, z, 400)) drop('snow_cannon', x, z, rr(0, 6), 1, undefined, 0.3, 3); return; }
        if (th === 'siberia') { if (r < 0.05) drop('hay_sledge', x, z, rr(0, 6), 1, undefined, 0.3, 3); else if (r < 0.07) drop('well_house', x, z, rr(0, 6), 1, undefined, 0.3, 3); return; }
        if (r < 0.025) drop('picnic_table', x, z, rr(0, 6), 1, undefined, 0.3, 3); else if (r < 0.04) drop('irrigator', x, z, rr(0, 6), 1, undefined, 0.3, 3); else if (r < 0.05) drop('water_bowser', x, z, rr(0, 6), 1, undefined, 0.3, 3); });
      if (th === 'siberia') { let k = 0; for (const p of L.PROPS.slice()) { if (k > (hi ? 120 : 40) || full()) break; if (p.t.name !== 'izba' || far(p.x, p.z)) continue; const nb = (type, pr, d0, d1) => { if (rnd() > pr) return; for (let t = 0; t < 5; t++) { const an = rr(0, 6.283), d = 4 + rr(d0, d1); if (drop(type, p.x + Math.cos(an) * d, p.z + Math.sin(an) * d, pick([0, Math.PI / 2]) + rr(-0.15, 0.15), 1, undefined, 0.3, 1)) { k++; return; } } }; nb('banya', 0.22, 5, 12); nb('well_house', 0.14, 3, 8); nb('sledge', 0.18, 1, 5); nb('fish_rack', W.hasWater ? 0.18 : 0.04, 2, 8); nb('woodshed', 0.14, 2, 7); nb('snow_fence', 0.1, 3, 9); } }
      // squares and parks
      for (const pz of info.plazas || []) { if (full()) break; if (pz.kind === 'park' && pz.r > 12) { if (th === 'modern' || th === 'euro') { if (rnd() < 0.5) drop('skate_ramp', pz.x + rr(-6, 6), pz.z + rr(-6, 6), pick([0, Math.PI / 2]), 1, undefined, 0.3, 1); if (rnd() < 0.6) drop('outdoor_gym', pz.x + rr(-8, 8), pz.z + rr(-8, 8), rr(0, 6), 1, { tint: pick([0xe0b020, 0x3a9ac0, 0xd84a3a]) }, 0.2, 1); } if (rnd() < 0.5) drop('drinking_fountain', pz.x + rr(-5, 5), pz.z + rr(-5, 5), rr(0, 6), 1, undefined, 0.1, 0.6); for (let k = 0; k < 2; k++) if (rnd() < 0.5) drop('picnic_table', pz.x + rr(-9, 9), pz.z + rr(-9, 9), rr(0, 6), 1, undefined, 0.2, 1); }
        else if (pz.kind !== 'park') { if (th === 'modern' && rnd() < 0.5) drop('sculpture', pz.x + rr(-3, 3), pz.z + rr(-3, 3), rr(0, 6), rr(0.9, 1.3), { tint: pick([0x8a4a2c, 0xc8ccd0, 0xc8302a, 0x2f5f9a]) }, 0.3, 1); if (th !== 'siberia') for (let k = 0; k < ri(2, 5); k++) drop(pick(dry ? ['market_mat', 'fruit_stall', 'market_cart', 'carpet_rack'] : ['fruit_stall', 'flower_stall', 'market_cart']), pz.x + rr(-1, 1) * (pz.r || 10) * 0.7, pz.z + rr(-1, 1) * (pz.r || 10) * 0.7, pick([0, Math.PI / 2, Math.PI]), 1, undefined, 0.15, 0.8); if (euro && rnd() < 0.35) drop('washhouse', pz.x + rr(-1, 1) * (pz.r || 10), pz.z + rr(-1, 1) * (pz.r || 10), pick([0, Math.PI / 2]), 1, undefined, 0.4, 1); } }
      return made - m0; };
    let moreN = 0; { const keep = RNG.f; RNG.f = mulberry32(((M.seed | 0) * 7919 + 4177) | 0); try { moreN = more(); } catch (e) { console.error('more', e); } RNG.f = keep; } /* its own dice: what it adds must not change what the rest of the map rolls */
    if (kill.size) dropProps(kill);
    info.land = Object.assign(stats, { made: made - n0, clear: T.CL.length / 4, more: moreN });
  };
  { const keep = RNG.f; RNG.f = mulberry32(((M.seed | 0) * 6151 + 977) | 0); try { civic(); } catch (e) { console.error('civic', e); } RNG.f = keep; } /* its own dice: the rest of the map falls as it fell */
  try { land(); } catch (e) { console.error('land', e); }
  // every patch of laid ground, so that no grass is grown through it
  { const PR = T.PR = new Map(); for (const p of patches) { if (!p.pts || p.pts.length < 2) continue; for (let i = 1; i < p.pts.length; i++) { const a = p.pts[i - 1], b = p.pts[i], Ln = Math.hypot(b[0] - a[0], b[1] - a[1]); if (Ln < 0.3) continue; const r = { cx: (a[0] + b[0]) / 2, cz: (a[1] + b[1]) / 2, ax: (b[0] - a[0]) / Ln, az: (b[1] - a[1]) / Ln, hl: Ln / 2, hw: (p.w || 2) / 2 }, ex = Math.abs(r.ax) * r.hl + Math.abs(r.az) * r.hw, ez = Math.abs(r.az) * r.hl + Math.abs(r.ax) * r.hw;
        for (let cx = Math.floor((r.cx - ex) / PC); cx <= Math.floor((r.cx + ex) / PC); cx++) for (let cz = Math.floor((r.cz - ez) / PC); cz <= Math.floor((r.cz + ez) / PC); cz++) { const k = rkey(cx, cz); let q = PR.get(k); if (!q) PR.set(k, (q = [])); q.push(r); } } } }
  return { made, lanes: streets.filter((s) => s.lot).length, patches: patches.length, smokes: smokes.length, land: info.land || null };
}
// Last of all: nothing that grows stands inside a house or on a road, and nothing that was dropped in a field lies across one.
const LOOSE = new Set(['haystack', 'shed', 'well', 'silo', 'hut', 'shack', 'izba', 'boulder', 'tent', 'woodpile', 'greenhouse', 'garage', 'carport', 'pool', 'gtable', 'swing', 'playset', 'clothesline', 'beanpoles', 'pergola', 'oven', 'beehives', 'doghouse']);
const OPEN = new Set(['pylon', 'gantry', 'windpump', 'water_tower', 'radio_tower', 'guard_tower', 'hunting_stand', 'crane', 'wind_turbine', 'pergola', 'carport', 'fuel_canopy', 'scaffold', 'swing', 'playset', 'goal', 'pitch', 'stands', 'conveyor', 'jetty', 'span', 'span_arch', 'span_truss', 'span_girder', 'embank', 'site_fence', 'fence', 'wall', 'picket', 'kraal', 'railfence', 'clothesline', 'power_pole', 'streetlight', 'billboard', 'well_crane', 'bandstand']); // things a tree may stand under or beside
export function tidyWorld(info) {
  const L = LISTS(), RH = T.RH || (T.RH = roadHash()), BH = T.BH || (T.BH = new Map()), kill = new Set();
  if (!RH.size) for (const s of info.streets || []) if (s.pts && s.pts.length > 1) addRoad(RH, s);
  if (!BH.size) for (const b of L.BLD) if (b.box) addBox(BH, b.box);
  // a cabin, a hut, a shed or a barn is a house too, though it is not built of walls: nothing grows up through its roof
  let bx = 0, bz = 0, bm = 0, bself = null, bhit = false; const ROOMY = (bb) => { if (bhit || bb.k !== 'p' || bb.dead || bb.ref === bself) return; const q = bb.ref.t; if (q.flora || q.veg || q.roofKind !== undefined || bb.ref.parent || q.size[1] * bb.ref.sy < 1.8 || bb.x1 - bb.x0 < 2.4 || bb.z1 - bb.z0 < 2.4 || OPEN.has(q.name)) return; if (bb.x1 - bb.x0 > 30 || bb.z1 - bb.z0 > 30) return; const r = bb.ref, dx = bx - r.x, dz = bz - r.z, c = Math.cos(r.ry), s = Math.sin(r.ry); if (Math.abs(c * dx - s * dz) < q.size[0] * r.sx / 2 + bm && Math.abs(s * dx + c * dz) < q.size[2] * r.sz / 2 + bm) bhit = true; }; // measured in the thing's own frame: a cabin set askew does not clear the trees at the corners of its shadow
  const inBuilt = (x, z, m, self) => { bx = x; bz = z; bm = m; bself = self; bhit = false; W.grid.query(x - m, z - m, x + m, z + m, ROOMY); return bhit; };
  for (const p of L.PROPS) { if (p.parent || p.st >= 2) continue; const t = p.t, grow = t.flora || t.veg;
    if (W.onDeck && p.tag !== 'bridge' && W.onDeck(p.x, p.z)) { kill.add(p); continue; } // nothing but the bridge itself stands on a bridge
    if (grow) { const hedge = t.name === 'hedge', shrub = hedge || t.name === 'bush', m = shrub ? 0.35 : t.name === 'cypress' ? 1.0 : 2.3, rm = shrub ? 0.15 : 0.9; // a tree needs room for its crown: not against a wall, not at the very edge of the carriageway
      const pts = hedge ? [[p.x + Math.cos(p.ry) * 3.6 * p.sx, p.z - Math.sin(p.ry) * 3.6 * p.sx], [p.x, p.z], [p.x - Math.cos(p.ry) * 3.6 * p.sx, p.z + Math.sin(p.ry) * 3.6 * p.sx]] : [[p.x, p.z]];
      const av = p.tag === 'avenue'; // a tree planted in the pavement of an avenue stands where it was meant to
      for (const [x, z] of pts) if (hitBox(BH, x - m, z - m, x + m, z + m, null) || (!av && nearRoad(RH, x, z, 16) && NR.d < rm) || inBuilt(x, z, shrub ? 0.1 : 0.7, p)) { kill.add(p); break; } }
    else if (LOOSE.has(t.name)) { const hb = hitBox(BH, p.x - 0.3, p.z - 0.3, p.x + 0.3, p.z + 0.3, null); if ((hb && p.y < hb.y1 - 1.5) || (nearRoad(RH, p.x, p.z, 16) && NR.d < -0.3)) kill.add(p); } }
  // under a pitched roof there is no terrace: whatever was set on the flat top (a stair head, panels, a tank) goes
  for (const b of L.BLD) { const R = b.roof; if (!R || !R.some((p) => p.t.roofKind !== undefined)) continue; for (const p of R) if (p.t.roofKind === undefined && p.t.name !== 'chimney_s' && p.tag !== 'onroof' && p.y > b.y + b.h - 0.3) kill.add(p); }
  return dropProps(kill);
}
