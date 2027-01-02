// mapgen.js — seven more battlefields built by one city generator: harbour, metropolis, mountain town, oasis,
// air base, refinery, suburbs. Each has streets and squares for crowds and traffic, weapons depots, a camera post.
import { THREE, V3, W, fbm, h2, rr, ri, rnd, pick, clamp, lerp, sstep, seed, stdMat, Q, fieldAt, FOREST } from './engine.js';
import { addBuilding, addProp, LISTS as WLIST } from './world.js';
import { noisePaint, mixc, strokePath, roofKit, cityPlot, plantTree, setPalette, wpick, veg, distToPolyline, catmull } from './maps.js';

const H = (x, z) => W.H(x, z);
const ENV0 = { top: 0x4f86c9, hor: 0xd2d9dc, sunCol: 0xfff0d8, cloud: 0.42, cloudCol: 0xffffff, cloudDark: 0x8e98a4, cloudScale: 1, stars: 0, sunDisk: 1, sunDir: [-0.5, 0.6, -0.4], sunInt: 3.4, sunColor: 0xfff1de, hemiSky: 0xbcd3ea, hemiGround: 0xb59d78, hemiInt: 0.75, fog: 0xc8ccc8, fogD: 0.0002, hazeCol: 0x9a8f80, envInt: 0.5, exposure: 0.95 };
const E = (o) => Object.assign({}, ENV0, o);
const PAL_MED = ['#d8c7a6', '#c9b591', '#dfd4bd', '#e2dccf', '#cdb99a', '#e8e2d6', '#d6cdb6', '#bfa58a', '#f0ece2', '#d8d0c4', '#c8c0b4'];
const PAL_EU = ['#e8e0d0', '#d8c8b0', '#c8b8a0', '#e8d8c0', '#b8a890', '#f0e8dc', '#d8a888', '#c89878', '#a8b0b0', '#c0c4c0', '#e0d0a8'];
const PAL_MOD = ['#c8ccd0', '#b0b8c0', '#d8dce0', '#a0a8b0', '#e0e0dc', '#c8c0b0', '#909aa4', '#d0c8bc', '#b8bcb8'];
const PAL_MUD = ['#c8a878', '#b89868', '#d0b088', '#a88858', '#c0a070'];

/* ---------------- generic city: blocks, streets, districts ---------------- */
function layoutCity(o) {
  // irregular grid: every street line has its own spacing; the whole town is gently bent so streets curve
  // Città organica (org): le vie piegano molto di più e non restano parallele (la piega di ognuna dipende anche da dove si è lungo
  // l'altra), gli isolati hanno misure più diverse, qualche via secondaria manca (vicoli ciechi, isolati doppi) e due viali in
  // diagonale, leggermente curvi, tagliano la griglia come le strade antiche che c'erano prima dei quartieri. Gli edifici restano
  // paralleli agli assi: ogni isolato è il rettangolo che sta dentro il suo quadrilatero di vie piegate, e negli angoli restano slarghi.
  const org = !!(o.organic || W.organic), blocks = [], streets = [], set = new Set(); const n = Math.ceil(o.R / o.blk) + 1, A = org ? Math.max(o.warp ?? 20, o.blk * 0.4) : o.warp ?? 20, lam = org ? Math.max(330, o.blk * 3.2) : o.warpL ?? 900, jit = org ? 0.58 : 0.38;
  const xs = [], zs = []; for (let i = -n; i <= n + 1; i++) { xs[i + n] = o.cx + i * o.blk + (h2(i, 17) - 0.5) * o.blk * jit; zs[i + n] = o.cz + i * o.blk + (h2(29, i) - 0.5) * o.blk * jit; }
  const X = (i) => xs[i + n], Z = (j) => zs[j + n], ph = org ? h2(Math.round(o.cx) + 3, Math.round(o.cz) + 11) * 6.283 : 0;
  const warp = org ? (x, z) => [x + A * Math.sin(z / lam + 1.3 + ph) + A * 0.5 * Math.sin(z / (lam * 0.37) + 4.1 + x / (lam * 2.6)) + A * 0.3 * Math.sin((x + z) / (lam * 0.8) + ph), z + A * Math.sin(x / lam + 2.7 + ph) + A * 0.5 * Math.sin(x / (lam * 0.41) + z / (lam * 2.3)) + A * 0.3 * Math.sin((x - z) / (lam * 0.7) + 1)]
    : (x, z) => [x + A * Math.sin(z / lam + 1.3) + A * 0.5 * Math.sin(z / (lam * 0.37) + 4.1), z + A * Math.sin(x / lam + 2.7) + A * 0.5 * Math.sin(x / (lam * 0.41))];
  o._warp = warp;
  const diag = []; // i viali in diagonale: [punti, larghezza]
  if (org && o.R > 380) for (let k = 0; k < (o.R > 800 ? 2 : 1); k++) { const a = (h2(k + 5, Math.round(o.cx) + 7) * 0.9 + 0.35 + k * 1.45) % 3.1416, bend = (h2(k, 91) - 0.5) * o.R * 0.5, off = (h2(k + 2, 55) - 0.5) * o.R * 0.5, pts = [];
    for (let t = -1; t <= 1.001; t += 0.05) { const u = t * o.R * 1.05, v = off + bend * (1 - t * t); pts.push([Math.round((o.cx + Math.cos(a) * u - Math.sin(a) * v) * 10) / 10, Math.round((o.cz + Math.sin(a) * u + Math.cos(a) * v) * 10) / 10]); }
    diag.push(pts); }
  const onDiag = (x0, x1, z0, z1, pad) => { for (const pts of diag) for (let i = 0; i < pts.length - 1; i++) { const [ax, az] = pts[i], [bx, bz] = pts[i + 1], m = Math.ceil(Math.hypot(bx - ax, bz - az) / 10); for (let j = 0; j <= m; j++) { const x = ax + (bx - ax) * j / m, z = az + (bz - az) * j / m; if (x > x0 - pad && x < x1 + pad && z > z0 - pad && z < z1 + pad) return true; } } return false; };
  for (let gz = -n; gz < n; gz++) for (let gx = -n; gx < n; gx++) {
    let x0 = X(gx) + o.st / 2, x1 = X(gx + 1) - o.st / 2, z0 = Z(gz) + o.st / 2, z1 = Z(gz + 1) - o.st / 2; if (x1 - x0 < 24 || z1 - z0 < 24) continue;
    if (org) { const a = warp(x0, z0), b = warp(x1, z0), c = warp(x0, z1), e = warp(x1, z1); x0 = Math.max(a[0], c[0]); x1 = Math.min(b[0], e[0]); z0 = Math.max(a[1], b[1]); z1 = Math.min(c[1], e[1]); if (x1 - x0 < 22 || z1 - z0 < 22) continue; if (onDiag(x0, x1, z0, z1, o.st * 0.5 + 7)) continue; }
    else { const [wx, wz] = warp((x0 + x1) / 2, (z0 + z1) / 2), ox = wx - (x0 + x1) / 2, oz = wz - (z0 + z1) / 2; x0 += ox; x1 += ox; z0 += oz; z1 += oz; }
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, d = Math.hypot(cx - o.cx, cz - o.cz);
    if (d > o.R * (0.8 + 0.4 * fbm(cx / 900 + 5, cz / 900, 2))) continue;
    if (o.avoid && Math.hypot(cx - o.avoid[0], cz - o.avoid[1]) < o.avoid[2]) continue;
    const t = o.district(cx, cz, d, gx, gz); if (!t) continue;
    blocks.push({ gx, gz, x0, x1, z0, z1, cx, cz, t, d }); set.add(gx + ',' + gz);
  }
  const has = (a, b) => set.has(a + ',' + b);
  const NS = org ? 7 : 4, seg = (ax, az, bx, bz, main, line) => { const pts = []; for (let k = 0; k <= NS; k++) { const [x, z] = warp(ax + (bx - ax) * k / NS, az + (bz - az) * k / NS); pts.push([Math.round(x * 10) / 10, Math.round(z * 10) / 10]); } streets.push({ pts, w: o.st, main, line }); };
  const gone = (gx, gz, k) => org && h2(gx * 3 + k, gz * 7 + 5) < 0.17; // qualche via secondaria non c'è
  for (let gz = -n; gz <= n; gz++) for (let gx = -n; gx < n; gx++) if (has(gx, gz) || has(gx, gz - 1)) { const main = gz % o.ave === 0; if (!main && gone(gx, gz, 1)) continue; seg(X(gx), Z(gz), X(gx + 1), Z(gz), main, 'z' + gz); }
  for (let gx = -n; gx <= n; gx++) for (let gz = -n; gz < n; gz++) if (has(gx, gz) || has(gx - 1, gz)) { const main = gx % o.ave === 0; if (!main && gone(gx, gz, 2)) continue; seg(X(gx), Z(gz), X(gx), Z(gz + 1), main, 'x' + gx); }
  diag.forEach((pts, k) => { // il viale si ferma dove finisce la città
    const inT = pts.filter(([x, z]) => Math.hypot(x - o.cx, z - o.cz) < o.R * 0.98); if (inT.length > 4) streets.push({ pts: inT, w: o.st + 5, main: true, line: null, diag: true }); });
  // winding country roads from the edge of town out to the villages
  const country = [], nodes = streets.flatMap((s) => [s.pts[0], s.pts[s.pts.length - 1]]);
  for (let k = 0; k < (o.roads ?? 6); k++) {
    const a = k / (o.roads ?? 6) * 6.283 + (h2(k, 3) - 0.5) * 0.8; let best = null, bd = -1e9;
    for (const p of nodes) { const s = (p[0] - o.cx) * Math.cos(a) + (p[1] - o.cz) * Math.sin(a); if (s > bd) { bd = s; best = p; } }
    if (!best) continue; const L = rr(2200, 4200), ctrl = [best], hf = o.hf;
    if (hf) { // a road keeps to the lie of the land: at every stretch it takes the heading that climbs or drops least, without straying far from where it is going
      let px = best[0], pz = best[1], hd = a, ph = hf(px, pz); const stp = L / 9, RV = o.river || null; let over = false;
      for (let j = 1; j <= 9; j++) { let bb = hd, bc = 1e9; const x0 = px, z0 = pz; for (let q = -4; q <= 4; q++) { const b = hd + q * 0.17, x = px + Math.cos(b) * stp, z = pz + Math.sin(b) * stp, h = hf(x, z), dev = Math.abs(((b - a + 9.4248) % 6.2832) - 3.1416);
          const c = Math.abs(h - ph) + Math.abs(hf(px + Math.cos(b) * stp * 0.5, pz + Math.sin(b) * stp * 0.5) - (h + ph) / 2) * 2 + dev * dev * 55 + Math.abs(q) * 3 + (o.wet && h < 1.5 ? 1e5 : 0); if (c < bc) { bc = c; bb = b; } }
        hd = bb; px += Math.cos(hd) * stp + rr(-40, 40); pz += Math.sin(hd) * stp + rr(-40, 40);
        if (RV) { // a river is crossed at a bridge, squarely and only once: the road is led to the bridgehead, over, and away on the far bank
          let hit = RV.side(x0, z0) !== RV.side(px, pz); for (let q = 1; q < 8 && !hit; q++) hit = RV.near(x0 + (px - x0) * q / 8, z0 + (pz - z0) * q / 8) < 6;
          if (hit) { const c = over ? null : RV.cross(x0, z0, px, pz, ctrl[ctrl.length - 1]);
            if (!c) { for (let q = j + 1; q <= 9; q++) { rr(-40, 40); rr(-40, 40); } break; } // a second time it stops short of the water (the dice are still thrown, so the other roads fall where they fell)
            while (ctrl.length > 1 && (Math.hypot(ctrl[ctrl.length - 1][0] - c.a2[0], ctrl[ctrl.length - 1][1] - c.a2[1]) < 170 || RV.near(ctrl[ctrl.length - 1][0], ctrl[ctrl.length - 1][1]) < RV.near(c.a2[0], c.a2[1]) + 30)) ctrl.pop();
            ctrl.push(c.a2, c.a, c.b, c.b2); px = c.b2[0]; pz = c.b2[1]; hd = Math.atan2(c.b2[1] - c.a2[1], c.b2[0] - c.a2[0]); over = true; ph = hf(px, pz); continue; } }
        ph = hf(px, pz); ctrl.push([px, pz]); }
    } else for (let j = 1; j <= 5; j++) { const r = j / 5 * L, b = a + Math.sin(j * 1.7 + k) * 0.35; ctrl.push([best[0] + Math.cos(b) * r + rr(-120, 120), best[1] + Math.sin(b) * r + rr(-120, 120)]); }
    country.push(catmull(ctrl, 22));
  }
  if (o.river && o.river.ensure) for (const c of o.river.ensure(nodes, country)) country.push(catmull(c, 22)); // a town on a river has its bridges, whichever way the roads happened to run
  return { blocks, streets, country };
}
/* ---------------- bridges: wherever a road runs over water with land on both banks ---------------- */
// Each crossing is straightened (the road runs true from bank to bank) and a bridge is recorded for it: where it is, which way it runs,
// how many spans, how high its deck. The terrain is then raised to the deck at both ends, and the spans are set in build().
function planBridges(L, o, size) {
  const BR = [], hf = o.height; if (!o.water || !hf || o.naval || o.bridges === false) return BR;
  const lim = size / 2 - 150, OV = 12;
  const gap = (pts, from) => { // the first stretch over water after point `from`, with dry road before and after it
    let A = null, run = 0, wet = false, B = null, mn = 1e9, a0 = null;
    for (let i = Math.max(1, from); i < pts.length; i++) { const p0 = pts[i - 1], p1 = pts[i], l = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), n = Math.max(1, Math.ceil(l / 6));
      for (let q = i === Math.max(1, from) ? 0 : 1; q <= n; q++) { const x = p0[0] + (p1[0] - p0[0]) * q / n, z = p0[1] + (p1[1] - p0[1]) * q / n, h = hf(x, z);
        if (h >= 1) { if (wet) { B = { x, z, i }; return a0 && mn < 0 ? { A: a0, B, mn } : { skip: i }; } A = { x, z, i: i - 1 }; run += l / n; }
        else { if (!wet) { wet = true; a0 = A && run >= 24 ? A : null; mn = 1e9; } if (h < mn) mn = h; } } }
    return null; };
  const one = (pts, w) => { let from = 1, out = pts;
    for (let guard = 0; guard < 8; guard++) { const g = gap(out, from); if (!g) break; if (g.skip !== undefined) { from = g.skip + 1; continue; }
      const { A, B } = g, Lw = Math.hypot(B.x - A.x, B.z - A.z); let rest = 0; for (let i = B.i; i < out.length - 1 && rest < 30; i++) rest += Math.hypot(out[i + 1][0] - out[i][0], out[i + 1][1] - out[i][1]); rest += Math.hypot(out[B.i][0] - B.x, out[B.i][1] - B.z);
      if (Lw < 10 || Lw > 470 || rest < 24 || Math.abs(A.x) > lim || Math.abs(A.z) > lim || Math.abs(B.x) > lim || Math.abs(B.z) > lim) { from = B.i + 1; continue; }
      let dx = (B.x - A.x) / Lw, dz = (B.z - A.z) / Lw, cx = (A.x + B.x) / 2, cz = (A.z + B.z) / 2, Lb = Lw + 2 * OV;
      // two roads that cross at the same place share the bridge; a second one that would cut through it has none
      let b = null, clash = false; for (const q of BR) { const d = Math.hypot(q.x - cx, q.z - cz); if (d < 30 && Math.abs(q.dx * dx + q.dz * dz) > 0.96) { b = q; break; } if (d < (q.L + Lb) / 2 + 20) clash = true; }
      if (!b && clash) { from = B.i + 1; continue; }
      if (b) { const sg = b.dx * dx + b.dz * dz > 0 ? 1 : -1; dx = b.dx * sg; dz = b.dz * sg; cx = b.x; cz = b.z; Lb = b.L; }
      else { const zs = clamp((w + 2) / 10, 1, 2.2), e0 = hf(cx - dx * Lb / 2, cz - dz * Lb / 2), e1 = hf(cx + dx * Lb / 2, cz + dz * Lb / 2), deckY = Math.max(3.6, Math.max(e0, e1) + 0.25);
        if (deckY > 9.5 || e0 < 1 || e1 < 1 || hf(cx, cz) > 0.6 || hf(cx - dx * (Lb / 2 + 18), cz - dz * (Lb / 2 + 18)) < 1 || hf(cx + dx * (Lb / 2 + 18), cz + dz * (Lb / 2 + 18)) < 1) { from = B.i + 1; continue; } // banks too high for these piers, or no firm ground to land on (quays, sandbars): the road stops at the water as it did
        const n = Math.max(1, Math.round(Lb / 30)), th = o.theme || 'arab', k = BR.length, style = th === 'euro' || th === 'alpine' ? [0, 2, 0, 1][k % 4] : th === 'siberia' || th === 'africa' ? [1, 2, 1][k % 3] : [2, 1, 2][k % 3]; // stone arches, a steel truss or concrete girders, as the country builds them
        b = { x: cx, z: cz, dx, dz, L: Lb, n, sl: Lb / n, ov: OV, w, zs, hw: 7.2 * zs, dw: 6.3 * zs, deckY, style, top: [0.01, 0.06, 0.11][style], g: 0.05, ramp: 110, r2: (Lb / 2 + 130) ** 2, spans: [] }; BR.push(b); }
      const E0 = [cx - dx * Lb / 2, cz - dz * Lb / 2], E1 = [cx + dx * Lb / 2, cz + dz * Lb / 2];
      let jA = A.i; while (jA >= 0 && (out[jA][0] - E0[0]) * dx + (out[jA][1] - E0[1]) * dz > -6) jA--;
      let jB = B.i; while (jB < out.length && (out[jB][0] - E1[0]) * dx + (out[jB][1] - E1[1]) * dz < 6) jB++;
      const mid = [], m = Math.max(1, Math.round(Lb / 12)); for (let q = 1; q < m; q++) mid.push([E0[0] + dx * Lb * q / m, E0[1] + dz * Lb * q / m]);
      const head = jA >= 0 ? out.slice(0, jA + 1) : [[E0[0] - dx * 24, E0[1] - dz * 24]], tail = jB < out.length ? out.slice(jB) : [[E1[0] + dx * 24, E1[1] + dz * 24]];
      out = head.concat([E0], mid, [E1], tail); from = head.length + mid.length + 2; }
    return out; };
  for (let i = 0; i < (L.country || []).length; i++) L.country[i] = one(L.country[i], 8);
  for (const s of L.streets || []) if (s.pts && s.pts.length > 1) s.pts = one(s.pts, s.w || 8);
  // No road ends in the water. What no bridge carries stops on firm ground, short of the shore: the road is cut where it goes under,
  // and each cut end is drawn back to ground a metre and a half above the water. Where a road ends like that is kept (L.ends): a landing stage goes there.
  const dk = (x, z) => { for (const b of BR) { const rx = x - b.x, rz = z - b.z; if (Math.abs(rx * b.dx + rz * b.dz) <= b.L / 2 + 0.5 && Math.abs(rz * b.dx - rx * b.dz) < b.hw) return true; } return false; };
  const firm = (p) => hf(p[0], p[1]) >= 1 || dk(p[0], p[1]), high = (p) => hf(p[0], p[1]) >= 1.5 || dk(p[0], p[1]), ends = L.ends = [];
  const split = (pts, w) => { let any = false; for (const p of pts) if (!firm(p)) { any = true; break; } if (!any) return [pts];
    const runs = []; let cur = [], head = false, wetBefore = false;
    const close = (wetAfter) => { if (cur.length > 1) { let a = 0, b = cur.length - 1; if (head) while (a < b && !high(cur[a])) a++; if (wetAfter) while (b > a && !high(cur[b])) b--;
        const r = cur.slice(a, b + 1); let len = 0; for (let i = 1; i < r.length; i++) len += Math.hypot(r[i][0] - r[i - 1][0], r[i][1] - r[i - 1][1]);
        if (r.length > 1 && len >= 24) { runs.push(r); const n = r.length - 1; if (head) ends.push({ x: r[0][0], z: r[0][1], dx: r[0][0] - r[1][0], dz: r[0][1] - r[1][1], w }); if (wetAfter) ends.push({ x: r[n][0], z: r[n][1], dx: r[n][0] - r[n - 1][0], dz: r[n][1] - r[n - 1][1], w }); } }
      cur = []; };
    for (const p of pts) { if (firm(p)) { if (!cur.length) head = wetBefore; cur.push(p); wetBefore = false; } else { if (cur.length) close(true); wetBefore = true; } }
    close(false); return runs; };
  if (L.country) L.country = L.country.flatMap((c) => split(c, 8));
  if (L.streets) L.streets = L.streets.flatMap((s) => { if (!s.pts || s.pts.length < 2) return [s]; const r = split(s.pts, s.w || 8); return r.length === 1 && r[0] === s.pts ? [s] : r.map((pts) => Object.assign({}, s, { pts })); });
  for (const e of ends) { const l = Math.hypot(e.dx, e.dz) || 1; e.dx /= l; e.dz /= l; }
  return BR;
}
// The spans, piers and abutments of each bridge: stone arches, a steel truss or concrete girders, as the country builds them.
function buildBridges(BR, o) {
  for (const b of BR) { const style = b.style; b.spans = [];
    const ry = Math.atan2(-b.dz, b.dx), dy = b.deckY - 3.6, S = { sx: b.sl / 30, sy: 1, sz: b.zs, tag: 'bridge', hpMul: [2.2, 3, 3.4][style] }; // a bridge takes a lot of killing (some 900 points whatever it is built of): eight or so heavy shells on the same span, or three or four bombs or missiles; nothing lighter tells on it
    for (let i = 0; i < b.n; i++) { const t = -b.L / 2 + b.sl * (i + 0.5), x = b.x + b.dx * t, z = b.z + b.dz * t;
      const p = style === 0 ? addProp('span_arch', x, -6.5 + dy, z, ry, 1, S) : style === 1 ? addProp('span_truss', x, 2.2 + dy, z, ry, 1, S) : addProp('span_girder', x, 2.2 + dy, z, ry, 1, S);
      b.spans.push({ p });
      if (i > 0) addProp(style === 0 ? 'cutwater' : style === 1 ? 'pier_conc' : 'pier_twin', x - b.dx * b.sl / 2, -6.5 + dy, z - b.dz * b.sl / 2, ry, 1, { sx: 1, sy: 1, sz: b.zs, tag: 'bridge', hpMul: 4 }); }
    if (style) for (const s of [-1, 1]) { const t = s * (b.L / 2 - 1.7); addProp('embank', b.x + b.dx * t, -2, b.z + b.dz * t, ry, 1, { sx: 3.4 / 1.4, sy: b.deckY - (style === 1 ? 1.4 : 2.4) + 2, sz: 14.8 * b.zs, tag: 'bridge', hpMul: 8 });
      // a steel rail on either side of the road where it comes off the deck, up on its bank of earth
      const lat = Math.max(b.w / 2, 4.7) + 1.5; for (const sd of [-1, 1]) for (let i = 0; i < 4; i++) { const tt = s * (b.L / 2 + 2.2 + 4 * i), x = b.x + b.dx * tt - b.dz * lat * sd, z = b.z + b.dz * tt + b.dx * lat * sd; if (H(x, z) > b.deckY - 1.6) addProp('guardrail', x, H(x, z), z, ry + (sd > 0 ? Math.PI : 0), 1, { tag: 'bridgehead' }); } } }
}
function paintCity(g, toPx, mpp, L, o) {
  for (const b of L.blocks) { const [ax, az] = toPx(b.x0 - 2, b.z0 - 2), [bx, bz] = toPx(b.x1 + 2, b.z1 + 2); g.fillStyle = b.t === 'park' ? '#6f7a48' : b.t === 'sport' ? '#6a7a4a' : o.yard || '#b2aa9c'; g.fillRect(ax, az, bx - ax, bz - az); }
  for (const c of L.country || []) { strokePath(g, toPx, c, 11 / mpp, '#8a8070'); strokePath(g, toPx, c, 7 / mpp, '#5a5750'); }
  for (const s of L.streets) strokePath(g, toPx, s.pts, s.w / mpp, o.sidewalk || '#a8a298');
  for (const s of L.streets) strokePath(g, toPx, s.pts, (s.w - 4.5) / mpp, s.main ? '#4f4d4a' : '#5f5c57');
  g.setLineDash([3 / mpp, 5 / mpp]); for (const s of L.streets) if (s.main) strokePath(g, toPx, s.pts, Math.max(0.6, 0.25 / mpp), '#d8d2c0'); g.setLineDash([]);
}
const ROOF = { euro: [0xa84a32, 0x9a4030, 0x8a3a2a, 0x7a2a22, 0x5a5a5e], alpine: [0x5a5a5e, 0x4a4a4e, 0x7a3a2a, 0x3a3a3a], siberia: [0x3f6a4a, 0x6a6e72, 0x5a3a2a, 0x2f5a6a] };
function gableHouse(x, z, w, d, floors, col, th, near, cam, trees) {
  const b = addBuilding(x, z, w, d, floors * 3.2, col, 'city', { style: pick([1, 3, 0]), parapet: false });
  addProp('roof_gable', x, b.y + b.h, z, w > d ? Math.PI / 2 : 0, 1, { sx: Math.min(w, d) * 1.08, sy: Math.min(w, d) * rr(0.32, 0.55), sz: Math.max(w, d) * 1.04, parent: b, tint: pick(ROOF[th] || ROOF.euro) });
  if (near && rnd() < 0.5) addProp('cypress', x + w / 2 + 2, H(x + w / 2 + 2, z), z + rr(-d / 3, d / 3), 0, rr(0.8, 1.2));
  return b;
}
function themedBlock(b, ctx, th) {
  const { near, cam } = ctx, w = b.x1 - b.x0, d = b.z1 - b.z0;
  if (th === 'africa') {
    for (let i = 0; i < ri(2, 4); i++) { const cx = rr(b.x0 + 10, b.x1 - 10), cz = rr(b.z0 + 10, b.z1 - 10); for (let k = 0; k < ri(3, 6); k++) { const a = k / 5 * 6.28 + rr(-0.3, 0.3), r = rr(5, 9); addProp(rnd() < 0.75 ? 'hut' : 'shack', cx + Math.cos(a) * r, H(cx, cz), cz + Math.sin(a) * r, rr(0, 6), rr(0.8, 1.15)); } }
    if (b.t === 'mid' || b.t === 'tower') for (let k = 0; k < ri(1, 3); k++) { const x = rr(b.x0 + 8, b.x1 - 8), z = rr(b.z0 + 8, b.z1 - 8); addBuilding(x, z, rr(8, 16), rr(8, 14), ri(1, 3) * 3.2, pick(['#c8a070', '#b88a5a', '#d8b888', '#a87a4a']), 'mud', { style: ri(0, 3) }); }
    if (veg(0.8)) for (let k = 0; k < 3; k++) plantTree(rr(b.x0, b.x1), rr(b.z0, b.z1), rr(6, 10), 'acacia', cam.x, cam.z);
    return;
  }
  if (th === 'siberia' && (b.t === 'mid' || b.t === 'tower')) { // soviet panel blocks
    const n = w > d ? 2 : 1; for (let i = 0; i < n; i++) { const x = n > 1 ? b.x0 + w * (i + 0.5) / 2 : b.cx; const long = w > d; addBuilding(x, b.cz, long ? w / n - 8 : 13, long ? 13 : d - 8, ri(5, 9) * 3.2, pick(['#b8b8b0', '#a8aca8', '#c8c4b8', '#9aa0a0', '#d0c8b8']), 'city', { style: 2, parapet: true }); }
    for (let k = 0; k < 4; k++) addProp('birch', rr(b.x0, b.x1), H(b.cx, b.cz), rr(b.z0, b.z1), rr(0, 6), rr(0.8, 1.2));
    return;
  }
  if (th === 'siberia') { for (let i = 0; i < ri(3, 6); i++) { const x = rr(b.x0 + 6, b.x1 - 6), z = rr(b.z0 + 6, b.z1 - 6); addProp('izba', x, H(x, z), z, ri(0, 3) * Math.PI / 2, rr(0.9, 1.2)); } for (let k = 0; k < 5; k++) addProp('birch', rr(b.x0, b.x1), H(b.cx, b.cz), rr(b.z0, b.z1), rr(0, 6), rr(0.8, 1.2)); if (rnd() < 0.5) addProp('fence', b.cx, H(b.cx, b.z1), b.z1 - 1, 0, 1, { sx: w / 6 }); return; }
  // european / alpine houses with pitched roofs
  const nx = b.t === 'mid' ? 2 : ri(2, 3), nz = b.t === 'mid' ? 2 : ri(2, 3);
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const px = b.x0 + w * (i + 0.5) / nx, pz = b.z0 + d * (j + 0.5) / nz, ww = Math.min(w / nx - 4, rr(9, 15)), dd = Math.min(d / nz - 4, rr(8, 13));
    if (rnd() < 0.08) { plantTree(px, pz, rr(7, 12), pick(ctx.trees || ['broad', 'poplar']), cam.x, cam.z); continue; }
    gableHouse(px, pz, ww, dd, b.t === 'mid' ? ri(3, 5) : ri(1, 3), pick(ctx.pal), th, near, cam);
    if (near && rnd() < 0.35) addProp(pick(['sedan', 'hatch', 'suv']), px - ww / 2 - 2.5, H(px, pz), pz, Math.PI / 2);
  }
}
// what goes on a block
function fillBlock(b, ctx) {
  const { near, pal, kind, plazas, cam } = ctx, w = b.x1 - b.x0, d = b.z1 - b.z0;
  setPalette(pal);
  if (ctx.theme && ctx.theme !== 'arab' && ctx.theme !== 'modern' && (b.t === 'low' || b.t === 'villa' || b.t === 'mid' || (ctx.theme === 'africa' && b.t === 'tower') || (ctx.theme === 'siberia' && b.t === 'tower'))) { themedBlock(b, ctx, ctx.theme); return; }
  if (b.t === 'park' || b.t === 'square') {
    if (b.t === 'square') { addProp('fountain', b.cx, H(b.cx, b.cz), b.cz, 0, 1); for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283; addProp('streetlight', b.cx + Math.cos(a) * w * 0.42, H(b.cx, b.cz), b.cz + Math.sin(a) * d * 0.42, -a); } plazas.push({ x: b.cx, z: b.cz, r: Math.min(w, d) * 0.45, kind: 'square' }); }
    for (let k = 0; k < (b.t === 'park' ? 26 : 8); k++) { const x = rr(b.x0 + 3, b.x1 - 3), z = rr(b.z0 + 3, b.z1 - 3); if (b.t === 'square' && Math.hypot(x - b.cx, z - b.cz) < w * 0.3) continue; plantTree(x, z, rr(7, 12), ctx.trees ? pick(ctx.trees) : pick(['broad', 'euca', 'olive', 'poplar']), cam.x, cam.z); }
    if (b.t === 'park') plazas.push({ x: b.cx, z: b.cz, r: Math.min(w, d) * 0.4, kind: 'park' });
    return;
  }
  if (b.t === 'market') {
    for (let i = 0; i < 14; i++) { const x = lerp(b.x0 + 4, b.x1 - 4, (i % 7) / 6), z = i < 7 ? b.z0 + 9 : b.z1 - 9; addProp('stall', x, H(x, z), z, i < 7 ? 0 : Math.PI); }
    for (let i = 0; i < 10; i++) { const x = b.cx + rr(-0.4, 0.4) * w, z = b.cz + rr(-0.2, 0.2) * d; addProp(pick(['crates', 'barrels', 'kiosk', 'market_awning', 'cart']), x, H(x, z), z, rr(0, 6)); }
    plazas.push({ x: b.cx, z: b.cz, r: Math.min(w, d) * 0.45, kind: 'market' }); return;
  }
  if (b.t === 'sport') {
    const sx = Math.min(1, (w - 22) / 70), sz = Math.min(1, (d - 8) / 108), y = H(b.cx, b.cz);
    addProp('pitch', b.cx, y, b.cz, 0, 1, { sx, sy: 1, sz }); addProp('goal', b.cx, y, b.cz + 50 * sz, Math.PI, 1); addProp('goal', b.cx, y, b.cz - 50 * sz, 0, 1);
    const stands = []; for (const side of [-1, 1]) { if (35 * sx + 12 > w / 2 + 2) continue; const x = b.cx + side * (35 * sx + 6.5); addProp('stands', x, y, b.cz, side * Math.PI / 2, 1, { sx: Math.min(1, d / 50), sy: 1, sz: 1 }); stands.push({ x, z: b.cz, side }); }
    for (const s of [-1, 1]) for (const t of [-1, 1]) addProp('streetlight', b.cx + s * (w / 2 - 2), y, b.cz + t * (d / 2 - 2), s > 0 ? -Math.PI / 2 : Math.PI / 2, 1.8);
    plazas.push({ kind: 'sport', x: b.cx, z: b.cz, w: 62 * sx, d: 96 * sz, stands }); return;
  }
  if (b.t === 'industrial') {
    const n = ri(1, 3);
    for (let i = 0; i < n; i++) { const ww = w / n - 6, x = b.x0 + (i + 0.5) * w / n; addBuilding(x, b.cz + rr(-4, 4), ww, d * rr(0.55, 0.8), rr(7, 12), pick(ctx.theme === 'arab' || ctx.theme === 'africa' ? ['#b8a888', '#a89878', '#c4b494', '#9a8c74'] : ['#a8acae', '#b8b4a8', '#9aa0a4', '#c0b8a8']), 'city', { style: 0, parapet: false }).ind = true; }
    for (let k = 0; k < ri(2, 6); k++) { const x = rr(b.x0 + 4, b.x1 - 4), z = rr(b.z0 + 2, b.z0 + 8); addProp(pick(['container', 'container', 'truck_civ', 'barrels', 'pipe', 'generator']), x, H(x, z), z, rnd() < 0.5 ? 0 : Math.PI / 2); }
    if (rnd() < 0.25) addProp('chimney', b.x1 - 6, H(b.x1 - 6, b.z1 - 6), b.z1 - 6, 0, rr(0.6, 1));
    if (rnd() < 0.3) addProp('fuel_tank', b.cx, H(b.cx, b.z1 - 10), b.z1 - 10, 0, rr(0.5, 0.8));
    return;
  }
  if (b.t === 'mud') {
    for (let i = 0; i < ri(3, 7); i++) { const ww = rr(7, 13), dd = rr(7, 13), x = rr(b.x0 + ww / 2, b.x1 - ww / 2), z = rr(b.z0 + dd / 2, b.z1 - dd / 2); addBuilding(x, z, ww, dd, ri(1, 2) * 3.2, pick(PAL_MUD), 'mud', { style: ri(0, 3), parapet: rnd() < 0.5 }); }
    if (veg(0.7)) for (let k = 0; k < ri(1, 4); k++) { const x = rr(b.x0, b.x1), z = rr(b.z0, b.z1); addProp('palm', x, H(x, z), z, rr(0, 6), rr(1, 1.3), { sy: rr(7, 12) }); }
    return;
  }
  if (b.t === 'villa') {
    for (const [ix, iz] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const px = lerp(b.x0, b.x1, 0.25 + ix * 0.5), pz = lerp(b.z0, b.z1, 0.25 + iz * 0.5), ww = rr(9, 14), dd = rr(8, 12);
      const bb = addBuilding(px, pz, ww, dd, ri(1, 2) * 3.2, pick(pal), 'city', { style: pick([1, 3]), parapet: false });
      if (near && veg(0.9)) plantTree(px + ww / 2 + 3, pz + rr(-3, 3), rr(6, 10), ctx.trees ? pick(ctx.trees) : pick(['broad', 'olive', 'euca']), cam.x, cam.z);
      if (near && rnd() < 0.5) addProp(pick(['sedan', 'hatch', 'suv']), px - ww / 2 - 2.5, H(px, pz), pz, Math.PI / 2);
      if (rnd() < 0.3) addProp('fence', px, H(px, pz), pz + dd / 2 + 2.5, 0, 1, { sx: ww / 6 });
      roofKit(bb, px, pz, ww, dd, bb.y + bb.h, near);
    }
    return;
  }
  // residential / commercial / towers
  const fl = b.t === 'tower' ? () => ri(9, ctx.maxF || 26) : b.t === 'mid' ? () => ri(3, 8) : () => wpick([[1, 3], [2, 5], [3, 3], [4, 1]]);
  if (b.t === 'tower') {
    const nx = w > 60 ? 2 : 1, nz = d > 60 ? 2 : 1;
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const px = b.x0 + w * (i + 0.5) / nx, pz = b.z0 + d * (j + 0.5) / nz, tw = Math.min(w / nx - 6, rr(18, 32)), td = Math.min(d / nz - 6, rr(18, 32)), f = fl();
      const tb = addBuilding(px, pz, tw, td, f * 3.2, pick(PAL_MOD), 'city', { style: 2, parapet: true });
      addBuilding(px, pz, tw * 0.55, td * 0.55, 3.2 * ri(1, 3), pick(PAL_MOD), 'city', { style: 2, y: tb.y + tb.h, parentB: tb });
      if (rnd() < 0.4) addProp('antenna', px, tb.y + tb.h + 3.2, pz, 0, rr(1, 1.6), { parent: tb });
      addBuilding(px, pz, w / nx - 3, d / nz - 3, 6.4, pick(pal), 'city', { style: 0 });
    }
    return;
  }
  const nx = ri(2, 3), nz = ri(2, 3), pw = w / nx, pd = d / nz;
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const px = b.x0 + pw * (i + 0.5), pz = b.z0 + pd * (j + 0.5);
    if (rnd() < 0.06) { if (near && veg(1)) plantTree(px, pz, rr(7, 11), ctx.trees ? pick(ctx.trees) : 'broad', cam.x, cam.z); continue; }
    cityPlot(px + rr(-1, 1), pz + rr(-1, 1), Math.max(6, pw - rr(1, 4)), Math.max(6, pd - rr(1, 4)), fl(), near, roofKit);
  }
  if (near && rnd() < 0.5) for (let k = 0; k < ri(2, 5); k++) { const side = ri(0, 3), t = rr(0.1, 0.9), x = side < 2 ? lerp(b.x0, b.x1, t) : side === 2 ? b.x0 - 3 : b.x1 + 3, z = side < 2 ? (side ? b.z1 + 3 : b.z0 - 3) : lerp(b.z0, b.z1, t); addProp(pick(['sedan', 'hatch', 'suv', 'van', 'pickup_civ']), x, H(x, z), z, side < 2 ? Math.PI / 2 : 0); }
  if (near && rnd() < 0.35) for (let k = 0; k < 3; k++) { const t = (k + 0.5) / 3; addProp('streetlight', lerp(b.x0, b.x1, t), H(b.cx, b.z1), b.z1 + 1.5, Math.PI); }
}
// weapons depot: bunkers, crates, fuel, fences — tagged so the game can follow it
function buildDepot(x, z, id, depots, r = 70) {
  const y = H(x, z), tag = 'depot' + id;
  for (let k = 0; k < 3; k++) { const a = k / 3 * 6.283 + rr(-0.3, 0.3), bx = x + Math.cos(a) * r * 0.45, bz = z + Math.sin(a) * r * 0.45; addProp('ammo_bunker', bx, H(bx, bz), bz, a + Math.PI / 2, 1, { tag }); }
  for (let k = 0; k < 16; k++) { const bx = x + rr(-0.55, 0.55) * r, bz = z + rr(-0.55, 0.55) * r; addProp(k % 4 === 3 ? 'barrels' : 'ammo_crates', bx, H(bx, bz), bz, rr(0, 6), 1, { tag }); }
  for (let k = 0; k < 4; k++) { const bx = x + rr(-0.5, 0.5) * r, bz = z + rr(-0.5, 0.5) * r; addProp(pick(['container', 'truck_civ', 'tent', 'generator']), bx, H(bx, bz), bz, rr(0, 6), 1, { tag }); }
  for (let k = 0; k < 28; k++) { const a = k / 28 * 6.283, bx = x + Math.cos(a) * r, bz = z + Math.sin(a) * r; addProp('fence', bx, H(bx, bz), bz, -a + Math.PI / 2, 1, { sx: (6.283 * r / 28) / 6 }); }
  addProp('guard_tower', x + r, H(x + r, z + r), z + r, 0); addProp('guard_tower', x - r, H(x - r, z - r), z - r, 0);
  depots.push({ x, y, z, r, tag, id, alive: true });
}
function towerAt(group, x, z, h) {
  const gy0 = H(x, z), th = h - 7; const tw = new THREE.Mesh(new THREE.BoxGeometry(8, th, 8), stdMat(0xa7a093, 0.95)); tw.position.set(x, gy0 + th / 2, z + 5); tw.castShadow = true; group.add(tw);
  return gy0 + h;
}
// how steep the ground is around a point (rise over run across 2r)
function steepAt(x, z, r) { return Math.max(Math.abs(H(x + r, z) - H(x - r, z)), Math.abs(H(x, z + r) - H(x, z - r)), Math.abs(H(x + r * 0.7, z + r * 0.7) - H(x - r * 0.7, z - r * 0.7))) / (2 * r); }
function countryside(ctx, o) { // villages, farms and trees all the way to the horizon
  const { cam } = ctx, S = o.size / 2 - 200;
  for (let v = 0; v < (o.villages ?? 14); v++) {
    const dmin = Math.min(S - 100, Math.max(o.R + 400, o.vmin || 0)); let a = rr(0, 6.283), d = rr(dmin, S), vx = o.cx + Math.cos(a) * d, vz = o.cz + Math.sin(a) * d; for (let t = 0; t < 12 && steepAt(vx, vz, 60) > 0.13; t++) { a = rr(0, 6.283); d = rr(dmin, S); vx = o.cx + Math.cos(a) * d; vz = o.cz + Math.sin(a) * d; } /* villages stand where the ground is level enough to build */
    if (steepAt(vx, vz, 60) > 0.2) continue; if (o.skip && o.skip(vx, vz)) continue; if (o.water && H(vx, vz) < 1) continue;
    for (let k = 0; k < ri(6, 22); k++) { const x = vx + rr(-90, 90), z = vz + rr(-90, 90); if (o.water && H(x, z) < 1) continue; if (steepAt(x, z, 9) > 0.22) continue; addBuilding(x, z, rr(7, 14), rr(7, 12), ri(1, 2) * 3.2, pick(o.mud ? PAL_MUD : ctx.pal), o.mud ? 'mud' : 'city', { style: ri(0, 3) }); }
    for (let k = 0; k < 8; k++) { const x = vx + rr(-140, 140), z = vz + rr(-140, 140); if (!(o.water && H(x, z) < 1)) addProp(o.mud ? 'palm' : o.fir ? 'fir' : 'tree', x, H(x, z), z, rr(0, 6), o.mud ? rr(1, 1.3) : rr(1.8, 3), o.mud ? { sy: rr(7, 12) } : { sy: rr(6, 11) }); }
    if (rnd() < 0.5) addProp('haystack', vx + rr(-120, 120), H(vx, vz), vz + rr(-120, 120), rr(0, 3));
  }
  const nT = Math.round((o.trees ?? 1800) * Q.veg);
  for (let i = 0; i < nT; i++) { const x = o.cx + rr(-S, S), z = o.cz + rr(-S, S); if (Math.hypot(x - o.cx, z - o.cz) < o.R * 1.05) continue; if (o.skip && o.skip(x, z)) continue; if (o.water && H(x, z) < 1.5) continue; if (o.treeOk && !o.treeOk(x, z)) continue;
    if (o.fir) addProp('fir', x, H(x, z), z, rr(0, 6), rr(0.8, 1.5)); else if (o.mud) addProp('palm', x, H(x, z) - 0.2, z, rr(0, 6), rr(1, 1.4), { sy: rr(7, 13) }); else addProp('tree', x, H(x, z), z, rr(0, 6.28), rr(1.6, 3), { sy: rr(6, 11), tint: new THREE.Color(pick(['#55603a', '#4b5633', '#606a3e', '#46512f'])).getHex() }); }
}
// Il paesaggio abitato, come nei paesaggi veri. La pianta dei paesi si decide prima di dipingere il terreno, così vie e aie finiscono
// sulla mappa e il bosco non ci cresce sopra. Tre forme di paese: il paese-strada (case sui due lati di una strada di campagna, la
// chiesa a metà, una o due traverse), il paese raccolto attorno alla piazza con la chiesa e la fontana e le vie che ne escono a croce,
// e le cascine sparse unite da carrarecce. I paesi fuori strada hanno la loro carrareccia fino alla strada più vicina.
function planScenery(o, size, L) {
  const cx = o.city.cx, cz = o.city.cz, R0 = o.city.R * 1.05 + 60, R1 = Math.min(size / 2 - 300, o.sceneR || 3700), hf = o.height, wet = !!o.water, C = o.country || {};
  const st = (x, z, r) => Math.max(Math.abs(hf(x + r, z) - hf(x - r, z)), Math.abs(hf(x, z + r) - hf(x, z - r))) / (2 * r);
  const ok = (x, z, sl = 0.2) => Math.hypot(x - cx, z - cz) < R1 && !(wet && hf(x, z) < 1.8) && st(x, z, 9) < sl && !(C.skip && C.skip(x, z));
  const r1 = (v) => Math.round(v * 10) / 10;
  const lane = (c, a, len, bend) => { const P = [], dx = Math.cos(a), dz = Math.sin(a), ph = rr(0, 6); for (let t = 0; t <= len + 1; t += 22) { const b = bend * (Math.sin(t / len * 3.6 + ph) - Math.sin(ph)), x = c[0] + dx * t - dz * b, z = c[1] + dz * t + dx * b; if (!ok(x, z, 0.26)) break; P.push([r1(x), r1(z)]); } return P.length >= 4 ? P : null; };
  const link = (a, b, bend) => { const Ln = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n = Math.max(3, Math.ceil(Ln / 24)), dx = (b[0] - a[0]) / Ln, dz = (b[1] - a[1]) / Ln, P = []; for (let i = 0; i <= n; i++) { const t = i / n, s = bend * Math.sin(t * 3.1416), x = a[0] + (b[0] - a[0]) * t - dz * s, z = a[1] + (b[1] - a[1]) * t + dx * s; if (!ok(x, z, 0.3)) return null; P.push([r1(x), r1(z)]); } return P; };
  const roads = (L.country || []).filter((c) => c.length > 20);
  const nearRoad = (x, z) => { let best = null, bd = 1e9; for (const c of roads) for (let i = 0; i < c.length; i += 3) { const d = Math.hypot(c[i][0] - x, c[i][1] - z); if (d < bd) { bd = d; best = c[i]; } } return best ? [best, bd] : null; };
  const V = [], nV = C.villages ?? 14, far = (x, z, d) => !V.some((q) => Math.hypot(q.x - x, q.z - z) < d), axis = () => ri(0, 3) * 1.5708 + rr(-0.32, 0.32);
  const cross = (v, m, ax, az, s) => { for (const k of [s, -s]) if (rnd() < 0.7) { const P = lane([m[0] - az * 5 * k, m[1] + ax * 5 * k], Math.atan2(ax * k, -az * k), rr(100, 210), rr(6, 18)); if (P) v.lanes.push(P); } };
  // i paesi-strada sulle strade di campagna che ci sono già
  for (let t = 0; t < nV * 5 && V.length < Math.round(nV * 0.42) && roads.length; t++) {
    const c = pick(roads), i0 = ri(8, c.length - 9), [x, z] = c[i0]; if (Math.hypot(x - cx, z - cz) < R0 + 170 || !ok(x, z, 0.14) || !far(x, z, 520)) continue;
    const half = rr(130, 240); let a = i0, b = i0, la = 0, lb = 0; while (a > 1 && la < half) { la += Math.hypot(c[a][0] - c[a - 1][0], c[a][1] - c[a - 1][1]); a--; } while (b < c.length - 2 && lb < half) { lb += Math.hypot(c[b + 1][0] - c[b][0], c[b + 1][1] - c[b][1]); b++; }
    const main = c.slice(a, b + 1).filter(([px, pz]) => ok(px, pz, 0.3)); if (main.length < 8) continue;
    const mi = Math.floor(main.length / 2), m = main[mi], mp = main[mi - 1], ml = Math.hypot(m[0] - mp[0], m[1] - mp[1]) || 1, ax = (m[0] - mp[0]) / ml, az = (m[1] - mp[1]) / ml, s = rnd() < 0.5 ? 1 : -1;
    const v = { x: m[0], z: m[1], kind: 'line', main, own: false, ax, az, s, lanes: [], tracks: [], farms: [], big: rnd() < 0.3 }; cross(v, m, ax, az, s); V.push(v);
  }
  // gli altri in mezzo alla campagna
  for (let t = 0; t < nV * 16 && V.length < nV; t++) {
    const a = rr(0, 6.283), d = R0 + 200 + Math.sqrt(rnd()) * (R1 - R0 - 420), x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d; if (!ok(x, z, 0.13) || !far(x, z, 430)) continue;
    const nr = nearRoad(x, z); if (nr && nr[1] < 70) continue;
    const a0 = axis(), k = rnd(), v = { x, z, a0, lanes: [], tracks: [], farms: [], own: true, big: rnd() < 0.25 }; let from = [x, z];
    if (k < 0.3) { v.kind = 'line'; const len = rr(240, 420), P = lane([x - Math.cos(a0) * len / 2, z - Math.sin(a0) * len / 2], a0, len, rr(10, 26)); if (!P || P.length < 8) continue; v.main = P;
      const mi = Math.floor(P.length / 2), m = P[mi], mp = P[mi - 1], ml = Math.hypot(m[0] - mp[0], m[1] - mp[1]) || 1; v.ax = (m[0] - mp[0]) / ml; v.az = (m[1] - mp[1]) / ml; v.s = rnd() < 0.5 ? 1 : -1; v.x = m[0]; v.z = m[1]; cross(v, m, v.ax, v.az, v.s);
      if (nr) from = Math.hypot(P[0][0] - nr[0][0], P[0][1] - nr[0][1]) < Math.hypot(P[P.length - 1][0] - nr[0][0], P[P.length - 1][1] - nr[0][1]) ? P[0] : P[P.length - 1]; }
    else if (k < 0.74) { v.kind = 'square'; for (let i = 0; i < 4; i++) { if (rnd() < 0.2) continue; const q = a0 + i * 1.5708 + rr(-0.22, 0.22), P = lane([x + Math.cos(q) * 22, z + Math.sin(q) * 22], q, rr(110, 240), rr(8, 22)); if (P) v.lanes.push(P); } if (v.lanes.length < 2) continue; }
    else { v.kind = 'farms'; const nf = ri(3, 5); for (let i = 0; i < nf; i++) { const q = a0 + i / nf * 6.283 + rr(-0.4, 0.4), r = rr(100, 220), fx = x + Math.cos(q) * r, fz = z + Math.sin(q) * r; if (!ok(fx, fz, 0.15)) continue; v.farms.push([r1(fx), r1(fz), q + 1.5708]); const P = link([x, z], [fx - Math.cos(q) * 24, fz - Math.sin(q) * 24], rr(-12, 12)); if (P) v.tracks.push(P); } if (v.farms.length < 2) continue; }
    if (nr && nr[1] < 1400) { const P = link(from, nr[0], rr(-0.1, 0.1) * nr[1]); if (P) v.tracks.push(P); }
    V.push(v);
  }
  // cascine in fondo ai paesi
  for (const v of V) { if (v.kind === 'farms') continue; const ends = v.kind === 'line' ? [v.main[0], v.main[v.main.length - 1]] : v.lanes.map((P) => P[P.length - 1]); for (const e of ends) if (rnd() < 0.5) { const q = Math.atan2(e[1] - v.z, e[0] - v.x), fx = e[0] + Math.cos(q) * 46 + rr(-12, 12), fz = e[1] + Math.sin(q) * 46 + rr(-12, 12); if (ok(fx, fz, 0.15)) v.farms.push([r1(fx), r1(fz), q + 1.5708]); } }
  return { V, R0, R1 };
}
function paintScenery(g, toPx, mpp, plan, o) {
  const th = o.theme || 'arab', dry = th === 'arab' || th === 'africa', yard = o.city.yard || (dry ? '#c0a070' : '#8e9670'), edge = dry ? '#b09468' : '#8a8070', mid = dry ? '#a08860' : '#5a5750', dirt = dry ? '#b89a70' : '#93886c';
  g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
  g.globalAlpha = 0.34; for (const v of plan.V) { for (const P of [v.main, ...v.lanes]) if (P) strokePath(g, toPx, P, 62 / mpp, yard); if (v.kind !== 'line') { const [px, pz] = toPx(v.x, v.z); g.fillStyle = yard; g.beginPath(); g.arc(px, pz, (v.kind === 'square' ? 58 : 34) / mpp, 0, 6.283); g.fill(); } for (const f of v.farms) { const [px, pz] = toPx(f[0], f[1]); g.fillStyle = yard; g.beginPath(); g.arc(px, pz, 30 / mpp, 0, 6.283); g.fill(); } }
  g.globalAlpha = 1;
  for (const v of plan.V) { for (const P of v.tracks) { strokePath(g, toPx, P, 5.4 / mpp, dirt); } }
  for (const v of plan.V) { for (const P of [v.own ? v.main : null, ...v.lanes]) if (P) { strokePath(g, toPx, P, 9 / mpp, edge); strokePath(g, toPx, P, 6 / mpp, mid); }
    if (v.kind === 'square') { const [px, pz] = toPx(v.x, v.z); g.fillStyle = dry ? '#b8a27a' : '#8a8478'; g.beginPath(); g.arc(px, pz, 23 / mpp, 0, 6.283); g.fill(); } }
  g.restore();
}
function scenery(ctx, o) {
  const th = o.theme || 'arab', k = Q.veg, cx = o.cx, cz = o.cz, plan = o.plan, R1 = plan.R1, R0 = plan.R0, cam = o.cam, streets = o.roads;
  const dry = th === 'arab' || th === 'africa', fir = th === 'siberia' || th === 'alpine', g = 4, n = Math.ceil(2 * R1 / g), x0 = cx - R1, z0 = cz - R1, occ = new Uint8Array(n * n);
  const cell = (x, z) => { const i = ((x - x0) / g) | 0, j = ((z - z0) / g) | 0; return i < 0 || j < 0 || i >= n || j >= n ? 1 : occ[j * n + i]; };
  const box = (xa, za, xb, zb) => { for (let j = Math.max(0, ((za - z0) / g) | 0); j <= Math.min(n - 1, ((zb - z0) / g) | 0); j++) for (let i = Math.max(0, ((xa - x0) / g) | 0); i <= Math.min(n - 1, ((xb - x0) / g) | 0); i++) occ[j * n + i] = 1; };
  const fbox = (xa, za, xb, zb) => { const i0 = ((xa - x0) / g) | 0, i1 = ((xb - x0) / g) | 0, j0 = ((za - z0) / g) | 0, j1 = ((zb - z0) / g) | 0; if (i0 < 0 || j0 < 0 || i1 >= n || j1 >= n) return false; for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (occ[j * n + i]) return false; return true; };
  const free = (x, z, r) => fbox(x - r, z - r, x + r, z + r);
  const road = (P, w) => { const rad = w / 2 + 0.5; for (let i = 1; i < P.length; i++) { const [ax, az] = P[i - 1], [bx, bz] = P[i], m = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 3)); for (let t = 0; t <= m; t++) { const x = ax + (bx - ax) * t / m, z = az + (bz - az) * t / m; box(x - rad, z - rad, x + rad, z + rad); } } };
  for (const b of WLIST().BLD) if (Math.abs(b.x - cx) < R1 + 60 && Math.abs(b.z - cz) < R1 + 60) box(b.x - b.w / 2 - 5, b.z - b.d / 2 - 5, b.x + b.w / 2 + 5, b.z + b.d / 2 + 5);
  for (const r of streets) road(r.pts, r.w || 8);
  const lanes = [];
  for (const v of plan.V) { for (const P of [v.own ? v.main : null, ...v.lanes]) if (P) { streets.push({ pts: P, w: 6.5, main: false, walk: false, dirt: dry }); road(P, 6.5); lanes.push(P); } for (const P of v.tracks) { streets.push({ pts: P, w: 4.5, main: false, walk: false, dirt: true }); road(P, 4.5); } }
  const ok = (x, z, sl = 0.2) => Math.hypot(x - cx, z - cz) < R1 && !(o.water && H(x, z) < 1.8) && steepAt(x, z, 9) < sl;
  const tint = () => new THREE.Color(pick(fir ? ['#3f4f34', '#44563a', '#4b5a3c'] : dry ? ['#6a6a3c', '#5e6436', '#747040'] : ['#55603a', '#4b5633', '#606a3e', '#46512f', '#5d6b3c', '#68713f'])).getHex();
  const tree = (x, z, h, sp) => { if (!ok(x, z, 0.34)) return; if (th === 'arab' && !sp) addProp('palm', x, H(x, z) - 0.2, z, rr(0, 6), rr(1, 1.3), { sy: h * 0.9 }); else if (fir && !sp && (th === 'alpine' || rnd() < 0.6)) addProp('fir', x, H(x, z), z, rr(0, 6.28), h / 8.5); else if (th === 'siberia' && !sp) addProp('birch', x, H(x, z), z, rr(0, 6.28), h / 9); else plantTree(x, z, h, sp || (th === 'africa' ? 'acacia' : pick(['broad', 'broad', 'poplar', 'olive'])), cam.x, cam.z, tint()); };
  const bush = (x, z, s) => { if (ok(x, z, 0.34)) addProp('bush', x, H(x, z), z, rr(0, 6.28), s, { sy: s * rr(0.8, 1.35) }); };
  const prop = (t, x, z, ry = 0, s = 1, oo) => { if (ok(x, z, 0.3)) return addProp(t, x, H(x, z), z, ry, s, oo); };
  const pal = ctx.pal, mudK = o.mud ? 'mud' : 'city', wood = (x, z) => !!FOREST.at && FOREST.at(x, z) > 0.5;
  // una casa di w × d, se il posto è libero
  const house = (x, z, w, d, big, ry) => {
    if (!ok(x, z, 0.22) || !fbox(x - w / 2 - 0.5, z - d / 2 - 0.5, x + w / 2 + 0.5, z + d / 2 + 0.5)) return false;
    if (th === 'africa' && rnd() < 0.7) addProp(rnd() < 0.8 ? 'hut' : 'shack', x, H(x, z), z, rr(0, 6)); else if (th === 'siberia' && rnd() < 0.6) addProp('izba', x, H(x, z), z, ry, rr(0.9, 1.2));
    else if (th === 'euro' || th === 'alpine' || th === 'siberia') gableHouse(x, z, w, d, big ? ri(2, 3) : ri(1, 2), pick(pal), th === 'siberia' ? 'euro' : th, false, cam);
    else { const b = addBuilding(x, z, w, d, (big ? ri(2, 3) : ri(1, 2)) * 3.2, pick(o.mud ? PAL_MUD : pal), mudK, { style: ri(0, 3) }); if (th === 'arab' && rnd() < 0.12) addProp('dome', x, b.y + b.h, z, 0, Math.min(w, d) / 9); }
    box(x - w / 2 - 1, z - d / 2 - 1, x + w / 2 + 1, z + d / 2 + 1); return true;
  };
  // l'orto dietro casa: (px, pz) = verso l'interno, lontano dalla via
  const garden = (x, z, px, pz, ax, az) => {
    const gx = x + px * rr(10, 15), gz = z + pz * rr(10, 15), ry = Math.atan2(ax, az);
    if (rnd() < 0.75) tree(gx + rr(-4, 4), gz + rr(-4, 4), rr(5, 8), dry ? null : pick(['olive', 'broad', 'olive'])); if (rnd() < 0.5) tree(gx + px * 7 + rr(-5, 5), gz + pz * 7 + rr(-5, 5), rr(5, 9));
    if (rnd() < 0.55) for (let i = 0; i < ri(3, 6); i++) bush(gx + ax * (i * 2.4 - 6) + px * 10, gz + az * (i * 2.4 - 6) + pz * 10, rr(1.1, 1.8));
    if (rnd() < 0.3 && !dry) for (let i = -1; i <= 1; i++) prop('fence', gx + ax * i * 6 + px * 12, gz + az * i * 6 + pz * 12, ry + Math.PI / 2);
    if (dry ? rnd() < 0.5 : rnd() < 0.12) for (let i = -1; i <= 0; i++) prop('wall', gx + ax * (i * 8 + 4) + px * 13, gz + az * (i * 8 + 4) + pz * 13, ry + Math.PI / 2, 1, { sy: rr(0.9, 1.3) });
    const q = rnd(); if (q < 0.14) prop('shed', gx + ax * 5, gz + az * 5, ry, rr(0.5, 0.8)); else if (q < 0.22) prop('haystack', gx, gz, rr(0, 3), rr(0.7, 1)); else if (q < 0.27) prop('well', gx - ax * 4, gz - az * 4); else if (q < 0.33) prop('cart', gx, gz, rr(0, 6)); else if (q < 0.38 && !dry) prop('tractor', gx, gz, rr(0, 6)); else if (q < 0.44) prop('barrels', gx + ax * 3, gz + az * 3, rr(0, 6));
  };
  // la chiesa (o la moschea): l'edificio più alto del paese
  const church = (x, z, ax, az) => {
    if (!ok(x, z, 0.18)) return false; const lx = Math.abs(ax) > Math.abs(az);
    if (th === 'arab') { if (!free(x, z, 13)) return false; const b = addBuilding(x, z, 15, 15, 7.5, pick(PAL_MUD), 'mud', { style: 2, parapet: true }); addProp('dome', x, b.y + b.h, z, 0, 1.25); addProp('minaret', x + 11, H(x + 11, z + 9), z + 9, 0, rr(0.85, 1.1)); box(x - 12, z - 12, x + 15, z + 13); return true; }
    if (th === 'africa') { if (!free(x, z, 12)) return false; prop('well', x, z); for (let i = 0; i < 6; i++) prop('stall', x + (i % 3 - 1) * 7, z + (i < 3 ? -7 : 7), i < 3 ? 0 : Math.PI); box(x - 12, z - 11, x + 12, z + 11); return true; }
    const w = lx ? 19 : 9.5, d = lx ? 9.5 : 19, tx = x + (lx ? -12.5 : 0), tz = z + (lx ? 0 : -12.5); if (!fbox(Math.min(x - w / 2, tx - 3) - 1, Math.min(z - d / 2, tz - 3) - 1, x + w / 2 + 1, z + d / 2 + 1)) return false;
    const col = pick(['#d8d0be', '#cfc6b0', '#e0d8c8', '#c8b89a']), nave = addBuilding(x, z, w, d, 10.5, col, 'city', { style: 1, parapet: false });
    addProp('roof_gable', x, nave.y + nave.h, z, lx ? Math.PI / 2 : 0, 1, { sx: 9.5 * 1.08, sy: 5, sz: 19 * 1.04, parent: nave, tint: pick(ROOF.euro) });
    const tw = addBuilding(tx, tz, 5.5, 5.5, th === 'siberia' ? 16 : 21, col, 'city', { style: 1, parapet: false });
    if (th === 'siberia') addProp('dome', tx, tw.y + tw.h, tz, 0, 0.62); else addProp('roof_gable', tx, tw.y + tw.h, tz, 0, 1, { sx: 6, sy: 6.5, sz: 6, parent: tw, tint: pick(ROOF.euro) });
    for (const s of [-1, 1]) prop('cypress', x + (lx ? 5 * s : 8), z + (lx ? 8 : 5 * s), 0, rr(0.9, 1.2));
    box(Math.min(x - w / 2, tx - 3) - 3, Math.min(z - d / 2, tz - 3) - 3, x + w / 2 + 3, z + d / 2 + 3); return true;
  };
  // case sui due lati di una via: la più vicina possibile alla via, col lato lungo parallelo
  const line = (P, dens, big) => { let acc = rr(4, 12), side = 1, nH = 0;
    for (let i = 1; i < P.length; i++) { const [ax0, az0] = P[i - 1], [bx, bz] = P[i], L = Math.hypot(bx - ax0, bz - az0) || 1, ax = (bx - ax0) / L, az = (bz - az0) / L, lx = Math.abs(ax) > Math.abs(az); let t = acc;
      for (; t < L; t += rr(12, 19)) for (const s of [side, -side]) { if (rnd() > dens) continue; const along = rr(9, big ? 15 : 12.5), deep = rr(7, 9.5), w = lx ? along : deep, d = lx ? deep : along, bg = big && rnd() < 0.5;
        for (const off of [9, 11, 13, 15.5, 18.5, 22]) { const x = ax0 + ax * t - az * off * s, z = az0 + az * t + ax * off * s; if (house(x, z, w, d, bg, Math.atan2(ax, az))) { nH++; garden(x, z, -az * s, ax * s, ax, az); break; } } }
      acc = t - L; side = -side; }
    return nH; };
  const lights = (P) => { if (dry || th === 'siberia') return; for (let i = 1; i < P.length; i += 2) { const [x, z] = P[i], [px, pz] = P[i - 1], l = Math.hypot(x - px, z - pz) || 1, lx2 = x - (z - pz) / l * 5.2, lz2 = z + (x - px) / l * 5.2; if (!cell(lx2, lz2)) addProp('streetlight', lx2, H(lx2, lz2), lz2, Math.atan2(x - px, z - pz) + Math.PI / 2); } };
  // la cascina: casa, fienile lungo, silo, tettoia, pagliai, trattore, steccato, alberi
  const farm = (x, z, a) => {
    if (!ok(x, z, 0.16) || !free(x, z, 24)) return false; const dx = Math.cos(a), dz = Math.sin(a), lx = Math.abs(dx) > Math.abs(dz);
    if (dry) { for (let i = 0; i < ri(2, 4); i++) house(x + rr(-15, 15), z + rr(-15, 15), rr(7, 11), rr(6, 9), false, 0); for (let i = 0; i < 21; i++) { if (i === 0) continue; const q = i / 21 * 6.283; prop('wall', x + Math.cos(q) * 27, z + Math.sin(q) * 27, -q + Math.PI / 2, 1, { sx: (6.283 * 27 / 21) / 8 + 0.02, sy: rr(1.2, 1.6) }); } for (let i = 0; i < 4; i++) tree(x + rr(-23, 23), z + rr(-23, 23), rr(7, 11)); prop('well', x + 6, z + 5); for (let i = 0; i < ri(1, 3); i++) prop('haystack', x + rr(-18, 18), z + rr(-18, 18), rr(0, 3), rr(0.7, 1)); box(x - 28, z - 28, x + 28, z + 28); return true; }
    house(x - dz * 10, z + dx * 10, lx ? rr(10, 14) : rr(7, 9), lx ? rr(7, 9) : rr(10, 14), true, a);
    const bw = lx ? rr(20, 28) : 10.5, bd = lx ? 10.5 : rr(20, 28), bx = x + dz * 13, bz = z - dx * 13, barn = addBuilding(bx, bz, bw, bd, 6.5, pick(['#8a5a44', '#9a6a4a', '#b8a888', '#7a6a58']), 'city', { style: 0, parapet: false });
    addProp('roof_gable', bx, barn.y + barn.h, bz, lx ? Math.PI / 2 : 0, 1, { sx: Math.min(bw, bd) * 1.1, sy: 4, sz: Math.max(bw, bd) * 1.04, parent: barn, tint: pick([0x6a4a3a, 0x7a5a48, 0x8a8680]) });
    const e = Math.max(bw, bd) / 2; prop('silo', bx + (lx ? e + 5 : 0), bz + (lx ? 0 : e + 5), 0, rr(0.8, 1.1)); if (rnd() < 0.5) prop('silo', bx + (lx ? e + 11 : 0), bz + (lx ? 0 : e + 11), 0, rr(0.7, 1));
    prop('shed', x - dx * 16, z - dz * 16, a, rr(0.7, 1)); prop('tractor', x + dx * 4, z + dz * 4, rr(0, 6)); if (rnd() < 0.5) prop('cart', x - dx * 7 + dz * 3, z - dz * 7 - dx * 3, rr(0, 6));
    for (let i = 0; i < ri(3, 7); i++) prop('haystack', x + dx * rr(16, 24) + rr(-9, 9), z + dz * rr(16, 24) + rr(-9, 9), rr(0, 3), rr(0.8, 1.15));
    for (let i = -3; i <= 3; i++) for (const s of [-1, 1]) { const fx = x + (lx ? i * 6 : 26 * s), fz = z + (lx ? 26 * s : i * 6); if (!cell(fx, fz)) prop('fence', fx, fz, lx ? 0 : Math.PI / 2); }
    for (let i = 0; i < 6; i++) tree(x + rr(-26, 26), z + rr(-26, 26), rr(7, 13)); box(x - 27, z - 27, x + 27, z + 27); return true;
  };
  // ---------- i paesi ----------
  for (const v of plan.V) {
    if (v.kind === 'line') { const P = v.main, m = [v.x, v.z], ax = v.ax, az = v.az;
      for (const off of [22, 26, 31]) { let done = false; for (const s of [v.s, -v.s]) if (church(m[0] - az * off * s, m[1] + ax * off * s, ax, az)) { if (!dry) { const fx = m[0] + az * 12 * s, fz = m[1] - ax * 12 * s; if (free(fx, fz, 4)) { prop('fountain', fx, fz); box(fx - 5, fz - 5, fx + 5, fz + 5); } } done = true; break; } if (done) break; }
      line(P, 0.88, v.big); lights(P); for (const Q2 of v.lanes) line(Q2, 0.78, false);
    } else if (v.kind === 'square') { const vx = v.x, vz = v.z, a0 = v.a0;
      box(vx - 19, vz - 19, vx + 19, vz + 19); if (dry) prop('well', vx, vz); else prop('fountain', vx, vz); if (!dry) for (let i = 0; i < 6; i++) { const q = i / 6 * 6.283 + 0.5; addProp('streetlight', vx + Math.cos(q) * 17, H(vx, vz), vz + Math.sin(q) * 17, -q); }
      for (const off of [36, 40, 46]) { let done = false; for (let i = 0; i < 4 && !done; i++) { const q = a0 + 0.785 + i * 1.5708; done = church(vx + Math.cos(q) * off, vz + Math.sin(q) * off, Math.cos(q + 1.5708), Math.sin(q + 1.5708)); } if (done) break; }
      for (let i = 0; i < 12; i++) { const q = a0 + i / 12 * 6.283 + 0.26, lx = Math.abs(Math.sin(q)) > Math.abs(Math.cos(q)), along = rr(10, 14), deep = rr(7.5, 9.5); for (const r of [26, 29, 33]) if (house(vx + Math.cos(q) * r, vz + Math.sin(q) * r, lx ? along : deep, lx ? deep : along, true, -q)) break; } // i palazzetti attorno alla piazza
      if (!dry && rnd() < 0.6) for (let i = 0; i < 5; i++) prop('stall', vx - 10 + i * 5, vz + 8, 0);
      v.lanes.forEach((P, i) => { line(P, 0.84, v.big && i < 2); if (i < 2) lights(P); });
    } else { for (let i = 0; i < 5; i++) house(v.x + rr(-34, 34), v.z + rr(-34, 34), rr(8, 12), rr(7, 10), false, 0); tree(v.x + 4, v.z + 4, rr(12, 16), dry ? null : 'broad'); prop(dry ? 'well' : 'cart', v.x - 5, v.z + 3, rr(0, 6)); }
    for (const f of v.farms) farm(f[0], f[1], f[2]);
  }
  // ---------- costruzioni isolate: fienili, cappelle, torri dell'acqua, ruderi, officine, antenne sulle alture ----------
  const VC = plan.V;
  for (let c = 0, tries = 0, m = o.lone ?? 150; c < m && tries < m * 12; tries++) {
    const a = rr(0, 6.283), d = R0 + 100 + Math.sqrt(rnd()) * (R1 - R0 - 200), x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d; if (!ok(x, z, 0.15) || !free(x, z, 17) || wood(x, z) || VC.some((q) => Math.hypot(q.x - x, q.z - z) < 230)) continue; c++; const q = rnd();
    if (q < 0.3) farm(x, z, ri(0, 3) * 1.5708 + rr(-0.2, 0.2));
    else if (q < 0.41 && !dry) { const b = addBuilding(x, z, 6, 8, 4.5, '#d8d0be', 'city', { style: 1, parapet: false }); addProp('roof_gable', x, b.y + b.h, z, 0, 1, { sx: 6.4, sy: 3, sz: 8.3, parent: b, tint: pick(ROOF.euro) }); for (const s of [-1, 1]) prop('cypress', x + s * 6, z + 6, 0, rr(0.9, 1.3)); for (let i = 0; i < 10; i++) { const w = i / 10 * 6.283; prop('fence', x + Math.cos(w) * 14, z + Math.sin(w) * 14, -w + Math.PI / 2, 1, { sx: 1.45 }); } box(x - 16, z - 16, x + 16, z + 16); } // cappella col recinto
    else if (q < 0.5) { prop('water_tower', x, z, 0, rr(0.9, 1.3)); prop('shed', x + 9, z + 4, rr(0, 6), 0.6); box(x - 10, z - 10, x + 14, z + 10); }
    else if (q < 0.64) { for (let i = 0; i < ri(2, 4); i++) { const w = rr(5, 9), dd = rr(4, 8), hx = x + rr(-12, 12), hz = z + rr(-12, 12); if (fbox(hx - w / 2 - 1, hz - dd / 2 - 1, hx + w / 2 + 1, hz + dd / 2 + 1)) { addBuilding(hx, hz, w, dd, rr(1.6, 3.4), pick(o.mud ? PAL_MUD : ['#9a948a', '#8a8478', '#a8a092']), mudK, { style: 0, parapet: false }); box(hx - w / 2 - 2, hz - dd / 2 - 2, hx + w / 2 + 2, hz + dd / 2 + 2); } } for (let i = 0; i < 7; i++) bush(x + rr(-14, 14), z + rr(-14, 14), rr(1.2, 2)); tree(x + rr(-10, 10), z + rr(-10, 10), rr(6, 10)); } // ruderi senza tetto, invasi dai rovi
    else if (q < 0.74) { prop('shed', x, z, rr(0, 6), rr(0.9, 1.3)); for (let i = 0; i < ri(2, 5); i++) prop('barrels', x + rr(-8, 8), z + rr(-8, 8), rr(0, 6)); if (rnd() < 0.5) prop('truck_civ', x + 9, z - 5, rr(0, 6)); box(x - 12, z - 12, x + 12, z + 12); }
    else if (q < 0.84) { let best = [x, z], bh = H(x, z); for (let i = 0; i < 10; i++) { const tx = x + rr(-160, 160), tz = z + rr(-160, 160); if (H(tx, tz) > bh && ok(tx, tz, 0.3) && free(tx, tz, 8)) { bh = H(tx, tz); best = [tx, tz]; } } prop(rnd() < 0.5 ? 'radio_tower' : 'antenna', best[0], best[1], 0, rr(0.8, 1.1)); prop('shed', best[0] + 7, best[1] + 3, rr(0, 6), 0.5); box(best[0] - 8, best[1] - 8, best[0] + 12, best[1] + 8); }
    else { for (let i = 0; i < ri(3, 6); i++) prop('haystack', x + rr(-12, 12), z + rr(-12, 12), rr(0, 3), rr(0.8, 1.2)); prop('cart', x + 8, z, rr(0, 6)); tree(x - 8, z + 6, rr(9, 14)); box(x - 14, z - 14, x + 14, z + 14); }
  }
  // distributori e officine lungo le strade
  { let nG = 0; for (const r of streets) { if (r.main || nG >= 7 || r.pts.length < 12 || (r.w || 8) < 7) continue; const i = ri(4, r.pts.length - 4), [x, z] = r.pts[i], [px, pz] = r.pts[i - 1], l = Math.hypot(x - px, z - pz) || 1, nx = -(z - pz) / l, nz = (x - px) / l, gx = x + nx * 19, gz = z + nz * 19; if (Math.hypot(gx - cx, gz - cz) < R0 || !ok(gx, gz, 0.14) || !free(gx, gz, 12)) continue; nG++;
      prop('shed', gx, gz, Math.atan2(x - px, z - pz), 1.1); prop('fuel_tank', gx + nx * 9, gz + nz * 9, 0, 0.45); prop('billboard', x + nx * 9 + (x - px) / l * 16, z + nz * 9 + (z - pz) / l * 16, Math.atan2(x - px, z - pz)); if (rnd() < 0.6) prop('truck_civ', gx - nx * 7 + (x - px) / l * 8, gz - nz * 7 + (z - pz) / l * 8, Math.atan2(x - px, z - pz)); box(gx - 14, gz - 14, gx + 14, gz + 14); } }
  // ---------- la campagna (quantità secondo la qualità grafica) ----------
  seed((o.seed0 | 0) + 29);
  // viali alberati lungo le strade di campagna e le vie dei paesi: a tratti, sui due lati
  let nA = 0; const maxA = Math.round(2600 * k);
  for (const r of streets) { if (r.main || (r.w || 8) < 6 || nA > maxA) continue; const P = r.pts, sd0 = rr(0, 50); let run = 0;
    for (let i = 1; i < P.length; i++) { const [ax0, az0] = P[i - 1], [bx, bz] = P[i], L = Math.hypot(bx - ax0, bz - az0) || 1, ax = (bx - ax0) / L, az = (bz - az0) / L;
      for (let t = 0; t < L; t += 14) { run += 14; if (fbm(run / 380 + sd0, sd0, 2) < (dry ? 0.6 : 0.47)) continue; for (const s of [-1, 1]) { const off = (r.w || 8) / 2 + 4.5, x = ax0 + ax * t - az * off * s, z = az0 + az * t + ax * off * s; if (Math.hypot(x - cx, z - cz) < R0 - 30 || cell(x, z)) continue; tree(x, z, rr(10, 15), dry || fir ? null : 'poplar'); nA++; } } } }
  // frutteti e oliveti a filari, vigneti
  for (let c = 0, tries = 0, m = Math.round((dry ? 60 : 84) * k); c < m && tries < m * 10; tries++) {
    const a = rr(0, 6.283), d = R0 + 80 + Math.sqrt(rnd()) * (R1 - R0 - 200), qx = cx + Math.cos(a) * d, qz = cz + Math.sin(a) * d, w = rr(60, 130), dd = rr(50, 100), q = rr(0, 3.14), cq = Math.cos(q), sq = Math.sin(q); if (!ok(qx, qz, 0.14) || wood(qx, qz) || !free(qx, qz, Math.max(w, dd) / 2)) continue; c++;
    const vine = !dry && !fir && rnd() < 0.4, sx = vine ? 3.2 : 8, sz = vine ? 6.5 : 8;
    for (let u = -w / 2; u <= w / 2; u += sx) for (let v = -dd / 2; v <= dd / 2; v += sz) { const x = qx + cq * u - sq * v + (vine ? 0 : rr(-0.8, 0.8)), z = qz + sq * u + cq * v + (vine ? 0 : rr(-0.8, 0.8)); if (cell(x, z)) continue; if (vine) bush(x, z, rr(0.8, 1.1)); else if (rnd() < 0.93) tree(x, z, rr(4.5, 6.5), th === 'arab' ? null : th === 'africa' ? 'acacia' : fir ? 'broad' : 'olive'); }
    box(qx - Math.max(w, dd) / 2, qz - Math.max(w, dd) / 2, qx + Math.max(w, dd) / 2, qz + Math.max(w, dd) / 2);
  }
  // macchie di cespugli e alberelli, massi affioranti
  for (let c = 0, m = Math.round((dry ? 1100 : 900) * k); c < m; c++) { const a = rr(0, 6.283), d = R0 + Math.sqrt(rnd()) * (R1 - R0), qx = cx + Math.cos(a) * d, qz = cz + Math.sin(a) * d; if (cell(qx, qz) || wood(qx, qz)) continue; if (!dry && fieldAt(qx, qz).td > 14 && rnd() < 0.75) continue; // nei campi coltivati i cespugli stanno sui margini
    for (let i = 0, nb = ri(2, 6); i < nb; i++) bush(qx + rr(-7, 7), qz + rr(-7, 7), rr(1, 2.2)); if (rnd() < 0.3) tree(qx, qz, rr(5, 9), dry && th !== 'arab' ? 'acacia' : th === 'arab' ? 'dead' : null); }
  for (let c = 0, m = Math.round((dry ? 260 : 90) * k); c < m; c++) { const a = rr(0, 6.283), d = R0 + Math.sqrt(rnd()) * (R1 - R0), qx = cx + Math.cos(a) * d, qz = cz + Math.sin(a) * d; if (cell(qx, qz) || !ok(qx, qz, 0.5)) continue; const col = th === 'arab' ? 0xb07a58 : th === 'africa' ? 0x9a7a5a : 0x8e8a84;
    for (let i = 0, nb = ri(2, 7); i < nb; i++) { const s = Math.pow(rnd(), 2) * 2.2 + 0.4, x = qx + rr(-9, 9), z = qz + rr(-9, 9); addProp('boulder', x, H(x, z) - 0.4 * s, z, rr(0, 6.283), s, { sx: s * rr(0.7, 1.3), sy: s * rr(0.6, 1.1), sz: s * rr(0.7, 1.3), tint: col }); } }
  if (dry) { // savana: acacie sparse a chiazze; deserto: palmeti dove c'è acqua, alberi secchi altrove; muretti a secco lungo le vie dei paesi
    for (let c = 0, m = Math.round((th === 'africa' ? 5200 : 1500) * k), sx = rr(0, 900), sz = rr(0, 900); c < m; c++) { const a = rr(0, 6.283), d = R0 + Math.sqrt(rnd()) * (R1 - R0), x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d; if (cell(x, z)) continue; const f = fbm(x / 420 + sx, z / 420 + sz, 3);
      if (th === 'africa') { if (rnd() > f * 1.5) continue; if (rnd() < 0.8) tree(x, z, rr(5, 11), 'acacia'); else bush(x, z, rr(1.2, 2.4)); }
      else { const y = H(x, z); if (o.water && y < 7) { tree(x, z, rr(7, 13)); if (rnd() < 0.5) bush(x + rr(-4, 4), z + rr(-4, 4), rr(1, 1.8)); } else if (rnd() < f * 0.7) tree(x, z, rr(4, 7), rnd() < 0.5 ? 'dead' : 'olive'); } }
    // boschetti d'acacie e macchie di rovi nella savana, palmeti e tamerici nel deserto: l'unico riparo in mezzo al campo aperto
    for (let c = 0, m = Math.round((th === 'africa' ? 460 : 340) * k), tries = 0; c < m && tries < m * 6; tries++) { const a = rr(0, 6.283), d = R0 + Math.sqrt(rnd()) * (R1 - R0), qx = cx + Math.cos(a) * d, qz = cz + Math.sin(a) * d, rc = rr(20, 70); if (cell(qx, qz) || !ok(qx, qz, 0.3)) continue; c++;
      const n = Math.round(rc * rc / 60), thick = rnd() < 0.35; for (let t = 0; t < n; t++) { const r2 = rc * Math.sqrt(rnd()), aa = rr(0, 6.283), x = qx + Math.cos(aa) * r2, z = qz + Math.sin(aa) * r2; if (cell(x, z)) continue;
        if (thick || rnd() < 0.3) bush(x, z, rr(1.4, 2.8)); else tree(x, z, th === 'africa' ? rr(6, 11) : rr(7, 12), th === 'africa' ? 'acacia' : rnd() < 0.7 ? null : 'olive'); } }
    for (const P of lanes) for (let i = 1; i < P.length; i++) { if (rnd() < 0.55) continue; const [ax0, az0] = P[i - 1], [bx, bz] = P[i], L = Math.hypot(bx - ax0, bz - az0) || 1, ax = (bx - ax0) / L, az = (bz - az0) / L, s = rnd() < 0.5 ? 1 : -1; for (let t = 4; t < L - 3; t += 8) { const x = ax0 + ax * t - az * 5.2 * s, z = az0 + az * t + ax * 5.2 * s; if (!cell(x, z)) prop('wall', x, z, -Math.atan2(az, ax), 1, { sy: rr(0.9, 1.4) }); } }
  }
  // altre linee elettriche
  for (let Ln = 0; Ln < 3; Ln++) { let a = rr(0, 6.283), x = cx + Math.cos(a) * (R0 + 60), z = cz + Math.sin(a) * (R0 + 60); for (let p = 0; p < 70; p++) { a += rr(-0.05, 0.05); x += Math.cos(a) * 55; z += Math.sin(a) * 55; if (Math.hypot(x - cx, z - cz) > R1) break; if (!ok(x, z, 0.4) || cell(x, z)) continue; addProp('power_pole', x, H(x, z), z, a + Math.PI / 2, 1); } }
  // canneti e salici lungo l'acqua
  if (o.water) for (let c = 0, m = Math.round(1400 * k), got = 0; c < m * 8 && got < m; c++) { const a = rr(0, 6.283), d = Math.sqrt(rnd()) * R1, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d, y = H(x, z); if (y < 1.2 || y > 3.2 || cell(x, z)) continue; got++; if (rnd() < 0.82) addProp('bush', x, y, z, rr(0, 6.28), rr(0.9, 1.7), { sy: rr(1.6, 2.6) }); else tree(x, z, rr(7, 11), dry ? null : 'broad'); }
}
// La campagna lavorata: siepi e filari proprio sui confini dei campi che lo shader dipinge (fieldAt è lo stesso nei due posti),
// boschetti dalle forme irregolari, alberi isolati, pagliai nei campi e una linea elettrica che va dal paese verso la campagna.
// Fanno paesaggio e, nella battaglia campale, nascondono: una siepe copre un po', tre siepi o un boschetto coprono del tutto.
function hedgerows(ctx, o) {
  const th = o.theme || 'arab'; if (th === 'arab' || th === 'africa' || o.mud || o.hedges === false) return;
  const k = Q.veg, cx = o.cx, cz = o.cz, R1 = Math.min(o.size / 2 - 300, o.hedgeR || 3600), R0 = o.R * 1.05 + 40, g = 8, n = Math.ceil(2 * R1 / g), x0 = cx - R1, z0 = cz - R1, occ = new Uint8Array(n * n);
  const cell = (x, z) => { const i = ((x - x0) / g) | 0, j = ((z - z0) / g) | 0; return i < 0 || j < 0 || i >= n || j >= n ? 1 : occ[j * n + i]; };
  const box = (xa, za, xb, zb) => { for (let j = Math.max(0, ((za - z0) / g) | 0); j <= Math.min(n - 1, ((zb - z0) / g) | 0); j++) for (let i = Math.max(0, ((xa - x0) / g) | 0); i <= Math.min(n - 1, ((xb - x0) / g) | 0); i++) occ[j * n + i] = 1; };
  for (const b of WLIST().BLD) if (Math.abs(b.x - cx) < R1 + 60 && Math.abs(b.z - cz) < R1 + 60) box(b.x - b.w / 2 - 18, b.z - b.d / 2 - 18, b.x + b.w / 2 + 18, b.z + b.d / 2 + 18);
  for (const r of o.roads || []) { const P = r.pts, rad = (r.w || 8) / 2 + 6; for (let i = 1; i < P.length; i++) { const [ax, az] = P[i - 1], [bx, bz] = P[i], L = Math.hypot(bx - ax, bz - az), m = Math.max(1, Math.ceil(L / 6));
    for (let t = 0; t <= m; t++) { const x = ax + (bx - ax) * t / m, z = az + (bz - az) * t / m; box(x - rad, z - rad, x + rad, z + rad); } } }
  const fir = th === 'siberia' || th === 'alpine', tint = () => new THREE.Color(pick(fir ? ['#3f4f34', '#44563a', '#4b5a3c'] : ['#55603a', '#4b5633', '#606a3e', '#46512f', '#5d6b3c', '#68713f'])).getHex();
  const tree = (x, z, h, line) => { const y = H(x, z); if (o.water && y < 1.5) return false; if (steepAt(x, z, 8) > 0.32) return false;
    if (fir && (th === 'alpine' || rnd() < 0.5)) addProp('fir', x, y, z, rr(0, 6.28), h / 8.5); else plantTree(x, z, h, line && th !== 'siberia' ? 'poplar' : 'broad', o.cam.x, o.cam.z, tint()); return true; };
  const bush = (x, z, hedge) => { const y = H(x, z); if (o.water && y < 1.5) return false; if (steepAt(x, z, 8) > 0.32) return false; const s = hedge ? rr(1.6, 2.7) : rr(1.1, 2.3); addProp('bush', x, y, z, rr(0, 6.28), s, { sy: s * rr(0.85, 1.4) }); return true; };
  // siepi e filari: si scorre la campagna a passo fitto solo vicino ai confini dei campi
  let nH = 0; const maxH = Math.round((o.rich ? 34000 : 9000) * k), B = 26, st = 4.5;
  if (o.rich) { // prima si contano tutti i confini adatti, poi si tiene la stessa quota di siepi dappertutto: non solo a nord, dove la passata comincia
    const cand = [], hk = o.hedgeK ?? 1, wood = (x, z) => FOREST.at && FOREST.at(x, z) > 0.5;
    for (let bz = z0; bz < z0 + 2 * R1; bz += B) for (let bx = x0; bx < x0 + 2 * R1; bx += B) {
      const mx = bx + B / 2, mz = bz + B / 2, dc = Math.hypot(mx - cx, mz - cz); if (dc < R0 - 20 || dc > R1 + 20) continue; if (fieldAt(mx, mz).td > 24 || wood(mx, mz)) continue;
      for (let z = bz + st / 2; z < bz + B; z += st) for (let x = bx + st / 2; x < bx + B; x += st) { const d = Math.hypot(x - cx, z - cz); if (d < R0 || d > R1 || cell(x, z)) continue; const F = fieldAt(x, z); if (F.td > 2.2) continue;
        if (!(F.bk === 0 ? F.hr < 0.9 : F.hr < (F.bk === 1 ? 0.3 : 0.2) * hk)) continue; // quasi tutti i confini di appezzamento, una striscia su tre, un taglio su cinque
        const hh = h2(Math.round(x * 1.7), Math.round(z * 1.3)), ln = F.bk === 0 ? (F.est * 7.3) % 1 < 0.4 : (F.hr * 977.3) % 1 < 0.16; if (hh < (F.bk ? (ln ? 0.5 : 0.36) : ln ? 0.4 : 0.2)) continue; cand.push(x, z, ln ? 1 : 0, hh, F.bk ? (F.hr * 613.7) % 1 : (F.est * 31.7) % 1, F.bk, F.ang); } }
    const keep = Math.min(1, maxH / Math.max(1, cand.length / 7));
    for (let i = 0; i < cand.length; i += 7) { if (cand[i + 4] > keep) continue; const x = cand[i], z = cand[i + 1], bk = cand[i + 5];
      if (cand[i + 2]) tree(x + rr(-1, 1), z + rr(-1, 1), rr(9, 15), true);
      else if (bk === 0) { bush(x + rr(-1.2, 1.2), z + rr(-1.2, 1.2), true); if (cand[i + 3] > 0.93) tree(x, z, rr(7, 12), false); }
      else { const y = H(x, z); if ((o.water && y < 1.5) || steepAt(x, z, 8) > 0.32) continue; // un tratto di siepe lungo il confine: fra tre direzioni vicine si prende quella che resta sul confine
        const a0 = cand[i + 6] + (bk === 2 ? 1.5708 : 0); let ba = a0, bt = 1e9; for (const da of [0, -0.22, 0.22]) { const a = a0 + da, t = fieldAt(x + Math.cos(a) * 4.5, z + Math.sin(a) * 4.5).td + fieldAt(x - Math.cos(a) * 4.5, z - Math.sin(a) * 4.5).td; if (t < bt) { bt = t; ba = a; } }
        const sc = rr(0.85, 1.25); addProp('hedge', x, y - 0.1, z, -ba, 1, { sx: rr(0.95, 1.15), sy: sc, sz: sc }); if (cand[i + 3] > 0.955) tree(x, z, rr(7, 12), false); }
      nH++; }
  }
  else for (let bz = z0; bz < z0 + 2 * R1 && nH < maxH; bz += B) for (let bx = x0; bx < x0 + 2 * R1 && nH < maxH; bx += B) {
    const mx = bx + B / 2, mz = bz + B / 2, dc = Math.hypot(mx - cx, mz - cz); if (dc < R0 - 20 || dc > R1 + 20) continue;
    const F0 = fieldAt(mx, mz); if (F0.td > 24) continue;
    for (let z = bz + st / 2; z < bz + B; z += st) for (let x = bx + st / 2; x < bx + B; x += st) {
      const d = Math.hypot(x - cx, z - cz); if (d < R0 || d > R1 || cell(x, z)) continue;
      const F = fieldAt(x, z); if (!F.hg || F.td > 2.2) continue;
      const hh = h2(Math.round(x * 1.7), Math.round(z * 1.3)), line = (F.est * 7.3) % 1 < 0.33; // un confine su tre è un filare d'alberi, gli altri siepi
      if (line) { if (hh < 0.55 || !tree(x + rr(-1, 1), z + rr(-1, 1), rr(9, 15), true)) continue; }
      else { if (hh < 0.28 || !bush(x + rr(-1.2, 1.2), z + rr(-1.2, 1.2), true)) continue; if (hh > 0.96) tree(x, z, rr(7, 12), false); }
      nH++;
    }
  }
  // boschetti: macchie dai bordi frastagliati in mezzo ai campi
  const nC = Math.round(46 * k * (o.rich ? 4.5 : 1));
  for (let c = 0, tries = 0; c < nC && tries < nC * 8; tries++) {
    const a = rr(0, 6.283), d = rr(R0 + 60, R1 - 60), qx = cx + Math.cos(a) * d, qz = cz + Math.sin(a) * d, rc = rr(25, 85); if (cell(qx, qz) || (o.water && H(qx, qz) < 2)) continue; if (o.rich && FOREST.at && FOREST.at(qx, qz) > 0.5) continue; c++;
    const m = Math.round(rc * rc / 85), sx = rr(0, 500), sz = rr(0, 500);
    for (let t = 0; t < m; t++) { const rr2 = rc * Math.sqrt(rnd()), aa = rr(0, 6.283), x = qx + Math.cos(aa) * rr2, z = qz + Math.sin(aa) * rr2; if (cell(x, z)) continue;
      if (fbm(x / 38 + sx, z / 38 + sz, 2) < 0.38 + 0.35 * rr2 / rc) continue; if (rnd() < 0.2) bush(x, z); else tree(x, z, rr(8, 16), false); }
  }
  // alberi isolati nei campi e pagliai
  for (let t = 0, m = Math.round(260 * k * (o.rich ? 3.5 : 1)); t < m * 3 && m > 0; t++) { const a = rr(0, 6.283), d = rr(R0, R1), x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d; if (cell(x, z)) continue; if (fieldAt(x, z).td > 9) continue; tree(x, z, rr(8, 14), false); m--; }
  for (let t = 0, m = Math.round(70 * k); t < m * 4 && m > 0; t++) { const a = rr(0, 6.283), d = rr(R0, R1 * 0.8), x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d; if (cell(x, z)) continue; const F = fieldAt(x, z); if (F.td < 18 || F.ph < 0.34 || F.ph > 0.52) continue;
    for (let q = 0, nq = ri(1, 4); q < nq; q++) { const qx = x + rr(-14, 14), qz = z + rr(-14, 14); addProp('haystack', qx, H(qx, qz), qz, rr(0, 3), rr(0.8, 1.15)); } m--; }
  // una linea elettrica che esce dal paese e attraversa la campagna
  for (let L = 0; L < 2; L++) { let a = rr(0, 6.283), x = cx + Math.cos(a) * (R0 + 30), z = cz + Math.sin(a) * (R0 + 30);
    for (let p = 0; p < 70; p++) { a += rr(-0.06, 0.06); x += Math.cos(a) * 55; z += Math.sin(a) * 55; if (Math.hypot(x - cx, z - cz) > R1) break; if (o.water && H(x, z) < 1.5) continue; if (!cell(x, z)) addProp('power_pole', x, H(x, z), z, a + Math.PI / 2, 1); } }
}
function layoutFarms(o, size) {
  const farms = [], S = size / 2 - 300, n = o.farms ?? 10;
  for (let i = 0; i < n * 3 && farms.length < n; i++) {
    const a = rr(0, 6.283), r = rr(o.city.R + 350, Math.min(S, o.city.R + 3200)), x = o.city.cx + Math.cos(a) * r, z = o.city.cz + Math.sin(a) * r;
    if (o.country && o.country.skip && o.country.skip(x, z)) continue; if (o.water && o.height(x, z) < 2) continue; if (Math.abs(x) > S || Math.abs(z) > S) continue;
    if (Math.max(Math.abs(o.height(x + 150, z) - o.height(x - 150, z)), Math.abs(o.height(x, z + 150) - o.height(x, z - 150))) > 30) continue; /* fields are ploughed on level ground, not on the mountainside */
    const fields = []; for (let k = 0; k < ri(3, 6); k++) { const fx = x + rr(-260, 260), fz = z + rr(-260, 260), fw = rr(70, 190), fd = rr(60, 170); fields.push({ x0: fx - fw / 2, x1: fx + fw / 2, z0: fz - fd / 2, z1: fz + fd / 2, crop: o.crops ? pick(o.crops) : pick(['wheat', 'wheat', 'maize', null]), col: null }); }
    farms.push({ x, z, fields });
  }
  return farms;
}
function paintFarms(g, toPx, mpp, farms) {
  for (const F of farms) for (const f of F.fields) {
    const [ax, az] = toPx(f.x0, f.z0), [bx, bz] = toPx(f.x1, f.z1); g.fillStyle = f.crop === 'wheat' ? pick(['#b8a060', '#c8b070', '#a89a58']) : f.crop === 'maize' ? pick(['#5a7238', '#4f6a30']) : pick(['#7a6448', '#6a5a40', '#8a7a52']); g.fillRect(ax, az, bx - ax, bz - az);
    g.strokeStyle = 'rgba(40,30,20,0.25)'; g.lineWidth = Math.max(0.5, 0.6 / mpp); for (let z = f.z0; z < f.z1; z += 6) { const [p, q] = toPx(f.x0, z), [r] = toPx(f.x1, z); g.beginPath(); g.moveTo(p, q); g.lineTo(r, q); g.stroke(); }
  }
}
function buildFarms(farms, th, cam) {
  for (const F of farms) {
    const near = Math.hypot(F.x - cam.x, F.z - cam.z) < 2600;
    if (th === 'africa') { for (let k = 0; k < 5; k++) addProp('hut', F.x + rr(-15, 15), H(F.x, F.z), F.z + rr(-15, 15), rr(0, 6)); continue; }
    if (th === 'siberia') { addProp('izba', F.x, H(F.x, F.z), F.z, 0, 1.2); }
    else { const b = addBuilding(F.x, F.z, rr(10, 14), rr(8, 11), 6.4, pick(['#e8e0d0', '#d8c8b0', '#f0e8dc']), 'city', { style: 1, parapet: false }); addProp('roof_gable', F.x, b.y + b.h, F.z, 0, 1, { sx: b.w * 1.08, sy: 3, sz: b.d * 1.05, parent: b, tint: pick(ROOF.euro) }); }
    const bx = F.x + 28, bz = F.z + 6, barn = addBuilding(bx, bz, 22, 14, 6, pick(['#8a3a2a', '#7a6a5a', '#9a8a7a']), 'city', { style: 0, parapet: false }); addProp('roof_gable', bx, barn.y + barn.h, bz, Math.PI / 2, 1, { sx: 14.5, sy: 4.5, sz: 23, parent: barn, tint: 0x6a6e72 });
    addProp('silo', F.x - 18, H(F.x - 18, F.z + 12), F.z + 12, 0, rr(0.8, 1.1));
    if (near) { for (let k = 0; k < 8; k++) addProp('haystack', F.x + rr(-60, 60), H(F.x, F.z), F.z + rr(30, 70), rr(0, 3)); addProp('tractor', F.x + 12, H(F.x + 12, F.z - 10), F.z - 10, rr(0, 6)); for (let k = 0; k < 14; k++) addProp('fence', F.x - 40 + k * 6, H(F.x, F.z - 40), F.z - 40, 0); }
  }
}
function avenuePaths(L, cam, maxD = 2600) {
  const lines = new Map();
  for (const s of L.streets) { if (!s.main || !s.line) continue; let l = lines.get(s.line); if (!l) lines.set(s.line, (l = [])); l.push(s); }
  const paths = [];
  for (const [, segs] of lines) {
    if (segs.length < 6) continue; const pts = []; for (const s of segs) { for (const p of (pts.length ? s.pts.slice(1) : s.pts)) pts.push(p); }
    let mx = 0, mz = 0; for (const p of pts) { mx += p[0]; mz += p[1]; } mx /= pts.length; mz /= pts.length;
    const mid = Math.hypot(mx - cam.x, mz - cam.z); if (mid > maxD + 800) continue;
    const flip = rnd() < 0.5; paths.push({ pts: flip ? pts.slice().reverse() : pts, s0: [0, 0.25], w: 1 + Math.max(0, (maxD - mid) / maxD) });
  }
  return paths;
}
// common map shell
function makeMap(o) {
  const M = {
    id: o.id, name: o.name, desc: o.desc, size: o.size || 12000, seg: o.seg || 300, texSize: 2048, far: 46000, env: o.env, water: !!o.water, waterKind: o.waterKind || null,
    weapon: 'tow2', reticle: o.reticle || 'a', fovZoom: o.fovZoom || 5.5, maxRange: 4500, mission: o.mission, brief: o.brief, arsenal: o.arsenal,
    life: o.life, horizon: o.horizon, groundCol: o.ground, weatherDefault: o.weatherDefault, theme: o.theme || 'arab', naval: !!o.naval, seaDepth: o.seaDepth,
    height: o.height, relief: o.relief, noRelief: o.noRelief, alt: o.alt, treeline: o.treeline, forest: o.forest ?? ({ alpine: 0.52, euro: 0.46, siberia: 0.5, modern: 0.4 }[o.theme] || 0),
    focus: o.focus || { x: (o.cam.x + o.cam.lx) / 2, z: (o.cam.z + o.cam.lz) / 2, r: clamp(Math.hypot(o.cam.x - o.cam.lx, o.cam.z - o.cam.lz) * 0.5 + 500, 900, 2200) },
    roads() { const L = this._L || { streets: [], country: [] }, flat = o.city.flat !== false; return [...(flat ? [] : L.streets), ...(L.country || []).map((c) => ({ pts: c, w: 8 })), ...(o.keep || []),
      ...(this._BR || []).map((b) => { const e = b.L / 2, r = e + b.ramp; return { pts: [[b.x - b.dx * r, b.z - b.dz * r], [b.x - b.dx * e, b.z - b.dz * e], [b.x + b.dx * e, b.z + b.dz * e], [b.x + b.dx * r, b.z + b.dz * r]], w: b.hw * 2, level: false }; })]; },
    // bridges: the ground under a road is brought up to the deck at both ends (a ramp of earth), and left alone under the spans
    bridges() { return this._BR || []; },
    roadFix(x, z) { const B = this._BR; if (!B || !B.length) return null;
      for (const b of B) { const rx = x - b.x, rz = z - b.z; if (rx * rx + rz * rz > b.r2) continue; const t = Math.abs(rx * b.dx + rz * b.dz), s = Math.abs(rz * b.dx - rx * b.dz), d = t - b.L / 2;
        if (d > b.ramp || s > b.hw + 3 + Math.max(0, d) * 0.35) continue;
        if (t < b.L / 2 - b.ov + 6 && s <= b.hw + 3) return { h: b.deckY, air: true };
        return { h: Math.max(o.height(x, z), b.deckY + b.top - 0.08 - Math.max(0, d - 26) * b.g), air: false }; } /* level for a few metres before the deck, then the ramp */
      return null; },
    apronH(x, z) { const B = this._BR; let top = -1e9; if (!B) return top; // the bank of earth that carries the road up to each end of a bridge: level at the deck, then a gentle ramp; it slopes away at the sides and into the water under the first span
      for (let i = 0; i < B.length; i++) { const b = B[i], rx = x - b.x, rz = z - b.z; if (rx * rx + rz * rz > b.r2) continue; const t = Math.abs(rx * b.dx + rz * b.dz), s = Math.abs(rz * b.dx - rx * b.dz), d = t - b.L / 2, e = b.L / 2 - b.ov - t;
        if (d > b.ramp) continue; const h = b.deckY + b.top - 0.08 - Math.max(0, d - 26) * b.g - Math.max(0, e) * 0.45 - Math.max(0, s - b.hw - 10) * 0.25; if (h > top) top = h; }
      return top; },
    onDeck(x, z) { const B = this._BR; if (!B) return false; for (let i = 0; i < B.length; i++) { const b = B[i], rx = x - b.x, rz = z - b.z; if (rx * rx + rz * rz > b.r2) continue; if (Math.abs(rx * b.dx + rz * b.dz) < b.L / 2 - 0.5 && Math.abs(rz * b.dx - rx * b.dz) < b.hw) return true; } return false; },
    rampAt(x, z) { const B = this._BR; let top = -1e9; if (!B) return top; // the last metres of road before a deck never lie lower than a gentle line down from it, whatever the ground does there
      for (let i = 0; i < B.length; i++) { const b = B[i], rx = x - b.x, rz = z - b.z; if (rx * rx + rz * rz > b.r2) continue; const d = Math.abs(rx * b.dx + rz * b.dz) - b.L / 2; if (d < 0 || d > 18 || Math.abs(rz * b.dx - rx * b.dz) > b.w / 2 + 0.9) continue; const h = b.deckY + b.top - d * 0.045; if (h > top) top = h; }
      return top; },
    deckAt(x, z) { const B = this._BR; if (!B) return null; // the height of the roadway for whoever stands on a bridge; nothing where the span has fallen
      for (let i = 0; i < B.length; i++) { const b = B[i], rx = x - b.x, rz = z - b.z; if (rx * rx + rz * rz > b.r2) continue; const t = rx * b.dx + rz * b.dz; if (Math.abs(t) > b.L / 2 || Math.abs(rz * b.dx - rx * b.dz) > b.hw) continue;
        const sp = b.spans[Math.min(b.n - 1, Math.floor((t + b.L / 2) / b.sl))]; if (sp && sp.p && sp.p.st >= 2) continue; return b.deckY + (b.top ?? 0.05); } // a fallen span: unless another bridge has been laid across the gap, there is nothing to stand on
      return null; },
    paint(g, TW, toPx, mpp) {
      seed(o.seed); o.city.avoid = [o.cam.x, o.cam.z, 80]; o.city.hf = o.height; o.city.wet = !!o.water; if (o.city.river && o.city.river.reset) o.city.river.reset(); this._L = layoutCity(o.city); this._BR = planBridges(this._L, o, this.size);
      noisePaint(g, TW, 512, this.size, o.ground);
      const sc = document.createElement('canvas'); sc.width = sc.height = 256; const sg = sc.getContext('2d', { willReadFrequently: true }), snap = () => { sg.drawImage(g.canvas, 0, 0, 256, 256); return sg.getImageData(0, 0, 256, 256).data.slice(); }, bare = snap(); /* the ground before anything is laid on it */
      if (o.prePaint) o.prePaint(g, toPx, mpp, this._L);
      paintCity(g, toPx, mpp, this._L, o.city);
      if (o.postPaint) o.postPaint(g, toPx, mpp, this._L);
      seed(o.seed + 7); this._F = layoutFarms(o, this.size); paintFarms(g, toPx, mpp, this._F);
      if (o.rich) { seed(o.seed + 13); this._P = planScenery(o, this.size, this._L); paintScenery(g, toPx, mpp, this._P, o); }
      { const now = snap(), fx = this._fx = new Uint8Array(256 * 256); for (let i = 0; i < fx.length; i++) fx[i] = Math.abs(now[i * 4] - bare[i * 4]) + Math.abs(now[i * 4 + 1] - bare[i * 4 + 1]) + Math.abs(now[i * 4 + 2] - bare[i * 4 + 2]) > 14 ? 1 : 0; } /* wherever the map painted a road, a town or a field, no wood grows */
    },
    build(G) {
      seed(o.seed + 1); const L = this._L, cam = o.cam, plazas = [], depots = [], streets = L.streets.slice();
      const bareNear = (x, z) => { for (const b of L.blocks) if (x > b.x0 - 10 && x < b.x1 + 10 && z > b.z0 - 10 && z < b.z1 + 10) return true; return false; };
      const ctx = { pal: o.pal || PAL_MED, plazas, cam, trees: o.trees, maxF: o.maxF, theme: o.theme || 'arab' };
      for (const b of L.blocks) { ctx.near = Math.hypot(b.cx - cam.x, b.cz - cam.z) < 2600; fillBlock(b, ctx); }
      setPalette(null);
      buildFarms(this._F || [], o.theme, cam);
      const extra = o.extra ? o.extra(G, { L, plazas, depots, streets, cam, ctx }) || {} : {};
      for (const c of L.country || []) { let run = []; const push = () => { if (run.length > 3) streets.push({ pts: run, w: 8, main: false, walk: false, dirt: o.theme === 'africa' || !!(o.country && o.country.mud) }); run = []; };
        for (const [x, z] of c) { if (Math.abs(x) < this.size / 2 - 50 && Math.abs(z) < this.size / 2 - 50 && !(o.water && o.height(x, z) < 1 && !this.onDeck(x, z))) run.push([x, z]); else push(); } push(); }
      buildBridges(this._BR || [], o);
      { let nj = 0; for (const e of (this._L && this._L.ends) || []) { if (nj >= 8) break; // where a road ends at the shore there is a landing stage: the road leads somewhere
          let t = 0; while (t < 46 && o.height(e.x + e.dx * t, e.z + e.dz * t) > 0.35) t += 2; if (t >= 46 || o.height(e.x + e.dx * (t + 9), e.z + e.dz * (t + 9)) > -0.3) continue;
          const jx = e.x + e.dx * (t + 4.6), jz = e.z + e.dz * (t + 4.6); let near = false; for (const q of WLIST().PROPS) if (q.t.name === 'jetty' && Math.hypot(q.x - jx, q.z - jz) < 60) { near = true; break; } if (near) continue;
          const jp = addProp('jetty', jx, 0.12, jz, Math.atan2(e.dx, e.dz), 1, { sx: 1.1 }); jp.box.y1 += 0.12 - jp.y; jp.y = 0.12; nj++; } }
      if (!o.rich) for (const c of L.country || []) { // villages strung along the country roads, houses facing the road on both sides
        for (let k = 0; k < 2; k++) { const i0 = Math.floor(c.length * (0.45 + k * 0.35)); for (let j = -9; j <= 9; j++) { const i = clamp(i0 + j, 1, c.length - 2), [x, z] = c[i], [px, pz] = c[i - 1], [nx, nz] = c[i + 1], dx = nx - px, dz = nz - pz, dl = Math.hypot(dx, dz) || 1, s = j % 2 ? 1 : -1, off = rr(12, 26);
          const hx = x - dz / dl * off * s, hz = z + dx / dl * off * s; if (o.water && o.height(hx, hz) < 1.5) continue; if (steepAt(hx, hz, 10) > 0.22) continue; if (Math.abs(hx) > this.size / 2 - 60 || Math.abs(hz) > this.size / 2 - 60) continue; if (rnd() < 0.25) continue;
          if (o.theme === 'africa') addProp(rnd() < 0.8 ? 'hut' : 'shack', hx, H(hx, hz), hz, rr(0, 6)); else if (o.theme === 'siberia') addProp('izba', hx, H(hx, hz), hz, Math.atan2(dx, dz), rr(0.9, 1.2)); else if (o.theme === 'euro' || o.theme === 'alpine') gableHouse(hx, hz, rr(8, 12), rr(7, 10), ri(1, 2), pick(ctx.pal), o.theme, false, cam); else addBuilding(hx, hz, rr(7, 13), rr(7, 11), ri(1, 2) * 3.2, pick(o.mud ? PAL_MUD : ctx.pal), o.country && o.country.mud ? 'mud' : 'city', { style: ri(0, 3) });
          if (rnd() < 0.4) plantTree(hx + rr(-8, 8), hz + rr(-8, 8), rr(6, 10), pick(ctx.trees || ['broad', 'olive', 'poplar']), cam.x, cam.z); } } }
      { // fallen rock: boulders lie on steep ground and gather at the foot of it
        const th = o.theme || 'arab', nR = Math.round((o.rocks ?? (th === 'arab' ? 900 : th === 'alpine' ? 800 : th === 'africa' ? 300 : th === 'siberia' ? 250 : 120)) * Q.veg), fc = this.focus, col = o.rockCol || (th === 'arab' ? 0xb07a58 : th === 'africa' ? 0x9a7a5a : 0x8e8a84), half = this.size / 2 - 80;
        for (let i = 0, n = 0; i < nR * 12 && n < nR; i++) { const a = rr(0, 6.283), d = Math.sqrt(rnd()) * fc.r * 1.6, x = fc.x + Math.cos(a) * d, z = fc.z + Math.sin(a) * d; if (Math.abs(x) > half || Math.abs(z) > half) continue; const y = H(x, z); if (o.water && y < 1.5) continue;
          const sl = steepAt(x, z, 14), up = Math.max(H(x + 45, z), H(x - 45, z), H(x, z + 45), H(x, z - 45)) - y; if (!(sl > 0.3 || (up > 16 && sl > 0.05))) continue; if (bareNear && bareNear(x, z)) continue;
          const s = Math.pow(rnd(), 2.2) * 2.6 + 0.35; addProp('boulder', x, y - 0.5 * s, z, rr(0, 6.283), s, { sx: s * rr(0.7, 1.3), sy: s * rr(0.6, 1.2), sz: s * rr(0.7, 1.3), tint: col }); n++; } }
      for (let i = 0; i < (o.depots || []).length; i++) { const [x, z, r] = o.depots[i]; buildDepot(x, z, i, depots, r); }
      countryside(ctx, Object.assign({ size: this.size, cx: o.city.cx, cz: o.city.cz, R: o.city.R }, o.country || {}, o.rich ? { villages: 6, vmin: this._P.R1 + 150 } : {}));
      if (o.rich) { seed(o.seed + 17); scenery(ctx, Object.assign({ size: this.size, cx: o.city.cx, cz: o.city.cz, R: o.city.R, theme: o.theme, water: o.water, roads: streets, cam, plan: this._P, seed0: o.seed, lone: o.lone }, o.country || {}, o.hedge || {})); }
      hedgerows(ctx, Object.assign({ size: this.size, cx: o.city.cx, cz: o.city.cz, R: o.city.R, theme: o.theme, water: o.water, roads: streets, cam }, o.country || {}, o.hedge || {}, W.organic ? { rich: true } : {})); // in battaglia anche le mappe fisse hanno la rete fitta di siepi, filari e boschetti
      const camY = o.camY !== undefined ? o.camY : o.camOnGround ? H(cam.x, cam.z) + cam.h : towerAt(G.group, cam.x, cam.z, cam.h);
      G.depots = depots;
      const paths = extra.paths || avenuePaths(L, cam);
      const C0 = o.city;
      const bare = new Set(), key = (x, z) => Math.floor(x / 8) + ',' + Math.floor(z / 8);
      for (const b of L.blocks) if (b.t !== 'park') for (let x = b.x0 - 8; x <= b.x1 + 8; x += 8) for (let z = b.z0 - 8; z <= b.z1 + 8; z += 8) bare.add(key(x, z));
      for (const s of streets) for (let k = 0; k < s.pts.length - 1; k++) { const [ax, az] = s.pts[k], [bx, bz] = s.pts[k + 1], n = Math.ceil(Math.hypot(bx - ax, bz - az) / 4); for (let j = 0; j <= n; j++) { const x = ax + (bx - ax) * j / n, z = az + (bz - az) * j / n, r = s.w / 2 + 1; for (const [dx, dz] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) bare.add(key(x + dx, z + dz)); } }
      const nat = (x, z) => { if (bare.has(key(x, z))) return [null, 0]; const c = o.ground(x, z); if (o.grassAt) return o.grassAt(x, z, c); const green = (c[1] - c[0] * 0.8) / 60; if (o.grassKind) return [o.grassKind, 0.5]; return green > 0.15 ? ['grass', clamp(green, 0.2, 0.9)] : ['dry', 0.25]; };
      return { craters: extra.craters || null, ruins: extra.ruins || null, nature: { at: nat, fields: (this._F || []).flatMap((f) => f.fields) }, cam: { x: cam.x, y: camY, z: cam.z, look: new V3(cam.lx, 0, cam.lz), pitch0: cam.pitch0 ?? -0.22, yawLim: 1.6, pitchLim: [-0.9, 0.35] }, fires: extra.fires || [], paths, streets: streets.concat(extra.streets || []), plazas, depots, hq: extra.hq || null, targets: extra.targets || null, parked: extra.parked || null, halls: extra.halls || null, portals: extra.portals || null };
    },
  };
  return M;
}

/* ======================= 1. PORTO ======================= */
const coast = (z) => 1150 + 260 * Math.sin(z / 1300) + 120 * Math.sin(z / 430 + 1);
const isPier = (x, z) => { const c = coast(z) - x, zz = (((z + 2200) % 260) + 260) % 260; return c > -165 && c < 0 && (zz < 18 || zz > 242) && Math.abs(z) < 2300; };
const PORTO = makeMap({
  id: 'porto', name: 'Porto', seed: 21, water: true, farms: 8,
  desc: 'Città portuale: gru, container, navi alla fonda e un deposito di armi nei magazzini del molo.',
  brief: 'Torre del porto. Distruggi il deposito di armi sul molo e ferma i veicoli armati lungo il lungomare. Attento ai cecchini sui tetti.',
  env: E({ top: 0x4a88d0, hor: 0xd6e0e6, fog: 0xc6d2da, fogD: 0.00017, sunDir: [-0.35, 0.55, -0.55], hemiSky: 0xc0d8ee, hemiGround: 0xa89a80 }),
  mission: { total: 12, need: 6, ammo: 14, maxActive: 4, maxEsc: 5, interval: [5, 9], types: ['pickup', 'pickup', 'jeep', 'truck', 'apc', 'tank'], objs: { veh: 6, depot: 1, enemy: 6 } },
  arsenal: { tow: 16, towtb: 3, mg: 400, sniper: 30, agl: 80, cruise: 3, mortar: 14 },
  life: { people: 2600, cars: 1300, enemies: 10 },
  city: { cx: 0, cz: 0, R: 2400, blk: 86, st: 16, ave: 4, yard: '#b8b0a2',
    district: (x, z, d) => { const c = coast(z) - x; if (c < 150) return null; if (c < 420 && Math.abs(z) < 1800) return h2(x, z) < 0.25 ? 'industrial' : null; const n = fbm(x / 700, z / 700, 2); if (n > 0.68) return 'park'; if (h2(x + 7, z - 3) < 0.04) return 'market'; if (h2(x - 1, z + 9) < 0.025) return 'sport'; if (h2(x + 2, z + 2) < 0.03) return 'square'; return d < 800 ? 'mid' : d < 1600 ? 'low' : (rnd() < 0.5 ? 'villa' : 'low'); } },
  height(x, z) { const c = coast(z) - x; if (isPier(x, z)) return 2.2; if (c < -90) return -14; if (c < 0) return lerp(-14, 0.2, (c + 90) / 90); if (c < 140) return 2.2; return 2.2 + 4 * fbm(x / 600, z / 600, 2) * sstep(140, 600, c) + 160 * sstep(2600, 5200, c) * fbm(x / 1400 + 3, z / 1400, 3); },
  ground(x, z) { const c = coast(z) - x; if (isPier(x, z)) return [150, 146, 138]; if (c < 0) return [92, 110, 112]; if (c < 140) return [158, 152, 142]; const n = fbm(x / 900, z / 900, 3); return mixc(mixc([176, 158, 120], [128, 132, 92], n), [190, 176, 140], sstep(2600, 4000, c) * 0.5); },
  postPaint(g, toPx, mpp) { for (let z = -2200; z < 2200; z += 260) { const x = coast(z); const [ax, az] = toPx(x - 30, z - 18), [bx, bz] = toPx(x + 150, z + 18); g.fillStyle = '#9a968c'; g.fillRect(ax, az, bx - ax, bz - az); } },
  cam: { x: coast(2300) - 60, z: 2300, h: 140, lx: coast(0) - 700, lz: -200, pitch0: -0.2 },
  depots: [[coast(-600) - 90, -600, 60]],
  extra(G, X) {
    for (let z = -2200; z < 2200; z += 260) { // piers with cranes, containers and ships
      const x = coast(z); for (let k = 0; k < 2; k++) addProp('crane', x + 40 + k * 60, 2.2, z + rr(-8, 8), Math.PI / 2, rr(0.9, 1.1));
      for (let k = 0; k < 18; k++) { const cx = x - 60 - (k % 6) * 3, cz = z - 40 + Math.floor(k / 6) * 7.5; for (let y = 0; y < ri(1, 3); y++) addProp('container', cx, 2.2 + y * 2.6, cz, Math.PI / 2); }
      if (rnd() < 0.7) addProp('ship', x + 92, -2.5, z + 33, Math.PI / 2, rr(0.8, 1.0));
      X.plazas.push({ x: x - 20, z, r: 30, kind: 'park' });
    }
    const road = []; for (let z = -2600; z <= 2600; z += 40) road.push([coast(z) - 150, z]);
    for (let i = 0; i < road.length; i += 2) addProp('streetlight', road[i][0] - 9, H(road[i][0] - 9, road[i][1]), road[i][1], Math.PI / 2);
    for (let i = 0; i < road.length; i += 3) addProp('palm', road[i][0] + 10, 2.2, road[i][1], rr(0, 6), rr(1, 1.3), { sy: rr(8, 12) });
    return { streets: [{ pts: road, w: 20, main: true }], paths: [{ pts: road.slice().reverse(), s0: [0, 0.2], w: 3 }, { pts: road, s0: [0, 0.2], w: 1 }, ...avenuePaths(X.L, X.cam).slice(0, 4)] };
  },
  country: { villages: 12, trees: 1600, water: true, skip: (x, z) => coast(z) - x < 300 },
});

/* ======================= 2. METROPOLI ======================= */
const METROPOLI = makeMap({
  id: 'metropoli', name: 'Metropoli', seed: 33, theme: 'modern', farms: 4,
  desc: 'Grattacieli, viali a quattro corsie, lo stadio pieno di tifosi e il comando nemico in una torre.',
  brief: 'Dal tetto di un grattacielo: elimina i fucilieri sui tetti, abbatti la torre del comando nemico e ferma i blindati sui viali.',
  env: E({ top: 0x5a86b8, hor: 0xd0d6d8, fog: 0xbcc2c4, fogD: 0.00022, hazeCol: 0x9a968c, sunDir: [-0.55, 0.5, -0.3], hemiGround: 0x9a948a }),
  mission: { total: 12, need: 5, ammo: 14, maxActive: 4, maxEsc: 6, interval: [5, 9], types: ['jeep', 'pickup', 'apc', 'apc', 'tank', 'truck'], objs: { veh: 5, enemy: 10, hq: 1 } },
  arsenal: { tow: 14, javelin: 5, mg: 500, sniper: 35, agl: 80, mortar: 14, cruise: 4 },
  life: { people: 3000, cars: 1600, enemies: 14, enemyFar: 1500 },
  pal: PAL_MOD, maxF: 34,
  city: { cx: 0, cz: 0, R: 2700, blk: 110, st: 24, ave: 3, sidewalk: '#b0aca4',
    district: (x, z, d, gx, gz) => { if (Math.abs(gx) <= 1 && gz >= -8 && gz <= -6) return 'sport'; const n = fbm(x / 800 + 9, z / 800, 2); if (n > 0.7) return 'park'; if (h2(gx, gz) < 0.05) return 'square'; if (h2(gx + 3, gz) < 0.04) return 'market'; return d < 900 ? 'tower' : d < 1700 ? (rnd() < 0.35 ? 'tower' : 'mid') : rnd() < 0.3 ? 'villa' : 'mid'; } },
  height(x, z) { return 3 + 6 * fbm(x / 1500, z / 1500, 3) + 120 * sstep(3400, 5600, Math.hypot(x, z)) * fbm(x / 1600, z / 1600 + 4, 3); },
  ground(x, z) { const n = fbm(x / 900, z / 900, 3); return mixc([150, 148, 136], [118, 128, 92], n * sstep(2600, 3400, Math.hypot(x, z))); },
  cam: { x: 120, z: 1900, h: 190, lx: 0, lz: 0, pitch0: -0.2 },
  depots: [[-900, -1300, 60]],
  extra(G, X) {
    // enemy HQ: a tall tower in view
    const hb = addBuilding(380, 420, 34, 34, 28 * 3.2, '#8a9098', 'city', { style: 2, parapet: true }); addProp('antenna', 380, hb.y + hb.h, 420, 0, 2.5, { parent: hb }); addProp('dish', 386, hb.y + hb.h, 414, 0, 2, { parent: hb });
    return { hq: hb };
  },
  country: { villages: 18, trees: 1400 },
});

/* ======================= 3. MONTAGNA ======================= */
const vx = (z) => 220 * Math.sin(z / 1700) + 80 * Math.sin(z / 600);
const ROADM = (() => { const p = []; for (let z = 3200; z >= -4200; z -= 40) p.push([vx(z) + 60 + 40 * Math.sin(z / 300), z]); return p; })();
const MONTAGNA = makeMap({
  id: 'montagna', alt: [800, 1040, 1000, 1260], treeline: [960, 1080], keep: [{ pts: ROADM, w: 10 }], name: 'Montagna', seed: 45, theme: 'alpine', farms: 6,
  desc: 'Paese di montagna tra cime innevate e boschi di abeti. Il convoglio scende la strada della valle.',
  brief: 'Dal pendio sopra il paese: ferma il convoglio sulla strada della valle e fai saltare il deposito nascosto nel bosco.',
  env: E({ top: 0x3a76c8, hor: 0xc8d8e8, fog: 0xc4d0dc, fogD: 0.00011, sunDir: [-0.4, 0.5, 0.5], hemiSky: 0xc0d4ee, hemiGround: 0x8a9080, sunInt: 3.2, hazeCol: 0x9a9890 }),
  weatherDefault: 'neve',
  mission: { convoy: true, total: 12, need: 7, ammo: 12, maxEsc: 5, convoySize: 4, convoyGap: 34, interval: [40, 55], types: ['jeep', 'truck', 'apc', 'truck', 'tank'], objs: { veh: 7, depot: 1 } },
  arsenal: { tow: 16, towtb: 2, javelin: 4, mortar: 12, mg: 300, sniper: 25 },
  life: { people: 1200, cars: 450, enemies: 6, enemyFar: 1200 },
  pal: PAL_EU, trees: ['poplar', 'broad', 'dead'],
  city: { cx: 0, cz: -300, R: 520, blk: 64, st: 10, ave: 4, yard: '#76845a', sidewalk: '#a09a90',
    district: (x, z, d) => { if (Math.abs(x - vx(z)) > 420) return null; if (h2(x, z) < 0.06) return 'square'; if (h2(x + 1, z) < 0.04) return 'market'; return d < 350 ? 'low' : 'villa'; } },
  height(x, z) { const v = Math.abs(x - vx(z)); return 400 + 20 * fbm(x / 400, z / 400, 2) + 900 * sstep(450, 2600, v) * (0.55 + 0.6 * fbm(x / 1800, z / 1800, 4)) + 260 * sstep(1200, 3000, v) * Math.abs(fbm(x / 600 + 3, z / 600, 3) - 0.5); },
  ground(x, z) { const h = 400 + 900 * sstep(450, 2600, Math.abs(x - vx(z))) * 0.8, n = fbm(x / 500, z / 500, 3), f = h2(Math.floor(x / 90), Math.floor(z / 70)); const base = mixc(mixc([96, 108, 70], [70, 84, 58], n), f < 0.3 ? [138, 128, 82] : f < 0.55 ? [110, 122, 70] : [84, 100, 60], 0.55 * sstep(700, 300, Math.abs(x - vx(z)))); return mixc(mixc(base, [128, 120, 110], sstep(800, 1050, h)), [236, 240, 246], sstep(950, 1200, h + n * 200)); },
  postPaint(g, toPx, mpp) { strokePath(g, toPx, ROADM, 9 / mpp, '#4f4d4a'); },
  cam: { x: vx(700) - 1050, z: 700, h: 10, lx: vx(-500), lz: -500, pitch0: -0.2 },
  camOnGround: true, fovZoom: 6,
  depots: [[vx(-1700) - 260, -1700, 50]],
  extra(G, X) {
    addProp('minaret', vx(-300) + 20, H(vx(-300) + 20, -300), -300, 0, 1.2);
    for (let i = 0; i < 1400 * Q.veg; i++) { const z = rr(-3500, 2500), x = vx(z) + rr(-650, 650); if (Math.abs(x - vx(z)) < 90 || Math.hypot(x, z + 300) < 700) continue; if (rnd() < 0.6) addProp('fir', x, H(x, z), z, rr(0, 6), rr(0.8, 1.4)); else plantTree(x, z, rr(7, 12), pick(['poplar', 'broad']), X.cam.x, X.cam.z); }
    for (let i = 0; i < ROADM.length; i += 3) { const [x, z] = ROADM[i]; addProp('power_pole', x + 12, H(x + 12, z), z, 0); }
    return { streets: [{ pts: ROADM, w: 10, main: true }], paths: [{ pts: ROADM, s0: [0, 0.05], w: 1 }] };
  },
  country: { villages: 10, trees: 4200, fir: true, treeOk: (x, z) => { const h = H(x, z); return h < 1050 && Math.abs(x - vx(z)) > 80; } },
});

/* ======================= 4. OASI ======================= */
const OASI = makeMap({
  id: 'oasi', name: 'Oasi', seed: 57, farms: 4, crops: [null], grassKind: 'dry',
  desc: 'Città di fango tra le dune, palmeti e un forte. Le tempeste di sabbia arrivano all’improvviso.',
  brief: 'Dalla mesa sopra l’oasi: elimina i miliziani nel forte e sulle terrazze, distruggi il deposito di munizioni e ferma il convoglio nel deserto.',
  env: E({ top: 0x5a8ac8, hor: 0xe2d6be, fog: 0xd8c8a8, fogD: 0.00019, hazeCol: 0xb09a78, sunColor: 0xfff0d0, hemiGround: 0xc8a070, sunDir: [-0.6, 0.55, -0.3], sunInt: 3.6 }),
  weatherDefault: 'sabbia',
  mission: { total: 12, need: 6, ammo: 12, maxActive: 3, maxEsc: 5, interval: [6, 10], types: ['pickup', 'pickup', 'jeep', 'jeep', 'truck', 'apc'], objs: { veh: 6, depot: 1, enemy: 8 } },
  arsenal: { tow: 14, towtb: 4, mg: 400, sniper: 30, agl: 80, mortar: 14, cruise: 3 },
  life: { people: 1600, cars: 500, enemies: 12 },
  pal: PAL_MUD,
  city: { cx: 0, cz: -200, R: 1100, blk: 58, st: 9, ave: 5, yard: '#c0a070', sidewalk: '#b89c70',
    district: (x, z, d) => { if (h2(x, z) < 0.05) return 'market'; if (h2(x + 5, z) < 0.04) return 'square'; if (d < 160) return 'market'; return fbm(x / 300, z / 300, 2) > 0.62 ? 'park' : 'mud'; } },
  trees: ['acacia', 'olive', 'dead'],
  height(x, z) { const d = Math.hypot(x, z + 200), dc = Math.hypot(x - 300, z - 1050); const dunes = 22 * fbm(x / 900, z / 900, 3) + 10 * Math.abs(Math.sin(x / 160 + fbm(x / 400, z / 400) * 6)) * fbm(x / 300 + 2, z / 300, 2); return dunes * sstep(1100, 1800, d) + 2 * fbm(x / 80, z / 80, 2) + 85 * sstep(330, 230, dc) + 30 * sstep(420, 330, dc); },
  ground(x, z) { const d = Math.hypot(x, z + 200), n = fbm(x / 600, z / 600, 3); return mixc(mixc([214, 186, 140], [196, 164, 118], n), [150, 140, 96], sstep(1200, 700, d) * 0.5); },
  cam: { x: 300, z: 1050, h: 30, lx: 0, lz: -300, pitch0: -0.13 },
  depots: [[-700, -900, 55]],
  extra(G, X) {
    // the fort: four walls, corner towers, a keep
    const fx = 500, fz = -700, y = H(fx, fz);
    for (const [x, z, w, d] of [[0, -60, 120, 6], [0, 60, 120, 6], [-60, 0, 6, 120], [60, 0, 6, 120]]) addBuilding(fx + x, fz + z, w, d, 9.6, '#b89868', 'mud', { style: 1, parapet: true });
    for (const [x, z] of [[-60, -60], [60, -60], [-60, 60], [60, 60]]) addBuilding(fx + x, fz + z, 12, 12, 16, '#b08f60', 'mud', { style: 1, parapet: true });
    const keep = addBuilding(fx, fz, 28, 24, 12.8, '#c0a070', 'mud', { style: 2, parapet: true }); keep.milZone = true; addProp('minaret', fx - 30, y, fz + 20, 0, 0.9);
    const road = catmull([[-4000, 2600], [-2000, 1600], [-900, 700], [-300, 200], [0, -200], [700, -800], [2400, -2000], [4200, -3400]], 30);
    for (let i = 0; i < 1100; i++) { const a = rr(0, 6.283), r = rr(0, 1000), x = Math.cos(a) * r, z = -200 + Math.sin(a) * r; if (Math.hypot(x - 300, z - 1050) > 420) addProp('palm', x, H(x, z) - 0.2, z, rr(0, 6), rr(1, 1.4), { sy: rr(7, 14) }); }
    return { hq: keep, streets: [{ pts: road, w: 10, main: true }], paths: [{ pts: road, s0: [0.05, 0.3], w: 2 }, { pts: road.slice().reverse(), s0: [0.05, 0.3], w: 1 }] };
  },
  country: { villages: 8, trees: 900, mud: true },
});

/* ======================= 5. BASE AEREA ======================= */
const BASE = makeMap({
  id: 'base', name: 'Base aerea', seed: 69, theme: 'africa', farms: 8, crops: ['maize', null], grassKind: 'dry', trees: ['acacia'],
  desc: 'Savana africana: pista di 3 km, hangar, caccia, bunker di munizioni e un villaggio di capanne.',
  brief: 'Dalla collina: distruggi i caccia parcheggiati, i bunker di munizioni e i blindati che pattugliano la pista.',
  env: E({ top: 0x5482c0, hor: 0xd8dcd8, fog: 0xc8ccc4, fogD: 0.00016, hemiGround: 0xa09070, sunDir: [-0.4, 0.6, -0.45] }),
  mission: { total: 10, need: 4, ammo: 16, maxActive: 3, maxEsc: 6, interval: [6, 10], types: ['jeep', 'truck', 'apc', 'tank'], objs: { veh: 4, depot: 1, planes: 6 } },
  arsenal: { tow: 20, javelin: 6, mortar: 14, mg: 300, sniper: 20, cruise: 3, cluster: 2 },
  life: { people: 700, cars: 300, enemies: 8, enemyFar: 1800 },
  pal: PAL_MED,
  city: { cx: -2200, cz: -600, R: 650, blk: 70, st: 12, ave: 4, district: (x, z, d) => (h2(x, z) < 0.06 ? 'square' : h2(x + 2, z) < 0.05 ? 'market' : d < 300 ? 'low' : 'villa') },
  height(x, z) { const dc = Math.hypot(x - 750, z - 850); return 4 * fbm(x / 1200, z / 1200, 3) + 190 * sstep(560, 130, dc) + 50 * sstep(3600, 5600, Math.hypot(x, z)) * fbm(x / 1500, z / 1500, 3) * (Math.abs(z) < 300 && Math.abs(x) < 2000 ? 0 : 1); },
  ground(x, z) { const n = fbm(x / 700, z / 700, 3); return mixc([176, 150, 96], [146, 136, 84], n); },
  prePaint(g, toPx, mpp) {
    const R = (x0, z0, x1, z1, c) => { const [a, b] = toPx(x0, z0), [cc, d] = toPx(x1, z1); g.fillStyle = c; g.fillRect(a, b, cc - a, d - b); };
    R(-1600, -30, 1600, 30, '#5a5852'); R(-1600, -110, 1600, -80, '#64625c'); for (let x = -1500; x < 1500; x += 300) R(x, -80, x + 20, -30, '#64625c');
    R(-1000, -300, 800, -130, '#7a776e'); g.fillStyle = '#e8e4d8'; for (let x = -1550; x < 1550; x += 60) R(x, -1.5, x + 30, 1.5, '#e8e4d8');
  },
  cam: { x: 750, z: 850, h: 32, lx: -250, lz: -220, pitch0: -0.13 }, fovZoom: 6,
  depots: [[900, -600, 70]],
  extra(G, X) {
    const planes = [];
    for (let i = 0; i < 8; i++) { const x = -900 + i * 220, z = -215; addProp('hangar', x, H(x, z - 40), z - 40, 0, 1); const p = addProp('plane', x + rr(-30, 30), H(x, z), z + rr(-10, 20), Math.PI + rr(-0.3, 0.3), 1, { tag: 'plane' }); planes.push(p); }
    for (let i = 0; i < 6; i++) { const x = 1100 + i * 30, z = -260; addProp('fuel_tank', x, H(x, z), z, 0, 0.8); }
    for (let i = 0; i < 4; i++) { const x = 900 + i * 34, z = -150; addProp('heli_mil', x, H(x, z), z, Math.PI, 1); } // helicopter line
    const tw = addBuilding(-1200, -220, 14, 14, 22, '#d8d4c8', 'city', { style: 2, parapet: true }); addProp('radar', -1170, H(-1170, -260), -260, 0); addProp('radar', 1300, H(1300, -360), -360, 0, 1.4);
    for (let i = 0; i < 12; i++) addBuilding(-600 + i * 60, -420, 40, 16, 6.4, '#c8c0a8', 'city', { style: 0 }).milZone = true; tw.milZone = true;
    for (let k = 0; k < 120; k++) { const x = rr(-1700, 1700), z = k % 2 ? -480 : 120; addProp('fence', x, H(x, z), z, 0, 1); }
    const road = [[-1700, 90], [1700, 90]], taxi = [[-1600, -95], [1600, -95]];
    X.plazas.push({ x: -300, z: -380, r: 60, kind: 'square' });
    return { targets: planes, streets: [{ pts: road, w: 12, main: true }, { pts: taxi, w: 24, main: true, walk: false }], paths: [{ pts: taxi, s0: [0, 0.3], w: 2 }, { pts: road, s0: [0, 0.3], w: 1 }, { pts: road.slice().reverse(), s0: [0, 0.3], w: 1 }] };
  },
  country: { villages: 12, trees: 1200 },
});

/* ======================= 6. INDUSTRIA ======================= */
const INDUSTRIA = makeMap({
  id: 'industria', name: 'Siberia industriale', seed: 81, theme: 'siberia', weatherDefault: 'neve', farms: 6, crops: [null, 'wheat'],
  desc: 'Città siberiana: raffineria, ciminiere, palazzoni sovietici, case di legno e betulle sotto la neve.',
  brief: 'Dal serbatoio dell’acqua: incendia la raffineria, fai saltare il deposito di armi nel piazzale davanti a te e ferma i blindati.',
  env: E({ top: 0x6a88b0, hor: 0xd8dce0, fog: 0xc8ccd0, fogD: 0.00022, hazeCol: 0x8a8678, sunDir: [-0.45, 0.32, -0.4], sunInt: 2.6, sunColor: 0xffe8d0, hemiSky: 0xc8d4e4, hemiGround: 0xa0a4a8 }),
  mission: { total: 12, need: 5, ammo: 14, maxActive: 4, maxEsc: 6, interval: [5, 9], types: ['jeep', 'pickup', 'truck', 'apc', 'tank'], objs: { veh: 5, depot: 1, tanks: 8 } },
  arsenal: { tow: 20, towtb: 3, mg: 300, agl: 80, mortar: 14, cruise: 3, sniper: 25 },
  life: { people: 1800, cars: 900, enemies: 8 },
  pal: PAL_MOD,
  city: { cx: -400, cz: -300, R: 1900, blk: 92, st: 14, ave: 3,
    district: (x, z, d) => { if (x > 100 && z < 300 && z > -1500) return 'industrial'; if (h2(x, z) < 0.04) return 'square'; if (h2(x + 1, z + 1) < 0.03) return 'sport'; if (h2(x + 3, z) < 0.04) return 'market'; return d < 900 ? 'mid' : 'low'; } },
  height(x, z) { return 3 + 5 * fbm(x / 1100, z / 1100, 3) + 90 * sstep(3500, 5600, Math.hypot(x, z)) * fbm(x / 1400, z / 1400, 3); },
  ground(x, z) { const n = fbm(x / 800, z / 800, 3); return mixc([150, 144, 128], [120, 122, 96], n); },
  cam: { x: -200, z: 1500, h: 110, lx: 700, lz: -700, pitch0: -0.18 },
  depots: [[455, 377, 45]], // in the open ahead of the water tower (the old spot was hidden behind a factory)
  extra(G, X) {
    const tanks = [];
    for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) { const x = 500 + i * 70, z = -900 + j * 70; tanks.push(addProp('fuel_tank', x, H(x, z), z, 0, rr(1, 1.4), { tag: 'tank' })); }
    for (let i = 0; i < 6; i++) addProp('chimney', 300 + i * 90, H(300, -1200), -1200, 0, rr(0.8, 1.3));
    for (let i = 0; i < 14; i++) addProp('pipe', 420 + i * 22, H(420, -640), -640, Math.PI / 2, 1);
    for (let i = 0; i < 40; i++) { const x = -1600 + i * 16; addProp('container', x, H(x, 600), 600, Math.PI / 2); }
    return { targets: tanks };
  },
  country: { villages: 14, trees: 1600 },
});

/* ======================= 7. PERIFERIA ======================= */
const rv = (z) => 900 + 300 * Math.sin(z / 1500 + 0.3);
const HWY = (() => { const p = []; for (let z = 3500; z >= -4500; z -= 50) p.push([rv(z) - 420 + 60 * Math.sin(z / 800), z]); return p; })();
const PERIFERIA = makeMap({
  id: 'periferia', keep: [{ pts: HWY, w: 22 }], name: 'Periferia', seed: 93, water: true, theme: 'euro', farms: 14,
  desc: 'Villette con giardino, l’autostrada lungo il fiume, campi coltivati e fattorie fino all’orizzonte.',
  brief: 'Dal serbatoio idrico: ferma la colonna corazzata sull’autostrada e distruggi il deposito di armi nei campi a destra, prima del fiume.',
  env: E({ top: 0x4a86cc, hor: 0xd4dde2, fog: 0xc4ccd0, fogD: 0.00015, hemiGround: 0x8a9468, sunDir: [-0.5, 0.55, -0.4] }),
  mission: { convoy: true, total: 12, need: 7, ammo: 12, maxEsc: 5, convoySize: 4, convoyGap: 36, interval: [40, 52], types: ['jeep', 'truck', 'apc', 'tank', 'truck'], objs: { veh: 7, depot: 1 } },
  arsenal: { tow: 16, javelin: 4, mortar: 12, mg: 300, sniper: 20, cluster: 1 },
  life: { people: 1600, cars: 1100, enemies: 6 },
  pal: PAL_EU, trees: ['broad', 'poplar', 'olive'],
  city: { cx: -300, cz: 0, R: 1600, blk: 80, st: 12, ave: 4, yard: '#8e9670', sidewalk: '#a8a49a',
    district: (x, z, d) => { if (x > rv(z) - 520) return null; if (h2(x, z) < 0.04) return 'square'; if (h2(x + 1, z) < 0.03) return 'sport'; if (h2(x + 9, z) < 0.03) return 'market'; return d < 500 ? 'low' : 'villa'; } },
  height(x, z) { const b = Math.abs(x - rv(z)) - 120; if (b < -20) return -6; if (b < 0) return lerp(-6, 1.5, (b + 20) / 20); return 1.5 + 18 * fbm(x / 1200, z / 1200, 3) * sstep(60, 900, b); },
  ground(x, z) { const n = fbm(x / 500, z / 500, 3), f = h2(Math.floor(x / 160), Math.floor(z / 160)); return mixc(mixc([112, 128, 78], [150, 140, 92], f), [96, 110, 66], n * 0.6); },
  postPaint(g, toPx, mpp) { strokePath(g, toPx, HWY, 22 / mpp, '#55534e'); g.setLineDash([4 / mpp, 6 / mpp]); strokePath(g, toPx, HWY, 0.3 / mpp + 0.4, '#e8e4d8'); g.setLineDash([]); },
  cam: { x: -900, z: 1500, h: 45, lx: rv(-200) - 400, lz: -300, pitch0: -0.15 },
  depots: [[897, 1405, 50]], // in the fields to the right, in plain view of the water tower (it used to be 3 km away behind the village roofs)
  extra(G, X) {
    for (let i = 0; i < HWY.length; i += 2) { const [x, z] = HWY[i]; addProp('streetlight', x - 12, H(x - 12, z), z, Math.PI / 2); addProp('barrier', x, H(x, z), z, 0); }
    addProp('water_tower', -900, H(-900, 1500), 1495, 0, 1.4);
    return { streets: [{ pts: HWY, w: 22, main: true, walk: false }], paths: [{ pts: HWY, s0: [0, 0.08], w: 1 }] };
  },
  country: { villages: 16, trees: 2600, water: true, skip: (x, z) => Math.abs(x - rv(z)) < 180 },
});


/* ======================= 11. FRONTE ======================= */
const trench = (k) => { const z0 = k ? -1500 : -2300, p = []; for (let x = -4800; x <= 4800; x += 40) p.push([x, z0 + 160 * Math.sin(x / 900 + k) + ((Math.floor(x / 40) % 2) ? 9 : -9)]); return p; };
const TR = [trench(0), trench(1)];
const FRONTE = makeMap({
  id: 'fronte', name: 'Fronte', seed: 105, theme: 'euro', farms: 10, crops: [null, null, 'wheat'], weatherDefault: 'nuvoloso', warp: 18, roads: 5,
  desc: 'Zona di guerra: trincee, campi crivellati di crateri, un villaggio in rovina, carri bruciati. Pochi civili rimasti.',
  brief: 'Posto di osservazione sulla linea del fronte. Elimina le squadre nemiche nelle trincee e nel villaggio in rovina, distruggi il deposito e i mezzi che risalgono la strada.',
  env: E({ top: 0x5a7aa0, hor: 0xc8ccc8, fog: 0xb8bcb8, fogD: 0.0002, hazeCol: 0x7a7468, sunDir: [0.45, 0.45, 0.55], sunInt: 2.8, hemiGround: 0x7a7a60, cloud: 0.6 }),
  mission: { total: 12, need: 6, ammo: 14, maxActive: 3, maxEsc: 6, interval: [8, 14], types: ['jeep', 'truck', 'apc', 'apc', 'tank'], objs: { veh: 6, enemy: 20, depot: 1 } },
  arsenal: { tow: 16, javelin: 8, mg: 600, sniper: 40, agl: 120, mortar: 24, cluster: 3 },
  life: { people: 120, cars: 20, enemies: 30, enemyNear: 250, enemyFar: 2600, pop: 300, groups: 10, groupFar: 3000 },
  pal: ['#d8d0c0', '#c8b8a0', '#b8a890', '#e0d8c8', '#a89880'],
  city: { cx: -200, cz: -1900, R: 480, blk: 62, st: 10, ave: 4, warp: 14, yard: '#7a7060', sidewalk: '#8a8478', district: (x, z, d) => (h2(x, z) < 0.08 ? 'square' : d < 220 ? 'low' : 'villa') },
  height(x, z) { return 6 + 26 * fbm(x / 1300, z / 1300, 4) + 38 * sstep(650, 150, Math.hypot(x - 300, z + 250)); },
  ground(x, z) { const n = fbm(x / 400, z / 400, 3), f = h2(Math.floor(x / 140), Math.floor(z / 120)); const c = mixc(mixc([104, 112, 70], [128, 116, 80], f), [86, 76, 58], n * 0.6); return mixc(c, [74, 64, 50], 0.5 * sstep(-2800, -1700, z) * sstep(-700, -1700, z)); },
  postPaint(g, toPx, mpp) { for (const t of TR) { strokePath(g, toPx, t, 7 / mpp, '#5a4a38'); strokePath(g, toPx, t, 3 / mpp, '#2e261e'); } },
  cam: { x: 300, z: -250, h: 20, lx: -200, lz: -1700, pitch0: -0.045 }, fovZoom: 5,
  depots: [[900, -2600, 50]],
  extra(G, X) {
    for (const t of TR) for (let i = 0; i < t.length; i++) { const [x, z] = t[i]; if (i % 2 === 0) addProp('sandbags', x, H(x, z), z, rr(-0.3, 0.3), 1); if (i % 37 === 0) addProp('ammo_bunker', x, H(x, z) - 1.5, z - 12, rr(0, 6), 0.7); if (i % 19 === 0) addProp('hedgehog', x + rr(-30, 30), H(x, z + 40), z + 40, rr(0, 6)); }
    for (let i = 0; i < 260; i++) { const x = rr(-4500, 4500), z = rr(-3200, 400); const ln = Math.floor(z / 260); if (h2(Math.floor(x / 500), ln) < 0.5) continue; addProp(rnd() < 0.7 ? 'stump' : 'tree_dead', x, H(x, z), z + (ln * 260 - z) * 0, rr(0, 6), rr(0.8, 1.4)); }
    for (let i = 0; i < 18; i++) { const x = rr(-3000, 3000), z = rr(-3000, -300); addProp(rnd() < 0.5 ? 'wreck_tank' : 'truck_civ', x, H(x, z), z, rr(0, 6), 1, { tint: 0x2a2826 }); }
    const craters = []; for (let i = 0; i < 380; i++) { const x = rr(-4500, 4500), z = rr(-3400, 600), R = rnd() < 0.85 ? rr(1.2, 3.5) : rr(4, 9); craters.push([x, z, R, R * rr(0.3, 0.45)]); }
    const ruins = X.L.blocks.length ? WLIST().BLD.filter((b) => Math.hypot(b.x + 200, b.z + 1900) < 560).map((b) => [b, rr(0.2, 1)]) : [];
    // the enemy columns come up the country roads across the open fields towards the village (they used to drive only through the ruined streets, hidden by the walls)
    const lim = (this.size || 12000) / 2 - 60, paths = (X.L.country || []).map((c) => c.filter(([x, z]) => Math.abs(x) < lim && Math.abs(z) < lim)).filter((c) => c.length > 8).map((c) => ({ pts: c.slice().reverse(), s0: [0, 0.12], w: 1 }));
    return { craters, ruins, paths: paths.length ? paths : undefined };
  },
  country: { villages: 4, trees: 900 },
});

/* ======================= 12. AEROPORTO ======================= */
const AEROPORTO = makeMap({
  id: 'aeroporto', name: 'Aeroporto', seed: 117, theme: 'modern', farms: 8, warp: 6, roads: 5, size: 15000,
  desc: 'Aeroporto internazionale a grandezza reale: due piste da 4 km, terminal con moli d’imbarco, aerei di linea, torre di controllo, cargo e caserme occupate.',
  brief: 'Dal tetto dell’hotel: l’aeroporto è in mano al nemico. Distruggi i caccia sulla rampa militare e il deposito, elimina le guarnigioni in hangar e caserme. Gli aerei di linea e il terminal civile vanno risparmiati.',
  env: E({ top: 0x4f88cc, hor: 0xd8dee2, fog: 0xc8d0d4, fogD: 0.00014, sunDir: [-0.5, 0.58, -0.35], hemiGround: 0xa09a88 }),
  mission: { total: 10, need: 5, ammo: 16, maxActive: 3, maxEsc: 6, interval: [6, 11], types: ['jeep', 'truck', 'apc', 'tank'], objs: { veh: 5, enemy: 25, depot: 1, planes: 6 } },
  arsenal: { tow: 22, javelin: 8, mg: 500, sniper: 35, agl: 100, mortar: 20, cruise: 4 },
  life: { people: 1800, cars: 1000, enemies: 16, enemyNear: 300, enemyFar: 2600, pop: 40000, groups: 10, groupFar: 4000 },
  pal: PAL_MOD,
  city: { cx: -3600, cz: 2600, R: 900, blk: 96, st: 18, ave: 3, district: (x, z, d) => (h2(x, z) < 0.05 ? 'square' : d < 350 ? 'tower' : d < 650 ? 'mid' : 'villa') },
  height(x, z) { return 4 + 3 * fbm(x / 2500, z / 2500, 3) + 90 * sstep(4800, 7000, Math.hypot(x, z)) * fbm(x / 1700, z / 1700, 3); },
  ground(x, z) { const n = fbm(x / 600, z / 600, 3); return mixc([126, 136, 90], [150, 146, 104], n); },
  prePaint(g, toPx, mpp) {
    const R = (x0, z0, x1, z1, c) => { const [a, b] = toPx(x0, z0), [cc, d] = toPx(x1, z1); g.fillStyle = c; g.fillRect(a, b, cc - a, d - b); };
    R(-2600, -230, 2600, -170, '#4e4d4a'); R(-2600, 870, 2600, 915, '#4e4d4a');                                     // two runways, 4+ km
    for (const z of [-100, 780]) R(-2400, z - 12, 2400, z + 12, '#5a5853');                                         // parallel taxiways
    for (let x = -2000; x <= 2000; x += 500) { R(x - 12, -170, x + 12, -100, '#5a5853'); R(x - 12, 780, x + 12, 870, '#5a5853'); }
    R(-1300, -88, 1300, 300, '#8a8780'); R(1500, -88, 2500, 500, '#7f7c74');                                         // civil apron, military ramp
    g.fillStyle = '#efeee8'; for (let x = -2550; x < 2550; x += 60) { R(x, -201.5, x + 30, -198.5, '#efeee8'); R(x, 891, x + 30, 894, '#efeee8'); }
    for (const zz of [-226, -174, 874, 911]) R(-2600, zz - 0.6, 2600, zz + 0.6, '#efeee8');
    R(-1100, 420, 1100, 720, '#6a6862'); for (let x = -1080; x < 1080; x += 6) R(x, 430, x + 0.3, 710, '#d8d6cc');   // car parks
  },
  cam: { x: 650, z: 1020, h: 78, lx: 0, lz: 250, pitch0: -0.085 },
  depots: [[2200, 700, 55]],
  extra(G, X) {
    const y = (x, z) => H(x, z), jets = [];
    for (let i = 0; i < 6; i++) { const x = -1050 + i * 380; addBuilding(x, 360, 340, 70, 21, '#d8dce0', 'city', { style: 2, parapet: true }); } // terminal
    for (let p = 0; p < 4; p++) { const x = -1000 + p * 650; addBuilding(x, 190, 34, 240, 13, '#c8ccd0', 'city', { style: 2, parapet: true });       // piers
      for (let k = 0; k < 4; k++) { const z = 110 + k * 50; for (const s of [-1, 1]) { addProp('jetbridge', x + s * 30, y(x, z), z, s * Math.PI / 2, 1); if (rnd() < 0.8) addProp('airliner', x + s * 62, y(x, z), z, s > 0 ? -Math.PI / 2 : Math.PI / 2, rr(0.85, 1.05)); } } }
    const tw = addBuilding(1300, 470, 14, 14, 72, '#e0e0dc', 'city', { style: 2, parapet: false }); addBuilding(1300, 470, 22, 22, 7, '#6a7a8a', 'city', { style: 2, y: tw.y + tw.h, parentB: tw }); addProp('radar', 1340, y(1340, 520), 520, 0, 1.6);
    for (let i = 0; i < 5; i++) { const x = 1650 + i * 170; addProp('hangar', x, y(x, 380), 380, 0, 2.4); const b = addBuilding(x, 470, 60, 20, 9.6, '#b8b4a8', 'city', { style: 0 }); b.milZone = true; }
    for (let i = 0; i < 8; i++) { const x = 1600 + i * 110; jets.push(addProp('plane', x, y(x, 40), 40 + (i % 2) * 70, Math.PI, 1, { tag: 'plane' })); }
    for (let i = 0; i < 10; i++) addProp('fuel_tank', -1800 + (i % 5) * 45, y(-1800, 520), 520 + Math.floor(i / 5) * 45, 0, 1.3);
    for (let i = 0; i < 4; i++) addProp('airliner', -2000 + i * 900, y(0, 780), 780, Math.PI / 2, 1);
    for (let i = 0; i < 6; i++) addProp('cessna', -1450 + (i % 3) * 16, y(-1450, 120), 120 + Math.floor(i / 3) * 18, Math.PI, 1); // general aviation apron
    for (let i = 0; i < 3; i++) addProp('heli_civ', 1350 + i * 22, y(1350, 250), 250, rr(0, 6), 1);
    for (let i = 0; i < 4; i++) addProp('heli_mil', 2250 + (i % 2) * 28, y(2250, 420), 400 + Math.floor(i / 2) * 26, Math.PI, 1, { tag: 'plane' });
    for (let k = 0; k < 600 * Q.veg; k++) { const x = rr(-1080, 1080), z = rr(440, 700); addProp(pick(['sedan', 'hatch', 'suv', 'van']), x, y(x, z), z, Math.PI / 2 + (rnd() < 0.5 ? 0 : Math.PI)); }
    for (let i = 0; i < 6; i++) addBuilding(-2000 + i * 260, 1250, 60, 40, ri(6, 14) * 3.2, pick(PAL_MOD), 'city', { style: 2, parapet: true }); // hotels and offices
    const ring = catmull([[-3000, 2000], [-2000, 1000], [-1300, 760], [0, 760], [1300, 760], [1900, 1100], [2600, 1800], [4000, 2600]], 25);
    for (let i = 0; i < ring.length; i += 3) addProp('streetlight', ring[i][0], y(ring[i][0], ring[i][1] + 14), ring[i][1] + 14, 0);
    X.plazas.push({ kind: 'square', x: 0, z: 410, r: 80 }, { kind: 'market', x: -600, z: 420, r: 60 }, { kind: 'square', x: 600, z: 420, r: 60 });
    return { targets: jets, streets: [{ pts: ring, w: 22, main: true }], paths: [{ pts: [[-2300, -100], [2300, -100]], s0: [0, 0.3], w: 2 }, { pts: [[2300, 780], [-2300, 780]], s0: [0, 0.3], w: 1 }, { pts: ring, s0: [0, 0.3], w: 1 }] };
  },
  country: { villages: 14, trees: 1800 },
});

/* ======================= 13-14. MILITARY ZONES WITH NO CIVILIANS: underground sites in the mountains ======================= */
// halls dug deep under the rock: only penetrating bombs (or a nuclear blast) reach them; tunnel portals at the foot of the slope
function undergroundSite(o) {
  const halls = o.halls.map(([x, z, cover, name]) => ({ x, z, y: H(x, z) - cover, cover, R: 45, hp: 100, name }));
  const portals = o.portals.map(([x, z, ry]) => addProp('ammo_bunker', x, H(x, z) - 1.2, z, ry, 1.5, { tag: 'portal' }));
  for (const h of halls) for (let k = 0; k < 2; k++) { const x = h.x + rr(-40, 40), z = h.z + rr(-40, 40); addProp('chimney', x, H(x, z), z, 0, 0.35); }
  for (const [x, z] of o.radars) { addProp('dish', x, H(x, z), z, rr(0, 6), 3); addProp('antenna', x + 14, H(x + 14, z), z, 0, 2.2); addProp('guard_tower', x - 18, H(x - 18, z + 10), z + 10, 0); }
  for (const pt of o.portals) { const [x, z] = pt; for (let k = 0; k < 6; k++) { const a = rr(0, 6.28), r = rr(25, 60); addProp(pick(['container', 'truck_civ', 'generator', 'barrels']), x + Math.cos(a) * r, H(x + Math.cos(a) * r, z + Math.sin(a) * r), z + Math.sin(a) * r, rr(0, 6), 1, { tint: 0x6a6450 }); } }
  return { halls, portals };
}
const ROADA = (() => { const p = []; for (let x = 5600; x >= 260; x -= 40) p.push([x, -1450 + 260 * Math.sin(x / 900) - 0.05 * (5600 - x)]); return p; })();
const ALTOPIANO = makeMap({
  id: 'altopiano', keep: [{ pts: ROADA, w: 10 }], name: 'Altopiano', seed: 131, theme: 'arab', farms: 0, size: 12000,
  desc: 'Altopiano desertico in zona militare, senza civili. Un impianto nucleare scavato dentro la montagna.',
  brief: 'Zona militare interdetta, nessun civile. L’impianto nucleare è scavato sotto la montagna: due sale a circa 90 m di profondità, tre ingressi in galleria alla base del pendio. Le bombe normali non arrivano alle sale: servono le anti-bunker (GBU-28, GBU-57), meglio più colpi nello stesso foro, oppure un’arma nucleare.',
  env: E({ top: 0x4a7ab8, hor: 0xdccfb6, fog: 0xd8ccb4, fogD: 0.00007, sunDir: [-0.5, 0.55, 0.35], hemiSky: 0xc8d4e6, hemiGround: 0xa08a6a, sunInt: 3.7, hazeCol: 0xc8b89a }),
  weatherDefault: 'sereno',
  mission: { total: 8, need: 3, ammo: 10, maxActive: 3, maxEsc: 8, interval: [14, 22], types: ['truck', 'apc', 'tank', 'truck'], objs: { veh: 3, halls: 2, portals: 3 } },
  arsenal: { tow: 12, mop: 4, gbu28: 4, cruise: 3, mortar: 10, mg: 300 },
  life: { people: 0, cars: 0, enemies: 16, enemyFar: 4200 },
  pal: ['#b8a88a', '#a89878', '#c2b294', '#9c8e74'], trees: ['olive', 'dead'],
  city: { cx: 300, cz: -1350, R: 240, blk: 70, st: 10, ave: 3, yard: '#a8987a', sidewalk: '#b0a286', district: () => 'industrial' },
  height(x, z) { const m = Math.exp(-((x / 1300) ** 2 + ((z + 2600) / 950) ** 2)); return 1000 + 70 * fbm(x / 1600, z / 1600, 3) + 760 * m * (0.82 + 0.36 * fbm(x / 520, z / 520, 4)) + 420 * sstep(3600, 5600, Math.hypot(x, z + 800)) * fbm(x / 1300 + 5, z / 1300, 3); },
  ground(x, z) { const m = Math.exp(-((x / 1300) ** 2 + ((z + 2600) / 950) ** 2)), n = fbm(x / 700, z / 700, 3); return mixc(mixc([200, 176, 136], [168, 140, 104], n), [128, 112, 94], Math.min(1, m * 1.6 + 0.4 * sstep(3600, 5600, Math.hypot(x, z + 800)))); },
  postPaint(g, toPx, mpp) { strokePath(g, toPx, ROADA, 9 / mpp, '#6e6454'); for (const x of [-400, 0, 400]) strokePath(g, toPx, [[300, -1350], [x, -1830]], 7 / mpp, '#6e6454'); },
  cam: { x: 700, z: 1900, h: 14, lx: 0, lz: -2400, pitch0: -0.03 }, camOnGround: true, fovZoom: 6,
  extra(G, X) {
    const S = undergroundSite({ halls: [[-260, -2330, 92, 'Sala di arricchimento A'], [260, -2380, 92, 'Sala di arricchimento B']], portals: [[-400, -1860, 0], [0, -1810, 0], [400, -1860, 0]], radars: [[-900, -2900], [1100, -1700]] });
    for (let k = 0; k < 40; k++) { const a = k / 40 * 6.283, x = 300 + Math.cos(a) * 330, z = -1350 + Math.sin(a) * 330; addProp('fence', x, H(x, z), z, -a + Math.PI / 2, 1, { sx: 52 / 6 }); }
    const parked = [['truck', -700, -1500], ['truck', 1000, -1750], ['apc', 300, -1700], ['truck', -1100, -2000], ['tank', 600, -1200]].map(([type, x, z]) => ({ type, x, z, ry: rr(0, 6) }));
    return { streets: [{ pts: ROADA, w: 10, main: true }, ...[-400, 0, 400].map((x) => ({ pts: [[300, -1350], [x, -1830]], w: 8 }))], paths: [{ pts: ROADA, s0: [0, 0.1], w: 1 }], parked, halls: S.halls, portals: S.portals };
  },
  country: { villages: 0, trees: 80 },
});
const CANY = (z) => 150 * Math.sin(z / 1100);
// side canyons: [z where it meets the gorge, side, heading, length]. Each narrows to a slot as its floor climbs towards the plateau.
const GTRIB = [[-450, 1, 0.75, 1500], [1000, -1, -0.9, 1700], [-3500, -1, -0.7, 1300], [-4400, 1, 0.9, 1500], [3900, 1, -0.6, 1200], [2300, -1, 0.8, 1000], [4700, -1, -0.5, 1400]];
const gCan = (x, z) => { let D = Math.abs(x - CANY(z)), rise = 0;
  for (const [z0, s, a, L] of GTRIB) { const dx = (x - CANY(z0)) * s, dz = z - z0, u = dx * Math.cos(a) + dz * Math.sin(a), v = -dx * Math.sin(a) + dz * Math.cos(a); if (u < 40 || u > L + 200) continue;
    const t = clamp(u / L, 0, 1), w = 130 * Math.pow(1 - t, 0.7) + 14, d2 = Math.abs(v + 70 * Math.sin(u / 190) * t) * 150 / w + 260 * sstep(0.85, 1.12, u / L); if (d2 < D) { D = d2; rise = 250 * Math.pow(t, 1.7); } }
  return [D, rise]; };
const ROADG = (() => { const p = []; for (let z = 5600; z >= -5600; z -= 40) p.push([CANY(z), z]); return p; })();
const GOLA = makeMap({
  id: 'gola', keep: [{ pts: ROADG, w: 10 }], name: 'Gola', seed: 149, theme: 'arab', farms: 0, size: 12000,
  desc: 'Canyon tra due altipiani di roccia rossa, nessun civile. Una base missilistica scavata nelle pareti.',
  brief: 'Zona militare, nessun civile. Nella gola c’è una base missilistica: due depositi di missili scavati nelle pareti di roccia, circa 70 m sotto il bordo dell’altipiano, tre ingressi in galleria sul fondo e lanciatori mobili lungo la strada. Per le sale servono le anti-bunker o un’arma nucleare; ferma anche i lanciatori.',
  env: E({ top: 0x3e74b8, hor: 0xe0c8a8, fog: 0xdcc4a4, fogD: 0.00008, sunDir: [0.45, 0.5, -0.4], hemiSky: 0xc4d2e8, hemiGround: 0xa0704a, sunInt: 3.8, hazeCol: 0xd0b08a }),
  weatherDefault: 'sereno',
  mission: { convoy: true, total: 8, need: 4, ammo: 10, maxEsc: 8, convoySize: 4, convoyGap: 40, interval: [40, 55], types: ['truck', 'truck', 'apc', 'tank'], objs: { veh: 4, halls: 2, portals: 3 } },
  arsenal: { tow: 14, mop: 4, gbu28: 4, iskm: 2, mortar: 10, mg: 300 },
  life: { people: 0, cars: 0, enemies: 18, enemyFar: 4200 },
  pal: ['#b07858', '#a06a4c', '#c08a68', '#946044'], trees: ['dead'],
  city: { cx: CANY(-1200) + 30, cz: -1200, R: 150, blk: 60, st: 9, ave: 3, roads: 0, yard: '#a07a5a', sidewalk: '#a88468', district: () => 'industrial' },
  height(x, z) { const d = Math.abs(x - CANY(z)), [D, rise] = gCan(x, z), n = fbm(x / 900, z / 900, 4), wall = sstep(150, 330, D + 60 * fbm(x / 300, z / 300, 2));
    return 700 + 40 * n + rise * (1 - wall) + 330 * wall + 26 * sstep(150, 205, D) * (1 - sstep(205, 250, D))                                       // talus banked against the foot of the walls
      + 120 * sstep(1500, 4500, d) * fbm(x / 1400 + 2, z / 1400, 3) + 85 * sstep(0.6, 0.68, fbm(x / 1300 + 9, z / 1300 + 4, 3)) * sstep(450, 800, D)  // low mesas on the plateau
      + 230 * Math.exp(-(((x - CANY(2600) - 520) / 520) ** 2 + ((z - 2700) / 520) ** 2)); }, // a butte above the canyon for the observation post
  ground(x, z) { const d = Math.abs(x - CANY(z)), D = gCan(x, z)[0], n = fbm(x / 500, z / 500, 3), n2 = fbm(x / 90 + 3, z / 90, 2), band = 0.5 + 0.5 * Math.sin(z / 37 + n * 6);
    let c = mixc(mixc([186, 120, 84], [150, 92, 64], n), [204, 160, 120], D < 160 ? 0.55 : 0.18 * band); c = mixc(c, [168, 110, 80], 0.35 * n2);
    if (D < 150) { const wd = Math.abs(x - CANY(z) - 70 * Math.sin(z / 260) - 25 * Math.sin(z / 71)); c = mixc(c, [218, 190, 150], 0.75 * sstep(26, 8, wd)); c = mixc(c, [150, 120, 92], 0.3 * sstep(0.55, 0.7, n2)); } // the dry bed of the stream that cut the gorge, gravel bars beside it
    return c; },
  postPaint(g, toPx, mpp) { strokePath(g, toPx, ROADG, 9 / mpp, '#6a5040'); },
  cam: { x: CANY(2600) + 520, z: 2700, h: 8, lx: CANY(-2100), lz: -2100, pitch0: -0.07 }, camOnGround: true, fovZoom: 6,
  extra(G, X) {
    const L = (z, s) => CANY(z) + s * 175;
    const S = undergroundSite({ halls: [[L(-1700, -1) - 70, -1700, 75, 'Deposito missili Nord'], [L(-2600, 1) + 70, -2600, 75, 'Deposito missili Sud']], portals: [[L(-1650, -1) + 22, -1650, Math.PI / 2], [L(-2650, 1) - 22, -2650, -Math.PI / 2], [L(-2150, -1) + 22, -2150, Math.PI / 2]], radars: [[CANY(-2200) - 900, -2200], [CANY(-900) + 1000, -900]] });
    const parked = [-1500, -1900, -2300, -2800].map((z, i) => ({ type: i % 2 ? 'tank' : 'truck', x: CANY(z) + (i % 2 ? 20 : -20), z, ry: 0 }));
    return { streets: [{ pts: ROADG, w: 10, main: true }], paths: [{ pts: ROADG.slice().reverse(), s0: [0, 0.06], w: 1 }], parked, halls: S.halls, portals: S.portals };
  },
  country: { villages: 0, trees: 30 },
});

/* ======================= 15-18. HEAVY WEAPONS: hardened and buried targets, no civilians ======================= */
// hardened point targets share the underground-hall rules: a hit point pool, a depth, and the weapons strong enough to reach them
function hardTarget(kind, prop, x, z, i) {
  const k = { shelter: { y: H(x, z) + 4, R: 13, cover: 0, note: 'cemento armato', need: 'GBU-28, GBU 500 o bombe FAB', minPow: 2.6, hard: 0.6, penBonus: 1.5, name: 'Rifugio ' + i },
    silo: { y: H(x, z) - 6, R: 7, cover: 6, note: 'portello blindato', need: 'Iskander, ipersonici, supersonici o la GBU-28', minPow: 4.4, hard: 1, penBonus: 1.3, name: 'Silo ' + i } }[kind];
  return Object.assign({ x, z, hp: 100, kind, prop, fem: false, snapAll: true, short: k.name }, k);
}

/* 15. DESERTO: air base among the dunes, fighters on the apron and hardened aircraft shelters */
const DZ = -800, desFlat = (x, z) => sstep(1500, 2600, Math.hypot(x / 1.6, z + 1000));
const dunePh = (x, z) => Math.pow(1 - Math.abs(Math.sin((x * 0.82 + z * 0.57) / 95 + fbm(x / 600 + 3, z / 600, 2) * 4)), 2.2);
const DLOOP = (() => { const p = []; for (let a = 0; a <= 6.2832 + 0.01; a += 0.06) p.push([2150 * Math.cos(a), -1000 + 820 * Math.sin(a)]); return p; })();
const DACC = (() => { const p = []; for (let x = 5600; x >= 2160; x -= 40) p.push([x, -700 - 0.09 * (5600 - x) + 60 * Math.sin(x / 700)]); return p; })();
const DESERTO = makeMap({
  id: 'deserto', keep: [{ pts: DLOOP, w: 9 }, { pts: DACC, w: 9 }], name: 'Deserto', seed: 163, theme: 'arab', farms: 0, size: 12000,
  desc: 'Base aerea tra le dune, senza civili: caccia sul piazzale e rifugi corazzati in cemento armato.',
  brief: 'Zona militare, nessun civile. La base aerea nemica è nella piana tra le dune: distruggi i caccia sul piazzale e i rifugi corazzati dove sono nascosti gli altri aerei, poi ferma i mezzi sulla strada perimetrale.',
  env: E({ top: 0x4f86c8, hor: 0xe6d6b6, fog: 0xe0cfae, fogD: 0.000075, sunDir: [0.35, 0.62, 0.45], hemiSky: 0xd0dcec, hemiGround: 0xbc9c6c, sunInt: 3.9, hazeCol: 0xd8c098, cloud: 0.18 }),
  weatherDefault: 'sereno',
  mission: { total: 8, need: 3, ammo: 10, maxActive: 3, maxEsc: 8, interval: [16, 24], types: ['jeep', 'pickup', 'truck', 'apc'], objs: { veh: 3, halls: 6, planes: 6 }, hallLabel: 'Rifugi corazzati',
    hallHint: 'I rifugi corazzati sono {W} (cerchi gialli RIFUGIO). Il cemento armato regge mortai e missili leggeri: la GBU-28 ne distrugge uno a colpo, le GBU 500 e le FAB-500 ne servono due o tre. Con DALL’ALTO il mirino si aggancia al rifugio e ti dice il danno previsto.' },
  arsenal: { tow: 12, lgb: 6, gbu28: 4, fab500: 4, fab1500: 2, cruise: 4, mortar: 10, mg: 300 },
  life: { people: 0, cars: 0, enemies: 16, enemyFar: 4200 },
  pal: ['#d8c4a0', '#c8b08a', '#e0d0b0', '#bca47e'], trees: ['dead'],
  city: { cx: 0, cz: -1560, R: 190, blk: 64, st: 10, ave: 3, yard: '#c8b08a', sidewalk: '#cbb894', district: () => 'industrial' },
  height(x, z) { const f = desFlat(x, z), n = fbm(x / 1700, z / 1700, 3);
    return 400 + 30 * n * (0.3 + 0.7 * f) + dunePh(x, z) * (10 + 16 * n) * f + 170 * sstep(0, 1, Math.exp(-((x - 300) ** 2 + (z - 2700) ** 2) / 640000) * 1.6) + 160 * sstep(3800, 5600, Math.hypot(x, z)) * fbm(x / 1200 + 7, z / 1200, 3); },
  ground(x, z) { const f = desFlat(x, z), n = fbm(x / 400, z / 400, 3); return mixc(mixc([206, 182, 144], [192, 170, 134], n), mixc([196, 154, 102], [234, 206, 158], dunePh(x, z)), f); },
  grassAt: () => [null, 0],
  postPaint(g, toPx, mpp) {
    strokePath(g, toPx, DLOOP, 9 / mpp, '#8e8068'); strokePath(g, toPx, DACC, 9 / mpp, '#8e8068');
    strokePath(g, toPx, [[-1850, DZ], [1850, DZ]], 48 / mpp, '#5f5b54'); strokePath(g, toPx, [[-1700, DZ - 170], [1700, DZ - 170]], 23 / mpp, '#69655d');
    for (const x of [-1650, 0, 1650]) strokePath(g, toPx, [[x, DZ], [x, DZ - 170]], 22 / mpp, '#69655d');
    for (let x = -1760; x < 1760; x += 60) strokePath(g, toPx, [[x, DZ], [x + 30, DZ]], 1 / mpp, '#e8e4d8');
    for (const e of [-1, 1]) for (let k = -7; k <= 7; k++) strokePath(g, toPx, [[e * 1800, DZ + k * 2.8], [e * 1760, DZ + k * 2.8]], 1.6 / mpp, '#e8e4d8');
    { const [ax, az] = toPx(-560, DZ - 340), [bx, bz] = toPx(560, DZ - 180); g.fillStyle = '#6e6a62'; g.fillRect(ax, az, bx - ax, bz - az); }
    for (const sx of [-1, 1]) for (let k = 0; k < 4; k++) { const x = sx * (1200 + k * 100); strokePath(g, toPx, [[x, DZ - 310], [x, DZ - 170]], 18 / mpp, '#69655d'); }
  },
  cam: { x: 300, z: 2170, h: 8, lx: 0, lz: -900, pitch0: -0.05 }, camOnGround: true, fovZoom: 6,
  extra(G, X) {
    const halls = [], jets = []; let i = 1;
    for (const sx of [-1, 1]) for (let k = 0; k < 4; k++) { const x = sx * (1200 + k * 100), z = DZ - 330; const p = addProp('shelter', x, H(x, z) - 0.4, z, 0, 1); halls.push(hardTarget('shelter', p, x, z, i++)); }
    for (let k = 0; k < 10; k++) { const x = -450 + k * 100, z = DZ - 262; jets.push(addProp('plane', x, H(x, z), z, 0, 1, { tag: 'plane' })); }
    for (const x of [-820, 820]) addProp('hangar', x, H(x, DZ - 330), DZ - 330, 0, 1.6);
    { const tw = addBuilding(700, DZ - 450, 10, 10, 22, '#d8d0bc', 'city', { style: 2, parapet: false }); addBuilding(700, DZ - 450, 15, 15, 5, '#5a6a78', 'city', { style: 2, y: tw.y + tw.h, parentB: tw }); }
    for (let k = 0; k < 6; k++) addProp('fuel_tank', -900 + (k % 3) * 34, H(-900, DZ - 520), DZ - 520 - Math.floor(k / 3) * 34, 0, 1);
    for (const [x, z] of [[1950, -1450], [-2000, -560]]) { addProp('radar', x, H(x, z), z, rr(0, 6), 1.8); addProp('dish', x + 20, H(x + 20, z), z, rr(0, 6), 3); }
    for (const a of [0.4, 1.6, 2.8, 3.9, 5.1]) { const x = 2150 * Math.cos(a) * 0.93, z = -1000 + 820 * Math.sin(a) * 0.93; addProp('guard_tower', x, H(x, z), z, rr(0, 6)); }
    for (let k = 0; k < 14; k++) { const x = rr(-700, 700), z = DZ - rr(380, 460); addProp(pick(['container', 'generator', 'barrels', 'truck_civ']), x, H(x, z), z, rr(0, 6), 1, { tint: 0x8a7a5a }); }
    const parked = [['truck', -300, DZ - 420], ['apc', 400, DZ - 400], ['truck', 1650, -1350], ['tank', -1700, -1300]].map(([type, x, z]) => ({ type, x, z, ry: rr(0, 6) }));
    return { streets: [{ pts: DLOOP, w: 9, main: true }, { pts: DACC, w: 9, main: true }], paths: [{ pts: DACC.concat(DLOOP.slice(14)), s0: [0, 0.08], w: 1 }], targets: jets, parked, halls, portals: [] };
  },
  country: { villages: 0, trees: 0 },
});

/* 16. STEPPA: winter steppe with a field of missile silos and the launchers that guard it */
const SILOS = [[-1350, -1250], [-600, -1560], [150, -1300], [900, -1500], [-1050, -2250], [-300, -2470], [450, -2200], [1250, -2400]];
const SLOOP = catmull([[-2300, -1000], [-1350, -980], [0, -1020], [1300, -1150], [2000, -1800], [1600, -2750], [0, -2820], [-1400, -2700], [-2200, -1900], [-2300, -1000]], 25);
const SACC = (() => { const p = []; for (let x = 5600; x >= 2050; x -= 40) p.push([x, -1500 - 0.08 * (5600 - x) + 90 * Math.sin(x / 800)]); return p; })();
const nearest = (P, x, z) => { let b = P[0], bd = 1e9; for (const q of P) { const d = Math.hypot(q[0] - x, q[1] - z); if (d < bd) { bd = d; b = q; } } return b; };
const STEPPA = makeMap({
  id: 'steppa', forest: 0.14, keep: [{ pts: SLOOP, w: 8 }, { pts: SACC, w: 8 }], name: 'Steppa', seed: 177, theme: 'siberia', farms: 0, size: 12000,
  desc: 'Steppa d’inverno senza civili: un campo di silos missilistici blindati e i lanciatori mobili che lo proteggono.',
  brief: 'Zona militare, nessun civile. Otto silos di missili sono sparsi nella steppa, ognuno chiuso da un portello blindato. Distruggine almeno sei e ferma i lanciatori mobili sulla strada di servizio.',
  env: E({ top: 0x6c8cb4, hor: 0xd6dbe0, fog: 0xcdd3da, fogD: 0.00009, sunDir: [-0.45, 0.35, -0.5], hemiSky: 0xc6d2e2, hemiGround: 0x9c9686, sunInt: 2.9, hazeCol: 0xbcc2c8, cloud: 0.6 }),
  weatherDefault: 'nuvoloso',
  mission: { total: 8, need: 4, ammo: 12, maxActive: 3, maxEsc: 8, interval: [14, 22], types: ['truck', 'truck', 'apc', 'tank'], objs: { veh: 4, halls: 6 }, hallLabel: 'Silos',
    hallHint: 'I silos sono {W} (cerchi gialli SILO). Il portello blindato regge bombe e missili leggeri: servono Iskander, ipersonici, supersonici o la GBU-28, un colpo per silo. Con DALL’ALTO il mirino si aggancia al silo.' },
  arsenal: { tow: 14, iskm: 3, iskk: 2, kh22: 2, kinzhal: 2, gbu28: 3, mortar: 10, mg: 300 },
  life: { people: 0, cars: 0, enemies: 16, enemyFar: 4200 },
  pal: ['#a8a49a', '#b8b2a4', '#9a968c'], trees: ['poplar', 'dead'],
  city: { cx: -150, cz: -1860, R: 160, blk: 60, st: 9, ave: 3, yard: '#b4ae9c', sidewalk: '#bcb6a6', district: () => 'industrial' },
  height(x, z) { const n = fbm(x / 2200, z / 2200, 3); return 300 + 45 * n + 8 * fbm(x / 400, z / 400, 2) + 32 * Math.exp(-((x - 300) ** 2 + (z - 1700) ** 2) / 122500) + 120 * sstep(4200, 5800, Math.hypot(x, z)) * fbm(x / 1500 + 2, z / 1500, 3); },
  ground(x, z) { const n = fbm(x / 500, z / 500, 3), sn = sstep(0.47, 0.6, fbm(x / 260 + 9, z / 260, 3)); return mixc(mixc([184, 170, 130], [156, 146, 114], n), [232, 234, 236], sn * 0.88); },
  grassAt: (x, z, c) => c[0] > 214 ? [null, 0] : ['dry', 0.5],
  postPaint(g, toPx, mpp) {
    strokePath(g, toPx, SLOOP, 8 / mpp, '#857e70'); strokePath(g, toPx, SACC, 8 / mpp, '#857e70');
    for (const [x, z] of SILOS) { const q = nearest(SLOOP, x, z); strokePath(g, toPx, [[x, z], q], 6 / mpp, '#8c8578'); const [cx, cz] = toPx(x, z); g.fillStyle = '#9a968c'; g.beginPath(); g.arc(cx, cz, 30 / mpp, 0, 6.283); g.fill(); }
  },
  cam: { x: 300, z: 1700, h: 10, lx: 0, lz: -1850, pitch0: -0.03 }, camOnGround: true, fovZoom: 6,
  extra(G, X) {
    const halls = [];
    SILOS.forEach(([x, z], i) => { const p = addProp('silo_pad', x, H(x, z) - 0.3, z, rr(0, 6), 1); halls.push(hardTarget('silo', p, x, z, i + 1));
      for (let k = 0; k < 12; k++) { const a = k / 12 * 6.283, fx = x + Math.cos(a) * 28, fz = z + Math.sin(a) * 28; addProp('fence', fx, H(fx, fz), fz, -a + Math.PI / 2, 1, { sx: 14.7 / 6 }); }
      addProp('guard_tower', x + 26, H(x + 26, z + 26), z + 26, rr(0, 6)); addProp('shed', x - 20, H(x - 20, z + 18), z + 18, rr(0, 6)); });
    for (let c = 0; c < 26; c++) { const gx = rr(-3800, 3800), gz = rr(-4200, 600); if (SILOS.some(([x, z]) => Math.hypot(x - gx, z - gz) < 180) || Math.hypot(gx - 300, gz - 1700) < 400) continue; for (let k = 0; k < ri(8, 22); k++) { const x = gx + rr(-70, 70), z = gz + rr(-70, 70); addProp('birch', x, H(x, z), z, rr(0, 6), rr(0.8, 1.3)); } }
    for (const [x, z] of [[-2000, -1700], [1900, -2600]]) { addProp('dish', x, H(x, z), z, rr(0, 6), 3); addProp('antenna', x + 14, H(x + 14, z), z, 0, 2.2); addProp('radar', x - 16, H(x - 16, z), z, 0, 1.6); }
    const parked = [['truck', -950, -1180], ['truck', 1000, -2320], ['apc', -150, -2620], ['tank', 1450, -1650]].map(([type, x, z]) => ({ type, x, z, ry: rr(0, 6) }));
    return { streets: [{ pts: SLOOP, w: 8, main: true }, { pts: SACC, w: 8, main: true }], paths: [{ pts: SACC.concat(SLOOP.slice(2)), s0: [0, 0.08], w: 1 }], parked, halls, portals: [] };
  },
  country: { villages: 0, trees: 0 },
});

/* 17. FIORDO: naval base in a fjord, frigates at anchor and submarine pens dug into the cliff */
const FJX = (z) => 420 * Math.sin(z / 1700) + 120 * Math.sin(z / 640 + 1.2), FJW = (z) => 360 + 70 * Math.sin(z / 900 + 0.4);
const fjS = (x, z) => Math.abs(x - FJX(z)) - FJW(z);
function fjordH(x, z) { const s = fjS(x, z), n = fbm(x / 1200, z / 1200, 4);
  if (s < 0) return Math.max(-38, s * 0.3) - 2.5; if (s < 50) return 2.5 + s * 0.02;
  return 3.5 + 112 * sstep(50, 175, s) + 520 * sstep(175, 1800, s) * (0.7 + 0.45 * n) + 25 * fbm(x / 300, z / 300, 3) * sstep(60, 300, s); }
const FROAD = (side) => { const p = []; for (let z = 5600; z >= -5600; z -= 40) p.push([FJX(z) + side * (FJW(z) + 30), z]); return p; };
const FW = FROAD(-1), FE = FROAD(1);
const FIORDO = makeMap({
  id: 'fiordo', relief: { rid: 45, gul: 6, ter: 0.12, step: 60 }, keep: [{ pts: FW, w: 9 }, { pts: FE, w: 9 }], name: 'Fiordo', seed: 191, water: true, theme: 'alpine', farms: 0, size: 12000,
  desc: 'Base navale nel fiordo, senza civili: fregate alla fonda e bacini per sottomarini scavati nella scogliera.',
  brief: 'Zona militare, nessun civile. Nel fiordo c’è una base navale: quattro fregate alla fonda e due bacini per sottomarini scavati nella roccia della sponda ovest, con gli ingressi sulla banchina.',
  env: E({ top: 0x5f86b4, hor: 0xc9d3dc, fog: 0xb9c6d0, fogD: 0.0001, sunDir: [0.55, 0.32, 0.45], hemiSky: 0xbccbe0, hemiGround: 0x6c7262, sunInt: 3.1, hazeCol: 0xa9b5bf, cloud: 0.5 }),
  weatherDefault: 'nuvoloso',
  mission: { total: 6, need: 2, ammo: 10, maxActive: 2, maxEsc: 8, interval: [20, 30], types: ['truck', 'apc', 'jeep'], objs: { veh: 2, ships: 3, halls: 2, portals: 2 }, hallLabel: 'Bacini sottomarini',
    hallHint: 'Le fregate sono nel fiordo (indicatore NAVI): un supersonico o uno Zircon le affonda con un colpo, i cruise e le GBU 500 con due. I bacini per sottomarini sono nella scogliera {W}, sotto circa 105 m di roccia: due GBU-57 nello stesso foro per ciascuno. Gli ingressi sono sulla banchina.' },
  arsenal: { tow: 14, mop: 4, gbu28: 4, kh22: 3, zircon: 2, cruise: 4, lgb: 4, mortar: 10, mg: 300 },
  life: { people: 0, cars: 0, enemies: 16, enemyFar: 4200 },
  pal: ['#c8c4bc', '#b8b4ac', '#d8d4cc', '#a8a49c'], trees: ['dead'],
  city: { cx: FJX(-2100) - FJW(-2100) - 650, cz: -2100, R: 170, blk: 60, st: 9, ave: 3, yard: '#8a8c84', sidewalk: '#9a9c94', district: () => 'industrial' },
  height: fjordH,
  ground(x, z) { const s = fjS(x, z), h = fjordH(x, z), n = fbm(x / 300, z / 300, 3);
    if (s < 0) return [62, 74, 76]; if (s < 50) return [128, 128, 124];
    const rock = mixc([104, 108, 112], [126, 128, 130], n), forest = mixc([58, 76, 52], [74, 90, 60], n);
    return mixc(mixc(rock, forest, sstep(160, 320, s) * (1 - sstep(300, 430, h)) * (0.6 + 0.4 * n)), [236, 240, 244], sstep(420, 560, h + 60 * n)); },
  postPaint(g, toPx, mpp) { strokePath(g, toPx, FW, 9 / mpp, '#6a6a66'); strokePath(g, toPx, FE, 9 / mpp, '#6a6a66'); },
  cam: { x: FJX(900) + FJW(900) + 650, z: 900, h: 10, lx: FJX(-2100) - 200, lz: -2100, pitch0: -0.07 }, camOnGround: true, fovZoom: 6,
  extra(G, X) {
    const halls = [], portals = [], ships = [];
    for (const [z, nm] of [[-1700, 'Bacino Nord'], [-2550, 'Bacino Sud']]) {
      const x = FJX(z) - FJW(z) - 210, y = H(x, z) - 105; halls.push({ x, z, y, cover: 105, R: 42, hp: 100, name: nm, short: nm, fem: false, kind: 'hall' });
      const px = FJX(z) - FJW(z) - 22; portals.push(addProp('ammo_bunker', px, H(px, z) - 1.2, z, Math.PI / 2, 2.2, { tag: 'portal' }));
      for (const dz of [-70, 70]) addProp('crane', FJX(z + dz) - FJW(z + dz) - 8, 2.5, z + dz, Math.PI / 2, 0.9);
      for (let k = 0; k < 12; k++) { const zz = z + rr(-150, 150), xx = FJX(zz) - FJW(zz) - rr(30, 45); addProp(pick(['container', 'generator', 'barrels', 'truck_civ']), xx, 2.6, zz, rr(0, 6), 1, { tint: 0x6a6c64 }); }
      const vx = x + 30, vz = z + 40; addProp('chimney', vx, H(vx, vz), vz, 0, 0.3); }
    for (const z of [-600, -1150, -2100, -2950]) { const x = FJX(z) + rr(-90, 90), dx = FJX(z + 10) - FJX(z - 10); ships.push(addProp('warship', x, -2, z, Math.atan2(dx, 20) + (rnd() < 0.5 ? Math.PI : 0), 1, { tag: 'ship' })); }
    for (let k = 0; k < 4; k++) { const z = -1950 - k * 40, x = FJX(z) - FJW(z) - 38; addProp('fuel_tank', x - 20, 2.5, z - 260, 0, 0.9); }
    for (const [x, z] of [[FJX(-3200) - FJW(-3200) - 900, -3200], [FJX(-900) + FJW(-900) + 1000, -900]]) { addProp('dish', x, H(x, z), z, rr(0, 6), 3); addProp('radar', x + 18, H(x + 18, z), z, 0, 1.8); }
    const parked = [['truck', FJX(-1500) - FJW(-1500) - 30, -1500], ['apc', FJX(-2300) - FJW(-2300) - 30, -2300]].map(([type, x, z]) => ({ type, x, z, ry: 0 }));
    return { streets: [{ pts: FW, w: 9, main: true }, { pts: FE, w: 9, main: true }], paths: [{ pts: FW.slice().reverse(), s0: [0, 0.1], w: 1 }, { pts: FW, s0: [0.4, 0.55], w: 1 }], targets: ships, parked, halls, portals };
  },
  country: { villages: 0, trees: 2200, fir: true, water: true, skip: (x, z) => fjS(x, z) < 70 || fjordH(x, z) > 430 },
});

/* 18. GHIACCIAIO: a command fortress under 220 m of granite; only a nuclear earth penetrator reaches it */
const GLX = (z) => 160 * Math.sin(z / 900);
const GROAD = (() => { const p = []; for (let x = 5600; x >= 0; x -= 40) p.push([x, -650 + 120 * Math.sin(x / 1100) - 0.04 * (5600 - x)]); for (let z = -650 - 224; z >= -1260; z -= 40) p.push([GLX(z) * 0.3, z]); return p; })();
function glacierH(x, z) { const m = Math.exp(-((x / 1700) ** 2 + ((z + 2900) / 1000) ** 2)), r = 1 - Math.abs(fbm(x / 700 + 4, z / 700, 4) * 2 - 1);
  return 900 + 60 * fbm(x / 1500, z / 1500, 3) + 1500 * m * (0.78 + 0.3 * r) + 700 * sstep(3600, 5800, Math.hypot(x, z + 600)) * (0.6 + 0.6 * fbm(x / 1300 + 3, z / 1300, 3)) + 70 * Math.exp(-((x + 700) ** 2 + (z - 1500) ** 2) / 250000); }
const GHIACCIAIO = makeMap({
  id: 'ghiacciaio', forest: 0, keep: [{ pts: GROAD, w: 9 }], name: 'Ghiacciaio', seed: 211, theme: 'alpine', farms: 0, size: 12000,
  desc: 'La fortezza sotto il ghiacciaio, senza civili: sale di comando a 220 m nel granito. Serve la B61 anti-bunker.',
  brief: 'Zona militare, nessun civile. Sotto la montagna c’è il comando strategico nemico: tre sale scavate a 220 m di profondità nel granito, quattro ingressi in galleria alla base del pendio e una caserma nella valle.',
  env: E({ top: 0x2e66b8, hor: 0xd6e2ee, fog: 0xd2dde8, fogD: 0.00006, sunDir: [-0.45, 0.5, 0.5], hemiSky: 0xd0e0f4, hemiGround: 0xc4cad2, sunInt: 3.6, hazeCol: 0xd6dfe8, cloud: 0.3 }),
  weatherDefault: 'sereno',
  mission: { total: 6, need: 2, ammo: 10, maxActive: 2, maxEsc: 8, interval: [18, 28], types: ['truck', 'apc', 'tank'], objs: { veh: 2, halls: 3, portals: 4 }, hallLabel: 'Sale di comando',
    hallHint: 'Le tre sale di comando sono {W}, sotto 220 m di granito: nessuna bomba convenzionale ci arriva e nemmeno un’atomica esplosa in superficie. Serve la B61-11 anti-bunker, che penetra la roccia ed esplode sottoterra: una per sala. Con DALL’ALTO il mirino si aggancia alla sala.' },
  arsenal: { tow: 12, b61: 4, icbm: 1, kinzhal: 4, mop: 2, cruise: 4, mortar: 10, mg: 300 },
  life: { people: 0, cars: 0, enemies: 18, enemyFar: 4200 },
  pal: ['#c8ccd0', '#b8bcc0', '#d8dce0'], trees: ['dead'],
  city: { cx: 0, cz: -700, R: 200, blk: 64, st: 10, ave: 3, yard: '#c8ced4', sidewalk: '#d0d6dc', district: () => 'industrial' },
  height: glacierH,
  ground(x, z) { const h = glacierH(x, z), n = fbm(x / 260, z / 260, 3), r = 1 - Math.abs(fbm(x / 700 + 4, z / 700, 4) * 2 - 1);
    const snow = mixc([226, 232, 240], [244, 247, 250], n), rock = mixc([92, 94, 100], [118, 120, 126], n), ice = [198, 216, 232];
    const g = mixc(snow, ice, sstep(260, 120, Math.abs(x - GLX(z))) * sstep(-3400, -2400, z) * sstep(-600, -1400, z) * 0.7);
    return mixc(g, rock, sstep(0.62, 0.82, r) * sstep(1150, 1500, h) * 0.85); },
  grassAt: () => [null, 0],
  postPaint(g, toPx, mpp) { strokePath(g, toPx, GROAD, 9 / mpp, '#9aa0a6'); for (const x of [-600, -200, 200, 600]) strokePath(g, toPx, [[0, -760], [x, -1310]], 7 / mpp, '#9aa0a6'); },
  cam: { x: -700, z: 1500, h: 10, lx: 0, lz: -2500, pitch0: -0.02 }, camOnGround: true, fovZoom: 6,
  extra(G, X) {
    const S = undergroundSite({ halls: [[-600, -2500, 220, 'Sala di comando Ovest'], [0, -2950, 220, 'Sala di comando Centro'], [600, -2550, 220, 'Sala di comando Est']], portals: [[-600, -1330, 0], [-200, -1300, 0], [200, -1300, 0], [600, -1330, 0]], radars: [[-1500, -2300], [1400, -2200], [0, -3700]] });
    for (const h of S.halls) h.short = 'Sala ' + h.name.split(' ').pop();
    for (let k = 0; k < 40; k++) { const a = k / 40 * 6.283, x = Math.cos(a) * 280, z = -700 + Math.sin(a) * 280; addProp('fence', x, H(x, z), z, -a + Math.PI / 2, 1, { sx: 44 / 6 }); }
    addProp('heli_mil', 320, H(320, -420), -420, 0, 1); addProp('heli_mil', 360, H(360, -440), -440, 0.4, 1);
    const parked = [['truck', -500, -900], ['apc', 400, -980], ['tank', 150, -560]].map(([type, x, z]) => ({ type, x, z, ry: rr(0, 6) }));
    return { streets: [{ pts: GROAD, w: 9, main: true }, ...[-600, -200, 200, 600].map((x) => ({ pts: [[0, -760], [x, -1310]], w: 7 }))], paths: [{ pts: GROAD, s0: [0, 0.1], w: 1 }], parked, halls: S.halls, portals: S.portals };
  },
  country: { villages: 0, trees: 500, fir: true, treeOk: (x, z) => glacierH(x, z) < 1150 },
});

/* ======================= 19-20. AT SEA: played from a warship and from an aircraft carrier ======================= */
const isle = (x, z, cx, cz, r, h) => h * Math.exp(-(((x - cx) / r) ** 2 + ((z - cz) / r) ** 2));
const OISL = [[-900, -2300, 380, 95], [-380, -2050, 170, 40], [1500, -3300, 300, 70], [-2600, -900, 220, 45], [2400, -600, 160, 30]];
function oceanH(x, z, isl, deep) { let h = 0; for (const [cx, cz, r, hh] of isl) h = Math.max(h, isle(x, z, cx, cz, r, hh) * (0.8 + 0.4 * fbm(x / 160 + cx, z / 160, 3))); return h > 6 ? h - 6 : -2 - (deep - 2) * sstep(6, 0.4, h) + 3 * fbm(x / 900, z / 900, 2); }
const OLOOP1 = catmull([[2600, -1400], [900, -1200], [-400, -1300], [-1700, -1700], [-2200, -2700], [-900, -3400], [900, -3000], [2400, -2300], [2600, -1400]], 25);
const OLOOP2 = catmull([[-3600, -400], [-1800, -300], [0, -500], [1800, -900], [3600, -1500]], 25);
function ownShip(kind, cam, back) { const a = Math.atan2(cam.lx - cam.x, cam.lz - cam.z), p = addProp(kind, cam.x - Math.sin(a) * back, kind === 'carrier' ? -4 : -2, cam.z - Math.cos(a) * back, a, kind === 'carrier' ? 1 : 1.25); p.own = true; return p; }
const OCEANO = makeMap({
  id: 'oceano', name: 'Oceano', seed: 223, water: true, seaDepth: 200, naval: true, theme: 'modern', farms: 0, size: 12000,
  desc: 'Mare aperto, giochi dal ponte di un cacciatorpediniere: una flotta nemica in navigazione e fregate alla fonda vicino a un’isola.',
  brief: 'Sei sul ponte di un cacciatorpediniere. Una formazione nemica di corvette e motovedette incrocia tra le isole e tre fregate sono alla fonda sotto l’isola principale. Usa il cannone navale, gli Harpoon che volano a pelo d’acqua e si agganciano alle navi, i siluri e i Tomahawk.',
  env: E({ top: 0x3c78c4, hor: 0xcfdbe4, fog: 0xc0cfd8, fogD: 0.00006, sunDir: [-0.4, 0.5, -0.55], hemiSky: 0xc4d6ec, hemiGround: 0x7a8a8c, sunInt: 3.6, hazeCol: 0xb8c8d4, cloud: 0.4 }),
  weatherDefault: 'sereno',
  mission: { total: 8, need: 4, ammo: 12, maxActive: 3, maxEsc: 8, interval: [16, 26], types: ['boat', 'boat', 'corvette', 'boat'], objs: { veh: 4, ships: 3 }, vehLabel: 'Navi in movimento' },
  arsenal: { tow: 10, navgun: 40, harpoon: 6, torpedo: 4, tomahawk: 3, air: 2, heli: 1, mg: 300 },
  life: { people: 0, cars: 0, enemies: 10, enemyFar: 4800 },
  pal: ['#c8c4bc', '#b8b4ac', '#d8d4cc'], trees: ['dead'],
  city: { cx: -900, cz: -2300, R: 120, blk: 50, st: 8, ave: 3, yard: '#8a8c84', sidewalk: '#9a9c94', district: (x, z) => oceanH(x, z, OISL, 200) > 8 ? 'industrial' : null },
  height: (x, z) => oceanH(x, z, OISL, 200),
  ground(x, z) { const h = oceanH(x, z, OISL, 200), n = fbm(x / 120, z / 120, 3); if (h < 0) return [40, 70, 84]; if (h < 4) return [196, 186, 160]; return mixc(mixc([98, 104, 90], [120, 118, 104], n), [70, 92, 58], sstep(20, 50, h) * 0.6); },
  postPaint() {},
  cam: { x: 0, z: 2200, h: 0, lx: -400, lz: -2000, pitch0: -0.02 }, camY: 24, fovZoom: 6,
  extra(G, X) {
    ownShip('warship', this.cam || { x: 0, z: 2200, lx: -400, lz: -2000 }, -5);
    const ships = []; for (const [x, z, a] of [[-700, -1720, 0.3], [-1300, -1850, -0.2], [-450, -1640, 1.2]]) ships.push(addProp('warship', x, -2, z, a, 1, { tag: 'ship' }));
    for (const [x, z] of [[-950, -2420], [-780, -2260], [1450, -3250]]) { addProp('radar', x, H(x, z), z, rr(0, 6), 1.8); addProp('antenna', x + 12, H(x + 12, z), z, 0, 2); }
    for (let k = 0; k < 6; k++) addProp('fuel_tank', -1050 + (k % 3) * 30, H(-1050, -2180), -2180 - Math.floor(k / 3) * 30, 0, 0.9);
    return { streets: [], paths: [{ pts: OLOOP1, s0: [0, 0.3], w: 2 }, { pts: OLOOP2, s0: [0, 0.2], w: 1 }], targets: ships, halls: [], portals: [] };
  },
  country: { villages: 0, trees: 0, water: true },
});
const AISL = [[0, -2600, 520, 120], [-1700, -1800, 300, 70], [1500, -1900, 260, 60], [-600, -1300, 150, 30], [2600, -3200, 320, 90], [-2800, -3300, 300, 80]];
const ALOOP = catmull([[3600, -700], [1800, -1000], [600, -1500], [-600, -1700], [-2200, -1200], [-3600, -800]], 25);
const ALOOP2 = catmull([[-3600, -2400], [-1800, -2500], [-1000, -3200], [1000, -3500], [2200, -2600], [3600, -2200]], 25);
const ARCIPELAGO = makeMap({
  id: 'arcipelago', name: 'Arcipelago', seed: 239, water: true, seaDepth: 120, naval: true, theme: 'modern', farms: 0, size: 12000,
  desc: 'Arcipelago fortificato, giochi dalla plancia di una portaerei: batterie costiere nei bunker, navi alla fonda, motovedette.',
  brief: 'Sei sulla plancia di una portaerei. Le isole sono una base navale nemica: batterie missilistiche costiere nei bunker sulle scogliere, navi da sbarco alla fonda e motovedette di pattuglia. Hai gli aerei imbarcati, gli elicotteri, i Tomahawk, gli Harpoon e il cannone.',
  env: E({ top: 0x4a84c8, hor: 0xd6dfe6, fog: 0xc8d4dc, fogD: 0.00007, sunDir: [0.45, 0.55, -0.4], hemiSky: 0xc6d6ea, hemiGround: 0x7a8a7c, sunInt: 3.7, hazeCol: 0xbccbd6, cloud: 0.35 }),
  weatherDefault: 'sereno',
  mission: { total: 8, need: 3, ammo: 12, maxActive: 3, maxEsc: 8, interval: [18, 28], types: ['boat', 'boat', 'corvette'], objs: { veh: 3, ships: 3, halls: 4 }, vehLabel: 'Navi in movimento', hallLabel: 'Batterie costiere',
    hallHint: 'Le batterie costiere sono nei bunker sulle scogliere {W} (cerchi gialli BATTERIA): servono Tomahawk, bombe degli aerei imbarcati, GBU o un Harpoon in pieno. Con DALL’ALTO il mirino si aggancia.' },
  arsenal: { tow: 10, navgun: 40, harpoon: 5, torpedo: 3, tomahawk: 6, lgb: 4, gbu28: 2, air: 3, heli: 2, mg: 300 },
  life: { people: 0, cars: 0, enemies: 18, enemyFar: 4800 },
  pal: ['#d8d0c0', '#c8c0b0', '#e0d8c8'], trees: ['dead'],
  city: { cx: 0, cz: -2600, R: 260, blk: 60, st: 9, ave: 3, yard: '#9a9a88', sidewalk: '#a8a898', district: (x, z) => oceanH(x, z, AISL, 120) > 12 ? 'industrial' : null },
  height: (x, z) => oceanH(x, z, AISL, 120),
  ground(x, z) { const h = oceanH(x, z, AISL, 120), n = fbm(x / 120, z / 120, 3); if (h < 0) return [40, 76, 86]; if (h < 4) return [210, 198, 168]; return mixc(mixc([108, 112, 92], [130, 126, 108], n), [76, 100, 60], sstep(25, 60, h) * 0.65); },
  postPaint() {},
  cam: { x: 300, z: 2400, h: 0, lx: 0, lz: -2400, pitch0: -0.02 }, camY: 36, fovZoom: 6,
  extra(G, X) {
    ownShip('carrier', { x: 300, z: 2400, lx: 0, lz: -2400 }, 30);
    const halls = []; let i = 1;
    for (const [cx, cz, r] of [[0, -2600, 520], [-1700, -1800, 300], [1500, -1900, 260], [2600, -3200, 320]]) { const a = Math.atan2(0 - cx, 2400 - cz), x = cx + Math.sin(a) * r * 0.55, z = cz + Math.cos(a) * r * 0.55, p = addProp('ammo_bunker', x, H(x, z) - 1, z, a, 1.4);
      const h = { x, z, y: H(x, z) + 2, R: 10, hp: 100, kind: 'battery', prop: p, fem: true, snapAll: true, cover: 0, note: 'bunker in cemento', need: 'Tomahawk, Harpoon, GBU o le bombe degli aerei', minPow: 3, hard: 0.8, penBonus: 1.4, name: 'Batteria ' + i, short: 'Batteria ' + i }; i++; halls.push(h);
      for (let k = 0; k < 2; k++) { const lx = x + rr(-30, 30), lz = z + rr(-30, 30); addProp('truck_civ', lx, H(lx, lz), lz, a, 1, { tint: 0x5a6048 }); } addProp('radar', x + 40, H(x + 40, z), z, 0, 1.6); }
    const ships = []; for (const [x, z, a] of [[-700, -2050, 0.4], [600, -2000, -0.3], [-1300, -2250, 1.1]]) ships.push(addProp('warship', x, -2, z, a, 0.9, { tag: 'ship' }));
    for (let k = 0; k < 8; k++) addProp('fuel_tank', 200 + (k % 4) * 30, H(200, -2450), -2450 - Math.floor(k / 4) * 30, 0, 0.9);
    for (let k = 0; k < 4; k++) addProp('crane', -200 + k * 60, H(-200 + k * 60, -2120), -2120, 0, 0.8);
    return { streets: [], paths: [{ pts: ALOOP, s0: [0, 0.3], w: 2 }, { pts: ALOOP2, s0: [0, 0.3], w: 1 }], targets: ships, halls, portals: [] };
  },
  country: { villages: 0, trees: 0, water: true },
});
export const MAPS2 = { oceano: OCEANO, arcipelago: ARCIPELAGO, deserto: DESERTO, steppa: STEPPA, fiordo: FIORDO, ghiacciaio: GHIACCIAIO, altopiano: ALTOPIANO, gola: GOLA, fronte: FRONTE, aeroporto: AEROPORTO, porto: PORTO, metropoli: METROPOLI, montagna: MONTAGNA, oasi: OASI, base: BASE, industria: INDUSTRIA, periferia: PERIFERIA };

/* ======================= custom maps =======================
   A new battlefield on demand: the player chooses the region of the world (which sets the houses, the trees, the crops, the sky and the colour
   of the ground), how built-up it is, how green, the water, the lie of the land and the enemy. Every press of the button draws a new seed. */
export const REGIONS = {
  euro: { name: 'Europa', theme: 'euro', pal: PAL_EU, trees: ['broad', 'poplar', 'olive', 'oak', 'broad', 'willow'], crops: ['wheat', 'maize', null], farms: 12, tpl: () => PERIFERIA, blk: 80, st: 12, ave: 4, yard: '#8e9670', side: '#a8a49a', fir: false, mud: false, types: ['jeep', 'truck', 'apc', 'tank', 'truck'], g0: [112, 128, 78], g1: [150, 140, 92], g2: [96, 110, 66] },
  arab: { name: 'Medio Oriente', theme: 'arab', pal: PAL_MED, trees: ['olive', 'dead'], crops: [null], farms: 4, tpl: () => OASI, blk: 60, st: 10, ave: 5, yard: '#c0a070', side: '#b89c70', fir: false, mud: true, dry: true, types: ['pickup', 'pickup', 'jeep', 'truck', 'apc'], g0: [214, 186, 140], g1: [196, 164, 118], g2: [170, 150, 104] },
  africa: { name: 'Africa', theme: 'africa', pal: PAL_MUD, trees: ['acacia', 'acacia', 'acacia', 'baobab'], crops: ['maize', null], farms: 6, tpl: () => BASE, blk: 70, st: 12, ave: 4, yard: '#b08a60', side: '#b09070', fir: false, mud: true, dry: true, types: ['pickup', 'jeep', 'truck', 'apc'], g0: [176, 150, 98], g1: [150, 138, 82], g2: [122, 128, 70] },
  siberia: { name: 'Russia', theme: 'siberia', pal: PAL_MOD, trees: ['poplar', 'dead', 'willow', 'larch'], crops: [null, 'wheat'], farms: 6, tpl: () => INDUSTRIA, blk: 90, st: 14, ave: 4, yard: '#8a8c80', side: '#9a9c94', fir: true, mud: false, types: ['jeep', 'truck', 'apc', 'tank', 'tank'], g0: [118, 124, 96], g1: [140, 138, 112], g2: [96, 106, 84] },
  alpine: { name: 'Alpi', theme: 'alpine', pal: PAL_EU, trees: ['poplar', 'broad', 'larch'], crops: [null], farms: 6, tpl: () => MONTAGNA, blk: 70, st: 10, ave: 4, yard: '#8a9a6a', side: '#a8a49a', fir: true, mud: false, types: ['jeep', 'truck', 'apc', 'tank'], g0: [104, 126, 72], g1: [126, 136, 86], g2: [86, 108, 60] },
  modern: { name: 'Città moderna', theme: 'modern', pal: PAL_MOD, trees: ['broad', 'poplar', 'oak'], crops: ['wheat', null], farms: 5, tpl: () => METROPOLI, blk: 96, st: 18, ave: 3, yard: '#9a9c8a', side: '#b0aea6', fir: false, mud: false, types: ['jeep', 'truck', 'apc', 'tank', 'truck'], g0: [118, 128, 86], g1: [140, 138, 100], g2: [100, 112, 72] },
};
export function customMap(P) {
  const RG = REGIONS[P.region] || REGIONS.euro, sd = P.seed | 0, B = clamp(P.build ?? 2, 0, 4), V = clamp(P.veg ?? 2, 0, 4);
  const ox = (sd * 7919) % 20011, oz = (sd * 104729) % 19997, N = (x, z, s, o = 3) => fbm((x + ox) / s, (z + oz) / s, o);
  const R = [170, 230, 520, 1050, 1600][B], a0 = ((sd * 2654435761) % 6283) / 1000, ca = Math.cos(a0), sa = Math.sin(a0);
  const camD = B >= 2 ? R * 0.8 + 430 : 520, cam = { x: -ca * camD, z: -sa * camD, h: B >= 4 ? 48 : B >= 3 ? 40 : 30, lx: 0, lz: 0, pitch0: B >= 3 ? -0.11 : -0.16 };
  const UV = (x, z) => [x * ca + z * sa, -x * sa + z * ca]; /* along the line of sight from the post through the town, and across it */
  const relief = { piana: 0, colline: 1, montagne: 2 }[P.terrain] ?? 1, water = P.water || 'none';
  const riverU = (v) => R * 1.0 + 380 + 190 * Math.sin(v / 800 + sd) + 80 * Math.sin(v / 300 + 2 * sd), lakeC = [R + 760, (sd % 2 ? 1 : -1) * (R * 0.5 + 320)], lakeR = 430 + R * 0.25;
  const coastU = (v) => R + 520 + 260 * Math.sin(v / 1300 + sd) + 90 * Math.sin(v / 420);
  // Bridges over the river. Every road that means to cross is led to a bridge set square to the stream; a bridge already standing within
  // half a kilometre is used again. Where a bridge stands there is no ford: the gravel bar gives way to deep water under the spans.
  const SITES = [], riverDu = (v) => 190 / 800 * Math.cos(v / 800 + sd) + 80 / 300 * Math.cos(v / 300 + 2 * sd), XZ = (u, v) => [u * ca - v * sa, u * sa + v * ca];
  const bridged = (v) => { for (const q of SITES) if (Math.abs(q.v - v) < 240) return true; return false; };
  const river = water !== 'fiume' ? null : {
    reset() { SITES.length = 0; },
    side(x, z) { const [u, v] = UV(x, z); return u > riverU(v) ? 1 : -1; },
    near(x, z) { const [u, v] = UV(x, z); return Math.abs(u - riverU(v)) - 58; }, // metres to the water's edge
    at(v, s0, hint) { // the bridge at v, for a road coming from bank s0: the points that lead it on, over and off
      let site = null; for (const q of SITES) if (Math.abs(q.v - v) < 520 && (!site || Math.abs(q.v - v) < Math.abs(site.v - v))) site = q;
      if (!site) { site = { v }; SITES.push(site); } v = site.v;
      const u = riverU(v), du = riverDu(v), nl = Math.hypot(1, du), nu = -s0 / nl, nv = s0 * du / nl; // square to the stream, pointing at the far bank
      let far = 210; if (hint) { const [hu, hv] = UV(hint[0], hint[1]); far = clamp(Math.abs((hu - u) * nu + (hv - v) * nv) - 50, 135, 210); }
      const P = (d) => XZ(u + nu * d, v + nv * d); return { a2: P(-far), a: P(-100), b: P(100), b2: P(210), site }; },
    cross(x0, z0, x1, z1, hint) { const s0 = this.side(x0, z0); let lo = 0, hi = 1; if (this.side(x1, z1) === s0) { const [u, v] = UV((x0 + x1) / 2, (z0 + z1) / 2); return this.at(v, s0, hint); }
      for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2; if (this.side(x0 + (x1 - x0) * m, z0 + (z1 - z0) * m) === s0) lo = m; else hi = m; }
      return this.at(UV(x0 + (x1 - x0) * lo, z0 + (z1 - z0) * lo)[1], s0, hint); },
    ensure(nodes, country) { const out = []; if (!nodes.length) return out; const want = B >= 1 ? 2 : 1;
      for (let guard = 0; SITES.length < want && guard < 3; guard++) { // the place in front of the town farthest from the bridges there are
        let bv = 0, bd = -1; for (const v of [0, -750, 750, -1350, 1350]) { const d = SITES.length ? Math.min(...SITES.map((q) => Math.abs(q.v - v))) : 1e6 - Math.abs(v); if (d > bd) { bd = d; bv = v; } }
        if (bd < 620) break; const [cx, cz] = XZ(riverU(bv), bv); let best = null, bs = 1e9; for (const p of nodes) { const d = Math.hypot(p[0] - cx, p[1] - cz); if (d < bs) { bs = d; best = p; } }
        const s0 = this.side(best[0], best[1]), c = this.at(bv, s0, best), ax = (c.b2[0] - c.a2[0]), az = (c.b2[1] - c.a2[1]), al = Math.hypot(ax, az) || 1;
        // on the far bank it joins the nearest road there, or runs on into the country
        let end = null, ed = 1300; for (const r of country) for (let i = 0; i < r.length; i += 4) { const q = r[i]; if (this.side(q[0], q[1]) === s0 || this.near(q[0], q[1]) < 90) continue; const d = Math.hypot(q[0] - c.b2[0], q[1] - c.b2[1]); if (d < ed && (q[0] - c.b2[0]) * ax + (q[1] - c.b2[1]) * az > 0) { ed = d; end = q; } }
        const ctrl = [best]; if (Math.hypot(best[0] - c.a2[0], best[1] - c.a2[1]) > 420) ctrl.push([(best[0] + c.a2[0]) / 2, (best[1] + c.a2[1]) / 2]);
        ctrl.push(c.a2, c.a, c.b, c.b2); if (end) { if (ed > 420) ctrl.push([(c.b2[0] + end[0]) / 2 + ax / al * 60, (c.b2[1] + end[1]) / 2 + az / al * 60]); ctrl.push(end); } else ctrl.push([c.b2[0] + ax / al * 420, c.b2[1] + az / al * 420], [c.b2[0] + ax / al * 800 - az / al * 120, c.b2[1] + az / al * 800 + ax / al * 120]);
        out.push(ctrl); }
      return out; },
  };
  function height(x, z) {
    const d = Math.hypot(x, z), flat = sstep(R * 0.85, R * 1.5 + 500, d); let h = 2 + 4 * N(x, z, 1800);
    if (relief >= 1) h += (70 * N(x, z, 1600, 4) + 18 * N(x, z, 450, 3)) * flat;
    if (relief >= 2) { const r = 1 - Math.abs(2 * N(x * 0.6, z * 0.6, 3400, 3) - 1); h += (200 + 560 * N(x + 5000, z + 2000, 1400, 4) + 110 * r * r) * sstep(R + 600, R + 3000, d); } /* broad massifs that rise gently over a couple of kilometres, not walls */
    const [u, v] = UV(x, z);
    if (water === 'fiume') { const b = Math.abs(u - riverU(v)) - 58;
      if (b < 0) { const fd = Math.abs((((v + sd * 37) % 1300) + 1300) % 1300 - 650), bed = b < -16 ? -6 : lerp(-6, 1, (b + 16) / 16); return fd < 40 && !bridged(v) ? lerp(0.62 + 0.1 * N(x * 9, z * 9, 60, 2), bed, sstep(20, 40, fd)) : bed; } /* ogni chilometro e poco più un guado: una barra di ghiaia a pelo d'acqua da una riva all'altra */
      h = 1 + (h - 1) * sstep(0, 240 + Math.max(0, h) * 2.5, b); }
    else if (water === 'lago') { const dl = Math.hypot(u - lakeC[0], v - lakeC[1]) - lakeR * (0.85 + 0.3 * N(u, v, 260, 2)); if (dl < -30) return Math.max(-14, -4 + dl * 0.04); if (dl < 0) return lerp(-4, 1.2, (dl + 30) / 30); h = 1.2 + (h - 1.2) * sstep(0, 200 + Math.max(0, h) * 2.5, dl); } /* the higher the ground, the longer the slope down to the shore: no cliffs round the water */
    else if (water === 'costa') { const c = u - coastU(v); if (c > 0) return Math.max(-60, 1 - c * 0.05); h = lerp(1.2, h, sstep(0, 260 + Math.max(0, h) * 2.5, -c)); }
    return h;
  }
  const dry = RG.dry || V === 0, greenK = [0.15, 0.4, 0.6, 0.8, 1][V];
  function ground(x, z) {
    const n = N(x, z, 520), f = h2(Math.floor(x / 150), Math.floor(z / 150)), h = height(x, z);
    let c = mixc(mixc(RG.g0, RG.g1, f), RG.g2, n * 0.6); c = mixc([196, 176, 132], c, dry ? greenK * 0.5 : greenK); /* little green: the ground shows through, tan and dusty */
    if (water !== 'none' && h < 3) c = mixc(c, [200, 186, 150], sstep(3, 1.2, h)); /* sand and mud along the water */
    return c;
  }
  const enemiesN = [0, 12, 28, 55][P.enemies ?? 1], vehN = [0, 6, 12, 20][P.vehicles ?? 1], civN = [0, 300, 1200, 2600][P.civ ?? 2] * (B >= 2 ? 1 : 0.25);
  const district = (x, z, d) => {
    if (height(x, z) < 2) return null; if (B === 0) return 'park'; if (B === 1) return h2(x, z) < 0.3 ? 'park' : 'villa';
    if (h2(x, z) < 0.04) return 'square'; if (RG.theme !== 'arab' && h2(x + 1, z) < 0.03) return 'sport'; if (h2(x + 9, z) < 0.035) return 'market'; if (N(x, z, 700, 2) > 0.7 - V * 0.02) return 'park';
    const k = d / R;
    if (RG.theme === 'modern') return k < (B >= 4 ? 0.32 : B >= 3 ? 0.24 : 0) ? 'tower' : k < 0.6 ? 'mid' : 'villa';
    if (RG.theme === 'arab') return B >= 4 && k < 0.22 ? 'mid' : k < 0.55 ? 'mud' : 'low';
    if (RG.theme === 'siberia') return h2(x + 3, z) < 0.07 ? 'industrial' : B >= 3 && k < 0.6 ? 'mid' : 'low';
    if (RG.theme === 'africa') return k < 0.35 ? 'low' : 'villa';
    return B >= 3 && k < 0.3 ? 'mid' : k < 0.6 ? 'low' : 'villa';
  };
  const objs = {}; if (vehN) objs.veh = Math.ceil(vehN * 0.6); if (enemiesN) objs.enemy = Math.round(enemiesN * 0.6); if (P.depot) objs.depot = 1;
  const tpl = RG.tpl(), envT = tpl.env0 || tpl.env, labels = { none: 'senza acqua', fiume: 'fiume', lago: 'lago', costa: 'costa' };
  const parts = [RG.name, { piana: 'pianura', colline: 'colline', montagne: 'montagne' }[P.terrain] || 'colline', labels[water], ['aperta campagna', 'villaggi', 'cittadina', 'città', 'metropoli'][B]];
  const dU = B >= 2 ? R * 0.45 : 700, dV = B >= 2 ? R * 0.55 : 260, dep = [ca * dU - sa * dV * (sd % 2 ? 1 : -1), sa * dU + ca * dV * (sd % 2 ? 1 : -1)];
  const o = {
    id: 'custom', custom: true, name: 'Mappa personalizzata', seed: 5000 + (sd % 90000), theme: RG.theme, farms: Math.round(RG.farms * (V ? 1 : 0.3) * (B ? 1 : 0.6)), crops: RG.crops, grassKind: dry ? 'dry' : undefined, warp: RG.theme === 'modern' ? 6 : 18, roads: B >= 2 ? 6 : 4,
    water: water !== 'none', waterKind: water, forest: [0, 0.1, 0.3, 0.5, 0.7][V] * (RG.dry ? 0.25 : 1), alt: relief >= 2 ? [480, 760, RG.dry ? 1e9 : 1020, RG.dry ? 1e9 : 1250] : undefined, weatherDefault: tpl.weatherDefault,
    desc: parts.join(' · '),
    brief: 'Dalla torre di osservazione' + (B >= 2 ? ' fuori città' : '') + ': ' + [enemiesN ? 'elimina i fucilieri nemici' : '', vehN ? 'ferma i mezzi' : '', P.depot ? 'fai saltare il deposito di munizioni' : ''].filter(Boolean).join(', ') + (enemiesN || vehN || P.depot ? '.' : ' nessun obiettivo: è un campo libero.') + ' Codice mappa ' + sd + '.',
    env: Object.assign({}, envT), pal: RG.pal, trees: RG.trees, maxF: B >= 4 ? 34 : B >= 3 ? 18 : 6,
    mission: { total: vehN, need: Math.ceil(vehN * 0.6), ammo: 14, maxActive: vehN > 12 ? 4 : 3, maxEsc: Math.max(3, Math.round(vehN * 0.4)), interval: [9, 16], types: RG.types, objs },
    arsenal: { tow: 20, javelin: 8, mg: 600, sniper: 40, agl: 120, rpg: 10, mortar: 20, howitzer: 10, cruise: 3, lgb: 2, cluster: 2 },
    life: { people: Math.round(civN), cars: Math.round(civN * 0.4), enemies: enemiesN, enemyNear: 250, enemyFar: R + 1800, pop: P.civ ? [150, 1400, 24000, 210000, 950000][B] * [0, 0.3, 1, 1.4][P.civ] : 1, groups: [0, 3, 7, 12][P.enemies ?? 1], groupFar: R + 2600 },
    city: { cx: 0, cz: 0, R, blk: RG.blk, st: RG.st, ave: RG.ave, yard: RG.yard, sidewalk: RG.side, district, organic: true, river },
    height, ground, cam, depots: P.depot ? [[dep[0], dep[1], 50]] : [],
    hedge: { hedgeR: P.hedgeR || 3600, rich: true, hedgeK: P.hedge ?? 1 }, rich: true, lone: P.lone,
    country: { villages: P.vil ?? [0, 9, 10, 14, 18][B], trees: [0, 500, 1800, 3800, 7000][V], water: water !== 'none', fir: RG.fir && V >= 2, mud: RG.mud },

    extra(G, X) { // the roads the enemy columns drive along: the town's avenues and the country roads, kept out of the water; a road of its own if there is none
      const lim = 6000 - 80, run = (c) => { let best = [], cur = []; for (const q of c) { if (Math.abs(q[0]) < lim && Math.abs(q[1]) < lim && height(q[0], q[1]) > 1.2) cur.push(q); else { if (cur.length > best.length) best = cur; cur = []; } } return cur.length > best.length ? cur : best; };
      let paths = avenuePaths(X.L, X.cam); const pc = (X.L.country || []).map(run).filter((c) => c.length > 10).map((c) => ({ pts: c.slice().reverse(), s0: [0, 0.15], w: 1 })); paths = paths.concat(pc.slice(0, paths.length ? 3 : 6));
      let streets; if (!paths.length) { const pts = []; for (let k = -40; k <= 40; k++) { const u = k * 120, vv = 300 + 140 * Math.sin(k / 5); pts.push([u * ca - vv * sa, u * sa + vv * ca]); } const r2 = run(pts); if (r2.length > 4) { streets = [{ pts: r2, w: 9, main: true }]; paths = [{ pts: r2, s0: [0, 0.2], w: 1 }]; } }
      return { paths: paths.length ? paths : undefined, streets };
    },
  };
  const M = makeMap(o); M.custom = true; M.params = Object.assign({}, P); return M;
}
