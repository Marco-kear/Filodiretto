// maps.js — the three battlefields, populated with destructible buildings and props
import { THREE, V3, W, mkCanvas, fbm, h2, rr, ri, rnd, pick, clamp, lerp, sstep, seed, stdMat, Q } from './engine.js';
import { addBuilding, addProp, SPECIES } from './world.js';

/* ---------- shared helpers ---------- */
function noisePaint(g, TW, size, S, colorAt) {
  const c = mkCanvas(size, size), cg = c.getContext('2d'), im = cg.createImageData(size, size), d = im.data;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const wx = (x + 0.5) / size * S - S / 2, wz = (y + 0.5) / size * S - S / 2;
    const [r, gg, b] = colorAt(wx, wz); const i = (y * size + x) * 4; d[i] = r; d[i + 1] = gg; d[i + 2] = b; d[i + 3] = 255;
  }
  cg.putImageData(im, 0, 0); g.imageSmoothingEnabled = true; g.drawImage(c, 0, 0, TW, TW);
}
const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
function strokePath(g, toPx, pts, widthPx, color) {
  g.strokeStyle = color; g.lineWidth = widthPx; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath();
  pts.forEach(([x, z], i) => { const [px, py] = toPx(x, z); i ? g.lineTo(px, py) : g.moveTo(px, py); }); g.stroke();
}
function catmull(ctrl, step = 15) {
  const out = [];
  for (let i = 0; i < ctrl.length - 1; i++) {
    const p0 = ctrl[Math.max(0, i - 1)], p1 = ctrl[i], p2 = ctrl[i + 1], p3 = ctrl[Math.min(ctrl.length - 1, i + 2)];
    const L = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), n = Math.max(2, Math.ceil(L / step));
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(ctrl[ctrl.length - 1]); return out;
}
export function distToPolyline(x, z, pts) {
  let best = 1e9;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / L2, 0, 1); const ex = ax + dx * t - x, ez = az + dz * t - z;
    const d = ex * ex + ez * ez; if (d < best) best = d;
  }
  return Math.sqrt(best);
}
const H = (x, z) => W.H(x, z);
const veg = (p) => rnd() < p * Q.veg;
// roof furniture on a building
function roofKit(b, x, z, w, d, top, near) {
  const P = (type, s = 1, o = {}) => { const px = x + rr(-0.32, 0.32) * w, pz = z + rr(-0.32, 0.32) * d; return addProp(type, px, top, pz, ri(0, 3) * Math.PI / 2 + rr(-0.1, 0.1), s, Object.assign({ parent: b }, o)); };
  const k = near ? 1 : 0.35;
  if (rnd() < 0.42 * k) P('roof_tank', rr(0.85, 1.15));
  if (rnd() < 0.5 * k) P('ac_unit');
  if (rnd() < 0.22 * k) P('dish', rr(0.8, 1.3));
  if (rnd() < 0.1 * k) P('antenna', rr(0.6, 1.2));
  if (rnd() < 0.12 * k) P('solar');
  if (rnd() < 0.18 * k && b.floors >= 2) P('stairhouse', 1, { tint: b.col.getHex() });
}

// weighted pick
const wpick = (arr) => { let t = 0; for (const [, w] of arr) t += w; let r = rnd() * t; for (const [v, w] of arr) { r -= w; if (r <= 0) return v; } return arr[0][0]; };
// detailed tree near the camera, simple crown far away (level of detail is fixed because the camera does not move)
export function plantTree(x, z, h, sp, camX, camZ, tint) {
  if (!veg(1)) return;
  const near = Math.hypot(x - camX, z - camZ) < Q.lod;
  if (near) { const S = SPECIES[sp], wf = sp === 'poplar' ? rr(0.45, 0.6) : sp === 'acacia' ? rr(1.0, 1.25) : rr(0.8, 1.05); addProp('tree_' + sp, x, H(x, z) - 0.1, z, rr(0, 6.28), 1, { sx: h * wf, sy: h, sz: h * wf * rr(0.9, 1.1) }); }
  else addProp('tree', x, H(x, z), z, rr(0, 6.28), h * (sp === 'poplar' ? 0.22 : 0.42), { sy: h, tint: tint ?? new THREE.Color(pick(['#55603a', '#4b5633', '#606a3e', '#46512f', '#5d6b3c'])).getHex() });
}
// one plot of the city: an architectural archetype x facade style x colour x floors => thousands of different houses
const PALC = ['#d8c7a6', '#c9b591', '#bba783', '#dfd4bd', '#b9a27e', '#cdb99a', '#a89779', '#e2dccf', '#a99678', '#c8b392', '#9d9488', '#b8b0a4', '#e8e2d6', '#d9c2a8', '#c4b8a8', '#d6cdb6', '#bfa58a', '#e0d0b8'];
let CUR_PAL = PALC;
export function setPalette(p) { CUR_PAL = p || PALC; }
function cityPlot(px, pz, w, d, floors, near, roofKitFn) {
  const col = pick(CUR_PAL), style = wpick([[0, 3], [1, 3], [2, floors > 3 ? 4 : 1], [3, 3]]);
  const arch = wpick([['box', 26], ['setback', 18], ['L', 12], ['tower', floors > 3 ? 10 : 2], ['apart', 14], ['shop', 9], ['dome', 4], ['court', w > 18 && d > 18 ? 7 : 0]]);
  const B = (x, z, ww, dd, hh, o = {}) => { const b = addBuilding(x, z, ww, dd, hh, o.col || col, 'city', Object.assign({ style }, o)); roofKitFn(b, x, z, ww, dd, b.y + b.h, near); return b; };
  const h = floors * 3.2;
  if (arch === 'box') return B(px, pz, w, d, h);
  if (arch === 'setback') { const b1 = addBuilding(px, pz, w, d, h, col, 'city', { style, parapet: true }); const w2 = w * rr(0.45, 0.72), d2 = d * rr(0.45, 0.72), x2 = px + rr(-1, 1) * (w - w2) / 2, z2 = pz + rr(-1, 1) * (d - d2) / 2; const b2 = addBuilding(x2, z2, w2, d2, ri(1, 2) * 3.2, rnd() < 0.5 ? col : pick(PALC), 'city', { style, y: b1.y + b1.h, parentB: b1 }); roofKitFn(b2, x2, z2, w2, d2, b2.y + b2.h, near); return b1; }
  if (arch === 'L') { const d1 = d * rr(0.45, 0.6), w2 = w * rr(0.35, 0.5); const s = rnd() < 0.5 ? -1 : 1; B(px, pz - d / 2 + d1 / 2, w, d1, h); return B(px + s * (w - w2) / 2, pz + d1 / 2, w2, d - d1, Math.max(3.2, h - 3.2 * ri(0, 1))); }
  if (arch === 'tower') { const tw = Math.min(w, rr(12, 17)), td = Math.min(d, rr(12, 17)), tf = ri(6, 10); const b1 = B(px, pz, tw, td, tf * 3.2, { style: rnd() < 0.6 ? 2 : 0 }); const b2 = addBuilding(px, pz, tw * 0.5, td * 0.5, 3.2, col, 'city', { style: b1.style, y: b1.y + b1.h, parentB: b1 }); if (near) addProp('antenna', px, b2.y + b2.h, pz, 0, 1.4, { parent: b2 }); return b1; }
  if (arch === 'apart') {
    const af = Math.max(3, floors), b = B(px, pz, w, d, af * 3.2, { style: rnd() < 0.5 ? 0 : 2 });
    if (near) for (let k = 1; k < af; k++) for (let x = -w / 2 + 2.5; x < w / 2 - 2; x += 4) { if (rnd() < 0.55) addProp('balcony', px + x, b.y + 0.6 + k * 3.2, pz + d / 2 + 0.65, 0, 1, { parent: b }); if (rnd() < 0.35) addProp('balcony', px + x, b.y + 0.6 + k * 3.2, pz - d / 2 - 0.65, Math.PI, 1, { parent: b }); }
    return b;
  }
  if (arch === 'shop') { const b = B(px, pz, w, d, Math.min(h, 6.4), { style: 0 }); if (near) for (let x = -w / 2 + 2.2; x < w / 2 - 2; x += 4.4) if (rnd() < 0.6) addProp('market_awning', px + x, b.y + 3.2, pz + d / 2, Math.PI, 1, { parent: b }); return b; }
  if (arch === 'dome') { const b = B(px, pz, w, d, Math.min(h, 6.4), { style: 1 }); addProp('dome', px, b.y + b.h - 0.3, pz, 0, Math.min(w, d) / 13 * 0.75, { parent: b, tint: pick([0xe8e2d4, 0x3f8a7a, 0x4a7ab0, 0xd8c8a0]) }); return b; }
  // courtyard: four wings around an open yard with a tree
  const t = rr(5, 7), hh = ri(1, 2) * 3.2;
  B(px, pz - d / 2 + t / 2, w, t, hh); B(px, pz + d / 2 - t / 2, w, t, hh); B(px - w / 2 + t / 2, pz, t, d - 2 * t, hh); const b = B(px + w / 2 - t / 2, pz, t, d - 2 * t, hh);
  if (veg(1)) addProp('palm', px, H(px, pz), pz, rr(0, 6), rr(1, 1.3), { sy: rr(7, 11) });
  return b;
}

/* =========================================================================
   MAP 1 — FIUME: torre sopra una città desertica sul fiume
   ========================================================================= */
const rx = (z) => 330 * Math.sin(z / 1050 + 0.4) + 110 * Math.sin(z / 420 + 1.3);
const rw = (z) => 250 + 50 * Math.sin(z / 500 + 0.7);
const bankD = (x, z) => Math.abs(x - rx(z)) - rw(z) / 2;
const BLK = 84, ST = 14;
const BRIDGES = [504, -420, -1512];
const CAM1 = (() => { const z = 1500, x = rx(z) + rw(z) / 2 + 120; return { x, z }; })();
const DEPOT = (() => { const z = -1250, x = rx(z) - rw(z) / 2 - 230; return { x, z }; })();
const MOSQUES = [[2, -6], [-4, -12], [5, -15], [-2, -3], [7, -9], [-6, -20], [3, -24]];
function block1(gx, gz) {
  const x0 = gx * BLK + ST / 2, x1 = (gx + 1) * BLK - ST / 2, z0 = gz * BLK + ST / 2, z1 = (gz + 1) * BLK - ST / 2;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  if (cz > 1380 || cz < -3400 || Math.abs(cx) > 2900) return { t: 'none', cx, cz };
  const dmin = Math.min(bankD(x0, z0), bankD(x1, z0), bankD(x0, z1), bankD(x1, z1), bankD(cx, cz));
  if (dmin < 46) return { t: 'none', cx, cz };
  const dc = Math.hypot(cx - CAM1.x, cz - CAM1.z);
  if (dc < 120) return { t: 'none', cx, cz };
  if (Math.hypot(cx - DEPOT.x, cz - DEPOT.z) < 150) return { t: 'none', cx, cz };
  const dcen = bankD(cx, cz);
  const fieldN = fbm(cx / 520 + 3, cz / 520 - 7, 3);
  if (fieldN > 0.63 && dcen < 1100) return { t: 'field', cx, cz, x0, x1, z0, z1, dc };
  let dens = 1.15 - dcen / 2600 + (fbm(cx / 420, cz / 420) - 0.5) * 0.8;
  dens *= sstep(5600, 3200, dc);
  return { t: h2(gx + 500, gz + 500) < dens ? 'city' : 'empty', cx, cz, x0, x1, z0, z1, dcen, dc };
}
const ROAD_E = (z) => rx(z) + rw(z) / 2 + 22, ROAD_W = (z) => rx(z) - rw(z) / 2 - 22;
function sampleZ(fx, z0, z1, step = 20) { const out = []; const n = Math.ceil(Math.abs(z1 - z0) / step); for (let i = 0; i <= n; i++) { const z = z0 + (z1 - z0) * i / n; out.push([fx(z), z]); } return out; }
let SPANS1 = [];

export const FIUME = {
  id: 'fiume', name: 'Fiume', relief: false, rock: false, size: 7000, seg: 320, texSize: 2048, texHi: true, far: 30000,
  env: {
    top: 0x4f86c9, hor: 0xd2d9dc, sunCol: 0xfff0d8, cloud: 0.46, cloudCol: 0xffffff, cloudDark: 0x8e98a4, cloudScale: 1, stars: 0, sunDisk: 1,
    sunDir: [-0.5, 0.62, -0.38], sunInt: 3.4, sunColor: 0xfff1de, hemiSky: 0xbcd3ea, hemiGround: 0xb59d78, hemiInt: 0.75,
    fog: 0xc8ccc8, fogD: 0.00024, hazeCol: 0x9a8f80, envInt: 0.5, exposure: 0.95,
  },
  weapon: 'tow2', reticle: 'a', fovZoom: 5.5, maxRange: 3750,
  mission: { objs: { veh: 8, enemy: 5 }, total: 14, need: 8, ammo: 14, maxActive: 4, maxEsc: 5, interval: [4, 8], types: ['pickup', 'pickup', 'pickup', 'jeep', 'jeep', 'truck', 'truck', 'apc', 'apc', 'tank'] },
  brief: 'Torre sul fiume. Colpisci i veicoli lungo le rive e sui ponti. Tutto è distruttibile: palazzi, ponti, palme, auto. Bonus: il deposito di carburante sulla riva ovest.',
  height(x, z) {
    const d = bankD(x, z);
    let base = 5 + 6 * fbm(x / 700, z / 700, 3);
    base += 40 * sstep(2300, 3400, Math.abs(x - rx(z))) * fbm(x / 600 + 9, z / 600, 3);
    if (d < -10) return -6.5;
    if (d < 0) return lerp(-6.5, 2.6, (d + 10) / 10);
    return lerp(2.6, base, sstep(0, 260, d));
  },
  groundY(x, z) {
    for (const sp of SPANS1) if (Math.abs(z - sp.z) < 7.2 && Math.abs(x - sp.x) < sp.L / 2) return sp.p.st >= 2 ? -20 : 3.6;
    return W.H(x, z);
  },
  paint(g, TW, toPx, mpp) {
    const S = this.size;
    noisePaint(g, TW, 768, S, (x, z) => {
      const n = fbm(x / 900, z / 900, 3), n2 = fbm(x / 160 + 4, z / 160, 2);
      let c = mixc([170, 146, 108], [196, 174, 136], n); c = mixc(c, [182, 165, 132], n2 * 0.4);
      const d = bankD(x, z);
      if (d < 0) c = [70, 72, 58];
      else if (d < 160) c = mixc([104, 104, 68], c, sstep(6, 160, d) * 0.75 + 0.25 * n2);
      const far = Math.abs(x - rx(z)); if (far > 2200) c = mixc(c, [200, 180, 146], sstep(2200, 3200, far));
      return c;
    });
    for (let gz = -42; gz <= 17; gz++) for (let gx = -35; gx <= 35; gx++) {
      const b = block1(gx, gz); if (b.t === 'none' || b.t === 'empty') continue;
      const [ax, az] = toPx(b.x0 - ST / 2, b.z0 - ST / 2), [bx, bz] = toPx(b.x1 + ST / 2, b.z1 + ST / 2);
      g.fillStyle = 'rgba(120,112,98,0.95)'; g.fillRect(ax, az, bx - ax, bz - az);
      const [sx0, sz0] = toPx(b.x0 - 2, b.z0 - 2), [sx1, sz1] = toPx(b.x1 + 2, b.z1 + 2); g.fillStyle = 'rgba(176,166,146,0.9)'; g.fillRect(sx0, sz0, sx1 - sx0, sz1 - sz0);
      const [cx0, cz0] = toPx(b.x0, b.z0), [cx1, cz1] = toPx(b.x1, b.z1);
      if (b.t === 'field') {
        g.fillStyle = h2(gx, gz) > 0.5 ? '#66693f' : '#7a7548'; g.fillRect(cx0, cz0, cx1 - cx0, cz1 - cz0);
        g.strokeStyle = 'rgba(60,62,35,0.5)'; g.lineWidth = 0.8;
        for (let k = 1; k < 8; k++) { const y = cz0 + (cz1 - cz0) * k / 8; g.beginPath(); g.moveTo(cx0, y); g.lineTo(cx1, y); g.stroke(); }
      } else { g.fillStyle = h2(gx + 3, gz) > 0.7 ? 'rgba(98,102,66,0.95)' : 'rgba(132,120,98,0.95)'; g.fillRect(cx0, cz0, cx1 - cx0, cz1 - cz0); }
    }
    for (const f of [ROAD_E, ROAD_W]) { strokePath(g, toPx, sampleZ(f, -3300, 1500), 12 / mpp, '#8f877a'); strokePath(g, toPx, sampleZ(f, -3300, 1500), 9 / mpp, '#5d5a54'); }
    g.setLineDash([3 / mpp, 4 / mpp]); for (const f of [ROAD_E, ROAD_W]) strokePath(g, toPx, sampleZ(f, -3300, 1500), 0.3 / mpp + 0.4, '#d8d2c0'); g.setLineDash([]);
    for (const zb of BRIDGES) strokePath(g, toPx, [[ROAD_W(zb), zb], [ROAD_E(zb), zb]], 10 / mpp, '#5d5a54');
    const [dx, dz] = toPx(DEPOT.x, DEPOT.z); g.fillStyle = '#8e8679'; g.fillRect(dx - 80 / mpp, dz - 70 / mpp, 160 / mpp, 140 / mpp);
  },
  build(G) {
    const { group } = G;
    seed(11); const PLZ = [];
    SPANS1 = [];
    const PAL = ['#d8c7a6', '#c9b591', '#bba783', '#dfd4bd', '#b9a27e', '#cdb99a', '#a89779', '#e2dccf', '#a99678', '#c8b392', '#9d9488', '#b8b0a4'];
    const CARS = ['sedan', 'sedan', 'hatch', 'hatch', 'van', 'pickup_civ'];
    const mosqueSet = new Set(MOSQUES.map(([a, b]) => a + ',' + b));
    const B = (x, z, w, d, h, col, near) => { const b = addBuilding(x, z, w, d, h, col, 'city', { style: ri(0, 3) }); roofKit(b, x, z, w, d, b.y + b.h, near); return b; };
    for (let gz = -42; gz <= 17; gz++) for (let gx = -35; gx <= 35; gx++) {
      const b = block1(gx, gz); const near = b.dc !== undefined && b.dc < 2600;
      if (b.t === 'field') {
        for (let x = b.x0 + 4; x < b.x1 - 2; x += 8) for (let z = b.z0 + 4; z < b.z1 - 2; z += 8) if (veg(0.8)) { const px = x + rr(-1.5, 1.5), pz = z + rr(-1.5, 1.5); addProp('palm', px, H(px, pz) - 0.2, pz, rr(0, 6.28), rr(1.1, 1.5), { sy: rr(7, 13) }); }
        if (rnd() < 0.3) addProp('shed', b.x0 + 6, H(b.x0 + 6, b.z0 + 5), b.z0 + 5, rr(0, 3));
        if (rnd() < 0.2) addProp('tractor', b.x1 - 6, H(b.x1 - 6, b.z1 - 6), b.z1 - 6, rr(0, 6));
        continue;
      }
      if (b.t === 'empty' && near && b.dcen < 1700 && h2(gx * 5 + 1, gz * 3 - 2) < 0.16 && PLZ.filter((p) => p.kind === 'sport').length < 6) {
        const y = H(b.cx, b.cz); addProp('pitch', b.cx, y, b.cz, 0, 1, { sx: 0.6, sy: 1, sz: 0.6 }); addProp('goal', b.cx, y, b.cz + 30, Math.PI, 0.8); addProp('goal', b.cx, y, b.cz - 30, 0, 0.8);
        const side = h2(gx, gz) < 0.5 ? 1 : -1, sx = b.cx + side * 27.5; addProp('stands', sx, y, b.cz, side * Math.PI / 2, 1);
        PLZ.push({ kind: 'sport', x: b.cx, z: b.cz, w: 38, d: 60, stands: [{ x: sx, z: b.cz, side }] }); continue;
      }
      if (b.t === 'empty' && near && h2(gx * 7, gz * 11) < 0.12) { addProp('fountain', b.cx, H(b.cx, b.cz), b.cz); for (let k = 0; k < 6; k++) { const x = b.cx + rr(-28, 28), z = b.cz + rr(-28, 28); if (Math.hypot(x - b.cx, z - b.cz) > 10) addProp('palm', x, H(x, z), z, rr(0, 6), rr(1, 1.3), { sy: rr(7, 11) }); } PLZ.push({ kind: 'square', x: b.cx, z: b.cz, r: 30 }); continue; }
      if (b.t === 'empty') {
        for (let k = 0; k < ri(0, 3); k++) { const x = b.cx + rr(-25, 25), z = b.cz + rr(-25, 25); B(x, z, rr(7, 14), rr(7, 14), rr(3.2, 6.8), pick(PAL), near); }
        if (veg(0.4)) for (let k = 0; k < ri(1, 4); k++) { const x = b.cx + rr(-30, 30), z = b.cz + rr(-30, 30); addProp('bush', x, H(x, z), z, rr(0, 6), rr(0.8, 1.5)); }
        continue;
      }
      if (b.t !== 'city') continue;
      if (mosqueSet.has(gx + ',' + gz) || (near && h2(gx * 3, gz * 7) < 0.012)) {
        const mb = addBuilding(b.cx, b.cz, 30, 30, 7, '#e4dccb', 'city', { parapet: true });
        addProp('dome', b.cx, mb.y + mb.h - 0.4, b.cz, 0, 1.25, { tint: pick([0x3f8a7a, 0x4a7ab0, 0xc8a040]), parent: mb });
        addProp('minaret', b.x1 - 4, H(b.x1 - 4, b.z0 + 4), b.z0 + 4, 0, rr(0.9, 1.2));
        PLZ.push({ kind: 'square', x: b.cx, z: b.cz + 25, r: 20 });
        continue;
      }
      const market = near && b.dcen < 700 && h2(gx + 11, gz - 3) < 0.11;
      if (market) {
        for (let i = 0; i < 10; i++) { const x = lerp(b.x0 + 3, b.x1 - 3, (i % 5) / 4), z = i < 5 ? b.z0 + 8 : b.z1 - 8; addProp('stall', x, H(x, z), z, i < 5 ? 0 : Math.PI); }
        for (let i = 0; i < 6; i++) { const x = b.cx + rr(-25, 25), z = b.cz + rr(-12, 12); addProp(pick(['crates', 'barrels', 'gas_cyl', 'kiosk', 'generator']), x, H(x, z), z, rr(0, 6)); }
        PLZ.push({ kind: 'market', x: b.cx, z: b.cz, r: 32 });
        continue;
      }
      const nx = ri(2, 3), nz = ri(2, 3), pw = (b.x1 - b.x0) / nx, pd = (b.z1 - b.z0) / nz;
      const tall = b.dcen < 500 ? 1.4 : 1;
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
        const px = b.x0 + pw * (i + 0.5), pz = b.z0 + pd * (j + 0.5);
        if (rnd() < 0.1) { for (let k = 0; k < ri(1, 3); k++) { const x = px + rr(-pw / 3, pw / 3), z = pz + rr(-pd / 3, pd / 3); if (veg(1)) addProp('palm', x, H(x, z), z, rr(0, 6.28), rr(1.0, 1.4), { sy: rr(7, 12) }); } if (rnd() < 0.3) addProp(pick(['tent', 'generator', 'crates', 'container']), px, H(px, pz), pz, rr(0, 6)); continue; }
        const w = Math.max(6, pw - rr(1, 5)), d = Math.max(6, pd - rr(1, 5));
        const fr = rnd(); const floors = fr < 0.3 ? 1 : fr < 0.72 ? 2 : fr < 0.9 ? 3 : fr < 0.975 ? 4 : 7;
        const bx = px + rr(-1, 1), bz = pz + rr(-1, 1);
        cityPlot(bx, bz, w, d, Math.round(floors * tall), near, roofKit);
        if (near && rnd() < 0.06) plantTree(bx + w / 2 + 2, bz + d / 2 + 2, rr(7, 11), pick(['broad', 'euca', 'olive']), CAM1.x, CAM1.z);
      }
      if (rnd() < (near ? 0.6 : 0.25)) for (let c = 0; c < ri(1, 2); c++) {
        const side = ri(0, 3), t = rr(0.1, 0.9);
        let x, z, ry;
        if (side < 2) { x = lerp(b.x0, b.x1, t); z = side ? b.z0 - 3.2 : b.z1 + 3.2; ry = Math.PI / 2 + (rnd() < 0.5 ? Math.PI : 0); } else { z = lerp(b.z0, b.z1, t); x = side === 2 ? b.x0 - 3.2 : b.x1 + 3.2; ry = rnd() < 0.5 ? Math.PI : 0; }
        addProp(rnd() < 0.03 ? 'bus' : pick(CARS), x, H(x, z), z, ry + rr(-0.05, 0.05));
      }
      if (near && rnd() < 0.12) { const x = b.x0 - 6, z = b.z0 - 6; addProp(pick(['lamp', 'power_pole', 'sign']), x, H(x, z), z, rr(0, 6)); }
      if (near && rnd() < 0.08) { const x = b.cx + rr(-30, 30), z = b.z1 + 5; addProp('fence', x, H(x, z), z, 0); }
    }
    // riverside: palms, lamps, poles, billboards, embankment walls, boats
    for (const s of [-1, 1]) {
      for (let z = -3400; z < 1500; z += rr(11, 19)) { if (BRIDGES.some((zb) => Math.abs(z - zb) < 24)) continue; const x = rx(z) + s * (rw(z) / 2 + rr(8, 13)); if (veg(1)) addProp('palm', x, H(x, z) - 0.2, z, rr(0, 6.28), rr(1.1, 1.5), { sy: rr(8, 14) }); }
      for (let z = -3200; z < 1400; z += 34) { if (BRIDGES.some((zb) => Math.abs(z - zb) < 20)) continue; const x = rx(z) + s * (rw(z) / 2 + 15); addProp('lamp', x, H(x, z), z, s > 0 ? -Math.PI / 2 : Math.PI / 2); }
      for (let z = -3200; z < 1400; z += 42) { const x = (s > 0 ? ROAD_E(z) : ROAD_W(z)) + s * 8; addProp('power_pole', x, H(x, z), z, 0); }
      for (let z = -2900; z < 1200; z += rr(200, 320)) { const x = (s > 0 ? ROAD_E(z) : ROAD_W(z)) + s * 14; addProp('billboard', x, H(x, z), z, s > 0 ? Math.PI / 2 : -Math.PI / 2, rr(0.9, 1.2)); }
      for (let z = -3400; z < 1600; z += 24) {
        const xa = rx(z) + s * (rw(z) / 2 - 0.4), xb = rx(z + 24) + s * (rw(z + 24) / 2 - 0.4);
        const L = Math.hypot(xb - xa, 24); addProp('embank', (xa + xb) / 2, -5, z + 12, Math.atan2(xb - xa, 24), 1, { sx: 1, sy: 8.1, sz: L + 0.6 });
      }
      for (let k = 0; k < 14; k++) { const z = rr(-3000, 1200); if (BRIDGES.some((zb) => Math.abs(z - zb) < 40)) continue; const x = rx(z) + s * (rw(z) / 2 - rr(6, 12)); addProp('boat', x, -0.35, z, rr(-0.3, 0.3) + (rnd() < 0.5 ? Math.PI : 0), rr(0.8, 1.2)); }
    }
    // bridges: spans + pillars, checkpoints
    for (const zb of BRIDGES) {
      const cx = rx(zb), L = rw(zb) + 68, n = Math.round(L / 30), sl = L / n;
      const style = BRIDGES.indexOf(zb) % 3, k = (sl + 0.05) / 30; // 0: stone arches, 1: steel truss, 2: concrete girders
      for (let i = 0; i < n; i++) { const x = cx - L / 2 + sl * (i + 0.5);
        const p = style === 0 ? addProp('span_arch', x, -6.5, zb, 0, 1, { sx: k, sy: 1, sz: 1 }) : style === 1 ? addProp('span_truss', x, 2.2, zb, 0, 1, { sx: k, sy: 1, sz: 1 }) : addProp('span_girder', x, 2.2, zb, 0, 1, { sx: k, sy: 1, sz: 1 });
        SPANS1.push({ x, z: zb, L: sl + 0.1, p });
        if (i > 0) { if (style === 0) addProp('cutwater', x - sl / 2, -6.5, zb, 0, 1); else if (style === 1) addProp('pier_conc', x - sl / 2, -6.5, zb, 0, 1); else addProp('pier_twin', x - sl / 2, -6.5, zb, 0, 1); } }
      for (const s of [-1, 1]) { const x = cx + s * (L / 2 + 10); addProp('sandbags', x, H(x, zb + 9), zb + 9, Math.PI / 2); addProp('barrier', x, H(x, zb - 9), zb - 9, Math.PI / 2); addProp('barrier', x + 1.3, H(x + 1.3, zb - 9), zb - 9, Math.PI / 2); if (rnd() < 0.7) addProp('guard_tower', x + s * 12, H(x + s * 12, zb + 14), zb + 14, 0); }
    }
    // landmarks
    for (const [x, z] of [[900, -400], [-1200, -1900], [1500, -2300]]) addProp('water_tower', x, H(x, z), z, 0, rr(0.9, 1.1));
    for (const [x, z] of [[1300, -1200], [-1600, -600]]) addProp('radio_tower', x, H(x, z), z, 0);
    for (let i = 0; i < 36; i++) { const x = 1650 + (i % 6) * 14 + rr(-2, 2), z = -150 - Math.floor(i / 6) * 14 + rr(-2, 2); addProp('tent', x, H(x, z), z, rr(0, 1)); }
    // fuel depot (mega-explosion target)
    const dy = H(DEPOT.x, DEPOT.z);
    [[-30, -22], [0, -26], [30, -20], [-24, 16], [12, 18]].forEach(([ox, oz]) => addProp('fuel_tank', DEPOT.x + ox, dy - 0.3, DEPOT.z + oz, 0, 1, { depot: true, hpMul: 50 }));
    for (let i = 0; i < 8; i++) addProp('container', DEPOT.x + 50 + (i % 4) * 3, dy, DEPOT.z - 30 + Math.floor(i / 4) * 8, 0);
    for (let i = 0; i < 10; i++) addProp(pick(['barrels', 'gas_cyl', 'barrels']), DEPOT.x + rr(-60, 60), dy, DEPOT.z + rr(40, 60), rr(0, 6));
    addProp('shed', DEPOT.x + 45, dy, DEPOT.z + 30, 0, 2.2);
    G.depot = { x: DEPOT.x, y: dy, z: DEPOT.z, r: 48, h: 13, alive: true };
    // tower under the camera (not destructible: it is the player's position)
    const cy = H(CAM1.x, CAM1.z), camY = cy + 165;
    const th = camY - cy - 7; const tw = new THREE.Mesh(new THREE.BoxGeometry(8, th, 8), stdMat(0xa7a093, 0.95)); tw.position.set(CAM1.x, cy + th / 2, CAM1.z + 5); tw.castShadow = true; group.add(tw);
    const fires = [];
    for (let i = 0; i < 5; i++) { const z = rr(-2200, 200), x = rx(z) + (i % 2 ? 1 : -1) * rr(rw(z) / 2 + 90, rw(z) / 2 + 700); fires.push([x, H(x, z) + rr(4, 10), z, rr(1.4, 2.6)]); }
    const look = new V3(rx(200) - 80, 0, 200);
    const streets = [], isC = (gx, gz) => { const t = block1(gx, gz).t; return t === 'city'; };
    for (let gz = -42; gz <= 18; gz++) for (let gx = -35; gx < 35; gx++) if (isC(gx, gz) || isC(gx, gz - 1)) streets.push({ pts: [[gx * BLK, gz * BLK], [(gx + 1) * BLK, gz * BLK]], w: ST, main: gz % 5 === 0 });
    for (let gx = -35; gx <= 35; gx++) for (let gz = -42; gz < 17; gz++) if (isC(gx, gz) || isC(gx - 1, gz)) streets.push({ pts: [[gx * BLK, gz * BLK], [gx * BLK, (gz + 1) * BLK]], w: ST, main: gx % 5 === 0 });
    for (const f of [ROAD_E, ROAD_W]) streets.push({ pts: sampleZ(f, -3300, 1400), w: 12, main: true });
    return {
      cam: { x: CAM1.x, y: camY, z: CAM1.z, look, pitch0: -0.36, yawLim: 1.5, pitchLim: [-0.85, 0.25] },
      streets, plazas: PLZ,
      fires,
      paths: [
        { pts: sampleZ(ROAD_E, -3000, 1250), s0: [0.4, 0.68], w: 3 },
        { pts: sampleZ(ROAD_W, -3000, 1250), s0: [0.4, 0.68], w: 3 },
        { pts: sampleZ(ROAD_W, 1250, -3200), s0: [0.05, 0.3], w: 1 },
        { pts: [...sampleZ(ROAD_W, -2300, 504), [ROAD_E(504), 504], ...sampleZ(ROAD_E, 504, 1300).slice(1)], s0: [0.25, 0.5], w: 2 },
        { pts: [[ROAD_E(-840), -840], [2400, -840]], s0: [0, 0.15], w: 1 },
        { pts: sampleZ(() => 1008, -2900, 1250), s0: [0.35, 0.6], w: 1.5 },
        { pts: sampleZ(() => -1092, 1250, -3000), s0: [0.05, 0.25], w: 1 },
        { pts: [[ROAD_W(-168), -168], [-2400, -168]], s0: [0, 0.1], w: 1 },
      ],
    };
  },
};

/* =========================================================================
   MAP 2 — VALLE: collina sopra un villaggio, convoglio in arrivo
   ========================================================================= */
const ROAD2 = catmull([[-200, -3800], [-100, -2800], [60, -2100], [0, -1500], [-80, -1050], [20, -720], [190, -500], [460, -400], [860, -440], [1350, -620], [1900, -860], [2700, -1050]], 15);
const VC = { x: -40, z: -950 };
const ridgeE = (x) => 18 + 30 * Math.sin(x / 260 + 0.2) - 30 * Math.sin(0.2) + 0.00006 * x * x;
export const VALLE = {
  id: 'valle', name: 'Valle', size: 9000, seg: 300, texSize: 2048, far: 30000,
  env: {
    top: 0x7f8d9c, hor: 0xc4c2ba, sunCol: 0xfff3e0, cloud: 0.78, cloudCol: 0xf2f0ec, cloudDark: 0x6c727a, cloudScale: 1.3, stars: 0, sunDisk: 0,
    sunDir: [0.35, 0.55, -0.6], sunInt: 2.0, sunColor: 0xfff0dc, hemiSky: 0xc8ccd0, hemiGround: 0x9c8a6c, hemiInt: 1.15,
    fog: 0xb9b6ac, fogD: 0.00026, hazeCol: 0x8f877a, envInt: 0.7, exposure: 1.05,
  },
  weapon: 'tow1', reticle: 'b', fovZoom: 8, maxRange: 3750,
  mission: { objs: { veh: 8, enemy: 4 }, convoy: true, total: 12, need: 8, ammo: 12, maxEsc: 5, convoySize: 4, convoyGap: 34, interval: [48, 60], types: ['jeep', 'pickup', 'truck', 'jeep', 'pickup', 'truck', 'apc'] },
  brief: 'Collina sopra il villaggio. Un convoglio scende dalla valle: fermalo. Case, muri, alberi e fienili si possono distruggere e incendiare.',
  height(x, z) {
    const ze = ridgeE(x);
    const hill = (58 + 3 * fbm(x / 300, z / 300, 3)) * sstep(ze - 230, ze, z) * sstep(1400, 700, Math.abs(x));
    const base = 7 * fbm(x / 650, z / 650, 3) + 2.5 * fbm(x / 140, z / 140, 2);
    const rv = Math.hypot(x * 0.9, z + 1300);
    const mount = sstep(2500, 4300, rv) * (220 + 720 * fbm(x / 1400 + 5, z / 1400 + 2, 4));
    return base + hill + mount;
  },
  paint(g, TW, toPx, mpp) {
    noisePaint(g, TW, 768, this.size, (x, z) => {
      const n = fbm(x / 800, z / 800, 3), n2 = fbm(x / 120 + 3, z / 120, 2);
      let c = mixc([150, 132, 100], [178, 160, 126], n); c = mixc(c, [132, 120, 92], n2 * 0.5);
      const rv = Math.hypot(x, z - VC.z); if (rv < 1200) c = mixc(c, [112, 110, 76], (1 - rv / 1100) * 0.45 * (fbm(x / 200, z / 200, 2) > 0.5 ? 1 : 0.3));
      const m = Math.hypot(x * 0.9, z + 1300); if (m > 2600) c = mixc(c, [150, 140, 122], sstep(2600, 4000, m));
      return c;
    });
    seed(77);
    for (let i = 0; i < 70; i++) {
      const a = rr(0, 6.28), d = rr(150, 1000), x = VC.x + Math.cos(a) * d, z = VC.z + Math.sin(a) * d * 0.9;
      if (distToPolyline(x, z, ROAD2) < 30) continue;
      const [px, pz] = toPx(x, z); const w = rr(40, 110) / mpp, h = rr(30, 90) / mpp;
      g.fillStyle = pick(['#7c7a4a', '#8f845a', '#6f7246', '#9a8c64']); g.fillRect(px, pz, w, h);
      g.strokeStyle = 'rgba(70,64,40,0.4)'; g.lineWidth = 0.7; for (let k = 1; k < 6; k++) { g.beginPath(); g.moveTo(px, pz + h * k / 6); g.lineTo(px + w, pz + h * k / 6); g.stroke(); }
    }
    strokePath(g, toPx, ROAD2, 9 / mpp, '#bfa985'); strokePath(g, toPx, ROAD2, 5 / mpp, '#cdb894');
  },
  build(G) {
    seed(23);
    const PAL = ['#c4ad88', '#b89f7c', '#cdb895', '#a99071', '#bca482'];
    const TREE = ['#55603a', '#4b5633', '#606a3e', '#46512f', '#5d6b3c'];
    const comps = [];
    const SP = [['broad', 35], ['olive', 22], ['poplar', 20], ['euca', 10], ['acacia', 7], ['dead', 6]];
    const tree = (x, z, s, h, tint, sp) => plantTree(x, z, h * (0.85 + s * 0.3), sp || wpick(SP), 0, 0, tint);
    for (let i = 0; i < 900 && comps.length < 170; i++) {
      const a = rr(0, 6.28), dd = Math.sqrt(rnd()) * 950, x = VC.x + Math.cos(a) * dd * 1.1, z = VC.z + Math.sin(a) * dd;
      const w = rr(24, 46), d = rr(24, 46);
      if (distToPolyline(x, z, ROAD2) < Math.max(w, d) / 2 + 12) continue;
      if (z > ridgeE(x) - 260) continue;
      if (comps.some((c) => Math.abs(c.x - x) < (c.w + w) / 2 + 5 && Math.abs(c.z - z) < (c.d + d) / 2 + 5)) continue;
      comps.push({ x, z, w, d });
      const col = pick(PAL), wh = rr(2.4, 3.2), t = 0.7, gate = ri(0, 3);
      const sides = [[x, z - d / 2, w, t], [x, z + d / 2, w, t], [x - w / 2, z, t, d], [x + w / 2, z, t, d]];
      const mstyle = ri(0, 3);
      const wall = (sx, sz, sw, sd) => addBuilding(sx, sz, sw, sd, wh, col, 'mud', { parapet: false, style: mstyle });
      sides.forEach(([sx, sz, sw, sd], k) => {
        if (k === gate) { const half = (sw > sd ? sw : sd) / 2 - 2.5; if (sw > sd) { wall(sx - (half / 2 + 2.5), sz, half, sd); wall(sx + (half / 2 + 2.5), sz, half, sd); } else { wall(sx, sz - (half / 2 + 2.5), sw, half); wall(sx, sz + (half / 2 + 2.5), sw, half); } }
        else wall(sx, sz, sw, sd);
      });
      const nh = ri(1, 3);
      for (let k = 0; k < nh; k++) {
        const hw = rr(8, Math.min(16, w - 4)), hd = rr(7, Math.min(12, d / 2 - 1));
        const hx = x + rr(-(w - hw) / 2 + 1, (w - hw) / 2 - 1), hz = z + (k % 2 ? 1 : -1) * ((d - hd) / 2 - 1);
        const b = addBuilding(hx, hz, hw, hd, rnd() < 0.25 ? 6.4 : 3.2, col, 'mud', { parapet: false, style: ri(0, 3) });
        if (rnd() < 0.2) { const b2 = addBuilding(hx + rr(-1, 1) * hw * 0.2, hz, hw * 0.5, hd * 0.6, 3.2, col, 'mud', { parapet: false, style: b.style, y: b.y + b.h, parentB: b }); }
        if (rnd() < 0.25) addProp('dish', hx, b.y + b.h, hz, rr(0, 6), 0.9, { parent: b });
      }
      for (let k = 0; k < ri(1, 4); k++) { const tx = x + rr(-w / 3, w / 3), tz = z + rr(-d / 5, d / 5); tree(tx, tz, rr(0.6, 1.0), rr(6, 10)); }
      const kit = rnd();
      if (kit < 0.3) addProp('haystack', x + rr(-w / 4, w / 4), H(x, z), z + rr(-d / 6, d / 6), 0, rr(0.8, 1.2));
      else if (kit < 0.45) addProp('cart', x, H(x, z), z, rr(0, 6));
      else if (kit < 0.55) addProp('well', x, H(x, z), z);
      else if (kit < 0.65) addProp('tractor', x, H(x, z), z, rr(0, 6));
      else if (kit < 0.75) addProp(pick(['pickup_civ', 'sedan', 'van']), x, H(x, z), z, rr(0, 6));
      else if (kit < 0.82) addProp('barrels', x, H(x, z), z, rr(0, 6));
      if (rnd() < 0.2) addProp('shed', x + w / 2 + 3, H(x + w / 2 + 3, z), z, Math.PI / 2);
    }
    // a small mosque
    { const x = VC.x + 120, z = VC.z - 80; const mb = addBuilding(x, z, 22, 22, 6, '#d8ccb0', 'mud', { parapet: false }); addProp('dome', x, mb.y + mb.h - 0.4, z, 0, 0.85, { tint: 0x4a7ab0, parent: mb }); addProp('minaret', x + 12, H(x + 12, z - 12), z - 12, 0, 0.7); }
    // trees along the road, orchards, scattered
    for (let i = 0; i < ROAD2.length - 1; i++) {
      const [ax, az] = ROAD2[i], [bx, bz] = ROAD2[i + 1]; const L = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / L, nz = (bx - ax) / L;
      for (const s of [-1, 1]) if (rnd() < 0.8) { const o = rr(7, 11), x = ax + nx * o * s, z = az + nz * o * s; if (z < ridgeE(x) - 240) tree(x, z, rr(0.6, 1.1), rr(7, 12), rnd() < 0.03 ? 0xa8463a : null, rnd() < 0.35 ? 'poplar' : null); }
      if (i % 9 === 0) { const x = ax + nx * 14, z = az + nz * 14; if (z < ridgeE(x) - 240) addProp('power_pole', x, H(x, z), z, Math.atan2(nx, nz)); }
    }
    for (let k = 0; k < 48; k++) {
      const a = rr(0, 6.28), dd = rr(200, 1300), ox = VC.x + Math.cos(a) * dd, oz = VC.z + Math.sin(a) * dd;
      if (oz > ridgeE(ox) - 320) continue;
      const osp = rnd() < 0.7 ? 'olive' : 'broad';
      for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) { const x = ox + i * 9 + rr(-1, 1), z = oz + j * 9 + rr(-1, 1); if (distToPolyline(x, z, ROAD2) > 10 && rnd() < 0.85) tree(x, z, rr(0.45, 0.7), rr(5, 7), null, osp); }
    }
    for (let i = 0; i < 1900; i++) { const x = rr(-2600, 2600), z = rr(-3200, 600); if ((z < ridgeE(x) - 250 || (z > ridgeE(x) + 120 && Math.hypot(x, z) > 120)) && distToPolyline(x, z, ROAD2) > 10) tree(x, z, rr(0.6, 1.1), rr(6, 11)); }
    for (let i = 0; i < 1400; i++) { const x = rr(-1800, 1800), z = rr(-2600, -200); if (z < ridgeE(x) - 240 && distToPolyline(x, z, ROAD2) > 8 && veg(0.8)) addProp('bush', x, H(x, z), z, rr(0, 6), rr(0.6, 1.3), { tint: pick([0x6b7040, 0x5a6a38, 0x7a7a48]) }); }
    for (let i = 0; i < 12; i++) { const x = rr(-300, 300), z = rr(-1500, -700); if (distToPolyline(x, z, ROAD2) > 15) addProp('tent', x, H(x, z), z, rr(0, 1)); }
    // near camera: dry grass and rocks (decor)
    const bl = []; for (let k = 0; k < 9; k++) { const a = k / 9 * 6.283, r = 0.08, lean = rr(0.15, 0.45); bl.push(Math.cos(a) * r, 0, Math.sin(a) * r, Math.cos(a + 0.5) * r, 0, Math.sin(a + 0.5) * r, Math.cos(a) * lean, rr(0.55, 1), Math.sin(a) * lean); }
    const grassG = new THREE.BufferGeometry(); grassG.setAttribute('position', new THREE.Float32BufferAttribute(bl, 3)); grassG.computeVertexNormals();
    const grass = new THREE.InstancedMesh(grassG, new THREE.MeshStandardMaterial({ color: 0xb19d66, roughness: 1, side: THREE.DoubleSide }), 900); let gn = 0; const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color();
    for (let i = 0; i < 900; i++) { const a = rr(0, 6.28), d = rr(2, 55), x = Math.cos(a) * d, z = Math.sin(a) * d; if (z < 0 && Math.abs(x) < -z * 1.1 && d < 40) continue; e.set(0, rr(0, 6), 0); q.setFromEuler(e); m4.compose(new V3(x, H(x, z) - 0.05, z), q, new V3(rr(0.6, 1.3), rr(0.5, 1.1), rr(0.6, 1.3))); grass.setMatrixAt(gn, m4); grass.setColorAt(gn, c.set(['#b8a46b', '#a3925c', '#c4b27a', '#8f8456'][i % 4])); gn++; }
    grass.count = gn; G.group.add(grass);
    const camY = H(0, 0) + 1.7;
    const fires = [[150, H(150, -1300) + 3, -1300, 1.3]];
    const roadPath = ROAD2.slice(Math.floor(ROAD2.length * 0.22));
    const parked = [];
    for (let i = 0; i < 3; i++) { const idx = Math.floor(ROAD2.length * rr(0.35, 0.55)); const [x, z] = ROAD2[idx]; parked.push({ x: x + rr(9, 13) * (i % 2 ? 1 : -1), z: z + rr(-10, 10), ry: rr(0, 6.28), type: pick(['truck', 'pickup', 'jeep']) }); }
    return { cam: { x: 0, y: camY, z: 0, look: new V3(-40, 0, -950), pitch0: -0.07, yawLim: 1.6, pitchLim: [-0.6, 0.35] }, fires, paths: [{ pts: roadPath, s0: [0, 0], w: 1 }], parked, streets: [{ pts: ROAD2, w: 10, main: true }], plazas: [{ kind: 'square', x: VC.x, z: VC.z, r: 70 }, { kind: 'market', x: VC.x + 120, z: VC.z - 60, r: 40 }, { kind: 'square', x: VC.x - 260, z: VC.z + 120, r: 40 }] };
  },
};

/* =========================================================================
   MAP 3 — NOTTE: missile balistico nel deserto, città lontana con le gru
   ========================================================================= */
export const NOTTE = {
  id: 'notte', name: 'Rampa balistica', size: 26000, seg: 220, texSize: 1024, far: 46000, times: ['giorno', 'tramonto', 'notte'],
  envs: {
    giorno: { top: 0x4f86c9, hor: 0xe2dccb, sunCol: 0xfff0d8, cloud: 0.3, cloudCol: 0xffffff, cloudDark: 0x9aa0a8, cloudScale: 0.8, stars: 0, sunDisk: 1, sunDir: [-0.45, 0.6, 0.45], sunInt: 3.6, sunColor: 0xfff1de, hemiSky: 0xbcd3ea, hemiGround: 0xc8a878, hemiInt: 0.75, fog: 0xd8d0bc, fogD: 0.000055, hazeCol: 0xa89a80, envInt: 0.5, exposure: 0.95 },
    tramonto: { top: 0x3a5a90, hor: 0xf0a868, sunCol: 0xffb070, cloud: 0.35, cloudCol: 0xffc8a0, cloudDark: 0x6a5060, cloudScale: 0.8, stars: 0, sunDisk: 1, sunDir: [0.3, 0.08, -0.95], sunInt: 2.4, sunColor: 0xffa860, hemiSky: 0x8a90b0, hemiGround: 0x8a6040, hemiInt: 0.6, fog: 0xc89878, fogD: 0.00006, hazeCol: 0x8a7060, envInt: 0.4, exposure: 1.05 },
  },
  env: {
    top: 0x0a1533, hor: 0x2f4268, sunCol: 0x9fb6e8, cloud: 0.12, cloudCol: 0x3a4766, cloudDark: 0x141c30, cloudScale: 0.7, stars: 1, sunDisk: 0,
    sunDir: [-0.45, 0.42, 0.45], sunInt: 1.1, sunColor: 0xa4b8e6, hemiSky: 0x3f5590, hemiGround: 0x2a241c, hemiInt: 0.9,
    fog: 0x22304f, fogD: 0.00006, hazeCol: 0x3a3a44, envInt: 0.5, exposure: 1.3,
  },
  weapon: 'ballistic', reticle: 'pso', fovZoom: 7, maxRange: 20000,
  mission: { ballistic: true, ammo: 3 },
  brief: 'Notte nel deserto. Inquadra la base nell’ottica, leggi la distanza, alza la rampa con la tabella di tiro e lancia. L’onda d’urto rade al suolo tutto ciò che trova.',
  height(x, z) {
    const d = Math.hypot(x, z);
    const dunes = 6 * fbm(x / 900, z / 900, 3) + 3 * Math.abs(Math.sin(x / 140 + fbm(x / 400, z / 400) * 6)) * fbm(x / 300 + 2, z / 300, 2);
    return dunes * sstep(40, 400, d) + 2 * fbm(x / 60, z / 60, 2) + 30 * Math.exp(-((d / 520) ** 2));
  },
  paint(g, TW, toPx, mpp) {
    noisePaint(g, TW, 512, this.size, (x, z) => { const n = fbm(x / 1200, z / 1200, 3), n2 = fbm(x / 200, z / 200, 2); return mixc(mixc([176, 150, 116], [205, 178, 140], n), [160, 136, 104], n2 * 0.4); });
  },
  build(G) {
    seed(5);
    const lights = [];
    const night = G.time === 'notte', kind = night ? 'night' : 'city', streets = [], plights = [];
    const BK = 104, SW = 16, X0 = -3640, Z0 = -9568, NX = 70, NZ = 28;
    for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) {
      const x0 = X0 + i * BK + SW / 2, z0 = Z0 + j * BK + SW / 2, cx = x0 + (BK - SW) / 2, cz = z0 + (BK - SW) / 2, dc = Math.hypot(cx, (cz + 8000) * 1.6);
      if (dc > 3900 * (0.85 + 0.3 * fbm(cx / 700, cz / 700, 2))) continue;
      if (fbm(cx / 500 + 3, cz / 500, 2) > 0.7) { for (let k = 0; k < 6; k++) addProp('tree', cx + rr(-40, 40), H(cx, cz), cz + rr(-40, 40), 0, rr(2, 3), { sy: rr(7, 11) }); continue; }
      const tall = dc < 900 ? 1 : dc < 1800 ? 0.4 : 0.08;
      for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
        const px = x0 + (a + 0.5) * (BK - SW) / 2, pz = z0 + (b + 0.5) * (BK - SW) / 2, w = rr(26, 40), d = rr(26, 40);
        const f = rnd() < tall ? ri(10, dc < 600 ? 42 : 24) : ri(2, 6);
        addBuilding(px, pz, w, d, f * 3.2, pick(f > 9 ? ['#b8c0c8', '#a8b0b8', '#c8ccd0', '#d8d4c8'] : ['#d8d0c0', '#c8c0b0', '#e0dad0', '#d0c4a8']), kind, { parapet: !night && rnd() < 0.6, style: f > 9 ? 2 : ri(0, 3) });
      }
      if (j % 3 === 0) { streets.push({ pts: [[x0 - SW / 2, z0 - SW / 2], [x0 + BK - SW / 2, z0 - SW / 2]], w: SW, main: true }); for (let k = 0; k < 2; k++) plights.push([x0 + k * 52, H(cx, cz) + 9, z0 - SW / 2 - 6]); }
      if (i % 3 === 0) { streets.push({ pts: [[x0 - SW / 2, z0 - SW / 2], [x0 - SW / 2, z0 + BK - SW / 2]], w: SW, main: true }); plights.push([x0 - SW / 2 - 6, H(cx, cz) + 9, z0 + 26]); }
    }
    const hw = []; for (let z = -6000; z >= -9800; z -= 80) hw.push([1700 + 200 * Math.sin(z / 900), z]); streets.push({ pts: hw, w: 20, main: true }); for (const [x, z] of hw) plights.push([x - 12, H(x, z) + 10, z], [x + 12, H(x, z) + 10, z]);
    for (let i = 0; i < 9; i++) { const x = rr(-2500, 2500), z = rr(-7600, -6900); addProp('radio_tower', x, H(x, z), z, 0, rr(1.4, 2)); lights.push([x, H(x, z) + 92, z, 1, 0.1, 0.05]); }
    const bases = [[-0.16, 3600], [0.12, 4800], [-0.05, 6000]].map(([az, dist]) => {
      const x = -Math.sin(az) * dist, z = -Math.cos(az) * dist, y = H(x, z);
      for (let k = 0; k < 9; k++) { const bx = x + rr(-70, 70), bz = z + rr(-70, 70); addBuilding(bx, bz, rr(14, 30), rr(10, 24), rr(5, 11), '#b8b0a0', 'night', { parapet: false }); }
      addProp('hangar', x + 90, H(x + 90, z), z, 0.3); addProp('radar', x - 80, H(x - 80, z + 40), z + 40, 0);
      for (let k = 0; k < 3; k++) addProp('fuel_tank', x + rr(-120, 120), H(x, z), z + rr(80, 120), 0, 0.6);
      for (let k = 0; k < 12; k++) { const bx = x + rr(-120, 120), bz = z + rr(-120, 120); addProp(pick(['container', 'barrels', 'guard_tower', 'barrier', 'sandbags', 'generator', 'tent']), bx, H(bx, bz), bz, rr(0, 6)); }
      lights.push([x, y + 16, z, 1, 0.12, 0.08], [x + 50, y + 9, z - 30, 1, 0.75, 0.4], [x - 60, y + 8, z + 20, 1, 0.75, 0.4]);
      return { x, y, z, alive: true };
    });
    const camY = H(0, 0) + 1.8;
    return { cam: { x: 0, y: camY, z: 0, look: new V3(0, 0, -5000), yawLim: 1.2, pitchLim: [-0.15, 1.05] }, fires: [], paths: [], bases, lights: night ? lights : [], plights: night ? plights : [], streets, plazas: [] };
  },
};

export const MAPS = { fiume: FIUME, valle: VALLE, notte: NOTTE };

export { noisePaint, mixc, strokePath, catmull, roofKit, cityPlot, wpick, veg, PALC };
