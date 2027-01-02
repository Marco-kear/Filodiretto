// ground.js — the living ground round the camera. The map is far too big to plant everywhere, so the country is laid out in
// 32 m squares as the camera comes near and taken up again behind it: grass, hay, grain and root crops as instanced tufts that
// sway in the wind and bow to a blast, and the small things of bits.js (stones, flowers, fallen wood, wrack on the beach,
// litter in the streets) merged into one mesh per square. What grows where is read from the painted ground, the woods,
// the plots the terrain shader draws, the water line, the roads and the houses.
import { THREE, W, Q, FOREST, SETTLE, SHOCK, fieldAt, foliageMat, camera, renderer } from './engine.js';
import { MB, BITS } from './bits.js';
import { onRoad, nearHouse, inClearing, onPatch } from './town.js';

const CS = 32, BS = 64, TAU = Math.PI * 2;
const rng = (seed) => { let s = (seed >>> 0) || 1; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const h2 = (x, y) => { let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) >>> 0; h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const vn = (x, y) => { const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), a = h2(ix, iy), b = h2(ix + 1, iy), c = h2(ix, iy + 1), d = h2(ix + 1, iy + 1), ab = a + (b - a) * ux; return ab + (c + (d - c) * ux - ab) * uy; };
const lin = (v) => Math.pow(v / 255, 2.2);

// small things per square metre at 'alta' · how much of the ground is under grass
const CD = { meadow: 0.05, alp: 0.05, tundra: 0.05, steppe: 0.038, savanna: 0.038, desert: 0.022, wood: 0.08, conif: 0.07, beach: 0.05, bank: 0.06, marsh: 0.075, shallow: 0.03, rock: 0.06, road: 0.04, yard: 0.035, paved: 0.005, plough: 0.03, crop: 0.008, hay: 0.02 };
const GD = { meadow: 1, alp: 1, tundra: 0.92, steppe: 0.72, savanna: 0.8, desert: 0.1, wood: 0.5, conif: 0.28, bank: 0.95, rock: 0.2, road: 0.95, yard: 0.85, plough: 0.02, hay: 1 };
const CDMAX = 0.08, KINDS = ['lawn', 'dry', 'hay', 'wheat', 'maize', 'root'];

export const GROUND = { on: false, group: null, cells: new Map(), pools: {}, scars: [], U: { gf: { value: new THREE.Vector4(0, 0, 50, 100) }, gv: { value: 1 }, tr: { value: null } }, stats: { cells: 0, tufts: 0, bits: 0, ms: 0, near: 0 } };
let APRON = 0, YARD = null; // the band of gravel against the walls (metres), the colour of the ground between the houses
let P = null, THEME = 'euro', LAND = 0, SEA = 0, TAB = {}, SEED = 1, CMAT = null, GRASS = true, CHASE = true, TPL = new Map(), PAINT = null, GCOL = null, FIRST = 0;

/* ---------- the sward and the crops ---------- */
// One instance is a patch of turf a good metre across, not a tuft: laid a metre apart they close into an unbroken sward.
// Far squares get fewer, wider patches, so the ground stays covered to the edge of the ring at a third of the cost.
// Crops are the plants themselves: grain as a close stand, maize and roots plant by plant along their rows.
function patchGeo(kind) {
  const R = rng(kind.length * 7919 + kind.charCodeAt(0) * 131 + 5), rr = (a, b) => a + (b - a) * R(), Pp = [], C = [], I = [];
  const tri = (x, z, y0, h, w, yaw, lean, c0, c1) => { const ca = Math.cos(yaw), sa = Math.sin(yaw), i0 = Pp.length / 3; Pp.push(x + sa * w, y0, z - ca * w, x - sa * w, y0, z + ca * w, x + ca * lean, y0 + h, z + sa * lean); C.push(c0[0], c0[1], c0[2], c0[0], c0[1], c0[2], c1[0], c1[1], c1[2]); I.push(i0, i0 + 1, i0 + 2); };
  const grid = (n, side, f) => { for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) f((i + R()) / n * side - side / 2, (j + R()) / n * side - side / 2); };
  if (kind === 'lawn') { const bl = (x, z) => { const g = rr(0.9, 1.1), h = R() < 0.1 ? rr(0.3, 0.42) : rr(0.13, 0.28); tri(x, z, 0, h, rr(0.045, 0.075), rr(0, TAU), rr(0.02, 0.13), [0.66 * g, 0.72 * g, 0.54 * g], [1.12 * g, 1.26 * g, 0.84 * g]); }; grid(6, 1.3, bl); for (let k = 0; k < 6; k++) bl(rr(-0.65, 0.65), rr(-0.65, 0.65)); }
  else if (kind === 'dry') grid(5, 1.3, (x, z) => { const g = rr(0.85, 1.12); tri(x, z, 0, rr(0.14, 0.44), rr(0.035, 0.06), rr(0, TAU), rr(0.06, 0.3), [0.62 * g, 0.6 * g, 0.5 * g], [1.18 * g, 1.1 * g, 0.86 * g]); });
  else if (kind === 'hay') { grid(6, 1.3, (x, z) => { const g = rr(0.88, 1.12); tri(x, z, 0, rr(0.45, 0.95), rr(0.03, 0.05), rr(0, TAU), rr(0.08, 0.4), [0.6 * g, 0.66 * g, 0.48 * g], [1.2 * g, 1.28 * g, 0.86 * g]); }); for (let k = 0; k < 9; k++) { const x = rr(-0.6, 0.6), z = rr(-0.6, 0.6), h = rr(0.85, 1.2), a = rr(0, TAU), l = rr(0.04, 0.25); tri(x, z, 0, h, 0.012, a, l, [0.7, 0.74, 0.5], [1.4, 1.36, 0.95]); tri(x + Math.cos(a) * l * 0.85, z + Math.sin(a) * l * 0.85, h * 0.84, 0.2, 0.028, a + 1.57, 0.05, [1.6, 1.48, 1.0], [1.85, 1.72, 1.24]); } }
  else if (kind === 'wheat') grid(6, 1.3, (x, z) => { const h = rr(0.74, 0.96), a = rr(0, TAU), l = rr(0.02, 0.13), g = rr(0.9, 1.1); tri(x, z, 0, h, 0.02, a, l, [0.3 * g, 0.24 * g, 0.08 * g], [0.62 * g, 0.48 * g, 0.16 * g]); tri(x + Math.cos(a) * l * 0.82, z + Math.sin(a) * l * 0.82, h * 0.8, 0.27, 0.036, a + 1.3, 0.06, [0.7 * g, 0.54 * g, 0.18 * g], [0.9 * g, 0.72 * g, 0.28 * g]); });
  else if (kind === 'maize') { const h = 2.15, g = 1; tri(0, 0, 0, h, 0.035, 0.3, 0.06, [0.08, 0.15, 0.04], [0.14, 0.24, 0.06]);
    for (let k = 0; k < 7; k++) { const a = k * 2.4 + rr(-0.3, 0.3), hy = 0.45 + k * 0.23, L = rr(0.45, 0.68), i0 = Pp.length / 3; Pp.push(0, hy - 0.07, 0, 0, hy + 0.1, 0, Math.cos(a) * L, hy + rr(-0.05, 0.22), Math.sin(a) * L); C.push(0.06 * g, 0.14 * g, 0.03 * g, 0.07 * g, 0.15 * g, 0.035 * g, 0.17 * g, 0.31 * g, 0.07 * g); I.push(i0, i0 + 1, i0 + 2); }
    tri(0.04, 0, h - 0.05, 0.3, 0.05, 1.2, 0.05, [0.42, 0.36, 0.14], [0.62, 0.52, 0.22]); }
  else if (kind === 'root') for (let k = 0; k < 7; k++) { const a = k / 7 * TAU + rr(-0.3, 0.3), g = rr(0.85, 1.15); tri(Math.cos(a) * 0.04, Math.sin(a) * 0.04, 0, rr(0.24, 0.4), rr(0.09, 0.13), a, rr(0.2, 0.38), [0.03 * g, 0.075 * g, 0.022 * g], [0.08 * g, 0.2 * g, 0.048 * g]); }
  const g = new THREE.BufferGeometry(), N = new Float32Array(Pp.length); for (let i = 1; i < N.length; i += 3) N[i] = 1; // every blade is lit like the ground it grows on
  g.setAttribute('position', new THREE.Float32BufferAttribute(Pp, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6); return g;
}
const TREAD_GLSL = `float tr = texture2D(tTr, gW.xz / 512.0).r;`; // how hard this spot has been driven over
function grassMat(kind) {
  const m = foliageMat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0, side: THREE.DoubleSide }), 'gr_' + kind), f = m.onBeforeCompile;
  m.onBeforeCompile = (sh) => { f(sh); sh.uniforms.uGF = GROUND.U.gf; sh.uniforms.uGV = GROUND.U.gv; sh.uniforms.tTr = GROUND.U.tr;
    // the sward sinks into the ground towards the edge of the ring, so there is never a line where it stops; where wheels and tracks have passed it lies flat
    sh.vertexShader = 'uniform vec4 uGF; uniform float uGV; uniform sampler2D tTr;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
      { vec3 gW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz; ${TREAD_GLSL}
        // under a wheel or a track everything is crushed; under the belly only what stands taller than the hull clears is bent over
        float la = fract(sin(dot(floor(gW.xz * 3.0), vec2(12.9898, 78.233))) * 43758.5453), lb = la * 6.2832, y0 = transformed.y;
        float crush = smoothstep(0.76, 0.96, tr), bent = smoothstep(0.2, 0.5, tr) * (1.0 - crush), clr = 0.34 + 0.1 * la, over = max(y0 - clr, 0.0) * bent;
        transformed.xz += vec2(cos(lb), sin(lb)) * (min(y0, 0.5) * 0.5 * crush + min(over, 0.55) * 0.6); // what is knocked over lies in a low mat, it does not reach across the field
        transformed.y = (y0 - over) * (1.0 - 0.9 * crush) * (1.0 - smoothstep(uGF.z, uGF.w, distance(gW.xz, uGF.xy))) * uGV; }
      #endif`); };
  m.customProgramCacheKey = () => 'ground-sward';
  return m;
}
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), _c = new THREE.Color(), _d = new THREE.Vector3();
function makePool(kind, cap) {
  cap = Math.max(BS, Math.ceil(cap / BS) * BS); const mesh = new THREE.InstancedMesh(patchGeo(kind), grassMat(kind), cap);
  for (let i = 0; i < cap; i++) mesh.setMatrixAt(i, ZERO); mesh.setColorAt(0, _c.setRGB(1, 1, 1)); mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = true; mesh.userData = {}; mesh.matrixAutoUpdate = false; GROUND.group.add(mesh);
  const free = []; for (let b = cap / BS - 1; b >= 0; b--) free.push(b); mesh.count = 0; return { kind, mesh, free, cap, used: new Uint8Array(cap / BS), hi: 0 };
}
// writes one square's patches of a kind into free blocks of the pool; returns the blocks it took. L: x y z width height yaw r g b
function putTufts(pool, L) {
  const blocks = [], mesh = pool.mesh, n = L.length / 9; let k = 0;
  while (k < n && pool.free.length) { let fi = pool.free.length - 1; if (pool.free[fi] > pool.hi) { let best = fi; for (let q = 0; q < pool.free.length; q++) if (pool.free[q] < pool.free[best]) best = q; fi = best; } /* the lowest free block, so the part of the pool that is drawn stays short */
    const b = pool.free[fi]; pool.free[fi] = pool.free[pool.free.length - 1]; pool.free.pop(); const i0 = b * BS, cnt = Math.min(BS, n - k); blocks.push(b); pool.used[b] = 1; if (b + 1 > pool.hi) pool.hi = b + 1;
    for (let j = 0; j < BS; j++) { const i = i0 + j; if (j < cnt) { const o = (k + j) * 9; _q.setFromAxisAngle(UP, L[o + 5]); _m.compose(_p.set(L[o], L[o + 1], L[o + 2]), _q, _s.set(L[o + 3], L[o + 4], L[o + 3])); mesh.setMatrixAt(i, _m); mesh.setColorAt(i, _c.setRGB(L[o + 6], L[o + 7], L[o + 8])); } else mesh.setMatrixAt(i, ZERO); }
    mesh.instanceMatrix.addUpdateRange(i0 * 16, BS * 16); mesh.instanceColor.addUpdateRange(i0 * 3, BS * 3); k += cnt; }
  if (blocks.length) { mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true; mesh.count = pool.hi * BS; }
  return blocks;
}
function freeTufts(pool, blocks) { const mesh = pool.mesh; for (const b of blocks) { for (let j = 0; j < BS; j++) mesh.setMatrixAt(b * BS + j, ZERO); mesh.instanceMatrix.addUpdateRange(b * BS * 16, BS * 16); pool.free.push(b); pool.used[b] = 0; } while (pool.hi > 0 && !pool.used[pool.hi - 1]) pool.hi--; mesh.count = pool.hi * BS; if (blocks.length) mesh.instanceMatrix.needsUpdate = true; }

/* ---------- where wheels and tracks have passed ---------- */
// Half-metre squares, 32 m to a chunk, kept for the whole battle; the squares laid out round the camera show theirs through one
// texture that wraps every 512 m (the ring is never that wide), each chunk written into its own block of it.
const TR = { N: 1024, TX: 0.5, tex: null, chunks: new Map(), dirty: new Set(), raw: true, zero: new Uint8Array(4096) };
function treadInit() {
  if (!TR.tex) { const t = new THREE.DataTexture(new Uint8Array(TR.N * TR.N), TR.N, TR.N, THREE.RedFormat, THREE.UnsignedByteType); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; t.unpackAlignment = 1; t.needsUpdate = true; TR.tex = t; GROUND.U.tr.value = t; try { renderer.initTexture(t); } catch (e) { /* uploaded at first use */ } }
  else { TR.tex.image.data.fill(0); TR.tex.needsUpdate = true; }
  TR.chunks.clear(); TR.dirty.clear();
}
// shows a chunk (or bare ground, if nothing ever drove there) in the block of the texture its square owns
function treadShow(ix, iz) {
  const bx = ((ix % 16) + 16) % 16, bz = ((iz % 16) + 16) % 16, data = TR.chunks.get(ix * 100003 + iz) || TR.zero, img = TR.tex.image.data;
  for (let r = 0; r < 64; r++) img.set(data.subarray(r * 64, r * 64 + 64), (bz * 64 + r) * TR.N + bx * 64);
  if (!TR.raw) { TR.tex.needsUpdate = true; return; }
  try { const gl = renderer.getContext(), p = renderer.properties.get(TR.tex); if (!p || !p.__webglTexture) { TR.tex.needsUpdate = true; return; }
    renderer.state.bindTexture(gl.TEXTURE_2D, p.__webglTexture); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, bx * 64, bz * 64, 64, 64, gl.RED, gl.UNSIGNED_BYTE, data);
  } catch (e) { TR.raw = false; TR.tex.needsUpdate = true; }
}
// a vehicle at (x, z) heading h: what stands under its wheels or tracks goes down for good, and what passes under its belly is bent over
export function groundTread(x, z, h, wid, len, trk, V) {
  if (!GROUND.on || !TR.tex || !GRASS) return; if (V) { if (V.gtx !== undefined && (x - V.gtx) ** 2 + (z - V.gtz) ** 2 < 0.12) return; V.gtx = x; V.gtz = z; }
  const TX = TR.TX, fx = Math.sin(h), fz = Math.cos(h), hl = len * 0.47, hw = wid * 0.5, sw = trk ? 0.65 : 0.42, mid = trk ? 170 : 100, ext = Math.hypot(hl, hw) + 0.6;
  const a0 = Math.floor((x - ext) / TX), a1 = Math.floor((x + ext) / TX), b0 = Math.floor((z - ext) / TX), b1 = Math.floor((z + ext) / TX); let lk = 1e18, ch = null;
  for (let gz = b0; gz <= b1; gz++) for (let gx = a0; gx <= a1; gx++) { const px = (gx + 0.5) * TX - x, pz = (gz + 0.5) * TX - z, lz = px * fx + pz * fz, lx = px * fz - pz * fx; if (Math.abs(lz) > hl + 0.2 || Math.abs(lx) > hw + 0.15) continue;
    const v = Math.abs(lx) > hw - sw ? 255 : mid, k = (gx >> 6) * 100003 + (gz >> 6); if (k !== lk) { lk = k; ch = TR.chunks.get(k); if (!ch) { if (TR.chunks.size > 6000) { let n = 0; for (const q of TR.chunks.keys()) { TR.chunks.delete(q); if (++n > 400) break; } } ch = new Uint8Array(4096); TR.chunks.set(k, ch); } }
    const i = (gz & 63) * 64 + (gx & 63); if (ch[i] < v) { ch[i] = v; TR.dirty.add(k); } }
}

/* ---------- small things ---------- */
function bitMat() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => { sh.uniforms.uTime = SHOCK.time; sh.uniforms.uWind = SHOCK.wind; sh.uniforms.tTr = GROUND.U.tr;
    // plants sway, and go down with the grass where a vehicle has passed; stones and timber stay as they are
    sh.vertexShader = 'attribute float aF, aY; uniform float uTime, uWind; uniform sampler2D tTr;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      { vec3 gW = (modelMatrix * vec4(position, 1.0)).xyz; ${TREAD_GLSL} tr = smoothstep(0.76, 0.96, tr) * min(1.0, aF * 12.0);
        float ph = position.x * 0.9 + position.z * 1.3; transformed.xz += vec2(sin(uTime * 1.7 + ph), cos(uTime * 1.3 + ph * 0.7)) * aF * 0.09 * uWind * (1.0 - tr);
        transformed.y -= aY * 0.86 * tr; }`); };
  m.customProgramCacheKey = () => 'ground-bits2';
  return m;
}
function tpl(B, v) {
  const k = B.id * 8 + v; let t = TPL.get(k); if (t) return t;
  const b = new MB(B.id * 977 + v * 131 + 7); B.make(b);
  t = { p: new Float32Array(b.p), n: new Float32Array(b.n), c: new Float32Array(b.c), f: new Float32Array(b.f), i: new Uint16Array(b.i), nv: b.p.length / 3 }; TPL.set(k, t); return t;
}
// the tables of what lies where, for the country this map is in
function buildTables() {
  TAB = {}; for (const B of BITS) { if (B.t && !B.t.split(' ').includes(THEME)) continue; for (const k in B.w) (TAB[k] ||= []).push(B); }
  TAB.hay = TAB.meadow || [];
}

/* ---------- what the ground is at a point ---------- */
function paintAt(x, z, out) {
  if (PAINT) { const n = PAINT.n, S = PAINT.S, ix = Math.min(n - 1, Math.max(0, ((x / S + 0.5) * n) | 0)), iz = Math.min(n - 1, Math.max(0, ((z / S + 0.5) * n) | 0)), o = (iz * n + ix) * 4, d = PAINT.d; out[0] = d[o]; out[1] = d[o + 1]; out[2] = d[o + 2]; return out; }
  let c = null; try { c = GCOL ? GCOL(x, z) : null; } catch (e) { c = null; } if (c) { out[0] = c[0]; out[1] = c[1]; out[2] = c[2]; } else { out[0] = 120; out[1] = 128; out[2] = 84; } return out;
}
const _pc = [0, 0, 0];
// what a plot grows: 1 grain, 2 roots, 3 maize, 4 hay, 5 ploughed, 0 pasture (the same shares the terrain shader paints)
const cropOf = (ph) => ph < 0.34 ? 0 : ph < 0.46 ? 1 : ph < 0.52 ? 3 : ph < 0.68 ? 5 : ph < 0.86 ? 2 : 4;
// -> biome name; fills S (y, tint r g b, crop kind)
function site(x, z, S) {
  const H = W.H, y = H(x, z); S.y = y; S.crop = 0; if (W.onDeck && W.onDeck(x, z)) return 'none'; // nothing grows on a bridge
  const c = paintAt(x, z, _pc), r = lin(c[0]), g = lin(c[1]), b = lin(c[2]), mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  S.r = r; S.g = g; S.b = b;
  if (W.hasWater) { const wy = W.waterY || 0;
    if (y < wy + 0.1) return SEA ? (y > wy - 1.2 ? 'shallow' : 'none') : (y > wy - 0.75 ? 'marsh' : 'none');
    if (y < wy + (SEA ? 1.9 : 1.3)) return SEA ? 'beach' : 'bank'; }
  if (mx - mn < 0.055 && mx < 0.4) return 'paved';
  const sl = Math.hypot(H(x + 2, z) - y, H(x, z + 2) - y) / 2; if (sl > 0.58) return 'rock';
  const fa = FOREST.at ? FOREST.at(x, z) : 0; if (fa > 0.55) { S.r *= 0.6; S.g *= 0.66; S.b *= 0.55; return THEME === 'alpine' || THEME === 'siberia' ? 'conif' : 'wood'; }
  const lum = (c[0] + c[1] + c[2]) / 3; if (lum > 200 && Math.abs(c[0] - c[2]) < 28) return THEME === 'alpine' ? 'rock' : 'none';
  const green = (c[1] - c[0] * 0.8) / 60, sandy = c[0] > 165 && c[0] - c[2] > 40;
  if (SETTLE.at(x, z) > 0.45) { // between the houses nothing is sown: short grass kept down, or swept earth
    if (SETTLE.dist(x, z) < APRON || SETTLE.core(x, z) > 0.5) return 'paved'; // against the walls, and in the heart of a town, the ground is laid hard
    if (THEME === 'africa' || THEME === 'arab') { if (green > 0.15 && !sandy) return 'none'; }
    else if (green > 0.15 && !sandy && YARD) { const k = Math.max(r, g, b) > 1e-4 ? (0.3 * r + 0.5 * g + 0.2 * b) / (0.3 * YARD[0] + 0.5 * YARD[1] + 0.2 * YARD[2]) : 1, q = Math.min(1.25, Math.max(0.8, k)); S.r = YARD[0] * q; S.g = YARD[1] * q; S.b = YARD[2] * q; return 'yard'; }
    else if (THEME !== 'africa' && THEME !== 'arab') return 'yard'; }
  if (green > 0.15 && !sandy) {
    if (LAND >= 0.4 && sl < 0.12 && !(W.hasWater && y < (W.waterY || 0) + 3.4) && !inClearing(x, z)) { const F = fieldAt(x, z); if (F.td > 1.6) { const k = cropOf(F.ph); if (k === 5) return 'plough'; if (k === 4) return 'hay'; if (k) { S.crop = k; return 'crop'; } } }
    return THEME === 'alpine' ? 'alp' : THEME === 'siberia' ? 'tundra' : THEME === 'africa' ? 'savanna' : THEME === 'arab' ? 'steppe' : 'meadow';
  }
  return THEME === 'africa' ? 'savanna' : THEME === 'siberia' ? 'tundra' : sandy && THEME === 'arab' ? 'desert' : sandy ? 'steppe' : THEME === 'arab' ? 'desert' : 'steppe';
}
const scarred = (L, x, z) => { for (let i = 0; i < L.length; i += 3) { const dx = x - L[i], dz = z - L[i + 1]; if (dx * dx + dz * dz < L[i + 2]) return true; } return false; };
const cellSeed = (ix, iz) => Math.imul(ix, 73856093) ^ Math.imul(iz, 19349663) ^ SEED;
const scarsOf = (x0, z0) => { const SC = []; for (const s of GROUND.scars) if (s.x + s.r > x0 && s.x - s.r < x0 + CS && s.z + s.r > z0 && s.z - s.r < z0 + CS) SC.push(s.x, s.z, s.r * s.r); return SC; };

/* ---------- a square of country ---------- */
// the sward and the crops of a square. lod 0: close to the eye, every patch; lod 1: farther off, fewer and wider
function grassCell(cell, lod) {
  cell.lod = lod; if (!GRASS || !cell.any) return;
  const { x0, z0, bio, inf } = cell, R = rng(cellSeed(cell.ix, cell.iz) ^ (lod ? 0x51ed27 : 0x2f6b19)), rr = (a, b) => a + (b - a) * R(), LN = P.lat, st = CS / (LN - 1);
  const node = (x, z) => Math.min(LN - 1, Math.max(0, Math.round((z - z0) / st + (R() - 0.5) * 0.9))) * LN + Math.min(LN - 1, Math.max(0, Math.round((x - x0) / st + (R() - 0.5) * 0.9)));
  const SC = scarsOf(x0, z0), wy = W.hasWater ? (W.waterY || 0) + 0.12 : -1e9, grid = W.grid, busy = cell.busy, K = {}; for (const k of KINDS) K[k] = [];
  const n = Math.max(2, Math.round(CS / (P.sp * (lod ? P.farK : 1)))), cw = CS / n, far = lod ? 1.12 : 1; let rows = false;
  const deck = W.onDeck || null, ok = (x, z, y) => !(y < wy) && !onRoad(x, z, 0.45) && !onPatch(x, z, 0.1) && !(deck && deck(x, z)) && !(APRON && SETTLE.dist(x, z) < APRON) && !(busy && grid.hit(x, y + 0.4, z)) && !(SC.length && scarred(SC, x, z));
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = x0 + (i + 0.15 + 0.7 * R()) * cw, z = z0 + (j + 0.15 + 0.7 * R()) * cw, k = node(x, z), b = bio[k];
    if (b === 'crop') { if (inf[k * 4 + 3] !== 1) { rows = true; continue; } if (fieldAt(x, z).td < 0.8) continue; const y = W.H(x, z); if (!ok(x, z, y)) continue; const v = rr(0.9, 1.1); K.wheat.push(x, y - 0.03, z, cw * rr(0.96, 1.1), rr(0.92, 1.1), R() * TAU, v, v, v); continue; } // grain: a close stand, ear by ear
    const gd = GD[b]; if (!gd || R() > gd) continue; const y = W.H(x, z); if (!ok(x, z, y)) continue;
    const pn = vn(x / 23 + 11.3, z / 23 + 5.7), dryish = b === 'steppe' || b === 'savanna' || b === 'desert' || b === 'rock' || (b === 'tundra' && pn > 0.55), kind = b === 'hay' ? 'hay' : dryish ? 'dry' : 'lawn';
    const v = 0.9 + 0.2 * vn(x / 9 + 1.1, z / 9 + 2.3), tr = inf[k * 4] * v, tg = inf[k * 4 + 1] * v * (dryish ? 1 : 1.08), tb = inf[k * 4 + 2] * v * (dryish ? 0.84 : 0.8);
    let sy = rr(0.85, 1.2) * far; if (b === 'savanna') sy *= 1.5; else if (b === 'yard') sy *= 0.5; else if (b === 'alp') sy *= 0.8; else if (b === 'road') sy *= 0.9; else if (b === 'meadow' || b === 'bank') sy *= 0.9 + 0.55 * pn; /* longer here, shorter there, as a meadow grows */
    K[kind].push(x, y - 0.03, z, cw * rr(0.96, 1.12), sy, R() * TAU, tr, tg, tb);
  }
  if (rows) { // maize and roots: plant by plant along the rows the ground is drawn with, block by block of the square
    const hb = st / 2, hr = hb * 1.42;
    for (let j = 0; j < LN; j++) for (let i = 0; i < LN; i++) { const k = j * LN + i, crop = inf[k * 4 + 3]; if (bio[k] !== 'crop' || crop < 2) continue; const cx = x0 + i * st, cz = z0 + j * st, F = fieldAt(cx, cz); if (F.td < 0.6 || cropOf(F.ph) !== crop) continue;
      let whole = true; for (const [ox, oz] of [[-hb, -hb], [hb, -hb], [hb, hb], [-hb, hb]]) { const Fc = fieldAt(cx + ox, cz + oz); if (Fc.ph !== F.ph || Fc.td < 0.9) { whole = false; break; } }
      const maize = crop === 3, rowW = maize ? 0.8 : 0.95, step = (maize ? 0.36 : 0.44) * P.rowK * (lod ? 2.2 : 1), ax = -Math.sin(F.ang), az = Math.cos(F.ang), lx = az, lz = -ax, L = maize ? K.maize : K.root, wide = lod ? 1.45 : 1;
      for (let q = Math.ceil((F.v - hr) / rowW); q * rowW < F.v + hr; q++) { const dv = q * rowW - F.v;
        for (let t = -hr + R() * step; t < hr; t += step * rr(0.85, 1.15)) { const x = cx + ax * dv + lx * t, z = cz + az * dv + lz * t; if (Math.abs(x - cx) > hb || Math.abs(z - cz) > hb || x < x0 || x >= x0 + CS || z < z0 || z >= z0 + CS) continue;
          if (!whole) { const Fp = fieldAt(x, z); if (Fp.ph !== F.ph || Fp.td < 0.5) continue; } const y = W.H(x, z); if (!ok(x, z, y)) continue; const v = rr(0.86, 1.12); L.push(x, y - 0.03, z, rr(0.85, 1.15) * wide, rr(0.85, 1.12), R() * TAU, v, v, v); } } } }
  for (const kind of KINDS) { const L = K[kind]; if (!L.length) continue; const pool = GROUND.pools[kind]; if (!pool) continue; const blocks = putTufts(pool, L); if (!blocks.length) continue; const m = blocks.length * BS, xs = new Float32Array(Math.min(L.length / 9, m) * 2); for (let i = 0, o = 0; o < xs.length; i += 9) { xs[o++] = L[i]; xs[o++] = L[i + 2]; } cell.g.push({ pool, blocks, xs }); GROUND.stats.tufts += xs.length / 2; }
}
function ungrass(c) { for (const g of c.g) { freeTufts(g.pool, g.blocks); GROUND.stats.tufts -= g.xs.length / 2; } c.g = []; }
function makeCell(ix, iz, lod) {
  const x0 = ix * CS, z0 = iz * CS, R = rng(cellSeed(ix, iz)), rr = (a, b) => a + (b - a) * R(), cell = { ix, iz, x0, z0, g: [], mesh: null, items: null, lod, any: false, busy: false, bio: null, inf: null };
  const LN = P.lat, st = CS / (LN - 1), bio = new Array(LN * LN), inf = new Float32Array(LN * LN * 4), S = { y: 0, r: 0, g: 0, b: 0, crop: 0 }; let any = false;
  for (let j = 0; j < LN; j++) for (let i = 0; i < LN; i++) { const k = j * LN + i, b = site(x0 + i * st, z0 + j * st, S); bio[k] = b; inf[k * 4] = S.r; inf[k * 4 + 1] = S.g; inf[k * 4 + 2] = S.b; inf[k * 4 + 3] = S.crop; if (b !== 'none') any = true; }
  cell.bio = bio; cell.inf = inf; cell.any = any; if (GRASS) treadShow(ix, iz); if (!any) return cell;
  const node = (x, z) => Math.min(LN - 1, Math.max(0, Math.round((z - z0) / st + (R() - 0.5) * 0.9))) * LN + Math.min(LN - 1, Math.max(0, Math.round((x - x0) / st + (R() - 0.5) * 0.9)));
  const SC = scarsOf(x0, z0), wy = W.hasWater ? (W.waterY || 0) + 0.12 : -1e9, grid = W.grid;
  let busy = false; if (grid) grid.query(x0 - 2, z0 - 2, x0 + CS + 2, z0 + CS + 2, () => { busy = true; }); cell.busy = busy;
  grassCell(cell, lod);
  if (P.bits > 0) { // small things: what lies here depends on the ground, and each stretch of country has its own favourites
    const N = Math.round(CS * CS * CDMAX * P.bits), IT = [], cum = {}; let nv = 0, ni = 0;
    const table = (b) => { let t = cum[b]; if (t) return t; const L = TAB[b] || []; let a = 0; t = { L, c: new Float32Array(L.length) }; for (let i = 0; i < L.length; i++) { a += L[i].w[b === 'hay' ? 'meadow' : b] * (0.25 + 1.5 * Math.pow(vn(x0 / 70 + L[i].id * 7.13, z0 / 70 - L[i].id * 3.71), 2)); t.c[i] = a; } t.sum = a; cum[b] = t; return t; };
    const put = (B, x, z, b) => { if (onRoad(x, z, 0.35) || onPatch(x, z, 0.1) || (W.onDeck && W.onDeck(x, z))) return; const y = W.H(x, z), under = y < wy; if (under && !B.wet) return; if (busy && grid.hit(x, y + 0.3, z)) return; if (SC.length && scarred(SC, x, z)) return;
      const t = tpl(B, Math.floor(R() * (B.v || 3))), s = rr(B.s[0], B.s[1]), dark = b === 'wood' || b === 'conif' ? 0.72 : under ? (y < wy - 0.5 ? 0.36 : 0.5) : 1, v = rr(0.86, 1.12) * dark;
      IT.push(t, x, B.wet === 2 ? wy - 0.1 : y - (B.sink || 0), z, R() * TAU, s, v * rr(0.96, 1.04), v, v * rr(0.94, 1.04) * (under ? 1.12 : 1), B.wet === 2 ? 0 : (W.H(x + 0.8, z) - y) / 0.8, B.wet === 2 ? 0 : (W.H(x, z + 0.8) - y) / 0.8); nv += t.nv; ni += t.i.length; };
    for (let q = 0; q < N; q++) { const x = x0 + R() * CS, z = z0 + R() * CS; let b = bio[node(x, z)]; if (b === 'none') continue;
      if (b !== 'beach' && b !== 'marsh' && b !== 'shallow' && b !== 'paved') { if (nearHouse(x, z, 5.5)) b = 'yard'; else if (onRoad(x, z, 3.6) || inClearing(x, z)) b = 'road'; }
      if (R() > (CD[b] || 0) / CDMAX) continue; const t = table(b); if (!t.sum) continue; const u = R() * t.sum; let e = 0; while (e < t.L.length - 1 && t.c[e] < u) e++;
      const B = t.L[e]; put(B, x, z, b); if (B.drift) { const m = Math.floor(rr(B.drift[0], B.drift[1] + 1)) - 1; for (let d = 0; d < m; d++) { const a = R() * TAU, dd = Math.sqrt(R()) * B.drift[2], X = x + Math.cos(a) * dd, Z = z + Math.sin(a) * dd; if (X > x0 && X < x0 + CS && Z > z0 && Z < z0 + CS) put(B, X, Z, b); } } }
    if (IT.length && nv < 65000) {
      const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), fl = new Float32Array(nv), hy = new Float32Array(nv), idx = new Uint16Array(ni), items = new Float32Array(IT.length / 11 * 4); let v0 = 0, i0 = 0;
      for (let q = 0, it = 0; q < IT.length; q += 11, it++) { const t = IT[q], X = IT[q + 1] - x0, Y = IT[q + 2], Z = IT[q + 3] - z0, ca = Math.cos(IT[q + 4]), sa = Math.sin(IT[q + 4]), s = IT[q + 5], cr = IT[q + 6], cg = IT[q + 7], cb = IT[q + 8], gx = IT[q + 9], gz = IT[q + 10], p = t.p, nn = t.n, cc = t.c, ff = t.f;
        for (let v = 0; v < t.nv; v++) { const a = v * 3, o = (v0 + v) * 3, lx = (p[a] * ca + p[a + 2] * sa) * s, lz = (-p[a] * sa + p[a + 2] * ca) * s, ly = p[a + 1] * s;
          pos[o] = X + lx; pos[o + 1] = Y + ly + gx * lx + gz * lz; pos[o + 2] = Z + lz; nor[o] = nn[a] * ca + nn[a + 2] * sa; nor[o + 1] = nn[a + 1]; nor[o + 2] = -nn[a] * sa + nn[a + 2] * ca;
          const ao = 0.62 + 0.38 * Math.min(1, Math.max(0, ly) / 0.16); col[o] = cc[a] * cr * ao; col[o + 1] = cc[a + 1] * cg * ao; col[o + 2] = cc[a + 2] * cb * ao; fl[v0 + v] = ff[v] * s; hy[v0 + v] = Math.max(0, ly); }
        const ti = t.i; for (let k = 0; k < ti.length; k++) idx[i0 + k] = ti[k] + v0;
        items[it * 4] = IT[q + 1]; items[it * 4 + 1] = IT[q + 3]; items[it * 4 + 2] = v0; items[it * 4 + 3] = t.nv; v0 += t.nv; i0 += ti.length; }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.setAttribute('aF', new THREE.BufferAttribute(fl, 1)); geo.setAttribute('aY', new THREE.BufferAttribute(hy, 1)); geo.setIndex(new THREE.BufferAttribute(idx, 1));
      let lo = 1e9, hi = -1e9; for (let i = 1; i < pos.length; i += 3) { if (pos[i] < lo) lo = pos[i]; if (pos[i] > hi) hi = pos[i]; }
      geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(CS / 2, (lo + hi) / 2, CS / 2), Math.hypot(CS * 0.75, (hi - lo) / 2) + 2);
      const mesh = new THREE.Mesh(geo, CMAT); mesh.position.set(x0, 0, z0); mesh.matrixAutoUpdate = false; mesh.updateMatrix(); mesh.castShadow = false; mesh.receiveShadow = true; mesh.userData = {}; GROUND.group.add(mesh);
      cell.mesh = mesh; cell.items = items; GROUND.stats.bits += items.length / 4;
    }
  }
  return cell;
}
function dropCell(c) { ungrass(c); if (c.mesh) { GROUND.stats.bits -= c.items.length / 4; GROUND.group.remove(c.mesh); c.mesh.geometry.dispose(); } }

/* ---------- the game's side ---------- */
export function clearGround() {
  for (const c of GROUND.cells.values()) dropCell(c); GROUND.cells.clear();
  for (const k in GROUND.pools) { const p = GROUND.pools[k]; if (p.mesh.parent) p.mesh.parent.remove(p.mesh); p.mesh.geometry.dispose(); p.mesh.dispose(); } GROUND.pools = {};
  GROUND.scars.length = 0; GROUND.on = false; GROUND.stats.tufts = 0; GROUND.stats.bits = 0;
}
// o.roam: the camera goes where it likes (the field battle): the ring follows its eye even through a sight, and the farmed plots carry their crops.
// Without it (a fixed post) the ring stays at the foot of the post: sward and small things only.
export function initGround(group, M, o = {}) {
  clearGround(); GROUND.group = group; if (!group || !M) return;
  APRON = SETTLE.k.value.y > 0 ? SETTLE.k.value.y - 0.3 : 0; YARD = SETTLE.k.value.x > 0 ? [SETTLE.yard.value.r, SETTLE.yard.value.g, SETTLE.yard.value.b] : null;
  THEME = M.theme || 'arab'; CHASE = !!o.roam; LAND = o.roam ? (FOREST.land.value || 0) : 0; SEED = ((M.seed | 0) * 2654435761 + 977) | 0; GCOL = M.groundCol || null; PAINT = W.paintPx || null;
  SEA = !W.hasWater ? 0 : M.waterKind === 'costa' ? 1 : M.waterKind === 'lago' || M.waterKind === 'fiume' ? 0 : M.id !== 'fiume' && M.id !== 'periferia' ? 1 : 0;
  // R: how far the ring reaches · sp: metres between patches of sward close by · farK: how much wider apart beyond `near` · rowK: spacing of the plants along a row
  P = Q.ultra ? { R: 150, sp: 0.92, farK: 1.8, near: 0.38, rowK: 0.92, bits: 1.5, lat: 9, ms: 7 } : Q.level === 'alta' || Q.hi ? { R: 112, sp: 1.0, farK: 1.8, near: 0.42, rowK: 1, bits: 1, lat: 9, ms: 5.5 } : Q.level === 'media' ? { R: 70, sp: 1.3, farK: 1.9, near: 0.42, rowK: 1.3, bits: 0.6, lat: 5, ms: 4 } : { R: 44, sp: 1.7, farK: 2, near: 0.4, rowK: 1.8, bits: 0, lat: 5, ms: 3 };
  GRASS = o.grass !== false; if (!GRASS && !P.bits) return;
  buildTables(); treadInit(); CMAT ||= bitMat();
  if (GRASS) { const Rn = P.R * P.near, all = Math.PI * (P.R + CS * 0.75) ** 2 / (CS * CS), nc = Math.min(all, Math.PI * (Rn + CS * 1.3) ** 2 / (CS * CS)), n0 = (CS / P.sp) ** 2, n1 = (CS / (P.sp * P.farK)) ** 2, sw = nc * n0 + (all - nc) * n1;
    const mz = (CS / 0.8) * (CS / (0.36 * P.rowK)), rt = (CS / 0.95) * (CS / (0.44 * P.rowK)), rowCap = (per) => Math.min(nc, 9) * per + Math.min(all - nc, 22) * per / 2.2;
    for (const [k, cap] of [['lawn', sw], ['dry', sw * 0.75], ['hay', sw * 0.5], ['wheat', sw * 0.65], ['maize', LAND >= 0.4 ? rowCap(mz) : 0], ['root', LAND >= 0.4 ? rowCap(rt) : 0]]) if (cap > 0) GROUND.pools[k] = makePool(k, cap); }
  GROUND.U.gf.value.set(0, 0, P.R * 0.78, P.R); GROUND.on = true; FIRST = 14;
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export function groundTick() {
  if (!GROUND.on || !P) return; const t0 = performance.now(), H = W.H, cp = camera.position;
  camera.getWorldDirection(_d); const hab = cp.y - H(cp.x, cp.z), dl = Math.hypot(_d.x, _d.z) || 1e-6, zoom = CHASE && camera.fov < 28;
  // where the camera looks on the ground: the ring is laid round that point, never farther from the camera than it can show
  const t = hab / Math.max(0.05, -_d.y), reach = zoom ? 900 : P.R * 0.62, dh = Math.min(_d.y < -0.02 ? t * dl : 1e9, reach), fx = cp.x + _d.x / dl * dh, fz = cp.z + _d.z / dl * dh;
  const dist = Math.hypot(hab, dh), vis = 1 - smooth(190 * (zoom ? 6 : 1), 330 * (zoom ? 6 : 1), dist);
  GROUND.U.gf.value.set(fx, fz, P.R * 0.78, P.R); GROUND.U.gv.value = vis; for (const k in GROUND.pools) GROUND.pools[k].mesh.visible = vis > 0.01;
  const Rk = P.R + CS * 0.72, Rb = P.R * 0.78, drop = Rk + CS * 0.9, Rn = P.R * P.near, cells = GROUND.cells, swap = []; let near = 0;
  for (const [k, c] of cells) { const d = Math.hypot(c.x0 + CS / 2 - fx, c.z0 + CS / 2 - fz); if (d > drop) { dropCell(c); cells.delete(k); continue; } if (c.mesh) c.mesh.visible = vis > 0.01 && d < Rb + CS; if (c.lod === 0) near++; if (GRASS && c.any && (c.lod ? d < Rn - 5 : d > Rn + 24)) swap.push([c.lod ? d : 1e6 - d, c]); }
  GROUND.stats.near = near;
  if (TR.dirty.size) { for (const k of TR.dirty) { const c = cells.get(k); if (c) treadShow(c.ix, c.iz); } TR.dirty.clear(); } // the tracks laid this frame
  if (vis <= 0.01) { GROUND.stats.cells = cells.size; return; }
  const need = [], i0 = Math.floor((fx - Rk) / CS), i1 = Math.floor((fx + Rk) / CS), j0 = Math.floor((fz - Rk) / CS), j1 = Math.floor((fz + Rk) / CS);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const d = Math.hypot((i + 0.5) * CS - fx, (j + 0.5) * CS - fz); if (d > Rk) continue; if (!cells.has(i * 100003 + j)) need.push([d, i, j]); }
  const budget = FIRST > 0 ? 45 : P.ms; if (FIRST > 0) FIRST--;
  if (need.length) { need.sort((a, b) => a[0] - b[0]);
    for (const [d, i, j] of need) { let c; try { c = makeCell(i, j, d < Rn + 8 ? 0 : 1); } catch (e) { console.error('ground', e); c = { ix: i, iz: j, x0: i * CS, z0: j * CS, g: [], mesh: null, lod: 1, any: false }; } cells.set(i * 100003 + j, c); if (performance.now() - t0 > budget) break; } }
  if (swap.length && performance.now() - t0 < budget) { swap.sort((a, b) => a[0] - b[0]); // squares that have come close are laid thick, those left behind thinned out: the nearest first
    for (const [, c] of swap) { try { ungrass(c); grassCell(c, c.lod ? 0 : 1); } catch (e) { console.error('ground', e); } if (performance.now() - t0 > budget) break; } }
  GROUND.stats.cells = cells.size; GROUND.stats.ms = performance.now() - t0;
}
// a shell has landed: whatever grew or lay within r metres is gone, and stays gone
export function groundBlast(x, z, r) {
  if (!GROUND.on || !(r > 0.5)) return; const S = GROUND.scars; S.push({ x, z, r }); if (S.length > 500) S.shift(); const r2 = r * r;
  for (const c of GROUND.cells.values()) { if (x + r < c.x0 || x - r > c.x0 + CS || z + r < c.z0 || z - r > c.z0 + CS) continue;
    for (const g of c.g) { const mesh = g.pool.mesh; let ch = false; for (let i = 0; i < g.xs.length; i += 2) { const dx = g.xs[i] - x, dz = g.xs[i + 1] - z; if (dx * dx + dz * dz > r2) continue; const n = i / 2, slot = g.blocks[(n / BS) | 0] * BS + n % BS; mesh.setMatrixAt(slot, ZERO); mesh.instanceMatrix.addUpdateRange(slot * 16, 16); g.xs[i] = 1e9; ch = true; } if (ch) mesh.instanceMatrix.needsUpdate = true; }
    if (c.mesh) { const it = c.items, pa = c.mesh.geometry.attributes.position, A = pa.array; let ch = false; for (let i = 0; i < it.length; i += 4) { const dx = it[i] - x, dz = it[i + 1] - z; if (dx * dx + dz * dz > r2) continue; for (let v = it[i + 2], e = v + it[i + 3]; v < e; v++) A[v * 3 + 1] = -1e4; it[i] = 1e9; ch = true; } if (ch) pa.needsUpdate = true; } }
}

GROUND.tread = groundTread; GROUND.blast = groundBlast; GROUND.treadN = () => TR.chunks.size; // for the tests
