// services.js — the city reacts: fire engines put out fires, ambulances collect the wounded and the dead (civilians
// and soldiers) and take them to hospital, police close damaged roads, road crews fill craters and clear rubble slowly.
import { THREE, V3, W, scene, camera, Q, rr, ri, rnd, pick, clamp, tex, stdMat } from './engine.js';
import * as WORLD from './world.js';
import * as LM from './life.js';
import { LIFE } from './life.js';
import { MARKS, writeCrater } from './marks.js';

export const SV = { units: [], tasks: [], group: null, hospital: null, stations: [], log: null, active: false };
const _p = new V3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new V3(), UP = new V3(0, 1, 0), ZM = new THREE.Matrix4().makeScale(0, 0, 0);
const gy = (x, z) => (W.groundY ? W.groundY(x, z) : W.H(x, z));
/* ---------------- vehicle models ---------------- */
function model(kind) {
  const g = new THREE.Group(), M = (c, r = 0.5, m = 0.1, em) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, emissive: em || 0x000000 });
  const B = (w, h, l, x, y, z, m, p = g) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), m); b.position.set(x, y, z); b.castShadow = true; p.add(b); return b; };
  const wheels = (xs, zs, r) => { for (const x of xs) for (const z of zs) { const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.3, 12), M(0x161616, 0.9)); c.rotation.z = Math.PI / 2; c.position.set(x, r, z); g.add(c); } };
  const glass = M(0x1a2228, 0.1, 0.5), lights = [];
  const bar = (y, z, w = 1.2) => { const l1 = B(w / 2, 0.16, 0.3, -w / 4, y, z, M(0x300000, 0.3, 0, 0x000000)), l2 = B(w / 2, 0.16, 0.3, w / 4, y, z, M(0x000030, 0.3, 0, 0x000000)); lights.push([l1, 0xff2010], [l2, kind === 'fire' ? 0xff2010 : 0x2050ff]); };
  if (kind === 'fire') { B(2.5, 2.4, 8.6, 0, 1.75, 0, M(0xb01818, 0.4, 0.2)); B(2.4, 0.9, 0.05, 0, 2.3, 4.31, glass); B(0.5, 0.3, 6, 0, 3.15, -0.5, M(0xd8d8d8, 0.4, 0.6)); B(2.55, 0.25, 8.6, 0, 1.0, 0, M(0xe8e8e0, 0.5)); wheels([-1.1, 1.1], [3, -2.6], 0.55); bar(3.05, 3.6, 1.6); }
  else if (kind === 'amb') { B(2.2, 2.6, 5.8, 0, 1.75, -0.6, M(0xf2f2ee, 0.4)); B(2.1, 1.7, 1.6, 0, 1.3, 2.9, M(0xf2f2ee, 0.4)); B(2.0, 0.7, 0.05, 0, 1.75, 3.71, glass); B(2.25, 0.35, 5.8, 0, 1.6, -0.6, M(0xd02020, 0.5)); B(0.5, 0.15, 0.05, 0, 2.6, -3.52, M(0xd02020, 0.5)); wheels([-0.95, 0.95], [2.3, -2.4], 0.42); bar(3.12, 1.0); }
  else if (kind === 'police') { B(1.85, 0.7, 4.6, 0, 0.75, 0, M(0xf2f2ee, 0.3, 0.2)); B(1.7, 0.6, 2.4, 0, 1.38, -0.2, M(0x1a2a5a, 0.3, 0.2)); B(1.72, 0.45, 2.2, 0, 1.4, -0.2, glass); B(1.9, 0.25, 4.6, 0, 0.8, 0, M(0x1a3a8a, 0.4)); wheels([-0.85, 0.85], [1.45, -1.45], 0.34); bar(1.78, -0.2); }
  else if (kind === 'dump') { B(2.4, 2.2, 2.2, 0, 1.8, 3.0, M(0xe0a818, 0.5)); B(2.3, 0.8, 0.05, 0, 2.3, 4.11, glass); B(2.5, 1.5, 5.0, 0, 2.0, -1.0, M(0x6a6a64, 0.7, 0.3)); B(2.0, 0.3, 7.8, 0, 0.9, 0, M(0x222222, 0.8)); wheels([-1.05, 1.05], [3.0, -1.4, -2.8], 0.55); g.userData.bed = g.children[2]; }
  else if (kind === 'exc') { B(3.0, 1.2, 3.6, 0, 1.6, 0, M(0xe0a818, 0.5)); B(1.3, 1.5, 1.4, -0.75, 2.9, 0.7, M(0xe0a818, 0.5)); B(1.25, 1.1, 1.35, -0.75, 3.0, 0.72, glass); for (const x of [-1.25, 1.25]) B(0.7, 0.9, 4.4, x, 0.45, 0, M(0x222222, 0.9));
    const boom = new THREE.Group(); boom.position.set(0.5, 2.2, 1.6); g.add(boom); B(0.45, 0.5, 4.4, 0, 0, 2.0, M(0xe0a818, 0.5), boom); boom.rotation.x = -0.5;
    const arm = new THREE.Group(); arm.position.set(0, 0, 4.1); boom.add(arm); B(0.35, 0.4, 3.2, 0, 0, 1.5, M(0xe0a818, 0.5), arm); arm.rotation.x = 1.2; B(1.0, 0.8, 0.8, 0, -0.2, 3.1, M(0x3a3a3a, 0.6, 0.4), arm);
    g.userData.boom = boom; g.userData.arm = arm; }
  g.userData.lights = lights; g.traverse((o) => { if (o.isMesh) o.layers.enable(2); });
  return g;
}
/* ---------------- shortest paths on the street graph ---------------- */
function nearestNode(x, z, filter) { const { NODES } = LM.graph(); let best = -1, bd = 1e18; for (let i = 0; i < NODES.length; i++) { const N = NODES[i]; if (filter && !filter(N)) continue; const d = (N.x - x) ** 2 + (N.z - z) ** 2; if (d < bd) { bd = d; best = i; } } return best; }
function route(a, b) {
  const { NODES, EDGES } = LM.graph(); if (a < 0 || b < 0) return null; if (a === b) return [a];
  const dist = new Float64Array(NODES.length).fill(Infinity), prev = new Int32Array(NODES.length).fill(-1), heap = [[0, a]]; dist[a] = 0;
  const push = (it) => { heap.push(it); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  while (heap.length) { const [d, u] = pop(); if (u === b) break; if (d > dist[u]) continue; for (const ei of NODES[u].e) { const E = EDGES[ei]; if (E.w < 8) continue; const v = E.a === u ? E.b : E.a, nd = d + E.len * (E.block ? 6 : 1); if (nd < dist[v]) { dist[v] = nd; prev[v] = u; push([nd, v]); } } }
  if (prev[b] < 0) return null; const out = []; for (let v = b; v >= 0; v = prev[v]) out.push(v); return out.reverse();
}
function pathPts(nodes, endX, endZ) { const { NODES } = LM.graph(); const pts = nodes.map((i) => [NODES[i].x, NODES[i].z]); if (endX !== undefined) pts.push([endX, endZ]); return pts; }
let COMP = null;
function components() { const { NODES, EDGES } = LM.graph(); COMP = new Int32Array(NODES.length).fill(-1); let c = 0; for (let i = 0; i < NODES.length; i++) { if (COMP[i] >= 0) continue; const st = [i]; COMP[i] = c; while (st.length) { const u = st.pop(); for (const ei of NODES[u].e) { const E = EDGES[ei]; if (E.w < 8) continue; const v = E.a === u ? E.b : E.a; if (COMP[v] < 0) { COMP[v] = c; st.push(v); } } } c++; } }
function spawnNode(tx, tz, dmin = 450, dmax = 1100) { // a station somewhere on the same road network as the job
  const { NODES } = LM.graph(); const t = nearestNode(tx, tz); if (t < 0) return -1; const c = COMP[t], cand = [];
  for (let i = 0; i < NODES.length; i++) { if (COMP[i] !== c) continue; const d = Math.hypot(NODES[i].x - tx, NODES[i].z - tz); if (d > dmin && d < dmax) cand.push(i); }
  if (cand.length) return cand[Math.floor(rnd() * cand.length)];
  let best = t, bd = 0; for (let i = 0; i < NODES.length; i++) { if (COMP[i] !== c) continue; const d = Math.hypot(NODES[i].x - tx, NODES[i].z - tz); if (d > bd && d < dmax) { bd = d; best = i; } } return best;
}
/* ---------------- stations & hospital ---------------- */
export function init(group, info) {
  SV.group = group; SV.units = []; SV.tasks = []; SV.hospital = null; SV.active = false; SV.assigned = new Set();
  const { NODES } = LM.graph(); if (NODES.length < 20) return; components();
  const cam = info.cam; camera.getWorldDirection(_p);
  const ring = NODES.map((N, i) => [i, Math.hypot(N.x - cam.x, N.z - cam.z)]).filter(([, d]) => d > 500 && d < 1900);
  if (ring.length < 4) return;
  const pickN = () => ring[Math.floor(rnd() * ring.length)][0];
  SV.stations = { fire: pickN(), amb: -1, police: pickN(), works: pickN() };
  // hospital: a large building next to a street, with red crosses on the roof
  const L = WORLD.LISTS(); let best = null, bs = -1;
  for (const b of L.BLD) { if (b.parentB || b.mil > 0 || b.st !== 'intact' || b.floors < 3) continue; const d = Math.hypot(b.x - cam.x, b.z - cam.z); if (d < 500 || d > 1500) continue; const s = b.w * b.d * b.floors / (1 + Math.abs(d - 1000) / 300); if (s > bs) { bs = s; best = b; } }
  if (best) {
    SV.hospital = best; best.hospital = true; best.pop = Math.max(best.pop, 150); best.mil = 0; SV.stations.amb = nearestNode(best.x, best.z);
    const cv = document.createElement('canvas'); cv.width = cv.height = 128; const c = cv.getContext('2d'); c.fillStyle = '#f4f4f0'; c.fillRect(0, 0, 128, 128); c.fillStyle = '#d01818'; c.fillRect(48, 14, 32, 100); c.fillRect(14, 48, 100, 32);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; const sz = Math.min(best.w, best.d) * 0.6;
    const roof = new THREE.Mesh(new THREE.PlaneGeometry(sz, sz), new THREE.MeshStandardMaterial({ map: t, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2 })); roof.rotation.x = -Math.PI / 2; roof.position.set(best.x, best.y + best.h + 0.06, best.z); group.add(roof);
    for (const s of [-1, 1]) { const sg = new THREE.Mesh(new THREE.PlaneGeometry(3, 3), new THREE.MeshStandardMaterial({ map: t, side: THREE.DoubleSide })); sg.position.set(best.x, best.y + best.h - 2, best.z + s * (best.d / 2 + 0.06)); group.add(sg); }
  }
  // cones and tape for road closures
  const cg = new THREE.ConeGeometry(0.2, 0.7, 8); cg.translate(0, 0.35, 0);
  SV.cones = new THREE.InstancedMesh(cg, new THREE.MeshStandardMaterial({ color: 0xff6010, roughness: 0.6 }), 400); SV.cones.count = 0; SV.cones.frustumCulled = false; group.add(SV.cones); SV.coneN = 0;
  SV.tape = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.08, 0.02), new THREE.MeshStandardMaterial({ color: 0xe8e8e0, emissive: 0x801010, roughness: 0.6 }), 200); SV.tape.count = 0; SV.tape.frustumCulled = false; group.add(SV.tape); SV.tapeN = 0;
  SV.active = true;
}
function unit(kind, station, tx, tz) {
  let u = SV.units.find((x) => x.kind === kind && x.state === 'idle');
  if (u && tx !== undefined) { const n = spawnNode(tx, tz); if (n >= 0) { const { NODES } = LM.graph(); u.x = NODES[n].x; u.z = NODES[n].z; u.home = n; } }
  if (u) return u;
  if (tx !== undefined) { const n = spawnNode(tx, tz); if (n >= 0) station = n; }
  const cap = { fire: 3, amb: 4, police: 3, dump: 2, exc: 2 }[kind]; if (SV.units.filter((x) => x.kind === kind).length >= cap) return null;
  const { NODES } = LM.graph(); const N = NODES[station] || NODES[0];
  u = { kind, g: model(kind), x: N.x, z: N.z, yaw: 0, state: 'idle', pts: null, pi: 0, speed: kind === 'exc' ? 5 : kind === 'dump' ? 9 : 13, crew: [], node: station, home: station, t: 0 };
  u.g.visible = false; SV.group.add(u.g); SV.units.push(u); return u;
}
function send(u, pts, then) { u.pts = pts; u.pi = 0; u.state = 'go'; u.then = then; u.g.visible = true; if (pts.length) { u.x = pts[0][0]; u.z = pts[0][1]; } }
function goTo(u, x, z, then) { const a = nearestNode(u.x, u.z), b = nearestNode(x, z); const r = route(a, b); if (!r) { then && then(false); return false; } send(u, pathPts(r, x, z), then); return true; }
function goHome(u) { for (const c of u.crew) LM.hidePerson(c, true); u.crew = []; const { NODES } = LM.graph(); const N = NODES[u.home]; goTo(u, N.x, N.z, () => { u.state = 'idle'; u.g.visible = false; }); }
function drive(u, dt) {
  if (u.state !== 'go' || !u.pts) return; let step = u.speed * dt;
  while (step > 0 && u.pi < u.pts.length - 1) {
    const [ax, az] = u.pts[u.pi], [bx, bz] = u.pts[u.pi + 1], dx = bx - u.x, dz = bz - u.z, d = Math.hypot(dx, dz);
    if (d <= step) { u.x = bx; u.z = bz; u.pi++; step -= d; continue; }
    u.x += dx / d * step; u.z += dz / d * step; const ty = Math.atan2(dx, dz); u.yaw += Math.atan2(Math.sin(ty - u.yaw), Math.cos(ty - u.yaw)) * Math.min(1, dt * 4); step = 0;
  }
  if (u.pi >= u.pts.length - 1) { u.state = 'park'; const f = u.then; u.then = null; f && f(true); }
}
function place(u, t) {
  const rx = Math.cos(u.yaw), rz = -Math.sin(u.yaw), off = u.state === 'go' ? 2.6 : 3.2, x = u.x + rx * off, z = u.z + rz * off;
  u.g.position.set(x, gy(x, z), z); u.g.rotation.set(0, u.yaw, 0);
  const on = u.state !== 'idle' && u.kind !== 'dump' && u.kind !== 'exc', ph = Math.floor(t * 6) % 2;
  u.g.userData.lights.forEach(([m, c], k) => { m.material.emissive.setHex(on && (k % 2) === ph ? c : 0x000000); m.material.emissiveIntensity = 4; });
}
/* ---------------- tasks ---------------- */
function crewAt(u, kind, n) { while (u.crew.length < n) { const c = LM.spawnCrew(kind, u.x, u.z); if (!c) break; u.crew.push(c); } u.crew.forEach((c, k) => { c.hidden = false; c.x = u.x + Math.cos(u.yaw) * 2 + rr(-1, 1); c.z = u.z - Math.sin(u.yaw) * 2 + rr(-1, 1); c.tx = c.x; c.tz = c.z; }); }
function walk(c, tx, tz, dt, sp = 1.4) { const dx = tx - c.x, dz = tz - c.z, d = Math.hypot(dx, dz); if (d < 0.4) { LM.moveCrew(c, c.x, c.z, null, false, c.cpose || 0); return true; } const k = Math.min(1, sp * dt / d); LM.moveCrew(c, c.x + dx * k, c.z + dz * k, Math.atan2(dx, dz), true, c.cpose === 7 ? 7 : 0); return false; }
function fireTask(f) {
  const u = unit('fire', SV.stations.fire, f.x, f.z); if (!u) return false; f.assigned = true;
  const ne = LM.nearestEdge(f.x, f.z, 90); if (!ne) { f.assigned = false; return false; } const [E, t] = ne, sx = E.ax + E.dx * t, sz = E.az + E.dz * t;
  if (!goTo(u, sx - E.dx * 14, sz - E.dz * 14, (ok) => { if (!ok) { goHome(u); return; } crewAt(u, 'fire', 3); u.state = 'work'; u.work = { f, t: 0 }; })) { f.assigned = false; return false; }
  return true;
}
function workFire(u, dt) {
  const W0 = u.work, f = W0.f; W0.t += dt; let any = false;
  u.crew.forEach((c, k) => {
    const a = k * 2.1, tx = f.x + Math.cos(a) * 11, tz = f.z + Math.sin(a) * 11; const there = walk(c, tx, tz, dt, 2.2);
    if (there) { c.yaw = Math.atan2(f.x - c.x, f.z - c.z); c.cpose = 1; any = true;
      if (rnd() < 0.7) { const dx = f.x - c.x, dz = f.z - c.z, d = Math.hypot(dx, dz) || 1; WORLD.spray(c.x + dx / d * 0.8, gy(c.x, c.z) + 1.3, c.z + dz / d * 0.8, dx / d * 13, rr(4, 6.5), dz / d * 13); } }
  });
  if (any) WORLD.douse(f.x, f.z, 16, dt * 2.5);
  if (f.t >= f.dur || W0.t > 240) { // out: look for another fire nearby, otherwise go home
    const nxt = WORLD.fireList().find((g) => g !== f && g.t < g.dur && !g.noFlame && Math.hypot(g.x - f.x, g.z - f.z) < 120); if (nxt) { u.work = { f: nxt, t: 0 }; nxt.assigned = true; return; }
    u.crew.forEach((c) => (c.cpose = 0)); goHome(u);
  }
}
function ambTask(list) {
  const u = unit('amb', SV.stations.fire, list[0].x, list[0].z); if (!u) return false;
  const c0 = list[0]; for (const it of list) it.taken = true;
  const ne = LM.nearestEdge(c0.x, c0.z, 120); if (!ne) return false; const [E, t] = ne;
  return goTo(u, E.ax + E.dx * t, E.az + E.dz * t, (ok) => { if (!ok) { goHome(u); return; } crewAt(u, 'medic', 2); u.state = 'work'; u.work = { list: list.filter((i) => i.P), k: 0, ph: 'walk', t: 0 }; });
}
function workAmb(u, dt) {
  const W0 = u.work, [m1, m2] = u.crew; if (!m1 || !m2) { goHome(u); return; }
  const it = W0.list[W0.k];
  if (!it) { // all loaded: to hospital
    if (W0.ph !== 'hosp') { W0.ph = 'hosp'; u.crew.forEach((c) => LM.hidePerson(c, true)); const H = SV.hospital; if (!H) { goHome(u); return; } const hn = nearestNode(H.x, H.z); if (COMP[hn] !== COMP[nearestNode(u.x, u.z)]) { goHome(u); return; } goTo(u, H.x, H.z + H.d / 2 + 10, (ok) => { if (!ok) { goHome(u); return; } u.state = 'work'; W0.ph = 'unload'; W0.k = 0; crewAt(u, 'medic', 2); }); }
    return;
  }
  const P = it.P;
  if (W0.ph === 'walk') { const a = walk(m1, P.x + 0.9, P.z, dt), b = walk(m2, P.x - 0.9, P.z, dt); if (a && b) { W0.ph = 'kneel'; W0.t = 0; m1.cpose = 3; m2.cpose = 3; } }
  else if (W0.ph === 'kneel') { W0.t += dt; if (W0.t > 5) { W0.ph = 'carry'; m1.cpose = 7; m2.cpose = 7; if (it.mil) P.hors = true; } }
  else if (W0.ph === 'carry') { const ux = u.x - Math.cos(u.yaw) * 0, uz = u.z; const a = walk(m1, ux + 1, uz, dt, 1.0), b = walk(m2, m1.x - 1.9 * Math.sin(m1.yaw), m1.z - 1.9 * Math.cos(m1.yaw), dt, 1.3); LM.liftBody(P, (m1.x + m2.x) / 2, gy(m1.x, m1.z) + 0.85, (m1.z + m2.z) / 2, m1.yaw);
    if (a) { LM.hidePerson(P, true); W0.k++; W0.ph = 'walk'; m1.cpose = 0; m2.cpose = 0; if (W0.k >= 3) W0.list.length = W0.k; } }
  else if (W0.ph === 'unload') { // carry each one from the ambulance into the hospital: in plain view of the scope
    const H = SV.hospital, door = { x: H.x, z: H.z + H.d / 2 + 0.5 }; const pt = W0.list[W0.k];
    if (!pt) { goHome(u); return; }
    m1.cpose = 7; m2.cpose = 7; const a = walk(m1, door.x + 0.6, door.z, dt, 0.9); walk(m2, m1.x - 1.9 * Math.sin(m1.yaw), m1.z - 1.9 * Math.cos(m1.yaw), dt, 1.2);
    LM.liftBody(pt.P, (m1.x + m2.x) / 2, gy(m1.x, m1.z) + 0.85, (m1.z + m2.z) / 2, m1.yaw);
    if (a) { LM.hidePerson(pt.P, true); if (pt.mil) { H.mil = 0; H.wounded = (H.wounded || 0) + 1; } W0.k++; crewAt(u, 'medic', 2); }
  }
}
// road closures: police first, then the road crew; the road reopens only when the work is finished
export function roadBlock(x, z, r, kind, ref) {
  if (!SV.active) return; const ne = LM.nearestEdge(x, z, r + 4); if (!ne) return; const [E, t] = ne; if (E.block) return;
  LM.blockEdge(E, t - r - 8, t + r + 8);
  const task = { E, t, r, kind, ref, x, z, cones: [], state: 'wait', tm: 0 }; SV.tasks.push(task);
  const u = unit('police', SV.stations.police, x, z); if (!u) return; task.police = u;
  const sx = E.ax + E.dx * (E.block.s0 - 6), sz = E.az + E.dz * (E.block.s0 - 6);
  goTo(u, sx, sz, (ok) => { u.state = 'work'; u.x = sx; u.z = sz; u.yaw = Math.atan2(E.dx, E.dz); u.g.visible = true; crewAt(u, 'police', 2); task.state = 'closed'; task.tm = 0; closeRoad(task); });
}
function closeRoad(T) {
  const E = T.E, nx = -E.dz, nz = E.dx;
  for (const s of [E.block.s0 - 2, E.block.s1 + 2]) {
    const cx = E.ax + E.dx * s, cz = E.az + E.dz * s;
    for (let k = -2; k <= 2; k++) { const i = SV.coneN++ % 400; const x = cx + nx * k * E.w / 5, z = cz + nz * k * E.w / 5; _m.compose(_p.set(x, gy(x, z), z), _q.identity(), _s.set(1, 1, 1)); SV.cones.setMatrixAt(i, _m); T.cones.push(i); }
    const j = SV.tapeN++ % 200; _q.setFromAxisAngle(UP, Math.atan2(nx, nz) + Math.PI / 2); _m.compose(_p.set(cx, gy(cx, cz) + 0.85, cz), _q, _s.set(E.w * 0.9, 1, 1)); SV.tape.setMatrixAt(j, _m); T.tape = (T.tape || []).concat(j);
  }
  SV.cones.count = Math.min(400, SV.coneN); SV.tape.count = Math.min(200, SV.tapeN); SV.cones.instanceMatrix.needsUpdate = true; SV.tape.instanceMatrix.needsUpdate = true;
}
function openRoad(T) {
  for (const i of T.cones) SV.cones.setMatrixAt(i, ZM); for (const i of T.tape || []) SV.tape.setMatrixAt(i, ZM); SV.cones.instanceMatrix.needsUpdate = true; SV.tape.instanceMatrix.needsUpdate = true;
  LM.unblockEdge(T.E); if (T.police) goHome(T.police); for (const u of [T.dump, T.exc]) if (u) goHome(u);
}
function workRoad(T, dt) {
  T.tm += dt;
  if (T.police && T.police.crew.length) { const [a, b] = T.police.crew; if (a) { a.cpose = 3; a.yaw = Math.atan2(-T.E.dx, -T.E.dz); } if (b) b.cpose = 0; }
  if (T.state === 'closed' && T.tm > 25) { // send the road crew
    T.state = 'crew'; const E = T.E, cx = E.ax + E.dx * T.t, cz = E.az + E.dz * T.t;
    T.dump = unit('dump', SV.stations.works, cx, cz); T.exc = unit('exc', SV.stations.works, cx, cz); if (T.exc && T.dump) { T.exc.x = T.dump.x; T.exc.z = T.dump.z; T.exc.home = T.dump.home; }
    if (T.dump) goTo(T.dump, E.ax + E.dx * (E.block.s1 + 6), E.az + E.dz * (E.block.s1 + 6), () => { T.dump.state = 'work'; crewAt(T.dump, 'worker', 3); });
    if (T.exc) goTo(T.exc, cx - E.dz * 2, cz + E.dx * 2, () => { T.exc.state = 'work'; T.state = 'repair'; T.tm = 0; });
    if (!T.dump && !T.exc) { T.state = 'repair'; T.tm = 0; }
  }
  if (T.state === 'repair') {
    const ex = T.exc; if (ex) { const bm = ex.g.userData.boom, ar = ex.g.userData.arm; bm.rotation.x = -0.5 + Math.sin(T.tm * 0.5) * 0.35; ar.rotation.x = 1.2 + Math.sin(T.tm * 0.5 + 1) * 0.5; ex.g.rotation.y = ex.yaw + Math.sin(T.tm * 0.25) * 0.6;
      if (rnd() < dt * 2) WORLD.dustAt(ex.x + Math.sin(ex.g.rotation.y) * 7, gy(ex.x, ex.z) + 0.5, ex.z + Math.cos(ex.g.rotation.y) * 7, 1.2); }
    if (T.dump) T.dump.crew.forEach((c, k) => { if (!c.tx2 || walk(c, c.tx2, c.tz2, dt, 0.8)) { c.tx2 = T.x + rr(-6, 6); c.tz2 = T.z + rr(-6, 6); c.cpose = rnd() < 0.5 ? 3 : 0; } });
    let done = false;
    if (T.kind === 'crater') { const c = T.ref, total = 140 + c.R * 18; c.D = Math.max(0, c.D - c.D0 * dt / total); writeCrater(c); done = c.D <= 0.02; }
    else { const b = T.ref; T.acc = (T.acc || 0) + dt; if (T.acc > 3.5) { T.acc = 0; WORLD.clearDebrisNear(b.x, b.z, Math.max(b.w, b.d) * 0.9 + 10, 1); WORLD.shrinkRubble(b, 0.985); } done = T.tm > 240 + Math.max(b.w, b.d) * 8; }
    if (done) { openRoad(T); T.state = 'done'; }
  }
}
/* ---------------- per frame ---------------- */
let scanT = 0;
export function update(dt, time) {
  if (!SV.active) return;
  if ((scanT -= dt) <= 0) {
    scanT = 2.5;
    for (const f of WORLD.fireList()) if (!f.assigned && !f.noFlame && f.dur < 1e6 && f.t < f.dur && f.t > 6 && f.s > 0.6) { if (!fireTask(f)) break; }
    const inc = LIFE.incidents.filter((i) => !i.taken && i.P && LIFE.time - i.t > 8 && (i.P.y === null || i.P.y === undefined || i.P.y < gy(i.P.x, i.P.z) + 2));
    while (inc.length) { const a = inc.shift(); const cl = [a].concat(inc.filter((b) => Math.hypot(b.x - a.x, b.z - a.z) < 60).slice(0, 2)); for (const b of cl) { const k = inc.indexOf(b); if (k >= 0) inc.splice(k, 1); } if (!ambTask(cl)) break; }
  }
  for (const u of SV.units) {
    drive(u, dt);
    if (u.state === 'work' && u.kind === 'fire' && u.work) workFire(u, dt);
    if (u.state === 'work' && u.kind === 'amb' && u.work) workAmb(u, dt);
    if (u.state !== 'idle') place(u, time);
  }
  for (const T of SV.tasks) if (T.state !== 'done' && T.state !== 'wait') workRoad(T, dt);
}
export function status() { return { units: SV.units.filter((u) => u.state !== 'idle').map((u) => u.kind + ':' + u.state), roads: SV.tasks.filter((t) => t.state !== 'done').length }; }
