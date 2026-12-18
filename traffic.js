// traffic.js — aircraft in the sky: airliners, light planes, civil and military helicopters, fighter pairs.
// They cross the maps now and then; at the airport airliners take off and land on the runways.
import { THREE, V3, camera, rr, rnd, clamp, pick, W } from './engine.js';
import { propGeo } from './world.js';

const TYPES = {
  airliner: { geo: 'airliner', civ: true, souls: 170, hp: 400, R: 30, speed: 120, tints: [0x1f4e8a, 0xb02020, 0x2a7a4a, 0xd8a020, 0x3a3a6a] },
  cessna: { geo: 'cessna', civ: true, souls: 3, hp: 40, R: 6, speed: 55, tints: [0xb02a22, 0x2a4a8a, 0xf2f2ee] },
  heli_civ: { geo: 'heli_civ', civ: true, souls: 4, hp: 70, R: 6, speed: 52, heli: true, rotor: 5.2, blades: 4, tints: [0xd03a2a, 0xf2f2ee, 0x2a4a8a, 0xe8c020] },
  heli_mil: { geo: 'heli_mil', civ: false, souls: 4, hp: 160, R: 9, speed: 60, heli: true, rotor: 8.1, blades: 4, tints: [0x4b5235, 0x5a5f5c] },
  recon: { geo: 'cessna', civ: false, own: true, souls: 0, hp: 60, R: 8, speed: 68, scale: 1.4, tints: [0x8e9498] },
  jet: { geo: 'fighter', civ: false, souls: 1, hp: 60, R: 9, speed: 230, scale: 1.05, tints: [0x8a9096, 0x6a7058] },
};
const LIST = []; let group = null, timer = 0, airport = null, opT = 0;
export const AIRT = { list: LIST, onDown: null, onCrash: null, onRecon: null };
const MATS = new Map();
function material() { let m = MATS.get('m'); if (!m) { m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.15 }); MATS.set('m', m); } return m; }
function tinted(type, tint) { // copy the prop geometry, painting the white (livery) parts in this aircraft's colour
  const key = type + tint; if (MATS.has(key)) return MATS.get(key);
  const g = propGeo(type).clone(), c = g.attributes.color, col = new THREE.Color(tint);
  for (let i = 0; i < c.count; i++) if (c.getX(i) > 0.99 && c.getY(i) > 0.99 && c.getZ(i) > 0.99) c.setXYZ(i, col.r, col.g, col.b);
  MATS.set(key, g); return g;
}
function rotorMesh(R, n) {
  const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: 0x1c1c1c, roughness: 0.6 });
  for (let k = 0; k < n; k++) { const b = new THREE.Mesh(new THREE.BoxGeometry(R, 0.05, R * 0.055), m); b.position.set(Math.cos((k * 2 * Math.PI) / n) * R * 0.5, 0, -Math.sin((k * 2 * Math.PI) / n) * R * 0.5); b.rotation.set(0.06, (k * 2 * Math.PI) / n, 0); g.add(b); } /* n separate blades from the hub, each with a little pitch */
  const disc = new THREE.Mesh(new THREE.CircleGeometry(R, 24), new THREE.MeshBasicMaterial({ color: 0x202020, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide })); disc.rotation.x = -Math.PI / 2; g.add(disc);
  return g;
}
let milZone = false; // over a closed military zone only military aircraft fly
export function initTraffic(parent, map) {
  milZone = !!(map && map.milZone);
  for (const a of LIST) a.mesh.parent && a.mesh.parent.remove(a.mesh); LIST.length = 0; group = parent; timer = rr(25, 70); opT = rr(5, 20);
  airport = map && map.id === 'aeroporto' ? { dep: { x0: -2450, x1: 2600, z: -200 }, arr: { x0: -2250, z: 892 } } : null;
  if (airport) { spawnArrival(true); spawnHeliPad(); }
}
function make(kind, tint) {
  const T = TYPES[kind], g = tinted(T.geo, tint ?? pick(T.tints)), mesh = new THREE.Group(), body = new THREE.Mesh(g, material());
  body.castShadow = true; const s = T.scale || 1; body.scale.setScalar(s); mesh.add(body);
  let rotor = null; if (T.heli) { rotor = rotorMesh(T.rotor, T.blades); rotor.position.y = (kind === 'heli_mil' ? 3.45 : 2.85) * s; mesh.add(rotor); }
  group.add(mesh); const a = { kind, T, mesh, rotor, p: new V3(), v: new V3(), yaw: 0, pitch: 0, roll: 0, hp: T.hp, st: 'fly', t: 0, s };
  LIST.push(a); return a;
}
// a flight straight across the map at a cruising height, entering and leaving beyond the horizon
function spawnCrossing() {
  const r = rnd(), kind = milZone ? (r < 0.5 ? 'heli_mil' : 'jet') : r < 0.3 ? 'airliner' : r < 0.5 ? 'cessna' : r < 0.72 ? 'heli_civ' : r < 0.88 ? 'heli_mil' : 'jet';
  const c = camera.position, a0 = rr(0, 6.283), off = rr(-1500, 1500), D = kind === 'jet' ? 9000 : 6500;
  const nx = Math.cos(a0), nz = Math.sin(a0), px = -nz, pz = nx, sx = c.x - nx * D + px * off, sz = c.z - nz * D + pz * off;
  const alt = kind === 'airliner' ? rr(1300, 2600) : kind === 'cessna' ? rr(350, 800) : kind === 'jet' ? rr(500, 1400) : rr(110, 320);
  const n = kind === 'jet' ? 2 : 1;
  for (let k = 0; k < n; k++) { const a = make(kind); const sp = a.T.speed * rr(0.9, 1.1); a.p.set(sx - px * k * 60 - nx * k * 80, 0, sz - pz * k * 60 - nz * k * 80); a.alt = alt + k * 15; a.p.y = Math.max(W.H(a.p.x, a.p.z) + 80, alt); a.v.set(nx * sp, 0, nz * sp); a.life = (2 * D) / sp + 10; }
}
function spawnArrival(first) { // on final approach to runway 2, 3° glide slope
  const A = airport.arr, a = make('airliner'); const dist = first ? rr(2500, 5000) : rr(9000, 12000);
  a.p.set(A.x0 - dist, 0, A.z); a.p.y = W.H(A.x0, A.z) + dist * Math.tan(3 * Math.PI / 180) + 15; a.v.set(72, 0, 0); a.st = 'final';
}
function spawnDeparture() { const A = airport.dep, a = make('airliner'); a.p.set(A.x0, W.H(A.x0, A.z) + 0.2, A.z); a.v.set(0.1, 0, 0); a.st = 'roll'; }
function spawnHeliPad() { const a = make(rnd() < 0.5 ? 'heli_civ' : 'heli_mil'); a.p.set(1450, 0, 300); a.p.y = W.H(1450, 300) + 0.1; a.v.set(0, 0, 0); a.st = 'pad'; a.t = rr(20, 90); }
export function updateTraffic(dt) {
  if (!group) return;
  if ((timer -= dt) <= 0) { timer = rr(55, 150); if (LIST.filter((a) => a.st === 'fly').length < 3) spawnCrossing(); }
  if (airport && (opT -= dt) <= 0) { opT = rr(70, 140); if (!LIST.some((a) => a.st === 'roll' || a.st === 'climb')) (rnd() < 0.5 ? spawnDeparture : spawnArrival)(false); }
  for (let i = LIST.length - 1; i >= 0; i--) {
    const a = LIST[i]; a.t += dt; let gone = false;
    if (a.rotor) a.rotor.rotation.y += dt * (a.st === 'pad' && a.t > 0 ? 3 : 32);
    if (a.st === 'inbound' || a.st === 'orbit') stepRecon(a, dt);
    else if (a.st === 'fly') { a.p.addScaledVector(a.v, dt); const floor = W.H(a.p.x, a.p.z) + (a.T.heli ? 60 : 150); a.p.y += (Math.max(floor, a.alt) - a.p.y) * Math.min(1, dt * 0.3); if ((a.life -= dt) <= 0) gone = true; }
    else if (a.st === 'final') { const A = airport.arr, gy = W.H(a.p.x, A.z); a.p.addScaledVector(a.v, dt); const d = A.x0 - a.p.x; const want = gy + Math.max(0, d) * Math.tan(3 * Math.PI / 180) + 2.5; a.p.y += (want - a.p.y) * Math.min(1, dt * 1.5); if (d < 0) { a.st = 'rollout'; a.p.y = gy + 0.3; } }
    else if (a.st === 'rollout') { const sp = Math.max(9, a.v.x - 2.2 * dt * 1.6); a.v.x = sp; a.p.x += sp * dt; a.p.y = W.H(a.p.x, a.p.z) + 0.3; if (sp <= 9.5) { a.st = 'taxi'; a.t = 0; } }
    else if (a.st === 'taxi') { const tz = 780, dz = tz - a.p.z; if (Math.abs(dz) > 0.5) { a.p.z += Math.sign(dz) * Math.min(Math.abs(dz), 7 * dt); a.v.set(4, 0, Math.sign(dz) * 7); } else a.v.set(7, 0, 0); a.p.x += a.v.x * dt * (Math.abs(dz) > 0.5 ? 0.4 : 1); a.p.y = W.H(a.p.x, a.p.z) + 0.3; if (a.t > 70) gone = true; }
    else if (a.st === 'roll') { const sp = Math.min(80, a.v.x + 2.4 * dt); a.v.x = sp; a.p.x += sp * dt; a.p.y = W.H(a.p.x, a.p.z) + 0.3; if (sp > 76) { a.st = 'climb'; a.t = 0; } }
    else if (a.st === 'climb') { a.v.x = Math.min(95, a.v.x + 1.2 * dt); a.v.y = Math.min(9, a.t * 3); a.v.z = a.t > 25 ? -Math.min(30, (a.t - 25) * 1.5) : 0; a.p.addScaledVector(a.v, dt); if (a.t > 120) gone = true; }
    else if (a.st === 'pad') { if (a.t > 0) { a.t -= dt * 2; } else { a.v.y = Math.min(6, a.v.y + dt * 2); a.p.y += a.v.y * dt; if (a.p.y > W.H(a.p.x, a.p.z) + 60) { a.st = 'fly'; const h = rr(0, 6.28), sp = a.T.speed; a.v.set(Math.cos(h) * sp, 0, Math.sin(h) * sp); a.alt = rr(150, 300); a.life = 200; spawnHeliPadLater(); } } }
    else if (a.st === 'down') { a.v.y -= 9.81 * dt; a.v.multiplyScalar(1 - 0.08 * dt); a.p.addScaledVector(a.v, dt); a.roll += dt * (a.T.heli ? 4 : 1.2); a.pitch = Math.max(-1.2, a.pitch - dt * 0.4); if (a.T.heli) a.yaw += dt * 5; const gy = W.H(a.p.x, a.p.z); if (a.p.y <= gy + 0.5) { a.p.y = gy; a.st = 'wreck'; a.t = 0; if (AIRT.onCrash) AIRT.onCrash(a); } }
    else if (a.st === 'wreck') { if (a.rotor) a.rotor.visible = false; }
    else if (a.st === 'gone') gone = true;
    if (gone) { group.remove(a.mesh); LIST.splice(i, 1); continue; }
    if (a.st !== 'down' && a.st !== 'wreck') { const hs = Math.hypot(a.v.x, a.v.z); if (hs > 0.5) { const ny = Math.atan2(a.v.x, a.v.z); let dy = ny - a.yaw; while (dy > Math.PI) dy -= 6.283; while (dy < -Math.PI) dy += 6.283; a.yaw += dy * Math.min(1, dt * 1.5); a.roll = clamp(-dy * 2, -0.5, 0.5); } a.pitch = a.T.heli ? (hs > 5 ? 0.12 : 0) : Math.atan2(a.v.y, Math.max(1, hs)); }
    a.mesh.position.copy(a.p); a.mesh.rotation.set(0, 0, 0); a.mesh.rotateY(a.yaw); a.mesh.rotateX(-a.pitch); a.mesh.rotateZ(a.roll);
  }
}
function spawnHeliPadLater() { setTimeout(() => { if (airport && group) spawnHeliPad(); }, 60000); }
// reconnaissance flight: comes in from behind the shooter, flies two wide circles over the area, then leaves
// allied aircraft flown by game.js (attack helicopter, strike jet): never hit by the player's own fire
export function makeAlly(kind) { if (!group) return null; const a = make(kind, kind === 'jet' ? 0x8a9096 : 0x55603c); a.st = 'ally'; a.T = Object.assign({}, a.T, { own: true }); return a; }
export function callRecon(T) {
  const a = make('recon'), c = camera.position, h = Math.atan2(T.z - c.z, T.x - c.x) + Math.PI;
  a.p.set(T.x + Math.cos(h) * 4000, 0, T.z + Math.sin(h) * 4000); a.alt = W.H(T.x, T.z) + 900; a.p.y = Math.max(a.alt, W.H(a.p.x, a.p.z) + 200);
  a.c = { x: T.x, z: T.z }; a.st = 'inbound'; a.ang = h; a.R = 750; a.sweep = 0; a.laps = 0;
  const sp = a.T.speed; a.v.set(-Math.cos(h) * sp, 0, -Math.sin(h) * sp); return a;
}
function stepRecon(a, dt) {
  const sp = a.T.speed;
  if (a.st === 'inbound') { a.p.addScaledVector(a.v, dt); if (Math.hypot(a.p.x - a.c.x, a.p.z - a.c.z) <= a.R) { a.st = 'orbit'; a.ang = Math.atan2(a.p.z - a.c.z, a.p.x - a.c.x); a.t = 0; } }
  else if (a.st === 'orbit') {
    a.ang += (sp / a.R) * dt; a.laps += (sp / a.R) * dt / 6.283; const nx = a.c.x + Math.cos(a.ang) * a.R, nz = a.c.z + Math.sin(a.ang) * a.R; a.v.set((nx - a.p.x) / Math.max(dt, 1e-3), 0, (nz - a.p.z) / Math.max(dt, 1e-3)); a.p.x = nx; a.p.z = nz;
    if ((a.sweep -= dt) <= 0) { a.sweep = 0.5; if (AIRT.onRecon) AIRT.onRecon(a, false); }
    if (a.laps >= 2) { a.st = 'fly'; a.alt = a.p.y; a.life = 80; const t = a.ang + Math.PI / 2; a.v.set(Math.cos(t) * sp, 0, Math.sin(t) * sp); if (AIRT.onRecon) AIRT.onRecon(a, true); }
  }
  a.p.y += (a.alt - a.p.y) * Math.min(1, dt * 0.5);
}
// does point p touch an aircraft?
export function hitAir(p) { for (const a of LIST) { if (a.st === 'wreck' || a.T.own) continue; const R = a.T.R * a.s; if (a.p.distanceToSquared(p) < R * R && Math.abs(p.y - a.p.y - 2) < Math.max(3, R * 0.25)) return a; } return null; }
export function damageAir(a, dmg) {
  if (a.st === 'down' || a.st === 'wreck') return false; a.hp -= dmg; if (a.hp > 0) return false;
  const onGround = a.st === 'roll' || a.st === 'rollout' || a.st === 'taxi' || (a.st === 'pad' && a.p.y < W.H(a.p.x, a.p.z) + 1);
  if (onGround) { a.st = 'wreck'; a.v.set(0, 0, 0); if (AIRT.onDown) AIRT.onDown(a, true); if (AIRT.onCrash) AIRT.onCrash(a); return true; }
  a.st = 'down'; a.v.y = Math.min(a.v.y, 0) - 2; if (AIRT.onDown) AIRT.onDown(a, false); return true;
}
window.__AIRT = AIRT;
