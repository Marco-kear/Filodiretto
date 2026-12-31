// life.js — crowds on the sidewalks and squares, traffic on the streets, riflemen on roofs and balconies.
// Everything reacts to blasts: the shock front arrives at 343 m/s, people fall, run away or die, cars are flung and burn.
import { THREE, V3, W, scene, camera, sun, Q, rr, ri, rnd, pick, clamp, tex, HEAT, TAG, vehHeatMat } from './engine.js';
import * as WORLD from './world.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _s = new V3(), _p = new V3(), _e = new THREE.Euler(), _c = new THREE.Color();
const ZM = new THREE.Matrix4().makeScale(0, 0, 0), UP = new V3(0, 1, 0), XA = new V3(1, 0, 0);
export const LIFE = { blood: true, onBlood: null, people: [], cars: [], enemies: [], stats: { civDead: 0, civHurt: 0, carsDestroyed: 0, enemiesDead: 0 }, onEnemyFire: null, onEnemyDead: null, time: 0, group: null };

/* ---------------- human mesh: one geometry, animated in the vertex shader ---------------- */
// parts: 0 body 1 head 2 left leg 3 right leg 4 left arm 5 right arm 7 rifle; classes: 0 skin 1 top 2 bottom 3 hair/headwear 4 shoes 5 gun metal
const HGEO = {};
function humanGeo(female, lod = 0) { const key = (female ? 'f' : 'm') + lod; return HGEO[key] || (HGEO[key] = humanGeoBuild(female, lod)); }
// lod: the same body for people who are only a few pixels tall — coarser rounds, and none of the parts too small to see from there
function humanGeoBuild(female, lod) {
  // parts: 0 body 1 head 2/3 thighs 8/9 shins+feet 4/5 upper arms 10/11 forearms+hands 7 rifle
  // classes: 0 skin 1 top 2 bottom 3 hair/headwear 4 shoes 5 gun metal 6 belt/gear
  const P = [], N = [], A = [], C = [], I = []; // indexed: shared vertices are shaded once
  const put = (g, part, cls, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
    _e.set(rx, ry, rz); _q.setFromEuler(_e); _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz)); g.applyMatrix4(_m);
    if (lod) { g.computeBoundingBox(); const bb = g.boundingBox; if (Math.max(bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z) < (lod > 1 ? 0.3 : 0.165)) return; }
    const pa = g.attributes.position.array, na = g.attributes.normal.array, n = pa.length / 3, base = P.length / 3;
    for (let i = 0; i < n; i++) { P.push(pa[i * 3], pa[i * 3 + 1], pa[i * 3 + 2]); N.push(na[i * 3], na[i * 3 + 1], na[i * 3 + 2]); A.push(part); C.push(cls); }
    if (g.index) for (const k of g.index.array) I.push(base + k); else for (let i = 0; i < n; i++) I.push(base + i);
  };
  const cyl = (rt, rb, h, seg = 8) => new THREE.CylinderGeometry(rt, rb, h, lod > 1 ? 4 : lod ? Math.min(seg, 5) : seg, 1, lod > 1);
  const sph = (r, ws = 10, hs = 7) => new THREE.SphereGeometry(r, lod > 1 ? 4 : lod ? Math.min(ws, 6) : ws, lod > 1 ? 3 : lod ? Math.min(hs, 4) : hs);
  const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
  // classes: 0 skin 1 top 2 bottom 3 hair 4 shoes 5 gun metal 6 belt | soldiers only (hidden on civilians): 7 plate carrier 8 helmet 9 pouches/webbing 10 gloves, pads 11 gun furniture
  for (const s of [-1, 1]) {
    const th = s < 0 ? 2 : 3, sh = s < 0 ? 8 : 9;
    put(cyl(0.084, 0.066, 0.44), th, 2, s * 0.095, 0.71, 0);                  // thigh, hip pivot at 0.93
    put(sph(0.066, 8, 5), sh, 2, s * 0.095, 0.49, 0.005);                       // knee
    put(cyl(0.064, 0.046, 0.42), sh, 2, s * 0.095, 0.28, 0);                    // shin, knee pivot at 0.49
    put(box(0.098, 0.075, 0.25), sh, 4, s * 0.095, 0.04, 0.045);                // shoe
    put(cyl(0.056, 0.058, 0.16, 8), sh, 4, s * 0.095, 0.13, 0, 0, 0, 0, 1, 1, 1.05); // boot shaft (soldiers look booted, civilians get dark ankles)
    put(box(0.11, 0.11, 0.05), sh, 10, s * 0.095, 0.5, 0.06);                   // knee pad
    put(box(0.05, 0.13, 0.1), th, 9, s * 0.17, 0.74, 0.02);                     // thigh cargo pocket
  }
  if (female) put(cyl(0.155, 0.27, 0.9, 12), 0, 2, 0, 0.53, 0, 0, 0, 0, 1, 1, 0.78);
  put(cyl(0.155, 0.148, 0.16, 12), 0, 2, 0, 0.94, 0, 0, 0, 0, 1, 1, 0.66);     // hips
  put(cyl(0.165, 0.152, 0.3, 12), 0, 1, 0, 1.13, 0, 0, 0, 0, 1, 1, 0.62);      // belly
  put(cyl(0.19, 0.168, 0.26, 12), 0, 1, 0, 1.38, 0, 0, 0, 0, 1, 1, 0.64);      // chest
  put(cyl(0.12, 0.19, 0.06, 12), 0, 1, 0, 1.53, 0, 0, 0, 0, 1, 1, 0.62);       // shoulder line
  put(sph(0.092, 8, 6), 0, 1, -0.17, 1.47, 0, 0, 0, 0, 1, 0.72, 0.9); put(sph(0.092, 8, 6), 0, 1, 0.17, 1.47, 0, 0, 0, 0, 1, 0.72, 0.9); // shoulders
  put(box(0.31, 0.05, 0.21), 0, 6, 0, 1.03, 0, 0, 0, 0, 1, 1, 1);           // belt
  put(cyl(0.05, 0.057, 0.1, 8), 1, 0, 0, 1.55, 0);                            // neck
  put(sph(0.102, 14, 10), 1, 0, 0, 1.655, 0.008, 0, 0, 0, 0.9, 1.1, 1);       // head
  put(box(0.03, 0.045, 0.04), 1, 0, 0, 1.645, 0.105);                         // nose
  put(sph(0.022, 5, 4), 1, 0, -0.092, 1.65, 0, 0, 0, 0, 0.6, 1, 1); put(sph(0.022, 5, 4), 1, 0, 0.092, 1.65, 0, 0, 0, 0, 0.6, 1, 1); // ears
  if (female) put(sph(0.128, 12, 8), 1, 3, 0, 1.64, -0.035, 0, 0, 0, 1, 1.14, 1);
  else put(new THREE.SphereGeometry(0.11, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), 1, 3, 0, 1.672, -0.012);
  for (const s of [-1, 1]) {
    const ua = s < 0 ? 4 : 5, fa = s < 0 ? 10 : 11;
    put(cyl(0.056, 0.047, 0.3, 8), ua, 1, s * 0.215, 1.32, 0, 0, 0, s * 0.05);           // upper arm, shoulder pivot at 1.47
    put(cyl(0.046, 0.037, 0.27, 8), fa, female ? 1 : 0, s * 0.228, 1.03, 0, 0, 0, s * 0.03); // forearm, elbow pivot at 1.17
    put(cyl(0.05, 0.05, 0.1, 8), fa, 1, s * 0.226, 1.11, 0, 0, 0, s * 0.03);             // rolled sleeve / cuff
    put(sph(0.044, 8, 5), fa, 0, s * 0.232, 0.86, 0.01, 0, 0, 0, 0.85, 1.2, 1);          // hand
    put(sph(0.049, 8, 5), fa, 10, s * 0.232, 0.865, 0.01, 0, 0, 0, 0.85, 1.2, 1);        // glove
    put(box(0.06, 0.1, 0.03), ua, 9, s * 0.268, 1.36, 0.0);                             // shoulder patch / pocket
  }
  // rifle: stock, receiver, magazine, grip, handguard, barrel, optic
  put(box(0.042, 0.1, 0.2), 7, 11, 0.06, 1.3, -0.04); put(box(0.05, 0.085, 0.36), 7, 5, 0.06, 1.31, 0.23); put(box(0.038, 0.17, 0.07), 7, 5, 0.06, 1.2, 0.27, -0.18);
  put(box(0.035, 0.11, 0.05), 7, 11, 0.06, 1.22, 0.12, 0.25); put(box(0.056, 0.066, 0.3), 7, 11, 0.06, 1.3, 0.55); put(cyl(0.011, 0.011, 0.2, 6), 7, 5, 0.06, 1.31, 0.79, Math.PI / 2);
  put(cyl(0.022, 0.024, 0.15, 8), 7, 5, 0.06, 1.385, 0.24, Math.PI / 2); put(box(0.045, 0.05, 0.2), 7, 5, 0.06, 1.355, 0.3);
  // plate carrier: front and back plates, side panels, straps, magazine and utility pouches, radio, small assault pack
  put(box(0.3, 0.32, 0.06), 0, 7, 0, 1.31, 0.135); put(box(0.3, 0.34, 0.055), 0, 7, 0, 1.32, -0.135);
  put(box(0.06, 0.2, 0.24), 0, 7, -0.175, 1.24, 0); put(box(0.06, 0.2, 0.24), 0, 7, 0.175, 1.24, 0);
  put(box(0.065, 0.03, 0.28), 0, 7, -0.105, 1.49, 0); put(box(0.065, 0.03, 0.28), 0, 7, 0.105, 1.49, 0);
  for (const x of [-0.085, 0, 0.085]) put(box(0.075, 0.12, 0.05), 0, 9, x, 1.22, 0.185);
  put(box(0.12, 0.08, 0.04), 0, 9, 0, 1.4, 0.175); put(box(0.09, 0.12, 0.06), 0, 9, -0.13, 1.02, 0.1); put(box(0.09, 0.1, 0.06), 0, 9, 0.14, 1.0, -0.08);
  put(box(0.08, 0.16, 0.06), 0, 9, 0.1, 1.34, -0.19); put(cyl(0.005, 0.005, 0.22, 4), 0, 10, 0.12, 1.52, -0.19);
  put(box(0.24, 0.3, 0.12), 0, 7, -0.03, 1.3, -0.24); put(cyl(0.12, 0.12, 0.12, 10), 0, 7, -0.03, 1.45, -0.24, 0, 0, Math.PI / 2, 1, 1, 0.5);
  // helmet: shell, rim, cover band, night-vision mount
  put(new THREE.SphereGeometry(0.133, 14, 7, 0, Math.PI * 2, 0, Math.PI * 0.52), 1, 8, 0, 1.665, -0.008, 0, 0, 0, 1, 0.9, 1.08);
  put(new THREE.CylinderGeometry(0.139, 0.144, 0.035, 14, 1, true), 1, 8, 0, 1.66, -0.008, 0.05, 0, 0, 1, 1, 1.08);
  put(new THREE.CylinderGeometry(0.135, 0.135, 0.025, 14, 1, true), 1, 9, 0, 1.7, -0.008, 0, 0, 0, 1, 1, 1.08);
  put(box(0.05, 0.04, 0.03), 1, 10, 0, 1.73, 0.13); put(box(0.055, 0.04, 0.03), 1, 9, 0, 1.68, -0.15);
  // more soldier kit: goggles pushed up on the helmet, ear cups with a boom microphone, chin strap, elbow pads, drop-leg holster, dump pouch, canteen, boot soles, rifle sling, foregrip and suppressor
  put(box(0.17, 0.045, 0.03), 1, 10, 0, 1.745, 0.105, -0.35); put(new THREE.CylinderGeometry(0.137, 0.137, 0.022, 14, 1, true), 1, 10, 0, 1.735, -0.008, 0, 0, 0, 1, 1, 1.08);
  for (const sx of [-1, 1]) { put(cyl(0.036, 0.036, 0.03, 8), 1, 9, sx * 0.108, 1.648, 0, 0, 0, Math.PI / 2); put(box(0.012, 0.11, 0.02), 1, 9, sx * 0.1, 1.59, 0.045, -0.5);
    const ua = sx < 0 ? 4 : 5, sh = sx < 0 ? 8 : 9; put(box(0.075, 0.09, 0.05), ua, 10, sx * 0.222, 1.19, -0.035); put(box(0.104, 0.022, 0.265), sh, 10, sx * 0.095, 0.011, 0.045); }
  put(box(0.012, 0.012, 0.09), 1, 10, -0.1, 1.615, 0.055, 0.3); put(box(0.2, 0.014, 0.014), 1, 9, 0, 1.553, 0.06);
  put(box(0.05, 0.16, 0.09), 3, 9, 0.168, 0.78, 0.0); put(box(0.03, 0.11, 0.05), 3, 10, 0.2, 0.8, 0.0); put(box(0.2, 0.02, 0.2), 3, 9, 0.1, 0.84, 0);            // holster on the right thigh
  put(box(0.13, 0.14, 0.07), 0, 9, -0.09, 0.98, -0.12); put(cyl(0.045, 0.045, 0.13, 8), 0, 7, 0.15, 1.0, 0.07);                                                  // dump pouch, canteen
  put(box(0.03, 0.42, 0.012), 0, 9, -0.06, 1.33, 0.172, 0, 0, 0.55);                                                                                                // sling across the chest
  put(box(0.03, 0.09, 0.035), 7, 11, 0.06, 1.24, 0.5); put(cyl(0.02, 0.02, 0.16, 8), 7, 5, 0.06, 1.31, 0.93, Math.PI / 2); put(box(0.025, 0.03, 0.07), 7, 5, 0.092, 1.31, 0.62); // foregrip, suppressor, weapon light
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  { const PC = new Float32Array(A.length * 2); for (let k = 0; k < A.length; k++) { PC[k * 2] = A[k]; PC[k * 2 + 1] = C[k]; } g.setAttribute('aPC', new THREE.Float32BufferAttribute(PC, 2)); } // part + class share one attribute (vertex attribute slots are scarce)
  g.setIndex(I); g.computeBoundingSphere(); return g;
}
// poses: 0 walk/stand, 1 aim, 2 hands up, 3 talking gestures, 4 phone, 5 sitting, 6 crouch & aim, 7 carry (stretcher)
const HUMAN_GLSL = `attribute vec4 aR; attribute float aClip; varying float vClipY; attribute float aTag; varying float vTag; attribute vec2 aPC;
#define aPart aPC.x
#define aCls aPC.y
  attribute vec4 aAnim; attribute vec3 aC0; attribute vec3 aC1; attribute vec3 aC2; attribute vec3 aC3; uniform float uTime; varying vec3 vPC; varying vec3 vLP; varying vec3 vCx;
vec3 hRot(vec3 v, float a, float py, float pz) { float c = cos(a), s = sin(a); v.y -= py; v.z -= pz; return vec3(v.x, v.y * c - v.z * s + py, v.y * s + v.z * c + pz); }
vec3 hUnpack(float f) { float a = floor(f / 65536.0), r = f - a * 65536.0, b = floor(r / 256.0), c = r - b * 256.0; return vec3(a, b, c) * (6.2831853 / 255.0) - 3.1415927; }
vec3 hRotZ(vec3 v, float a, float px, float py) { float c = cos(a), s = sin(a); v.x -= px; v.y -= py; return vec3(v.x * c - v.y * s + px, v.x * s + v.y * c + py, v.z); }
vec3 hRotY(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x * c + v.z * s, v.y, -v.x * s + v.z * c); }
#define hPid mod(floor(aAnim.w + 0.001), 16.0)
float hCarry() { float p1 = hPid, p0 = floor(aAnim.w / 16.0 + 0.001), t = fract(aAnim.w); return mix(p1 == 1.0 || p1 == 6.0 ? 0.0 : 1.0, p0 == 1.0 || p0 == 6.0 ? 0.0 : 1.0, t); } /* how far the rifle is lowered from the aim */
// joint angles of one pose: hip, knee, shoulder, elbow, forward lean
void hPar(float pose, float side, float ph, float amp, float armed, out float hip, out float knee, out float sh, out float el, out float lean, out float inw) {
  float sw = sin(ph), run = smoothstep(0.5, 0.72, amp); inw = 0.0;
  hip = side * sw * amp + run * 0.12; knee = amp * (0.15 + 1.1 * max(0.0, sin(ph * side + 1.9 * side + 1.2))) * (1.0 + run * 0.25);
  sh = -side * sw * amp * 0.85; el = -0.25 - amp * 0.55 - run * 0.8;                                  /* running: elbows bent, arms pumping */
  if (armed > 0.5 && pose == 0.0) { sh = (side > 0.0 ? -0.12 : -0.42) - side * sw * amp * 0.1; el = side > 0.0 ? -1.15 : -0.8; inw = 0.5; } /* rifle carried low across the body, both hands on it */
  if (pose == 1.0) { sh = side > 0.0 ? -1.15 : -1.4; el = side > 0.0 ? -0.55 : -0.05; inw = armed * 0.26; }
  if (pose == 2.0) { sh = -2.75 + sw * 0.25; el = -0.2; }
  if (pose == 3.0) { if (side < 0.0) { sh = -0.55 + sin(uTime * 2.3 + aAnim.x) * 0.3; el = -1.3 + sin(uTime * 3.1 + aAnim.x) * 0.3; } else { sh = 0.05; el = -0.15; } }
  if (pose == 4.0) { if (side < 0.0) { sh = -0.35; el = -2.4; } else { sh = 0.0; el = -0.12; } }
  if (pose == 5.0) { hip = -1.5; knee = 1.5; sh = -0.25; el = -0.9; }
  if (pose == 6.0) { hip = -1.15 + side * 0.25; knee = 1.95; sh = side > 0.0 ? -1.15 : -1.4; el = side > 0.0 ? -0.55 : -0.05; inw = armed * 0.26; }
  if (pose == 7.0) { sh = -0.35; el = -0.45; }
  lean = pose == 6.0 ? 0.35 : mix(0.04 * amp, 0.2, run);
}
void hPose(inout vec3 v, inout vec3 n) {
  float ph = uTime * aAnim.y + aAnim.x, sw = sin(ph), amp = aAnim.z, pose = hPid, pose0 = floor(aAnim.w / 16.0 + 0.001), bl = fract(aAnim.w);
  float side = (aPart == 2.0 || aPart == 8.0 || aPart == 4.0 || aPart == 10.0) ? 1.0 : -1.0, armed = aC3.g > 1.5 ? 1.0 : 0.0;
  float hip, knee, sh, el, lean0, inw; hPar(pose, side, ph, amp, armed, hip, knee, sh, el, lean0, inw);
  if (bl > 0.01) { float h2, k2, s2, e2, l2, i2; hPar(pose0, side, ph, amp, armed, h2, k2, s2, e2, l2, i2); inw = mix(inw, i2, bl); hip = mix(hip, h2, bl); knee = mix(knee, k2, bl); sh = mix(sh, s2, bl); el = mix(el, e2, bl); lean0 = mix(lean0, l2, bl); } /* one pose flows into the next */
  bool leg = aPart == 2.0 || aPart == 3.0 || aPart == 8.0 || aPart == 9.0, aiming = pose == 1.0 || pose == 6.0, still = amp < 0.05;
  float rec = aiming && still && aAnim.y > 20.0 ? pow(max(0.0, sin(ph)), 6.0) : 0.0;                 /* each shot kicks the shoulder back */
  float spA = 0.0, spL = 0.0, spine = 0.0, rag = pose == 8.0 ? 1.0 : 0.0;
  if (rag > 0.5) { vec3 r0 = hUnpack(aR.x), r1 = hUnpack(aR.y), r2 = hUnpack(aR.z), r3 = hUnpack(aR.w);
    hip = side > 0.0 ? r0.x : r0.y; knee = side > 0.0 ? r0.z : r1.x; sh = side > 0.0 ? r1.y : r1.z; el = side > 0.0 ? r2.x : r2.y; spA = side > 0.0 ? r2.z : r3.x; spL = r3.y * (side > 0.0 ? 1.0 : 0.75); spine = r3.z; }
  if (aPart == 8.0 || aPart == 9.0) { v = hRot(v, knee, 0.49, 0.0); n = hRot(n, knee, 0.0, 0.0); }
  if (leg) { v = hRot(v, hip, 0.93, 0.0); n = hRot(n, hip, 0.0, 0.0); if (spL != 0.0) { v = hRotZ(v, -side * spL, -side * 0.095, 0.93); n = hRotZ(n, -side * spL, 0.0, 0.0); } }
  if (aPart == 10.0 || aPart == 11.0) { v = hRot(v, el, 1.17, 0.0); n = hRot(n, el, 0.0, 0.0); }
  if (aPart == 4.0 || aPart == 5.0 || aPart == 10.0 || aPart == 11.0) { v = hRot(v, sh - rec * 0.05, 1.47, 0.0); n = hRot(n, sh, 0.0, 0.0); if (inw != 0.0 && rag < 0.5) { v.x += side * 0.2; v = hRotY(v, side * inw); v.x -= side * 0.2; n = hRotY(n, side * inw); } /* both hands come in to the rifle */ if (spA != 0.0) { v = hRotZ(v, -side * spA, -side * 0.2, 1.47); n = hRotZ(n, -side * spA, 0.0, 0.0); } }
  float lean = rag > 0.5 ? spine : lean0 - rec * 0.07;
  if (rag > 0.5 && aPart == 1.0) { v = hRotZ(v, spine * 0.8 + spL - 0.2, 0.0, 1.55); n = hRotZ(n, spine * 0.8 + spL - 0.2, 0.0, 0.0); }
  if (v.y > 0.95 && !leg) { v = hRot(v, lean, 0.95, 0.0); n = hRot(n, lean, 0.0, 0.0); }
  if (rag < 0.5) {
    if (!leg) { float up = smoothstep(0.95, 1.4, v.y);
      float tw = -sw * amp * 0.16 * up + (aiming ? sin(uTime * 0.9 + aAnim.x) * 0.025 : 0.0);          /* shoulders turn against the hips; an aimed rifle is never perfectly still */
      if (aPart == 1.0) tw *= 0.35;                                                                 /* the head stays on the target */
      v = hRotY(v, tw); n = hRotY(n, tw);
      if (still && pose < 5.0) { float br = sin(uTime * 1.7 + aAnim.x * 2.3); v.z *= 1.0 + 0.035 * br * smoothstep(1.02, 1.25, v.y) * (1.0 - smoothstep(1.42, 1.56, v.y)); v.y += 0.004 * br * up; } /* breathing */
      v.z -= rec * 0.018 * up; }
    v.x += sin(ph) * 0.022 * amp * (leg ? 0.5 : 1.0);                                                /* weight passing from one foot to the other */
    if (still && pose < 5.0) { float ws = sin(uTime * 0.45 + aAnim.x * 1.7) * 0.022; v = hRotZ(v, ws, 0.0, 0.0); n = hRotZ(n, ws, 0.0, 0.0); } /* standing people shift their weight */
  }
  v.y += abs(cos(ph)) * 0.03 * amp * (1.0 + smoothstep(0.5, 0.72, amp) * 0.6);
  if (pose < 5.0 && still && aPart == 1.0) { v = hRot(v, sin(uTime * 0.4 + aAnim.x * 3.0) * 0.08, 1.55, 0.0); v = hRotY(v - vec3(0.0, 0.0, 0.0), sin(uTime * 0.23 + aAnim.x * 5.0) * 0.22 * (aiming ? 0.0 : 1.0)); } /* looking around */
}
`;
// marked enemies: drawn again on top of everything into a mask, which the final pass turns into a red outline seen through walls
function humanTagMat() {
  const m = new THREE.MeshBasicMaterial({ color: 0xff0000, depthTest: false, depthWrite: false, fog: false });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = LIFE.uTime; Object.assign(sh.uniforms, TAG.u);
    sh.vertexShader = HUMAN_GLSL + sh.vertexShader
      .replace('#include <begin_vertex>', `vec3 hv = position; vec3 hn = vec3(0.0, 1.0, 0.0); hPose(hv, hn); vec3 transformed = hv;
      bool armed = aC3.g > 1.5; if (aPart == 7.0) { if (!armed || hPid == 8.0) transformed = vec3(0.0, 1.2, 0.0); else transformed = hRot(transformed, hCarry(), 1.25, 0.15); }
      if (aCls > 6.5 && !armed) transformed = vec3(0.0, 1.2, 0.0); vClipY = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).y - aClip; vTag = aTag; vPC = vec3(1.0);`).replace('#include <project_vertex>', '#include <project_vertex>\n vVZ = -mvPosition.z;');
    sh.vertexShader = 'varying float vVZ;\n' + sh.vertexShader;
    sh.fragmentShader = 'varying float vClipY; varying float vTag; varying float vVZ; uniform sampler2D tSceneD; uniform vec2 uTRes; uniform float uTN, uTF;\n' + sh.fragmentShader.replace('#include <dithering_fragment>', `#include <dithering_fragment>
      if (vTag < 0.5 || vClipY < 0.0) discard;
      float d = texture2D(tSceneD, gl_FragCoord.xy / uTRes).x, sz = (uTN * uTF) / (uTF - d * (uTF - uTN));
      gl_FragColor = vec4(1.0, sz < vVZ - max(0.5, vVZ * 0.006) ? 1.0 : 0.0, 0.0, 1.0);`);
  };
  m.customProgramCacheKey = () => 'humanTag2';
  return m;
}
// cloth: soldiers wear a camouflage pattern, everyone gets faint fabric variation and darker folds low on the body
const HUMAN_FS = `varying vec3 vPC; varying float vClipY; uniform float uHeat; varying vec3 vLP; varying vec3 vCx;
float hH(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float hN(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hH(i), hH(i + vec3(1, 0, 0)), f.x), mix(hH(i + vec3(0, 1, 0)), hH(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(hH(i + vec3(0, 0, 1)), hH(i + vec3(1, 0, 1)), f.x), mix(hH(i + vec3(0, 1, 1)), hH(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
vec3 hCloth(vec3 c) {
  float cls = vCx.x, fw = length(fwidth(vLP)) * 12.0, near = 1.0 - smoothstep(0.35, 1.0, fw);
  bool cloth = cls > 0.5 && cls < 2.5 || cls > 6.5 && cls < 9.5;
  if (cloth && vCx.y > 0.5) { // woodland-style camo: dark olive and brown blobs over the base colour, fading to its average far away
    vec3 p = mat3(0.8, 0.36, -0.48, -0.6, 0.48, -0.64, 0.0, 0.8, 0.6) * (vLP * vec3(7.0, 5.0, 7.0)); p += vec3(hN(p * 1.7 + 5.0), hN(p * 1.7 + 9.0), hN(p * 1.7 + 13.0)) * 0.9; // rotated and warped so the blobs are organic, not square
    float a = hN(p) * 0.65 + hN(p * 2.3 + 7.0) * 0.35, b = hN(p * 1.4 + 31.0) * 0.6 + hN(p * 3.1 + 3.0) * 0.4;
    vec3 dark = c * vec3(0.5, 0.55, 0.45), brown = c * vec3(1.35, 1.05, 0.7), light = c * vec3(1.35, 1.38, 1.15);
    vec3 cam = c; cam = mix(cam, light, smoothstep(0.6, 0.68, hN(p * 2.0 + 17.0)) * 0.6); cam = mix(cam, brown, smoothstep(0.54, 0.6, b)); cam = mix(cam, dark, smoothstep(0.53, 0.6, a));
    c = mix(c * 0.95, cam, near);
  }
  if (cloth) c *= 0.93 + 0.14 * mix(0.5, hN(vLP * vec3(28.0, 9.0, 28.0)), near); // weave and creases
  float y = vLP.y, part = vCx.z;
  if (cls < 0.5 && abs(part - 1.0) < 0.5 && vLP.z > 0.05) { // face: eye sockets, brows, mouth
    vec2 e = vec2(abs(vLP.x) - 0.036, (y - 1.672) * 1.6); float eye = 1.0 - smoothstep(0.012, 0.022, length(e));
    float brow = (1.0 - smoothstep(0.006, 0.012, abs(y - 1.697))) * step(abs(vLP.x), 0.06) * step(0.012, abs(vLP.x));
    float mouth = (1.0 - smoothstep(0.003, 0.008, abs(y - 1.608))) * step(abs(vLP.x), 0.026);
    c *= 1.0 - 0.55 * max(max(eye, brow * 0.8), mouth * 0.6) * near;
  }
  c *= mix(0.7, 1.0, smoothstep(0.0, 0.75, y));                  // legs and feet in the shade of the body
  if (part < 0.5) c *= mix(0.8, 1.0, smoothstep(0.9, 1.05, y)) * (1.0 - 0.12 * smoothstep(1.45, 1.6, y)); // under the belt, top of the shoulders
  return c;
}
`;
function humanDepthMat() { // shadows follow the posed body
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = LIFE.uTime;
    sh.vertexShader = HUMAN_GLSL + sh.vertexShader.replace('#include <begin_vertex>', `vec3 hv = position; vec3 hn = vec3(0.0, 1.0, 0.0); hPose(hv, hn); vec3 transformed = hv;
      bool armed = aC3.g > 1.5; if (aPart == 7.0) { if (!armed || hPid == 8.0) transformed = vec3(0.0, 1.2, 0.0); else transformed = hRot(transformed, hCarry(), 1.25, 0.15); }
      if (aCls > 6.5 && !armed) transformed = vec3(0.0, 1.2, 0.0); vClipY = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).y - aClip;`);
    sh.fragmentShader = 'varying float vClipY;\n' + sh.fragmentShader.replace('void main() {', 'void main() {\n if (vClipY < 0.0) discard;');
  };
  m.customProgramCacheKey = () => 'humanDepth';
  return m;
}
function humanMat() {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.86, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = LIFE.uTime; sh.uniforms.uHeat = HEAT.u;
    sh.vertexShader = HUMAN_GLSL + sh.vertexShader
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        vec3 hv = position; hPose(hv, objectNormal);`)
      .replace('#include <begin_vertex>', `vec3 transformed = hv;
        bool armed = aC3.g > 1.5; vec3 hc = armed ? aC3 - vec3(0.0, 2.0, 0.0) : aC3;
        if (aPart == 7.0) { if (!armed || hPid == 8.0) transformed = vec3(0.0, 1.2, 0.0); else transformed = hRot(transformed, hCarry(), 1.25, 0.15); }
        if (aCls > 6.5 && !armed) transformed = vec3(0.0, 1.2, 0.0);
        vLP = position; vCx = vec3(armed && aCls < 0.5 && aPart > 9.5 && position.y > 0.88 ? 1.0 : aCls, armed ? 1.0 : 0.0, aPart);
        vClipY = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).y - aClip; vTag = aTag;
        vPC = aCls < 0.5 ? (armed && aPart > 9.5 && position.y > 0.88 ? aC1 : aC0) : aCls < 1.5 ? aC1 : aCls < 2.5 ? aC2 : aCls < 3.5 ? hc : aCls < 4.5 ? vec3(0.035, 0.032, 0.03) : aCls < 5.5 ? vec3(0.03, 0.032, 0.03) : aCls < 6.5 ? aC2 * 0.6 : aCls < 7.5 ? aC1 * 0.78 : aCls < 8.5 ? hc * 0.95 : aCls < 9.5 ? mix(aC2, aC1, 0.5) * 0.72 : aCls < 10.5 ? vec3(0.03, 0.03, 0.028) : vec3(0.05, 0.048, 0.04);`);
    sh.fragmentShader = HUMAN_FS + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n if (vClipY < 0.0) discard; diffuseColor.rgb *= hCloth(vPC);')
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n if (uHeat > 0.5) gl_FragColor = vec4(vec3(0.95), 1.0);');
  };
  m.customProgramCacheKey = () => 'human4';
  return m;
}

LIFE.uTime = { value: 0 };
const SKIN = ['#e3b896', '#d1a07c', '#b98560', '#9c6a48', '#7a5038', '#5e3b28', '#efc9ad'];
const TOP_M = ['#f2f2ee', '#e8e4da', '#9bb7d4', '#5f7fa8', '#8a8f94', '#3a3d42', '#c8b48e', '#6b7650', '#a33b32', '#2f3d5a', '#d8c9a3', '#f0e6c8', '#3f6b5a', '#b87a3a'];
const BOT_M = ['#2b3442', '#3a4150', '#1f2226', '#8a7a5e', '#5b5a52', '#c8bca4', '#454a3a', '#2d2d30'];
const TOP_F = ['#151517', '#1d1c20', '#2a2a30', '#7a3a4a', '#3a4a6a', '#c8a080', '#5a6a5a', '#a84a5a', '#e0d4c0', '#6a5a8a'];
const SCARF = ['#151517', '#f0ece4', '#c8b8a0', '#8a5a6a', '#4a5a7a', '#d8c8d8', '#2a2a2a', '#6a3a3a'];
const HAIR = ['#141210', '#1e1712', '#2b2018', '#3a2a1c', '#6a6a66', '#d8d6d0', '#f2f0ea', '#c83a3a'];
const WEST_TOP = ['#f2f2ee', '#1d1e22', '#2f4c7a', '#9bb7d4', '#c8ccd0', '#a33b32', '#e0c040', '#3f6b4a', '#d88a2a', '#6a5a8a', '#e8b8c0', '#5a7ea8', '#8a8f94', '#c8b48e', '#2a6a6a', '#f0e6c8', '#b02a5a', '#4a4a50'];
const WEST_BOT = ['#2b3442', '#3a4f6e', '#1f2226', '#4a5a7a', '#8a7a5e', '#5b5a52', '#c8bca4', '#2d2d30', '#6a6a70', '#1a2a4a'];
const WEST_HAIR = ['#141210', '#2b2018', '#3a2a1c', '#5a3a22', '#7a5530', '#a07a4a', '#c8a468', '#d8c088', '#8a3a1e', '#6a6a66', '#d8d6d0'];
const COAT = ['#1d1e22', '#2a2a30', '#3a3a3e', '#4a3a2e', '#2a3a4a', '#5a4a3a', '#3a4a3a', '#6a2a2a', '#7a7a7a', '#8a7a5a'];
const AFR = ['#e8a020', '#c83a20', '#2a8a4a', '#e0c030', '#1a5a9a', '#8a2a6a', '#d86a20', '#f2f2ee', '#3a7a3a', '#c8a040', '#a01a2a', '#2a2a6a'];
const SKIN_T = { euro: ['#f2d2b8', '#e8c0a0', '#e3b896', '#d1a07c', '#efc9ad', '#f6dcc8', '#b98560', '#7a5038'], siberia: ['#f2d2b8', '#e8c0a0', '#e3b896', '#efc9ad', '#f6dcc8', '#d1a07c'], africa: ['#7a5038', '#5e3b28', '#4a2e1e', '#3a2418', '#9c6a48', '#6a4430'] };
SKIN_T.alpine = SKIN_T.euro; SKIN_T.modern = SKIN_T.euro.concat(['#9c6a48', '#5e3b28', '#d8b090']);
let THEME = 'arab';
const lin = (hex) => { _c.set(hex); return [_c.r, _c.g, _c.b]; };

const HATTR = [['aAnim', 4], ['aC0', 3], ['aC1', 3], ['aC2', 3], ['aC3', 3], ['aClip', 1], ['aTag', 1], ['aR', 4]];
const _fr = new THREE.Frustum(), _pm = new THREE.Matrix4(), _sp = new THREE.Sphere();
// a mesh that exists only to cast shadows: it has instances while the shadow map is drawn and none in the picture itself
function shadowOnly(m) { m.userData.n = 0; m.onBeforeShadow = function () { this.count = this.userData.n; }; m.onBeforeRender = function () { this.count = 0; }; m.onAfterRender = function () { this.count = this.userData.n; }; }
let NULLMAT = null; const nullMat = () => NULLMAT || (NULLMAT = new THREE.ShaderMaterial({ vertexShader: 'void main(){ gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }', fragmentShader: 'void main(){ gl_FragColor = vec4(0.0); }' }));
// The pool keeps everybody's state in plain arrays. What the graphics card gets each frame is packed from them: only the people in view,
// the near ones with the full body and the far ones (a few pixels tall) with the light one; shadows are cast by the light body, and only inside the shadow map.
class HumanPool {
  constructor(female, cap) {
    this.cap = cap; this.n = 0; const g = new THREE.BufferGeometry();
    this.attr = {};
    for (const [nm, k] of HATTR) { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * k), k); g.setAttribute(nm, a); this.attr[nm] = a; }
    this.attr.aClip.array.fill(-1e5);
    this.mesh = new THREE.InstancedMesh(g, nullMat(), cap); this.mesh.count = 0; // state only: never drawn
    const mk = (base, kind) => { const gg = new THREE.BufferGeometry(); gg.setIndex(base.index); for (const k in base.attributes) gg.setAttribute(k, base.attributes[k]); const at = {};
      for (const [nm, k] of HATTR) { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * k), k); a.setUsage(THREE.DynamicDrawUsage); gg.setAttribute(nm, a); at[nm] = a; }
      const m = new THREE.InstancedMesh(gg, kind === 'sh' ? nullMat() : humanMat(), cap); m.count = 0; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      if (kind === 'sh') { m.castShadow = true; m.customDepthMaterial = humanDepthMat(); shadowOnly(m); } else { m.receiveShadow = true; m.layers.enable(2); m.layers.enable(3); TAG.list.push({ o: m, m: humanTagMat() }); }
      return { m, at, n: 0 }; };
    this.hi = mk(humanGeo(female, 0), 'hi'); this.lo = mk(humanGeo(female, 1), 'lo'); this.lo2 = mk(humanGeo(female, 2), 'lo'); this.sh = mk(humanGeo(female, 2), 'sh'); this.meshes = [this.hi.m, this.lo.m, this.lo2.m, this.sh.m];
  }
  pack() {
    const M = this.mesh.instanceMatrix.array, n = this.mesh.count, A = this.attr, cp = camera.position, kf = Math.tan(camera.fov * Math.PI / 360) / 0.57735, lim = Q.ultra ? 230 : Q.hi ? 150 : Q.level === 'media' ? 120 : 90;
    const shOn = sun.castShadow, st = sun.target.position, sr = sun.shadow.camera.right * 1.45, H = this.hi, L = this.lo, L2 = this.lo2, S = this.sh; H.n = L.n = L2.n = S.n = 0;
    const aA = A.aAnim.array, a0 = A.aC0.array, a1 = A.aC1.array, a2 = A.aC2.array, a3 = A.aC3.array, aK = A.aClip.array, aT = A.aTag.array, aR = A.aR.array;
    for (const D of [H, L, L2, S]) if (!D.arr) D.arr = [D.m.instanceMatrix.array, D.at.aAnim.array, D.at.aC0.array, D.at.aC1.array, D.at.aC2.array, D.at.aC3.array, D.at.aClip.array, D.at.aTag.array, D.at.aR.array];
    const put = (D, i) => { const j = D.n++, R = D.arr, dm = R[0], o = i * 16, p = j * 16, i3 = i * 3, j3 = j * 3, i4 = i * 4, j4 = j * 4; let b;
      dm[p] = M[o]; dm[p + 1] = M[o + 1]; dm[p + 2] = M[o + 2]; dm[p + 3] = M[o + 3]; dm[p + 4] = M[o + 4]; dm[p + 5] = M[o + 5]; dm[p + 6] = M[o + 6]; dm[p + 7] = M[o + 7]; dm[p + 8] = M[o + 8]; dm[p + 9] = M[o + 9]; dm[p + 10] = M[o + 10]; dm[p + 11] = M[o + 11]; dm[p + 12] = M[o + 12]; dm[p + 13] = M[o + 13]; dm[p + 14] = M[o + 14]; dm[p + 15] = M[o + 15];
      b = R[1]; b[j4] = aA[i4]; b[j4 + 1] = aA[i4 + 1]; b[j4 + 2] = aA[i4 + 2]; b[j4 + 3] = aA[i4 + 3];
      b = R[2]; b[j3] = a0[i3]; b[j3 + 1] = a0[i3 + 1]; b[j3 + 2] = a0[i3 + 2]; b = R[3]; b[j3] = a1[i3]; b[j3 + 1] = a1[i3 + 1]; b[j3 + 2] = a1[i3 + 2];
      b = R[4]; b[j3] = a2[i3]; b[j3 + 1] = a2[i3 + 1]; b[j3 + 2] = a2[i3 + 2]; b = R[5]; b[j3] = a3[i3]; b[j3 + 1] = a3[i3 + 1]; b[j3 + 2] = a3[i3 + 2];
      R[6][j] = aK[i]; R[7][j] = aT[i]; b = R[8]; b[j4] = aR[i4]; b[j4 + 1] = aR[i4 + 1]; b[j4 + 2] = aR[i4 + 2]; b[j4 + 3] = aR[i4 + 3]; };
    for (let i = 0; i < n; i++) { const o = i * 16; if (M[o] === 0 && M[o + 5] === 0) continue; const x = M[o + 12], y = M[o + 13], z = M[o + 14];
      if (shOn && Math.abs(x - st.x) < sr && Math.abs(z - st.z) < sr) put(S, i);
      const d = Math.hypot(x - cp.x, y - cp.y, z - cp.z); _sp.center.set(x, y + 0.9, z); _sp.radius = 2.4 + d * 0.1; if (!_fr.intersectsSphere(_sp)) continue;
      const ad = d * kf; put(ad < lim ? H : ad < lim * 3.2 ? L : L2, i); }
    S.m.userData.n = S.n;
    for (const D of [H, L, L2, S]) { D.m.count = D.n; if (!D.n) continue; const im = D.m.instanceMatrix; im.clearUpdateRanges(); im.addUpdateRange(0, D.n * 16); im.needsUpdate = true; for (const [nm, k] of HATTR) { const a = D.at[nm]; a.clearUpdateRanges(); a.addUpdateRange(0, D.n * k); a.needsUpdate = true; } }
  }
  alloc() { if (this.n >= this.cap) return -1; const i = this.n++; this.mesh.count = this.n; return i; }
  colors(i, c0, c1, c2, c3) { const A = this.attr; A.aC0.array.set(c0, i * 3); A.aC1.array.set(c1, i * 3); A.aC2.array.set(c2, i * 3); A.aC3.array.set(c3, i * 3); }
  // the step keeps its phase when the pace changes, strides grow and fade instead of switching, and one pose blends into the next
  anim(i, ph, rate, amp, pose) { const a = this.attr.aAnim.array, c = this.cap, S = this.as || (this.as = { r: new Float32Array(c), o: new Float32Array(c).fill(NaN), a: new Float32Array(c), p: new Uint8Array(c), q: new Uint8Array(c), b: new Float32Array(c), t: new Float32Array(c) }), T = LIFE.uTime.value;
    let dt = T - S.t[i]; if (!(dt >= 0 && dt < 0.5)) dt = 0.5; S.t[i] = T;
    if (S.o[i] !== S.o[i]) { S.o[i] = ph; S.r[i] = rate; S.a[i] = amp; S.p[i] = S.q[i] = pose; S.b[i] = 0; }
    if (rate !== S.r[i]) { S.o[i] = (S.o[i] + T * (S.r[i] - rate)) % 6.2831853; S.r[i] = rate; }
    S.a[i] += (amp - S.a[i]) * Math.min(1, dt * 9);
    if (pose !== S.p[i]) { const snap = pose === 8 || S.p[i] === 8 || dt >= 0.5; S.q[i] = S.p[i]; S.p[i] = pose; S.b[i] = snap ? 0 : 1; } else if (S.b[i] > 0) S.b[i] = Math.max(0, S.b[i] - dt * 4.2);
    const b = S.b[i], e = b * b * (3 - 2 * b);
    a[i * 4] = S.o[i]; a[i * 4 + 1] = rate; a[i * 4 + 2] = S.a[i]; a[i * 4 + 3] = pose + 16 * S.q[i] + e * 0.98; }
  clip(i, y) { this.attr.aClip.array[i] = y; this.attr.aClip.needsUpdate = true; }
  rag(i, q) { const a = this.attr.aR.array, u = (x) => Math.round(clamp((x + Math.PI) / (2 * Math.PI), 0, 1) * 255); for (let k = 0; k < 4; k++) a[i * 4 + k] = u(q[k * 3]) * 65536 + u(q[k * 3 + 1]) * 256 + u(q[k * 3 + 2]); this.ragDirty = true; }
  flush() { this.pack(); }
  flushColors() {}
}

/* ---------------- street graph ---------------- */
let NODES = [], EDGES = [], PLAZAS = [];
function buildGraph(streets) {
  NODES = []; EDGES = []; const key = new Map();
  const node = (x, z) => { const k = Math.round(x) + ',' + Math.round(z); let i = key.get(k); if (i === undefined) { i = NODES.length; NODES.push({ x, z, e: [] }); key.set(k, i); } return i; };
  for (const st of streets) {
    const pts = st.pts; let prev = node(pts[0][0], pts[0][1]);
    for (let k = 1; k < pts.length; k++) {
      const n = node(pts[k][0], pts[k][1]); if (n === prev) continue;
      const a = NODES[prev], b = NODES[n], L = Math.hypot(b.x - a.x, b.z - a.z);
      const E = { a: prev, b: n, ax: a.x, az: a.z, dx: (b.x - a.x) / L, dz: (b.z - a.z) / L, len: L, w: st.w || 12, main: !!st.main, walk: st.walk !== false, i: EDGES.length };
      EDGES.push(E); a.e.push(E.i); b.e.push(E.i); prev = n;
    }
  }
  RGRID = new Map(); // edges by 32 m cell, for roadLift
  for (const E of EDGES) { const r = E.w * 0.5 + 1, seen = new Set();
    for (let t = -r; t <= E.len + r; t += 8) for (let o = -r; o <= r; o += 8) { const x = E.ax + E.dx * t - E.dz * o, z = E.az + E.dz * t + E.dx * o, k = Math.floor(x / 32) * 65537 + Math.floor(z / 32); if (seen.has(k)) continue; seen.add(k); let l = RGRID.get(k); if (!l) RGRID.set(k, l = []); l.push(E); } }
}
function nextEdge(E, atNode, forCar) {
  const N = NODES[atNode]; const opts = N.e.filter((i) => i !== E.i && (!forCar || true));
  if (!opts.length) return [E, atNode === E.a ? 1 : -1];
  // prefer going straight
  const fx = atNode === E.b ? E.dx : -E.dx, fz = atNode === E.b ? E.dz : -E.dz;
  let best = null, bw = -1;
  for (const i of opts) { const F = EDGES[i], gx = F.a === atNode ? F.dx : -F.dx, gz = F.a === atNode ? F.dz : -F.dz; const w = (1.4 + fx * gx + fz * gz) * rr(0.3, 1) * (F.main ? 1.5 : 1); if (w > bw) { bw = w; best = F; } }
  return [best, best.a === atNode ? 1 : -1];
}
// roads and pavements are laid ~10 cm over the terrain: people and cars stand on them, not in them
let RGRID = new Map();
function roadLift(x, z) {
  const L = RGRID.get(Math.floor(x / 32) * 65537 + Math.floor(z / 32)); if (!L) return 0; /* a number, not a string, as key: this is asked thousands of times a frame */
  for (const E of L) { const px = x - E.ax, pz = z - E.az, t = px * E.dx + pz * E.dz; if (t < -1 || t > E.len + 1) continue; if (Math.abs(px * E.dz - pz * E.dx) < E.w * 0.5) return E.main ? 0.13 : 0.1; }
  return 0;
}
// the ground under a walker changes little from one frame to the next: it is asked again only after a hand's width of movement, or once a second
const gyP = (P) => { if (P.gF > frame && Math.abs(P.x - P.gX) + Math.abs(P.z - P.gZ) < 0.12) return P.gV; P.gX = P.x; P.gZ = P.z; P.gF = frame + 60; return (P.gV = gy(P.x, P.z)); };
const gy = (x, z) => { const h = W.H(x, z); if (!W.groundY) return h + roadLift(x, z); const g = W.groundY(x, z); return g === h ? h + roadLift(x, z) : g; };
LIFE.gy = gy;

/* ---------------- traffic ---------------- */
const CAR_HEAT = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 0.3, 0.3), fog: false });
const CAR_TYPES = [['sedan', 22, 12], ['hatch', 17, 11], ['wagon', 7, 12], ['suv', 12, 12], ['taxi', 4, 11], ['van', 8, 10], ['minibus', 3, 9.5], ['pickup_civ', 9, 11], ['truck_civ', 6, 8.5], ['bus', 3, 8], ['moto', 12, 13], ['bicycle', 5, 4.5]];
class CarPool {
  constructor(type, cap) {
    this.type = type; this.t = WORLD.PROP_TYPES[type]; this.cap = cap; this.n = 0;
    this.mesh = new THREE.InstancedMesh(new THREE.BufferGeometry(), nullMat(), cap); this.mesh.count = 0; this.mesh.setColorAt(0, _c.set(0xffffff)); // state only: never drawn
    const [sw, sh2, sl] = this.t.size; this.heat = type === 'bicycle' ? CAR_HEAT : vehHeatMat({ L: sl, H: sh2, W: sw, rear: type === 'bus' }); this.heat.userData.car = 1;
    const mk = (geo, kind) => { const m = new THREE.InstancedMesh(geo, kind === 'sh' ? nullMat() : WORLD.propMaterial(), cap); m.count = 0; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.setColorAt(0, _c.set(0xffffff)); m.instanceColor.setUsage(THREE.DynamicDrawUsage);
      if (kind === 'sh') { m.castShadow = true; shadowOnly(m); } else { m.receiveShadow = true; m.layers.enable(2); HEAT.list.push({ o: m, m: this.heat }); } return { m, n: 0 }; };
    const low = type !== 'moto' && type !== 'bicycle';
    this.hi = mk(WORLD.propGeo(type), 'hi'); this.lo = low ? mk(WORLD.lowCarGeo(type), 'lo') : null; this.sh = Q.level !== 'bassa' && type !== 'bicycle' ? mk(low ? WORLD.lowCarGeo(type) : WORLD.propGeo(type), 'sh') : null;
    this.meshes = [this.hi.m]; if (this.lo) this.meshes.push(this.lo.m); if (this.sh) this.meshes.push(this.sh.m);
  }
  // what is drawn: the cars in view, full model near and light model far; shadows from the light model inside the shadow map
  pack(lodD) {
    const M = this.mesh.instanceMatrix.array, C = this.mesh.instanceColor.array, n = this.mesh.count, cp = camera.position, kf = camera.fov / 60, H = this.hi, L = this.lo, S = this.sh;
    const shOn = sun.castShadow && S, st = sun.target.position, sr = sun.shadow.camera.right * 1.45; H.n = 0; if (L) L.n = 0; if (S) S.n = 0;
    const put = (D, i) => { const j = D.n++, dm = D.m.instanceMatrix.array, dc = D.m.instanceColor.array; for (let q = 0; q < 16; q++) dm[j * 16 + q] = M[i * 16 + q]; dc[j * 3] = C[i * 3]; dc[j * 3 + 1] = C[i * 3 + 1]; dc[j * 3 + 2] = C[i * 3 + 2]; };
    for (let i = 0; i < n; i++) { const o = i * 16; if (M[o] === 0 && M[o + 5] === 0 && M[o + 1] === 0) continue; const x = M[o + 12], y = M[o + 13], z = M[o + 14];
      if (shOn && Math.abs(x - st.x) < sr && Math.abs(z - st.z) < sr) put(S, i);
      const d = Math.hypot(x - cp.x, y - cp.y, z - cp.z); _sp.center.set(x, y + 1, z); _sp.radius = 8 + d * 0.1; if (!_fr.intersectsSphere(_sp)) continue;
      put(L && d * kf > lodD ? L : H, i); }
    if (S) S.m.userData.n = S.n;
    for (const D of [H, L, S]) { if (!D) continue; D.m.count = D.n; if (!D.n) continue; const im = D.m.instanceMatrix; im.clearUpdateRanges(); im.addUpdateRange(0, D.n * 16); im.needsUpdate = true; const ic = D.m.instanceColor; ic.clearUpdateRanges(); ic.addUpdateRange(0, D.n * 3); ic.needsUpdate = true; }
  }
  alloc() { if (this.n >= this.cap) return -1; const i = this.n++; this.mesh.count = this.n; return i; }
}

/* ---------------- build ---------------- */
let FEM = null, MALE = null, CARP = {}, frame = 0;
export function clear() {
  if (LIFE.group) { scene.remove(LIFE.group); LIFE.group.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); } }); }
  for (let i = HEAT.list.length - 1; i >= 0; i--) if (HEAT.list[i].m === CAR_HEAT || (HEAT.list[i].m && HEAT.list[i].m.userData.car)) HEAT.list.splice(i, 1);
  INT = null; INTP.length = 0; INTC.clear(); BGRID = null; TAG.list.length = 0; TAG.any = false; LIFE.tagB = []; PATROLS.length = 0; SMOKES.length = 0; patrolT = rr(40, 90); LIFE.incidents = []; LIFE.groups = [];
  LIFE.group = null; LIFE.people = []; LIFE.cars = []; LIFE.enemies = []; PEND.length = 0; TRACERS.forEach((t) => (t.life = 0));
  Object.assign(LIFE.stats, { civDead: 0, civHurt: 0, carsDestroyed: 0, enemiesDead: 0, civIn: 0, milIn: 0, violations: 0 });
}
export function build(info, opts = {}) {
  THEME = (W.map && W.map.theme) || 'arab';
  clear();
  const g = new THREE.Group(); LIFE.group = g; scene.add(g);
  const k = Q.ultra ? 1.4 : Q.hi ? 1 : Q.level === 'media' ? 0.5 : 0.18;
  const nPeople = Math.round((opts.people ?? 2600) * k), nCars = Math.round((opts.cars ?? 1300) * k), nEnemy = opts.enemies ?? 0;
  buildGraph((info.streets || []).filter((s) => !s.lot)); PLAZAS = info.plazas || []; // the tracks that lead to single houses are not through roads
  const cam = info.cam;
  populate(opts, Object.assign({ noPop: info.noPop }, cam));
  for (const N of NODES) { N.tl = N.e.length >= 3 && rnd() < 0.8; N.off = rr(0, 40); }
  MALE = new HumanPool(false, Math.ceil(nPeople * 0.75) + nEnemy + 220); FEM = new HumanPool(true, Math.ceil(nPeople * 0.5) + 60);
  INT = new HumanPool(false, Q.ultra ? 2100 : Q.hi ? 1400 : Q.level === 'media' ? 700 : 250); g.add(...MALE.meshes, ...FEM.meshes, ...INT.meshes);
  if (nEnemy) spawnEnemies(nEnemy, cam, opts.enemyNear ?? 260, opts.enemyFar ?? 1300);
  LIFE.patrolMax = nEnemy ? (opts.patrols ?? 2) : 0; LIFE.patrolFar = Math.max(1500, opts.enemyFar ?? 1300);
  if (nEnemy) for (let k = 0; k < Math.min(LIFE.patrolMax, 1 + (rnd() < 0.5 ? 1 : 0)); k++) spawnPatrol(cam, 400, LIFE.patrolFar);
  // edges weighted by length and closeness to the camera
  const walkE = EDGES.filter((E) => E.walk), wts = walkE.map((E) => E.len / (1 + Math.hypot(E.ax - cam.x, E.az - cam.z) / 700) ** 1.6);
  const totW = wts.reduce((a, b) => a + b, 0);
  const pickEdge = () => { let r = rnd() * totW; for (let i = 0; i < walkE.length; i++) { r -= wts[i]; if (r <= 0) return walkE[i]; } return walkE[0]; };
  const plazaW = PLAZAS.map((pz) => (pz.kind === 'sport' ? 60 : pz.r * pz.r * (pz.kind === 'market' ? 0.05 : 0.03)) / (1 + Math.hypot(pz.x - cam.x, pz.z - cam.z) / 900));
  const pTot = plazaW.reduce((a, b) => a + b, 0);
  let nPl = Math.round(nPeople * (PLAZAS.length ? 0.4 : 0)), nWalk = walkE.length ? nPeople - nPl : 0;
  if (!walkE.length) nPl = PLAZAS.length ? nPeople : 0;
  for (let i = 0; i < nWalk; i++) { const E = pickEdge(); spawnPerson({ mode: 'walk', E, s: rr(0, E.len), dir: rnd() < 0.5 ? 1 : -1, side: (rnd() < 0.5 ? -1 : 1) * (E.w / 2 - rr(1.0, 2.2)) }); }
  for (let pi = 0; pi < PLAZAS.length && nPl > 0; pi++) {
    const pz = PLAZAS[pi]; let n = Math.round(nPl * plazaW[pi] / pTot);
    if (pz.kind === 'sport') {
      for (let j = 0; j < 22; j++) spawnPerson({ mode: 'sport', pz, x: pz.x + rr(-0.4, 0.4) * pz.w, z: pz.z + rr(-0.4, 0.4) * pz.d, kit: j < 11 ? 0 : 1, adult: true, male: true });
      spawnPerson({ mode: 'sport', pz, x: pz.x, z: pz.z, kit: 2, adult: true, male: true });
      for (const st of pz.stands || []) for (let j = 0; j < Math.min(160, Math.max(20, n / Math.max(1, pz.stands.length))); j++) {
        const row = ri(0, 5), lx = rr(-21, 21), lz = 1.6 * row - 5 + 0.8, ry = st.side * Math.PI / 2;
        const x = st.x + lx * Math.cos(ry) + lz * Math.sin(ry), z = st.z - lx * Math.sin(ry) + lz * Math.cos(ry);
        spawnPerson({ mode: 'seat', x, z, y: W.H(st.x, st.z) + 1.25 * (row + 1), yaw: -st.side * Math.PI / 2 });
      }
      continue;
    }
    for (let j = 0; j < n; j++) { const a = rr(0, 6.283), r = Math.sqrt(rnd()) * pz.r; spawnPerson({ mode: 'plaza', pz, x: pz.x + Math.cos(a) * r, z: pz.z + Math.sin(a) * r }); }
  }
  // traffic
  const carE = EDGES.filter((E) => E.w >= 8), cw = carE.map((E) => E.len * (E.main ? 2.2 : 1) / (1 + Math.hypot(E.ax - cam.x, E.az - cam.z) / 900) ** 1.3), cTot = cw.reduce((a, b) => a + b, 0);
  const tw = CAR_TYPES.reduce((a, t) => a + t[1], 0);
  CARP = {}; for (const [type, w] of CAR_TYPES) { CARP[type] = new CarPool(type, Math.ceil(nCars * w / tw * 1.3) + 4); g.add(...CARP[type].meshes); }
  for (let i = 0; i < nCars && carE.length; i++) {
    let r = rnd() * cTot, E = carE[0]; for (let j = 0; j < carE.length; j++) { r -= cw[j]; if (r <= 0) { E = carE[j]; break; } }
    let rt = rnd() * tw, T0 = CAR_TYPES[0]; for (const t of CAR_TYPES) { rt -= t[1]; if (rt <= 0) { T0 = t; break; } }
    const P = CARP[T0[0]], idx = P.alloc(); if (idx < 0) continue;
    const car = { ln: rnd() < 0.6 ? 0 : 1, occ: T0[0] === 'bus' ? ri(8, 35) : T0[0] === 'minibus' ? ri(3, 12) : T0[0] === 'bicycle' || T0[0] === 'moto' || T0[0] === 'truck_civ' ? 1 : ri(1, 4), P, i: idx, E, s: rr(0, E.len), dir: rnd() < 0.5 ? 1 : -1, vmax: T0[2] * rr(0.8, 1.2) * (E.main ? 1.25 : 1), v: 0, st: 0, x: 0, y: 0, z: 0, yaw: 0, len: P.t.size[2], wid: P.t.size[0], hgt: P.t.size[1], stopT: 0, q: new THREE.Quaternion(), vel: new V3(), w: new V3(), burnt: 0 };
    car.v = car.vmax * rr(0.5, 1);
    P.mesh.setColorAt(idx, _c.set(P.t.tints ? pick(P.t.tints) : 0xffffff));
    LIFE.cars.push(car); placeCar(car, 0);
  }

  MALE.flushColors(); FEM.flushColors(); MALE.flush(); FEM.flush();
  return { people: LIFE.people.length, cars: LIFE.cars.length, enemies: LIFE.enemies.length };
}
function dress(pool, i, o) {
  const female = pool === FEM, th = THEME, skin = lin(pick(SKIN_T[th] || SKIN));
  let top, bot, hair;
  if (o.outfit) { top = lin(o.outfit[0]); bot = lin(o.outfit[1]); hair = lin(o.outfit[2]); }
  else if (o.kit !== undefined) { top = lin(['#c83a32', '#f2f2ee', '#1a1a1a'][o.kit]); bot = lin(['#f2f2ee', '#2a3a7a', '#1a1a1a'][o.kit]); hair = lin(pick(HAIR.slice(0, 4))); }
  else if (o.enemy) { const cam = pick([['#6b6a4a', '#5a5a3e'], ['#7a6a4e', '#6a5a40'], ['#3d4230', '#4a4a38'], ['#5c605a', '#50544e'], ['#6e6248', '#5e5640']]); top = lin(cam[0]); bot = lin(cam[1]); hair = lin(pick(['#4a4a38', '#3a3a2e', '#34342e', '#6a5a40', '#5a5640'])); }
  else if (th === 'siberia') { top = lin(pick(COAT)); bot = lin(pick(rnd() < 0.5 ? COAT : WEST_BOT)); hair = lin(female ? pick(['#d8c8c0', '#8a2a2a', '#2a2a30', '#f0ece4', '#6a5a4a']) : pick(['#1d1e22', '#3a3a3e', '#5a4a3a', '#6a6a66'])); }
  else if (th === 'euro' || th === 'alpine' || th === 'modern') { top = lin(pick(rnd() < (th === 'alpine' ? 0.4 : 0.15) ? COAT : WEST_TOP)); bot = lin(female && rnd() < 0.3 ? pick(WEST_TOP) : pick(WEST_BOT)); hair = lin(pick(WEST_HAIR)); }
  else if (th === 'africa') { top = lin(pick(AFR)); bot = lin(female ? pick(AFR) : pick(BOT_M)); hair = lin(female && rnd() < 0.6 ? pick(AFR) : pick(HAIR.slice(0, 3))); }
  else if (female) { const ab = rnd() < 0.45; top = lin(ab ? '#141416' : pick(TOP_F)); bot = ab ? top : lin(pick(TOP_F)); hair = lin(pick(SCARF)); }
  else { const robe = rnd() < 0.22; top = lin(robe ? pick(['#f2f2ee', '#e8e2d2', '#d8d0c0', '#8a8a84']) : pick(TOP_M)); bot = robe ? top : lin(pick(BOT_M)); hair = lin(rnd() < 0.15 ? pick(['#f0ece4', '#d8c8c0', '#c83a3a']) : pick(HAIR)); }
  if (o.enemy || o.friend) hair = [hair[0], hair[1] + 2, hair[2]]; // armed
  pool.colors(i, skin, top, bot, hair);
}
function spawnPerson(o) {
  const female = !o.male && !o.enemy && !o.outfit && rnd() < 0.44, pool = female ? FEM : MALE, i = pool.alloc(); if (i < 0) return null;
  const child = !o.adult && !o.enemy && rnd() < 0.12, sc = child ? rr(0.55, 0.75) : rr(0.92, 1.1) * (female ? 0.95 : 1);
  const P = { wf: child ? rr(0.9, 1.05) : rr(0.86, 1.2), pool, i, mode: o.mode, E: o.E, s: o.s || 0, dir: o.dir || 1, side: o.side || 0, pz: o.pz, x: o.x || 0, z: o.z || 0, y: o.y ?? null, yaw: o.yaw ?? rr(0, 6.28), sc, sp: child ? rr(0.9, 1.4) : rr(1.1, 1.6), ph: rr(0, 6.28), st: 0, t: rr(0, 8), tx: 0, tz: 0, enemy: !!o.enemy, B: o.B || null, alive: true, dirty: true };
  pool.clip(i, -1e5);
  if (o.mode === 'plaza') { P.tx = P.x; P.tz = P.z; P.t = rr(0, 10); }
  if (o.mode === 'sport') { P.tx = P.x; P.tz = P.z; P.sp = rr(3, 6); }
  dress(pool, i, o); pool.flushColors(); // anyone who arrives after the map is built (allied squads, reinforcements) gets their uniform uploaded too
  LIFE.people.push(P); placePerson(P, 0); return P;
}

/* ---------------- per-frame ---------------- */
function placePerson(P, dt) {
  const pool = P.pool, i = P.i; let amp = 0, rate = 0, pose = 0; pool.attr.aTag.array[i] = P.tag && P.st !== 4 && !P.hidden ? 1 : 0;
  if (P.hidden) { pool.mesh.setMatrixAt(i, ZM); return; }
  if (P.fall) { // shot: knees give way and the body topples, pivoting on the feet
    const k = clamp(P.fall.t / P.fall.dur, 0, 1), a = P.fall.dir * (Math.PI / 2) * k * k; _q.setFromAxisAngle(UP, P.yaw); _q2.setFromAxisAngle(XA, a); _q.multiply(_q2);
    const y = (P.y ?? gy(P.x, P.z)) - 0.28 * P.sc * Math.sin(k * Math.PI / 2) * (1 - k) + 0.14 * P.sc * k * k; _m.compose(_p.set(P.x, y, P.z), _q, _s.set(P.sc * (P.wf || 1), P.sc, P.sc * (P.wf || 1))); pool.mesh.setMatrixAt(i, _m); pool.anim(i, P.ph, 0, 0, 8); return;
  }
  if (P.fly || P.st === 4 || P.st === 3 || (P.prone && P.enemy && !P.burst && !P.goIn)) { // thrown, lying (dead / knocked down) or prone
    const prone = P.prone && P.st !== 4 && P.st !== 3 && !P.fly; let a;
    if (P.fly) { const t = Math.max(-Math.PI / 2 - 6.283 * 3, P.fly.tilt); a = P.fly.y - gy(P.x, P.z) < 0.4 && t < -Math.PI / 2 ? -Math.PI / 2 : t; } else a = prone ? Math.PI / 2 : (P.lieA ?? (P.lieFront ? 1 : -1)) * Math.PI / 2;
    _q.setFromAxisAngle(UP, P.yaw); _q2.setFromAxisAngle(XA, a); _q.multiply(_q2); if (P.roll && !P.fly && !prone) { _q2.setFromAxisAngle(UP, P.roll); _q.multiply(_q2); }
    const y = (P.fly ? P.fly.y + 0.35 * P.sc : (P.y ?? gy(P.x, P.z))) + 0.14 * P.sc * (P.wf || 1); _m.compose(_p.set(P.x, y, P.z), _q, _s.set(P.sc * (P.wf || 1), P.sc, P.sc * (P.wf || 1))); pool.mesh.setMatrixAt(i, _m); pool.anim(i, P.ph, 0, 0, P.rg && !prone ? 8 : 0); return;
  }
  if (P.moving) { const run = P.st === 2 || P.mode === 'sport' || P.running; rate = (run ? 9.5 : 5.6) * (P.spd || P.sp) / (run ? 4.5 : 1.35) / Math.max(0.7, P.sc); amp = run ? 0.75 : 0.42; }
  if (P.flinch > 0) pose = 6;
  else if (P.enemy && P.st !== 2) pose = P.running || (P.pg && !P.alert) ? 0 : P.cover > 0 || (P.bagCover && !P.burst) ? 6 : P.aim ? 1 : 0;
  if (P.st === 2 && P.panic) pose = 2;
  if (P.mode === 'seat') pose = 5; else if (P.mode === 'crew') pose = P.cpose || 0; else if (!P.moving && P.idlePose && !P.enemy && P.st === 0) pose = P.idlePose;
  if ((pose === 1 || pose === 6) && P.burst > 0 && !P.moving) { rate = 44; amp = 0; }
  const yt = pose === 5 ? 0.47 : pose === 6 ? 0.4 : 0; P.yo = P.yo === undefined ? yt : P.yo + (yt - P.yo) * Math.min(1, (dt || 0.016) * 8); let y = (P.y ?? gyP(P)) - P.yo * P.sc;
  _q.setFromAxisAngle(UP, P.yaw); _m.compose(_p.set(P.x, y, P.z), _q, _s.set(P.sc * (P.wf || 1), P.sc, P.sc * (P.wf || 1))); pool.mesh.setMatrixAt(i, _m); pool.anim(i, P.ph, rate, amp, pose);
}
function stepPerson(P, dt) {
  if (P.rg && !P.rg.done) stepRag(P, dt);
  if (P.fall) { P.fall.t += dt; if (P.fall.t >= P.fall.dur) { const front = P.fall.dir > 0; P.fall = null; settleBody(P, front); } return true; }
  if (P.fly) { stepFly(P, dt); return true; }
  if (P.st === 4) return !!(P.rg && !P.rg.done);
  if (P.st === 6) return false;
  if (P.bleed !== undefined && P.st !== 4 && (P.bleed -= dt) <= 0) { P.bleed = undefined; killPerson(P); return true; }
  if (P.flinch > 0) { P.flinch -= dt; P.moving = false; return true; }
  if (P.mode === 'crew') return true;
  if (P.st === 4) return false;
  if (P.st === 3) { P.t -= dt; if (P.t <= 0) { P.rg = null; P.lie = null; P.roll = 0; P.rollTo = undefined; P.lieA = undefined; if (P.enemy) { P.st = 0; P.alert = true; P.cover = rr(2, 5); seekCover(P); } else { P.st = 2; P.t = rr(15, 35); P.moving = true; if (P.wounded) P.fsp = rr(0.6, 1.1); else if (P.y === null && rnd() < 0.6) { const s2 = shelterNear(P.x, P.z, 45, false); if (s2) P.goIn = s2; } } } return true; }
  if (P.enemy) return stepEnemy(P, dt);
  let mx = 0, mz = 0, spd = P.sp;
  if (P.st === 2) { // fleeing
    P.t -= dt; spd = P.fsp;
    if (P.goIn) { const dx = P.goIn.x - P.x, dz = P.goIn.z - P.z, d = Math.hypot(dx, dz); if (d < 0.8 || P.goIn.b.st === 'gone') { if (P.goIn.b.st !== 'gone') { enterBuilding(P, P.goIn.b); return false; } P.goIn = null; } else { const st = Math.min(d, spd * dt); P.x += dx / d * st; P.z += dz / d * st; P.yaw = Math.atan2(dx, dz); P.moving = true; P.spd = spd; if (P.mode === 'walk') { P.mode = 'plaza'; P.pz = { x: P.x, z: P.z, r: 12 }; P.tx = P.x; P.tz = P.z; } return true; } }
    if (P.E && P.mode === 'walk') { // on a street: run along the pavement away from the danger, choosing turns that lead away
      let E = P.E; if (!P.fdir) { P.fdir = 1; P.dir = (E.dx * P.fx + E.dz * P.fz) >= 0 ? 1 : -1; }
      P.s += spd * dt * P.dir;
      if (P.s > E.len || P.s < 0) { const at = P.s > E.len ? E.b : E.a, N = NODES[at]; let best = null, bd = -9, bdir = 1;
        for (const i of N.e) { const F = EDGES[i]; if (F === E && N.e.length > 1) continue; const d = F.a === at ? 1 : -1, w = (F.dx * d * P.fx + F.dz * d * P.fz) + rr(0, 0.5) - (F.block ? 3 : 0); if (w > bd) { bd = w; best = F; bdir = d; } }
        if (best) { P.E = E = best; P.dir = bdir; P.s = bdir > 0 ? 0 : E.len; P.side = Math.sign(P.side || 1) * (E.w / 2 - rr(1.0, 2.2)); } else { P.dir = -P.dir; P.s = clamp(P.s, 0, E.len); } }
      const nx = -E.dz, nz = E.dx; P.x = E.ax + E.dx * P.s + nx * P.side; P.z = E.az + E.dz * P.s + nz * P.side; P.yaw = Math.atan2(E.dx * P.dir, E.dz * P.dir); P.moving = true; P.spd = spd;
      if (P.t <= 0) { P.st = 0; P.fdir = 0; P.panic = false; }
      return true;
    }
    mx = P.fx; mz = P.fz;
    if ((P.wt = (P.wt || 0) - dt) <= 0) { P.wt = 0.25; const y0 = (P.y ?? gy(P.x, P.z)) + 1; if (WORLD.hitWorld(P.x + mx * 2.2, y0, P.z + mz * 2.2)) { const s = rnd() < 0.5 ? 1 : -1; for (const a of [0.8, 1.57, 2.4]) { const c = Math.cos(a * s), sn = Math.sin(a * s), fx = P.fx * c - P.fz * sn, fz = P.fx * sn + P.fz * c; if (!WORLD.hitWorld(P.x + fx * 2.2, y0, P.z + fz * 2.2)) { P.fx = fx; P.fz = fz; break; } } mx = P.fx; mz = P.fz; } }
    if (P.t <= 0) { P.st = 0; P.mode = 'plaza'; P.pz = { x: P.x, z: P.z, r: 18 }; P.tx = P.x; P.tz = P.z; P.panic = false; }
  } else if (P.mode === 'walk') {
    const E = P.E;
    if ((P.ck = (P.ck || rr(0, 1)) - dt) <= 0) { // look ahead: police tape, rubble, craters and fires make people turn back
      P.ck = rr(0.8, 1.5); let back = false;
      if (E.block) { const gap = P.dir > 0 ? E.block.s0 - P.s : P.s - E.block.s1; if (gap > -1 && gap < 14) back = true; }
      if (!back) for (const f of WORLD.fireList()) { if (f.t <= 0 && !f.bld) continue; const dx = f.x - P.x, dz = f.z - P.z; if (dx * dx + dz * dz < 900 && (dx * E.dx + dz * E.dz) * P.dir > 0) { back = true; break; } }
      if (back) P.dir = -P.dir;
    }
    P.s += spd * dt * P.dir;
    if (P.s > E.len || P.s < 0) { const at = P.s > E.len ? E.b : E.a; const [F, d] = nextEdge(E, at, false); P.E = F; P.dir = d; P.s = d > 0 ? 0 : F.len; P.side = Math.sign(P.side || 1) * (F.w / 2 - rr(1.0, 2.2)); }
    const F = P.E, nx = -F.dz, nz = F.dx, x = F.ax + F.dx * P.s + nx * P.side, z = F.az + F.dz * P.s + nz * P.side;
    P.yaw = Math.atan2(F.dx * P.dir, F.dz * P.dir); P.x = x; P.z = z; P.moving = true; P.spd = spd; return true;
  } else if (P.mode === 'seat') { P.moving = false; if ((P.t -= dt) < 0) { P.t = rr(3, 12); P.cheer = rnd() < 0.15; } return P.dirty && !(P.dirty = false); }
  else { // plaza / market / sport: wander between random points
    const dx = P.tx - P.x, dz = P.tz - P.z, d = Math.hypot(dx, dz);
    if (d < 0.6) { const was = P.moving; P.moving = false; P.t -= dt; if (was) { P.dirty = true; P.idlePose = P.mode === 'plaza' ? pick([0, 0, 3, 3, 4]) : 0; if (P.mode === 'plaza' && rnd() < 0.5) { const o = LIFE.people[Math.floor(rnd() * LIFE.people.length)]; if (o && o.pz === P.pz) P.yaw = Math.atan2(o.x - P.x, o.z - P.z); } } if (P.t <= 0) { const pz = P.pz; if (P.mode === 'sport') { P.tx = pz.x + rr(-0.45, 0.45) * pz.w; P.tz = pz.z + rr(-0.45, 0.45) * pz.d; P.t = rr(0, 2); } else { const a = rr(0, 6.283), r = Math.sqrt(rnd()) * pz.r; P.tx = pz.x + Math.cos(a) * r; P.tz = pz.z + Math.sin(a) * r; P.t = rr(4, 25); } } return P.dirty && !(P.dirty = false); }
    mx = dx / d; mz = dz / d; if (P.mode === 'plaza') spd = P.sp * 0.8;
  }
  P.x += mx * spd * dt; P.z += mz * spd * dt; P.yaw = Math.atan2(mx, mz); P.moving = true; P.spd = spd; return true;
}
function placeCar(c, dt) {
  const P = c.P;
  if (c.st === 2) { // flung by a blast
    c.vel.y -= 9.81 * dt; c.x += c.vel.x * dt; c.y += c.vel.y * dt; c.z += c.vel.z * dt; _e.set(c.w.x * dt, c.w.y * dt, c.w.z * dt); c.q.multiply(_q2.setFromEuler(_e));
    const g0 = gy(c.x, c.z); if (c.y <= g0 && c.vel.y < 0) { c.y = g0; if (Math.abs(c.vel.y) > 4) { c.vel.y *= -0.25; c.vel.x *= 0.5; c.vel.z *= 0.5; c.w.multiplyScalar(0.4); } else { c.st = 3; _e.setFromQuaternion(c.q); c.q.setFromEuler(_e.set(Math.abs(_e.x) > 1.6 ? Math.PI : 0, _e.y, Math.abs(_e.z) > 1.6 ? Math.PI : 0)); if (c.burnt > 0.8) WORLD.ignite(c.x, c.y + 0.8, c.z, clamp(c.wid * 0.6, 0.5, 1.6), rr(60, 160), null); } }
    _m.compose(_p.set(c.x, c.y, c.z), c.q, _s.set(1, 1, 1)); P.mesh.setMatrixAt(c.i, _m); return;
  }
  if (c.st === 3) return;
  // keep to the lane painted on the road: carriageway = street width minus pavements, two lanes each way on wide main roads
  const E = c.E, rx = -E.dz * c.dir, rz = E.dx * c.dir;
  if (E.lane === undefined) { const walkW = E.walk && E.w >= 10 ? Math.min(2.6, E.w * 0.18) : 0, usable = E.w / 2 - walkW - 0.45; E.lanes = E.main && usable > 5.2 ? 2 : 1; E.lane = usable / E.lanes; }
  const lane = E.lane * (((c.ln || 0) % E.lanes) + 0.5), tx = E.ax + E.dx * c.s + rx * lane, tz = E.az + E.dz * c.s + rz * lane;
  // the drawn car follows its lane point with a little inertia, so it rounds corners instead of jumping between segments
  if (c.rx === undefined || Math.hypot(tx - c.rx, tz - c.rz) > 9 || dt <= 0) { c.rx = tx; c.rz = tz; c.yaw = Math.atan2(E.dx * c.dir, E.dz * c.dir); }
  else { const k = Math.min(1, dt * Math.max(c.v || 0, 0) / 3.2), px = c.rx, pz = c.rz; c.rx += (tx - c.rx) * k; c.rz += (tz - c.rz) * k; const mx = c.rx - px, mz = c.rz - pz; /* the car is drawn three metres behind its point on the lane and steers for it: round a corner that makes an arc; standing still, it stands still */
    const want = mx * mx + mz * mz > 1e-4 ? Math.atan2(mx, mz) : Math.atan2(E.dx * c.dir, E.dz * c.dir); let d = want - c.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); c.yaw += d * Math.min(1, dt * 7); }
  c.x = c.rx; c.z = c.rz; { const h = W.H(c.x, c.z), g = W.groundY ? W.groundY(c.x, c.z) : h; c.y = g === h ? h + (E.main ? 0.13 : 0.1) : g; } /* a car is on its road by definition: no need to search which road lies under it */
  c.q.setFromAxisAngle(UP, c.yaw);
  _m.compose(_p.set(c.x, c.y, c.z), c.q, _s.set(1, 1, 1)); P.mesh.setMatrixAt(c.i, _m);
}
const BUCKET = new Map(), WRECKS = new Map();
function stepCars(dt0) {
  BUCKET.clear();
  for (const c of LIFE.cars) if (c.st <= 1) { const k = c.E.i * 2 + (c.dir > 0 ? 1 : 0); let b = BUCKET.get(k); if (!b) BUCKET.set(k, (b = [])); b.push(c); }
  WRECKS.clear(); for (const c of LIFE.cars) if (c.st === 3 && c.E && Math.hypot(c.x - c.E.ax - c.E.dx * c.s, c.z - c.E.az - c.E.dz * c.s) < c.E.w / 2 + 1) { const k = c.E.i * 2 + (c.dir > 0 ? 1 : 0); let b = WRECKS.get(k); if (!b) WRECKS.set(k, (b = [])); b.push(c.s); }
  for (const b of BUCKET.values()) { b.sort((u, v) => (u.dir > 0 ? u.s - v.s : v.s - u.s)); for (let i = 0; i < b.length; i++) b[i].ahead = b[i + 1] || null; }
  const cam = camera.position;
  for (const c of LIFE.cars) {
    if (c.st === 3 || c.st === 5) continue; let dt = dt0;
    if (c.st === 2) { placeCar(c, dt); continue; }
    _sp.center.set(c.x, c.y + 1, c.z); _sp.radius = 14 + (Math.abs(c.x - cam.x) + Math.abs(c.z - cam.z)) * 0.12; if (!_fr.intersectsSphere(_sp)) { if ((c.i + frame) & 3) continue; dt = dt0 * 4; } /* traffic nobody is looking at moves in bigger, rarer steps */
    if (c.stopT > 0) { c.stopT -= dt; c.v = Math.max(0, c.v - 8 * dt); }
    else {
      let lim = c.vmax; const a = c.ahead; if (a) { const gap = Math.abs(a.s - c.s) - (a.len + c.len) / 2; if (gap < 4) lim = 0; else if (gap < 18) lim = Math.min(lim, a.v * 0.9 + (gap - 4) * 0.25); }
      const E = c.E, toEnd = c.dir > 0 ? E.len - c.s : c.s, N = NODES[c.dir > 0 ? E.b : E.a];
      // the driver knows where he will turn before he gets there, and slows for it: gently for a bend, to a crawl to turn back
      if (toEnd < 28 && c.nE === undefined) { const at = c.dir > 0 ? E.b : E.a; let [F, d2] = nextEdge(E, at, true); if (F.block) { const [F2, d3] = nextEdge(E, at, true); if (!F2.block) { F = F2; d2 = d3; } } if (F.w < 8) { F = E; d2 = -c.dir; } c.nE = F; c.nD = d2; c.nC = (E.dx * c.dir) * (F.dx * d2) + (E.dz * c.dir) * (F.dz * d2); }
      if (c.nE !== undefined && c.nC < 0.92) lim = Math.min(lim, (c.nC < -0.5 ? 1.6 : c.nC < 0.5 ? 3.8 : 7) + toEnd * 0.4);
      if (N.tl && toEnd < 13 && toEnd > 2.5 && !c.service) { const ew = Math.abs(E.dx) > Math.abs(E.dz), ph = Math.floor((LIFE.time + N.off) / 16) % 2; if ((ph === 0) !== ew || ((LIFE.time + N.off) % 16) > 14) lim = Math.min(lim, (toEnd - 3) * 0.6); }
      const wl = WRECKS.get(E.i * 2 + (c.dir > 0 ? 1 : 0));
      if (wl) for (const ws of wl) { const gap = (ws - c.s) * c.dir - c.len / 2 - 2.5; if (gap > -1 && gap < 35) { lim = Math.min(lim, Math.max(0, (gap - 2) * 0.45)); if (c.v < 0.3) { c.wait = (c.wait || 0) + dt; if (c.wait > (c.waitMax || (c.waitMax = rr(6, 25)))) { c.dir = -c.dir; c.nE = undefined; c.wait = 0; c.waitMax = 0; } } } }
      if (E.block) { const gap = c.dir > 0 ? E.block.s0 - c.s : c.s - E.block.s1; if (gap > -2 && gap < 30) { lim = Math.min(lim, Math.max(0, (gap - 4) * 0.5)); if (c.v < 0.3) { c.wait = (c.wait || 0) + dt; if (c.wait > rr(15, 45)) { c.dir = -c.dir; c.nE = undefined; c.wait = 0; } } } }
      c.v += clamp(lim - c.v, -9 * dt, 3 * dt);
    }
    c.s += c.v * c.dir * dt;
    if (c.s > c.E.len || c.s < 0) { const at = c.s > c.E.len ? c.E.b : c.E.a; let F, d; if (c.nE !== undefined && !c.nE.block) { F = c.nE; d = c.nD; } else { [F, d] = nextEdge(c.E, at, true); if (F.block) { const [F2, d2] = nextEdge(c.E, at, true); if (!F2.block) { F = F2; d = d2; } } if (F.w < 8) { F = c.E; d = c.s > c.E.len ? -1 : 1; } } c.nE = undefined; const over = c.s > c.E.len ? c.s - c.E.len : -c.s; c.E = F; c.dir = d; c.s = c.dir > 0 ? Math.min(over, c.E.len) : Math.max(0, c.E.len - over); }
    placeCar(c, dt);
  }
}

/* ---------------- enemies: riflemen on roofs and balconies who shoot back ---------------- */
function spawnEnemies(n, cam, dmin, dmax) {
  const L = WORLD.LISTS(), spots = [];
  for (const b of L.BLD) { if (b.st !== 'intact' || b.floors < 2 || b.parentB) continue; const d = Math.hypot(b.x - cam.x, b.z - cam.z); if (d < dmin || d > dmax) continue; if (!b.roof && !b.dome) spots.push({ b, d, roof: true }); spots.push({ b, d, win: true }); }
  const balc = (L.SETS.balcony || []).filter((p) => { const d = Math.hypot(p.x - cam.x, p.z - cam.z); return d > dmin && d < dmax * 0.8 && p.parent; });
  for (const p of balc) spots.push({ b: p.parent, d: Math.hypot(p.x - cam.x, p.z - cam.z), balc: p });
  for (const p of (L.SETS.guard_tower || [])) { const d = Math.hypot(p.x - cam.x, p.z - cam.z); if (d > dmin * 0.7 && d < dmax * 1.2) spots.push({ b: p, d, tower: p }); }
  for (const p of (L.SETS.sandbags || [])) { const d = Math.hypot(p.x - cam.x, p.z - cam.z); if (d > dmin && d < dmax && rnd() < 0.5) spots.push({ b: p, d, bag: p }); }
  for (let k = spots.length - 1; k > 0; k--) { const j = Math.floor(rnd() * (k + 1)); [spots[k], spots[j]] = [spots[j], spots[k]]; }
  spots.sort((a, b) => (a.d - b.d) * 0.0002 + (rnd() - 0.5));
  const milS = spots.filter((s) => s.tower || s.bag || (s.b && s.b.mil > 0)); if (milS.length) { const others = spots.filter((s) => !milS.includes(s)); spots.length = 0; spots.push(...milS, ...others); }
  const used = new Set();
  for (const sp of spots) {
    if (LIFE.enemies.length >= n) break; if (used.has(sp.b)) continue; used.add(sp.b);
    const b = sp.b; let x, y, z;
    if (sp.tower) { x = sp.tower.x; z = sp.tower.z; y = sp.tower.y + 6.3 * sp.tower.sy; }
    else if (sp.bag) { const dx = cam.x - sp.bag.x, dz = cam.z - sp.bag.z, dl = Math.hypot(dx, dz) || 1; x = sp.bag.x - dx / dl * 1.1 + rr(-1, 1); z = sp.bag.z - dz / dl * 1.1; y = gy(x, z); }
    else if (sp.balc) { x = sp.balc.x; z = sp.balc.z; y = sp.balc.y + 0.15; }
    else if (sp.win) { // in one of the facade's own windows: bays every 4 m on the world grid, floors every 3.2 m from the base, sill at 0.93 m
      const fl = ri(1, b.floors - 1), dx = cam.x - b.x, dz = cam.z - b.z, xFace = Math.abs(dx) / b.w > Math.abs(dz) / b.d;
      const lo = (xFace ? b.z - b.d / 2 : b.x - b.w / 2) + 1.6, hi = (xFace ? b.z + b.d / 2 : b.x + b.w / 2) - 1.6, k0 = Math.ceil((lo - 2) / 4), k1 = Math.floor((hi - 2) / 4); if (k1 < k0) continue;
      const along = 2 + 4 * ri(k0, k1), wy = b.y + fl * 3.2 + 1.68; y = b.y + fl * 3.2;
      if (xFace) { sp.n = [Math.sign(dx), 0]; x = b.x + Math.sign(dx) * (b.w / 2 + 0.1); z = along; } else { sp.n = [0, Math.sign(dz)]; z = b.z + Math.sign(dz) * (b.d / 2 + 0.1); x = along; }
      sp.wy = wy; if (wy + 0.8 > b.y + b.h - 0.4) continue;
    }
    else { // roof edge facing the camera
      const dx = cam.x - b.x, dz = cam.z - b.z; if (Math.abs(dx) / b.w > Math.abs(dz) / b.d) { x = b.x + Math.sign(dx) * (b.w / 2 - 1.2); z = b.z + rr(-0.3, 0.3) * b.d; } else { z = b.z + Math.sign(dz) * (b.d / 2 - 1.2); x = b.x + rr(-0.3, 0.3) * b.w; }
      y = b.y + b.h;
    }
    if (!losFine(x, y + 1.3, z, cam)) continue; // posts the camera cannot see (back facades, behind other blocks) are useless to both sides
    const P = spawnPerson({ mode: 'enemy', enemy: true, male: true, adult: true, x, z, y, B: sp.tower || sp.bag ? null : b }); if (!P) break; P.prop = sp.tower || null; if (sp.bag) P.bagCover = true;
    if (sp.win) { P.winPost = { nx: sp.n[0], nz: sp.n[1], sill: sp.wy - 0.72, wy: sp.wy }; P.pool.clip(P.i, sp.wy - 0.72); P.yaw = Math.atan2(sp.n[0], sp.n[1]); }
    P.yaw = Math.atan2(cam.x - x, cam.z - z); P.aim = true; P.fireT = rr(10, 30); P.burst = 0; P.seen = 0;
    if (!sp.tower && !sp.bag && b.pop > 0) { LIFE.popTotal -= b.pop; b.pop = 0; }
    LIFE.enemies.push(P);
  }
}
/* ---------------- foot patrols: a file of 4-10 soldiers walking the streets and tracks ---------------- */
const PATROLS = []; let patrolT = 0;
function spawnPatrol(cam, dmin, dmax) {
  if (!EDGES.length) return false;
  for (let tries = 0; tries < 40; tries++) {
    const E = EDGES[Math.floor(rnd() * EDGES.length)]; if (E.block) continue; const s = rr(0, E.len), x = E.ax + E.dx * s, z = E.az + E.dz * s, d = Math.hypot(x - cam.x, z - cam.z); if (d < dmin || d > dmax) continue;
    const n = ri(4, 10), G = { E, s, dir: rnd() < 0.5 ? 1 : -1, side: (rnd() < 0.5 ? -1 : 1) * Math.max(0, E.w / 2 - 2), sp: rr(1.1, 1.45), trail: [], dist: 0, men: [], alert: false, gap: rr(2.6, 3.6) };
    for (let k = 0; k < n; k++) { const P = spawnPerson({ mode: 'enemy', enemy: true, male: true, adult: true, x, z, y: null, B: null }); if (!P) break; P.pg = G; P.k = k; P.aim = false; P.fireT = rr(4, 10); P.burst = 0; P.seen = 0; P.bagCover = true; G.men.push(P); LIFE.enemies.push(P); }
    if (!G.men.length) return false;
    // lay a trail behind the leader so the file starts strung out along the road
    const bx = -E.dx * G.dir, bz = -E.dz * G.dir, nx = -E.dz, nz = E.dx; for (let k = 40; k >= 0; k--) { const t = k * 0.7; G.trail.push({ x: x + bx * t + nx * G.side, z: z + bz * t + nz * G.side, d: -t }); }
    PATROLS.push(G); return true;
  }
  return false;
}
function stepPatrols(dt) {
  for (let gi = PATROLS.length - 1; gi >= 0; gi--) {
    const G = PATROLS[gi]; G.men = G.men.filter((P) => P.st !== 4); if (!G.men.length) { PATROLS.splice(gi, 1); continue; }
    if (!G.alert && G.men.some((P) => P.alert || P.cover > 0)) { G.alert = true; for (const P of G.men) { P.alert = true; P.cover = rr(1.5, 5); P.fireT = rr(2, 8); P.pg = null; P.yaw = Math.atan2(camera.position.x - P.x, camera.position.z - P.z); P.moving = false; } continue; }
    if (G.alert) continue;
    let E = G.E; if ((G.ck = (G.ck || 0) - dt) <= 0) { G.ck = 1; if (E.block) { const gap = G.dir > 0 ? E.block.s0 - G.s : G.s - E.block.s1; if (gap > -1 && gap < 12) G.dir = -G.dir; } }
    G.s += G.sp * dt * G.dir;
    if (G.s > E.len || G.s < 0) { const at = G.s > E.len ? E.b : E.a, [F, d] = nextEdge(E, at, false); G.E = E = F; G.dir = d; G.s = d > 0 ? 0 : F.len; G.side = Math.sign(G.side || 1) * Math.max(0, F.w / 2 - 2); }
    const nx = -E.dz, nz = E.dx, x = E.ax + E.dx * G.s + nx * G.side, z = E.az + E.dz * G.s + nz * G.side, last = G.trail[G.trail.length - 1], step = Math.hypot(x - last.x, z - last.z);
    if (step > 0.5) { G.dist = last.d + step; G.trail.push({ x, z, d: G.dist }); if (G.trail.length > 400) G.trail.splice(0, 100); }
    for (const P of G.men) { // each man walks in the leader's footsteps, a few metres apart
      const want = G.dist - P.k * G.gap; let a = G.trail[0], b = a; for (let j = G.trail.length - 1; j > 0; j--) if (G.trail[j - 1].d <= want) { a = G.trail[j - 1]; b = G.trail[j]; break; }
      const t = b.d > a.d ? clamp((want - a.d) / (b.d - a.d), 0, 1) : 0, px = a.x + (b.x - a.x) * t + Math.sin(P.k * 2.1) * 0.6, pz = a.z + (b.z - a.z) * t + Math.cos(P.k * 1.7) * 0.4;
      if (P.seen > 0) P.seen -= dt; const mv = Math.hypot(px - P.x, pz - P.z); if (mv > 0.01) P.yaw = Math.atan2(px - P.x, pz - P.z); P.moving = mv > 0.005; P.spd = G.sp; P.x = px; P.z = pz; P.y = null;
    }
  }
}
export function patrolCount() { return PATROLS.length; }
export function tagPerson(P) { if (P.tag || P.st === 4) return false; P.tag = true; return true; }
export function reconSweep(x, z, R, k) { // one look from the reconnaissance aircraft: men in the open and garrisons in buildings
  let n = 0;
  for (const P of LIFE.enemies) if (!P.tag && P.st !== 4 && Math.hypot(P.x - x, P.z - z) < R && rnd() < k) { P.tag = true; P.seen = 30; n++; }
  for (const b of WORLD.LISTS().BLD) if (b.mil > 0 && !b.tagged && b.st !== 'gone' && Math.hypot(b.x - x, b.z - z) < R && rnd() < k * 0.8) { b.tagged = true; LIFE.tagB.push(b); n += b.mil; }
  return n;
}
export function updateTagState() { LIFE.tagB = (LIFE.tagB || []).filter((b) => b.mil > 0 && b.st !== 'gone'); TAG.any = LIFE.tagB.length > 0 || LIFE.enemies.some((P) => P.tag && P.st !== 4); }
// can the shooter actually see this man? (cached: a ray march per enemy every half second at most)
export function canSee(P) { const t = LIFE.time; if (P._vt !== undefined && t - P._vt < 0.5) return P._vis; P._vt = t; const y = (P.y ?? gy(P.x, P.z)) + (P.pg || P.bagCover ? 1.1 : 1.3) * P.sc; P._vis = losFine(P.x, y, P.z); return P._vis; }
function startFlee(P, ux, uz, t, pIn) {
  P.st = 2; P.t = t; P.fx = ux; P.fz = uz; const j = rr(-0.5, 0.5), c = Math.cos(j), s = Math.sin(j); [P.fx, P.fz] = [P.fx * c - P.fz * s, P.fx * s + P.fz * c];
  P.fsp = (P.wounded ? rr(0.7, 1.3) : rr(3.2, 6.2)) * (P.sc < 0.8 ? 0.75 : 1); P.panic = rnd() < 0.3; P.moving = true;
  if (P.y === null && rnd() < pIn) { const s2 = shelterNear(P.x, P.z, 45, false); if (s2) P.goIn = s2; }
}
// soldiers under fire leave the open: run for the nearest building they can hold, otherwise hit the ground where they are
function seekCover(P) {
  if (P.goIn || P.winPost || P.st === 6 || (P.B && !P.bagCover)) return; const s = shelterNear(P.x, P.z, 110, true);
  if (s) { P.goIn = s; P.running = true; P.pg = null; } else P.prone = true;
}
export function evacuate(b, n) { // survivors pour out of a building that has been hit
  if (!b || !(b.pop > 0) || !LIFE.group) return 0; n = Math.min(n, b.pop); let k = 0;
  for (let i = 0; i < n; i++) { const s = Math.floor(rnd() * 4), u = rr(-0.4, 0.4); let x, z, ux = 0, uz = 0;
    if (s < 2) { ux = s ? 1 : -1; x = b.x + ux * (b.w / 2 + 0.6); z = b.z + u * b.d; } else { uz = s === 3 ? 1 : -1; z = b.z + uz * (b.d / 2 + 0.6); x = b.x + u * b.w; }
    const P = spawnPerson({ mode: 'plaza', pz: { x, z, r: 8 }, x, z }); if (!P) break; b.pop--; k++; P.y = null; startFlee(P, ux, uz, rr(25, 50), 0.3); if (rnd() < 0.2) { P.wounded = true; P.fsp *= 0.3; } }
  INTC.delete(b); return k;
}
function stepEnemy(P, dt) {
  if (P.st === 5) { // falling with the building
    P.vy -= 9.81 * dt; P.y += P.vy * dt; const g0 = gy(P.x, P.z); if (P.y <= g0) { P.y = g0; killPerson(P, true); } return true;
  }
  if (P.prop) { if (P.prop.st >= 1) { P.st = 5; P.vy = 0; P.aim = false; return true; } }
  if (P.goIn) { const dx = P.goIn.x - P.x, dz = P.goIn.z - P.z, d = Math.hypot(dx, dz); if (d < 0.8) { enterBuilding(P, P.goIn.b); return false; } const sp = (P.wounded ? 1.6 : 4.6) * dt; P.x += dx / d * Math.min(d, sp); P.z += dz / d * Math.min(d, sp); P.y = null; P.yaw = Math.atan2(dx, dz); P.moving = true; P.running = true; P.spd = P.wounded ? 1.6 : 4.6; P.aim = false; return true; }
  P.running = false;
  if (P.pg && !P.alert) return true; // marching with the patrol
  else if (!P.bagCover && !WORLD.standingAt(P.B, P.x - (P.winPost ? P.winPost.nx * 0.8 : 0), P.y - 0.6, P.z - (P.winPost ? P.winPost.nz * 0.8 : 0))) { P.st = 5; if (P.winPost) { P.pool.clip(P.i, -1e5); P.winPost = null; } P.vy = 0; P.aim = false; P.moving = false; return true; }
  const foe = P.alert && LIFE.pickFoe ? LIFE.pickFoe(P) : null, AIM = foe ? foe.p : (LIFE.post || camera.position), cx = AIM.x, cz = AIM.z; P.yaw = Math.atan2(cx - P.x, cz - P.z);
  if (P.cover > 0) { P.cover -= dt; if (P.cover <= 0) { P.aim = true; P.fireT = rr(1, 4); } return true; }
  if (!P.alert) { // unaware: on watch, scanning the area, not firing yet
    P.aim = false; P.look = (P.look || rr(0, 6)) + dt * 0.3; P.yaw = Math.atan2(cx - P.x, cz - P.z) + Math.sin(P.look) * (P.winPost ? 0.45 : 1.2); return true;
  }
  P.fireT -= dt;
  if (P.fireT <= 0) {
    if (P.burst <= 0) { const m0 = new V3(P.x + Math.sin(P.yaw) * 0.85 * P.sc, P.y + 1.33 * P.sc, P.z + Math.cos(P.yaw) * 0.85 * P.sc); if (!clearLine(m0)) { P.fireT = rr(4, 9); return true; } P.burst = ri(3, 7); }
    P.burst--; P.fireT = P.burst > 0 ? rr(0.09, 0.14) : rr(2.5, 7);
    const mz = _p.set(P.x + Math.sin(P.yaw) * 0.85 * P.sc, P.y + 1.33 * P.sc, P.z + Math.cos(P.yaw) * 0.85 * P.sc);

    muzzle(mz); P.seen = 2.5;
    const d = AIM.distanceTo(mz), miss = clamp(d * 0.012, 1.5, 14);
    const to = new V3(AIM.x + rr(-1, 1) * miss, AIM.y + rr(-0.6, 1) * miss, AIM.z + rr(-1, 1) * miss);
    if (rnd() < 0.5) tracer(mz, to);
    if (foe) { if (LIFE.onFoeFire) LIFE.onFoeFire(P, foe, d); } else if (LIFE.onEnemyFire) LIFE.onEnemyFire(P, mz.clone(), d);
  }
  if (P.seen > 0) P.seen -= dt;
  return true;
}
const SMOKES = [];
export function smoke(x, z, R, t) { SMOKES.push({ x, z, R, t, h: gy(x, z) + R * 0.5 + 6 }); }
function smoked(ax, ay, az, bx, by, bz) {
  for (const s of SMOKES) { const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1, t = clamp(((s.x - ax) * dx + (s.z - az) * dz) / L2, 0, 1), ex = ax + dx * t - s.x, ez = az + dz * t - s.z, y = ay + (by - ay) * t, r = s.R * Math.min(1, s.t / 10);
    if (ex * ex + ez * ez < r * r * 0.55 && y < s.h) return true; }
  return false;
}
function losFine(x, y, z, c = camera.position) {
  if (SMOKES.length && smoked(x, y, z, c.x, c.y, c.z)) return false; const D = Math.hypot(c.x - x, c.y - y, c.z - z), n = Math.min(600, Math.max(12, Math.ceil(D / 2.5))); for (let k = 1; k < n - 1; k++) { const t = k / n, px = x + (c.x - x) * t, py = y + (c.y - y) * t, pz = z + (c.z - z) * t; if (W.H(px, pz) > py + 0.3 || (k % 2 === 0 && WORLD.hitWorld(px, py, pz))) return false; } return true; }
function clearLine(a) { const c = camera.position; return losFine(a.x, a.y, a.z, c); }
function killPerson(P, quiet) {
  if (P.st === 4) return; const was = P.st; P.st = 4; P.moving = false; P.aim = false; P.alive = false; P.bleed = undefined;
  if (P.hurtN && !P.enemy) { P.hurtN = 0; LIFE.stats.civHurt = Math.max(0, LIFE.stats.civHurt - 1); } // a wounded civilian who dies moves from the injured to the dead
  if (P.winPost) { P.x -= P.winPost.nx * 0.9; P.z -= P.winPost.nz * 0.9; P.pool.clip(P.i, -1e5); P.hidden = true; }
  else if (!P.fly && (was === 3 || (P.prone && P.enemy))) { if (!P.rg) settleBody(P, !!P.prone); else if (LIFE.blood && LIFE.onBlood) { const [tx, tz] = torso(P, P.lieFront); LIFE.onBlood('pool', tx, P.y ?? gy(tx, tz), tz, 0.6); } }
  else if (!P.fly && P.mode !== 'crew') { const c = camera.position, facing = Math.sin(P.yaw) * (c.x - P.x) + Math.cos(P.yaw) * (c.z - P.z) > 0; P.fall = { t: 0, dur: rr(0.65, 1.05), dir: facing ? -1 : 1 }; ragStart(P).done = false; }
  const c = P.pool.attr; for (const k of ['aC1', 'aC2']) { const a = c[k].array; for (let j = 0; j < 3; j++) a[P.i * 3 + j] *= 0.55; c[k].needsUpdate = true; }
  if (P.hors && LIFE.onViolation) LIFE.onViolation(P);
  if (P.friend) { LIFE.stats.alliesDead = (LIFE.stats.alliesDead || 0) + 1; if (LIFE.onAllyDead) LIFE.onAllyDead(P); } else if (P.enemy) { LIFE.stats.enemiesDead++; enemyDown(P.x, P.z); if (LIFE.onEnemyDead) LIFE.onEnemyDead(P); } else if (was !== 4 && P.mode !== 'crew') LIFE.stats.civDead++; else if (P.mode === 'crew') LIFE.stats.civDead++;
  if (P.y === null || P.y === undefined || P.enemy) LIFE.incidents.push({ x: P.x, z: P.z, P, mil: !!P.enemy, t: LIFE.time });
  placePerson(P, 0);
}

/* ---------------- muzzle flashes and tracers ---------------- */
const TRACERS = [];
let traceMesh = null, flashMesh = null;
function ensureFx() {
  if (traceMesh) return;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(64 * 6), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(64 * 6), 3));
  traceMesh = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false })); traceMesh.frustumCulled = false; scene.add(traceMesh);
  for (let i = 0; i < 64; i++) TRACERS.push({ life: 0, a: new V3(), b: new V3(), v: new V3(), p: new V3(), col: [3, 1.6, 0.6] });
  flashMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex('glow'), color: 0xffd090, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide }), 32);
  flashMesh.frustumCulled = false; flashMesh.count = 32; for (let i = 0; i < 32; i++) flashMesh.setMatrixAt(i, ZM); scene.add(flashMesh); flashMesh.userData.t = new Float32Array(32); flashMesh.userData.n = 0;
}
export function tracer(a, b, col = null, speed = 900) {
  ensureFx(); const T = TRACERS.find((t) => t.life <= 0) || TRACERS[0];
  T.a.copy(a); T.b.copy(b); T.v.copy(b).sub(a); const L = T.v.length(); T.v.multiplyScalar(speed / L); T.p.copy(a); T.life = L / speed; T.col = col || [4, 2.0, 0.6];
}
export function muzzle(p, s = 1, life = 0.06) { // life: seconds of game time — a filmed shot runs in slow motion and passes a much shorter one, or the flash would hang in the air
  ensureFx(); const U = flashMesh.userData, i = U.n++ % 32; U.t[i] = life;
  _q.copy(camera.quaternion); _q2.setFromAxisAngle(new V3(0, 0, 1), rr(0, 6.28)); _q.multiply(_q2);
  const d = camera.position.distanceTo(p), sz = Math.max(0.6, d * 0.0035) * s; _m.compose(p, _q, _s.set(sz, sz, sz)); flashMesh.setMatrixAt(i, _m); flashMesh.instanceMatrix.needsUpdate = true;
}
function stepFx(dt) {
  if (!traceMesh) return;
  const pa = traceMesh.geometry.attributes.position.array, ca = traceMesh.geometry.attributes.color.array; let k = 0;
  for (const T of TRACERS) {
    if (T.life <= 0) continue; T.life -= dt; T.p.addScaledVector(T.v, dt);
    const tail = _p.copy(T.p).addScaledVector(T.v, -0.04);
    pa.set([tail.x, tail.y, tail.z, T.p.x, T.p.y, T.p.z], k * 6); ca.set([0, 0, 0, ...T.col], k * 6); k++; if (k >= 64) break;
  }
  traceMesh.geometry.setDrawRange(0, k * 2); traceMesh.geometry.attributes.position.needsUpdate = true; traceMesh.geometry.attributes.color.needsUpdate = true;
  const U = flashMesh.userData; let ch = false; for (let i = 0; i < 32; i++) if (U.t[i] > 0) { U.t[i] -= dt; if (U.t[i] <= 0) { flashMesh.setMatrixAt(i, ZM); ch = true; } } if (ch) flashMesh.instanceMatrix.needsUpdate = true;
}

/* ---------------- blasts: the shock front reaches everyone at the speed of sound ---------------- */
const PEND = [];
let BGRID = null;
function bgrid() { if (BGRID) return BGRID; BGRID = new Map(); for (const b of WORLD.LISTS().BLD) { if (b.parentB) continue; const k = Math.floor(b.x / 80) * 4099 + Math.floor(b.z / 80); let a = BGRID.get(k); if (!a) BGRID.set(k, (a = [])); a.push(b); } return BGRID; }
// nearest door of a building the person may shelter in (soldiers avoid buildings full of civilians, civilians avoid garrisons and fires)
function shelterNear(x, z, maxD, enemy) {
  const G = bgrid(); let best = null, bd = maxD; const cx = Math.floor(x / 80), cz = Math.floor(z / 80);
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const a = G.get((cx + i) * 4099 + cz + j); if (!a) continue;
    for (const b of a) { if (b.st === 'gone' || b.st === 'sinking' || b.fires || (b.cells && b.cells.left < b.cells.alive.length * 0.6)) continue; if (enemy ? (b.pop || 0) > 0 && !(b.mil > 0) : b.mil > 0) continue;
      const px = clamp(x, b.x - b.w / 2, b.x + b.w / 2), pz = clamp(z, b.z - b.d / 2, b.z + b.d / 2), d = Math.hypot(px - x, pz - z); if (d < bd) { bd = d; best = { b, x: px, z: pz }; } } }
  return best;
}
function enterBuilding(P, b) {
  P.goIn = null; P.running = false; P.moving = false; P.hidden = true; P.inside = b; P.st = 6; P.pool.mesh.setMatrixAt(P.i, ZM);
  if (P.enemy) { b.mil = (b.mil || 0) + 1; LIFE.milTotal++; if (P.tag) { b.tagged = true; if (!LIFE.tagB.includes(b)) LIFE.tagB.push(b); } } else b.pop = (b.pop || 0) + 1;
  INTC.delete(b);
}
// a body thrown by the blast wave: away from the burst, spinning backwards; lands lying down
// joints: hipA hipB kneeA kneeB | shA shB elA elB | armSpreadA armSpreadB legSpread spine  (A = one side, B = the other)
// back: lying face up; legs straight or a knee drawn up, arms out on the ground. front: face down, mirrored.
function lyingPose(front) {
  const q = new Float32Array(12), s = front ? -1 : 1;
  let drawn = !front && rnd() < 0.4 ? (rnd() < 0.5 ? 0 : 1) : -1;
  for (const k of [0, 1]) { if (k === drawn) { q[k] = rr(-0.9, -0.5); q[2 + k] = rr(1.0, 1.6); } else { q[k] = s * rr(-0.12, 0.06); q[2 + k] = front ? rr(0.05, 0.4) : rr(0.0, 0.12); } }
  for (const k of [0, 1]) { q[4 + k] = s * rr(-0.12, 0.04); q[6 + k] = rr(-0.3, -0.02); q[8 + k] = rnd() < 0.2 ? rr(2.2, 2.9) : rr(0.15, 1.4); }
  q[10] = rr(0.05, 0.4); q[11] = s * rr(-0.03, 0.06); return q;
}
function ragStart(P) { if (!P.rg) { P.rg = { q: new Float32Array(12), v: new Float32Array(12), t: new Float32Array(12), tm: 0, rest: 0 }; P.pool.rag(P.i, P.rg.q); } P.rg.rest = 0; return P.rg; }
function stepRag(P, dt) {
  const R = P.rg; if (!R) return; R.tm += dt; const T = R.t, ph = P.ph;
  if (P.fly) { // flailing in the air
    const t = R.tm; T[0] = -0.4 + 0.5 * Math.sin(t * 7 + ph); T[1] = -0.2 + 0.5 * Math.sin(t * 6.3 + ph * 2); T[2] = 0.5 + 0.5 * Math.sin(t * 8 + ph); T[3] = 0.4 + 0.5 * Math.sin(t * 7.4 + ph * 3);
    T[4] = -1.6 + 1.0 * Math.sin(t * 6 + ph); T[5] = -1.2 + 1.1 * Math.sin(t * 5.2 + ph * 1.7); T[6] = -0.6 + 0.5 * Math.sin(t * 9 + ph); T[7] = -0.5 + 0.5 * Math.sin(t * 8.1 + ph);
    T[8] = 1.4 + 0.5 * Math.sin(t * 5 + ph); T[9] = 1.2 + 0.6 * Math.sin(t * 4.4 + ph * 2); T[10] = 0.35 + 0.2 * Math.sin(t * 6 + ph); T[11] = -0.35;
  } else if (P.fall) { // legs give way, arms go loose
    const k = clamp(P.fall.t / P.fall.dur, 0, 1), s = P.fall.dir; T[0] = T[1] = -0.5 * (1 - k); T[2] = T[3] = 1.0 * (1 - k * 0.6); T[4] = T[5] = -(s > 0 ? 1.3 : 0.7) * k; T[6] = T[7] = -0.4; T[8] = T[9] = 0.4 + 0.8 * k; T[10] = 0.2; T[11] = s * 0.3 * k;
  } else if (P.lie) for (let j = 0; j < 12; j++) T[j] = P.lie[j];
  let e = 0; const K = P.fly ? 90 : 55, D = P.fly ? 10 : 7.5;
  for (let j = 0; j < 12; j++) { const a = K * (T[j] - R.q[j]) - D * R.v[j]; R.v[j] += a * dt; R.q[j] += R.v[j] * dt; e += Math.abs(R.v[j]) + Math.abs(T[j] - R.q[j]); }
  P.pool.rag(P.i, R.q);
  if (P.rollTo !== undefined) { P.roll += (P.rollTo - P.roll) * Math.min(1, dt * 5); e += Math.abs(P.rollTo - P.roll); }
  if (!P.fly && !P.fall && e < 0.05) { if ((R.rest += dt) > 0.6) P.rg.done = true; } else R.rest = 0;
}
function torso(P, front) { const o = (P.lieA ?? (front ? 1 : -1)) * 0.95 * P.sc; return [P.x + Math.sin(P.yaw) * o, P.z + Math.cos(P.yaw) * o]; }
function settleBody(P, front, roll) { // the body comes to rest: limp limbs drop into a lying pose with a little bounce
  const R = ragStart(P); P.lieFront = front; if (roll) { P.lieA = -1; P.rollTo = front ? Math.PI * (rnd() < 0.5 ? 1 : -1) : 0; P.roll = P.roll || 0; } P.lie = lyingPose(front); for (let j = 0; j < 12; j++) R.v[j] += rr(-6, 6); R.done = false;
  const [tx, tz] = torso(P, front), ty = P.y ?? gy(tx, tz);
  if (LIFE.onBlood && P.st === 4 && LIFE.blood) LIFE.onBlood('pool', tx, ty, tz, 0.55 + rnd() * 0.45);
  else if (LIFE.onBlood && P.wounded && LIFE.blood) LIFE.onBlood('pool', tx, ty, tz, 0.3);
}
function throwBody(P, ux, uz, sp, up, spin) {
  ragStart(P); P.rg.done = false; P.fall = null; P.roll = 0; P.rollTo = undefined; P.lieA = undefined; if (LIFE.blood && LIFE.onBlood && sp > 4) LIFE.onBlood('mist', P.x, (P.y ?? gy(P.x, P.z)) + 1.1 * P.sc, P.z, Math.min(1, sp / 14), ux, uz);
  const y0 = P.y ?? gy(P.x, P.z); P.fly = { vx: ux * sp, vy: up, vz: uz * sp, y: y0 + 0.05, tilt: 0, spin, land: 0 }; P.yaw = Math.atan2(-ux, -uz); P.moving = false; P.running = false; P.goIn = null;
}
function stepFly(P, dt) {
  const F = P.fly; F.vy -= 9.81 * dt; P.x += F.vx * dt; P.z += F.vz * dt; F.y += F.vy * dt; F.tilt -= F.spin * dt;
  let g0 = gy(P.x, P.z); if (P.B && P.B.st !== 'gone' && WORLD.standingAt(P.B, P.x, F.y + 0.3, P.z)) g0 = Math.max(g0, P.B.y + P.B.h);
  if (F.y <= g0) { F.y = g0; if (F.vy < -4 && F.land < 1) { F.vy *= -0.22; F.vx *= 0.45; F.vz *= 0.45; F.spin *= 0.4; F.land++; } else { P.fly = null; P.y = g0 > gy(P.x, P.z) + 0.5 ? g0 : null; if (WORLD.dustAt && rnd() < 0.5) WORLD.dustAt(P.x, g0 + 0.2, P.z, 0.25); settleBody(P, rnd() < 0.3, true); } }
  if (P.fly && LIFE.blood && LIFE.onBlood && rnd() < dt * 6) LIFE.onBlood('drop', P.x, F.y + 0.9, P.z, 0);
}
// R: blast radius; frag: radius within which the casing's fragments are usually lethal (a 40 mm grenade ≈ 4-5 m, a 120 mm bomb ≈ 15 m)
export function blast(p, R, power = 1, frag = 0) { PEND.push({ p: p.clone(), R: Math.max(R, 2), power, frag, r: 0, max: Math.max(R * 14, frag * 3, 260) }); }
function stepBlasts(dt) {
  for (let k = PEND.length - 1; k >= 0; k--) {
    const B = PEND[k], r0 = B.r; B.r += 343 * dt * (B.R > 300 ? 1.25 : 1);
    const R = B.R, lo = r0 * r0, hi = B.r * B.r;
    for (const P of LIFE.people) {
      if (P.st === 4 || P.st === 6) continue; const dx = P.x - B.p.x, dz = P.z - B.p.z, dy = ((P.y ?? 0) ? P.y - B.p.y : 0), d2 = dx * dx + dz * dz + dy * dy * 0.3; if (d2 < lo || d2 >= hi) continue;
      const d = Math.sqrt(d2), ux = dx / (d || 1), uz = dz / (d || 1), pw = Math.sqrt(Math.min(3, B.power)), perched = !!(P.winPost || (P.B && !P.bagCover && P.enemy));
      const Lr = Math.max(2.6, R * 1.25), Wr = R * 2.8, Kr = R * 4.2;
      if (d < (P.dug ? Lr * 0.45 : Lr)) { // killed by the blast and thrown by it (much closer for men dug in)
        const k = Math.max(0, 1 - d / Lr); if (!perched || k > 0.5) throwBody(P, ux, uz, (4 + 13 * k) * pw, (2 + 7 * k) * pw, (3 + 9 * k) * (0.7 + rnd() * 0.6)); killPerson(P); continue;
      }
      if (P.mode === 'crew' && !P.dug) { if (d < Wr) { throwBody(P, ux, uz, 3 * pw, 2 * pw, 3); killPerson(P); } continue; }
      const F = B.frag; // fragments: most people inside F are killed, many within 2.5 F are put out of action; cover and lying flat help a lot
      if (F > 0 && d < F * 2.5) {
        const cov = (P.prone ? 0.4 : 1) * (perched ? 0.35 : 1) * (P.bagCover ? 0.35 : 1), near = Math.max(0, 1 - d / Kr);
        const pk = (d < F ? 0.95 - 0.35 * d / F : Math.max(0, 0.6 * (1 - (d - F) / (1.5 * F)))) * cov;
        if (rnd() < pk) { if (!perched && near > 0.3) throwBody(P, ux, uz, (1 + 5 * near) * pw, (0.8 + 2.5 * near) * pw, rr(2, 5)); killPerson(P); continue; }
        if (rnd() < 0.9 * (1 - d / (2.5 * F)) * cov) { // out of action: down for good, bleeding
          if (perched) { killPerson(P); continue; }
          P.st = 3; P.t = 1e9; P.wounded = true; P.aim = false; P.moving = false; P.dirty = true; P.bleed = Math.min(P.bleed ?? 1e9, P.enemy ? rr(3, 10) : rr(20, 70));
          if (near > 0.3) throwBody(P, ux, uz, (1 + 3 * near) * pw, (0.6 + 1.5 * near) * pw, rr(2, 4)); else if (!P.fly) { P.fall = { t: 0, dur: rr(0.4, 0.7), dir: ux * Math.sin(P.yaw) + uz * Math.cos(P.yaw) > 0 ? 1 : -1 }; ragStart(P).done = false; }
          if (!P.enemy) { if (!P.hurtN) { P.hurtN = 1; LIFE.stats.civHurt++; } LIFE.incidents.push({ x: P.x, z: P.z, P: null, hurt: true, t: LIFE.time }); }
          continue;
        }
      }
      if (d < Wr) { // wounded: hurled to the ground, some will not get up
        const k = 1 - (d - Lr) / (Wr - Lr); if (perched) { P.wounded = true; P.alert = true; P.aim = false; P.cover = rr(4, 9); if (rnd() < 0.35 * k) P.bleed = rr(10, 50); continue; } if (!perched) throwBody(P, ux, uz, (1.5 + 4 * k) * pw, (1 + 3 * k) * pw, 2.5 + 3 * k);
        P.t = Math.max(P.st === 3 ? P.t : 0, rr(5, 14)); P.st = 3; P.wounded = true; P.dirty = true; if (rnd() < 0.35 * k) P.bleed = Math.min(P.bleed ?? 1e9, rr(10, 50)); if (!P.fly) { P.fall = { t: 0, dur: rr(0.45, 0.75), dir: ux * Math.sin(P.yaw) + uz * Math.cos(P.yaw) > 0 ? 1 : -1 }; ragStart(P).done = false; }
        if (!P.enemy) { if (!P.hurtN) { P.hurtN = 1; LIFE.stats.civHurt++; } LIFE.incidents.push({ x: P.x, z: P.z, P: null, hurt: true, t: LIFE.time }); } else { P.alert = true; P.aim = false; }
        continue;
      }
      if (d < Kr) { // knocked off their feet by the wave
        if (!perched) { throwBody(P, ux, uz, rr(0.6, 1.8) * pw, rr(0.5, 1.5), rr(2.2, 3.2)); P.t = Math.max(P.st === 3 ? P.t : 0, rr(1.2, 3.5)); P.st = 3; P.dirty = true; } else P.cover = rr(2, 5);
        if (P.enemy) { P.alert = true; P.aim = false; } continue;
      }
      if (P.enemy) { wake(P, rr(2, 6)); if (d < R * 9 && !P.winPost) { P.cover = Math.max(P.cover || 0, rr(1, 3)); seekCover(P); } continue; }
      if (d < R * 9) P.flinch = rr(0.5, 1.4);
      if (P.mode === 'seat') { P.mode = 'plaza'; P.pz = { x: P.x, z: P.z, r: 10 }; P.y = null; }
      startFlee(P, ux, uz, rr(18, 45) * (R > 60 ? 2 : 1), d < R * 14 ? 0.7 : 0.4);
    }
    for (const c of LIFE.cars) {
      if (c.st >= 2 && c.st !== 3) continue; const dx = c.x - B.p.x, dz = c.z - B.p.z, d2 = dx * dx + dz * dz; if (d2 < lo || d2 >= hi) continue;
      const d = Math.sqrt(d2) + 0.01;
      if (d < Math.max(5, R * 0.75)) {
        const k2 = clamp(1.2 - d / (R * 0.75), 0.2, 1) * Math.min(3, B.power), wasDead = c.st === 3 && c.burnt > 0.8;
        const col = c.P.mesh.instanceColor ? new THREE.Color().fromArray(c.P.mesh.instanceColor.array, c.i * 3) : new THREE.Color(0x888888), kind = c.P.type === 'bus' ? 'bus' : c.P.type === 'truck_civ' ? 'truck' : 'car';
        if (k2 > 0.7 && c.P.type !== 'bicycle') { // torn apart: the instance goes, its pieces fly
          c.st = 5; if (!wasDead) { LIFE.stats.carsDestroyed++; carCasualties(c, true); }
          WORLD.breakVehicle({ p: new V3(c.x, c.y, c.z), yaw: c.yaw, size: c.P.t.size, color: col, from: new V3(B.p.x, B.p.y - 0.5, B.p.z), power: k2, kind, full: true });
          c.P.mesh.setMatrixAt(c.i, ZM); WORLD.ignite(c.x, c.y + 0.3, c.z, 0.9, rr(40, 100), null); continue;
        }
        if (!wasDead && c.P.type !== 'bicycle') WORLD.breakVehicle({ p: new V3(c.x, c.y, c.z), yaw: c.yaw, size: c.P.t.size, color: col, from: new V3(B.p.x, B.p.y - 0.5, B.p.z), power: k2 * 0.8, kind, full: false });
        c.st = 2; c.vel.set(dx / d * rr(4, 14) * k2, rr(3, 12) * k2 + 2, dz / d * rr(4, 14) * k2); c.w.set(rr(-3, 3) * k2, rr(-2, 2), rr(-3, 3) * k2);
        if (c.len < 2.5) c.vel.multiplyScalar(1.6);
        if (!wasDead) { c.burnt = 1; LIFE.stats.carsDestroyed++; carCasualties(c, true); c.P.mesh.setColorAt(c.i, _c.setRGB(0.07, 0.065, 0.06)); c.P.mesh.instanceColor.needsUpdate = true; }
      } else if (d < R * 1.6 && c.st < 2) { c.st = 3; c.burnt = 0.4; carCasualties(c, false); _c.setRGB(0.3, 0.28, 0.26); c.P.mesh.setColorAt(c.i, _c); c.P.mesh.instanceColor.needsUpdate = true; c.yaw += rr(-0.4, 0.4); c.q.setFromAxisAngle(UP, c.yaw); _m.compose(_p.set(c.x + dx / d * rr(0.5, 3), c.y, c.z + dz / d * rr(0.5, 3)), c.q, _s.set(1, 1, 1)); c.P.mesh.setMatrixAt(c.i, _m); c.P.mesh.instanceMatrix.needsUpdate = true; }
      else if (c.st < 2) c.stopT = Math.max(c.stopT, rr(12, 45));
    }
    if (B.r > B.max) PEND.splice(k, 1);
  }
}

/* ---------------- hits for bullets and missiles ---------------- */
// first person or car along the segment a→b; returns { k: 'enemy'|'civ'|'car', ref, t }
// distance to the person or car the crosshair is laid on (a laser rangefinder returns the first thing in its beam)
export function rangeAt(o, d, maxD = 4000) {
  let best = 0;
  const test = (x, y, z) => { const px = x - o.x, py = y - o.y, pz = z - o.z, t = px * d.x + py * d.y + pz * d.z; if (t < 5 || t > maxD || (best && t > best)) return; const ex = px - d.x * t, ey = py - d.y * t, ez = pz - d.z * t; if (ex * ex + ey * ey + ez * ez < Math.max(1.4, t * 0.0016) ** 2) best = t; };
  for (const P of LIFE.people) if (P.st !== 4 && !P.hidden) test(P.x, (P.y ?? gy(P.x, P.z)) + 1.0 * P.sc, P.z);
  for (const c of LIFE.cars) if (c.st < 2) test(c.x, c.y + 0.8, c.z);
  return best;
}
// the people inside a vehicle: counted among the civilian dead or wounded when it is hit
function carCasualties(c, dead) {
  const n = c.occ ?? 1; if (!n) return; c.occ = 0;
  if (dead) { LIFE.stats.civDead += n; if (LIFE.onCarVictims) LIFE.onCarVictims(c, n, true); }
  else { const k = Math.round(n * rr(0.3, 1)), d = Math.round((n - k) * rr(0, 0.4)); LIFE.stats.civHurt += k; LIFE.stats.civDead += d; if (LIFE.onCarVictims) LIFE.onCarVictims(c, d, false); }
}
export function hitSegment(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, L2 = dx * dx + dy * dy + dz * dz; if (L2 < 1e-6) return null;
  const x0 = Math.min(a.x, b.x) - 3, x1 = Math.max(a.x, b.x) + 3, z0 = Math.min(a.z, b.z) - 3, z1 = Math.max(a.z, b.z) + 3;
  let best = null, bt = 2;
  const test = (cx, cy, cz, r, k, ref) => {
    if (cx < x0 || cx > x1 || cz < z0 || cz > z1) return;
    const t = clamp(((cx - a.x) * dx + (cy - a.y) * dy + (cz - a.z) * dz) / L2, 0, 1); const ex = a.x + dx * t - cx, ey = a.y + dy * t - cy, ez = a.z + dz * t - cz;
    if (ex * ex + ez * ez < r * r && Math.abs(ey) < (k === 'car' ? r * 0.6 : 0.95 * ref.sc) && t < bt) { if (ref.winPost && a.y + dy * t < ref.winPost.sill - 0.05) return; bt = t; best = { k, ref, t }; }
  };
  for (const P of LIFE.people) { if (P.st === 4 || P.st === 6 || P.hidden) continue; const ly = P.st === 3 || !!P.fly; test(P.x, (P.y ?? gy(P.x, P.z)) + (ly ? 0.15 : 0.9 * P.sc), P.z, ly ? 0.8 : 0.32 * P.sc, P.enemy ? 'enemy' : 'civ', P); }
  for (const c of LIFE.cars) if (c.st !== 5) test(c.x, c.y + c.hgt * 0.5, c.z, Math.max(c.wid, c.len) * 0.42, 'car', c);
  return best;
}
export function shoot(hit, dmg) { // apply a bullet hit found by hitSegment
  if (!hit) return; const r = hit.ref;
  if (hit.k === 'car') { r.hp = (r.hp ?? r.len * 6) - dmg; if (r.hp <= 0 && r.st < 2) { r.st = 3; r.burnt = 1; LIFE.stats.carsDestroyed++; carCasualties(r, true); r.P.mesh.setColorAt(r.i, _c.setRGB(0.07, 0.065, 0.06)); r.P.mesh.instanceColor.needsUpdate = true; WORLD.ignite(r.x, r.y + 0.8, r.z, 0.9, rr(60, 140), null); } else if (r.st < 2) { r.stopT = 60; if (r.occ && rnd() < Math.min(0.6, dmg / 90)) { r.occ--; if (dmg > 40) LIFE.stats.civDead++; else LIFE.stats.civHurt++; } } return; }
  killPerson(r);
}
const CG = new Map();
function carGrid() { CG.clear(); for (const c of LIFE.cars) { if (c.st === 5) continue; const k = Math.floor(c.x / 24) * 4099 + Math.floor(c.z / 24); let a = CG.get(k); if (!a) CG.set(k, (a = [])); a.push(c); } }
export function carAt(p) { // for missiles and the range finder
  for (let ox = -1; ox <= 1; ox++) for (let oz = -1; oz <= 1; oz++) { const a = CG.get((Math.floor(p.x / 24) + ox) * 4099 + Math.floor(p.z / 24) + oz); if (!a) continue; for (const c of a) { const dx = p.x - c.x, dz = p.z - c.z, r = Math.max(c.wid, c.len) * 0.5; if (dx * dx + dz * dz < r * r && p.y > c.y - 0.2 && p.y < c.y + c.hgt) return c; } }
  return null;
}
export function enemiesLeft() { return LIFE.enemies.filter((e) => e.st !== 4 && e.st !== 6).length + LIFE.milTotal - (LIFE.stats.milIn || 0); }

export function update(dt) {
  if (!LIFE.group) return; LIFE.time += dt; LIFE.uTime.value = LIFE.time; frame++;
  _fr.setFromProjectionMatrix(_pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); /* who is in view: decided once for everybody */
  stepBlasts(dt); stepCars(dt); carGrid(); stepPatrols(dt);
  for (let i = SMOKES.length - 1; i >= 0; i--) if ((SMOKES[i].t -= dt) <= 0) SMOKES.splice(i, 1);
  if (LIFE.patrolMax && (patrolT -= dt) <= 0) { patrolT = rr(70, 160); if (PATROLS.length < LIFE.patrolMax) spawnPatrol(camera.position, 450, LIFE.patrolFar || 2600); }
  const cam = camera.position;
  for (let n = 0; n < LIFE.people.length; n++) {
    const P = LIFE.people[n];
    let far = false; if (!P.enemy) { const md = Math.abs(P.x - cam.x) + Math.abs(P.z - cam.z); far = md > 1400; if (!far) { _sp.center.set(P.x, (P.y ?? cam.y) + 1, P.z); _sp.radius = 6 + md * 0.12; far = !_fr.intersectsSphere(_sp); } } /* far away, or out of sight */
    if (far && (n + frame) % 4) continue;
    if (stepPerson(P, far ? dt * 4 : dt) !== false) placePerson(P, dt);
  }
  stepFx(dt);
  if ((intT -= dt) <= 0) { intT = 0.7; refreshInterior(); } stepInterior(dt);
  MALE.flush(); FEM.flush();
  // distant cars swap to the low-detail model (distance scaled by the zoom, so the scope always shows full detail)
  const LODD = Q.ultra ? 480 : Q.hi ? 320 : Q.level === 'media' ? 220 : 140, k = camera.fov / 60, cx = cam.x, cy = cam.y, cz = cam.z;
  for (const c of LIFE.cars) { const P = c.P; if (c.st !== 3 && c.st !== 4) continue; _m.compose(_p.set(c.x, c.y, c.z), c.q, _s.set(1, 1, 1)); P.mesh.setMatrixAt(c.i, _m); } /* moving cars are placed as they move; only the wrecks are set again here */
  for (const t in CARP) CARP[t].pack(LODD);
  carLights();
}
// after dark every car on the road shows its lights: white ahead, red behind. One batch of points, rewritten each frame for the cars in view.
let CL = null; const _cf = new V3(), _cs = new THREE.Sphere();
function carLights() {
  if (!LIFE.night) { if (CL) CL.visible = false; return; }
  if (!CL) { const g = new THREE.BufferGeometry(), cap = 1600; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(cap * 3), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(cap * 3), 3).setUsage(THREE.DynamicDrawUsage));
    CL = new THREE.Points(g, new THREE.PointsMaterial({ size: 2.6, map: tex('lamp'), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true, fog: true })); CL.frustumCulled = false; CL.userData.cap = cap; scene.add(CL); }
  const P = CL.geometry.getAttribute('position'), C = CL.geometry.getAttribute('color'), cap = CL.userData.cap; let n = 0;
  for (const c of LIFE.cars) { if (n + 2 > cap) break; if (c.st >= 2 || !c.P || !c.q) continue; _cs.center.set(c.x, c.y + 1, c.z); _cs.radius = 6; if (!_fr.intersectsSphere(_cs)) continue;
    const hl = (c.P.t.size[2] || 4) * 0.48; _cf.set(0, 0, 1).applyQuaternion(c.q);
    P.setXYZ(n, c.x + _cf.x * hl, c.y + 0.72, c.z + _cf.z * hl); C.setXYZ(n, 3.0, 2.8, 2.3); n++; P.setXYZ(n, c.x - _cf.x * hl, c.y + 0.8, c.z - _cf.z * hl); C.setXYZ(n, 1.6, 0.12, 0.08); n++; }
  CL.geometry.setDrawRange(0, n); CL.visible = n > 0; if (n) { P.clearUpdateRanges(); P.addUpdateRange(0, n * 3); P.needsUpdate = true; C.clearUpdateRanges(); C.addUpdateRange(0, n * 3); C.needsUpdate = true; }
}

/* ---------------- population inside buildings, military groups ---------------- */
LIFE.popTotal = 0; LIFE.milTotal = 0; LIFE.groups = []; LIFE.incidents = []; LIFE.interiorOn = false;
const GROUP_SIZES = [[2, 6, 45], [7, 20, 30], [21, 50, 18], [51, 100, 7]];
export function populate(opts, cam) {
  const L = WORLD.LISTS(); let tot = 0;
  for (const b of L.BLD) { const area = b.w * b.d * b.floors, pp = b.ind ? 260 : b.kind === 'mud' ? 16 : b.floors > 8 ? 28 : 24; /* factories and warehouses: a few workers, not a block of flats */ b.pop = area / pp * rr(0.5, 1.4); b.mil = 0; tot += b.pop; }
  const NP = (cam && cam.noPop) || []; // nobody stays in the buildings around the objectives (fuel tanks, parked jets, depots)
  if (NP.length) for (const b of L.BLD) if (NP.some((z) => Math.hypot(b.x - z.x, b.z - z.z) < z.r)) { tot -= b.pop; b.pop = 0; b.evac = true; }
  const k = opts.pop && tot ? opts.pop / tot : 1; let sum = 0;
  for (const b of L.BLD) { b.pop = b.evac ? 0 : Math.round(b.pop * k); sum += b.pop; }
  // enemy groups: from 2 soldiers to 100, mostly inside military or industrial structures, never mixed with civilians
  LIFE.groups = []; let mil = 0; const nG = opts.groups ?? 8;
  const cand = L.BLD.filter((b) => !b.parentB && b.st === 'intact' && Math.hypot(b.x - cam.x, b.z - cam.z) > 250 && Math.hypot(b.x - cam.x, b.z - cam.z) < (opts.groupFar || 2200));
  const pri = cand.filter((b) => b.milZone || b.ind), rest = cand.filter((b) => !b.milZone && !b.ind);
  for (let g = 0; g < nG && cand.length; g++) {
    let r = rnd() * 100, sz = 2; for (const [a, c, w] of GROUP_SIZES) { r -= w; if (r <= 0) { sz = ri(a, c); break; } }
    const pool = pri.length && rnd() < 0.7 ? pri : rest.length ? rest : pri; const b0 = pool[Math.floor(rnd() * pool.length)]; if (!b0) continue;
    const blds = [b0]; let cap = b0.w * b0.d * b0.floors / 10;
    if (cap < sz) for (const b of cand) { if (b === b0 || b.mil) continue; if (Math.hypot(b.x - b0.x, b.z - b0.z) < 70) { blds.push(b); cap += b.w * b.d * b.floors / 10; if (cap >= sz) break; } }
    let left = sz; for (const b of blds) { const n = Math.min(left, Math.max(1, Math.round(sz * (b.w * b.d * b.floors / 10) / cap))); b.mil += n; sum -= b.pop; b.pop = 0; left -= n; if (left <= 0) break; }
    if (left > 0) b0.mil += left;
    LIFE.groups.push({ x: b0.x, z: b0.z, n: sz, blds }); mil += sz;
  }
  LIFE.popTotal = sum; LIFE.milTotal = mil;
}
// a blast removed part of a building: people inside die in proportion
export function buildingHit(b, frac) {
  if (!b || (!b.pop && !b.mil)) return { civ: 0, mil: 0 };
  const f = clamp(frac, 0, 1), civ = Math.round((b.pop || 0) * f * rr(0.55, 0.85)), mil = Math.round((b.mil || 0) * f * rr(0.6, 0.9));
  b.pop -= civ; b.mil -= mil; LIFE.stats.civDead += civ; LIFE.stats.civIn = (LIFE.stats.civIn || 0) + civ; LIFE.stats.enemiesDead += mil; LIFE.stats.milIn = (LIFE.stats.milIn || 0) + mil; LIFE.popTotal -= civ;
  if (b.parentB && f > 0.5) { const p = b.parentB; buildingHit(p, f * 0.6); }
  return { civ, mil };
}
export function enemiesTotal() { return LIFE.enemies.length + LIFE.milTotal; }
/* ---------------- people seen inside buildings (thermal sight, holes, broken windows) ---------------- */
let INT = null; const INTP = []; let intT = 0; const INTC = new Map();
// seeded random so a building always holds the same people in the same rooms
function srand(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function bkey(b) { return (Math.round(b.x * 7) * 73856093) ^ (Math.round(b.z * 7) * 19349663) ^ Math.round(b.h * 10); }
function roomOf(b, R, fl) { // rooms ~5 m on a grid inside the footprint; returns a point in a random room
  const nx = Math.max(1, Math.floor(b.w / 5)), nz = Math.max(1, Math.floor(b.d / 5)), ix = Math.floor(R() * nx), iz = Math.floor(R() * nz);
  const cw = b.w / nx, cd = b.d / nz; return { x: b.x - b.w / 2 + (ix + 0.5) * cw + (R() - 0.5) * cw * 0.55, z: b.z - b.d / 2 + (iz + 0.5) * cd + (R() - 0.5) * cd * 0.55, ix, iz, fl };
}
function personas(b) {
  let L = INTC.get(b); if (L) return L;
  const R = srand(bkey(b)), mil = b.mil > 0, k = Math.min(b.pop + b.mil, b.floors * 4, mil ? 30 : 16), fh = (b.h - 0.6) / b.floors; L = [];
  let commuters = 0;
  for (let j = 0; j < k; j++) {
    const fl = Math.floor(R() * b.floors), rm = roomOf(b, R, fl), r = R();
    const P = { b, j, fl, x: rm.x, z: rm.z, y: b.y + 0.6 + fl * fh, tx: rm.x, tz: rm.z, yaw: R() * 6.283, sc: 0.9 + R() * 0.18, ph: R() * 6.283, sp: 0.8 + R() * 0.45, t: 0, mil, cols: null, out: 0 };
    if (mil) { // garrison: lookouts at the windows, men resting, a sentry or two walking the floor
      if (r < 0.3) { P.role = 'win'; const side = Math.floor(R() * 4), u = (R() - 0.5) * 0.8; if (side < 2) { P.x = b.x + (side ? 1 : -1) * (b.w / 2 - 0.7); P.z = b.z + u * b.d; P.yaw = side ? Math.PI / 2 : -Math.PI / 2; } else { P.z = b.z + (side === 3 ? 1 : -1) * (b.d / 2 - 0.7); P.x = b.x + u * b.w; P.yaw = side === 3 ? 0 : Math.PI; } P.pose = R() < 0.6 ? 1 : 6; }
      else if (r < 0.42) { P.role = 'walk'; P.pose = 0; P.t = 5 + R() * 20; }
      else P.pose = [0, 0, 5, 5, 5, 3, 'lie', 'lie'][Math.floor(R() * 8)];
    } else {
      if (r < 0.1) { P.role = 'walk'; P.pose = 0; P.t = 15 + R() * 45; }
      else if (fl === 0 && r < 0.16 && commuters < 2) { P.role = 'door'; commuters++; P.pose = 0; P.t = 20 + R() * 120; }
      else P.pose = [0, 3, 4, 5, 5, 5, 5, 'lie', 'lie', 0][Math.floor(R() * 10)];
    }
    L.push(P);
  }
  INTC.set(b, L); return L;
}
function refreshInterior() {
  if (!INT) return; INTP.length = 0; let n = 0;
  if (!LIFE.interiorOn) { INT.n = 0; INT.mesh.count = 0; return; }
  const L = WORLD.LISTS(), cam = camera.position; camera.getWorldDirection(_p); const fx = _p.x, fy = _p.y, fz = _p.z, cosF = Math.cos(camera.fov * Math.PI / 180 * 0.75);
  const vis = [];
  for (const b of L.BLD) {
    if (!(b.pop > 0 || b.mil > 0) || b.st === 'gone' || b.st === 'sinking') continue;
    const dx = b.x - cam.x, dy = b.y + b.h * 0.5 - cam.y, dz = b.z - cam.z, d = Math.hypot(dx, dy, dz); if (d > 2200) continue;
    const c = (dx * fx + dy * fy + dz * fz) / d; if (c < cosF) continue; vis.push([b, 1 - c + d / 40000]);
  }
  vis.sort((a, b) => a[1] - b[1]);
  for (const [b] of vis) {
    const ps = personas(b), alive = b.pop + b.mil;
    for (let j = 0; j < ps.length && n < INT.cap; j++) {
      if (j >= alive) break; const P = ps[j]; P.pool = INT; P.i = n;
      if (!P.cols) { dress(INT, n, P.mil ? { enemy: true } : {}); const A = INT.attr; P.cols = [A.aC0.array.slice(n * 3, n * 3 + 3), A.aC1.array.slice(n * 3, n * 3 + 3), A.aC2.array.slice(n * 3, n * 3 + 3), A.aC3.array.slice(n * 3, n * 3 + 3)]; }
      else INT.colors(n, P.cols[0], P.cols[1], P.cols[2], P.cols[3]);
      INTP.push(P); n++;
    }
    if (n >= INT.cap) break;
  }
  INT.n = n; INT.mesh.count = n; INT.flushColors();
}
function stepInterior(dt) {
  if (!INT || !INT.n) return;
  for (const P of INTP) {
    const b = P.b; if (b.st === 'gone' || b.st === 'sinking' || (!b.pop && !b.mil)) { INT.mesh.setMatrixAt(P.i, ZM); continue; }
    let mv = false;
    if (P.role === 'walk' || P.role === 'door') {
      const dx = P.tx - P.x, dz = P.tz - P.z, d = Math.hypot(dx, dz);
      if (P.out > 0) { P.out -= dt; if (P.out <= 0) { P.t = 0; } INT.mesh.setMatrixAt(P.i, ZM); continue; } // gone out for a while
      if (d < 0.25) {
        P.t -= dt;
        if (P.t <= 0) {
          if (P.role === 'door' && P.atDoor) { P.atDoor = false; P.out = rr(40, 160); const rm = roomOf(b, rnd, 0); P.tx = rm.x; P.tz = rm.z; continue; }
          if (P.role === 'door' && rnd() < 0.5) { // head out through the door on the side facing the nearest street
            const s = Math.floor(rnd() * 4); P.atDoor = true; P.t = 0.2;
            if (s < 2) { P.tx = b.x + (s ? 1 : -1) * (b.w / 2 - 0.2); P.tz = b.z + rr(-0.2, 0.2) * b.d; } else { P.tz = b.z + (s === 3 ? 1 : -1) * (b.d / 2 - 0.2); P.tx = b.x + rr(-0.2, 0.2) * b.w; }
          } else { const rm = roomOf(b, rnd, P.fl); P.tx = rm.x; P.tz = rm.z; P.t = P.role === 'door' ? rr(30, 120) : P.mil ? rr(8, 30) : rr(25, 90); }
        }
      } else { const st = Math.min(d, P.sp * dt); P.x += dx / d * st; P.z += dz / d * st; P.yaw = Math.atan2(dx, dz); mv = true; }
    }
    if (b.cells && !WORLD.standingAt(b, P.x, P.y + 1, P.z)) { INT.mesh.setMatrixAt(P.i, ZM); continue; }
    const pose = mv ? 0 : P.pose; INT.attr.aTag.array[P.i] = P.mil && b.tagged ? 1 : 0;
    if (pose === 'lie') { _q.setFromAxisAngle(UP, P.yaw); _q2.setFromAxisAngle(XA, -Math.PI / 2); _q.multiply(_q2); _m.compose(_p.set(P.x, P.y + 0.5, P.z), _q, _s.set(P.sc, P.sc, P.sc)); INT.mesh.setMatrixAt(P.i, _m); INT.anim(P.i, P.ph, 0, 0, 0); continue; }
    const y = P.y + (pose === 5 ? -0.47 * P.sc : pose === 6 ? -0.4 * P.sc : 0);
    _q.setFromAxisAngle(UP, P.yaw); _m.compose(_p.set(P.x, y, P.z), _q, _s.set(P.sc, P.sc, P.sc)); INT.mesh.setMatrixAt(P.i, _m);
    INT.anim(P.i, P.ph, mv ? 4.4 : 0, mv ? 0.35 : 0, pose);
  }
  INT.flush();
}
/* ---------------- crews for emergency services ---------------- */
const OUTFIT = { fire: ['#1c1c1a', '#2a2a26', '#d8b020'], medic: ['#f2f2ee', '#f2f2ee', '#c83a32'], police: ['#20304a', '#1a2232', '#20304a'], worker: ['#e87a20', '#2f4a7a', '#e8d020'] };
export function spawnCrew(kind, x, z) {
  const P = spawnPerson({ mode: 'crew', male: true, adult: true, x, z, outfit: OUTFIT[kind] }); if (!P) return null;
  P.ctrl = true; P.moving = false; return P;
}
export function moveCrew(P, x, z, yaw, moving, pose = 0, y = null) { P.x = x; P.z = z; if (yaw !== null) P.yaw = yaw; P.moving = moving; P.spd = moving ? 1.4 : 0; P.cpose = pose; P.y = y; P.hidden = false; }
// allied riflemen: sand camouflage, green helmets, controlled from game.js
export function spawnAlly(x, z, yaw = 0, outfit = null) { const P = spawnPerson({ mode: 'crew', male: true, adult: true, x, z, yaw, friend: true, outfit: outfit ? outfit.map((c) => (Array.isArray(c) ? pick(c) : c)) : [pick(['#b9a27c', '#c2aa82', '#ab9670']), pick(['#a48e6a', '#9c8862']), pick(['#5a6046', '#646a4c'])] }); if (!P) return null; P.ctrl = true; P.moving = false; P.friend = true; return P; }
export function kill(P) { if (P && P.st !== 4) killPerson(P); }
export function hidePerson(P, h = true) { P.hidden = h; placePerson(P, 0); }
export function liftBody(P, x, y, z, yaw) { P.x = x; P.y = y; P.z = z; P.yaw = yaw; P.hidden = false; placePerson(P, 0); }
export function graph() { return { NODES, EDGES }; }
export function blockEdge(E, s0, s1) { if (!E) return; E.block = { s0: Math.max(0, s0), s1: Math.min(E.len, s1) }; }
export function unblockEdge(E) { if (E) E.block = null; }
export function nearestEdge(x, z, maxD = 40) {
  let best = null, bd = maxD;
  for (const E of EDGES) { const t = clamp((x - E.ax) * E.dx + (z - E.az) * E.dz, 0, E.len), ex = E.ax + E.dx * t - x, ez = E.az + E.dz * t - z, d = Math.hypot(ex, ez) - E.w / 2; if (d < bd) { bd = d; best = [E, t]; } }
  return best;
}
export function alarm(x, z, r) { for (const P of LIFE.enemies) if (P.st !== 4) { const d = Math.hypot(P.x - x, P.z - z); if (d < r) { P.cover = rr(6, 15); P.aim = false; P.alert = true; } else if (d < Math.max(120, r * 6)) wake(P, rr(4, 12)); } }
// the shooter gives himself away: muzzle report and launch signature travel far; nearby soldiers raise the alarm
function wake(P, t) { if (P.alert || P.st === 4) return; P.alert = true; P.fireT = t; }
export function heard(kind) {
  const c = camera.position, R = kind === 'missile' ? 3200 : kind === 'gun' ? 1800 : 2600, p0 = kind === 'missile' ? 0.35 : kind === 'gun' ? 0.06 : 0.2;
  for (const P of LIFE.enemies) { if (P.alert || P.st === 4) continue; const d = Math.hypot(P.x - c.x, P.z - c.z); if (d < R && rnd() < p0 * (1 - d / R) * 1.6) wake(P, rr(5, 14)); }
}
export function enemyDown(x, z) { for (const P of LIFE.enemies) if (!P.alert && P.st !== 4 && Math.hypot(P.x - x, P.z - z) < 350) wake(P, rr(3, 9)); }
