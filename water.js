// water.js — sea and rivers: depth-tinted colour, two layers of moving ripples, sky reflection with Fresnel, sun glitter,
// and gentle waves that come in to every shore: they show as the water shoals, curl white where it is shallow, leave lace
// behind them and slide up the sand and back (drawn from a fine map of how far each patch of water lies from dry land).
// Explosions and falling debris start ring waves: their height comes from the energy released, they slow down and grow
// as the water gets shallow, and a big one runs up the shore and floods the low ground behind it.
import { THREE, V3, W, Q, tex, sky, sun, sunFar, sunDir, FOG_GLSL, fogUniforms, syncFog, SSR_GLSL, ssrUniforms } from './engine.js';

const NW = 8, NS = 8;
// ships under way, filled by the game every frame: { x, z, fx, fz, speed, len, wid }. The water draws their wakes.
export const WAKES = [];
export const WAVES = { list: [], t: 0, cap: 17, N: 0, S: 0, depth: null, dist: null, u: null };
// depth of water (m) and distance from open water (m) on the 512 grid used by the shader
export function depthAt(x, z) { const g = WAVES; if (!g.depth) return 0; const i = Math.floor((x / g.S + 0.5) * g.N), j = Math.floor((z / g.S + 0.5) * g.N); if (i < 0 || j < 0 || i >= g.N || j >= g.N) return 40; return g.depth[j * g.N + i]; }
export function coastDist(x, z) { const g = WAVES; if (!g.dist) return 1e9; const i = Math.floor((x / g.S + 0.5) * g.N), j = Math.floor((z / g.S + 0.5) * g.N); if (i < 0 || j < 0 || i >= g.N || j >= g.N) return 0; return g.dist[j * g.N + i]; }
export const shoal = (depth) => Math.min(2.4, Math.max(1, Math.pow(40 / Math.max(depth, 1), 0.25)));
// one wave train: front radius grows at speed c, sharp leading crest and a few trailing waves, spreading loss, fade with age
export function waveEta(w, x, z, t) {
  const age = t - w.t0; if (age <= 0 || age > w.life) return 0;
  const d = Math.hypot(x - w.x, z - w.z), xi = d - w.c * age, env = xi > 0 ? Math.exp(-((xi / (w.lam * 0.25)) ** 2)) : Math.exp(-((xi / (w.lam * 1.6)) ** 2));
  return w.A0 * Math.pow(w.R0 / Math.max(w.R0, d), 0.85) * Math.max(0, 1 - age / w.life) * env * Math.cos(6.2832 * xi / w.lam);
}
export function waveAmp(w, d, t) { const age = t - w.t0; return age <= 0 || age > w.life ? 0 : w.A0 * Math.pow(w.R0 / Math.max(w.R0, d), 0.85) * Math.max(0, 1 - age / w.life); }
export function etaAt(x, z, t = WAVES.t) { let e = 0; for (const w of WAVES.list) e += waveEta(w, x, z, t); return e * shoal(depthAt(x, z)); }
// A0: height of the first crest (m) at distance R0 from the centre; lam: wavelength (m)
export function addWave(x, z, A0, R0, lam) {
  const c = Math.min(Math.sqrt(9.81 * lam / 6.2832), WAVES.cap), reach = R0 * Math.pow(A0 / 0.04, 1 / 0.85), life = Math.min(900, reach / c + 6);
  const w = { x, z, A0, R0, lam, c, life, t0: WAVES.t, rp: 0 }; WAVES.list.push(w);
  if (WAVES.list.length > NW) { WAVES.list.sort((a, b) => b.A0 * (1 - (WAVES.t - b.t0) / b.life) - a.A0 * (1 - (WAVES.t - a.t0) / a.life)); WAVES.list.length = NW; }
  return w;
}

const WAVE_GLSL = `uniform vec4 uWa[${NW}]; uniform vec4 uWb[${NW}]; uniform float uTime, uHalf; uniform sampler2D tD;
float etaW(vec4 a, vec4 b, vec2 p){ float age = uTime - a.z; if (a.w <= 0.0 || age <= 0.0 || age > b.w) return 0.0;
  float d = length(p - a.xy), xi = d - b.z * age; float env = xi > 0.0 ? exp(-pow(xi / (b.y * 0.25), 2.0)) : exp(-pow(xi / (b.y * 1.6), 2.0));
  return a.w * pow(b.x / max(b.x, d), 0.85) * max(0.0, 1.0 - age / b.w) * env * cos(6.2832 * xi / b.y); }
float etaAll(vec2 p){ float e = 0.0; for (int i = 0; i < ${NW}; i++) e += etaW(uWa[i], uWb[i], p); return e; }
vec2 dTex(vec2 p){ vec2 uv = (p + uHalf) / (2.0 * uHalf); return texture2D(tD, clamp(uv, 0.0, 1.0)).rg; }
float shoalF(float depth){ return clamp(pow(40.0 / max(depth, 1.0), 0.25), 1.0, 2.4); }
float inland(float e, float dist){ return clamp(1.0 - dist / max(1.0, abs(e) * 120.0), 0.0, 1.0); }
float shArc(vec2 p){ return sin(dot(p, vec2(0.013, 0.009)) + 1.3) * 0.33 + sin(dot(p, vec2(-0.007, 0.016))) * 0.27; }`; // shArc: the wave does not reach the whole beach at the same moment

export function makeWater(M, H) {
  const N = 512, S = M.size, half = S / 2, data = new Uint8Array(N * N * 4), depth = new Float32Array(N * N), dist = new Float32Array(N * N), cell = S / N;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = (i + 0.5) / N * S - half, z = (j + 0.5) / N * S - half, h = H(x, z), d = Math.max(0, Math.min(40, -h)); depth[j * N + i] = Math.max(0, -h); dist[j * N + i] = h < 0 ? 0 : 1e9; data[(j * N + i) * 4] = Math.round(d / 40 * 255); data[(j * N + i) * 4 + 3] = 255; }
  // chamfer distance from open water, for how far inland a wave can run
  const a = cell, b = cell * 1.4142;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * N + i; let v = dist[k]; if (i > 0) v = Math.min(v, dist[k - 1] + a); if (j > 0) { v = Math.min(v, dist[k - N] + a); if (i > 0) v = Math.min(v, dist[k - N - 1] + b); if (i < N - 1) v = Math.min(v, dist[k - N + 1] + b); } dist[k] = v; }
  for (let j = N - 1; j >= 0; j--) for (let i = N - 1; i >= 0; i--) { const k = j * N + i; let v = dist[k]; if (i < N - 1) v = Math.min(v, dist[k + 1] + a); if (j < N - 1) { v = Math.min(v, dist[k + N] + a); if (i < N - 1) v = Math.min(v, dist[k + N + 1] + b); if (i > 0) v = Math.min(v, dist[k + N - 1] + b); } dist[k] = v; }
  for (let k = 0; k < N * N; k++) data[k * 4 + 1] = Math.round(Math.min(2550, dist[k]) / 10);
  Object.assign(WAVES, { list: [], t: 0, N, S, depth, dist, cap: Math.min(45, Math.sqrt(9.81 * Math.max(8, M.seaDepth || 30))) });
  const dt = new THREE.DataTexture(data, N, N); dt.magFilter = dt.minFilter = THREE.LinearFilter; dt.needsUpdate = true;
  // The shore, finely: how far each patch of water lies from dry land (0-64 m), on a grid four times finer than the depth map (twice on a
  // phone). The ground is asked its height only along the coasts; where a cell of water touches land, the distance to the waterline is
  // worked out from the two heights, so the line does not jump from cell to cell.
  const N2 = Q.hi ? 2048 : 1024, f2 = N2 / N, c2 = S / N2, SMAX = 64, sd = new Float32Array(N2 * N2), hf = new Float32Array(N2 * N2);
  { const mix = new Uint8Array(N * N); // coarse cells with both land and water round them: only there is the fine work done
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { let wet = 0, dry = 0; for (let b = -1; b <= 1; b++) for (let a2 = -1; a2 <= 1; a2++) { const I = i + a2, J = j + b; if (I < 0 || J < 0 || I >= N || J >= N) continue; if (depth[J * N + I] > 0) wet++; else dry++; } if (wet && dry) mix[j * N + i] = 1; }
    for (let j = 0; j < N2; j++) for (let i = 0; i < N2; i++) { const k = j * N2 + i, kc = Math.floor(j / f2) * N + Math.floor(i / f2); if (mix[kc]) hf[k] = H((i + 0.5) / N2 * S - half, (j + 0.5) / N2 * S - half); else hf[k] = depth[kc] > 0 ? -9 : 9; }
    // signed: metres from the waterline, positive out on the water, negative up on the land. Signed, so that between a cell of sand and
    // a cell of water the value passes through zero exactly where the waterline is, and the foam sits on it.
    for (let j = 0; j < N2; j++) for (let i = 0; i < N2; i++) { const k = j * N2 + i, h = hf[k], wet = h < 0; let d = 1e3;
      if (i > 0 && (hf[k - 1] < 0) !== wet) d = Math.min(d, c2 * h / (h - hf[k - 1])); if (i < N2 - 1 && (hf[k + 1] < 0) !== wet) d = Math.min(d, c2 * h / (h - hf[k + 1])); if (j > 0 && (hf[k - N2] < 0) !== wet) d = Math.min(d, c2 * h / (h - hf[k - N2])); if (j < N2 - 1 && (hf[k + N2] < 0) !== wet) d = Math.min(d, c2 * h / (h - hf[k + N2])); sd[k] = wet ? d : -d; }
    const a2 = c2, b2 = c2 * 1.4142, relax = (k, n, w) => { const v = sd[k], q = sd[n]; if (v > 0) { if (q > 0 && q + w < v) sd[k] = q + w; } else if (q <= 0 && q - w > v) sd[k] = q - w; };
    for (let j = 0; j < N2; j++) for (let i = 0; i < N2; i++) { const k = j * N2 + i; if (i > 0) relax(k, k - 1, a2); if (j > 0) { relax(k, k - N2, a2); if (i > 0) relax(k, k - N2 - 1, b2); if (i < N2 - 1) relax(k, k - N2 + 1, b2); } }
    for (let j = N2 - 1; j >= 0; j--) for (let i = N2 - 1; i >= 0; i--) { const k = j * N2 + i; if (i < N2 - 1) relax(k, k + 1, a2); if (j < N2 - 1) { relax(k, k + N2, a2); if (i < N2 - 1) relax(k, k + N2 + 1, b2); if (i > 0) relax(k, k + N2 - 1, b2); } } }
  const sdat = new Uint8Array(N2 * N2); for (let k = 0; k < N2 * N2; k++) sdat[k] = Math.round((Math.max(-16, Math.min(SMAX, sd[k])) + 16) / 80 * 255);
  const st = new THREE.DataTexture(sdat, N2, N2, THREE.RedFormat); st.magFilter = st.minFilter = THREE.LinearFilter; st.unpackAlignment = 1; st.needsUpdate = true;
  const seaK = M.waterKind === 'costa' ? 1 : M.waterKind === 'lago' ? 0.5 : M.waterKind === 'fiume' ? 0 : M.water === true && M.id !== 'fiume' && M.id !== 'periferia' ? 1 : 0; // the open sea, a lake, a river
  const nm = tex('waterN');
  const uWa = [], uWb = []; for (let i = 0; i < NW; i++) { uWa.push(new THREE.Vector4()); uWb.push(new THREE.Vector4(1, 1, 1, 1)); }
  const uSa = [], uSb = []; for (let i = 0; i < NS; i++) { uSa.push(new THREE.Vector4()); uSb.push(new THREE.Vector4()); }
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: true,
    uniforms: Object.assign(ssrUniforms(), { tN: { value: nm }, tD: { value: dt }, uHalf: { value: half }, uTime: { value: 0 }, uSun: { value: new V3() }, uSunC: { value: new THREE.Color() }, uAmbW: { value: 1 }, uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uSea: { value: seaK }, tS: { value: st }, uSN: { value: N2 }, uWa: { value: uWa }, uWb: { value: uWb }, uSa: { value: uSa }, uSb: { value: uSb }, uCsh: { value: new V3() } }, fogUniforms()),
    vertexShader: `${WAVE_GLSL}
    uniform sampler2D tS; uniform float uSea; varying vec3 vWP; varying float vEta;
    void main(){ vec4 w = modelMatrix * vec4(position, 1.0); float e = etaAll(w.xz); vec2 dd = dTex(w.xz); float depth = dd.r * 40.0, dist = dd.g * 2550.0;
      e *= shoalF(depth); if (depth < 0.05) e *= inland(e, dist);
      float sdv = max(0.0, texture2D(tS, clamp((w.xz + uHalf) / (2.0 * uHalf), 0.0, 1.0)).r * 80.0 - 16.0);   // the backwash: near the shore the whole surface rises a hand's breadth as each wave arrives and sinks as it drains
      float swl = 0.055 * mix(0.3, 1.0, uSea) * (1.0 - smoothstep(0.0, 62.0, sdv)) * cos(6.2832 * (1.0 / 6.0 + uTime / 5.5 + shArc(w.xz) - 0.2));
      w.y += e + swl; vEta = e; vWP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: SSR_GLSL + `
uniform sampler2D tN, tS; uniform float uSea, uAmbW, uSN; uniform vec3 uSun, uSunC, uTop, uHor, uCsh; uniform vec4 uSa[${NS}]; uniform vec4 uSb[${NS}]; varying vec3 vWP; varying float vEta;
    float cshH(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float cshN(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f); return mix(mix(cshH(i), cshH(i + vec2(1, 0)), u.x), mix(cshH(i + vec2(0, 1)), cshH(i + vec2(1, 1)), u.x), u.y); }
    float cloudSh(vec3 wp){ if (uCsh.x < 0.02) return 1.0; vec3 q = wp + uSun * ((2100.0 - wp.y) / max(uSun.y, 0.07)); vec2 p = q.xz * 0.00035 * uCsh.z + vec2(uCsh.y * 0.004, uCsh.y * 0.0015);
      float s = 0.0, a = 0.5; for (int i = 0; i < 3; i++) { s += a * cshN(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return 1.0 - 0.72 * smoothstep(-0.02, 0.16, s * 1.107 * 0.65 + 0.2 - (1.0 - uCsh.x) * 0.92); }
    // wakes: x = white foam, y = aerated water left behind, zw = slope of the bow waves
    vec4 wakes(vec2 p, float br){ vec4 o = vec4(0.0);
      for (int i = 0; i < ${NS}; i++) { vec4 a = uSa[i], b = uSb[i]; if (b.x < 0.5) continue; vec2 r = p - a.xy, dir = a.zw, sd = vec2(dir.y, -dir.x); float al = dot(r, dir), la = dot(r, sd), hl = b.y, hw = b.z, sp = b.x;
        float tb = hl - al; if (tb < -3.0 || tb > sp * 70.0 + hl * 2.0 || abs(la) > 6.0 + hw + tb * 0.42) continue; float pw = min(1.0, sp / 6.0), t = max(0.0, tb - 2.0 * hl);
        float bow = smoothstep(-2.5, 0.0, tb) * smoothstep(hl * 0.9, 0.0, tb) * smoothstep(hw * (0.6 + 1.1 * clamp(tb / hl, 0.0, 1.0)) + 2.0, hw * 0.4, abs(la));                /* water piled up and thrown aside at the bow */
        float side = smoothstep(0.0, hl * 0.5, tb) * step(tb, 2.0 * hl) * smoothstep(hw + 2.2, hw + 0.3, abs(la)) * smoothstep(hw * 0.6, hw, abs(la)) * 0.7;               /* foam sliding along the hull */
        float wT = hw * 0.85 + t * 0.055, in1 = smoothstep(wT, wT * 0.45, abs(la)) * step(1.6 * hl, tb) * smoothstep(1.6 * hl, 2.0 * hl + 1.0, tb);
        float turb = in1 * exp(-t / (sp * 1.5 + 5.0));                                                                                                                      /* churned white water astern */
        float bub = in1 * exp(-t / (sp * 22.0 + 10.0));
        float arm = abs(la) - hw * 0.5 - tb * 0.345, aw = 0.7 + tb * 0.03, kf = exp(-tb / (sp * 16.0 + 12.0)) * smoothstep(0.0, hl * 0.6, tb);
        float kel = exp(-arm * arm / (aw * aw)) * kf, kel2 = exp(-(arm + aw * 3.2) * (arm + aw * 3.2) / (aw * aw * 1.6)) * kf * 0.5;                                          /* the two arms of the V and a weaker wave inside each */
        o.x += pw * (bow * 0.95 + side * (0.4 + 0.6 * br) + turb * smoothstep(0.15 + 0.5 * (1.0 - exp(-t / (sp * 3.0 + 6.0))), 0.85, br + 0.35) * 0.9 + kel * smoothstep(0.4, 0.75, br) * 0.8 * exp(-tb / (sp * 1.8 + 6.0)));
        o.y += pw * bub;
        o.zw += sd * sign(la) * pw * ((arm / aw) * kel - ((arm + aw * 3.2) / aw) * kel2) * 0.55; }
      return o; }
    ${WAVE_GLSL}
    ${FOG_GLSL}
    void main(){
      vec2 uv = (vWP.xz + uHalf) / (2.0 * uHalf); float inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
      vec2 dd = texture2D(tD, clamp(uv, 0.0, 1.0)).rg; float depth = mix(40.0, dd.r * 40.0, inside);
      vec2 p = vWP.xz;
      vec3 n1 = texture2D(tN, p / 41.0 + uTime * vec2(0.011, 0.006)).xyz * 2.0 - 1.0, n2 = texture2D(tN, p / 13.0 - uTime * vec2(0.016, 0.012)).xyz * 2.0 - 1.0, n3 = texture2D(tN, p / 4.3 + uTime * vec2(-0.03, 0.02)).xyz * 2.0 - 1.0;
      // close by the surface is never smooth: wavelets a hand wide ride on the ripples; from above, long slicks where the wind does not reach lie flat and bright among the ruffled water
      float cdn = length(cameraPosition - vWP), fine = 1.0 - smoothstep(30.0, 240.0, cdn);
      vec3 n4 = texture2D(tN, p / 1.37 + uTime * vec2(0.05, -0.036)).xyz * 2.0 - 1.0, n5 = texture2D(tN, p / 0.53 - uTime * vec2(0.07, 0.05)).xyz * 2.0 - 1.0, nL = texture2D(tN, p / 310.0 + uTime * vec2(0.002, 0.001)).xyz * 2.0 - 1.0;
      float slick = smoothstep(0.1, 0.5, nL.x + nL.y * 0.6) * 0.55 * smoothstep(5.0, 18.0, depth) * mix(0.5, 1.0, uSea);
      // --- the shore: how far it is, which way it lies, and the wave that is passing here now ---
      float kS = mix(0.3, 1.0, uSea); vec2 suv = clamp(uv, 0.0, 1.0), se = vec2(1.0 / uSN, 0.0);
      float sd = mix(64.0, texture2D(tS, suv).r * 80.0 - 16.0, inside);
      vec2 sgr = vec2(texture2D(tS, suv + se.xy).r - texture2D(tS, suv - se.xy).r, texture2D(tS, suv + se.yx).r - texture2D(tS, suv - se.yx).r); float sgl = length(sgr); vec2 toSea = sgl > 1e-4 ? sgr / sgl : vec2(0.0);
      float sdw = sd / kS + n1.y * 1.3 + n2.x * 0.6;                                                    // a little ragged: no crest is a ruled line
      float sq = pow(max(sdw, 0.0) + 1.0, 0.8), sph = sq / 6.0 + uTime / 5.5 + shArc(p) + n1.x * 0.05, sc = fract(sph);   // crests bunch up as they come in; one every five or six seconds
      float snear = (1.0 - smoothstep(26.0, 54.0, sdw)) * step(1e-4, sgl), sbrk = 1.0 - smoothstep(8.0, 21.0, sdw); // where the waves show, where they break
      float sfront = smoothstep(0.80, 0.965, sc) * (1.0 - smoothstep(0.985, 1.0, sc)), sback = 1.0 - smoothstep(0.0, 0.55, sc);
      vec2 swN = -toSea * (sfront * 1.5 - sback * 0.45) * snear * (1.0 - 0.6 * sbrk) * (0.4 + 0.6 * kS);
      // slopes of the explosion waves, and the foam they carry
      float eps = 0.8, e0 = etaAll(p), ex = etaAll(p + vec2(eps, 0.0)), ez = etaAll(p + vec2(0.0, eps)); float sh = shoalF(depth);
      vec2 g = vec2(ex - e0, ez - e0) / eps * sh; float wfoam = 0.0, young = 0.0;
      for (int i = 0; i < ${NW}; i++) { vec4 a = uWa[i], b = uWb[i]; float age = uTime - a.z; if (a.w <= 0.0 || age <= 0.0 || age > b.w) continue; float d = length(p - a.xy);
        young += exp(-age / 5.0) * smoothstep(b.x * 1.6, b.x * 0.2, d) * min(1.0, a.w * 2.0); }
      wfoam = smoothstep(0.12, 0.45, length(g)) + smoothstep(0.4, 1.6, e0 * sh) * (1.0 - smoothstep(4.0, 14.0, depth)) + young;
      float br0 = n2.z * 0.5 + 0.5, cd = length(cameraPosition - vWP), kd = 1.0 - 0.75 * smoothstep(120.0, 1400.0, cd); vec4 wk = wakes(p, br0); float csh = cloudSh(vWP);
      vec2 sw = uSea > 0.75 ? (1.0 - smoothstep(250.0, 1600.0, cd)) * vec2(0.6, 0.8) * cos(dot(p, vec2(0.6, 0.8)) * 0.085 - uTime * 0.9 + n1.x * 1.6) * 0.11 + (1.0 - smoothstep(250.0, 1600.0, cd)) * vec2(-0.45, 0.89) * cos(dot(p, vec2(-0.45, 0.89)) * 0.052 - uTime * 0.7 + n1.y * 1.2) * 0.1 : vec2(0.0); /* long swell under the ripples */
      vec3 N = normalize(vec3((n1.x + n2.x * 0.7 + n3.x * 0.35) * kd * (1.0 - slick) + (n4.x * 0.3 + n5.x * 0.17) * fine * (1.0 - slick) + sw.x - g.x * 2.6 - wk.z * 2.2 + swN.x * 1.3, 2.9, (n1.y + n2.y * 0.7 + n3.y * 0.35) * kd * (1.0 - slick) + (n4.y * 0.3 + n5.y * 0.17) * fine * (1.0 - slick) + sw.y - g.y * 2.6 - wk.w * 2.2 + swN.y * 1.3));
      vec3 V = normalize(cameraPosition - vWP); float fres = 0.02 + 0.98 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
      vec3 R = reflect(-V, N); vec3 skyc = mix(uHor, uTop, clamp(R.y * 1.6, 0.0, 1.0));
      float sp = (pow(max(dot(R, uSun), 0.0), 900.0) * 6.0 + pow(max(dot(R, uSun), 0.0), 60.0) * 0.12) * csh;
      { vec3 Ng = normalize(vec3(N.x + (n4.x + n5.x * 0.8) * 0.5, N.y, N.z + (n4.y + n5.y * 0.8) * 0.5)); float gl = pow(max(dot(reflect(-V, Ng), uSun), 0.0), 260.0); // the sun's road: every wavelet that faces it flashes
        sp += gl * 2.4 * csh * (1.0 - smoothstep(120.0, 900.0, cdn)) * (1.0 - 0.6 * slick); }
      vec3 deep = mix(vec3(0.03, 0.07, 0.06), vec3(0.015, 0.07, 0.11), uSea), shallow = mix(vec3(0.18, 0.22, 0.16), vec3(0.09, 0.33, 0.33), uSea);
      vec3 body = mix(shallow, deep, smoothstep(0.0, 14.0, depth)) * uAmbW * (0.62 + 0.38 * csh);
      body *= (0.9 + 0.2 * (nL.y * 0.5 + 0.5)) * mix(vec3(1.0), vec3(0.92, 1.0, 1.06), slick);                 /* no two stretches of sea are the same colour */
      { float shl = 1.0 - smoothstep(0.0, 24.0 * kS, sd); vec3 pale = mix(mix(vec3(0.24, 0.27, 0.18), vec3(0.34, 0.33, 0.24), 1.0 - smoothstep(0.0, 5.0 * kS, sd)), mix(vec3(0.16, 0.4, 0.37), vec3(0.4, 0.45, 0.36), 1.0 - smoothstep(0.0, 6.0 * kS, sd)), uSea);
        body = mix(body, pale * uAmbW * (0.62 + 0.38 * csh), shl * 0.6); }                                   /* the last metres before the sand: the bottom shows through, pale and warm */
      body *= 1.0 - 0.16 * sfront * snear * (1.0 - sbrk);                                                     /* the steep face of a wave about to break is in its own shade */
      body += vec3(0.02, 0.13, 0.12) * uSunC.g * csh * smoothstep(0.1, 0.5, length(N.xz)) * (0.4 + 0.6 * pow(max(dot(-V, uSun) * 0.5 + 0.5, 0.0), 3.0));   /* light coming through the steep faces of the waves */
      body = mix(body, vec3(0.2, 0.5, 0.5) * uAmbW * (0.6 + 0.4 * csh), min(0.4, wk.y * (0.16 + 0.26 * br0)));                                                          /* the pale green road a ship leaves */
      skyc = ssr(vWP, normalize(vec3(R.x, max(R.y, 0.02), R.z)), skyc);
      vec3 col = mix(body, skyc, fres) + uSunC * sp;
      // waves coming in to the shore: the white lip where one breaks, the lace it leaves behind, the sheet that slides up the sand and drains back
      vec3 nb = texture2D(tN, p / 173.0 + uTime * vec2(0.004, 0.002)).xyz * 2.0 - 1.0;
      float lace = smoothstep(-0.1, 0.28, n2.x * 0.9 + n3.y * 0.85 + n1.y * 0.3), lace2 = smoothstep(-0.22, 0.2, n3.x + n2.y * 0.6);   // foam has holes in it
      float sseg = smoothstep(-0.35, 0.2, 0.55 * sin(dot(p, vec2(0.071, 0.043)) + floor(sph) * 2.4) + 0.55 * sin(dot(p, vec2(-0.05, 0.083)) - floor(sph) * 1.7) + nb.y * 1.6);   // a crest does not break along its whole length at once
      float curl = smoothstep(0.85, 0.975, sc) * (1.0 - smoothstep(0.99, 1.0, sc));
      float trail = (1.0 - smoothstep(0.0, 0.3 + 0.3 * sbrk, sc)) * lace * (0.55 + 0.45 * lace2);
      float surf = sbrk * smoothstep(0.4, 2.5, sdw) * sseg * (curl * (0.55 + 0.4 * lace2) + trail * 0.5);
      float c0 = fract(1.0 / 6.0 + uTime / 5.5 + shArc(p)), pulse = 1.0 - smoothstep(0.0, 0.6, c0), runW = (1.5 + 2.8 * pulse) * (0.4 + 0.6 * kS);   // a wave has just arrived: the sheet is at its widest, then it drains
      float swash = (1.0 - smoothstep(runW * 0.25, runW, sd)) * (0.16 + 0.7 * lace2 * lace2) * (0.4 + 0.6 * pulse);
      float edge = (1.0 - smoothstep(0.1, 0.7 + 0.8 * kS, sd)) * (0.55 + 0.45 * lace2);
      float br = lace;
      float caps = uSea > 0.75 ? smoothstep(0.62, 0.88, n1.x * 0.7 + nb.x * 0.9 + n2.y * 0.35) * lace * 0.4 * smoothstep(8.0, 30.0, depth) * (1.0 - 0.7 * smoothstep(300.0, 2500.0, cd)) : 0.0; /* a few scattered whitecaps where the wind gusts */
      if (uSea > 0.75) { vec2 wq = vec2(dot(p, vec2(0.8, 0.6)) / 150.0, dot(p, vec2(-0.6, 0.8)) / 8.5) + uTime * vec2(0.004, 0.0); // lines of foam the wind draws along its own way
        caps += smoothstep(0.64, 0.8, texture2D(tN, wq).x * 0.7 + texture2D(tN, wq * vec2(2.3, 1.0) + 0.37).y * 0.3) * lace2 * 0.2 * smoothstep(8.0, 24.0, depth) * (1.0 - slick) * (1.0 - 0.85 * smoothstep(150.0, 1400.0, cd)); }
      float foam = clamp((surf + swash + edge) * inside + caps + wfoam * (0.6 + 0.4 * br) + wk.x, 0.0, 1.0);
      col = mix(col, vec3(0.86, 0.9, 0.92) * uAmbW * (0.7 + 0.3 * csh), foam);
      // water running over the land: muddy, churned, full of foam
      float flood = (1.0 - step(0.05, depth)) * inside * step(0.3, vEta);
      col = mix(col, mix(vec3(0.36, 0.31, 0.24), vec3(0.8, 0.8, 0.76), smoothstep(0.3, 0.8, br)) * uAmbW, flood * 0.75);
      col = applyFog(col, vWP, 1.0);
      gl_FragColor = vec4(col, max(mix(0.34, mix(0.72, 0.96, smoothstep(0.0, 3.0, depth)), smoothstep(0.0, 10.0 * kS, sd)) + foam * 0.55, flood * 0.95)); /* clear over the sand at the very edge */
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
  // fine grid over the map (it can move), a flat frame around it out to the horizon
  const grid = new THREE.Mesh(new THREE.PlaneGeometry(S, S, 300, 300), mat); grid.rotation.x = -Math.PI / 2; grid.renderOrder = 1; grid.frustumCulled = false;
  const fg = new THREE.BufferGeometry(), O = S * 2, I = half;
  fg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-O, 0, -O, O, 0, -O, O, 0, O, -O, 0, O, -I, 0, -I, I, 0, -I, I, 0, I, -I, 0, I]), 3));
  fg.setIndex([0, 4, 1, 1, 4, 5, 1, 5, 2, 2, 5, 6, 2, 6, 3, 3, 6, 7, 3, 7, 0, 0, 7, 4]);
  const frame = new THREE.Mesh(fg, mat); frame.renderOrder = 1;
  const mesh = new THREE.Group(); mesh.add(grid, frame);
  WAVES.u = mat.uniforms;
  mesh.userData.update = (t) => { const u = mat.uniforms; u.uTime.value = t; WAVES.t = t; syncFog(u); u.uSun.value.copy(sunDir); u.uSunC.value.copy(sun.color).multiplyScalar(Math.min(1.2, sun.intensity * 0.35)); u.uAmbW.value = Math.min(1, 0.1 + sun.intensity * 0.27); /* how much light the water itself has to give back: by night, almost none */ const su = sky.material.uniforms; u.uTop.value.copy(su.uTop.value); u.uHor.value.copy(su.uHor.value); u.uCsh.value.set(sunFar.color.r, sunFar.color.g, sunFar.color.b);
    for (let i = 0; i < NS; i++) { const k = WAKES[i]; if (k) { uSa[i].set(k.x, k.z, k.fx, k.fz); uSb[i].set(k.speed, k.len * 0.5, k.wid * 0.5, 0); } else uSb[i].x = 0; }
    WAVES.list = WAVES.list.filter((w) => t - w.t0 < w.life);
    for (let i = 0; i < NW; i++) { const w = WAVES.list[i]; if (w) { uWa[i].set(w.x, w.z, w.t0, w.A0); uWb[i].set(w.R0, w.lam, w.c, w.life); } else uWa[i].w = 0; } };
  return mesh;
}
