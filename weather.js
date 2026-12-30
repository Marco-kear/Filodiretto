// weather.js — clear, overcast, rain, thunderstorm, fog, sandstorm, snow. Changes the sky, light and fog of the map
// and fills the air around the camera with rain streaks, snowflakes or blowing sand; storms bring lightning and thunder.
import { THREE, V3, scene, camera, Q, rr, rnd, clamp, tex, SHOCK, SNOW, WET, wind } from './engine.js';

export const KINDS = [['casuale', 'Casuale'], ['sereno', 'Sereno'], ['nuvoloso', 'Nuvoloso'], ['pioggia', 'Pioggia'], ['temporale', 'Temporale'], ['nebbia', 'Nebbia'], ['sabbia', 'Tempesta di sabbia'], ['neve', 'Neve']];
export const WEATHER = { kind: 'sereno', onThunder: null, spawnDust: null, lightning: 0, wind: new V3(1, 0, 0.3) };
const C = (hex) => new THREE.Color(hex);
const mixHex = (a, b, t) => C(a).lerp(C(b), t).getHex();

export function weatherEnv(e0, kind) {
  const e = Object.assign({}, e0), night = e0.stars > 0.5;
  const grey = (amt, col = 0x8c9196) => { e.top = mixHex(e.top, col, amt); e.hor = mixHex(e.hor, mixHex(col, 0xffffff, 0.25), amt); e.fog = mixHex(e.fog, mixHex(col, 0xffffff, 0.2), amt); e.hemiSky = mixHex(e.hemiSky, col, amt * 0.7); };
  if (kind === 'sereno') { e.cloud = e0.cloud * 0.8; e.fogD = e0.fogD * 0.75; }
  if (kind === 'nuvoloso') { e.cloud = 0.68; e.cloudDark = mixHex(e0.cloudDark, 0x5a6068, 0.5); e.sunInt = e0.sunInt * 0.42; e.sunDisk = 0; e.hemiInt = e0.hemiInt * 1.15; grey(0.55); e.fogD = e0.fogD * 1.5; e.exposure = e0.exposure * 1.08; }
  if (kind === 'pioggia') { e.cloud = 1; e.cloudCol = 0xb8bec4; e.cloudDark = 0x4a5058; e.sunInt = e0.sunInt * 0.22; e.sunDisk = 0; e.hemiInt = e0.hemiInt * 1.05; grey(0.78, 0x7c848c); e.fogD = e0.fogD * 2.8 + 0.0002; e.exposure = e0.exposure * 1.15; }
  if (kind === 'temporale') { e.cloud = 1; e.cloudCol = 0x8e949a; e.cloudDark = 0x2a2e34; e.sunInt = e0.sunInt * 0.12; e.sunDisk = 0; e.hemiInt = e0.hemiInt * 0.8; grey(0.9, 0x555c64); e.fogD = e0.fogD * 3.2 + 0.00025; e.exposure = e0.exposure * 1.25; }
  if (kind === 'nebbia') { e.cloud = 0.8; e.sunInt = e0.sunInt * 0.45; e.sunDisk = 0.25; grey(0.75, 0xbfc3c6); e.fog = night ? 0x1c2230 : 0xc4c7c8; e.fogD = e0.fogD * 8 + 0.0009; e.exposure = e0.exposure * 1.05; }
  if (kind === 'sabbia') { e.cloud = 0.35; e.sunInt = e0.sunInt * 0.5; e.sunColor = 0xffc890; e.sunCol = 0xffc890; e.top = night ? 0x2a2018 : 0xb89066; e.hor = night ? 0x4a3a28 : 0xd6a870; e.fog = night ? 0x3a2c1e : 0xc49660; e.hemiSky = 0xd0a070; e.hemiGround = 0xa07848; e.fogD = e0.fogD * 6.5 + 0.0007; e.hazeCol = 0xb08a5a; e.exposure = e0.exposure * 1.05; }
  if (kind === 'neve') { e.cloud = 0.95; e.cloudCol = 0xe4e8ec; e.cloudDark = 0x8a929c; e.sunInt = e0.sunInt * 0.38; e.sunDisk = 0; e.hemiInt = e0.hemiInt * 1.25; grey(0.7, 0xb8c0c8); e.fog = night ? 0x2a3040 : 0xd4d9de; e.fogD = e0.fogD * 2.6 + 0.0003; e.hemiGround = 0xd8dce0; e.exposure = e0.exposure * 1.0; }
  if (night) { e.sunInt = Math.min(e.sunInt, e0.sunInt); e.fog = mixHex(e.fog, e0.fog, 0.7); e.top = mixHex(e.top, e0.top, 0.8); e.hor = mixHex(e.hor, e0.hor, 0.7); e.hemiSky = mixHex(e.hemiSky, e0.hemiSky, 0.7); }
  return e;
}

let rain = null, snow = null, sand = null, bolt = null, boltT = 0, nextBolt = 8, gustT = 0;
const BOX = { x: 70, y: 40, z: 70 };
function makeRain(n, heavy) {
  const pos = new Float32Array(n * 6), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const m = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xc8d2dc, transparent: true, opacity: heavy ? 0.42 : 0.32, depthWrite: false, fog: false }));
  m.frustumCulled = false; m.userData = { n, p: new Float32Array(n * 3), v: heavy ? 11 : 9 };
  for (let i = 0; i < n; i++) { m.userData.p[i * 3] = rr(-BOX.x, BOX.x); m.userData.p[i * 3 + 1] = rr(-BOX.y, BOX.y); m.userData.p[i * 3 + 2] = rr(-BOX.z, BOX.z); }
  scene.add(m); return m;
}
function makePoints(n, col, size, opacity) {
  const pos = new Float32Array(n * 3), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const m = new THREE.Points(g, new THREE.PointsMaterial({ color: col, size, map: tex('glow'), transparent: true, opacity, depthWrite: false, sizeAttenuation: true, fog: false }));
  m.frustumCulled = false; m.userData = { n, p: new Float32Array(n * 3), ph: new Float32Array(n) };
  for (let i = 0; i < n; i++) { m.userData.p[i * 3] = rr(-BOX.x, BOX.x); m.userData.p[i * 3 + 1] = rr(-BOX.y, BOX.y); m.userData.p[i * 3 + 2] = rr(-BOX.z, BOX.z); m.userData.ph[i] = rr(0, 6.28); }
  scene.add(m); return m;
}
function drop(m) { if (m) { scene.remove(m); m.geometry.dispose(); m.material.dispose(); } return null; }
// base: the map's usual wind in m/s (a sheltered gorge 1.5, open sea 9); the weather multiplies it
export function setWeather(kind, base = 3) {
  rain = drop(rain); snow = drop(snow); sand = drop(sand); bolt = drop(bolt);
  WEATHER.kind = kind; const k = Q.ultra ? 1.5 : Q.hi ? 1 : Q.level === 'media' ? 0.55 : 0.25;
  const a = rr(0, 6.28); WEATHER.wind.set(Math.cos(a), 0, Math.sin(a));
  const mul = kind === 'temporale' ? 2.6 : kind === 'sabbia' ? 3 : kind === 'pioggia' ? 1.7 : kind === 'neve' ? 1.3 : kind === 'nuvoloso' ? 1.3 : kind === 'nebbia' ? 0.35 : 1;
  WEATHER.speed = Math.min(26, base * mul * rr(0.8, 1.25)); WEATHER.t = rr(0, 100); wind.copy(WEATHER.wind).multiplyScalar(WEATHER.speed);
  SHOCK.wind.value = Math.max(0.35, Math.min(3.4, WEATHER.speed / 3)); /* how hard trees, grass, rain and snow are pushed */
  SNOW.value = kind === 'neve' ? 0.85 : 0; WET.value = kind === 'temporale' ? 1 : kind === 'pioggia' ? 0.8 : 0;
  if (kind === 'pioggia' || kind === 'temporale') rain = makeRain(Math.round((kind === 'temporale' ? 9000 : 6500) * k), kind === 'temporale');
  if (kind === 'neve') snow = makePoints(Math.round(7000 * k), 0xffffff, 0.16, 0.9);
  if (kind === 'sabbia') sand = makePoints(Math.round(6000 * k), 0xd8b080, 0.11, 0.55);
  nextBolt = rr(4, 10); WEATHER.lightning = 0;
}
function wrap(p, c, i) {
  for (let a = 0; a < 3; a++) { const L = a === 0 ? BOX.x : a === 1 ? BOX.y : BOX.z, o = a === 0 ? c.x : a === 1 ? c.y : c.z; let v = p[i * 3 + a] - o; if (v > L) p[i * 3 + a] -= 2 * L; else if (v < -L) p[i * 3 + a] += 2 * L; }
}
const _bp = new V3();
export function update(dt, zoom) {
  { WEATHER.t += dt; const t = WEATHER.t, g = 1 + 0.28 * Math.sin(t * 0.21) + 0.16 * Math.sin(t * 0.67 + 1.3) + 0.08 * Math.sin(t * 1.9), a = 0.22 * Math.sin(t * 0.13) + 0.1 * Math.sin(t * 0.41), ca = Math.cos(a), sa = Math.sin(a), s = WEATHER.speed * g;
    wind.set((WEATHER.wind.x * ca - WEATHER.wind.z * sa) * s, 0, (WEATHER.wind.x * sa + WEATHER.wind.z * ca) * s); } /* gusts and lulls, and a direction that wanders a little */
  const c = camera.position, wv = WEATHER.wind, wsp = SHOCK.wind.value;
  if (rain) {
    rain.visible = !zoom; const U = rain.userData, p = U.p, pa = rain.geometry.attributes.position.array, v = U.v, sx = wv.x * wsp * 1.6, sz = wv.z * wsp * 1.6;
    for (let i = 0; i < U.n; i++) {
      p[i * 3] += sx * dt; p[i * 3 + 1] -= v * dt; p[i * 3 + 2] += sz * dt; wrap(p, c, i);
      const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2], L = 0.045;
      pa[i * 6] = x; pa[i * 6 + 1] = y; pa[i * 6 + 2] = z; pa[i * 6 + 3] = x - sx * L; pa[i * 6 + 4] = y + v * L; pa[i * 6 + 5] = z - sz * L;
    }
    rain.geometry.attributes.position.needsUpdate = true;
  }
  for (const m of [snow, sand]) {
    if (!m) continue; m.visible = !zoom; const U = m.userData, p = U.p, pa = m.geometry.attributes.position.array, isSnow = m === snow, t = performance.now() * 0.001;
    for (let i = 0; i < U.n; i++) {
      if (isSnow) { p[i * 3] += (wv.x * wsp * 0.8 + Math.sin(t * 0.9 + U.ph[i]) * 0.5) * dt; p[i * 3 + 1] -= (1.0 + (i % 7) * 0.08) * dt; p[i * 3 + 2] += (wv.z * wsp * 0.8 + Math.cos(t * 0.7 + U.ph[i]) * 0.5) * dt; }
      else { p[i * 3] += wv.x * 14 * dt; p[i * 3 + 1] += Math.sin(t * 2 + U.ph[i]) * 0.8 * dt - 0.2 * dt; p[i * 3 + 2] += wv.z * 14 * dt; }
      wrap(p, c, i); pa.set([p[i * 3], p[i * 3 + 1], p[i * 3 + 2]], i * 3);
    }
    m.geometry.attributes.position.needsUpdate = true;
  }
  if (sand && WEATHER.spawnDust && (gustT -= dt) <= 0) { // big walls of dust rolling past
    gustT = rr(0.08, 0.25); camera.getWorldDirection(_bp); const d = rr(40, 900), side = rr(-0.8, 0.8);
    const x = c.x + _bp.x * d - _bp.z * side * d - wv.x * 200, z = c.z + _bp.z * d + _bp.x * side * d - wv.z * 200;
    WEATHER.spawnDust(x, z, wv);
  }
  if (WEATHER.kind === 'temporale') {
    nextBolt -= dt;
    if (nextBolt <= 0) { nextBolt = rr(5, 16); strike(); }
    if (bolt) { boltT -= dt; bolt.visible = boltT > 0 && (boltT > 0.18 || (boltT * 40 | 0) % 2 === 0); if (boltT <= 0) bolt = drop(bolt); }
    WEATHER.lightning = Math.max(0, WEATHER.lightning - dt * 5);
  }
}
function strike() {
  camera.getWorldDirection(_bp); const a = Math.atan2(_bp.z, _bp.x) + rr(-0.7, 0.7), d = rr(1200, 7000);
  const gx = camera.position.x + Math.cos(a) * d, gz = camera.position.z + Math.sin(a) * d, top = rr(700, 1300);
  const pts = []; let x = gx + rr(-150, 150), z = gz + rr(-150, 150), y = top;
  const pushSeg = (x0, y0, z0, x1, y1, z1) => pts.push(x0, y0, z0, x1, y1, z1);
  while (y > 0) { const ny = y - rr(25, 70), nx = x + (gx - x) * 0.15 + rr(-30, 30), nz = z + (gz - z) * 0.15 + rr(-30, 30); pushSeg(x, y, z, nx, Math.max(0, ny), nz); if (rnd() < 0.18) { let bx = nx, by = ny, bz = nz; for (let k = 0; k < 4; k++) { const ex = bx + rr(-60, 60), ey = by - rr(20, 50), ez = bz + rr(-60, 60); pushSeg(bx, by, bz, ex, ey, ez); bx = ex; by = ey; bz = ez; } } x = nx; y = ny; z = nz; }
  bolt = drop(bolt);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  bolt = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: new THREE.Color(6, 6, 8), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false })); bolt.frustumCulled = false; scene.add(bolt);
  boltT = 0.35; WEATHER.lightning = 1;
  if (WEATHER.onThunder) WEATHER.onThunder(d);
}
