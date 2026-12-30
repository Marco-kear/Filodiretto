// nature.js — grass, wild flowers, dry steppe tufts and crops (wheat, maize) as instanced clumps that sway in the wind
// and bend under the shock wave; dense near the observation post, thinning out with distance.
import { THREE, V3, W, Q, rr, rnd, pick, clamp, foliageMat } from './engine.js';

function tuftGeo(kind) {
  const P = [], C = [], I = []; let v = 0;
  const blade = (a, h, w, lean, c0, c1) => { const ca = Math.cos(a), sa = Math.sin(a), lx = ca * lean, lz = sa * lean; P.push(-sa * w, 0, ca * w, sa * w, 0, -ca * w, lx, h, lz); C.push(...c0, ...c0, ...c1); I.push(v, v + 1, v + 2); v += 3; };
  if (kind === 'grass' || kind === 'dry') {
    const base = kind === 'grass' ? [0.16, 0.24, 0.08] : [0.36, 0.3, 0.16], tip = kind === 'grass' ? [0.42, 0.52, 0.2] : [0.72, 0.62, 0.38];
    for (let k = 0; k < 16; k++) { const s0 = P.length / 3, ox = rr(-0.28, 0.28), oz = rr(-0.28, 0.28); blade(rr(0, 6.28), rr(0.4, 1.05), rr(0.03, 0.055), rr(0.1, 0.4), base, tip); for (let j = 0; j < 3; j++) { P[(s0 + j) * 3] += ox; P[(s0 + j) * 3 + 2] += oz; } } // a clump, not a single point
    if (kind === 'grass') for (let k = 0; k < 3; k++) { const fc = pick([[0.9, 0.85, 0.2], [0.85, 0.3, 0.3], [0.95, 0.95, 0.95], [0.6, 0.4, 0.8]]); blade(rr(0, 6.28), rr(0.6, 0.8), 0.06, rr(0.1, 0.3), fc, fc); }
  } else if (kind === 'shrub') { // low bush: broad leaves fanning out from a few stems
    for (let k = 0; k < 26; k++) { const s0 = P.length / 3, a = rr(0, 6.28), r = rr(0, 0.45), g = rr(0.75, 1.15); blade(a + rr(-0.6, 0.6), rr(0.5, 1.25), rr(0.09, 0.16), rr(0.25, 0.7), [0.1 * g, 0.17 * g, 0.06 * g], [0.3 * g, 0.42 * g, 0.16 * g]); for (let j = 0; j < 3; j++) { P[(s0 + j) * 3] += Math.cos(a) * r; P[(s0 + j) * 3 + 1] += rr(0, 0.25); P[(s0 + j) * 3 + 2] += Math.sin(a) * r; } }
  } else if (kind === 'wheat') {
    for (let k = 0; k < 12; k++) { const a = rr(0, 6.28), x = Math.cos(a) * rr(0, 0.25), z = Math.sin(a) * rr(0, 0.25); const s = P.length / 3; blade(a, 0.9, 0.012, 0.05, [0.5, 0.42, 0.2], [0.85, 0.72, 0.38]); for (let j = 0; j < 3; j++) { P[(s + j) * 3] += x; P[(s + j) * 3 + 2] += z; } const s2 = P.length / 3; blade(a + 1.5, 1.0, 0.03, 0.06, [0.88, 0.75, 0.4], [0.95, 0.82, 0.48]); for (let j = 0; j < 3; j++) { P[(s2 + j) * 3] += x; P[(s2 + j) * 3 + 1] += j < 2 ? 0.78 : 0.15; P[(s2 + j) * 3 + 2] += z; } }
  } else { // maize
    for (let k = 0; k < 3; k++) { const x = rr(-0.2, 0.2), z = rr(-0.2, 0.2), s = P.length / 3; blade(rr(0, 6), 2.3, 0.03, 0.05, [0.22, 0.32, 0.1], [0.4, 0.5, 0.2]); for (let j = 0; j < 3; j++) { P[(s + j) * 3] += x; P[(s + j) * 3 + 2] += z; } for (let l = 0; l < 6; l++) { const s2 = P.length / 3; blade(rr(0, 6.28), 0.9, 0.06, 0.7, [0.2, 0.34, 0.1], [0.38, 0.5, 0.18]); for (let j = 0; j < 3; j++) { P[(s2 + j) * 3] += x; P[(s2 + j) * 3 + 1] += 0.5 + l * 0.25; P[(s2 + j) * 3 + 2] += z; } } }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C.map((c) => Math.pow(c, 2.2)), 3)); g.setIndex(I); g.computeVertexNormals();
  return g;
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new V3(), _p = new V3(), UP = new V3(0, 1, 0);
// densityAt(x, z) -> [kind, probability] ; fields: [{x0,x1,z0,z1,crop}]
export function buildNature(group, cam, densityAt, fields = [], radius = 650) {
  if (Q.ultra) radius *= 1.35; /* ultra: the grass and the crops reach farther out, and thicker */
  const k = Q.ultra ? 1.85 : Q.hi ? 1.3 : Q.level === 'media' ? 0.6 : 0.12; if (!densityAt && !fields.length) return;
  const kinds = { grass: [], dry: [], wheat: [], maize: [], shrub: [] };
  const N = Math.round(85000 * k * Q.veg);
  for (let i = 0; i < N; i++) {
    const a = rr(0, 6.283), r = radius * Math.pow(rnd(), 0.6), x = cam.x + Math.cos(a) * r, z = cam.z + Math.sin(a) * r;
    const [kind, p] = densityAt ? densityAt(x, z) : [null, 0]; if (!kind || rnd() > p) continue;
    const y = W.H(x, z); if (y < 0.3 && W.hasWater) continue; if (W.grid.hit(x, y + 0.4, z, () => true)) continue;
    if ((kind === 'grass' || kind === 'dry') && rnd() < 0.05) kinds.shrub.push([x, y, z, rr(0.8, 1.9)]); else kinds[kind].push([x, y, z, rr(0.6, 1.4)]);
  }
  for (const F of fields) {
    const d = Math.hypot((F.x0 + F.x1) / 2 - cam.x, (F.z0 + F.z1) / 2 - cam.z); if (d > radius * 1.6 || !F.crop) continue;
    const n = Math.min(4000 * k, (F.x1 - F.x0) * (F.z1 - F.z0) / 3);
    for (let i = 0; i < n; i++) { const x = rr(F.x0, F.x1), z = F.z0 + (Math.floor(rr(0, (F.z1 - F.z0) / 1.6)) + 0.5) * 1.6; kinds[F.crop].push([x, W.H(x, z), z, rr(0.85, 1.15)]); }
  }
  for (const kind in kinds) {
    const L = kinds[kind]; if (!L.length) continue;
    const mesh = new THREE.InstancedMesh(tuftGeo(kind), foliageMat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }), 'nat_' + kind), L.length);
    L.forEach(([x, y, z, s], i) => { _q.setFromAxisAngle(UP, rr(0, 6.28)); _m.compose(_p.set(x, y - 0.03, z), _q, _s.set(s, s * rr(0.8, 1.25), s)); mesh.setMatrixAt(i, _m); });
    mesh.receiveShadow = true; mesh.castShadow = false; mesh.frustumCulled = false; group.add(mesh);
  }
}
