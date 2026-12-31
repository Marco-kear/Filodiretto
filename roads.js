// roads.js — real road surfaces laid over the terrain: asphalt with wear, patches and tyre tracks, lane markings,
// kerbs and pavements in town; country roads without markings. Follows every curve of the street network.
import { THREE, V3, W, tex } from './engine.js';

export function buildRoads(group, streets) {
  if (!streets || !streets.length) return null;
  const P = [], U = [], A = [], I = []; let v = 0;
  for (const st of streets) {
    const pts = []; const src = st.pts;
    for (let k = 0; k < src.length - 1; k++) { const [ax, az] = src[k], [bx, bz] = src[k + 1], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / 9)); for (let j = 0; j < n; j++) pts.push([ax + (bx - ax) * j / n, az + (bz - az) * j / n]); }
    pts.push(src[src.length - 1]); if (pts.length < 2) continue;
    // break the ribbon where it would dip into water (bridges keep their own decks)
    const runs = []; let cur = []; for (const p of pts) { if (W.hasWater && W.H(p[0], p[1]) < 0.6) { if (cur.length > 1) runs.push(cur); cur = []; } else cur.push(p); } if (cur.length > 1) runs.push(cur);
    for (const run of runs) strip(run, st, src);
  }
  function strip(pts, st, src) {
    const SURF = { gravel: 4, pave: 5, soil: 6, lawn: 7, cobble: 8, earth: 9 }, hw = st.w / 2, side = st.walk !== false && st.w >= 10 && !st.surf ? 1 : 0, kind = st.surf ? SURF[st.surf] || 4 : st.main ? 1 : st.dirt ? 2 : st.w < 9 ? 3 : 0;
    let len = 0; const tot = src.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - src[i - 1][0], p[1] - src[i - 1][1]) : 0), 0);
    for (let i = 0; i < pts.length; i++) {
      const [x, z] = pts[i], p0 = pts[Math.max(0, i - 1)], p1 = pts[Math.min(pts.length - 1, i + 1)];
      let dx = p1[0] - p0[0], dz = p1[1] - p0[1]; const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
      if (i) len += Math.hypot(x - pts[i - 1][0], z - pts[i - 1][1]);
      const nx = -dz, nz = dx;
      for (const s of [-1, 1]) { const px = x + nx * hw * s, pz = z + nz * hw * s, y = Math.max(W.H(px, pz), W.H(x, z) - 0.6) + 0.1 + (st.main ? 0.03 : 0); P.push(px, y, pz); U.push(s, len); A.push(st.w, kind, side, tot); }
      if (i) { I.push(v - 2, v - 1, v, v - 1, v + 1, v); }
      v += 2;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('aRoad', new THREE.Float32BufferAttribute(A, 4)); g.setIndex(I); g.computeVertexNormals();
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.tDet = { value: tex('detail') };
    sh.vertexShader = 'attribute vec4 aRoad; varying vec4 vRoad; varying vec2 vRUv; varying vec3 vRW;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vRoad = aRoad; vRUv = uv; vRW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = 'uniform sampler2D tDet; varying vec4 vRoad; varying vec2 vRUv; varying vec3 vRW;\n' + sh.fragmentShader.replace('#include <map_fragment>', `
      float w = vRoad.x, kind = vRoad.y, side = vRoad.z, tot = vRoad.w; float across = vRUv.x * w * 0.5, along = vRUv.y, aw = abs(across);
      float n1 = texture2D(tDet, vRW.xz / 7.0).r, n2 = texture2D(tDet, vRW.xz / 31.0).g, n3 = texture2D(tDet, vRW.xz / 1.3).b;
      float walkW = side > 0.5 ? min(2.6, w * 0.18) : 0.0, road = w * 0.5 - walkW;
      vec3 asph = mix(vec3(0.16, 0.16, 0.155), vec3(0.24, 0.235, 0.225), n2) * (0.82 + 0.3 * n3);
      float surf = step(3.5, kind), rural = step(2.5, kind) * (1.0 - surf), dirt = step(1.5, kind) * (1.0 - step(2.5, kind));
      if (dirt > 0.5) asph = mix(vec3(0.36, 0.31, 0.25), vec3(0.3, 0.27, 0.22), n1);                         // dirt / gravel track
      float rpatch = step(0.78, texture2D(tDet, vRW.xz / 19.0 + 0.3).r); asph = mix(asph, asph * 0.72, rpatch * 0.8);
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
        else asph = mix(vec3(0.34, 0.27, 0.19), vec3(0.42, 0.34, 0.24), n1) * (0.85 + 0.3 * n3);
        if (kind < 4.5 || kind > 5.5 && kind < 7.5 || kind > 8.5) { float e = min(road - aw, min(along, tot - along)); if (e < min(0.7, road * 0.45) * (0.7 * n3 + 0.3 * n1)) discard; } } // soft ground has a ragged edge; paving is cut square
      if (dirt > 0.5 && w < 5.0) { float e = road - aw; if (e < 0.45 * n3 - 0.05) discard; } // a narrow track wears a ragged edge into the grass
      vec3 col = asph;
      float ends = smoothstep(4.0, 9.0, along) * smoothstep(4.0, 9.0, tot - along);
      if (kind < 1.5) {
        float dash = step(0.5, fract(along / 9.0)); float wear = 0.65 + 0.35 * n3;
        if (kind > 0.5) { col = mix(col, vec3(0.85, 0.84, 0.78) * wear, smoothstep(0.09, 0.05, abs(across)) * dash * ends); col = mix(col, vec3(0.82, 0.8, 0.74) * wear, smoothstep(0.09, 0.05, abs(aw - (road - 0.45))) * ends);
          if (road - 0.45 > 5.2) col = mix(col, vec3(0.84, 0.83, 0.77) * wear, smoothstep(0.08, 0.04, abs(aw - (road - 0.45) * 0.5)) * step(0.55, fract(along / 12.0)) * ends); }
        else col = mix(col, vec3(0.8, 0.78, 0.7) * wear, smoothstep(0.07, 0.04, abs(across)) * step(0.6, fract(along / 6.0)) * ends * 0.7);
      }
      if (rural > 0.5) { float wear = step(0.35, n3) * (0.6 + 0.4 * n1); col = mix(col, vec3(0.8, 0.79, 0.74), smoothstep(0.07, 0.03, abs(aw - (road - 0.75))) * wear * ends * 0.8); }
      if (walkW > 0.0 && aw > road) { float t = aw - road; vec3 pav = mix(vec3(0.4, 0.39, 0.37), vec3(0.47, 0.46, 0.43), n1) * (0.9 + 0.1 * step(0.08, min(fract(along / 1.2), fract(t / 1.2)))); col = t < 0.22 ? vec3(0.52, 0.51, 0.49) * (0.85 + 0.15 * n3) : pav; }
      diffuseColor.rgb *= col;`);
  };
  m.customProgramCacheKey = () => 'roads';
  const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; mesh.renderOrder = 1; group.add(mesh);
  return mesh;
}
