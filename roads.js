// roads.js — real road surfaces laid over the terrain: asphalt with wear, patches and tyre tracks, lane markings,
// kerbs and pavements in town; country roads without markings. Follows every curve of the street network.
import { THREE, V3, W, tex, SETTLE } from './engine.js';

// A smooth curve through the points of a street (a point every few metres), with the distance run so far at each point.
function centreline(pts, step) {
  const n = pts.length, out = []; if (n < 2) return out;
  for (let k = 0; k < n - 1; k++) { const p0 = pts[Math.max(0, k - 1)], p1 = pts[k], p2 = pts[k + 1], p3 = pts[Math.min(n - 1, k + 2)], L = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), m = Math.max(1, Math.ceil(L / step));
    for (let q = 0; q < m; q++) { const t = q / m, t2 = t * t, t3 = t2 * t; if (n < 3 || !q) { out.push([p1[0] + (p2[0] - p1[0]) * t, p1[1] + (p2[1] - p1[1]) * t, 0]); continue; }
      out.push([0.5 * (2 * p1[0] + (p2[0] - p0[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (3 * p1[0] - p0[0] - 3 * p2[0] + p3[0]) * t3), 0.5 * (2 * p1[1] + (p2[1] - p0[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (3 * p1[1] - p0[1] - 3 * p2[1] + p3[1]) * t3), 0]); } }
  out.push([pts[n - 1][0], pts[n - 1][1], 0]);
  for (let k = 1; k < out.length; k++) out[k][2] = out[k - 1][2] + Math.hypot(out[k][0] - out[k - 1][0], out[k][1] - out[k - 1][1]);
  return out;
}
// Where streets meet. For every street: how far along it each junction lies, how wide the road that joins there is, and on which side
// it comes in. The surface is then drawn accordingly: no pavement across the mouth of a side road, no centre line through a crossing.
function junctions(streets, CL) {
  const HC = 16, hash = new Map(), key = (cx, cz) => cx * 73856093 ^ cz * 19349663, real = streets.map((st, i) => !st.surf && CL[i].length > 1), JN = streets.map(() => []);
  CL.forEach((C, i) => { if (!real[i]) return; for (let j = 0; j < C.length; j++) { const k = key(Math.floor(C[j][0] / HC), Math.floor(C[j][1] / HC)); let a = hash.get(k); if (!a) hash.set(k, (a = [])); a.push(i, j); } });
  const near = (x, z, R, self, cb) => { const c0 = Math.floor((x - R) / HC), c1 = Math.floor((x + R) / HC), e0 = Math.floor((z - R) / HC), e1 = Math.floor((z + R) / HC); for (let cx = c0; cx <= c1; cx++) for (let cz = e0; cz <= e1; cz++) { const a = hash.get(key(cx, cz)); if (!a) continue; for (let q = 0; q < a.length; q += 2) if (a[q] !== self) cb(a[q], a[q + 1]); } };
  const dirAt = (C, j) => { const a = C[Math.max(0, j - 1)], b = C[Math.min(C.length - 1, j + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  const sides = (i, j, o, oj) => { // on which side of street i does street o run off from this point
    const C = CL[i], O = CL[o], [dx, dz] = dirAt(C, j), hw = (streets[i].w || 8) / 2, k = Math.ceil((hw + 4) / 5) + 1; let L = false, R = false;
    for (const sg of [-1, 1]) { const q = O[oj + sg * k]; if (!q) continue; const v = -dz * (q[0] - C[j][0]) + dx * (q[1] - C[j][1]); if (v > hw * 0.5) R = true; else if (v < -hw * 0.5) L = true; }
    return [L, R]; };
  for (let i = 0; i < streets.length; i++) { if (!real[i]) continue; const C = CL[i], hits = new Map();
    for (let j = 0; j < C.length; j++) near(C[j][0], C[j][1], 4.6, i, (o, oj) => { const d = Math.hypot(CL[o][oj][0] - C[j][0], CL[o][oj][1] - C[j][1]); if (d > 4.6) return; let a = hits.get(o); if (!a) hits.set(o, (a = [])); a.push(j, oj, d); });
    for (const [o, a] of hits) { // runs of neighbouring points: a short run is a crossing, a long one is two streets laid over each other
      let b = 0; while (b < a.length) { let e = b; while (e + 3 < a.length && a[e + 3] - a[e] <= 3) e += 3; let best = b; for (let q = b; q <= e; q += 3) if (a[q + 2] < a[best + 2]) best = q;
        if (a[e] - a[b] <= 8 && a[best + 2] < 3.2) { const [L, R] = sides(i, a[best], o, a[best + 1]); if (L || R) JN[i].push({ s: C[a[best]][2], hw: (streets[o].w || 8) / 2 * (streets[o].dirt ? -1 : 1), L, R }); }
        b = e + 3; } }
    // an end that stops at the edge of another road, not on its middle (the track from a house): a dropped kerb there, on that side only
    for (const j of [0, C.length - 1]) { let bo = -1, boj = 0, bd = 1e9; near(C[j][0], C[j][1], 14, i, (o, oj) => { const d = Math.hypot(CL[o][oj][0] - C[j][0], CL[o][oj][1] - C[j][1]); if (d < bd) { bd = d; bo = o; boj = oj; } });
      if (bo < 0 || bd < 3.2 || bd > (streets[bo].w || 8) / 2 + 3.5) continue; const O = CL[bo], [dx, dz] = dirAt(O, boj), v = -dz * (C[j][0] - O[boj][0]) + dx * (C[j][1] - O[boj][1]);
      JN[bo].push({ s: O[boj][2], hw: ((streets[i].w || 8) / 2 + 0.3) * (streets[i].dirt ? -1 : 1), L: v < 0, R: v > 0 }); JN[i].push({ s: C[j][2], hw: streets[bo].dirt ? -0.6 : 0.6, L: true, R: true }); } }
  for (let i = 0; i < JN.length; i++) { const a = JN[i].sort((p, q) => p.s - q.s), m = []; for (const q of a) { const l = m[m.length - 1]; if (l && q.s - l.s < 5) { const a2 = Math.max(Math.abs(l.hw), Math.abs(q.hw)); l.hw = l.hw > 0 || q.hw > 0 ? a2 : -a2; l.L = l.L || q.L; l.R = l.R || q.R; } else m.push(q); } JN[i] = m; }
  return JN;
}

export function buildRoads(group, streets) {
  if (!streets || !streets.length) return null;
  const P = [], U = [], A = [], JA = [], I = []; let v = 0;
  const CL = streets.map((st) => centreline(st.pts, st.surf ? 9 : 5)); let JN; try { JN = junctions(streets, CL); } catch (e) { console.error('junctions', e); JN = streets.map(() => []); }
  for (let si = 0; si < streets.length; si++) {
    const st = streets[si], pts = CL[si]; if (pts.length < 2) continue;
    // break the ribbon where it would dip into water (bridges keep their own decks)
    const runs = []; let cur = []; for (const p of pts) { const dk = W.onDeck && W.onDeck(p[0], p[1]); if (dk ? st.dirt || st.surf : W.hasWater && (W.Hbed || W.H)(p[0], p[1]) < 0.6) { if (cur.length > 1) runs.push(cur); cur = []; } else cur.push(p); } /* over a bridge the road runs on, on the deck; a dirt track stops at the deck and takes up again beyond it */ if (cur.length > 1) runs.push(cur);
    for (const run of runs) strip(run, st, pts[pts.length - 1][2], JN[si]);
  }
  function strip(pts, st, tot, jn) {
    const SURF = { gravel: 4, pave: 5, soil: 6, lawn: 7, cobble: 8, earth: 9, park: 10 }, side = st.surf ? 0 : st.walk !== false && st.w >= 10 ? 1 : st.dirt ? 0 : 2, kind = st.surf ? SURF[st.surf] || 4 : st.main ? 1 : st.dirt ? 2 : st.w < 9 ? 3 : 0;
    const wd = st.w + (side === 2 ? 1.4 : 0), hw = wd / 2; // a road with no pavement has a verge of gravel and trodden earth either side
    for (let i = 0; i < pts.length; i++) {
      const [x, z, s] = pts[i], p0 = pts[Math.max(0, i - 1)], p1 = pts[Math.min(pts.length - 1, i + 1)];
      let dx = p1[0] - p0[0], dz = p1[1] - p0[1]; const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
      const nx = -dz, nz = dx; let sL = -1e6, hL = 0, sR = -1e6, hR = 0; for (const q of jn) { if (q.L && Math.abs(q.s - s) < Math.abs(sL - s)) { sL = q.s; hL = q.hw; } if (q.R && Math.abs(q.s - s) < Math.abs(sR - s)) { sR = q.s; hR = q.hw; } }
      const dk = side === 2 ? (W.onDeck && W.onDeck(x, z) ? 3 : SETTLE.at(x, z) > 0.6 ? 1 : 2) : side; // on a bridge kerb to kerb; between the houses a country road has its pavements // on a bridge the carriageway runs kerb to kerb: no verge of gravel there
      for (const sg of [-1, 1]) { const px = x + nx * hw * sg, pz = z + nz * hw * sg, y = Math.max(W.H(px, pz), W.H(x, z) - 0.6) + 0.1 + (st.main ? 0.03 : 0); P.push(px, y, pz); U.push(sg, s); A.push(wd, kind, dk, tot); JA.push(sL, hL, sR, hR); }
      if (i) { I.push(v - 2, v - 1, v, v - 1, v + 1, v); }
      v += 2;
    }
    // where this road ends on another paved one, a rounded end fills the corner the two square-cut ribbons would leave open
    if (!st.surf && !st.dirt) for (const e of [0, pts.length - 1]) { const s = pts[e][2]; if (s > 0.5 && s < tot - 0.5) continue; const q = jn.find((j) => Math.abs(j.s - s) < 2 && j.hw > 0); if (!q) continue;
      const a = pts[e], b = pts[e ? e - 1 : 1]; let ox = a[0] - b[0], oz = a[1] - b[1]; const ol = Math.hypot(ox, oz) || 1; ox /= ol; oz /= ol; const dx = e ? ox : -ox, dz = e ? oz : -oz, nx = -dz, nz = dx, ow = q.hw * 2, R = Math.max(1.5, Math.min(hw - (side === 1 ? Math.min(2.6, wd * 0.18) : side === 2 ? 0.7 : 0), q.hw - (ow >= 10 ? Math.min(2.6, ow * 0.18) : 0) - 0.15)), n = 7, c0 = v; // no wider than either carriageway: the rounded end must not spill over the pavement opposite
      const put = (ac, ah) => { const px = a[0] + nx * ac + ox * ah, pz = a[1] + nz * ac + oz * ah; P.push(px, W.H(px, pz) + 0.1 + (st.main ? 0.03 : 0), pz); U.push(ac / hw, s + (e ? ah : -ah)); A.push(wd, kind, side, tot); JA.push(q.s, q.hw, q.s, q.hw); v++; };
      put(0, 0); for (let k = 0; k <= n; k++) { const f = -Math.PI / 2 + Math.PI * k / n; put(R * Math.sin(f), R * Math.cos(f)); }
      for (let k = 0; k < n; k++) { if (e) I.push(c0, c0 + 2 + k, c0 + 1 + k); else I.push(c0, c0 + 1 + k, c0 + 2 + k); } }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('aRoad', new THREE.Float32BufferAttribute(A, 4)); g.setAttribute('aJct', new THREE.Float32BufferAttribute(JA, 4)); g.setIndex(I); g.computeVertexNormals();
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.tDet = { value: tex('detail') };
    sh.vertexShader = 'attribute vec4 aRoad; attribute vec4 aJct; varying vec4 vRoad; flat out vec4 vJct; varying vec2 vRUv; varying vec3 vRW;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vRoad = aRoad; vJct = aJct; vRUv = uv; vRW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = 'uniform sampler2D tDet; varying vec4 vRoad; flat in vec4 vJct; varying vec2 vRUv; varying vec3 vRW;\n' + sh.fragmentShader.replace('#include <map_fragment>', `
      float w = vRoad.x, kind = vRoad.y, side = vRoad.z, tot = vRoad.w; float across = vRUv.x * w * 0.5, along = vRUv.y, aw = abs(across);
      float n1 = texture2D(tDet, vRW.xz / 7.0).r, n2 = texture2D(tDet, vRW.xz / 31.0).g, n3 = texture2D(tDet, vRW.xz / 1.3).b;
      float shW = side > 1.5 && side < 2.5 ? 0.7 : 0.0, walkW = side > 0.5 && side < 1.5 ? min(2.6, w * 0.18) : 0.0, road = w * 0.5 - walkW - shW;
      // junctions: metres from the mouth of the road that joins on the left, on the right (negative inside it), and how wide that road is
      float gL = abs(along - vJct.x) - abs(vJct.y), gR = abs(along - vJct.z) - abs(vJct.w), gS = across < 0.0 ? gL : gR, gM = min(gL, gR), hM = gL < gR ? vJct.y : vJct.w, jbox = 1.0 - smoothstep(-0.5, 2.5, gM); // hM below zero: the road that joins is unpaved
      vec3 asph = mix(vec3(0.16, 0.16, 0.155), vec3(0.24, 0.235, 0.225), n2) * (0.82 + 0.3 * n3);
      float surf = step(3.5, kind), rural = step(2.5, kind) * (1.0 - surf), dirt = step(1.5, kind) * (1.0 - step(2.5, kind));
      if (dirt > 0.5) { asph = mix(vec3(0.36, 0.31, 0.25), vec3(0.3, 0.27, 0.22), n1) * (0.9 + 0.2 * n3);     // a dirt track: two ruts worn smooth and dark by the wheels, a crown between them where the grass comes back
        float rut = smoothstep(0.42, 0.12, abs(aw - min(0.85, road * 0.45))), crown = smoothstep(0.5, 0.1, aw) * step(2.2, w) * smoothstep(0.35, 0.7, n1 * 0.6 + n3 * 0.5);
        asph = mix(asph, asph * vec3(0.78, 0.76, 0.74), rut * 0.8); asph = mix(asph, vec3(0.2, 0.25, 0.1) * (0.7 + 0.5 * n3), crown * 0.7); }
      float rpatch = step(0.78, texture2D(tDet, vRW.xz / 19.0 + 0.3).r); asph = mix(asph, asph * 0.8, rpatch * 0.6 * (1.0 - dirt));
      if (kind < 3.5 && dirt < 0.5) { // repairs: a rectangle of newer, darker asphalt let into the lane here and there, its edges sealed with tar
        vec2 pc = vec2(floor(across / max(road, 1.0) + 1.0), floor(along / 23.0)); float ph = fract(sin(dot(pc, vec2(41.3, 289.1))) * 43758.5453), ph2 = fract(ph * 57.31);
        vec2 pq = vec2(abs(aw - road * (0.3 + 0.4 * ph2)) - road * (0.12 + 0.2 * ph2), abs(fract(along / 23.0) - 0.5) * 23.0 - (2.0 + 7.0 * fract(ph * 13.7))); float pin = step(max(pq.x, pq.y), 0.0) * step(0.74, ph), ped = (1.0 - smoothstep(0.0, 0.09, abs(max(pq.x, pq.y)))) * step(0.74, ph);
        asph = mix(asph, asph * (0.7 + 0.25 * ph2) * vec3(0.96, 0.97, 1.0), pin * 0.85); asph = mix(asph, vec3(0.045), ped * 0.75); }
      asph *= 1.0 - 0.08 * jbox * (1.0 - dirt);
      float lane = road * 0.5; float track = smoothstep(0.5, 0.0, abs(aw - lane * 0.55)) + smoothstep(0.5, 0.0, abs(aw - lane * 1.45));
      asph *= 1.0 - 0.12 * track * (1.0 - dirt);
      if (rural > 0.5) { asph *= 0.92 + 0.1 * n1; float sh = smoothstep(road - 0.6, road - 0.05, aw + (n3 - 0.5) * 0.5); asph = mix(asph, mix(vec3(0.34, 0.31, 0.27), vec3(0.42, 0.39, 0.33), n1), sh); }
      float crack = smoothstep(0.035, 0.0, abs(texture2D(tDet, vRW.xz / 3.0).g - 0.5)) * step(0.55, n2); asph *= 1.0 - crack * 0.45;
      if (surf > 0.5) { // not a road: the ground round a house — gravel, paving, a dug bed, a mown lawn, cobbles, trodden earth
        if (kind < 4.5) { asph = mix(vec3(0.46, 0.43, 0.37), vec3(0.6, 0.57, 0.5), n3) * (0.82 + 0.3 * n1); asph *= 1.0 - 0.14 * smoothstep(0.5, 0.0, abs(aw - min(0.8, road * 0.5))) * step(2.4, w); }
        else if (kind < 5.5) { vec2 q = vRW.xz / 0.62; float j = step(0.07, min(fract(q.x), fract(q.y))), hq = fract(sin(dot(floor(q), vec2(12.9898, 78.233))) * 43758.5453); asph = mix(vec3(0.5, 0.48, 0.45), vec3(0.6, 0.58, 0.54), hq) * (0.72 + 0.28 * j) * (0.9 + 0.15 * n1); }
        else if (kind < 6.5) { float rows = 0.5 + 0.5 * sin(across * 6.2832 / 0.75); asph = mix(vec3(0.19, 0.14, 0.09), vec3(0.3, 0.23, 0.16), rows) * (0.8 + 0.4 * n3); float gr = step(0.6, rows) * step(0.3, fract(along / 0.5 + n1 * 2.0)); asph = mix(asph, vec3(0.13, 0.3, 0.07) * (0.7 + 0.7 * n3), gr * 0.8); }
        else if (kind < 7.5) { float str = step(0.5, fract(across / 1.2)); asph = mix(vec3(0.15, 0.225, 0.075), vec3(0.165, 0.245, 0.082), str) * (0.8 + 0.4 * n3) * (0.88 + 0.24 * n1); }
        else if (kind < 8.5) { vec2 q = vRW.xz / 0.24; q.x += 0.5 * floor(q.y); float j = smoothstep(0.0, 0.2, min(min(fract(q.x), 1.0 - fract(q.x)), min(fract(q.y), 1.0 - fract(q.y)))); asph = mix(vec3(0.34, 0.32, 0.3), vec3(0.5, 0.48, 0.44), fract(sin(dot(floor(q), vec2(12.9898, 78.233))) * 43758.5453)) * (0.55 + 0.45 * j); }
        else if (kind < 9.5) asph = mix(vec3(0.34, 0.27, 0.19), vec3(0.42, 0.34, 0.24), n1) * (0.85 + 0.3 * n3);
        else { // a car park: asphalt, the bays marked in white — a row against each edge when there is room for two and the way between them
          float two = step(13.0, w), depth = mix(road * 2.0, 5.2, two), inBay = step(road - depth, aw), ln = smoothstep(0.075, 0.04, abs(fract(along / 2.6 + 0.5) - 0.5) * 2.6) * inBay + two * smoothstep(0.075, 0.04, abs(aw - (road - 5.2)));
          asph = mix(asph, vec3(0.8, 0.79, 0.74) * (0.55 + 0.45 * n3), min(ln, 1.0) * step(0.18, n1) * 0.9); asph *= 1.0 - 0.1 * smoothstep(0.55, 0.8, n2) * inBay; } // an oil stain here and there
        if (kind < 4.5 || kind > 5.5 && kind < 7.5 || kind > 8.5 && kind < 9.5) { float e = min(road - aw, min(along, tot - along)); if (e < min(0.7, road * 0.45) * (0.7 * n3 + 0.3 * n1)) discard; } } // soft ground has a ragged edge; paving is cut square
      if (dirt > 0.5 && surf < 0.5) { float e = road - aw; if (e < (w < 5.0 ? 0.45 : 0.7) * n3 - 0.05 && gS > 0.3) discard; } // a track wears a ragged edge into the grass
      vec3 col = asph;
      { float eD = min(along, tot - along); if (surf < 0.5 && eD < 3.5 && !(gM < 2.0 && hM > 0.0) && eD < 3.5 * (0.2 + 0.8 * n1) * (0.55 + 0.45 * n3)) discard; } // a road that just stops, or runs on as a track, frays out: it is not cut with a ruler
      float ends = smoothstep(4.0, 9.0, along) * smoothstep(4.0, 9.0, tot - along) * smoothstep(0.6, 2.6, gM); // no lines through a junction
      if (kind < 1.5) {
        float dash = step(0.5, fract(along / 9.0)); float wear = 0.65 + 0.35 * n3;
        if (kind > 0.5) { col = mix(col, vec3(0.85, 0.84, 0.78) * wear, smoothstep(0.09, 0.05, abs(across)) * dash * ends); col = mix(col, vec3(0.82, 0.8, 0.74) * wear, smoothstep(0.09, 0.05, abs(aw - (road - 0.45))) * ends);
          if (road - 0.45 > 5.2) col = mix(col, vec3(0.84, 0.83, 0.77) * wear, smoothstep(0.08, 0.04, abs(aw - (road - 0.45) * 0.5)) * step(0.55, fract(along / 12.0)) * ends); }
        else col = mix(col, vec3(0.8, 0.78, 0.7) * wear, smoothstep(0.07, 0.04, abs(across)) * step(0.6, fract(along / 6.0)) * ends * 0.7);
      }
      if (rural > 0.5) { float wear = step(0.35, n3) * (0.6 + 0.4 * n1); col = mix(col, vec3(0.8, 0.79, 0.74), smoothstep(0.07, 0.03, abs(aw - (road - 0.75))) * wear * ends * 0.8); }
      if (walkW > 0.0) { // in town: a crossing before each junction, covers and gratings in the carriageway, and the pavement, which stops with a rounded kerb where a side road comes in
        if (aw < road - 0.3 && hM > 2.6 && gM > 1.2 && gM < 4.2) col = mix(col, vec3(0.83, 0.82, 0.77) * (0.62 + 0.38 * n3), step(0.5, fract(across + 0.25)) * (0.5 + 0.4 * step(0.25, n1)));
        vec2 mq = vec2(across + road * 0.42, mod(along, 47.0) - 23.5); float md = length(mq); col = mix(col, vec3(0.1, 0.1, 0.11) * (0.8 + 0.5 * n3), smoothstep(0.36, 0.33, md) * 0.9 * (1.0 - jbox)); col = mix(col, vec3(0.24), smoothstep(0.035, 0.0, abs(md - 0.27)) * 0.6 * (1.0 - jbox));
        vec2 dq = vec2(aw - (road - 0.3), mod(along + 13.0, 31.0) - 15.5); if (abs(dq.x) < 0.2 && abs(dq.y) < 0.3 && gS > 1.0) col = mix(vec3(0.16), vec3(0.03), step(0.5, fract(dq.y * 9.0)));
        float cr = gS > 2.4 ? 0.0 : gS < 0.0 ? 1e3 : 2.4 - sqrt(max(0.0, 5.76 - (2.4 - gS) * (2.4 - gS))), t = aw - road - cr;
        if (t > 0.0) { vec3 pav = mix(vec3(0.4, 0.39, 0.37), vec3(0.47, 0.46, 0.43), n1) * (0.9 + 0.1 * step(0.08, min(fract(along / 1.2), fract((aw - road) / 1.2)))); col = t < 0.22 ? vec3(0.52, 0.51, 0.49) * (0.85 + 0.15 * n3) : pav; } }
      if (shW > 0.0 && aw > road && gS > 0.4) { // out of town: a verge of gravel and trodden earth that frays into the grass
        float t = aw - road; if (t > 0.16 + 0.4 * n1 + 0.12 * n3) discard; col = mix(col, mix(vec3(0.25, 0.225, 0.185), vec3(0.34, 0.31, 0.26), n1) * (0.82 + 0.3 * n3), smoothstep(0.0, 0.14, t + (n1 - 0.5) * 0.16)); }
      diffuseColor.rgb *= col;`);
  };
  m.customProgramCacheKey = () => 'roads';
  const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; mesh.renderOrder = 1; group.add(mesh); ROADS = mesh;
  return mesh;
}
let ROADS = null;
// A stretch of road that is no longer there (the span under it has fallen): its surface goes down with it.
export function dropRoad(inside) { const m = ROADS; if (!m || !m.parent) return 0; const P = m.geometry.attributes.position, a = P.array; let n = 0;
  for (let i = 0; i < a.length; i += 3) if (a[i + 1] > -90 && inside(a[i], a[i + 2])) { a[i + 1] = -120; n++; }
  if (n) { P.needsUpdate = true; m.geometry.computeBoundingSphere(); } return n; }
