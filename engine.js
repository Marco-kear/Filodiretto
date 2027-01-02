// engine.js — rendering core: quality, atmosphere/fog, post-processing, procedural PBR textures, terrain, particles, wire
import * as THREE from 'three';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
export { THREE };
export const V3 = THREE.Vector3;

/* ---------------- random & noise ---------------- */
export function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export const RNG = { f: Math.random };
export const seed = (s) => { RNG.f = mulberry32(s); };
export const rnd = () => RNG.f();
export const rr = (a, b) => a + (b - a) * RNG.f();
export const ri = (a, b) => Math.floor(rr(a, b + 1));
export const pick = (arr) => arr[Math.floor(RNG.f() * arr.length)];
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export function h2(x, y) { let n = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; }
export function vn(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = h2(xi, yi), b = h2(xi + 1, yi), c = h2(xi, yi + 1), d = h2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, y, o = 4) { let s = 0, a = 0.5, n = 0; for (let i = 0; i < o; i++) { s += a * vn(x, y); n += a; x = x * 2.03 + 17.1; y = y * 2.03 + 3.7; a *= 0.5; } return s / n; }
function vnP(x, y, P) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const x0 = ((xi % P) + P) % P, x1 = (x0 + 1) % P, y0 = ((yi % P) + P) % P, y1 = (y0 + 1) % P;
  const a = h2(x0, y0), b = h2(x1, y0), c = h2(x0, y1), d = h2(x1, y1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbmP(x, y, P, o) { let s = 0, a = 0.5, n = 0; for (let i = 0; i < o; i++) { const m = 1 << i; s += a * vnP(x * m, y * m, P * m); n += a; a *= 0.5; } return s / n; }

/* ---------------- quality presets ---------------- */
export const canvas = document.getElementById('c');
export const isTouch = matchMedia('(pointer:coarse)').matches;
const PRESETS = {
  alta: { ao: 14, post: true, bloom: true, msaa: 4, shadow: 4096, pr: isTouch ? 1.6 : 2, smoke: 11000, add: 4000, debris: 560, cells: 32000, veg: 1, lod: 1400, taps: 24, dof: true, rays: true, label: 'Alta' },
  media: { ao: 8, post: true, bloom: true, msaa: 2, shadow: 2048, pr: isTouch ? 1.25 : 1.5, smoke: 7000, add: 2800, debris: 340, cells: 18000, veg: 0.72, lod: 900, taps: 12, dof: true, rays: false, label: 'Media' },
  // PC only: a desktop graphics card has the memory and the fill rate for a sharper picture, longer shadows, denser woods and far more of everything
  ultra: { ao: 32, post: true, bloom: true, msaa: 4, shadow: 8192, pr: Math.min(2, Math.max(1.5, devicePixelRatio || 1)), smoke: 18000, add: 6500, debris: 900, cells: 48000, veg: 1.6, lod: 2600, taps: 32, dof: true, rays: true, label: 'Ultra' },
  bassa: { ao: 0, post: false, bloom: false, msaa: 0, shadow: 1024, pr: 1, smoke: 3600, add: 1600, debris: 160, cells: 9000, veg: 0.45, lod: 450, taps: 0, dof: false, rays: false, label: 'Bassa' },
};
const savedQ = (() => { try { const q = localStorage.getItem('filoguidato-q'); return q === 'ultra' && isTouch ? null : q; } catch (e) { return null; } })();
export const Q = Object.assign({ level: 'auto' }, PRESETS[savedQ && PRESETS[savedQ] ? savedQ : isTouch ? 'media' : 'alta']);
Q.level = savedQ && PRESETS[savedQ] ? savedQ : isTouch ? 'media' : 'alta';
Object.defineProperty(Q, 'hi', { get() { return this.level === 'alta' || this.level === 'ultra'; } }); // alta and up
Object.defineProperty(Q, 'ultra', { get() { return this.level === 'ultra'; } });
Object.defineProperty(Q, 'k', { get() { return this.level === 'ultra' ? 1.6 : this.level === 'alta' ? 1 : this.level === 'media' ? 0.55 : 0.25; } }); // how much of everything
export function setQuality(l) { Object.assign(Q, PRESETS[l]); Q.level = l; try { localStorage.setItem('filoguidato-q', l); } catch (e) {} sun.shadow.mapSize.set(Q.shadow, Q.shadow); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } { const fs = Q.ultra ? 8192 : Q.hi ? 4096 : 2048; sunFar.shadow.mapSize.set(fs, fs); if (sunFar.shadow.map) { sunFar.shadow.map.dispose(); sunFar.shadow.map = null; } } makePost(); }

/* ---------------- atmosphere: height fog with sun scattering, used by every material ---------------- */
THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\n varying float vFogDepth; varying vec3 vFogWP;\n#endif';
THREE.ShaderChunk.fog_vertex = '#ifdef USE_FOG\n vFogDepth = - mvPosition.z; vFogWP = transpose(mat3(viewMatrix)) * (mvPosition.xyz - viewMatrix[3].xyz);\n#endif';
THREE.ShaderChunk.fog_pars_fragment = '#ifdef USE_FOG\n uniform vec3 fogColor; varying float vFogDepth; varying vec3 vFogWP;\n #ifdef FOG_EXP2\n  uniform float fogDensity;\n #else\n  uniform float fogNear; uniform float fogFar;\n #endif\n#endif';
THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
 {
  vec3 fRay = vFogWP - cameraPosition; float fDist = length(fRay); vec3 fDir = fRay / max(fDist, 1e-3);
  float fy = fDir.y * fDist * 0.0042; float fLi = abs(fy) > 1e-3 ? (1.0 - exp(-fy)) / fy : 1.0;
  // two layers of air: the thin haze that fills the whole lower atmosphere, and the dust and damp that lie in the first fifty metres above the ground.
  // Seen from a height the plain fades under a pale veil while towers and ridges stand clear above it; down in it, the far end of a street goes soft.
  float fY0 = max(cameraPosition.y, -40.0), fY1 = max(vFogWP.y, -40.0), fDy = fY1 - fY0;
  float fG = abs(fDy) > 0.5 ? (exp(-0.02 * fY0) - exp(-0.02 * fY1)) / (0.02 * fDy) : exp(-0.02 * fY0);
  #ifdef FOG_EXP2
   float fO1 = 0.7 * fogDensity * fDist * exp(-0.0042 * fY0) * fLi, fO2 = 0.45 * fogDensity * fDist * fG, fOd = fO1 + fO2;
  #else
   float fO2 = 0.0, fOd = 0.0;
  #endif
  float fF = 1.0 - exp(-fOd);
  vec3 fCol = fogColor * mix(vec3(0.74, 0.86, 1.04), vec3(0.98, 0.96, 0.9), fO2 / max(fOd, 1e-6)); // clean air scatters blue — far ridges go blue-grey; the dust near the ground scatters everything — the far plain goes pale
  #if defined( STANDARD ) || defined( LAMBERT ) || defined( PHONG )
   #if NUM_DIR_LIGHTS > 0
    vec3 fL = normalize(transpose(mat3(viewMatrix)) * directionalLights[0].direction);
    fCol += directionalLights[0].color * 0.05 * pow(max(dot(fDir, fL), 0.0), 7.0);
   #endif
  #endif
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fCol, fF);
 }
#endif`;
// same fog for custom shaders (particles, wire): uniforms fogC, fogD, fogSun, fogSunC
export const FOG_GLSL = `uniform vec3 fogC, fogSun, fogSunC; uniform float fogD;
vec3 applyFog(vec3 col, vec3 wp, float k) {
  vec3 r = wp - cameraPosition; float d = length(r); vec3 dir = r / max(d, 1e-3);
  float fy = dir.y * d * 0.0042; float li = abs(fy) > 1e-3 ? (1.0 - exp(-fy)) / fy : 1.0;
  float y0 = max(cameraPosition.y, -40.0), y1 = max(wp.y, -40.0), dy = y1 - y0, g2 = abs(dy) > 0.5 ? (exp(-0.02 * y0) - exp(-0.02 * y1)) / (0.02 * dy) : exp(-0.02 * y0);
  float o1 = 0.7 * fogD * d * exp(-0.0042 * y0) * li, o2 = 0.45 * fogD * d * g2, f = 1.0 - exp(-(o1 + o2));
  vec3 fc = fogC * mix(vec3(0.74, 0.86, 1.04), vec3(0.98, 0.96, 0.9), o2 / max(o1 + o2, 1e-6)) + fogSunC * 0.05 * pow(max(dot(dir, fogSun), 0.0), 7.0);
  return mix(col, fc * k, f);
}`;
export const fogUniforms = () => ({ fogC: { value: new THREE.Color() }, fogD: { value: 0 }, fogSun: { value: new V3(0, 1, 0) }, fogSunC: { value: new THREE.Color() } });
export function syncFog(u) { if (!scene.fog) return; u.fogC.value.copy(scene.fog.color); u.fogD.value = scene.fog.density; u.fogSun.value.copy(sunDir); u.fogSunC.value.copy(sun.color).multiplyScalar(sun.intensity); }

/* ---------------- renderer & shared context ---------------- */
export const renderer = new THREE.WebGLRenderer({ canvas, antialias: !Q.post, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const ANI = Math.min(Q.ultra ? 16 : 8, renderer.capabilities.getMaxAnisotropy());
export const scene = new THREE.Scene();
export const camera = new THREE.PerspectiveCamera(70, 1, 0.3, 12000);
camera.rotation.order = 'YXZ';
scene.add(camera);
export const W = { map: null, group: null, H: () => 0, groundY: null, grid: null, waterY: 0, hasWater: false };

/* ---------------- cinematic post-processing: depth of field, bloom, sun shafts, shockwave distortion, grade ---------------- */
export const SNOW = { value: 0 }, SAND = { value: 0 };
export const HEAT = { list: [], u: { value: 0 } };
export const TAG = { list: [], any: false, u: { tSceneD: { value: null }, uTRes: { value: new THREE.Vector2(1, 1) }, uTN: { value: 0.25 }, uTF: { value: 1000 } } }; // u: what tag materials need to tell hidden from visible
// thermal look of a vehicle: hot engine bay, exhaust and tyres, cold glasshouse. Coordinates are the vehicle's own (front = +z).
export function vehHeatMat(o) {
  const U = { uL: { value: o.L }, uH: { value: o.H }, uW: { value: o.W }, uRear: { value: o.rear ? 1 : 0 }, uInv: { value: new THREE.Matrix4() }, uUseInv: { value: o.group ? 1 : 0 }, uBase: { value: o.base ?? 0.42 } };
  const m = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }); m.userData.U = U;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = 'uniform mat4 uInv; uniform float uUseInv; varying vec3 vLoc;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      vec4 lp = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        vLoc = lp.xyz;
      #else
        vLoc = uUseInv > 0.5 ? (uInv * modelMatrix * lp).xyz : lp.xyz;
      #endif`);
    sh.fragmentShader = 'uniform float uL, uH, uW, uRear, uBase; varying vec3 vLoc;\n' + sh.fragmentShader.replace('#include <dithering_fragment>', `#include <dithering_fragment>
      float z = vLoc.z / max(0.5, uL * 0.5), y = vLoc.y, ax = abs(vLoc.x);
      float eng = (uRear > 0.5 ? smoothstep(-0.25, -0.7, z) : smoothstep(0.25, 0.62, z)) * smoothstep(uH * 1.05, uH * 0.55, y);
      float exh = smoothstep(-0.78, -1.0, z) * smoothstep(0.9, 0.2, y);
      float tyre = step(y, 0.8) * step(uW * 0.36, ax);
      float cab = smoothstep(uH * 0.62, uH * 0.8, y) * (1.0 - eng);
      float h = max(max(uBase - cab * 0.12, eng * 1.0), max(exh * 0.97, tyre * 0.74));
      gl_FragColor = vec4(vec3(h), 1.0);`);
  };
  m.customProgramCacheKey = () => 'vehheat';
  return m;
}
let tagRT = null, heatRT = null; const _hc0 = new THREE.Color();
export const POST = { rad: new THREE.Vector3(), cine: 0, ao: 0.85, sharp: 0.45, motion: new THREE.Vector2(), vision: 0, nv: 6, probe: 0, probeAt: { x: 0.5, y: 0.5 }, focus: 800, aperture: 3, farBlur: 1.6, maxCoc: 9, maxNear: 2.5, rays: 0.5, sun: new THREE.Vector3(0, 0, 0), waves: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 0, 0)), vig: 0.32 };
const QUAD_VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const DOF_FS = `#include <packing>
uniform sampler2D tColor, tDepth, tAO; uniform float cNear, cFar, focus, aperture, farBlur, maxCoc, maxNear, uAO; uniform vec2 res; varying vec2 vUv;
float vz(vec2 uv){ return -perspectiveDepthToViewZ(texture2D(tDepth, uv).x, cNear, cFar); }
float coc(float z){ float c = aperture * abs(z - focus) / max(z, 0.1); if (z < focus) c = min(c, maxNear); c += farBlur * smoothstep(focus * 1.4, focus * 4.0 + 2500.0, z); return min(c, maxCoc); }
void main(){
  float z = vz(vUv); float c0 = coc(z); vec3 acc = texture2D(tColor, vUv).rgb; float ws = 1.0;
  // most of the picture is in focus: where this pixel and everything around it is sharp, the whole gathering loop is skipped
  vec2 pr = maxCoc / res, ph = pr * 0.5; bool sharp = maxCoc < 0.5 || (c0 < 0.5 && coc(vz(vUv + vec2(pr.x, 0.0))) < 0.5 && coc(vz(vUv - vec2(pr.x, 0.0))) < 0.5 && coc(vz(vUv + vec2(0.0, pr.y))) < 0.5 && coc(vz(vUv - vec2(0.0, pr.y))) < 0.5
    && coc(vz(vUv + ph)) < 0.5 && coc(vz(vUv - ph)) < 0.5 && coc(vz(vUv + vec2(ph.x, -ph.y))) < 0.5 && coc(vz(vUv + vec2(-ph.x, ph.y))) < 0.5);
  if (!sharp) for (int i = 0; i < TAPS; i++) {
    float fi = float(i) + 0.5; float r = sqrt(fi / float(TAPS)) * maxCoc; float a = fi * 2.39996323;
    vec2 uv2 = vUv + vec2(cos(a), sin(a)) * r / res;
    float z2 = vz(uv2); float c2 = coc(z2);
    float cc = z2 < z - 1.0 ? c2 : min(c0, c2 + 1.0);
    float w = clamp(cc - r + 1.0, 0.0, 1.0);
    acc += texture2D(tColor, uv2).rgb * w; ws += w;
  }
  vec3 col = acc / ws;
  if (uAO > 0.0) { vec2 o = 3.0 / res; float ao = (texture2D(tAO, vUv + o).r + texture2D(tAO, vUv - o).r + texture2D(tAO, vUv + vec2(o.x, -o.y)).r + texture2D(tAO, vUv + vec2(-o.x, o.y)).r) * 0.25;
    float lum = dot(col, vec3(0.2126, 0.7152, 0.0722)); ao = mix(ao, 1.0, smoothstep(1.5, 4.0, lum)); // fire and lamps are not shadowed
    ao = mix(1.0, ao, texture2D(tColor, vUv).a); // smoke in front of the ground hides its contact shadows
    col *= mix(vec3(1.0), vec3(ao, ao * 1.01, ao * 1.04), min(uAO, 1.0)); if (uAO > 1.5) col = vec3(ao); } // occluded corners keep a little of the sky's blue
  gl_FragColor = vec4(col, 1.0);
}`;
// ambient occlusion: how much of the sky each point can see, worked out from the depth buffer at half resolution.
// The radius grows with distance, so a soldier's feet, a kerb and a block of towers all get their contact shadows.
const AO_FS = `#include <packing>
uniform sampler2D tDepth; uniform float cNear, cFar, uFade; uniform vec2 res, uProj; varying vec2 vUv;
float vz(vec2 uv){ return -perspectiveDepthToViewZ(texture2D(tDepth, uv).x, cNear, cFar); }
vec3 pos(vec2 uv){ float z = vz(uv); return vec3((uv * 2.0 - 1.0) * uProj * z, -z); }
void main(){
  if (texture2D(tDepth, vUv).x > 0.9999995) { gl_FragColor = vec4(1.0, 6.0e4, 0.0, 1.0); return; }
  vec3 P = pos(vUv); vec2 px = 1.0 / res; float z = -P.z; if (z < 1.3) { gl_FragColor = vec4(1.0, z, 0.0, 1.0); return; } // the weapon in front of the lens is left alone
  vec3 a1 = pos(vUv + vec2(px.x, 0.0)) - P, a2 = P - pos(vUv - vec2(px.x, 0.0)), b1 = pos(vUv + vec2(0.0, px.y)) - P, b2 = P - pos(vUv - vec2(0.0, px.y));
  vec3 n = normalize(cross(abs(a1.z) < abs(a2.z) ? a1 : a2, abs(b1.z) < abs(b2.z) ? b1 : b2));
  if (min(abs(a1.z), abs(a2.z)) > z * 0.03 || min(abs(b1.z), abs(b2.z)) > z * 0.03) { gl_FragColor = vec4(1.0, z, 0.0, 1.0); return; } // a wire or a rail one pixel thick: no surface to shade
  float R = clamp(z * 0.085, 0.05, 60.0); vec2 ruv = R / (z * uProj) * 0.5;
  float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), occ = 0.0;
  for (int i = 0; i < AOTAPS; i++) {
    float fi = float(i), a = (fi + ign) * 2.39996323, r = sqrt((fi + 0.5) / float(AOTAPS));
    vec2 u2 = vUv + vec2(cos(a), sin(a)) * r * ruv; if (u2.x < 0.0 || u2.x > 1.0 || u2.y < 0.0 || u2.y > 1.0) continue; // nothing known beyond the edge of the screen
    vec3 v = pos(u2) - P; float l2 = dot(v, v);
    occ += max(dot(n, v) * inversesqrt(l2 + 1e-5) - 0.2, 0.0) * (1.0 - smoothstep(R * R * 0.6, R * R * 4.0, l2));
  }
  float ao = clamp(1.0 - occ / float(AOTAPS) * 3.8, 0.0, 1.0); ao = ao * ao * (3.0 - 2.0 * ao) * 0.6 + ao * 0.4;
  gl_FragColor = vec4(mix(1.0, ao, exp(-uFade * z * 1.6) * smoothstep(9.0, 22.0, z)), z, 0.0, 1.0); // nothing within a few metres of the lens: only the firing post is there
}`;
const FINAL_FS = `uniform sampler2D tTag; uniform float uTag; uniform sampler2D tDiffuse, tDepth, tHeat, tHeatD; uniform float uVision, uNV, uShimmer; uniform vec2 uMotion; uniform vec3 uRad; uniform float uCine; uniform float uTime, uZoom, uVig, uGrain, uSat, uCon, uRays, uAspect, uSharp; uniform vec2 uPx; uniform vec3 uGain, uSun; uniform vec4 uWaves[4]; varying vec2 vUv;
void main(){
  vec2 uv = vUv;
  for (int i = 0; i < 4; i++) { vec4 w = uWaves[i]; if (w.w > 0.0) {
    vec2 d = (uv - w.xy) * vec2(uAspect, 1.0); float L = length(d); float th = 0.03 + w.z * 0.08;
    float k = exp(-pow((L - w.z) / th, 2.0)); uv -= (d / max(L, 1e-4)) / vec2(uAspect, 1.0) * k * w.w; } }
  if (uShimmer > 0.0) { // heat haze: the air over hot ground boils in a long lens
    float dz = texture2D(tDepth, uv).x, far = smoothstep(0.9985, 0.99992, dz) * (1.0 - step(0.9999995, dz) * 0.6);
    vec2 n = vec2(sin(uv.y * 310.0 + uTime * 7.3 + sin(uv.x * 70.0 + uTime * 2.1) * 2.0), cos(uv.y * 270.0 - uTime * 6.1 + uv.x * 50.0));
    uv += n * uShimmer * far * vec2(0.0007, 0.0011);
  }
  vec3 c;
  if (uZoom > 0.5) { vec2 d = uv - 0.5; float r = dot(d, d); vec2 o = d * r * 0.02; c = vec3(texture2D(tDiffuse, uv + o).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - o).b); }
  else if (uCine > 0.0) { vec2 d = uv - 0.5; vec2 o = d * dot(d, d) * 0.014 * uCine; c = vec3(texture2D(tDiffuse, uv + o).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - o).b); } // the film lens: a trace of colour fringing towards the corners
  else c = texture2D(tDiffuse, uv).rgb;
  if (dot(uMotion, uMotion) > 2e-7) { vec3 acc = c; for (int i = 1; i <= 7; i++) { float t = float(i) / 7.0 - 0.5; acc += texture2D(tDiffuse, uv + uMotion * t).rgb; } c = acc / 8.0; }
  if (uRad.z > 0.0) { vec2 dv = uv - uRad.xy; float k = uRad.z * smoothstep(0.04, 0.6, length(dv * vec2(uAspect, 1.0))); vec3 acc = c; for (int i = 1; i <= 7; i++) acc += texture2D(tDiffuse, uv - dv * k * float(i) / 7.0).rgb; c = acc / 8.0; }
  if (uRays > 0.0 && uSun.z > 0.0) {
    vec2 dir = (uSun.xy - uv) / 28.0; vec2 p = uv; float acc = 0.0; float wgt = 1.0;
    for (int i = 0; i < 28; i++) { p += dir; float sky = step(0.9999995, texture2D(tDepth, p).x); acc += sky * min(max(dot(texture2D(tDiffuse, p).rgb, vec3(0.33)) - 1.5, 0.0), 2.5) * wgt; wgt *= 0.97; }
    // only the disc and its halo throw rays (a bright sky does not), and the glare fades away from the sun instead of washing out the frame
    float sd = length((uSun.xy - uv) * vec2(uAspect, 1.0)); c += uRays * min(acc / 28.0, 1.0) * vec3(1.0, 0.88, 0.7) * uSun.z * exp(-sd * 2.4);
  }
  if (uSharp > 0.0) { // contrast-adaptive sharpening: brings back the fine detail the depth of field and the upscale soften, without ringing on hard edges
    vec3 n1 = texture2D(tDiffuse, uv + vec2(uPx.x, 0.0)).rgb, n2 = texture2D(tDiffuse, uv - vec2(uPx.x, 0.0)).rgb, n3 = texture2D(tDiffuse, uv + vec2(0.0, uPx.y)).rgb, n4 = texture2D(tDiffuse, uv - vec2(0.0, uPx.y)).rgb;
    vec3 mn = min(c, min(min(n1, n2), min(n3, n4))), mx = max(c, max(max(n1, n2), max(n3, n4)));
    vec3 amp = sqrt(clamp(min(mn, 2.0 - mx) / max(mx, 1e-3), 0.0, 1.0)); float wS = -uSharp * 0.2 * dot(amp, vec3(0.333));
    c = max((c + (n1 + n2 + n3 + n4) * wS) / (1.0 + 4.0 * wS), 0.0); }
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, uSat * (1.0 + 0.25 * (1.0 - smoothstep(0.0, 0.6, l)) * smoothstep(0.0, 0.08, l))); // a little more colour in the mid-tones, none added to the highlights
  c = 0.18 * pow(max(c, 0.0) / 0.18, vec3(uCon));
  c *= uGain;
  if (uCine > 0.0) c *= 1.0 - uCine * 0.26 * smoothstep(0.3, 0.95, length((vUv - 0.5) * vec2(1.0, 1.4)) * 1.6); // and its fall-off towards the edges
  if (uCine > 0.0) { float l2 = dot(c, vec3(0.2126, 0.7152, 0.0722)); vec3 g = mix(vec3(l2), c, 0.88) * mix(vec3(0.94, 1.0, 1.07), vec3(1.05, 1.0, 0.93), smoothstep(0.08, 0.7, l2)); c = mix(c, g, uCine); } // the film's grade: cool shadows, warm highlights
  c *= mix(vec3(0.955, 0.99, 1.06), vec3(1.035, 1.005, 0.95), smoothstep(0.03, 0.55, dot(c, vec3(0.2126, 0.7152, 0.0722)))); // as film sees daylight: the shade leans to the blue of the sky that lights it, the sunlit side to the warmth of the sun
  if (uVision > 0.5) {
    float L = dot(c, vec3(0.2126, 0.7152, 0.0722));
    if (uVision < 1.5) { // image intensifier: amplified, green phosphor, scintillation
      float a = 1.0 - exp(-L * uNV); a = pow(a, 0.8);
      float sc = fract(sin(dot(vUv * vec2(812.3, 523.1) + fract(uTime * 3.1) * 41.0, vec2(12.9898, 78.233))) * 43758.5453);
      c = vec3(0.2, 1.0, 0.34) * (a * 1.15 + (sc - 0.5) * 0.14) + vec3(0.0, 0.02, 0.0);
    } else { // thermal camera, white hot; warm bodies show through thin walls
      float base = 0.13 + 0.34 * (1.0 - exp(-L * 2.0)); base = mix(base, 0.07, step(0.9999995, texture2D(tDepth, uv).x));
      vec2 px = vec2(1.5 / 900.0, 0.0);
      float h0 = texture2D(tHeat, uv).r, hb = (texture2D(tHeat, uv + px).r + texture2D(tHeat, uv - px).r + texture2D(tHeat, uv + px.yx).r + texture2D(tHeat, uv - px.yx).r) * 0.25;
      float occl = texture2D(tHeatD, uv).x > texture2D(tDepth, uv).x + 0.000004 ? 0.55 : 1.0;
      float heat = max(h0 * occl, hb * 0.7 * occl);
      float t = max(base, heat * 0.92 + base * 0.15); t = max(t, smoothstep(1.8, 6.0, L) * 0.95);
      c = vec3(t);
    }
  }
  if (uTag > 0.5) { // marked enemies: red outline plus a faint red fill, visible through walls
    float o = 1.4 / 900.0; vec2 ox = vec2(o, 0.0), oy = vec2(0.0, o * uAspect);
    float t0 = texture2D(tTag, uv).r, tn = max(max(texture2D(tTag, uv + ox).r, texture2D(tTag, uv - ox).r), max(texture2D(tTag, uv + oy).r, texture2D(tTag, uv - oy).r));
    tn = max(tn, max(max(texture2D(tTag, uv + ox * 2.0).r, texture2D(tTag, uv - ox * 2.0).r), max(texture2D(tTag, uv + oy * 2.0).r, texture2D(tTag, uv - oy * 2.0).r)) * 0.8);
    float edge = clamp(tn - t0, 0.0, 1.0);
    float hid = texture2D(tTag, uv).g; // filled in red only where the soldier is behind a wall or a roof; in plain sight just the outline
    c = mix(c, vec3(0.75, 0.04, 0.02), hid * 0.4); c = mix(c, vec3(1.25, 0.1, 0.06), edge * 0.9);
  }
  float v = smoothstep(1.0, 0.28, length((vUv - 0.5) * vec2(1.0, 1.1)));
  c *= mix(1.0 - uVig, 1.0, v);
  float n = fract(sin(dot(vUv * vec2(1234.5, 987.6) + fract(uTime) * 17.0, vec2(12.9898, 78.233))) * 43758.5453);
  c *= 1.0 + (n - 0.5) * uGrain;
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
let partRT = null, compMat = null; const _cc = new THREE.Color();
let sceneRT = null, dofRT = null, aoRT = null, aoMat = null, bloomPass = null, quad = null, dofMat = null, finalMat = null, postW = 16, postH = 16;
function makePost() {
  for (const t of [sceneRT, dofRT, aoRT, partRT]) if (t) t.dispose(); if (bloomPass) bloomPass.dispose();
  sceneRT = dofRT = aoRT = partRT = bloomPass = null;
  if (!Q.post) return;
  sceneRT = new THREE.WebGLRenderTarget(postW, postH, { type: THREE.HalfFloatType, samples: Q.msaa });
  sceneRT.depthTexture = new THREE.DepthTexture(postW, postH); sceneRT.depthTexture.type = THREE.UnsignedIntType;
  dofRT = new THREE.WebGLRenderTarget(postW, postH, { type: THREE.HalfFloatType });
  partRT = new THREE.WebGLRenderTarget(postW, postH, { type: THREE.HalfFloatType, depthBuffer: false });
  compMat = new THREE.ShaderMaterial({ uniforms: { tP: { value: null } }, vertexShader: QUAD_VS, fragmentShader: 'uniform sampler2D tP; varying vec2 vUv; void main(){ gl_FragColor = texture2D(tP, vUv); }', depthTest: false, depthWrite: false, transparent: true,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor }); // colour over the scene; the scene's alpha keeps how much ground still shows through
  if (Q.ao) { aoRT = new THREE.WebGLRenderTarget(16, 16, { format: THREE.RGFormat, type: THREE.HalfFloatType, depthBuffer: false });
    aoMat = new THREE.ShaderMaterial({ defines: { AOTAPS: Q.ao }, uniforms: { tDepth: { value: null }, cNear: { value: 0.3 }, cFar: { value: 1000 }, uFade: { value: 0 }, res: { value: new THREE.Vector2(16, 16) }, uProj: { value: new THREE.Vector2(1, 1) } }, vertexShader: QUAD_VS, fragmentShader: AO_FS, depthTest: false, depthWrite: false }); }
  bloomPass = new UnrealBloomPass(new THREE.Vector2(postW, postH), 0.28, 0.55, 1.05);
  dofMat = new THREE.ShaderMaterial({ defines: { TAPS: Math.max(1, Q.taps) }, uniforms: { tAO: { value: null }, uAO: { value: 0 }, tColor: { value: null }, tDepth: { value: null }, cNear: { value: 0.25 }, cFar: { value: 1000 }, focus: { value: 800 }, aperture: { value: 0 }, farBlur: { value: 0 }, maxCoc: { value: 9 }, maxNear: { value: 2.5 }, res: { value: new THREE.Vector2(postW, postH) } }, vertexShader: QUAD_VS, fragmentShader: DOF_FS, depthTest: false, depthWrite: false });
  finalMat = new THREE.ShaderMaterial({ uniforms: { tTag: { value: null }, uTag: { value: 0 }, uMotion: { value: POST.motion }, uRad: { value: POST.rad }, uCine: { value: 0 }, uShimmer: { value: 0 }, tHeat: { value: null }, tHeatD: { value: null }, uVision: { value: 0 }, uNV: { value: 6 }, tDiffuse: { value: null }, tDepth: { value: null }, uTime: { value: 0 }, uZoom: { value: 0 }, uVig: { value: 0.32 }, uGrain: { value: 0.035 }, uSharp: { value: 0.45 }, uPx: { value: new THREE.Vector2(1 / 400, 1 / 800) }, uSat: { value: 1.0 }, uCon: { value: 1.16 }, uGain: { value: new THREE.Color(1.01, 1.0, 0.975) }, uWaves: { value: POST.waves }, uAspect: { value: 1 }, uSun: { value: new THREE.Vector3() }, uRays: { value: 0 } }, vertexShader: QUAD_VS, fragmentShader: FINAL_FS, depthTest: false, depthWrite: false });
  if (!quad) quad = new FullScreenQuad(null);
  setRenderSize(innerWidth, innerHeight, renderer.getPixelRatio());
}
export function setRenderSize(w, h, pr) {
  renderer.setPixelRatio(pr); renderer.setSize(w, h, false);
  postW = Math.max(16, Math.round(w * pr)); postH = Math.max(16, Math.round(h * pr));
  if (aoRT) { aoRT.setSize(Math.max(16, Q.ultra ? postW : postW >> 1), Math.max(16, Q.ultra ? postH : postH >> 1)); /* ultra: ambient occlusion at full resolution */ aoMat.uniforms.res.value.set(aoRT.width, aoRT.height); }
  if (sceneRT) { sceneRT.setSize(postW, postH); dofRT.setSize(postW, postH); partRT.setSize(postW, postH); bloomPass.setSize(postW, postH); dofMat.uniforms.res.value.set(postW, postH); finalMat.uniforms.uAspect.value = postW / postH; }
}
export function renderFrame(time = 0, zoom = false) {
  for (const f of preRender) f();
  if (!Q.post || !sceneRT) { SSRU.on.value = 0; softMode(false); camera.layers.enable(4); renderer.setRenderTarget(null); renderer.render(scene, camera); return; }
  softMode(true); camera.layers.set(0); renderer.setRenderTarget(sceneRT); renderer.render(scene, camera);
  { SOFTU.d.value = sceneRT.depthTexture; SOFTU.res.value.set(postW, postH); SOFTU.n.value = camera.near; SOFTU.f.value = camera.far;
    const ca = renderer.getClearAlpha(), au = renderer.shadowMap.autoUpdate; renderer.getClearColor(_cc); renderer.shadowMap.autoUpdate = false;
    camera.layers.set(4); renderer.setRenderTarget(partRT); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(scene, camera); camera.layers.set(0);
    renderer.setClearColor(_cc, ca); renderer.shadowMap.autoUpdate = au;
    const ac = renderer.autoClear; renderer.autoClear = false; compMat.uniforms.tP.value = partRT.texture; quad.material = compMat; renderer.setRenderTarget(sceneRT); quad.render(renderer); renderer.autoClear = ac; }
  const d = dofMat.uniforms, px = postH / 844;
  d.tColor.value = sceneRT.texture; d.tDepth.value = sceneRT.depthTexture; d.cNear.value = camera.near; d.cFar.value = camera.far;
  d.focus.value = POST.focus; d.aperture.value = Q.dof ? POST.aperture * px : 0; d.farBlur.value = Q.dof ? POST.farBlur * px : 0; d.maxCoc.value = POST.maxCoc * px; d.maxNear.value = POST.maxNear * px;
  if ((probeT = (probeT + 1) % 6) === 0) probeDepth();
  if (aoRT && POST.vision !== 2) { const a = aoMat.uniforms, th = Math.tan(camera.fov * Math.PI / 360); a.tDepth.value = sceneRT.depthTexture; a.cNear.value = camera.near; a.cFar.value = camera.far; a.uProj.value.set(th * camera.aspect, th); a.uFade.value = scene.fog ? scene.fog.density : 0;
    quad.material = aoMat; renderer.setRenderTarget(aoRT); quad.render(renderer); d.tAO.value = aoRT.texture; d.uAO.value = POST.ao; } else d.uAO.value = 0;
  quad.material = dofMat; renderer.setRenderTarget(dofRT); quad.render(renderer);
  if (Q.bloom) { bloomPass.renderToScreen = false; bloomPass.render(renderer, null, dofRT, 0, false); }
  const f = finalMat.uniforms;
  f.uVision.value = POST.vision; f.uNV.value = POST.nv; f.uCine.value = POST.cine;
  if (POST.vision === 2) {
    const hw = Math.max(16, postW >> 1), hh = Math.max(16, postH >> 1);
    if (!heatRT || heatRT.width !== hw || heatRT.height !== hh) { if (heatRT) heatRT.dispose(); heatRT = new THREE.WebGLRenderTarget(hw, hh); heatRT.depthTexture = new THREE.DepthTexture(hw, hh); heatRT.depthTexture.type = THREE.UnsignedIntType; }
    for (const h of HEAT.list) { h.o.userData._mat = h.o.material; if (h.m) h.o.material = h.m; }
    HEAT.u.value = 1; const cc = renderer.getClearColor(_hc0), ca = renderer.getClearAlpha();
    camera.layers.set(2); renderer.setRenderTarget(heatRT); renderer.setClearColor(0x000000, 1); renderer.clear(); renderer.render(scene, camera); camera.layers.set(0);
    renderer.setClearColor(cc, ca); HEAT.u.value = 0; for (const h of HEAT.list) h.o.material = h.o.userData._mat;
    f.tHeat.value = heatRT.texture; f.tHeatD.value = heatRT.depthTexture;
  }
  f.uTag.value = 0;
  if (TAG.any && TAG.list.length) { // mask of marked soldiers, drawn on top of everything at half resolution
    const hw = Math.max(16, postW >> 1), hh = Math.max(16, postH >> 1);
    if (!tagRT || tagRT.width !== hw || tagRT.height !== hh) { if (tagRT) tagRT.dispose(); tagRT = new THREE.WebGLRenderTarget(hw, hh); }
    TAG.u.tSceneD.value = sceneRT.depthTexture; TAG.u.uTRes.value.set(hw, hh); TAG.u.uTN.value = camera.near; TAG.u.uTF.value = camera.far;
    for (const h of TAG.list) { h.o.userData._mat2 = h.o.material; h.o.material = h.m; }
    const cc = renderer.getClearColor(_hc0), ca = renderer.getClearAlpha();
    camera.layers.set(3); renderer.setRenderTarget(tagRT); renderer.setClearColor(0x000000, 1); renderer.clear(); renderer.render(scene, camera); camera.layers.set(0);
    renderer.setClearColor(cc, ca); for (const h of TAG.list) h.o.material = h.o.userData._mat2;
    f.tTag.value = tagRT.texture; f.uTag.value = 1;
  }
  f.uSharp.value = POST.vision ? 0 : POST.sharp; f.uPx.value.set(1 / postW, 1 / postH);
  f.tDiffuse.value = dofRT.texture; f.tDepth.value = sceneRT.depthTexture; f.uTime.value = time; f.uZoom.value = zoom ? 1 : 0; f.uShimmer.value = zoom ? POST.shimmer || 0 : (POST.shimmer || 0) * 0.25; f.uRays.value = Q.rays ? POST.rays : 0; f.uSun.value.copy(POST.sun); f.uVig.value = POST.vig;
  quad.material = finalMat; renderer.setRenderTarget(null); quad.render(renderer);
  if (aoRT && POST.vision !== 2) { SSRU.c.value = dofRT.texture; SSRU.z.value = aoRT.texture; SSRU.vp.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); SSRU.on.value = 1; } else SSRU.on.value = 0;
}
// auto-focus: read the scene depth under the crosshair (async, a few times per second)
let probeRT = null, probeMat = null, probeBusy = false, probeT = 0; const probeBuf = new Uint8Array(4);
function probeDepth() {
  if (probeBusy || !sceneRT || !renderer.readRenderTargetPixelsAsync) return;
  if (!probeRT) {
    probeRT = new THREE.WebGLRenderTarget(1, 1);
    probeMat = new THREE.ShaderMaterial({ uniforms: { tDepth: { value: null }, cNear: { value: 0.25 }, cFar: { value: 1000 }, uAt: { value: new THREE.Vector2(0.5, 0.5) }, px: { value: new THREE.Vector2() } }, vertexShader: QUAD_VS, depthTest: false, depthWrite: false,
      fragmentShader: `#include <packing>
      precision highp float; uniform sampler2D tDepth; uniform float cNear, cFar; uniform vec2 uAt, px;
      float vz(vec2 uv){ return -perspectiveDepthToViewZ(texture2D(tDepth, uv).x, cNear, cFar); }
      void main(){ float d = vz(uAt); d = min(d, vz(uAt + px * vec2(3.0, 0.0))); d = min(d, vz(uAt - px * vec2(3.0, 0.0))); d = min(d, vz(uAt + px * vec2(0.0, 3.0))); d = min(d, vz(uAt - px * vec2(0.0, 3.0)));
        float x = floor(clamp(d / 20000.0, 0.0, 0.9999) * 16777215.0); float r = floor(x / 65536.0); float g = floor((x - r * 65536.0) / 256.0); float b = x - r * 65536.0 - g * 256.0;
        gl_FragColor = vec4(r, g, b, 255.0) / 255.0; }` });
  }
  const u = probeMat.uniforms; u.tDepth.value = sceneRT.depthTexture; u.cNear.value = camera.near; u.cFar.value = camera.far; u.uAt.value.set(POST.probeAt.x, POST.probeAt.y); u.px.value.set(1 / postW, 1 / postH);
  quad.material = probeMat; renderer.setRenderTarget(probeRT); quad.render(renderer); renderer.setRenderTarget(null);
  probeBusy = true;
  renderer.readRenderTargetPixelsAsync(probeRT, 0, 0, 1, 1, probeBuf).then(() => {
    const b = probeBuf; POST.probe = (b[0] * 65536 + b[1] * 256 + b[2]) / 16777215 * 20000; probeBusy = false;
  }).catch(() => { probeBusy = false; });
}
export function initPost() { makePost(); }
makePost();

/* ---------------- shockwaves shared by foliage shaders and the screen distortion ---------------- */
export const SHOCK = { waves: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 0, -1)), params: [0, 1, 2, 3].map(() => new THREE.Vector4(343, 0, 1, 1)), time: { value: 0 }, wind: { value: 1 }, slot: 0 };
export function registerShock(p, speed, strength, R, ext = 4) { const i = SHOCK.slot++ % 4; SHOCK.waves[i].set(p.x, p.y, p.z, SHOCK.time.value); SHOCK.params[i].set(speed, strength, R, ext); return i; }
export function foliageMat(m, key = 'f') {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uShock = { value: SHOCK.waves }; sh.uniforms.uShockP = { value: SHOCK.params }; sh.uniforms.uTime = SHOCK.time; sh.uniforms.uWind = SHOCK.wind;
    sh.vertexShader = 'uniform vec4 uShock[4]; uniform vec4 uShockP[4]; uniform float uTime, uWind;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
      {
        vec3 fB = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        vec3 fW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
        float fh = max(0.0, fW.y - fB.y);
        float ph = fB.x * 0.13 + fB.z * 0.17;
        vec3 disp = vec3(sin(uTime * 1.3 + ph), 0.0, cos(uTime * 1.05 + ph * 1.3)) * 0.011 * fh * uWind;
        disp += vec3(sin(uTime * 6.5 + fW.x * 2.1 + fW.y * 1.7), 0.5 * sin(uTime * 5.0 + fW.z * 2.3), cos(uTime * 5.7 + fW.z * 1.9)) * 0.03 * smoothstep(1.5, 5.0, fh) * uWind;
        for (int i = 0; i < 4; i++) {
          vec4 s = uShock[i]; vec4 sp = uShockP[i];
          if (s.w >= 0.0) {
            float tw = uTime - s.w, r = sp.x * tw + 2.2 * sp.z * (1.0 - exp(-tw * sp.x * 1.3636 / sp.z)); vec2 d2 = fB.xz - s.xz; /* the front starts several times faster than sound and slows to it: the same law the world uses for what the wave breaks */ float d = length(d2); float since = (r - d) / sp.x; float lim = sp.z * sp.w;
            if (since > 0.0 && since < 9.0 && d < lim) {
              float A = sp.y / (1.0 + d / sp.z) * smoothstep(lim, lim * 0.5, d);
              float b = A * exp(-since * 1.1) * (since < 0.12 ? since / 0.12 : cos((since - 0.12) * 6.5));
              disp.xz += (d2 / max(d, 0.01)) * b * fh * fh * 0.03;
              disp.y -= abs(b) * fh * fh * 0.006;
            }
          }
        }
        transformed += inverse(mat3(instanceMatrix)) * disp;
      }
      #endif`);
  };
  m.customProgramCacheKey = () => 'fol-' + key;
  return m;
}

// Trees are drawn at three levels of detail. Every level holds every tree of its square of the map; the vertex shader folds away
// the trees that are outside the level's band of distance, and inside the narrow band where two levels meet the pixels are shared out
// between them by a fixed screen pattern, so a tree never pops from one shape to the next.
export const preRender = []; // jobs done just before every picture is drawn
export const BEDU = { value: 0 }; preRender.push(() => { BEDU.value = W.hasWater ? 1 : 0; }); // the land shader has to know when there is water lying at height zero
export const LODU = { cam: { value: new V3() }, lod: { value: new THREE.Vector4(0, 0, 1, 0.14) }, lodF: { value: new THREE.Vector4(0, 0, 1, 0.14) }, cone: { value: new THREE.Vector4(0, 0, 1, 1e9) }, cosT: { value: -2 } };
export function treeMat(m, o = {}) { // o.tier: 0 close, 1 middle, 2 far, 3 close and middle together, -1 always; o.leaf: leaf cards; o.merged: bark and leaves in one mesh; o.depth: the shadow pass; o.set: 1 = the wood's own distances
  const key = 't' + o.tier + (o.leaf ? 'l' : 'w') + (o.merged ? 'm' : '') + (o.depth ? 'd' : '') + (o.set ? 'f' : '');
  foliageMat(m, key); const base = m.onBeforeCompile;
  m.onBeforeCompile = (sh) => {
    base(sh);
    sh.uniforms.uLodCam = LODU.cam; sh.uniforms.uLod = o.set ? LODU.lodF : LODU.lod; sh.uniforms.uLodCone = LODU.cone; sh.uniforms.uLodCosT = LODU.cosT;
    const D = `#define TREE_TIER ${o.tier}\n` + (o.merged ? '#define TREE_MERGED\n' : '') + (o.leaf ? '#define TREE_LEAF\n' : '') + (o.depth ? '#define TREE_DEPTH\n' : '');
    sh.vertexShader = D + 'uniform vec3 uLodCam; uniform vec4 uLod, uLodCone; uniform float uLodCosT; varying float vLodF; varying float vTreeD; varying float vLeafK;\n#if defined( TREE_MERGED ) || defined( TREE_LEAF )\nattribute float aKind;\n#endif\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vLodF = 1.0; vTreeD = 0.0; vLeafK = 1.0;
      #ifdef USE_INSTANCING
      {
        vec3 tB = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz; vec3 tv = tB - uLodCam; float tdw = length(tv), td = tdw * uLod.z; vTreeD = td;
        #if TREE_TIER >= 0
          float fa = clamp((td - uLod.x * (1.0 - uLod.w)) / max(uLod.x * uLod.w, 0.001), 0.0, 1.0);
          float fb = clamp((td - uLod.y * (1.0 - uLod.w)) / max(uLod.y * uLod.w, 0.001), 0.0, 1.0);
          #if TREE_TIER == 0
            vLodF = 1.0 - fa;
          #elif TREE_TIER == 1
            vLodF = fa < 1.0 ? - fa : 1.0 - fb;
          #elif TREE_TIER == 2
            vLodF = (tdw < uLodCone.w || dot(tv, uLodCone.xyz) > uLodCosT * tdw) ? - fb : 1.0; /* outside the cone of close and middle trees the far tree stands in for them */
          #else
            vLodF = 1.0 - fb;
          #endif
          #ifdef TREE_DEPTH
            if (abs(vLodF) < 0.5) transformed = vec3(0.0);
          #else
            if (vLodF == 0.0) transformed = vec3(0.0);
          #endif
        #endif
        #if defined( TREE_MERGED ) || defined( TREE_LEAF )
          vLeafK = aKind > 0.5 ? 1.0 : 0.0;
          #ifdef USE_INSTANCING_COLOR
          { // the red of a tree's colour also says how much of its crown is gone (every 2 on top of the tint is one step); below zero: bare
            float tL = floor(max(instanceColor.r, 0.0) * 0.5), tLoss = tL >= 2.0 ? 0.74 : tL >= 1.0 ? 0.42 : 0.0;
            if (aKind > 0.5 && (instanceColor.r < 0.0 || aKind - 1.0 < tLoss)) transformed = vec3(0.0); }
          #endif
        #endif
      }
      #endif`).replace('#include <color_vertex>', `#include <color_vertex>
      #if ( defined( TREE_MERGED ) || defined( TREE_LEAF ) ) && defined( USE_INSTANCING_COLOR ) && defined( USE_COLOR )
      { vec3 tTint = vec3(abs(instanceColor.r) - 2.0 * floor(max(instanceColor.r, 0.0) * 0.5), abs(instanceColor.g), abs(instanceColor.b));
        vColor.rgb = aKind > 0.5 ? color.rgb * tTint : color.rgb * (instanceColor.r < 0.0 ? 0.32 : 1.0); }
      #endif`);
    const fade = `#include <clipping_planes_fragment>
      #if TREE_TIER >= 0 && ! defined( TREE_DEPTH )
        if (vLodF < 1.0 && vLodF > -1.0) { float tn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); if (vLodF > 0.0 ? tn > vLodF : (1.0 - tn) > - vLodF) discard; }
      #endif`;
    let f = D + 'varying float vLodF; varying float vTreeD; varying float vLeafK;\n' + sh.fragmentShader.replace('#include <clipping_planes_fragment>', fade);
    if (o.depth) { if (o.leaf) f = f.replace('#include <alphatest_fragment>', `#ifdef USE_ALPHATEST
        { float th = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))); if (vLeafK > 0.5 && diffuseColor.a < 0.14 + 0.56 * th) discard; } /* a crown lets part of the light through: each texel of shadow is drawn or not by how much leaf covers it */
      #endif`); }
    else if (o.leaf) {
      f = f.replace('#include <alphatest_fragment>', `#ifdef USE_ALPHATEST
        { float cut = alphaTest * mix(1.0, 0.5, smoothstep(40.0, 420.0, vTreeD)); if (vLeafK < 0.5) cut = 0.0; /* far away the cut is gentler, or thin crowns would dissolve */
        #ifdef ALPHA_TO_COVERAGE
          diffuseColor.a = smoothstep(cut, cut + fwidth(diffuseColor.a), diffuseColor.a); if (diffuseColor.a == 0.0) discard;
        #else
          if (diffuseColor.a < cut) discard;
        #endif
        }
      #endif`).replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
      #if defined( DOUBLE_SIDED ) && ! defined( FLAT_SHADED )
        normal *= faceDirection; nonPerturbedNormal = normal; /* a leaf card is lit by where it sits in the crown, whichever of its faces is seen */
      #endif`).replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
      #if NUM_DIR_LIGHTS > 0
      { vec3 tL = directionalLights[ 0 ].direction; vec3 tV = normalize( vViewPosition );
        float tBack = pow( clamp( dot( tV, - tL ), 0.0, 1.0 ), 3.0 ), tFar = clamp( 0.4 - dot( normal, tL ) * 0.6, 0.0, 1.0 );
        vec3 tSun = mix( gSunRaw, gSunLit, 0.5 ); /* the sun through the leaves: the far side of a crown glows, most of all when you look towards the light */
        reflectedLight.directDiffuse += tSun * diffuseColor.rgb * vec3( 1.12, 1.08, 0.58 ) * RECIPROCAL_PI * ( 0.3 * tFar + 0.4 * tBack * tFar ) * vLeafK;
      }
      #endif`);
    }
    sh.fragmentShader = f;
  };
  m.customProgramCacheKey = () => 'tree-' + key;
  return m;
}

/* ---------------- canvas textures ---------------- */
export function mkCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
export function toTex(c, { srgb = true, rep = false, flipY = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.flipY = flipY; t.anisotropy = ANI; t.needsUpdate = true; return t;
}
export function noiseCanvas(size, P, oct, fn) {
  const c = mkCanvas(size, size), g = c.getContext('2d'), im = g.createImageData(size, size), d = im.data;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const n = fbmP(x / size * P, y / size * P, P, oct);
    const [r, gg, b, a] = fn(n, x, y);
    const i = (y * size + x) * 4; d[i] = r; d[i + 1] = gg; d[i + 2] = b; d[i + 3] = a ?? 255;
  }
  g.putImageData(im, 0, 0); return c;
}
const TEXCACHE = {};
export function tex(name) { if (!TEXCACHE[name]) TEXCACHE[name] = TEXGEN[name](); return TEXCACHE[name]; }
export const isCached = (t) => Object.values(TEXCACHE).includes(t);
const FACADES = {};
function facade(kind) { if (!FACADES[kind]) FACADES[kind] = wallTex(kind); return FACADES[kind]; }
// where the glass really is on a facade: for a point on a wall (u along the wall in metres as the shader measures it, v metres above the building's base)
// returns the window drawn in that bay — centre, width and height in the same metres — or null where the wall is blind
const WINBOX = {};
export function facadeWindow(kind, style, u, v) {
  const F = facade(kind === 'night' ? 'night' : kind); let T = WINBOX[kind];
  if (!T) { T = WINBOX[kind] = []; const c = F.dc, Wt = c.width, Ht = c.height, D = c.getContext('2d').getImageData(0, 0, Wt, Ht).data, cw = Wt / 8, ch = Ht / 4;
    for (let st = 0; st < 4; st++) for (let cj = 0; cj < 2; cj++) for (let ci = 0; ci < 4; ci++) { const px0 = (st % 2) * Wt / 2 + ci * cw, vb = 0.5 - Math.floor(st / 2) * 0.5 + cj * 0.25; let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1; // the atlas is flipped: v grows upwards, canvas rows downwards
        for (let y = 0; y < ch; y += 2) { const row = Math.round((1 - vb) * Ht - 1 - y); if (row < 0 || row >= Ht) continue; for (let x = 0; x < cw; x += 2) if (D[(row * Wt + px0 + x) * 4] < 52) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
        T.push(x1 < 0 || (x1 - x0) < cw * 0.08 ? null : [x0 / cw, (x1 + 2) / cw, y0 / ch, (y1 + 2) / ch]); } }
  const bu = u / 16, bv = v / 6.4, fu = bu - Math.floor(bu), fv = bv - Math.floor(bv), ci = Math.min(3, Math.floor(fu * 4)), cj = Math.min(1, Math.floor(fv * 2)), b = T[(Math.round(style) % 4) * 8 + cj * 4 + ci]; if (!b) return null;
  return { u: (Math.floor(bu) + (ci + (b[0] + b[1]) / 2) / 4) * 16, v: (Math.floor(bv) + (cj + (b[2] + b[3]) / 2) / 2) * 6.4, w: (b[1] - b[0]) * 4, h: (b[3] - b[2]) * 3.2 };
}
let BARK = null;
function barkPair() { // furrowed bark that tiles both ways, with the relief to go with it; grey-brown, each species tints it
  if (BARK) return BARK;
  const Wd = 256, Ht = 512, hs = new Float32Array(Wd * Ht), wrap = (i, p) => ((i % p) + p) % p;
  const vnp = (x, y, px, py) => { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), x0 = wrap(xi, px), x1 = wrap(xi + 1, px), y0 = wrap(yi, py), y1 = wrap(yi + 1, py), a = h2(x0, y0), b = h2(x1, y0), c = h2(x0, y1), d = h2(x1, y1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; };
  for (let y = 0; y < Ht; y++) for (let x = 0; x < Wd; x++) { const u = x / Wd, v = y / Ht;
    const wob = (vnp(u * 5, v * 6, 5, 6) - 0.5) * 0.9, n = 0.6 * vnp(u * 11 + wob, v * 3, 11, 3) + 0.28 * vnp(u * 22 + wob * 2, v * 7 + 3.3, 22, 7) + 0.12 * vnp(u * 44, v * 15 + 1.7, 44, 15);
    const plate = sstep(0.02, 0.3, Math.abs(2 * n - 1) * 1.6), crack = 1 - 0.55 * (1 - sstep(0.0, 0.11, Math.abs(2 * vnp(u * 6 + 9.1, v * 17, 6, 17) - 1))) * (0.4 + 0.6 * vnp(u * 3, v * 5 + 4, 3, 5));
    const grain = vnp(u * 60, v * 34, 60, 34) * 0.6 + vnp(u * 120 + 5, v * 90, 120, 90) * 0.4; hs[y * Wd + x] = clamp(plate * crack * (0.72 + 0.28 * grain), 0, 1); }
  const c = mkCanvas(Wd, Ht), g = c.getContext('2d'), im = g.createImageData(Wd, Ht), d = im.data, cn = mkCanvas(Wd, Ht), gn = cn.getContext('2d'), imn = gn.createImageData(Wd, Ht), dn = imn.data;
  for (let y = 0; y < Ht; y++) for (let x = 0; x < Wd; x++) { const i = y * Wd + x, h = hs[i], v = 92 + 150 * h, j = i * 4; d[j] = v; d[j + 1] = v * 0.94; d[j + 2] = v * 0.86; d[j + 3] = 255;
    const nx = (hs[y * Wd + wrap(x - 1, Wd)] - hs[y * Wd + wrap(x + 1, Wd)]) * 2.6, ny = (hs[wrap(y - 1, Ht) * Wd + x] - hs[wrap(y + 1, Ht) * Wd + x]) * 2.6, l = Math.hypot(nx, ny, 1); dn[j] = (nx / l * 0.5 + 0.5) * 255; dn[j + 1] = (ny / l * 0.5 + 0.5) * 255; dn[j + 2] = (1 / l * 0.5 + 0.5) * 255; dn[j + 3] = 255; }
  g.putImageData(im, 0, 0); gn.putImageData(imn, 0, 0);
  return (BARK = { map: toTex(c, { rep: true }), nrm: toTex(cn, { srgb: false, rep: true }) });
}
const TEXGEN = {
  detail() { const c = noiseCanvas(256, 8, 5, (n) => { const v = clamp(128 + (n - 0.5) * 300 + (Math.random() - 0.5) * 50, 0, 255); return [v, v, v]; }); return toTex(c, { srgb: false, rep: true }); },
  olive() { const c = noiseCanvas(128, 4, 4, (n) => { const v = 200 + (n - 0.5) * 90 + (Math.random() - 0.5) * 20; return [v, v, v]; }); return toTex(c, { rep: true }); },
  plaster() { const c = noiseCanvas(256, 8, 5, (n) => { const v = 215 + (n - 0.5) * 70 + (Math.random() - 0.5) * 14; return [v, v * 0.97, v * 0.92]; }); return toTex(c, { rep: true }); },
  concrete() {
    const c = noiseCanvas(256, 8, 5, (n) => { const v = 175 + (n - 0.5) * 110 + (Math.random() - 0.5) * 40; return [v, v * 0.97, v * 0.93]; });
    const g = c.getContext('2d'); g.strokeStyle = 'rgba(40,36,30,0.35)';
    for (let i = 0; i < 14; i++) { g.lineWidth = rr(0.6, 2); g.beginPath(); let x = rr(0, 256), y = rr(0, 256); g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += rr(-30, 30); y += rr(-30, 30); g.lineTo(x, y); } g.stroke(); }
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(${pick(['70,60,50', '120,110,95', '40,40,40', '150,95,60'])},${rr(0.15, 0.4)})`; g.fillRect(rr(0, 256), rr(0, 256), rr(2, 12), rr(2, 10)); }
    return toTex(c, { rep: true });
  },
  rubble() {
    const c = noiseCanvas(256, 16, 4, (n, x, y) => { const v = 150 + (n - 0.5) * 160 + (Math.random() - 0.5) * 70; return [v, v * 0.95, v * 0.88]; });
    const g = c.getContext('2d');
    for (let i = 0; i < 260; i++) { const s = rr(2, 14); g.fillStyle = `rgba(${pick(['60,55,48', '190,180,165', '120,110,95', '95,80,65', '30,30,30', '170,150,120'])},${rr(0.4, 0.9)})`; g.save(); g.translate(rr(0, 256), rr(0, 256)); g.rotate(rr(0, 3)); g.fillRect(-s / 2, -s / 2, s, s * rr(0.4, 1)); g.restore(); }
    g.strokeStyle = 'rgba(80,60,40,0.6)'; for (let i = 0; i < 12; i++) { g.lineWidth = rr(1, 2.5); g.beginPath(); g.moveTo(rr(0, 256), rr(0, 256)); g.lineTo(rr(0, 256), rr(0, 256)); g.stroke(); }
    return toTex(c, { rep: true });
  },
  scorch() {
    const c = mkCanvas(256, 256), g = c.getContext('2d');
    for (let i = 0; i < 40; i++) { const a = rr(0, 6.28), d = rr(0, 50), x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d, r = rr(30, 90); const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(18,15,12,0.22)'); gr.addColorStop(1, 'rgba(18,15,12,0)'); g.fillStyle = gr; g.fillRect(0, 0, 256, 256); }
    for (let i = 0; i < 60; i++) { const a = rr(0, 6.28), d = rr(40, 120); g.strokeStyle = `rgba(20,16,12,${rr(0.1, 0.3)})`; g.lineWidth = rr(1, 4); g.beginPath(); g.moveTo(128 + Math.cos(a) * 20, 128 + Math.sin(a) * 20); g.lineTo(128 + Math.cos(a) * d, 128 + Math.sin(a) * d); g.stroke(); }
    const im = g.getImageData(0, 0, 256, 256); for (let i = 0; i < im.data.length; i += 4) { const x = (i / 4) % 256 - 128, y = Math.floor(i / 1024) - 128, r = Math.hypot(x, y) / 128; im.data[i + 3] *= clamp(1.25 - r, 0, 1); }
    g.putImageData(im, 0, 0); return toTex(c);
  },
  waterN() {
    const S = 256, P = 8; const hgt = new Float32Array(S * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) hgt[y * S + x] = fbmP(x / S * P, y / S * P, P, 4);
    const c = mkCanvas(S, S), g = c.getContext('2d'), im = g.createImageData(S, S), d = im.data;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const hx = hgt[y * S + (x + 1) % S] - hgt[y * S + (x - 1 + S) % S], hy = hgt[((y + 1) % S) * S + x] - hgt[((y - 1 + S) % S) * S + x];
      const nx = -hx * 6, ny = -hy * 6, nz = 1, l = Math.hypot(nx, ny, nz), i = (y * S + x) * 4;
      d[i] = (nx / l * 0.5 + 0.5) * 255; d[i + 1] = (ny / l * 0.5 + 0.5) * 255; d[i + 2] = (nz / l * 0.5 + 0.5) * 255; d[i + 3] = 255;
    }
    g.putImageData(im, 0, 0); return toTex(c, { srgb: false, rep: true });
  },
  roof() {
    const c = noiseCanvas(256, 6, 5, (n) => { const v = 200 + (n - 0.5) * 70 + (Math.random() - 0.5) * 18; return [v, v * 0.985, v * 0.95]; });
    const g = c.getContext('2d');
    for (let i = 0; i < 22; i++) { g.fillStyle = `rgba(60,55,45,${rr(0.05, 0.2)})`; g.beginPath(); g.ellipse(rr(0, 256), rr(0, 256), rr(4, 24), rr(3, 14), rr(0, 3), 0, 7); g.fill(); }
    g.strokeStyle = 'rgba(80,70,60,0.25)'; g.lineWidth = 1; for (let k = 0; k < 256; k += 32) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k, 256); g.stroke(); g.beginPath(); g.moveTo(0, k); g.lineTo(256, k); g.stroke(); }
    return toTex(c, { rep: true });
  },
  frond() {
    const c = mkCanvas(64, 256), g = c.getContext('2d');
    const wAt = (y) => { const t = 1 - y / 256; return 30 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.05 + 0.04)), 0.7); };
    g.fillStyle = '#4c5f2a'; g.beginPath(); g.moveTo(32, 256);
    for (let y = 256; y >= 0; y -= 4) g.lineTo(32 - wAt(y) * (y % 8 ? 1 : 0.62), y);
    for (let y = 0; y <= 256; y += 4) g.lineTo(32 + wAt(y) * (y % 8 ? 1 : 0.62), y);
    g.closePath(); g.fill();
    for (let y = 250; y > 4; y -= 3) { const len = wAt(y); for (const s of [-1, 1]) { const gr = 80 + Math.random() * 70; g.strokeStyle = `rgb(${gr * 0.62 | 0},${gr | 0},${gr * 0.34 | 0})`; g.lineWidth = 1.3; g.beginPath(); g.moveTo(32, y); g.lineTo(32 + s * len, y - len * 0.5); g.stroke(); } }
    g.strokeStyle = '#7a6d3c'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(32, 256); g.lineTo(32, 0); g.stroke();
    return toTex(c);
  },
  bark() { return barkPair().map; },
  leaf() { const c = noiseCanvas(256, 16, 4, (n) => { const v = 0.7 + 0.55 * n; const k = (0.86 + Math.random() * 0.28) * v; return [160 * k, 182 * k, 125 * k]; }); return toTex(c, { rep: true }); },
  atlas() {
    const S = 512, T = 256, c = mkCanvas(S, S), g = c.getContext('2d'), im = g.createImageData(S, S), d = im.data;
    for (let tile = 0; tile < 3; tile++) {
      const ox = (tile % 2) * T, oy = Math.floor(tile / 2) * T, P = 6 + tile * 2;
      for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
        const u = x / T - 0.5, v = y / T - 0.5, r = Math.hypot(u, v) * 2;
        const n = fbmP(x / T * P + tile * 3, y / T * P, P, 5), n2 = fbmP(x / T * P * 2 + 5, y / T * P * 2, P * 2, 3);
        let a;
        if (tile < 2) { const edge = 1 - sstep(0.35 + 0.35 * n, 1.0, r + (n2 - 0.5) * 0.35); a = clamp(edge * (0.55 + 0.75 * n), 0, 1); }
        else { const flame = 1 - sstep(0.15 + 0.45 * n, 0.95, r * (1 + (v + 0.5) * 0.3)); a = clamp(flame * (0.4 + 0.9 * n2), 0, 1); }
        const i = ((oy + y) * S + ox + x) * 4, sh = tile < 2 ? 200 + 55 * n2 : 255;
        d[i] = sh; d[i + 1] = sh; d[i + 2] = sh; d[i + 3] = a * 255;
      }
    }
    g.putImageData(im, 0, 0);
    const gr = g.createRadialGradient(384, 384, 0, 384, 384, 124); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.15, 'rgba(255,255,255,0.75)'); gr.addColorStop(0.4, 'rgba(255,255,255,0.2)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(256, 256, 256, 256);
    return toTex(c, { srgb: false });
  },
  barkPalm() {
    const c = mkCanvas(64, 256), g = c.getContext('2d'); g.fillStyle = '#7d6b52'; g.fillRect(0, 0, 64, 256);
    for (let y = 0; y < 256; y += 9) { g.fillStyle = `rgba(${pick(['50,40,30', '140,120,95', '90,75,58'])},0.6)`; g.fillRect(0, y, 64, rr(2, 5)); for (let x = 0; x < 64; x += 8) { g.fillStyle = 'rgba(40,32,24,0.4)'; g.fillRect(x + rr(-2, 2), y + 2, 3, 5); } }
    return toTex(c, { rep: true });
  },
  barkN() { return barkPair().nrm; },
  leafAtlas() {
    // sixteen tiles of foliage, cut out by alpha: twig sprays with separate leaves for trees seen close, dense clumps for the same trees seen far.
    // rows: broad leaves, narrow leaves, small round leaves, then needles (spray, clump), a strip of bark and a bare twig
    const S = Q.ultra ? 2048 : Q.level === 'bassa' ? 512 : 1024, T = S / 4, c = mkCanvas(S, S), g = c.getContext('2d');
    let sd = 90421; const R = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; }, r2 = (a, b) => a + (b - a) * R(); /* its own dice: every tree is the same on every visit */
    const col = (k, w) => `rgb(${(54 + 56 * k + 26 * w) | 0},${(78 + 60 * k + 8 * w) | 0},${(35 + 33 * k - 8 * w) | 0})`, ncol = (k) => `rgb(${(30 + 42 * k) | 0},${(60 + 60 * k) | 0},${(36 + 34 * k) | 0})`;
    const leaf = (x, y, a, L, W, sh, k, w) => {
      g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.moveTo(0, 0);
      if (sh === 0) { g.bezierCurveTo(L * 0.22, -W * 0.68, L * 0.72, -W * 0.52, L, 0); g.bezierCurveTo(L * 0.72, W * 0.52, L * 0.22, W * 0.68, 0, 0); }
      else if (sh === 1) { g.bezierCurveTo(L * 0.3, -W * 0.6, L * 0.75, -W * 0.34, L, 0); g.bezierCurveTo(L * 0.75, W * 0.34, L * 0.3, W * 0.6, 0, 0); }
      else { g.bezierCurveTo(L * 0.02, -W * 0.85, L * 0.62, -W * 0.7, L, 0); g.bezierCurveTo(L * 0.62, W * 0.7, L * 0.02, W * 0.85, 0, 0); }
      g.fillStyle = col(k, w); g.fill();
      g.save(); g.clip(); g.fillStyle = 'rgba(8,22,4,0.17)'; g.fillRect(0, 0, L, W); g.restore(); /* half the blade a shade darker: it reads as folded along the rib */
      g.strokeStyle = `rgba(214,232,158,${0.2 + 0.22 * k})`; g.lineWidth = Math.max(L * 0.04, 0.7 / T); g.beginPath(); g.moveTo(0, 0); g.lineTo(L * 0.92, 0); g.stroke();
      g.restore();
    };
    const twig = (x, y, a, len, w, depth, P, dk) => {
      const n = Math.max(2, Math.round(len / P.gap)), pts = []; let px = x, py = y, pa = a;
      for (let i = 0; i <= n; i++) { pts.push([px, py, pa]); pa += r2(-0.13, 0.13) + (P.curl || 0); px += Math.cos(pa) * len / n; py += Math.sin(pa) * len / n; }
      g.strokeStyle = P.bare ? `rgb(${(96 + r2(-14, 14)) | 0},${(80 + r2(-10, 10)) | 0},${(62 + r2(-8, 8)) | 0})` : 'rgb(82,64,44)'; g.lineCap = 'round'; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); for (const q of pts) g.lineTo(q[0], q[1]); g.stroke();
      if (depth > 0) for (let i = 1; i < n; i++) if (R() < P.branch) { const s = i % 2 ? 1 : -1; twig(pts[i][0], pts[i][1], pts[i][2] + s * r2(0.5, 0.95), len * r2(0.42, 0.64) * (1 - i / n * 0.45), w * 0.62, depth - 1, P, dk); }
      if (P.bare) return;
      for (let i = 1; i <= n; i++) { const q = pts[i], s = i % 2 ? 1 : -1, L = P.L * r2(0.75, 1.2), k = clamp(P.k0 + dk + r2(-0.24, 0.3), 0, 1), wm = R() < 0.1 ? r2(0.3, 1) : 0;
        leaf(q[0], q[1], q[2] + s * r2(0.5, 1.05), L, L * P.W, P.sh, k, wm); if (P.pair || R() < 0.35) leaf(q[0], q[1], q[2] - s * r2(0.5, 1.05), L * 0.9, L * P.W, P.sh, clamp(k + r2(-0.15, 0.15), 0, 1), 0); }
      const q = pts[n]; leaf(q[0], q[1], q[2] + r2(-0.2, 0.2), P.L * 1.1, P.L * 1.1 * P.W, P.sh, clamp(P.k0 + dk + 0.2, 0, 1), 0);
    };
    const needles = (x, y, a, len, w, dk) => { // a twig bristling with needles on both sides, shorter towards its tip
      const n = Math.max(3, Math.round(len / 0.0075)), ca = Math.cos(a), sa = Math.sin(a);
      g.strokeStyle = 'rgb(70,56,40)'; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(x + ca * len, y + sa * len); g.stroke();
      for (let i = 0; i <= n; i++) { const t = i / n, px = x + ca * len * t, py = y + sa * len * t, L = 0.03 * (1 - t * 0.45) * r2(0.8, 1.2);
        for (const s of [-1, 1]) { const na = a + s * r2(0.75, 1.05); g.strokeStyle = ncol(clamp(0.42 + dk + r2(-0.3, 0.36), 0, 1)); g.lineWidth = Math.max(0.0042, 1 / T); g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(na) * L, py + Math.sin(na) * L); g.stroke(); } }
    };
    const frond = (x, y, a, len, dk) => { const n = Math.round(len / 0.043); for (let i = n; i >= 1; i--) { const t = i / (n + 1), px = x + Math.cos(a) * len * t, py = y + Math.sin(a) * len * t, sl = len * 0.46 * (1.08 - t) + 0.02; for (const s of [-1, 1]) needles(px, py, a + s * r2(0.72, 0.95), sl * r2(0.85, 1.1), 0.004, dk + r2(-0.08, 0.08)); } needles(x, y, a, len, 0.007, dk + 0.1); };
    const tile = (cx, cy, fn) => { g.save(); g.beginPath(); g.rect(cx * T + 2, cy * T + 2, T - 4, T - 4); g.clip(); g.setTransform(T, 0, 0, T, cx * T, cy * T); fn(); g.restore(); g.setTransform(1, 0, 0, 1, 0, 0); };
    const ROWS = [{ L: 0.118, W: 0.5, sh: 0, gap: 0.062, k0: 0.52, branch: 0.85, pair: true }, { L: 0.124, W: 0.27, sh: 1, gap: 0.046, k0: 0.52, branch: 0.8, pair: true }, { L: 0.07, W: 0.82, sh: 2, gap: 0.04, k0: 0.56, branch: 0.9, pair: true }];
    ROWS.forEach((P, row) => {
      for (let cx = 0; cx < 2; cx++) tile(cx, row, () => { for (const a of [-0.42, 0.4]) twig(0.5 + a * 0.1, 0.955, -Math.PI / 2 + a + r2(-0.08, 0.08), 0.46, 0.011, 2, P, -0.34); twig(0.5 + r2(-0.03, 0.03), 0.955, -Math.PI / 2 + r2(-0.1, 0.1), 0.52, 0.012, 2, P, -0.18); twig(0.5, 0.955, -Math.PI / 2 + r2(-0.08, 0.08), 0.62, 0.014, 2, P, 0); });
      for (let cx = 2; cx < 4; cx++) tile(cx, row, () => {
        for (let pass = 0; pass < 2; pass++) { const n = pass ? 9 : 10, a0 = r2(0, 6.28); for (let j = 0; j < n; j++) twig(0.5 + r2(-0.08, 0.08), 0.5 + r2(-0.08, 0.08), a0 + j / n * 6.283 + r2(-0.25, 0.25), pass ? r2(0.26, 0.33) : r2(0.32, 0.39), 0.009, 1, P, pass ? 0 : -0.32); }
        for (let j = 0; j < 80; j++) { const a = r2(0, 6.283), d = Math.sqrt(R()) * 0.36, L = P.L * r2(0.8, 1.15); leaf(0.5 + Math.cos(a) * d, 0.5 + Math.sin(a) * d, r2(0, 6.283), L, L * P.W, P.sh, clamp(P.k0 + r2(-0.2, 0.36), 0, 1), R() < 0.08 ? r2(0.3, 1) : 0); } });
    });
    tile(0, 3, () => { frond(0.5, 0.96, -Math.PI / 2 + 0.03, 0.72, -0.26); frond(0.5, 0.96, -Math.PI / 2 - 0.02, 0.86, 0); });
    tile(1, 3, () => { for (let pass = 0; pass < 2; pass++) { const n = pass ? 6 : 7, a0 = r2(0, 6.28); for (let j = 0; j < n; j++) frond(0.5 + r2(-0.05, 0.05), 0.5 + r2(-0.05, 0.05), a0 + j / n * 6.283 + r2(-0.2, 0.2), pass ? r2(0.3, 0.36) : r2(0.36, 0.43), pass ? 0 : -0.3); } });
    tile(2, 3, () => { g.fillStyle = 'rgb(126,108,88)'; g.fillRect(0, 0, 1, 1); for (let i = 0; i < 90; i++) { const x = R(), k = r2(0, 1); g.strokeStyle = k < 0.5 ? `rgba(52,42,32,${r2(0.35, 0.8)})` : `rgba(176,158,134,${r2(0.2, 0.5)})`; g.lineWidth = r2(0.006, 0.02); g.beginPath(); let y = r2(-0.2, 0.9), xx = x; g.moveTo(xx, y); for (let j = 0; j < 5; j++) { y += r2(0.05, 0.14); xx += r2(-0.012, 0.012); g.lineTo(xx, y); } g.stroke(); } });
    tile(3, 3, () => { const P = { gap: 0.08, branch: 0.9, bare: true }; twig(0.5, 0.955, -Math.PI / 2 - 0.05, 0.56, 0.013, 2, P, 0); twig(0.5, 0.955, -Math.PI / 2 + 0.2, 0.44, 0.011, 2, P, 0); });
    // nothing under the cut-out may be black: where the canvas is empty the colour of the nearest foliage is written under zero alpha, so small copies of the texture keep green edges
    const im = g.getImageData(0, 0, S, S), d = im.data;
    for (let ty = 0; ty < 4; ty++) for (let tx = 0; tx < 4; tx++) { const f = ty === 3 ? (tx < 2 ? [50, 88, 52] : [96, 80, 62]) : [100, 134, 58];
      for (let y = ty * T; y < (ty + 1) * T; y++) for (let x = tx * T; x < (tx + 1) * T; x++) { const i = (y * S + x) * 4, a = d[i + 3]; if (a < 250) { const k = a / 255; d[i] = d[i] * k + f[0] * (1 - k); d[i + 1] = d[i + 1] * k + f[1] * (1 - k); d[i + 2] = d[i + 2] * k + f[2] * (1 - k); } } }
    const t = new THREE.DataTexture(new Uint8Array(d.buffer), S, S, THREE.RGBAFormat); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = ANI; t.needsUpdate = true; return t;
  },
  litter() { // leaves and twigs fallen on the ground, thick in the middle and thinning out
    const S = 512, c = mkCanvas(S, S), g = c.getContext('2d'); let sd = 733; const R = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
    for (let i = 0; i < 2300; i++) { const a = R() * 6.283, d = Math.pow(R(), 0.8) * 240, x = 256 + Math.cos(a) * d, y = 256 + Math.sin(a) * d, L = 2.6 + R() * 3.2, k = 0.5 + R() * 0.6, br = R() < 0.22, pale = R() < 0.2;
      g.save(); g.translate(x, y); g.rotate(R() * 6.283); g.globalAlpha = Math.min(1, (1 - d / 250) * 1.5 + 0.08); g.fillStyle = br ? `rgb(${(116 * k) | 0},${(92 * k) | 0},${(50 * k) | 0})` : pale ? `rgb(${(128 * k) | 0},${(150 * k) | 0},${(98 * k) | 0})` : `rgb(${(92 * k) | 0},${(128 * k) | 0},${(62 * k) | 0})`; g.beginPath(); g.ellipse(0, 0, L, L * 0.44, 0, 0, 7); g.fill(); g.restore(); }
    g.globalAlpha = 0.85; g.strokeStyle = 'rgb(74,58,40)'; for (let i = 0; i < 46; i++) { const a = R() * 6.283, d = R() * 190, x = 256 + Math.cos(a) * d, y = 256 + Math.sin(a) * d, b = R() * 6.283, L = 10 + R() * 30; g.lineWidth = 1 + R() * 1.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(b) * L, y + Math.sin(b) * L); if (R() < 0.5) g.lineTo(x + Math.cos(b) * L + Math.cos(b + 0.7) * L * 0.4, y + Math.sin(b) * L + Math.sin(b + 0.7) * L * 0.4); g.stroke(); }
    return toTex(c);
  },
  leaves() {
    // leaf cluster card: many small leaves with midribs, alpha cut-out
    const S = 512, c = mkCanvas(S, S), g = c.getContext('2d');
    for (let i = 0; i < 520; i++) {
      const a = rr(0, 6.283), rd = Math.sqrt(rnd()) * 210, x = 256 + Math.cos(a) * rd, y = 256 + Math.sin(a) * rd * 0.92;
      const L = rr(16, 30), Wd = L * rr(0.32, 0.45), ang = rr(0, 6.283), k = rr(0.55, 1.05);
      g.save(); g.translate(x, y); g.rotate(ang);
      g.fillStyle = `rgb(${(120 * k) | 0},${(150 * k) | 0},${(80 * k) | 0})`; g.beginPath(); g.ellipse(0, 0, L / 2, Wd / 2, 0, 0, 7); g.fill();
      g.strokeStyle = `rgba(40,55,25,0.5)`; g.lineWidth = 1; g.beginPath(); g.moveTo(-L / 2, 0); g.lineTo(L / 2, 0); g.stroke();
      g.fillStyle = 'rgba(255,255,230,0.12)'; g.beginPath(); g.ellipse(-L * 0.1, -Wd * 0.15, L * 0.3, Wd * 0.2, 0, 0, 7); g.fill();
      g.restore();
    }
    g.strokeStyle = 'rgba(80,60,40,0.9)'; g.lineWidth = 3; for (let i = 0; i < 9; i++) { g.beginPath(); g.moveTo(256, 256); const a = rr(0, 6.283); g.quadraticCurveTo(256 + Math.cos(a) * 80, 256 + Math.sin(a) * 60, 256 + Math.cos(a + 0.3) * 170, 256 + Math.sin(a + 0.3) * 150); g.stroke(); }
    return toTex(c);
  },
  lamp() { const c = mkCanvas(128, 128), g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.1, 'rgba(255,255,255,0.8)'); gr.addColorStop(0.32, 'rgba(255,255,255,0.3)'); gr.addColorStop(0.65, 'rgba(255,255,255,0.08)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return toTex(c); }, // a plain soft disc of light: the colour comes from the lamp
  glow() {
    const c = mkCanvas(128, 128), g = c.getContext('2d');
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.12, 'rgba(255,230,200,0.95)'); gr.addColorStop(0.3, 'rgba(255,120,60,0.45)'); gr.addColorStop(1, 'rgba(255,60,20,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    g.globalCompositeOperation = 'lighter'; g.fillStyle = 'rgba(255,200,170,0.35)'; g.fillRect(0, 62, 128, 4);
    return toTex(c);
  },
  wallNightEm() { return facade('nightEm').a; },
};
// facade atlases: 2x2 styles, each 1024x512 = 16m x 6.4m (4 x 2 bays of 4m x 3.2m). albedo (a) + data (d: R roughness, G relief)
function wallTex(kind) {
  const mud = kind === 'mud', night = kind === 'night' || kind === 'nightEm', emis = kind === 'nightEm';
  const Wt = 2048, Ht = 1024;
  const c = mkCanvas(Wt, Ht), g = c.getContext('2d'), dc = mkCanvas(Wt, Ht), d = dc.getContext('2d');
  d.fillStyle = mud ? 'rgb(245,150,0)' : 'rgb(232,150,0)'; d.fillRect(0, 0, Wt, Ht);
  if (emis) { g.fillStyle = '#000'; g.fillRect(0, 0, Wt, Ht); }
  else {
    const n = noiseCanvas(256, 8, 5, (v) => { const k = (mud ? 182 : 212) + (v - 0.5) * (mud ? 95 : 60) + (Math.random() - 0.5) * (mud ? 34 : 12); return night ? [k * 0.5, k * 0.5, k * 0.52] : [k, k * 0.97, k * 0.92]; });
    for (let x = 0; x < Wt; x += 512) for (let y = 0; y < Ht; y += 512) g.drawImage(n, x, y, 512, 512);
    for (let i = 0; i < 70; i++) { const x = rr(0, Wt), y = rr(0, Ht); const gr = g.createLinearGradient(0, y, 0, y + rr(60, 220)); gr.addColorStop(0, 'rgba(70,58,45,0.16)'); gr.addColorStop(1, 'rgba(70,58,45,0)'); g.fillStyle = gr; g.fillRect(x, y, rr(6, 34), 220); }
  }
  for (let s = 0; s < 4; s++) drawStyle(g, d, (s % 2) * 1024, Math.floor(s / 2) * 512, mud, night, emis, s);
  return { a: toTex(c, { rep: true }), d: toTex(dc, { rep: true, srgb: false }), dc };
}
function drawStyle(g, d, ox, oy, mud, night, emis, style) {
  const SH = ['#3f6f5a', '#3a5f8a', '#6a4a30', '#8a3a2a'][style];
  for (let by = 0; by < 2; by++) for (let bx = 0; bx < 4; bx++) {
    const x0 = ox + bx * 256, y0 = oy + by * 256, bay = by * 4 + bx;
    const lit = h2(bx * 7 + 3 + style * 31, by * 11 + 1) > 0.42, warm = h2(bx + style, by + 5) > 0.3 ? '#ffc683' : '#cfe0ff';
    const glassCol = mud ? '#2e2620' : night ? '#0a0a0c' : '#1f2328';
    const win = (X, Y, Wd, Hd, frame = true, arch = false) => {
      d.fillStyle = 'rgb(200,215,0)'; d.fillRect(x0 + X - 7, y0 + Y - 7, Wd + 14, Hd + 14);
      d.fillStyle = 'rgb(30,20,0)'; d.fillRect(x0 + X, y0 + Y, Wd, Hd);
      if (arch) { d.beginPath(); d.arc(x0 + X + Wd / 2, y0 + Y, Wd / 2, Math.PI, 0); d.fill(); }
      if (emis) { if (lit) { g.fillStyle = warm; g.fillRect(x0 + X, y0 + Y, Wd, Hd); if (arch) { g.beginPath(); g.arc(x0 + X + Wd / 2, y0 + Y, Wd / 2, Math.PI, 0); g.fill(); } } return; }
      g.fillStyle = 'rgba(255,255,255,0.16)'; g.fillRect(x0 + X - 7, y0 + Y - 7, Wd + 14, 7);
      g.fillStyle = glassCol; g.fillRect(x0 + X, y0 + Y, Wd, Hd);
      if (arch) { g.beginPath(); g.arc(x0 + X + Wd / 2, y0 + Y, Wd / 2, Math.PI, 0); g.fill(); g.strokeStyle = 'rgba(255,255,255,0.25)'; g.lineWidth = 5; g.beginPath(); g.arc(x0 + X + Wd / 2, y0 + Y, Wd / 2 + 6, Math.PI, 0); g.stroke(); }
      if (!night && !mud) { g.fillStyle = 'rgba(150,175,195,0.18)'; g.fillRect(x0 + X, y0 + Y, Wd, Hd * 0.5); g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(x0 + X + Wd / 2 - 2, y0 + Y, 4, Hd); g.fillRect(x0 + X, y0 + Y + Hd * 0.4, Wd, 3); }
      if (frame) { g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(x0 + X - 8, y0 + Y + Hd + 7, Wd + 16, 8); d.fillStyle = 'rgb(225,240,0)'; d.fillRect(x0 + X - 10, y0 + Y + Hd + 6, Wd + 20, 9); const gr = g.createLinearGradient(0, y0 + Y + Hd, 0, y0 + Y + Hd + 70); gr.addColorStop(0, 'rgba(60,50,40,0.28)'); gr.addColorStop(1, 'rgba(60,50,40,0)'); g.fillStyle = gr; g.fillRect(x0 + X + 6, y0 + Y + Hd, Wd - 12, 70); for (let k = 0; k < 7; k++) { const sx = x0 + X - 6 + Math.random() * (Wd + 8), L = 26 + Math.random() * 74, w = 2 + Math.random() * 5; const g2 = g.createLinearGradient(0, y0 + Y + Hd + 14, 0, y0 + Y + Hd + 14 + L); g2.addColorStop(0, 'rgba(48,40,32,0.34)'); g2.addColorStop(1, 'rgba(48,40,32,0)'); g.fillStyle = g2; g.fillRect(sx, y0 + Y + Hd + 14, w, Math.min(L, 250 - Y - Hd - 14)); } }
    };
    const shutters = (X, Y, Wd, Hd) => { if (emis) return; for (const sx of [X - Wd * 0.42 - 6, X + Wd + 6]) { g.fillStyle = SH; g.fillRect(x0 + sx, y0 + Y, Wd * 0.42, Hd); g.fillStyle = 'rgba(0,0,0,0.25)'; for (let k = 6; k < Hd; k += 9) g.fillRect(x0 + sx + 3, y0 + Y + k, Wd * 0.42 - 6, 3); d.fillStyle = 'rgb(170,210,0)'; d.fillRect(x0 + sx, y0 + Y, Wd * 0.42, Hd); } };
    const slab = () => { if (emis) return; g.fillStyle = 'rgba(70,60,50,0.22)'; g.fillRect(x0, y0 + 242, 256, 14); d.fillStyle = 'rgb(240,190,0)'; d.fillRect(x0, y0 + 242, 256, 14); };
    if (mud) {
      if (style === 3 && !emis) { g.strokeStyle = 'rgba(70,55,40,0.35)'; g.lineWidth = 2; for (let y = 8; y < 256; y += 16) { g.beginPath(); g.moveTo(x0, y0 + y); g.lineTo(x0 + 256, y0 + y); g.stroke(); for (let x = (y / 16 % 2) * 24; x < 256; x += 48) { g.beginPath(); g.moveTo(x0 + x, y0 + y); g.lineTo(x0 + x, y0 + y + 16); g.stroke(); } } }
      if (style === 2 && !emis) { g.fillStyle = 'rgba(230,220,200,0.45)'; g.fillRect(x0 + rr(0, 120), y0 + rr(0, 120), rr(60, 140), rr(50, 120)); }
      const t = [[9, 9, 7, 9, 9, 6, 9, 9], [6, 9, 6, 9, 9, 6, 9, 6], [9, 7, 9, 9, 6, 9, 9, 9], [9, 6, 9, 7, 9, 9, 6, 9]][style][bay];
      if (t === 6) { win(108, 96, 40, 40, false); if (!emis) { g.fillStyle = '#5a4430'; g.fillRect(x0 + 100, y0 + 88, 56, 8); } }
      else if (t === 7) { win(96, 120, 64, 136, false); if (!emis && style === 2) { g.fillStyle = '#3a6a9a'; g.fillRect(x0 + 96, y0 + 120, 64, 136); } }
      continue;
    }
    if (style === 0) {
      slab(); const t = [0, 2, 1, 0, 3, 0, 4, 1][bay];
      if (t === 0) win(78, 62, 100, 120);
      else if (t === 1) { win(40, 80, 60, 90); win(156, 80, 60, 90); }
      else if (t === 2) { if (!emis) { g.fillStyle = 'rgba(128,128,124,0.95)'; g.fillRect(x0 + 150, y0 + 70, 56, 40); g.fillStyle = 'rgba(40,40,40,0.6)'; for (let k = 0; k < 6; k++) g.fillRect(x0 + 156, y0 + 76 + k * 5, 44, 2); d.fillStyle = 'rgb(160,255,0)'; d.fillRect(x0 + 150, y0 + 70, 56, 40); } win(40, 70, 70, 100); }
      else if (t === 3) { d.fillStyle = 'rgb(110,60,0)'; d.fillRect(x0 + 24, y0 + 60, 208, 170); if (!emis) { g.fillStyle = '#4b4a47'; g.fillRect(x0 + 24, y0 + 60, 208, 170); g.fillStyle = 'rgba(255,255,255,0.1)'; for (let k = 0; k < 170; k += 10) { g.fillRect(x0 + 24, y0 + 60 + k, 208, 3); d.fillStyle = 'rgb(110,90,0)'; d.fillRect(x0 + 24, y0 + 60 + k, 208, 3); } } else if (lit) { g.fillStyle = '#ffd59a'; g.fillRect(x0 + 24, y0 + 60, 208, 170); } }
      else if (t === 4) { win(60, 40, 136, 150, false); if (!emis) { g.fillStyle = 'rgba(30,28,26,0.6)'; g.fillRect(x0 + 40, y0 + 186, 176, 14); d.fillStyle = 'rgb(200,255,0)'; d.fillRect(x0 + 40, y0 + 186, 176, 14); g.fillStyle = 'rgba(30,28,26,0.45)'; for (let k = 0; k < 9; k++) { g.fillRect(x0 + 44 + k * 20, y0 + 150, 4, 36); d.fillRect(x0 + 44 + k * 20, y0 + 150, 4, 36); } } }
    } else if (style === 1) {
      if (!emis) { g.fillStyle = 'rgba(240,232,215,0.55)'; g.fillRect(x0, y0 + 236, 256, 20); d.fillStyle = 'rgb(230,205,0)'; d.fillRect(x0, y0 + 236, 256, 20); g.fillStyle = 'rgba(240,232,215,0.4)'; g.fillRect(x0, y0 + 4, 256, 8); }
      win(88, 86, 80, 112, true, true); shutters(88, 50, 80, 148);
      if (bay % 3 === 1 && !emis) { g.fillStyle = 'rgba(25,25,25,0.7)'; g.fillRect(x0 + 60, y0 + 196, 136, 6); for (let k = 0; k < 9; k++) g.fillRect(x0 + 62 + k * 16, y0 + 170, 3, 28); d.fillStyle = 'rgb(200,255,0)'; d.fillRect(x0 + 58, y0 + 194, 140, 10); }
    } else if (style === 2) {
      if (!emis) { g.fillStyle = 'rgba(90,90,92,0.25)'; g.fillRect(x0, y0 + 228, 256, 28); d.fillStyle = 'rgb(220,200,0)'; d.fillRect(x0, y0 + 228, 256, 28); g.strokeStyle = 'rgba(60,60,60,0.3)'; g.lineWidth = 2; g.strokeRect(x0 + 1, y0 + 1, 254, 254); }
      win(0, 70, 256, 110, false);
      if (!emis) { g.fillStyle = 'rgba(120,130,140,0.9)'; for (let k = 0; k <= 256; k += 64) { g.fillRect(x0 + k - 3, y0 + 70, 6, 110); d.fillStyle = 'rgb(160,240,0)'; d.fillRect(x0 + k - 3, y0 + 70, 6, 110); } g.fillStyle = 'rgba(200,215,230,0.15)'; g.fillRect(x0, y0 + 70, 256, 40); }
    } else {
      if (!emis) { for (let i = 0; i < 3; i++) { g.fillStyle = `rgba(${pick(['150,90,60', '120,80,55', '170,110,80'])},0.35)`; const bx = rr(0, 200), byy = rr(0, 200); g.fillRect(x0 + bx, y0 + byy, rr(20, 60), rr(14, 40)); } g.strokeStyle = 'rgba(50,40,30,0.4)'; g.lineWidth = 1.5; g.beginPath(); let cx = x0 + rr(0, 256), cy = y0 + rr(0, 100); g.moveTo(cx, cy); for (let k = 0; k < 6; k++) { cx += rr(-20, 20); cy += rr(10, 30); g.lineTo(cx, cy); } g.stroke(); }
      if (bay === 1 || bay === 6) { win(98, 110, 60, 140, false); if (!emis) { g.fillStyle = '#5a3e28'; g.fillRect(x0 + 98, y0 + 110, 60, 140); g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(x0 + 104, y0 + 116, 22, 60); g.fillRect(x0 + 130, y0 + 116, 22, 60); } }
      else { win(100, 80, 56, 72); if (!emis) { g.strokeStyle = '#6a4a30'; g.lineWidth = 6; g.strokeRect(x0 + 97, y0 + 77, 62, 78); } }
    }
  }
}
export function windowEmissive() { return tex('wallNightEm'); }

/* ---------------- materials ---------------- */
// buildings: facade from building-local height (attribute aBase), PBR relief & glossy glass, base ambient occlusion
// screen-space reflections for water and puddles: they look up last frame's finished image and depth along the mirrored ray,
// so the far bank, burning buildings, explosions and the real clouds show up in the water. Falls back to the sky colour.
export const SSRU = { c: { value: null }, z: { value: null }, vp: { value: new THREE.Matrix4() }, on: { value: 0 } }, WET = { value: 0 };
export const SSR_GLSL = `uniform sampler2D tRC, tRZ; uniform mat4 uRVP; uniform float uROn;
vec3 ssr(vec3 wp, vec3 R, vec3 sky){
  if (uROn < 0.5) return sky;
  float t = 3.0, zs = 0.0; vec2 uv = vec2(-1.0); bool hit = false;
  for (int i = 0; i < 10; i++) { vec4 c = uRVP * vec4(wp + R * t, 1.0); if (c.w <= 0.0) break; vec2 u = c.xy / c.w * 0.5 + 0.5; if (u.x < 0.0 || u.x > 1.0 || u.y < 0.0 || u.y > 1.0) break;
    uv = u; zs = texture2D(tRZ, u).g; if (zs < c.w - 0.5 && c.w - zs < t * 0.6 + 6.0) { hit = true; break; } t *= 1.7; }
  if (uv.x < 0.0) return sky;
  float e = smoothstep(0.0, 0.08, uv.x) * smoothstep(1.0, 0.92, uv.x) * smoothstep(0.0, 0.08, uv.y) * smoothstep(1.0, 0.92, uv.y);
  if (hit) return mix(sky, min(texture2D(tRC, uv).rgb, vec3(12.0)), e * 0.9);
  return zs > 5.0e4 ? mix(sky, min(texture2D(tRC, uv).rgb, vec3(12.0)), e * 0.6) : sky; // the ray ended on open sky: mirror the real clouds
}`;
export const ssrUniforms = () => ({ tRC: SSRU.c, tRZ: SSRU.z, uRVP: SSRU.vp, uROn: SSRU.on });
export const SKYU = { top: { value: new THREE.Color(0.3, 0.5, 0.8) }, hor: { value: new THREE.Color(0.8, 0.85, 0.87) }, sun: { value: new V3(0, 1, 0) }, sunC: { value: new THREE.Color(1, 1, 1) } }; // what glass and water mirror
export const WINLIT = { value: 0 }; // how much of the town has its lamps on (0 by day, a little at dusk and dawn)
export function buildingMat({ kind = 'city', roof, em = null, emStr = 0, rough = 0.92, wallScale = [16, 6.4], roofScale = 12, cells = false }) {
  const F = facade(kind);
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: rough, metalness: 0 });
  if (cells) m.defines = { CELLS: '' }; if (kind === 'mud') (m.defines ||= {}).MUD = '';
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uLit: WINLIT, uSkyT: SKYU.top, uSkyH: SKYU.hor, uSunW: SKYU.sun, uSunCW: SKYU.sunC, uSnowB: SNOW, rubTex: { value: tex('rubble') }, wallTex: { value: F.a }, dataTex: { value: F.d }, roofTex: { value: roof }, emTex: { value: em || F.a }, emStr: { value: emStr }, wallScale: { value: new THREE.Vector2(...wallScale) }, roofScale: { value: roofScale } });
    sh.vertexShader = 'attribute float aBase; attribute float aStyle; varying vec3 vWP; varying vec3 vWN; varying float vLY; varying float vStyle; varying float vInt; varying float vDmg; varying float vCY; varying float vBl;\n#ifdef CELLS\nattribute float aExt; attribute float aDmg;\n#else\nattribute vec4 aBlast;\n#endif\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vInt = 0.0; vDmg = 0.0; vCY = position.y; vBl = 0.0;
      #if ! defined( CELLS ) && defined( USE_INSTANCING )
        { float bw = 1.0 - aBlast.w; vBl = objectNormal.x > 0.5 ? aBlast.x : objectNormal.x < -0.5 ? aBlast.y : objectNormal.z > 0.5 ? aBlast.z : objectNormal.z < -0.5 ? bw : 0.4 * max(max(aBlast.x, aBlast.y), max(aBlast.z, bw)); } /* how hard a blast wave has hit this face of the building (the fourth is stored upside down, so a mesh without the numbers reads as untouched) */
      #endif
      #ifdef CELLS
        float fb = objectNormal.x > 0.5 ? 1.0 : objectNormal.x < -0.5 ? 2.0 : objectNormal.y > 0.5 ? 4.0 : objectNormal.y < -0.5 ? 8.0 : objectNormal.z > 0.5 ? 16.0 : 32.0;
        vInt = mod(floor(aExt / fb + 0.01), 2.0) > 0.5 ? 0.0 : 1.0; vDmg = aDmg;
      #endif
      vec4 wp4 = vec4(transformed, 1.0); vec3 wn3 = objectNormal; float baseY = 0.0; vStyle = 0.0;
      #ifdef USE_INSTANCING
        wp4 = instanceMatrix * wp4; wn3 = mat3(instanceMatrix) * wn3; baseY = aBase; vStyle = aStyle;
      #endif
      vLY = wp4.y - baseY;
      vWP = (modelMatrix * wp4).xyz; vWN = normalize(mat3(modelMatrix) * wn3);`);
    sh.fragmentShader = 'float bH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); } float bN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(bH(i), bH(i + vec2(1.0, 0.0)), f.x), mix(bH(i + vec2(0.0, 1.0)), bH(i + vec2(1.0, 1.0)), f.x), f.y); }\nuniform vec3 uSkyT, uSkyH, uSunW, uSunCW; uniform float uLit; float gMask = 0.0, gRev = 0.0, gDrawn = 0.0, gRk = 0.0; vec2 gCell = vec2(0.0), gWuv = vec2(0.5); vec3 gRoom = vec3(0.5), gVts = vec3(0.0, 0.0, 1.0), gTu = vec3(1.0, 0.0, 0.0);\nuniform sampler2D wallTex, dataTex, roofTex, emTex, rubTex; uniform float uSnowB; uniform float emStr, roofScale; uniform vec2 wallScale; varying vec3 vWP; varying vec3 vWN; varying float vLY; varying float vStyle; varying float vInt; varying float vDmg; varying float vCY; varying float vBl;\n' +
      sh.fragmentShader.replace('#include <map_fragment>', `
        vec3 bn = normalize(vWN); vec2 buv = vec2(0.0); vec4 btex; vec4 bdat = vec4(0.94, 0.6, 0.0, 1.0); bool isWall = abs(bn.y) < 0.5;
        vec2 auv = vec2(0.0), agx = vec2(0.0), agy = vec2(0.0);
        if (!isWall) { btex = texture2D(roofTex, vWP.xz / roofScale);
          if (bn.y > 0.5) { vec2 rp = vWP.xz; float rf = length(fwidth(rp)), fineR = 1.0 - smoothstep(0.03, 0.15, rf), midR = 1.0 - smoothstep(0.1, 0.6, rf); // a flat roof: strips of felt with their seams, dark where water stands, a patch here and there
            float seam = step(fract(rp.x / 1.05), 0.025) * fineR, pool = smoothstep(0.55, 0.75, bN(rp * 0.22 + 4.0)) * midR, pat = step(0.86, bH(floor(rp / 2.4))) * step(0.15, fract(rp.x / 2.4)) * step(0.2, fract(rp.y / 2.4)) * midR;
            btex.rgb *= (1.0 - 0.25 * seam) * (1.0 - 0.22 * pool) * (1.0 + 0.2 * pat) * mix(1.0, 0.93 + 0.14 * bN(rp * 7.0), fineR); }
          if (bn.y > 0.5 && uSnowB > 0.0) btex.rgb = mix(btex.rgb, vec3(0.92, 0.94, 0.97), uSnowB * 0.9); }
        else {
          buv = (abs(bn.x) > 0.5 ? vec2(vWP.z * sign(bn.x), vLY) : vec2(-vWP.x * sign(bn.z), vLY)) / wallScale;
          float st = floor(vStyle + 0.05); vec2 tile = vec2(mod(st, 2.0) * 0.5, 0.5 - floor(st / 2.0) * 0.5); /* the whole part is the facade style, the tenths say what the wall is made of */ agx = dFdx(buv) * 0.5; agy = dFdy(buv) * 0.5;
          vec2 mg = min(vec2(0.2), abs(agx) + abs(agy) + vec2(0.6 / 2048.0, 0.6 / 1024.0)); auv = tile + clamp(fract(buv) * 0.5, mg, 0.5 - mg); // keep clear of the neighbouring style in the atlas: its windows used to bleed in as a thin line at every 16 m
          bdat = textureGrad(dataTex, auv, agx, agy);
          gTu = abs(bn.x) > 0.5 ? vec3(0.0, 0.0, sign(bn.x)) : vec3(-sign(bn.z), 0.0, 0.0);
          { vec3 Vw0 = normalize(vWP - cameraPosition); gVts = vec3(dot(Vw0, gTu), Vw0.y, max(-dot(Vw0, bn), 0.06)); } // the view ray in the wall's own axes: along it, up it, into it
          float foot = length(agx * 2.0 * wallScale) + length(agy * 2.0 * wallScale), rk = 1.0 - smoothstep(0.1, 0.3, foot); gRk = rk; // metres of wall under this pixel: the reveal only matters where it is wider than a pixel
          if (bdat.r < 0.3 && rk > 0.0) { // an opening: the glass sits a hand's width back in the wall, so from the side the jamb hides part of it and you see the sill from above
            vec2 sh = gVts.xy / gVts.z * 0.2 * rk / wallScale; vec2 b2 = buv + sh; vec2 a2 = tile + clamp(fract(b2) * 0.5, mg, 0.5 - mg); vec4 d2 = textureGrad(dataTex, a2, agx, agy);
            if (d2.r < 0.3) { buv = b2; auv = a2; bdat = d2; }
            else gRev = textureGrad(dataTex, tile + clamp(fract(buv + vec2(sh.x, 0.0)) * 0.5, mg, 0.5 - mg), agx, agy).r < 0.3 ? 2.0 : 1.0; // 1: the jamb, 2: sill or lintel
          }
          btex = textureGrad(wallTex, auv, agx, agy);
          if (gRev > 0.5) { btex.rgb = vec3(0.8, 0.78, 0.73) * (gRev > 1.5 && gVts.y > 0.0 ? 0.55 : 0.86); bdat = vec4(0.94, 0.6, 0.0, 1.0); }
          { float wk = texture2D(rubTex, vec2(buv.x * wallScale.x * 0.07, vLY * 0.004 + buv.x * 0.21)).g; btex.rgb *= 1.0 - 0.17 * smoothstep(0.3, 0.95, wk) * (1.0 - step(bdat.r, 0.3)); } // rain has run down the plaster for years
          { // What the wall is made of. The painted facade gives the openings, frames and shutters; the plain wall between them is drawn here, in metres, so it stays sharp close up:
            // plaster that has cracked and come away over the brick beneath, bare brick laid in courses, rough stone, concrete panels with stained joints, boards.
            float plain = (1.0 - smoothstep(0.012, 0.045, abs(bdat.g - 0.588))) * step(0.5, bdat.r) * (1.0 - step(0.5, gRev));
            if (plain > 0.01) {
              #if defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR )
                vec3 wvc = max(vColor.rgb, vec3(0.03));
              #else
                vec3 wvc = vec3(1.0);
              #endif
              float wm = floor(fract(vStyle) * 10.0 + 0.5), wu = buv.x * wallScale.x, wv = vLY, hb = fract(dot(wvc, vec3(12.9898, 78.233, 37.719)) * 43.7585), fine = 1.0 - smoothstep(0.015, 0.07, foot), mid = 1.0 - smoothstep(0.06, 0.3, foot);
              vec2 cp = vec2(wu, wv); vec3 base = btex.rgb, outc = base; float crk = 0.0;
              if (mid > 0.0) { float cz = bN(cp * 0.5 + hb * 31.0), cw = bN(cp * 1.9 + 5.0 + hb * 17.0), cj = (bN(cp * 6.5 + 3.0) - 0.5) * 0.2 + (bN(cp * 21.0) - 0.5) * 0.06, th = 0.0025 + 0.008 * smoothstep(0.3, 0.8, bN(cp * 1.1 + 8.0));
                crk = smoothstep(th + foot * 0.5, th * 0.25, abs(bN(cp * 0.85 + (cw - 0.5) * 1.2 + cj + hb * 9.0) - 0.5)) * smoothstep(0.5, 0.66, cz);
                crk = max(crk, 0.7 * smoothstep(0.004 + foot * 0.5, 0.0008, abs(bN(cp * 2.3 + cj * 1.6 + hb * 5.0) - 0.5)) * smoothstep(0.6, 0.74, cz) * fine) * mid; } // cracks: jagged hairlines that taper, branch and stop, and only parts of a wall have them
              #ifdef MUD
                vec3 brA = wvc * vec3(0.7, 0.64, 0.54), brB = wvc * vec3(0.98, 0.92, 0.8), mort = wvc * 0.55; vec2 bsz = vec2(0.42, 0.14);
              #else
                float yel = step(0.72, hb); vec3 brA = mix(vec3(0.2, 0.045, 0.025), vec3(0.3, 0.16, 0.06), yel), brB = mix(vec3(0.38, 0.1, 0.05), vec3(0.45, 0.3, 0.13), yel), mort = vec3(0.32, 0.3, 0.27); vec2 bsz = vec2(0.26, 0.085);
              #endif
              vec2 bq = cp / bsz, bw = fwidth(bq); bq.x += 0.5 * mod(floor(bq.y), 2.0); vec2 bid = floor(bq), bf = fract(bq); float bh1 = bH(bid + 3.1), bh2 = bH(bid.yx + 7.7), bfine = 1.0 - smoothstep(0.22, 0.55, bw.y), bjx = 1.0 - smoothstep(0.045, 0.045 + bw.x * 1.5, bf.x), bjy = 1.0 - smoothstep(0.14, 0.14 + bw.y * 1.5, bf.y); // a joint narrower than a pixel is blended in, not switched on and off
              vec3 brick = mix(brA, brB, bh1) * (0.8 + 0.4 * bh2) * (1.0 - 0.35 * step(0.94, bh2)); // every brick its own shade, a few overburnt
              vec3 brickC = mix(mix(brA, brB, 0.5) * 0.96 + mort * 0.06, mix(brick, mort, max(bjx * (1.0 - smoothstep(0.1, 0.3, bw.x)), bjy)), bfine);
              if (wm < 0.5) { // plaster: grain, patches fallen away over the brick (more low down, more on an old house), hairline cracks
                float pm = bN(cp * 0.31 + hb * 50.0) * 0.6 + bN(cp * 1.25 + 3.0) * 0.4 + 0.2 * (1.0 - smoothstep(0.0, 2.4, wv)), thr = mix(0.9, 0.63, hb), ex = smoothstep(thr, thr + 0.02, pm) * mid, rim = smoothstep(thr - 0.035, thr, pm) * (1.0 - ex) * mid;
                outc = base * mix(1.0, 0.92 + 0.16 * bN(cp * 11.0), fine); outc = mix(outc * (1.0 - 0.3 * rim), brickC / wvc, ex); outc *= 1.0 - 0.6 * crk * (1.0 - ex);
              } else if (wm < 1.5) { // bare brick, with white bloom of salts near the ground and the wall darker in places
                float soot = 0.82 + 0.34 * bN(cp * 0.4 + 9.0), effl = smoothstep(0.6, 0.8, bN(cp * 0.7 + hb * 20.0)) * (1.0 - smoothstep(0.3, 2.6, wv));
                outc = mix(brickC * soot, vec3(0.5, 0.48, 0.45), effl * 0.35) / wvc; outc *= 1.0 - 0.45 * crk;
              } else if (wm < 2.5) { // stone laid in rough courses, no two stones the same length
                vec2 sp = cp + (vec2(bN(cp * 2.3), bN(cp * 2.3 + 9.0)) - 0.5) * 0.07; float row = floor(sp.y / 0.25), ln = 0.3 + 0.3 * bH(vec2(row, 3.0)), sx = (sp.x + 5.0 * bH(vec2(row, 9.0))) / ln; vec2 sid = vec2(floor(sx), row), sf = vec2(fract(sx), fract(sp.y / 0.25));
                float sfw = fwidth(cp.y) / 0.25, sm = max(1.0 - smoothstep(0.03 / ln, 0.03 / ln + sfw * 1.2, sf.x), 1.0 - smoothstep(0.1, 0.1 + sfw * 1.5, sf.y)) * (1.0 - smoothstep(0.3, 0.6, sfw)), s1 = bH(sid + 1.3), s2 = bH(sid.yx + 4.1);
                vec3 stA = mix(vec3(0.3, 0.28, 0.23), vec3(0.2, 0.19, 0.17), hb), stone = stA * (0.68 + 0.64 * s1) * mix(vec3(1.0), vec3(1.1, 1.0, 0.84), s2);
                outc = mix(stA * 0.94, mix(stone, stA * 0.4, sm), fine) / wvc; outc *= 1.0 - 0.4 * crk;
              } else if (wm < 3.5) { // concrete panels: a joint round each, every panel a little different, dirt run down from the joint above
                vec2 pq = cp / vec2(3.0, 3.2), pid = floor(pq), pf = fract(pq); float jn = max(step(pf.x, 0.012), step(pf.y, 0.012)), pt = 0.88 + 0.2 * bH(pid + 2.2);
                float run = smoothstep(0.5, 0.9, bN(vec2(wu * 2.4, pid.y * 3.0 + 1.0))) * smoothstep(0.45, 1.0, pf.y);
                outc = mix(base, vec3(0.4, 0.39, 0.37) / wvc, 0.5) * pt * mix(1.0, 0.92 + 0.16 * bN(cp * 14.0), fine); outc *= (1.0 - 0.55 * jn * mid) * (1.0 - 0.3 * run * mid) * (1.0 - 0.5 * crk);
              } else { // boards: a shadow under each, butt joints, grain, paint flaking off to grey wood
                float by = wv / 0.17, bi = floor(by), bfy = fract(by), jx = (wu + 1.7 * bH(vec2(bi, 5.0))) / 3.8, tone = 0.82 + 0.34 * bH(vec2(bi, floor(jx)));
                float peel = smoothstep(0.6, 0.72, bN(cp * vec2(0.6, 2.6) + hb * 40.0)) * mid;
                outc = mix(base * tone, vec3(0.2, 0.17, 0.14) / wvc * tone * 1.1, peel * 0.75) * mix(1.0, 0.88 + 0.24 * bN(vec2(wu * 1.3, wv * 46.0)), fine) * (1.0 - 0.5 * max(smoothstep(0.12, 0.0, bfy), step(fract(jx), 0.004)) * mid);
              }
              btex.rgb = mix(btex.rgb, outc, plain);
            } }
          gMask = 1.0 - smoothstep(0.14, 0.3, bdat.r); gCell = floor(buv * vec2(4.0, 2.0)) + st * 17.0; gWuv = fract(buv * vec2(4.0, 2.0)); // the pane this pixel belongs to, and where on it
          { float hc = fract(sin(dot(gCell, vec2(127.1, 311.7))) * 43758.5453), hd = fract(hc * 57.31), fy = fract(buv.y * 2.0);
            vec3 blind = mix(vec3(0.74, 0.7, 0.62), vec3(0.5, 0.55, 0.6), hd); // curtains and blinds, drawn to a different height in each room
            float drawn = step(0.62, hc) * step(1.0 - (0.25 + 0.6 * hd), fy); gDrawn = drawn;
            if (gMask > 0.01) { // the room behind the pane: a box four metres wide and five deep, with its own paint, floor and ceiling. Nothing is modelled — the ray is followed to the wall it would hit
              vec2 rp = fract(buv * vec2(4.0, 2.0)) * vec2(4.0, 3.2); vec3 dr = gVts; dr.x += dr.x >= 0.0 ? 1e-4 : -1e-4; dr.y += dr.y >= 0.0 ? 1e-4 : -1e-4;
              vec3 tt = vec3((dr.x > 0.0 ? 4.0 - rp.x : -rp.x) / dr.x, (dr.y > 0.0 ? 3.2 - rp.y : -rp.y) / dr.y, 5.0 / dr.z); float tm = min(tt.x, min(tt.y, tt.z)); vec3 hp = vec3(rp, 0.0) + dr * tm;
              vec3 paint = mix(vec3(0.8, 0.75, 0.65), vec3(0.62, 0.7, 0.74), step(0.5, fract(hc * 7.7))) * (0.8 + 0.3 * fract(hc * 31.3));
              vec3 rc = tt.z <= tm + 1e-3 ? paint * (1.0 - 0.45 * step(abs(hp.x - (0.9 + 2.2 * hd)), 0.45) * step(hp.y, 2.05)) // far wall, with a door or a wardrobe against it
                : tt.y <= tm + 1e-3 ? (dr.y > 0.0 ? vec3(0.88) : vec3(0.4, 0.33, 0.26) * (0.8 + 0.2 * step(0.5, fract(hp.x * 1.5 + floor(hp.z * 1.5) * 0.5)))) : paint * 0.82;
              rc *= 1.0 - 0.5 * hp.z / 5.0; gRoom = rc; // daylight fades with depth
              float gl = clamp(dot(btex.rgb, vec3(0.333)) / 0.14, 0.3, 1.25); // the glazing bars painted on the pane stay
              btex.rgb = mix(btex.rgb, rc * 0.36 * gl, gMask * (1.0 - drawn)); }
            btex.rgb = mix(btex.rgb, blind * (0.55 + 0.25 * hd), gMask * drawn * 0.85); gMask *= 1.0 - 0.45 * drawn; }
        }
        diffuseColor.rgb *= btex.rgb;
        if (isWall) diffuseColor.rgb *= mix(0.5, 1.0, smoothstep(0.0, 2.6, vLY));
        #ifdef CELLS
        if (vInt > 0.5) { // broken section exposed by the blast: slabs, dark rooms, rubble, rebar
          vec3 rb = texture2D(rubTex, (isWall ? vec2(vWP.x + vWP.z, vWP.y) : vWP.xz) / 2.6).rgb; float nn = texture2D(rubTex, (isWall ? vec2(vWP.x - vWP.z, vWP.y) : vWP.zx) / 7.0).g;
          if (!isWall && bn.y > 0.0) diffuseColor.rgb = vec3(0.6, 0.57, 0.52) * (0.45 + 0.8 * rb);
          else if (!isWall) diffuseColor.rgb = vec3(0.13, 0.12, 0.11) * (0.6 + 0.8 * nn);
          else {
            float edge = nn * 0.09; float slab = step(vCY, 0.1 + edge) + step(0.93 - edge, vCY);
            vec3 cav = vec3(0.1, 0.095, 0.09) * (0.55 + 0.9 * rb.r) + vec3(0.05, 0.045, 0.04) * step(0.6, rb.g) * step(vCY, 0.35);
            vec3 conc = vec3(0.62, 0.6, 0.56) * (0.6 + 0.55 * rb.g);
            diffuseColor.rgb = mix(cav, conc, clamp(slab + step(0.78, nn) * 0.7, 0.0, 1.0));
            float col = step(0.88, fract((vWP.x + vWP.z) / 4.0)); diffuseColor.rgb = mix(diffuseColor.rgb, conc * 0.9, col * (1.0 - slab) * 0.8);
            float rebar = step(0.93, fract((vWP.x + vWP.z) * 1.7)) * step(0.55, nn) * (step(vCY, 0.18) + step(0.86, vCY));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.11, 0.06), clamp(rebar, 0.0, 1.0));
          }
          diffuseColor.rgb /= max(vec3(0.35), vColor.rgb);
        }
        { float soot = vDmg * smoothstep(0.25, 0.75, texture2D(rubTex, vWP.xz * 0.11 + vec2(vWP.y * 0.07)).r + vDmg * 0.4); diffuseColor.rgb *= 1.0 - 0.78 * clamp(soot, 0.0, 1.0); }
        #endif
        if (vBl > 0.01 && isWall) { // a blast wave has swept this wall: plaster knocked off in patches, a film of dust, more of both the harder it was hit
          vec2 wq2 = vec2(vWP.x + vWP.z, vWP.y); float pk2 = texture2D(rubTex, vec2(vWP.x - vWP.z, vWP.y * 1.3) * 0.83 + 0.37).r, nA = bN(wq2 * 0.9 + 3.1), nB = bN(wq2 * 2.7 + 11.7), nC = bN(wq2 * 7.5);
          float nz = nA * 0.5 + nB * 0.32 + nC * 0.18, thr = mix(0.76, 0.55, vBl), chip = smoothstep(thr, thr + 0.02, nz) * (1.0 - gMask); // plaster off in patches: a few small ones after a distant blast, a third of the wall after a close one
          float rim = smoothstep(thr - 0.035, thr, nz) * (1.0 - chip) * (1.0 - gMask); // the broken edge of the plaster round each patch
          float crack = smoothstep(0.02, 0.0, abs(nB - 0.5)) * smoothstep(0.45, 0.62, nA) * smoothstep(0.12, 0.5, vBl) * (1.0 - gMask) * (1.0 - chip); /* hairline cracks run through the plaster between the patches */
          #if defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR )
            vec3 vcc = max(vec3(0.35), vColor.rgb);
          #else
            vec3 vcc = vec3(1.0);
          #endif
          vec3 under = mix(vec3(0.56, 0.36, 0.27), vec3(0.6, 0.57, 0.52), step(0.5, fract(floor(vStyle + 0.05) * 0.37 + 0.2))); // what is under the plaster: brick in some houses, block in others
          float course = smoothstep(0.42, 0.5, abs(fract(vWP.y * 6.0) - 0.5)); under *= (0.72 + 0.4 * pk2) * (1.0 - 0.3 * course);
          diffuseColor.rgb = mix(diffuseColor.rgb, under / vcc, chip * 0.92);
          diffuseColor.rgb *= (1.0 - 0.5 * crack) * (1.0 - 0.32 * rim);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.333))) * 0.9 + 0.03, vBl * 0.3); }`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = (isWall && vInt < 0.5) ? bdat.r : (vInt > 0.5 ? 1.0 : roughnessFactor);')
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (isWall && vInt < 0.5 && gRk > 0.0) { // surface relief only where a pixel is small enough to show it: far walls skip two texture reads
          float h0 = bdat.g; float hu = textureGrad(dataTex, auv + vec2(1.0 / 2048.0, 0.0), agx, agy).g; float hv = textureGrad(dataTex, auv + vec2(0.0, 1.0 / 1024.0), agx, agy).g;
          vec3 Tw = abs(bn.x) > 0.5 ? vec3(0.0, 0.0, sign(bn.x)) : vec3(-sign(bn.z), 0.0, 0.0);
          vec3 nw = normalize(bn - (Tw * (hu - h0) + vec3(0.0, 1.0, 0.0) * (hv - h0)) * 2.2 * gRk);
          if (gRev > 1.5) nw = vec3(0.0, gVts.y > 0.0 ? -1.0 : 1.0, 0.0); else if (gRev > 0.5) nw = -gTu * sign(gVts.x); // the sill catches the sun, the underside of the lintel never does
          normal = normalize((viewMatrix * vec4(nw, 0.0)).xyz);
        }`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (gMask > 0.01 && vInt < 0.5) { // window glass: mirror of the sky, stronger at grazing angles, with the sun flashing off a few panes
          float hc = fract(sin(dot(gCell, vec2(269.5, 183.3))) * 43758.5453); vec3 Vw = normalize(vWP - cameraPosition);
          vec3 gn = normalize(bn + (vec3(hc, fract(hc * 13.7), fract(hc * 7.3)) - 0.5) * 0.07); vec3 Rw = reflect(Vw, gn);
          float fr = 0.13 + 0.87 * pow(1.0 - max(dot(-Vw, gn), 0.0), 5.0); // window glass: looked at square on it shows the room, at a slant the sky
          vec3 skyR = Rw.y > 0.0 ? mix(uSkyH, uSkyT, pow(Rw.y, 0.45)) : uSkyH * mix(0.32, 0.12, min(1.0, -Rw.y * 3.0));
          float open = mix(0.3, 1.0, smoothstep(2.0, 30.0, vLY)); // low floors mirror the street, not the sky
          vec3 refl = skyR * open * fr * 1.15 + uSunCW * (pow(max(dot(Rw, uSunW), 0.0), 900.0) * 14.0 + pow(max(dot(Rw, uSunW), 0.0), 40.0) * 0.25) * open;
          float brk = step(fract(hc * 91.7 + 0.13), vBl * 1.25), crk = 0.0; // windows blown in by a blast
          if (brk > 0.5) { // the middle of the pane is gone, leaving a ragged hole on the dark room; what glass is left round it is starred white with cracks. Hit harder, nothing is left in the frame
            vec2 wq = gWuv - 0.5; float an = atan(wq.y, wq.x) / 6.2832 + fract(hc * 37.1), rad = length(wq), hk = fract(hc * 53.9), lw = max(0.012, 1.2 * length(fwidth(vWP)) * 0.3);
            float rh = mix(0.09, 0.8, smoothstep(0.15, 0.85, vBl + (hk - 0.5) * 0.35)) * (0.62 + 0.75 * abs(fract(an * 5.0) - 0.5) + 0.5 * abs(fract(an * 13.0 + hk) - 0.5));
            float ray = smoothstep(lw, lw * 0.4, abs(fract(an * 9.0 + hk) - 0.5) / 9.0 * 6.2832 * rad), ring = smoothstep(lw, lw * 0.4, abs(rad - rh - 0.05 - 0.08 * hk)) + smoothstep(lw * 1.6, 0.0, rad - rh);
            brk = step(rad, rh); crk = (1.0 - brk) * clamp(ray + ring, 0.0, 1.0); }
          totalEmissiveRadiance += refl * gMask * (1.0 - vDmg) * (1.0 - brk);
          diffuseColor.rgb *= (1.0 - 0.5 * gMask * fr * (1.0 - brk)) * (1.0 - 0.85 * gMask * brk); 
          #if defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR )
            diffuseColor.rgb += vec3(0.5, 0.55, 0.58) * crk * gMask / max(vec3(0.35), vColor.rgb);
          #else
            diffuseColor.rgb += vec3(0.5, 0.55, 0.58) * crk * gMask;
          #endif
          }
        { float es = max(emStr, uLit * 1.5 + step(0.9, uLit) * 0.9); if (es > 0.0 && isWall && vInt < 0.5 && gRev < 0.5) { // lamps: each room decides for itself, so no two blocks show the same pattern
            float hl = fract(sin(dot(gCell, vec2(41.3, 289.1))) * 24634.63), on = step(emStr > 0.0 ? 0.5 : 1.0 - 0.45 * min(uLit, 1.0), hl);
            vec3 lamp = mix(vec3(1.0, 0.76, 0.48), vec3(0.78, 0.88, 1.0), step(0.8, fract(hl * 9.7))) * (0.7 + 0.6 * fract(hl * 5.3));
            float gm = smoothstep(0.3, 0.14, bdat.r); totalEmissiveRadiance += (1.0 - vDmg) * gm * on * lamp * mix(gRoom * gRoom * 1.3, vec3(0.5, 0.46, 0.4), gDrawn) * es; } }`);
  };
  m.customProgramCacheKey = () => 'bld-' + kind + (em ? 'e' : '') + (cells ? 'c' : '');
  return m;
}
// woods: where they stand inside the map (a small mask painted when the map is built), how thick they are beyond it, where the tree line runs, their colour
const _noFor = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); _noFor.needsUpdate = true;
// Campi irregolari: lo stesso disegno nello shader del terreno (FIELD_GLSL) e qui, perché siepi e filari stiano proprio sui confini dipinti.
// Interi a 32 bit con lo stesso mescolamento in JavaScript e in GLSL: stessi numeri, stessi confini.
const fhsh = (x, y) => { x = (x + 65536) >>> 0; y = (y + 65536) >>> 0; let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) >>> 0; h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0; return (h ^ (h >>> 16)) >>> 0; };
const fh1 = (x, y) => (fhsh(Math.floor(x), Math.floor(y)) & 16777215) / 16777216;
const fvn = (x, y) => { const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), a = fh1(ix, iy), b = fh1(ix + 1, iy), c = fh1(ix, iy + 1), d = fh1(ix + 1, iy + 1), ab = a + (b - a) * ux; return ab + (c + (d - c) * ux - ab) * uy; };
export function fieldAt(x, z) { // -> { td: metri al confine del campo, ph: coltura, hg: confine con siepe, est: tenuta, cx, cy: appezzamento }
  // Come nelle campagne europee: grandi appezzamenti dai bordi morbidi (strade, fossi), ognuno diviso in strisce lunghe e strette o larghe,
  // orientate a modo suo, tagliate di traverso a lunghezze diverse; qua e là due strisce vicine restano un campo solo.
  const sA = 0.8 + 0.5 * fvn(x / 3100 + 41, z / 3100 + 41), wx = x + (fvn(x / 520 + 3, z / 520 + 3) - 0.5) * 110, wz = z + (fvn(x / 520 + 9, z / 520 + 9) - 0.5) * 110;
  const Gs = 720 * sA, qx = wx / Gs, qz = wz / Gs, ix = Math.floor(qx), iz = Math.floor(qz), fx = qx - ix, fz = qz - iz;
  let f1 = 8, f2 = 8, bx = ix, bz = iz;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const h = fhsh(ix + i, iz + j), rx = i + (h & 65535) / 65536 * 0.8 + 0.1 - fx, rz = j + (h >>> 16) / 65536 * 0.8 + 0.1 - fz, dd = rx * rx + rz * rz; if (dd < f1) { f2 = f1; f1 = dd; bx = ix + i; bz = iz + j; } else if (dd < f2) f2 = dd; }
  const tdB = (Math.sqrt(f2) - Math.sqrt(f1)) * Gs * 0.5, bh = fhsh(bx, bz) & 1023;
  const rB = fh1(bx + 21, bz + 4) * 3.14159, wB = 24 + 80 * fh1(bx + 5, bz + 17) * fh1(bx + 8, bz + 2), c = Math.cos(rB), s = Math.sin(rB), u = c * wx + s * wz, v = -s * wx + c * wz;
  const jit = (k) => (fh1(k, bh + 31) - 0.5) * wB * 0.55;
  let k = Math.floor(v / wB), b0 = k * wB + jit(k); if (v < b0) { k -= 1; b0 = k * wB + jit(k); }
  let b1 = (k + 1) * wB + jit(k + 1); if (v > b1) { k += 1; b0 = b1; b1 = (k + 1) * wB + jit(k + 1); }
  const tdV = Math.min(v - b0, b1 - v), L = 150 + 420 * fh1(k, bh + 57), uu = (u + fh1(k, bh + 73) * L) / L, iu = Math.floor(uu), fu = (uu - iu) * L;
  const tdU = fh1(k, bh + 91) < 0.22 ? 1e4 : Math.min(fu, L - fu), td = Math.min(tdB, tdV, tdU);
  const hg = (tdB <= Math.min(tdV, tdU) ? fh1(bx + 13, bz + 5) < 0.75 : fh1(k, bh + 13) < (tdV < tdU ? 0.22 : 0.12)) && fvn(x / 1800 + 77, z / 1800 + 77) >= 0.35;
  const bk = tdB <= Math.min(tdV, tdU) ? 0 : tdV < tdU ? 1 : 2; // 0 = confine dell'appezzamento, 1 = fra due strisce, 2 = taglio di traverso
  return { td, ph: fh1(k * 131 + iu, bh + 3), hg, est: fh1(bx + 3, bz + 11), cx: bx, cy: bz, bk, hr: bk === 0 ? fh1(bx + 13, bz + 5) : fh1(k, bh + 13), ang: rB, v };
}
const FIELD_GLSL = `
uint fhsh(ivec2 p) { uint x = uint(p.x + 65536), y = uint(p.y + 65536); uint h = x * 374761393u + y * 668265263u; h = (h ^ (h >> 13u)) * 1274126177u; return h ^ (h >> 16u); }
float fh1(vec2 p) { return float(fhsh(ivec2(floor(p))) & 16777215u) / 16777216.0; }
float fvn(vec2 x) { vec2 i = floor(x), f = fract(x), u = f * f * (3.0 - 2.0 * f); return mix(mix(fh1(i), fh1(i + vec2(1.0, 0.0)), u.x), mix(fh1(i + vec2(0.0, 1.0)), fh1(i + vec2(1.0, 1.0)), u.x), u.y); }
float fV = 0.0; // metres across the strip: the furrows and the rows of a crop run along it
vec4 fieldAt(vec2 P) { // appezzamenti e strisce: lo stesso disegno di fieldAt in engine.js
  float sA = 0.8 + 0.5 * fvn(P / 3100.0 + 41.0); vec2 Wp = P + (vec2(fvn(P / 520.0 + 3.0), fvn(P / 520.0 + 9.0)) - 0.5) * 110.0;
  float Gs = 720.0 * sA; vec2 Qf = Wp / Gs, ci = floor(Qf), cf = Qf - ci, cid = ci; float f1 = 8.0, f2 = 8.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 g = vec2(float(i), float(j)); uint h = fhsh(ivec2(ci + g)); vec2 r = g + vec2(float(h & 65535u), float(h >> 16u)) / 65536.0 * 0.8 + 0.1 - cf; float dd = dot(r, r); if (dd < f1) { f2 = f1; f1 = dd; cid = ci + g; } else if (dd < f2) f2 = dd; }
  float tdB = (sqrt(f2) - sqrt(f1)) * Gs * 0.5, bh = float(fhsh(ivec2(cid)) & 1023u);
  float rB = fh1(cid + vec2(21.0, 4.0)) * 3.14159, wB = 24.0 + 80.0 * fh1(cid + vec2(5.0, 17.0)) * fh1(cid + vec2(8.0, 2.0)), c = cos(rB), s = sin(rB), u = c * Wp.x + s * Wp.y, v = -s * Wp.x + c * Wp.y;
  float k = floor(v / wB), b0 = k * wB + (fh1(vec2(k, bh + 31.0)) - 0.5) * wB * 0.55;
  if (v < b0) { k -= 1.0; b0 = k * wB + (fh1(vec2(k, bh + 31.0)) - 0.5) * wB * 0.55; }
  float b1 = (k + 1.0) * wB + (fh1(vec2(k + 1.0, bh + 31.0)) - 0.5) * wB * 0.55;
  if (v > b1) { k += 1.0; b0 = b1; b1 = (k + 1.0) * wB + (fh1(vec2(k + 1.0, bh + 31.0)) - 0.5) * wB * 0.55; }
  float tdV = min(v - b0, b1 - v), L = 150.0 + 420.0 * fh1(vec2(k, bh + 57.0)), uu = (u + fh1(vec2(k, bh + 73.0)) * L) / L, iu = floor(uu), fu = (uu - iu) * L;
  float tdU = fh1(vec2(k, bh + 91.0)) < 0.22 ? 1e4 : min(fu, L - fu), td = min(tdB, min(tdV, tdU));
  float hg = (tdB <= min(tdV, tdU) ? step(fh1(cid + vec2(13.0, 5.0)), 0.75) : step(fh1(vec2(k, bh + 13.0)), tdV < tdU ? 0.22 : 0.12)) * step(0.35, fvn(P / 1800.0 + 77.0));
  fV = v;
  return vec4(td, fh1(vec2(k * 131.0 + iu, bh + 3.0)), hg, fh1(cid + vec2(3.0, 11.0)));
}
`;
// Built-up ground: where the houses stand nobody ploughs. A map-wide mask made once the buildings are placed:
// r = how near the nearest wall is (1 at the wall, 0 at 40 m), g = settled ground (a town, a village, the plot round a lone house).
const _noSet = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); _noSet.needsUpdate = true;
export const SETTLE = { tex: { value: _noSet }, own: null, at: () => 0, core: () => 0, dist: () => 1e9, k: { value: new THREE.Vector4(0.8, 3.2, 0, 0) }, yard: { value: new THREE.Color(0.2, 0.3, 0.1) }, apron: { value: new THREE.Color(0.5, 0.47, 0.41) } };
export function clearSettle() { if (SETTLE.own) SETTLE.own.dispose(); SETTLE.own = null; SETTLE.tex.value = _noSet; SETTLE.at = () => 0; SETTLE.core = () => 0; SETTLE.dist = () => 1e9; }
export function buildSettle(S, boxes, N) {
  clearSettle(); if (!boxes || !boxes.length) return 0;
  const half = S / 2, c = S / N, d = new Float32Array(N * N).fill(1e9), RC = 45, REACH = 46;
  for (const b of boxes) { // the true distance from each point to the nearest wall, as far as it matters
    const i0 = Math.max(0, Math.floor((b.x0 - REACH + half) / c)), i1 = Math.min(N - 1, Math.floor((b.x1 + REACH + half) / c)), j0 = Math.max(0, Math.floor((b.z0 - REACH + half) / c)), j1 = Math.min(N - 1, Math.floor((b.z1 + REACH + half) / c));
    for (let j = j0; j <= j1; j++) { const z = (j + 0.5) * c - half, dz = z < b.z0 ? b.z0 - z : z > b.z1 ? z - b.z1 : 0, o = j * N;
      for (let i = i0; i <= i1; i++) { const x = (i + 0.5) * c - half, dx = x < b.x0 ? b.x0 - x : x > b.x1 ? x - b.x1 : 0, q = dx && dz ? Math.hypot(dx, dz) : dx + dz; if (q < d[o + i]) d[o + i] = q; } } }
  // settled = near the houses, and the gaps between houses that stand close: the ground within RC of a wall, taken in again by RC - 22 (so a house alone keeps some 22 m round it, and a village is one piece)
  const e = new Float32Array(N * N); for (let i = 0; i < e.length; i++) e[i] = d[i] < RC ? 1e9 : 0;
  const A = 1, B2 = 1.4142; // distance to the open country, in cells
  for (let j = 0; j < N; j++) for (let i = 0, o = j * N; i < N; i++) { let v = e[o + i]; if (!v) continue; if (i && e[o + i - 1] + A < v) v = e[o + i - 1] + A; if (j) { if (e[o - N + i] + A < v) v = e[o - N + i] + A; if (i && e[o - N + i - 1] + B2 < v) v = e[o - N + i - 1] + B2; if (i < N - 1 && e[o - N + i + 1] + B2 < v) v = e[o - N + i + 1] + B2; } e[o + i] = v; }
  for (let j = N - 1; j >= 0; j--) for (let i = N - 1, o = j * N; i >= 0; i--) { let v = e[o + i]; if (!v) continue; if (i < N - 1 && e[o + i + 1] + A < v) v = e[o + i + 1] + A; if (j < N - 1) { if (e[o + N + i] + A < v) v = e[o + N + i] + A; if (i < N - 1 && e[o + N + i + 1] + B2 < v) v = e[o + N + i + 1] + B2; if (i && e[o + N + i - 1] + B2 < v) v = e[o + N + i - 1] + B2; } e[o + i] = v; }
  // the heart of a town: where a good part of the ground within sixty metres lies under roofs (rows of houses, blocks of flats), not where houses stand apart in their gardens
  const N1 = N + 1, I = new Float32Array(N1 * N1), rw = Math.max(2, Math.round(60 / c)); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) I[(j + 1) * N1 + i + 1] = (d[j * N + i] === 0 ? 1 : 0) + I[j * N1 + i + 1] + I[(j + 1) * N1 + i] - I[j * N1 + i];
  const D = new Uint8Array(N * N * 2), e0 = RC - 27, e1 = RC - 15; let n = 0;
  for (let j = 0; j < N; j++) for (let ii = 0; ii < N; ii++) { const i = j * N + ii, q = d[i]; D[i * 2] = q >= 40 ? 0 : Math.round(255 * (1 - q / 40)); const ee = e[i] * c, g = ee <= e0 ? 0 : ee >= e1 ? 1 : (ee - e0) / (e1 - e0); let k = 0;
    if (g > 0.5) { const x0 = Math.max(0, ii - rw), x1 = Math.min(N, ii + rw + 1), z0 = Math.max(0, j - rw), z1 = Math.min(N, j + rw + 1), cov = (I[z1 * N1 + x1] - I[z0 * N1 + x1] - I[z1 * N1 + x0] + I[z0 * N1 + x0]) / ((x1 - x0) * (z1 - z0)); k = cov <= 0.14 ? 0 : cov >= 0.24 ? 1 : (cov - 0.14) / 0.1; }
    D[i * 2 + 1] = Math.round(127.5 * g * g * (3 - 2 * g) + 127.5 * k * k * (3 - 2 * k)); if (g > 0.5) n++; } // g: the lower half says settled, the upper half says the heart of a town
  const t = new THREE.DataTexture(D, N, N, THREE.RGFormat); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; SETTLE.own = t; SETTLE.tex.value = t;
  const tex = (x, z, ch) => { const fx = (x + half) / c - 0.5, fz = (z + half) / c - 0.5, i = Math.floor(fx), j = Math.floor(fz); if (i < 0 || j < 0 || i >= N - 1 || j >= N - 1) return 0; const u = fx - i, v = fz - j, o = (j * N + i) * 2 + ch; return (D[o] * (1 - u) + D[o + 2] * u) * (1 - v) + (D[o + N * 2] * (1 - u) + D[o + N * 2 + 2] * u) * v; };
  SETTLE.at = (x, z) => Math.min(1, tex(x, z, 1) / 127.5); SETTLE.core = (x, z) => Math.max(0, tex(x, z, 1) / 127.5 - 1); SETTLE.dist = (x, z) => (1 - tex(x, z, 0) / 255) * 40;
  return n * c * c / 1e4; // hectares of settled ground
}
export const FOREST = { tex: { value: _noFor }, p: { value: new THREE.Vector4(1000, 0, 1e9, 1e9) }, c: { value: new THREE.Color(0.05, 0.09, 0.045) }, land: { value: 0 }, near: { value: 0 } }; // land: how much of the open country is farmed
export const ALT = { value: new THREE.Vector4(1e9, 1e9, 1e9, 1e9) }, ALTR = { value: new THREE.Vector4(1e9, 1e9, 1e9, 1e9) }; // metres above which bare rock, then snow, take over (start, full, start, full): inside the map, and on the land beyond it
export function terrainMat(map, ring = false) {
  const m = new THREE.MeshStandardMaterial({ map, roughness: 0.97, metalness: 0, vertexColors: true }); // on the map the vertex colours carry the shading of hollows and crests; beyond it, the colour of the land
  if (ring) m.defines = { RING: '' };
  const det = tex('detail');
  m.onBeforeCompile = (sh) => {
    sh.uniforms.detail = { value: det }; sh.uniforms.uSnow = SNOW; sh.uniforms.uSand = SAND; sh.uniforms.uRock = ROCK; Object.assign(sh.uniforms, ssrUniforms(), { uWet: WET, uSkyT: SKYU.top, uSkyH: SKYU.hor, uSunW: SKYU.sun, tForest: FOREST.tex, tSettle: SETTLE.tex, uSetK: SETTLE.k, uYardC: SETTLE.yard, uApronC: SETTLE.apron, uForP: FOREST.p, uForC: FOREST.c, uLand: FOREST.land, uCropNear: FOREST.near, uTimeT: SHOCK.time, uBed: BEDU, uAlt: ring ? ALTR : ALT });
    sh.vertexShader = 'varying vec3 vWP2;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vWP2 = (modelMatrix * vec4(transformed,1.0)).xyz;');
    sh.fragmentShader = SSR_GLSL + FIELD_GLSL + '\nuniform sampler2D detail, tForest, tSettle; uniform float uSnow, uSand, uWet; uniform vec3 uSkyT, uSkyH, uSunW, uForC, uYardC, uApronC; uniform vec4 uRock, uForP, uAlt, uSetK; uniform float uLand, uBed, uCropNear, uTimeT; varying vec3 vWP2; float tPaved = 0.0, tWorn = 0.0, tPud = 0.0, tSteep = 0.0, tBig = 0.5, tSnowK = 0.0, tUp = 1.0, tVeg = 0.0, tBare = 0.0, tSandWet = 0.0;\n' + sh.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, 0.86 - 0.3 * tWorn, tPaved); roughnessFactor = mix(roughnessFactor * (1.0 - 0.45 * uWet), 0.05, tPud); roughnessFactor = mix(roughnessFactor, 0.2, tSandWet * 0.85);').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      if (tPud > 0.01) { // standing water mirrors the sky and whatever stands or burns beyond it
        vec3 Vw = normalize(vWP2 - cameraPosition); vec2 rp = (texture2D(detail, vWP2.xz / 1.3).rg - 0.5) * 0.03; vec3 Nw = normalize(vec3(rp.x, 1.0, rp.y)); vec3 Rw = reflect(Vw, Nw);
        float fr = 0.03 + 0.97 * pow(1.0 - max(dot(-Vw, Nw), 0.0), 5.0); vec3 sk = mix(uSkyH, uSkyT, pow(max(Rw.y, 0.0), 0.45));
        totalEmissiveRadiance += ssr(vWP2, Rw, sk) * fr * tPud; diffuseColor.rgb *= 1.0 - fr * tPud; }`).replace('#include <map_fragment>', `#include <map_fragment>
      { // steep ground is bare rock: layered in bands that follow the height, streaked down the face, never the grass or sand painted on the map
        vec3 gn = normalize(vNormal * mat3(viewMatrix)); tUp = gn.y; tSteep = uRock.a < 0.0 ? 0.0 : 1.0 - smoothstep(0.6, 0.85, gn.y);
        if (tSteep > 0.0) { float wob = texture2D(detail, vWP2.xz / 900.0).r * 16.0 + texture2D(detail, vWP2.xz / 70.0).g * 1.6, yy = vWP2.y + wob;
          float b1 = texture2D(detail, vec2(yy / 67.0, 0.37)).r, b2 = texture2D(detail, vec2(yy / 15.0, 0.71)).g, b3 = texture2D(detail, vec2(dot(vWP2.xz, vec2(0.71, 0.7)) / 9.0, vWP2.y / 110.0)).b;
          vec3 rock = mix(diffuseColor.rgb, uRock.rgb, uRock.a); rock *= (0.6 + 0.65 * b1) * (0.84 + 0.32 * b3); rock = mix(rock, rock * vec3(1.14, 1.0, 0.84), smoothstep(0.4, 0.7, b2));
          diffuseColor.rgb = mix(diffuseColor.rgb, rock, tSteep); } }
      vec2 q1 = mat2(0.829, 0.559, -0.559, 0.829) * vWP2.xz, q2 = mat2(0.454, 0.891, -0.891, 0.454) * vWP2.xz; // the same noise laid at two turned angles never lines up with itself: no chequerboard from above
      float d1 = texture2D(detail, q1 / 11.3).r; float d2 = texture2D(detail, q2 / 83.0).g; float d3 = texture2D(detail, q2 / 1.9).b; float d4 = texture2D(detail, q2 / 577.0 + 0.37).r;
      float tSoil = 0.0, bed = uBed * (1.0 - smoothstep(-0.7, 0.3, vWP2.y + (d1 - 0.5) * 0.5)); // under the water there is no farmland: the bed of the sea, lake or river
      { // open ground seen from afar: no field is one colour. Dry and green stretches, plots that differ from their neighbours, cover worn through to the earth, and the tracks that run between the plots
        float mx0 = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)), mn0 = min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));
        tSoil = (1.0 - (1.0 - smoothstep(0.035, 0.1, mx0 - mn0)) * (1.0 - smoothstep(0.3, 0.5, mx0))) * (1.0 - tSteep) * (1.0 - uSnow) * smoothstep(0.02, 0.07, mx0 - mn0) * (1.0 - bed);
        if (tSoil > 0.01) {
        vec2 stl = texture2D(tSettle, vWP2.xz / uForP.x + 0.5).rg; float town = min(1.0, stl.g * 2.0), core = max(0.0, stl.g * 2.0 - 1.0); // built-up ground: no plots, no crops, no field tracks; core: the heart of a town
        vec4 FA = fieldAt(vWP2.xz); float td = FA.x, fw = fwidth(td); // metres to the nearest plot boundary: that is where the track runs
        float veg = smoothstep(-0.02, 0.05, diffuseColor.g - diffuseColor.b - 0.6 * max(diffuseColor.r - diffuseColor.g, 0.0)); // grass and crops, not sand
        float plot = FA.w;
        vec3 tone = mix(mix(vec3(1.06, 1.02, 0.95), vec3(1.1, 1.03, 0.84), veg), mix(vec3(0.93, 0.95, 0.96), vec3(0.88, 0.98, 0.88), veg), smoothstep(0.3, 0.7, d4 * 0.7 + d2 * 0.3)) * mix(vec3(1.0), 0.88 + 0.24 * vec3(plot, fract(plot * 7.3) * 0.6 + 0.4 * plot, fract(plot * 3.1)), veg * 0.8);
        diffuseColor.rgb *= mix(vec3(1.0), tone, tSoil * (1.0 - 0.85 * town));
        { // farmed country: each plot under its own crop — ripening grain, fresh plough, root crops, hay — with hedges along some of the boundaries. Only on gentle ground, and not at the observer's feet, where the real grass stands
          float fk = uLand * veg * tSoil * (1.0 - smoothstep(0.03, 0.12, 1.0 - tUp)) * mix(smoothstep(140.0, 460.0, distance(vWP2, cameraPosition)), 1.0, uCropNear) * mix(1.0, smoothstep(1.6, 3.4, vWP2.y), step(0.5, uBed)) * (1.0 - town);
          if (fk > 0.01) { float ph = FA.y, lum = dot(diffuseColor.rgb, vec3(0.3, 0.5, 0.2)) / 0.3;
            vec3 crop = ph < 0.34 ? diffuseColor.rgb : (ph < 0.46 ? vec3(0.56, 0.47, 0.2) : ph < 0.52 ? vec3(0.2, 0.29, 0.1) : ph < 0.68 ? vec3(0.33, 0.25, 0.165) : ph < 0.86 ? vec3(0.13, 0.26, 0.085) : vec3(0.42, 0.47, 0.21)) * clamp(lum, 0.7, 1.3) * (0.86 + 0.28 * d2);
            diffuseColor.rgb = mix(diffuseColor.rgb, crop, fk * 0.8);
            { float rp = fV * 6.2832 / 0.95, rf = (1.0 - smoothstep(0.5, 2.0, fwidth(rp))) * fk, cr = cos(rp); // the plough's furrows, the rows of roots, the drill lines of the grain
              if (ph >= 0.52 && ph < 0.68) diffuseColor.rgb *= 1.0 + rf * (0.2 * cr + 0.16 * (d3 - 0.5));
              else if (ph >= 0.68 && ph < 0.86) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.15, 0.1) * clamp(lum, 0.7, 1.3) * (0.8 + 0.4 * d3), (1.0 - smoothstep(-0.55, 0.35, cr)) * rf * 0.75);
              else if (ph >= 0.34 && ph < 0.46) diffuseColor.rgb *= 1.0 + 0.07 * cos(rp * 2.0) * (1.0 - smoothstep(0.5, 2.0, fwidth(rp * 2.0))) * fk;
              else if (ph >= 0.46 && ph < 0.52) { float rm = fV * 6.2832 / 0.8; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.22, 0.17, 0.11) * clamp(lum, 0.7, 1.3) * (0.8 + 0.4 * d3), (1.0 - smoothstep(-0.5, 0.45, cos(rm))) * (1.0 - smoothstep(0.5, 2.0, fwidth(rm))) * fk * 0.7); } } /* the earth shows between the rows of maize */
            float hedge = (1.0 - smoothstep(2.5, 5.0, FA.x + (d1 - 0.5) * 3.0)) * FA.z * (1.0 - smoothstep(4.0, 12.0, fw));
            diffuseColor.rgb = mix(diffuseColor.rgb, uForC * 1.5 * (0.6 + 0.8 * d3), hedge * fk); } }
        vec3 earth = dot(diffuseColor.rgb, vec3(0.3, 0.5, 0.2)) * vec3(1.22, 1.0, 0.76);
        float bare = smoothstep(0.52, 0.68, d2 * 0.55 + d1 * 0.2 + d4 * 0.25) * tSoil; diffuseColor.rgb = mix(diffuseColor.rgb, earth, bare * mix(0.28, 0.7, veg));
        float trk = (1.0 - smoothstep(0.3, 0.8, abs(td - 0.85))) * (1.0 - smoothstep(0.8, 2.5, fw)) * 0.75 + (1.0 - smoothstep(1.5, 2.6, td)) * (1.0 - smoothstep(3.0, 9.0, fw)) * 0.35;
        trk *= 1.0 - town;
        diffuseColor.rgb = mix(diffuseColor.rgb, earth * 1.12, trk * tSoil * 0.8); tVeg = veg * tSoil; tBare = clamp(bare + trk * tSoil, 0.0, 1.0);
        if (town > 0.01) { // between the houses: mown grass or swept earth, worn where people walk; against every wall a band of gravel
          float lm = clamp(dot(diffuseColor.rgb, vec3(0.3, 0.5, 0.2)) / 0.2, 0.8, 1.2), worn = smoothstep(0.5, 0.74, d2 * 0.6 + d4 * 0.4);
          vec3 yd = mix(uYardC * lm * (0.86 + 0.28 * d1) * (0.94 + 0.12 * d3), earth * 1.05, worn * 0.45);
          diffuseColor.rgb = mix(diffuseColor.rgb, yd, town * tSoil * veg * uSetK.x);
          if (core > 0.01) { // in the heart of a town the ground between the buildings is hard standing: slabs, worn and patched, with the odd weed in the joints
            vec2 sq = vWP2.xz / 1.6; float jn = step(0.045, min(fract(sq.x), fract(sq.y))), hq = fract(sin(dot(floor(sq), vec2(12.9898, 78.233))) * 43758.5453), hs = smoothstep(0.35, 0.65, core + (d2 - 0.5) * 0.5) * uSetK.z;
            vec3 pv = uApronC * mix(0.86, 1.06, hq) * (0.78 + 0.22 * jn) * (0.88 + 0.24 * d1); pv = mix(pv, pv * vec3(0.8, 0.79, 0.77), worn * 0.5);
            diffuseColor.rgb = mix(diffuseColor.rgb, pv, hs * tSoil); tVeg *= 1.0 - hs; tBare = max(tBare, hs * 0.8); }
          float dw = (1.0 - stl.r) * 40.0, ap = (1.0 - smoothstep(uSetK.y - 0.45, uSetK.y + 0.45, dw + (d1 - 0.5) * 0.9)) * step(0.01, uSetK.y) * tSoil;
          diffuseColor.rgb = mix(diffuseColor.rgb, uApronC * (0.8 + 0.4 * d3) * (0.9 + 0.2 * d1), ap * 0.9); tVeg *= 1.0 - ap; tBare = max(tBare * (1.0 - 0.6 * town), ap); } } }
      if (uBed > 0.5 && vWP2.y < 1.4) { // the bed: pale sand and gravel in the shallows, weed and dark silt lower down; above the water line a band of damp ground
        float dp = clamp(-vWP2.y / 7.0, 0.0, 1.0); vec3 silt = mix(vec3(0.5, 0.45, 0.34), vec3(0.17, 0.2, 0.17), smoothstep(0.0, 0.8, dp)) * (0.72 + 0.56 * d1) * (0.82 + 0.36 * d2);
        silt = mix(silt, silt * vec3(1.4, 1.36, 1.25), smoothstep(0.62, 0.78, d3) * (1.0 - dp) * 0.6); // stones showing through
        silt = mix(silt, vec3(0.1, 0.17, 0.09) * (0.7 + 0.6 * d1), smoothstep(0.55, 0.75, d2 * 0.6 + d4 * 0.4) * smoothstep(0.08, 0.3, dp) * 0.6); // patches of weed
        diffuseColor.rgb = mix(diffuseColor.rgb, silt, bed * (1.0 - tSteep * 0.6));
        diffuseColor.rgb *= 1.0 - 0.22 * (1.0 - bed) * (1.0 - smoothstep(0.3, 1.3, vWP2.y + (d1 - 0.5) * 0.5)) * (1.0 - tSteep);
        { float yy = vWP2.y + (d1 - 0.5) * 0.35, ws = (1.0 - bed) * (1.0 - smoothstep(0.12, 0.7, yy)) * (1.0 - tSteep); tSandWet = ws; diffuseColor.rgb *= 1.0 - 0.2 * ws; // sand the last wave has just left: dark and shining
          float wr = ((1.0 - smoothstep(0.0, 0.07, abs(yy - 0.82))) * step(0.42, d2) + (1.0 - smoothstep(0.0, 0.05, abs(yy - 1.25))) * step(0.5, d1) * 0.7) * (1.0 - bed) * (1.0 - tSteep) * (1.0 - smoothstep(40.0, 260.0, distance(vWP2, cameraPosition))); // the lines of wrack the high water left
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.1, 0.085, 0.05) * (0.6 + 0.8 * d3), wr * 0.55);
          if (vWP2.y < 0.1) { float tc = uTimeT * 0.5; vec2 cu = vWP2.xz / 4.3; float ca = texture2D(detail, cu + vec2(tc * 0.031, tc * 0.019)).r, cb = texture2D(detail, cu * 1.31 - vec2(tc * 0.023, -tc * 0.027) + 0.4).r; // sunlight gathered by the ripples dances on the bed
            float cs = (1.0 - smoothstep(0.0, 0.13, abs(ca - cb))) * bed * (1.0 - smoothstep(0.3, 3.2, -vWP2.y)) * smoothstep(0.02, 0.2, uSunW.y) * (1.0 - smoothstep(60.0, 420.0, distance(vWP2, cameraPosition)));
            diffuseColor.rgb += diffuseColor.rgb * cs * 0.55 + vec3(0.02, 0.024, 0.018) * cs; } } }
      #ifdef RING
      tBig = texture2D(detail, vWP2.xz / 2900.0).r * 0.67 + texture2D(detail, vWP2.xz / 780.0 + 0.3).r * 0.33; // the lie of the far land, finer than its few vertices: spurs, hollows, ravines
      diffuseColor.rgb *= 0.72 + 0.56 * tBig;
      #else
      tBig = d4;
      #endif
      if (uAlt.x < 1.0e8) { // high ground: turf gives way to scree and rock, rock to snow — along ragged lines, with snow lying longest in the hollows
        float an = (d2 - 0.5) * 110.0 + (tBig - 0.5) * 380.0 + (d1 - 0.5) * 30.0;
        float rkK = smoothstep(uAlt.x, uAlt.y, vWP2.y + an); diffuseColor.rgb = mix(diffuseColor.rgb, uRock.rgb * (0.5 + 0.7 * d2) * (0.75 + 0.5 * d1), rkK * 0.88);
        tSnowK = smoothstep(uAlt.z, uAlt.w, vWP2.y + an * 1.25 - tSteep * 160.0); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.92, 0.96), tSnowK); }
      { // woods. From afar a wood is its canopy: a dark, rough carpet whose every crown is lit on the sunward side and shades its neighbour. Close by, it is the shaded floor under the trees.
        #ifdef RING
        float fTr = 0.775 - uForP.y * 0.45, fo = uForP.y > 0.0 ? smoothstep(fTr - 0.05, fTr + 0.05, d4 * 0.45 + tBig * 0.4 + d2 * 0.25) * tSoil * (1.0 - smoothstep(uForP.z, uForP.w, vWP2.y + (d2 - 0.5) * 90.0)) : 0.0;
        #else
        float fo = texture2D(tForest, vWP2.xz / uForP.x + 0.5).r; fo = smoothstep(0.4, 0.6, fo + (d1 - 0.5) * 0.3 + (d2 - 0.5) * 0.22) * step(0.02, fo);
        #endif
        fo *= (1.0 - tSnowK) * (1.0 - 0.9 * tSteep) * mix(smoothstep(80.0, 170.0, distance(vWP2, cameraPosition)), 1.0, uCropNear); // the post itself stands in a clearing
        if (fo > 0.01) { vec2 cu = q1 / 43.0; float c0 = texture2D(detail, cu).r, c1 = texture2D(detail, cu + uSunW.xz * 0.011).r;
          float lit = clamp(0.78 + (c0 - c1) * 2.6, 0.42, 1.35) * (0.78 + 0.45 * c0);
          vec3 can = uForC * 1.75 * lit * mix(vec3(1.0), vec3(1.3, 1.12, 0.72), smoothstep(0.5, 0.8, d2) * 0.45); can = mix(can, vec3(0.72, 0.75, 0.78) * lit, uSnow * 0.55);
          float away = smoothstep(90.0, 380.0, distance(vWP2, cameraPosition));
          vec3 flo = diffuseColor.rgb * vec3(0.5, 0.58, 0.42) * (0.7 + 0.6 * c0);
          if (away < 0.99) { float lt = smoothstep(0.3, 0.62, d1 * 0.6 + d3 * 0.4), lf = texture2D(detail, q2 / 0.77 + 0.13).r; // fallen leaves and needles, dark humus between them
            flo = mix(flo, mix(vec3(0.085, 0.055, 0.03), vec3(0.2, 0.125, 0.055), smoothstep(0.42, 0.6, lf)) * (0.75 + 0.5 * d2), lt * 0.8); tVeg *= 1.0 - 0.7 * fo; }
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(flo, can, away), fo); } }
      diffuseColor.rgb *= (0.8 + 0.4 * d1) * (0.82 + 0.36 * d2) * (0.9 + 0.2 * d3);
      { // up close the ground gets its grain: aggregate, cracks and repair patches on tarmac, clods and blades elsewhere
        float nd = distance(vWP2, cameraPosition), nk = 1.0 - smoothstep(20.0, 160.0, nd);
        float mx = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)), mn = min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));
        tPaved = (1.0 - smoothstep(0.035, 0.1, mx - mn)) * (1.0 - smoothstep(0.3, 0.5, mx)) * (1.0 - tSteep);
        if (nk > 0.0) { float g1 = texture2D(detail, q1 / 1.7).b * 0.6 + texture2D(detail, q2 / 0.93 + 0.27).b * 0.4, g2 = texture2D(detail, q1.yx / 3.1).g, c1 = texture2D(detail, vWP2.xz / 19.0).r, c2 = texture2D(detail, vWP2.zx / 27.0).g;
          diffuseColor.rgb *= mix(1.0, 0.74 + 0.52 * g1, nk);
          float crack = (1.0 - smoothstep(0.0, 0.012, abs(c1 - 0.5))) * step(0.5, c2) + (1.0 - smoothstep(0.0, 0.009, abs(c2 - 0.46))) * step(0.55, c1);
          diffuseColor.rgb *= 1.0 - 0.6 * clamp(crack, 0.0, 1.0) * tPaved * nk;
          tWorn = smoothstep(0.45, 0.8, g2) * nk;
          { float soil = (1.0 - tPaved) * (1.0 - tSteep) * nk, nn2 = 1.0 - smoothstep(14.0, 90.0, nd);
            float e0 = texture2D(detail, q2 / 2.3 + 0.31).r, e1 = texture2D(detail, q2 / 2.3 + 0.31 + vec2(0.006, 0.004)).r; // clods and stones stand out of the soil: lit on one side, shaded on the other
            diffuseColor.rgb *= 1.0 + clamp((e0 - e1) * 7.0, -0.35, 0.45) * soil * (0.3 + 0.7 * tBare);
            float peb = smoothstep(0.7, 0.76, e0) * soil * (0.2 + 0.8 * tBare); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.33))) * vec3(1.5, 1.45, 1.36) + 0.02, peb * 0.55);
            float k1 = texture2D(detail, vWP2.xz / 3.3 + 0.2).r, k2 = texture2D(detail, vWP2.zx / 5.1 + 0.6).r; // dry earth cracks into plates
            float mudc = ((1.0 - smoothstep(0.0, 0.016, abs(k1 - 0.5))) + (1.0 - smoothstep(0.0, 0.014, abs(k2 - 0.48)))) * tBare * (1.0 - tVeg) * soil * nn2; diffuseColor.rgb *= 1.0 - 0.4 * clamp(mudc, 0.0, 1.0);
            float bl = texture2D(detail, q1 * vec2(2.9, 0.9)).r * 0.5 + texture2D(detail, q2 * vec2(0.9, 2.9) + 0.5).r * 0.5; // turf: the blades lie every way
            diffuseColor.rgb *= 1.0 + (bl - 0.5) * 0.45 * tVeg * (1.0 - tBare) * soil * (1.0 - smoothstep(8.0, 48.0, nd)); } }
        diffuseColor.rgb *= 1.0 - tPaved * (0.15 * smoothstep(0.58, 0.61, d2) + 0.1 * smoothstep(0.45, 0.8, d1) + 0.08 * smoothstep(0.4, 0.7, d4)); // tarmac at any distance: repair patches, oil and tyre dirt, sun-bleached stretches
        tPaved *= 0.85;
        if (uWet > 0.0) { float low = texture2D(detail, vWP2.xz / 37.0).r * 0.7 + texture2D(detail, vWP2.xz / 9.0).g * 0.3; // rain: everything darkens, water gathers in the hollows, most of all on the tarmac
          tPud = uWet * smoothstep(0.62 - 0.22 * tPaved, 0.7 - 0.2 * tPaved, low) * (1.0 - uSnow) * (1.0 - smoothstep(60.0, 700.0, nd) * 0.6);
          diffuseColor.rgb *= mix(1.0, 0.62, uWet * (0.6 + 0.4 * tPaved)); } }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec2 tu = vWP2.xz / 3.1; float a0 = texture2D(detail, tu).r, ax = texture2D(detail, tu + vec2(0.004, 0.0)).r, az = texture2D(detail, tu + vec2(0.0, 0.004)).r;
        vec3 nw = transpose(mat3(viewMatrix)) * normal; nw = normalize(nw + vec3(-(ax - a0), 0.0, -(az - a0)) * 1.8);
        { float nkn = (1.0 - smoothstep(10.0, 80.0, distance(vWP2, cameraPosition))) * (1.0 - tPaved); if (nkn > 0.0) { vec2 tv = vWP2.xz / 0.83 + 0.11; float f0 = texture2D(detail, tv).r, f1 = texture2D(detail, tv + vec2(0.012, 0.0)).r, f2 = texture2D(detail, tv + vec2(0.0, 0.012)).r; nw = normalize(nw + vec3(-(f1 - f0), 0.0, -(f2 - f0)) * 1.5 * nkn); } }
        #ifdef RING
        { vec2 bu = vWP2.xz / 2900.0, bv = vWP2.xz / 780.0 + 0.3; float e = 0.004; // light and shade for the relief sampled above
          float hx = texture2D(detail, bu + vec2(e, 0.0)).r * 0.67 + texture2D(detail, bv + vec2(e * 3.72, 0.0)).r * 0.33, hz = texture2D(detail, bu + vec2(0.0, e)).r * 0.67 + texture2D(detail, bv + vec2(0.0, e * 3.72)).r * 0.33;
          nw = normalize(nw + vec3(-(hx - tBig), 0.0, -(hz - tBig)) * 9.0 * smoothstep(30.0, 260.0, vWP2.y)); }
        #endif
        if (uSand > 0.0) { // wind ripples on loose sand: small asymmetric ripples and long megaripples, bent by noise
          float sandy = uSand * smoothstep(0.06, 0.16, diffuseColor.r - diffuseColor.b) * smoothstep(0.16, 0.3, diffuseColor.r) * smoothstep(0.55, 0.85, nw.y);
          float nn = texture2D(detail, vWP2.xz / 37.0).g * 6.0 + texture2D(detail, vWP2.xz / 11.0).r * 2.0; vec2 wd = vec2(0.82, 0.57), wd2 = vec2(0.74, 0.67);
          float p1 = dot(vWP2.xz, wd) / 0.85 + nn, p2 = dot(vWP2.xz, wd2) / 6.5 + nn * 1.7;
          float s1 = fract(p1 / 6.2832), s2 = fract(p2 / 6.2832); float g1 = s1 < 0.7 ? 1.0 / 0.7 : -1.0 / 0.3, g2 = s2 < 0.75 ? 1.0 / 0.75 : -1.0 / 0.25;
          float f1 = 1.0 - smoothstep(0.5, 1.8, fwidth(p1)), f2 = 1.0 - smoothstep(0.5, 1.8, fwidth(p2)); // ripples narrower than a pixel melt into the dune instead of sparkling
          vec2 grad = wd * g1 * 0.05 * f1 + wd2 * g2 * 0.09 * f2; nw = normalize(nw - vec3(grad.x, 0.0, grad.y) * sandy);
          diffuseColor.rgb *= 1.0 + sandy * (0.06 * g1 * 0.3 * f1 + 0.08 * (s2 - 0.5) * f2); }
        normal = normalize(mat3(viewMatrix) * nw);
        if (uSnow > 0.0) { float sn = uSnow * smoothstep(0.62, 0.9, nw.y) * smoothstep(0.2, 0.55, texture2D(detail, vWP2.xz / 23.0).r + 0.35); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82, 0.85, 0.9), sn); } }`);
  };
  m.customProgramCacheKey = () => 'terr' + (ring ? 'R' : '');
  return m;
}
export function stdMat(color, rough = 0.8, metal = 0, opts = {}) { return new THREE.MeshStandardMaterial(Object.assign({ color, roughness: rough, metalness: metal }, opts)); }
// prop material: vertex colours carry roughness in alpha
export function propMat() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0.06, map: tex('plaster') });
  const worn = Q.level !== 'bassa'; // nothing that stands outdoors stays the colour it was painted: rain runs down it, dust and mud are thrown up from the ground
  m.onBeforeCompile = (sh) => {
    if (worn) sh.vertexShader = 'varying vec3 vPW; varying float vPY;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      { vec4 w4 = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          w4 = instanceMatrix * w4;
        #endif
        vPW = (modelMatrix * w4).xyz; vPY = position.y; }`);
    sh.fragmentShader = (worn ? 'varying vec3 vPW; varying float vPY;\nfloat pH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); } float pN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(pH(i), pH(i + vec2(1.0, 0.0)), f.x), mix(pH(i + vec2(0.0, 1.0)), pH(i + vec2(1.0, 1.0)), f.x), f.y); }\n' : '') + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n float pRough = vColor.a; diffuseColor.a = 1.0;' + (worn ? `
      { float ppx = length(fwidth(vPW)), nr = 1.0 - smoothstep(0.03, 0.3, ppx);
        if (nr > 0.0) { float g1 = pN(vec2((vPW.x + vPW.z) * 4.0, vPW.y * 0.55)), g2 = pN(vPW.xz * 1.3 + vPW.y * 1.1), splash = (1.0 - smoothstep(0.0, 0.5, vPY)) * (0.35 + 0.65 * g2);
          vec3 pc = diffuseColor.rgb * (1.0 + nr * (0.2 * (g2 - 0.5) + 0.14 * (g1 - 0.5)));
          diffuseColor.rgb = mix(pc, vec3(0.27, 0.235, 0.18) * (0.7 + 0.6 * g1), nr * splash * 0.42); pRough = mix(pRough, 1.0, nr * splash * 0.6); } }` : ''))
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = pRough;');
  };
  m.customProgramCacheKey = () => 'prop' + (worn ? 'w' : '');
  return m;
}

// Pitched roofs are covered with something: curved clay tiles laid in channels and crests, flat interlocking tiles, corrugated sheet
// that rusts from the laps, slate, thatch, wooden shingles. The covering is drawn in metres on the slope (so a big roof has more
// tiles, not bigger ones), tilts the light across each crest and rib, and carries a ridge cap. The gable end below it is wall or boards.
const ROOFM = {};
export function roofMat(kind) {
  if (ROOFM[kind]) return ROOFM[kind];
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uKind = { value: kind }; sh.uniforms.uSnowB = SNOW;
    sh.vertexShader = 'varying vec3 vRW; varying float vRY;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      { vec4 w4 = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          w4 = instanceMatrix * w4;
        #endif
        vRW = (modelMatrix * w4).xyz; vRY = position.y; }`);
    sh.fragmentShader = 'varying vec3 vRW; varying float vRY; uniform float uKind, uSnowB; float gNx = 0.0, gNy = 0.0, gRo = 0.85, gMe = 0.0; vec3 gRh = vec3(1.0, 0.0, 0.0), gRs = vec3(0.0, 0.0, 1.0);\nfloat rH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); } float rN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(rH(i), rH(i + vec2(1.0, 0.0)), f.x), mix(rH(i + vec2(0.0, 1.0)), rH(i + vec2(1.0, 1.0)), f.x), f.y); }\n' + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
      { vec3 rn = normalize(cross(dFdx(vRW), dFdy(vRW))); if (rn.y < 0.0) rn = -rn; vec3 tint = diffuseColor.rgb, col = tint;
        float px = length(fwidth(vRW)), fine = 1.0 - smoothstep(0.02, 0.08, px), mid = 1.0 - smoothstep(0.08, 0.4, px), tv = 1.0 - smoothstep(0.04, 0.16, px); // tv: a tile is still bigger than a pixel, so each may have its own shade
        if (rn.y < 0.2) { // the gable end
          if (uKind > 3.5 || (uKind > 1.5 && uKind < 2.5)) { float bu = dot(vRW.xz, vec2(rn.z, -rn.x)) / 0.2; col = vec3(0.16, 0.12, 0.09) * (0.75 + 0.5 * rH(vec2(floor(bu), 3.0))) * (1.0 - 0.45 * step(fract(bu), 0.08) * fine) * mix(1.0, 0.85 + 0.3 * rN(vec2(bu * 3.0, vRW.y * 30.0)), fine); }
          else col = mix(tint, vec3(0.48, 0.45, 0.4), 0.82) * (0.9 + 0.16 * rN(vec2(vRW.x + vRW.z, vRW.y) * 3.0)) * (1.0 - 0.25 * smoothstep(0.6, 0.9, rN(vec2(vRW.x + vRW.z, vRW.y) * 0.6)));
        } else {
          vec3 rh = normalize(vec3(rn.z, 0.0, -rn.x)), rs = cross(rn, rh); gRh = rh; gRs = rs; float ru = dot(vRW, rh), rv = dot(vRW, rs); vec2 q = vec2(ru, rv);
          float moss = smoothstep(0.62, 0.86, rN(q * 0.35 + 3.0) * 0.6 + rN(q * 1.4) * 0.4) * mid, yk = length(vec2(dFdx(vRY), dFdy(vRY))) / max(px, 1e-5), dr = (1.0 - vRY) / max(yk, 1e-4); // dr: metres down the slope from the ridge
          if (uKind < 0.5) { // coppi: channels and crests, each tile lapping the one below
            float cu = ru / 0.21, ci = floor(cu), cf = fract(cu), rib = 1.0 - smoothstep(0.2, 0.5, fwidth(cu)), row = 1.0 - smoothstep(0.2, 0.5, fwidth(rv / 0.42)), tk = rib * row; // rib, row: the crests and the laps are still wider than a pixel on screen
            float cv = rv / 0.42 + 0.37 * rH(vec2(ci, 1.0)), ri = floor(cv), rf = fract(cv), h = mix(0.5, rH(vec2(ci, ri)), tk), pt = rN(vec2(ci, ri) * 0.19 + 2.0), lap = smoothstep(0.14, 0.0, rf) * tk;
            col = tint * (0.8 + 0.2 * h + 0.22 * (pt - 0.5)) * mix(vec3(1.0), vec3(1.12, 0.96, 0.82), mix(0.5, rH(vec2(ri, ci) + 4.0), tk) * 0.5 + pt * 0.5); col *= mix(0.86, 0.5 + 0.58 * sin(cf * 3.14159), rib) * (1.0 - 0.4 * lap); // tiles replaced over the years come in patches, not one by one
            col = mix(col, vec3(0.1, 0.12, 0.05) * (0.7 + 0.6 * h), moss * 0.4); col = mix(col, tint * vec3(1.45, 1.2, 0.95), step(0.975, h) * 0.55 * tk); gNx = -cos(cf * 3.14159) * 0.75 * rib; gNy = lap * 0.3; gRo = 0.9;
          } else if (uKind < 1.5) { // flat interlocking tiles in staggered rows
            float rr2 = rv / 0.34, ri = floor(rr2), rf = fract(rr2), cu = ru / 0.23 + 0.5 * mod(ri, 2.0), ci = floor(cu), cf = fract(cu), rib = 1.0 - smoothstep(0.2, 0.5, fwidth(ru / 0.23)), row = 1.0 - smoothstep(0.2, 0.5, fwidth(rr2)), tk = rib * row, h = mix(0.5, rH(vec2(ci, ri)), tk), pt = rN(vec2(ci, ri) * 0.19 + 2.0);
            col = tint * (0.82 + 0.2 * h + 0.2 * (pt - 0.5)); col *= (1.0 - 0.4 * max(smoothstep(0.09, 0.0, rf) * row, step(cf, 0.06) * tk)) * mix(1.0, 0.88 + 0.22 * rf, row); col = mix(col, vec3(0.1, 0.12, 0.05), moss * 0.35); gNy = (0.5 - rf) * 0.3 * row; gRo = 0.85;
          } else if (uKind < 2.5) { // corrugated sheet: ribs down the slope, sheets lapped, rust creeping from the laps and the low edge
            float su = ru / 0.9, sv = rv / 2.1 + 0.3 * rH(vec2(floor(su), 1.0)), h = rH(vec2(floor(su), floor(sv))), w = cos(ru * 41.9), rib = 1.0 - smoothstep(0.2, 0.5, fwidth(ru / 0.15));
            float rust = smoothstep(0.52, 0.8, rN(q * 0.5 + h * 20.0) * 0.5 + rN(vec2(ru * 2.0, rv * 0.7) + 7.0) * 0.4 + 0.3 * smoothstep(0.3, 0.0, fract(sv)) + 0.12 * rH(vec2(floor(su), 9.0)));
            col = mix(tint * (0.8 + 0.32 * h), vec3(0.17, 0.06, 0.025) * (0.7 + 0.6 * rN(q * 6.0)), rust); col *= mix(1.0, 0.76 + 0.24 * w, rib) * (1.0 - 0.38 * max(step(fract(su), 0.014), smoothstep(0.035, 0.0, fract(sv))) * mid);
            gNx = sin(ru * 41.9) * 0.6 * rib; gRo = mix(0.4, 0.95, rust); gMe = mix(0.6, 0.0, rust);
          } else if (uKind < 3.5) { // slate
            float rr2 = rv / 0.21, ri = floor(rr2), rf = fract(rr2), cu = ru / 0.3 + 0.5 * mod(ri, 2.0), ci = floor(cu), cf = fract(cu), rib = 1.0 - smoothstep(0.2, 0.5, fwidth(ru / 0.3)), row = 1.0 - smoothstep(0.2, 0.5, fwidth(rr2)), tk = rib * row, h = mix(0.5, rH(vec2(ci, ri)), tk), pt = rN(vec2(ci, ri) * 0.19 + 2.0);
            col = tint * (0.74 + 0.36 * h + 0.2 * (pt - 0.5)) * mix(vec3(1.0), vec3(0.9, 1.0, 1.12), mix(0.5, rH(vec2(ri, ci) + 2.0), tk)); col *= 1.0 - 0.45 * max(smoothstep(0.1, 0.0, rf) * row, step(cf, 0.035) * tk); col = mix(col, vec3(0.1, 0.12, 0.05), moss * 0.3); gNy = (0.5 - rf) * 0.22 * row; gRo = 0.6;
          } else if (uKind < 4.5) { // thatch: laid in layers, combed down the slope
            float lf = fract(rv / 0.55 + 0.2 * rN(vec2(ru * 0.8, 1.0))), sk = rN(vec2(ru * 34.0, rv * 2.2)) * 0.6 + rN(vec2(ru * 9.0, rv * 0.8)) * 0.4;
            col = tint * mix(0.9, 0.62 + 0.6 * sk, max(fine, mid * 0.5)) * (0.74 + 0.34 * lf) * (1.0 - 0.35 * smoothstep(0.07, 0.0, lf) * mid); col = mix(col, vec3(0.1, 0.12, 0.05), moss * 0.3); gRo = 1.0;
          } else { // wooden shingles, weathered silver here, still brown there
            float rr2 = rv / 0.26, ri = floor(rr2), rf = fract(rr2), cu = ru / 0.13 + 0.5 * mod(ri, 2.0) + 0.3 * rH(vec2(ri, 6.0)), ci = floor(cu), cf = fract(cu), rib = 1.0 - smoothstep(0.2, 0.5, fwidth(ru / 0.13)), row = 1.0 - smoothstep(0.2, 0.5, fwidth(rr2)), tk = rib * row, h = mix(0.5, rH(vec2(ci, ri)), tk);
            col = mix(tint, vec3(0.3, 0.29, 0.27), 0.55 * rN(q * 0.6 + 2.0)) * (0.72 + 0.42 * h); col *= 1.0 - 0.45 * max(smoothstep(0.1, 0.0, rf) * row, step(cf, 0.07) * tk); col = mix(col, vec3(0.1, 0.12, 0.05), moss * 0.4); gNy = (0.5 - rf) * 0.25 * row; gRo = 0.95;
          }
          if (dr < 0.2 && uKind < 3.5 && yk > 1e-4) { float seg = fract(ru / (uKind > 1.5 && uKind < 2.5 ? 1.8 : 0.42)); col = (uKind > 1.5 && uKind < 2.5 ? tint * 0.9 : tint * 1.06) * (0.8 + 0.3 * sin(dr / 0.2 * 1.5708)) * (1.0 - 0.4 * step(seg, 0.06) * fine); gNx = 0.0; gNy = 0.0; } // the ridge cap
          { float wth = rN(q * 0.22 + 11.0) * 0.6 + rN(vec2(ru * 0.9, rv * 0.25) + 5.0) * 0.4; col *= 0.66 + 0.3 * wth; col = mix(col, vec3(dot(col, vec3(0.333))), 0.12 + 0.2 * (1.0 - wth)); } // sun, soot and rain: no roof keeps the colour it was laid with
          col = mix(col, vec3(0.9, 0.92, 0.95), uSnowB * 0.92 * smoothstep(0.2, 0.5, rn.y));
        }
        diffuseColor.rgb = col; diffuseColor.a = 1.0; }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = gRo;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor = gMe;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n if (gNx != 0.0 || gNy != 0.0) normal = normalize(normal + (viewMatrix * vec4(gRh, 0.0)).xyz * gNx + (viewMatrix * vec4(gRs, 0.0)).xyz * gNy);');
  };
  m.customProgramCacheKey = () => 'roof';
  return (ROOFM[kind] = m);
}

/* ---------------- sky ---------------- */
export const sky = (() => {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      uSun: { value: new V3(0, 1, 0) }, uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uSunCol: { value: new THREE.Color() },
      uSteps: { value: Q.ultra ? 28 : Q.hi ? 16 : Q.level === 'media' ? 10 : 6 }, uCloud: { value: 0.4 }, uCloudCol: { value: new THREE.Color() }, uCloudDark: { value: new THREE.Color() }, uStars: { value: 0 }, uTime: { value: 0 }, uCloudScale: { value: 1 }, uSunDisk: { value: 1 }, uHaze: { value: 0 },
    },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `
      uniform vec3 uSun, uTop, uHor, uSunCol, uCloudCol, uCloudDark; uniform float uCloud, uStars, uTime, uCloudScale, uSunDisk, uHaze, uSteps;
      varying vec3 vDir;
      float hash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
      float hash3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float noise(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.0-2.0*f); return mix(mix(hash(i),hash(i+vec2(1,0)),u.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x), u.y); }
      float noise3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y), mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z); }
      float fbm(vec2 p){ float s=0.0,a=0.5; for(int i=0;i<5;i++){ s+=a*noise(p); p=p*2.03+vec2(1.7,9.2); a*=0.5; } return s; }
      // cloud density in a slab 0..1 (bottom..top), p in km
      float cdens(vec3 p, float hf, float cov) {
        float base = fbm(p.xz * 0.35 + vec2(uTime * 0.004, uTime * 0.0015));
        float shape = base * 0.65 + noise3(p * 1.6 + vec3(uTime * 0.01, 0.0, 0.0)) * 0.25 + noise3(p * 4.1) * 0.1;
        float prof = smoothstep(0.0, 0.18, hf) * smoothstep(1.0, 0.45, hf);
        return clamp((shape - (1.0 - cov) * 0.92) * 4.5, 0.0, 1.0) * prof;
      }
      void main(){
        vec3 d = normalize(vDir); float h = d.y; float sd = max(dot(d, uSun), 0.0), low = 1.0 - smoothstep(-0.05, 0.35, uSun.y);
        // sky: zenith to horizon, brighter and warmer near the horizon, Mie halo round the sun
        vec3 col = mix(uHor, uTop, pow(clamp(h, 0.0, 1.0), 0.38 + uHaze * 0.5));
        col = mix(col, uHor * vec3(1.06, 0.98, 0.9), (1.0 - smoothstep(0.0, 0.12, h)) * 0.4);
        col += uSunCol * (pow(sd, 6.0) * 0.18 + pow(sd, 120.0) * 0.5) * (1.0 + low * 0.3);
        { float hb = 1.0 - smoothstep(0.0, 0.4, h), az = dot(normalize(vec2(d.x, d.z) + 1e-5), normalize(vec2(uSun.x, uSun.z) + 1e-5)) * 0.5 + 0.5;
          col = mix(col, col * mix(vec3(0.92, 0.78, 1.02), vec3(1.22, 0.86, 0.6), az), low * hb * 0.6);
          col += uSunCol * vec3(1.0, 0.55, 0.3) * low * pow(az, 3.0) * (1.0 - smoothstep(0.0, 0.16, h)) * 0.22;   /* the band of glow lying on the horizon under the sun */
          col *= 1.0 - low * 0.22 * smoothstep(0.25, 0.9, h); }
        if (h < 0.0) col = mix(uHor, uHor * 0.85, smoothstep(0.0, -0.2, h));
        float disk = smoothstep(0.99955, 0.99975, sd) * uSunDisk;
        if (uStars > 0.5 && h > 0.0) {
          vec3 sp = d * 700.0; vec3 cl = floor(sp); float r = hash(cl.xy + cl.z * 7.13);
          if (r > 0.992) { vec3 f = fract(sp) - 0.5; float s = smoothstep(0.22, 0.0, length(f)); col += vec3(0.8,0.85,1.0) * s * (0.3 + (r - 0.992) * 500.0) * smoothstep(0.0, 0.2, h) * (0.7 + 0.3 * sin(uTime * 3.0 + r * 99.0)); }
        }
        if (h > 0.015 && uCloud > 0.02) {
          // volumetric layer between 1.3 and 3.2 km: march the view ray, light each sample towards the sun
          float b0 = 1.3, b1 = 3.2, t0 = b0 / h, t1 = min(b1 / h, 60.0); float n = uSteps, dt = (t1 - t0) / n;
          vec3 acc = vec3(0.0); float T = 1.0; float jit = hash(d.xz * 937.0 + fract(uTime)) * dt;
          float g = 0.6, ph = (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * dot(d, uSun), 1.5) * 0.08 + 0.6;
          for (int i = 0; i < 24; i++) {
            if (float(i) >= n || T < 0.03) break;
            float t = t0 + jit + dt * float(i); vec3 p = d * t * uCloudScale; float hf = (p.y / uCloudScale - b0) / (b1 - b0);
            float de = cdens(p, hf, uCloud);
            if (de > 0.01) {
              float dl = cdens(p + uSun * 0.35, hf + uSun.y * 0.18, uCloud);
              float light = exp(-dl * 3.2) * (1.0 - exp(-de * 2.0)) * 1.6;
              vec3 amb = mix(uCloudDark, uCloudCol, 0.35 + 0.65 * hf);
              vec3 sc = amb * 0.62 + uSunCol * light * ph * 0.9;
              float a = 1.0 - exp(-de * dt * 4.0);
              acc += T * a * sc; T *= 1.0 - a;
            }
          }
          float fade = smoothstep(0.015, 0.14, h), far = smoothstep(55.0, 18.0, t0);
          col = mix(col, acc / max(1e-3, 1.0 - T) , (1.0 - T) * fade * far);
          disk *= mix(1.0, T, fade);
          col += uSunCol * pow(sd, 18.0) * (1.0 - T) * 0.35 * fade; // silver lining
        }
        col = mix(col, uHor, uHaze * (1.0 - smoothstep(0.0, 0.5, h)) * 0.8);
        col += uSunCol * disk * 30.0 * (1.0 - uHaze * 0.8) * (1.0 - low * 0.6);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), mat);
  m.renderOrder = -10; m.frustumCulled = false;
  scene.add(m);
  return m;
})();

/* ---------------- lights ---------------- */
export const sun = new THREE.DirectionalLight(0xffffff, 3);
sun.castShadow = true;
sun.shadow.mapSize.set(Q.shadow, Q.shadow);
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.6;
scene.add(sun, sun.target);
// second, wide shadow map for everything outside the sharp one: the far city keeps its long shadows. It gives no light of its own:
// the sun's shader takes its shadow from this map wherever the near one does not reach (see the patched chunk below).
export const sunFar = new THREE.DirectionalLight(0x000000, 0);
sunFar.castShadow = true; sunFar.shadow.mapSize.set(Q.ultra ? 8192 : Q.hi ? 4096 : 2048, Q.ultra ? 8192 : Q.hi ? 4096 : 2048); sunFar.shadow.bias = -0.0015; sunFar.shadow.normalBias = 3; sunFar.shadow.radius = 0; sunFar.shadow.autoUpdate = false;
scene.add(sunFar, sunFar.target);
{ const C = THREE.ShaderChunk, old = 'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;';
  if (C.lights_fragment_begin.includes(old)) C.lights_fragment_begin = C.lights_fragment_begin.replace(old, `
		#if UNROLLED_LOOP_INDEX == 0
		{ float shd = 1.0;
		  vec2 sg0 = vec2( 0.0 ), sg1 = vec2( 0.0 );
		  #ifdef TREE_LEAF
		    #define SH_LEAF 1.0
		  #else
		    #define SH_LEAF 0.0
		  #endif
		  #ifndef TREE_LEAF
		  { vec3 sc0 = vDirectionalShadowCoord[ 0 ].xyz / vDirectionalShadowCoord[ 0 ].w; vec3 sdx = dFdx( sc0 ), sdy = dFdy( sc0 ); float sdet = sdx.x * sdy.y - sdx.y * sdy.x;
		    sg0 = abs( sdet ) > 1e-14 ? vec2( sdy.y * sdx.z - sdx.y * sdy.z, sdx.x * sdy.z - sdy.x * sdx.z ) / sdet : vec2( 0.0 ); }
		  #if NUM_DIR_LIGHT_SHADOWS > 1
		  { vec3 sc1 = vDirectionalShadowCoord[ 1 ].xyz / vDirectionalShadowCoord[ 1 ].w; vec3 sdx = dFdx( sc1 ), sdy = dFdy( sc1 ); float sdet = sdx.x * sdy.y - sdx.y * sdy.x;
		    sg1 = abs( sdet ) > 1e-14 ? vec2( sdy.y * sdx.z - sdx.y * sdy.z, sdx.x * sdy.z - sdy.x * sdx.z ) / sdet : vec2( 0.0 ); }
		  #endif
		  #endif
		  if ( directLight.visible && receiveShadow ) {
		    #if NUM_DIR_LIGHT_SHADOWS > 1
		      vec3 c0 = vDirectionalShadowCoord[ 0 ].xyz / vDirectionalShadowCoord[ 0 ].w; float kf = smoothstep( 0.43, 0.5, max( abs( c0.x - 0.5 ), abs( c0.y - 0.5 ) ) );
		      if ( kf < 1.0 ) { gShGrad = sg0; gShAdd = SH_LEAF * 0.00003; shd = getShadow( directionalShadowMap[ 0 ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ 0 ] ); }
		      if ( kf > 0.0 ) { DirectionalLightShadow sf = directionalLightShadows[ 1 ]; gShGrad = sg1; gShAdd = SH_LEAF * 0.00015; shd = mix( shd, getShadow( directionalShadowMap[ 1 ], sf.shadowMapSize, sf.shadowIntensity, sf.shadowBias, sf.shadowRadius, vDirectionalShadowCoord[ 1 ] ), kf ); }
		    #else
		      gShGrad = sg0; gShAdd = SH_LEAF * 0.00003; shd = getShadow( directionalShadowMap[ 0 ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ 0 ] );
		    #endif
		  }
		  directLight.color *= shd; gSunLit = directLight.color; }
		#endif`);
  else { sunFar.castShadow = false; sunFar.userData.ok = false; } }
// cloud shadows: the same noise as the sky's cloud layer, followed from the ground towards the sun up to the cloud base, dims the direct sun.
// Its three numbers (cover, time, scale) travel in the colour of the second light, which gives no light of its own.
THREE.ShaderChunk.lights_pars_begin += '\nvec3 gSunRaw = vec3( 0.0 ); vec3 gSunLit = vec3( 0.0 );\n';
// Soft shadows that harden where they touch: the edge of a shadow is as wide as its caster is far from the ground it falls on.
// A small search finds how far the casters are, a wider turned disc of samples then draws the edge; the sharp map near the camera only.
{ const C = THREE.ShaderChunk, a = C.shadowmap_pars_fragment.indexOf('#elif defined( SHADOWMAP_TYPE_VSM )'), b = C.shadowmap_pars_fragment.indexOf('float getShadow(');
  if (a > 0 && b > 0 && a > b) { let t = C.shadowmap_pars_fragment;
    t = t.slice(0, a) + `
			if ( shadowRadius > 0.5 ) {
				float pa = 6.2831853 * fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ); float pc = cos( pa ), ps = sin( pa ); mat2 prot = mat2( pc, ps, - ps, pc );
				float zb = 0.0, nb = 0.0;
				for ( int i = 0; i < PCSS_NA; i ++ ) { float bd = unpackRGBAToDepth( textureLod( shadowMap, shadowCoord.xy + prot * PCSS_A[ i ] * texelSize * 5.0, 0.0 ) ); if ( bd < shadowCoord.z + clamp( dot( gShGrad, prot * PCSS_A[ i ] * texelSize * 5.0 ), - 0.0008, 0.0008 ) ) { zb += bd; nb += 1.0; } }
				if ( nb > 0.5 ) {
					float pen = clamp( ( shadowCoord.z - zb / nb ) * shadowRadius, 0.0, 7.0 ) * ( 1.0 - smoothstep( 0.00005, 0.00014, shSlope ) );
					if ( pen > 1.5 && ! ( nb > float( PCSS_NA ) - 0.5 && pen < 4.5 && shadow < 0.01 ) ) {
						float wide = 0.0;
						for ( int i = 0; i < PCSS_NB; i ++ ) { vec2 po = prot * PCSS_B[ i ] * texelSize * pen; wide += step( shadowCoord.z + clamp( dot( gShGrad, po ), - 0.0008, 0.0008 ), unpackRGBAToDepth( textureLod( shadowMap, shadowCoord.xy + po, 0.0 ) ) ); }
						shadow = mix( shadow, wide / float( PCSS_NB ), smoothstep( 1.5, 3.0, pen ) );
					}
				}
			}

		` + t.slice(a);
    { const k = 'shadowCoord.z += shadowBias;', i = t.indexOf(k, t.indexOf('float getShadow(')); if (i > 0) t = t.slice(0, i) + k + `
		float shSlope = ( abs( gShGrad.x ) + abs( gShGrad.y ) ) / shadowMapSize.x; // how much the depth of this surface changes from one texel of the map to the next: a hillside the sun only grazes needs far more margin than a field
		shadowCoord.z -= min( 1.6 * shSlope, 0.0006 ) + gShAdd;
` + t.slice(i + k.length); }
    t = t.replace('float getShadow(', `vec2 gShGrad = vec2( 0.0 ); float gShAdd = 0.0;
	#define PCSS_NA ${Q.ultra ? 8 : 6}
	#define PCSS_NB ${Q.ultra ? 12 : 8}
	const vec2 PCSS_A[ 8 ] = vec2[ 8 ]( vec2( -0.61, 0.35 ), vec2( 0.19, 0.83 ), vec2( 0.72, 0.21 ), vec2( 0.3, -0.36 ), vec2( -0.27, -0.2 ), vec2( -0.45, -0.82 ), vec2( 0.86, -0.5 ), vec2( -0.93, -0.17 ) );
	const vec2 PCSS_B[ 12 ] = vec2[ 12 ]( vec2( -0.326, -0.406 ), vec2( -0.84, -0.074 ), vec2( -0.696, 0.457 ), vec2( -0.203, 0.621 ), vec2( 0.962, -0.195 ), vec2( 0.473, -0.48 ), vec2( 0.519, 0.767 ), vec2( 0.185, -0.893 ), vec2( 0.507, 0.064 ), vec2( 0.896, 0.412 ), vec2( -0.322, -0.933 ), vec2( -0.792, -0.598 ) );
	float getShadow(`);
    C.shadowmap_pars_fragment = t; } else console.warn('soft shadow patch skipped'); }
export const CSH = { ok: false };
{ const C = THREE.ShaderChunk, old = 'getDirectionalLightInfo( directionalLight, directLight );';
  if (C.lights_fragment_begin.split(old).length === 2) { CSH.ok = true;
    C.lights_fragment_begin = C.lights_fragment_begin.replace(old, old + `
		#if UNROLLED_LOOP_INDEX == 1
		  directLight.color = vec3( 0.0 );
		#endif
		#if UNROLLED_LOOP_INDEX == 0 && NUM_DIR_LIGHTS > 1
		  directLight.color *= cshShade( directionalLights[ 1 ].color, vViewPosition, viewMatrix, directionalLights[ 0 ].direction );
		#endif
		#if UNROLLED_LOOP_INDEX == 0
		  gSunRaw = directLight.color; gSunLit = directLight.color;
		#endif`);
    C.lights_pars_begin += `
float cshHash( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
float cshNoise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); vec2 u = f * f * ( 3.0 - 2.0 * f ); return mix( mix( cshHash( i ), cshHash( i + vec2( 1, 0 ) ), u.x ), mix( cshHash( i + vec2( 0, 1 ) ), cshHash( i + vec2( 1, 1 ) ), u.x ), u.y ); }
float cshShade( vec3 c, vec3 vp, mat4 vm, vec3 ld ) {
  if ( c.x < 0.02 ) return 1.0;
  mat3 r = mat3( vm ); vec3 wp = ( - vp - vm[ 3 ].xyz ) * r, L = ld * r;
  vec3 q = wp + L * ( ( 2100.0 - wp.y ) / max( L.y, 0.07 ) );
  vec2 p = q.xz * 0.00035 * c.z + vec2( c.y * 0.004, c.y * 0.0015 );
  float s = 0.0, a = 0.5; for ( int i = 0; i < 3; i ++ ) { s += a * cshNoise( p ); p = p * 2.03 + vec2( 1.7, 9.2 ); a *= 0.5; }
  float d = s * 1.107 * 0.65 + 0.2 - ( 1.0 - c.x ) * 0.92;
  return 1.0 - 0.72 * smoothstep( -0.02, 0.16, d );
}`; } }
export const hemi = new THREE.HemisphereLight(0xbfd4e8, 0xb8a07a, 0.8);
scene.add(hemi);
export const sunDir = new V3(0, 1, 0);
export function focusShadow(center, radius) {
  const cam = sun.shadow.camera;
  const tx = radius * 2 / Q.shadow, low = 1 / Math.max(0.1, sunDir.y); // the bias follows the size of a texel on the ground and the height of the sun: a soldier's boots and a wheel keep their shadow, a hillside does not stripe
  sun.shadow.normalBias = Math.min(0.6, Math.max(0.035, tx * 1.5)); sun.shadow.bias = -Math.min(0.0004, (tx * 0.9 + 0.02) / 7900); /* the rest of the margin is worked out pixel by pixel from the slope, in the shader */
  sun.shadow.radius = Q.hi && tx < 0.5 ? 7900 * (Q.ultra ? 0.024 : 0.02) / tx : 0; // how many texels of soft edge per unit of depth between caster and ground
  const cx = Math.round(center.x / tx) * tx, cz = Math.round(center.z / tx) * tx;
  sun.target.position.set(cx, center.y, cz);
  sun.position.set(cx + sunDir.x * 4000, center.y + sunDir.y * 4000, cz + sunDir.z * 4000);
  if (cam.right !== radius) { cam.left = -radius; cam.right = radius; cam.top = radius; cam.bottom = -radius; cam.near = 100; cam.far = 8000; cam.updateProjectionMatrix(); }
}
let farC = null, farT = 0;
export const FARS = { dirty: false }; // set when something big changes far away (a building comes down): the wide shadow map is redrawn at once
export function focusFar(center, dt, force) { // the wide map moves in big steps and is redrawn every few seconds, so collapsed buildings lose their shadows too
  if (!sunFar.castShadow) return; const R = Q.ultra ? 4800 : 3400, st = 500, cx = Math.round(center.x / st) * st, cz = Math.round(center.z / st) * st; farT -= dt;
  if (!force && !FARS.dirty && farC && farC.x === cx && farC.z === cz && farT > 0) return; farC = { x: cx, z: cz }; farT = 15; FARS.dirty = false;
  const cam = sunFar.shadow.camera; sunFar.target.position.set(cx, 0, cz); sunFar.position.set(cx + sunDir.x * 5000, sunDir.y * 5000, cz + sunDir.z * 5000);
  if (cam.right !== R) { cam.left = -R; cam.right = R; cam.top = R; cam.bottom = -R; cam.near = 100; cam.far = 11000; cam.updateProjectionMatrix(); }
  { const tx = R * 2 / sunFar.shadow.mapSize.x, low = 1 / Math.max(0.1, sunDir.y); sunFar.shadow.normalBias = Math.min(3, tx * 1.5); sunFar.shadow.bias = -Math.min(0.0015, tx * 0.9 / 10900); } /* houses and trees throw their shadows in the distance too, not only towers */
  sunFar.shadow.needsUpdate = true;
}
export const flashLights = [0, 1, 2].map(() => { const l = new THREE.PointLight(0xff9a50, 0, 0, 1); scene.add(l); return l; });
export const megaLight = new THREE.PointLight(0xffa050, 0, 0, 1); scene.add(megaLight);
// fires give light: a few lamps are shared out, each frame, among the fires that matter most to the camera
export const fireLights = (Q.hi ? [0, 1, 2] : Q.level === 'media' ? [0] : []).map(() => { const l = new THREE.PointLight(0xff8a3c, 0, 0, 2); l.userData = { k: 0, ph: Math.random() * 9 }; scene.add(l); return l; });
export function fireGlow(list, dt, time) { // list: [x, y, z, size], the heaviest first; a lamp stays with its fire as long as the fire is on the list
  const used = list.map(() => false), got = fireLights.map(() => -1);
  fireLights.forEach((l, i) => { if (l.userData.k <= 0) return; let b = -1, bd = 400; list.forEach((f, j) => { if (used[j]) return; const d = (f[0] - l.position.x) ** 2 + (f[1] - l.position.y) ** 2 + (f[2] - l.position.z) ** 2; if (d < bd) { bd = d; b = j; } }); if (b >= 0) { got[i] = b; used[b] = true; } });
  fireLights.forEach((l, i) => { const u = l.userData; let j = got[i];
    if (j < 0 && u.k <= 0.02) { j = used.indexOf(false); if (j >= 0) { used[j] = true; l.position.set(list[j][0], list[j][1], list[j][2]); } }
    if (j >= 0) { const f = list[j]; l.position.lerp(_fg.set(f[0], f[1], f[2]), Math.min(1, dt * 4)); u.s = f[3]; u.k = Math.min(1, u.k + dt * 2.5); } else u.k = Math.max(0, u.k - dt * 3);
    const fl = 0.78 + 0.14 * Math.sin(time * 11.3 + u.ph) + 0.1 * Math.sin(time * 23.7 + u.ph * 2.1) + 0.06 * Math.sin(time * 41 + u.ph * 0.7);
    l.intensity = u.k > 0 ? u.k * fl * 15 * Math.min(9, (u.s || 1) * (u.s || 1)) : 0; });
}
const _fg = new V3();
let flashIdx = 0;
export function flash(p, power) { const l = flashLights[flashIdx++ % flashLights.length]; l.position.copy(p); l.position.y += 3; l.intensity = power; }
export function updateLights(dt) { [...flashLights, megaLight].forEach((l, i) => { FLU.p[i].set(l.position.x, l.position.y, l.position.z, l.intensity > 0 ? Math.min(60, l.intensity * 0.012) : 0); FLU.c[i].copy(l.color); }); { const u = sky.material.uniforms, k = sun.castShadow ? Math.min(1.6, sun.intensity * 0.45) : 0; SKYU.top.value.copy(u.uTop.value); SKYU.hor.value.copy(u.uHor.value); SKYU.sun.value.copy(sunDir); SKYU.sunC.value.copy(sun.color).multiplyScalar(k);  if (CSH.ok) { sunFar.color.setRGB(sun.castShadow && Q.level !== 'bassa' && u.uSunDisk.value > 0.5 ? u.uCloud.value : 0, u.uTime.value, u.uCloudScale.value); sunFar.intensity = 1; } }
  for (const l of flashLights) { if (l.intensity > 0) { l.intensity *= Math.exp(-dt * 9); if (l.intensity < 1) l.intensity = 0; } } }
let pmrem = null, envTex = null;
export function buildEnv() {
  if (!pmrem) pmrem = new THREE.PMREMGenerator(renderer);
  if (envTex) envTex.dispose();
  const tmp = new THREE.Scene(); const s = sky.scale.x; sky.scale.setScalar(100); const pos = sky.position.clone(); sky.position.set(0, 0, 0);
  tmp.add(sky);
  envTex = pmrem.fromScene(tmp, 0.02, 0.1, 1000).texture;
  sky.scale.setScalar(s); sky.position.copy(pos); scene.add(sky);
  scene.environment = envTex;
}

/* ---------------- terrain ---------------- */
// grid lines of the terrain along one axis: closer together around the area where the action is, wider apart towards the horizon
function terrainAxis(N, half, c, r, K) {
  const Mm = 2048, cum = new Float64Array(Mm + 1); for (let i = 0; i < Mm; i++) { const x = -half + (i + 0.5) / Mm * 2 * half; cum[i + 1] = cum[i] + 1 + K * Math.exp(-(((x - c) / r) ** 2)); }
  const X = new Float32Array(N + 1); let j = 0; for (let i = 0; i <= N; i++) { const t = cum[Mm] * i / N; while (j < Mm - 1 && cum[j + 1] < t) j++; X[i] = -half + (j + (t - cum[j]) / (cum[j + 1] - cum[j] || 1)) / Mm * 2 * half; } X[0] = -half; X[N] = half;
  const L = 4096, inv = new Uint16Array(L + 1); j = 0; for (let q = 0; q <= L; q++) { const x = -half + q / L * 2 * half; while (j < N - 1 && X[j + 1] <= x) j++; inv[q] = j; }
  const idx = (x) => { let q = ((x + half) / (2 * half) * L) | 0; if (q < 0) q = 0; else if (q > L) q = L; let i = inv[q]; while (i < N - 1 && X[i + 1] <= x) i++; return i; };
  return { X, idx };
}
// what bare, steep ground is made of on this map: rgb of the rock and how far it replaces the painted colour (set by the game per theme)
export const ROCK = { value: new THREE.Vector4(0.42, 0.4, 0.38, 0.8) };
const RELIEF = { arab: { ter: 0.7, step: 40, gul: 12, rid: 70 }, africa: { ter: 0.3, step: 30, gul: 8, rid: 45 }, alpine: { ter: 0.2, step: 48, gul: 18, rid: 190 }, euro: { ter: 0, step: 40, gul: 7, rid: 50 }, siberia: { ter: 0, step: 40, gul: 8, rid: 40 }, modern: { ter: 0, step: 40, gul: 6, rid: 30 } };
/* ---------------- terrain ---------------- */
export function buildTerrain(M) {
  // more lines than before, and only gently gathered: the far ground must never be coarser than the old even grid, or banks and ridges break into teeth
  const low = Q.level === 'bassa', N = Math.round(M.seg * (low ? 1 : Q.ultra ? (M.focus ? 2.2 : 2) : M.focus ? 1.5 : 1.3)), KD = low ? 1.2 : M.focus ? 2.5 : 1.5, S = M.size, half = S / 2, N1 = N + 1;
  // the ground texture is painted first: painting lays out the town, and the terrain then knows where the roads run
  const TW = Math.min(renderer.capabilities.maxTextureSize, Q.ultra ? (M.texSize || 2048) * (M.texHi ? 4 : 2) : Q.hi ? (M.texSize || 2048) * (M.texHi ? 2 : 1) : (M.texSize || 2048)), cv = mkCanvas(TW, TW), g = cv.getContext('2d');
  const toPx = (x, z) => [(x + half) / S * TW, (z + half) / S * TW];
  M.paint(g, TW, toPx, S / TW);
  { const pn = 1024, pc = mkCanvas(pn, pn), pg = pc.getContext('2d', { willReadFrequently: true }); pg.drawImage(cv, 0, 0, pn, pn); try { W.paintPx = { d: pg.getImageData(0, 0, pn, pn).data, n: pn, S }; } catch (e) { W.paintPx = null; } } // a small copy of the painted ground, for whoever needs to know what colour the land is at a point
  const F = M.focus || { x: 0, z: 0, r: S * 0.14 }, AX = terrainAxis(N, half, clamp(F.x, -half, half), F.r, KD), AZ = terrainAxis(N, half, clamp(F.z, -half, half), F.r, KD), XS = AX.X, ZS = AZ.X;
  // roads: sampled every 12 m with their heights evened out along the way, so they are cut into slopes and carried on fills instead of draped over them
  const RG = new Map(), RC = 64, rk = (x, z) => Math.floor(x / RC) * 100003 + Math.floor(z / RC), sea = M.water ? 1 : -1e9;
  for (const rd of (M.roads ? M.roads() : [])) { const P = [];
    for (let k = 0; k < rd.pts.length - 1; k++) { const [ax, az] = rd.pts[k], [bx, bz] = rd.pts[k + 1], n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 12)); for (let q = 0; q < n; q++) { const x = ax + (bx - ax) * q / n, z = az + (bz - az) * q / n, fx = M.roadFix ? M.roadFix(x, z) : null; P.push({ x, z, h: fx ? fx.h : M.height(x, z), w: rd.w || 8, fix: !!fx, air: !!(fx && fx.air) }); } }
    if (rd.level !== false) { const h0 = P.map((p) => p.h), win = rd.grade ?? 6; for (let i = 0; i < P.length; i++) { if (P[i].fix) continue; let a = 0, c = 0; for (let q = Math.max(0, i - win); q <= Math.min(P.length - 1, i + win); q++) { a += h0[q]; c++; } P[i].h = a / c; } } /* at a bridge the road keeps the height the bridge gives it: the ramp up to the deck, the deck itself */
    for (const p of P) { if (p.h < sea || p.air) continue; /* over the spans the ground is left as it is */ const k = rk(p.x, p.z); let a = RG.get(k); if (!a) RG.set(k, (a = [])); a.push(p); } }
  let rdD = 1e9, rdP = null; const nearRoad = (x, z) => { rdD = 1e9; rdP = null; if (!RG.size) return; const cx = Math.floor(x / RC), cz = Math.floor(z / RC);
    for (let i = cx - 1; i <= cx + 1; i++) for (let k = cz - 1; k <= cz + 1; k++) { const a = RG.get(i * 100003 + k); if (!a) continue; for (const p of a) { const d = Math.hypot(p.x - x, p.z - z); if (d < rdD) { rdD = d; rdP = p; } } } };
  // relief the height functions do not have: gullies on every slope, and on dry rock the steps of the strata — cliffs and ledges. Flat ground, shores and roads are left as designed.
  const RL = M.relief === false ? null : Object.assign({}, RELIEF[M.theme || 'arab'] || RELIEF.arab, M.relief || {});
  const HF = (x, z) => {
    let h = M.height(x, z); nearRoad(x, z); const rw = rdP ? rdP.w / 2 : 0;
    if (RL && h > sea + 1 && !(M.noRelief && M.noRelief(x, z))) { const e = 7, sl = Math.hypot(M.height(x + e, z) - h, M.height(x, z + e) - h) / e, k = sstep(0.16, 0.55, sl) * (rdP ? sstep(rw + 8, rw + 50, rdD) : 1) * (M.water ? sstep(sea + 5, sea + 24, h) : 1); /* banks and beaches keep the shape they were drawn with */
      if (k > 0) { const n = fbm(x / 85 + 11, z / 85 + 7, 3), wx = x + 180 * (fbm(x / 600 + 31, z / 600, 2) - 0.5), wz = z + 180 * (fbm(x / 600, z / 600 + 47, 2) - 0.5), r1 = 1 - Math.abs(2 * fbm(wx / 430 + 5, wz / 430 + 1, 4) - 1);
        h += (r1 * r1 - 0.36) * RL.rid * Math.min(sl, 1.1) * k;   /* spurs and ravines: the steeper the mountainside, the deeper they are cut */
        h += (1 - Math.abs(2 * n - 1) - 0.55) * RL.gul * k * 2;
        if (RL.ter) { const st = RL.step * (0.8 + 0.4 * fbm(x / 700 + 3, z / 700, 2)), off = fbm(x / 260 + 9, z / 260, 2) * st, t = (h + off) / st, f = Math.floor(t); h = lerp(h, (f + sstep(0.3, 0.7, t - f)) * st - off, RL.ter * k); } } }
    if (rdP && rdD < rw + 30) h = lerp(rdP.h, h, sstep(rw + 2, rw + 30, rdD));
    if (M.apronH) { const a = M.apronH(x, z); if (a > h) h = a; } /* the earth bank at each end of a bridge */
    return h;
  };
  const hs = new Float32Array(N1 * N1);
  for (let iz = 0; iz < N1; iz++) for (let ix = 0; ix < N1; ix++) hs[iz * N1 + ix] = HF(XS[ix], ZS[iz]);
  { // woods: a coarse map of where trees grow — not on what the map painted (roads, towns, fields), not in water, not above the tree line or on cliffs
    let h0 = 1e9, h1 = -1e9; for (let i = 0; i < hs.length; i += 5) { const h = hs[i]; if (h < h0) h0 = h; if (h > h1) h1 = h; }
    const fd = M.forest || 0, tl = M.treeline || (h1 - h0 > 350 ? [h0 + (h1 - h0) * 0.52, h0 + (h1 - h0) * 0.64] : [1e9, 1e9]);
    if (FOREST.own) FOREST.own.dispose(); FOREST.own = null; FOREST.tex.value = _noFor; FOREST.at = () => 0; FOREST.p.value.set(S, fd, tl[0], tl[1]);
    if (fd > 0) { const FN = 256, D = new Uint8Array(FN * FN), fx = M._fx, XN = fx ? Math.round(Math.sqrt(fx.length)) : 0, t = 0.75 - fd * 0.5, alp = M.theme === 'alpine' ? 0.35 : 0.12;
      for (let iz = 0; iz < FN; iz++) for (let ix = 0; ix < FN; ix++) { const x = (ix + 0.5) / FN * S - half, z = (iz + 0.5) / FN * S - half, h = M.height(x, z);
        if ((M.water && h < 3) || h > tl[1]) continue;
        if (fx) { const jx = Math.min(XN - 1, Math.floor((ix + 0.5) / FN * XN)), jz = Math.min(XN - 1, Math.floor((iz + 0.5) / FN * XN)); let ex = 0; for (let a = -1; a <= 1 && !ex; a++) for (let b = -1; b <= 1; b++) { const qx = jx + b, qz = jz + a; if (qx >= 0 && qz >= 0 && qx < XN && qz < XN && fx[qz * XN + qx]) { ex = 1; break; } } if (ex) continue; }
        const e = 24, sl = Math.hypot(M.height(x + e, z) - h, M.height(x, z + e) - h) / e; if (sl > 1.1) continue;
        const n = fbm(x / 1150 + 3.1, z / 1150 + 7.7, 4) * 0.72 + fbm(x / 270 + 1.3, z / 270, 2) * 0.28 + Math.min(sl, 0.6) * alp;
        D[iz * FN + ix] = Math.round(255 * sstep(t - 0.05, t + 0.05, n) * (1 - sstep(tl[0], tl[1], h))); }
      const ft = new THREE.DataTexture(D, FN, FN, THREE.RedFormat); ft.magFilter = ft.minFilter = THREE.LinearFilter; ft.needsUpdate = true; FOREST.own = ft; FOREST.tex.value = ft;
      FOREST.at = (x, z) => { const ix = Math.floor((x + half) / S * FN), iz = Math.floor((z + half) / S * FN); return ix < 0 || iz < 0 || ix >= FN || iz >= FN ? 0 : D[iz * FN + ix] / 255; }; } }
  const pos = new Float32Array(N1 * N1 * 3), uv = new Float32Array(N1 * N1 * 2);
  for (let iz = 0; iz < N1; iz++) for (let ix = 0; ix < N1; ix++) {
    const i = iz * N1 + ix; pos[i * 3] = XS[ix]; pos[i * 3 + 1] = hs[i]; pos[i * 3 + 2] = ZS[iz];
    uv[i * 2] = (XS[ix] + half) / S; uv[i * 2 + 1] = (ZS[iz] + half) / S;
  }
  const idx = new Uint32Array(N * N * 6); let k = 0;
  for (let iz = 0; iz < N; iz++) for (let ix = 0; ix < N; ix++) {
    const a = iz * N1 + ix, b = (iz + 1) * N1 + ix, c = (iz + 1) * N1 + ix + 1, d = iz * N1 + ix + 1;
    idx[k++] = a; idx[k++] = b; idx[k++] = d; idx[k++] = b; idx[k++] = c; idx[k++] = d;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setIndex(new THREE.BufferAttribute(idx, 1));
  { // light and shade the sun's own shadows do not give: gullies and the foot of every slope sit a little darker, crests and shoulders a little lighter. It is what makes relief read from far away.
    const vc = new Float32Array(N1 * N1 * 3), at = (ix, iz) => hs[clamp(iz, 0, N) * N1 + clamp(ix, 0, N)];
    for (let iz = 0; iz < N1; iz++) for (let ix = 0; ix < N1; ix++) { const h = at(ix, iz), dx = Math.max(4, XS[Math.min(N, ix + 1)] - XS[Math.max(0, ix - 1)]) * 0.5;
      const c1 = (at(ix - 2, iz) + at(ix + 2, iz) + at(ix, iz - 2) + at(ix, iz + 2)) / 4 - h, c2 = (at(ix - 6, iz) + at(ix + 6, iz) + at(ix, iz - 6) + at(ix, iz + 6) + at(ix - 4, iz - 4) + at(ix + 4, iz + 4) + at(ix - 4, iz + 4) + at(ix + 4, iz - 4)) / 8 - h;
      const v = Math.pow(clamp(1 - 1.5 * c1 / (dx * 2) - 0.9 * c2 / (dx * 6), 0.62, 1.16), 2.2), i = (iz * N1 + ix) * 3; vc[i] = vc[i + 1] = vc[i + 2] = M.water && h < 0.5 ? 1 : v; }
    geo.setAttribute('color', new THREE.BufferAttribute(vc, 3)); }
  geo.computeVertexNormals();
  const lim = half - 1e-3;
  const H = (x, z) => {
    if (x < -half) x = -half; else if (x > lim) x = lim; if (z < -half) z = -half; else if (z > lim) z = lim;
    const ix = AX.idx(x), iz = AZ.idx(z), u = (x - XS[ix]) / (XS[ix + 1] - XS[ix]), v = (z - ZS[iz]) / (ZS[iz + 1] - ZS[iz]);
    const ha = hs[iz * N1 + ix], hb = hs[(iz + 1) * N1 + ix], hc = hs[(iz + 1) * N1 + ix + 1], hd = hs[iz * N1 + ix + 1];
    return (u + v <= 1) ? ha + (hd - ha) * u + (hb - ha) * v : hc + (hb - hc) * (1 - u) + (hd - hc) * (1 - v);
  };
  const map = toTex(cv, { flipY: false });
  const mesh = new THREE.Mesh(geo, terrainMat(map));
  mesh.receiveShadow = true;
  // the most powerful weapons reshape the ground itself: a bowl with a raised lip, scorched rock and earth
  const deform = (x, z, R, D) => {
    const cl = (v) => clamp(v, -half, lim), i0 = AX.idx(cl(x - R * 1.35)), i1 = Math.min(N, AX.idx(cl(x + R * 1.35)) + 1), j0 = AZ.idx(cl(z - R * 1.35)), j1 = Math.min(N, AZ.idx(cl(z + R * 1.35)) + 1);
    for (let iz = j0; iz <= j1; iz++) for (let ix = i0; ix <= i1; ix++) { const i = iz * N1 + ix, r = Math.hypot(XS[ix] - x, ZS[iz] - z) / R;
      const dh = r < 1 ? -D * (1 - r * r) * (0.85 + 0.15 * Math.cos(r * 3.1)) : r < 1.35 ? D * 0.14 * Math.sin((r - 1) / 0.35 * Math.PI) : 0; hs[i] += dh; pos[i * 3 + 1] = hs[i]; }
    geo.attributes.position.needsUpdate = true; geo.computeVertexNormals(); geo.computeBoundingSphere();
    const [px, pz] = toPx(x, z), pr = R * 1.5 / S * TW, grd = g.createRadialGradient(px, pz, 0, px, pz, pr);
    grd.addColorStop(0, 'rgba(38,32,28,0.95)'); grd.addColorStop(0.55, 'rgba(58,48,40,0.8)'); grd.addColorStop(0.8, 'rgba(92,80,66,0.45)'); grd.addColorStop(1, 'rgba(92,80,66,0)');
    g.fillStyle = grd; g.beginPath(); g.arc(px, pz, pr, 0, 6.2832); g.fill(); map.needsUpdate = true;
  };
  // paint on the ground texture (avalanche and landslide deposits); uploads are batched by flush()
  let dirty = false;
  const paint = (x, z, r, rgb, a) => { const [px, pz] = toPx(x, z), pr = Math.max(1.2, r / S * TW), grd = g.createRadialGradient(px, pz, 0, px, pz, pr); grd.addColorStop(0, `rgba(${rgb},${a})`); grd.addColorStop(1, `rgba(${rgb},0)`); g.fillStyle = grd; g.beginPath(); g.arc(px, pz, pr, 0, 6.2832); g.fill(); dirty = true; };
  const flush = () => { if (dirty) { map.needsUpdate = true; dirty = false; } };
  return { mesh, H, deform, paint, flush, roadDist: (x, z) => { nearRoad(x, z); return rdP ? rdD - rdP.w / 2 : 1e9; } };
}

/* ---------------- collision grid ---------------- */
let gridStamp = 1;
export class Grid {
  constructor(cell = 40) { this.c = cell; this.m = new Map(); }
  add(b) {
    const c = this.c;
    for (let ix = Math.floor(b.x0 / c); ix <= Math.floor(b.x1 / c); ix++) for (let iz = Math.floor(b.z0 / c); iz <= Math.floor(b.z1 / c); iz++) {
      const k = ix * 100003 + iz; let a = this.m.get(k); if (!a) this.m.set(k, a = []); a.push(b);
    }
  }
  hit(x, y, z, test) {
    const a = this.m.get(Math.floor(x / this.c) * 100003 + Math.floor(z / this.c)); if (!a) return null;
    for (const b of a) if (!b.dead && x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1 && y >= b.y0 && y <= b.y1 && (!test || test(b, x, y, z))) return b;
    return null;
  }
  query(x0, z0, x1, z1, cb) {
    const c = this.c, st = ++gridStamp;
    for (let ix = Math.floor(x0 / c); ix <= Math.floor(x1 / c); ix++) for (let iz = Math.floor(z0 / c); iz <= Math.floor(z1 / c); iz++) {
      const a = this.m.get(ix * 100003 + iz); if (!a) continue;
      for (const b of a) { if (b._st === st || b.dead) continue; b._st = st; cb(b); }
    }
  }
}

/* ---------------- instanced helpers ---------------- */
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new V3(), _p = new V3(), _e = new THREE.Euler(), _c = new THREE.Color();
export class Instancer {
  constructor(geo, mat, max, { shadow = true, receive = true } = {}) {
    this.mesh = new THREE.InstancedMesh(geo, mat, max); this.n = 0; this.max = max;
    this.mesh.castShadow = shadow; this.mesh.receiveShadow = receive;
  }
  add(x, y, z, sx, sy, sz, ry = 0, color = null, rx = 0, rz = 0) {
    if (this.n >= this.max) return -1;
    _p.set(x, y, z); _s.set(sx, sy, sz); _e.set(rx, ry, rz); _q.setFromEuler(_e);
    _m4.compose(_p, _q, _s); this.mesh.setMatrixAt(this.n, _m4);
    if (color !== null) { _c.set(color); this.mesh.setColorAt(this.n, _c); }
    return this.n++;
  }
  done() { this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = true; if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true; this.mesh.computeBoundingSphere(); return this.mesh; }
}
export function boxGeoBase() { const g = new THREE.BoxGeometry(1, 1, 1); g.translate(0, 0.5, 0); return g; }

/* ---------------- particles: instanced billboards, sun-lit smoke ---------------- */
const PV = `attribute vec3 iO; attribute vec2 iS; attribute vec4 iC; attribute float iT;
varying vec2 vUv; varying vec2 vQ; varying vec4 vC; varying vec3 vWP; varying float vRot; varying vec2 vZS;
void main(){
  vec4 mv = modelViewMatrix * vec4(iO, 1.0); vZS = vec2(-mv.z, iS.x);
  float c = cos(iS.y), s = sin(iS.y); vec2 q = position.xy * iS.x;
  mv.xy += vec2(c*q.x - s*q.y, s*q.x + c*q.y);
  gl_Position = projectionMatrix * mv;
  vUv = uv * 0.5 + vec2(mod(iT, 2.0), floor(iT / 2.0)) * 0.5; vQ = uv * 2.0 - 1.0; vRot = iS.y;
  vC = iC; vWP = (modelMatrix * vec4(iO, 1.0)).xyz;
}`;
const PF = `#include <packing>
uniform sampler2D map; uniform vec3 sunV, sunC, ambC; uniform vec4 uFl[4]; uniform vec3 uFlC[4]; uniform float uK; varying vec2 vZS;
#ifdef SOFT
uniform sampler2D tSD; uniform vec2 uSRes; uniform float uSN, uSF;
#endif
float softK(){
  #ifdef SOFT
    // the scene's depth behind this puff: hidden where a wall is in front, fading out where the smoke sinks into walls and ground instead of being cut by them
    float zs = -perspectiveDepthToViewZ(texture2D(tSD, gl_FragCoord.xy / uSRes).x, uSN, uSF); float dz = zs - vZS.x; if (dz <= 0.0) discard;
    return clamp(dz / max(0.4, vZS.y * 0.3), 0.0, 1.0) * smoothstep(0.4, 2.5, vZS.x);
  #else
    return 1.0;
  #endif
} varying vec2 vUv; varying vec2 vQ; varying vec4 vC; varying vec3 vWP; varying float vRot;
${FOG_GLSL}
void main(){
  vec4 t = texture2D(map, vUv); t.a *= softK();
  #ifdef ADD
    gl_FragColor = vec4(applyFog(vC.rgb * uK, vWP, 0.0), vC.a * t.a);
  #else
    float c = cos(vRot), s = sin(vRot); vec2 q = vec2(c * vQ.x - s * vQ.y, s * vQ.x + c * vQ.y) * 0.85;
    vec3 n = vec3(q, sqrt(max(0.0, 1.0 - dot(q, q))));
    float lit = 0.5 + 0.5 * dot(n, sunV);
    float thin = 1.0 - t.a, dens = t.a * vC.a;
    vec3 col = vC.rgb * (ambC * (0.75 + 0.25 * n.y) + sunC * lit * (0.5 + 0.5 * thin) * (1.0 - 0.35 * dens)); // thick cores shade themselves
    vec3 vd = normalize(vWP - cameraPosition); float fw = pow(max(dot(vd, fogSun), 0.0), 6.0);
    col += sunC * vC.rgb * fw * thin * 1.4;                                   // thin edges glow when the sun is behind the cloud
    for (int i = 0; i < 4; i++) { if (uFl[i].w <= 0.0) continue; float d = distance(vWP, uFl[i].xyz); col += uFlC[i] * (0.35 + 0.65 * vC.rgb) * uFl[i].w / (d * d * 0.02 + d + 6.0); } // firelight from the blast inside it
    gl_FragColor = vec4(applyFog(col, vWP, 1.0), vC.a * t.a);
  #endif
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
export const wind = new V3(2.5, 0, 0.8);
const PSYS = [], SOFTU = { d: { value: null }, res: { value: new THREE.Vector2(1, 1) }, n: { value: 0.3 }, f: { value: 1000 } };
// smoke, dust and fire are drawn in a pass of their own after the solid scene, so they can read its depth (soft edges) and their overdraw is not multisampled
function softMode(on) { for (const ps of PSYS) { if (ps.soft === on) continue; ps.soft = on; const m = ps.mat; m.depthTest = !on; if (on) m.defines.SOFT = 1; else delete m.defines.SOFT; m.blending = THREE.CustomBlending;
  if (ps.add) Object.assign(m, { blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  else Object.assign(m, { blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor }); m.needsUpdate = true; } }
const FLU = { p: [0, 1, 2, 3].map(() => new THREE.Vector4()), c: [0, 1, 2, 3].map(() => new THREE.Color()) }; // the blast lights, shared by every smoke system
export const ADDK = { value: 1 }; // brightness of fire and flashes: a film camera stops down for them
export class PSys {
  constructor(max, additive) {
    this.max = max; this.n = 0; this.add = additive; this.budget = max;
    const F = (k) => new Float32Array(max * k);
    this.P = F(3); this.V = F(3); this.L = F(2); this.S = F(2); this.C0 = F(4); this.C1 = F(4); this.Ro = F(2); this.T = F(1); this.D = F(3);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const A = (k) => new THREE.InstancedBufferAttribute(new Float32Array(max * k), k).setUsage(THREE.DynamicDrawUsage);
    this.aO = A(3); this.aS = A(2); this.aC = A(4); this.aT = A(1);
    g.setAttribute('iO', this.aO); g.setAttribute('iS', this.aS); g.setAttribute('iC', this.aC); g.setAttribute('iT', this.aT);
    g.instanceCount = 0; this.geo = g;
    this.mat = new THREE.ShaderMaterial({
      uniforms: Object.assign({ tSD: SOFTU.d, uSRes: SOFTU.res, uSN: SOFTU.n, uSF: SOFTU.f, uFl: { value: FLU.p }, uFlC: { value: FLU.c }, uK: ADDK, map: { value: tex('atlas') }, sunV: { value: new V3(0, 1, 0) }, sunC: { value: new THREE.Color(1, 1, 1) }, ambC: { value: new THREE.Color(0.5, 0.5, 0.5) } }, fogUniforms()),
      vertexShader: PV, fragmentShader: PF, transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, defines: additive ? { ADD: 1 } : {},
    });
    PSYS.push(this); this.soft = null;
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = additive ? 5 : 4; this.mesh.layers.set(4);
    scene.add(this.mesh);
  }
  spawn(o) {
    if (this.n >= Math.min(this.max, this.budget)) return;
    const i = this.n++;
    this.P[i * 3] = o.x; this.P[i * 3 + 1] = o.y; this.P[i * 3 + 2] = o.z;
    this.V[i * 3] = o.vx || 0; this.V[i * 3 + 1] = o.vy || 0; this.V[i * 3 + 2] = o.vz || 0;
    this.L[i * 2] = 0; this.L[i * 2 + 1] = o.life;
    this.S[i * 2] = o.s0; this.S[i * 2 + 1] = o.s1 ?? o.s0;
    for (let k = 0; k < 4; k++) { this.C0[i * 4 + k] = o.c0[k]; this.C1[i * 4 + k] = (o.c1 || o.c0)[k]; }
    this.Ro[i * 2] = o.rot ?? rr(0, 6.28); this.Ro[i * 2 + 1] = o.vrot ?? rr(-0.4, 0.4);
    this.T[i] = o.tile ?? 0; this.D[i * 3] = o.drag ?? 0; this.D[i * 3 + 1] = o.grav ?? 0; this.D[i * 3 + 2] = o.wind ?? this.dw ?? 0;
  }
  free() { return Math.min(this.max, this.budget) - this.n; }
  copy(i, w) {
    const c3 = (A) => { A[w * 3] = A[i * 3]; A[w * 3 + 1] = A[i * 3 + 1]; A[w * 3 + 2] = A[i * 3 + 2]; };
    const c2 = (A) => { A[w * 2] = A[i * 2]; A[w * 2 + 1] = A[i * 2 + 1]; };
    const c4 = (A) => { for (let k = 0; k < 4; k++) A[w * 4 + k] = A[i * 4 + k]; };
    c3(this.P); c3(this.V); c2(this.L); c2(this.S); c4(this.C0); c4(this.C1); c2(this.Ro); this.T[w] = this.T[i]; c3(this.D);
  }
  update(dt) {
    let w = 0; const O = this.aO.array, Sa = this.aS.array, Ca = this.aC.array, Ta = this.aT.array;
    for (let i = 0; i < this.n; i++) {
      const life = this.L[i * 2] + dt, ml = this.L[i * 2 + 1];
      if (life >= ml) continue;
      if (w !== i) this.copy(i, w);
      this.L[w * 2] = life;
      const t = life / ml, drag = this.D[w * 3], grav = this.D[w * 3 + 1], wf = this.D[w * 3 + 2];
      const f = Math.exp(-drag * dt);
      this.V[w * 3] *= f; this.V[w * 3 + 1] = this.V[w * 3 + 1] * f - grav * dt; this.V[w * 3 + 2] *= f;
      const we = wf * (0.4 + 0.8 * t); /* smoke takes the wind little by little as it slows and rises: plumes lean over */
      this.P[w * 3] += (this.V[w * 3] + wind.x * we) * dt; this.P[w * 3 + 1] += this.V[w * 3 + 1] * dt; this.P[w * 3 + 2] += (this.V[w * 3 + 2] + wind.z * we) * dt;
      if (grav > 0 && W.H) { const gy = W.H(this.P[w * 3], this.P[w * 3 + 2]); if (this.P[w * 3 + 1] < gy) { this.P[w * 3 + 1] = gy; this.V[w * 3] *= 0.3; this.V[w * 3 + 1] *= -0.2; this.V[w * 3 + 2] *= 0.3; } }
      this.Ro[w * 2] += this.Ro[w * 2 + 1] * dt;
      O[w * 3] = this.P[w * 3]; O[w * 3 + 1] = this.P[w * 3 + 1]; O[w * 3 + 2] = this.P[w * 3 + 2];
      const e = 1 - (1 - t) * (1 - t);
      Sa[w * 2] = this.S[w * 2] + (this.S[w * 2 + 1] - this.S[w * 2]) * e; Sa[w * 2 + 1] = this.Ro[w * 2];
      for (let k = 0; k < 3; k++) Ca[w * 4 + k] = this.C0[w * 4 + k] + (this.C1[w * 4 + k] - this.C0[w * 4 + k]) * t;
      const ta = this.add ? t : t * t; Ca[w * 4 + 3] = (this.C0[w * 4 + 3] + (this.C1[w * 4 + 3] - this.C0[w * 4 + 3]) * ta) * Math.min(1, Math.max(t * 14, life * 0.8)); /* long-lived dust is there within a second, not after a tenth of its life */
      Ta[w] = this.T[w];
      w++;
    }
    this.n = w; this.geo.instanceCount = w;
    if (w) { this.aO.needsUpdate = this.aS.needsUpdate = this.aC.needsUpdate = this.aT.needsUpdate = true; this.aO.addUpdateRange(0, w * 3); this.aS.addUpdateRange(0, w * 2); this.aC.addUpdateRange(0, w * 4); this.aT.addUpdateRange(0, w); }
    const u = this.mat.uniforms; syncFog(u);
    if (!this.add) { u.sunV.value.copy(sunDir).transformDirection(camera.matrixWorldInverse); u.sunC.value.copy(sun.color).multiplyScalar(Math.min(1.1, sun.intensity * 0.32)); u.ambC.value.copy(hemi.color).multiplyScalar(hemi.intensity * 0.55); }
  }
  clear() { this.n = 0; this.geo.instanceCount = 0; }
}

/* ---------------- guide wire ---------------- */
export class Wire {
  constructor(max = 1400) {
    this.max = max;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 2 * 3); this.nxt = new Float32Array(max * 2 * 3);
    const side = new Float32Array(max * 2); for (let i = 0; i < max; i++) { side[i * 2] = -1; side[i * 2 + 1] = 1; }
    const idx = []; for (let i = 0; i < max - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    this.aP = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage); this.aN = new THREE.BufferAttribute(this.nxt, 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.aP); g.setAttribute('aNext', this.aN); g.setAttribute('aSide', new THREE.BufferAttribute(side, 1)); g.setIndex(idx);
    g.setDrawRange(0, 0); this.geo = g;
    this.mat = new THREE.ShaderMaterial({
      uniforms: Object.assign({ res: { value: new THREE.Vector2(400, 800) }, ww: { value: 0.012 }, minPx: { value: 0.75 }, op: { value: 1 } }, fogUniforms()),
      vertexShader: `uniform vec2 res; uniform float ww, minPx; attribute vec3 aNext; attribute float aSide; varying vec3 vWP;
        void main(){
          vec4 mv = modelViewMatrix * vec4(position,1.0); vec4 c0 = projectionMatrix * mv; vec4 c1 = projectionMatrix * modelViewMatrix * vec4(aNext,1.0);
          vec2 s0 = c0.xy / max(c0.w, 0.001) * res * 0.5; vec2 s1 = c1.xy / max(c1.w, 0.001) * res * 0.5;
          vec2 dir = s1 - s0; dir = length(dir) > 1e-4 ? normalize(dir) : vec2(1.0, 0.0);
          float px = max(minPx, ww * projectionMatrix[1][1] * res.y * 0.5 / max(c0.w, 0.001));
          c0.xy += vec2(-dir.y, dir.x) * aSide * px / (res * 0.5) * c0.w;
          gl_Position = c0; vWP = position;
        }`,
      fragmentShader: `uniform float op; varying vec3 vWP; ${FOG_GLSL}\nvoid main(){ gl_FragColor = vec4(applyFog(vec3(0.035,0.035,0.03), vWP, 0.9), op);\n#include <colorspace_fragment>\n}`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 6; this.mesh.visible = false;
    scene.add(this.mesh);
  }
  set(pts) {
    const n = Math.min(pts.length, this.max); if (n < 2) { this.geo.setDrawRange(0, 0); return; }
    for (let i = 0; i < n; i++) {
      const p = pts[i], q = i < n - 1 ? pts[i + 1] : null;
      const nx = q ? q.x : p.x * 2 - pts[i - 1].x, ny = q ? q.y : p.y * 2 - pts[i - 1].y, nz = q ? q.z : p.z * 2 - pts[i - 1].z;
      for (let s = 0; s < 2; s++) { const k = (i * 2 + s) * 3; this.pos[k] = p.x; this.pos[k + 1] = p.y; this.pos[k + 2] = p.z; this.nxt[k] = nx; this.nxt[k + 1] = ny; this.nxt[k + 2] = nz; }
    }
    this.aP.needsUpdate = this.aN.needsUpdate = true;
    this.geo.setDrawRange(0, (n - 1) * 6);
    syncFog(this.mat.uniforms);
  }
}

/* ---------------- dispose helper ---------------- */
export function disposeTree(o) {
  o.traverse((c) => {
    if (c.geometry) c.geometry.dispose();
    const ms = Array.isArray(c.material) ? c.material : c.material ? [c.material] : [];
    for (const m of ms) { for (const k of ['map', 'normalMap', 'emissiveMap']) if (m[k] && !isCached(m[k])) m[k].dispose(); m.dispose(); }
  });
}
