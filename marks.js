// marks.js — craters dug by explosions (bowl rendered by ray-marching a paraboloid + a raised rim of dirt),
// bullet holes on walls, shattered windows that reveal a room with people moving inside.
import { THREE, V3, W, scene, camera, Q, rr, rnd, clamp, tex, sun, hemi, sunDir, FOG_GLSL, fogUniforms, syncFog } from './engine.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new V3(), _p = new V3(), ZM = new THREE.Matrix4().makeScale(0, 0, 0);
export const MARKS = { craters: [], group: null };
const CMAX = 160, HMAX = 3000, WMAX = 700, NR = 14, NS = 36, VPS = NR * NS, RPC = 10, RK = [0.97, 1.02, 1.08, 1.16, 1.3, 1.5, 1.8, 2.2, 2.75, 3.5, 4.5, 5.8, 7.4, 9.5];
// small clods thrown out of every crater: how many each one gets depends on the quality level
const CPC = Q.ultra ? 220 : Q.hi ? 150 : Q.level === 'media' ? 80 : 32; let CLODS = null, SKU = null; const DUSTY = { value: 1 }; export function setDusty(k) { DUSTY.value = k; } // how much dust a burst leaves lying: little on wet ground
let CR = null, SKIRT = null, ROCKS = null, HOLES = null, WIN = null, BLOOD = null, hN = 0, wN = 0, bN = 0; const BMAX = 400;
const GRID = new Map(); const gk = (x, z) => Math.floor(x / 64) * 4099 + Math.floor(z / 64);
export function craterAt(x, z) {
  const a = GRID.get(gk(x, z)); if (!a) return 0; let d = 0;
  for (const c of a) { const r2 = ((x - c.x) ** 2 + (z - c.z) ** 2) / (c.R * c.R); if (r2 < 1) d = Math.max(d, c.D * (c.cone ? Math.pow(1 - Math.sqrt(r2), 1.7) : 1 - Math.pow(r2, 1.3))); }
  return d;
}
const CR_VS = `attribute vec4 aCr; attribute vec2 aG; varying vec3 vWP; varying vec4 vCr; varying vec3 vC; varying vec2 vG;
void main(){ vCr = aCr; vG = aG; vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0); vWP = wp.xyz; vC = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`;
const CR_FS = `uniform vec3 uSun, uSunC, uAmb; uniform sampler2D tDirt; varying vec3 vWP; varying vec4 vCr; varying vec3 vC; varying vec2 vG;
float pl(vec3 p){ return vC.y + dot(vG, p.xz - vC.xz); }
${FOG_GLSL}
float prof(vec2 lq){ return 1.0 - pow(max(dot(lq, lq), 1e-5), 1.3); }
float hh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hh(i), hh(i + vec2(1, 0)), f.x), mix(hh(i + vec2(0, 1)), hh(i + vec2(1, 1)), f.x), f.y); }
void main(){
  float R = vCr.x, D = vCr.y; vec2 q = (vWP.xz - vC.xz) / R; float r2 = dot(q, q); if (r2 > 1.0) discard;
  vec3 V = normalize(vWP - cameraPosition); vec3 o = vWP;
  float tMax = (D * 1.2) / max(0.05, -V.y) + R * 0.3, t = 0.0, dt = tMax / 28.0; vec3 h = o;
  for (int i = 0; i < 28; i++) { vec3 p = o + V * t; vec2 lq = (p.xz - vC.xz) / R; float by = pl(p) - D * max(0.0, prof(lq)); if (p.y <= by || dot(lq, lq) > 1.0) { h = p; break; } h = p; t += dt; }
  float a = t - dt, b = t; for (int i = 0; i < 6; i++) { float m = (a + b) * 0.5; vec3 p = o + V * m; vec2 lq = (p.xz - vC.xz) / R; float by = pl(p) - D * max(0.0, prof(lq)); if (p.y <= by) b = m; else a = m; }
  h = o + V * b; vec2 lq = (h.xz - vC.xz) / R; float rr2 = min(1.0, dot(lq, lq));
  float g = 2.6 * D * pow(max(rr2, 1e-4), 0.3) / R;
  vec2 bump = vec2(n2(h.xz * 1.7) - n2(h.xz * 1.7 + 3.1), n2(h.xz * 1.7 + 7.3) - n2(h.xz * 1.7 + 1.9)) * 0.9;
  vec3 n = normalize(vec3(-g * lq.x - vG.x + bump.x, 1.0, -g * lq.y - vG.y + bump.y));
  vec3 dirt = texture2D(tDirt, h.xz / 3.0).rgb; float k = vCr.z;
  vec3 soil = k < 0.5 ? vec3(0.34, 0.27, 0.2) : k < 1.5 ? vec3(0.7, 0.57, 0.4) : k < 2.5 ? vec3(0.27, 0.24, 0.22) : vec3(0.36, 0.35, 0.34);
  vec3 wall = k < 0.5 ? vec3(0.45, 0.36, 0.27) : k < 1.5 ? vec3(0.8, 0.68, 0.5) : k < 2.5 ? vec3(0.42, 0.38, 0.35) : vec3(0.47, 0.46, 0.44);
  float clods = smoothstep(0.55, 0.8, n2(h.xz * 2.3 + 11.0));
  vec3 col = mix(soil, wall, smoothstep(0.25, 0.85, rr2)) * (0.65 + 0.7 * dirt.r) * (1.0 - 0.25 * clods);
  if (k > 1.5 && k < 2.5) col = mix(col, vec3(0.92, 0.94, 0.97), smoothstep(0.75, 1.0, rr2) * 0.8); // snow crumbles over the upper walls
  float scorch = smoothstep(0.85, 0.05, rr2) * vCr.w * (k > 0.5 && k < 1.5 ? 0.55 : 1.0);
  col = mix(col, vec3(0.05, 0.045, 0.04), scorch * 0.8);
  float lit = max(dot(n, uSun), 0.0); float self = smoothstep(-0.2, 0.4, dot(normalize(vec3(lq.x, 0.0, lq.y) + 1e-4), -uSun * vec3(1.0, 0.0, 1.0)) + 0.3);
  float ao = mix(0.55, 1.0, smoothstep(0.0, 0.9, rr2));
  col *= (uAmb * 0.9 * ao + uSunC * lit * mix(0.3, 1.0, self));
  col = applyFog(col, h, 1.0);
  gl_FragColor = vec4(col, smoothstep(1.0, 0.94, r2));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const WIN_VS = `attribute vec4 aW; varying vec2 vUv; varying vec3 vLP; varying vec3 vCam; varying vec4 vW; varying vec3 vWPw;
void main(){ vUv = uv; vW = aW; mat4 M = modelMatrix * instanceMatrix; vLP = position * vec3(length(M[0].xyz), length(M[1].xyz), 1.0); vWPw = (M * vec4(position, 1.0)).xyz; vCam = (inverse(M) * vec4(cameraPosition, 1.0)).xyz * vec3(length(M[0].xyz), length(M[1].xyz), 1.0); gl_Position = projectionMatrix * viewMatrix * M * vec4(position, 1.0); }`;
const WIN_FS = `uniform float uTime; uniform vec3 uAmb; varying vec2 vUv; varying vec3 vLP; varying vec3 vCam; varying vec4 vW; varying vec3 vWPw;
${FOG_GLSL}
float h1(float n){ return fract(sin(n) * 43758.5453); }
void main(){
  vec3 o = vec3(vLP.xy, 0.0), d = normalize(vLP - vCam); if (d.z >= -0.01) d.z = -0.01;
  vec3 room = vec3(1.6, 1.4, 3.2); // half width, half height, depth (quad is 1.3 x 1.6 m, room is wider)
  float tx = ((d.x > 0.0 ? room.x : -room.x) - o.x) / d.x, ty = ((d.y > 0.0 ? room.y : -room.y) - o.y) / d.y, tz = -room.z / d.z;
  float t = min(min(tx, ty), tz); vec3 p = o + d * t; float sd = vW.x;
  vec3 wall = mix(vec3(0.55, 0.5, 0.42), vec3(0.45, 0.48, 0.5), h1(sd)) * (0.75 + 0.25 * h1(sd + 3.0));
  vec3 col = wall;
  if (t == ty) col = d.y < 0.0 ? mix(vec3(0.32, 0.22, 0.14), vec3(0.4, 0.38, 0.34), h1(sd + 5.0)) : vec3(0.6, 0.58, 0.55);
  else if (t == tx) col = wall * 0.75;
  else { col = wall * 0.9; if (abs(p.x - (h1(sd + 7.0) - 0.5) * 2.0) < 0.5 && p.y < 0.2 && p.y > -0.9) col = vec3(0.25, 0.18, 0.12); }
  float dark = vW.y; col *= mix(0.5, 0.22, dark);
  // someone moving inside
  if (vW.z > 0.5) { float zf = -room.z * 0.55; float tf = (zf - o.z) / d.z; vec3 f = o + d * tf; if (tf < t) {
    float px = sin(uTime * 0.23 + sd * 9.0) * 1.2, rel = f.x - px; float head = length(vec2(rel, f.y - 0.25)) - 0.13; float body = max(abs(rel) - 0.2, max(f.y - 0.1, -0.95 - f.y));
    if (min(head, body) < 0.0) col = mix(vec3(0.2, 0.16, 0.13), vec3(0.45, 0.32, 0.24), step(head, 0.0)) * 0.6; } }
  // jagged glass left in the frame
  vec2 e = min(vUv, 1.0 - vUv); float edge = min(e.x, e.y); float jag = 0.04 + 0.06 * h1(floor(vUv.x * 13.0) + floor(vUv.y * 11.0) * 7.0 + sd);
  if (edge < jag) col = mix(vec3(0.42, 0.5, 0.56), vec3(0.75, 0.8, 0.85), h1(floor(vUv.x * 40.0) + floor(vUv.y * 40.0) * 3.0)) * 0.7;
  if (edge < 0.025) col = vec3(0.12, 0.11, 0.1);
  col *= clamp(uAmb * 0.75, 0.0, 0.8); col = applyFog(col, vWPw, 1.0); /* the room takes the light of the day and the haze of the distance, like the wall around it */
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const HOLE_FS = `uniform vec3 uAmb; varying vec2 vUv; varying vec4 vW; varying vec3 vWPw;
${FOG_GLSL}
void main(){ vec2 q = vUv - 0.5; float r = length(q) * 2.0; float a = atan(q.y, q.x); float rim = 0.55 + 0.25 * sin(a * 7.0 + vW.x * 10.0) + 0.15 * sin(a * 13.0 + vW.x * 3.0);
  if (r > rim + 0.2) discard; vec3 col = r < 0.32 ? vec3(0.03) : r < rim ? vec3(0.42, 0.4, 0.36) * (0.8 + 0.3 * vW.x) : vec3(0.6, 0.57, 0.52);
  col *= clamp(uAmb * 1.1, 0.0, 1.0); col = applyFog(col, vWPw, 1.0);
  gl_FragColor = vec4(col, r > rim ? 0.5 : 1.0);
  #include <colorspace_fragment>
}`;
// blood: an irregular dark pool that spreads slowly from under a body, lit like a wet surface
const BL_VS = `attribute vec4 aB; uniform float uTime; varying vec2 vQ; varying vec4 vB; varying vec3 vWP; varying float vG;
void main(){ vB = aB; vQ = position.xz; float g = clamp((uTime - aB.x) / aB.w, 0.0, 1.0); vG = g; float s = aB.y * (0.25 + 0.75 * sqrt(g));
  vec4 wp = modelMatrix * instanceMatrix * vec4(position * vec3(s, 1.0, s), 1.0); vWP = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`;
const BL_FS = `uniform vec3 uSun, uSunC, uAmb; varying vec2 vQ; varying vec4 vB; varying vec3 vWP; varying float vG;
${FOG_GLSL}
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
void main(){
  vec2 q = vQ * 2.0; float a = atan(q.y, q.x), sd = vB.z * 31.0;
  float edge = 0.62 + 0.22 * n2(vec2(a * 1.6 + sd, sd)) + 0.14 * n2(vec2(a * 4.0 - sd, sd * 2.0)) + 0.1 * n2(q * 3.0 + sd);
  float r = length(q); if (r > edge) discard;
  float rim = smoothstep(edge - 0.12, edge, r);
  vec3 base = mix(vec3(0.055, 0.003, 0.003), vec3(0.1, 0.008, 0.005), rim * rim) * (0.85 + 0.3 * n2(q * 6.0 + sd));
  vec3 L = normalize(uSun), V = normalize(cameraPosition - vWP), H = normalize(L + V);
  float spec = pow(max(H.y, 0.0), 90.0) * 1.6 * (1.0 - rim * 0.6);
  vec3 col = base * (uAmb + uSunC * max(L.y, 0.0)) + uSunC * spec * 0.25;
  gl_FragColor = vec4(applyFog(col, vWP, 0.0), 0.92 * (1.0 - rim * 0.35));
}`;
// ---------- penetration holes: a blast funnel, a shaft punched deep into the rock and the ruins that cave in after every hit.
// Everything below the surface is ray-marched on a quad lying on the ground, so the hole has real depth, sunlight that
// reaches only part of the walls, rubble wedged across the shaft and slabs sliding in from the rim while the dust settles.
const BOMAX = 24, BNG = 16, BNV = (BNG + 1) * (BNG + 1); let BORE = null, NOW = 0, BI = 0; export const BORES = [];
const BO_VS = `attribute vec3 aC; attribute vec4 aBo; attribute vec4 aBp; attribute vec4 aBq; attribute vec3 aBc; attribute vec2 aG; attribute vec3 aQ; varying vec3 vWP; varying vec3 vC; varying vec4 vBo; varying vec4 vBp; varying vec4 vBq; varying vec3 vBc; varying vec2 vG; varying vec3 vQ;
void main(){ vBc = aBc; vBo = aBo; vBp = aBp; vBq = aBq; vG = aG; vQ = aQ; vC = aC; vWP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`; // the grid lies right on the terrain mesh
const BO_FS = `uniform vec3 uSun, uSunC, uAmb; uniform float uTime; uniform sampler2D tDirt;
varying vec3 vWP; varying vec3 vC; varying vec4 vBo; varying vec4 vBp; varying vec4 vBq; varying vec3 vBc; varying vec2 vG; varying vec3 vQ;
${FOG_GLSL}
float SF(vec2 d){ return dot(vG, d) + vQ.x * d.x * d.x + vQ.y * d.x * d.y + vQ.z * d.y * d.y; }
vec3 toL(vec3 p){ vec2 d = p.xz - vC.xz; return vec3(d.x, p.y - vC.y - SF(d), d.y); }
float hh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float h1(float n){ return fract(sin(n * 12.9898 + 4.1414) * 43758.5453); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hh(i), hh(i + vec2(1, 0)), f.x), mix(hh(i + vec2(0, 1)), hh(i + vec2(1, 1)), f.x), f.y); }
mat3 rX(float a){ float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
mat3 rY(float a){ float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
mat3 rZ(float a){ float c = cos(a), s = sin(a); return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0); }
#define NB 16
float R, D, RS, Y0, YB, SEED;
vec3 bc[NB]; vec3 bh[NB]; mat3 bm[NB]; float bl[NB]; vec4 bk[NB];
float fun(float r){ float u = clamp(r / R, 0.0, 1.0); return -D * pow(1.0 - u, 1.7); }
float sdBox(vec3 p, vec3 b){ vec3 q = abs(p) - b; return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0); }
float shaftR(vec3 q){ float a = atan(q.z, q.x), z = Y0 - q.y;
  float n = n2(vec2(a * 1.9 + SEED, q.y * 0.3)) * 0.62 + n2(vec2(a * 5.1 - SEED, q.y * 0.9)) * 0.3;
  return RS * (0.7 + 0.55 * n) * (1.0 + 0.9 * exp(-max(z, 0.0) / (RS * 1.3))); }
vec2 map(vec3 q){
  float r = length(q.xz);
  float s = max((q.y - fun(r)) * 0.6, -max(r - shaftR(q), YB - q.y) * 0.8);
  vec2 res = vec2(s, 0.0);
  for (int i = 0; i < NB; i++) { vec3 l = q - bc[i]; float bs = length(l) - bl[i];
    if (bs > 0.25) { if (bs < res.x) res = vec2(bs, float(i + 1)); continue; }
    vec3 lp = bm[i] * l; float d = max(sdBox(lp, bh[i]), dot(lp, bk[i].xyz) - bk[i].w) - 0.05; if (d < res.x) res = vec2(d, float(i + 1)); } // a box with one corner broken off
  return res;
}
vec3 nrm(vec3 q){ const vec2 e = vec2(0.025, -0.025); return normalize(e.xyy * map(q + e.xyy).x + e.yyx * map(q + e.yyx).x + e.yxy * map(q + e.yxy).x + e.xxx * map(q + e.xxx).x); }
void main(){
  R = vBo.x; D = vBo.y; RS = vBo.z; Y0 = -D; YB = Y0 - vBo.w; SEED = floor(vBp.x + 0.5); // whole number: the interpolated value wobbles a little from pixel to pixel and the hashes would scatter the rubble
  float Rq = R * vBq.y, te = uTime - vBp.z, kind = vBp.y;
  vec3 ro = vWP - vC; ro.y = 0.0; float r0 = length(ro.xz); if (r0 > Rq) discard;
  vec3 V = normalize(vWP - cameraPosition);
  vec3 sunC = uSunC, amb = uAmb;
  if (r0 > R * 0.97) { // the ground around the hole: radial cracks and broken arcs where it started to sag
    float u = (r0 - R) / (Rq - R), a = atan(ro.z, ro.x), N = 9.0 + floor(h1(SEED) * 5.0);
    float sec = floor((a + 3.14159) / 6.28318 * N), cen = (sec + 0.5 + (h1(SEED + sec) - 0.5) * 0.55) / N * 6.28318 - 3.14159;
    float wig = (n2(vec2(r0 * 0.9, sec * 3.7 + SEED)) - 0.5) * 1.4 + (n2(vec2(r0 * 4.0, sec + SEED)) - 0.5) * 0.25;
    float da = abs((a - cen) * r0 - wig), len = mix(0.3, 1.0, h1(SEED * 3.1 + sec)), sz = clamp(R / 8.0, 0.6, 2.5);
    float w = mix(0.13, 0.02, clamp(u / len, 0.0, 1.0)) * sz;
    float line = (1.0 - smoothstep(w * 0.35, w, da)) * (1.0 - smoothstep(len * 0.85, len, u));
    float rc = R * (1.07 + 0.12 * h1(SEED + 9.0)) + (n2(vec2(a * 3.0, SEED)) - 0.5) * 0.9 * sz;
    float ring = (1.0 - smoothstep(0.03, 0.09 * sz, abs(r0 - rc))) * step(0.5, n2(vec2(a * 2.3 + SEED, 1.7)));
    float m = max(line, ring * 0.85) * (1.0 - smoothstep(0.88, 1.0, u)); if (m < 0.01) discard;
    vec3 col = vBc * 0.12 * (amb + sunC * 0.15);
    gl_FragColor = vec4(applyFog(col, vWP, 1.0), m * 0.9);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    return;
  }
  // the ruins: slabs off the rim lying on the funnel, blocks wedged across the shaft, a heap at the bottom.
  // After each hit they cave in again: slabs slide down from the rim, blocks drop down the shaft one after the other.
  float sc = clamp(RS / 1.8, 0.5, 3.5);
  for (int i = 0; i < NB; i++) {
    float fi = float(i), s1 = h1(SEED + fi * 7.13), s2 = h1(SEED * 1.37 + fi * 3.31), s3 = h1(SEED * 0.71 + fi * 5.77), s4 = h1(SEED * 2.13 + fi * 1.93), s5 = h1(SEED * 0.29 + fi * 9.41), s6 = h1(SEED * 3.7 + fi * 2.61);
    float ang = s4 * 6.28318; vec3 hb, c; mat3 M;
    if (i < 5) {
      hb = vec3(mix(0.55, 1.35, s1), mix(0.12, 0.3, s2), mix(0.4, 0.95, s3)) * sc;
      float rr = mix(RS * 1.6, R * 0.78, s5), sl = atan(1.7 * D / R * pow(max(1.0 - rr / R, 0.0), 0.7));
      float k = clamp((te - 0.3 - s1 * 1.6) / 1.5, 0.0, 1.0); k = k * k * (3.0 - 2.0 * k);
      float rk = mix(R * 0.97, rr, k);
      c = vec3(cos(ang) * rk, mix(0.1, fun(rr) + hb.y * 0.7, k), sin(ang) * rk);
      M = rY(-ang) * rZ(sl + (s2 - 0.5) * 0.5 + (1.0 - k) * 1.2) * rY((s6 - 0.5) * 1.4) * rX((s3 - 0.5) * 0.4);
    } else if (i < 10) { // chunks that broke off the walls and caught against them on the way down; one slab jammed across, deeper
      bool jam = i == 9;
      hb = jam ? vec3(RS * mix(0.95, 1.15, s1), mix(0.18, 0.35, s2) * sc, RS * mix(0.35, 0.5, s3)) : vec3(RS * mix(0.35, 0.6, s1), mix(0.2, 0.45, s2) * sc, RS * mix(0.25, 0.45, s3));
      float z = jam ? RS * mix(5.5, 8.0, s5) : RS * (0.8 + (fi - 5.0) * 1.5 + s5 * 1.2), restY = max(Y0 - z, YB + hb.y + 0.6);
      float tf = max(0.0, te - (1.0 + (fi - 5.0) * 0.6 + s2 * 0.8)), yf = Y0 + 0.8 - 4.9 * tf * tf;
      float y = max(restY, yf), fall = clamp((y - restY) / max(1.0, Y0 + 0.8 - restY), 0.0, 1.0), off = jam ? 0.15 : 0.62;
      c = vec3(cos(ang) * RS * off, y, sin(ang) * RS * off);
      M = rY(-ang + (jam ? 1.5708 : 0.0)) * rZ((jam ? (s6 > 0.5 ? 1.0 : -1.0) * mix(0.25, 0.5, s3) : -mix(0.5, 1.1, s3)) + fall * 2.5) * rX((s1 - 0.5) * 0.7 + fall * 1.7);
    } else if (i >= 12) { // smaller chunks scattered on the funnel
      hb = vec3(mix(0.22, 0.5, s1), mix(0.15, 0.35, s2), mix(0.2, 0.45, s3)) * sc;
      float rr = mix(RS * 1.3, R * 0.85, s5), k = clamp((te - 0.2 - s2 * 1.2) / 1.0, 0.0, 1.0); k = k * k * (3.0 - 2.0 * k); float rk = mix(R * 0.95, rr, k);
      c = vec3(cos(ang) * rk, mix(0.1, fun(rr) + hb.y * 0.5, k), sin(ang) * rk);
      M = rY(s6 * 6.28318) * rZ((s1 - 0.5) * 1.4 + (1.0 - k) * 2.0) * rX((s3 - 0.5) * 1.4);
    } else {
      hb = vec3(mix(0.5, 1.0, s1), mix(0.4, 0.75, s2), mix(0.5, 1.0, s3)) * min(sc * 1.1, RS * 0.6);
      c = vec3(cos(ang) * RS * 0.35 * s5, YB + hb.y * 0.7, sin(ang) * RS * 0.35 * s5);
      M = rY(s6 * 6.28318) * rZ((s1 - 0.5) * 1.2) * rX((s2 - 0.5) * 1.2);
    }
    bc[i] = c; bh[i] = hb; bm[i] = transpose(M); bl[i] = length(hb) + 0.06;
    vec3 cn = normalize(vec3(s2 - 0.5, s5 - 0.5, s3 - 0.5) + 1e-3); bk[i] = vec4(cn, dot(abs(cn), hb) * mix(0.35, 0.7, s6));
  }
  float t = 0.0, tMax = min(400.0, (D + vBo.w + 4.0) / max(0.04, -V.y) + 2.0); vec2 h = vec2(1.0, 0.0); vec3 q = ro, pw = vWP;
  for (int i = 0; i < 90; i++) { pw = vWP + V * t; q = toL(pw); h = map(q); if (h.x < 0.004 * (1.0 + t * 0.06) || t > tMax) break; t += h.x * 0.85; } // marched in the ground's own frame
  vec3 n = nrm(q); float z = max(0.0, Y0 - q.y), mat = h.y;
  { float e = 0.6; vec2 g2 = vec2(n2(q.xz * 1.1 + q.y * 0.7 + SEED) - n2(q.xz * 1.1 + q.y * 0.7 + SEED + 5.3), n2(q.zx * 1.1 - q.y * 0.7 + 2.1) - n2(q.zx * 1.1 - q.y * 0.7 + 7.7)); n = normalize(n + vec3(g2.x, 0.0, g2.y) * (mat < 0.5 ? e : 0.25)); } // broken, lumpy surfaces
  // the ground colour of the map where the bomb went in (linear), the rock under it a darker, greyer version of it
  vec3 soil = vBc * 0.82, rock = mix(vec3(dot(vBc, vec3(0.3, 0.5, 0.2))), vBc, kind > 1.5 && kind < 2.5 ? 0.15 : 0.55) * (kind > 1.5 && kind < 2.5 ? 0.35 : 0.72);
  float a = atan(q.z, q.x), wall = smoothstep(0.3, 1.2, z + 0.6 - length(q.xz) / R * 2.0), dirt = mix(texture2D(tDirt, q.xz * 0.35).r, texture2D(tDirt, vec2(a * RS * 0.6, q.y * 0.45)).r, wall);
  vec3 col;
  if (mat < 0.5) {
    float rn = length(q.xz) / R;
    col = mix(mix(vBc, soil * 0.85, smoothstep(0.95, 0.6, rn)), rock, smoothstep(0.4, 2.6, -q.y));
    col *= 1.0 - 0.38 * smoothstep(0.6, 0.82, n2(q.xz * 1.6 + SEED)) * (1.0 - wall);                 // clods of turned-up earth
    vec2 gq = mat2(0.8, 0.6, -0.6, 0.8) * q.xz; col *= 1.0 - 0.28 * smoothstep(0.62, 0.8, n2(gq * 4.3 + SEED * 1.3) * 0.6 + n2(q.xz * 9.1 - q.y) * 0.4) * (1.0 - wall);  // gravel
    col *= mix(0.62, 1.0, smoothstep(0.1, 0.9, rn));
    col *= 0.82 + 0.3 * n2(vec2(q.y * 1.4, SEED + a * 0.3));                                    // strata
    float fr = abs(n2(vec2(a * 4.0 + SEED, q.y * 0.55)) - 0.5); col *= mix(1.0, mix(0.35, 1.0, smoothstep(0.0, 0.06, fr)), wall); // fractures down the shaft
    col *= 0.66 + 0.6 * dirt;
    float burn = (1.0 - smoothstep(RS * 0.8, R * 0.8, length(q.xz))) * (1.0 - smoothstep(0.0, 7.0, z));
    col = mix(col, vec3(0.012, 0.011, 0.01), burn * 0.7);
  } else {
    float fi = mat - 1.0; vec3 lc = q; for (int i = 0; i < NB; i++) if (float(i + 1) == mat) lc = bm[i] * (q - bc[i]);
    bool conc = vBq.z > 0.5 || (vBp.w > 0.5 && mod(fi, 2.0) < 0.5);
    col = conc ? vec3(0.31, 0.3, 0.28) : mix(rock, soil, 0.3) * 1.1;
    col *= (0.72 + 0.45 * texture2D(tDirt, lc.xz * 0.8 + lc.y * 0.5).r) * (0.85 + 0.25 * h1(SEED + fi * 1.7));
    if (conc) { vec3 hb = vec3(1.0); for (int i = 0; i < NB; i++) if (float(i + 1) == mat) hb = bh[i];
      float edge = max(abs(lc.x) / hb.x, abs(lc.z) / hb.z), bar = step(0.75, fract(lc.z * 2.6 + 0.2)) * step(0.93, edge); col = mix(col, vec3(0.05, 0.025, 0.015), bar); } // rebar ends at the broken edges
    col = mix(col, vec3(0.02, 0.018, 0.015), 0.25 * smoothstep(0.5, 6.0, z));
  }
  vec2 gS = vG + vec2(2.0 * vQ.x * q.x + vQ.y * q.z, vQ.y * q.x + 2.0 * vQ.z * q.z); vec3 ls = normalize(vec3(uSun.x, uSun.y - dot(gS, uSun.xz), uSun.z));
  float ndl = max(dot(n, ls), 0.0), sh = 0.0;
  if (ndl > 0.0 && uSun.y > 0.0) { sh = 1.0; float st = 0.25; for (int i = 0; i < 18; i++) { vec3 sp = q + n * 0.12 + ls * st; if (sp.y > 0.4) break; float d = map(sp).x; sh = min(sh, 9.0 * d / st); if (sh < 0.02) break; st += clamp(d, 0.12, 3.0); } sh = clamp(sh, 0.0, 1.0); }
  float sky = mix(1.0, max(RS * RS / (RS * RS + z * z * 0.7), 0.01), smoothstep(-0.5, 1.5, z)); // how much sky is left looking up from down there
  float ao = clamp(0.4 + 0.6 * map(q + n * 0.45).x / 0.45, 0.2, 1.0);
  vec3 lit = col * (amb * sky * ao * (0.75 + 0.25 * n.y) + sunC * ndl * sh + sunC * 0.06 * sqrt(sky) * smoothstep(0.5, 3.0, z));
  float heat = vBq.x * exp(-te / 35.0); // what is still burning down there
  if (heat > 0.01) lit += vec3(1.0, 0.38, 0.1) * heat * 0.35 * smoothstep(2.0, 14.0, z) * (1.0 - sky) * col * 4.0; // firelight from below on the walls
  if (heat > 0.01) lit += vec3(1.0, 0.33, 0.07) * heat * 3.0 * exp(-(q.y - YB) / max(2.0, RS * 1.4)) * (0.65 + 0.35 * n2(vec2(uTime * 2.7, q.x * 0.5 + q.z * 0.5)));
  float dust = clamp(1.0 - te / 14.0, 0.0, 1.0) * smoothstep(0.0, 6.0, z + t * 0.1);
  lit = mix(lit, amb * soil * 1.3 * (0.08 + 0.6 * sky), dust * 0.5);
  vec3 wp = pw;
  gl_FragColor = vec4(applyFog(lit, wp, 1.0), 1.0 - smoothstep(R * 0.9, R * 0.97, r0));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
// a hole where a penetrating bomb went in; o: { R, D, rs, d, heat, conc, sink }. A second bomb in the same hole widens and deepens it.
export function bore(x, z, o) {
  if (!BORE) return null; let b = BORES.find((b) => Math.hypot(b.x - x, b.z - z) < Math.max(10, b.rs * 2.5));
  if (b) {
    if (o.sink) { b.R = Math.max(b.R * 2.3, 16); b.D = b.R * 0.5; b.rs = Math.max(b.rs * 2.6, b.R * 0.34); b.mode = 1; b.heat = 1; }
    else { b.R = Math.min(b.R0 * 2.1, b.R * 1.14); b.D = Math.min(b.R * 0.55, b.D * 1.12 + 0.3); b.rs = Math.min(b.rs0 * 2.3, b.rs * 1.18); b.heat = Math.max(b.heat * 0.5, o.heat || 0); }
    b.d = Math.max(b.d, o.d || 0); b.tC = NOW; b.conc = b.conc || !!o.conc;
  } else {
    if (o.sink) return null;
    const H0 = W.H0 || W.H, hs = Math.max(1.5, o.R * 0.5), gx = (H0(x + hs, z) - H0(x - hs, z)) / (2 * hs), gz = (H0(x, z + hs) - H0(x, z - hs)) / (2 * hs);
    b = { x, z, y: H0(x, z) + 0.04, gx, gz, R: o.R, R0: o.R, D: o.D, rs: o.rs, rs0: o.rs, d: o.d, heat: o.heat || 0, conc: !!o.conc, mode: 0, seed: 1 + Math.floor(rnd() * 97), k: soilKind(x, z), col: groundLin(x, z), tC: NOW, i: BI++ % BOMAX };
    const old = BORES.findIndex((v) => v.i === b.i); if (old >= 0) BORES.splice(old, 1); BORES.push(b);
  }
  if (!b.c) b.c = crater(x, z, b.R, b.D, 1, true);
  else { const c = b.c; c.R = b.R; c.D = b.D; for (const k of keysOf(c)) { let a = GRID.get(k); if (!a) GRID.set(k, (a = [])); if (!a.includes(c)) a.push(c); } writeCrater(c); }
  writeBore(b); return b;
}
export function refreshBore(b) { writeBore(b); }
function groundLin(x, z) { // the map's own ground colour at this spot, linear, so the hole's soil matches the terrain around it
  const M = W.map; let c = null; try { c = M && M.groundCol ? M.groundCol(x, z) : null; } catch (e) { c = null; }
  if (!c) { const p = PAL[soilKind(x, z)][1]; c = p.map((v) => v * 255); }
  return [0, 1, 2].map((i) => Math.pow(c[i] / 255, 2.2)); }
function writeBore(b) {
  const Rq = 1.6, H0 = W.H0 || W.H, sp = Math.max(2, b.R * Rq * 0.6), h = (dx, dz) => H0(b.x + dx, b.z + dz), h0 = h(0, 0); // smooth frame for the hole: slope and curvature of the ground
  b.y = h0; b.gx = (h(sp, 0) - h(-sp, 0)) / (2 * sp); b.gz = (h(0, sp) - h(0, -sp)) / (2 * sp);
  const qa = (h(sp, 0) + h(-sp, 0) - 2 * h0) / (2 * sp * sp), qc = (h(0, sp) + h(0, -sp) - 2 * h0) / (2 * sp * sp), qb = (h(sp, sp) - h(sp, -sp) - h(-sp, sp) + h(-sp, -sp)) / (4 * sp * sp);
  const A = BORE.userData.A, o = b.i * BNV, L = b.R * Rq, per = [['aC', [b.x, h0 + 0.06, b.z]], ['aBo', [b.R, b.D, b.rs, Math.min(160, b.d)]], ['aBp', [b.seed, b.k, b.tC, b.mode]], ['aBq', [b.heat, Rq, b.conc ? 1 : 0, 0]], ['aBc', b.col], ['aG', [b.gx, b.gz]], ['aQ', [qa, qb, qc]]];
  for (let j = 0; j <= BNG; j++) for (let i = 0; i <= BNG; i++) { const v = o + j * (BNG + 1) + i, x = b.x + (i / BNG * 2 - 1) * L, z = b.z + (j / BNG * 2 - 1) * L; A.position.array.set([x, H0(x, z) + 0.06, z], v * 3); for (const [k, val] of per) A[k].array.set(val, v * A[k].itemSize); }
  for (const k in A) { A[k].addUpdateRange(o * A[k].itemSize, BNV * A[k].itemSize); A[k].needsUpdate = true; } BORE.userData.n = Math.max(BORE.userData.n, b.i + 1);
}
export function bloodPool(x, y, z, R, grow = 10, delay = 0.4) {
  if (!BLOOD) return; const i = bN++ % BMAX, a = BLOOD.userData.a, t = BLOOD.material.uniforms.uTime.value;
  _q.setFromAxisAngle(_s.set(0, 1, 0), rr(0, 6.28)); _m.compose(_p.set(x, y + 0.025 + (i % 7) * 0.002, z), _q, _s.set(1, 1, rr(0.75, 1.15))); BLOOD.setMatrixAt(i, _m);
  a.array.set([t + delay, R, rnd(), grow], i * 4); a.needsUpdate = true; BLOOD.count = Math.min(BMAX, bN); BLOOD.instanceMatrix.needsUpdate = true;
}
export function init(group) {
  MARKS.group = group; MARKS.craters = []; GRID.clear(); hN = wN = 0;
  const cg = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  const aCr = new THREE.InstancedBufferAttribute(new Float32Array(CMAX * 4), 4); cg.setAttribute('aCr', aCr); const aG = new THREE.InstancedBufferAttribute(new Float32Array(CMAX * 2), 2); cg.setAttribute('aG', aG);
  CR = new THREE.InstancedMesh(cg, new THREE.ShaderMaterial({ uniforms: Object.assign({ uSun: { value: new V3() }, uSunC: { value: new THREE.Color() }, uAmb: { value: new THREE.Color() }, tDirt: { value: tex('rubble') } }, fogUniforms()), vertexShader: CR_VS, fragmentShader: CR_FS, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6 }), CMAX);
  CR.count = 0; CR.frustumCulled = false; CR.renderOrder = 2; CR.userData.a = aCr; CR.userData.g = aG; group.add(CR);
  { const sg = new THREE.BufferGeometry(), V = CMAX * VPS; sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(V * 3), 3)); sg.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(V * 3), 3)); sg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(V * 4), 4)); sg.setAttribute('aEj', new THREE.BufferAttribute(new Float32Array(V * 3), 3));
    const idx = new Uint32Array(CMAX * (NR - 1) * NS * 6); let k = 0; for (let c = 0; c < CMAX; c++) for (let j = 0; j < NR - 1; j++) for (let i = 0; i < NS; i++) { const o = c * VPS, a = o + j * NS + i, b = o + j * NS + (i + 1) % NS, cc = o + (j + 1) * NS + i, d = o + (j + 1) * NS + (i + 1) % NS; idx[k++] = a; idx[k++] = b; idx[k++] = cc; idx[k++] = b; idx[k++] = d; idx[k++] = cc; }
    sg.setIndex(new THREE.BufferAttribute(idx, 1)); sg.boundingSphere = new THREE.Sphere(new V3(), 1e7);
    const sm = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }); SKU = { value: 0 };
    sm.onBeforeCompile = (sh) => { sh.uniforms.uEjT = SKU; sh.uniforms.uEjD = DUSTY; // beyond the lip the shape is not smooth: earth lies thick near the hole and breaks up into clods and specks farther out, longer along the rays; dust settles over everything in the seconds after
      sh.vertexShader = 'attribute vec3 aEj; varying vec3 vEj; varying vec3 vEjW;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vEj = aEj; vEjW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = 'uniform float uEjT, uEjD; varying vec3 vEj; varying vec3 vEjW; float eH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); } float eN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(eH(i), eH(i + vec2(1.0, 0.0)), f.x), mix(eH(i + vec2(0.0, 1.0)), eH(i + vec2(1.0, 1.0)), f.x), f.y); }\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        { float rk = vEj.x, ray = vEj.y, age = uEjT - vEj.z, k = smoothstep(1.15, 1.7, rk);
          if (k > 0.0) { vec2 w = vEjW.xz; float n1 = eN(w * 1.7 + 7.3), n2 = eN(w * 5.9 + 1.1), n3 = eN(w * 19.0), n4 = eN(w * 0.45 + 3.0), clod = n1 * 0.38 + n2 * 0.34 + n3 * 0.28;
            float reach = 0.7 + 1.7 * ray, dens = exp(-(rk - 1.2) / reach), th = mix(0.78, 0.12, dens);
            float ae = smoothstep(th, th + 0.05, clod) * (1.0 - smoothstep(4.0, 7.2, rk / (0.5 + 0.5 * ray))) * smoothstep(0.1, 1.2, age);
            float ad = 0.68 * uEjD * exp(-(rk - 1.0) / 3.3) * (0.4 + 0.6 * smoothstep(0.25, 0.7, n1 * 0.5 + n4 * 0.5)) * (1.0 - smoothstep(6.8, 9.3, rk)) * smoothstep(0.8, 8.0, age);
            vec3 dust = mix(diffuseColor.rgb * 1.3, vec3(0.37, 0.33, 0.27), 0.6) * (0.9 + 0.2 * n2), ej = diffuseColor.rgb * (0.62 + 0.6 * n3) * (0.85 + 0.3 * n2);
            diffuseColor.rgb = mix(diffuseColor.rgb, mix(dust, ej, ae), k); diffuseColor.a = mix(diffuseColor.a, max(ae * 0.97, ad), k); } }`); };
    SKIRT = new THREE.Mesh(sg, sm); SKIRT.receiveShadow = true; SKIRT.frustumCulled = false; SKIRT.renderOrder = 1.5; group.add(SKIRT); }
  { const cgeo = new THREE.IcosahedronGeometry(1, 0); { const P = cgeo.attributes.position, seen = new Map(); for (let i = 0; i < P.count; i++) { const k = P.getX(i).toFixed(3) + ',' + P.getY(i).toFixed(3) + ',' + P.getZ(i).toFixed(3); let f = seen.get(k); if (!f) seen.set(k, (f = 0.72 + 0.5 * hsh(seen.size, 17))); P.setXYZ(i, P.getX(i) * f, P.getY(i) * f, P.getZ(i) * f); } cgeo.computeVertexNormals(); } /* a lump, not a solid of geometry: every corner pushed in or out a little */ CLODS = new THREE.InstancedMesh(cgeo, new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true }), CMAX * CPC); CLODS.count = 0; CLODS.castShadow = Q.hi; CLODS.receiveShadow = true; CLODS.frustumCulled = false;
    CLODS.setColorAt(0, _col.set(0x5a4a3a)); CLODS.userData.top = 0; group.add(CLODS); }
  ROCKS = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true, map: tex('rubble') }), CMAX * RPC); ROCKS.count = CMAX * RPC; ROCKS.castShadow = true; ROCKS.receiveShadow = true; ROCKS.frustumCulled = false;
  for (let i = 0; i < CMAX * RPC; i++) { ROCKS.setMatrixAt(i, ZM); ROCKS.setColorAt(i, _col.set(0x6a5a48)); } group.add(ROCKS);
  const hg = new THREE.PlaneGeometry(1, 1); const aH = new THREE.InstancedBufferAttribute(new Float32Array(HMAX * 4), 4); hg.setAttribute('aW', aH);
  HOLES = new THREE.InstancedMesh(hg, new THREE.ShaderMaterial({ uniforms: Object.assign({ uAmb: { value: new THREE.Color(1, 1, 1) } }, fogUniforms()), vertexShader: `attribute vec4 aW; varying vec2 vUv; varying vec4 vW; varying vec3 vWPw; void main(){ vUv = uv; vW = aW; vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0); vWPw = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`, fragmentShader: HOLE_FS, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }), HMAX);
  HOLES.count = 0; HOLES.frustumCulled = false; HOLES.userData.a = aH; group.add(HOLES);
  const wg = new THREE.PlaneGeometry(1.3, 1.6); const aW = new THREE.InstancedBufferAttribute(new Float32Array(WMAX * 4), 4); wg.setAttribute('aW', aW);
  WIN = new THREE.InstancedMesh(wg, new THREE.ShaderMaterial({ uniforms: Object.assign({ uTime: { value: 0 }, uAmb: { value: new THREE.Color(1, 1, 1) } }, fogUniforms()), vertexShader: WIN_VS, fragmentShader: WIN_FS, polygonOffset: true, polygonOffsetFactor: -3 }), WMAX);
  WIN.count = 0; WIN.frustumCulled = false; WIN.userData.a = aW; group.add(WIN);
  const bg = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2); const aB = new THREE.InstancedBufferAttribute(new Float32Array(BMAX * 4), 4); bg.setAttribute('aB', aB); bN = 0;
  BLOOD = new THREE.InstancedMesh(bg, new THREE.ShaderMaterial({ uniforms: Object.assign({ uTime: { value: 0 }, uSun: { value: new V3() }, uSunC: { value: new THREE.Color() }, uAmb: { value: new THREE.Color() } }, fogUniforms()), vertexShader: BL_VS, fragmentShader: BL_FS, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }), BMAX);
  BLOOD.count = 0; BLOOD.frustumCulled = false; BLOOD.renderOrder = 3; BLOOD.userData.a = aB; group.add(BLOOD); MARKS.blood = BLOOD;
  { const V = BOMAX * BNV, g = new THREE.BufferGeometry(), at = (n) => new THREE.BufferAttribute(new Float32Array(V * n), n);
    const A = { position: at(3), aC: at(3), aBo: at(4), aBp: at(4), aBq: at(4), aBc: at(3), aG: at(2), aQ: at(3) }; for (const k in A) g.setAttribute(k, A[k]);
    const idx = new Uint32Array(BOMAX * BNG * BNG * 6); let k = 0; for (let b = 0; b < BOMAX; b++) for (let j = 0; j < BNG; j++) for (let i = 0; i < BNG; i++) { const o = b * BNV, a = o + j * (BNG + 1) + i, c = a + BNG + 1; idx[k++] = a; idx[k++] = c; idx[k++] = a + 1; idx[k++] = a + 1; idx[k++] = c; idx[k++] = c + 1; }
    g.setIndex(new THREE.BufferAttribute(idx, 1)); g.boundingSphere = new THREE.Sphere(new V3(), 1e7); BORES.length = 0; BI = 0;
    BORE = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: Object.assign({ uSun: { value: new V3() }, uSunC: { value: new THREE.Color() }, uAmb: { value: new THREE.Color() }, uTime: { value: 0 }, tDirt: { value: tex('rubble') } }, fogUniforms()), vertexShader: BO_VS, fragmentShader: BO_FS, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -4 }));
    BORE.frustumCulled = false; BORE.renderOrder = 2; BORE.userData.A = A; BORE.userData.n = 0; group.add(BORE); }
}
// a crater sized on the warhead: R radius, D depth; scorch 0..1
export function crater(x, z, R, D, scorch = 1, raw = false) {
  if (!CR || R < 0.35) return null;
  if (!raw) for (const c of MARKS.craters) if (!c.noBowl && Math.hypot(c.x - x, c.z - z) < Math.max(c.R, R) * 0.5) { c.R = Math.max(c.R, R * 1.05); c.D = Math.min(c.D + D * 0.4, c.R * 0.6); writeCrater(c); return c; }
  const H0 = W.H0 || W.H, h = Math.max(1.5, R * 0.5), gx = (H0(x + h, z) - H0(x - h, z)) / (2 * h), gz = (H0(x, z + h) - H0(x, z - h)) / (2 * h), y = H0(x, z) + 0.04;
  const c = { x, z, y, R, D, D0: D, gx, gz, scorch, t0: raw === 'old' || scorch < 1 ? -100 : NOW, k: soilKind(x, z), seed: rnd() * 100, i: MARKS.craters.length % CMAX, noBowl: raw, cone: raw }; MARKS.craters.push(c); if (MARKS.craters.length > CMAX) { const old = MARKS.craters.shift(); for (const k of keysOf(old)) { const a = GRID.get(k); if (a) a.splice(a.indexOf(old), 1); } }
  for (const k of keysOf(c)) { let a = GRID.get(k); if (!a) GRID.set(k, (a = [])); a.push(c); }
  writeCrater(c); return c;
}
function keysOf(c) { const ks = []; for (let x = Math.floor((c.x - c.R) / 64); x <= Math.floor((c.x + c.R) / 64); x++) for (let z = Math.floor((c.z - c.R) / 64); z <= Math.floor((c.z + c.R) / 64); z++) ks.push(x * 4099 + z); return ks; }
export function writeCrater(c) {
  if (c.D <= 0.02) { CR.setMatrixAt(c.i, ZM); writeSkirt(c, true); }
  else {
    _q.setFromUnitVectors(_s.set(0, 1, 0), _p.set(-(c.gx || 0), 1, -(c.gz || 0)).normalize()); _m.compose(_p.set(c.x, c.y + 0.12, c.z), _q, _s.set(c.R, 1, c.R)); CR.setMatrixAt(c.i, c.noBowl ? ZM : _m); CR.userData.g.array.set([c.gx || 0, c.gz || 0], c.i * 2); CR.userData.g.needsUpdate = true;
    CR.userData.a.array.set([c.R, c.D, c.k || 0, c.scorch * Math.min(1, c.D / c.D0)], c.i * 4); CR.userData.a.needsUpdate = true;
    writeSkirt(c, false);
  }
  CR.count = Math.max(CR.count, c.i + 1); CR.instanceMatrix.needsUpdate = true;
}
// what the ground is made of where the shell lands: 0 earth, 1 sand, 2 snow, 3 rock
export function soilKind(x, z) {
  const M = W.map; if (!M) return 0; let c = null; try { c = M.groundCol ? M.groundCol(x, z) : null; } catch (e) { c = null; }
  if (!c) return M.theme === 'alpine' && W.H(x, z) > 1400 ? 2 : M.id === 'oasi' || M.id === 'notte' ? 1 : 0;
  const lum = (c[0] + c[1] + c[2]) / 3; if (lum > 200 && Math.abs(c[0] - c[2]) < 28) return 2; if (c[0] > 165 && c[0] - c[2] > 40) return 1; if (Math.abs(c[0] - c[2]) < 16 && lum < 150 && c[1] <= c[0] + 6) return 3; return 0;
}
const PAL = [ // crest, ejecta, rays, clods (sRGB)
  [[0.34, 0.27, 0.2], [0.42, 0.34, 0.26], [0.52, 0.44, 0.34], [0.26, 0.2, 0.15]],
  [[0.74, 0.6, 0.42], [0.84, 0.72, 0.54], [0.9, 0.8, 0.62], [0.62, 0.5, 0.35]],
  [[0.3, 0.27, 0.24], [0.78, 0.8, 0.82], [0.95, 0.96, 0.98], [0.36, 0.32, 0.28]],
  [[0.4, 0.39, 0.37], [0.5, 0.49, 0.47], [0.6, 0.59, 0.57], [0.3, 0.29, 0.28]]];
const _col = new THREE.Color(), _c2 = new THREE.Color(), _eu = new THREE.Euler();
const hsh = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
function writeSkirt(c, hide) {
  const g = SKIRT.geometry, P = g.attributes.position.array, N = g.attributes.normal.array, C = g.attributes.color.array, o = c.i * VPS;
  const E = g.attributes.aEj.array, wet = W.hasWater;
  if (hide) { P.fill(0, o * 3, (o + VPS) * 3); for (let r = 0; r < RPC; r++) ROCKS.setMatrixAt(c.i * RPC + r, ZM); if (CLODS) { for (let r = 0; r < CPC; r++) CLODS.setMatrixAt(c.i * CPC + r, ZM); CLODS.instanceMatrix.needsUpdate = true; } }
  else {
    const R = c.R, D = c.D, rimH = 0.2 * D + 0.04, ejH = 0.11 * D + 0.02, pal = PAL[c.k || 0], nRay = 5 + Math.floor(hsh(c.seed, 1) * 6), ph = hsh(c.seed, 2) * 6.28;
    for (let j = 0; j < NR; j++) for (let i = 0; i < NS; i++) {
      const v = o + j * NS + i, a = i / NS * 6.2832 + hsh(c.seed, i) * 0.05, rk = RK[j] * (1 + (j > 0 ? 0.07 * (hsh(c.seed + j, i) - 0.5) : 0)), ray = 0.45 + 1.1 * Math.pow(Math.abs(Math.sin(a * nRay * 0.5 + ph)), 3);
      const x = c.x + Math.cos(a) * rk * R, z = c.z + Math.sin(a) * rk * R, s2 = rk * rk, own = s2 < 1 ? D * (1 - Math.pow(s2, 1.3)) : 0;
      const th = rimH * Math.exp(-(((rk - 1.07) / 0.13) ** 2)) * (0.8 + 0.4 * hsh(c.seed, i * 3)) + (rk > 1.04 ? ejH * Math.max(0, Math.pow(1.1 / rk, 3) - 0.07) * ray : 0);
      const gh = W.H(x, z); P[v * 3] = x; P[v * 3 + 1] = gh + own + th + 0.15 + 0.004 * rk; /* a hand above the ground, so the earth lies over a road too */ P[v * 3 + 2] = z;
      E[v * 3] = wet && gh < 0.25 ? 99 : rk; E[v * 3 + 1] = Math.min(1.55, ray); E[v * 3 + 2] = c.t0 || 0; /* how far out, how strong the ray here, when the shell fell (under water nothing shows) */
      const e = (rk - 1) / 1.75, w = clamp(e * 1.6, 0, 1), n = hsh(c.seed + i, j);
      _col.setRGB(...pal[0]).lerp(_c2.setRGB(...pal[1]), w).lerp(_c2.setRGB(...pal[2]), clamp((ray - 0.9) * 0.6, 0, 0.7) * w).lerp(_c2.setRGB(...pal[3]), n < 0.18 ? 0.6 : 0);
      const sc = c.scorch * Math.exp(-(((rk - 1) / 0.35) ** 2)) * (c.k === 1 ? 0.45 : 0.75); _col.lerp(_c2.setRGB(0.07, 0.06, 0.05), sc).multiplyScalar(0.92 + 0.16 * n);
      _col.convertSRGBToLinear(); C[v * 4] = _col.r; C[v * 4 + 1] = _col.g; C[v * 4 + 2] = _col.b; C[v * 4 + 3] = j === 0 ? 0.85 : 1;
    }
    for (let j = 0; j < NR; j++) for (let i = 0; i < NS; i++) { // normals from the neighbours
      const v = o + j * NS + i, a = o + Math.min(NR - 1, j + 1) * NS + i, b = o + Math.max(0, j - 1) * NS + i, l = o + j * NS + (i + 1) % NS, r = o + j * NS + (i + NS - 1) % NS;
      const ux = P[a * 3] - P[b * 3], uy = P[a * 3 + 1] - P[b * 3 + 1], uz = P[a * 3 + 2] - P[b * 3 + 2], vx = P[l * 3] - P[r * 3], vy = P[l * 3 + 1] - P[r * 3 + 1], vz = P[l * 3 + 2] - P[r * 3 + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; } const L = Math.hypot(nx, ny, nz) || 1; N[v * 3] = nx / L; N[v * 3 + 1] = ny / L; N[v * 3 + 2] = nz / L; }
    const nr = Math.min(RPC, 3 + Math.round(R * 1.1)), pal3 = PAL[c.k || 0];
    for (let r = 0; r < RPC; r++) { const ii = c.i * RPC + r; if (r >= nr || c.k === 2 && r > nr / 2) { ROCKS.setMatrixAt(ii, ZM); continue; }
      const a = hsh(c.seed, r + 40) * 6.2832, rk = 1.0 + Math.pow(hsh(c.seed, r + 80), 1.6) * 1.4, x = c.x + Math.cos(a) * rk * R, z = c.z + Math.sin(a) * rk * R, sz = Math.min(2.2, R * (0.035 + 0.06 * hsh(c.seed, r + 9)));
      _q.setFromEuler(new THREE.Euler(hsh(r, c.seed) * 6, hsh(r + 1, c.seed) * 6, hsh(r + 2, c.seed) * 6)); _m.compose(_p.set(x, W.H(x, z) + sz * 0.35, z), _q, _s.set(sz * (0.8 + 0.5 * hsh(r, 3)), sz * 0.6, sz)); ROCKS.setMatrixAt(ii, _m);
      _col.setRGB(...pal3[c.k === 1 ? 3 : r % 2 ? 0 : 3]).multiplyScalar(0.85 + 0.3 * hsh(r, c.seed)); ROCKS.setColorAt(ii, _col); }
  }
  if (!hide && CLODS) { // the earth that came out: heaps of small clods round the lip and along the rays, single crumbs flung farther. Where it all lies is fixed by the crater's own number, so a crater redrawn keeps its heaps
    const R = c.R, pal = PAL[c.k || 0], n = Math.min(CPC, Math.round(CPC * clamp(0.3 + R * 0.28, 0.35, 1))), nRay = 5 + Math.floor(hsh(c.seed, 1) * 6), ph = hsh(c.seed, 2) * 6.28, heaps = Math.max(4, Math.round(n / 8)), big = clamp(0.1 + R * 0.04, 0.12, 0.34), rimH = 0.2 * c.D + 0.04, ejH = 0.11 * c.D + 0.02, up = (rk, ray) => rimH * Math.exp(-(((rk - 1.07) / 0.13) ** 2)) + ejH * Math.max(0, Math.pow(1.1 / rk, 3) - 0.07) * ray + 0.13; // the thrown earth already lies this deep here: what falls on it lies on top
    for (let r = 0; r < CPC; r++) { const ii = c.i * CPC + r; if (r >= n || c.k === 2 && r % 3) { CLODS.setMatrixAt(ii, ZM); continue; }
      const hp = r % heaps, inHeap = r < n * 0.72; let a, rk, sz, lift = 0;
      if (inHeap) { const ha = hsh(c.seed + 3, hp) * 6.2832, ray = 0.45 + 1.1 * Math.pow(Math.abs(Math.sin(ha * nRay * 0.5 + ph)), 3), hr = 1.08 + Math.pow(hsh(c.seed + 5, hp), 1.7) * (1.2 + 1.9 * ray), lvl = Math.floor(r / heaps), sp = (0.2 + 0.14 * hsh(hp, c.seed)) * Math.max(0.8, Math.min(2.4, R * 0.5)) / (1 + lvl * 0.35);
        const base = lvl === 0, ox = base ? 0 : (hsh(c.seed + r, 11) - 0.5) * 2 * sp, oz = base ? 0 : (hsh(c.seed + r, 13) - 0.5) * 2 * sp, hh = sp * (0.3 + 0.22 * hsh(hp, 21)); a = ha; rk = hr; sz = big * (0.35 + 0.65 * hsh(r, c.seed + 2)) / (1 + lvl * 0.18); lift = hh * 0.5 * Math.max(0, 1 - Math.hypot(ox, oz) / (sp * 1.5)) + (lvl - 1) * sz * 0.2;
        const x = c.x + Math.cos(a) * rk * R + ox, z = c.z + Math.sin(a) * rk * R + oz, gy = W.H(x, z); if (wet && gy < 0.25) { CLODS.setMatrixAt(ii, ZM); continue; }
        const u0 = up(Math.hypot(x - c.x, z - c.z) / R, ray);
        if (base) { _q.setFromEuler(_eu.set((hsh(r, 31) - 0.5) * 0.3, hsh(r, c.seed) * 6.28, (hsh(r, 33) - 0.5) * 0.3)); _m.compose(_p.set(x, gy + u0 - hh * 0.25, z), _q, _s.set(sp * (1.25 + 0.6 * hsh(r, 3)), hh, sp * (1.25 + 0.6 * hsh(r, 4)))); } // the heap itself: a low mound of loose earth, half sunk in the ground, with clods lying on and round it
        else { _q.setFromEuler(_eu.set(hsh(r, c.seed) * 6, hsh(r + 1, c.seed) * 6, hsh(r + 2, c.seed) * 6)); _m.compose(_p.set(x, gy + u0 + sz * 0.3 + lift, z), _q, _s.set(sz * (0.8 + 0.6 * hsh(r, 3)), sz * (0.5 + 0.3 * hsh(r, 5)), sz)); } }
      else { a = hsh(c.seed, r + 140) * 6.2832; const ray = 0.45 + 1.1 * Math.pow(Math.abs(Math.sin(a * nRay * 0.5 + ph)), 3); rk = 1.1 + Math.pow(hsh(c.seed, r + 180), 1.4) * (2.2 + 3.6 * ray); sz = big * (0.18 + 0.4 * hsh(r, c.seed + 7));
        const x = c.x + Math.cos(a) * rk * R, z = c.z + Math.sin(a) * rk * R, gy = W.H(x, z); if (wet && gy < 0.25) { CLODS.setMatrixAt(ii, ZM); continue; }
        _q.setFromEuler(_eu.set(hsh(r, c.seed) * 6, hsh(r + 1, c.seed) * 6, hsh(r + 2, c.seed) * 6)); _m.compose(_p.set(x, gy + up(rk, ray) + sz * 0.3, z), _q, _s.set(sz * (0.8 + 0.6 * hsh(r, 3)), sz * 0.55, sz)); }
      CLODS.setMatrixAt(ii, _m); _col.setRGB(...pal[r < heaps && inHeap ? 1 : r % 4 === 0 ? 3 : r % 4 === 1 ? 0 : 2]).multiplyScalar(0.82 + 0.4 * hsh(r, c.seed + 9)).convertSRGBToLinear(); CLODS.setColorAt(ii, _col); }
    CLODS.count = Math.max(CLODS.count, (c.i + 1) * CPC); CLODS.instanceMatrix.needsUpdate = true; if (CLODS.instanceColor) CLODS.instanceColor.needsUpdate = true; }
  for (const k of ["position", "normal", "color", "aEj"]) { const at = g.attributes[k], n = at.itemSize; at.addUpdateRange(o * n, VPS * n); at.needsUpdate = true; }
  ROCKS.instanceMatrix.needsUpdate = true; if (ROCKS.instanceColor) ROCKS.instanceColor.needsUpdate = true;
}
export function bulletHole(p, n, size = 0.25, B = null) {
  if (!HOLES) return; const i = hN++ % HMAX; HOLB[i] = B; HOLQ[i] = B ? p.clone().addScaledVector(n, -0.5) : null;
  _q.setFromUnitVectors(_s.set(0, 0, 1), n); _m.compose(_p.copy(p).addScaledVector(n, 0.03), _q, _s.set(size, size, size)); HOLES.setMatrixAt(i, _m);
  HOLES.userData.a.array.set([rnd(), 0, 0, 0], i * 4); HOLES.userData.a.needsUpdate = true; HOLES.count = Math.min(HMAX, hN); HOLES.instanceMatrix.needsUpdate = true;
}
// a window shattered by gunfire: room behind it, sometimes someone moving
export function brokenWindow(p, n, occupied, burnt = 0, w = 1.3, h = 1.6, B = null) {
  if (!WIN) return false; for (let k = Math.max(0, wN - WMAX); k < wN; k++) { const w = WINP[k % WMAX]; if (w && w.distanceToSquared(p) < 0.6) return false; }
  const i = wN++ % WMAX; WINP[i] = p.clone(); WINB[i] = B; WINQ[i] = B ? p.clone().addScaledVector(n, -0.5) : null;
  _q.setFromUnitVectors(_s.set(0, 0, 1), n); _m.compose(_p.copy(p).addScaledVector(n, 0.035), _q, _s.set(w / 1.3, h / 1.6, 1)); WIN.setMatrixAt(i, _m);
  WIN.userData.a.array.set([rnd() * 10, burnt, occupied ? 1 : 0, 0], i * 4); WIN.userData.a.needsUpdate = true; WIN.count = Math.min(WMAX, wN); WIN.instanceMatrix.needsUpdate = true; return true;
}
const WINP = [], WINB = [], WINQ = [], HOLB = [], HOLQ = []; let swW = 0, swH = 0;
export const HOOK = { standing: null }; // set by the game: is this building still standing at this point?
export function clearAround(x, z, r) { // building gone: its holes and windows go with it
  for (const [M, P] of [[WIN, null], [HOLES, null]]) { if (!M) continue; for (let i = 0; i < M.count; i++) { M.getMatrixAt(i, _m); _p.setFromMatrixPosition(_m); if (Math.abs(_p.x - x) < r && Math.abs(_p.z - z) < r) M.setMatrixAt(i, ZM); } M.instanceMatrix.needsUpdate = true; }
}
export function update(dt, time) {
  if (!CR) return; const u = CR.material.uniforms; syncFog(u); u.uSun.value.copy(sunDir); u.uSunC.value.copy(sun.color).multiplyScalar(sun.intensity * 0.32); u.uAmb.value.copy(hemi.color).multiplyScalar(hemi.intensity * 0.5);
  NOW = time; if (SKU) SKU.value = time; if (BORE && BORE.userData.n) { const b = BORE.material.uniforms; b.uTime.value = time; syncFog(b); b.uSun.value.copy(u.uSun.value); b.uSunC.value.copy(u.uSunC.value); b.uAmb.value.copy(u.uAmb.value); }
  WIN.material.uniforms.uTime.value = time; syncFog(WIN.material.uniforms); { const A = WIN.material.uniforms.uAmb.value.copy(hemi.color).multiplyScalar(hemi.intensity), k = sun.intensity * 0.12; A.r += sun.color.r * k; A.g += sun.color.g * k; A.b += sun.color.b * k; HOLES.material.uniforms.uAmb.value.copy(A); syncFog(HOLES.material.uniforms); }
  if (HOOK.standing) { // a window or a bullet hole lives only as long as the piece of wall it is in: a few are checked every frame
    let ch = false; for (let k = 0; k < 40 && WIN.count; k++) { const i = swW++ % WIN.count, B = WINB[i]; if (B && !HOOK.standing(B, WINQ[i].x, WINQ[i].y, WINQ[i].z)) { WIN.setMatrixAt(i, ZM); WINB[i] = null; WINP[i] = null; ch = true; } } if (ch) WIN.instanceMatrix.needsUpdate = true;
    ch = false; for (let k = 0; k < 120 && HOLES.count; k++) { const i = swH++ % HOLES.count, B = HOLB[i]; if (B && !HOOK.standing(B, HOLQ[i].x, HOLQ[i].y, HOLQ[i].z)) { HOLES.setMatrixAt(i, ZM); HOLB[i] = null; ch = true; } } if (ch) HOLES.instanceMatrix.needsUpdate = true; }
  if (BLOOD) { const b = BLOOD.material.uniforms; b.uTime.value = time; syncFog(b); b.uSun.value.copy(sunDir); b.uSunC.value.copy(sun.color).multiplyScalar(sun.intensity * 0.32); b.uAmb.value.copy(hemi.color).multiplyScalar(hemi.intensity * 0.5); }
}
