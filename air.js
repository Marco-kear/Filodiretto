// air.js — the air itself: pollen, dandelion fluff, falling leaves, dust motes and drifting haze, carried by the wind.
import { THREE, V3, camera, Q, rr, rnd, clamp, W, SHOCK, renderer } from './engine.js';
import { WEATHER } from './weather.js';

const KIND = { pollen: 0, fluff: 1, leaf: 2, dust: 3, ash: 4 };
const SIZE = [0.012, 0.04, 0.075, 0.01, 0.02];
let fr = 0, pts = null, N = 0, P = null, V = null, T = null, mix = null, on = true;
const _f = new V3(), _c = new V3();

const VS = `attribute float aType; attribute float aSeed; uniform float uScale, uTime, uDay; uniform vec3 uSunDir;
varying float vType, vA, vSeed, vLit;
void main(){
  vType = aType; vSeed = aSeed;
  vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
  float sz = aType < 0.5 ? ${SIZE[0]} : aType < 1.5 ? ${SIZE[1]} : aType < 2.5 ? ${SIZE[2]} : aType < 3.5 ? ${SIZE[3]} : ${SIZE[4]};
  sz *= 0.7 + fract(aSeed * 7.13) * 0.6;
  float px = sz * uScale / max(0.2, -mv.z);
  vA = clamp(px / 1.6, 0.0, 1.0); gl_PointSize = clamp(px, 1.6, 64.0);
  vec3 vdir = normalize(position - cameraPosition); vLit = pow(max(dot(vdir, uSunDir), 0.0), 6.0) * 3.0 * uDay;
  vA *= smoothstep(0.25, 1.5, -mv.z) * smoothstep(60.0, 30.0, -mv.z);
}`;
const FS = `uniform float uTime, uDay; varying float vType, vA, vSeed, vLit;
void main(){
  vec2 p = gl_PointCoord - 0.5; float a;
  vec3 col;
  if (vType > 1.5 && vType < 2.5) { // leaf: a tumbling ellipse
    float r = uTime * (1.5 + vSeed * 2.0) + vSeed * 30.0; mat2 m = mat2(cos(r), -sin(r), sin(r), cos(r)); vec2 q = m * p; q.x *= 2.2 + sin(uTime * 3.0 + vSeed * 9.0) * 0.8;
    a = smoothstep(0.25, 0.18, length(q)); col = mix(vec3(0.33, 0.42, 0.12), vec3(0.62, 0.42, 0.12), fract(vSeed * 3.7)) * (0.35 + 0.65 * uDay);
  } else if (vType < 1.5) { // pollen and fluff: soft bright specks that sparkle against the sun
    a = smoothstep(0.5, 0.0, length(p)); a *= a; col = (vType > 0.5 ? vec3(0.95, 0.95, 0.9) : vec3(1.0, 0.94, 0.7)) * (0.5 + 0.6 * uDay);
  } else if (vType < 3.5) { a = smoothstep(0.5, 0.1, length(p)) * 0.55; col = vec3(0.78, 0.68, 0.52) * (0.4 + 0.6 * uDay); }
  else { a = smoothstep(0.5, 0.15, length(p)) * 0.8; col = mix(vec3(0.15), vec3(0.75, 0.72, 0.7), fract(vSeed * 5.3)) * (0.4 + 0.6 * uDay); }
  col *= 1.0 + vLit;
  gl_FragColor = vec4(col, a * vA);
  if (gl_FragColor.a < 0.01) discard;
}`;

// what floats in the air on this map: fractions of pollen, fluff, leaves, dust, ash
function recipe(theme, weather, night) {
  if (weather === 'pioggia' || weather === 'temporale' || weather === 'neve' || weather === 'sabbia') return null;
  let r = theme === 'africa' || theme === 'arab' || theme === 'desert' ? [0.15, 0.05, 0.02, 0.78, 0] : theme === 'siberia' ? [0.05, 0.05, 0.1, 0.6, 0.2] : [0.45, 0.2, 0.2, 0.15, 0];
  if (W.map && W.map.id === 'fronte') r = [0.1, 0.05, 0.1, 0.35, 0.4];
  return { r, dens: night ? 0.35 : weather === 'nebbia' ? 0.5 : 1 };
}
export function initAir(group, theme, weather, night) {
  if (pts) { pts.parent && pts.parent.remove(pts); pts.geometry.dispose(); pts = null; }
  const rc = recipe(theme, weather, night); if (!rc) return;
  N = Math.round((Q.level === 'alta' ? 1400 : Q.level === 'media' ? 800 : 300) * rc.dens);
  const g = new THREE.BufferGeometry(); P = new Float32Array(N * 3); V = new Float32Array(N * 3); T = new Float32Array(N); const S = new Float32Array(N);
  const cum = []; let s = 0; for (const x of rc.r) cum.push((s += x));
  for (let i = 0; i < N; i++) { const u = rnd(); let k = 0; while (k < 4 && u > cum[k]) k++; T[i] = k; S[i] = rnd(); }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aType', new THREE.BufferAttribute(T, 1)); g.setAttribute('aSeed', new THREE.BufferAttribute(S, 1));
  const m = new THREE.ShaderMaterial({ uniforms: { uScale: { value: 400 }, uTime: { value: 0 }, uDay: { value: night ? 0.15 : 1 }, uSunDir: { value: new V3(0, 1, 0) } }, vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false });
  pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = 5; group.add(pts); mix = rc;
  const c = camera.position; for (let i = 0; i < N; i++) { P[i * 3] = c.x + rr(-35, 35); P[i * 3 + 1] = c.y + rr(-12, 18); P[i * 3 + 2] = c.z + rr(-35, 35); }
}
export function updateAir(dt, sunDir, zoom, visible = true) {
  if (!pts) return; pts.visible = visible; if (!visible) return;
  const u = pts.material.uniforms, t = (u.uTime.value += dt); fr++; u.uSunDir.value.copy(sunDir);
  const h = renderer.getSize(_c).y * renderer.getPixelRatio(); u.uScale.value = h / (2 * Math.tan(camera.fov * Math.PI / 360));
  camera.getWorldDirection(_f); const c = camera.position, wv = WEATHER.wind, ws = (SHOCK.wind ? SHOCK.wind.value : 1) * 1.6;
  // particles live in a box that follows the view, wrapped around so the air never runs out
  const R = zoom ? 30 : 34, cx = c.x + _f.x * R * 0.7, cy = c.y + _f.y * R * 0.5, cz = c.z + _f.z * R * 0.7, H = 16;
  for (let i = 0; i < N; i++) {
    const k = T[i], j = i * 3, s = i * 0.6180339;
    const gust = 0.6 + 0.4 * Math.sin(t * 0.31 + s) * Math.sin(t * 0.13 + s * 2.1);
    const fall = k === 2 ? 0.55 : k === 4 ? 0.25 : k === 0 ? -0.02 : k === 1 ? 0.05 : 0.04, flut = k === 2 ? 1.1 : k === 1 ? 0.45 : 0.25;
    P[j] += (wv.x * ws * gust + Math.sin(t * 1.7 + s * 5.0) * flut) * dt; P[j + 1] += (-fall + Math.sin(t * 2.3 + s * 3.0) * flut * 0.6) * dt; P[j + 2] += (wv.z * ws * gust + Math.cos(t * 1.3 + s * 4.0) * flut) * dt;
    let dx = P[j] - cx, dy = P[j + 1] - cy, dz = P[j + 2] - cz;
    if (dx > R) P[j] -= 2 * R; else if (dx < -R) P[j] += 2 * R;
    if (dz > R) P[j + 2] -= 2 * R; else if (dz < -R) P[j + 2] += 2 * R;
    if (dy > H) P[j + 1] -= 2 * H; else if (dy < -H) P[j + 1] += 2 * H;
    if ((i + fr) % 8 === 0) { const gy = W.H(P[j], P[j + 2]); if (P[j + 1] < gy + 0.05) P[j + 1] = gy + rr(0.5, H); }
  }
  pts.geometry.attributes.position.needsUpdate = true;
}
window.__AIR = () => ({ N, on: !!pts, vis: !!(pts && pts.visible), parent: !!(pts && pts.parent), p0: P ? [P[0], P[1], P[2]] : null, scale: pts ? pts.material.uniforms.uScale.value : 0 });
