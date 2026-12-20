// game.js — gameplay: launcher, wire-guided missile, ballistic rocket, vehicles, explosions, HUD, audio
import { THREE, V3, W, scene, camera, renderer, canvas, isTouch, sky, sun, sunFar, focusFar, hemi, sunDir, focusShadow, flash as flashLight, updateLights, megaLight, buildEnv,
  buildTerrain, terrainMat, FOREST, ALT, ALTR, ROCK, FARS, WINLIT, facadeWindow, Grid, Wire, tex, stdMat, disposeTree, rr, ri, rnd, pick, clamp, lerp, sstep, seed, Q, setQuality, setRenderSize, renderFrame, POST, SHOCK, FOG_GLSL, fogUniforms, syncFog, fbm, HEAT, vehHeatMat, SAND } from './engine.js';
import { MAPS } from './maps.js';
import { MAPS2, customMap, REGIONS } from './mapgen.js';
import * as LIFE_M from './life.js';
import * as RIGS from './rigs.js';
import * as ENG from './engine.js'; window.__ENG = ENG;
import { LIFE } from './life.js';
import { WEATHER, weatherEnv, setWeather, update as weatherUpdate, KINDS as WKINDS } from './weather.js';
import * as MK from './marks.js';
import * as SVC from './services.js';
import { makeWater, WAVES, WAKES, addWave, waveAmp, etaAt, depthAt, coastDist, shoal } from './water.js';
import { buildNature } from './nature.js';
import { buildRoads } from './roads.js';
import { initAir, updateAir } from './air.js';
import { AIRT, initTraffic, updateTraffic, hitAir, damageAir, callRecon, makeAlly } from './traffic.js';
import * as CAR from './career.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildViewModels } from './vm.js';
const ALLMAPS = Object.assign({}, MAPS, MAPS2);
import * as WORLD from './world.js';
const { ADD, SMK } = WORLD;

const $ = (s) => document.querySelector(s);
const WIRES = [new Wire(), new Wire()];
let wireIdx = 0;
const _v = new V3(), _v2 = new V3(), _A = new V3();

/* ======================= state ======================= */
const S = {
  mode: 'load', M: null, info: null, camPos: new V3(), yaw: 0, pitch: 0, yaw0: 0, zoom: false, fov: 70, ammo: 0, score: 0, kills: 0, esc: 0, shots: 0, hits: 0,
  spawned: 0, spawnT: 0, reload: 0, missiles: [], vehicles: [], emitters: [], depot: null, time: 0, ts: 1, shake: 0, mega: null, paused: false,
  tube: 0, vm: null, rangeHit: null, rangeD: null, endT: -1, phase: null, phaseT: 0, ballistic: null, rig: null, results: [], beacons: [], menuT: 0,
  strikes: [], quakes: [], waves: [], expo: 0, arsenal: null, weapon: 'tow', free: false, focus: 900, focusT: 0, hp: 100, trigger: false, nades: [], depots: [], depotsDown: 0,
  weatherSel: (() => { try { return localStorage.getItem('filoguidato-meteo') || 'casuale'; } catch (e) { return 'casuale'; } })(), timeSel: (() => { try { return localStorage.getItem('filoguidato-ora') || 'casuale'; } catch (e) { return 'casuale'; } })(),
};
window.__G = { S, W, scene, camera, renderer, step: null, manual: false, veh: (type) => buildVehicle(type) }; window.__MK = MK; window.__POST = POST; Object.defineProperty(window, '__AIRT', { get: () => AIRT.list });

/* ======================= paths & vehicles ======================= */
class Path {
  constructor(pts) {
    this.p = pts; this.c = [0];
    for (let i = 1; i < pts.length; i++) this.c.push(this.c[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    this.len = this.c[this.c.length - 1];
  }
  at(s) {
    s = clamp(s, 0, this.len); let lo = 0, hi = this.p.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.c[m] <= s) lo = m; else hi = m; }
    const a = this.p[lo], b = this.p[hi], L = this.c[hi] - this.c[lo] || 1, t = (s - this.c[lo]) / L;
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, (b[0] - a[0]) / L, (b[1] - a[1]) / L];
  }
}
const VEH = {
  pickup: { len: 5.3, wid: 2.0, hgt: 2.1, pts: 100, speed: 13, name: 'Pick-up armato' },
  jeep: { len: 4.9, wid: 2.2, hgt: 2.0, pts: 120, speed: 12, name: 'Fuoristrada' },
  truck: { len: 7.8, wid: 2.5, hgt: 3.2, pts: 150, speed: 10, name: 'Camion' },
  apc: { len: 7.8, wid: 2.9, hgt: 2.7, pts: 220, speed: 9, name: 'Blindato' },
  tank: { len: 7.2, wid: 3.5, hgt: 2.6, pts: 320, speed: 6, name: 'Carro armato' },
  boat: { len: 16, wid: 3.6, hgt: 4.5, pts: 300, speed: 15, name: 'Motovedetta', naval: true, hp: 1.5, draft: 0.7, cap: 1.6 },
  corvette: { len: 62, wid: 9, hgt: 14, pts: 900, speed: 8, name: 'Corvetta', naval: true, hp: 4.5, draft: 2.2, cap: 6 },
};
const VCOL = { pickup: [0xd9d4c7, 0xbba57d, 0xe7e4dc, 0x9aa0a4], jeep: [0xa8936e, 0x6a6c48, 0xb8a37f], truck: [0x5f6541, 0x6b6a4a, 0x8b7d5c], apc: [0xa99a70, 0x7b7a55], tank: [0x9a8c68, 0x6f6f4c], boat: [0x7a8288, 0x6c747a], corvette: [0x6c747c, 0x767e84] };
const MAT = { dark: stdMat(0x1d1d1b, 0.85), glass: stdMat(0x161b20, 0.12, 0.5), tire: stdMat(0x1a1a1a, 0.95), canvas: stdMat(0x5a5d3c, 1), burnt: stdMat(0x1b1917, 1), light: stdMat(0xfff2d0, 0.4, 0, { emissive: 0xffe0a0, emissiveIntensity: 0.6 }) };

// military paintwork. One shader for every vehicle: disruptive camouflage that follows the hull (not each box), dust that gathers low down and on flat tops,
// streaks of dirt and rust down the sides, paint chipped to bare steel along panel edges. Costs three small texture reads on the few pixels a vehicle covers.
const VDUST = { value: new THREE.Color(0.62, 0.54, 0.4) };
function vehSkin(m, mode) { // 0 dust only, 1 camouflage, 2 civilian paint, 3 naval grey, 4 track steel
  m.userData.vsk = mode; m.defines = Object.assign({}, m.defines, { VSK: mode });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.tDet = { value: tex('detail') }; sh.uniforms.uDust = VDUST;
    sh.vertexShader = 'attribute vec3 aLoc; varying vec3 vLoc; varying vec2 vUv2;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vLoc = aLoc; vUv2 = uv;');
    sh.fragmentShader = 'uniform sampler2D tDet; uniform vec3 uDust; varying vec3 vLoc; varying vec2 vUv2; float vWear = 0.0, vDusty = 0.0;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      { vec3 p = vLoc; vec2 ua = vec2(p.x - p.z, p.x + p.z - 2.0 * p.y) * vec2(0.7071, 0.4082); // a projection askew to every panel, so the pattern never smears along one
        vec3 wn = inverseTransformDirection(normalize(vNormal), viewMatrix);
        float n1 = texture2D(tDet, ua / 9.0).r, n2 = texture2D(tDet, ua / 0.9 + 0.31).r, n3 = texture2D(tDet, vec2(ua.x * 0.8, p.y * 0.07 + 0.5)).r;
        vec3 base = diffuseColor.rgb; float side = 1.0 - abs(wn.y);
        #if VSK == 1
        { float sandy = step(base.g + 0.02, base.r), b2 = smoothstep(0.47, 0.57, n1), b3 = smoothstep(0.58, 0.66, texture2D(tDet, ua / 6.3 + 0.57).r);
          vec3 c2 = sandy > 0.5 ? base * vec3(0.55, 0.58, 0.42) : base * 0.46 + vec3(0.035, 0.02, 0.0), c3 = sandy > 0.5 ? vec3(0.21, 0.15, 0.1) : vec3(0.5, 0.43, 0.3);
          diffuseColor.rgb = mix(mix(base, c2, b2), c3, b3 * (1.0 - b2) * 0.9); }
        #endif
        float low = 1.0 - smoothstep(0.25, 1.5, p.y), top = smoothstep(0.55, 0.95, wn.y);
        #if VSK == 3
        float st = smoothstep(0.5, 0.78, n3) * side; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.34, 0.2, 0.11), st * 0.5); // rust weeping down the plating
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.1, 0.12, 0.09), (1.0 - smoothstep(0.1, 0.7, p.y + (n2 - 0.5) * 0.4)) * 0.8); // weed and oil along the waterline
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.75, 0.76, 0.74), top * smoothstep(0.55, 0.8, n1) * 0.3); float dAmt = 0.0; // salt
        #else
        float st = smoothstep(0.55, 0.8, n3) * side;
        #if VSK == 2
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.33, 0.19, 0.1), st * 0.45 + smoothstep(0.62, 0.72, n1) * low * 0.5);
        #else
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.66, 0.56, 0.46), st * 0.6);
        #endif
        float dAmt = clamp((low * 0.8 + top * 0.4 + 0.1) * smoothstep(0.3, 0.7, n2 * 0.5 + n1 * 0.3 + low * 0.35 + top * 0.15), 0.0, 0.92);
        #if VSK == 0
        dAmt *= 0.5;
        #endif
        #endif
        #if VSK > 0
        { vec2 e = min(vUv2, 1.0 - vUv2); // the paint goes first where boots, branches and other steel rub: along the edges of each panel
          vWear = clamp((1.0 - smoothstep(0.0, 0.012 + 0.035 * n2, min(e.x, e.y))) * step(0.42, n1 + n2 * 0.3) + step(0.84, n2) * step(0.5, n1), 0.0, 1.0);
          #if VSK == 4
          vWear = clamp(smoothstep(0.35, 0.65, n2) * 0.8 + vWear, 0.0, 1.0); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.41, 0.4), vWear * 0.6);
          #else
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.19, 0.18), vWear * 0.85);
          #endif
        }
        #endif
        diffuseColor.rgb = mix(diffuseColor.rgb, uDust * (0.8 + 0.4 * n2), dAmt); vDusty = dAmt;
        diffuseColor.rgb *= 0.86 + 0.28 * n2; }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(mix(roughnessFactor, 0.42, vWear), 0.97, vDusty);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor = mix(metalnessFactor, 0.8, vWear * (1.0 - vDusty));');
  };
  m.customProgramCacheKey = () => 'vsk' + mode;
  return m;
}
// every vertex learns where it sits on the whole vehicle, so paint and dirt run across panels instead of restarting on each one
function tagLoc(root) {
  root.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), mm = new THREE.Matrix4(), v = new V3();
  root.traverse((o) => { if (!o.isMesh || o.geometry.getAttribute('aLoc')) return; mm.multiplyMatrices(inv, o.matrixWorld); const P = o.geometry.getAttribute('position'), A = new Float32Array(P.count * 3);
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(mm); A[i * 3] = v.x; A[i * 3 + 1] = v.y; A[i * 3 + 2] = v.z; } o.geometry.setAttribute('aLoc', new THREE.BufferAttribute(A, 3)); });
}
const MATV = Object.assign({}, MAT, { dark: vehSkin(stdMat(0x1d1d1b, 0.85), 0), tire: vehSkin(stdMat(0x1a1a1a, 0.95), 0), canvas: vehSkin(stdMat(0x5a5d3c, 1), 0), track: vehSkin(stdMat(0x2b2927, 0.6, 0.5), 4) });
const isTire = (m) => m === MAT.tire || m === MATV.tire || m === MAT.glass || m === MATV.track;
function buildVehicle(type) {
  const MAT = MATV, g = new THREE.Group(), paint = vehSkin(stdMat(pick(VCOL[type]), 0.72, 0.12), type === 'pickup' ? 2 : type === 'boat' || type === 'corvette' ? 3 : 1);
  const B = (w, h, l, x, y, z, m = paint, rx = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), m); b.position.set(x, y, z); b.rotation.x = rx; b.castShadow = true; g.add(b); return b; };
  const wheel = (x, z, r, w = 0.34) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 12), MAT.tire); c.rotation.z = Math.PI / 2; c.position.set(x, r, z); c.castShadow = true; g.add(c); };
  let turret = null;
  if (type === 'pickup') {
    B(1.9, 0.55, 5.1, 0, 0.85, 0); B(1.85, 0.85, 1.8, 0, 1.5, 0.5); B(1.7, 0.62, 0.05, 0, 1.58, 1.43, MAT.glass, -0.38);
    B(1.82, 0.4, 1.4, 0, 1.25, 2.0); B(1.9, 0.5, 2.3, 0, 1.36, -1.35); B(1.62, 0.08, 2.1, 0, 1.63, -1.35, MAT.dark);
    const t = new THREE.Group(); t.position.set(0, 1.62, -1.25);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.9, 6), MAT.dark); post.position.y = 0.45; t.add(post);
    const gun = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.18, 1.5), MAT.dark); gun.position.set(0, 0.95, 0.45); t.add(gun); g.add(t); turret = t;
    for (const x of [-0.92, 0.92]) for (const z of [1.6, -1.6]) wheel(x, z, 0.42, 0.3);
  } else if (type === 'jeep') {
    B(2.15, 0.9, 4.8, 0, 1.05, 0); B(1.95, 0.75, 2.5, 0, 1.85, -0.35); B(1.85, 0.55, 0.05, 0, 1.88, 0.92, MAT.glass, -0.15);
    B(1.9, 0.12, 1.3, 0, 1.56, 1.75);
    const t = new THREE.Group(); t.position.set(0, 2.25, -0.4); const r = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.35, 10), paint); t.add(r);
    const gun = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 1.2), MAT.dark); gun.position.set(0, 0.3, 0.55); t.add(gun); g.add(t); turret = t;
    for (const x of [-1, 1]) for (const z of [1.55, -1.55]) wheel(x, z, 0.47, 0.36);
  } else if (type === 'truck') {
    B(2.3, 1.35, 2.0, 0, 1.85, 2.55); B(2.1, 0.6, 0.05, 0, 2.15, 3.56, MAT.glass); B(1.7, 0.85, 1.1, 0, 1.45, 3.95);
    B(2.4, 0.35, 7.2, 0, 1.0, -0.2, MAT.dark); B(2.45, 0.7, 4.6, 0, 1.55, -1.25); B(2.45, 1.5, 4.5, 0, 2.6, -1.25, MAT.canvas);
    for (const x of [-1.05, 1.05]) for (const z of [3.0, -1.0, -2.45]) wheel(x, z, 0.55, 0.4);
  } else if (type === 'apc') {
    B(2.9, 1.3, 7.2, 0, 1.55, 0); B(2.6, 0.9, 1.4, 0, 1.45, 3.9, paint, 0.6); B(2.7, 0.5, 6.4, 0, 2.4, -0.3);
    const t = new THREE.Group(); t.position.set(0, 2.85, 0.6); const r = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.9, 0.6, 12), paint); r.castShadow = true; t.add(r);
    const gun = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.2, 6), MAT.dark); gun.rotation.x = Math.PI / 2; gun.position.set(0, 0.1, 1.5); t.add(gun); g.add(t); turret = t;
    for (const x of [-1.38, 1.38]) for (const z of [2.6, 1.0, -1.0, -2.6]) wheel(x, z, 0.62, 0.42);
  } else if (type === 'tank') {
    B(3.0, 0.95, 7.0, 0, 1.05, 0); B(2.36, 0.56, 6.7, 0, 0.56, 0, MAT.dark); B(3.4, 0.12, 6.6, 0, 1.35, 0); /* the tub between the tracks; the tracks themselves are built link by link below */
    const t = new THREE.Group(); t.position.set(0, 1.85, -0.3);
    const tb = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.75, 3.0), paint); tb.castShadow = true; t.add(tb);
    const tf = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.6, 0.8), paint); tf.position.set(0, -0.05, 1.7); tf.rotation.x = 0.3; t.add(tf);
    const brl = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 4.6, 8), MAT.dark); brl.rotation.x = Math.PI / 2; brl.position.set(0, 0.05, 3.9); t.add(brl);
    g.add(t); turret = t;
  } else if (type === 'boat') { // fast patrol boat: hull, bow, cabin, mast and a gun on the foredeck
    B(3.4, 2.0, 13, 0, 0.6, -1); const bow = new THREE.Mesh(new THREE.ConeGeometry(1.7, 4.5, 4), paint); bow.rotation.set(Math.PI / 2, Math.PI / 4, 0); bow.scale.set(1, 1, 0.6); bow.position.set(0, 0.7, 7.6); g.add(bow);
    B(3.3, 0.12, 12.8, 0, 1.62, -1, MAT.dark); B(2.6, 1.8, 4.2, 0, 2.5, -1.2); B(2.4, 0.6, 0.05, 0, 3.0, 0.92, MAT.glass); B(0.12, 3.4, 0.12, 0, 4.6, -2.4, MAT.dark); B(1.4, 0.12, 0.12, 0, 5.6, -2.4, MAT.dark);
    const t = new THREE.Group(); t.position.set(0, 1.9, 3.6); const r = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.65, 0.6, 10), paint); t.add(r); const gun = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 2.2, 6), MAT.dark); gun.rotation.x = Math.PI / 2; gun.position.set(0, 0.2, 1.2); t.add(gun); g.add(t); turret = t;
  } else if (type === 'corvette') { // corvette: hull, bow, superstructure, bridge, mast with radar, funnel, gun, missile canisters
    B(9, 5.5, 52, 0, 0.6, -3); const bow = new THREE.Mesh(new THREE.ConeGeometry(4.5, 12, 4), paint); bow.rotation.set(Math.PI / 2, Math.PI / 4, 0); bow.scale.set(1, 1, 0.62); bow.position.set(0, 0.8, 29); g.add(bow);
    B(8.8, 0.2, 51, 0, 3.4, -3, MAT.dark); B(7, 4.5, 18, 0, 5.6, -6); B(6, 3, 6, 0, 9.3, 1); B(5.6, 0.8, 0.05, 0, 9.8, 4.02, MAT.glass); B(2.6, 3.5, 3.4, 0, 9.4, -12, MAT.dark);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.4, 8, 6), MAT.dark); mast.position.set(0, 14.5, -2); g.add(mast); B(3.6, 0.9, 0.4, 0, 18, -2, MAT.dark);
    for (const x of [-2.4, 2.4]) for (const z of [-17, -20]) B(1.2, 1.2, 3.4, x, 4.2, z, MAT.dark, 0.35);
    const t = new THREE.Group(); t.position.set(0, 4, 13); const r = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.7, 1.4, 12), paint); t.add(r); const gun = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 5, 8), MAT.dark); gun.rotation.x = Math.PI / 2; gun.position.set(0, 0.3, 2.8); t.add(gun); g.add(t); turret = t;
  }
  // fine detail, merged into one mesh per material so a vehicle costs only a few more draw calls: running gear, hatches, stowage, lights, aerials
  { const bag = new Map(), _dm = new THREE.Matrix4(), _dq = new THREE.Quaternion(), _de = new THREE.Euler(), _ds = new V3(1, 1, 1), _dp = new V3();
    const put = (par, mat, geo, x, y, z, rx = 0, ry = 0, rz = 0) => { _dm.compose(_dp.set(x, y, z), _dq.setFromEuler(_de.set(rx, ry, rz)), _ds); geo.applyMatrix4(_dm); let m = bag.get(par); if (!m) bag.set(par, (m = new Map())); let l = m.get(mat); if (!l) m.set(mat, (l = [])); l.push(geo.index ? geo.toNonIndexed() : geo); };
    const db = (par, mat, w, h, l, x, y, z, rx, ry, rz) => put(par, mat, new THREE.BoxGeometry(w, h, l), x, y, z, rx, ry, rz);
    const dc = (par, mat, r0, r1, l, x, y, z, rx, ry, rz, seg = 10) => put(par, mat, new THREE.CylinderGeometry(r0, r1, l, seg), x, y, z, rx, ry, rz);
    const H = Math.PI / 2, tu = turret, hub = (x, z, r) => dc(g, paint, r * 0.5, r * 0.5, 0.06, x + Math.sign(x) * 0.2, r, z, 0, 0, H, 8), aerial = (par, x, y, z, h = 2.2) => dc(par, MAT.dark, 0.012, 0.02, h, x, y + h / 2, z, 0, 0, 0.06, 4);
    if (type === 'tank') {
      for (const sx of [-1.45, 1.45]) { for (let i = 0; i < 6; i++) dc(g, MAT.tire, 0.4, 0.4, 0.5, sx, 0.42, -2.6 + i * 1.04, 0, 0, H, 12), dc(g, paint, 0.2, 0.2, 0.52, sx, 0.42, -2.6 + i * 1.04, 0, 0, H, 8);
        dc(g, MAT.dark, 0.36, 0.36, 0.56, sx, 0.72, 3.35, 0, 0, H, 10); dc(g, MAT.dark, 0.36, 0.36, 0.56, sx, 0.72, -3.35, 0, 0, H, 10);
        { // the track: a closed loop of steel links round the sprocket, along the top with a little sag, round the idler and under the road wheels
          const pts = [], Rk = 0.41, yc = 0.72, zs = 3.35; for (let z = -2.75; z <= 2.751; z += 0.25) pts.push([0.035, z]);
          for (let a = -55; a <= 90; a += 12) { const r = a * Math.PI / 180; pts.push([yc + Rk * Math.sin(r), zs + Rk * Math.cos(r)]); }
          for (let k = 1; k < 20; k++) { const t = k / 20; pts.push([yc + Rk - 0.05 * Math.sin(Math.PI * t), zs - 2 * zs * t]); }
          for (let a = 90; a >= -55; a -= 12) { const r = a * Math.PI / 180; pts.push([yc + Rk * Math.sin(r), -zs - Rk * Math.cos(r)]); }
          pts.push(pts[0]); let carry = 0;
          for (let i = 0; i < pts.length - 1; i++) { const [y0, z0] = pts[i], [y1, z1] = pts[i + 1], L = Math.hypot(y1 - y0, z1 - z0); let d = carry;
            for (; d < L; d += 0.178) { const t = d / L; db(g, MAT.track, 0.62, 0.055, 0.15, sx, y0 + (y1 - y0) * t, z0 + (z1 - z0) * t, Math.atan2(-(y1 - y0), z1 - z0)); } carry = d - L; } }
        db(g, paint, 0.08, 0.5, 6.3, sx + Math.sign(sx) * 0.34, 0.98, -0.1); for (let i = 0; i < 5; i++) db(g, MAT.dark, 0.09, 0.5, 0.03, sx + Math.sign(sx) * 0.34, 0.98, -2.6 + i * 1.26); // side skirts in panels
        db(g, paint, 0.7, 0.04, 1.2, sx, 1.44, 2.9, 0.22); db(g, paint, 0.7, 0.04, 1.0, sx, 1.42, -3.0, -0.15); }                  // mudguards
      db(g, paint, 3.0, 0.5, 1.5, 0, 1.2, 3.25, 0.62); db(g, paint, 3.0, 0.45, 0.9, 0, 0.85, 3.6, -0.7);                            // glacis and lower front plate
      db(g, MAT.dark, 2.2, 0.06, 1.6, 0, 1.44, -2.5); for (let i = 0; i < 6; i++) db(g, MAT.dark, 2.1, 0.05, 0.05, 0, 1.49, -3.1 + i * 0.24); // engine deck grilles
      for (const sx of [-0.8, 0.8]) dc(g, paint, 0.3, 0.3, 0.95, sx, 1.55, -3.75, 0, 0, H, 10); dc(g, MAT.dark, 0.07, 0.07, 0.5, 1.2, 1.5, -3.3, H, 0, 0, 6); // fuel drums, exhaust
      for (const sx of [-1.05, 1.05]) db(g, MAT.light, 0.18, 0.14, 0.08, sx, 1.4, 3.55); db(g, MAT.dark, 0.5, 0.1, 0.06, 0, 1.35, 3.72); db(g, MAT.glass, 0.34, 0.08, 0.04, 0.55, 1.47, 2.4, -0.5);
      for (const sx of [-0.9, 0, 0.9]) db(g, MAT.dark, 0.5, 0.12, 0.3, sx, 1.47, -1.9);                                             // tools and tow cable
      dc(tu, paint, 0.42, 0.46, 0.22, 0.55, 0.48, -0.2, 0, 0, 0, 12); db(tu, MAT.dark, 0.5, 0.04, 0.5, 0.55, 0.61, -0.2); db(tu, MAT.glass, 0.3, 0.1, 0.05, 0.55, 0.5, 0.26); // commander's cupola
      dc(tu, paint, 0.32, 0.32, 0.06, -0.6, 0.41, 0.2, 0, 0, 0, 10); db(tu, MAT.dark, 0.07, 0.09, 1.1, 0.55, 0.78, 0.35); db(tu, MAT.dark, 0.05, 0.25, 0.05, 0.55, 0.68, 0.0); db(tu, MAT.dark, 0.2, 0.16, 0.26, 0.72, 0.74, 0.1); // loader's hatch, roof machine gun
      db(tu, paint, 2.3, 0.5, 0.9, 0, -0.02, -1.9); for (let i = 0; i < 4; i++) db(tu, MAT.canvas, 0.5, 0.3, 0.5, -0.85 + i * 0.57, 0.36, -1.95, 0, i * 0.3); // bustle rack with rolled tarps and packs
      for (const sx of [-1.25, 1.25]) for (let i = 0; i < 4; i++) dc(tu, MAT.dark, 0.06, 0.06, 0.3, sx, 0.1 + (i % 2) * 0.16, 0.9 + Math.floor(i / 2) * 0.2, H - 0.4, 0, sx > 0 ? -0.5 : 0.5, 6);     // smoke dischargers
      db(tu, paint, 0.9, 0.55, 0.5, 0, 0.02, 1.75); dc(tu, MAT.dark, 0.15, 0.15, 0.7, 0, 0.05, 4.3, H, 0, 0, 10); dc(tu, MAT.dark, 0.125, 0.125, 0.25, 0, 0.05, 6.15, H, 0, 0, 10); // mantlet, fume extractor, muzzle
      db(tu, MAT.glass, 0.3, 0.22, 0.2, -0.75, 0.48, 0.9); aerial(tu, -1.0, 0.38, -1.2, 2.6); aerial(tu, 1.0, 0.38, -1.3, 1.6);
    } else if (type === 'apc') {
      for (const sx of [-1.38, 1.38]) for (const z of [2.6, 1.0, -1.0, -2.6]) hub(sx, z, 0.62);
      for (const sx of [-1.47, 1.47]) { db(g, paint, 0.06, 0.5, 6.6, sx, 1.75, -0.1); for (let i = 0; i < 3; i++) db(g, MAT.canvas, 0.2, 0.34, 0.9, sx, 2.0, -2.2 + i * 1.6); db(g, MAT.dark, 0.05, 0.9, 0.7, sx, 1.7, 2.2); // side doors, stowage
        for (let i = 0; i < 4; i++) db(g, MAT.glass, 0.04, 0.12, 0.3, sx, 2.48, -2.2 + i * 1.1); }                                                               // vision blocks
      db(g, paint, 2.5, 0.06, 1.3, 0, 2.02, 3.75, 0.62); db(g, MAT.glass, 0.7, 0.2, 0.05, -0.75, 2.5, 2.92, -0.2); db(g, MAT.glass, 0.7, 0.2, 0.05, 0.75, 2.5, 2.92, -0.2); // trim vane, driver's and commander's glass
      for (const sx of [-1.0, 1.0]) { db(g, MAT.light, 0.2, 0.16, 0.08, sx, 1.75, 4.12); dc(g, paint, 0.34, 0.34, 0.05, sx * 0.75, 2.68, 2.2, 0, 0, 0, 10); dc(g, paint, 0.36, 0.36, 0.05, sx * 0.7, 2.68, -2.2, 0, 0, 0, 10); } // lights, hatches
      db(g, MAT.dark, 1.3, 1.2, 0.06, 0, 1.6, -3.62); db(g, MAT.dark, 0.8, 0.5, 0.3, 0.9, 2.75, -1.0); dc(g, MAT.dark, 0.08, 0.08, 0.9, -1.2, 2.7, -2.6, H, 0, 0, 6);        // rear door, engine cover, exhaust
      dc(tu, MAT.dark, 0.04, 0.04, 1.1, 0.3, 0.2, 1.0, H, 0, 0, 6); db(tu, MAT.glass, 0.3, 0.16, 0.12, -0.4, 0.38, 0.3); for (const sx of [-0.8, 0.8]) for (let i = 0; i < 3; i++) dc(tu, MAT.dark, 0.05, 0.05, 0.26, sx, 0.05, -0.1 - i * 0.14, H - 0.5, 0, 0, 6);
      aerial(g, -1.2, 2.65, -3.0, 2.8); aerial(g, 1.1, 2.65, -3.2, 1.8);
    } else if (type === 'truck') {
      for (const sx of [-1.05, 1.05]) { for (const z of [3.0, -1.0, -2.45]) hub(sx, z, 0.55); db(g, MAT.dark, 0.5, 0.06, 1.4, sx, 1.62, 3.0); db(g, MAT.dark, 0.5, 0.06, 3.0, sx, 1.18, -1.7);           // mudguards
        db(g, MAT.dark, 0.05, 0.3, 0.2, sx * 1.18, 2.35, 3.3); db(g, MAT.dark, 0.3, 0.04, 0.04, sx * 1.1, 2.3, 3.3); db(g, MAT.glass, 0.05, 0.5, 0.9, sx * 1.1, 2.1, 2.6); }                    // mirrors, door glass
      db(g, MAT.dark, 2.5, 0.28, 0.2, 0, 0.95, 4.55); db(g, MAT.dark, 1.3, 0.6, 0.06, 0, 1.5, 4.52); for (let i = 0; i < 5; i++) db(g, MAT.tire, 1.2, 0.04, 0.03, 0, 1.3 + i * 0.1, 4.56);      // bumper, grille
      dc(g, MAT.dark, 0.3, 0.3, 1.1, -1.05, 0.95, 1.2, H, 0, 0, 10); dc(g, MAT.tire, 0.52, 0.52, 0.36, 0.2, 2.1, 1.35, H, 0, 0, 12); db(g, MAT.dark, 0.6, 0.5, 0.5, 1.0, 1.0, 1.2);               // fuel tank, spare wheel, toolbox
      for (let i = 0; i < 5; i++) db(g, MAT.dark, 2.5, 1.56, 0.05, 0, 2.6, -3.4 + i * 1.08); db(g, MAT.dark, 2.3, 0.7, 0.06, 0, 1.6, -3.56); dc(g, MAT.dark, 0.05, 0.05, 1.6, -1.1, 2.9, 1.6, 0, 0, 0, 6); // canvas ribs, tailgate, exhaust stack
    } else if (type === 'jeep' || type === 'pickup') {
      const j = type === 'jeep', w = j ? 1.0 : 0.92, r = j ? 0.47 : 0.42, zf = j ? 2.42 : 2.58, zb = j ? -2.42 : -2.56, yb = j ? 0.75 : 0.68;
      for (const sx of [-w, w]) { for (const z of [j ? 1.55 : 1.6, j ? -1.55 : -1.6]) { hub(sx, z, r); db(g, MAT.dark, 0.34, 0.06, r * 2.5, sx, r * 2 + 0.08, z); }                                // wheel arches
        db(g, MAT.dark, 0.05, 0.16, 0.2, sx * 1.14, j ? 1.75 : 1.42, j ? 0.95 : 1.35); db(g, MAT.glass, 0.04, j ? 0.5 : 0.52, j ? 1.9 : 1.3, sx * (j ? 0.98 : 0.93), j ? 1.9 : 1.58, j ? -0.4 : 0.55);   // mirrors, side windows
        db(g, MAT.dark, 0.25, 0.08, j ? 2.6 : 2.2, sx * (j ? 1.08 : 0.98), 0.55, 0); }                                                                   // side steps
      db(g, MAT.dark, j ? 2.25 : 2.0, 0.22, 0.16, 0, yb, zf + 0.06); db(g, MAT.dark, j ? 2.25 : 2.0, 0.22, 0.16, 0, yb, zb); db(g, MAT.dark, 1.1, 0.34, 0.05, 0, j ? 1.2 : 1.0, zf);                // bumpers, grille
      for (let i = 0; i < 4; i++) db(g, MAT.tire, 1.0, 0.03, 0.03, 0, (j ? 1.08 : 0.9) + i * 0.08, zf + 0.03); for (const sx of [-0.8, 0.8]) db(g, stdMat(0x701010, 0.5), 0.2, 0.14, 0.05, sx, j ? 1.2 : 1.0, zb - 0.02);
      if (j) { dc(g, MAT.tire, 0.46, 0.46, 0.3, 0, 1.5, -2.52, H, 0, 0, 12); db(g, MAT.dark, 1.9, 0.06, 2.3, 0, 2.26, -0.4); for (const sx of [-0.7, 0.7]) dc(g, MAT.canvas, 0.14, 0.14, 0.5, sx, 2.36, -1.0, H, 0, 0, 6); aerial(g, -0.95, 1.55, -2.2, 2.4); }
      else { for (const sx of [-0.88, 0.88]) { dc(g, MAT.dark, 0.04, 0.04, 0.75, sx, 2.0, -0.45, 0, 0, 0, 6); } db(g, MAT.dark, 1.8, 0.06, 0.06, 0, 2.36, -0.45); db(g, MAT.dark, 1.86, 0.3, 0.05, 0, 1.42, -2.5); for (let i = 0; i < 3; i++) db(g, MAT.canvas, 0.5, 0.3, 0.5, -0.5 + i * 0.5, 1.8, -2.0, 0, i * 0.5); aerial(g, 0.85, 1.9, 0.2, 1.8); }
    }
    if (type === 'boat') { // rails, windows, radar arch, life raft, fenders, outboard engines, searchlight
      for (const sx of [-1, 1]) { for (let i = 0; i < 9; i++) db(g, MAT.dark, 0.04, 0.7, 0.04, sx * 1.62, 2.0, -6.5 + i * 1.6); db(g, MAT.dark, 0.04, 0.04, 13, sx * 1.62, 2.35, -1); db(g, MAT.glass, 0.05, 0.6, 3.0, sx * 1.31, 3.0, -1.2);
        for (let i = 0; i < 3; i++) dc(g, MAT.tire, 0.22, 0.22, 0.7, sx * 1.78, 1.2, -4 + i * 3.5, 0, 0, 0, 8); dc(g, MAT.dark, 0.28, 0.28, 1.1, sx * 0.8, 1.2, -7.7, 0, 0, 0, 8); db(g, MAT.dark, 0.2, 0.9, 0.3, sx * 0.8, 0.4, -7.8); }
      db(g, MAT.dark, 2.8, 0.1, 0.1, 0, 4.2, -2.4); dc(g, MAT.dark, 0.5, 0.5, 0.12, 0, 4.4, -2.4, 0, 0, 0, 10); dc(g, stdMat(0xd8582a, 0.7), 0.4, 0.4, 1.2, 0, 3.7, -3.0, 0, 0, H, 10); dc(tu, MAT.dark, 0.3, 0.3, 0.3, 0, 0.45, 0, 0, 0, 0, 8); db(g, MAT.light, 0.3, 0.3, 0.2, 0, 3.6, 0.95); db(g, stdMat(0x5a1c18, 0.8), 3.42, 0.5, 13.02, 0, -0.1, -1); aerial(g, 0.9, 3.4, -2.0, 3);
    } else if (type === 'corvette') { // bridge wings and windows, radar, funnel cap, rails, boats, close-in gun, helicopter deck, waterline
      for (const sx of [-1, 1]) { for (let i = 0; i < 20; i++) db(g, MAT.dark, 0.06, 1.0, 0.06, sx * 4.3, 4.0, -27 + i * 2.6); db(g, MAT.dark, 0.05, 0.05, 50, sx * 4.3, 4.5, -3); db(g, MAT.glass, 0.06, 0.8, 5, sx * 3.02, 9.8, 1); db(g, paint, 1.6, 0.2, 2.5, sx * 3.7, 8.0, 2.5);
        for (let i = 0; i < 6; i++) db(g, MAT.glass, 0.06, 0.6, 0.8, sx * 3.52, 6.4, -13 + i * 2.6); db(g, stdMat(0xd8582a, 0.7), 1.2, 1.0, 4.0, sx * 3.9, 4.3, -9); }
      db(g, MAT.dark, 3.0, 1.8, 0.4, 0, 12.6, -2, 0.2); dc(g, MAT.dark, 1.2, 1.2, 0.2, 0, 18.8, -2, 0, 0, 0, 12); for (let i = 0; i < 2; i++) db(g, MAT.dark, 3, 0.1, 0.1, 0, 15 + i * 1.4, -2); aerial(g, 0, 18.5, -3, 5);
      db(g, MAT.dark, 2.9, 0.4, 3.7, 0, 11.3, -12); dc(g, stdMat(0xe8e8e4, 0.5), 0.7, 0.7, 1.8, 0, 8.8, -17.5, 0, 0, 0, 10); dc(g, MAT.dark, 0.06, 0.06, 1.4, 0, 9.8, -16.9, 1.0, 0, 0, 6);
      dc(g, stdMat(0xe8e4c0, 0.6), 3.2, 3.2, 0.05, 0, 3.53, -24, 0, 0, 0, 20); dc(g, MAT.dark, 2.9, 2.9, 0.06, 0, 3.53, -24, 0, 0, 0, 20); db(g, stdMat(0xe8e4c0, 0.6), 0.3, 0.07, 3.4, 0, 3.56, -24); db(g, stdMat(0x5a1c18, 0.8), 9.05, 1.0, 52.05, 0, -1.6, -3);
      for (let ix = 0; ix < 2; ix++) for (let iz = 0; iz < 4; iz++) db(g, MAT.dark, 1.2, 0.08, 1.4, -0.8 + ix * 1.6, 3.55, 6 + iz * 1.7); }
    for (const [par, m] of bag) for (const [mat, list] of m) { const mesh = new THREE.Mesh(mergeGeometries(list), mat); mesh.castShadow = true; par.add(mesh); } }
  if (type !== 'tank' && type !== 'apc' && type !== 'boat' && type !== 'corvette') { for (const x of [-0.7, 0.7]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.06), MAT.light); l.position.set(x, type === 'truck' ? 1.45 : 1.18, type === 'truck' ? 4.52 : type === 'jeep' ? 2.42 : 2.68); g.add(l); } }
  g.rotation.order = 'YXZ';
  g.userData.turret = turret; tagLoc(g);
  return g;
}
const gy = (x, z) => (W.groundY ? W.groundY(x, z) : W.H(x, z));
class Veh {
  constructor(type, path, s, speed, fixed = null) {
    this.type = type; this.d = VEH[type]; this.path = path; this.s = s; this.speed = speed; this.alive = true; this.heading = null;
    this.obj = buildVehicle(type); W.group.add(this.obj); this.pos = this.obj.position; this.hidden = s < 0; this.obj.visible = !this.hidden;
    { // thermal signature: engine deck at the back on tracked vehicles, under the bonnet on wheeled ones; parked vehicles are cooler
      const bb = new THREE.Box3().setFromObject(this.obj), sz = bb.getSize(new V3()); this.size = [sz.x, sz.y, sz.z];
      this.heatMat = vehHeatMat({ L: sz.z, H: sz.y, W: sz.x, rear: type === 'tank' || type === 'apc', group: true, base: fixed ? 0.3 : 0.45 }); this.heatMat.userData.veh = 1;
      this.obj.traverse((o) => { if (o.isMesh) { o.layers.enable(2); HEAT.list.push({ o, m: this.heatMat }); } });
    }
    this.tv = null; this.dead = 0;
    if (fixed) { this.fixed = true; this.heading = fixed.ry; this.placeAt(fixed.x, fixed.z); } else this.place(1);
  }
  placeAt(x, z) {
    if (this.d.naval) { const L = this.d.len * 0.4, sh = Math.sin(this.heading), ch = Math.cos(this.heading), live = WAVES.list.length > 0, eb = live ? etaAt(x + sh * L, z + ch * L) : 0, es = live ? etaAt(x - sh * L, z - ch * L) : 0, bob = Math.sin(S.time * 1.3 + this.s * 0.05) * 0.12;
      this.obj.position.set(x, (eb + es) / 2 + bob - this.d.draft, z); this.obj.rotation.set(Math.atan2(es - eb, L * 2) + bob * 0.02, this.heading, Math.sin(S.time * 0.9 + x) * 0.015); return; }
    const L = this.d.len * 0.4, sh = Math.sin(this.heading), ch = Math.cos(this.heading);
    const pf = gy(x + sh * L, z + ch * L), pb = gy(x - sh * L, z - ch * L);
    this.obj.position.set(x, (pf + pb) / 2, z); this.obj.rotation.set(Math.atan2(pb - pf, L * 2), this.heading, 0);
  }
  place(dt) {
    const [x, z, dx, dz] = this.path.at(Math.max(0, this.s)); const hd = Math.atan2(dx, dz);
    if (this.heading === null) this.heading = hd; else { const df = Math.atan2(Math.sin(hd - this.heading), Math.cos(hd - this.heading)); this.heading += df * Math.min(1, dt * 2.5); }
    this.placeAt(x, z);
  }
  update(dt) {
    if (this.heatMat) this.heatMat.userData.U.uInv.value.copy(this.obj.matrixWorld).invert();
    if (!this.alive) {
      this.dead += dt;
      if (this.d.naval && !this.escaped) { const sink = this.d.len > 30 ? 0.45 : 0.9; this.obj.position.y -= sink * dt * Math.min(1, this.dead / 4); this.obj.rotation.x += dt * 0.012 * (this.sinkDir ||= rnd() < 0.5 ? -1 : 1); this.obj.rotation.z += dt * 0.02; if (this.obj.position.y < -this.d.hgt - 4) this.obj.visible = false; return; }
      if (this.tv) { // turret thrown off
        const t = this.obj.userData.turret; this.tv.y -= 9.8 * dt; t.position.addScaledVector(this.tv, dt); t.rotation.x += this.tvr * dt; t.rotation.z += this.tvr * 0.6 * dt;
        const wp = t.getWorldPosition(_v); if (wp.y < W.H(wp.x, wp.z) + 0.3 && this.tv.y < 0) { this.tv = null; }
      }
      return;
    }
    if (this.fixed) return;
    if (this.falling) {
      this.falling.vy -= 9.8 * dt; this.obj.position.y += this.falling.vy * dt; this.obj.position.x += Math.sin(this.heading) * this.speed * dt; this.obj.position.z += Math.cos(this.heading) * this.speed * dt; this.obj.rotation.x += dt * 0.9;
      if (this.obj.position.y < -1.5) { explode(this.pos, 1, 'water'); this.destroy(true); toast(this.d.name + ' precipitato nel fiume', 'good'); }
      return;
    }
    this.s += this.speed * dt;
    if (this.hidden && this.s >= 0) { this.hidden = false; this.obj.visible = true; }
    if (this.s >= this.path.len) { this.escape(); return; }
    if (!this.flee && !this.fixed && this.s > this.path.len - Math.max(300, this.speed * 25)) { this.flee = true; const d = Math.round(this.pos.distanceTo(S.camPos) / 10) * 10; toast(`Mezzo in fuga a ${d >= 1000 ? (d / 1000).toFixed(1).replace('.', ',') + ' km' : d + ' m'}: fermalo!`, 'bad'); }
    if (!this.d.naval) { const [fx, fz] = this.path.at(this.s); if (gy(fx, fz) < -5) { this.falling = { vy: 0 }; return; } }
    this.place(dt);
    this.trail(dt);
  }
  trail(dt) { // dust kicked up behind the wheels and tracks, diesel smoke from heavy vehicles
    if (this.hidden || this.speed < 0.5) return; this.dT = (this.dT || 0) - dt; if (this.dT > 0) return;
    const d = this.pos.distanceTo(camera.position); if (d > (this.d.naval ? 6000 : 3200)) { this.dT = 0.5; return; }
    if (this.d.naval) { this.dT = 0.07; const fx = Math.sin(this.heading), fz = Math.cos(this.heading), L = this.d.len * 0.5, k = this.d.len > 30 ? 2.2 : 1; // white wake astern and spray at the bow
      /* the wake itself is drawn by the water: here only the spray thrown up at the bow */
      if (rnd() < 0.5) SMK.spawn({ x: this.pos.x + fx * L, y: 0.8, z: this.pos.z + fz * L, vx: fx * this.speed * 0.3 + rr(-2, 2), vy: rr(1, 3), vz: fz * this.speed * 0.3 + rr(-2, 2), life: rr(0.8, 1.6), s0: 0.6 * k, s1: 2.5 * k, c0: [0.93, 0.95, 0.96, 0.7], c1: [0.95, 0.96, 0.97, 0], tile: ri(0, 1), drag: 1, grav: 6 }); return; }
    const th = (S.M && S.M.theme) || 'arab', k = { arab: 1, africa: 1, siberia: 0.6, euro: 0.45, alpine: 0.4, modern: 0.15 }[th] ?? 0.5, heavy = this.type === 'tank' || this.type === 'apc';
    const col = { arab: [0.74, 0.64, 0.5], africa: [0.68, 0.5, 0.36], siberia: [0.9, 0.92, 0.95], modern: [0.6, 0.6, 0.58] }[th] || [0.56, 0.51, 0.43];
    this.dT = 0.11; const fx = Math.sin(this.heading), fz = Math.cos(this.heading), L = this.d.len * 0.5, W2 = this.d.wid * 0.45;
    if (rnd() < k) for (const s of [-1, 1]) { const x = this.pos.x - fx * L + fz * W2 * s, z = this.pos.z - fz * L - fx * W2 * s;
      SMK.spawn({ x, y: W.H(x, z) + 0.6, z, vx: -fx * this.speed * 0.25 + rr(-0.8, 0.8), vy: rr(0.4, 1.4), vz: -fz * this.speed * 0.25 + rr(-0.8, 0.8), drag: 0.8, wind: 1, life: rr(3, 6) * (0.6 + k), s0: 1.2, s1: rr(4, 7) * (heavy ? 1.3 : 1) * (0.5 + k * 0.6), c0: [col[0], col[1], col[2], 0.32 * k + 0.08], c1: [col[0] * 1.05, col[1] * 1.05, col[2] * 1.05, 0], tile: ri(0, 1) }); }
    if (heavy && (this.eT = (this.eT || 0) + 0.11) > 0.35) { this.eT = 0; const x = this.pos.x - fx * L * 0.8, z = this.pos.z - fz * L * 0.8;
      SMK.spawn({ x, y: this.pos.y + this.d.hgt * 0.8, z, vx: rr(-0.4, 0.4), vy: rr(1, 2), vz: rr(-0.4, 0.4), drag: 0.5, wind: 1, life: rr(2.5, 4), s0: 0.6, s1: rr(2.5, 4), c0: [0.12, 0.115, 0.11, 0.35], c1: [0.3, 0.29, 0.28, 0], tile: 0 }); }
  }
  local(p) { const dx = p.x - this.pos.x, dz = p.z - this.pos.z, c = Math.cos(this.heading), s = Math.sin(this.heading); return [dx * c - dz * s, p.y - this.pos.y, dx * s + dz * c]; }
  contains(p, pad = 0.35) {
    const cr = Math.max(7, this.d.len * 0.55 + 2); if (this.hidden || Math.abs(p.x - this.pos.x) > cr || Math.abs(p.z - this.pos.z) > cr) return false;
    const [lx, ly, lz] = this.local(p); return Math.abs(lx) < this.d.wid / 2 + pad && Math.abs(lz) < this.d.len / 2 + pad && ly > -0.4 && ly < this.d.hgt + pad;
  }
  hullDist(p) { if (!this.d.naval) return this.pos.distanceTo(p); const [lx, , lz] = this.local(p); return Math.max(0, Math.abs(lz) - this.d.len / 2, Math.abs(lx) - this.d.wid / 2); }
  destroy(byMega = false, power = 99) {
    if (!this.alive) return;
    if (this.d.naval && !byMega) { this.hpN = (this.hpN ?? this.d.hp) - power; // a warship takes several hits: fires break out, then she goes down
      if (this.hpN > 0) { if (!this.burning) { this.burning = true; WORLD.ignite(this.pos.x, this.pos.y + this.d.hgt * 0.45, this.pos.z, this.d.len > 30 ? 1.6 : 0.9, 1e9, null); } S.hits++; hitMarker(); toast(`${this.d.name} colpita: integrità ${Math.max(1, Math.round(this.hpN / this.d.hp * 100))}%`, 'good'); return; } }
    this.alive = false;
    if (this.d.naval) { this.obj.traverse((m) => { if (m.isMesh) m.material = MAT.burnt; }); WORLD.ignite(this.pos.x, this.pos.y + this.d.hgt * 0.5, this.pos.z, this.d.len > 30 ? 2.2 : 1.2, rr(60, 120), null); exHE(this.pos.clone().setY(this.pos.y + this.d.hgt * 0.4), this.d.len > 30 ? 3.5 : 2, 'veh'); waterBlast(this.pos.clone().setY(0), this.d.len > 30 ? 3 : 1.5);
      S.kills++; S.score += this.d.pts; S.hits++; toast(`${this.d.name} affondata  +${this.d.pts}`, 'good'); if (!byMega) hitMarker(); hud(); return; }
    { // the vehicle comes apart: light vehicles can be torn to pieces, armour sheds plates, wheels and track
      let col = null; this.obj.traverse((m) => { if (!col && m.isMesh && m.material && m.material.color && !isTire(m.material)) col = m.material.color.clone(); });
      const armour = this.type === 'tank' || this.type === 'apc', full = !armour && !byMega && rnd() < 0.6, k = armour ? 'tank' : this.type === 'truck' ? 'truck' : 'car';
      WORLD.breakVehicle({ p: this.pos.clone(), yaw: this.heading || 0, size: this.size || [2.2, 2, 5], color: col, from: this.pos.clone().add(new V3(rr(-1, 1), 0.3, rr(-1, 1))), power: armour ? 0.9 : 1.3, kind: k, full });
      if (full) { this.obj.visible = false; this.torn = true; }
    }
    this.obj.traverse((m) => { if (m.isMesh && m.material !== MAT.tire && m.material !== MATV.tire) m.material = MAT.burnt; });
    const t = this.obj.userData.turret;
    if (t && (this.type === 'tank' || this.type === 'apc' || rnd() < 0.5)) { this.tv = new V3(rr(-3, 3), rr(9, 15), rr(-3, 3)).applyAxisAngle(new V3(0, 1, 0), -this.heading); this.tvr = rr(-4, 4); }
    this.obj.rotation.z = rr(-0.08, 0.08);
    WORLD.ignite(this.pos.x, this.pos.y + this.d.hgt * 0.6, this.pos.z, this.type === 'tank' || this.type === 'truck' ? 1.2 : 1, rr(60, 120), null);
    WORLD.blast(this.pos.clone().setY(this.pos.y + 1), 3.2, { power: 0.6, secondary: true });
    S.kills++; S.score += this.d.pts; S.hits++;
    toast(`${this.d.name} distrutto  +${this.d.pts}`, 'good');
    if (!byMega) hitMarker();
    hud();
  }
  escape() { this.alive = false; this.escaped = true; for (let i = HEAT.list.length - 1; i >= 0; i--) if (HEAT.list[i].m === this.heatMat) HEAT.list.splice(i, 1); W.group.remove(this.obj); disposeTree(this.obj); S.esc++; toast('Un veicolo è fuggito', 'bad'); hud(); }
}

/* ======================= viewmodels ======================= */
const VM = buildViewModels();
for (const k in VM) { VM[k].g.visible = false; camera.add(VM[k].g); }

// ballistic launcher rig (world object, rotates with aim)
function buildRig() {
  const rig = new THREE.Group(); rig.rotation.order = 'YXZ';
  const khaki = vehSkin(stdMat(0xb5a272, 0.65, 0.1), 1), dk = vehSkin(stdMat(0x3a3a30, 0.8), 0), tire = MATV.tire, mis = stdMat(0xd8ceb0, 0.5, 0.2);
  const truck = new THREE.Group(); truck.position.set(3.5, 0, -8); rig.add(truck);
  const B = (w, h, l, x, y, z, m = khaki, p = truck) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), m); b.position.set(x, y, z); p.add(b); return b; };
  B(3.0, 1.0, 12, 0, 1.6, 0, dk); B(3.0, 2.1, 2.6, 0, 2.6, -4.9); B(2.6, 0.7, 0.05, 0, 3.05, -6.21, stdMat(0x0d1015, 0.1, 0.6)); B(2.8, 0.6, 8.6, 0, 2.4, 1.4);
  for (const x of [-1.35, 1.35]) for (const z of [-4.6, -2.6, 1.6, 3.8]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 0.55, 14), tire); c.rotation.z = Math.PI / 2; c.position.set(x, 0.72, z); truck.add(c); }
  for (const x of [-0.8, 0.8]) { const l = new THREE.Mesh(new THREE.CircleGeometry(0.16, 12), MAT.light); l.position.set(x, 2.0, -6.22); l.rotation.y = Math.PI; truck.add(l); }
  const pivot = new THREE.Group(); pivot.position.set(0, 3.9, 5.6); truck.add(pivot); pivot.rotation.order = 'YXZ';
  const rail = new THREE.Group(); pivot.add(rail);
  for (const x of [-0.45, 0.45]) B(0.16, 0.24, 12.5, x, 0, -6.2, khaki, rail);
  for (let z = -0.5; z > -12.5; z -= 1.4) { B(1.0, 0.1, 0.12, 0, -0.08, z, khaki, rail); B(0.08, 0.9, 0.08, 0.45, -0.5, z - 0.4, khaki, rail).rotation.x = 0.6; }
  const missile = new THREE.Group(); missile.position.set(0, 0.75, -6.1); rail.add(missile);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 10.2, 20), mis); body.rotation.x = Math.PI / 2; missile.add(body);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.44, 1.8, 20), mis); nose.rotation.x = -Math.PI / 2; nose.position.z = -6.0; missile.add(nose);
  for (let k = 0; k < 4; k++) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.0, 1.2), dk); f.position.set(0, 0, 4.6); f.rotation.z = k * Math.PI / 2; f.position.x = Math.cos(k * Math.PI / 2) * 0.7; f.position.y = Math.sin(k * Math.PI / 2) * 0.7; missile.add(f); }
  rig.traverse((m) => { if (m.isMesh) { m.castShadow = false; m.receiveShadow = false; } });
  rig.userData = { pivot, missile }; tagLoc(truck);
  return rig;
}

/* ======================= missile meshes ======================= */
const missileMesh = (() => {
  const g = new THREE.Group();
  const b = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 1.15, 10), stdMat(0x3d4128, 0.6)); b.rotation.x = Math.PI / 2; g.add(b);
  const n = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 6), stdMat(0x2a2c22, 0.5)); n.position.z = 0.58; g.add(n);
  const fl = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex('glow'), color: 0xffc4a0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, transparent: true }));
  fl.position.z = -0.7; g.add(fl); g.userData.flare = fl;
  g.visible = false; scene.add(g); return g;
})();
const rocketFlame = (() => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex('glow'), color: 0xffd0a0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, transparent: true })); s.visible = false; scene.add(s); return s; })();
const rocketMesh = (() => {
  const g = new THREE.Group(), m = stdMat(0xcabf9f, 0.5, 0.2);
  const b = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 10.2, 16), m); b.rotation.x = Math.PI / 2; g.add(b);
  const n = new THREE.Mesh(new THREE.ConeGeometry(0.44, 1.8, 16), m); n.rotation.x = Math.PI / 2; n.position.z = 6.0; g.add(n);
  g.visible = false; scene.add(g); return g;
})();

/* ======================= collisions & range ======================= */
function hitTest(p) {
  for (const v of S.vehicles) if (!v.escaped && !v.torn && v.contains(p)) return { k: 'veh', v };
  const d = S.depot;
  if (d && d.alive && Math.hypot(p.x - d.x, p.z - d.z) < d.r && p.y < d.y + d.h) return { k: 'depot' };
  const ac = AIRT.list.length ? hitAir(p) : null; if (ac) return { k: 'air', a: ac };
  const b = WORLD.hitWorld(p.x, p.y, p.z); if (b && !(b.ref && b.ref.own)) return { k: b.k === 'b' ? 'bld' : 'prop', b }; /* our own ship never stops our own rounds, nor the range finder looking out from its bridge */
  const car = LIFE_M.carAt(p); if (car) return { k: 'car', car };
  const g = W.H(p.x, p.z);
  if (W.hasWater && p.y < 0 && g < 0) return { k: 'water' };
  if (p.y < g) return { k: 'ground' };
  return null;
}
const _rp = new V3();
function rangeFind(maxD) {
  const sg = sight(); _A.copy(sg.dir); const O = sg.pos;
  let t = 3, prev = 0;
  while (t < maxD) {
    _rp.copy(O).addScaledVector(_A, t);
    if (hitTest(_rp)) {
      let a = prev, b = t; for (let i = 0; i < 7; i++) { const m = (a + b) / 2; _rp.copy(O).addScaledVector(_A, m); if (hitTest(_rp)) b = m; else a = m; }
      S.rangeHit = _rp.copy(O).addScaledVector(_A, b).clone(); return b;
    }
    prev = t; t += Math.max(1.2, t * 0.0045);
  }
  S.rangeHit = null; return null;
}

/* ======================= effects ======================= */
const rdir = (o) => { const u = rr(-1, 1), a = rr(0, 6.283), s = Math.sqrt(1 - u * u); return o.set(s * Math.cos(a), u, s * Math.sin(a)); };
function explode(p, s = 1, kind = 'veh') { exHE(p, s, kind); }
WORLD.FX.explode = (p, s, kind) => exHE(p, s, kind, 3 * Math.pow(s, 0.9)); // tanks, barrels, cylinders: a fireball and a blast, few lethal fragments
WORLD.FX.boom = (p, s) => sfxBoom(camera.position.distanceTo(p), false);
WORLD.FX.onCellsLost = (b, frac) => { if (S.battle) bBldHit(b, frac, false); const r = LIFE_M.buildingHit(b, frac * 1.6); casualtyNote(r, b); if (b.pop > 0) { const n = Math.min(10, Math.ceil(b.pop * rr(0.05, 0.12))); QUEUE.push({ t: rr(1, 4), fn: () => LIFE_M.evacuate(b, n) }); } };
MK.HOOK.standing = (B, x, y, z) => WORLD.standingAt(B, x, y, z);
WORLD.FX.onCollapse = (b) => { FARS.dirty = true; if (S.battle) bBldHit(b, 1, true); const r = LIFE_M.buildingHit(b, 0.85); casualtyNote(r, b); if (b.pop > 0) LIFE_M.evacuate(b, Math.min(6, b.pop)); MK.clearAround(b.x, b.z, Math.max(b.w, b.d)); if (S.mode === 'play') SVC.roadBlock(b.x, b.z, Math.max(b.w, b.d) * 0.5 + 6, 'rubble', b); };
function casualtyNote(r, b) { if (S.mode !== 'play') return; if (r.mil) { S.score += r.mil * 60; } if (r.civ > 0 && (S.civToastT || 0) < S.time) { S.civToastT = S.time + 4; toast(`${r.civ.toLocaleString('it-IT')} civili nell’edificio colpito`, 'bad'); } if (r.mil > 0) toast(`${r.mil} militari nemici eliminati nell’edificio`, 'good'); hud(); }
LIFE.onViolation = (P) => { S.violations = (S.violations || 0) + 1; S.score -= 1000; toast('Violazione: colpito un ferito fuori combattimento  −1000', 'bad'); hud(); };
// hit marker
let hitT = 0;
function hitMarker() { const h = $('#hit'); h.classList.add('on'); clearTimeout(hitT); hitT = setTimeout(() => h.classList.remove('on'), 380); }

const QUEUE = [];
/* ---------- explosions: fireball meshes, flashes, shock rings, per-weapon recipes ---------- */
const NOISE3 = `float h3(vec3 p){ p = fract(p*0.3183099+.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float n3(vec3 x){ vec3 i=floor(x); vec3 f=fract(x); f=f*f*(3.0-2.0*f);
 return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }`;
const FBV = `varying vec3 vN; varying vec3 vP; varying vec3 vV; void main(){ vN = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.0); vV = normalize(-mv.xyz); vP = position; gl_Position = projectionMatrix*mv; }`;
function makeFireball() {
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 40), new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uI: { value: 0 }, uK: { value: 1 }, uAge: { value: 0 }, uSmoke: { value: 0 }, uSeed: { value: 0 } }, transparent: true, depthWrite: false,
    vertexShader: `uniform float uT, uSeed; varying vec3 vN; varying vec3 vP; varying vec3 vV; ${NOISE3}
      void main(){ vec3 p = position; float d = n3(p * 2.2 + vec3(uSeed, -uT * 0.7, 0.0)) * 0.6 + n3(p * 4.5 + 2.0 + uSeed) * 0.4;
        p *= 0.78 + 0.46 * d; if (p.y < 0.0) p.y *= 0.55;
        vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(p, 1.0); vV = normalize(-mv.xyz); vP = position; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float uT, uI, uK, uAge, uSmoke, uSeed; varying vec3 vN; varying vec3 vP; varying vec3 vV; ${NOISE3}
    void main(){ float fr = 1.0 - abs(dot(normalize(vN), normalize(vV)));
      vec3 q = vP * 5.0 + vec3(uSeed, -uT * 1.6, uT * 0.3);
      float n = n3(q) * 0.5 + n3(q * 2.1 + 3.7) * 0.3 + n3(q * 4.3 - 1.3) * 0.2;
      float heat = clamp(1.25 - uAge * 1.25 - fr * (0.35 + uAge * 0.5) + (n - 0.5) * (0.9 + uAge * 1.2), 0.0, 1.0);
      vec3 dark = vec3(0.12, 0.05, 0.03), mid = vec3(2.6, 0.75, 0.12), hot = vec3(7.5, 4.2, 1.2), white = vec3(16.0, 14.0, 11.0);
      vec3 col = heat < 0.4 ? mix(dark, mid, heat / 0.4) : heat < 0.8 ? mix(mid, hot, (heat - 0.4) / 0.4) : mix(hot, white, (heat - 0.8) / 0.2 * clamp(1.0 - uAge * 2.5, 0.0, 1.0));
      float sm = clamp(uSmoke * (1.0 - heat * 1.6), 0.0, 1.0); col = mix(col, vec3(0.08, 0.07, 0.065) * (0.6 + n), sm);
      float a = (1.0 - pow(fr, 4.0)) * uI * smoothstep(0.08, 0.35, n + 0.25);
      gl_FragColor = vec4(col * uK, a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  }));
  m.visible = false; m.renderOrder = 7; m.frustumCulled = false; scene.add(m); return m;
}
function makeShell(add, col) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), new THREE.ShaderMaterial({
    uniforms: { uI: { value: 0 }, uC: { value: new THREE.Color(...col) } }, vertexShader: FBV, transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending,
    fragmentShader: `uniform float uI; uniform vec3 uC; varying vec3 vN; varying vec3 vP; varying vec3 vV;
    void main(){ float fr = 1.0 - abs(dot(normalize(vN), normalize(vV))); float a = pow(fr, ${add ? '5.0' : '2.2'}) * uI * smoothstep(-0.05, 0.25, vP.y);
      gl_FragColor = vec4(uC, a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  }));
  m.visible = false; m.renderOrder = 7; m.frustumCulled = false; scene.add(m); return m;
}
// volumetric-looking smoke meshes for the mushroom cloud (cap, stem, base surge)
function makeVol(geo, col) {
  const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    uniforms: Object.assign({ uT: { value: 0 }, uI: { value: 0 }, uC: { value: new THREE.Color(...col) }, uGlow: { value: 0 }, uSun: { value: new V3(0, 1, 0) }, uSunC: { value: new THREE.Color() }, uAmb: { value: new THREE.Color() }, uSeed: { value: rr(0, 50) }, uDisp: { value: 0.3 }, uFreq: { value: 2.2 }, uConcave: { value: 0 } }, fogUniforms()),
    transparent: true, depthWrite: false,
    vertexShader: `uniform float uT, uSeed, uDisp, uFreq, uConcave; varying vec3 vWN; varying vec3 vWP; varying vec3 vP; ${NOISE3}
    void main(){ vec3 p = position; vec3 nn = normal;
      if (uConcave > 0.0 && p.y < 0.0) { p.y *= 0.35; p.y += uConcave * 0.55 * (1.0 - smoothstep(0.0, 1.0, length(p.xz))); }
      vec3 q = p * uFreq + vec3(uSeed, -uT * 0.35, uT * 0.12);
      float d = n3(q) * 0.6 + n3(q * 2.3 + 4.1) * 0.3 + n3(q * 5.1 - 2.0) * 0.1;
      p += nn * (d - 0.45) * uDisp * 2.0;
      vP = position; vec4 wp = modelMatrix * vec4(p, 1.0); vWP = wp.xyz; vWN = normalize(mat3(modelMatrix) * nn);
      gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: `uniform float uT, uI, uGlow, uFreq, uSeed; uniform vec3 uC, uSun, uSunC, uAmb; varying vec3 vWN; varying vec3 vWP; varying vec3 vP; ${NOISE3}
    ${FOG_GLSL}
    void main(){ vec3 V = normalize(cameraPosition - vWP); vec3 N = normalize(vWN);
      vec3 q = vP * uFreq * 2.6 + vec3(uSeed, -uT * 0.5, uT * 0.2);
      float n = n3(q) * 0.5 + n3(q * 2.2 + 1.7) * 0.3 + n3(q * 4.7 + 3.1) * 0.2;
      float fr = abs(dot(N, V));
      vec3 Np = normalize(N + (vec3(n3(q + 9.0), n3(q + 19.0), n3(q + 29.0)) - 0.5) * 1.4);
      float lit = clamp(dot(Np, uSun) * 0.6 + 0.4, 0.0, 1.0) * (0.55 + 0.6 * n);
      vec3 col = uC * (uAmb * (0.7 + 0.5 * n) + uSunC * lit);
      col += vec3(4.0, 1.4, 0.35) * uGlow * smoothstep(0.35, -0.7, vP.y) * (0.35 + n);
      col = applyFog(col, vWP, 1.0);
      float a = uI * smoothstep(0.02, 0.5, fr) * smoothstep(0.2, 0.55, n + 0.12 + fr * 0.25);
      gl_FragColor = vec4(col, a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  }));
  m.visible = false; m.renderOrder = 6; m.frustumCulled = false; scene.add(m); return m;
}
const STEM_GEO = new THREE.LatheGeometry([[1.7, 0], [1.0, 0.05], [0.6, 0.16], [0.42, 0.4], [0.4, 0.62], [0.5, 0.82], [0.95, 0.97], [1.1, 1.02]].map(([x, y]) => new THREE.Vector2(x, y)), 48);
const SURGE_GEO = new THREE.TorusGeometry(1, 0.15, 22, 128).rotateX(Math.PI / 2);
const CAPS = [0, 1].map(() => makeVol(new THREE.SphereGeometry(1, 72, 40), [0.5, 0.43, 0.36])), STEMS = [0, 1].map(() => makeVol(STEM_GEO, [0.48, 0.41, 0.34])), SURGES = [0, 1].map(() => makeVol(SURGE_GEO, [0.64, 0.58, 0.5]));
function litVol(m, I, glow) { const u = m.material.uniforms; syncFog(u); u.uSun.value.copy(sunDir); u.uSunC.value.copy(sun.color).multiplyScalar(Math.min(1.3, sun.intensity * 0.38)); u.uAmb.value.copy(hemi.color).multiplyScalar(hemi.intensity * 0.55); u.uI.value = I; u.uGlow.value = glow; u.uT.value = S.time; }
const FBALLS = [0, 1, 2, 3].map(makeFireball), RINGS = [0, 1, 2].map(() => makeShell(true, [2.6, 0.95, 0.25])), WILSON = [0, 1].map(() => makeShell(false, [1.6, 1.6, 1.65]));
const take = (pool) => pool.find((m) => !m.visible) || pool[0];
const BIG = [];
const flashEl = $('#flash'), tintEl = $('#tint');
function screenFlash(p, strength, fade = 3.2) {
  const d = camera.position.distanceTo(p), fk = clamp(strength * 700 / (d + 100), 0.04, 1) * (S.zoom && !CINE.on ? 1.6 : 1) * (CINE.on ? 0.3 : 1);
  if (CINE.on) { S.expo = 0; return fk; } /* the film has its own exposure: no white sheet over the picture */
  flashEl.style.transition = 'none'; flashEl.style.opacity = String(fk);
  requestAnimationFrame(() => requestAnimationFrame(() => { flashEl.style.transition = `opacity ${fade}s ease-out`; flashEl.style.opacity = '0'; }));
  S.expo = Math.max(S.expo || 0, (S.M && S.M.env.stars ? 0.6 : 1.4) * fk); return fk;
}
function quake(p, amount) { const d = camera.position.distanceTo(p); S.quakes.push({ t: Math.min(d / 343, 12), a: clamp(amount * 900 / (d + 200), 0.05, 1.6) }); }
function ripple(p, R, amp, speed = 343) { S.waves.push({ p: p.clone(), t0: S.time, R, amp, speed }); if (S.waves.length > 6) S.waves.shift(); }
function debrisBurst(p, n, speed, col, up = 1, trails = 0.6) {
  for (let i = 0; i < n; i++) { rdir(_v); _v.y = Math.abs(_v.y) * up + 0.2; _v.normalize(); const s = rr(0.12, 0.5) * (speed > 40 ? 1.6 : 1); WORLD.spawnDebris(new V3(p.x + _v.x, p.y + 0.5, p.z + _v.z), new V3(s, s * rr(0.5, 1), s * rr(0.6, 1)), _v.clone().multiplyScalar(speed * rr(0.4, 1.1)), new V3(rr(-8, 8), rr(-8, 8), rr(-8, 8)), new THREE.Color(col), { trail: rnd() < trails, fire: rnd() < 0.25 * trails / 0.6 }); }
}
// dust, ejecta and debris take the colour of the ground: earth, sand, snow or rock
const SOIL = [
  { d0: [0.36, 0.3, 0.24, 0.92], d1: [0.6, 0.54, 0.46, 0], sk: [0.6, 0.53, 0.43, 0.75], sk1: [0.66, 0.6, 0.52, 0], deb: [0x6a5642, 0x5a4a3a, 0x7a6448] },
  { d0: [0.74, 0.62, 0.45, 0.9], d1: [0.86, 0.78, 0.64, 0], sk: [0.8, 0.69, 0.52, 0.8], sk1: [0.88, 0.8, 0.66, 0], deb: [0xc8a878, 0xb89868, 0xa88a5c] },
  { d0: [0.9, 0.92, 0.95, 0.9], d1: [0.96, 0.97, 0.98, 0], sk: [0.92, 0.94, 0.96, 0.85], sk1: [0.97, 0.98, 0.99, 0], deb: [0xe8eef4, 0x4a4038, 0xd8dee4] },
  { d0: [0.46, 0.45, 0.43, 0.92], d1: [0.62, 0.61, 0.59, 0], sk: [0.58, 0.57, 0.55, 0.75], sk1: [0.66, 0.65, 0.63, 0], deb: [0x6a6862, 0x58564f, 0x7a7872] }];
const soilAt = (p) => SOIL[MK.soilKind(p.x, p.z)] || SOIL[0];
function dustSkirt(p, r, n, speed, life = 8) {
  const so = soilAt(p), sandy = so === SOIL[1] || so === SOIL[2], L = sandy ? life * 1.8 : life;
  for (let i = 0; i < n; i++) { const a = rr(0, 6.283), sp = speed * rr(0.6, 1.1) * (sandy ? 1.2 : 1); SMK.spawn({ x: p.x + Math.cos(a) * r * 0.2, y: W.H(p.x, p.z) + rr(0.5, 2), z: p.z + Math.sin(a) * r * 0.2, vx: Math.cos(a) * sp, vy: rr(0.5, 3), vz: Math.sin(a) * sp, life: rr(L * 0.6, L * 1.3), s0: r * 0.08 + 2, s1: r * rr(0.25, 0.45) * (sandy ? 1.3 : 1), c0: so.sk, c1: so.sk1, tile: ri(0, 1), drag: 1.2, wind: sandy ? 1.3 : 0.7 }); }
}
// loose sand or snow thrown up as a curtain that falls back, then a low cloud that drifts away on the wind
function sandCurtain(p, s, so) {
  const g = W.H(p.x, p.z);
  for (let i = 0; i < Math.min(90, 18 + 16 * s); i++) { const a = rr(0, 6.283), el = rr(0.9, 1.4), sp = rr(8, 22) * Math.sqrt(s); SMK.spawn({ x: p.x + Math.cos(a) * 0.6 * s, y: g + 0.6, z: p.z + Math.sin(a) * 0.6 * s, vx: Math.cos(a) * Math.cos(el) * sp, vy: Math.sin(el) * sp * 1.3, vz: Math.sin(a) * Math.cos(el) * sp, life: rr(1.6, 3.2), s0: rr(0.6, 1.2) * Math.sqrt(s), s1: rr(2.5, 5) * Math.sqrt(s), c0: so.d0, c1: so.d1, tile: ri(0, 1), drag: 0.9, grav: 7 }); }
  for (let i = 0; i < Math.min(40, 8 + 6 * s); i++) { const a = rr(0, 6.283), r = rr(0.5, 2.5) * s; SMK.spawn({ x: p.x + Math.cos(a) * r, y: g + rr(0.3, 1.5), z: p.z + Math.sin(a) * r, vx: Math.cos(a) * rr(1, 4), vy: rr(0.2, 1.2), vz: Math.sin(a) * rr(1, 4), life: rr(14, 28) * (0.7 + s * 0.15), s0: rr(2, 4) * s, s1: rr(10, 18) * s, c0: [so.sk[0], so.sk[1], so.sk[2], 0.55], c1: so.sk1, tile: ri(0, 1), drag: 1.4, wind: 1.6 }); }
}
// a warhead going off in the water: a column and a crown of spray, a ring of foam, and a wave sized on the charge
function waterBlast(p, s) {
  const k = Math.sqrt(s), Hc = 12 * Math.pow(s, 0.7);
  for (let i = 0; i < Math.min(110, 25 + 18 * s); i++) { const a = rr(0, 6.283), r = rr(0, 1.2) * k, up = rr(0.55, 1); SMK.spawn({ x: p.x + Math.cos(a) * r, y: 0.3, z: p.z + Math.sin(a) * r, vx: Math.cos(a) * rr(0.5, 4) * k, vy: Math.sqrt(2 * 9.81 * Hc) * up, vz: Math.sin(a) * rr(0.5, 4) * k, life: rr(2.2, 4.5) * (0.8 + 0.1 * s), s0: rr(1, 2.2) * k, s1: rr(4, 9) * k, c0: [0.9, 0.93, 0.94, 0.9], c1: [0.95, 0.96, 0.97, 0], tile: ri(0, 1), drag: 0.35, grav: 9.8 }); }
  for (let i = 0; i < Math.min(80, 16 + 10 * s); i++) { const a = rr(0, 6.283), sp = rr(6, 16) * k; SMK.spawn({ x: p.x + Math.cos(a) * 2 * k, y: 0.5, z: p.z + Math.sin(a) * 2 * k, vx: Math.cos(a) * sp, vy: rr(5, 12) * k, vz: Math.sin(a) * sp, life: rr(1.4, 2.6), s0: rr(0.6, 1.4) * k, s1: rr(3, 6) * k, c0: [0.92, 0.95, 0.96, 0.85], c1: [0.95, 0.96, 0.97, 0], tile: ri(0, 1), drag: 0.5, grav: 9.8 }); }
  for (let i = 0; i < Math.min(50, 10 + 6 * s); i++) { const a = rr(0, 6.283), sp = rr(3, 9) * k; SMK.spawn({ x: p.x, y: 1, z: p.z, vx: Math.cos(a) * sp, vy: rr(0.3, 1.5), vz: Math.sin(a) * sp, life: rr(5, 11), s0: 3 * k, s1: rr(10, 18) * k, c0: [0.88, 0.9, 0.92, 0.5], c1: [0.92, 0.93, 0.95, 0], tile: ri(0, 1), drag: 1.2, wind: 1 }); }
  addWave(p.x, p.z, 0.4 * Math.pow(s, 0.8), Math.max(3, 2.5 * s), 8 * k + 4);
}
// debris and wreckage falling into the water
WORLD.FX.splash = (p, vol, sp) => {
  const e = vol * sp * sp, k = Math.min(3, Math.cbrt(vol)); if (e < 20) return;
  for (let i = 0; i < Math.min(30, 4 + e / 200); i++) SMK.spawn({ x: p.x + rr(-1, 1) * k, y: 0.3, z: p.z + rr(-1, 1) * k, vx: rr(-2, 2) * k, vy: rr(3, 9) * Math.min(2.5, Math.sqrt(sp / 6)), vz: rr(-2, 2) * k, life: rr(1, 2.2), s0: 0.5 * k, s1: 2.5 * k, c0: [0.9, 0.93, 0.94, 0.85], c1: [0.95, 0.96, 0.97, 0], tile: ri(0, 1), drag: 0.5, grav: 9.8 });
  if (vol > 1.5 && sp > 5) addWave(p.x, p.z, Math.min(4, 0.035 * Math.sqrt(vol) * Math.sqrt(sp)), Math.max(2, k * 1.5), 8 + 3 * k);
};
// recipe for high-explosive warheads, scale s: 1 = TOW, 3 = 450 kg cruise, 5 = 1 t ballistic
function exHE(p, s = 1, kind = 'ground', frag = 8 * Math.pow(s, 0.9)) {
  if (kind === 'ground' || kind === 'veh') digCrater(p, 1.25 * Math.pow(s, 1.15), 0.45, s);
  LIFE_M.blast(p, 5 * Math.pow(s, 1.3), s, frag);
  const d = camera.position.distanceTo(p), big = s >= 2;
  flashLight(p, 260 * s);
  ADD.spawn({ x: p.x, y: p.y + 0.5 * s, z: p.z, life: 0.08 + 0.035 * s, s0: 5 * s, s1: 9.5 * s, c0: [9, 6, 3, 1], c1: [3, 1.2, 0.3, 0], tile: 3 });
  { // the things that make a blast read as real: a pressure ring racing over the ground, fire still rolling inside the rising smoke, embers that arc out, bounce and die
    const gy0 = W.H(p.x, p.z), onG = kind === 'ground' || kind === 'veh' || kind === 'bld', sq = Math.sqrt(s);
    if (onG && p.y - gy0 < 6) { const so0 = soilAt(p), nr = Math.min(64, 18 + 12 * s); for (let i = 0; i < nr; i++) { const a = i / nr * 6.283 + rr(-0.1, 0.1), v = rr(34, 52) * sq; SMK.spawn({ x: p.x + Math.cos(a) * s, y: gy0 + 0.4, z: p.z + Math.sin(a) * s, vx: Math.cos(a) * v, vy: rr(0.3, 1.6), vz: Math.sin(a) * v, life: rr(0.9, 1.7), s0: 1.2 * s, s1: rr(4, 7) * s, c0: [so0.d0[0], so0.d0[1], so0.d0[2], 0.5], c1: [so0.d1[0], so0.d1[1], so0.d1[2], 0], tile: ri(0, 1), drag: 2.4 }); } }
    for (let i = 0; i < Math.min(36, 2 + 7 * s); i++) { const a = rr(0, 6.283), r0 = rr(0, 1.3) * s; QUEUE.push({ t: rr(0.12, 0.9), fn: () => ADD.spawn({ x: p.x + Math.cos(a) * r0, y: p.y + rr(1, 4) * s, z: p.z + Math.sin(a) * r0, vx: Math.cos(a) * rr(0.5, 3), vy: rr(5, 13) * sq, vz: Math.sin(a) * rr(0.5, 3), life: rr(0.45, 1.0), s0: rr(1.1, 1.9) * s, s1: rr(2.6, 4.4) * s, c0: [2.0, 0.65, 0.14, 0.8], c1: [0.4, 0.06, 0.01, 0], tile: 2, drag: 1.2, grav: -2 }) }); }
    for (let i = 0; i < Math.min(60, 10 + 12 * s); i++) { rdir(_v); const v = rr(10, 34) * sq; ADD.spawn({ x: p.x, y: p.y + 0.8, z: p.z, vx: _v.x * v, vy: Math.abs(_v.y) * v + rr(6, 14), vz: _v.z * v, life: rr(2.2, 5), s0: rr(0.22, 0.5), s1: 0.08, c0: [6, 2.6, 0.6, 1], c1: [1.2, 0.15, 0.02, 0.6], tile: 3, drag: 0.25, grav: 9.8 }); }
    if (s >= 2 && onG) for (let i = 0; i < Math.min(7, Math.round(s * 1.5)); i++) { const a = rr(0, 6.283), r0 = rr(3, 9) * sq, x = p.x + Math.cos(a) * r0, z = p.z + Math.sin(a) * r0; if (!(W.hasWater && W.H(x, z) < 0.3)) QUEUE.push({ t: rr(0.4, 1.2), fn: () => WORLD.ignite(x, W.H(x, z) + 0.2, z, rr(0.25, 0.5), rr(8, 22), null) }); } // burning scraps scattered around
  }
  const nf = Math.min(60, 14 * s);
  for (let i = 0; i < nf; i++) { rdir(_v); ADD.spawn({ x: p.x + _v.x * s, y: p.y + Math.abs(_v.y) * s + 0.5, z: p.z + _v.z * s, vx: _v.x * rr(5, 15) * s, vy: Math.abs(_v.y) * rr(5, 14) * s + 3, vz: _v.z * rr(5, 15) * s, life: rr(0.35, 0.8) * (0.8 + s * 0.15), s0: rr(2, 3.5) * s, s1: rr(5, 9.5) * s, c0: [7.5, 3.4, 1, 1], c1: [1.2, 0.25, 0.05, 0], tile: 2, drag: 2.6, grav: -3 }); }
  for (let i = 0; i < 20 + 14 * s; i++) { rdir(_v); ADD.spawn({ x: p.x, y: p.y + 0.6, z: p.z, vx: _v.x * rr(15, 50) * Math.sqrt(s), vy: Math.abs(_v.y) * rr(15, 45) * Math.sqrt(s) + 8, vz: _v.z * rr(15, 50) * Math.sqrt(s), life: rr(0.6, 1.8), s0: rr(0.4, 0.9), s1: 0.15, c0: [9, 5, 1.6, 1], c1: [3, 0.7, 0.1, 0], tile: 3, drag: 0.5, grav: 9.8 }); }
  const dust = kind === 'ground' || kind === 'bld', water = kind === 'water', so = kind === 'ground' ? soilAt(p) : SOIL[0], loose = kind === 'ground' && (so === SOIL[1] || so === SOIL[2]);
  const c0 = water ? [0.82, 0.86, 0.86, 0.9] : dust ? so.d0 : [0.09, 0.085, 0.08, 0.92], c1 = water ? [0.9, 0.92, 0.92, 0] : dust ? so.d1 : [0.3, 0.28, 0.26, 0];
  if (loose) sandCurtain(p, s, so); else if (kind === 'ground') dustSkirt(p, 5 * s, Math.min(30, 6 + 5 * s), 5 * Math.sqrt(s), 4 + s);
  for (let i = 0; i < Math.min(70, 14 * s); i++) { rdir(_v); SMK.spawn({ x: p.x + _v.x * 1.5 * s, y: p.y + Math.abs(_v.y) * 2 * s + 1, z: p.z + _v.z * 1.5 * s, vx: _v.x * rr(2, 9) * s, vy: Math.abs(_v.y) * rr(3, 9) * s + 1.5, vz: _v.z * rr(2, 9) * s, life: rr(4, 9) * (0.8 + s * 0.3), s0: rr(2.5, 4.5) * s, s1: rr(9, 17) * s, c0, c1, tile: ri(0, 1), drag: 1.1, grav: -0.8, wind: 1 }); }
  const spk = kind === 'ground' ? [so.d0[0] * 0.42, so.d0[1] * 0.4, so.d0[2] * 0.38, 1] : [0.03, 0.03, 0.03, 1];
  for (let i = 0; i < 18 + 6 * s; i++) { rdir(_v); SMK.spawn({ x: p.x, y: p.y + 1, z: p.z, vx: _v.x * rr(8, 26) * Math.sqrt(s), vy: Math.abs(_v.y) * rr(10, 30) * Math.sqrt(s) + 4, vz: _v.z * rr(8, 26) * Math.sqrt(s), life: rr(1.5, 3.5), s0: rr(0.35, 0.9), c0: spk, tile: 3, drag: 0.3, grav: 9.8, rot: 0, vrot: 0 }); }
  if (water) waterBlast(p, s);
  if (false) for (let i = 0; i < 20 * s; i++) SMK.spawn({ x: p.x + rr(-2, 2) * s, y: 0.5, z: p.z + rr(-2, 2) * s, vx: rr(-3, 3) * s, vy: rr(14, 30) * Math.sqrt(s), vz: rr(-3, 3) * s, life: rr(1.6, 3), s0: rr(1.5, 3) * s, s1: rr(5, 9) * s, c0: [0.9, 0.93, 0.93, 0.85], c1: [0.95, 0.96, 0.96, 0], tile: ri(0, 1), drag: 0.6, grav: 9.8 });
  if (big) {
    const fb = take(FBALLS); BIG.push({ kind: 'fb', m: fb, p: p.clone(), t: 0, r: 4.6 * s, life: 1.3 + 0.3 * s, rise: 3 * s, cool: 1.0, smoke: 1.3 });
    const cc = dust ? [so.d0[0] * 0.85, so.d0[1] * 0.85, so.d0[2] * 0.85, 0.95] : [0.07, 0.065, 0.06, 0.95];
    for (let i = 0; i < Math.min(70, 11 * s); i++) { const a = rr(0, 6.283), rr0 = rr(0, 1.6) * s; SMK.spawn({ x: p.x + Math.cos(a) * rr0, y: p.y + rr(1, 6) * s, z: p.z + Math.sin(a) * rr0, vx: Math.cos(a) * rr(1, 4), vy: rr(12, 30) * Math.sqrt(s), vz: Math.sin(a) * rr(1, 4), life: rr(30, 60), s0: rr(2.5, 4) * s, s1: rr(18, 30) * s, c0: cc, c1: [0.55, 0.52, 0.48, 0], tile: ri(0, 1), drag: 0.9, grav: -0.7, wind: 1.2 }); }
    debrisBurst(p, Math.min(40, 8 * s), 18 + 6 * s, dust ? pick(so.deb) : 0x3a3632, 1, loose ? 0.15 : 0.6);
    dustSkirt(p, 12 * s, Math.min(80, 14 * s), 10 * s, 7 + s);
    WORLD.ignite(p.x, W.H(p.x, p.z) + 1, p.z, 0.6 * s, rr(25, 45) * s, null, { noFlame: s < 3, smolder: 300 });
    ripple(p, 18 * s, 0.004 * s); quake(p, 0.25 * s); WORLD.shockFront(p, 9 * s, 0.35 * s, 343, 5);
    if (s >= 3) screenFlash(p, 0.06 * s, 1.0);
  } else { WORLD.shockFront(p, 6, 0.12, 343, 3); ripple(p, 10, 0.002); }
  sfxBoom(d, s > 2.5, s);
}
// thermobaric: fuel cloud, then a huge lingering fireball rolling over the ground
function exThermo(p, s = 1) {
  if (p.y - W.H(p.x, p.z) < 3) digCrater(p, 0.9 * Math.pow(s, 1.1), 0.22, s);
  LIFE_M.blast(p, 10 * Math.pow(s, 1.3), s * 1.5);
  const d = camera.position.distanceTo(p);
  for (let i = 0; i < 18 * Math.sqrt(s); i++) { rdir(_v); SMK.spawn({ x: p.x, y: p.y + 1, z: p.z, vx: _v.x * rr(10, 30) * Math.sqrt(s), vy: Math.abs(_v.y) * 6 * Math.sqrt(s), vz: _v.z * rr(10, 30) * Math.sqrt(s), life: 0.5, s0: 3 * s, s1: 12 * s, c0: [0.75, 0.72, 0.66, 0.5], c1: [0.8, 0.78, 0.72, 0], tile: ri(0, 1), drag: 3 }); }
  QUEUE.push({ t: 0.18, fn: () => {
    flashLight(p, 900 * s); screenFlash(p, 0.08 * s, 1.4);
    const fb = take(FBALLS); BIG.push({ kind: 'fb', m: fb, p: p.clone(), t: 0, r: 5.5 * s, life: 2.6 + 0.4 * s, rise: 4 * s, cool: 1.8, smoke: 0.9 });
    for (let i = 0; i < Math.min(140, 40 * s); i++) { const a = rr(0, 6.283), sp = rr(6, 22) * Math.sqrt(s); ADD.spawn({ x: p.x + Math.cos(a) * s, y: W.H(p.x, p.z) + rr(0.5, 4) * Math.sqrt(s), z: p.z + Math.sin(a) * s, vx: Math.cos(a) * sp, vy: rr(1, 8) * Math.sqrt(s), vz: Math.sin(a) * sp, life: rr(1, 2.4), s0: rr(3, 6) * Math.sqrt(s), s1: rr(8, 16) * Math.sqrt(s), c0: [6.5, 2.8, 0.7, 1], c1: [1, 0.2, 0.03, 0], tile: 2, drag: 1.3, grav: -2 }); }
    for (let i = 0; i < Math.min(90, 26 * s); i++) { rdir(_v); SMK.spawn({ x: p.x + _v.x * 3 * s, y: p.y + Math.abs(_v.y) * 4 * s + 2, z: p.z + _v.z * 3 * s, vx: _v.x * rr(3, 10) * s, vy: rr(4, 12) * Math.sqrt(s), vz: _v.z * rr(3, 10) * s, life: rr(10, 22), s0: rr(5, 9) * s, s1: rr(18, 32) * s, c0: [0.06, 0.05, 0.045, 0.95], c1: [0.24, 0.22, 0.2, 0], tile: ri(0, 1), drag: 0.8, grav: -0.6, wind: 1 }); }
    dustSkirt(p, 20 * s, Math.min(120, 24 * s), 18 * Math.sqrt(s), 9 + s);
    debrisBurst(p, Math.min(46, 10 * s), 26 + 4 * s, 0x5a4a3c);
    if (s >= 3) { const sh = take(RINGS); BIG.push({ kind: 'ring', m: sh, p: p.clone(), t: 0, R: 60 * s, life: 2.4 }); }
    WORLD.ignite(p.x, W.H(p.x, p.z) + 2, p.z, 1.2 * Math.sqrt(s), 60 * s, null, { smolder: 400 });
    WORLD.shockFront(p, 14 * s, 0.6 * s, 360, 5); ripple(p, 30 * s, 0.006 * s); quake(p, 0.45 * s);
    sfxBoom(d, true, s * 1.6);
  } });
}
// nuclear: blinding flash, fireball, condensation cloud, shock front, base surge, mushroom that stays for minutes
function exNuke(p, Y) {
  { const R = 45 * Math.pow(Y, 0.33), D = 18 * Math.pow(Y, 0.33); if (W.deform && R >= 60) QUEUE.push({ t: 0.4, fn: () => W.deform(p.x, p.z, R, D) }); else digCrater(p, 28 * Math.pow(Y, 0.33), 0.32, 12); }
  LIFE_M.blast(p, WP_NUKE_R(Y) * 0.75, 6); if (S.battle) bNukeHit(p, WP_NUKE_R(Y));
  const d = camera.position.distanceTo(p), Rf = 55 * Math.pow(Y, 0.4), R = WP_NUKE_R(Y);
  setZoom(false);
  const fk = Math.max(0.6, screenFlash(p, 6, 4.5)); flashEl.style.opacity = '1';
  tintEl.style.opacity = '0';
  megaLight.position.set(p.x, p.y + Rf, p.z);
  const wet = W.hasWater && (depthAt(p.x, p.z) > 1 || coastDist(p.x, p.z) < R * 0.25), wk = !wet ? 0 : depthAt(p.x, p.z) > 1 ? 1 : 1 - coastDist(p.x, p.z) / (R * 0.25);
  mushroom(p, { Rf, R, Y, fk, H: 900 * Math.pow(Y, 0.3), tau: 18 * Math.pow(Y, 0.1), ft: 1, tint: true, light: 1, col: wk > 0.5 ? [0.8, 0.82, 0.84] : [0.5, 0.43, 0.36], scol: wk > 0.5 ? [0.9, 0.92, 0.94] : undefined });
  if (wet) { const A0 = 6 * Math.sqrt(Y) * Math.max(0.2, wk), w = addWave(p.x, p.z, A0, 60 * Math.pow(Y, 0.33), 120 * Math.pow(Y, 0.25)); w.big = true; QUEUE.push({ t: 2, fn: () => toast(`Tsunami: onda iniziale di ${Math.round(A0)} m`, 'bad', 5000) }); waterBlast(p, Math.min(30, 4 * Math.pow(Y, 0.4))); }
  const wl = take(WILSON); BIG.push({ kind: 'wilson', m: wl, p: p.clone(), t: 0, R: Rf * 3.2, life: 3.2 });
  const rg = take(RINGS); BIG.push({ kind: 'ring', m: rg, p: p.clone(), t: 0, R: R * 1.4, life: 4.5 });
  WORLD.shockFront(p, R * 0.5, 3 + Y * 0.08, 420, 3.2); ripple(p, R, 0.03, 420); quake(p, 2.5 + Y * 0.05);
  QUEUE.push({ t: 0.06, fn: () => WORLD.thermal(p, R * 0.95) });
  WORLD.megaBlast(p, R, { speed: 420, power: 6 });
  for (const v of S.vehicles) if (v.alive && !v.hidden && Math.hypot(v.pos.x - p.x, v.pos.z - p.z) < R * 0.9) QUEUE.push({ t: Math.hypot(v.pos.x - p.x, v.pos.z - p.z) / 420, fn: () => { if (v.alive) v.destroy(true); } });
  for (let i = 0; i < 200; i++) { rdir(_v); ADD.spawn({ x: p.x, y: p.y + Rf * 0.5, z: p.z, vx: _v.x * rr(60, 200) * Math.sqrt(Y), vy: Math.abs(_v.y) * rr(60, 180) * Math.sqrt(Y) + 30, vz: _v.z * rr(60, 200) * Math.sqrt(Y), life: rr(2.5, 6), s0: rr(3, 7) * Math.sqrt(Y), s1: 1, c0: [10, 6, 2, 1], c1: [3, 0.7, 0.1, 0], tile: 3, drag: 0.25, grav: 9.8 }); }
  sfxNuke(d, Y);
}
const WP_NUKE_R = (Y) => 420 * Math.pow(Y, 0.33);
function mushroom(p, o) {
  const B = Object.assign({ kind: 'nuke', m: take(FBALLS), p: p.clone(), t: 0, cap: take(CAPS), stem: take(STEMS), surge: take(SURGES), wind: new V3(rr(-1, 1), 0, rr(-1, 1)).normalize().multiplyScalar(rr(2, 5)), Y: 0.05, fk: 0.2, ft: 0.3, tint: false, light: 0 }, o);
  for (const mm of [B.cap, B.stem]) mm.material.uniforms.uC.value.setRGB(...B.col);
  B.surge.material.uniforms.uC.value.setRGB(...(B.scol || [0.64, 0.58, 0.5])); BIG.push(B); return B;
}
function digCrater(p, R, dk, s) {
  if (S.noDig === p) return; // a penetrating bomb leaves its own hole, not a bowl
  if (p.y - W.H(p.x, p.z) > 2.5 || (W.hasWater && W.H(p.x, p.z) < 0.2)) return;
  const c = MK.crater(p.x, p.z, R, R * dk * rr(0.85, 1.15), 1); if (!c) return;
  for (let i = 0; i < Math.min(40, 6 + R * 3); i++) { rdir(_v); _v.y = Math.abs(_v.y) * 2 + 0.6; _v.normalize(); const sz = rr(0.08, 0.3) * Math.min(3, 0.6 + R * 0.15); WORLD.spawnDebris(new V3(p.x + _v.x * R * 0.4, W.H0(p.x, p.z) + 0.3, p.z + _v.z * R * 0.4), new V3(sz, sz * 0.7, sz), _v.clone().multiplyScalar(rr(6, 16) * Math.sqrt(Math.min(s, 6))), new V3(rr(-6, 6), rr(-6, 6), rr(-6, 6)), new THREE.Color(pick(soilAt(p).deb))); }
  if (S.mode === 'play') SVC.roadBlock(p.x, p.z, R, 'crater', c);
}
function exCluster(p) {
  const n = 36; toast('Grappolo aperto: 36 submunizioni', '');
  for (let i = 0; i < n; i++) { const a = rr(0, 6.283), r = Math.sqrt(rnd()) * 70, q = new V3(p.x + Math.cos(a) * r * 1.4, 0, p.z + Math.sin(a) * r); q.y = W.H(q.x, q.z) + 0.5; QUEUE.push({ t: rr(0.05, 1.6), fn: () => { const hb = WORLD.hitWorld(q.x, q.y + 6, q.z); const hp = hb ? q.clone().setY(q.y + 6) : q; exHE(hp, 0.75, hb ? 'bld' : 'ground'); WORLD.blast(hp, 3.4, { power: 0.8 }); for (const v of S.vehicles) if (v.alive && !v.hidden && v.pos.distanceTo(hp) < 6) v.destroy(); } }); }
}
function updateBig(dt) {
  for (let i = BIG.length - 1; i >= 0; i--) {
    const B = BIG[i]; B.t += dt; const t = B.t, m = B.m, u = m.material.uniforms;
    if (B.kind === 'fb') {
      m.visible = true; const k = t / B.life, r = B.r * (0.4 + 0.75 * (1 - Math.exp(-t * 6)) + 0.25 * k);
      m.scale.set(r, r * 0.9, r); m.position.set(B.p.x, B.p.y + r * 0.45 + t * B.rise, B.p.z);
      u.uT.value = t * 1.6; u.uAge.value = Math.pow(k, B.cool); u.uSmoke.value = clamp((k - 0.25) * B.smoke * 1.4, 0, 1); u.uI.value = k < 0.7 ? 1 : Math.max(0, 1 - (k - 0.7) / 0.3); if (u.uK) u.uK.value = CINE.on ? 0.12 + 0.88 * sstep(0.05, 0.6, k) : 1; /* filmed close, the white-hot core is exposed for: it reads orange, as on film */ u.uSeed.value = B.seed ??= rr(0, 50);
      if (k >= 1) { m.visible = false; BIG.splice(i, 1); }
    } else if (B.kind === 'ring') {
      m.visible = true; m.position.copy(B.p); m.scale.setScalar(Math.max(1, B.R * (1 - Math.exp(-t * 0.9)))); u.uI.value = Math.max(0, 1 - t / B.life) * (S.M.env.stars ? 0.35 : 0.3);
      if (t > B.life) { m.visible = false; BIG.splice(i, 1); }
    } else if (B.kind === 'wilson') {
      m.visible = true; m.position.copy(B.p); m.scale.setScalar(B.R * (0.5 + 0.6 * sstep(0, 1.2, t))); u.uI.value = t < 0.3 ? t / 0.3 * 0.55 : Math.max(0, 0.55 * (1 - (t - 0.3) / (B.life - 0.3)));
      if (t > B.life) { m.visible = false; BIG.splice(i, 1); }
    } else if (B.kind === 'nuke') {
      const Rf = B.Rf, Y = B.Y, grow = 1 - Math.exp(-t * (2.5 / Math.pow(Math.max(Y, 0.3), 0.25)));
      const Hmax = B.H, tau = B.tau, gy = W.H(B.p.x, B.p.z), ft = t / B.ft;
      const drift = _v3.copy(B.wind).multiplyScalar(Math.max(0, t - 20));
      const cy = B.p.y + Rf * 0.6 + Hmax * (1 - Math.exp(-t / tau)), rise = Hmax / tau * Math.exp(-t / tau);
      const r = Rf * (0.3 + 0.9 * grow) * (1 + 0.01 * Math.min(t, 30));
      const rc = Rf * (0.9 + 2.3 * (1 - Math.exp(-t / 28))) * (1 + Math.max(0, t - 60) * 0.004);
      B.cy = cy; B.cr = r;
      m.visible = ft < 40; m.scale.set(r, r * 0.88, r); m.position.set(B.p.x + drift.x * 0.5, cy, B.p.z + drift.z * 0.5);
      u.uT.value = t * 0.5; u.uAge.value = clamp(ft / 22, 0, 0.92); u.uSmoke.value = clamp((ft - 7) / 20, 0, 0.8); u.uI.value = ft < 26 ? 1 : Math.max(0, 1 - (ft - 26) / 12); u.uSeed.value = 7.3;
      if (B.light) { megaLight.intensity = 60000 * Math.sqrt(Y) * Math.exp(-t * 0.35) * Math.min(1, t * 10); megaLight.position.set(B.p.x, cy, B.p.z); }
      if (B.tint) { const tint = t < 1.0 ? t : Math.max(0, 1 - (t - 1) / 14); tintEl.style.opacity = (0.62 * B.fk * tint).toFixed(3); }
      const fade = t < 150 ? 1 : Math.max(0, 1 - (t - 150) / 90), glow = (clamp(1.4 - ft / 14, 0, 1.4) + 0.12 * Math.exp(-ft / 25)) * (B.glowK ?? 1);
      // cap: rolling toroidal cloud that keeps growing while the fireball cools inside it
      const cap = B.cap; cap.visible = ft > 2.5 && fade > 0; const ck = clamp((ft - 2.5) / 6, 0, 1);
      cap.position.set(B.p.x + drift.x, cy + rc * 0.08, B.p.z + drift.z); cap.scale.set(rc * 1.25, rc * 0.62, rc * 1.25);
      const cu = cap.material.uniforms; cu.uConcave.value = 1; cu.uDisp.value = 0.22; cu.uFreq.value = 2.4; litVol(cap, 0.97 * ck * fade, glow);
      // stem pulled up from the ground
      const st = B.stem; st.visible = !!B.light && ft > 3 && fade > 0; const sk = clamp((ft - 3) / 8, 0, 1), sh = Math.max(10, cy - gy - rc * 0.35);
      st.position.set(B.p.x + drift.x * 0.3, gy, B.p.z + drift.z * 0.3); const sw = Rf * 1.05 * (0.6 + 0.4 * sk) * (1 + t * 0.004); st.scale.set(sw, sh * sk, sw);
      const su0 = st.material.uniforms; su0.uDisp.value = 0.18; su0.uFreq.value = 1.6; litVol(st, 0.92 * sk * fade, glow * 0.25);
      // base surge rolling outward over the ground
      const sg = B.surge; sg.visible = !!B.light && t > 0.6 && fade > 0; const Rs = B.R * 1.15 * (1 - Math.exp(-(t - 0.6) / 7)) + Rf;
      sg.position.set(B.p.x, gy + Rf * 0.3, B.p.z); sg.scale.set(Rs, Rf * (0.8 + 0.9 * clamp(t / 20, 0, 1)), Rs);
      const camR = Math.hypot(camera.position.x - B.p.x, camera.position.z - B.p.z), inside = clamp((Math.abs(camR - Rs) - Rs * 0.18) / (Rs * 0.12), 0, 1);
      if (inside < 0.6 && !B.engulf) { B.engulf = true; WORLD.STATE.haze = Math.min(1.6, WORLD.STATE.haze + 0.5); }
      const sgu = sg.material.uniforms; sgu.uDisp.value = 0.25; sgu.uFreq.value = 5; litVol(sg, clamp(t - 0.6, 0, 1) * (B.light ? 0.85 : 0.5) * (t < 70 ? 1 : Math.max(0, 1 - (t - 70) / 50)) * fade * inside, 0);
      if (t < 30) {
        const k = 1 - t / 30, budget = clamp(SMK.free() / 1500, 0.25, 1);
        if (B.light && t > tau * 0.7) for (let q = 0; q < 4 * budget; q++) { // toroidal cap detail
          const a = rr(0, 6.283), rr2 = rc * rr(0.7, 1.2), tang = new V3(-Math.sin(a), 0, Math.cos(a));
          SMK.spawn({ x: B.p.x + Math.cos(a) * rr2, y: cy + rr(-0.35, 0.25) * rc * 0.6, z: B.p.z + Math.sin(a) * rr2, vx: Math.cos(a) * rr(4, 12) + tang.x * 4, vy: rise, vz: Math.sin(a) * rr(4, 12) + tang.z * 4, life: rr(90, 200), s0: rc * rr(0.3, 0.5), s1: rc * rr(0.6, 0.9), c0: [0.5 * rr(0.7, 1), 0.43 * rr(0.7, 1), 0.36 * rr(0.7, 1), 0.9], c1: [0.42, 0.38, 0.34, 0], tile: ri(0, 1), drag: 0, grav: 0, wind: 0.5 });
        }
        if (ft < 8) for (let q = 0; q < 3; q++) ADD.spawn({ x: B.p.x + rr(-0.7, 0.7) * r, y: cy + rr(-0.5, 0.4) * r, z: B.p.z + rr(-0.7, 0.7) * r, vy: rr(5, 20), life: rr(1, 2.5), s0: r * 0.5, s1: r * 0.25, c0: [6, 2.2, 0.5, 0.9 * k], c1: [1, 0.2, 0, 0], tile: 2, drag: 0.5 });
        if (B.light && t < 10) { const ring = Math.min(B.R * 1.2, t * 420); for (let q = 0; q < 8 * budget; q++) { const a = rr(0, 6.283), rq = ring * rr(0.55, 1.05), x = B.p.x + Math.cos(a) * rq, z = B.p.z + Math.sin(a) * rq; SMK.spawn({ x, y: W.H(x, z) + rr(2, 20), z, vx: Math.cos(a) * rr(40, 90), vy: rr(5, 25), vz: Math.sin(a) * rr(40, 90), life: rr(25, 70), s0: Rf * 0.3, s1: Rf * rr(0.8, 1.4), c0: [0.66, 0.58, 0.47, 0.8], c1: [0.7, 0.64, 0.56, 0], tile: ri(0, 1), drag: 0.9, wind: 1 }); } }
      }
      if (t > 240) { m.visible = cap.visible = st.visible = sg.visible = false; if (B.light) megaLight.intensity = 0; if (B.tint) tintEl.style.opacity = '0'; BIG.splice(i, 1); }
    }
  }
}
// kept for the fuel depot and the night ballistic rocket
function megaExplosion(p, scale = 1) {
  exThermo(p, 3 * scale); QUEUE.push({ t: 0.2, fn: () => { const fb = take(FBALLS); BIG.push({ kind: 'fb', m: fb, p: p.clone(), t: 0, r: 50 * scale, life: 7, rise: 9 * scale, cool: 0.9, smoke: 1.1 }); mushroom(p, { Rf: 34 * scale, R: 260 * scale, H: 320 * scale, tau: 10, ft: 0.3, col: [0.16, 0.13, 0.11], glowK: 1.2 }); const rg = take(RINGS); BIG.push({ kind: 'ring', m: rg, p: p.clone(), t: 0, R: 700 * scale, life: 3 }); tintEl.style.opacity = '0.4'; setTimeout(() => { tintEl.style.opacity = '0'; }, 6000); } });
  setZoom(false);
  screenFlash(p, 2, 3.2);
  for (const v of S.vehicles) if (v.alive && !v.hidden && Math.hypot(v.pos.x - p.x, v.pos.z - p.z) < Math.min(420 * scale, 520)) v.destroy(true);
  WORLD.megaBlast(p, 430 * scale, { power: 4 }); WORLD.shockFront(p, 200 * scale, 2.5, 343, 3); LIFE_M.blast(p, 110 * scale, 4); ripple(p, 400 * scale, 0.02); quake(p, 1.6);
  sfxBoom(camera.position.distanceTo(p), true, 8);
}

/* ======================= arsenal ======================= */
const WEAPONS = {
  tow: { short: 'TOW', name: 'TOW anticarro', kind: 'wire', R: 4.4, power: 1, fx: 'he', s: 1, speed: 198 },
  towtb: { short: 'TOW-TB', name: 'TOW termobarico', kind: 'wire', R: 10, power: 1.8, fx: 'thermo', s: 1, speed: 190 },
  cruise: { short: 'CRUISE', name: 'Missile da crociera 450 kg', kind: 'strike', path: 'cruise', R: 24, power: 3, fx: 'he', s: 3, eta: 0 },
  cluster: { short: 'GRAPPOLO', name: 'Bomba a grappolo', kind: 'strike', path: 'drop', R: 4, power: 1, fx: 'cluster', s: 1 },
  srbm: { short: 'BALISTICO', name: 'Missile balistico 1 t', kind: 'strike', path: 'ballistic', R: 48, power: 5, fx: 'he', s: 5.5 },
  foab: { short: 'FOAB', name: 'Bomba termobarica 7 t', kind: 'strike', path: 'drop', R: 110, power: 8, fx: 'thermo', s: 7 },
  nuke1: { short: 'NUCL. 1 kt', name: 'Nucleare tattica 1 kt', kind: 'strike', path: 'ballistic', R: WP_NUKE_R(1), power: 12, fx: 'nuke', Y: 1 },
  nuke2: { short: 'NUCL. 50 kt', name: 'Nucleare strategica 50 kt', kind: 'strike', path: 'ballistic', R: WP_NUKE_R(50), power: 20, fx: 'nuke', Y: 50 },
};
const ARSENAL = { fiume: { tow: 14, towtb: 3, cruise: 2 }, valle: { tow: 12, towtb: 2, cluster: 1 } };
// drifting veils of haze and dust far out in the landscape: the air visibly moves
function ambientHaze(dt) {
  if (S.mode !== 'play' || !scene.fog || POST.vision === 2) return; const k = S.weatherNow;
  if (k === 'pioggia' || k === 'temporale') return;
  if ((S.hazeT = (S.hazeT || 0) - dt) > 0) return; S.hazeT = Q.level === 'bassa' ? 1.6 : 0.7;
  camera.getWorldDirection(_A); const a = Math.atan2(_A.z, _A.x) + rr(-0.5, 0.5), d = rr(180, 1800), x = camera.position.x + Math.cos(a) * d, z = camera.position.z + Math.sin(a) * d, gy = W.H(x, z);
  if (W.hasWater && gy < 0.3 && rnd() < 0.5) return;
  const dusty = S.M.theme === 'africa' || S.M.theme === 'arab' || S.M.id === 'fronte', c = scene.fog.color, f = dusty ? [0.72, 0.62, 0.48] : [c.r * 1.05, c.g * 1.05, c.b * 1.05], w = WEATHER.wind, s = rr(35, 110) * (k === 'nebbia' ? 1.6 : 1);
  SMK.spawn({ x, y: gy + s * 0.25, z, vx: w.x * rr(1.5, 3.5), vy: rr(-0.05, 0.15), vz: w.z * rr(1.5, 3.5), life: rr(45, 80), s0: s * 0.7, s1: s, c0: [f[0], f[1], f[2], dusty ? 0.11 : 0.075], c1: [f[0], f[1], f[2], 0], tile: ri(0, 1), drag: 0.1, wind: 0.2 });
}
try { LIFE.blood = localStorage.getItem('filoguidato.blood') !== '0'; } catch (_) {}
// blood: a fine red mist and a few droplets where a person is hit, a pool that spreads under the body
function bloodMist(x, y, z, k, dx = 0, dz = 0) {
  if (!LIFE.blood) return; const n = Math.round(3 + 6 * k);
  for (let i = 0; i < n; i++) SMK.spawn({ x, y, z, vx: dx * rr(0.5, 2.5) + rr(-0.7, 0.7), vy: rr(-0.2, 0.9), vz: dz * rr(0.5, 2.5) + rr(-0.7, 0.7), life: rr(0.35, 0.9), s0: 0.12 + 0.15 * k, s1: rr(0.5, 0.9) * (0.6 + k), c0: [0.36, 0.02, 0.02, 0.55], c1: [0.3, 0.03, 0.02, 0], drag: 2.5 });
  for (let i = 0; i < 2 + 6 * k; i++) SMK.spawn({ x, y, z, vx: dx * rr(1, 4) + rr(-1.5, 1.5), vy: rr(0.5, 3), vz: dz * rr(1, 4) + rr(-1.5, 1.5), life: rr(0.4, 0.8), s0: 0.05, s1: 0.04, c0: [0.3, 0.015, 0.01, 0.9], c1: [0.25, 0.01, 0.01, 0.6], grav: 9.8 });
}
LIFE.onBlood = (kind, x, y, z, k, dx, dz) => {
  if (!LIFE.blood) return;
  if (kind === 'pool') MK.bloodPool(x, y, z, 1.2 + 1.3 * k, rr(12, 30) * (0.6 + k), kind === 'pool' ? rr(0.6, 1.6) : 0);
  else if (kind === 'mist') { bloodMist(x, y, z, k, dx, dz); if (k > 0.6 && rnd() < 0.7) for (let i = 0; i < 1; i++) { const a = rr(0, 6.28), r = rr(0.5, 1.6); MK.bloodPool(x + Math.cos(a) * r + (dx || 0) * 1.2, LIFE.gy(x, z), z + Math.sin(a) * r + (dz || 0) * 1.2, rr(0.35, 0.7), 0.4, 0); } }
  else if (kind === 'drop') SMK.spawn({ x, y, z, vx: rr(-0.5, 0.5), vy: rr(-0.5, 0.5), vz: rr(-0.5, 0.5), life: 0.5, s0: 0.09, s1: 0.25, c0: [0.32, 0.02, 0.02, 0.45], c1: [0.3, 0.02, 0.02, 0], drag: 2 });
};
LIFE.onCarVictims = (c, n, dead) => { if (S.mode !== 'play' || !n) return; S.carVict = (S.carVict || 0) + n; if (!S.carVictP) { S.carVictP = true; QUEUE.push({ t: 0.8, fn: () => { const k = S.carVict; S.carVict = 0; S.carVictP = false; if (k) toast(`Veicoli civili colpiti: ${k} ${k === 1 ? 'vittima' : 'vittime'} a bordo`, 'bad'); } }); } hud(); };
// reconnaissance aircraft: orbits the area under the crosshair and marks the soldiers its crew spots
function reconAvail() { return S.free ? Infinity : (S.reconBase || 0) + (CAR.C.inv.recon || 0); }
function renderRecon() { const b = $('#rcn'); if (!b) return; queueMicrotask(layoutZcol); const ok = S.mode === 'play' && S.M && S.M.weapon !== 'ballistic'; b.hidden = !ok; if (!ok) return; const n = reconAvail(); $('#rcnn').textContent = n === Infinity ? '∞' : n; b.classList.toggle('busy', !!S.reconOn); b.disabled = !(n > 0) || !!S.reconOn; }
function startRecon() {
  if (S.mode !== 'play' || S.reconOn || !(reconAvail() > 0)) return; auInit();
  let T = strikeTarget(); if (!T) { camera.getWorldDirection(_A); _A.y = 0; _A.normalize(); T = camera.position.clone().addScaledVector(_A, 900); T.y = W.H(T.x, T.z); }
  if (!S.free) { if (S.reconBase > 0) S.reconBase--; else { CAR.C.inv.recon = Math.max(0, (CAR.C.inv.recon || 0) - 1); CAR.save(); } }
  S.reconOn = { found: 0, x: T.x, z: T.z }; callRecon(T); toast('Ricognizione aerea in arrivo sulla zona inquadrata', 'good'); renderRecon();
}
AIRT.onRecon = (a, done) => {
  if (!S.reconOn) return;
  if (!done) { S.reconOn.found += LIFE_M.reconSweep(S.reconOn.x, S.reconOn.z, 850, 0.18); return; }
  const f = S.reconOn.found; S.reconOn = null; toast(f ? `Ricognizione completata: ${f} nemici individuati e marcati` : 'Ricognizione completata: nessun nemico in zona', f ? 'good' : ''); renderRecon();
};
AIRT.onDown = (a, ground) => {
  if (S.mode !== 'play') return; const T = a.T;
  if (T.civ) { LIFE.stats.civDead += T.souls; toast(`${a.kind === 'airliner' ? 'Aereo di linea' : a.kind === 'cessna' ? 'Aereo da turismo' : 'Elicottero civile'} abbattuto: ${T.souls} vittime civili`, 'bad'); }
  else { LIFE.stats.enemiesDead += T.souls; S.score += 800; toast(a.kind === 'jet' ? 'Caccia nemico abbattuto  +800' : 'Elicottero militare abbattuto  +800', 'good'); hitMarker(); }
  explode(a.p.clone(), a.kind === 'airliner' ? 2.2 : 1.4, 'veh'); hud();
};
AIRT.onCrash = (a) => {
  const p = a.p.clone(), big = a.kind === 'airliner' ? 1 : 0;
  exHE(p, big ? 3.2 : 1.6, 'ground'); WORLD.detonate(p, big ? 26 : 9, big ? 3 : 1.2); LIFE_M.blast(p, big ? 45 : 14, big ? 2 : 1);
  WORLD.ignite(p.x, p.y + 1, p.z, big ? 3 : 1.2, rr(120, 300)); if (S.mode === 'play') digCrater(p, big ? 9 : 3.5);
};
function smokeScreen(p, R) { // white phosphorus-free smoke: a thick drifting wall that blinds the riflemen behind it
  const n = Math.round(R * 1.1), q = p.clone();
  for (let w = 0; w < 4; w++) QUEUE.push({ t: w * 0.9, fn: () => { for (let i = 0; i < n; i++) { const a = rnd() * 6.283, r = Math.sqrt(rnd()) * R * 0.75; SMK.spawn({ x: q.x + Math.cos(a) * r, y: q.y + rr(0.5, 4), z: q.z + Math.sin(a) * r, vx: Math.cos(a) * rr(0.2, 1.0), vy: rr(0.15, 0.7), vz: Math.sin(a) * rr(0.2, 1.0), life: rr(55, 85), s0: R * 0.22, s1: R * rr(0.75, 1.05), c0: [0.88, 0.88, 0.87, 0.97], c1: [0.82, 0.82, 0.82, 0], tile: ri(0, 1), drag: 0.6, wind: 0.45 }); } } });
  LIFE_M.smoke(p.x, p.z, R, 65); click(300, 0.08, 0.3);
}
function bunkerBuster(p) {
  let best = null, bd = 18; for (const b of WORLD.LISTS().BLD) { if (b.st === 'gone') continue; const d = Math.hypot(Math.max(0, Math.abs(p.x - b.x) - b.w / 2), Math.max(0, Math.abs(p.z - b.z) - b.d / 2)); if (d < bd) { bd = d; best = b; } }
  if (!best) return; const b = best;
  for (const f of [0.15, 0.45, 0.75]) QUEUE.push({ t: 0.25 + f * 0.5, fn: () => WORLD.detonate(new V3(b.x, b.y + b.h * f, b.z), Math.max(b.w, b.d) * 0.75, 6) });
}
const penOf = (wp) => (wp && (wp.penM || (wp.pen ? 12 : 0))) || 0;
const hallShort = (h) => h.short || 'Sala ' + h.name.split(' ').pop();
const hallsAlive = () => ((S.info && S.info.halls) || []).filter((h) => h.hp > 0);
function hallDmg(wp, h, x, ey, z, pen) { // a penetrating bomb goes off inside the void it reaches; a surface nuclear burst loses most of its punch going down into rock
  const nuke = wp.fx === 'nuke'; if (!nuke && !pen && (wp.power || 1) < (h.minPow || 0)) return 0;
  const reach = nuke ? WP_NUKE_R(wp.Y) * (pen ? 0.4 : 0.22) : (wp.R || 5) * (pen ? 0.9 : 0.25), dy = pen ? Math.max(ey, h.y) - h.y : (h.y - ey) * (nuke ? 3 : 1);
  const d = Math.hypot(h.x - x, dy, h.z - z), lim = h.R + reach; if (d >= lim) return 0;
  return 110 * Math.pow(1 - d / lim, 0.6) * clamp((wp.power || 1) / 3.5, 0.4, 2.5) * (pen ? (h.penBonus || 1) : (h.hard || 1)); }
function boreAt(x, z) { return (S.bores || []).find((b) => Math.hypot(b.x - x, b.z - z) < 14); }
function hallPredict(wp, x, z) { // what a penetrating bomb dropped here would do to the nearest live hall
  const HL = hallsAlive(); if (!HL.length || !wp) return null;
  const surf = W.H(x, z), bore = penOf(wp) ? boreAt(x, z) : null, pen = penOf(wp) + (bore ? bore.d * 0.75 : 0), ey = surf - pen; let best = null;
  for (const h of HL) { const dmg = hallDmg(wp, h, x, ey, z, pen), hd = Math.hypot(h.x - x, h.z - z); if (!best || dmg > best.dmg || (dmg === best.dmg && hd < best.hd)) best = { h, dmg, hd, pen, bore, depth: surf - h.y }; }
  return best; }
function penSnap(wp, x, z) { // penetrating bombs lock onto an earlier hole or a hall nearby; heavy strikes lock onto shelters and silos
  if (!wp || wp.kind !== 'strike' || wp.salvo || wp.path === 'oreshnik' || wp.path === 'jav') return null; const pen = penOf(wp) > 0;
  const HL = hallsAlive().filter((h) => pen || wp.fx === 'nuke' || (h.snapAll && (wp.power || 1) >= (h.minPow || 0))); if (!HL.length) return null;
  let best = null, bd = 35; if (pen) for (const b of S.bores || []) { if (!HL.some((h) => Math.hypot(h.x - b.x, h.z - b.z) < h.R + 25)) continue; const d = Math.hypot(b.x - x, b.z - z); if (d < bd) { bd = d; best = { x: b.x, z: b.z, bore: b }; } }
  if (best) return best; bd = 70; for (const h of HL) { const d = Math.hypot(h.x - x, h.z - z); if (d < bd) { bd = d; best = { x: h.x, z: h.z, hall: h }; } } return best; }
function hallHit(wp, p) {
  const HL = S.info && S.info.halls; if (!HL || !HL.length || S.mode !== 'play') return;
  const surf = W.H(p.x, p.z); let pen = penOf(wp);
  if (pen) { S.bores ||= []; const bore = boreAt(p.x, p.z); if (bore) { pen += bore.d * 0.75; bore.d = Math.max(bore.d, pen); } else S.bores.push({ x: p.x, z: p.z, d: pen }); }
  const ey = Math.min(p.y, surf) - pen; let hit = false, near = null;
  for (const h of HL) { if (h.hp <= 0) continue; const hd = Math.hypot(h.x - p.x, h.z - p.z); if (!near || hd < near.hd) near = { h, hd };
    const b = h.prop && h.prop.box, onIt = b && p.x > b.x0 - 2 && p.x < b.x1 + 2 && p.z > b.z0 - 2 && p.z < b.z1 + 2 && p.y < b.y1 + 3; // a direct hit on the structure counts as a hit on its centre
    const dm = hallDmg(wp, h, onIt ? h.x : p.x, ey, onIt ? h.z : p.z, pen); if (!dm) continue; hit = true; h.hp -= dm;
    if (h.hp <= 0) hallDestroyed(h); else toast(`${hallShort(h)} ${h.fem === false ? 'colpito' : 'colpita'}: integrità ${Math.max(1, Math.round(h.hp))}%${pen ? ' · sgancia ancora nello stesso foro' : ''}`, 'good', 4500); }
  if (!hit && near && near.hd < (wp.fx === 'nuke' ? 900 : 300)) { const h = near.h, depth = Math.round(surf - h.y);
    if (near.hd > h.R + 25 && wp.fx !== 'nuke') { if (pen || h.snapAll) toast(`Fuori bersaglio: ${hallShort(h)} è a ${Math.round(near.hd)} m da qui`, 'bad', 4000); }
    else if (wp.fx === 'nuke' && !pen) toast(`L’esplosione in superficie non basta: ${hallShort(h)} è sotto ${depth} m di roccia. Serve una bomba che penetri prima di esplodere`, 'bad', 6000);
    else if (pen) { let d = pen, n = 0; while (d < depth - 12 && n < 12) { d = penOf(wp) + d * 0.75; n++; }
      toast(n > 4 ? `Arrivata a ${Math.round(pen)} m, ${hallShort(h)} è a ${depth} m: servirebbero altre ${n} bombe nello stesso foro. Serve un’arma più potente` : `Arrivata a ${Math.round(pen)} m, la sala è a ${depth} m: sgancia ancora nello stesso foro, ogni bomba scava più a fondo`, 'bad', 5500); }
    else if ((wp.power || 1) < (h.minPow || 0)) toast(`Troppo debole per il ${h.note || 'cemento armato'}: servono ${h.need || 'armi più pesanti'}`, 'bad', 5000); }
}
function penHole(wp, p) { // the entry hole of a penetrating bomb; the collapse inside pushes dust back out, then smoke from what burns down there
  const s = wp.s || 2.6, pen = penOf(wp), g = (S.bores || []).find((b) => Math.hypot(b.x - p.x, b.z - p.z) < 14), f = 0.55 + 0.45 * Math.min(1, pen / 30);
  const near = ((S.info && S.info.halls) || []).find((h) => Math.hypot(h.x - p.x, h.z - p.z) < h.R + 25), R = (4 + 1.7 * s) * f;
  const b = MK.bore(p.x, p.z, { R, D: R * 0.42, rs: (0.8 + 0.36 * s) * f, d: g ? g.d : pen * 0.8, heat: near ? 1 : 0.35, conc: !!(near && near.cover <= 12) }); if (!b) return;
  const top = (W.H0 || W.H)(b.x, b.z);
  for (let i = 0; i < 7; i++) QUEUE.push({ t: 1.2 + i * 0.9 + rr(0, 0.5), fn: () => { for (let j = 0; j < 4; j++) SMK.spawn({ x: b.x + rr(-1, 1) * b.rs, y: top - 1, z: b.z + rr(-1, 1) * b.rs, vx: rr(-1.5, 1.5), vy: rr(5, 12), vz: rr(-1.5, 1.5), drag: 0.6, life: rr(6, 12), s0: b.rs * 1.2, s1: b.rs * rr(4, 7), c0: [0.5, 0.45, 0.39, 0.75], c1: [0.62, 0.58, 0.52, 0], tile: ri(0, 1) }); } });
  if (near) QUEUE.push({ t: 3, fn: () => WORLD.ignite(b.x, top - Math.min(b.D + 5, 12), b.z, Math.min(1.6, 0.5 + b.rs * 0.3), rr(60, 140), null) });
}
function sinkHoles(h) { // the hall gives way and the ground above it caves in around every hole drilled into it
  for (const b of MK.BORES.filter((b) => Math.hypot(b.x - h.x, b.z - h.z) < h.R + 30)) QUEUE.push({ t: rr(1.2, 2.4), fn: () => {
    const top = (W.H0 || W.H)(b.x, b.z), c = new V3(b.x, top, b.z); MK.bore(b.x, b.z, { sink: true }); quake(c, 0.6); sfxBoom(camera.position.distanceTo(c), true, 1.6);
    for (let i = 0; i < 26; i++) SMK.spawn({ x: b.x + rr(-1, 1) * b.R * 0.6, y: top - 2, z: b.z + rr(-1, 1) * b.R * 0.6, vx: rr(-3, 3), vy: rr(6, 22), vz: rr(-3, 3), drag: 0.45, life: rr(14, 30), s0: b.R * 0.25, s1: b.R * rr(0.8, 1.6), c0: [0.46, 0.41, 0.36, 0.85], c1: [0.6, 0.56, 0.5, 0], tile: ri(0, 1) });
    for (let i = 0; i < 18; i++) { rdir(_v); _v.y = Math.abs(_v.y) * 1.5 + 0.3; _v.normalize(); const sz = rr(0.4, 1.4); WORLD.spawnDebris(new V3(b.x + _v.x * b.R * 0.5, top + 0.4, b.z + _v.z * b.R * 0.5), new V3(sz, sz * 0.6, sz), _v.clone().multiplyScalar(rr(4, 10)), new V3(rr(-3, 3), rr(-3, 3), rr(-3, 3)), new THREE.Color(0x6b6155)); }
    WORLD.ignite(b.x, top - Math.min(b.D + 6, 16), b.z, 2.2, rr(200, 400), null); } });
}
function hallDestroyed(h) { // the hall gives way: fire and smoke burst out of the tunnels and the ventilation shafts
  S.score += 5000; toast(`${h.name} ${h.fem === false ? 'distrutto' : 'distrutta'}  +5000`, 'good'); hitMarker(); quake(h, 0.8); hud();
  if (h.prop) { const p = h.prop, c = new V3(p.x, W.H(p.x, p.z) + 3, p.z); p.hp = 1; QUEUE.push({ t: 0.15, fn: () => { WORLD.detonate(c, h.kind === 'silo' ? 26 : 30, 5); exHE(c, h.kind === 'silo' ? 3.2 : 2.6, 'bld'); WORLD.ignite(c.x, c.y, c.z, h.kind === 'silo' ? 2.4 : 2, rr(240, 420), null);
      for (let i = 0; i < 16; i++) SMK.spawn({ x: c.x + rr(-6, 6), y: c.y + rr(0, 6), z: c.z + rr(-6, 6), vx: rr(-3, 3), vy: rr(10, h.kind === 'silo' ? 34 : 18), vz: rr(-3, 3), drag: 0.45, life: rr(30, 70), s0: 6, s1: rr(30, 60), c0: [0.14, 0.12, 0.1, 0.85], c1: [0.4, 0.38, 0.35, 0], tile: ri(0, 1) }); } }); return; }
  const g = W.H(h.x, h.z), top = new V3(h.x, g + 2, h.z); sinkHoles(h);
  QUEUE.push({ t: 0.6, fn: () => { for (let i = 0; i < 14; i++) SMK.spawn({ x: top.x + rr(-40, 40), y: top.y + rr(0, 10), z: top.z + rr(-40, 40), vx: rr(-3, 3), vy: rr(8, 20), vz: rr(-3, 3), drag: 0.4, life: rr(40, 90), s0: 14, s1: rr(60, 110), c0: [0.32, 0.29, 0.26, 0.8], c1: [0.5, 0.47, 0.44, 0], tile: ri(0, 1) }); } });
  const own = (S.info.portals || []).filter((pr) => pr.st < 2 && Math.hypot(pr.x - h.x, pr.z - h.z) < 400).sort((a, b) => Math.hypot(a.x - h.x, a.z - h.z) - Math.hypot(b.x - h.x, b.z - h.z))[0];
  for (const pr of S.info.portals || []) { const dd = Math.hypot(pr.x - h.x, pr.z - h.z); if (dd > 900) continue; const q = new V3(pr.x, W.H(pr.x, pr.z) + 3, pr.z);
    // the blast runs up the tunnel: the hall's own entrance, close by, caves in; farther ones are left badly damaged, one more hit brings them down
    QUEUE.push({ t: rr(0.8, 2.2), fn: () => { if (pr.st < 2) { if (pr === own) WORLD.detonate(new V3(pr.x, pr.y + 4, pr.z), 30, 9); else pr.hp = Math.min(pr.hp, 60); } exHE(q, 2.2, 'bld'); WORLD.ignite(q.x, q.y, q.z, 2, rr(200, 400), null); for (let i = 0; i < 20; i++) SMK.spawn({ x: q.x, y: q.y, z: q.z, vx: rr(-8, 8), vy: rr(4, 16), vz: rr(-8, 8), drag: 0.5, life: rr(30, 70), s0: 6, s1: rr(30, 55), c0: [0.12, 0.11, 0.1, 0.85], c1: [0.35, 0.33, 0.3, 0], tile: 0 }); } }); }
}
function detonateWeapon(wp, p, kind = 'ground') {
  hallHit(wp, p);
  if (penOf(wp) > 0 && wp.fx !== 'nuke' && kind === 'ground' && !(W.hasWater && W.H(p.x, p.z) < 0.5)) { penHole(wp, p); S.noDig = p; }
  if (kind === 'ground' || kind === 'bld') slideCheck(p, wp.fx === 'nuke' ? 30 * Math.pow(wp.Y, 0.4) : wp.fx === 'thermo' ? wp.power * 1.0 : (wp.s || wp.power || 1));
  if (wp.fx === 'smoke') { exHE(p, 0.6, kind); smokeScreen(p, wp.R); return; }
  if (wp.pen) bunkerBuster(p);
  if (wp.fx === 'nuke') { exNuke(p, wp.Y); return; }
  if (wp.fx === 'cluster') { exCluster(p); return; }
  if (wp.fx === 'thermo') exThermo(p, wp.power * 0.75); else exHE(p, wp.s, kind);
  if (wp.mush) QUEUE.push({ t: 0.2, fn: () => mushroom(p, { Rf: 40, R: 300, H: 430, tau: 12, ft: 0.35, col: [0.2, 0.17, 0.15], glowK: 1.4 }) });
  WORLD.detonate(p, wp.R, wp.power);
  const kill = wp.R * (wp.fx === 'thermo' ? 1.1 : 0.9);
  for (const v of S.vehicles) if (v.alive && !v.hidden) { const dd = v.hullDist(p); if (v.d.naval) { if (dd < kill) QUEUE.push({ t: dd / 343, fn: () => { if (v.alive) v.destroy(false, (wp.power || 1) * 1.5 * (1 - dd / kill)); } }); continue; } if (dd < kill && (dd < kill * 0.6 || (v.type !== 'tank' && v.type !== 'apc'))) QUEUE.push({ t: dd / 343, fn: () => { if (v.alive) v.destroy(); } }); }
}
const bombMesh = (() => { const g = new THREE.Group(), m = stdMat(0x5d6048, 0.6, 0.3); const b = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.35, 3.6, 14), m); b.rotation.x = Math.PI / 2; g.add(b); const n = new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 8), m); n.position.z = 1.8; g.add(n); for (let k = 0; k < 4; k++) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.9, 0.8), m); f.position.z = -1.6; f.rotation.z = k * Math.PI / 2; g.add(f); } g.visible = false; scene.add(g); return g; })();
const cruiseMesh = (() => { const g = new THREE.Group(), m = stdMat(0x8a8e88, 0.45, 0.4); const b = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 5.6, 12), m); b.rotation.x = Math.PI / 2; g.add(b); const n = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), m); n.position.z = 2.8; g.add(n); const w = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.05, 0.6), m); w.position.z = 0.2; g.add(w); const t = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.05, 0.4), m); t.position.z = -2.5; g.add(t); const fl = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex('glow'), color: 0xffc090, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); fl.position.z = -3.2; fl.scale.setScalar(2.5); g.add(fl); g.visible = false; scene.add(g); return g; })();
class Strike {
  constructor(wp, target, quiet = false) {
    this.quiet = quiet; this.wp = wp; this.T = target.clone(); this.t = 0; this.alive = true; this.trail = 0; this.whistle = false;
    const fwd = new V3(-Math.sin(S.yaw), 0, -Math.cos(S.yaw)), right = new V3(-fwd.z, 0, fwd.x), cp = S.camPos;
    if (wp.path === 'cruise' && wp.launcher) {
      this.A = S.rig ? S.rig.position.clone().add(new V3(0, 12, 0)) : cp.clone().addScaledVector(fwd, 20).setY(cp.y - 3); this.dur = this.A.distanceTo(this.T) / 260; this.mesh = cruiseMesh; this.low = true;
    } else if (wp.path === 'cruise') {
      this.A = cp.clone().addScaledVector(fwd, -600).addScaledVector(right, rr(-120, 120)); this.A.y = Math.max(W.H(this.A.x, this.A.z) + 70, cp.y + 25);
      { let top = 0; const ax = this.A.x, az = this.A.z, dx = this.T.x - ax, dz = this.T.z - az, L2 = dx * dx + dz * dz || 1; // fly above the tallest building on the way
        for (const b of WORLD.LISTS().BLD) { if (b.st === 'gone') continue; const t = clamp(((b.x - ax) * dx + (b.z - az) * dz) / L2, 0, 0.9), px = ax + dx * t, pz = az + dz * t; if (Math.hypot(b.x - px, b.z - pz) < Math.max(b.w, b.d) * 0.6 + 30) top = Math.max(top, b.y + b.h); }
        this.A.y = Math.max(this.A.y, top + 45); }
      this.dur = this.A.distanceTo(this.T) / 290; this.mesh = cruiseMesh;
    } else if (wp.path === 'torpedo') { // launched from the ship, runs under the surface and homes on the hull
      this.A = cp.clone().addScaledVector(fwd, 25); this.A.y = -3; this.T.y = -3; this.dur = Math.hypot(this.T.x - this.A.x, this.T.z - this.A.z) / 40 + 0.5; this.mesh = null; this.low = false;
    } else if (wp.path === 'mortar' || wp.path === 'jav') {
      this.A = cp.clone().addScaledVector(fwd, 2); const d = Math.hypot(this.T.x - this.A.x, this.T.z - this.A.z);
      if (wp.flat) { let bv = null, bd = 140; for (const v of S.vehicles) if (v.alive && !v.hidden && v.d.naval) { const dd = Math.hypot(v.pos.x - this.T.x, v.pos.z - this.T.z); if (dd < bd) { bd = dd; bv = v; } } if (bv) { const tt = 1.5 + d / 650; this.T.x = bv.pos.x + Math.sin(bv.heading) * bv.speed * tt; this.T.z = bv.pos.z + Math.cos(bv.heading) * bv.speed * tt; this.T.y = 1; } }
      if (wp.path === 'mortar' && !wp.guided) { const e = (S.battle ? 3500 : d) * (wp.flat ? 0.0025 : 0.006), /* battle: fired from close by, but scattered like real artillery */ a = rnd() * 6.283, r = e * Math.sqrt(-2 * Math.log(1 - rnd() * 0.95)) * 0.6; this.T.x += Math.cos(a) * r; this.T.z += Math.sin(a) * r; this.T.y = surfY(this.T.x, this.T.z); }
      this.C = this.A.clone().lerp(this.T, 0.5); this.C.y = Math.max(this.A.y, this.T.y) + (wp.flat ? 40 + d * 0.12 : wp.path === 'mortar' ? 220 + d * 0.9 : 90 + d * 0.16);
      this.dur = wp.flat ? 1.5 + d / 650 : wp.path === 'mortar' ? 7 + d / 160 : 1.4 + d / 210; this.mesh = null; this.lock = null;
      if (wp.path === 'jav') { let bd = 40; for (const v of S.vehicles) if (v.alive && !v.hidden) { const dd = v.pos.distanceTo(this.T); if (dd < bd) { bd = dd; this.lock = v; } } if (this.lock) toast('Javelin: bersaglio agganciato', 'good'); }
    } else if (wp.path === 'glide' || wp.path === 'super' || wp.path === 'hyperc') { // released or launched far away on our side: glide / cruise high and fast, steep terminal dive
      const toT = new V3(this.T.x - cp.x, 0, this.T.z - cp.z).normalize(), side = new V3(-toT.z, 0, toT.x), far = wp.path === 'glide' ? 7000 : wp.path === 'super' ? 9000 : 15000;
      this.A = this.T.clone().addScaledVector(toT, -far).addScaledVector(side, rr(-0.25, 0.25) * far); this.A.y = this.T.y + (wp.path === 'glide' ? 2600 : wp.path === 'super' ? 1800 : 9000);
      this.dur = wp.path === 'glide' ? 24 : wp.path === 'super' ? 11 : 6; this.mesh = wp.path === 'glide' ? bombMesh : wp.path === 'super' ? cruiseMesh : rocketMesh;
    } else if (wp.path === 'hyper' || wp.path === 'icbm') { // from the edge of space, nearly straight down
      const a = rr(0, 6.283), up = wp.path === 'icbm' ? 60000 : 22000, off = wp.path === 'icbm' ? 4000 : 9000;
      this.A = this.T.clone().add(new V3(Math.cos(a) * off, up, Math.sin(a) * off)); this.C = this.T.clone().add(new V3(Math.cos(a) * off * 0.2, up * 0.45, Math.sin(a) * off * 0.2)); this.dur = wp.path === 'icbm' ? 10 : 5.5; this.mesh = rocketMesh;
    } else if (wp.path === 'ballistic') {
      const a = Math.atan2(fwd.z, fwd.x) + rr(-0.6, 0.6); this.A = this.T.clone().add(new V3(Math.cos(a) * 3500, 9000, Math.sin(a) * 3500)); this.C = this.T.clone().add(new V3(Math.cos(a) * 900, 5200, Math.sin(a) * 900));
      this.dur = wp.fx === 'nuke' ? 9 : 7; this.mesh = rocketMesh;
    } else { // released by a jet coming from our side: it keeps the aircraft's way as it falls
      const toT = new V3(this.T.x - cp.x, 0, this.T.z - cp.z); if (toT.lengthSq() < 1) toT.copy(fwd); toT.normalize(); this.A = this.T.clone().addScaledVector(toT, -380).add(new V3(0, 1000, 0)); this.dur = wp.short === 'FOAB' ? 8 : 6; this.mesh = bombMesh;
    }
    if (S.battle) this.dur = Math.min(this.dur, wp.path === 'mortar' ? 1.6 : 2.2); // turn-based battle: no long waits, the rounds come in almost at once
    if (wp.homing) { let bd = wp.homing; this.lock = null; this.lockP = null; // the seeker picks the nearest ship around the aim point
      for (const v of S.vehicles) if (v.alive && !v.hidden && v.d.naval) { const dd = Math.hypot(v.pos.x - this.T.x, v.pos.z - this.T.z); if (dd < bd) { bd = dd; this.lock = v; } }
      for (const q of (S.info && S.info.targets) || []) if (q.st < 2 && (q.tag === 'ship' || q.t.sink)) { const dd = Math.hypot(q.x - this.T.x, q.z - this.T.z); if (dd < bd) { bd = dd; this.lock = null; this.lockP = q; } }
      if (this.lock || this.lockP) toast(`${wp.short}: bersaglio agganciato`, 'good'); if (this.lockP) { this.T.x = this.lockP.x; this.T.z = this.lockP.z; } }
    this.p = this.A.clone(); this.prev = this.A.clone(); if (this.mesh) this.mesh.visible = true;
    if (wp.path !== 'jav' && !quiet) toast(`${wp.short}: impatto tra ${Math.round(this.dur)} s`, '');
  }
  pos(s, out) {
    const wp = this.wp;
    if (wp.path === 'mortar' || wp.path === 'jav') { if (this.lock && this.lock.alive) this.T.set(this.lock.pos.x, this.lock.pos.y + 1, this.lock.pos.z); const a = (1 - s) * (1 - s), b = 2 * (1 - s) * s, c = s * s; return out.set(this.A.x * a + this.C.x * b + this.T.x * c, this.A.y * a + this.C.y * b + this.T.y * c, this.A.z * a + this.C.z * b + this.T.z * c); }
    if ((wp.homing) && this.lock && this.lock.alive) { this.T.x = this.lock.pos.x; this.T.z = this.lock.pos.z; if (wp.path !== 'torpedo') this.T.y = this.lock.pos.y + this.lock.d.hgt * 0.45; }
    if (wp.path === 'torpedo') { out.lerpVectors(this.A, this.T, s); out.y = -3; return out; }
    if (wp.path === 'cruise' && this.low) { out.lerpVectors(this.A, this.T, s); const gh = W.H(out.x, out.z); out.y = wp.seaSkim ? Math.max(Math.max(gh, 0) + 7 * Math.min(1, s * 8), lerp(this.A.y, this.T.y, s) * (s > 0.97 ? 1 : 0)) : Math.max(gh + 45 * Math.min(1, s * 8) * Math.min(1, (1 - s) * 12), lerp(this.A.y, this.T.y, s)); return out; }
    if (wp.path === 'cruise') { // climbs over the rooftops, then pops up and dives onto the aim point
      out.lerpVectors(this.A, this.T, s); const hc = Math.max(this.A.y, this.T.y + 150); out.y = s < 0.88 ? lerp(this.A.y, hc, Math.min(1, s / (this.gl ? 0.07 : 0.3))) : lerp(hc, this.T.y, Math.pow((s - 0.88) / 0.12, 1.4)); return out; }
    if (wp.path === 'glide') { out.lerpVectors(this.A, this.T, s); out.y = this.A.y + (this.T.y - this.A.y) * Math.pow(s, 2.2); return out; }
    if (wp.path === 'super' || wp.path === 'hyperc') { out.lerpVectors(this.A, this.T, s); const k = 0.86; out.y = s < k ? this.A.y : lerp(this.A.y, this.T.y, Math.pow((s - k) / (1 - k), 1.3)); return out; }
    if (wp.path === 'ballistic' || wp.path === 'hyper' || wp.path === 'icbm') { const a = (1 - s) * (1 - s), b = 2 * (1 - s) * s, c = s * s; return out.set(this.A.x * a + this.C.x * b + this.T.x * c, this.A.y * a + this.C.y * b + this.T.y * c, this.A.z * a + this.C.z * b + this.T.z * c); }
    out.lerpVectors(this.A, this.T, s); out.y = this.A.y + (this.T.y - this.A.y) * (0.3 * s + 0.7 * s * s); return out;
  }
  reanchor(A) { // the round leaves from here (a gun, a tube, a launcher put up for the film): the same arc, re-hung from its true start
    const wp = this.wp; this.A.copy(A); this.p.copy(A); this.prev.copy(A);
    if (wp.path === 'mortar' || wp.path === 'jav') { const d = Math.hypot(this.T.x - A.x, this.T.z - A.z); this.C = A.clone().lerp(this.T, 0.5); this.C.y = Math.max(A.y, this.T.y) + (wp.flat ? 40 + d * 0.12 : wp.path === 'mortar' ? 220 + d * 0.9 : 90 + d * 0.16); }
    else if (wp.path === 'cruise' && wp.launcher) this.dur = A.distanceTo(this.T) / 260; }
  update(dt) {
    if (!this.alive) return false;
    if (this.hold) { this.held = true; if (this.mesh) this.mesh.visible = false; return true; } /* waiting for the film's run-up: the jet has not let go yet */
    if (this.held) { this.held = false; if (this.mesh) this.mesh.visible = true; }
    this.t += dt; const s = Math.min(1, Math.pow(this.t / this.dur, this.wp.path === 'ballistic' ? 1.25 : 1));
    if (this.wp.salvo && this.t < 2.2 && (this.bf = (this.bf || 0) + dt) > 0.03) { this.bf = 0; _v2.copy(this.p).sub(this.prev); if (_v2.lengthSq() > 1e-6) fxRocket(this.p, _v2.normalize(), 0.8); } /* a rocket of the salvo: its motor burns for two seconds */
    this.prev.copy(this.p); this.pos(s, this.p);
    _v.copy(this.p).sub(this.prev); if (this.mesh && _v.lengthSq() > 1e-6) this.mesh.lookAt(_v2.copy(this.p).add(_v));
    if (this.mesh) this.mesh.position.copy(this.p);
    const filmed = CINE.on && CINE.sub === this, gk = filmed ? 0.3 : 1, bk = filmed ? -3 : 0; /* seen from a few metres the glow is drawn at its real size, behind the round, not swollen to be seen from far off */
    if (_v.lengthSq() > 1e-6) _v3.copy(_v).normalize(); else _v3.set(0, 0, 0);
    if (this.wp.path === 'jav') { ADD.spawn({ x: this.p.x + _v3.x * bk * 0.4, y: this.p.y + _v3.y * bk * 0.4, z: this.p.z + _v3.z * bk * 0.4, life: 0.06, s0: 2 * gk, s1: 0.8 * gk, c0: [8 * gk, 5 * gk, 2 * gk, 1], c1: [2, 0.6, 0.1, 0], tile: 3 }); SMK.spawn({ x: this.p.x, y: this.p.y, z: this.p.z, vx: rr(-0.5, 0.5), vy: rr(-0.5, 0.5), vz: rr(-0.5, 0.5), life: rr(3, 6), s0: 0.6, s1: rr(3, 5), c0: [0.75, 0.75, 0.75, 0.6], c1: [0.7, 0.7, 0.72, 0], tile: ri(0, 1), drag: 0.6, wind: 0.6 }); }
    if (this.wp.path === 'torpedo') { // bubbles on the surface above the run; aground on the shore, or under the keel at the end
      this.trail += dt; if (this.trail > 0.05) { this.trail = 0; SMK.spawn({ x: this.p.x + rr(-0.5, 0.5), y: 0.25, z: this.p.z + rr(-0.5, 0.5), vx: 0, vy: rr(0.2, 0.6), vz: 0, life: rr(3, 6), s0: 0.6, s1: rr(1.5, 3), c0: [0.9, 0.93, 0.94, 0.6], c1: [0.95, 0.96, 0.97, 0], tile: ri(0, 1), drag: 1 }); }
      if (W.H(this.p.x, this.p.z) > -2) { this.boom(this.p.clone().setY(W.H(this.p.x, this.p.z) + 0.5), 'ground'); return false; }
      const near = this.lock && this.lock.alive ? this.lock.hullDist(this.p) < 3 : false; if (s >= 1 || near) { this.torpedoHit(this.p.clone().setY(-2)); return false; } return true; }
    // collide on the way down (rooftops, trees, terrain)
    if (s > 0.6) { const steps = Math.ceil(this.p.distanceTo(this.prev) / 3); for (let k = 1; k <= steps; k++) { _v2.lerpVectors(this.prev, this.p, k / steps); const h = this.wp.fx === 'cluster' ? (_v2.y - W.H(_v2.x, _v2.z) < 220 ? { k: 'air' } : null) : hitTest(_v2); if (h) { this.boom(_v2.clone(), h.k, h); return false; } } }
    if (s >= 1) { this.boom(this.T.clone(), 'ground'); return false; }
    this.trail += dt;
    const fast = this.wp.path === 'hyper' || this.wp.path === 'hyperc' || this.wp.path === 'icbm'; if (fast) ADD.spawn({ x: this.p.x + _v3.x * bk * 3, y: this.p.y + _v3.y * bk * 3, z: this.p.z + _v3.z * bk * 3, life: 0.3, s0: 14 * gk, s1: 4 * gk, c0: [9 * gk, 6 * gk, 4 * gk, 1], c1: [3, 1, 0.3, 0], tile: 3 }); // plasma sheath
    const isB = this.wp.path === 'ballistic' || fast, rate = isB ? 0.012 : 0.03;
    if (this.trail > rate && this.wp.path !== 'mortar' && this.wp.path !== 'jav') { this.trail = 0; SMK.spawn({ x: this.p.x, y: this.p.y, z: this.p.z, vx: rr(-1, 1), vy: rr(-1, 1), vz: rr(-1, 1), life: rr(isB ? 8 : 3, isB ? 14 : 6), s0: isB ? 6 : 1.2, s1: isB ? rr(20, 35) : 6, c0: [0.75, 0.74, 0.72, isB ? 0.6 : 0.4], c1: [0.7, 0.7, 0.72, 0], tile: ri(0, 1), drag: 0.6, wind: 0.6 }); if (isB) ADD.spawn({ x: this.p.x + _v3.x * bk * 3, y: this.p.y + _v3.y * bk * 3, z: this.p.z + _v3.z * bk * 3, life: 0.4, s0: 14 * gk, s1: 5 * gk, c0: [9 * gk, 6 * gk, 3 * gk, 1], c1: [3, 1, 0.2, 0], tile: 3 }); }
    if (!this.whistle && this.dur - this.t < 3.2 && this.wp.path !== 'cruise' && this.wp.path !== 'jav' && this.wp.path !== 'hyper' && this.wp.path !== 'hyperc' && this.wp.path !== 'icbm') { this.whistle = true; sfxWhistle(3.2); }
    if (this.wp.path === 'cruise') { const dc = camera.position.distanceTo(this.p); if (!this.jet && dc < 400) { this.jet = true; sfxJet(); } }
    return true;
  }
  torpedoHit(p) { // the charge goes off under the hull: the keel breaks
    this.alive = false; S.hits++; detonateWeapon(this.wp, p, 'water');
    for (const v of S.vehicles) if (v.alive && !v.hidden && v.d.naval && v.hullDist(p) < 18) v.destroy(false, 20);
    for (const q of (S.info && S.info.targets) || []) if (q.st < 2 && Math.hypot(q.x - p.x, q.z - p.z) < 70) { WORLD.floodProp(q, 5, p); toast('Siluro a segno: chiglia spezzata', 'good'); }
  }
  boom(p, kind, h) { this.alive = false; if (this.mesh) this.mesh.visible = false; S.hits++; if (h && h.k === 'veh' && h.v.alive) h.v.destroy(false, (this.wp.power || 3) * 1.4); if (h && h.k === 'depot') { S.depot.alive = false; megaExplosion(new V3(S.depot.x, S.depot.y + 5, S.depot.z), 2); } detonateWeapon(this.wp, p, kind); hud(); }
}
const surfY = (x, z) => { const h = W.H(x, z); return W.hasWater && h < 0 ? 0 : h; }; // the sea surface, not the sea bed
function strikeTarget() { const T = rawTarget(), sn = T && penSnap(WEAPONS[S.weapon], T.x, T.z); if (sn) { T.x = sn.x; T.z = sn.z; T.y = W.H(T.x, T.z); } if (T) T.y = Math.max(T.y, surfY(T.x, T.z)); return T; }
function rawTarget() {
  if (S.map) return new V3(S.map.x, W.H(S.map.x, S.map.z), S.map.z);
  const d = rangeFind(7000); if (d && S.rangeHit) return S.rangeHit.clone();
  camera.getWorldDirection(_A); if (_A.y >= -0.01) return null;
  const t = (camera.position.y - 5) / -_A.y; if (t > 9000) return null; const p = camera.position.clone().addScaledVector(_A, t); p.y = W.H(p.x, p.z); return p;
}
const wbtn = $('#bw'), wlist = $('#wlist');
function weaponList() { return Object.keys(WEAPONS).filter((k) => S.arsenal && (S.arsenal[k] ?? 0) > 0); }
function freeArsenal(M) {
  if (M.weapon === 'ballistic') { const a = Object.fromEntries(Object.keys(WEAPONS).filter((k) => WEAPONS[k].cat === 'rocket' && k !== 'balnuk').map((k) => [k, Infinity])); if (CAR.C.inv.nuke1 > 0) a.balnuk = CAR.C.inv.nuke1; return a; }
  const U = CAR.unlocked(), a = {}; for (const k of U) { if (!WEAPONS[k] || WEAPONS[k].cat !== 'direct') continue; if (!M.naval && WEAPONS[k].cat2 !== 'any' && ['navgun', 'harpoon', 'torpedo', 'tomahawk'].includes(k)) continue; /* ship weapons only when you are on a ship */ if (M.naval && WEAPONS[k].kind === 'ally' && ['squad', 'ifv', 'mbt'].includes(WEAPONS[k].unit || k)) continue; /* no tanks or infantry dropped into the open sea */ if (CAR.CHEAP.includes(k)) a[k] = Infinity; else if (CAR.C.inv[k] > 0) a[k] = CAR.C.inv[k]; } return a;
}
function settleRun() { if (!S.arsStart || S.settled) return; S.settled = true; const st = Object.assign({}, S.arsStart), left = Object.assign({}, S.arsenal); if (st.balnuk !== undefined && S.free) { st.nuke1 = st.balnuk; left.nuke1 = left.balnuk; } CAR.settle(S.issue || {}, st, left); }
function ammoOf(k) { const a = S.arsenal?.[k] ?? 0; return a === Infinity ? '∞' : a; }
const WCAT = { tow: 'Missili', javelin: 'Missili', mg: 'Fanteria', sniper: 'Fanteria', agl: 'Fanteria', rpg: 'Fanteria', barrett: 'Fanteria', mortar: 'Artiglieria', howitzer: 'Artiglieria', mlrs: 'Artiglieria', cruise: 'Attacchi', cluster: 'Attacchi', srbm: 'Attacchi', foab: 'Attacchi', lgb: 'Attacchi', gbu28: 'Anti-bunker', mop: 'Anti-bunker', b61: 'Anti-bunker', navgun: 'Navali', harpoon: 'Navali', tomahawk: 'Navali', torpedo: 'Navali', fab500: 'Bombe plananti', fab1500: 'Bombe plananti', fab3000: 'Bombe plananti', iskm: 'Missili strategici', kh22: 'Missili strategici', kinzhal: 'Missili strategici', oreshnik: 'Missili strategici', icbm: 'Missili strategici', nuke1: 'Attacchi', nuke2: 'Attacchi', squad: 'Rinforzi', ifv: 'Rinforzi', mbt: 'Rinforzi', heli: 'Rinforzi', air: 'Rinforzi' };
const WCAT_ORDER = ['Navali', 'Missili', 'Fanteria', 'Artiglieria', 'Attacchi', 'Anti-bunker', 'Bombe plananti', 'Missili strategici', 'Rinforzi'];
function groupsOf() { const m = new Map(), ord = (k) => { const i = WCAT_ORDER.indexOf(WCAT[baseOf(k)]); return i < 0 ? 99 : i; }; for (const k of weaponList().slice().sort((a, b) => ord(a) - ord(b))) { const b = baseOf(k); if (!m.has(b)) m.set(b, []); m.get(b).push(k); } return m; }
function renderBar() {
  const bar = $('#wbar'), ab = $('#abar'); if (!S.arsenal) { bar.innerHTML = ''; ab.hidden = true; return; } let last = '', html = '';
  const G = groupsOf(), cur = baseOf(S.weapon); S.pick ||= {};
  for (const [b, ks] of G) {
    const c = WCAT[b] || 'Missili balistici'; if (c !== last) { html += `<button class="cat" tabindex="-1">${c}</button>`; last = c; }
    const k = ks.includes(S.weapon) ? S.weapon : ks.includes(S.pick[b]) ? S.pick[b] : ks[0], multi = ks.length > 1, wb = WEAPONS[b] || WEAPONS[k];
    html += `<button data-w="${k}" class="${b === cur ? 'on' : ''}${multi ? ' multi' : ''}"><b>${wb.short}${multi ? ' ▾' : ''}</b><i>${WEAPONS[k].ammo && (multi || b !== k) ? WEAPONS[k].ammo + ' · ' : ''}${ammoOf(k)}</i></button>`;
  }
  if (bar._h !== html) { bar._h = html; bar.innerHTML = html; const on = bar.querySelector('.on'); if (on && !bar._touch) on.scrollIntoView({ inline: 'nearest', block: 'nearest' }); }
  if (!ab.hidden) { const ks = G.get(cur) || []; const h2 = `<span>Munizioni</span>` + ks.map((k) => `<button data-a="${k}" class="${k === S.weapon ? 'on' : ''}"><b>${WEAPONS[k].ammo || WEAPONS[k].short}</b><i>${ammoOf(k)}</i></button>`).join(''); if (ab._h !== h2) { ab._h = h2; ab.innerHTML = h2; } }
}
function renderWeapons() {
  queueMicrotask(syncMapBtn); queueMicrotask(layoutZcol);
  renderBar();
  if (!S.arsenal) return;
  const wp = WEAPONS[S.weapon]; wbtn.innerHTML = `<b>${wp.short}</b><small>${ammoOf(S.weapon)}</small>`;
  wlist.innerHTML = weaponList().map((k) => `<button class="wi${k === S.weapon ? ' on' : ''}" data-w="${k}"><b>${WEAPONS[k].short}</b><span>${WEAPONS[k].name}</span><i>${ammoOf(k)}</i></button>`).join('');
}
function selectWeapon(k) { if (!WEAPONS[k] || !(S.arsenal[k] > 0)) return; S.weapon = k; (S.pick ||= {})[baseOf(k)] = k; wlist.hidden = true; S.reload = 0; syncVM(); if (S.zoom) layoutScope(); renderWeapons(); hud(); click(1100, 0.03, 0.15); toast(WEAPONS[k].name, '');
  if (penOf(WEAPONS[k]) && !S.penTip && ((S.info && S.info.halls) || []).some((h) => h.hp > 0)) { S.penTip = true; toast('Premi DALL’ALTO e porta il mirino sulla sala: si aggancia da solo', 'good', 5500); } }

/* ======================= audio (synthesized) ======================= */
/* ---------- infantry weapons, launcher missiles ---------- */
Object.assign(WEAPONS, {
  mg: { short: 'MITRAGL.', name: 'Mitragliatrice pesante 12,7 mm', kind: 'gun', auto: true, rate: 0.085, speed: 880, spread: 0.0016, dmg: 9, zoom: 9, vm: 'mg' },
  sniper: { short: 'CECCHINO', name: 'Fucile di precisione .338', kind: 'gun', rate: 1.5, speed: 900, spread: 0.0001, dmg: 80, zoom: 2.4, vm: 'sniper' },
  agl: { short: 'LANCIAGR.', name: 'Lanciagranate automatico 40 mm', kind: 'gl', auto: true, rate: 0.27, speed: 241, spread: 0.0022, zoom: 10, vm: 'agl', R: 3, power: 0.6, s: 0.55 },
  mortar: { short: 'MORTAIO', name: 'Mortaio pesante 120 mm', kind: 'strike', path: 'mortar', rate: 2.5, R: 11, power: 1.6, fx: 'he', s: 1.8, vm: 'mortar' },
  javelin: { short: 'JAVELIN', name: 'Javelin, attacco dall’alto', kind: 'strike', path: 'jav', rate: 3, R: 4.5, power: 1.2, fx: 'he', s: 1.3, vm: 'jav', zoom: 7 },
  bal: { short: 'BALISTICO', name: 'Missile balistico 450 kg', kind: 'rocket', fx: 'mega', cat: 'rocket' },
  balh: { short: 'BAL. 1 t', name: 'Balistico pesante 1 t', kind: 'rocket', fx: 'he', s: 5.5, R: 48, power: 5, cat: 'rocket' },
  baltb: { short: 'BAL. TERMOB.', name: 'Balistico termobarico', kind: 'rocket', fx: 'thermo', R: 95, power: 7, mush: true, cat: 'rocket' },
  balcl: { short: 'BAL. GRAPP.', name: 'Balistico a grappolo', kind: 'rocket', fx: 'cluster', R: 4, power: 1, cat: 'rocket' },
  cruisel: { short: 'CROCIERA', name: 'Crociera: designa il bersaglio col mirino', kind: 'strike', path: 'cruise', launcher: true, R: 26, power: 3.2, fx: 'he', s: 3.2, cat: 'rocket' },
  balnuk: { short: 'BAL. NUCL.', name: 'Balistico nucleare 10 kt', kind: 'rocket', fx: 'nuke', Y: 10, cat: 'rocket' },
});
Object.assign(WEAPONS, {
  rpg: { short: 'RPG', name: 'Lanciarazzi anticarro (razzo non guidato)', kind: 'gl', rate: 3.5, speed: 290, spread: 0.003, zoom: 4, vm: 'rpg', R: 4, power: 1.2, s: 1.15 },
  barrett: { short: 'CAL. 50', name: 'Fucile anti-materiale 12,7 mm', kind: 'gun', rate: 1.8, speed: 850, spread: 0.00012, dmg: 220, zoom: 2.6, vm: 'barrett' },
  howitzer: { short: 'OBICE 155', name: 'Obice da 155 mm, tiro curvo', kind: 'strike', path: 'mortar', rate: 7, R: 20, power: 2.4, fx: 'he', s: 2.6, vm: 'mortar' },
  mlrs: { short: 'MLRS', name: 'Lanciarazzi multiplo: salva di 12 razzi sull’area', kind: 'strike', path: 'mortar', rate: 25, R: 9, power: 1.4, fx: 'he', s: 1.5, salvo: 12, vm: 'mortar' },
  lgb: { short: 'GBU 500', name: 'Bomba a guida laser da 500 kg', kind: 'strike', path: 'drop', R: 30, power: 3.2, fx: 'he', s: 3.4 },
  squad: { short: 'FANTERIA', name: 'Squadra di fanteria alleata (8 soldati)', kind: 'ally', unit: 'squad' },
  ifv: { short: 'BLINDATO', name: 'Blindato da trasporto con 6 fucilieri', kind: 'ally', unit: 'ifv' },
  mbt: { short: 'CARRO', name: 'Carro armato alleato', kind: 'ally', unit: 'mbt' },
  heli: { short: 'ELICOTTERO', name: 'Elicottero d’attacco (70 s sulla zona)', kind: 'ally', unit: 'heli' },
  air: { short: 'CACCIA', name: 'Attacco aereo: 4 bombe da 250 kg in linea', kind: 'ally', unit: 'air' },
});
Object.assign(WEAPONS, {
  fab500: { short: 'FAB-500', name: 'FAB-500 con kit di planata (500 kg)', kind: 'strike', path: 'glide', R: 24, power: 2.6, fx: 'he', s: 3, ammo: 'Esplosiva' },
  fab1500: { short: 'FAB-1500', name: 'FAB-1500 con kit di planata (1,5 t)', kind: 'strike', path: 'glide', R: 42, power: 4, fx: 'he', s: 4.6, ammo: 'Esplosiva' },
  fab3000: { short: 'FAB-3000', name: 'FAB-3000 con kit di planata (3 t)', kind: 'strike', path: 'glide', R: 62, power: 5.5, fx: 'he', s: 6.2, mush: true, ammo: 'Esplosiva' },
  iskm: { short: 'ISKANDER', name: 'Iskander-M, missile balistico (480 kg)', kind: 'strike', path: 'ballistic', R: 38, power: 4.5, fx: 'he', s: 4.8, ammo: 'Balistico M' },
  kh22: { short: 'SUPERSONICO', name: 'Missile supersonico Kh-22 (950 kg)', kind: 'strike', path: 'super', R: 46, power: 5, fx: 'he', s: 5.4 },
  kinzhal: { short: 'IPERSONICO', name: 'Kinzhal, missile aerobalistico ipersonico (480 kg)', kind: 'strike', path: 'hyper', R: 40, power: 5, fx: 'he', s: 5, ammo: 'Kinzhal' },
  oreshnik: { short: 'ORESHNIK', name: 'Oreshnik: 6 testate a rientro multiplo, 36 impatti cinetici', kind: 'strike', path: 'oreshnik', R: 14, power: 2.6, fx: 'kinetic', s: 2 },
  icbm: { short: 'ICBM', name: 'Missile intercontinentale, testata nucleare da 150 kt', kind: 'strike', path: 'icbm', R: WP_NUKE_R(150), power: 22, fx: 'nuke', Y: 150 },
});
Object.assign(WEAPONS, {
  gbu28: { short: 'GBU-28', name: 'GBU-28 anti-bunker (2,3 t, penetra circa 30 m di roccia)', kind: 'strike', path: 'drop', R: 14, power: 2.6, fx: 'he', s: 2.6, penM: 30 },
  navgun: { short: 'CANNONE 127', name: 'Cannone navale da 127 mm (tiro teso, rapido)', kind: 'strike', path: 'mortar', rate: 1.4, R: 10, power: 1.8, fx: 'he', s: 1.9, flat: true },
  harpoon: { short: 'HARPOON', name: 'Missile antinave Harpoon (vola a pelo d’acqua, si aggancia alle navi)', kind: 'strike', path: 'cruise', launcher: true, R: 22, power: 4.5, fx: 'he', s: 4, seaSkim: true, homing: 450 },
  tomahawk: { short: 'TOMAHAWK', name: 'Missile da crociera Tomahawk (450 kg)', kind: 'strike', path: 'cruise', launcher: true, R: 30, power: 4.2, fx: 'he', s: 4.2 },
  torpedo: { short: 'SILURO', name: 'Siluro pesante Mk 48 (esplode sotto la chiglia)', kind: 'strike', path: 'torpedo', R: 18, power: 8, fx: 'he', s: 5, homing: 650 },
  b61: { short: 'B61-11', name: 'B61-11 nucleare anti-bunker (penetra la roccia ed esplode sottoterra, 10 kt)', kind: 'strike', path: 'drop', R: WP_NUKE_R(10), power: 18, fx: 'nuke', Y: 10, penM: 12 },
  mop: { short: 'GBU-57', name: 'GBU-57 anti-bunker (13,6 t, penetra circa 60 m di roccia)', kind: 'strike', path: 'drop', R: 18, power: 3.5, fx: 'he', s: 3.4, penM: 60 },
});
WEAPONS.recon = { short: 'RICOGN.', name: 'Ricognizione aerea con equipaggio (marca i nemici nella zona)', kind: 'support', cat: 'support' };
const VAR = (base, o) => Object.assign({}, WEAPONS[base], { base }, o);
Object.assign(WEAPONS, {
  fab500tb: VAR('fab500', { name: 'ODAB-500 termobarica con kit di planata', fx: 'thermo', R: 34, power: 3.4, ammo: 'Termobarica' }),
  fab1500tb: VAR('fab1500', { name: 'FAB-1500 termobarica', fx: 'thermo', R: 58, power: 5, mush: true, ammo: 'Termobarica' }),
  fab3000tb: VAR('fab3000', { name: 'FAB-3000 termobarica', fx: 'thermo', R: 85, power: 6.5, ammo: 'Termobarica' }),
  iskk: VAR('iskm', { name: 'Iskander-K, missile da crociera (480 kg)', path: 'cruise', ammo: 'Crociera K' }),
  zircon: VAR('kinzhal', { name: 'Zircon, missile da crociera ipersonico (300 kg)', path: 'hyperc', R: 34, s: 4.2, ammo: 'Zircon' }),
});
Object.assign(WEAPONS, {
  tow_frag: VAR('tow', { name: 'TOW a frammentazione', ammo: 'HE-FRAG', R: 7.5, power: 1.1, s: 1.15, frag: true }),
  tow_tdm: VAR('tow', { name: 'TOW tandem anticarro', ammo: 'Tandem', tandem: true }),
  jav_mp: VAR('javelin', { name: 'Javelin multiuso', ammo: 'Multiuso', R: 7, power: 1.3, s: 1.3 }),
  mg_tr: VAR('mg', { name: 'Mitragliatrice: traccianti', ammo: 'Traccianti', tracer: true }),
  mg_ap: VAR('mg', { name: 'Mitragliatrice: perforanti', ammo: 'Perforanti', dmg: 14, ap: true }),
  mg_inc: VAR('mg', { name: 'Mitragliatrice: incendiarie', ammo: 'Incendiarie', dmg: 10, inc: true, tracer: true }),
  mg_he: VAR('mg', { name: 'Mitragliatrice: esplosive', ammo: 'Esplosive', dmg: 12, burst: 0.32, ap: true }),
  sniper_sub: VAR('sniper', { name: 'Cecchino: subsoniche silenziate', ammo: 'Subsoniche', speed: 320, silent: true, dmg: 70 }),
  sniper_ap: VAR('sniper', { name: 'Cecchino: perforanti', ammo: 'Perforanti', dmg: 120, ap: true }),
  sniper_he: VAR('sniper', { name: 'Cecchino: esplosive', ammo: 'Esplosive', dmg: 120, burst: 0.5, ap: true }),
  agl_smk: VAR('agl', { name: 'Lanciagranate: fumogene', ammo: 'Fumogene', smoke: 16 }),
  agl_tb: VAR('agl', { name: 'Lanciagranate: termobariche', ammo: 'Termobariche', R: 5.5, power: 1.0, s: 0.8, fx: 'thermo' }),
  mortar_smk: VAR('mortar', { name: 'Mortaio: fumogeno', ammo: 'Fumogeno', fx: 'smoke', R: 45 }),
  mortar_gd: VAR('mortar', { name: 'Mortaio: colpo guidato', ammo: 'Guidato', guided: true, s: 2 }),
  cruise_pen: VAR('cruise', { name: 'Crociera penetrante antibunker', ammo: 'Penetrante', pen: true }),
});
for (const k of ['tow', 'javelin', 'mg', 'sniper', 'agl', 'mortar', 'cruise']) WEAPONS[k].base = k;
Object.assign(WEAPONS.towtb, { base: 'tow', ammo: 'Termobarico' });
for (const [k, a] of [['tow', 'HEAT'], ['javelin', 'Tandem'], ['mg', 'Ordinarie'], ['sniper', 'Match'], ['agl', 'HEDP'], ['mortar', 'HE'], ['cruise', 'HE 450 kg']]) WEAPONS[k].ammo = a;
const baseOf = (k) => (WEAPONS[k] && WEAPONS[k].base) || k;
WEAPONS.foab.mush = true;
for (const k in WEAPONS) WEAPONS[k].cat ||= 'direct';
Object.assign(ARSENAL, { fiume: { tow: 16, towtb: 3, cruise: 3, mortar: 12, mg: 400, sniper: 30, agl: 80 }, valle: { tow: 14, towtb: 3, cluster: 1, mg: 300, sniper: 25, mortar: 12, agl: 60 }, notte: { bal: 3, balh: 1, cruisel: 1 } });
const LIGHT_VEH = { pickup: 70, jeep: 60, truck: 110, apc: 260 };
function vehDamage(v, dmg, src) {
  if (!v.alive) return; if ((v.type === 'tank' && src !== 'tow') || (v.type === 'apc' && src === 'bullet' && dmg < 50)) return;
  v.hp = (v.hp ?? LIGHT_VEH[v.type] ?? 100) - dmg; if (v.hp <= 0) v.destroy(); else if (v.hp < 40 && !v.smoking) { v.smoking = true; WORLD.ignite(v.pos.x, v.pos.y + 1.5, v.pos.z, 0.6, 1e9, null, { noFlame: true }); }
}
function sparks(p, n = 6) { for (let i = 0; i < n; i++) { rdir(_v); ADD.spawn({ x: p.x, y: p.y, z: p.z, vx: _v.x * rr(4, 14), vy: Math.abs(_v.y) * rr(3, 10), vz: _v.z * rr(4, 14), life: rr(0.15, 0.4), s0: 0.12, s1: 0.03, c0: [9, 6, 2, 1], c1: [3, 1, 0.2, 0], tile: 3, grav: 9.8 }); } }
function puff(p, col, s = 1) { for (let i = 0; i < 3; i++) SMK.spawn({ x: p.x, y: p.y, z: p.z, vx: rr(-1, 1), vy: rr(0.5, 2.5) * s, vz: rr(-1, 1), life: rr(1.2, 3), s0: 0.25 * s, s1: rr(1.2, 2.4) * s, c0: col, c1: [col[0], col[1], col[2], 0], tile: ri(0, 1), drag: 1.5, wind: 1 }); }
const _bd = new V3(), _bo = new V3(), _bp = new V3();
function muzzleWorld(out) { if (S.vm && !S.zoom) { const mz = S.vm.muzzles[0]; S.vm.g.updateMatrixWorld(true); return S.vm.g.localToWorld(out.copy(mz)); } camera.getWorldDirection(_A); return out.copy(camera.position).addScaledVector(_A, 1.5); }
function trace(o, d, v, t0, t1, step, extraTest) { // walk a ballistic path, return [t, hit]
  for (let t = t0; t < t1; t += step) {
    _bp.set(o.x + d.x * v * t, o.y + d.y * v * t - 4.905 * t * t, o.z + d.z * v * t);
    const h = hitTest(_bp); if (h) { let a = t - step, b = t; for (let i = 0; i < 6; i++) { const m = (a + b) / 2; _bp.set(o.x + d.x * v * m, o.y + d.y * v * m - 4.905 * m * m, o.z + d.z * v * m); if (hitTest(_bp)) b = m; else a = m; } _bp.set(o.x + d.x * v * b, o.y + d.y * v * b - 4.905 * b * b, o.z + d.z * v * b); return [b, h]; }
  }
  return [t1, null];
}
function ballisticAim(out, v) { // fire-control computer: raise the barrel for the measured range
  camera.getWorldDirection(out); let R = (S.zoom && S.rangeD) ? S.rangeD : S.focus || 500; const rp = LIFE_M.rangeAt(camera.position, out, R + 50); if (rp) R = rp;
  for (const v of S.vehicles) if (v.alive && !v.hidden) { _A.copy(v.pos).sub(camera.position); const t = _A.dot(out); if (t > 5 && t < R && _A.addScaledVector(out, -t).length() < Math.max(2.5, t * 0.002)) R = t; }
  const a = 0.5 * Math.asin(Math.min(1, 9.81 * R / (v * v))), h = Math.hypot(out.x, out.z), el = Math.atan2(out.y, h) + a;
  out.set(out.x / h * Math.cos(el), Math.sin(el), out.z / h * Math.cos(el)); return out;
}
const _ga = new V3(), _gb = new V3();
function gunFire(wp, fresh) {
  if (!wp.silent) LIFE_M.heard('gun');
  ballisticAim(_bd, wp.speed); _bd.x += rr(-1, 1) * wp.spread; _bd.y += rr(-1, 1) * wp.spread; _bd.z += rr(-1, 1) * wp.spread; _bd.normalize();
  const o = _bo.copy(camera.position).addScaledVector(_bd, 0.8);
  // a rifle bullet flies until it meets something, out to the limit of the range-finder (about 5 km); automatic fire is followed for 3.2 s, which is past anything it can be aimed at.
  // (It used to be 3.2 s for every gun: a sniper's bullet simply ceased to exist at 2.9 km, and an explosive one burst there in mid-air.)
  const [t, hit] = trace(o, _bd, wp.speed, 0.004, wp.auto ? 3.2 : 6.6, 3.5 / wp.speed); const end = _bp.clone();
  // people and cars are looked for along the real curved path, a short stretch at a time. Over a long shot the straight line from muzzle to impact runs metres below the bullet:
  // a man standing in front of a distant background was missed by a bullet that passed through him.
  let life = null, tt = t; { const v = wp.speed, a = _ga.copy(o), b = _gb;
    for (let s = 0; s < t && !life; s += 0.12) { const e = Math.min(t, s + 0.12); b.set(o.x + _bd.x * v * e, o.y + _bd.y * v * e - 4.905 * e * e, o.z + _bd.z * v * e); const h = LIFE_M.hitSegment(a, b); if (h) { life = h; end.lerpVectors(a, b, h.t); tt = s + (e - s) * h.t; } a.copy(b); } }
  window.__lastShot = { o: o.clone(), end: end.clone(), hit: hit && hit.k, life: life && life.k, d: _bd.clone() };
  const cin = cineOK(wp, fresh) && (hit || life) && tt * wp.speed > 150, mz = cin ? vmMuzzle(new V3()) : muzzleWorld(new V3()); /* filmed: the bullet itself is shown, from the muzzle, instead of its streak */
  if (!cin && (!wp.auto || wp.tracer || (S.tube++ % 3) === 0)) LIFE_M.tracer(S.zoom ? o.clone().addScaledVector(_bd, 6) : mz, end, wp.inc ? [7, 2.2, 0.4] : wp.auto ? [5, 2.3, 0.7] : [1.5, 1.5, 1.6], wp.speed);
  if (!S.zoom && !cin) LIFE_M.muzzle(mz, wp.auto ? 0.7 : 1);
  if (cin) { const eye = setDirect(); fxRifle(mz, _bd, wp === WEAPONS.barrett || wp.vm === 'mg'); CPROP.bullet.scale.setScalar(wp === WEAPONS.barrett || wp.vm === 'mg' ? 1.45 : 1);
    const fb = cineBullet(o, _bd, wp.speed, tt, mz); fb.tracer = !!(wp.tracer || wp.auto || wp.inc);
    cineStart(fb, { wsg: SET.spot ? -1 : 0, wp, launch: true, wide: !!eye, eye, from: mz, dir: _bd, prop: 'bullet', D: 0.42, R: wp.burst ? 3 : 0.8, lt: eye ? 2.6 : 1.5, tsW: 0.00007, tsL0: 0.0006, tsL: 0.03, tsF: clamp(tt / 5, 0.1, 0.6), hold: 2.4, fov: 34, fovL: 40, T: end }); }
  const dir = _bd.clone();
  if (hit || life) QUEUE.push({ t: tt, fn: () => bulletImpact(end, hit, life, wp, dir) }); /* a round that reaches nothing is spent: it does not go off in the sky */
  S.shake = Math.max(S.shake, wp.auto ? 0.06 : 0.25); if (S.vm) { S.vm.g.position.z += wp.auto ? 0.03 : 0.08; S.vmShot = S.time; }
  sfxGun(wp);
}
window.__wallHit = (p, B) => wallHit(p, B, WEAPONS.mg, null);
function wallHit(p, B, wp, dir) {
  const fx0 = Math.abs(p.x - (B.x - B.w / 2)), fx1 = Math.abs(p.x - (B.x + B.w / 2)), fz0 = Math.abs(p.z - (B.z - B.d / 2)), fz1 = Math.abs(p.z - (B.z + B.d / 2)), ft = Math.abs(p.y - (B.y + B.h));
  const m = Math.min(fx0, fx1, fz0, fz1, ft), n = new V3(m === fx0 ? -1 : m === fx1 ? 1 : 0, m === ft ? 1 : 0, m === fz0 ? -1 : m === fz1 ? 1 : 0);
  MK.bulletHole(p, n, wp.dmg > 30 ? 0.18 : 0.26, B);
  if (n.y > 0.5 || !WORLD.standingAt(B, p.x - n.x * 0.5, p.y, p.z - n.z * 0.5)) return;
  // the glass is found where the facade really has it: the same measure the wall shader uses, so the broken pane replaces the painted one exactly
  const sg = n.x !== 0 ? Math.sign(n.x) : Math.sign(n.z), u = n.x !== 0 ? p.z * sg : -p.x * sg, win = facadeWindow(B.kind, B.style, u, p.y - B.y);
  if (!win || Math.abs(u - win.u) > win.w / 2 + 0.12 || Math.abs(p.y - B.y - win.v) > win.h / 2 + 0.12 || win.v + win.h / 2 > B.h - 0.3 || rnd() > 0.7) return;
  const wy = B.y + win.v, wp2 = n.x !== 0 ? new V3(p.x, wy, win.u * sg) : new V3(-win.u * sg, wy, p.z);
  if (n.x !== 0 ? Math.abs(wp2.z - B.z) > B.d / 2 - win.w / 2 : Math.abs(wp2.x - B.x) > B.w / 2 - win.w / 2) return; /* a pane cut by the corner of the building is not a window */
  if (MK.brokenWindow(wp2, n, (B.pop || 0) + (B.mil || 0) > 0, B.fires ? 1 : 0, win.w, win.h, B)) {
    for (let i = 0; i < 8; i++) WORLD.spawnDebris(wp2.clone().addScaledVector(n, 0.2).add(new V3(rr(-0.5, 0.5), rr(-0.6, 0.6), rr(-0.5, 0.5))), new V3(rr(0.04, 0.12), 0.01, rr(0.04, 0.12)), n.clone().multiplyScalar(rr(0.5, 3)).add(new V3(0, rr(-1, 1), 0)), new V3(rr(-12, 12), rr(-12, 12), rr(-12, 12)), new THREE.Color(0x9ab8c8));
    sfxGlass(camera.position.distanceTo(wp2));
  }
}
function roundEffect(p, hit, wp) { // explosive and incendiary rounds
  if (wp.burst) { exHE(p, wp.burst, 'bld'); LIFE_M.blast(p, wp.burst * 4, wp.burst * 0.8); WORLD.blast(p, wp.burst * 3, { power: wp.burst * 0.5 }); }
  if (wp.inc && hit && rnd() < 0.12 && (hit.k === 'bld' || hit.k === 'prop' || hit.k === 'veh')) WORLD.ignite(p.x, p.y, p.z, 0.45, rr(20, 60), hit.k === 'bld' && hit.b ? hit.b.ref : null);
  if (wp.inc) for (let i = 0; i < 3; i++) { rdir(_v); ADD.spawn({ x: p.x, y: p.y, z: p.z, vx: _v.x * 4, vy: Math.abs(_v.y) * 5, vz: _v.z * 4, life: rr(0.3, 0.7), s0: 0.3, s1: 0.05, c0: [9, 4, 1, 1], c1: [3, 0.6, 0.1, 0], tile: 3, grav: 6 }); }
}
function bulletImpact(p, hit, life, wp, dir) {
  if (wp.burst || wp.inc) roundEffect(p, hit, wp);
  if (life) {
    if (life.k === 'car') { sparks(p, 4); LIFE_M.shoot(life, wp.dmg); return; }
    LIFE_M.shoot(life, wp.dmg); if (LIFE.blood) bloodMist(p.x, p.y, p.z, wp.dmg > 80 ? 1 : 0.55, dir.x, dir.z); else puff(p, [0.5, 0.45, 0.4, 0.5], 0.6);
    if (life.k === 'enemy') { S.score += 150; hitMarker(); toast('Nemico eliminato  +150', 'good'); hud(); }
    return;
  }
  if (!hit) return;
  if (hit.k === 'air') { sparks(p, 6); damageAir(hit.a, wp.dmg * (wp.burst ? 4 : 1)); return; }
  if (hit.k === 'veh') { sparks(p, 8); vehDamage(hit.v, wp.dmg * (wp.ap ? 1.6 : 1), wp.ap ? 'ap' : 'bullet'); if (wp.inc && rnd() < 0.15 && !hit.v.smoking) { hit.v.smoking = true; WORLD.ignite(hit.v.pos.x, hit.v.pos.y + 1.2, hit.v.pos.z, 0.7, 1e9); } return; }
  if (hit.k === 'water') { for (let i = 0; i < 4; i++) SMK.spawn({ x: p.x, y: 0.2, z: p.z, vx: rr(-0.5, 0.5), vy: rr(3, 7), vz: rr(-0.5, 0.5), life: rr(0.6, 1.2), s0: 0.3, s1: 1.2, c0: [0.9, 0.93, 0.94, 0.8], c1: [0.95, 0.96, 0.96, 0], tile: 0, grav: 9.8 }); return; }
  LIFE_M.alarm(p.x, p.z, 14);
  if (hit.k === 'prop') { WORLD.bulletHit(p.x, p.y, p.z, wp.dmg * 0.7); sparks(p, 3); puff(p, [0.55, 0.52, 0.48, 0.5], 0.5); return; }
  if (hit.k === 'bld' && hit.b && hit.b.ref) wallHit(p, hit.b.ref, wp, dir);
  puff(p, hit.k === 'bld' ? [0.72, 0.68, 0.6, 0.7] : [0.6, 0.53, 0.43, 0.7], wp.dmg > 30 ? 1.3 : 0.8);
  if (hit.k === 'bld' && wp.dmg > 30 && camera.position.distanceTo(p) < 1500) WORLD.spawnDebris(p.clone().addScaledVector(dir, -0.3), new V3(0.08, 0.06, 0.08), dir.clone().multiplyScalar(-rr(2, 6)).add(new V3(0, rr(1, 3), 0)), new V3(rr(-9, 9), rr(-9, 9), rr(-9, 9)), new THREE.Color(0xb8b0a0));
}
class Grenade {
  constructor(o, d, wp) { this.p = o.clone(); this.v = d.clone().multiplyScalar(wp.speed); this.wp = wp; this.t = 0; this.alive = true; }
  update(dt) {
    const sub = Math.max(1, Math.ceil(this.v.length() * dt / 6)), h = dt / sub;
    for (let i = 0; i < sub; i++) {
      this.t += h; this.v.y -= 9.81 * h; this.p.addScaledVector(this.v, h);
      const hh = hitTest(this.p) || (LIFE_M.carAt(this.p) ? { k: 'car' } : null);
      if (hh || this.t > 14) { this.boom(hh); return false; }
    }
    ADD.spawn({ x: this.p.x, y: this.p.y, z: this.p.z, life: 0.05, s0: Math.max(0.25, camera.position.distanceTo(this.p) * 0.002), s1: 0.1, c0: [4, 2.5, 1, 0.8], c1: [1, 0.4, 0.1, 0], tile: 3 });
    if (this.wp.vm === 'rpg' && this.t > 0.09 && this.t < 1.4 && (this.bf = (this.bf || 0) + dt) > 0.012) { this.bf = 0; _v2.copy(this.v).normalize(); fxRocket(_v.copy(this.p).addScaledVector(_v2, -0.55), _v2, 0.32); } /* the sustainer lights ten metres out */
    return true;
  }
  boom(h) {
    this.alive = false; const p = this.p.clone();
    if (this.wp.smoke) { smokeScreen(p, this.wp.smoke); return; }
    if (h && h.k === 'air') damageAir(h.a, 260);
    if (this.wp.fx === 'thermo') { exThermo(p, 0.5); LIFE_M.blast(p, this.wp.R * 1.4, 1.2); } else exHE(p, this.wp.s, h ? (h.k === 'water' ? 'water' : h.k === 'bld' || h.k === 'prop' ? 'bld' : 'ground') : 'ground');
    WORLD.blast(p, this.wp.R, { power: this.wp.power });
    for (const v of S.vehicles) if (v.alive && !v.hidden) { const d = v.pos.distanceTo(p); if (d < 4.5) vehDamage(v, d < 2.5 ? 45 : 20, 'gl'); }
  }
}
// enemy riflemen shoot back
function onEnemyFire(P, mz, d) {
  sfxCrack(d);
  if (S.free || S.mode !== 'play' || S.paused || CINE.on) return; /* nobody is hit while the film runs: the player cannot answer */
  // easier than before: lower odds per shot, a crowd of shooters does not add up linearly, and at most one hit every 1.5 s
  if ((S.shotT || 0) > S.time - 1) {} else { S.shotT = S.time; S.shooters = LIFE.enemies.filter((e) => e.alert && e.st !== 4 && e.st !== 3 && e.st !== 6).length; }
  const crowd = Math.min(1, Math.sqrt(6 / Math.max(1, S.shooters || 1)));
  const pHit = d > 1500 ? 0 : clamp(10 / d, 0.002, 0.025) * crowd * (S.zoom ? 1.15 : 1);
  if (S.time - (S.lastHit || -99) > 1.5 && rnd() < pHit) {
    S.lastHit = S.time; S.hp = Math.max(0, S.hp - rr(2, 5)); S.hurtT = 0; P.seen = 40;
    { camera.getWorldDirection(_A); const a = Math.atan2(P.x - camera.position.x, P.z - camera.position.z) - Math.atan2(_A.x, _A.z); let el = $('#dmgdir').firstChild; if (!el) { el = document.createElement('i'); $('#dmgdir').appendChild(el); } el.style.transition = 'none'; el.style.opacity = '1'; el.style.transform = `rotate(${(-a * 180 / Math.PI).toFixed(0)}deg) scale(2.4)`; requestAnimationFrame(() => requestAnimationFrame(() => { el.style.transition = 'opacity 1.8s ease-out'; el.style.opacity = '0'; })); } const hu = $('#hurt'); hu.style.transition = 'none'; hu.style.opacity = '0.85'; requestAnimationFrame(() => requestAnimationFrame(() => { hu.style.transition = 'opacity 1.2s ease-out'; hu.style.opacity = '0'; }));
    S.shake = Math.max(S.shake, 0.5); hud();
    if (S.hp <= 0) endMission(false, 'Sei stato colpito dai fucilieri nemici. Eliminali prima che ti inquadrino.');
  }
}
LIFE.onEnemyFire = onEnemyFire;
LIFE.onEnemyDead = () => { S.score += 80; hud(); };
/* ---------- weapons depots: one huge blast, then a long cook-off of secondary explosions and rockets ---------- */
function depotOf(tag) { return (S.depots || []).find((d) => d.tag === tag); }
WORLD.FX.ammo = (p, c) => {
  const d = depotOf(p.tag); if (!d || !d.alive) { if (p.t.name === 'ammo_bunker') cookoff(c, 0.5); return; }
  d.alive = false; S.depotsDown = (S.depotsDown || 0) + 1; S.score += 1500; toast('Deposito di armi distrutto  +1500', 'good'); hud();
  cookoff(new V3(d.x, d.y + 2, d.z), 1, d.r);
};
function cookoff(c, k = 1, r = 40) {
  exThermo(c, 4.5 * k); WORLD.detonate(c, 55 * k, 4 * k); LIFE_M.blast(c, 60 * k, 3);
  if (k >= 1) QUEUE.push({ t: 0.25, fn: () => mushroom(c, { Rf: 30, R: 220, H: 360, tau: 11, ft: 0.33, col: [0.14, 0.12, 0.1], glowK: 1.5 }) });
  screenFlash(c, 0.3 * k, 1.6); quake(c, 1.2 * k); ripple(c, 120 * k, 0.012); dustSkirt(c, 60 * k, 60, 22, 14);
  WORLD.ignite(c.x, c.y + 2, c.z, 5 * k, 1e9, null, { smolder: 900 });
  const N = Math.round(26 * k);
  for (let i = 0; i < N; i++) { const t = 0.6 + Math.pow(rnd(), 1.7) * 45; QUEUE.push({ t, fn: () => { const q = new V3(c.x + rr(-0.8, 0.8) * r, 0, c.z + rr(-0.8, 0.8) * r); q.y = W.H(q.x, q.z) + rr(0.5, 3); const s = rr(0.7, 2.4) * (t < 6 ? 1.4 : 1); if (rnd() < 0.3) exThermo(q, s * 0.8); else exHE(q, s, 'ground'); WORLD.blast(q, 4 * s, { power: s * 0.7 }); } }); }
  for (let i = 0; i < Math.round(30 * k); i++) QUEUE.push({ t: 0.3 + rnd() * 40, fn: () => { const a = rr(0, 6.283), el = rr(0.75, 1.45), sp = rr(22, 48); const o = new V3(c.x + rr(-0.5, 0.5) * r, c.y + 2, c.z + rr(-0.5, 0.5) * r); S.missiles.push(new CookRocket(o, new V3(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)).multiplyScalar(sp))); } });
  for (let i = 0; i < 160 * k; i++) QUEUE.push({ t: rr(0.5, 60), fn: () => { const q = new V3(c.x + rr(-0.6, 0.6) * r, c.y + rr(0, 4), c.z + rr(-0.6, 0.6) * r); for (let j = 0; j < 6; j++) { rdir(_v); ADD.spawn({ x: q.x, y: q.y, z: q.z, vx: _v.x * rr(8, 30), vy: Math.abs(_v.y) * rr(8, 30), vz: _v.z * rr(8, 30), life: rr(0.3, 1.1), s0: 0.3, s1: 0.08, c0: [9, 6, 2, 1], c1: [3, 1, 0.2, 0], tile: 3, grav: 9.8 }); } if (rnd() < 0.3) sfxPop(camera.position.distanceTo(q)); } });
}
class CookRocket {
  constructor(o, v) { this.p = o; this.v = v; this.t = 0; this.alive = true; this.fuel = rr(0.3, 0.9); }
  update(dt) {
    this.t += dt; if (this.t < this.fuel) this.v.addScaledVector(_v.copy(this.v).normalize(), 25 * dt); this.v.y -= 9.81 * dt; this.p.addScaledVector(this.v, dt);
    SMK.spawn({ x: this.p.x, y: this.p.y, z: this.p.z, vx: rr(-0.5, 0.5), vy: rr(-0.5, 0.5), vz: rr(-0.5, 0.5), life: rr(3, 6), s0: 0.8, s1: rr(4, 7), c0: [0.7, 0.7, 0.7, 0.55], c1: [0.6, 0.6, 0.62, 0], tile: ri(0, 1), drag: 0.6, wind: 0.8 });
    if (this.t < this.fuel) ADD.spawn({ x: this.p.x, y: this.p.y, z: this.p.z, life: 0.06, s0: 2.5, s1: 1, c0: [8, 4, 1.4, 1], c1: [2, 0.6, 0.1, 0], tile: 3 });
    const h = this.t > 0.4 && hitTest(this.p);
    if (h || this.t > 25) { this.alive = false; const q = this.p.clone(); exHE(q, rr(0.9, 1.6), h && h.k === 'bld' ? 'bld' : 'ground'); WORLD.blast(q, 5, { power: 1 }); if (h && h.k === 'veh') vehDamage(h.v, 200, 'he'); return false; }
    return true;
  }
}
/* ---------- weapon viewmodels: built in vm.js ---------- */
function pickVM() {
  const M = S.M; if (!M || M.weapon === 'ballistic') return null;
  const wp = S.arsenal ? WEAPONS[S.weapon] : null; return VM[(wp && wp.vm) || M.weapon] || VM[M.weapon];
}
function syncVM() { applyCosmetics(); for (const k in VM) VM[k].g.visible = false; S.vm = pickVM(); if (S.vm) S.vm.g.visible = !S.zoom; }

const AU = { ctx: null };
function auInit() {
  if (AU.ctx) { if (AU.ctx.state === 'suspended') AU.ctx.resume().catch(() => {}); return; }
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext; const c = new Ctx(); AU.ctx = c;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.connect(c.destination);
    AU.master = c.createGain(); AU.master.gain.value = 0.85; AU.master.connect(comp);
    const len = c.sampleRate * 2, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    AU.noise = buf;
  } catch (e) { AU.ctx = null; }
}
function nsrc() { const s = AU.ctx.createBufferSource(); s.buffer = AU.noise; s.loop = true; s.playbackRate.value = rr(0.9, 1.1); return s; }
function envG(t0, a, peak, dec) { const g = AU.ctx.createGain(); g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + a); g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + dec); return g; }
function chain(...n) { for (let i = 0; i < n.length - 1; i++) n[i].connect(n[i + 1]); return n[0]; }
function filt(type, f, q = 0.7) { const b = AU.ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; }
function sfxLaunch(big = false) {
  if (!AU.ctx) return; const c = AU.ctx, t = c.currentTime;
  const s1 = nsrc(); chain(s1, filt('bandpass', big ? 500 : 1100, 0.6), envG(t, 0.004, big ? 1.4 : 1.0, big ? 3.5 : 0.9), AU.master); s1.start(t); s1.stop(t + 5);
  const s2 = nsrc(); chain(s2, filt('lowpass', 260), envG(t, 0.01, big ? 2 : 1.3, big ? 2.2 : 1.1), AU.master); s2.start(t); s2.stop(t + 4);
  const o = c.createOscillator(); o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.4); chain(o, envG(t, 0.005, 0.7, 0.45), AU.master); o.start(t); o.stop(t + 0.6);
}
function sfxBoom(dist, big, size = 1) {
  if (!AU.ctx) return; const c = AU.ctx, t = c.currentTime + Math.min(dist / 343, 8);
  const vol = big ? clamp(1.2 + size * 0.15, 1.2, 2.6) : clamp(700 * Math.sqrt(size) / (dist + 150), 0.1, 1.4), dec = big ? 4 + size * 0.5 : 2.4 * Math.sqrt(size);
  const s = nsrc(), lp = filt('lowpass', big ? 900 : 1400, 0.8); lp.frequency.setValueAtTime(big ? 900 : 1600 * clamp(500 / dist, 0.25, 1), t); lp.frequency.exponentialRampToValueAtTime(110, t + dec * 0.7);
  chain(s, lp, envG(t, 0.008, vol, dec), AU.master); s.start(t); s.stop(t + dec + 0.5);
  const o = c.createOscillator(); o.frequency.setValueAtTime(big ? 38 : 55, t); o.frequency.exponentialRampToValueAtTime(25, t + 1.5); chain(o, envG(t, 0.02, vol * 0.9, big ? 4 : 1.1), AU.master); o.start(t); o.stop(t + 5);
}
function sfxNuke(dist, Y) {
  if (!AU.ctx) return; const c = AU.ctx, t0 = c.currentTime, t = t0 + Math.min(dist / 343, 14);
  const s = nsrc(), lp = filt('lowpass', 420, 0.7); lp.frequency.setValueAtTime(420, t); lp.frequency.exponentialRampToValueAtTime(60, t + 14);
  chain(s, lp, envG(t, 0.05, 2.6, 16), AU.master); s.start(t); s.stop(t + 17);
  const o = c.createOscillator(); o.frequency.setValueAtTime(30, t); o.frequency.exponentialRampToValueAtTime(18, t + 6); chain(o, envG(t, 0.05, 2.2, 9), AU.master); o.start(t); o.stop(t + 10);
  const s2 = nsrc(); chain(s2, filt('highpass', 2500, 0.5), envG(t0, 0.01, 0.25, 1.2), AU.master); s2.start(t0); s2.stop(t0 + 1.5);
}
function sfxWhistle(dur) { if (!AU.ctx) return; const c = AU.ctx, t = c.currentTime, o = c.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(1900, t); o.frequency.exponentialRampToValueAtTime(380, t + dur); const g2 = c.createGain(); g2.gain.setValueAtTime(0.0001, t); g2.gain.exponentialRampToValueAtTime(0.22, t + dur * 0.8); g2.gain.exponentialRampToValueAtTime(0.0001, t + dur); chain(o, g2, AU.master); o.start(t); o.stop(t + dur + 0.1); }
function sfxJet() { if (!AU.ctx) return; const c = AU.ctx, t = c.currentTime, s = nsrc(), bp = filt('bandpass', 700, 0.5); bp.frequency.setValueAtTime(1400, t); bp.frequency.exponentialRampToValueAtTime(300, t + 2.5); chain(s, bp, envG(t, 0.6, 1.0, 2.2), AU.master); s.start(t); s.stop(t + 3.2); }
function sfxGun(wp) { if (!AU.ctx) return; const c = AU.ctx, t = c.currentTime, big = wp.kind === 'gun' && !wp.auto; const s = nsrc(); chain(s, filt('lowpass', big ? 2600 : 1800, 0.8), envG(t, 0.002, big ? 1.1 : wp.kind === 'gl' ? 0.5 : 0.65, big ? 0.5 : 0.12), AU.master); s.start(t); s.stop(t + 0.6); const o = c.createOscillator(); o.frequency.setValueAtTime(big ? 120 : wp.kind === 'gl' ? 70 : 95, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.1); chain(o, envG(t, 0.002, big ? 0.6 : 0.4, 0.12), AU.master); o.start(t); o.stop(t + 0.2); }
function sfxCrack(d) { if (!AU.ctx) return; const c = AU.ctx, t = c.currentTime + rr(0, 0.02), v = clamp(300 / d, 0.04, 0.4); const s = nsrc(); chain(s, filt('highpass', 1800, 0.7), envG(t, 0.001, v, 0.05), AU.master); s.start(t); s.stop(t + 0.1); const s2 = nsrc(); const t2 = t + d / 343; chain(s2, filt('lowpass', 700, 0.7), envG(t2, 0.005, v * 0.6, 0.25), AU.master); s2.start(t2); s2.stop(t2 + 0.4); }
function sfxGlass(d) { if (!AU.ctx) return; const c = AU.ctx, t = c.currentTime + Math.min(d / 343, 5), v = clamp(250 / d, 0.02, 0.25); for (let k = 0; k < 3; k++) { const s = nsrc(); chain(s, filt('highpass', 4000 + k * 1500, 2), envG(t + k * 0.03, 0.001, v, 0.15), AU.master); s.start(t + k * 0.03); s.stop(t + 0.3); } }
function sfxPop(d) { if (!AU.ctx) return; const c = AU.ctx, t = c.currentTime + Math.min(d / 343, 6); const s = nsrc(); chain(s, filt('bandpass', rr(600, 1400), 1), envG(t, 0.002, clamp(400 / d, 0.03, 0.3), 0.08), AU.master); s.start(t); s.stop(t + 0.15); }
let ambient = null;
function ambientSet(kind) { if (!AU.ctx) return; if (ambient) { try { ambient.g.gain.setTargetAtTime(0.0001, AU.ctx.currentTime, 0.5); ambient.s.stop(AU.ctx.currentTime + 2); } catch (e) {} ambient = null; } const v = kind === 'temporale' ? 0.22 : kind === 'pioggia' ? 0.14 : kind === 'sabbia' ? 0.16 : kind === 'neve' ? 0.03 : 0; if (!v) return; const s = nsrc(), gg = AU.ctx.createGain(); gg.gain.value = 0.0001; chain(s, filt(kind === 'sabbia' ? 'bandpass' : 'lowpass', kind === 'sabbia' ? 500 : 2600, 0.6), gg, AU.master); s.start(); gg.gain.setTargetAtTime(v, AU.ctx.currentTime, 1.5); ambient = { s, g: gg }; }
WEATHER.onThunder = (d) => { sfxBoom(d, false, 4); };
let hiss = null;
function hissStart() { if (!AU.ctx) return; hissStop(); const s = nsrc(), g = AU.ctx.createGain(); g.gain.value = 0.0001; chain(s, filt('bandpass', 2300, 1.4), g, AU.master); s.start(); hiss = { s, g }; }
function hissSet(v) { if (hiss) hiss.g.gain.setTargetAtTime(v, AU.ctx.currentTime, 0.05); }
function hissStop() { if (hiss) { try { hiss.g.gain.setTargetAtTime(0.0001, AU.ctx.currentTime, 0.08); hiss.s.stop(AU.ctx.currentTime + 0.4); } catch (e) {} hiss = null; } }
function click(f = 1400, d = 0.035, v = 0.25, delay = 0) { if (!AU.ctx) return; const t = AU.ctx.currentTime + delay, o = AU.ctx.createOscillator(); o.type = 'square'; o.frequency.value = f; chain(o, filt('bandpass', f, 2), envG(t, 0.002, v, d), AU.master); o.start(t); o.stop(t + d + 0.05); }

/* ======================= guided missile ======================= */
class TowMissile {
  constructor(origin, dir, wp = WEAPONS.tow) {
    this.wp = wp;
    this.p = origin.clone(); this.d = dir.clone().normalize(); this.v = 50; this.t = 0; this.alive = true; this.free = false; this.start = origin.clone();
    this.pts = [origin.clone()]; this.age = [0]; this.acc = 0; this.deadT = 0; this.trail = 0;
    this.wire = WIRES[wireIdx++ % WIRES.length]; this.wire.mesh.visible = true; this.wire.mat.uniforms.op.value = 0.92;
    missileMesh.visible = true; hissStart();
  }
  update(dt) {
    this.t += dt;
    if (this.alive) {
      this.v = this.t < 0.55 ? 50 + this.t * 270 : this.wp.speed;
      if (!this.free && this.t > 0.1) {
        const sg = sight(); _A.copy(sg.dir); const O = sg.pos;
        _v.copy(this.p).sub(O); const along = _v.dot(_A);
        // command to line of sight: close the lateral error and feed forward the LOS rotation
        const tau = this.t < 0.8 ? 0.45 : 0.32;
        // fly a little above the line of sight (like the real TOW) so the missile clears ridges and walls the sight only just clears; converge for the last 150 m
        const rem = (S.rangeD && S.zoom ? S.rangeD : 2000) - along, lift = Math.min(2.2, 0.3 + along * 0.015) * clamp(rem / 150, 0, 1);
        _v2.copy(O).addScaledVector(_A, along).sub(this.p); _v2.y += lift; _v2.multiplyScalar(1 / tau);
        if (this.Ap && dt > 0) { _v.copy(_A).sub(this.Ap).multiplyScalar(along / dt); _v.addScaledVector(_A, -_v.dot(_A)); _v2.add(_v); }
        _v2.addScaledVector(_A, this.v).normalize();
        (this.Ap || (this.Ap = new V3())).copy(_A);
        const ang = this.d.angleTo(_v2), turn = (this.t < 0.7 ? 3.4 : 2.6) * dt;
        if (ang > 1e-5) this.d.lerp(_v2, Math.min(1, turn / ang)).normalize();
        this.d.x += Math.sin(this.t * 11.3) * 0.0012; this.d.y += Math.cos(this.t * 9.1) * 0.0012; this.d.normalize();
      }
      if (this.free) { this.d.y -= 9.8 * dt / this.v; this.d.normalize(); }
      const dist = this.v * dt, n = Math.max(1, Math.ceil(dist / 1.4));
      for (let k = 0; k < n; k++) { this.p.addScaledVector(this.d, dist / n); const h = hitTest(this.p); if (h) { this.impact(h); break; } }
      if (this.alive) {
        if (!this.free && this.p.distanceTo(this.start) > S.M.maxRange) { this.free = true; toast('Filo spezzato', 'bad'); }
        if (this.t > 28) this.impact({ k: 'air' });
        this.acc += dist; if (this.acc > 4.5) { this.acc = 0; if (!this.free) { this.pts.push(this.p.clone()); this.age.push(0); } }
        this.trail += dt; if (this.trail > 0.035) { this.trail = 0; SMK.spawn({ x: this.p.x, y: this.p.y, z: this.p.z, vy: 0.3, life: 1.3, s0: 0.35, s1: 2.2, c0: [0.75, 0.74, 0.72, 0.3], c1: [0.8, 0.8, 0.8, 0], tile: ri(0, 1), drag: 1, wind: 0.5 }); }
        missileMesh.position.copy(this.p); missileMesh.lookAt(_v.copy(this.p).add(this.d));
        const dc = camera.position.distanceTo(this.p), wpp = 2 * dc * Math.tan(camera.fov * Math.PI / 360) / innerHeight;
        missileMesh.userData.flare.scale.setScalar(Math.max(1.6, wpp * 16) * (0.85 + 0.3 * Math.sin(this.t * 60)) * (CINE.on ? 0.4 : 1));
        hissSet(0.22 * clamp(120 / (dc + 40), 0.05, 1));
      }
    } else {
      this.deadT += dt; this.wire.mat.uniforms.op.value = Math.max(0, 0.92 * (1 - this.deadT / 3));
    }
    for (let i = 1; i < this.pts.length; i++) { this.age[i] += dt; this.pts[i].y -= Math.min(this.age[i] * 0.35, 3.5) * dt; }
    const show = this.alive && !this.free ? [...this.pts, this.p] : this.pts;
    this.wire.set(show);
    if (!this.alive && this.deadT > 3) { this.wire.mesh.visible = false; return false; }
    return true;
  }
  impact(h) {
    this.alive = false; missileMesh.visible = false; hissStop();
    const p = this.p; window.__lastImpact = { k: h.k, p: [p.x, p.y, p.z].map(Math.round), t: +this.t.toFixed(1), name: h.b && h.b.ref && h.b.ref.t ? h.b.ref.t.name : (h.b && h.b.k) };
    if (h.k === 'depot') { S.depot.alive = false; S.score += 1000; S.hits++; toast('Deposito di carburante distrutto  +1000', 'good'); hitMarker(); megaExplosion(new V3(S.depot.x, S.depot.y + 5, S.depot.z), 2); hud(); return; }
    if (h.k === 'air') { explode(p, 1.3, 'veh'); damageAir(h.a, 9999); S.hits++; return; }
    if (h.k === 'veh') {
      if (h.v.type === 'tank' && h.v.alive && !this.wp.tandem && (this.wp.frag || this.wp.fx === 'thermo' || (!h.v.eraGone && rnd() < 0.35))) { h.v.eraGone = true; explode(p, 1.1, 'veh'); vehDamage(h.v, 30, 'tow'); toast(this.wp.frag ? 'Carro: il colpo a frammentazione non perfora' : 'Corazza reattiva: colpo assorbito, ritenta', 'bad'); if (!h.v.smoking) { h.v.smoking = true; WORLD.ignite(h.v.pos.x, h.v.pos.y + 1.5, h.v.pos.z, 0.6, 1e9, null, { noFlame: true }); } return; }
      if (this.wp.fx === 'thermo') detonateWeapon(this.wp, p, 'veh'); else { explode(p, h.v.type === 'tank' || h.v.type === 'truck' ? 1.5 : 1.3, 'veh'); WORLD.blast(p, 3.5, { power: 0.8 }); if (this.wp.frag) LIFE_M.blast(p, 9, 1); } if (h.v.alive) h.v.destroy(false, (this.wp.power || 1) * 1.2); else { S.hits++; } return; }
    detonateWeapon(this.wp, p, h.k === 'water' ? 'water' : h.k === 'bld' || h.k === 'prop' ? 'bld' : h.k === 'air' ? 'veh' : 'ground');
    // splash damage on near vehicles
    for (const v of S.vehicles) if (v.alive && !v.hidden && v.pos.distanceTo(p) < 4.5 && v.type !== 'tank' && v.type !== 'apc') { v.destroy(); return; }
    if (h.k === 'ground' || h.k === 'water') toast('Mancato', 'bad');
  }
}

/* ======================= ballistic rocket (map 3) ======================= */
const RIG_OFF = new V3(3.5, 3.9, -8 + 5.6); // pivot in rig-local space (truck + pivot)
function rocketStart(yaw, elev, origin) {
  // tip of the rail at launch, and direction
  const dir = new V3(0, 0, -1).applyEuler(new THREE.Euler(elev, yaw, 0, 'YXZ'));
  const pivot = RIG_OFF.clone().applyEuler(new THREE.Euler(0, yaw, 0)).add(origin);
  const p = pivot.clone().addScaledVector(dir, 6.1).add(new V3(0, 0.75, 0).applyEuler(new THREE.Euler(elev, yaw, 0, 'YXZ')));
  return { p, dir };
}
function simRange(elev) {
  const { p, dir } = rocketStart(0, elev, new V3(0, 0, 0)); const v = new V3(); let t = 0; const dt = 1 / 30;
  let speed = 40;
  while (t < 200) {
    if (t < 1.0) { speed = 40 + t * 260; v.copy(dir).multiplyScalar(speed); } else v.y -= 9.8 * dt;
    p.addScaledVector(v, dt); t += dt; if (p.y < 0 && t > 1) break;
  }
  return Math.hypot(p.x, p.z);
}
let FIRE_TABLE = null;
class Rocket {
  constructor(p, dir, wk = 'bal') { this.wk = wk; this.p = p.clone(); this.dir = dir.clone(); this.v = new V3(); this.t = 0; this.alive = true; this.trail = 0; rocketMesh.visible = true; rocketFlame.visible = true; }
  update(dt) {
    if (!this.alive) return;
    const sub = Math.max(1, Math.ceil(dt / (1 / 30)));
    for (let i = 0; i < sub; i++) {
      const h = dt / sub; this.t += h;
      if (this.t < 1.0) this.v.copy(this.dir).multiplyScalar(40 + this.t * 260); else this.v.y -= 9.8 * h;
      this.p.addScaledVector(this.v, h);
      const hit = this.t > 1 && (this.p.y < W.H(this.p.x, this.p.z) || W.grid.hit(this.p.x, this.p.y, this.p.z));
      if (hit) { this.impact(); return; }
    }
    rocketMesh.position.copy(this.p); rocketMesh.lookAt(_v.copy(this.p).add(this.v));
    _v.copy(this.v).normalize(); rocketFlame.position.copy(this.p).addScaledVector(_v, -6.5);
    const dc = camera.position.distanceTo(this.p), wpp = 2 * dc * Math.tan(camera.fov * Math.PI / 360) / innerHeight;
    rocketFlame.scale.setScalar(Math.max(CINE.on ? 2.4 : 7, wpp * 22) * (0.85 + 0.3 * Math.sin(this.t * 50)));
    this.trail += dt; const rate = S.ts > 1 ? 0.06 : 0.02;
    if (this.trail > rate) { this.trail = 0; const q = rocketFlame.position; SMK.spawn({ x: q.x, y: q.y, z: q.z, vx: rr(-1, 1), vy: rr(-1, 1), vz: rr(-1, 1), life: rr(6, 10), s0: 2.5, s1: rr(14, 22), c0: [0.55, 0.55, 0.58, 0.7], c1: [0.4, 0.42, 0.48, 0], tile: ri(0, 1), drag: 0.4, wind: 0.6 }); ADD.spawn({ x: q.x, y: q.y, z: q.z, life: 0.35, s0: 4, s1: 1.5, c0: [6, 3, 1, 1], c1: [2, 0.4, 0.05, 0], tile: 2 }); }
  }
  impact() {
    this.alive = false; rocketMesh.visible = false; rocketFlame.visible = false;
    const p = this.p.clone(); p.y = W.H(p.x, p.z) + 2;
    if (this.wk === 'bal') megaExplosion(p, 1.15); else detonateWeapon(WEAPONS[this.wk], p, 'ground');
    let best = null, bd = 1e9; for (const b of S.info.bases) { const d = Math.hypot(b.x - p.x, b.z - p.z); if (d < bd) { bd = d; best = b; } }
    const ok = bd < 320 && best.alive; let pts = Math.max(0, Math.round(1000 - bd * 1.6));
    if (ok) { best.alive = false; S.kills++; S.hits++; pts += 500; WORLD.ignite(best.x, best.y + 6, best.z, 4, 1e9, null); }
    S.score += pts; S.results.push(bd);
    S.pendingMsg = ok ? [`Bersaglio distrutto · impatto a ${Math.round(bd)} m  +${pts}`, 'good'] : [`Impatto a ${Math.round(bd)} m dal bersaglio più vicino  +${pts}`, pts > 300 ? 'good' : 'bad'];
    S.phase = 'result'; S.phaseT = 0; S.ts = 1; hud();
  }
}

/* ======================= HUD ======================= */
const hudEl = $('#hud'), scopeEl = $('#scope'), retEl = $('#ret'), rngEl = $('#rng'), degEl = $('#deg'), degv = $('#degv'), binoEl = $('#bino');
function toast(msg, kind = '', ms = 1950) { const t = document.createElement('div'); t.className = 'toast ' + kind; t.textContent = msg; if (ms > 1950) t.style.animationDuration = (ms / 1000) + 's'; const box = $('#toasts'); box.appendChild(t); while (box.children.length > 3) box.firstChild.remove(); setTimeout(() => t.remove(), ms); }
function hud() {
  const M = S.M; if (!M || S.mode !== 'play') return;
  const m = M.mission;
  if (m.ballistic) $('#obj').innerHTML = `Bersagli <b>${S.kills}/3</b><small>Rampa · ${S.tod}</small>`;
  else { const L = objList(); $('#obj').innerHTML = L.map(([n, a, b]) => `<span class="ob${a >= b ? ' ok' : ''}">${n} <b>${Math.min(a, b)}/${b}</b></span>`).join('') + `<small>Fuggiti ${S.esc} · Civili ${LIFE.stats.civDead}</small>`; }
  $('#civ').innerHTML = `Popolazione <b>${Math.max(0, Math.round(LIFE.popTotal)).toLocaleString('it-IT')}</b> · Vittime civili <b class="${LIFE.stats.civDead ? 'bad' : ''}">${LIFE.stats.civDead.toLocaleString('it-IT')}</b>${S.violations ? ' · Violazioni ' + S.violations : ''}`;
  $('#hpv').style.width = S.hp + '%'; $('#hpbar').classList.toggle('low', S.hp < 35);
  $('#score').innerHTML = `${S.score.toLocaleString('it-IT')}<small>punti</small>`;
  if (S.arsenal) { const a = S.arsenal[S.weapon]; $('#ammon').textContent = (a === Infinity ? '∞' : a) + ' ' + WEAPONS[S.weapon].short; $('#pips').innerHTML = ''; renderWeapons(); }
  else { $('#ammon').textContent = S.ammo; const tot = m.ammo; $('#pips').innerHTML = Array.from({ length: tot }, (_, i) => `<i class="${i < S.ammo ? '' : 'off'}"></i>`).join(''); }
  if (S.free) $('#obj').innerHTML = `Distrutti <b>${S.kills}</b><small>Libero · ${WORLD.stats().destroyed} oggetti · civili ${LIFE.stats.civDead}</small>`;
}
function layoutScope() {
  const Wd = innerWidth, Hd = innerHeight, r = Math.min(Wd * 0.6, Hd * 0.47);
  const mask = scopeEl.querySelector('.mask');
  mask.style.setProperty('--r0', r * 0.9 + 'px'); mask.style.setProperty('--r1', r * 0.985 + 'px'); mask.style.setProperty('--r2', r * 1.02 + 'px');
  const cx = Wd / 2, cy = Hd / 2, kind = S.M ? S.M.reticle : 'a';
  retEl.setAttribute('viewBox', `0 0 ${Wd} ${Hd}`);
  let s = '';
  const RC = CAR.cos('rc').val, RS = CAR.C.cos.ret; const L = (x1, y1, x2, y2, w = 1.3) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${RC}" stroke-width="${w}"/>`;
  // the glass in front of the eye: darker towards the rim, the bright edge of the tube, a fringe of colour where the lens bends light hardest, and the dust and smudges every field optic carries.
  // Drawn once when the sight comes up — nothing here is redrawn per frame.
  { let q = 7; const rnd2 = () => { q = (q * 16807) % 2147483647; return q / 2147483647; };
    s += `<defs><filter id="lb" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="${(r * 0.03).toFixed(1)}"/></filter><radialGradient id="lv" gradientUnits="userSpaceOnUse" cx="${cx}" cy="${cy}" r="${r}"><stop offset="0.55" stop-color="#000" stop-opacity="0"/><stop offset="0.9" stop-color="#000" stop-opacity="0.26"/><stop offset="1" stop-color="#000" stop-opacity="0.62"/></radialGradient></defs>`;
    s += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#lv)"/><circle cx="${cx}" cy="${cy}" r="${r * 0.93}" fill="none" stroke="rgba(90,150,255,.13)" stroke-width="${r * 0.02}" filter="url(#lb)"/><circle cx="${cx}" cy="${cy}" r="${r * 0.955}" fill="none" stroke="rgba(255,170,90,.1)" stroke-width="${r * 0.02}" filter="url(#lb)"/>`;
    s += `<circle cx="${cx}" cy="${cy}" r="${r * 0.992}" fill="none" stroke="rgba(160,178,196,.2)" stroke-width="${Math.max(1.5, r * 0.008)}"/><path d="M${cx - r * 0.72} ${cy - r * 0.68}A${r * 0.992} ${r * 0.992} 0 0 1 ${cx + r * 0.2} ${cy - r * 0.972}" fill="none" stroke="rgba(225,235,245,.3)" stroke-width="${Math.max(1.5, r * 0.009)}"/>`;
    for (let i = 0; i < 5; i++) { const a = rnd2() * 6.283, d = r * (0.42 + rnd2() * 0.45); s += `<ellipse cx="${(cx + Math.cos(a) * d).toFixed(1)}" cy="${(cy + Math.sin(a) * d).toFixed(1)}" rx="${(r * (0.05 + rnd2() * 0.09)).toFixed(1)}" ry="${(r * (0.03 + rnd2() * 0.06)).toFixed(1)}" fill="rgba(205,210,215,${(0.03 + rnd2() * 0.035).toFixed(3)})" filter="url(#lb)" transform="rotate(${(rnd2() * 180).toFixed(0)} ${cx} ${cy})"/>`; }
    for (let i = 0; i < 16; i++) { const a = rnd2() * 6.283, d = r * (0.3 + rnd2() * 0.66); s += `<circle cx="${(cx + Math.cos(a) * d).toFixed(1)}" cy="${(cy + Math.sin(a) * d).toFixed(1)}" r="${(0.6 + rnd2() * 1.5).toFixed(1)}" fill="rgba(18,18,18,${(0.14 + rnd2() * 0.2).toFixed(2)})"/>`; }
    for (let i = 0; i < 2; i++) { const a = rnd2() * 6.283, d = r * (0.45 + rnd2() * 0.3), x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d, l = r * (0.08 + rnd2() * 0.1), b = rnd2() * 6.283; s += `<line x1="${x.toFixed(1)}" y1="${y.toFixed(1)}" x2="${(x + Math.cos(b) * l).toFixed(1)}" y2="${(y + Math.sin(b) * l).toFixed(1)}" stroke="rgba(230,235,240,.07)" stroke-width="0.8"/>`; } }
  // true angular marks: the spacing follows the magnification, so one mil is always one mil
  const ppm = S.M ? (Hd / 2) / Math.tan(curScopeFov() * Math.PI / 360) / 1000 : 6, TX = (x, y, t, a = 'middle') => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" fill="${RC}" font-size="10" font-family="Barlow Condensed" text-anchor="${a}" opacity="0.85">${t}</text>`;
  const mils = (vert) => { const st = [1, 2, 5, 10, 20, 50].find((m) => m * ppm >= 10) || 50, major = st === 2 ? 10 : st * 5; let o = '';
    for (let m = st; m * ppm < r * 0.92; m += st) { const d = m * ppm, big = m % major === 0, h = big ? 8 : 4; o += L(cx - d, cy - h, cx - d, cy + h, 1) + L(cx + d, cy - h, cx + d, cy + h, 1); if (big) o += TX(cx + d, cy - h - 4, m) + TX(cx - d, cy - h - 4, m);
      if (vert && d < r * 0.6) { o += L(cx - h, cy + d, cx + h, cy + d, 1); if (big) o += TX(cx + h + 4, cy + d + 3.5, m, 'start'); } } return o; };
  // range by eye: stand a vehicle 2.5 m tall on the base line — the bar it reaches gives the distance in hundreds of metres
  const stadia = (bx, by) => { let o = L(bx - 6, by, bx + 6 * 21 + 6, by, 1.1), d = ''; [4, 6, 8, 10, 15, 20, 30].forEach((n, i) => { const x = bx + i * 21, h = 2.5 / (n * 100) * 1000 * ppm; if (h > r * 0.36) return; o += L(x, by, x, by - h, 1.2) + TX(x, by + 11, n); d += (d ? 'L' : 'M') + x.toFixed(1) + ' ' + (by - h).toFixed(1); }); return o + `<path d="${d}" fill="none" stroke="${RC}" stroke-width="0.8" stroke-dasharray="3 3" opacity="0.7"/>`; };
  if (kind === 'a') {
    const g = 9; s += L(cx - r * 1.1, cy, cx - g, cy) + L(cx + g, cy, cx + r * 1.1, cy) + L(cx, cy - r * 0.62, cx, cy - g) + L(cx, cy + g, cx, cy + r * 0.62);
    s += mils(true) + stadia(cx - r * 0.74, cy + r * 0.5) + `<circle cx="${cx}" cy="${cy}" r="1.4" fill="${RC}"/>`;
    rngEl.style.top = cy + r * 0.32 + 'px';
  } else if (kind === 'b') { s += mils(false) + stadia(cx - r * 0.74, cy + r * 0.5);
    const rc = Math.min(Wd, Hd) * 0.12;
    s += L(cx - r * 1.1, cy, cx + r * 1.1, cy) + L(cx, cy - r, cx, cy + r) + `<circle cx="${cx}" cy="${cy}" r="${rc}" fill="none" stroke="${RC}" stroke-width="1.4"/>`;
    s += `<path d="M${cx - 8} ${cy + rc * 0.42}L${cx} ${cy + rc * 0.28}L${cx + 8} ${cy + rc * 0.42}" fill="none" stroke="${RC}" stroke-width="1.4"/>`;
    rngEl.style.top = cy + r * 0.55 + 'px';
  } else {
    // PSO-style reticle: mil scales and stadiametric curve
    const u = r / 56; const col = RC !== 'rgba(8,8,8,.9)' ? RC : S.M && S.M.env.stars ? 'rgba(236,228,206,.9)' : 'rgba(12,12,12,.92)';
    const T = (x, y, t, a = 'middle') => `<text x="${x}" y="${y}" fill="${col}" font-size="${Math.max(8, u * 2.4)}" font-family="Barlow Condensed" text-anchor="${a}">${t}</text>`;
    const L = (x1, y1, x2, y2, w = 1.3) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${col}" stroke-width="${w}"/>`;
    s += L(cx - r, cy, cx + r, cy, 1.5) + L(cx, cy - 80 * u * 0.62, cx, cy + 52 * u * 0.62, 1.5);
    for (let k = -50; k <= 50; k += 2) { if (!k) continue; const x = cx + k * u * 0.9, hgt = k % 10 === 0 ? 9 : 5; s += L(x, cy - hgt, x, cy + (k % 10 === 0 ? 0 : 0), 1.1); if (k % 10 === 0) s += T(x, cy + 13, Math.abs(k)); }
    for (let k = -50; k <= 70; k += 2) { if (!k) continue; const y = cy - k * u * 0.62, w2 = k % 10 === 0 ? 9 : 5; s += L(cx - w2, y, cx + w2, y, 1.1); if (k % 10 === 0) s += T(cx - 22, y + 4, Math.abs(k), 'end'); }
    const bx = cx - 52 * u, by = cy + 30 * u; let d = ''; [10, 8, 6, 4, 2].forEach((n, i) => { const x = bx + i * 7.5 * u, y = by - (i * i) * 1.1 * u; d += (i ? 'L' : 'M') + x + ' ' + y; s += T(x, y - 6, n); });
    s += `<path d="${d}" fill="none" stroke="${col}" stroke-width="1.3" stroke-dasharray="4 3"/>` + L(bx - 4 * u, by + 4 * u, bx + 34 * u, by + 4 * u, 1.3) + T(bx + 37 * u, by + 7 * u, '1,7', 'start');
    rngEl.style.top = cy + r * 0.6 + 'px'; degEl.style.top = cy + r * 0.66 + 'px';
  }
  if (kind === 'a' || kind === 'b') { // optional reticle styles bought in the armoury
    if (RS === 'ret_mil') for (let k = 1; k <= 10; k++) { const d = k * r * 0.085; for (const [x, y] of [[cx + d, cy], [cx - d, cy], [cx, cy + d], [cx, cy - d]]) if (Math.abs(y - cy) < r * 0.6) s += `<circle cx="${x}" cy="${y}" r="${k % 5 ? 1.8 : 2.8}" fill="${RC}"/>`; }
    if (RS === 'ret_chev') s += `<path d="M${cx - 14} ${cy + 14}L${cx} ${cy}L${cx + 14} ${cy + 14}" fill="none" stroke="${RC}" stroke-width="2"/>`;
    if (RS === 'ret_dot') s += `<circle cx="${cx}" cy="${cy}" r="${r * 0.16}" fill="none" stroke="${RC}" stroke-width="1.6"/><circle cx="${cx}" cy="${cy}" r="2.6" fill="${RC}"/>`;
  }
  retEl.innerHTML = s;
  // binocular mask
  const br = Math.min(Wd * 0.33, Hd * 0.3), off = br * 0.78;
  $('#binosvg').setAttribute('viewBox', `0 0 ${Wd} ${Hd}`);
  $('#binosvg').innerHTML = `<defs><filter id="bb"><feGaussianBlur stdDeviation="${br * 0.05}"/></filter><mask id="bm"><rect width="${Wd}" height="${Hd}" fill="#fff"/><circle cx="${cx - off}" cy="${cy}" r="${br}" fill="#000" filter="url(#bb)"/><circle cx="${cx + off}" cy="${cy}" r="${br}" fill="#000" filter="url(#bb)"/></mask></defs><rect width="${Wd}" height="${Hd}" fill="#000" mask="url(#bm)"/>`;
}
const VISION = ['Normale', 'Notturna', 'Termica'];
function setVision(v) { POST.vision = v; $('#bv').textContent = ['VISTA', 'NOTTE', 'TERMICA'][v]; $('#bv').classList.toggle('on', v > 0); POST.nv = S.M && S.M.env.stars > 0.5 ? 16 : S.M && S.M.env.sunInt < 1.5 ? 8 : 2.2; click(1300, 0.03, 0.15); }
function zoomBy(k) { if (S.map) { S.map.h = clamp(S.map.h / k, S.battle ? 90 : 160, S.battle ? 9000 : 4500); showZoom(); return; }
  if (S.zoom) { S.zs = clamp((S.zs || 1) * k, 0.35, 6); clearTimeout(zoomBy.t); zoomBy.t = setTimeout(() => { if (S.zoom) layoutScope(); }, 90); } else S.zf = clamp((S.zf || 1) * k, 1, 5); showZoom(); }
function showZoom() { const el = $('#zv'); if (S.map) { el.textContent = (S.map.h >= 1000 ? (S.map.h / 1000).toFixed(1).replace('.', ',') + ' km' : Math.round(S.map.h / 10) * 10 + ' m'); return; } const base = baseFov(), f = S.zoom ? curScopeFov() : base / (S.zf || 1); el.textContent = '×' + (base / f).toFixed(base / f < 10 ? 1 : 0).replace('.', ','); }
function curScopeFov() { const M = S.M; const w = S.arsenal && WEAPONS[S.weapon]; return ((w && w.zoom && M.weapon !== 'ballistic') ? w.zoom : M.fovZoom) / (S.zs || 1); }
function setZoom(z) {
  if (z && S.map) setMap(false);
  if (S.M && S.M.weapon === 'ballistic' && S.phase !== 'aim') z = false;
  S.zoom = z; $('#bz').classList.toggle('on', z); scopeEl.hidden = !z;
  if (S.vm) S.vm.g.visible = !z && (S.zf || 1) < 1.3; if (z) layoutScope(); showZoom();
  click(z ? 900 : 700, 0.03, 0.18);
}

// the zoom / vision / recon / top-view column sits just above the weapon bar, whatever the screen height (on short phones it used to slide under it)
function layoutZcol() {
  const zc = document.querySelector('.zcol'), wb = $('#wbar'); if (!zc || !wb) return; const r = wb.getBoundingClientRect(); if (!r.height) return;
  zc.style.top = 'auto'; zc.style.bottom = Math.round(innerHeight - r.top + 8) + 'px';
  zc.classList.remove('tight'); if (zc.getBoundingClientRect().top < 100) zc.classList.add('tight');
}
addEventListener('resize', () => queueMicrotask(layoutZcol));
/* ---------- top view: aim indirect fire (mortar, cruise missiles, bombs) at a point on the map instead of what the sight sees first ---------- */
const mapBtn = $('#bmap'), mapUI = $('#mapui'), mapSvg = $('#mapsvg'), mapInfo = $('#mapinfo');
function mapOK(k = S.weapon) { const w = WEAPONS[k]; return !!(w && S.M && S.M.weapon !== 'ballistic' && (w.kind === 'strike' || w.kind === 'ally') && w.path !== 'jav'); }
function syncMapBtn() { if (S.battle) return; const ok = S.mode === 'play' && mapOK(); if (mapBtn.hidden !== !ok) { mapBtn.hidden = !ok; layoutZcol(); } if (!ok && S.map) setMap(false); }
function clampMap() { const m = S.map, dx = m.x - S.camPos.x, dz = m.z - S.camPos.z, d = Math.hypot(dx, dz), R = 7000; if (d > R) { m.x = S.camPos.x + dx / d * R; m.z = S.camPos.z + dz / d * R; } }
function setMap(on) {
  if (on === !!S.map) return;
  if (on) {
    if (S.zoom) setZoom(false);
    const T = strikeTarget() || new V3(S.camPos.x - Math.sin(S.yaw) * 700, 0, S.camPos.z - Math.cos(S.yaw) * 700);
    S.map = { x: T.x, z: T.z, h: clamp(Math.hypot(T.x - S.camPos.x, T.z - S.camPos.z) * 0.7, 350, 1600) }; clampMap();
    toast('Vista dall’alto: trascina per scegliere il punto, + e − per l’altezza, FUOCO per lanciare', '');
  } else S.map = null;
  mapBtn.classList.toggle('on', !!S.map); mapUI.hidden = !S.map; scopeEl.hidden = !S.zoom; if (S.vm) S.vm.g.visible = !S.map && !S.zoom && (S.zf || 1) < 1.3; showZoom(); click(on ? 1000 : 750, 0.03, 0.15);
}
function drawMapUI() {
  if (!S.map) return; const w = WEAPONS[S.weapon], Wd = innerWidth, Hd = innerHeight, cx = Wd / 2, cy = Hd / 2;
  const mpp = 2 * S.map.h * Math.tan(camera.fov * Math.PI / 360) / Hd, d = Math.hypot(S.map.x - S.camPos.x, S.map.z - S.camPos.z);
  const ally = w && w.kind === 'ally', R = (ally ? (w.unit === 'air' ? 45 : 25) : w && w.R ? w.R : 10) / mpp, disp = w && w.path === 'mortar' ? d * 0.006 * 1.4 / mpp : 0;
  const key = [Wd, Hd, R.toFixed(1), disp.toFixed(1)].join(); if (mapSvg._k !== key) { mapSvg._k = key; mapSvg.setAttribute('viewBox', `0 0 ${Wd} ${Hd}`);
    mapSvg.innerHTML = `<g>` + `<circle cx="${cx}" cy="${cy}" r="${Math.max(6, R)}" fill="rgba(255,190,40,.12)" stroke="#ffd24a" stroke-width="2"/>` + (disp > 3 ? `<circle cx="${cx}" cy="${cy}" r="${disp}" fill="none" stroke="#fff" stroke-width="1.2" stroke-dasharray="6 5" opacity=".8"/>` : '') +
      `<g stroke="#ffd24a" stroke-width="2"><line x1="${cx - 26}" y1="${cy}" x2="${cx - 8}" y2="${cy}"/><line x1="${cx + 8}" y1="${cy}" x2="${cx + 26}" y2="${cy}"/><line x1="${cx}" y1="${cy - 26}" x2="${cx}" y2="${cy - 8}"/><line x1="${cx}" y1="${cy + 8}" x2="${cx}" y2="${cy + 26}"/></g><circle cx="${cx}" cy="${cy}" r="2.5" fill="#ffd24a"/></g><g></g>`; }
  let dy = '', ptxt = ''; const HL = (S.info && S.info.halls) || [];
  if (HL.length) { camera.updateMatrixWorld(); const P = (x, z) => { _mp.set(x, W.H(x, z), z).project(camera); return [(_mp.x * 0.5 + 0.5) * Wd, (-_mp.y * 0.5 + 0.5) * Hd]; }, f = (v) => v.toFixed(1);
    for (const h of HL) { if (h.hp <= 0) continue; const [x, y] = P(h.x, h.z), r = h.R / mpp; if (x < -r - 80 || x > Wd + r + 80 || y < -r - 40 || y > Hd + r + 40) continue;
      dy += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(Math.max(r, 7))}" fill="rgba(255,210,74,.08)" stroke="#ffd24a" stroke-width="1.6" stroke-dasharray="7 5"/>${S.battle ? '' : `<text x="${f(x)}" y="${f(y + Math.max(r, 7) + 15)}" class="mt">${hallShort(h)} · ${h.cover > 12 ? Math.round(W.H(h.x, h.z) - h.y) + ' m sotto' : h.note || 'blindato'} · ${Math.round(h.hp)}%</text>`}`; }
    for (const q of S.info.portals || []) { if (q.st >= 2) continue; const [x, y] = P(q.x, q.z), w = Math.max(7, 12 / mpp); if (x < -40 || x > Wd + 40 || y < -40 || y > Hd + 40) continue; // tunnel entrances: aim right on them, the halls deep inside need the anti-bunker bombs
      dy += `<rect x="${f(x - w)}" y="${f(y - w)}" width="${f(w * 2)}" height="${f(w * 2)}" fill="none" stroke="#ffd24a" stroke-width="1.6"/><text x="${f(x)}" y="${f(y + w + 13)}" class="mt">Ingresso</text>`; }
    for (const b of S.bores || []) { const [x, y] = P(b.x, b.z); if (x < 0 || x > Wd || y < 0 || y > Hd) continue; const rr2 = Math.max(5, ((MK.BORES.find((v) => Math.hypot(v.x - b.x, v.z - b.z) < 14) || {}).R || 8) * 1.25 / mpp); dy += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(rr2)}" fill="none" stroke="#ff9a3a" stroke-width="1.3" stroke-dasharray="4 3" opacity=".85"/><text x="${f(x)}" y="${f(y - rr2 - 5)}" class="mt sm">foro ${Math.round(b.d)} m</text>`; }
    if (w && w.kind === 'strike' && !w.salvo && (penOf(w) || w.fx === 'nuke' || HL.some((h) => h.hp > 0 && h.snapAll))) { const sn = penSnap(w, S.map.x, S.map.z), tx = sn ? sn.x : S.map.x, tz = sn ? sn.z : S.map.z, pr = hallPredict(w, tx, tz);
      if (sn) { const [x, y] = P(sn.x, sn.z); dy += `<line x1="${cx}" y1="${cy}" x2="${f(x)}" y2="${f(y)}" stroke="#7dff8a" stroke-width="1.6" stroke-dasharray="4 4"/><circle cx="${f(x)}" cy="${f(y)}" r="14" fill="none" stroke="#7dff8a" stroke-width="2.4"/>`; }
      ptxt = pr && pr.hd < pr.h.R + 60 ? `<small>${sn ? '<b style="color:#7dff8a">AGGANCIATO</b> · ' : ''}${hallShort(pr.h)}${pr.h.cover > 12 ? ' a ' + Math.round(pr.depth) + ' m' : ''}${pr.pen ? ' · arriva a ' + Math.round(pr.pen) + ' m' + (pr.bore ? ' (nel foro)' : '') : ''} · ${pr.dmg > 0.5 ? (pr.dmg >= pr.h.hp ? '<b style="color:#7dff8a">' + (pr.h.fem === false ? 'lo distrugge' : 'la distrugge') + '</b>' : 'danno ≈ ' + Math.round(pr.dmg) + '%') : pr.pen ? 'danno 0%: prepara il foro, la prossima scende più a fondo' : w.fx === 'nuke' ? 'danno 0%: in superficie non arriva così in fondo' : (w.power || 1) < (pr.h.minPow || 0) ? 'troppo debole: servono ' + (pr.h.need || 'armi più pesanti') : 'danno 0%: troppo lontano'}</small>` : '<small>Porta il mirino sopra un obiettivo blindato (cerchio tratteggiato): si aggancia da solo</small>'; } }
  { const g = mapSvg.lastChild; if (g && g._s !== dy) { g._s = dy; g.innerHTML = dy; } }
  const txt = `<b>${w ? w.short : ''}</b> · <b>${d >= 1000 ? (d / 1000).toFixed(2).replace('.', ',') + ' km' : Math.round(d) + ' m'}</b> · ${ally ? (w.unit === 'air' ? 'linea di sgancio' : 'punto di schieramento') : 'raggio ' + Math.round(w && w.R || 0) + ' m'}` + (ptxt || `<small>Trascina per mirare · + − altezza${disp > 3 ? ' · tratteggio = dispersione' : ''}</small>`);
  if (mapInfo._t !== txt) { mapInfo._t = txt; mapInfo.innerHTML = txt; const wb = $('#wbar'), r = wb && wb.getBoundingClientRect(); if (r && r.height) mapInfo.style.bottom = Math.round(innerHeight - r.top + 10) + 'px'; }
}
mapBtn.addEventListener('pointerdown', (e) => { e.stopPropagation(); auInit(); setMap(!S.map); });

/* ---------- battle haze: smoke and dust that linger over the whole map ---------- */
const _hc = new THREE.Color(), _hh = new THREE.Color();
function applyHaze() {
  const M = S.M; if (!M || !scene.fog) return; const h = WORLD.STATE.haze, e = M.env;
  scene.fog.density = e.fogD * (1 + 1.6 * h);
  _hc.set(e.hazeCol ?? 0x9a8f80); scene.fog.color.set(e.fog).lerp(_hc, Math.min(0.6, h * 0.55));
  const u = sky.material.uniforms; u.uHaze.value = Math.min(0.9, h * 0.6); u.uHor.value.set(e.hor).lerp(scene.fog.color, Math.min(1, h * 0.9));
  sun.intensity = e.sunInt * (1 - Math.min(0.45, h * 0.3));
}

/* ======================= map loading ======================= */
/* ---------- endless horizon: terrain ring out to the fog, distant towns, mountain ranges ---------- */
const FARCOL = { fiume: [176, 160, 128], valle: [170, 150, 112], notte: [205, 178, 140] };
function buildHorizon(M, H, group) {
  const half = M.size / 2, r0 = half * 0.94, r1 = Math.min(M.far * 0.92, 40000), lowQ = Q.level === 'bassa', NR = lowQ ? 48 : 88, NA = lowQ ? 176 : 352;
  const pos = new Float32Array((NR + 1) * NA * 3), col = new Float32Array((NR + 1) * NA * 3), idx = [];
  const gcol = M.groundCol, base = FARCOL[M.id] || [160, 150, 120], th = M.theme || 'arab';
  // the country beyond the map. Ranges with real crests and side valleys (ridged noise, bent by a slower one) stand in some quarters of the horizon and leave the others open;
  // how high they are, how far off they begin and how much of the skyline they take depends on the land: Alps close and all round, desert ranges far and broken.
  const RNG = { alpine: [1900, 1500, 0.95], euro: [430, 5000, 0.5], siberia: [320, 6000, 0.45], modern: [400, 5500, 0.5], africa: [540, 6000, 0.55], arab: [640, 5000, 0.6] }[th] || [640, 5000, 0.6];
  const ridge = (x, z) => { const wx = x + 1500 * (fbm(x / 9000 + 3, z / 9000, 2) - 0.5), wz = z + 1500 * (fbm(x / 9000, z / 9000 + 9, 2) - 0.5), a = 1 - Math.abs(2 * fbm(wx / 5200 + 5, wz / 5200, 4) - 1), b = 1 - Math.abs(2 * fbm(wx / 1700 + 1, wz / 1700 + 4, 3) - 1); return a * a * 0.78 + b * b * 0.22 * a; };
  const farH = M._farH = (x, z, out) => { if (M.horizon) return M.horizon(x, z); const plain = 20 + 90 * fbm(x / 4000, z / 4000, 3) * sstep(0, 6000, out), m = sstep(0.5 - RNG[2] * 0.3, 0.78 - RNG[2] * 0.3, fbm(x / 16000 + 7, z / 16000 + 2, 2)); return plain + RNG[0] * ridge(x, z) * m * sstep(RNG[1] * 0.3, RNG[1] * 1.6, out); };
  for (let i = 0; i <= NR; i++) {
    const r = r0 * Math.pow(r1 / r0, i / NR);
    for (let j = 0; j < NA; j++) {
      const a = j / NA * Math.PI * 2, x = Math.cos(a) * r, z = Math.sin(a) * r, k = (i * NA + j) * 3;
      const inside = Math.abs(x) < half && Math.abs(z) < half, out = Math.max(0, Math.max(Math.abs(x), Math.abs(z)) - half);
      let h = inside ? H(x, z) - 2 : lerp(H(clamp(x, -half, half), clamp(z, -half, half)) - 1, farH(x, z, out), sstep(0, 2500, out));
      if (M.water && M.height(clamp(x, -half, half), clamp(z, -half, half)) < -1 && out > 0) h = Math.min(h, -14);
      pos[k] = x; pos[k + 1] = h; pos[k + 2] = z;
      const c = gcol ? gcol(clamp(x, -half * 3, half * 3), clamp(z, -half * 3, half * 3)) : base, n = 0.86 + 0.24 * fbm(x / 1800, z / 1800, 2);
      col[k] = c[0] / 255 * n; col[k + 1] = c[1] / 255 * n; col[k + 2] = c[2] / 255 * n;
    }
  }
  for (let i = 0; i < NR; i++) for (let j = 0; j < NA; j++) { const a = i * NA + j, b = i * NA + (j + 1) % NA, c = (i + 1) * NA + j, d = (i + 1) * NA + (j + 1) % NA; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((NR + 1) * NA * 2), 2)); g.setIndex(idx); g.computeVertexNormals();
  for (let i = 0; i < col.length; i++) col[i] = Math.pow(col[i], 2.2);
  // dressed like the ground of the map itself — the same soil, fields, woods and rock — plus its own relief in the lighting, and rock and snow by height
  { const a = M.alt || { alpine: [820, 1080, 1080, 1380], arab: [240, 500, 1e9, 1e9], africa: [320, 560, 1e9, 1e9] }[th] || [1e9, 1e9, 1e9, 1e9]; ALTR.value.set(a[0], a[1], a[2], a[3]); const b = M.alt || [1e9, 1e9, 1e9, 1e9]; ALT.value.set(b[0], b[1], b[2], b[3]);
    const fc = { alpine: [0.04, 0.072, 0.034], siberia: [0.04, 0.07, 0.036], euro: [0.058, 0.1, 0.04] }[th] || [0.066, 0.112, 0.044]; FOREST.c.value.setRGB(fc[0], fc[1], fc[2]); FOREST.land.value = { euro: 1, modern: 0.9, alpine: 0.8, siberia: 0.45, africa: 0.25 }[th] || 0; }
  if (!buildHorizon.white) { buildHorizon.white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); buildHorizon.white.colorSpace = THREE.SRGBColorSpace; buildHorizon.white.needsUpdate = true; }
  const mesh = new THREE.Mesh(g, terrainMat(buildHorizon.white, true)); mesh.receiveShadow = false; group.add(mesh);
  // distant towns: boxes clustered into settlements all around
  if (M.id !== 'notte' && Q.level !== 'bassa') {
    const n = Q.level === 'alta' ? 5000 : 2500, bg = new THREE.BoxGeometry(1, 1, 1); bg.translate(0, 0.5, 0);
    const im = new THREE.InstancedMesh(bg, new THREE.MeshLambertMaterial({ color: 0xffffff }), n); let k = 0; const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new V3(), p = new V3(), cc = new THREE.Color();
    const towns = []; for (let t = 0; t < 60; t++) { const a = rr(0, 6.283), r = rr(half * 1.08, Math.min(r1 * 0.5, 14000)), x = Math.cos(a) * r, z = Math.sin(a) * r; if (M.water && M.height(clamp(x, -half, half), clamp(z, -half, half)) < -1) continue; towns.push([x, z, rr(150, 700)]); }
    for (const [tx, tz, tr] of towns) for (let j = 0; j < n / towns.length && k < n; j++) {
      const x = tx + rr(-1, 1) * tr, z = tz + rr(-1, 1) * tr, out = Math.max(0, Math.max(Math.abs(x), Math.abs(z)) - half);
      const far = farH(x, z, out); if (far > 150 + 0.02 * Math.hypot(x, z)) continue; /* towns keep to the low ground */
      const big = Math.hypot(x - tx, z - tz) < tr * 0.3 && rnd() < 0.2;
      p.set(x, far - 1, z); s.set(rr(10, 30), big ? rr(20, 70) : rr(4, 12), rr(10, 30)); q.setFromAxisAngle(_YUP, rr(0, 3)); m4.compose(p, q, s); im.setMatrixAt(k, m4); im.setColorAt(k, cc.set(pick(['#d8d0c0', '#c8c0b0', '#e0dad0', '#b8b0a4', '#d0c8b8']))); k++;
    }
    im.count = k; im.frustumCulled = false; group.add(im);
    if (S.tod === 'notte' || S.tod === 'tramonto') { const gl = [], m5 = new THREE.Matrix4(); for (let i = 0; i < k; i += 3) { im.getMatrixAt(i, m5); gl.push([m5.elements[12], m5.elements[13] + m5.elements[5] * 0.6, m5.elements[14]]); } if (gl.length) streetGlow(gl, group); im.material.color.setScalar(S.tod === 'notte' ? 0.5 : 1); } /* the far towns: a scatter of lamps along the horizon */
  }
  return mesh;
}
const _YUP = new V3(0, 1, 0);
// standing timber. Within sight of the post the woods are made of trees — a few triangles each, drawn in batches by area so only those in view cost anything;
// beyond that the ground shader carries the canopy. They throw no shadow maps and stop nothing: they are scenery.
function forestGeo(conifer) {
  const parts = [], shade = (g, lo, hi, y0, y1) => { const p = g.getAttribute('position'), c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const t = clamp((p.getY(i) - y0) / (y1 - y0), 0, 1), v = lo + (hi - lo) * t; c[i * 3] = v; c[i * 3 + 1] = v; c[i * 3 + 2] = v; } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g.index ? g.toNonIndexed() : g; };
  const trunk = new THREE.CylinderGeometry(0.16, 0.28, conifer ? 2.4 : 4.6, 5, 1, true); trunk.translate(0, conifer ? 1.2 : 2.3, 0); { const p = trunk.getAttribute('position'), c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { c[i * 3] = 0.55; c[i * 3 + 1] = 0.4; c[i * 3 + 2] = 0.3; } trunk.setAttribute('color', new THREE.BufferAttribute(c, 3)); } parts.push(trunk.toNonIndexed());
  if (conifer) { const a = new THREE.ConeGeometry(2.5, 6.4, 7, 1, true); a.translate(0, 4.6, 0); parts.push(shade(a, 0.45, 1.05, 1.4, 7.8)); const b = new THREE.ConeGeometry(1.7, 5.4, 7, 1, true); b.rotateY(0.45); b.translate(0, 8.4, 0); parts.push(shade(b, 0.6, 1.3, 5.7, 11.1)); }
  else { const round = (g) => { const p = g.getAttribute('position'), n = g.getAttribute('normal'), v = new V3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).normalize(); n.setXYZ(i, v.x, v.y, v.z); } return g; }; /* a crown is lit as a ball, not as twenty flat faces */
    const a = round(new THREE.IcosahedronGeometry(3.1, 0)); a.scale(1, 0.82, 1); a.translate(0, 6.6, 0); parts.push(shade(a, 0.62, 1.25, 4.1, 9.1)); const b = round(new THREE.IcosahedronGeometry(1.9, 0)); b.scale(1, 0.8, 1); b.rotateY(1); b.translate(1.6, 5.2, 0.8); parts.push(shade(b, 0.62, 1.1, 3.7, 6.7)); }
  for (const p of parts) p.deleteAttribute('uv');
  return mergeGeometries(parts);
}
function buildForest(M, cam, group, roadDist) {
  if (!(M.forest > 0) || !FOREST.at) return;
  let sd = 977; const rr = (a, b) => { sd = (sd * 16807) % 2147483647; return a + (b - a) * (sd / 2147483647); }; /* its own dice: the wood must not change what the rest of the map rolls */
  const lvl = Q.level, R = lvl === 'alta' ? 1500 : lvl === 'media' ? 1100 : 650, MAX = lvl === 'alta' ? 9000 : lvl === 'media' ? 4500 : 1400, st = 13, conifer = M.theme === 'alpine' || M.theme === 'siberia', pts = [];
  for (let gx = -R; gx <= R; gx += st) for (let gz = -R; gz <= R; gz += st) {
    const x = cam.x + gx + rr(-5.5, 5.5), z = cam.z + gz + rr(-5.5, 5.5), d = Math.hypot(x - cam.x, z - cam.z); if (d > R || d < 150) continue; /* the post keeps a clear field of fire */
    if (FOREST.at(x, z) < 0.6 || FOREST.at(x + 22, z) < 0.3 || FOREST.at(x - 22, z) < 0.3 || FOREST.at(x, z + 22) < 0.3 || FOREST.at(x, z - 22) < 0.3) continue;
    if (roadDist && roadDist(x, z) < 22) continue; const y = W.H(x, z); if (W.hasWater && y < 1.5) continue; if (W.grid.hit(x, y + 1, z, () => true)) continue;
    pts.push([x, y, z, d + rr(0, R * 0.5)]); }
  if (!pts.length) return;
  if (pts.length > MAX) { pts.sort((a, b) => a[3] - b[3]); pts.length = MAX; } /* when there are too many, the far ones go first */
  const geo = forestGeo(conifer), mat = new THREE.MeshLambertMaterial({ vertexColors: true }), fc = FOREST.c.value, cells = new Map(), CS = 500;
  for (const p of pts) { const k = Math.floor(p[0] / CS) * 4099 + Math.floor(p[2] / CS); let a = cells.get(k); if (!a) cells.set(k, (a = [])); a.push(p); }
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new V3(), v = new V3(), cc = new THREE.Color();
  for (const L of cells.values()) { const im = new THREE.InstancedMesh(geo, mat, L.length);
    L.forEach((p, i) => { const k = conifer ? rr(1.25, 2.1) : rr(1.0, 1.7); q.setFromAxisAngle(_YUP, rr(0, 6.283)); m4.compose(v.set(p[0], p[1] - 0.3, p[2]), q, s.set(k, k * rr(0.9, 1.3), k)); im.setMatrixAt(i, m4); const b = conifer ? rr(1.35, 2.0) : rr(1.7, 2.5); im.setColorAt(i, cc.setRGB(fc.r * b * rr(0.9, 1.25), fc.g * b, fc.b * b * rr(0.85, 1.1))); });
    im.castShadow = false; im.receiveShadow = false; im.computeBoundingSphere(); group.add(im); }
}
function streetGlow(pts, group) { // street lights of a city at night: one draw call
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3));
  const m = new THREE.Points(g, new THREE.PointsMaterial({ color: new THREE.Color(2.4, 1.9, 1.2), size: 26, map: tex('lamp'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true, fog: false }));
  m.frustumCulled = false; group.add(m);
}
// usual wind of each map, m/s: still air in gorges and among tall buildings, a steady blow on open sea, steppe, ice and high ground
const MAP_WIND = { gola: 1.2, valle: 1.8, metropoli: 2, fiume: 2.4, oasi: 2.5, periferia: 2.8, fronte: 3, notte: 3, base: 3.6, porto: 4.5, industria: 4.5, aeroporto: 5, fiordo: 4, montagna: 5.5, deserto: 5.5, altopiano: 6.5, arcipelago: 6.5, steppa: 7.5, ghiacciaio: 8.5, oceano: 9 };
const SUNSET = (e) => Object.assign({}, e, { top: 0x2f4f8c, hor: 0xf2a064, sunCol: 0xffa862, cloud: Math.max(e.cloud, 0.42), cloudCol: 0xffc09a, cloudDark: 0x5c4a66, sunDir: [e.sunDir[0], 0.105, e.sunDir[2]], sunInt: e.sunInt * 0.8, sunColor: 0xffb478, hemiSky: 0x96a2c6, hemiGround: 0x8a6a50, hemiInt: e.hemiInt * 0.98, fog: 0xcf9a78, fogD: e.fogD * 1.25, exposure: e.exposure * 1.1 });
const DAWN = (e) => Object.assign({}, e, { top: 0x4a6aa6, hor: 0xf4c2b0, sunCol: 0xffd0b0, cloud: Math.max(e.cloud, 0.38), cloudCol: 0xffd6cc, cloudDark: 0x6c6c88, sunDir: [-e.sunDir[0], 0.13, -e.sunDir[2]], sunInt: e.sunInt * 0.62, sunColor: 0xffc9a4, hemiSky: 0x9aa8cc, hemiGround: 0x80705e, hemiInt: e.hemiInt * 0.9, fog: 0xd9c4c0, fogD: e.fogD * 2.1 + 0.00006, exposure: e.exposure * 1.12 }); /* the sun comes up on the opposite side, through a pale mist */
const NIGHT = (e) => Object.assign({}, e, { top: 0x071027, hor: 0x24334f, sunCol: 0xd6e0f8, cloud: Math.min(e.cloud, 0.32), cloudCol: 0x38435e, cloudDark: 0x10162a, stars: 1, sunDisk: 0.5, sunDir: [-e.sunDir[0] * 0.8, 0.52, e.sunDir[2] * 0.8], sunInt: 0.8, sunColor: 0xa4b8e6, hemiSky: 0x384c82, hemiGround: 0x231f1a, hemiInt: 0.66, fog: 0x1a2438, fogD: e.fogD * 0.9, hazeCol: 0x30323a, envInt: 0.38, exposure: 1.3 }); /* a clear night under a high moon: enough light to read the ground, dark enough for every lamp to count */
// what a town switches on at dusk: the head of every street lamp glows and throws a pool of light on the road; a lamp that is knocked down goes out
function nightLights(group, cam) {
  const P = WORLD.LISTS().PROPS, L = [], v = new V3();
  for (const p of P) { const n = p.t.name; if (n !== 'streetlight' && n !== 'lamp') continue; v.set(0, n === 'lamp' ? 7.85 : 8.75, n === 'lamp' ? 1.9 : 2.1).multiplyScalar(p.sy || 1).applyQuaternion(p.q); L.push({ p, x: p.x + v.x, y: p.y + v.y, z: p.z + v.z, off: false }); }
  S.lamps = null; if (!L.length) return;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(L.flatMap((l) => [l.x, l.y - 0.15, l.z]), 3));
  const pts = new THREE.Points(g, new THREE.PointsMaterial({ color: new THREE.Color(2.6, 2.1, 1.35), size: 5, map: tex('lamp'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true, fog: true })); pts.frustumCulled = false; group.add(pts);
  let im = null; const near = Q.level === 'bassa' ? [] : L.filter((l) => Math.hypot(l.x - cam.x, l.z - cam.z) < (Q.level === 'alta' ? 2600 : 1700));
  if (near.length) { const cg = new THREE.CircleGeometry(1, 20); cg.rotateX(-Math.PI / 2);
    im = new THREE.InstancedMesh(cg, new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 0.41, 0.27), map: tex('lamp'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }), near.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new V3(), p = new V3(); near.forEach((l, i) => { l.pi = i; m4.compose(p.set(l.x, W.H(l.x, l.z) + 0.22, l.z), q, s.set(12, 1, 12)); im.setMatrixAt(i, m4); }); im.renderOrder = 2; im.frustumCulled = false; group.add(im); }
  S.lamps = { L, pts, im, t: 0 };
}
function lampsUpdate(dt) { const N = S.lamps; if (!N || (N.t -= dt) > 0) return; N.t = 0.6; let ch = false, chI = false; const pa = N.pts.geometry.getAttribute('position'), m4 = lampsUpdate.m ||= new THREE.Matrix4().makeScale(0, 0, 0);
  N.L.forEach((l, i) => { if (l.off || (l.p.st === 0 && l.p.hp > 0)) return; l.off = true; pa.setY(i, -1e5); ch = true; if (N.im && l.pi != null) { N.im.setMatrixAt(l.pi, m4); chI = true; } });
  if (ch) pa.needsUpdate = true; if (chI) N.im.instanceMatrix.needsUpdate = true; }
function pickWeather(M) {
  let k = S.weatherSel || 'casuale';
  if (k === 'casuale') { const r = rnd(); k = M.weatherDefault && r < 0.45 ? M.weatherDefault : wpickW([['sereno', 5], ['nuvoloso', 3], ['pioggia', 2], ['temporale', 1.2], ['nebbia', 1.2], ['sabbia', M.id === 'oasi' || M.id === 'notte' || M.id === 'fiume' || M.id === 'deserto' ? 1.5 : M.id === 'steppa' || M.id === 'fiordo' || M.id === 'ghiacciaio' ? 0 : 0.3], ['neve', M.id === 'montagna' || M.id === 'steppa' || M.id === 'ghiacciaio' ? 2.5 : M.id === 'deserto' ? 0 : 0.5]]); }
  return k;
}
function wpickW(a) { let t = 0; for (const [, w] of a) t += w; let r = rnd() * t; for (const [v, w] of a) { r -= w; if (r <= 0) return v; } return a[0][0]; }
const LIFE_DEF = { oceano: { people: 0, cars: 0, enemies: 10, pop: 1, groups: 4, groupFar: 5000 }, arcipelago: { people: 0, cars: 0, enemies: 18, pop: 1, groups: 6, groupFar: 5000 }, deserto: { people: 0, cars: 0, enemies: 16, pop: 1, groups: 7, groupFar: 4500 }, steppa: { people: 0, cars: 0, enemies: 16, pop: 1, groups: 7, groupFar: 4500 }, fiordo: { people: 0, cars: 0, enemies: 16, pop: 1, groups: 7, groupFar: 4500 }, ghiacciaio: { people: 0, cars: 0, enemies: 18, pop: 1, groups: 7, groupFar: 4500 }, altopiano: { people: 0, cars: 0, enemies: 16, pop: 1, groups: 7, groupFar: 4500 }, gola: { people: 0, cars: 0, enemies: 18, pop: 1, groups: 7, groupFar: 4500 }, fiume: { people: 2800, cars: 1400, enemies: 8, pop: 450000, groups: 8 }, valle: { people: 500, cars: 90, enemies: 6, enemyNear: 200, enemyFar: 1400, pop: 4000, groups: 5 }, notte: { people: 0, cars: 900, enemies: 0, pop: 650000, groups: 10, groupFar: 12000 }, metropoli: { pop: 1000000, groups: 12 }, porto: { pop: 320000, groups: 9 }, industria: { pop: 180000, groups: 10 }, periferia: { pop: 60000, groups: 6 }, montagna: { pop: 12000, groups: 6 }, oasi: { pop: 35000, groups: 8 }, base: { pop: 15000, groups: 9, groupFar: 2600 } };
/* ---------- objectives ---------- */
function objList() {
  const M = S.M, m = M.mission, o = m.objs || { veh: m.need }, L = [];
  if (o.veh) L.push([m.vehLabel || 'Veicoli', S.kills, o.veh]);
  if (o.halls) L.push([m.hallLabel || 'Sale sotterranee', (S.info.halls || []).filter((h) => h.hp <= 0).length, o.halls]);
  if (o.portals) L.push(['Ingressi', (S.info.portals || []).filter((p) => p.st >= 2).length, o.portals]);
  if (o.enemy) L.push(['Nemici', LIFE.stats.enemiesDead, S.enemyTarget || (S.enemyTarget = Math.max(1, Math.min(o.enemy * 3, Math.max(o.enemy, Math.ceil(LIFE_M.enemiesTotal() * 0.15)), Math.floor(LIFE_M.enemiesTotal() * 0.85))))]);
  if (o.depot) L.push(['Depositi', S.depotsDown || 0, o.depot]);
  if (o.hq) L.push(['Comando', S.info.hq && hqDown(S.info.hq) ? 1 : 0, 1]);
  if (o.planes) L.push(['Caccia', (S.info.targets || []).filter((p) => p.st >= 2).length, o.planes]);
  if (o.tanks) L.push(['Serbatoi', (S.info.targets || []).filter((p) => p.st >= 2).length, o.tanks]);
  if (o.ships) L.push(['Navi', (S.info.targets || []).filter((p) => p.st >= 2).length, o.ships]);
  return L;
}
function hqDown(b) { return b.st === 'gone' || b.st === 'sinking' || (b.cells && b.cells.left / b.cells.alive.length < 0.5); }
function objDone() { const L = objList(); return L.length > 0 && L.every(([, a, b]) => a >= b); }

let waterMesh = null, beaconMat = null;
function applyEnv(M) {
  const e = M.env, u = sky.material.uniforms;
  u.uTop.value.set(e.top); u.uHor.value.set(e.hor); u.uSunCol.value.set(e.sunCol); u.uCloud.value = e.cloud; u.uCloudCol.value.set(e.cloudCol); u.uCloudDark.value.set(e.cloudDark);
  u.uStars.value = e.stars; u.uCloudScale.value = e.cloudScale; u.uSunDisk.value = e.sunDisk;
  sunDir.set(...e.sunDir).normalize(); u.uSun.value.copy(sunDir);
  sun.color.set(e.sunColor); sun.intensity = e.sunInt; sun.castShadow = M.id !== 'notte'; sunFar.castShadow = sun.castShadow && Q.level !== 'bassa' && sunFar.userData.ok !== false; sunFar.shadow.needsUpdate = true;
  hemi.color.set(e.hemiSky); hemi.groundColor.set(e.hemiGround); hemi.intensity = e.hemiInt;
  scene.fog = new THREE.FogExp2(e.fog, e.fogD * 0.78); /* the far country is worth seeing now: a little less haze over it */
  scene.environmentIntensity = e.envInt; renderer.toneMappingExposure = e.exposure;
  camera.far = M.far; camera.updateProjectionMatrix(); sky.scale.setScalar(M.far * 0.82);
}
function streetFurniture(info) { // what stands along a real street: lights on alternate sides, traffic lights at the junctions, signs, bins, benches, bus stops, hydrants, trees in pots
  const cap = Q.level === 'alta' ? 2600 : Q.level === 'media' ? 1500 : 500, lk = (info.cam && info.cam.look) || info.cam || { x: 0, z: 0 }; let n = 0;
  const hsh = (a, b, c = 0) => { const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return s - Math.floor(s); }, BL = WORLD.LISTS().BLD;
  const G = new Map(); for (const b of BL) for (let gx = Math.floor(b.box.x0 / 60); gx <= Math.floor(b.box.x1 / 60); gx++) for (let gz = Math.floor(b.box.z0 / 60); gz <= Math.floor(b.box.z1 / 60); gz++) { const k = gx * 7919 + gz; let a = G.get(k); if (!a) G.set(k, (a = [])); a.push(b.box); }
  const free = (x, z) => { if (W.hasWater && W.H(x, z) < 0.8) return false; const a = G.get(Math.floor(x / 60) * 7919 + Math.floor(z / 60)); if (a) for (const q of a) if (x > q.x0 - 0.8 && x < q.x1 + 0.8 && z > q.z0 - 0.8 && z < q.z1 + 0.8) return false; return true; };
  const put = (t, x, z, yaw, sc) => { if (n >= cap || !free(x, z)) return; WORLD.addProp(t, x, W.H(x, z), z, yaw, sc); n++; };
  const S2 = (info.streets || []).filter((s) => s.pts && s.pts.length > 1 && !s.dirt && s.w >= 9).map((s) => { const m = s.pts[Math.floor(s.pts.length / 2)]; return [Math.hypot(m[0] - lk.x, m[1] - lk.z), s]; }).sort((a, b) => a[0] - b[0]);
  for (const [, st] of S2) { if (n >= cap) break; const hw = st.w / 2, pts = st.pts; let acc = 0, k = 0;
    const end = (i, j) => { const [x, z] = pts[i], dx = pts[j][0] - x, dz = pts[j][1] - z, l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l; if (st.w >= 13 && hsh(x, z, 3) > 0.72) put('traffic_light', x + ux * 7 - uz * (hw + 0.9), z + uz * 7 + ux * (hw + 0.9), Math.atan2(uz, -ux)); };
    end(0, 1);
    for (let i = 0; i < pts.length - 1; i++) { const [ax, az] = pts[i], [bx, bz] = pts[i + 1], L = Math.hypot(bx - ax, bz - az) || 1, ux = (bx - ax) / L, uz = (bz - az) / L;
      for (let d = (38 - acc % 38) % 38; d < L; d += 38) { const x = ax + ux * d, z = az + uz * d, sd = k++ % 2 ? 1 : -1, ox = -uz * sd, oz = ux * sd, h = hsh(x, z, 1), e = hw + 1.3;
        if (Math.min(Math.hypot(x - pts[0][0], z - pts[0][1]), Math.hypot(x - pts[pts.length - 1][0], z - pts[pts.length - 1][1])) < 12) continue;
        put('streetlight', x + ox * e, z + oz * e, Math.atan2(-ox, -oz));
        const x2 = x + ux * 9, z2 = z + uz * 9, e2 = hw + 2.0, t = h < 0.2 ? 'bin' : h < 0.34 ? 'bench' : h < 0.46 ? 'tree_pot' : h < 0.54 ? 'sign' : h < 0.59 ? 'hydrant' : h < 0.63 && st.w >= 13 ? 'bus_stop' : h < 0.68 ? 'dumpster' : null;
        if (t) put(t, x2 - ox * e2, z2 - oz * e2, Math.atan2(ox, oz) + (t === 'sign' ? Math.PI / 2 : 0)); }
      acc += L; } }
}
function loadMap(id) {
  // tear down
  for (const m of S.missiles) { if (m.wire) m.wire.mesh.visible = false; }
  for (let i = HEAT.list.length - 1; i >= 0; i--) if (HEAT.list[i].m && HEAT.list[i].m.userData.veh) HEAT.list.splice(i, 1); clearAllies(); S.missiles = []; S.vehicles = []; S.spotted = false; S.enemyTarget = 0; S.mega = null; S.rangeHit = null; S.ballistic = null; S.shake = 0; S.strikes = []; S.nades = []; S.quakes = []; S.waves = []; S.expo = 0; QUEUE.length = 0; S.trigger = false;
  for (const B of BIG) B.m.visible = false; BIG.length = 0; for (const m of [...CAPS, ...STEMS, ...SURGES]) m.visible = false; for (const m of [bombMesh, cruiseMesh]) m.visible = false; for (const w of POST.waves) w.set(0, 0, 0, 0);
  missileMesh.visible = rocketMesh.visible = rocketFlame.visible = false; megaLight.intensity = 0; tintEl.style.opacity = '0'; flashEl.style.opacity = '0';
  hissStop();
  if (W.group) { scene.remove(W.group); disposeTree(W.group); }
  if (S.rig) { scene.remove(S.rig); disposeTree(S.rig); S.rig = null; }
  const M = ALLMAPS[id]; S.M = M; W.map = M;
  if (!M.env0) M.env0 = M.env;
  let ts = S.timeSel; if (ts === 'casuale') { const r = rnd(); ts = S.mode === 'menu' ? 'giorno' : M.times ? M.times[Math.floor(r * M.times.length)] : r < 0.54 ? 'giorno' : r < 0.69 ? 'alba' : r < 0.87 ? 'tramonto' : 'notte'; }
  const tod = M.times ? (M.times.includes(ts) ? ts : 'notte') : (ts === 'tramonto' || ts === 'alba' || ts === 'notte' ? ts : 'giorno'); S.tod = tod;
  let base = M.env0; if (M.envs && M.envs[tod]) base = M.envs[tod]; else if (tod === 'tramonto' && !M.times) base = SUNSET(M.env0); else if (tod === 'alba' && !M.times) base = DAWN(M.env0); else if (tod === 'notte' && !M.times) base = NIGHT(M.env0);
  const wk = S.mode === 'menu' ? 'sereno' : pickWeather(M); M.env = weatherEnv(base, wk); WINLIT.value = tod === 'notte' ? 1 : tod === 'tramonto' ? 0.55 : tod === 'alba' ? 0.3 : 0; LIFE.night = tod === 'notte' || tod === 'tramonto';
  { const th = M.theme || 'arab', r = { alpine: [0.47, 0.44, 0.4, 0.88], euro: [0.43, 0.4, 0.36, 0.8], siberia: [0.38, 0.38, 0.39, 0.85], modern: [0.42, 0.4, 0.38, 0.8], africa: [0.5, 0.36, 0.27, 0.45] }[th] || [0.56, 0.38, 0.28, 0.2]; ROCK.value.set(r[0], r[1], r[2], M.rock === false ? -1 : r[3]);
    const dc = { alpine: [0.43, 0.39, 0.33], euro: [0.41, 0.37, 0.31], siberia: [0.46, 0.44, 0.41], modern: [0.47, 0.44, 0.4], africa: [0.6, 0.42, 0.3] }[th] || [0.62, 0.54, 0.4]; VDUST.value.setRGB(dc[0], dc[1], dc[2]); }
  applyEnv(M); setWeather(wk, MAP_WIND[M.id] ?? 3); S.weatherNow = wk; S.airPending = true; SAND.value = M.theme === 'arab' || ['oasi', 'notte', 'deserto'].includes(M.id) ? 1 : 0; S.devils = []; S.devilT = 5;
  seed(101);
  const T = buildTerrain(M); const H0 = T.H; W.H0 = H0; W.deform = T.deform; W.paint = T.paint; W.paintFlush = T.flush; S.slides = []; W.H = (x, z) => H0(x, z) - MK.craterAt(x, z); W.groundY = M.groundY ? M.groundY.bind(M) : null; W.grid = new Grid(40);
  W.group = new THREE.Group(); W.group.add(T.mesh);
  W.hasWater = M.id === 'fiume' || !!M.water;
  if (W.hasWater) { const wn = tex('waterN'); wn.wrapS = wn.wrapT = THREE.RepeatWrapping; waterMesh = makeWater(M, H0); W.group.add(waterMesh); } else waterMesh = null;
  MK.init(W.group);
  const G = { group: W.group, H: W.H, grid: W.grid, depot: null, time: tod };
  buildHorizon(M, W.H, W.group);
  WORLD.begin();
  const info = M.build(G); S.info = info; S.depot = G.depot; if (S.battle && S.mode !== 'menu') battleProps(info);
  streetFurniture(info);
  WORLD.finalize(W.group); { const lk = (info.cam && info.cam.look) || info.cam || { x: 0, z: 0 }; WORLD.buildDetails(W.group, lk.x, lk.z); } indexWater();
  if (info.craters) for (const [x, z, R, D] of info.craters) if (!(W.hasWater && W.H0(x, z) < 0.5)) MK.crater(x, z, R, D, rr(0.4, 1));
  if (info.ruins) for (const [b, k] of info.ruins) WORLD.ruinBuilding(b, k);
  if (info.streets) buildRoads(W.group, info.streets.filter((s) => s.pts && s.pts.length > 1));
  S.depots = G.depots || []; S.depotsDown = 0;
  if (info.plights && info.plights.length) streetGlow(info.plights, W.group);
  info.noPop = (info.targets || []).map((t) => ({ x: t.x, z: t.z, r: 200 })).concat((S.depots || []).map((d) => ({ x: d.x, z: d.z, r: d.r + 90 }))).concat(info.hq ? [{ x: info.hq.x, z: info.hq.z, r: Math.max(info.hq.w, info.hq.d) / 2 + 110 }] : []); // refineries, airfields, depots and the enemy HQ block are evacuated
  LIFE_M.clear(); if (S.mode !== 'menu' || id === 'fiume') { const lo = Object.assign({}, M.life || {}, LIFE_DEF[id] || {}, M.life ? { people: M.life.people, cars: M.life.cars, enemies: M.life.enemies } : {}); for (const k in lo) if (lo[k] === undefined) delete lo[k]; if (S.battle) { lo.people = 0; lo.cars = 0; lo.enemies = 0; lo.groups = 0; } if (S.free) lo.enemies = Math.round((lo.enemies || 0) * 0.7); if (S.mode === 'menu') { lo.enemies = 0; lo.people = (lo.people || 0) * 0.5; } S.lifeInfo = LIFE_M.build(info, lo); if (info.hq && S.mode !== 'menu') { const hq = info.hq; LIFE.popTotal -= hq.pop || 0; hq.pop = 0; const gar = 24; hq.mil = (hq.mil || 0) + gar; LIFE.milTotal += gar; } } // the HQ tower holds soldiers, not civilians
  for (const P of LIFE.enemies) if (P.winPost) MK.brokenWindow(new THREE.Vector3(P.x - P.winPost.nx * 0.1, P.winPost.wy, P.z - P.winPost.nz * 0.1), new THREE.Vector3(P.winPost.nx, 0, P.winPost.nz), false, 0); // the window he opened
  if (S.mode !== 'menu' && !S.battle) SVC.init(W.group, info); else SVC.SV.active = false; // no ambulances or fire engines in an evacuated city at war
  if (info.nature) buildNature(W.group, info.cam, info.nature.at, info.nature.fields); else if (id === 'valle') buildNature(W.group, info.cam, (x, z) => ['dry', 0.35]);
  buildForest(M, info.cam, W.group, T.roadDist);
  if (tod === 'notte' || tod === 'tramonto') nightLights(W.group, info.cam); else S.lamps = null;
  M.milZone = ((LIFE_DEF[id] || {}).people ?? (M.life || {}).people ?? 1) === 0 || !!S.battle; initTraffic(W.group, M);
  S.parkedGroups = [];
  if (S.mode !== 'menu' && !M.naval) for (const G of LIFE.groups) { if (G.n < 7) continue; const nv = Math.min(4, Math.ceil(G.n / 15)); for (let k = 0; k < nv; k++) { const a = rr(0, 6.28), r = rr(14, 30), x = G.x + Math.cos(a) * r, z = G.z + Math.sin(a) * r; if (WORLD.hitWorld(x, W.H(x, z) + 1, z)) continue; S.parkedGroups.push({ type: pick(G.n > 40 ? ['apc', 'tank', 'truck'] : ['jeep', 'pickup', 'truck']), x, z, ry: rr(0, 6.28) }); } }
  for (const f of info.fires) WORLD.ignite(f[0], f[1], f[2], f[3], 1e9, null);
  if (info.lights) {
    for (const l of info.lights) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex('glow'), color: new THREE.Color(l[3], l[4], l[5]), blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); sp.position.set(l[0], l[1], l[2]); sp.scale.setScalar(55); W.group.add(sp); }
  }
  scene.add(W.group);
  S.camPos.set(info.cam.x, info.cam.y, info.cam.z);
  const dx = info.cam.look.x - info.cam.x, dz = info.cam.look.z - info.cam.z, dy = (info.cam.look.y || W.H(info.cam.look.x, info.cam.look.z)) - info.cam.y;
  S.arc = null; S.arcT = 0; S.yaw0 = S.yaw = Math.atan2(-dx, -dz); S.pitch = S.pitch0 = info.cam.pitch0 ?? Math.atan2(dy, Math.hypot(dx, dz));
  syncVM();
  if (M.weapon === 'ballistic') {
    S.rig = buildRig(); S.rig.position.set(info.cam.x, W.H(info.cam.x, info.cam.z) - 0.1, info.cam.z); scene.add(S.rig);
    S.pitch = 0.0;
    if (!FIRE_TABLE) { FIRE_TABLE = []; for (let a = 5; a <= 45; a += 5) FIRE_TABLE.push([a, simRange(a * Math.PI / 180)]); }
  }
  buildEnv();
  layoutScope();
}

/* ======================= game flow ======================= */
const menuEl = $('#menu'), endEl = $('#end'), pauseEl = $('#pausep'), loadEl = $('#load');
function best(id) { try { return +localStorage.getItem('filoguidato-' + id) || 0; } catch (e) { return 0; } }
function saveBest(id, v) { try { if (v > best(id)) localStorage.setItem('filoguidato-' + id, v); } catch (e) {} }
const MAPCARDS = [['fiume', 'Fiume', 'Torre sopra la città sul fiume: ponti, mercati, campi sportivi e un deposito di carburante.'], ['valle', 'Valle', 'Collina sopra il villaggio di fango: un convoglio scende la strada della valle.'], ['porto', 'Porto', 'Gru, container e navi: il deposito di armi è nei magazzini del molo.'], ['metropoli', 'Metropoli', 'Grattacieli, stadio pieno, viali trafficati e la torre del comando nemico.'], ['montagna', 'Montagna', 'Paese tra le cime innevate e i boschi di abeti, convoglio sulla strada della valle.'], ['oasi', 'Oasi', 'Città di fango tra le dune, palmeti, un forte. Tempeste di sabbia.'], ['base', 'Base aerea', 'Pista, hangar, caccia parcheggiati, bunker di munizioni.'], ['industria', 'Zona industriale', 'Raffineria con decine di serbatoi, ciminiere e oleodotti.'], ['periferia', 'Periferia', 'Villette, autostrada lungo il fiume, fattorie fino all’orizzonte.'], ['fronte', 'Fronte', 'Zona di guerra: trincee, crateri ovunque, villaggio in rovina, carri bruciati. Pochi civili.'], ['aeroporto', 'Aeroporto', 'Aeroporto internazionale a grandezza reale: piste da 4 km, terminal, aerei di linea, rampa militare.'], ['notte', 'Rampa balistica', 'Rampa nel deserto: missili balistici e da crociera contro basi e città, di giorno o di notte.'], ['altopiano', 'Altopiano', 'Zona militare senza civili: un impianto nucleare scavato sotto la montagna. Servono le bombe anti-bunker.'], ['gola', 'Gola', 'Canyon di roccia rossa senza civili: depositi di missili scavati nelle pareti e lanciatori sulla strada.'], ['deserto', 'Deserto', 'Base aerea tra le dune: caccia sul piazzale e rifugi corazzati in cemento armato.'], ['steppa', 'Steppa', 'Steppa d’inverno: un campo di silos missilistici blindati e lanciatori mobili.'], ['fiordo', 'Fiordo', 'Base navale nel fiordo: fregate alla fonda e bacini per sottomarini scavati nella scogliera.'], ['ghiacciaio', 'Ghiacciaio', 'La fortezza sotto il ghiacciaio: sale di comando a 220 m nel granito. Serve la B61 anti-bunker.'], ['oceano', 'Oceano', 'Mare aperto dal ponte di un cacciatorpediniere: flotta nemica, fregate alla fonda, siluri e Harpoon.'], ['arcipelago', 'Arcipelago', 'Dalla plancia di una portaerei: batterie costiere nei bunker, navi alla fonda, aerei imbarcati.']];
function renderMenu() {
  $('#bld').innerHTML = [['on', 'Sì'], ['off', 'No']].map(([k, l]) => `<button class="qb${(LIFE.blood ? 'on' : 'off') === k ? ' on' : ''}" data-b="${k}">${l}</button>`).join('');
  $('#cin').innerHTML = [['on', 'Sì'], ['off', 'No']].map(([k, l]) => `<button class="qb${(CINE.want ? 'on' : 'off') === k ? ' on' : ''}" data-c="${k}">${l}</button>`).join('');
  $('#qual').innerHTML = ['alta', 'media', 'bassa'].map((l) => `<button class="qb${Q.level === l ? ' on' : ''}" data-q="${l}">${l[0].toUpperCase() + l.slice(1)}</button>`).join('');
  $('#wsel').innerHTML = WKINDS.map(([k, n]) => `<button data-w="${k}" class="${S.weatherSel === k ? 'on' : ''}">${n}</button>`).join('');
  $('#tsel').innerHTML = [['casuale', 'Casuale'], ['giorno', 'Giorno'], ['alba', 'Alba'], ['tramonto', 'Tramonto'], ['notte', 'Notte']].map(([k, n]) => `<button data-t="${k}" class="${S.timeSel === k ? 'on' : ''}">${n}</button>`).join('');
  const cards = CAR.ORDER.map((id) => MAPCARDS.find((c) => c[0] === id)).filter(Boolean);
  $('#mlist').innerHTML = cards.map(([id, n, d], i) => { const open = CAR.isOpen(id), done = !!CAR.C.done[id], prev = MAPCARDS.find((c) => c[0] === CAR.ORDER[i - 1]);
    const unl = (CAR.UNLOCK[id] || []).map((k) => (WEAPONS[baseOf(k)] ? WEAPONS[baseOf(k)].short : k) + (WEAPONS[k] && WEAPONS[k].ammo && baseOf(k) !== k ? ' ' + WEAPONS[k].ammo.toLowerCase() : '')).join(', ');
    return `<div class="mcard${open ? '' : ' lock'}${done ? ' done' : ''}"><h3>${i + 1}. ${n}</h3><span class="best">${best(id) ? 'Record ' + best(id).toLocaleString('it-IT') : ''}</span><p>${d}</p><div class="unl">${unl ? (done ? 'Sbloccato' : open ? 'Vincendo sblocchi' : 'Vinci prima “' + (prev ? prev[1] : '') + '” · sblocca') + ': ' + unl : done ? 'Completata' : open ? '' : 'Vinci prima “' + (prev ? prev[1] : '') + '”'}</div><div class="go"><button data-id="${id}" data-free="0"${open ? '' : ' disabled'}>Missione</button><button class="fr" data-id="${id}" data-free="1">Libero</button></div></div>`; }).join('');
  $('#credv').textContent = CAR.C.credits.toLocaleString('it-IT'); $('#credl').textContent = `crediti · ${Object.keys(CAR.C.done).length}/${CAR.ORDER.length} missioni vinte`;
}
$('#wsel').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; S.weatherSel = b.dataset.w; try { localStorage.setItem('filoguidato-meteo', S.weatherSel); } catch (er) {} renderMenu(); });
$('#tsel').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; S.timeSel = b.dataset.t; try { localStorage.setItem('filoguidato-ora', S.timeSel); } catch (er) {} renderMenu(); });
function showLoad(on) { loadEl.classList.toggle('fade', !on); }
let shopTab = 'ammo';
const CREDIT_PACKS = [ // [credits, price, tag, Stripe Payment Link]
  [100000, '0,99 €', '', 'https://buy.stripe.com/fZu14o7Zz8AMeDN7Ez3wQ0k'],
  [600000, '4,99 €', '', 'https://buy.stripe.com/28EdRaa7HeZacvF3oj3wQ0l'],
  [1500000, '9,99 €', 'Più scelto', 'https://buy.stripe.com/8x2aEY5RrdV6eDNbUP3wQ0m'],
  [4000000, '19,99 €', 'Conveniente', 'https://buy.stripe.com/3cI28sfs18AMcvF3oj3wQ0n']];
// open: interruttore degli acquisti. I link Stripe devono riportare il giocatore a PAY.home, altrimenti i crediti pagati non arrivano
const PAY = { open: true, home: 'https://marco-kear.github.io/Filodiretto/', claim: 'https://bghnsvjloiplduppphxx.supabase.co/functions/v1/filoguidato-credits/claim', KEY: 'filoguidato.pay.v1' };
// purchases are credited only where Stripe sends the buyer back (the public GitHub Pages copy), because credits live in this browser's storage
PAY.here = /(^|\.)marco-kear\.github\.io$/.test(location.hostname) || /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
function payState() { let st = null; try { st = JSON.parse(localStorage.getItem(PAY.KEY) || 'null'); } catch (e) { /* bad json */ } st = st && typeof st === 'object' ? st : {}; if (!st.player) st.player = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10); st.pending = Array.isArray(st.pending) ? st.pending : []; st.done = Array.isArray(st.done) ? st.done : []; return st; }
function paySave(st) { try { localStorage.setItem(PAY.KEY, JSON.stringify(st)); } catch (e) { /* storage blocked */ } }
function buyPack(i) { const pk = CREDIT_PACKS[i]; if (!pk) return;
  if (!PAY.open) { toast('Acquisto dei crediti disponibile a breve', ''); return; }
  if (!PAY.here) { toast('Gli acquisti funzionano nella versione pubblica del gioco', 'bad'); try { window.open(PAY.home + '#shop', '_blank', 'noopener'); } catch (e) { /* popup blocked */ } return; }
  const st = payState(); paySave(st); location.href = pk[3] + '?client_reference_id=' + encodeURIComponent(st.player); }
let payBusy = false;
async function claimPending(tries = 0) { // ask the server for credits of paid sessions; the webhook can arrive a few seconds after the redirect
  if (payBusy && tries === 0) return; payBusy = true; const st = payState(); let wait = false;
  for (const sid of st.pending.slice()) {
    let r = null; try { const res = await fetch(PAY.claim, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ session_id: sid }) }); r = await res.json().catch(() => null); } catch (e) { r = null; }
    if (r && r.credits > 0) { CAR.addCredits(r.credits); st.pending = st.pending.filter((x) => x !== sid); st.done.push(sid); toast('+' + r.credits.toLocaleString('it-IT') + ' crediti accreditati. Grazie!', 'good'); click(1500, 0.05, 0.3); }
    else if (r && (r.already || r.error === 'invalid session')) { st.pending = st.pending.filter((x) => x !== sid); if (r.already && !st.done.includes(sid)) toast('Questo acquisto è già stato accreditato', ''); }
    else wait = true; }
  paySave(st); if ($('#credv')) $('#credv').textContent = CAR.C.credits.toLocaleString('it-IT'); if (!$('#shop').hidden) renderShop();
  if (wait && tries < 24) { if (tries === 0) toast('Pagamento ricevuto, accredito in corso…', ''); setTimeout(() => claimPending(tries + 1), Math.min(2000 + tries * 1500, 10000)); }
  else { payBusy = false; if (wait) toast('Accredito in attesa: riprovo al prossimo avvio', 'bad'); } }
function payBoot() { const q = new URLSearchParams(location.search), sid = q.get('session_id'), st = payState();
  if (sid && /^cs_(live|test)_[A-Za-z0-9]+$/.test(sid) && !st.pending.includes(sid) && !st.done.includes(sid)) st.pending.push(sid);
  paySave(st); if (sid) { try { history.replaceState(null, '', location.pathname + location.hash); } catch (e) { /* sandboxed */ } }
  if (st.pending.length) claimPending(); if (location.hash === '#shop') { menuEl.hidden = true; $('#shop').hidden = false; shopTab = 'cred'; renderShop(); } }
function renderShop() {
  const U = CAR.unlocked(), C = CAR.C; $('#shopc').textContent = C.credits.toLocaleString('it-IT') + ' crediti';
  $('#shoptabs').innerHTML = [['ammo', 'Munizioni'], ['strike', 'Attacchi'], ['cos', 'Personalizza'], ['cred', 'Crediti']].map(([k, n]) => `<button data-t="${k}" class="${shopTab === k ? 'on' : ''}">${n}</button>`).join('');
  let h = '';
  if (shopTab === 'cred') { // credit packs (Stripe Payment Links) and gift codes
    h += `<div class="optrow" style="margin-top:22px"><span>Hai un codice?</span></div><div class="si code"><input id="codein" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Inserisci il codice" maxlength="40"><button data-redeem="1">Riscatta</button></div>`;
    h += `<div class="optrow" style="margin-top:14px"><span>Pacchetti di crediti</span></div>`;
    const pend = payState().pending.length;
    if (pend) h += `<p class="hint" style="margin-top:8px;color:#e8c46a">Accredito in corso per ${pend === 1 ? 'un acquisto' : pend + ' acquisti'}…</p>`;
    CREDIT_PACKS.forEach(([n, price, tag], i) => { h += `<div class="si"><b>${n.toLocaleString('it-IT')} crediti${tag ? ` <em class="tag">${tag}</em>` : ''}</b><button data-pay="${i}">${price}</button><small>${!PAY.open ? 'Disponibile a breve' : PAY.here ? 'Pagamento sicuro con Stripe' : 'Disponibile nella versione pubblica'}</small></div>`; });
    h += `<p class="hint" style="margin-top:8px">Pagamento con carta e altri metodi tramite Stripe; dopo il pagamento torni qui e i crediti vengono aggiunti in automatico. I crediti restano salvati in questo browser su questo dispositivo: se cancelli i dati del sito li perdi. Venditore: MLK srls.</p>`;
  } else if (shopTab === 'cos') {
    for (const [grp, title] of [['camo', 'Mimetica delle armi'], ['ret', 'Reticolo dell’ottica'], ['rc', 'Colore del reticolo']]) {
      h += `<div class="optrow" style="margin-top:10px"><span>${title}</span></div>`;
      for (const c of CAR.COSM.filter((x) => x.grp === grp)) { const own = !!C.owned[c.id], on = C.cos[grp] === c.id, sw = grp === 'camo' ? `<i class="sw" style="background:#${c.val.toString(16).padStart(6, '0')}"></i>` : grp === 'rc' ? `<i class="sw" style="background:${c.val}"></i>` : '';
        h += `<div class="si"><b>${sw}${c.label}</b><button data-c="${c.id}"${on || (!own && C.credits < c.price) ? ' disabled' : ''}>${on ? 'In uso' : own ? 'Usa' : c.price.toLocaleString('it-IT') + ' cr'}</button><small>${own ? 'Posseduto' : 'Non posseduto'}</small></div>`; }
    }
  } else {
    for (const [k, pack, price] of CAR.SHOP) {
      const w = WEAPONS[k]; if (!w) continue; const strike = (w.kind === 'strike' && !w.rate) || w.kind === 'support'; if ((shopTab === 'strike') !== strike) continue;
      const ok = U.has(k), src = CAR.source(k), srcName = src ? (MAPCARDS.find((c) => c[0] === src) || [0, src])[1] : '', inv = C.inv[k] || 0;
      const title = strike ? w.name : `${(WEAPONS[baseOf(k)] || w).short} · ${w.ammo || ''}`;
      h += `<div class="si${ok ? '' : ' lock'}"><b>${title}</b><button data-b="${k}"${!ok || C.credits < price ? ' disabled' : ''}>${ok ? price.toLocaleString('it-IT') + ' cr' : 'Bloccato'}</button><small>${strike ? '' : w.name + ' · '}${pack} ${pack > 1 ? 'colpi' : 'colpo'} · in magazzino: ${inv}${ok ? '' : ` · <em>sblocca vincendo “${srcName}”</em>`}</small></div>`;
    }
    h += `<p class="hint" style="margin-top:8px">Le munizioni comprate si aggiungono alla dotazione di ogni missione; in modalità Libero le munizioni base sono illimitate, quelle speciali e gli attacchi si prendono dal magazzino.</p>`;
  }
  $('#shoplist').innerHTML = h;
}
$('#toshop').addEventListener('click', () => { menuEl.hidden = true; $('#shop').hidden = false; renderShop(); });
$('#shopback').addEventListener('click', () => { $('#shop').hidden = true; menuEl.hidden = false; renderMenu(); });
$('#shoptabs').addEventListener('click', (e) => { const b = e.target.closest('button[data-t]'); if (b) { shopTab = b.dataset.t; renderShop(); } });
$('#shoplist').addEventListener('click', async (e) => { const b = e.target.closest('button'); if (!b || b.disabled) return; auInit();
  if (b.dataset.pay) { click(1300, 0.04, 0.2); buyPack(+b.dataset.pay); return; }
  if (b.dataset.redeem) { const inp = $('#codein'), r = await CAR.redeem(inp && inp.value); toast(r.msg, r.ok ? 'good' : 'bad'); if (r.ok) { click(1500, 0.05, 0.25); renderShop(); renderMenu && $('#credv') && ($('#credv').textContent = CAR.C.credits.toLocaleString('it-IT')); } return; }
  if (b.dataset.b && CAR.buy(b.dataset.b)) { click(1300, 0.04, 0.2); toast('Acquistato: ' + (WEAPONS[b.dataset.b].ammo || WEAPONS[b.dataset.b].short), 'good'); }
  if (b.dataset.c && CAR.buyCos(b.dataset.c)) { click(1300, 0.04, 0.2); applyCosmetics(); }
  renderShop(); });
const CAMO_MATS = [];
function applyCosmetics() { const c = CAR.cos('camo'); for (const m of (globalThis.__camo || [])) m.color.setHex(c.val); if (S.zoom) layoutScope(); }
function goMenu() {
  battleClose();
  S.reconOn = null; if ($('#rcn')) $('#rcn').hidden = true;
  if (S.mode === 'play') settleRun();
  S.mode = 'menu'; S.paused = false; hudEl.hidden = true; endEl.hidden = true; pauseEl.hidden = true; scopeEl.hidden = true; binoEl.hidden = true; $('#brief').hidden = true;
  setZoom(false); renderMenu(); menuEl.hidden = false;
  if (!S.M || S.M.id !== 'fiume' || S.dirty) { showLoad(true); setTimeout(() => { loadMap('fiume'); S.dirty = false; showLoad(false); }, 30); }
  if (S.vm) S.vm.g.visible = true;
}
function start(id, free = false) {
  cineEnd(); auInit(); menuEl.hidden = true; endEl.hidden = true; showLoad(true); S.free = free; S.mode = 'loading';
  setTimeout(() => {
    loadMap(id); S.dirty = true; showLoad(false);
    const m = S.M.mission;
    S.free = free;
    settleRun(); S.issue = free ? {} : Object.assign({}, S.M.arsenal || ARSENAL[id]); const civil = ((LIFE_DEF[id] || {}).people ?? (S.M.life || {}).people ?? 1) > 0; // where civilians live, the issue is reinforcements and infantry weapons; heavy bombs and missiles only in military zones (or from the armory)
    if (!free && S.M.weapon !== 'ballistic') for (const k in ALLY_ISSUE) if ((!civil || WEAPONS[k].kind === 'ally' || k === 'rpg' || k === 'barrett') && (!S.M.naval || WEAPONS[k].unit === 'air' || k === 'heli' || WEAPONS[k].kind === 'strike')) S.issue[k] = Math.max(S.issue[k] || 0, ALLY_ISSUE[k]);
    S.arsenal = free ? freeArsenal(S.M) : Object.assign({}, S.issue);
    if (!free && !m.ballistic) for (const k in CAR.C.inv) if (CAR.C.inv[k] > 0 && WEAPONS[k] && WEAPONS[k].cat === 'direct') S.arsenal[k] = (S.arsenal[k] || 0) + CAR.C.inv[k];
    S.arsStart = Object.assign({}, S.arsenal); S.settled = false; S.pick = {}; $('#abar').hidden = true; S.reconBase = m.ballistic ? 0 : 2; S.reconOn = null; setTimeout(renderRecon, 50);
    S.weapon = m.ballistic ? 'bal' : 'tow'; S.lastStart = [id, free]; S.bores = []; S.penTip = false; LIFE.post = S.camPos; S.hp = 100; S.lastHit = -99; S.shotT = -99; S.vmShot = 0; S.shooters = 0; S.violations = 0; S.zf = 1; S.zs = 1; setVision(0); S.civWarn = false; syncVM(); ambientSet(S.weatherNow);
    $('#bw').hidden = true; wlist.hidden = true; renderWeapons(); $('#hpbar').hidden = free;
    Object.assign(S, { mode: 'play', ammo: totalAmmo(), score: 0, kills: 0, esc: 0, shots: 0, hits: 0, spawned: 0, spawnT: 1.5, reload: 0, endT: -1, ts: 1, shake: 0, results: [], phase: m.ballistic ? 'aim' : null, phaseT: 0, paused: false, tube: 0, pendingMsg: null, convoys: 0 });
    hudEl.hidden = false; $('#fine').hidden = !m.ballistic; $('#table').hidden = !m.ballistic; degEl.hidden = !m.ballistic;
    setZoom(false); hud();
    if (S.info.parked) for (const pk of S.info.parked) S.vehicles.push(new Veh(pk.type, null, 0, 0, pk));
    for (const pk of S.parkedGroups || []) { const v = new Veh(pk.type, null, 0, 0, pk); v.group = true; S.vehicles.push(v); }
    if (!m.ballistic && !m.convoy && (m.total ?? 1) > 0) { spawnVehicle(); spawnVehicle(); }
    $('#brieft').textContent = S.M.name; const ob = (m.objs || {}); $('#briefp').textContent = S.M.brief + (ob.depot ? ' ' + depotWhere() + ' Per farlo saltare colpisci le casse o i bunker di munizioni: esplodono a catena.' : '') + ((ob.tanks || ob.planes) ? targetsWhere() : '') + (ob.halls && S.info.halls && S.info.halls.length ? ' ' + (m.hallHint ? m.hallHint.replace('{W}', placeWord(S.info.halls[0].x, S.info.halls[0].z)) : 'Le sale sotterranee sono ' + placeWord(S.info.halls[0].x, S.info.halls[0].z) + ' (indicatori gialli SALA)' + (S.info.portals && S.info.portals.length ? '; gli ingressi ' + placeWord(S.info.portals[0].x, S.info.portals[0].z) : '') + '. Come fare: scegli GBU-57 o GBU-28, premi DALL’ALTO e porta il mirino sulla sala, si aggancia da solo; poi sgancia ancora nello stesso foro. Bastano 2 GBU-57 per sala, oppure 3 GBU-28.') : '') + (ob.hq && S.info.hq ? ' Il comando nemico è la torre grigia con le antenne sul tetto, ' + placeWord(S.info.hq.x, S.info.hq.z) + ' (indicatore giallo COMANDO). Per abbatterla serve un’arma pesante: cruise, Iskander, supersonico o bombe FAB; con la vista dall’alto la centri meglio.' : '') + (ob.enemy ? ' I soldati sono anche dentro gli edifici: cercali con il visore termico.' : '') + (m.ballistic ? '' : ' Finché non spari i nemici non sanno dove sei.'); $('#brief').hidden = false; clearTimeout(S.briefT); S.briefT = setTimeout(() => { $('#brief').hidden = true; }, clamp($('#briefp').textContent.length * 45, 6500, 16000));
    if (m.ballistic) renderTable();
  }, 30);
}
const pathCache = new WeakMap();
function spawnVehicle() {
  if (!S.info.paths || !S.info.paths.length) return; const ps = S.info.paths, tw = ps.reduce((a, p) => a + p.w, 0); let r = rnd() * tw, P = ps[0];
  for (const p of ps) { r -= p.w; if (r <= 0) { P = p; break; } }
  let path = pathCache.get(P); if (!path) { path = new Path(P.pts); pathCache.set(P, path); }
  const type = pick(S.M.mission.types), s = rr(P.s0[0], P.s0[1]) * path.len;
  S.vehicles.push(new Veh(type, path, s, VEH[type].speed * rr(0.85, 1.12))); S.spawned++;
}
function spawnConvoy() {
  const m = S.M.mission, P = S.info.paths[0]; let path = pathCache.get(P); if (!path) { path = new Path(P.pts); pathCache.set(P, path); }
  const sp = rr(12, 15);
  for (let i = 0; i < m.convoySize && S.spawned < m.total; i++) { const type = i === 0 ? 'jeep' : pick(m.types); S.vehicles.push(new Veh(type, path, -i * m.convoyGap, sp)); S.spawned++; }
  S.convoys++; toast('Convoglio in arrivo dalla valle', '');
}
function endMission(win, msg) {
  if (S.mode !== 'play') return; S.mode = 'end'; setZoom(false); hissStop();
  S.score = Math.max(0, S.score - Math.min(LIFE.stats.civDead, 2000) * 30 - LIFE.stats.carsDestroyed * 20); saveBest(S.M.id, S.score);
  settleRun(); let extra = '';
  if (S.M.custom) extra = ' · mappa ' + S.M.params.seed; else if (!S.free) { const R = CAR.reward(S.M.id, win, S.score, LIFE.stats.civDead); extra = ` · +${R.credits.toLocaleString('it-IT')} crediti`;
    if (R.news.length) extra += ' · Sbloccato: ' + R.news.map((k) => (WEAPONS[baseOf(k)] || WEAPONS[k]).short + (baseOf(k) !== k && WEAPONS[k].ammo ? ' ' + WEAPONS[k].ammo.toLowerCase() : '')).join(', ');
    if (R.next) extra += ' · Nuova missione: ' + (MAPCARDS.find((c) => c[0] === R.next) || [0, R.next])[1]; }
  $('#endt').textContent = win ? 'Missione compiuta' : 'Missione fallita'; $('#endmsg').textContent = msg + extra;
  const acc = S.shots ? Math.round(S.hits / S.shots * 100) : 0;
  const ws = WORLD.stats();
  $('#stats').innerHTML = `<div><b>${LIFE.stats.enemiesDead}</b><small>fucilieri</small></div><div><b>${LIFE.stats.civDead}</b><small>civili colpiti</small></div><div><b>${S.score.toLocaleString('it-IT')}</b><small>punti</small></div><div><b>${S.kills}</b><small>${S.M.mission.ballistic ? 'basi' : 'veicoli'}</small></div><div><b>${acc}%</b><small>precisione</small></div><div><b>${ws.collapsed}</b><small>edifici crollati</small></div><div><b>${ws.destroyed}</b><small>oggetti distrutti</small></div><div><b>${ws.objects.toLocaleString('it-IT')}</b><small>oggetti in mappa</small></div>`;
  setTimeout(() => { if (S.mode === 'end') { hudEl.hidden = true; endEl.hidden = false; } }, 1600);
}
function checkEnd(dt) {
  const m = S.M.mission; if (S.mode !== 'play' || S.free) return;
  if (S.arsenal) S.ammo = totalAmmo();
  if (m.ballistic) { if (S.ammo <= 0 && S.phase === 'aim') endMission(S.kills > 0, `Basi distrutte ${S.kills} su 3. Errori medi ${Math.round(S.results.reduce((a, b) => a + b, 0) / Math.max(1, S.results.length))} m.`); return; }
  if (LIFE.stats.civDead > 60 && !S.civWarn) { S.civWarn = true; toast('Troppe vittime civili: rispetta le regole d’ingaggio', 'bad'); }
  if (LIFE.stats.civDead > 250) return endMission(false, `${LIFE.stats.civDead.toLocaleString('it-IT')} civili uccisi: missione sospesa dal comando.`);
  if (objDone()) { if (S.endT < 0) S.endT = 0; S.endT += dt; if (S.endT > 2.5) endMission(true, `Obiettivi completati: ${objList().map(([n, a]) => n.toLowerCase() + ' ' + a).join(', ')}. Civili colpiti: ${LIFE.stats.civDead}.`); return; }
  const flying = S.missiles.some((x) => x.alive) || S.nades.length > 0;
  if (S.ammo <= 0 && !flying && !S.strikes.some((x) => x.alive)) { if (S.endT < 0) S.endT = 0; S.endT += dt; if (S.endT > 2.5) endMission(false, 'Missili esauriti prima di completare l’obiettivo.'); }
  else if (S.ammo > 0) S.endT = -1;
}
function renderTable() {
  const el = $('#table'), e = S.pitch * 180 / Math.PI;
  el.innerHTML = '<b>TABELLA DI TIRO</b>' + FIRE_TABLE.map(([a, r]) => `<span class="${Math.abs(e - a) < 2.5 ? 'cur' : ''}"><i>${a}°</i><i>${(r / 1000).toFixed(2).replace('.', ',')} km</i></span>`).join('');
}

/* ======================= firing ======================= */
function totalAmmo() { if (!S.arsenal) return S.ammo; let n = 0; for (const k in S.arsenal) n += S.arsenal[k]; return n; }
/* ======================= cinematic shots =======================
   With the option on, every single shot is filmed: the shooter and his weapon as it fires, the whole flight of the round from a camera travelling
   with it, the strike on the target. What fires is always there and at its real size: the soldier on his post behind the rifle, the TOW on its
   tripod, the mortar in its pit, the howitzer or the rocket truck on open ground near the post, the jet that drops the bomb, the launcher of a
   ballistic missile. The game goes on underneath: the film camera only replaces the picture, never the sight — a wire-guided missile is still
   steered through the sight (a red ring shows where it points). */
const SIGHT = { pos: new V3(), dir: new V3(0, 0, -1) };
const CINE = { want: (() => { try { return localStorage.getItem('filoguidato.cine') === '1'; } catch (_) { return false; } })(), on: false, st: '', vm: null, bullet: null,
  cam: new V3(), look: new V3(), pUsed: new V3(), Sc: new V3(), from: new V3(), fromL: new V3(), vd: new V3(0, 0, -1), pp: new V3(), Lc: new V3(), Lw: new V3(), Lm: new V3(), Wc: new V3(), Pb: new V3(), I: new V3(), foc: 10, ap: 1, fov: 46, near: 0.3 };
const cineEl = $('#cine'), cinePip = $('#cinep'), cineDat = $('#cined'); window.__CINE = CINE;
function sight() { if (!CINE.on) { SIGHT.pos.copy(camera.position); camera.getWorldDirection(SIGHT.dir); } return SIGHT; } // where the weapon is looking: the camera itself, except while a film camera has taken its place
const cineOK = (wp, fresh) => CINE.want && !CINE.on && S.mode === 'play' && (!S.battle || CINE.bfilm) && S.M && (S.M.weapon !== 'ballistic' || CINE.bal) && !(wp && wp.auto); /* no film for automatic weapons: it would cut every burst short */
function vmMuzzle(out) { if (S.vm) { const mz = S.vm.muzzles[0]; S.vm.g.updateMatrixWorld(true); return S.vm.g.localToWorld(out.copy(mz)); } return out.copy(SIGHT.pos).addScaledVector(SIGHT.dir, 1.2); }
const shared = (o) => { o.traverse((m) => { m.userData.shared = true; }); return o; };
// what the film shows of rounds the game never drew
const CPROP = (() => { const R = RIGS.rounds(), tow = shared(missileMesh.clone()); tow.traverse((o) => { if (o.isSprite) o.scale.setScalar(0.5); });
  const P = Object.assign({}, R, { tow }); for (const k in P) { shared(P[k]); P[k].visible = false; scene.add(P[k]); } return P; })();
CINE.P = CPROP; // for tests

/* ---------- the set: built for one shot, taken down after it ---------- */
const SET = { g: null, how: null, mlrs: null, jet: null, tel: null, dm: null, vmSh: null, eye: null }; CINE.SET = SET;
function setAdd(o) { if (!SET.g) { SET.g = new THREE.Group(); scene.add(SET.g); } SET.g.add(o); return o; }
function setClear() { const G = SET.g; if (G) { scene.remove(G); G.traverse((o) => { if (o.isMesh && !o.userData.shared && o.geometry) o.geometry.dispose(); }); } Object.assign(SET, { g: null, how: null, mlrs: null, jet: null, tel: null, dm: null, base: null, ship: null, lc: null, spot: false }); }
function surfaceBelow(x, z, y0) { const g = Math.max(W.H(x, z), W.hasWater ? 0 : -1e9); for (let y = y0 - 0.4; y > g + 0.2; y -= 0.6) if (WORLD.hitWorld(x, y, z)) return y + 0.3; return g; }
// open, level ground near the post for a piece of artillery: behind and to the side first, anywhere after
function groundSpot(minD, maxD, clear) { const c = S.camPos, f0 = Math.atan2(-Math.cos(S.yaw), -Math.sin(S.yaw));
  for (let i = 0; i < 120; i++) { const a = i < 70 ? f0 + Math.PI + rr(-1.5, 1.5) : rr(-Math.PI, Math.PI), d = rr(minD, maxD), x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d, y = W.H(x, z);
    if (W.hasWater && y < 0.8) continue; if (Math.abs(x) > S.M.size / 2 - 60 || Math.abs(z) > S.M.size / 2 - 60) continue; let ok = true;
    for (const [ox, oz] of [[0, 0], [clear, 0], [-clear, 0], [0, clear], [0, -clear], [clear, clear], [-clear, -clear], [clear, -clear], [-clear, clear]]) { const yy = W.H(x + ox, z + oz); if (Math.abs(yy - y) > clear * 0.16 || WORLD.hitWorld(x + ox, yy + 1.2, z + oz) || WORLD.hitWorld(x + ox, yy + 3.5, z + oz) || LIFE_M.carAt(_cv4.set(x + ox, yy + 1, z + oz))) { ok = false; break; } }
    if (ok) return new V3(x, y, z); }
  return null; }
const yawTo = (from, to) => Math.atan2(-(to.x - from.x), -(to.z - from.z)); // rotation.y that turns −z towards `to`
// a gunner beside his piece, hands over the ears as it fires (in the frame of the piece: −z towards the target)
function crewman(x, z, face, kneel = false) {
  const e = kneel ? new V3(0, 1.0, -0.05) : new V3(0, 1.6, -0.04), f = RIGS.soldier({ eye: e, look: new V3(0, -0.25, -1), hR: e.clone().add(new V3(0.12, -0.02, 0.06)), hL: e.clone().add(new V3(-0.12, -0.02, 0.06)), elbowOut: 1.4,
    fL: new V3(-0.16, 0, -0.06), fR: new V3(0.16, 0, kneel ? 0.25 : 0.1), kneel: kneel ? 'R' : null, hipH: kneel ? 0.5 : 0.92, hips: kneel ? new V3(0.04, 0.5, 0.16) : null });
  f.position.set(x, 0, z); f.rotation.y = face; return f; }

// the soldier behind a first-person weapon, and the post he stands on: built round the weapon where it is
function setDirect() {
  if (!S.vm) return null; const key = Object.keys(VM).find((k) => VM[k] === S.vm), H = RIGS.HOLD[key]; if (!H) return null;
  const g = S.vm.g; camera.updateMatrixWorld(); g.updateMatrixWorld(true); const Wm = g.matrixWorld, P = (a) => new V3(a[0], a[1], a[2]).applyMatrix4(Wm);
  const yaw = S.yaw, fwd = new V3(-Math.sin(yaw), 0, -Math.cos(yaw)), right = new V3(-fwd.z, 0, fwd.x), eyeW = P(H.eye);
  const eyeH = { rest: 1.44, shoulder: 1.58, kneel: 1.0, tow: 1.5 }[H.stance], floorY = eyeW.y - eyeH;
  const O = eyeW.clone().setY(floorY).addScaledVector(fwd, -0.12), L = (w) => { const d = w.clone().sub(O); return new V3(d.dot(right), d.y, -d.dot(fwd)); };
  const lookW = new V3(0, 0, -1).transformDirection(Wm), look = new V3(lookW.dot(right), lookW.y, -lookW.dot(fwd));
  const fig = { eye: L(eyeW), hR: L(P(H.hR)), hL: L(P(H.hL)), look, twist: H.twist, elbowOut: H.stance === 'tow' ? 0.9 : 0.55 };
  if (H.stance === 'rest') Object.assign(fig, { fL: new V3(-0.24, 0, 0.5), fR: new V3(0.22, 0, 0.78), hipH: 0.86 });
  else if (H.stance === 'shoulder') Object.assign(fig, { fL: new V3(-0.2, 0, -0.12), fR: new V3(0.24, 0, 0.3), hipH: 0.92 });
  else if (H.stance === 'kneel') Object.assign(fig, { kneel: 'R', fR: new V3(0.14, 0, 0.3), fL: new V3(-0.22, 0, -0.2), hipH: 0.5, hips: new V3(fig.eye.x + 0.06, 0.5, fig.eye.z + 0.2) });
  else Object.assign(fig, { fL: new V3(-0.24, 0, 0.3), fR: new V3(0.18, 0, 0.35), hipH: 0.9 });
  const rest = H.rest ? L(P(H.rest)) : null, frontZ = rest ? rest.z - 0.24 : H.stance === 'tow' ? -2.1 : -1.25, backZ = 1.5, D = backZ - frontZ;
  const drop = floorY - surfaceBelow(O.x + fwd.x * (frontZ + backZ) * -0.5, O.z + fwd.z * (frontZ + backZ) * -0.5, floorY);
  const root = new THREE.Group(); root.position.copy(O); root.rotation.y = yaw; setAdd(root);
  root.add(RIGS.post({ W: 3.2, D, drop, front: rest ? 'rest' : H.stance === 'kneel' ? 'low' : 'low', restY: rest ? rest.y : 0, restZ: rest ? rest.z : 0, cz: (frontZ + backZ) / 2 }));
  root.add(RIGS.soldier(fig)); const cl = RIGS.clutter(ri(1, 99)); cl.position.z = 0.2; root.add(cl);
  if (H.stance === 'rest') { SET.spot = true; // a sniper never works alone: his spotter stands at his left with binoculars
    const x = fig.eye.x - 1.05, z = fig.eye.z + 0.12, e = new V3(x, Math.max(1.5, (rest ? rest.y : 1.3) + 0.22), z), hy = e.y - 0.035;
    root.add(RIGS.soldier({ eye: e, look: new V3(0, -0.04, -1), hR: new V3(x + 0.055, hy, z - 0.1), hL: new V3(x - 0.055, hy, z - 0.1), elbowOut: 1.15, fL: new V3(x - 0.17, 0, z + 0.25), fR: new V3(x + 0.16, 0, z + 0.4), hipH: 0.92, twist: -0.1 }));
    const bm = stdMat(0x262822, 0.75, 0.15), bg = new THREE.Group(); for (const sx of [-0.033, 0.033]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.027, 0.13, 12).rotateX(Math.PI / 2), bm); c.position.set(sx, 0, 0); bg.add(c); }
    bg.add(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.025, 0.05), bm)); bg.position.set(x, e.y - 0.015, z - 0.115); bg.traverse((o) => { if (o.isMesh) o.castShadow = true; }); root.add(bg); }
  if (H.pedestal) root.add(RIGS.tripod(L(P(H.pedestal)), 0));
  // the weapon itself throws a shadow on the post while it is filmed
  SET.vmSh = g; g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return eyeW;
}
// artillery on open ground near the post: the mortar in its pit, the howitzer, the rocket truck. Returns the muzzle the round leaves from.
function setArtillery(kind, A0, T, salvo) {
  const spot = groundSpot(kind === 'mortar' ? 14 : 28, kind === 'mortar' ? 45 : 110, kind === 'mortar' ? 3 : kind === 'howitzer' ? 6 : 5); if (!spot) return null;
  const d = Math.hypot(T.x - spot.x, T.z - spot.z), cy = Math.max(spot.y + 2, T.y) + (kind === 'navgun' ? 40 + d * 0.12 : 220 + d * 0.9), el = Math.atan2(cy - spot.y - 2, d / 2), az = yawTo(spot, T);
  const root = new THREE.Group(); root.position.copy(spot); setAdd(root); const out = new V3(); SET.base = spot.clone().add(new V3(0, kind === 'mortar' ? 0.6 : 1.6, 0));
  if (kind === 'mortar') { const r = RIGS.mortarPit(el); r.g.rotation.y = az; root.add(r.g); r.g.add(crewman(-0.9, 0.35, -0.5, true)); root.updateMatrixWorld(true); r.g.localToWorld(out.copy(r.muzzles[0])); }
  else if (kind === 'howitzer') { const r = RIGS.howitzer(el); r.g.rotation.y = az; root.add(r.g); r.g.add(crewman(-1.9, 1.6, 0.6)); r.g.add(crewman(1.8, 2.4, -0.4)); r.g.add(crewman(-2.3, 3.2, 1.1, true)); SET.how = r; root.updateMatrixWorld(true); r.muzzle(out); }
  else { const r = RIGS.mlrsTruck(el, -1.0); r.g.rotation.y = az + 1.0; root.add(r.g); r.g.add(crewman(3.2, -1.5, 2.6)); SET.mlrs = r; root.updateMatrixWorld(true); r.muzzle(0, out); }
  return out;
}
// the strike jet that releases a bomb or a missile at st.A, flying towards the target
function setJet(st, o = {}) {
  const wp = st.wp, sc = wp.path === 'super' ? 1.7 : wp.R > 60 || wp.power >= 5 ? 1.3 : 1, J = RIGS.strikeJet(sc), d = new V3(st.T.x - st.A.x, 0, st.T.z - st.A.z).normalize();
  const dm = shared(((o.carry) || st.mesh || bombMesh).clone()); dm.visible = true; dm.scale.multiplyScalar(1 / sc); dm.position.copy(J.store).multiplyScalar(1 / sc); dm.rotation.set(0, Math.PI, 0); J.g.add(dm);
  setAdd(J.g); SET.jet = { J, d, sp: o.sp || (wp.path === 'super' ? 270 : 235), t: o.t0 ?? -2.4, A: (o.at || st.A).clone(), dm, sc, rel: false, flame: 0 }; SET.dm = dm;
  jetPose(0); return SET.jet;
}
function jetPose(dt) { const j = SET.jet; if (!j) return; j.t += dt; const t = j.t, up = t > 0 ? Math.min(60, 9 * t * t) : 0, vy = t > 0 ? Math.min(0.45, 0.18 * t) : 0;
  _cv4.copy(j.A).addScaledVector(j.d, j.sp * t); _cv4.y += up; j.J.g.position.copy(_cv4); _ja.copy(j.d).setY(vy).normalize(); j.J.g.lookAt(_cv4.sub(_ja)); j.J.g.updateMatrixWorld(true);
  if ((j.flame += dt) > 0.02) { j.flame = 0; for (const n of j.J.nozzles) { j.J.g.localToWorld(_jb.copy(n)); ADD.spawn({ x: _jb.x, y: _jb.y, z: _jb.z, vx: -_ja.x * 60, vy: -_ja.y * 60, vz: -_ja.z * 60, life: 0.08, s0: 1.3 * j.sc, s1: 0.4 * j.sc, c0: [3.5, 1.8, 0.9, 0.7], c1: [1.2, 0.4, 0.2, 0], tile: 3 });
    SMK.spawn({ x: _jb.x, y: _jb.y, z: _jb.z, vx: 0, vy: 0, vz: 0, life: 2.5, s0: 1.2 * j.sc, s1: 5 * j.sc, c0: [0.8, 0.8, 0.82, 0.07], c1: [0.85, 0.85, 0.88, 0], tile: 0 }); } } }
const _ja = new V3(), _jb = new V3();
// the launcher of a ballistic missile, on open ground well behind the post; the missile it fires is a stand-in, the real one comes down from the sky after the cut
let TELRIG = null;
function setTEL(st) {
  const spot = groundSpot(500, 2400, 9) || groundSpot(120, 500, 7); if (!spot) return false;
  if (!TELRIG) TELRIG = shared(buildRig()); const R = TELRIG; R.position.copy(spot); R.rotation.y = yawTo(spot, st.T); R.userData.pivot.rotation.x = 1.38; R.userData.missile.visible = true; setAdd(R); R.updateMatrixWorld(true);
  const m = R.userData.missile, p = m.getWorldPosition(new V3()), dir = new V3(0, 0, -1).transformDirection(m.matrixWorld);
  SET.tel = { R, m, p0: p.clone(), p: p.clone(), dir, v: 0, t: 0, lit: false, dm: null, f: 0 }; return true;
}
function telStep(dt) { const T = SET.tel; if (!T) return; T.t += dt;
  if (T.t > 0.9 && !T.lit) { T.lit = true; T.m.visible = false; const dm = shared(T.m.clone()); dm.position.copy(T.p0); dm.quaternion.copy(T.m.getWorldQuaternion(new THREE.Quaternion())); setAdd(dm); T.dm = dm; flashLight(T.p0, 2500);
    for (let i = 0; i < 70; i++) { rdir(_v); SMK.spawn({ x: T.p0.x - T.dir.x * 6, y: T.p0.y - T.dir.y * 6 + 1, z: T.p0.z - T.dir.z * 6, vx: _v.x * 22, vy: Math.abs(_v.y) * 6, vz: _v.z * 22, life: rr(6, 12), s0: 3, s1: rr(14, 26), c0: [0.72, 0.7, 0.68, 0.85], c1: [0.6, 0.6, 0.62, 0], tile: ri(0, 1), drag: 0.9, wind: 0.6 }); } }
  if (!T.lit) { if (rnd() < 0.3) SMK.spawn({ x: T.p0.x, y: T.p0.y, z: T.p0.z, vx: rr(-1, 1), vy: rr(0.5, 2), vz: rr(-1, 1), life: 2, s0: 0.5, s1: 2.5, c0: [0.9, 0.9, 0.92, 0.25], c1: [0.9, 0.9, 0.92, 0], tile: 0 }); return; }
  const tt = T.t - 0.9; T.v = 20 + 28 * tt; T.p.copy(T.p0).addScaledVector(T.dir, 20 * tt + 14 * tt * tt); if (T.dm) T.dm.position.copy(T.p);
  if ((T.f += dt) > 0.016) { T.f = 0; const tail = _jb.copy(T.p).addScaledVector(T.dir, -6.4); ADD.spawn({ x: tail.x, y: tail.y, z: tail.z, vx: -T.dir.x * 40, vy: -T.dir.y * 40, vz: -T.dir.z * 40, life: 0.12, s0: 3.5, s1: 1.2, c0: [9, 5, 2.4, 1], c1: [2, 0.6, 0.2, 0], tile: 3 });
    SMK.spawn({ x: tail.x, y: tail.y, z: tail.z, vx: rr(-2, 2) - T.dir.x * 10, vy: rr(-2, 2) - T.dir.y * 10, vz: rr(-2, 2) - T.dir.z * 10, life: rr(6, 10), s0: 2.5, s1: rr(9, 15), c0: [0.86, 0.85, 0.84, 0.75], c1: [0.8, 0.8, 0.82, 0], tile: ri(0, 1), drag: 0.6, wind: 0.5 }); } }

/* ---------- what happens at the muzzle, filmed in slow motion (all in game seconds) ---------- */
function fxRifle(mz, dir, big) {
  const s = big ? 1.35 : 1, side = _cv4.set(-dir.z, 0, dir.x).normalize(), k = 1;
  ADD.spawn({ x: mz.x + dir.x * 0.03, y: mz.y + dir.y * 0.03, z: mz.z + dir.z * 0.03, life: 0.0011, s0: 0.04 * s, s1: 0.16 * s, c0: [5, 3.4, 1.8, 1], c1: [2, 0.8, 0.2, 0], tile: 3 });
  for (let i = 0; i < 14; i++) { rdir(_v); const v = rr(250, 700); ADD.spawn({ x: mz.x, y: mz.y, z: mz.z, vx: dir.x * v + _v.x * 70, vy: dir.y * v + _v.y * 70, vz: dir.z * v + _v.z * 70, life: rr(0.0012, 0.0026), s0: 0.03 * s, s1: rr(0.1, 0.2) * s, c0: [4.5, 2.6, 1.1, 0.9], c1: [1.5, 0.45, 0.1, 0], tile: 3, drag: 900 }); }
  for (const sg of [-1, 1]) for (let i = 0; i < 7; i++) { const v = rr(180, 420); ADD.spawn({ x: mz.x - dir.x * 0.04, y: mz.y, z: mz.z - dir.z * 0.04, vx: side.x * sg * v + dir.x * 60, vy: rr(-20, 30), vz: side.z * sg * v + dir.z * 60, life: rr(0.0015, 0.003), s0: 0.025 * s, s1: 0.12 * s, c0: [7, 4, 1.6, 0.8], c1: [1.5, 0.5, 0.1, 0], tile: 3, drag: 800 }); }
  for (let i = 0; i < 22; i++) { rdir(_v); const fwd = rr(0, 1) < 0.6, v = rr(60, 320); SMK.spawn({ x: mz.x, y: mz.y, z: mz.z, vx: (fwd ? dir.x * v : side.x * (i % 2 ? 1 : -1) * v) + _v.x * 30, vy: (fwd ? dir.y * v : 0) + _v.y * 30, vz: (fwd ? dir.z * v : side.z * (i % 2 ? 1 : -1) * v) + _v.z * 30,
    life: rr(0.8, 1.8), s0: 0.04 * s, s1: rr(0.35, 0.7) * s, c0: [0.82, 0.8, 0.76, 0.42], c1: [0.85, 0.84, 0.82, 0], tile: ri(0, 1), drag: 260 }); }
  for (let i = 0; i < 10; i++) SMK.spawn({ x: mz.x - dir.x * 0.5 + rr(-0.3, 0.3), y: mz.y - 0.12, z: mz.z - dir.z * 0.5 + rr(-0.3, 0.3), vx: rr(-3, 3) + dir.x * 4, vy: rr(1, 5), vz: rr(-3, 3) + dir.z * 4, life: rr(1.2, 2.4), s0: 0.08, s1: rr(0.4, 0.8), c0: [0.66, 0.58, 0.46, 0.35], c1: [0.7, 0.64, 0.54, 0], tile: 1, drag: 3 }); // dust off the sandbags
}
function fxRPG(mz, dir) { // the charge throws the rocket out and blows a cone of fire and smoke out of the back
  const back = _cv4.copy(dir).negate(), tail = _jb.copy(mz).addScaledVector(dir, 1.95);
  ADD.spawn({ x: mz.x, y: mz.y, z: mz.z, life: 0.004, s0: 0.15, s1: 0.45, c0: [3.2, 2.1, 1, 1], c1: [1.2, 0.45, 0.12, 0], tile: 3 });
  for (let i = 0; i < 20; i++) { rdir(_v); const v = rr(60, 200); ADD.spawn({ x: tail.x, y: tail.y, z: tail.z, vx: back.x * v + _v.x * 30, vy: back.y * v + _v.y * 30, vz: back.z * v + _v.z * 30, life: rr(0.012, 0.03), s0: 0.2, s1: rr(0.8, 1.6), c0: [4, 2.2, 0.9, 0.9], c1: [1.4, 0.45, 0.1, 0], tile: 3, drag: 90 }); }
  for (let i = 0; i < 40; i++) { rdir(_v); const v = rr(20, 90); SMK.spawn({ x: tail.x, y: tail.y, z: tail.z, vx: back.x * v + _v.x * 15, vy: back.y * v + Math.abs(_v.y) * 8, vz: back.z * v + _v.z * 15, life: rr(2, 4.5), s0: 0.4, s1: rr(2.2, 4.5), c0: [0.78, 0.76, 0.72, 0.7], c1: [0.8, 0.79, 0.77, 0], tile: ri(0, 1), drag: 6, wind: 0.5 }); }
  for (let i = 0; i < 8; i++) SMK.spawn({ x: mz.x + rr(-0.2, 0.2), y: mz.y, z: mz.z + rr(-0.2, 0.2), vx: dir.x * rr(5, 20), vy: rr(0, 2), vz: dir.z * rr(5, 20), life: rr(1, 2), s0: 0.15, s1: 0.8, c0: [0.85, 0.85, 0.85, 0.4], c1: [0.85, 0.85, 0.85, 0], tile: 0, drag: 4 });
}
function fxGun(mz, dir, k, ground) { // mortar and howitzer: flash, a ring of smoke round the muzzle, dust thrown up from the ground by the blast
  flashLight(mz, 160 * k); ADD.spawn({ x: mz.x + dir.x * 0.5 * k, y: mz.y + dir.y * 0.5 * k, z: mz.z + dir.z * 0.5 * k, life: 0.04, s0: 0.8 * k, s1: 2.4 * k, c0: [4.5, 2.7, 1.1, 1], c1: [1.5, 0.5, 0.12, 0], tile: 3 });
  for (let i = 0; i < 16; i++) { rdir(_v); const v = rr(40, 160) * k; ADD.spawn({ x: mz.x, y: mz.y, z: mz.z, vx: dir.x * v + _v.x * 30 * k, vy: dir.y * v + _v.y * 30 * k, vz: dir.z * v + _v.z * 30 * k, life: rr(0.03, 0.07), s0: 0.25 * k, s1: rr(0.9, 1.8) * k, c0: [4, 2, 0.7, 0.8], c1: [1.2, 0.35, 0.08, 0], tile: 3, drag: 30 }); }
  for (let i = 0; i < 26; i++) { rdir(_v); const v = rr(4, 26) * k; SMK.spawn({ x: mz.x, y: mz.y, z: mz.z, vx: dir.x * v * 0.9 + _v.x * v * 0.6, vy: dir.y * v * 0.9 + _v.y * v * 0.4, vz: dir.z * v * 0.9 + _v.z * v * 0.6, life: rr(3, 6), s0: 0.4 * k, s1: rr(2, 4) * k, c0: [0.74, 0.72, 0.69, 0.6], c1: [0.8, 0.79, 0.77, 0], tile: ri(0, 1), drag: 3, wind: 0.6 }); }
  if (ground) for (let i = 0; i < 20; i++) { const a = rr(0, 6.283), v = rr(6, 18) * k; SMK.spawn({ x: ground.x + Math.cos(a) * 1.5, y: ground.y + 0.4, z: ground.z + Math.sin(a) * 1.5, vx: Math.cos(a) * v, vy: rr(1, 4), vz: Math.sin(a) * v, life: rr(2.5, 5), s0: 0.6, s1: rr(2.5, 5) * k, c0: [0.62, 0.55, 0.44, 0.6], c1: [0.66, 0.6, 0.5, 0], tile: 1, drag: 2.5, wind: 0.5 }); }
}
function fxRocket(p, dir, k = 1) { // exhaust of a rocket motor: called every frame while it burns
  ADD.spawn({ x: p.x, y: p.y, z: p.z, vx: -dir.x * 30, vy: -dir.y * 30, vz: -dir.z * 30, life: 0.05, s0: 0.9 * k, s1: 0.3 * k, c0: [9, 5, 2.2, 1], c1: [2, 0.6, 0.15, 0], tile: 3 });
  SMK.spawn({ x: p.x, y: p.y, z: p.z, vx: rr(-0.6, 0.6), vy: rr(-0.6, 0.6), vz: rr(-0.6, 0.6), life: rr(2.5, 5), s0: 0.4 * k, s1: rr(2.5, 4.5) * k, c0: [0.86, 0.85, 0.84, 0.62], c1: [0.8, 0.8, 0.82, 0], tile: ri(0, 1), drag: 0.8, wind: 0.5 });
}

function cineBullet(o, d, v, T, mz) { return (CINE.bullet = { o: o.clone(), d: d.clone(), v, T, t: 0, p: mz.clone(), off: mz.clone().sub(o), alive: true, isBullet: true }); }
function cineTick(gdt) { // advances what only the film needs, in game time
  CINE.gdt = gdt;
  const b = CINE.bullet; if (b && b.alive) { b.t = Math.min(b.T, b.t + gdt); const t = b.t, k = Math.max(0, 1 - b.v * t / 30); b.p.set(b.o.x + b.d.x * b.v * t + b.off.x * k, b.o.y + b.d.y * b.v * t - 4.905 * t * t + b.off.y * k, b.o.z + b.d.z * b.v * t + b.off.z * k);
    if ((b.pf = (b.pf || 0) + gdt) > 0.0025) { b.pf = 0; SMK.spawn({ x: b.p.x, y: b.p.y, z: b.p.z, vx: 0, vy: 0, vz: 0, life: 0.12, s0: 0.012, s1: 0.09, c0: [0.92, 0.92, 0.94, 0.14], c1: [0.9, 0.9, 0.92, 0], tile: 0 }); }
    if (b.tracer && (b.tf = (b.tf || 0) + gdt) > 0.0015) { b.tf = 0; ADD.spawn({ x: b.p.x - b.d.x * 0.05, y: b.p.y - b.d.y * 0.05, z: b.p.z - b.d.z * 0.05, life: 0.003, s0: 0.07, s1: 0.04, c0: [7, 1.8, 0.45, 1], c1: [2.2, 0.35, 0.06, 0], tile: 3 }); } /* the tracer's burning base */
    if (b.t >= b.T) b.alive = false; }
  const d = CINE.dummy; if (d && d.alive) { d.t += gdt; if (d.t >= d.dur) d.alive = false; }
  const s = CINE.sub; if (s && s.alive && CINE.burn) { if ((CINE.bf = (CINE.bf || 0) + gdt) > 0.012) { CINE.bf = 0; fxRocket(_cv4.copy(s.p).addScaledVector(CINE.vd, -CINE.burn.off), CINE.vd, CINE.burn.k); } if ((s.t || 0) > CINE.burn.dur) CINE.burn = null; }
  if (SET.jet) jetPose(gdt); if (SET.tel) telStep(gdt);
  if (SET.how && SET.how.rc != null) { SET.how.rc += gdt; const t = SET.how.rc, r = t < 0.06 ? t / 0.06 : Math.max(0, 1 - (t - 0.06) / 1.4); SET.how.slide.position.z = 1.3 * r * r * (3 - 2 * r); }
}
function cineStart(sub, o = {}) {
  if (CINE.on) return; const C = CINE, wp = o.wp || sub.wp, s = sight();
  Object.assign(C, { sz: o.sz || 3, iFov: 0, shk: 0, fly: null, flyN: 0, tFl: 0, wFov: 0, wUp: 0, on: true, sub, wp, st: o.pro ? 'pro' : o.st || (o.launch ? 'launch' : 'flight'), t: 0, ti: 0, bl: 1, first: true, R: o.R ?? wp.R ?? 4, D: o.D ?? 7, steer: !!o.steer, tsW: o.tsW ?? o.tsL0 ?? o.tsL ?? 1, tsL: o.tsL ?? 1, tsL0: o.tsL0 ?? o.tsL ?? 1, tsF: o.tsF ?? 1, lt: o.lt ?? 1,
    hold: o.hold ?? 3, witness: !!o.witness, up: false, isBullet: !!sub.isBullet, fovF: o.fov ?? 48, fovL: o.fovL ?? 40, prop: o.prop ? CPROP[o.prop] : null, dummy: o.dummy ? sub : null, n: 0, pro: o.pro || null, burn: o.burn || null, wide: !!o.wide, side: 1, tgt: o.T || sub.T || null, near: 0.3 });
  const L = (o.from || s.pos).clone(), Ld = (o.dir || s.dir).clone().normalize(), right = new V3(-Ld.z, 0, Ld.x); if (right.lengthSq() < 1e-4) right.set(1, 0, 0); right.normalize();
  C.vd.copy(Ld); C.pp.copy(sub.p); (C.L ||= new V3()).copy(L); C.high = !!o.high; C.Ld = Ld;
  // the close shot at the launch: in front of the muzzle, a little to one side, looking back at the weapon. Clear of walls and of the ground; else the other side, else higher.
  if (o.high && o.lc) { C.Lc.copy(o.lc); C.Lmh = (o.base || L).clone(); C.side = 1; }
  else if (o.high) { // a gun or a launcher on the ground: the camera stands off to one side of it, at a man's height, and tilts up after the round
    const far = o.far || 4.2, fh = Ld.clone().setY(0); if (fh.lengthSq() < 1e-4) fh.set(-Math.sin(S.yaw), 0, -Math.cos(S.yaw)); fh.normalize(); const rh = new V3(-fh.z, 0, fh.x), base = o.base || L; let ok = false;
    for (const [f, sd] of [[0.35, 1], [0.35, -1], [-0.5, 0.8], [-0.5, -0.8], [1, 0.5]]) { C.Lc.copy(base).addScaledVector(fh, far * f).addScaledVector(rh, far * sd); C.Lc.y = Math.max(Math.max(W.H(C.Lc.x, C.Lc.z), W.hasWater ? 0.5 : -1e9) + 1.7, o.minY ?? -1e9);
      if (!hitTest(C.Lc) && cineLOS(C.Lc, L)) { ok = true; C.side = Math.sign(sd); break; } }
    if (!ok) { C.Lc.copy(L).addScaledVector(fh, -far).addScaledVector(rh, far * 0.5); C.Lc.y += far * 0.4; } C.Lmh = base.clone().lerp(L, 0.5); }
  else { const a = C.isBullet ? 0.62 : 2.4, b = C.isBullet ? 0.17 : 0.6, c = C.isBullet ? 0.05 : 0.22; let ok = false;
    for (const [sg, up] of [[1, 0], [-1, 0], [1, 1.6], [-1, 1.6]]) { C.Lc.copy(L).addScaledVector(Ld, a).addScaledVector(right, b * sg); C.Lc.y += c + up; if (!hitTest(C.Lc) && C.Lc.y > W.H(C.Lc.x, C.Lc.z) + 0.4) { ok = true; C.side = sg; break; } }
    if (!ok) { C.Lc.copy(L).addScaledVector(Ld, -1.6).addScaledVector(right, 0.8); C.Lc.y += 1.3; } }
  // and the wider shot it starts from: the shooter at his post, seen three-quarters from the front
  if (C.wide) { const e = o.eye || L, fh = Ld.clone().setY(0).normalize(), rh = new V3(-fh.z, 0, fh.x); C.Lm.copy(e).lerp(L, 0.42); C.Lm.y -= 0.18; let ok = false;
    const ws = o.wsg || C.side; for (const [f, sd, up] of [[-2.1, 1.5, 0.62], [-0.4, 2.5, 0.45], [-2.4, -0.5, 0.7], [1.7, 2.3, 0.9]]) { for (const sg of [ws, -ws]) { C.Lw.copy(e).addScaledVector(fh, f).addScaledVector(rh, sd * sg); C.Lw.y += up; if (!hitTest(C.Lw) && C.Lw.y > W.H(C.Lw.x, C.Lw.z) + 0.4 && cineLOS(C.Lw, e)) { ok = true; break; } } if (ok) break; }
    if (!ok) C.wide = false; }
  if (o.st === 'witness') cineWitness(sub.T || sub.p, null);
  C.cam.copy(C.st === 'launch' ? (C.wide ? C.Lw : C.Lc) : C.st === 'witness' ? C.Wc : sub.p); C.look.copy(sub.p); C.fov = C.st === 'launch' ? C.fovL : C.fovF;
  // the weapon stays where it stands, in the world, while the camera leaves it
  if (S.vm && o.launch && o.vm !== false) { const g = S.vm.g; g.updateMatrixWorld(true); C.vm = { g, p: g.position.clone(), q: g.quaternion.clone() }; scene.attach(g); g.visible = true; } else C.vm = null;
  if (C.prop) C.prop.visible = true;
  if (C.st === 'launch') S.ts = C.wide ? C.tsW : C.tsL0; /* at once: one ordinary frame would carry a bullet thirty metres past the camera */
  document.body.classList.add('cine'); cineEl.hidden = false; requestAnimationFrame(() => cineEl.classList.add('in')); $('#cinel').textContent = wp.name + (C.steer ? ' · trascina per guidarlo' : ''); cinePip.style.display = 'none'; cineDat.textContent = '';
}
function cineEnd() {
  const C = CINE; if (!C.on) return; C.on = false; C.st = ''; S.ts = 1; lastFov = -1;
  if (C.vm) { const g = C.vm.g; camera.add(g); g.position.copy(C.vm.p); g.quaternion.copy(C.vm.q); g.scale.setScalar(1); g.visible = false; C.vm = null; }
  if (SET.vmSh) { SET.vmSh.traverse((o) => { if (o.isMesh) o.castShadow = false; }); SET.vmSh = null; }
  if (C.sub && C.sub.hold) C.sub.hold = false; /* skipped during the run-up: the round goes on its way */
  if (C.prop) C.prop.visible = false; C.prop = null; CPROP.bullet.visible = false; C.bullet = null; C.pv0 = null; C.vNow = 0; C.dummy = null; C.sub = null; C.burn = null; setClear();
  camera.near = 0.3; camera.updateProjectionMatrix(); POST.rad.set(0, 0, 0); POST.cine = 0;
  document.body.classList.remove('cine'); cineEl.classList.remove('in'); cineEl.hidden = true; S.shake = 0;
}
function cineLOS(a, b) { for (let i = 1; i < 14; i++) { _cv4.lerpVectors(a, b, i / 14); if (WORLD.hitWorld(_cv4.x, _cv4.y, _cv4.z) || _cv4.y < W.H(_cv4.x, _cv4.z) - 0.5) return false; } return true; }
function cineWitness(T, A) { // a camera off to one side of the target, with nothing in between. A long lens from low down, as a cameraman on the ground would film it, framed so the whole explosion fits
  const C = CINE, R = C.R, asp = Math.min(1, camera.aspect); let ax = T.x - (A ? A.x : SIGHT.pos.x), az = T.z - (A ? A.z : SIGHT.pos.z); const l = Math.hypot(ax, az) || 1; ax /= l; az /= l;
  const gAt = (x, z) => Math.max(W.H(x, z), W.hasWater ? 0 : -1e9);
  if (!C.up) {
    const fw = Math.max(R * 1.7, 15), fh = fw / Math.max(0.35, asp) * 0.8, d0 = clamp(fh * 2.6, 90, 6000), aim = _cv3.copy(T).add(new V3(0, Math.min(fh * 0.12, R * 0.5 + 3), 0));
    for (const [d, hk, a0] of [[d0, 0.05, 0.75], [d0 * 0.75, 0.08, 1.05], [d0, 0.12, 0.45], [d0 * 1.3, 0.2, 0.9], [d0, 0.35, 0.6], [d0 * 1.5, 0.6, 1.1]]) for (const sg of [C.side, -C.side]) {
      const a = a0 * sg, ux = -ax * Math.cos(a) + az * Math.sin(a), uz = -az * Math.cos(a) - ax * Math.sin(a); C.Wc.set(T.x + ux * d, 0, T.z + uz * d); C.Wc.y = Math.max(gAt(C.Wc.x, C.Wc.z) + 2.2, T.y) + d * hk;
      if (!hitTest(C.Wc) && cineLOS(C.Wc, aim) && cineLOS(C.Wc, new V3(T.x, T.y + 2, T.z))) { C.side = sg; const dd = C.Wc.distanceTo(T); C.wFov = clamp(2 * Math.atan(fh * 0.5 / dd) * 57.3, 6, 52); C.wUp = fh * 0.14; return; } } }
  const dist = clamp(R * 3 + 45, 55, 4200), h0 = clamp(R * 0.8 + 16, 16, 1500), aim = _cv3.copy(T).add(new V3(0, R * 0.3 + 2, 0)); C.wFov = 40; C.wUp = R * 0.2;
  for (let k = 0; k < 4; k++) for (const sg of [C.side, -C.side]) { const h = h0 * (1 + k * 0.9); C.Wc.set(T.x - ax * dist * 0.4 - az * dist * sg, 0, T.z - az * dist * 0.4 + ax * dist * sg); C.Wc.y = Math.max(T.y, gAt(C.Wc.x, C.Wc.z)) + h;
    if (!hitTest(C.Wc) && cineLOS(C.Wc, aim)) { C.side = sg; return; } }
}
function cineCamera(dt) {
  const C = CINE, sub = C.sub; C.t += dt; C.n++;
  if (S.mode !== 'play' || !sub || C.t > 90 || (C.st === 'flight' && sub.dur == null && !C.isBullet && C.t > 11)) { cineEnd(); return; } /* a rocket that missed everything is not followed out of sight */
  const p = sub.p, cp = _cv1, cl = _cv2; let fov = C.fovF, foc = 10, ap = 1, near = 0.3, rad = 0;
  if (sub.alive && C.st !== 'pro') { _cv3.copy(p).sub(C.pp); if (_cv3.lengthSq() > 1e-9) C.vd.lerp(_cv3.normalize(), C.first ? 1 : Math.min(1, dt * 9)).normalize(); C.pp.copy(p); }
  const vd = C.vd, side = _cv3.set(-vd.z, 0, vd.x); if (side.lengthSq() < 1e-4) side.set(1, 0, 0); side.normalize().multiplyScalar(C.side);
  const rem = sub.dur != null ? sub.dur - sub.t : sub.T != null && sub.isBullet ? sub.T - sub.t : 99; // seconds of flight left, where the round knows it
  if (C.prop && sub.alive && C.st !== 'pro') { C.prop.visible = true; C.prop.position.copy(p); C.prop.lookAt(_cv4.copy(p).sub(vd)); if (C.isBullet) C.prop.rotateZ(C.t * 30); } else if (C.prop) C.prop.visible = false;
  if (C.st === 'pro') { // the run-up somewhere else: the jet coming in to release, the missile lifting off its launcher
    const r = C.pro.step(dt, cp, cl); fov = r.fov || 40; foc = cp.distanceTo(cl); ap = 0.4; S.ts = r.ts ?? 1;
    if (r.done) { C.pro = null; C.st = 'flight'; if (C.dummy) { C.st = 'witness'; cineWitness(sub.T, sub.A); C.first = true; } else if (r.cut) { C.first = true; C.bl = 1; C.pp.copy(sub.p); cineSky(sub); } else { C.bl = 0; C.from.copy(cp).sub(sub.p); C.fromL.copy(cl).sub(sub.p); } }
  }
  if (C.st === 'launch') {
    const u = C.t / C.lt; S.ts = u < 0.7 ? C.tsW : C.tsL0 + (C.tsL - C.tsL0) * Math.pow(clamp((u - 0.7) / 0.3, 0, 1), 2); /* nearly stopped while the camera moves in on the muzzle, then let go */
    if (C.wide) { const e = sstep(0.18, 0.62, u); cp.lerpVectors(C.Lw, C.Lc, e); cl.lerpVectors(C.Lm, _cv4.copy(C.L).lerp(p, 0.3), e); C.fovW = 56 + (C.fovL - 56) * e; }
    else { cp.copy(C.Lc); if (C.high) { const k = sstep(0.3, 0.95, u); cl.copy(C.Lmh).lerp(p, k); } else cl.copy(C.L).lerp(p, 0.3); }
    if (!C.high) { const k = clamp(p.distanceTo(C.L) / (C.isBullet ? 0.45 : 2.5), 0, 1); cl.lerp(p, k * k * (3 - 2 * k)); } /* the camera turns to follow the round out of the muzzle */
    fov = C.wide ? C.fovW : C.high ? 54 : C.fovL; foc = cp.distanceTo(C.high ? C.Lmh : cl); ap = C.isBullet ? 4 : C.high ? 1.2 : 3; near = C.high ? 0.3 : 0.05;
    const passed = !C.high && _cv4.copy(p).sub(C.Lc).dot(C.Ld) > -0.25 && u > 0.6; /* the round has reached the camera: from here the camera goes with it */
    if ((u > 1 || passed) && sub.alive && C.wp.path === 'torpedo') { C.st = 'witness'; cineWitness(sub.T, sub.A); C.first = true; } /* under water there is nothing to follow */
    else if (u > 1 || !sub.alive || passed) { C.st = sub.alive ? 'flight' : 'impact'; C.bl = 0; C.from.copy(C.cam).sub(p); C.fromL.copy(C.look).sub(p); if (!sub.alive) cineImpact(); }
  }
  if (C.st === 'flight') {
    S.ts += ((rem < (C.isBullet ? 0.05 : 2.4) ? (C.isBullet ? 0.07 : 1) : C.tsF) - S.ts) * Math.min(1, dt * 5);
    const D = C.D * (C.isBullet ? 1 + 9 * (1 - clamp(rem / 0.05, 0, 1)) : 1); // near the end the bullet runs ahead of the camera, which stays back to watch it strike
    const asp = Math.min(1, camera.aspect); /* on a phone held upright there is little room to the sides: the camera rides higher instead */
    cp.copy(p).addScaledVector(vd, -D).addScaledVector(side, D * (C.isBullet ? 0.3 : 0.18) * asp); cp.y += D * ((C.isBullet ? 0.12 : 0.2) + (1 - asp) * 0.08); cl.copy(p).addScaledVector(vd, D * (C.isBullet ? 1.2 : 1.5)); if (!C.isBullet) cl.y += D * 0.04;
    if (C.bl < 1) { C.bl = Math.min(1, C.bl + dt / (C.isBullet ? 0.9 : 1.1)); const e = C.bl * C.bl * (3 - 2 * C.bl); cp.sub(p).lerpVectors(C.from, cp, e).add(p); cl.sub(p).lerpVectors(C.fromL, cl, e).add(p); fov = C.fovL + (C.fovF - C.fovL) * e; if (C.isBullet) S.ts = Math.min(S.ts, C.tsL + (C.tsF - C.tsL) * e); }
    C.tFl += dt;
    if (C.fly) { // a camera waiting ahead of the round, beside its path: the round comes at it and goes past
      cp.copy(C.fly.cam); cl.copy(p); fov = clamp(2 * Math.atan(C.fly.sz / (asp * Math.max(1, cp.distanceTo(p)))) * 57.3, 2, 55); C.fly.t += dt; S.ts += (Math.min(C.tsF, 0.7) - S.ts) * Math.min(1, dt * 4);
      if (_cv4.copy(p).sub(C.fly.F).dot(vd) > C.fly.off * 1.4 || C.fly.t > 4.5) { C.fly = null; C.bl = 0; C.from.copy(cp).sub(p); C.fromL.copy(cl).sub(p); C.fovL = fov; } }
    else if (!C.isBullet && C.sz >= 2 && C.bl >= 1 && C.flyN < 1 && C.tFl > 1.6 && (C.vNow || 0) > 25 && rem / Math.max(0.2, S.ts) > 5) {
      const off = clamp(C.D * 1.2, 6, 60), F = p.clone().addScaledVector(vd, C.vNow * Math.min(C.tsF, 0.7) * 1.6), cam = F.clone().addScaledVector(side, off); cam.y += off * 0.3;
      cam.y = Math.max(cam.y, Math.max(W.H(cam.x, cam.z), W.hasWater ? 0 : -1e9) + 2); if (!hitTest(cam) && cineLOS(cam, p)) { C.fly = { F, cam, off, sz: C.sz || 3, t: 0 }; C.flyN++; } }
    foc = cp.distanceTo(p); ap = C.isBullet ? 2.2 : 1.1; near = C.isBullet ? 0.05 : 0.3; rad = C.bl >= 1 && !C.fly ? (C.isBullet ? 0.022 : clamp(((typeof sub.v === 'number' ? sub.v : sub.v && sub.v.isVector3 ? sub.v.length() : 250) * S.ts) / 9000, 0, 0.016)) : 0;
    if (!sub.alive) { C.st = 'impact'; cineImpact(); }
    else if (C.witness && sub.dur > 3.5 && rem < 1.9 * Math.max(1, S.ts)) { C.st = 'witness'; C.fly = null; cineWitness(sub.T || p, sub.A); C.first = true; }
  }
  if (C.st === 'witness') {
    const T = sub.T || C.I;
    if (C.up) { const dT = sub.alive ? p.distanceTo(T) : 0; S.ts += ((dT < 1600 ? 0.28 : 1) - S.ts) * Math.min(1, dt * 4); cp.copy(C.Wc); cl.copy(T); cl.y += cp.distanceTo(T) * 0.3; fov = 36; foc = cp.distanceTo(T); ap = 0.3; }
    else { S.ts += ((rem > 2.4 ? C.tsF : rem < 0.7 ? 0.55 : 1) - S.ts) * Math.min(1, dt * 5); cp.copy(C.Wc); cl.copy(T); cl.y += C.wUp || C.R * 0.2; fov = C.wFov || 40; foc = cp.distanceTo(T); ap = 1; }
    if (!sub.alive) { C.st = 'impact'; C.I.copy(sub.T || p); C.Pb.copy(C.Wc); C.ti = 0; C.iFov = fov; C.shk = clamp(C.R / Math.max(30, cp.distanceTo(C.I)) * 0.05, 0.003, 0.03); }
  }
  if (C.st === 'impact') {
    C.ti += dt; const slow = C.isBullet ? C.ti < 0.8 : C.ti > 0.32 && C.ti < 1.0; S.ts += ((slow ? (C.isBullet ? 0.22 : 0.4) : 1) - S.ts) * Math.min(1, dt * (C.isBullet ? 3 : 6)); /* the flash goes by at full speed, then the fireball opens in slow motion */
    cp.copy(C.cam).lerp(C.Pb, 1 - Math.exp(-dt * 3.2)); cl.copy(C.look).lerp(_cv4.copy(C.I).setY(C.I.y + (C.iFov ? C.wUp || C.R * 0.25 : C.R * 0.25)), 1 - Math.exp(-dt * 6)); fov = C.iFov ? Math.min(60, C.iFov * (1 + 0.9 * sstep(0, 1.3, C.ti))) : 44; foc = cp.distanceTo(C.I); ap = 0.6;
    if (C.shk) { const k = C.shk * Math.exp(-C.ti * 2.2) * foc; cl.x += Math.sin(C.ti * 41) * k; cl.y += Math.sin(C.ti * 53 + 1) * k; cl.z += Math.cos(C.ti * 47) * k; } /* the ground shakes under the camera */
    if (C.ti > C.hold) { cineEnd(); return; }
  }
  { const gy = Math.max(W.H(cp.x, cp.z), W.hasWater ? 0 : -1e9) + (C.isBullet ? 0.25 : 1); if (cp.y < gy) cp.y = gy; }
  C.cam.copy(cp); C.look.copy(cl); C.pUsed.copy(p); C.follow = C.st === 'flight' && !C.fly;
  const sh = C.st === 'launch' ? 0.003 : C.st === 'flight' ? (C.isBullet ? 0.0008 : 0.0025 * Math.min(4, C.D)) : C.st === 'pro' ? 0.05 : 0.02; // a camera held in the hand, or shaken by the air
  camera.position.set(cp.x + Math.sin(C.t * 7.3) * sh, cp.y + Math.sin(C.t * 9.1 + 1) * sh, cp.z + Math.cos(C.t * 6.7) * sh); camera.up.set(0, 1, 0); camera.lookAt(cl);
  C.fov = C.first ? fov : C.fov + (fov - C.fov) * Math.min(1, dt * 5); camera.fov = C.fov; camera.near = near; camera.updateProjectionMatrix(); lastFov = -1; camera.updateMatrixWorld();
  C.foc = foc; C.ap = ap; C.first = false; POST.cine = Math.min(1, (POST.cine || 0) + dt * 2);
  // speed: a light radial blur towards the point the round is heading for
  if (rad > 0) { _cv4.copy(p).addScaledVector(vd, 1000).project(camera); POST.rad.set(_cv4.x * 0.5 + 0.5, _cv4.y * 0.5 + 0.5, _cv4.z < 1 ? rad : 0); } else POST.rad.set(0, 0, 0);
  // the figures a film like this puts on the screen: distance to the target, speed, time of flight
  if (C.n % 4 === 0) { const tg = C.tgt; if (C.st === 'flight' && sub.alive && tg) { const dd = p.distanceTo(tg), v = C.isBullet ? sub.v : C.vNow || 0, tf = sub.t || 0;
      cineDat.textContent = `${Math.round(dd).toLocaleString('it-IT')} m · ${Math.round(v).toLocaleString('it-IT')} m/s · ${tf.toFixed(tf < 10 ? 2 : 1).replace('.', ',')} s`; } else if (C.st !== 'flight') cineDat.textContent = ''; (C.pv ||= new V3()).copy(p); }
  if (C.steer && sub.alive) { // where the sight is pointing, seen from the film camera
    if (C.n % 3 === 0) C.aimD = rangeFind(5000) || 2500; _cv3.copy(SIGHT.pos).addScaledVector(SIGHT.dir, C.aimD || 2500).project(camera);
    if (_cv3.z < 1 && Math.abs(_cv3.x) < 1 && Math.abs(_cv3.y) < 1) { cinePip.style.display = 'block'; cinePip.style.left = ((_cv3.x * 0.5 + 0.5) * innerWidth).toFixed(1) + 'px'; cinePip.style.top = ((-_cv3.y * 0.5 + 0.5) * innerHeight).toFixed(1) + 'px'; } else cinePip.style.display = 'none';
  } else if (cinePip.style.display !== 'none') cinePip.style.display = 'none';
}
function cineLate() { // the rounds have moved since the camera was placed: the camera that rides with one moves with it, and the model sits where the round now is
  const C = CINE, s = C.sub; if (!C.on || !s) return;
  if (s.alive && C.gdt > 1e-6) { if (C.pv0) { const v = C.pv0.distanceTo(s.p) / C.gdt; C.vNow = C.vNow ? C.vNow * 0.7 + v * 0.3 : v; } (C.pv0 ||= new V3()).copy(s.p); }
  if (C.follow && s.alive) { camera.position.add(_cv4.copy(s.p).sub(C.pUsed)); camera.updateMatrixWorld(); } if (C.prop && C.prop.visible && s.alive) C.prop.position.copy(s.p); }
function cineSky(sub) { // a round coming down from the edge of space: watch from the ground near the target, the sky above it in frame, slowing down for the last kilometre
  const C = CINE, p = sub.p, T = sub.T || p, g = Math.max(W.H(T.x, T.z), 0); if (p.y - g < 6500) return;
  C.st = 'witness'; C.up = true; const R0 = C.R; C.R = Math.max(R0, 150); cineWitness(T, sub.A); C.R = R0; }
function cineImpact() { // the round has gone off: the camera stops following, draws back and up, and holds on the place
  const C = CINE; C.I.copy(C.sub.p); C.ti = 0; const pb = C.isBullet ? 11 : clamp(C.R * 2.6 + 9, 9, 3800);
  C.Pb.copy(C.I).addScaledVector(C.vd, -pb).addScaledVector(_cv3.set(-C.vd.z, 0, C.vd.x).normalize(), pb * 0.3 * C.side); C.Pb.y = Math.max(C.Pb.y, C.I.y) + pb * (C.isBullet ? 0.2 : 0.45);
  if (hitTest(C.Pb)) C.Pb.y += pb * 0.8; C.shk = C.isBullet ? 0 : 0.012;
}
const _cv1 = new V3(), _cv2 = new V3(), _cv3 = new V3(), _cv4 = new V3();
// a run-up shot: the camera beside the jet's path, the jet passing as it lets go
function proJet(st, o = {}) {
  const J = SET.jet, sc = J.sc, side = new V3(-J.d.z, 0, J.d.x), P0 = J.A.clone().addScaledVector(J.d, 55 * sc).addScaledVector(side, 20 * sc).add(new V3(0, 5 * sc, 0)), look = new V3(); J.first = true;
  return { step(dt, cp, cl) { const t = J.t; cp.copy(P0); look.lerp(J.J.g.position, J.first ? 1 : Math.min(1, dt * 8)); J.first = false; cl.copy(look);
    if (t >= 0 && !J.rel) { J.rel = true; J.dm.visible = false; if (!o.cut) st.hold = false; else { const dm = shared(J.dm.clone()); J.J.g.localToWorld(dm.position.copy(J.dm.position)); dm.quaternion.copy(J.J.g.quaternion).multiply(J.dm.quaternion); dm.scale.setScalar(1); dm.visible = true; setAdd(dm); J.free = { m: dm, v: J.d.clone().multiplyScalar(J.sp), t: 0 }; } }
    if (J.free) { const f = J.free; f.t += dt; f.v.y += (f.t > 0.6 ? 90 : -9.8) * dt; f.m.position.addScaledVector(f.v, dt); f.m.lookAt(_cv4.copy(f.m.position).add(f.v)); if (f.t > 0.6) fxRocket(_cv4.copy(f.m.position).addScaledVector(f.v.clone().normalize(), -3), f.v.clone().normalize(), 2); look.lerp(f.m.position, Math.min(1, dt * 4)); }
    const done = o.cut ? !!(J.free && J.free.t > 2.6) : t > 0.05; if (done && o.cut) st.hold = false;
    const dj = cp.distanceTo(J.J.g.position), fv = clamp(2 * Math.atan(sc * 8 / (Math.min(1, camera.aspect) * Math.max(1, dj))) * 57.3, 2.5, 58); /* a long lens on the jet while it is far off, opening as it comes past */
    return { fov: J.free ? 50 : fv, ts: t > -0.8 && t < 0.4 ? 0.45 : 1, done, cut: !!o.cut }; } };
}
// a run-up shot at the launcher of a ballistic missile
function proTEL(st) {
  const T = SET.tel, R = T.R, az = R.rotation.y, side = new V3(Math.cos(az), 0, -Math.sin(az)), P0 = T.p0.clone().addScaledVector(side, 75).add(new V3(0, 3, 0)).addScaledVector(new V3(-Math.sin(az), 0, -Math.cos(az)), -25); P0.y = Math.max(P0.y, W.H(P0.x, P0.z) + 2.5); const look = T.p0.clone();
  return { step(dt, cp, cl) { cp.copy(P0); look.lerp(_cv4.copy(T.p).add(new V3(0, -2, 0)), Math.min(1, dt * 3)); cl.copy(look); const done = T.t > 5.2; if (done) st.hold = false; return { fov: 44 - 8 * clamp(T.t / 5, 0, 1), done, cut: true }; } };
}
function cineRocket(rk, p, dir) { // the ballistic mission's rocket: off the launcher truck, followed up and over, seen coming down on the target
  const q = p.clone(), v = new V3(); let t = 0; const h = 1 / 30; for (let i = 0; i < 30 * 150; i++) { t += h; if (t < 1) v.copy(dir).multiplyScalar(40 + t * 260); else v.y -= 9.8 * h; q.addScaledVector(v, h); if (t > 1 && q.y < W.H(q.x, q.z)) break; }
  rk.T = q.setY(W.H(q.x, q.z)); rk.dur = t; rk.A = p.clone(); S.binoT = rk.T.clone(); /* the binoculars look there afterwards, as if they had followed the rocket */ const base = S.rig.position.clone(); base.y += 2.5;
  cineStart(rk, { wp: WEAPONS[rk.wk] || { name: 'Missile balistico', R: 60 }, launch: true, high: true, from: p, dir, base, far: 34, D: 46, sz: 8, R: 60, lt: 2.6, tsW: 0.04, tsL0: 0.04, tsL: 0.9, tsF: clamp(t / 10, 1, 4), witness: true, hold: 5, fov: 46, T: rk.T, vm: false });
}
function cineAllyJet(J) { // the allied jet's pass: seen coming in low over the target, the bombs leaving it, one bomb followed down
  const a = J.a, side = new V3(-J.dir.z, 0, J.dir.x), P0 = J.drops[0].clone().addScaledVector(J.dir, -160).addScaledVector(side, 70); P0.y = Math.max(allyGY(P0.x, P0.z), W.hasWater ? 0 : -1e9) + 12; const look = a.p.clone();
  const sub = { p: new V3().copy(a.p), T: J.drops[0].clone().setY(allyGY(J.drops[0].x, J.drops[0].z)), A: a.p.clone(), t: 0, dur: 99, alive: true, wp: WEAPONS.air, hold: false, b: null };
  sub.T.y = allyGY(sub.T.x, sub.T.z);
  const pro = { step(dt, cp, cl) { cp.copy(P0); look.lerp(sub.b ? sub.b.p : a.p, Math.min(1, dt * (sub.b ? 3 : 8))); cl.copy(look); const d = cp.distanceTo(a.p); const done = !!sub.b && J.t > (sub.rt || 0) + 1.2; if (!sub.b && J.bombs.length) { sub.b = J.bombs[0]; sub.rt = J.t; }
    return { fov: sub.b ? 40 : clamp(2 * Math.atan(10 / (Math.min(1, camera.aspect) * Math.max(1, d))) * 57.3, 2.5, 50), ts: sub.b && J.t - sub.rt < 0.8 ? 0.35 : 1, done, cut: false }; } };
  // the round the film follows is the first bomb, once it has left the aircraft
  Object.defineProperty(sub, 'p', { get() { return sub.b ? sub.b.p : a.p; } }); Object.defineProperty(sub, 'alive', { get() { return !sub.b || J.bombs.includes(sub.b); } });
  Object.defineProperty(sub, 't', { get() { return sub.b ? J.t - sub.rt : 0; } }); Object.defineProperty(sub, 'dur', { get() { return sub.b ? Math.sqrt(2 * Math.max(1, J.alt - sub.T.y) / 9.81) : 99; } });
  cineStart(sub, { pro, R: 45, D: 9, tsF: 1, witness: true, hold: 6, fov: 46, T: sub.T, prop: null, vm: false });
}
function cineStrike(st) { // bombs, shells and missiles that come down on a designated point: seen leaving, followed in, then seen from beside the target
  const wp = st.wp, own = wp.path === 'mortar' || wp.path === 'jav' || !!wp.launcher || st.gl || (wp.path === 'torpedo' && !!SET.base), big = wp.path === 'ballistic' || wp.path === 'hyper' || wp.path === 'icbm' || wp.path === 'hyperc';
  const prop = st.mesh ? null : wp.path === 'jav' ? 'tow' : wp.path === 'torpedo' ? null : S.weapon === 'mortar' ? 'mbomb' : wp.salvo ? 'rocket' : 'shell';
  const air = wp.path === 'drop' || wp.path === 'glide' || wp.path === 'super' || wp.path === 'hyperc', o = { launch: own, high: true, from: st.A, dir: st.C ? st.C.clone().sub(st.A).normalize() : new V3(-Math.sin(S.yaw), 0, -Math.cos(S.yaw)), prop, T: st.T,
    D: own ? (prop === 'mbomb' ? 3 : prop === 'shell' ? 3.4 : 5) : big ? 34 : 15, sz: prop === 'mbomb' ? 0.8 : prop === 'shell' ? 1.1 : prop === 'rocket' ? 2.2 : prop === 'tow' ? 1.2 : big ? 9 : 4, lt: own ? 1.9 : 1.5, tsL0: 0.03, tsW: 0.03, tsL: 0.8, far: SET.how ? 15 : SET.mlrs ? 17 : st.gl ? 22 : SET.ship ? 48 : S.weapon === 'mortar' ? 6 : 4.2, base: SET.base, minY: SET.ship ? SET.ship.y : undefined,
    tsF: wp.path === 'torpedo' ? clamp(st.dur / 8, 1, 14) : clamp(st.dur / 9, 1, 3.2), witness: true, lc: SET.lc || null, vm: wp.path === 'jav', /* the gun or launcher on the ground fires, not the one in our hands */ hold: wp.fx === 'nuke' ? 10 : wp.salvo ? 3 + wp.salvo * 0.24 : wp.fx === 'cluster' ? 5.5 : wp.R > 60 ? 6.5 : 3.6, fov: 50, burn: st.gl ? { off: 3.2, k: 1.4, dur: 2.2 } : wp.salvo ? { off: 1.6, k: 0.8, dur: 2.5 } : null };
  if (SET.eye) { o.wide = true; o.eye = SET.eye; o.tsW = 0.0015; o.tsL0 = 0.02; o.lt = 2.2; o.high = false; o.D = 4; o.fovL = 44; SET.eye = null; }
  if (air && SET.jet) { st.hold = true; o.pro = proJet(st, { cut: false }); o.launch = false; }
  else if ((wp.path === 'ballistic' || wp.path === 'icbm') && SET.tel) { st.hold = true; o.pro = proTEL(st); o.launch = false; }
  else if (wp.path === 'hyper' && SET.jet) { st.hold = true; o.pro = proJet(st, { cut: true }); o.launch = false; }
  cineStart(st, o);
}
// at the moment a strike is ordered: put up what fires it, and start the round from there
function stageStrike(st) {
  const wp = st.wp, k = S.weapon;
  if (wp.path === 'mortar' && !wp.flat && (k === 'mortar' || k === 'howitzer')) { const mz = setArtillery(k, st.A, st.T); if (mz) { st.reanchor(mz); fxGun(mz, st.C.clone().sub(mz).normalize(), k === 'howitzer' ? 2.2 : 1, mz.clone().setY(W.H(mz.x, mz.z))); if (SET.how) SET.how.rc = 0; } }
  else if (wp.path === 'jav') { const e = setDirect(); if (e) { SET.eye = e; const mz = vmMuzzle(new V3()); st.reanchor(mz); for (let i = 0; i < 14; i++) { rdir(_v); SMK.spawn({ x: mz.x, y: mz.y, z: mz.z, vx: _v.x * 6 - st.C.x * 0, vy: _v.y * 3, vz: _v.z * 6, life: rr(1, 2), s0: 0.15, s1: 0.9, c0: [0.85, 0.85, 0.84, 0.45], c1: [0.85, 0.85, 0.84, 0], tile: 0, drag: 3 }); } } }
  else if (wp.path === 'drop' || wp.path === 'glide' || wp.path === 'super' || wp.path === 'hyperc') setJet(st);
  else if (wp.path === 'hyper') { const d = new V3(st.T.x - st.A.x, 0, st.T.z - st.A.z).normalize(), at = st.T.clone().addScaledVector(d, -16000); at.y = st.T.y + 10500; setJet(st, { at, sp: 520, carry: cruiseMesh }); }
  else if (wp.path === 'ballistic' || wp.path === 'icbm') setTEL(st);
  else if (wp.path === 'cruise' && !wp.launcher) { const spot = groundSpot(300, 1300, 6); if (spot) { const r = RIGS.cruiseTEL(0.55), root = new THREE.Group(); root.position.copy(spot); r.g.rotation.y = yawTo(spot, st.T); root.add(r.g); setAdd(root); root.updateMatrixWorld(true); SET.base = spot.clone().add(new V3(0, 2.2, 0)); const mz = r.muzzle(0, new V3()); st.reanchor(mz); st.gl = true; st.dur = mz.distanceTo(st.T) / 290; fxRocket(mz, r.dirW(new V3()), 3); } }
  else if (wp.launcher && S.M.naval) { const own = WORLD.LISTS().PROPS.find((p) => p.own); if (own) { const mz = new V3(0, 5.6, 19).multiplyScalar(own.sy || 1).applyQuaternion(own.q).add(new V3(own.x, own.y, own.z)); st.reanchor(mz); fxRocket(mz, new V3(0, 1, 0), 3); SET.base = mz.clone(); SET.ship = mz.clone().add(new V3(0, 6, 0)); } }
  else if (wp.path === 'torpedo' && S.M.naval) { const own = WORLD.LISTS().PROPS.find((p) => p.own); if (own) { const sd = (new V3(1, 0, 0).applyQuaternion(own.q).dot(_v.copy(st.T).sub(new V3(own.x, 0, own.z))) > 0 ? 1 : -1), mz = new V3(sd * 7.5, 0, 8).multiplyScalar(own.sy || 1).applyQuaternion(own.q).add(new V3(own.x, 0, own.z)); /* the tube on the side facing the target */
    for (let i = 0; i < 26; i++) { rdir(_v); SMK.spawn({ x: mz.x, y: 0.5, z: mz.z, vx: _v.x * 6, vy: Math.abs(_v.y) * 9 + 2, vz: _v.z * 6, life: rr(1.5, 3), s0: 0.4, s1: rr(2, 4), c0: [0.94, 0.96, 0.98, 0.8], c1: [0.95, 0.97, 0.99, 0], tile: 0, grav: 6, drag: 1 }); }
    SET.lc = mz.clone().addScaledVector(new V3(sd, 0, 0).applyQuaternion(own.q), 36).addScaledVector(new V3(0, 0, 1).applyQuaternion(own.q), 14).setY(5); /* out on the water beside the tube, looking back at the ship */
    mz.y = -3; st.reanchor(mz); SET.base = mz.clone().setY(1); SET.ship = mz.clone().setY(own.y + 7); } }
  else if (wp.flat && S.M.naval) { const own = WORLD.LISTS().PROPS.find((p) => p.own); if (own) { const mz = new V3(0, 5.4, 38.2).multiplyScalar(own.sy || 1).applyQuaternion(own.q).add(new V3(own.x, own.y, own.z)); st.reanchor(mz); fxGun(mz, st.C.clone().sub(mz).normalize(), 1.2, null); SET.base = mz.clone(); SET.ship = mz.clone().add(new V3(0, 5, 0)); } }
}
$('#cinex').addEventListener('click', () => cineEnd()); addEventListener('keydown', (e) => { if (CINE.on && (e.code === 'Escape' || e.code === 'Enter')) { e.preventDefault(); cineEnd(); } });

function fire() {
  if (S.mode !== 'play' || S.paused || CINE.on) return; auInit();
  const M = S.M;
  if (M.weapon === 'ballistic') {
    if (S.phase !== 'aim' || S.reload > 0) return;
    const bw = WEAPONS[S.weapon]; if (!(S.arsenal[S.weapon] > 0)) { toast('Munizioni esaurite per ' + bw.short, 'bad'); const nx = weaponList()[0]; if (nx) selectWeapon(nx); return; }
    if (bw.kind === 'strike') { if (!S.zoom || !S.rangeHit) { toast('Apri l’ottica e inquadra il bersaglio da designare', 'bad'); return; } const bst = new Strike(bw, S.rangeHit.clone()); S.strikes.push(bst); CINE.bal = true; if (cineOK(bw)) cineStrike(bst); CINE.bal = false; S.arsenal[S.weapon]--; S.ammo = totalAmmo(); S.shots++; sfxLaunch(true); S.reload = 3; renderWeapons(); hud(); return; }
    setZoom(false);
    const { p, dir } = rocketStart(S.yaw, S.pitch, S.rig.position);
    S.ballistic = new Rocket(p, dir, S.weapon); S.arsenal[S.weapon]--; S.ammo = totalAmmo(); S.shots++; renderWeapons();
    S.rig.userData.missile.visible = false;
    CINE.bal = true; if (cineOK(WEAPONS[S.weapon])) cineRocket(S.ballistic, p, dir); CINE.bal = false;
    for (let i = 0; i < 40; i++) { rdir(_v); SMK.spawn({ x: p.x - dir.x * 6, y: p.y - dir.y * 6, z: p.z - dir.z * 6, vx: _v.x * 8, vy: Math.abs(_v.y) * 4, vz: _v.z * 8, life: rr(5, 9), s0: 3, s1: rr(12, 20), c0: [0.6, 0.6, 0.64, 0.8], c1: [0.4, 0.42, 0.5, 0], tile: ri(0, 1), drag: 0.8, wind: 0.6 }); }
    flashLight(p, 3000); sfxLaunch(true);
    S.phase = 'launch'; S.phaseT = 0; S.camLook = null; hud(); return;
  }
  const wp = WEAPONS[S.weapon]; if (!wp || wp.kind === 'support') return; // reconnaissance is called from its own button
  if (!(S.arsenal[S.weapon] > 0)) { toast('Munizioni esaurite per ' + wp.short, 'bad'); const nx = weaponList()[0]; if (nx) selectWeapon(nx); return; }
  if (wp.kind === 'gun' || wp.kind === 'gl') {
    if (S.reload > 0) return; S.reload = wp.rate; S.arsenal[S.weapon]--; S.ammo = totalAmmo(); S.shots++; const fresh = S.fresh; S.fresh = false;
    if (wp.kind === 'gun') gunFire(wp, fresh);
    else { ballisticAim(_bd, wp.speed); _bd.x += rr(-1, 1) * wp.spread; _bd.y += rr(-1, 1) * wp.spread; _bd.normalize(); const cin = cineOK(wp, fresh), mz = cin ? vmMuzzle(new V3()) : muzzleWorld(new V3()), gr = new Grenade(S.zoom && !cin ? camera.position.clone().addScaledVector(_bd, 3) : mz, _bd, wp); S.nades.push(gr); if (!S.zoom && !cin) LIFE_M.muzzle(mz, 1.2); sfxGun(wp); S.shake = Math.max(S.shake, 0.12); S.vmShot = S.time;
      if (cin) { const eye = setDirect(); if (wp.vm === 'rpg') fxRPG(mz, _bd); else fxRifle(mz, _bd, true); cineStart(gr, { launch: true, wide: !!eye, eye, from: mz, dir: _bd, prop: wp.vm === 'rpg' ? 'rpg' : 'g40', D: 1.6, lt: eye ? 2.4 : 1.4, tsW: 0.0006, tsL0: 0.004, tsL: 0.25, tsF: 0.8, hold: 3, fov: 40, fovL: 44, T: rawTarget() }); } }
    if ((S.hudN = (S.hudN || 0) + 1) % 5 === 0 || !wp.auto) { renderWeapons(); hud(); } return;
  }
  if (wp.kind === 'ally') {
    if (S.reload > 0) return; const T = strikeTarget(); if (!T) { toast('Inquadra il punto dove schierare i rinforzi', 'bad'); return; }
    if (deployAlly(wp, T)) { S.arsenal[S.weapon]--; S.ammo = totalAmmo(); S.reload = 1.5; renderWeapons(); hud(); } return;
  }
  if (wp.kind === 'strike') {
    if (S.reload > 0) return;
    if (S.strikes.some((x) => x.alive && x.wp.cat === 'direct' && !x.wp.rate) && !S.free) { toast('Attacco già in volo', 'bad'); return; }
    if (wp.rate) S.reload = wp.rate;
    const T = strikeTarget(); if (!T) { toast('Nessun bersaglio: inquadra il terreno', 'bad'); return; }
    { const pr = hallPredict(wp, T.x, T.z); if (pr && pr.hd < 30 && penSnap(wp, T.x, T.z)) toast(penOf(wp) && pr.h.cover > 12 ? `${wp.short} su ${hallShort(pr.h)}: arriverà a ${Math.round(pr.pen)} m${pr.bore ? ' (nel foro)' : ''}, l’obiettivo è a ${Math.round(pr.depth)} m` : `${wp.short} su ${hallShort(pr.h)}`, '', 4000); }
    const cin = cineOK(wp);
    if (wp.path === 'oreshnik') { launchOreshnik(wp, T); if (cin) { const dm = { p: T.clone(), T: T.clone(), A: S.camPos.clone(), dur: S.battle ? 3.5 : 18, t: 0, alive: true, wp }; if (!S.battle && setTEL(dm)) { dm.hold = true; cineStart(dm, { pro: proTEL(dm), dummy: true, R: 190, tsF: 3, hold: 7, witness: true }); } else cineStart(dm, { st: 'witness', dummy: true, R: 190, tsF: 3, hold: 7 }); } S.arsenal[S.weapon]--; S.shots++; S.ammo = totalAmmo(); click(700, 0.06, 0.2); renderWeapons(); hud(); return; }
    if (wp.salvo) { if (cin) setArtillery('mlrs', S.camPos, T); for (let k = 0; k < wp.salvo; k++) { const a = rr(0, 6.283), r = Math.sqrt(rnd()) * 70, Tk = T.clone().add(new V3(Math.cos(a) * r, 0, Math.sin(a) * r)); Tk.y = W.H(Tk.x, Tk.z); QUEUE.push({ t: k * 0.22, fn: () => { const st = new Strike(wp, Tk, k > 0); if (SET.mlrs) { const mz = SET.mlrs.muzzle(k, new V3()); st.reanchor(mz); fxGun(mz, SET.mlrs.dirW(_v), 0.7, null); } S.strikes.push(st); if (k === 0 && cin) cineStrike(st); } }); } }
    else { const st = new Strike(wp, T); if (cin) stageStrike(st); S.strikes.push(st); if (cin) cineStrike(st); } S.arsenal[S.weapon]--; S.shots++; S.ammo = totalAmmo(); click(700, 0.06, 0.2); click(900, 0.06, 0.2, 0.12); renderWeapons(); hud(); return;
  }
  if (S.reload > 0 || S.missiles.some((m) => m.alive)) return;
  const vm = S.vm, mz = vm.muzzles[S.tube++ % vm.muzzles.length];
  vm.g.updateMatrixWorld(true); const origin = vm.g.localToWorld(mz.clone());
  camera.getWorldDirection(_A);
  const tm = new TowMissile(origin, _A.clone(), wp); S.missiles.push(tm); if (cineOK(wp)) { const eye = setDirect(); cineStart(tm, { launch: true, wide: !!eye, eye, steer: true, from: origin, dir: _A, D: 6.5, lt: eye ? 2.4 : 1.4, tsW: 0.002, tsL0: 0.03, tsL: 0.85, tsF: 1, hold: 3.2, fov: 46, fovL: 44, T: rawTarget() }); }
  S.arsenal[S.weapon]--; S.ammo = totalAmmo(); S.shots++; S.reload = 2.6; renderWeapons();
  vm.g.position.z += 0.09; vm.g.position.y += 0.015; S.shake = Math.max(S.shake, 0.18);
  const fk = CINE.on ? -1 : 1; /* filmed from in front: the launch motor's blast leaves by the back of the tube, as it does, instead of veiling the muzzle */
  for (let i = 0; i < 10; i++) { rdir(_v); SMK.spawn({ x: origin.x + _A.x * 1.5 * fk, y: origin.y + _A.y * 1.5 * fk, z: origin.z + _A.z * 1.5 * fk, vx: _A.x * rr(4, 10) * fk + _v.x * 2, vy: _A.y * 6 * fk + _v.y * 2, vz: _A.z * rr(4, 10) * fk + _v.z * 2, life: rr(0.8, 1.6), s0: 0.6, s1: rr(2.5, 4), c0: [0.78, 0.76, 0.72, 0.55], c1: [0.8, 0.8, 0.78, 0], tile: ri(0, 1), drag: 2 }); }
  ADD.spawn({ x: origin.x + _A.x * 0.6, y: origin.y + _A.y * 0.6, z: origin.z + _A.z * 0.6, life: CINE.on ? 0.01 : 0.09, s0: CINE.on ? 0.5 : 1.2, s1: CINE.on ? 0.9 : 2.2, c0: [8, 5, 2.5, 1], c1: [3, 1, 0.2, 0], tile: 3 });
  sfxLaunch(false); click(1800, 0.02, 0.15, 1.2); click(1500, 0.03, 0.15, 2.2); LIFE_M.heard('missile');
  hud();
}

// objective props (refinery tanks, parked jets) still standing, grouped by area for one marker each
function targetGroups() {
  const o = (S.M && S.M.mission && S.M.mission.objs) || {}, label = o.tanks ? 'SERBATOI' : o.planes ? 'CACCIA' : o.ships ? 'NAVI' : null; if (!label) return [];
  const G = [];
  for (const p of S.info.targets || []) { if (p.st >= 2) continue; let g = G.find((q) => Math.hypot(q.x0 - p.x, q.z0 - p.z) < 500); if (!g) G.push(g = { x0: p.x, z0: p.z, sx: 0, sz: 0, sy: 0, n: 0, label }); g.sx += p.x; g.sz += p.z; g.sy += p.y; g.n++; }
  for (const g of G) { g.x = g.sx / g.n; g.z = g.sz / g.n; g.y = g.sy / g.n + 8; }
  return G;
}
function placeWord(x, z) { const dx = x - S.camPos.x, dz = z - S.camPos.z; let a = Math.atan2(-dx, -dz) - S.yaw0; a = Math.atan2(Math.sin(a), Math.cos(a)); const km = Math.hypot(dx, dz) / 1000;
  return (Math.abs(a) < 0.3 ? 'davanti a te' : Math.abs(a) > 2.4 ? 'alle tue spalle' : (a > 0 ? 'a sinistra' : 'a destra')) + ', a circa ' + (km >= 1 ? km.toFixed(1).replace('.', ',') + ' km' : Math.round(km * 100) * 10 + ' m'); }
function targetsWhere() { const G = targetGroups(); if (!G.length) return ''; const o = S.M.mission.objs, what = o.tanks ? 'I serbatoi della raffineria sono' : o.ships ? 'Le navi da guerra sono' : 'I caccia parcheggiati sono';
  const byDir = new Map(); for (const g of G.slice().sort((a, b) => Math.hypot(a.x - S.camPos.x, a.z - S.camPos.z) - Math.hypot(b.x - S.camPos.x, b.z - S.camPos.z))) { const w = placeWord(g.x, g.z), dir = w.split(',')[0]; if (!byDir.has(dir)) byDir.set(dir, w); } // one phrase per direction, the nearest group first
  return ' ' + what + ' ' + [...byDir.values()].join('; ') + ' (indicatore giallo ' + G[0].label + ').'; }
// where the depots are, in words, from the starting view
function depotWhere() {
  const L = (S.depots || []).filter((d) => d.alive); if (!L.length) return 'Il deposito è segnato dall’indicatore giallo.';
  const parts = L.map((d) => { const dx = d.x - S.camPos.x, dz = d.z - S.camPos.z; let a = Math.atan2(-dx, -dz) - S.yaw0; a = Math.atan2(Math.sin(a), Math.cos(a));
    const w = Math.abs(a) < 0.3 ? 'davanti a te' : Math.abs(a) > 2.4 ? 'alle tue spalle' : (a > 0 ? 'a sinistra' : 'a destra'), km = Math.hypot(dx, dz) / 1000;
    return w + ', a circa ' + (km >= 1 ? km.toFixed(1).replace('.', ',') + ' km' : Math.round(km * 100) * 10 + ' m'); });
  return (L.length === 1 ? 'Il deposito è ' : 'I depositi sono: ') + parts.join('; ') + ' (indicatore giallo DEPOSITO).';
}
/* ======================= reinforcements: allied infantry, armour, attack helicopter, air strike ======================= */
// Every allied weapon checks for civilians on the line of fire and around the impact point and holds fire when there are any.
const ALLY = { units: [], held: 0 };
const ALLY_ISSUE = { gbu28: 1, rpg: 6, barrett: 12, howitzer: 6, mlrs: 1, lgb: 1, squad: 2, ifv: 1, mbt: 1, heli: 1, air: 1, fab500: 1, fab500tb: 1, fab1500: 1, iskm: 1, iskk: 1, kh22: 1, kinzhal: 1, zircon: 1 }; // FAB-3000, Oreshnik and ICBM only from the armory
const ALLY_TR = [0.7, 3.2, 1.0];
function allyGY(x, z) { return LIFE.gy ? LIFE.gy(x, z) : W.H(x, z); }
function losClear(a, b, step = 6, end = 2.5) {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, L = Math.hypot(dx, dy, dz), n = Math.ceil(L / step);
  for (let i = 1; i < n; i++) { const t = i / n; if (L * (1 - t) < end) break; const x = a.x + dx * t, y = a.y + dy * t, z = a.z + dz * t; if (W.H(x, z) > y) return false; if (WORLD.hitWorld(x, y, z)) return false; }
  return true;
}
// civilians (and allied soldiers) within r of point p, or within w of the segment a-b
function civAround(p, r, inclCars = true, inclBld = false) {
  const r2 = r * r;
  for (const q of LIFE.people) { if (q.enemy || q.st === 4 || q.hidden || q.st === 6) continue; const dx = q.x - p.x, dz = q.z - p.z; if (dx * dx + dz * dz < r2) return true; }
  if (inclCars) for (const c of LIFE.cars) { if (c.st >= 2 || c.x === undefined) continue; const dx = c.x - p.x, dz = c.z - p.z; if (dx * dx + dz * dz < r2) return true; }
  if (inclBld) for (const b of WORLD.LISTS().BLD) { if (!(b.pop > 0) || b.st === 'gone') continue; if (Math.abs(b.x - p.x) < b.w / 2 + r && Math.abs(b.z - p.z) < b.d / 2 + r) return true; }
  return false;
}
function lineSafe(a, b, w) {
  const dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1;
  for (const q of LIFE.people) { if (q.enemy || q.st === 4 || q.hidden || q.st === 6) continue; const t = clamp(((q.x - a.x) * dx + (q.z - a.z) * dz) / L2, 0.03, 1), px = a.x + dx * t, pz = a.z + dz * t; if (Math.abs(q.x - px) < w && Math.abs(q.z - pz) < w && Math.hypot(q.x - px, q.z - pz) < w) return false; }
  return true;
}
function bldPop(p, r) { for (const b of WORLD.LISTS().BLD) { if (!(b.pop > 0) || b.st === 'gone') continue; if (Math.abs(b.x - p.x) < b.w / 2 + r && Math.abs(b.z - p.z) < b.d / 2 + r) return true; } return false; }
function airUnsafe(T, h) { // four drop points along the run: nobody in the open nearby, no inhabited building hit
  for (const o of [-36, -12, 12, 36]) { const p = new V3(T.x + Math.sin(h) * o, 0, T.z + Math.cos(h) * o); if (civAround(p, 40, true, false) || bldPop(p, 8)) return true; } return false; }
function heldFire() { ALLY.held++; if ((S.heldT || 0) < S.time) { S.heldT = S.time + 20; toast('Alleati: fuoco trattenuto, civili vicino al bersaglio', ''); } }
function enemyPos(P, out) { return out.set(P.x, (P.y ?? allyGY(P.x, P.z)) + 1.2, P.z); }
function liveEnemies() { return LIFE.enemies.filter((e) => e.st !== 4 && e.st !== 6 && e.st !== 5 && !e.hidden); }
function liveVehicles() { return S.vehicles.filter((v) => v.alive && !v.hidden && !v.escaped); }
// pick the nearest enemy soldier / vehicle this shooter can actually see
function pickTarget(from, range, wantVeh, wantInf, eye) {
  let best = null, bd = range;
  if (wantVeh) for (const v of liveVehicles()) { const d = v.pos.distanceTo(from); if (d < bd && losClear(eye, _v2.set(v.pos.x, v.pos.y + 1.5, v.pos.z), 8, 4)) { bd = d; best = { v, p: v.pos.clone().setY(v.pos.y + 1.2), d }; } }
  if (best) return best;
  const E = liveEnemies().map((P) => ({ P, d: Math.hypot(P.x - from.x, P.z - from.z) })).filter((o) => o.d < range).sort((a, b) => a.d - b.d).slice(0, 4);
  if (wantInf) for (const o of E) { const p = enemyPos(o.P, new V3()); if (losClear(eye, p, 6, o.P.winPost ? 3.5 : 1.5)) return { P: o.P, p, d: o.d }; }
  return null;
}
function allyShotAt(T, from, pHit, dmgVeh = 0) { // one round from an allied weapon
  ADDflash(from); LIFE_M.tracer(from, T.p, ALLY_TR, 950);
  if (T.v) { if (dmgVeh && rnd() < 0.6) vehDamage(T.v, dmgVeh, 'ally'); return; }
  if (rnd() < pHit) { if (LIFE.onBlood && LIFE.blood) LIFE.onBlood('mist', T.p.x, T.p.y, T.p.z, 0.6); LIFE_M.kill(T.P); }
  LIFE_M.alarm(T.P.x, T.P.z, 160);
}
function ADDflash(p) { ADD.spawn({ x: p.x, y: p.y, z: p.z, life: 0.05, s0: 0.6, s1: 1.1, c0: [6, 4, 2, 1], c1: [2, 1, 0.3, 0], tile: 3 }); }
// start point: out of the way, on the side of the firing post, at a set distance from the aim point
function approachFrom(T, dist) { const dx = S.camPos.x - T.x, dz = S.camPos.z - T.z, d = Math.hypot(dx, dz) || 1, k = Math.min(dist, Math.max(40, d - 30)) / d; return new V3(T.x + dx * k, 0, T.z + dz * k); }

class AllySquad {
  constructor(T, n, from) {
    this.kind = 'squad'; this.T = T.clone(); this.men = []; this.t = 0;
    const o = from || approachFrom(T, 230), yaw = Math.atan2(T.x - o.x, T.z - o.z), rx = Math.cos(yaw), rz = -Math.sin(yaw);
    for (let i = 0; i < n; i++) { const row = Math.floor(i / 2) + 1, side = i % 2 ? 1 : -1, x = o.x + rx * side * row * 2.5 - Math.sin(yaw) * row * 2.2, z = o.z + rz * side * row * 2.5 - Math.cos(yaw) * row * 2.2;
      const P = LIFE_M.spawnAlly(x, z, yaw); if (!P) continue; P.allyHp = 2; this.men.push({ P, ox: rx * side * row * 4 - Math.sin(yaw) * row * 3, oz: rz * side * row * 4 - Math.cos(yaw) * row * 3, fireT: rr(0.5, 2), burst: 0, tgt: null, look: 0 }); }
  }
  get alive() { return this.men.some((m) => m.P.st !== 4); }
  centre(out) { let n = 0; out.set(0, 0, 0); for (const m of this.men) if (m.P.st !== 4) { out.x += m.P.x; out.z += m.P.z; n++; } if (n) { out.x /= n; out.z /= n; out.y = allyGY(out.x, out.z) + 1.5; } return n; }
  update(dt) {
    this.t += dt;
    for (const m of this.men) {
      const P = m.P; if (P.st === 4) continue;
      const eye = new V3(P.x, (P.y ?? allyGY(P.x, P.z)) + 1.5, P.z);
      if ((m.look -= dt) <= 0) { m.look = rr(0.5, 0.9); m.tgt = pickTarget(eye, 430, false, true, eye.clone()); if (m.tgt) LIFE_M.alarm(P.x, P.z, 260); }
      const T = m.tgt && m.tgt.P.st !== 4 && m.tgt.P.st !== 6 ? m.tgt : null;
      if (T) { // engage: crouch, face, short bursts
        enemyPos(T.P, T.p); const yaw = Math.atan2(T.p.x - P.x, T.p.z - P.z); LIFE_M.moveCrew(P, P.x, P.z, yaw, false, 6);
        if ((m.fireT -= dt) <= 0) {
          if (m.burst <= 0) { if (!lineSafe(eye, T.p, 3) || civAround(T.p, 4, false)) { m.fireT = rr(1.5, 3); heldFire(); continue; } m.burst = ri(3, 6); }
          m.burst--; m.fireT = m.burst > 0 ? rr(0.08, 0.13) : rr(1.2, 3);
          const mz = new V3(P.x + Math.sin(yaw) * 0.85, eye.y - 0.35, P.z + Math.cos(yaw) * 0.85), d = mz.distanceTo(T.p);
          allyShotAt(T, mz, clamp(26 / d, 0.04, 0.32) * (T.P.moving ? 0.6 : 1));
          if (d < 900) sfxCrack(camera.position.distanceTo(mz) + 200);
        }
        continue;
      }
      // advance to the objective, keeping the formation, stepping round walls
      const gx = this.T.x + m.ox, gz = this.T.z + m.oz, dx = gx - P.x, dz = gz - P.z, d = Math.hypot(dx, dz);
      if (d < 3) { LIFE_M.moveCrew(P, P.x, P.z, P.yaw, false, 1); continue; }
      let h = Math.atan2(dx, dz); const sp = 2.8;
      for (const off of [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8]) { const hh = h + off, nx = P.x + Math.sin(hh) * 2, nz = P.z + Math.cos(hh) * 2; if (!WORLD.hitWorld(nx, allyGY(nx, nz) + 1.2, nz)) { h = hh; break; } }
      LIFE_M.moveCrew(P, P.x + Math.sin(h) * sp * dt, P.z + Math.cos(h) * sp * dt, h, true, 0); P.spd = sp;
    }
  }
  hit(m) { if (rnd() < 0.55) LIFE_M.kill(m.P); }
}

const ALLY_SAND = new THREE.Color(0xb59d72);
class AllyVeh {
  constructor(type, T) {
    this.kind = type === 'tank' ? 'mbt' : 'ifv'; this.type = type; this.d = VEH[type]; this.T = T.clone();
    this.obj = buildVehicle(type); this.obj.traverse((o) => { if (o.isMesh && o.material && o.material.color && !isTire(o.material)) { const k = o.material.userData.vsk; o.material = o.material.clone(); o.material.color.lerp(ALLY_SAND, 0.75); if (k != null) vehSkin(o.material, k); } });
    const o = approachFrom(T, type === 'tank' ? 520 : 460); this.pos = this.obj.position; this.pos.set(o.x, allyGY(o.x, o.z), o.z); this.heading = Math.atan2(T.x - o.x, T.z - o.z); this.obj.rotation.y = this.heading;
    W.group.add(this.obj); this.hp = type === 'tank' ? 1000 : 320; this.alive = true; this.speed = type === 'tank' ? 7 : 9.5;
    this.gunT = rr(2, 4); this.mgT = 1; this.burst = 0; this.tgt = null; this.mgTgt = null; this.look = 0; this.stopAt = type === 'tank' ? 70 : 140; this.carry = type === 'apc' ? 6 : 0;
    this.turret = this.obj.userData.turret || null;
  }
  centre(out) { return out.set(this.pos.x, this.pos.y + 2.5, this.pos.z); }
  update(dt) {
    if (!this.alive) { this.dead = (this.dead || 0) + dt; return; }
    const eye = new V3(this.pos.x, this.pos.y + this.d.hgt, this.pos.z), dT = Math.hypot(this.T.x - this.pos.x, this.T.z - this.pos.z);
    if ((this.look -= dt) <= 0) { this.look = rr(0.8, 1.3); const e = eye.clone(); this.tgt = this.type === 'tank' ? pickTarget(e, 2400, true, true, e) : pickTarget(e, 1300, true, true, e); this.mgTgt = pickTarget(e, 900, false, true, e); if (this.tgt || this.mgTgt) LIFE_M.alarm(this.pos.x, this.pos.z, 300); }
    const T = this.tgt && (this.tgt.v ? this.tgt.v.alive : this.tgt.P.st !== 4) ? this.tgt : null;
    // move: short halts to shoot, stop near the objective (the carrier unloads its riflemen)
    const halt = T && this.type === 'tank' && this.gunT < 1.2;
    if (dT > this.stopAt && !halt) {
      let h = Math.atan2(this.T.x - this.pos.x, this.T.z - this.pos.z);
      for (const off of [0, 0.5, -0.5, 1.0, -1.0, 1.5, -1.5]) { const hh = h + off, nx = this.pos.x + Math.sin(hh) * 9, nz = this.pos.z + Math.cos(hh) * 9; if (!WORLD.hitWorld(nx, allyGY(nx, nz) + 1.6, nz)) { h = hh; break; } }
      let dh = h - this.heading; while (dh > Math.PI) dh -= 6.283; while (dh < -Math.PI) dh += 6.283; this.heading += clamp(dh, -dt * 0.9, dt * 0.9);
      this.pos.x += Math.sin(this.heading) * this.speed * dt; this.pos.z += Math.cos(this.heading) * this.speed * dt; this.pos.y = allyGY(this.pos.x, this.pos.z); this.obj.rotation.y = this.heading;
      if ((this.dT2 = (this.dT2 || 0) - dt) <= 0) { this.dT2 = 0.12; const x = this.pos.x - Math.sin(this.heading) * this.d.len * 0.5, z = this.pos.z - Math.cos(this.heading) * this.d.len * 0.5; SMK.spawn({ x, y: W.H(x, z) + 0.6, z, vx: rr(-0.8, 0.8), vy: rr(0.4, 1.2), vz: rr(-0.8, 0.8), drag: 0.8, wind: 1, life: rr(3, 5), s0: 1.2, s1: rr(4, 6), c0: [0.6, 0.55, 0.46, 0.25], c1: [0.62, 0.57, 0.48, 0], tile: 1 }); }
    } else if (this.carry) { // dismount
      const x = this.pos.x - Math.sin(this.heading) * (this.d.len * 0.5 + 2), z = this.pos.z - Math.cos(this.heading) * (this.d.len * 0.5 + 2);
      const sq = new AllySquad(this.T, this.carry, new V3(x, 0, z)); this.carry = 0; if (sq.men.length) { ALLY.units.push(sq); toast('Blindato sull’obiettivo: i fucilieri scendono', 'good'); }
    }
    if (T && this.turret) { let a = Math.atan2(T.p.x - this.pos.x, T.p.z - this.pos.z) - this.heading; while (a > Math.PI) a -= 6.283; while (a < -Math.PI) a += 6.283; let r = this.turret.rotation.y; let dr = a - r; while (dr > Math.PI) dr -= 6.283; while (dr < -Math.PI) dr += 6.283; this.turret.rotation.y = r + clamp(dr, -dt * 1.2, dt * 1.2); }
    // main gun (tank 120 mm) / autocannon (carrier 30 mm)
    if (T && (this.gunT -= dt) <= 0) {
      if (this.type === 'tank') {
        const blast = T.v ? 6 : 15;
        if (!lineSafe(eye, T.p, 4) || civAround(T.p, blast, true, false) || bldPop(T.p, 3)) { this.gunT = rr(2, 4); heldFire(); }
        else { this.gunT = rr(6, 8); const mz = eye.clone().addScaledVector(_v2.copy(T.p).sub(eye).normalize(), this.d.len * 0.7); ADDflash(mz); ADD.spawn({ x: mz.x, y: mz.y, z: mz.z, life: 0.12, s0: 4, s1: 7, c0: [9, 6, 3, 1], c1: [3, 1, 0.2, 0], tile: 3 });
          for (let i = 0; i < 8; i++) SMK.spawn({ x: mz.x, y: mz.y, z: mz.z, vx: rr(-3, 3), vy: rr(0, 2), vz: rr(-3, 3), life: rr(2, 4), s0: 2, s1: rr(6, 9), c0: [0.7, 0.68, 0.64, 0.4], c1: [0.72, 0.7, 0.66, 0], tile: 0 });
          LIFE_M.tracer(mz, T.p, [6, 4, 1.5], 1600); sfxBoom(camera.position.distanceTo(mz), false, 0.8);
          const tp = T.p.clone(), tv = T.v; QUEUE.push({ t: mz.distanceTo(tp) / 1600, fn: () => { if (tv) { if (tv.alive) tv.destroy(); } else exHE(tp, 0.9, 'ground'); } }); }
      } else {
        if (!lineSafe(eye, T.p, 3) || civAround(T.p, T.v ? 6 : 5, true)) { this.gunT = rr(1.5, 3); heldFire(); }
        else { if (this.burst <= 0) this.burst = ri(4, 7); this.burst--; this.gunT = this.burst > 0 ? 0.22 : rr(2, 3.5); const mz = eye.clone(); allyShotAt(T, mz, clamp(60 / T.d, 0.12, 0.6), 30); if (!T.v && rnd() < 0.35) exHE(T.p.clone(), 0.25, 'ground'); }
      }
    }
    // coaxial machine gun against riflemen
    const M = this.mgTgt && this.mgTgt.P && this.mgTgt.P.st !== 4 ? this.mgTgt : null;
    if (M && this.type === 'tank' && (this.mgT -= dt) <= 0) {
      if (this.burst <= 0) { if (!lineSafe(eye, M.p, 3) || civAround(M.p, 4, false)) { this.mgT = rr(1.5, 3); heldFire(); return; } this.burst = ri(5, 9); }
      this.burst--; this.mgT = this.burst > 0 ? 0.09 : rr(1.5, 3); allyShotAt(M, eye.clone(), clamp(30 / M.d, 0.05, 0.35));
    }
  }
  damage(dmg) { if (!this.alive) return; this.hp -= dmg; if (this.hp <= 0) this.wreck(); }
  wreck() {
    this.alive = false; explode(this.pos.clone().setY(this.pos.y + 1.5), this.type === 'tank' ? 2 : 1.5, 'veh'); WORLD.ignite(this.pos.x, this.pos.y + 1.5, this.pos.z, 1, rr(90, 200), null);
    this.obj.traverse((o) => { if (o.isMesh && o.material && o.material.color) o.material.color.multiplyScalar(0.18); });
    const crew = (this.type === 'tank' ? 4 : 3) + this.carry; LIFE.stats.alliesDead = (LIFE.stats.alliesDead || 0) + crew; toast(`${this.type === 'tank' ? 'Carro armato' : 'Blindato'} alleato distrutto`, 'bad');
  }
}

class AllyHeli {
  constructor(T) {
    this.kind = 'heli'; this.T = T.clone(); this.a = makeAlly('heli_mil'); this.alive = !!this.a; if (!this.a) return;
    const o = approachFrom(T, 2200); this.a.p.set(o.x, allyGY(T.x, T.z) + 140, o.z); this.st = 'in'; this.t = 0; this.time = 70; this.hp = 260; this.rk = 16; this.rounds = 320;
    this.gunT = 2; this.burst = 0; this.tgt = null; this.look = 0; this.ang = Math.atan2(o.z - T.z, o.x - T.x);
  }
  centre(out) { return this.a ? out.copy(this.a.p) : out.set(0, -1e4, 0); }
  update(dt) {
    if (!this.a || !this.alive) return; const a = this.a, T = this.T, alt = allyGY(T.x, T.z) + 110;
    if (a.st === 'down' || a.st === 'wreck') { this.alive = false; return; }
    this.t += dt;
    if (this.st === 'in') { const dx = T.x - a.p.x, dz = T.z - a.p.z, d = Math.hypot(dx, dz); a.v.set(dx / d * 55, 0, dz / d * 55); a.p.addScaledVector(a.v, dt); a.p.y += (alt - a.p.y) * Math.min(1, dt * 0.5); if (d < 340) { this.st = 'orbit'; this.ang = Math.atan2(a.p.z - T.z, a.p.x - T.x); } }
    else if (this.st === 'orbit') { this.ang += dt * 28 / 320; const x = T.x + Math.cos(this.ang) * 320, z = T.z + Math.sin(this.ang) * 320; a.v.set((x - a.p.x) / Math.max(dt, 1e-3), 0, (z - a.p.z) / Math.max(dt, 1e-3)).clampLength(0, 40); a.p.x = x; a.p.z = z; a.p.y += (alt - a.p.y) * Math.min(1, dt * 0.5);
      if ((this.time -= dt) <= 0 || (this.rk <= 0 && this.rounds <= 0)) { this.st = 'out'; this.t = 0; toast('Elicottero: rientro alla base', ''); } }
    else { const h = Math.atan2(S.camPos.z - T.z, S.camPos.x - T.x) + Math.PI * 0.5; a.v.set(Math.cos(h) * 60, 0, Math.sin(h) * 60); a.p.addScaledVector(a.v, dt); a.p.y += dt * 8; if (this.t > 45) { a.st = 'gone'; this.alive = false; } return; }
    if (this.st !== 'orbit') return;
    if ((this.look -= dt) <= 0) { this.look = 0.7; this.tgt = pickTarget(a.p, 1000, true, true, a.p.clone().setY(a.p.y - 2)); if (this.tgt) LIFE_M.alarm(this.tgt.p.x, this.tgt.p.z, 300); }
    const Tg = this.tgt && (this.tgt.v ? this.tgt.v.alive : this.tgt.P.st !== 4) ? this.tgt : null; if (!Tg || (this.gunT -= dt) > 0) return;
    const mz = a.p.clone().setY(a.p.y - 2.5);
    if ((Tg.v || rnd() < 0.25) && this.rk > 0) { // rocket pair
      if (!lineSafe(mz, Tg.p, 5) || civAround(Tg.p, 15, true, false) || bldPop(Tg.p, 3)) { this.gunT = 2; heldFire(); return; }
      this.rk -= 2; this.gunT = rr(2.5, 4);
      for (const k of [0, 1]) { const tp = Tg.p.clone().add(new V3(rr(-2, 2), 0, rr(-2, 2))), tv = Tg.v; LIFE_M.tracer(mz, tp, [7, 3, 1], 420); QUEUE.push({ t: mz.distanceTo(tp) / 420 + k * 0.15, fn: () => { if (tv && tv.alive && tv.pos.distanceTo(tp) < 6) tv.destroy(); else exHE(tp, 1.0, 'ground'); } }); }
      sfxBoom(camera.position.distanceTo(mz), false, 0.4);
    } else if (this.rounds > 0) { // 20 mm cannon
      if (this.burst <= 0) { if (!lineSafe(mz, Tg.p, 3) || civAround(Tg.p, 6, true)) { this.gunT = 1.5; heldFire(); return; } this.burst = ri(6, 10); }
      this.burst--; this.rounds--; this.gunT = this.burst > 0 ? 0.07 : rr(1.2, 2.5); allyShotAt(Tg, mz, 0.3, 25); if (!Tg.v && rnd() < 0.3) ADD.spawn({ x: Tg.p.x, y: Tg.p.y - 1, z: Tg.p.z, life: 0.08, s0: 1, s1: 2, c0: [5, 3, 1, 1], c1: [1, 0.5, 0.1, 0], tile: 3 });
    }
  }
  damage(dmg) { if (!this.a || !this.alive || this.a.st !== 'ally') return; this.hp -= dmg; if (this.hp <= 0) { this.alive = false; this.a.st = 'down'; this.a.v.y = 2; toast('Elicottero alleato abbattuto', 'bad'); LIFE.stats.alliesDead = (LIFE.stats.alliesDead || 0) + 2; } }
}

class AllyJet { // one pass: four 250 kg bombs in a line across the aim point
  constructor(T) {
    this.kind = 'air'; this.T = T.clone(); this.a = makeAlly('jet'); this.alive = !!this.a; if (!this.a) return;
    const dx = T.x - S.camPos.x, dz = T.z - S.camPos.z, d = Math.hypot(dx, dz) || 1; this.dir = new V3(dx / d, 0, dz / d);
    this.alt = allyGY(T.x, T.z) + 380; this.sp = 230; const back = 6500; this.a.p.set(T.x - this.dir.x * back, this.alt, T.z - this.dir.z * back); this.a.v.copy(this.dir).multiplyScalar(this.sp);
    this.drops = [-36, -12, 12, 36].map((o) => new V3(T.x + this.dir.x * o, 0, T.z + this.dir.z * o)); this.bombs = []; this.t = 0; this.done = 0;
  }
  centre(out) { return this.a ? out.copy(this.a.p) : out.set(0, -1e4, 0); }
  update(dt) {
    if (!this.a) { this.alive = false; return; } const a = this.a; this.t += dt;
    if (a.st === 'ally') { a.p.addScaledVector(a.v, dt); a.p.y += (this.alt - a.p.y) * Math.min(1, dt); }
    const fall = Math.sqrt(2 * (this.alt - allyGY(this.T.x, this.T.z)) / 9.81), lead = this.sp * fall;
    if (false && !this.filmed && this.done === 0) { /* not filmed: the attack comes in on its own long after the call, in the middle of whatever is being done then */ const q = this.drops[0], along = (q.x - a.p.x) * this.dir.x + (q.z - a.p.z) * this.dir.z; if (along < lead + this.sp * 4.5) { this.filmed = true; if (cineOK(WEAPONS.air)) cineAllyJet(this); } }
    while (this.done < this.drops.length) { const q = this.drops[this.done], along = (q.x - a.p.x) * this.dir.x + (q.z - a.p.z) * this.dir.z; if (along > lead) break;
      if (this.done === 0 && airUnsafe(this.T, Math.atan2(this.dir.x, this.dir.z))) { this.done = 99; heldFire(); toast('Attacco aereo annullato: civili nella zona del bersaglio', 'bad'); S.arsenal.air = (S.arsenal.air || 0) + 1; renderWeapons(); break; }
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 2.2, 8).rotateX(Math.PI / 2), stdMat(0x4e5240, 0.6, 0.3)); m.position.copy(a.p); W.group.add(m); this.bombs.push({ m, p: a.p.clone().setY(a.p.y - 1.5), v: a.v.clone() }); this.done++; }
    for (let i = this.bombs.length - 1; i >= 0; i--) { const b = this.bombs[i]; b.v.y -= 9.81 * dt; b.p.addScaledVector(b.v, dt); b.m.position.copy(b.p); b.m.lookAt(_v2.copy(b.p).add(b.v));
      const hit = b.p.y <= W.H(b.p.x, b.p.z) + 0.5 || WORLD.hitWorld(b.p.x, b.p.y, b.p.z); if (hit) { W.group.remove(b.m); b.m.geometry.dispose(); this.bombs.splice(i, 1); const p = b.p.clone(); exHE(p, 2.4, hit === true ? 'ground' : 'bld'); WORLD.blast(p, 16, { power: 2 }); } }
    if (this.t > 34 && !this.bombs.length) { a.st = 'gone'; this.alive = false; }
  }
  damage() {}
}

function roofAt(x, z) { const g = W.H(x, z); for (let y = g + 260; y > g + 1; y -= 3) if (WORLD.hitWorld(x, y, z)) return y + 1; return g; }
function launchOreshnik(wp, T) {
  const t0 = S.battle ? 3.5 : 18; toast(`ORESHNIK lanciato: 6 testate, impatto tra ${Math.round(t0)} s`, 'bad'); QUEUE.push({ t: t0 - 3.2, fn: () => sfxWhistle(3.2) });
  for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283 + rr(-0.3, 0.3), r = i === 0 ? 0 : rr(90, 260), cx = T.x + Math.cos(a) * r, cz = T.z + Math.sin(a) * r, dx = rr(-0.12, 0.12), dz = rr(-0.12, 0.12);
    for (let j = 0; j < 6; j++) { const x = cx + rr(-35, 35), z = cz + rr(-35, 35), t = t0 + i * 0.45 + j * 0.07;
      QUEUE.push({ t, fn: () => { const p = new V3(x, roofAt(x, z), z), top = new V3(x + dx * 5000, p.y + 5000, z + dz * 5000); LIFE_M.tracer(top, p, [10, 8, 6], 6500); QUEUE.push({ t: top.distanceTo(p) / 6500, fn: () => { flashLight(p, 900); detonateWeapon(wp, p, 'ground'); } }); } }); } }
}
function deployAlly(wp, T) {
  if (S.M.weapon === 'ballistic') return false;
  const busy = ALLY.units.filter((u) => u.alive !== false && (u.kind !== 'squad' || u.alive)).length; if (busy >= 8) { toast('Troppi reparti già schierati', 'bad'); return false; }
  const d = Math.hypot(T.x - S.camPos.x, T.z - S.camPos.z); if (d > 5000) { toast('Troppo lontano: scegli un punto entro 5 km', 'bad'); return false; }
  let u = null;
  if (wp.unit === 'squad') u = new AllySquad(T, 8);
  else if (wp.unit === 'ifv') u = new AllyVeh('apc', T);
  else if (wp.unit === 'mbt') u = new AllyVeh('tank', T);
  else if (wp.unit === 'heli') u = new AllyHeli(T);
  else if (wp.unit === 'air') { if (airUnsafe(T, Math.atan2(T.x - S.camPos.x, T.z - S.camPos.z))) { toast('Attacco aereo negato: civili nella zona del bersaglio', 'bad'); return false; } u = new AllyJet(T); }
  if (!u || u.alive === false) { toast('Rinforzi non disponibili su questa mappa', 'bad'); return false; }
  ALLY.units.push(u); click(800, 0.05, 0.2);
  toast({ squad: 'Squadra di fanteria in avvicinamento', ifv: 'Blindato in arrivo con 6 fucilieri', mbt: 'Carro armato in arrivo', heli: 'Elicottero d’attacco in arrivo: 70 s sulla zona', air: 'Caccia in arrivo: sgancio in linea sul punto indicato' }[wp.unit] + ` (${d >= 1000 ? (d / 1000).toFixed(1).replace('.', ',') + ' km' : Math.round(d) + ' m'})`, 'good');
  return true;
}
function updateAllies(dt) {
  if (!ALLY.units.length) return;
  for (const u of ALLY.units) u.update(dt);
  ALLY.units = ALLY.units.filter((u) => (u.kind === 'squad' ? u.alive : u.alive !== false || (u.dead || 0) < 120));
  // enemy armour fires back at allied armour
  if ((ALLY.arT = (ALLY.arT || 0) - dt) <= 0) { ALLY.arT = 1;
    for (const v of liveVehicles()) { if (v.type !== 'tank' && v.type !== 'apc') continue; for (const u of ALLY.units) { if (!(u instanceof AllyVeh) || !u.alive) continue; const d = v.pos.distanceTo(u.pos); if (d < 1500 && rnd() < 0.1) { LIFE_M.tracer(v.pos.clone().setY(v.pos.y + 2.2), u.pos.clone().setY(u.pos.y + 1.5), [6, 4, 1.5], 1500); QUEUE.push({ t: d / 1500, fn: () => { if (rnd() < 0.7) { exHE(u.pos.clone().setY(u.pos.y + 1.2), 0.5, 'veh'); u.damage(v.type === 'tank' ? 420 : 60); } } }); break; } } } }
}
function clearAllies() { for (const u of ALLY.units) { if (u.obj) W.group.remove(u.obj); if (u.a) u.a.st = 'gone'; if (u.bombs) for (const b of u.bombs) W.group.remove(b.m); } ALLY.units = []; }
// enemy riflemen pick allied units that come close as targets
LIFE.pickFoe = (P) => {
  if (!ALLY.units.length) return null; if (P.foeT > LIFE.time && P.foe && P.foe.ok()) return P.foe; P.foeT = LIFE.time + rr(2, 4); P.foe = null;
  const dp = Math.hypot(S.camPos.x - P.x, S.camPos.z - P.z); let best = null, bd = 700;
  for (const u of ALLY.units) {
    if (u.kind === 'squad') { for (const m of u.men) { if (m.P.st === 4) continue; const d = Math.hypot(m.P.x - P.x, m.P.z - P.z); if (d < bd) { bd = d; best = { p: new V3(m.P.x, allyGY(m.P.x, m.P.z) + 1.2, m.P.z), u, m, ok: () => m.P.st !== 4 }; } } }
    else if (u.alive) { const c = u.centre(new V3()), d = Math.hypot(c.x - P.x, c.z - P.z); if (d < bd) { bd = d; best = { p: c, u, ok: () => u.alive }; } }
  }
  if (best && (bd < dp || rnd() < 0.6)) P.foe = best; return P.foe;
};
LIFE.onFoeFire = (P, foe, d) => {
  sfxCrack(camera.position.distanceTo(foe.p) + 50); const u = foe.u;
  if (foe.m) { if (rnd() < clamp(16 / d, 0.01, 0.07)) u.hit(foe.m); return; }
  if (u instanceof AllyHeli) { if (rnd() < clamp(30 / d, 0.02, 0.1)) u.damage(6); return; }
  if (u instanceof AllyVeh) { if (u.type === 'apc' && rnd() < 0.08) u.damage(1); if (d < 380 && rnd() < 0.012) { // an anti-tank rocket
    const from = new V3(P.x, (P.y ?? allyGY(P.x, P.z)) + 1.4, P.z), to = foe.p.clone(); LIFE_M.tracer(from, to, [6, 3, 1], 160); for (let i = 0; i < 6; i++) SMK.spawn({ x: from.x, y: from.y, z: from.z, vx: rr(-1, 1), vy: rr(0, 1), vz: rr(-1, 1), life: rr(1.5, 3), s0: 0.8, s1: 3, c0: [0.7, 0.68, 0.64, 0.5], c1: [0.72, 0.7, 0.66, 0], tile: 0 });
    QUEUE.push({ t: d / 160, fn: () => { if (!u.alive) return; exHE(to, 0.5, 'veh'); u.damage(rr(110, 170)); } }); } }
};
LIFE.onAllyDead = () => { if (S.battle) return; if ((S.allyDeadT || 0) < S.time) { S.allyDeadT = S.time + 5; toast('Perdite tra le truppe alleate', 'bad'); } };

/* ======================= input ======================= */
// the launcher's traverse and elevation widen to reach every enemy still in play (never narrowing during a mission, so the view never jumps)
function aimArc() {
  const L = S.info.cam, c = S.camPos, A = S.arc || { y: L.yawLim, p0: L.pitchLim[0], p1: L.pitchLim[1] };
  let y = A.y, p0 = A.p0, p1 = A.p1;
  const chk = (x, yy, z) => { const dx = x - c.x, dz = z - c.z, h = Math.hypot(dx, dz); if (h < 8) return; let a = Math.atan2(-dx, -dz) - S.yaw0; a = Math.atan2(Math.sin(a), Math.cos(a)); y = Math.max(y, Math.abs(a) + 0.35); const p = Math.atan2(yy - c.y, h); p0 = Math.min(p0, p - 0.15); p1 = Math.max(p1, p + 0.15); };
  for (const P of LIFE.enemies) if (P.st !== 4) chk(P.x, (P.y ?? LIFE.gy(P.x, P.z)) + 1, P.z);
  for (const v of S.vehicles) if (v.alive && !v.hidden && !v.escaped) chk(v.pos.x, v.pos.y + 1, v.pos.z);
  for (const d of S.depots || []) if (d.alive) chk(d.x, (d.y ?? W.H(d.x, d.z)) + 2, d.z);
  for (const h of S.info.halls || []) if (h.hp > 0) chk(h.x, W.H(h.x, h.z), h.z);
  for (const q of S.info.portals || []) if (q.st < 2) chk(q.x, q.y + 2, q.z);
  if (S.info.hq && !hqDown(S.info.hq)) chk(S.info.hq.x, S.info.hq.y + S.info.hq.h * 0.5, S.info.hq.z);
  S.arc = { y: y > 2.6 ? Math.PI : y, p0: Math.max(-1.45, p0), p1: Math.min(1.3, p1) }; // past ~150° just allow the full circle
  return S.arc;
}
let drag = null; const keys = {};
function aim(dx, dy) {
  if (S.mode !== 'play' && S.mode !== 'menu') return; if (S.mode === 'menu' || S.paused) return;
  if (S.M.weapon === 'ballistic' && S.phase !== 'aim') return;
  if (CINE.on && !CINE.steer) return; /* watching, not aiming — except a wire-guided missile, which still needs the hand */
  const k = (isTouch ? 0.0046 : 0.0032) * ((CINE.on ? S.fov : camera.fov) / 70);
  const L = S.info.cam;
  if (S.map) { // top view: the finger drags the ground
    const mpp = 2 * S.map.h * Math.tan(camera.fov * Math.PI / 360) / innerHeight, cy = Math.cos(S.yaw), sy = Math.sin(S.yaw), fy = S.battle ? 1 / Math.max(0.6, Math.sin(S.bPhi || Math.PI / 2)) : 1; if (S.battle && B) B.cam = null;
    S.map.x -= (cy * dx + sy * dy * fy) * mpp; S.map.z -= (-sy * dx + cy * dy * fy) * mpp; clampMap(); return; // the ground follows the finger
  }
  const A = S.arc || aimArc();
  S.yaw = A.y >= Math.PI - 0.01 ? S.yaw - dx * k : clamp(S.yaw - dx * k, S.yaw0 - A.y, S.yaw0 + A.y); // all the way round when enemies are behind
  S.pitch = clamp(S.pitch - dy * k * (S.M.weapon === 'ballistic' ? 0.6 : 1), A.p0, A.p1);
}
canvas.addEventListener('pointerdown', (e) => {
  auInit();
  if (e.pointerType === 'mouse' && e.button === 2) { if (S.mode === 'play') setZoom(!S.zoom); return; }
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; try { canvas.setPointerCapture(e.pointerId); } catch (er) {}
});
canvas.addEventListener('pointermove', (e) => { if (!drag || drag.id !== e.pointerId) return; aim(e.clientX - drag.x, e.clientY - drag.y); drag.x = e.clientX; drag.y = e.clientY; });
const endDrag = (e) => { if (drag && drag.id === e.pointerId) drag = null; };
canvas.addEventListener('pointerup', endDrag); canvas.addEventListener('pointercancel', endDrag);
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('wheel', (e) => { if (S.mode === 'play') setZoom(e.deltaY < 0); }, { passive: true });
addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (S.mode !== 'play') return;
  if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) { S.trigger = true; S.fresh = true; fire(); } }
  if (e.code === 'KeyZ' || e.code === 'KeyE') setZoom(!S.zoom);
  if (e.code === 'KeyV') setVision((POST.vision + 1) % 3);
  if (S.arsenal && (e.code === 'KeyQ' || e.code === 'KeyR')) { const L = weaponList(), i = L.indexOf(S.weapon); selectWeapon(L[(i + (e.code === 'KeyR' ? 1 : L.length - 1)) % L.length]); }
  if (S.arsenal && /^Digit[1-9]$/.test(e.code)) { const L = weaponList(), i = +e.code.slice(5) - 1; if (L[i]) selectWeapon(L[i]); }
  if (e.code === 'Equal' || e.code === 'NumpadAdd') zoomBy(1.25);
  if (e.code === 'Minus' || e.code === 'NumpadSubtract') zoomBy(0.8);
  if (e.code === 'Escape' || e.code === 'KeyP') togglePause();
});
addEventListener('keyup', (e) => { keys[e.code] = false; if (e.code === 'Space') S.trigger = false; });
const bz = $('#bz'), bf = $('#bf');
bz.addEventListener('pointerdown', (e) => { e.stopPropagation(); auInit(); setZoom(!S.zoom); });
$('#bv').addEventListener('pointerdown', (e) => { e.stopPropagation(); auInit(); setVision((POST.vision + 1) % 3); });
$('#zin').addEventListener('pointerdown', (e) => { e.stopPropagation(); zoomBy(1.4); });
$('#zout').addEventListener('pointerdown', (e) => { e.stopPropagation(); zoomBy(1 / 1.4); });
addEventListener('wheel', (e) => { if (S.mode !== 'play') return; zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15); }, { passive: true });
const pinch = new Map(); let pinchD = 0;
canvas.addEventListener('pointerdown', (e) => { pinch.set(e.pointerId, [e.clientX, e.clientY]); if (pinch.size === 2) { const [a, b] = [...pinch.values()]; pinchD = Math.hypot(a[0] - b[0], a[1] - b[1]); } });
canvas.addEventListener('pointermove', (e) => { if (!pinch.has(e.pointerId)) return; pinch.set(e.pointerId, [e.clientX, e.clientY]); if (pinch.size === 2 && pinchD > 0) { const [a, b] = [...pinch.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (Math.abs(d / pinchD - 1) > 0.04) { zoomBy(d / pinchD); pinchD = d; } } });
for (const ev of ['pointerup', 'pointercancel']) canvas.addEventListener(ev, (e) => { pinch.delete(e.pointerId); pinchD = 0; });
bf.addEventListener('pointerdown', (e) => { e.stopPropagation(); S.trigger = true; S.fresh = true; fire(); });
for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) bf.addEventListener(ev, () => { S.trigger = false; });
let fineT = null;
const fineStep = (d) => { if (S.phase === 'aim') { S.pitch = clamp(S.pitch + d * Math.PI / 1800, S.info.cam.pitchLim[0], S.info.cam.pitchLim[1]); click(2200, 0.01, 0.08); } };
for (const [id, d] of [['#up', 1], ['#dn', -1]]) {
  const b = $(id);
  b.addEventListener('pointerdown', (e) => { e.stopPropagation(); fineStep(d); clearInterval(fineT); let n = 0; fineT = setInterval(() => { if (++n > 4) fineStep(d); }, 70); });
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, () => clearInterval(fineT));
}
$('#mlist').addEventListener('click', (e) => { const b = e.target.closest('button[data-id]'); if (b && !b.disabled && (b.dataset.free === '1' || CAR.isOpen(b.dataset.id))) start(b.dataset.id, b.dataset.free === '1'); });
$('#again').addEventListener('click', () => start(...(S.lastStart || [S.M.id, false])));
$('#bw').addEventListener('pointerdown', (e) => { e.stopPropagation(); auInit(); wlist.hidden = !wlist.hidden; });
wlist.addEventListener('click', (e) => { e.stopPropagation(); const b = e.target.closest('.wi'); if (b) selectWeapon(b.dataset.w); });
wlist.addEventListener('pointerdown', (e) => e.stopPropagation());
$('#wbar').addEventListener('pointerdown', (e) => { e.stopPropagation(); $('#wbar')._touch = true; });
$('#wbar').addEventListener('click', (e) => { e.stopPropagation(); const b = e.target.closest('button[data-w]'); if (b) { auInit(); const k = b.dataset.w, ab = $('#abar'); if (baseOf(k) === baseOf(S.weapon) && b.classList.contains('multi')) { ab.hidden = !ab.hidden; ab._h = ''; renderBar(); } else { ab.hidden = true; selectWeapon(k); } } $('#wbar')._touch = false; });
$('#abar').addEventListener('pointerdown', (e) => e.stopPropagation());
$('#rcn').addEventListener('pointerdown', (e) => e.stopPropagation()); $('#rcn').addEventListener('click', (e) => { e.stopPropagation(); startRecon(); });
$('#abar').addEventListener('click', (e) => { e.stopPropagation(); const b = e.target.closest('button[data-a]'); if (b) { selectWeapon(b.dataset.a); $('#abar').hidden = true; renderBar(); } });
$('#restart').addEventListener('click', () => { pauseEl.hidden = true; S.paused = false; start(...(S.lastStart || [S.M.id, false])); });
$('#cin').addEventListener('click', (e) => { const b = e.target.closest('.qb'); if (!b) return; CINE.want = b.dataset.c === 'on'; try { localStorage.setItem('filoguidato.cine', CINE.want ? '1' : '0'); } catch (_) {} renderMenu(); });
$('#bld').addEventListener('click', (e) => { const b = e.target.closest('.qb'); if (!b) return; LIFE.blood = b.dataset.b === 'on'; try { localStorage.setItem('filoguidato.blood', LIFE.blood ? '1' : '0'); } catch (_) {} renderMenu(); });
$('#qual').addEventListener('click', (e) => { const b = e.target.closest('.qb'); if (!b) return; setQuality(b.dataset.q); PR = PRmax = Math.min(devicePixelRatio || 1, Q.pr); resize(); renderMenu(); });
$('#tomenu').addEventListener('click', goMenu);
$('#pause').addEventListener('click', togglePause);
$('#resume').addEventListener('click', togglePause);
$('#quit').addEventListener('click', goMenu);
function togglePause() { if (S.mode !== 'play') return; S.paused = !S.paused; pauseEl.hidden = !S.paused; if (S.paused) hissSet(0); }
document.addEventListener('visibilitychange', () => { if (document.hidden && S.mode === 'play' && !S.paused) togglePause(); });

/* ---------- target markers (normal view only) ---------- */
const marksEl = $('#marks'), markPool = [];
const _mp = new V3();
function updateMarks() {
  S.mdt = Math.min(0.1, (performance.now() - (S._mt || performance.now())) / 1000); S._mt = performance.now(); S._mf = (S._mf || 0) + 1;
  let n = 0;
  const show = S.mode === 'play' && !S.zoom && S.M && S.M.weapon !== 'ballistic' && !S.paused && !S.drone && !S.battle;
  if (show) {
    const Wd = innerWidth, Hd = innerHeight;
    for (const v of S.vehicles) {
      if (!v.alive || v.hidden || v.escaped) continue;
      _mp.set(v.pos.x, v.pos.y + v.d.hgt + 3, v.pos.z).project(camera);
      const behind = _mp.z > 1;
      let x = (_mp.x * 0.5 + 0.5) * Wd, y = (-_mp.y * 0.5 + 0.5) * Hd, edge = false;
      if (behind) { x = _mp.x > 0 ? 8 : Wd - 8; edge = true; }
      if (x < 14 || x > Wd - 14) { x = clamp(x, 14, Wd - 14); edge = true; }
      if (y < 90 || y > Hd - 130) { y = clamp(y, 90, Hd - 130); edge = true; }
      let el = markPool[n]; if (!el) { el = document.createElement('div'); el.className = 'mk'; el.innerHTML = '<span></span><i></i>'; marksEl.appendChild(el); markPool.push(el); }
      el.style.display = ''; el.classList.toggle('edge', edge); el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)`;
      const dist = Math.round(v.pos.distanceTo(S.camPos) / 10) * 10; if (el._d !== dist) { el._d = dist; el.firstChild.textContent = (v.flee ? 'IN FUGA ' : '') + dist + ' m'; } el.classList.toggle('fl', !!v.flee); el._flF = S._mf;
      n++;
    }
  }
  const showE = S.mode === 'play' && S.M && S.M.weapon !== 'ballistic' && !S.paused && !S.battle;
  if (showE && !S.spotted && LIFE.enemies.some((e) => e.alert && e.st !== 4)) { S.spotted = true; toast('Sei stato individuato: i fucilieri nemici rispondono al fuoco', 'bad'); }
  S._mk = [];
  if (showE) { // enemies stay marked once spotted: when they fire, when the scope or the thermal sight passes over them
    camera.getWorldDirection(_A); const cosS = Math.cos((S.zoom ? camera.fov * 0.35 : 3) * Math.PI / 180), Wd = innerWidth, Hd = innerHeight;
    for (const P of LIFE.enemies) {
      if (P.st === 4 || P.st === 5 || P.st === 6) continue;
      const py = (P.y ?? W.H(P.x, P.z)), dx = P.x - camera.position.x, dy = py + 1.2 - camera.position.y, dz = P.z - camera.position.z, d = Math.hypot(dx, dy, dz);
      const inSight = (S.zoom || POST.vision === 2) && (dx * _A.x + dy * _A.y + dz * _A.z) / d > cosS && d < 2500 && (POST.vision === 2 || LIFE_M.canSee(P));
      if (inSight) { P.seen = Math.max(P.seen || 0, 30); if (S.zoom && !P.tag && (dx * _A.x + dy * _A.y + dz * _A.z) / d > Math.cos(camera.fov * 0.12 * Math.PI / 180)) { P.dwell = (P.dwell || 0) + S.mdt; if (P.dwell > 0.6 && LIFE_M.tagPerson(P)) { click(1500, 0.03, 0.12); toast('Nemico marcato: visibile anche dietro i muri', 'good'); } } }
      else if (P.dwell) P.dwell = Math.max(0, P.dwell - S.mdt);
      if (P.tag) P.seen = Math.max(P.seen || 0, 5);
      if (!(P.seen > 0)) continue;
      _mp.set(P.x, py + 2.4, P.z).project(camera); const behind = _mp.z > 1;
      let x = (_mp.x * 0.5 + 0.5) * Wd, y = (-_mp.y * 0.5 + 0.5) * Hd, edge = false;
      if (behind) { x = _mp.x > 0 ? 10 : Wd - 10; edge = true; }
      if (x < 14 || x > Wd - 14) { x = clamp(x, 14, Wd - 14); edge = true; } if (y < 90 || y > Hd - 170) { y = clamp(y, 90, Hd - 170); edge = true; }
      let merged = false; for (const q of S._mk) if (Math.abs(q.x - x) < 46 && Math.abs(q.y - y) < 22) { q.c++; q.d = Math.min(q.d, S.map ? Math.hypot(P.x - S.camPos.x, P.z - S.camPos.z) : d); q.el.firstChild.textContent = 'NEMICI ×' + q.c + ' ' + Math.round(q.d / 10) * 10 + ' m'; merged = true; break; }
      if (merged) continue;
      let el = markPool[n]; if (!el) { el = document.createElement('div'); el.className = 'mk'; el.innerHTML = '<span></span><i></i>'; marksEl.appendChild(el); markPool.push(el); }
      el.style.display = ''; el.classList.toggle('edge', edge); el.classList.add('en'); el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)`; const dl = S.map ? Math.hypot(P.x - S.camPos.x, P.z - S.camPos.z) : d; el.firstChild.textContent = 'NEMICO ' + Math.round(dl / 10) * 10 + ' m'; el._d = -1; n++; S._mk.push({ x, y, el, c: 1, d: dl });
    }
  }
  if (showE && LIFE.tagB) for (const b of LIFE.tagB) { // garrisons found by reconnaissance
    _mp.set(b.x, b.y + b.h + 3, b.z).project(camera); if (_mp.z > 1) continue; const x = (_mp.x * 0.5 + 0.5) * innerWidth, y = (-_mp.y * 0.5 + 0.5) * innerHeight; if (x < 14 || x > innerWidth - 14 || y < 90 || y > innerHeight - 170) continue;
    let el = markPool[n]; if (!el) { el = document.createElement('div'); el.className = 'mk'; el.innerHTML = '<span></span><i></i>'; marksEl.appendChild(el); markPool.push(el); }
    el.style.display = ''; el.classList.remove('edge'); el.classList.add('en'); el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)`; el.firstChild.textContent = 'PRESIDIO ×' + b.mil + ' ' + Math.round(S.camPos.distanceTo(_mp.set(b.x, b.y, b.z)) / 10) * 10 + ' m'; el._d = -1; n++;
  }
  if (showE) { // objectives: weapons depots (and the fuel depot) always marked, with an arrow at the screen edge when out of view
    const Wd = innerWidth, Hd = innerHeight, list = (S.depots || []).filter((d) => d.alive).map((d) => [d, 'DEPOSITO']);
    if (S.depot && S.depot.alive) list.push([S.depot, 'DEPOSITO CARBURANTE']);
    for (const c of targetGroups()) list.push([c, c.label + ' ×' + c.n]);
    for (const h of (S.info && S.info.halls) || []) if (h.hp > 0) list.push([{ x: h.x, y: W.H(h.x, h.z) + 10, z: h.z, ov: true }, hallShort(h).toUpperCase() + ' ' + Math.max(1, Math.round(h.hp)) + '%']);
    for (const q of ((S.info && S.info.portals) || [])) if (q.st < 2) list.push([{ x: q.x, y: q.y + 8, z: q.z, ov: true }, 'INGRESSO']); // one marker each: their average can fall on empty ground (Fiordo, Ghiacciaio)
    { const hq = S.info && S.info.hq, o = (S.M && S.M.mission && S.M.mission.objs) || {}; if (hq && o.hq && !hqDown(hq)) list.push([{ x: hq.x, y: hq.y + hq.h, z: hq.z }, 'COMANDO']); }
    for (const [d, label] of list) {
      _mp.set(d.x, (d.y ?? W.H(d.x, d.z)) + 14, d.z).project(camera); const behind = _mp.z > 1;
      let x = (_mp.x * 0.5 + 0.5) * Wd, y = (-_mp.y * 0.5 + 0.5) * Hd, side = 0;
      if (behind) { x = _mp.x > 0 ? 0 : Wd; y = Hd * 0.42; }
      if (d.ov && S.map && !behind && x > 0 && x < Wd && y > 0 && y < Hd) continue; // the top view draws the hall itself
      if (x < 40) side = -1; else if (x > Wd - 40) side = 1; x = clamp(x, 40, Wd - 40); if (y < 90 || y > Hd - 170) { y = clamp(y, 90, Hd - 170); side = side || 2; }
      let el = markPool[n]; if (!el) { el = document.createElement('div'); el.className = 'mk'; el.innerHTML = '<span></span><i></i>'; marksEl.appendChild(el); markPool.push(el); }
      const dist = Math.round(Math.hypot(d.x - S.camPos.x, d.z - S.camPos.z) / 10) * 10;
      el.style.display = ''; el.classList.toggle('edge', side !== 0); el.classList.remove('en'); el.classList.add('dp'); el._dpF = S._mf; el._d = -1;
      el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)`; el.firstChild.textContent = (side === -1 ? '◀ ' : '') + label + ' ' + dist + ' m' + (side === 1 ? ' ▶' : ''); n++;
    }
  }
  if (showE) for (const u of ALLY.units) { // allied units: blue labels
    if (u.alive === false || (u.kind === 'squad' && !u.alive)) continue; const c = u.kind === 'squad' ? (u.centre(_v) ? _v : null) : u.centre(_v); if (!c) continue;
    _mp.copy(c).setY(c.y + 6).project(camera); if (_mp.z > 1) continue; const x = (_mp.x * 0.5 + 0.5) * innerWidth, y = (-_mp.y * 0.5 + 0.5) * innerHeight; if (x < 14 || x > innerWidth - 14 || y < 90 || y > innerHeight - 170) continue;
    let el = markPool[n]; if (!el) { el = document.createElement('div'); el.className = 'mk'; el.innerHTML = '<span></span><i></i>'; marksEl.appendChild(el); markPool.push(el); }
    const lbl = u.kind === 'squad' ? 'FANTERIA ×' + u.men.filter((m) => m.P.st !== 4).length : { mbt: 'CARRO', ifv: 'BLINDATO', heli: 'ELICOTTERO', air: 'CACCIA' }[u.kind];
    el.style.display = ''; el.classList.remove('edge', 'en', 'dp'); el.classList.add('me'); el._meF = S._mf; el._d = -1; el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)`; el.firstChild.textContent = lbl; n++;
  }
  if (showE && S.map) { _mp.copy(S.camPos).project(camera); const x = (_mp.x * 0.5 + 0.5) * innerWidth, y = (-_mp.y * 0.5 + 0.5) * innerHeight;
    if (_mp.z < 1 && x > 14 && x < innerWidth - 14 && y > 90 && y < innerHeight - 170) { let el = markPool[n]; if (!el) { el = document.createElement('div'); el.className = 'mk'; el.innerHTML = '<span></span><i></i>'; marksEl.appendChild(el); markPool.push(el); }
      el.style.display = ''; el.classList.remove('edge', 'en', 'dp'); el.classList.add('me'); el._meF = S._mf; el._d = -1; el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)`; el.firstChild.textContent = 'TU'; n++; } }
  for (let i = 0; i < n; i++) { const el = markPool[i]; if (el._d !== -1) el.classList.remove('en'); if (el._dpF !== S._mf) el.classList.remove('dp'); if (el._meF !== S._mf) el.classList.remove('me'); if (el._flF !== S._mf) el.classList.remove('fl'); }
  for (let i = n; i < markPool.length; i++) markPool[i].style.display = 'none';
}

/* ======================= main update ======================= */
const ring = $('#ring');
let lastFov = 0;
// desert: dust devils wander across the sand in clear weather, a spinning column with a skirt of blown sand
function updateDevils(dt) {
  if (!SAND.value || !['sereno', 'nuvoloso'].includes(S.weatherNow)) return;
  if ((S.devilT -= dt) <= 0 && S.devils.length < 3) { S.devilT = rr(10, 22); const a = S.yaw + rr(-0.7, 0.7), d = rr(900, 3200), x = S.camPos.x - Math.sin(a) * d, z = S.camPos.z - Math.cos(a) * d;
    if (MK.soilKind(x, z) === 1) S.devils.push({ x, z, vx: WEATHER.wind.x * rr(2, 5) + rr(-2, 2), vz: WEATHER.wind.z * rr(2, 5) + rr(-2, 2), t: 0, life: rr(25, 45), h: rr(40, 110), acc: 0 }); }
  for (let i = S.devils.length - 1; i >= 0; i--) { const D = S.devils[i]; D.t += dt; D.x += D.vx * dt; D.z += D.vz * dt; if (D.t > D.life) { S.devils.splice(i, 1); continue; }
    const k = Math.min(1, D.t / 4, (D.life - D.t) / 5), g = W.H(D.x, D.z); D.acc += dt * 14 * k;
    while (D.acc > 1) { D.acc--; const a = rr(0, 6.283), r = rr(1, 4), up = rr(0, 1); SMK.spawn({ x: D.x + Math.cos(a) * r * (1 + up * 2), y: g + up * D.h * 0.5, z: D.z + Math.sin(a) * r * (1 + up * 2), vx: -Math.sin(a) * rr(4, 9) + D.vx, vy: rr(4, 10), vz: Math.cos(a) * rr(4, 9) + D.vz, life: rr(3, 6), s0: rr(1.5, 3), s1: rr(6, 14) * (0.6 + up), c0: [0.8, 0.68, 0.5, 0.42 * k], c1: [0.86, 0.76, 0.6, 0], tile: ri(0, 1), drag: 0.6, grav: -0.4, wind: 1.2 });
      if (rnd() < 0.4) SMK.spawn({ x: D.x + rr(-6, 6), y: g + 0.5, z: D.z + rr(-6, 6), vx: rr(-3, 3) + D.vx, vy: rr(0.3, 1.5), vz: rr(-3, 3) + D.vz, life: rr(3, 7), s0: 3, s1: rr(10, 18), c0: [0.82, 0.7, 0.52, 0.3 * k], c1: [0.86, 0.76, 0.6, 0], tile: ri(0, 1), drag: 1, wind: 1.4 }); } }
}
// waves at work: floating hulls ride the swell and capsize when it is too high; the front floods the low coast
let FLOAT = [], COASTP = [], COASTB = [];
function indexWater() {
  FLOAT = []; COASTP = []; COASTB = []; if (!W.hasWater) return; const L = WORLD.LISTS();
  for (const p of L.PROPS) { if (p.own) continue; const h = W.H0(p.x, p.z); if (p.t.sink && h < 0) { const sz = p.t.size[2] * p.sz; p.cap = p.t.name === 'boat' ? 1.4 : p.t.name === 'warship' ? 7 : 9; p.len = Math.max(4, sz * 0.8); p.beam = Math.max(2, p.t.size[0] * p.sx * 0.8); FLOAT.push(p); } else if (h < 45 && coastDist(p.x, p.z) < 2500 && COASTP.length < 6000) COASTP.push(p); }
  for (const b of L.BLD) if (W.H0(b.x, b.z) < 45 && coastDist(b.x, b.z) < 2500) COASTB.push(b);
}
function updateWaves(dt) {
  if (!W.hasWater) return; const t = S.time, live = WAVES.list.length > 0;
  if (!live && !S.heave) return; S.heave = live;
  for (const p of FLOAT) { if (p.st >= 2) continue; if (!live) { WORLD.poseProp(p, 0, 0, 0); continue; }
    const fx = Math.sin(p.ry), fz = Math.cos(p.ry), L = p.len / 2, B = p.beam / 2, eb = etaAt(p.x + fx * L, p.z + fz * L, t), es = etaAt(p.x - fx * L, p.z - fz * L, t), ep = etaAt(p.x - fz * B, p.z + fx * B, t), eq = etaAt(p.x + fz * B, p.z - fx * B, t);
    WORLD.poseProp(p, (eb + es + ep + eq) / 4, -Math.atan2(eb - es, p.len), Math.atan2(ep - eq, p.beam));
    let A = 0; for (const w of WAVES.list) A = Math.max(A, waveAmp(w, Math.hypot(p.x - w.x, p.z - w.z), t) * (Math.abs(Math.hypot(p.x - w.x, p.z - w.z) - w.c * (t - w.t0)) < w.lam ? 1 : 0)); A *= shoal(depthAt(p.x, p.z));
    if (2 * A > p.cap) { WORLD.floodProp(p, 3, null); S.sunkByWave = (S.sunkByWave || 0) + 1; if (p.tag === 'ship' || p.t.name === 'warship' || p.t.name === 'ship') toast('Nave rovesciata dall’onda', 'good'); } }
  for (const w of WAVES.list) { if (w.A0 < 0.8) continue; const r = w.c * (t - w.t0), r0 = w.rp; w.rp = r; if (r <= r0) continue;
    const flood = (x, z) => { const d = Math.hypot(x - w.x, z - w.z); if (d < r0 - 3 || d >= r) return -1; const a = waveAmp(w, d, t) * 2.4, h = W.H(x, z); if (h <= 0) return a; const cd = coastDist(x, z); return a * Math.max(0, 1 - cd / (a * 120)) - h; };
    let hitCoast = false;
    for (const arr of [LIFE.people, LIFE.enemies]) for (const P of arr) { if (P.st === 4 || P.hidden) continue; const f = flood(P.x, P.z); if (f > 0.9 && rnd() < clamp((f - 0.6) / 1.2, 0, 1)) { LIFE_M.kill(P); hitCoast = true; } }
    for (const v of S.vehicles) if (v.alive && !v.hidden) { if (v.d.naval) { const d = Math.hypot(v.pos.x - w.x, v.pos.z - w.z); if (d >= r0 && d < r && 2 * waveAmp(w, d, t) * shoal(depthAt(v.pos.x, v.pos.z)) > v.d.cap) { v.destroy(true); toast(v.d.name + ' rovesciata dall’onda', 'good'); } continue; } const f = flood(v.pos.x, v.pos.z); if (f > 1.2) { v.destroy(true); hitCoast = true; } }
    const from = new V3(w.x, 0, w.z);
    for (const p of COASTP) { if (p.st >= 2) continue; const f = flood(p.x, p.z); if (f > 0.7) { WORLD.floodProp(p, f, from); hitCoast = true; } }
    for (const b of COASTB) { if (b.st === 'gone' || b.st === 'sinking') continue; const f = flood(b.x, b.z); if (f > 3) { WORLD.blast(new V3(b.x, b.y + 1.6, b.z), Math.max(b.w, b.d) * 0.55, { power: clamp(f * 0.12, 0.3, 2.2) }); hitCoast = true; } }
    if (hitCoast && w.big && !w.told) { w.told = true; toast('Lo tsunami si abbatte sulla costa', 'bad', 4000); } }
}
/* ---------- avalanches and landslides: a blast on a steep snow slope or a rock face lets loose a flow that runs downhill ---------- */
function slideCheck(p, E) {
  if (S.mode !== 'play' || !S.slides) return; const e = 6, h0 = W.H(p.x, p.z); if (p.y - h0 > 6) return;
  const gx = (W.H(p.x + e, p.z) - W.H(p.x - e, p.z)) / (2 * e), gz = (W.H(p.x, p.z + e) - W.H(p.x, p.z - e)) / (2 * e), sl = Math.hypot(gx, gz), deg = Math.atan(sl) * 57.3;
  const snow = MK.soilKind(p.x, p.z) === 2 || (S.weatherNow === 'neve' && deg > 26), rock = !snow && deg > 34 && MK.soilKind(p.x, p.z) !== 1;
  if (!snow && !rock) return; const need = snow ? 27 : 34, pr = clamp((deg - need) / 14, 0, 1) * clamp(0.3 + E / 3, 0, 1) * (snow ? 1 : 0.7);
  if (rnd() > pr) return;
  const n = clamp(Math.round(4 + 3 * Math.sqrt(E)), 4, 46), m = 30 * Math.pow(E, 1.2) * (snow ? 1 : 1.6), w = 12 + 15 * Math.sqrt(E), dx = -gx / sl, dz = -gz / sl;
  const L = { snow, parts: [], t: 0, m0: m * n };
  for (let i = 0; i < n; i++) { const a = (i / (n - 1 || 1) - 0.5) * w, up = rr(-0.3, 1) * w * 0.4, x = p.x - dz * a - dx * up, z = p.z + dx * a - dz * up; L.parts.push({ x, z, vx: dx * rr(1, 4), vz: dz * rr(1, 4), m: m * rr(0.7, 1.3), m0: m, live: true, fx: 0, dmg: rr(0, 0.25), pt: rr(0, 0.5), wet: false }); }
  S.slides.push(L); const vol = Math.round(L.m0 / (snow ? 0.35 : 2)); quake(p, clamp(E * 0.1, 0.1, 1.2)); sfxBoom(camera.position.distanceTo(p), true, clamp(E * 0.6, 1, 8));
  QUEUE.push({ t: 0.8, fn: () => toast(`${snow ? 'Valanga' : 'Frana'}! Circa ${vol >= 1000 ? Math.round(vol / 1000).toLocaleString('it-IT') + '.000' : Math.max(10, Math.round(vol / 10) * 10)} m³ in movimento`, 'bad', 4500) });
}
function updateSlides(dt) {
  if (!S.slides || !S.slides.length) return; S.slidePaint = (S.slidePaint || 0) - dt;
  for (let k = S.slides.length - 1; k >= 0; k--) { const L = S.slides[k]; L.t += dt; let any = false;
    for (const q of L.parts) { if (!q.live) continue; any = true;
      const e = 4, gx = (W.H(q.x + e, q.z) - W.H(q.x - e, q.z)) / (2 * e), gz = (W.H(q.x, q.z + e) - W.H(q.x, q.z - e)) / (2 * e), sl = Math.hypot(gx, gz), cs = 1 / Math.sqrt(1 + sl * sl), sn = sl * cs, mu = L.snow ? 0.24 : 0.38;
      let v = Math.hypot(q.vx, q.vz); const dx = sl > 1e-4 ? -gx / sl : 0, dz = sl > 1e-4 ? -gz / sl : 0;
      q.vx += 9.81 * sn * dx * dt; q.vz += 9.81 * sn * dz * dt; v = Math.hypot(q.vx, q.vz);
      const fr = 9.81 * mu * cs * dt + v * v * 0.0018 * dt; if (v > 0) { const k2 = Math.max(0, v - fr) / v; q.vx *= k2; q.vz *= k2; } v = Math.hypot(q.vx, q.vz);
      q.x += q.vx * dt + rr(-0.3, 0.3); q.z += q.vz * dt + rr(-0.3, 0.3); if (L.snow && sl > 0.3) q.m = Math.min(q.m0 * 3, q.m * (1 + 0.015 * dt * v / 10));
      const g = W.H(q.x, q.z), r = 2 + 1.2 * Math.cbrt(q.m);
      if ((v < 0.6 && sl < 0.27) || L.t > 150 || Math.abs(q.x) > S.M.size / 2 - 50 || Math.abs(q.z) > S.M.size / 2 - 50) { q.live = false; if (W.paint) W.paint(q.x, q.z, r * 1.6, L.snow ? '240,244,248' : '118,110,98', 0.55); continue; }
      if (W.hasWater && g < 0) { q.live = false; addWave(q.x, q.z, Math.min(30, 0.25 * Math.pow(q.m, 0.4) * Math.sqrt(Math.max(1, v))), 4 + Math.cbrt(q.m), 20 + 2 * Math.cbrt(q.m)); WORLD.FX.splash(new V3(q.x, 0, q.z), q.m * 0.4, Math.max(6, v)); continue; }
      // powder cloud or rock dust, and boulders tumbling with a rockslide
      q.fx -= dt; if (q.fx <= 0) { q.fx = v > 8 ? 0.06 : 0.14; const big = Math.min(3, 1 + v / 20); SMK.spawn({ x: q.x + rr(-r, r) * 0.5, y: g + rr(0.5, 2.5) * big, z: q.z + rr(-r, r) * 0.5, vx: q.vx * rr(0.4, 0.8), vy: rr(1, 4) * big, vz: q.vz * rr(0.4, 0.8), life: rr(8, 18), s0: r * 0.8, s1: r * rr(3.5, 6) * big, c0: L.snow ? [0.84, 0.87, 0.92, 0.9] : [0.5, 0.46, 0.4, 0.85], c1: L.snow ? [0.93, 0.94, 0.96, 0] : [0.62, 0.58, 0.52, 0], tile: ri(0, 1), drag: 1.1, wind: 0.8, grav: -0.3 });
        if (!L.snow && rnd() < 0.35 && v > 3) { const sz = rr(0.25, 0.6) * Math.min(3, Math.cbrt(q.m) / 3); WORLD.spawnDebris(new V3(q.x, g + sz + 0.3, q.z), new V3(sz, sz * 0.8, sz), new V3(q.vx, rr(1, 4), q.vz), new V3(rr(-4, 4), rr(-4, 4), rr(-4, 4)), new THREE.Color(pick([0x6a665e, 0x7a746a, 0x5a564f]))); } }
      // what the flow hits: people, vehicles, trees, props and buildings, harder the heavier and faster it is
      q.dmg -= dt; if (q.dmg <= 0 && v > 2.5) { q.dmg = 0.25; const pw = clamp(Math.cbrt(q.m) * v / 60, 0, 3);
        for (const arr of [LIFE.people, LIFE.enemies]) for (const P of arr) { if (P.st === 4 || P.hidden) continue; if (Math.abs(P.x - q.x) < r * 1.4 && Math.abs(P.z - q.z) < r * 1.4 && Math.hypot(P.x - q.x, P.z - q.z) < r * 1.3 && rnd() < 0.9) LIFE_M.kill(P); }
        for (const vh of S.vehicles) if (vh.alive && !vh.hidden && Math.hypot(vh.pos.x - q.x, vh.pos.z - q.z) < r + 4 && q.m > 60 && v > 4) vh.destroy(true);
        if (pw > 0.25) WORLD.blast(new V3(q.x, g + 1.5, q.z), r, { power: pw, clean: true }); }
      q.pt -= dt; if (q.pt <= 0 && W.paint) { q.pt = 0.5; W.paint(q.x, q.z, r * 1.2, L.snow ? '238,242,247' : '120,112,100', 0.35); } }
    if (!any) S.slides.splice(k, 1); }
  if (S.slidePaint <= 0) { S.slidePaint = 0.5; if (W.paintFlush) W.paintFlush(); }
}
function update(dt) {
  if (S.mode === 'play' && S.info && (S.arcT = (S.arcT || 0) - dt) <= 0) { S.arcT = 0.5; aimArc(); }
  if (S.paused) return;
  const gdt = dt * S.ts; S.time += gdt;
  const M = S.M; if (S.mode === 'play') { updateDevils(gdt); updateWaves(gdt); updateSlides(gdt); }
  // keyboard aim
  const kx = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0), ky = (keys.ArrowDown || keys.KeyS ? 1 : 0) - (keys.ArrowUp || keys.KeyW ? 1 : 0);
  if (kx || ky) aim(kx * dt * 260, ky * dt * 260);

  // camera
  let fovT = baseFov();
  if (S.mode === 'menu') { S.menuT += dt; S.yaw = S.yaw0 + Math.sin(S.menuT * 0.06) * 0.35; S.pitch = (S.pitch0 || 0) + Math.sin(S.menuT * 0.045) * 0.04; }
  if (S.zoom) fovT = curScopeFov(); else if (S.mode === 'play') fovT = baseFov() / (S.zf || 1);
  let yaw = S.yaw, pitch = S.pitch;
  camera.position.copy(S.camPos);
  if (M && M.weapon === 'ballistic') {
    S.rig.rotation.y = S.yaw; S.rig.userData.pivot.rotation.x = S.pitch;
    const off = new V3(0, 1.8, 0); camera.position.copy(S.rig.position).add(off);
    if (S.phase === 'launch' && S.ballistic) {
      _v.copy(S.ballistic.p).sub(camera.position); const ty = Math.atan2(-_v.x, -_v.z), tp = Math.atan2(_v.y, Math.hypot(_v.x, _v.z));
      if (!S.camLook) S.camLook = { y: yaw, p: pitch };
      S.camLook.y += Math.atan2(Math.sin(ty - S.camLook.y), Math.cos(ty - S.camLook.y)) * Math.min(1, dt * 4); S.camLook.p += (tp - S.camLook.p) * Math.min(1, dt * 4);
      yaw = S.camLook.y; pitch = S.camLook.p; fovT = 55;
    } else if ((S.phase === 'bino' || S.phase === 'result') && S.binoT) {
      const tgt = S.binoT; yaw = Math.atan2(-(tgt.x - camera.position.x), -(tgt.z - camera.position.z)); pitch = Math.atan2(tgt.y + 120 - camera.position.y, Math.hypot(tgt.x - camera.position.x, tgt.z - camera.position.z)); fovT = 9;
    }
  }
  if (S.map && S.mode === 'play') {
    if (S.battle) { // tactical view: tilted toward the enemy like a camera on a crane, so the city keeps its height and the horizon; straight down while aiming a strike
      const tt = B && B.act === 'strike' ? 0 : 1; S.bTilt = (S.bTilt ?? tt) + (tt - (S.bTilt ?? tt)) * Math.min(1, dt * 4);
      const D = S.map.h, phT = clamp(0.6 + (D - 300) / 4000 * 0.3, 0.6, 0.92), ph = Math.PI / 2 * (1 - S.bTilt) + phT * S.bTilt; S.bPhi = ph;
      const fx = -Math.sin(S.yaw), fz = -Math.cos(S.yaw), gy = W.H(S.map.x, S.map.z), cx = S.map.x - fx * D * Math.cos(ph), cz = S.map.z - fz * D * Math.cos(ph);
      camera.position.set(cx, Math.max(gy + D * Math.sin(ph), W.H(cx, cz) + 30), cz); yaw = S.yaw; pitch = -ph + 1e-4; fovT = 50; S.shake *= 0.5;
    } else { camera.position.set(S.map.x, W.H(S.map.x, S.map.z) + S.map.h, S.map.z); yaw = S.yaw; pitch = -Math.PI / 2 + 1e-4; fovT = 50; S.shake = 0; } }
  if (S.shake > 0) { yaw += (rnd() - 0.5) * 0.02 * S.shake * (camera.fov / 70); pitch += (rnd() - 0.5) * 0.02 * S.shake * (camera.fov / 70); S.shake = Math.max(0, S.shake - dt * 1.6); }
  camera.rotation.set(pitch, yaw, 0);
  S.fov += (fovT - S.fov) * Math.min(1, dt * 16); if (Math.abs(S.fov - fovT) < 0.01) S.fov = fovT;
  if (S.fov !== lastFov) { camera.fov = S.fov; camera.updateProjectionMatrix(); lastFov = S.fov; }
  camera.updateMatrixWorld();
  SIGHT.pos.copy(camera.position); camera.getWorldDirection(SIGHT.dir); if (CINE.on) cineCamera(dt); /* from here on `camera` is what is drawn; the weapon looks through SIGHT */

  if (S.vm && !CINE.vm) { const b = S.vm.g.userData.base; S.vm.g.position.lerp(b, Math.min(1, dt * 6)); }
  if (S.vm && S.vm.rocket) { const wp = WEAPONS[S.weapon]; S.vm.rocket.visible = !S.vmShot || S.time - S.vmShot > (wp && wp.rate ? wp.rate * 0.62 : 2); } /* the rocket leaves with the shot; the next one is in the tube a little before the weapon is ready again */
  if (CINE.vm) CINE.vm.g.visible = CINE.t < CINE.lt + 1.6; else if (S.vm && S.mode === 'play') S.vm.g.visible = !CINE.on && !S.zoom && !S.map && (S.zf || 1) < 1.3;
  if (S.map) { if (S.mode !== 'play') setMap(false); else drawMapUI(); }

  if (S.mode === 'play' && M) {
    const m = M.mission;
    if (S.battle) battleUpdate(gdt);
    else if (m.ballistic) updateBallistic(dt);
    else {
      if (m.convoy) { S.spawnT -= gdt; if (S.spawnT <= 0 && S.spawned < m.total) { spawnConvoy(); S.spawnT = rr(...m.interval); } const mov = S.vehicles.filter((v) => v.alive && !v.fixed).length; if (S.spawned >= m.total && mov === 0 && S.kills < m.need && S.ammo > 0) { S.spawned = m.total - m.convoySize; S.spawnT = 3; } }
      else { S.spawnT -= gdt; const act = S.vehicles.filter((v) => v.alive && !v.fixed).length; if (S.spawnT <= 0 && S.spawned < m.total && act < m.maxActive) { spawnVehicle(); S.spawnT = rr(...m.interval); } if ((S.spawned >= m.total && act === 0 && S.kills < m.need) || (S.free && S.spawned >= m.total)) { S.spawned = m.total - 3; } }
      if (S.reload > 0 && !S.missiles.some((x) => x.alive && x instanceof TowMissile)) S.reload = Math.max(0, S.reload - gdt);
      if (S.trigger && S.reload <= 0 && S.arsenal && WEAPONS[S.weapon].auto) fire();
    }
    checkEnd(gdt);
  }
  for (const v of S.vehicles) v.update(gdt);
  S.vehicles = S.vehicles.filter((v) => !v.escaped && !(v.dead > 90));
  S.missiles = S.missiles.filter((ms) => ms.update(gdt)); if (CINE.on) cineTick(gdt);
  if (S.ballistic) S.ballistic.update(gdt);
  if (wlist && !wlist.hidden && S.mode !== 'play') wlist.hidden = true;
  for (let i = QUEUE.length - 1; i >= 0; i--) { const q = QUEUE[i]; q.t -= gdt; if (q.t <= 0) { QUEUE.splice(i, 1); q.fn(); } }
  S.strikes = S.strikes.filter((x) => x.update(gdt));
  if (S.mode === 'play') updateAllies(gdt);
  S.nades = S.nades.filter((x) => x.update(gdt));
  if (S.mode === 'play' && S.hp < 100) { S.hurtT = (S.hurtT || 0) + gdt; if (S.hurtT > 5) { S.hp = Math.min(100, S.hp + gdt * 1.2); if ((S.hpT = (S.hpT || 0) + gdt) > 1) { S.hpT = 0; hud(); } } }
  LIFE_M.update(gdt); weatherUpdate(gdt, S.zoom); lampsUpdate(gdt);
  if (S.airPending && W.group && S.M) { S.airPending = false; initAir(W.group, S.M.theme || 'arab', S.weatherNow, !!(S.M.env && S.M.env.stars)); }
  updateAir(gdt, sunDir, S.zoom, POST.vision === 0); updateTraffic(gdt);
  if (S.M) { const th = S.M.theme, k = S.weatherNow, night = !!(S.M.env && S.M.env.stars); POST.shimmer = night || k === 'pioggia' || k === 'temporale' || k === 'nebbia' || k === 'neve' ? 0 : (th === 'africa' || th === 'arab' ? 1 : th === 'siberia' || th === 'alpine' ? 0.2 : 0.45) * (k === 'nuvoloso' ? 0.4 : 1); }
  ambientHaze(gdt);
  if (WEATHER.lightning > 0) { hemi.intensity = M.env.hemiInt * (1 + WEATHER.lightning * 5); sky.material.uniforms.uSunCol && 0; } else if (M && hemi.intensity !== M.env.hemiInt && !S.lightDirty) hemi.intensity = M.env.hemiInt;
  for (let i = S.quakes.length - 1; i >= 0; i--) { const q = S.quakes[i]; q.t -= gdt; if (q.t <= 0) { S.shake = Math.max(S.shake, q.a); S.quakes.splice(i, 1); } }
  cineLate();
  WORLD.update(gdt); updateLights(CINE.on ? Math.max(gdt, dt * 0.8) : gdt); updateBig(gdt); applyHaze(); /* in slow motion a flash still fades in a moment */
  SHOCK.time.value = S.time;
  S.expo *= Math.exp(-dt * 1.4); if (M) renderer.toneMappingExposure = M.env.exposure * (CINE.on ? (CINE.st === 'impact' ? 1 - 0.78 * Math.exp(-CINE.ti * 2.6) : 1) : 1 + S.expo); ENG.ADDK.value = CINE.on && CINE.st === 'impact' ? 1 - 0.85 * Math.exp(-CINE.ti * 1.6) : 1; /* the fire itself too: its first instant would otherwise white out a long lens */ /* the film camera stops down for the flash instead of flaring white */
  cinema(dt);
  if (S.mode === 'play' && (S.hudT = (S.hudT || 0) - dt) <= 0) { S.hudT = 0.5; hud(); }

  // world
  sky.position.copy(camera.position); sky.material.uniforms.uTime.value = S.time;
  if (waterMesh) { WAKES.length = 0; for (const v of S.vehicles) if (v.d.naval && v.alive && !v.hidden && v.speed > 0.5) WAKES.push({ x: v.pos.x, z: v.pos.z, fx: Math.sin(v.heading), fz: Math.cos(v.heading), speed: v.speed, len: v.d.len, wid: v.d.wid, d: v.pos.distanceTo(camera.position) });
    if (WAKES.length > 8) { WAKES.sort((a, b) => a.d - b.d); WAKES.length = 8; } waterMesh.userData.update(S.time); }
  MK.update(gdt, S.time); SVC.update(gdt, S.time);
  LIFE.interiorOn = POST.vision === 2 || S.zoom || !!(LIFE.tagB && LIFE.tagB.length); LIFE_M.updateTagState();

  // range finder & shadows
  camera.getWorldDirection(_A);
  if (S.zoom) { S.rangeD = rangeFind(M.weapon === 'ballistic' ? 15000 : 5000); rngEl.textContent = S.rangeD ? Math.round(S.rangeD) : '----'; }
  if (CINE.on && (CINE.st === 'launch' || CINE.st === 'pro')) focusShadow(_v.copy(CINE.st === 'pro' ? camera.position : CINE.L), CINE.high ? 45 : 14); /* the shooter, his post and the gun, in sharp shadow */
  else if (CINE.on && (CINE.st === 'witness' || CINE.st === 'impact')) focusShadow(_v.copy(CINE.st === 'impact' ? CINE.I : (CINE.sub && CINE.sub.T) || CINE.I), clamp(CINE.R * 5, 60, 700));
  else if (S.map) focusShadow(_v.set(S.map.x, W.H(S.map.x, S.map.z), S.map.z), clamp(S.map.h * 0.9, 150, 1600));
  else if (S.zoom && S.rangeHit) focusShadow(S.rangeHit, clamp(S.rangeD * Math.tan(camera.fov * Math.PI / 180) * 1.5, 120, 700));
  else { const d = 700; _v.copy(camera.position).addScaledVector(_A, d); _v.y = W.H(_v.x, _v.z); focusShadow(_v, 1100); }
  if (S.map) focusFar(S.map, dt); else { _v.copy(camera.position).addScaledVector(_A, 2200); focusFar(_v, dt); }

  // HUD bits
  updateMarks();
  if (S.mode === 'play' && M.weapon !== 'ballistic') {
    const cw = S.arsenal && WEAPONS[S.weapon], flying = cw && cw.kind === 'wire' && S.missiles.some((x) => x.alive && x instanceof TowMissile), p = flying ? 1 : 1 - S.reload / ((cw && cw.rate) || 2.6);
    ring.style.strokeDashoffset = (301.6 * (1 - p)).toFixed(1); bf.classList.toggle('wait', flying || S.reload > 0 || S.ammo <= 0);
  }
  if (S.mode === 'play' && M.weapon === 'ballistic') {
    const e = S.pitch * 180 / Math.PI; degv.textContent = e.toFixed(1).replace('.', ',') + '°';
    ring.style.strokeDashoffset = S.phase === 'aim' && S.reload <= 0 ? '0' : '301.6'; bf.classList.toggle('wait', S.phase !== 'aim' || S.reload > 0 || S.ammo <= 0);
    if ((S.tableT = (S.tableT || 0) + dt) > 0.15) { S.tableT = 0; renderTable(); }
  }
}
function updateBallistic(dt) {
  S.phaseT += dt;
  if (S.phase === 'aim' && S.reload > 0) { S.reload -= dt; if (S.reload <= 0) { S.rig.userData.missile.visible = true; click(900, 0.06, 0.2); } }
  if (S.phase === 'launch' && S.phaseT > 3.2 && !CINE.on) { /* filmed: the film follows the rocket instead of the binoculars */
    S.phase = 'bino'; S.phaseT = 0; S.ts = 6; binoEl.hidden = false;
    // aim binoculars at the point the launcher was pointing to (predicted impact)
    const r = simRange(S.pitch), yaw = S.yaw; const x = S.rig.position.x - Math.sin(yaw) * r, z = S.rig.position.z - Math.cos(yaw) * r;
    S.binoT = new V3(x, W.H(x, z), z);
  }
  if (S.phase === 'result') {
    if (S.phaseT > 0.4 && S.pendingMsg) { toast(...S.pendingMsg); S.pendingMsg = null; }
    if (S.phaseT > 9) { S.phase = 'aim'; binoEl.hidden = true; S.reload = S.ammo > 0 ? 2.5 : 0; hud(); }
  }
}
const _sp = new V3(), _sr = new V3(), _v3 = new V3();
function cinema(dt) {
  // auto-focus on what is under the crosshair; telephoto = shallow depth of field
  if (!window.__G.manual && POST.probe > 0.5 && POST.probe < 19000) S.focus = POST.probe; else if (S.zoom && S.rangeD) S.focus = S.rangeD; else if ((S.focusT -= dt) <= 0) { S.focusT = 0.25; const d = rangeFind(S.M && S.M.weapon === 'ballistic' ? 14000 : 6000); S.focus = d || (S.zoom ? 9000 : 4000); }
  POST.focus += (S.focus - POST.focus) * Math.min(1, dt * 5);
  // depth of field as a lens gives it: blur grows with the difference between the reciprocals of the two distances, and with magnification.
  // Aimed at a kilometre, everything from a few hundred metres to the horizon is sharp — only what is close to the lens goes soft. (The old rule blurred above and below the aim point, like a photo of a model.)
  { const zk = Math.tan(baseFov() * Math.PI / 360) / Math.tan(camera.fov * Math.PI / 360); POST.aperture = 20 * Math.pow(zk, 1.6) / Math.max(1, POST.focus); POST.farBlur = 0; }
  POST.maxNear = S.zoom ? 9 : 1.8; POST.maxCoc = window.__noDOF || S.map ? 0 : S.zoom ? 9 : 7;
  if (CINE.on) { POST.focus = CINE.foc; POST.aperture = CINE.ap; POST.farBlur = 0; POST.maxNear = 6; POST.maxCoc = window.__noDOF ? 0 : 7; } /* the film camera focuses on the round */
  // motion blur when the view swings quickly
  { const dyaw = S.yaw - (S._py ?? S.yaw), dp = S.pitch - (S._pp ?? S.pitch); S._py = S.yaw; S._pp = S.pitch; const vf = camera.fov * Math.PI / 180, hf = 2 * Math.atan(Math.tan(vf / 2) * camera.aspect), mx = clamp(-dyaw / hf * 0.6, -0.04, 0.04), my = clamp(dp / vf * 0.6, -0.04, 0.04); POST.motion.set(mx, my); }
  // sun shafts
  _sp.copy(camera.position).addScaledVector(sunDir, 5000).project(camera); camera.getWorldDirection(_A);
  const vis = Math.max(0, _A.dot(sunDir)); POST.sun.set(_sp.x * 0.5 + 0.5, _sp.y * 0.5 + 0.5, _sp.z < 1 ? Math.pow(vis, 3) * (1 - Math.min(0.7, WORLD.STATE.haze * 0.5)) : 0);
  POST.rays = S.M && S.M.env.stars ? 0 : 0.6 * (0.15 + 0.85 * clamp((sunDir.y - 0.1) / 0.4, 0, 1)); /* a low sun is stared at all the time: its rays must not wash the picture out */
  // shockwave distortion rings on screen
  const aspect = innerWidth / innerHeight; let k = 0;
  for (let i = S.waves.length - 1; i >= 0 && k < 4; i--) {
    const w = S.waves[i], age = S.time - w.t0, r = age * w.speed; if (age > 4 || r > w.R * 4) { S.waves.splice(i, 1); continue; }
    _sp.copy(w.p).project(camera); if (_sp.z > 1) continue;
    _sr.set(1, 0, 0).applyQuaternion(camera.quaternion).multiplyScalar(r).add(w.p).project(camera);
    const ru = Math.hypot((_sr.x - _sp.x) * 0.5 * aspect, (_sr.y - _sp.y) * 0.5);
    const amp = w.amp * Math.exp(-age * 1.1) * clamp(1.5 - r / (w.R * 4), 0, 1);
    POST.waves[k++].set(_sp.x * 0.5 + 0.5, _sp.y * 0.5 + 0.5, ru, amp);
  }
  for (; k < 4; k++) POST.waves[k].set(0, 0, 0, 0);
  POST.vig = S.zoom ? 0.2 : 0.32;
}
let bfW = -1, bfH = -1, bfV = 66;
function baseFov() { if (innerWidth !== bfW || innerHeight !== bfH) { bfW = innerWidth; bfH = innerHeight; const a = bfW / bfH; bfV = a < 0.75 ? 74 : a < 1.2 ? 66 : 55; } return bfV; }

/* ======================= render loop ======================= */
let PR = Math.min(devicePixelRatio || 1, Q.pr), PRmax = PR, perfAcc = 0, perfN = 0;
function resize() { setRenderSize(innerWidth, innerHeight, PR); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); for (const w of WIRES) w.mat.uniforms.res.value.set(innerWidth, innerHeight); layoutScope(); }
addEventListener('resize', resize);
// the near shadow map is redrawn every second frame (the sun does not move and a shadow one frame late cannot be seen); the wide one only when it asks
let shF = 0;
function render() { const sm = renderer.shadowMap; sm.autoUpdate = false; sm.needsUpdate = (shF++ & 1) === 0 || sunFar.shadow.needsUpdate === true; renderFrame(S.time, S.zoom && !CINE.on); }
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (window.__G.manual) return;
  update(dt); render();
  // adaptive resolution
  perfAcc += dt; perfN++;
  if (perfAcc > 2.5) { const avg = perfAcc / perfN; perfAcc = 0; perfN = 0; if (avg > 0.028 && PR > 0.75) { PR = Math.max(0.75, PR - 0.2); resize(); } else if (avg < 0.0145 && PR < PRmax) { PR = Math.min(PRmax, PR + 0.1); resize(); } }
}
window.__G.step = (dt = 1 / 30, n = 1) => { for (let i = 0; i < n; i++) update(dt); render(); };
window.__G.tick = (dt = 1 / 30, n = 1) => { for (let i = 0; i < n; i++) update(dt); };
window.__AU = () => ALLY.units.map((u) => u.kind + ':' + (u.kind === 'squad' ? u.men.filter((m) => m.P.st !== 4).length : u.alive ? 'ok' : 'x')).join(',') + ' held ' + ALLY.held; window.__WL = WORLD.LISTS; window.__WS = WORLD.stats; window.__Q = Q; window.__THREE = THREE; window.__WORLD = WORLD; window.__explode = explode; window.__LIFE = LIFE; window.__POST = POST; window.__LM = LIFE_M;
window.__PAY = { PAY, payState, claimPending, CREDIT_PACKS }; window.__G.det = (k, p, kind) => detonateWeapon(WEAPONS[k], new V3(p.x, p.y, p.z), kind || "bld"); window.__G.selectWeapon = selectWeapon; window.__G.start = start; window.__G.endMission = endMission; window.__G.fire = fire; window.__G.setZoom = setZoom; window.__G.aim = aim; window.__G.goMenu = goMenu; window.__G.setVision = setVision; window.__SVC = SVC; window.__MK = MK; window.__LIFEgraph = LIFE_M.graph;

/* ======================= BATTAGLIA A TURNI: contro l'AI, sullo stesso telefono o online con codice stanza ======================= */
// each side: command (if it falls, you lose), two depots (resupply and heal), four infantry squads, two tanks, two APCs, an arsenal;
// 3 action points a turn: strike, attack with a unit, move, resupply at the depots, reconnaissance
const BAT = { url: 'https://bghnsvjloiplduppphxx.supabase.co/functions/v1/filoguidato-battle', maps: [['metropoli', 'Città'], ['periferia', 'Periferia'], ['porto', 'Porto'], ['industria', 'Zona industriale']], map: 'metropoli' };
const BSIDE = [{ name: 'Blu', col: '#6ab0ff', outfit: [['#5f6e52', '#56654a'], ['#4e5c44', '#55634a'], ['#33402f', '#3a4734']], tint: 0x5f6b4c }, { name: 'Rosso', col: '#ff7060', outfit: [['#8a7258', '#7e684f'], ['#6e5a44', '#76614a'], ['#45382c', '#4c3e30']], tint: 0x8c7a5e }];
// move and fire ranges are city ranges; sight is what the unit can see down a street when nothing stands in the way
const BUT = { squad: { name: 'Squadra', short: 'SQ', move: 400, range: 400, see: 500, men: 8 }, tank: { name: 'Carro', short: 'CARRO', move: 900, range: 1200, see: 450 }, apc: { name: 'Blindato', short: 'BLIND', move: 1100, range: 700, see: 550 },
  cmd: { name: 'Comando', short: 'COMANDO', move: 300, range: 0, see: 300, men: 4 }, dep: { name: 'Deposito', short: 'DEPOSITO', move: 700, range: 0, see: 250 } };
const BFIGHT = ['squad', 'tank', 'apc']; // what has to be wiped out to win
const BARS = () => ({ mortar: 10, howitzer: 6, cruise: 1, lgb: 2, fab500: 1, iskm: 1 });
const bHeavy = (w) => (WEAPONS[w] || {}).power >= 2.6; // missiles and bombs: one per turn
const BZ = { G: 150, E: 700, RR: 600 }; // the map is split in two halves along the front line: half of the strip between them, margin from the map edge, radius of a reconnaissance pass
const BROUNDS = 20;
let B = null;
const bsvg = $('#bsvg'), bhud = $('#bhud');
// ---------- the city: zones, buildings, lines of sight ----------
function battleProps(info) { // called by loadMap: pick the densest part of the city around the targets and split it in two
  const c = info.cam, lk = c.look || { x: 0, z: 0 }, L = WORLD.LISTS().BLD.filter((b) => b.st !== 'gone' && Math.hypot(b.x - lk.x, b.z - lk.z) < 1500 && b.h > 3);
  const med = (a) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };
  let cx = L.length > 30 ? med(L.map((b) => b.x)) : lk.x, cz = L.length > 30 ? med(L.map((b) => b.z)) : lk.z; const lim = S.M.size / 2 - 1200; cx = clamp(cx, -lim, lim); cz = clamp(cz, -lim, lim);
  let ax = cx - c.x, az = cz - c.z; const n = Math.hypot(ax, az) || 1; ax /= n; az /= n;
  B.zone = { cx, cz, ax, az, px: -az, pz: ax }; B.dir = { x: ax, z: az };
  info.halls = []; info.targets = []; info.portals = []; info.hq = null; info.parked = []; info.paths = info.paths || [];
}
const bLocal = (x, z) => { const Z = B.zone, dx = x - Z.cx, dz = z - Z.cz; return { a: dx * Z.ax + dz * Z.az, p: dx * Z.px + dz * Z.pz }; };
const bWorldOf = (a, p) => { const Z = B.zone; return { x: Z.cx + Z.ax * a + Z.px * p, z: Z.cz + Z.az * a + Z.pz * p }; };
const bLim = () => S.M.size / 2 - BZ.E;
function bInArea(x, z) { const L = bLim(); return Math.abs(x) <= L && Math.abs(z) <= L; }
function bInZone(s, x, z) { const l = bLocal(x, z); return bInArea(x, z) && (s === 0 ? l.a <= -BZ.G : l.a >= BZ.G); } // anywhere in your own half of the map
function bGrid() { // buildings of the playing area on a 40 m grid, for sight lines and taps
  const G = new Map(); B.blds = [];
  for (const b of WORLD.LISTS().BLD) { if (b.h <= 3.2 || !bInArea(b.x, b.z)) continue; B.blds.push(b);
    for (let gx = Math.floor(b.box.x0 / 40); gx <= Math.floor(b.box.x1 / 40); gx++) for (let gz = Math.floor(b.box.z0 / 40); gz <= Math.floor(b.box.z1 / 40); gz++) { const k = gx * 7919 + gz; let a = G.get(k); if (!a) G.set(k, (a = [])); a.push(b); } }
  B.grid = G;
}
const bStanding = (b) => b && b.st !== 'gone' && b.st !== 'sinking' && !b.box.dead && !(b.cells && b.cells.left < b.cells.alive.length * 0.35);
function bBldAt(x, z, pad = 0) { const a = B.grid.get(Math.floor(x / 40) * 7919 + Math.floor(z / 40)); if (!a) return null; for (const b of a) if (bStanding(b) && x > b.box.x0 - pad && x < b.box.x1 + pad && z > b.box.z0 - pad && z < b.box.z1 + pad) return b; return null; }
function bLOS(x0, z0, x1, z1, skipA, skipB) { // nothing standing between the two points (buildings only: rubble no longer hides anything)
  const d = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(d / 6);
  for (let i = 1; i < n; i++) { const t = i / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t, b = bBldAt(x, z); if (b && b !== skipA && b !== skipB && !(b.parentB && (b.parentB === skipA || b.parentB === skipB))) return false; }
  return true;
}
function bZoneMesh() { // a see-through sheet over the whole map, coloured by half, and the front line, both drawn over everything
  const L = bLim(), N = 140, g = new THREE.PlaneGeometry(2 * L, 2 * L, N, N).rotateX(-Math.PI / 2), pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, W.H(pos.getX(i), pos.getZ(i)) + 4);
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(pos.count * 4), 4));
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, fog: false }));
  m.renderOrder = 5; m.frustumCulled = false; W.group.add(m); B.zoneMesh = m;
  const pts = []; for (let p = -2 * L; p <= 2 * L; p += 30) { const w = bWorldOf(0, p); if (Math.abs(w.x) <= L && Math.abs(w.z) <= L) pts.push(new V3(w.x, W.H(w.x, w.z) + 6, w.z)); }
  const ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineDashedMaterial({ color: 0xffd24a, dashSize: 70, gapSize: 40, transparent: true, opacity: 0.9, depthTest: false, fog: false }));
  ln.computeLineDistances(); ln.renderOrder = 6; ln.frustumCulled = false; W.group.add(ln); B.frontLine = ln;
}
function bZoneColors() { // deployment: your half in your colour, the other one dark; battle: only a faint hint of where the front is
  const m = B && B.zoneMesh; if (!m) return; const v = bView(), dep = !bFighting(), pos = m.geometry.attributes.position, col = m.geometry.attributes.color, mine = new THREE.Color(BSIDE[v].col);
  for (let i = 0; i < pos.count; i++) { const a = bLocal(pos.getX(i), pos.getZ(i)).a, own = v === 0 ? a <= -BZ.G : a >= BZ.G, foe = v === 0 ? a >= BZ.G : a <= -BZ.G;
    if (own) col.setXYZW(i, mine.r, mine.g, mine.b, dep ? 0.2 : 0.04); else if (foe) col.setXYZW(i, 0.05, 0.02, 0.02, dep ? 0.32 : 0); else col.setXYZW(i, 1, 0.82, 0.29, dep ? 0.25 : 0); }
  col.needsUpdate = true;
}
function bFocus(x, z, h) { if (B && S.map) B.cam = { x, z, h: clamp(h, 300, 2600) }; } // the camera glides to where something happens
// ---------- units ----------
function bUnits() {
  B.units = [];
  for (let s = 0; s < 2; s++) { let k = 0; const add = (kind, n) => { for (let i = 0; i < n; i++) B.units.push({ id: s + kind + i, side: s, kind, n: i + 1, placed: false, bld: null, rev: -1, moved: false, shot: false, anim: null, x: 0, z: 0, men: BUT[kind].men ? [] : null, veh: null, k: k++ }); };
    add('squad', 5); add('tank', 2); add('apc', 2); add('cmd', 1); add('dep', 1); }
}
const bAlive = (u) => (!u.placed ? true : u.men ? u.men.filter((P) => P.st !== 4).length >= (u.kind === 'squad' ? 3 : 1) : !!(u.veh && u.veh.alive)); // a squad down to two men is finished: they pull back out of the fight
const bCount = (u) => (!u.placed ? (u.men ? BUT[u.kind].men : 1) : u.men ? u.men.filter((P) => P.st !== 4).length : u.veh && u.veh.alive ? 1 : 0);
function bPos(u) { if (!u.placed) return u; if (u.veh) { u.x = u.veh.pos.x; u.z = u.veh.pos.z; return u; } if (u.bld) { u.x = u.bld.x; u.z = u.bld.z; return u; } let n = 0, x = 0, z = 0; for (const P of u.men) if (P.st !== 4) { x += P.x; z += P.z; n++; } if (n) { u.x = x / n; u.z = z / n; } return u; }
const bCmd = (s) => B.units.find((u) => u.side === s && u.kind === 'cmd');
const bDep = (s) => B.units.find((u) => u.side === s && u.kind === 'dep');
const bAP = (s) => (bAlive(bCmd(s)) ? 3 : 2);
const bView = () => (B.mode === 'hot' ? B.side : B.me);
const myTurn = () => B && !B.over && (B.mode === 'hot' || B.side === B.me) && !B.replaying;
const bFighting = () => B.turn >= 2;
const bRound = () => Math.floor((B.turn - 2) / 2) + 1;
function bSpawnMen(u, x, z, n) { // a squad (or the command staff) appears at x, z
  const yaw = Math.atan2(B.dir.x * (u.side ? -1 : 1), B.dir.z * (u.side ? -1 : 1));
  for (let k = 0; k < n; k++) { const ox = ((k % 4) - 1.5) * 7, oz = Math.floor(k / 4) * 7, P = LIFE_M.spawnAlly(x + ox, z + oz, yaw, BSIDE[u.side].outfit); if (P) { P.bside = u.side; P.dug = true; P.bagCover = true; u.men.push(P); } }
}
function bSetIn(u, b) { // into a building: the men disappear inside it, the walls take the hits now
  u.bld = b; for (const P of u.men) { if (P.st === 4) continue; if (P.st !== 6) P._bst = P.st; LIFE_M.moveCrew(P, b.x + rr(-0.3, 0.3) * b.w, b.z + rr(-0.3, 0.3) * b.d, 0, false, 0); P.st = 6; LIFE_M.hidePerson(P, true); }
}
function bSetOut(u, x, z) { // out in the street, in cover behind whatever is there
  u.bld = null; const yaw = u.yaw || 0, fx = Math.sin(yaw), fz = Math.cos(yaw);
  u.men.forEach((P, k) => { if (P.st === 4) return; if (P.st === 6) P.st = P._bst || 0; const ox = ((k % 4) - 1.5) * 7, oz = Math.floor(k / 4) * 7; LIFE_M.moveCrew(P, x + fz * ox - fx * oz, z - fx * ox - fz * oz, yaw, false, 0); LIFE_M.hidePerson(P, false); });
}
function bPlace(u, x, z, b) { // put a unit at x, z (inside b for men); creates it the first time
  const first = !u.placed; u.placed = true; u.x = x; u.z = z;
  if (u.men) { if (first) bSpawnMen(u, x, z, BUT[u.kind].men); if (b) bSetIn(u, b); else bSetOut(u, x, z); }
  else { const yaw = Math.atan2(B.dir.x * (u.side ? -1 : 1), B.dir.z * (u.side ? -1 : 1));
    if (first) { const v = new Veh(u.kind === 'dep' ? 'truck' : u.kind, null, 0, 0, { x, z, ry: yaw }); v.bside = u.side; v.unit = u; const tc = new THREE.Color(BSIDE[u.side].tint); v.obj.traverse((m) => { if (m.isMesh && m.material && m.material.color && !Object.values(MAT).includes(m.material)) { m.material = m.material.clone(); m.material.color.lerp(tc, 0.35); } });
      const bb = new THREE.Box3().setFromObject(v.obj), pn = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.06, 1.4), new THREE.MeshStandardMaterial({ color: BSIDE[u.side].col, emissive: BSIDE[u.side].col, emissiveIntensity: 0.25, roughness: 0.7 })); pn.position.set(0, bb.max.y - v.obj.position.y + 0.04, 0); v.obj.add(pn); // air recognition panel
      S.vehicles.push(v); u.veh = v; }
    else u.veh.placeAt(x, z); }
}
function bCanStand(u, x, z, s) { // where a unit may be put or sent: returns { b } or a reason
  if (!bInArea(x, z)) return { err: 'Fuori dal campo di battaglia' };
  if (s !== undefined && !bInZone(s, x, z)) return { err: 'Fuori dalla tua zona di schieramento' };
  if (W.hasWater && W.H(x, z) < 0.5) return { err: 'Lì c’è acqua' };
  const b = bBldAt(x, z, u.men ? 0 : 3.5);
  if (b && !u.men) return { err: (u.kind === 'dep' ? 'Il camion' : 'I mezzi') + ' vanno in strada, non dentro i palazzi' };
  if (b) { const o = B.units.find((v) => v !== u && v.placed && bAlive(v) && v.bld === b); if (o && o.side === u.side) return { err: 'In quel palazzo c’è già una tua unità' }; if (o) return { b, foe: o }; }
  return { b };
}
// ---------- what each side can see ----------
function bSees(s, u) {
  if (u.side === s) return true; if (!u.placed || !bAlive(u)) return false;
  if (u.rev >= B.turn && B.side === s) return true; // it fired: the muzzle flashes gave it away
  if (B.rv[s] && B.rv[s].turn === B.turn && B.rv[s].ids.includes(u.id)) return true; // seen by the reconnaissance flight this turn
  bPos(u);
  for (const o of B.units) { if (o.side !== s || !o.placed || !bAlive(o)) continue; bPos(o); const d = Math.hypot(o.x - u.x, o.z - u.z);
    if (u.bld) { if (d < 140) return true; continue; } // men inside a building: only found by walking up close
    if (d < BUT[o.kind].see && bLOS(o.x, o.z, u.x, u.z, o.bld, null)) return true; }
  return false;
}
function bApplyVis() {
  const v = bView();
  for (const s of [0, 1]) for (const u of B.units) { if (u.side === s || !u.placed) continue; const al = bAlive(u);
    if (al && bSees(s, u)) { bPos(u); B.seen[s][u.id] = { x: u.x, z: u.z, t: B.turn, k: u.kind, b: !!u.bld }; } else if (!al && B.seen[s][u.id] && u.vis0 === s) delete B.seen[s][u.id]; }
  for (const u of B.units) { if (!u.placed) continue; const vis = u.side === v || bSees(v, u) || !bAlive(u); u.vis = vis; if (vis && u.side !== v) u.vis0 = v;
    if (u.men) for (const P of u.men) if (P.st !== 4) LIFE_M.hidePerson(P, !!u.bld || !vis || !bAlive(u)); if (u.veh) u.veh.obj.visible = vis; }
}
const _brc = new THREE.Raycaster();
function bToWorld(sx, sy) { // where on the ground the finger is: march along the ray until it goes under the terrain
  camera.updateMatrixWorld(); _brc.setFromCamera({ x: sx / innerWidth * 2 - 1, y: -(sy / innerHeight) * 2 + 1 }, camera); const o = _brc.ray.origin, d = _brc.ray.direction;
  let t = 0, st = 15, prev = 0; for (let i = 0; i < 900; i++) { const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t; if (y <= W.H(x, z)) { let a = prev, b = t; for (let k = 0; k < 10; k++) { const m = (a + b) / 2; if (o.y + d.y * m <= W.H(o.x + d.x * m, o.z + d.z * m)) b = m; else a = m; } return { x: o.x + d.x * b, z: o.z + d.z * b }; } prev = t; t += st; st = Math.min(120, st * 1.03); if (t > 30000) break; }
  const k = d.y < -1e-3 ? (W.H(S.map.x, S.map.z) - o.y) / d.y : 3000; return { x: o.x + d.x * k, z: o.z + d.z * k }; }
function bScreen(x, z) { _mp.set(x, W.H(x, z), z).project(camera); return [(_mp.x * 0.5 + 0.5) * innerWidth, (-_mp.y * 0.5 + 0.5) * innerHeight, _mp.z]; }
// ---------- start, end, menu ----------
function battleSetup() { menuEl.hidden = true; $('#bsetup').hidden = false; $('#bstatus').textContent = ''; if (!BAT.maps.some(([k]) => k === BAT.map)) BAT.map = BAT.maps[0][0]; $('#bmaps').innerHTML = BAT.maps.map(([k, n]) => `<button data-k="${k}" class="${BAT.map === k ? 'on' : ''}">${n}</button>`).join(''); }
$('#tobattle').addEventListener('click', () => { auInit(); battleSetup(); });
/* ----- custom maps: the player's own battlefield, new every time ----- */
const CDEF = { region: 'euro', terrain: 'colline', water: 'fiume', build: 2, veg: 2, enemies: 1, vehicles: 1, civ: 2, depot: 1, mode: 'missione' };
let CP = (() => { try { return Object.assign({}, CDEF, JSON.parse(localStorage.getItem('filoguidato.custom') || '{}')); } catch (e) { return Object.assign({}, CDEF); } })();
const CROWS = [
  ['region', 'Regione del mondo', Object.entries(REGIONS).map(([k, r]) => [k, r.name])],
  ['terrain', 'Terreno', [['piana', 'Pianura'], ['colline', 'Colline'], ['montagne', 'Montagne']]],
  ['water', 'Acqua', [['none', 'Nessuna'], ['fiume', 'Fiume'], ['lago', 'Lago'], ['costa', 'Mare']]],
  ['build', 'Edifici', [[0, 'Nessuno'], [1, 'Villaggi'], [2, 'Cittadina'], [3, 'Città'], [4, 'Metropoli']]],
  ['veg', 'Vegetazione', [[0, 'Brulla'], [1, 'Scarsa'], [2, 'Normale'], [3, 'Fitta'], [4, 'Foresta']]],
  ['enemies', 'Nemici a piedi', [[0, 'Nessuno'], [1, 'Pochi'], [2, 'Molti'], [3, 'Moltissimi']]],
  ['vehicles', 'Mezzi nemici', [[0, 'Nessuno'], [1, 'Pochi'], [2, 'Molti'], [3, 'Moltissimi']]],
  ['civ', 'Civili', [[0, 'Nessuno'], [1, 'Pochi'], [2, 'Normali'], [3, 'Molti']]],
  ['depot', 'Deposito di munizioni', [[1, 'Sì'], [0, 'No']]],
  ['mode', 'Modalità', [['missione', 'Missione con obiettivi'], ['libera', 'Libera, tutte le armi']]],
];
function renderCustom() {
  $('#cform').innerHTML = CROWS.map(([k, lab, opts]) => `<div class="optrow"><span>${lab}</span><div class="chips">${opts.map(([v, n]) => `<button data-k="${k}" data-v="${v}" class="${String(CP[k]) === String(v) ? 'on' : ''}">${n}</button>`).join('')}</div></div>`).join('');
  $('#cagain').hidden = !CP.seed; $('#cseed').textContent = CP.seed ? `Ultima mappa: codice ${CP.seed}. Meteo e ora si scelgono nel menu principale.` : 'Meteo e ora si scelgono nel menu principale.';
}
function startCustom(again) {
  if (!again || !CP.seed) CP.seed = 1 + Math.floor(Math.random() * 99998); try { localStorage.setItem('filoguidato.custom', JSON.stringify(CP)); } catch (e) {}
  const P = Object.assign({}, CP, { build: +CP.build, veg: +CP.veg, enemies: +CP.enemies, vehicles: +CP.vehicles, civ: +CP.civ, depot: +CP.depot }); ALLMAPS.custom = customMap(P);
  const noObj = !P.enemies && !P.vehicles && !P.depot; $('#custom').hidden = true; start('custom', P.mode === 'libera' || noObj);
}
$('#tocustom').addEventListener('click', () => { auInit(); renderCustom(); menuEl.hidden = true; $('#custom').hidden = false; });
$('#cform').addEventListener('click', (e) => { const b = e.target.closest('button[data-k]'); if (!b) return; const k = b.dataset.k, v = b.dataset.v; CP[k] = /^\d+$/.test(v) ? +v : v; renderCustom(); });
$('#cgo').addEventListener('click', () => startCustom(false)); $('#cagain').addEventListener('click', () => startCustom(true));
$('#cback').addEventListener('click', () => { $('#custom').hidden = true; menuEl.hidden = false; });
window.__CM = (P, free) => { ALLMAPS.custom = customMap(Object.assign({}, CDEF, P)); start('custom', !!free); };
$('#bback').addEventListener('click', () => { BAT.poll = null; $('#bsetup').hidden = true; menuEl.hidden = false; });
$('#bmaps').addEventListener('click', (e) => { const b = e.target.closest('button[data-k]'); if (b) { BAT.map = b.dataset.k; battleSetup(); } });
async function bApi(op, body) { const r = await fetch(BAT.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ op }, body)) }); const j = await r.json().catch(() => ({ error: 'rete' })); if (!r.ok) throw new Error(j.error || 'errore'); return j; }
$('#bsetup').addEventListener('click', async (e) => { const b = e.target.closest('button[data-bm]'); if (!b) return; const m = b.dataset.bm, st = $('#bstatus');
  if (m === 'ai' || m === 'hot') return startBattle({ mode: m, map: BAT.map, seed: Math.floor(rnd() * 1e6), me: 0 });
  try {
    if (m === 'host') { st.textContent = 'Creo la partita…'; const r = await bApi('create', { map: BAT.map }); BAT.room = r; st.innerHTML = `Codice partita: <b style="font-size:26px;letter-spacing:3px;color:#ffd24a">${r.code}</b><br>Mandalo al tuo avversario: la partita parte quando entra. Tu sei Blu: schieri e muovi per primo.`;
      const tick = async () => { if (BAT.room !== r || $('#bsetup').hidden) return; try { const s = await bApi('state', { code: r.code, token: r.token }); if (s.joined) { startBattle({ mode: 'online', map: r.map, seed: r.seed, me: 0, code: r.code, token: r.token }); return; } } catch (er) { /* retry */ } BAT.poll = setTimeout(tick, 2500); }; tick(); }
    if (m === 'join') { const code = ($('#bcode').value || '').trim().toUpperCase(); if (code.length !== 6) { st.textContent = 'Il codice ha 6 caratteri'; return; } st.textContent = 'Entro…'; const r = await bApi('join', { code }); startBattle({ mode: 'online', map: r.map, seed: r.seed, me: 1, code: r.code, token: r.token }); }
  } catch (er) { st.textContent = er.message === 'no room' ? 'Partita non trovata' : er.message === 'full' ? 'La partita è già piena' : er.message === 'bad map' ? 'Mappa non disponibile online' : 'Connessione non riuscita: ' + er.message; } });
function startBattle(o) {
  clearTimeout(BAT.poll); $('#bsetup').hidden = true; menuEl.hidden = true; endEl.hidden = true; auInit(); showLoad(true); S.mode = 'loading';
  B = { mode: o.mode, map: o.map, seed: o.seed, me: o.me, code: o.code, token: o.token, turn: 0, side: 0, ap: 0, ars: [BARS(), BARS()], rc: [{ air: 4, sat: 1 }, { air: 4, sat: 1 }], radioT: [-1, -1], rmode: 'air', rv: [null, null], seen: [{}, {}], mark: [null, null], news: [[], []], hits: [0, 0], act: null, sel: null, busy: 0, log: [], over: false, aiT: 0, replaying: false, lost: [0, 0] };
  S.battle = B; S.free = true;
  setTimeout(() => {
    loadMap(o.map); S.dirty = true; showLoad(false); bGrid(); bUnits(); bZoneMesh();
    Object.assign(S, { mode: 'play', score: 0, kills: 0, esc: 0, shots: 0, hits: 0, spawned: 0, spawnT: 1e9, reload: 0, endT: -1, ts: 1, paused: false, bores: [], hp: 100 });
    S.arsenal = B.ars[0]; S.weapon = 'mortar'; S.issue = {}; hudEl.hidden = true; $('#brief').hidden = true; setZoom(false);
    bhud.hidden = false; setMap(true); bHome(); bZoneColors(); bApplyVis(); bRender();
    if (B.mode === 'online' && B.me === 1) bWait(); else bStartTurn();
  }, 30);
}
function battleClose() { if (!B) return; clearTimeout(BAT.poll); B = null; S.battle = null; bhud.hidden = true; $('#bpass').hidden = true; mapUI.hidden = true; $('#bact').className = ''; }
function bHome() { const s = bView(), f = s === 0 ? 1 : -1, dep = !bFighting(), c = bWorldOf(-f * (dep ? 700 : 250), 0), L = bLim(); B.cam = null; S.yaw = Math.atan2(-B.dir.x * f, -B.dir.z * f); S.map.x = clamp(c.x, -L, L); S.map.z = clamp(c.z, -L, L); S.map.h = dep ? 2300 : 1900; bZoneColors(); } // your side at the bottom, the front line above it
function bOver(win, why) { B.over = true; const me = bView(), t = win < 0 ? 'Pareggio' : B.mode === 'hot' ? `Vince ${BSIDE[win].name}` : win === me ? 'Vittoria' : 'Sconfitta';
  QUEUE.push({ t: 2.5, fn: () => bPass(t, why, [['Nuova battaglia', () => { $('#bpass').hidden = true; battleClose(); goMenu(); setTimeout(battleSetup, 200); }], ['Menu', () => { $('#bpass').hidden = true; battleClose(); goMenu(); }]]) }); bRender(); }
const bStrength = (s) => B.units.filter((u) => u.side === s && BFIGHT.includes(u.kind) && bAlive(u)).reduce((a, u) => a + (u.kind === 'tank' ? 6 : u.kind === 'apc' ? 4 : bCount(u)), 0);
function bCheckWin() {
  if (B.over) return true; if (!bFighting()) return false;
  const left = [0, 1].map((s) => B.units.filter((u) => u.side === s && BFIGHT.includes(u.kind) && bAlive(u)).length);
  if (!left[0] || !left[1]) { const w = left[0] ? 0 : left[1] ? 1 : -1; bOver(w, w < 0 ? 'Le due forze si sono annientate a vicenda.' : `Tutte le squadre e i mezzi di ${BSIDE[1 - w].name} sono stati eliminati al turno ${bRound()}.`); return true; }
  if (B.turn >= 2 + BROUNDS * 2) { const a = bStrength(0), b = bStrength(1), w = a > b ? 0 : b > a ? 1 : -1; bOver(w, `Tempo scaduto dopo ${BROUNDS} turni. Forze rimaste: Blu ${a}, Rosso ${b} (un uomo vale 1, un blindato 4, un carro 6).`); return true; }
  return false;
}
function bPass(t, m, btns) { $('#bwl').hidden = true; $('#bpt').textContent = t; $('#bpm').textContent = m; const box = $('#bpb'); box.innerHTML = ''; for (const [n, fn] of btns) { const b = document.createElement('button'); b.className = 'btn'; b.textContent = n; b.onclick = fn; box.appendChild(b); } $('#bpass').hidden = false; }
// ---------- turns ----------
function bStartTurn() {
  B.ap = bFighting() ? bAP(B.side) : 0; B.heavyUsed = false; B.rmode = 'air';
  if (bFighting() && bRound() > 1) { const R = B.rc[B.side], r = bRound() - 1; if (r % 3 === 0 && R.air < 6) R.air++; if (r % 6 === 0 && R.sat < 2) R.sat++; } /* reconnaissance comes back over time */
  B.act = null; B.sel = null; B.log = []; $('#bwl').hidden = true; mapUI.hidden = true; for (const u of B.units) if (u.side === B.side) { u.moved = false; u.shot = false; }
  S.arsenal = B.ars[B.side]; if (!S.arsenal[S.weapon]) S.weapon = Object.keys(S.arsenal).find((k) => S.arsenal[k] > 0) || 'mortar';
  if (B.mode === 'ai' && B.side === 1) { if (!bFighting()) { bAutoDeploy(1); B.log.push({ t: 'deploy', u: bDeployList(1) }); QUEUE.push({ t: 0.6, fn: () => bEndTurn() }); } else B.aiT = 0.8; bApplyVis(); bRender(); return; }
  if (bFighting()) bHear(B.side); bZoneColors(); bApplyVis(); if (!bFighting()) B.sel = B.units.find((u) => u.side === B.side && !u.placed) || null;
  const deploy = !bFighting(), title = deploy ? `Schieramento ${BSIDE[B.side].name}` : `Turno ${bRound()} · ${BSIDE[B.side].name}`, news = deploy || bRound() === 1 ? '' : bSummary(B.side);
  if (B.mode === 'hot') bPass(title, deploy ? 'Passa il telefono a ' + BSIDE[B.side].name + ': l’altro non deve guardare. Nascondi le tue unità nella tua metà della mappa.' : 'Passa il telefono a ' + BSIDE[B.side].name + '. L’altro non deve guardare.', [['Inizia', () => { $('#bpass').hidden = true; bApplyVis(); bHome(); bRender(); if (!deploy) bTurnNews(news); }]]);
  else if (B.side === bView()) { if (deploy) bPass('Schieramento', 'La mappa è divisa in due dalla linea del fronte: la tua metà è quella azzurra, in basso, e puoi mettere le unità dove vuoi lì dentro. Scegli un’unità nei pulsanti in basso e tocca la mappa (allontana con − per vedere tutta la tua metà). Fanteria e comando possono entrare nei palazzi: lì sono quasi invisibili e i muri li proteggono, ma se il palazzo crolla ci restano sotto. Carri, blindati e il camion del deposito vanno in strada: dietro i palazzi non si vedono. Automatico nasconde tutto per te. Il pulsante ? spiega le regole.', [['Schiera', () => { $('#bpass').hidden = true; bRender(); }]]); else bTurnNews(news); }
  bHome(); bRender();
}
function bEndTurn() {
  if (!B || B.over || B.busy) return; const prev = B.side;
  if (!bFighting() && B.side === bView() && B.units.some((u) => u.side === prev && !u.placed)) { toast('Prima piazza tutte le unità (o usa Automatico)', 'bad'); return; }
  if (!bFighting() && !B.log.some((a) => a.t === 'deploy')) B.log.push({ t: 'deploy', u: bDeployList(prev) });
  bMark(prev);
  if (B.mode === 'online' && prev === B.me) { const payload = { actions: B.log, snap: bSnap() }, t = B.turn; B.turn++; B.side = 1 - B.side; bApplyVis(); bRender(); bApi('turn', { code: B.code, token: B.token, turn: t, payload }).then(() => bWait()).catch(() => { toast('Invio del turno non riuscito: riprovo', 'bad', 3000); B.turn = t; B.side = prev; setTimeout(bEndTurn, 3000); }); return; }
  B.turn++; B.side = 1 - B.side; if (!bCheckWin()) bStartTurn();
}
function bWait() { // online: wait for the other player's turn, then replay it and take over
  bRender(); const want = B.turn;
  const tick = async () => { if (!B || B.over) return; try { const s = await bApi('state', { code: B.code, token: B.token }); if (s.turn > want && s.data) { await bReplay(s.data); if (!B) return; B.turn = s.turn; B.side = B.turn % 2; if (!bCheckWin()) bStartTurn(); return; } } catch (er) { /* retry */ } BAT.poll = setTimeout(tick, 2500); };
  BAT.poll = setTimeout(tick, 1200);
}
const bBI = (b) => (b ? WORLD.LISTS().BLD.indexOf(b) : -1);
function bDeployList(s) { return B.units.filter((u) => u.side === s).map((u) => { bPos(u); return { id: u.id, x: Math.round(u.x), z: Math.round(u.z), b: bBI(u.bld) }; }); }
function bSnap() { const L = WORLD.LISTS().BLD; return { u: B.units.map((u) => ({ id: u.id, p: u.placed ? 1 : 0, a: !u.placed ? [] : u.men ? u.men.map((P) => (P.st !== 4 ? 1 : 0)) : [u.veh.alive ? 1 : 0], x: Math.round(bPos(u).x), z: Math.round(u.z), b: bBI(u.bld), r: u.rev })), gone: B.blds.filter((b) => !bStanding(b)).map((b) => L.indexOf(b)), ars: B.ars, rc: B.rc }; }
async function bReplay(d) {
  B.replaying = true; const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), L = WORLD.LISTS().BLD;
  for (const a of d.actions || []) { if (!B) return;
    if (a.t === 'deploy') { for (const r of a.u) { const u = B.units.find((x) => x.id === r.id); if (u) bPlace(u, r.x, r.z, r.b >= 0 ? L[r.b] : null); } bApplyVis(); }
    if (a.t === 'move') { const u = B.units.find((x) => x.id === a.id); if (u && bAlive(u)) { bMoveTo(u, a.x, a.z, a.b >= 0 ? L[a.b] : null); bApplyVis(); if (u.vis) bFocus(a.x, a.z, 700); } await sleep(1800); }
    if (a.t === 'strike') { bFireStrike(a.w, a.x, a.z, a.s, true); bFocus(a.x, a.z, 900); for (let i = 0; i < 60 && S.strikes.some((x) => x.alive); i++) await sleep(500); await sleep(800); }
    if (a.t === 'attack') { const u = B.units.find((x) => x.id === a.id), tg = a.tid ? B.units.find((x) => x.id === a.tid) : null; if (u && tg) { bAttackFx(u, tg); bFocus((bPos(u).x + bPos(tg).x) / 2, (u.z + tg.z) / 2, 900); } if (u && a.bi >= 0) bShootFx(u, L[a.bi]); await sleep(1600); }
    if (a.t === 'supply') { toast('L’avversario si rifornisce al deposito', '', 2000); await sleep(800); }
    if (a.t === 'recon' && (!a.k || a.k === 'air')) { bReconNews(B.me, a.x, a.z); B.rvPing = { x: a.x, z: a.z, t: 2.5, r: BZ.RR }; await sleep(1200); } }
  for (let i = 0; i < 90 && S.strikes.some((x) => x.alive); i++) await sleep(500); // let the last rounds land, then take the other player's result as the truth
  await sleep(1500); if (!B) return; bReconcile(d.snap); B.replaying = false; const t = B.turn; setTimeout(() => { if (B && B.turn === t && !B.log.length && B.busy <= 0) { bReconcile(d.snap); bApplyVis(); bRender(); } }, 3000); // once more for late debris, unless we have already started playing
}
function bReconcile(sn) { if (!sn) return; const L = WORLD.LISTS().BLD;
  for (const i of sn.gone || []) { const b = L[i]; if (b && bStanding(b)) try { WORLD.ruinBuilding(b, 1); } catch (e) { /* keep going */ } }
  for (const r of sn.u) { const u = B.units.find((x) => x.id === r.id); if (!u || !r.p) continue; const b = r.b >= 0 ? L[r.b] : null; if (!u.placed) bPlace(u, r.x, r.z, b); u.rev = r.r ?? u.rev;
    if (u.men) { r.a.forEach((al, i) => { const P = u.men[i]; if (!P) return; if (!al && P.st !== 4) LIFE_M.kill(P); else if (al && P.st === 4) { const Q = LIFE_M.spawnAlly(r.x + rr(-6, 6), r.z + rr(-6, 6), 0, BSIDE[u.side].outfit); if (Q) { Q.bside = u.side; Q.dug = true; Q.bagCover = true; u.men[i] = Q; } } });
      if (b !== u.bld || (!b && Math.hypot(bPos(u).x - r.x, u.z - r.z) > 15)) { if (b) bSetIn(u, b); else bSetOut(u, r.x, r.z); } }
    else { if (!r.a[0] && u.veh.alive) u.veh.destroy(true); if (u.veh.alive && Math.hypot(u.veh.pos.x - r.x, u.veh.pos.z - r.z) > 15) u.veh.placeAt(r.x, r.z); } }
  B.ars = sn.ars; if (sn.rc) B.rc = sn.rc; S.arsenal = B.ars[B.side];
}
// ---------- what you learn about the other side's turn ----------
function bNews(s, m) { if (B && B.news[s] && !B.news[s].includes(m)) B.news[s].push(m); }
function bReconNews(s, x, z) { const near = B.units.some((u) => u.side === s && u.placed && bAlive(u) && Math.hypot(bPos(u).x - x, u.z - z) < BZ.RR); bNews(s, near ? 'Un aereo da ricognizione nemico è passato sopra alcune tue unità: il nemico potrebbe averle viste' : 'Un aereo da ricognizione nemico ha sorvolato la mappa, lontano dalle tue unità'); }
function bMark(s) { const U = B.units.filter((u) => u.side === s); B.mark[s] = { c: U.map((u) => bCount(u)), a: U.map((u) => bAlive(u)), t: B.turn }; B.news[s] = []; B.hits[s] = 0; }
function bHear(s) { // anything within 400 m of your units is heard or glimpsed; engines that moved are heard up to 700 m, men moving in the open up to 300 m: you get a rough position
  let n = 0; for (const u of B.units) { if (u.side === s || !u.placed || !bAlive(u)) continue; bPos(u); const moved = u.mvT === B.turn - 1;
    const d = Math.min(...B.units.filter((o) => o.side === s && o.placed && bAlive(o)).map((o) => Math.hypot(bPos(o).x - u.x, o.z - u.z)), 1e9);
    if (d < 400 || (moved && d < (u.veh ? 700 : u.mvOpen ? 300 : 0))) { B.seen[s][u.id] = { x: u.x + rr(-40, 40), z: u.z + rr(-40, 40), t: B.turn - 1, k: u.kind, b: !!u.bld, h: 1 }; n++; } }
  B.heard = B.heard || [0, 0]; B.heard[s] = n;
}
function bSummary(s) { // only what this side could see or hear
  const k = B.mark[s]; if (!k) return ''; const L = [...B.news[s]], U = B.units.filter((u) => u.side === s);
  if (B.hits[s]) L.unshift(`Sono caduti ${B.hits[s]} ${B.hits[s] === 1 ? 'colpo' : 'colpi'} d’artiglieria o missili nemici`);
  U.forEach((u, i) => { if (k.a[i] && !bAlive(u)) L.push(`${bLabel(u)} ${u.kind === 'squad' ? 'è stata eliminata' : 'è stato distrutto'}`); else { const d = k.c[i] - bCount(u); if (d > 0) L.push(`${bLabel(u)}: ${d} ${d === 1 ? 'caduto' : 'caduti'}`); } });
  const G = Object.values(B.seen[s]).filter((g) => g.t > k.t), nh = G.filter((g) => g.h).length, ns = G.length - nh;
  if (ns) L.push(`Le tue unità hanno visto ${ns} ${ns === 1 ? 'unità nemica' : 'unità nemiche'}: le trovi sulla mappa (i segni ? sono le ultime posizioni viste)`);
  if (nh) L.push(`Hai sentito o intravisto ${nh} ${nh === 1 ? 'unità nemica' : 'unità nemiche'} vicino alle tue: segnate con ? sulla mappa, la posizione è approssimativa`);
  return L.length ? L.map((x) => '• ' + x).join('\n') : 'Nessun nemico visto, nessuna perdita: il nemico si è mosso dove le tue unità non vedono.';
}
function bTurnNews(news) { bPass(`Turno ${bRound()} · tocca a te`, (news ? 'Nel turno nemico:\n' + news + '\n\n' : '') + `Hai ${B.ap} azioni. Ogni unità può muoversi una volta e sparare una volta per turno.`, [['Gioca', () => { $('#bpass').hidden = true; bRender(); }]]); }
const BRULES = `• Si gioca a turni alterni. Nel tuo turno hai 3 azioni (2 se perdi il comando): ogni mossa, attacco, colpo, rifornimento o ricognizione ne costa una. Poi premi Fine turno.
• Muovi: tocca Muovi, poi una tua unità, poi la destinazione dentro il cerchio. Fanteria e comando entrano in un palazzo toccandolo: dentro sono quasi invisibili e i muri li proteggono, ma se crolla ci restano sotto.
• Attacca: tocca Attacca, poi una tua unità, poi un nemico visibile in linea di tiro. Carri e blindati possono sparare anche su un palazzo sospetto. Chi spara si scopre per il turno successivo.
• Colpo: artiglieria, bombe e missili su qualunque punto della mappa, anche alla cieca. Non ti scopre. Un solo colpo pesante per turno. Contro l’AI, in “Acquista” compri munizioni di tutte le armi d’attacco del gioco con i tuoi crediti, quando vuoi nel tuo turno, senza spendere azioni.
• Ricognizione, 4 modi (1 azione ciascuno): aereo (tocchi la zona, cerchio di 600 m: nemici in strada e 3 su 10 nei palazzi; 4 all’inizio, +1 ogni 3 turni, serve il comando); satellite (tutti i mezzi nemici della mappa; 1, +1 ogni 6 turni); intercettazioni radio (posizione approssimativa di 3 unità, una volta per turno, serve il comando); pattuglia (una tua squadra perlustra 350 m intorno, palazzi compresi, ma non spara e può farsi notare).
• Rifornisci: le squadre entro 500 m dal deposito recuperano fino a 3 uomini, l’artiglieria si ricarica.
• Il nemico lo vedi solo quando una tua unità ha la visuale libera (i palazzi la bloccano), quando ti spara o con la ricognizione. Chi è entro 400 m dalle tue unità viene sentito o intravisto; i mezzi che si muovono si sentono fino a 700 m. I segni ? sono le ultime posizioni viste o sentite, approssimative.
• Una squadra ridotta a 2 uomini si ritira. Vince chi elimina tutte le squadre, i carri e i blindati dell’altro; dopo ${BROUNDS} turni vince chi ha più forze.`;
// ---------- deployment ----------
function bDeploy(u, x, z) {
  const r = bCanStand(u, x, z, u.side); if (r.err) { toast(r.err, 'bad'); return false; }
  bPlace(u, x, z, r.b); toast(`${bLabel(u)} ${r.b ? 'dentro il palazzo' : 'in strada'}`, 'good', 1400);
  const nx = B.units.find((v) => v.side === u.side && !v.placed); B.sel = nx || null; bApplyVis(); bRender(); return true;
}
function bAutoDeploy(s) { // hide everything sensibly: men spread out in buildings near the front, command and depot further back, vehicles in streets close to walls
  const f = s ? 1 : -1, pt = (a0, a1, pw) => { for (let i = 0; i < 20; i++) { const q = bWorldOf(f * rr(a0, a1), rr(-pw, pw)); if (bInZone(s, q.x, q.z)) return q; } return bWorldOf(f * (a0 + a1) / 2, 0); };
  const used = new Set(), far = (x, z, R) => B.units.every((v) => v.side !== s || !v.placed || Math.hypot(bPos(v).x - x, v.z - z) > R);
  const pickB = (a0, a1, pw, R) => { const c = B.blds.filter((b) => { if (!bStanding(b) || used.has(b) || b.w * b.d < 90 || b.h < 5 || !bInZone(s, b.x, b.z)) return false; const l = bLocal(b.x, b.z); return Math.abs(l.a) >= a0 && Math.abs(l.a) <= a1 && Math.abs(l.p) <= pw && !B.units.some((v) => v.bld === b); });
    for (let i = 0; i < 60 && c.length; i++) { const b = c.splice(Math.floor(rnd() * c.length), 1)[0]; if (far(b.x, b.z, R)) { used.add(b); return b; } } return null; };
  const street = (u, a0, a1, pw) => { for (let i = 0; i < 200; i++) { const p = pt(a0, a1, pw); if (bCanStand(u, p.x, p.z, s).err || !far(p.x, p.z, 120)) continue; let near = false; for (let k = 0; k < 8 && !near; k++) { const g = k / 8 * 6.283; near = !!bBldAt(p.x + Math.cos(g) * 22, p.z + Math.sin(g) * 22); } if (near || i > 150) return p; } return null; };
  for (const u of B.units.filter((v) => v.side === s)) { if (u.placed) continue;
    if (u.men) { const b = u.kind === 'cmd' ? pickB(900, 1900, 1300, 150) : pickB(BZ.G + 60, 1300, 1400, 200); if (b) { bPlace(u, b.x, b.z, b); continue; } }
    const p = u.kind === 'dep' ? street(u, 800, 1700, 1200) : u.kind === 'tank' ? street(u, 400, 1200, 1400) : street(u, BZ.G + 120, 1000, 1400);
    if (p) bPlace(u, p.x, p.z, null); else for (let i = 0; i < 400; i++) { const q = pt(BZ.G + 50, 2500, 2500), r = bCanStand(u, q.x, q.z, s); if (!r.err && !r.foe) { bPlace(u, q.x, q.z, r.b); break; } } }
}
// ---------- actions ----------
const bLabel = (u) => (u.kind === 'squad' ? 'Squadra ' + u.n : u.kind === 'cmd' ? 'Comando' : u.kind === 'dep' ? 'Deposito' : BUT[u.kind].name + ' ' + u.n);
function bSpend(rec) { B.ap--; if (rec) { B.log.push(rec); const d = (B.dbg ||= [{}, {}])[B.side]; d[rec.t] = (d[rec.t] || 0) + 1; } bApplyVis(); bRender(); if (!bCheckWin() && B.ap <= 0 && B.mode !== 'ai') toast('Punti azione finiti: premi Fine turno', '', 2500); }
function bMoveTo(u, x, z, b) { // walk or drive there; straight through the block if the street is blocked would look silly, so then they just get there
  u.mvT = B.turn; u.mvOpen = !b; bPos(u); const d = Math.hypot(x - u.x, z - u.z), clear = bLOS(u.x, u.z, x, z, u.bld, b); u.yaw = Math.atan2(x - u.x, z - u.z);
  if (u.veh) { u.veh.heading = u.yaw; if (clear) u.anim = { x0: u.x, z0: u.z, x1: x, z1: z, t: 0, T: clamp(d / 160, 1, 2.6) }; else { WORLD.dustAt(u.x, W.H(u.x, u.z) + 1, u.z, 3); u.veh.placeAt(x, z); WORLD.dustAt(x, W.H(x, z) + 1, z, 3); } return; }
  if (u.bld && !b) bSetOut(u, u.x, u.z);
  if (clear && !u.bld) u.anim = { x0: u.x, z0: u.z, x1: x, z1: z, t: 0, T: clamp(d / 120, 1, 3), b }; else { if (b) bSetIn(u, b); else bSetOut(u, x, z); }
}
function bMove(u, x, z) {
  bPos(u); const d = Math.hypot(x - u.x, z - u.z), R = BUT[u.kind].move; if (d > R) { toast(`Troppo lontano: ${bLabel(u).toLowerCase()} si sposta al massimo di ${R} m`, 'bad'); return; }
  const r = bCanStand(u, x, z); if (r.err) { toast(r.err, 'bad'); return; }
  if (r.foe) { // the building is held by the enemy: they find out the hard way
    r.foe.rev = B.turn + 1; B.rv[B.side] = { turn: B.turn, ids: [...(B.rv[B.side] && B.rv[B.side].turn === B.turn ? B.rv[B.side].ids : []), r.foe.id] }; u.moved = true;
    toast(`Contatto! Il palazzo è occupato dal nemico (${bLabel(r.foe).toLowerCase()})`, 'bad', 3500); B.sel = null; B.act = null; bSpend({ t: 'move', id: u.id, x: Math.round(u.x), z: Math.round(u.z), b: bBI(u.bld) }); return; }
  u.moved = true; bMoveTo(u, x, z, r.b); if (u.side === bView() || u.vis) bFocus((u.x + x) / 2, (u.z + z) / 2, d * 1.6 + 350); B.busy = (u.anim ? u.anim.T : 0.6) + 0.3; B.sel = null; B.act = null; bSpend({ t: 'move', id: u.id, x: Math.round(x), z: Math.round(z), b: bBI(r.b) });
}
function bAttackFx(u, tg) { // visible exchange of fire from the unit to its target
  bPos(u); bPos(tg); bNews(tg.side, `${bLabel(u)} nemico ha aperto il fuoco su ${bLabel(tg)}: ora sai dov'è`); const a = new V3(u.x, W.H(u.x, u.z) + (u.veh ? 2.4 : u.bld ? 7 : 1.4), u.z), b = new V3(tg.x, W.H(tg.x, tg.z) + (tg.bld ? 6 : 1.2), tg.z);
  if (u.kind === 'tank') { LIFE_M.muzzle(a, 2.5); QUEUE.push({ t: a.distanceTo(b) / 1600, fn: () => exHE(b, 1.3, tg.veh ? 'veh' : tg.bld ? 'bld' : 'ground') }); sfxBoom(camera.position.distanceTo(a), false, 1.2); }
  else for (let i = 0; i < (u.kind === 'apc' ? 10 : 16); i++) QUEUE.push({ t: i * 0.09, fn: () => { const p = b.clone().add(new V3(rr(-6, 6), 0, rr(-6, 6))); LIFE_M.tracer(a.clone().add(new V3(rr(-4, 4), 0, rr(-4, 4))), p, [7, 3, 1], 900); } });
  if (u.kind === 'squad' && tg.veh) QUEUE.push({ t: 0.6, fn: () => exHE(b, 0.8, 'veh') });
}
function bShootFx(u, b) { bPos(u); const own = B.units.find((v) => v.side !== u.side && v.bld === b && bAlive(v)); bNews(1 - u.side, own ? `${bLabel(u)} nemico ha sparato contro il palazzo di ${bLabel(own)}: ora sai dov'è` : `${bLabel(u)} nemico ha sparato contro un palazzo: ora sai dov'è`); const a = new V3(u.x, W.H(u.x, u.z) + 2.4, u.z), l = Math.hypot(b.x - u.x, b.z - u.z) || 1, fx = b.x - (b.x - u.x) / l * Math.min(b.w, b.d) * 0.5, fz = b.z - (b.z - u.z) / l * Math.min(b.w, b.d) * 0.5, p = new V3(fx, W.H(fx, fz) + Math.min(b.h - 1, rr(3, 10)), fz);
  LIFE_M.muzzle(a, u.kind === 'tank' ? 2.5 : 1.4); sfxBoom(camera.position.distanceTo(a), false, u.kind === 'tank' ? 1.2 : 0.7); QUEUE.push({ t: a.distanceTo(p) / 1500, fn: () => exHE(p, u.kind === 'tank' ? 1.5 : 0.9, 'bld') }); }
function bAttack(u, tg) {
  bPos(u); bPos(tg); const d = Math.hypot(tg.x - u.x, tg.z - u.z), R = BUT[u.kind].range;
  if (!R) { toast(`${bLabel(u)} non combatte`, 'bad'); return; }
  if (d > R) { toast(`Fuori portata: ${bLabel(u).toLowerCase()} colpisce fino a ${R} m`, 'bad'); return; }
  if (!bLOS(u.x, u.z, tg.x, tg.z, u.bld, tg.bld)) { toast('Non c’è linea di tiro: i palazzi sono in mezzo', 'bad'); return; }
  u.shot = true; u.rev = B.turn + 1; bAttackFx(u, tg); bFocus((u.x + tg.x) / 2, (u.z + tg.z) / 2, d * 1.4 + 300); const rec = { t: 'attack', id: u.id, tid: tg.id };
  QUEUE.push({ t: 1.2, fn: () => { if (!B) return; const n = bCount(u), wall = tg.bld ? 0.35 : 1;
    if (tg.men) { const k0 = u.kind === 'tank' ? ri(2, 5) : u.kind === 'apc' ? ri(1, 4) : Math.min(3, [...Array(n)].filter(() => rnd() < 0.1 + 300 / (d + 1500) * 0.1).length), k = Math.round(k0 * wall + (wall < 1 && rnd() < 0.3 ? 1 : 0)); let done = 0; for (const P of tg.men) if (P.st !== 4 && done < k) { LIFE_M.kill(P); done++; } toast(done ? `${bLabel(tg)} nemica: ${done} ${done === 1 ? 'caduto' : 'caduti'}${tg.bld ? ' (si riparano nel palazzo)' : ''}` : 'Nessun colpo a segno', done ? 'good' : 'bad'); }
    else { const p = { squad: { apc: 0.28, tank: 0.1, dep: 0.5 }, apc: { apc: 0.35, tank: 0.12, dep: 0.7 }, tank: { apc: 0.65, tank: 0.45, dep: 0.9 } }[u.kind][tg.kind] * (d < R * 0.5 ? 1.2 : 0.85); if (rnd() < p) tg.veh.destroy(true); else toast(`${bLabel(tg)} colpito ma non distrutto`, 'bad'); }
    bApplyVis(); bCheckWin(); bRender(); } });
  B.busy = 1.4; B.sel = null; B.act = null; bSpend(rec);
}
function bShootBld(u, b) { // fire into a building you suspect: the walls come down on whoever is inside
  bPos(u); if (u.kind !== 'tank' && u.kind !== 'apc') { toast('Solo carri e blindati sparano contro i palazzi', 'bad'); return; }
  const d = Math.hypot(b.x - u.x, b.z - u.z) - Math.min(b.w, b.d) / 2; if (d > BUT[u.kind].range) { toast(`Fuori portata: ${bLabel(u).toLowerCase()} colpisce fino a ${BUT[u.kind].range} m`, 'bad'); return; }
  if (!bLOS(u.x, u.z, b.x, b.z, u.bld, b)) { toast('Non c’è linea di tiro su quel palazzo', 'bad'); return; }
  u.shot = true; u.rev = B.turn + 1; bShootFx(u, b); bFocus((u.x + b.x) / 2, (u.z + b.z) / 2, d * 1.4 + 300); B.busy = 2; B.sel = null; B.act = null; bSpend({ t: 'attack', id: u.id, bi: bBI(b) });
}
function bBldHit(b, frac, gone) { // WORLD tells us cells of a building fell (or all of it): the men inside pay for it
  if (!B || !B.units) return;
  for (const u of B.units) { if (!u.placed || !u.bld || !u.men) continue; const ub = u.bld; if (ub !== b && ub !== b.parentB && b !== ub.parentB) continue;
    const alive = u.men.filter((P) => P.st !== 4), k = gone ? Math.round(alive.length * rr(0.55, 0.85)) : Math.min(alive.length, Math.round(alive.length * Math.min(1, frac * 1.8) * rr(0.4, 0.8)));
    for (let i = 0; i < k; i++) LIFE_M.kill(alive[i]);
    if (gone && alive.length > k) { const s = Math.floor(rnd() * 4), x = b.x + (s < 2 ? (s ? 1 : -1) * (b.w / 2 + 6) : rr(-0.4, 0.4) * b.w), z = b.z + (s >= 2 ? (s === 3 ? 1 : -1) * (b.d / 2 + 6) : rr(-0.4, 0.4) * b.d); bSetOut(u, x, z); u.rev = Math.max(u.rev, B.turn + 1); } // the survivors crawl out of the rubble, in plain sight
  }
  QUEUE.push({ t: 0.5, fn: () => { if (B) { bApplyVis(); bCheckWin(); bRender(); } } });
}
function bFireStrike(w, x, z, side, replay) { // the round comes from behind the firing side's lines
  B.hits[1 - side]++; const L = bLim(), f = side === 0 ? -1 : 1, o0 = { x: x + B.dir.x * f * 700, z: z + B.dir.z * f * 700 }, o = { x: clamp(o0.x, -L, L), z: clamp(o0.z, -L, L) }, /* from just behind the target on the firing side: in battle the rounds arrive in a couple of seconds */ keep = S.camPos.clone(), mx = S.map.x, mz = S.map.z, kw = S.weapon, ka = S.arsenal;
  S.camPos.set(o.x, W.H(o.x, o.z) + 40, o.z); S.map.x = x; S.map.z = z; S.weapon = w; S.arsenal = replay ? Object.assign({}, B.ars[side], { [w]: 9 }) : B.ars[side]; S.reload = 0;
  fire(); S.camPos.copy(keep); S.map.x = mx; S.map.z = mz; S.weapon = kw; S.arsenal = replay ? ka : B.ars[side];
}
function bStrike() { const w = S.weapon; if (!(B.ars[B.side][w] > 0)) { toast('Munizioni finite per quest’arma', 'bad'); return; } if (bHeavy(w) && B.heavyUsed) { toast('Un solo attacco pesante (missili e bombe) per turno', 'bad'); return; } if (bHeavy(w)) B.heavyUsed = true;
  const T = strikeTarget(), before = B.units.filter((u) => u.side !== B.side).map((u) => bCount(u)); B.strikeCheck = { side: B.side, before };
  CINE.bfilm = myTurn(); bFireStrike(w, T.x, T.z, B.side, false); CINE.bfilm = false; bFocus(T.x, T.z, WEAPONS[w].fx === 'nuke' ? 2400 : 800); B.minWait = WEAPONS[w].path === 'oreshnik' ? 6.5 : WEAPONS[w].salvo ? WEAPONS[w].salvo * 0.22 + 2 : 0; B.busy = 99; B.waitStrike = true; B.act = null; $('#bwl').hidden = true; mapUI.hidden = true; bSpend({ t: 'strike', w, x: Math.round(T.x), z: Math.round(T.z), s: B.side }); }
function bStrikeReport() { // after the dust settles: did we hit anything? You only know what you can see, or that something died there
  const c = B.strikeCheck; B.strikeCheck = null; if (!c || c.side !== bView()) return; let lost = 0, seen = 0; B.units.filter((u) => u.side !== c.side).forEach((u, i) => { const d = c.before[i] - bCount(u); if (d > 0) { lost += d; if (u.vis) seen += d; } });
  toast(lost ? (seen ? `Colpo a segno: ${lost} perdite nemiche` : 'Colpo a segno: tra le macerie ci sono perdite nemiche') : 'Nessuna perdita nemica accertata', lost ? 'good' : '', 3000);
}
function bNukeHit(p, R) { // a nuclear blast in the middle of the battle: walls are no shelter near ground zero
  if (!B || !B.units) return;
  for (const u of B.units) { if (!u.placed || !bAlive(u)) continue; bPos(u); const d = Math.hypot(u.x - p.x, u.z - p.z); if (d > R) continue; const k = d < R * 0.5 ? 1 : 1 - (d - R * 0.5) / (R * 0.5);
    if (u.men) { for (const P of u.men) if (P.st !== 4 && rnd() < k * (P.st === 6 ? 0.8 : 1)) LIFE_M.kill(P); } else if (u.veh.alive && rnd() < (d < R * 0.6 ? 1 : k)) u.veh.destroy(true); }
  QUEUE.push({ t: 0.5, fn: () => { if (B) { bApplyVis(); bCheckWin(); bRender(); } } });
}
function bSupply() { const s = B.side, dp = bDep(s); if (!bAlive(dp)) { toast('Il deposito è stato distrutto', 'bad'); return; } bPos(dp);
  let healed = 0; for (const u of B.units) { if (u.side !== s || !bAlive(u) || !u.men || !u.placed) continue; bPos(u); if (Math.hypot(dp.x - u.x, dp.z - u.z) > 500) continue; let add = 3; u.men.forEach((P, i) => { if (P.st === 4 && add > 0) { const Q = LIFE_M.spawnAlly(u.x + rr(-5, 5), u.z + rr(-5, 5), u.yaw || 0, BSIDE[s].outfit); if (Q) { Q.bside = s; Q.dug = true; Q.bagCover = true; u.men[i] = Q; if (u.bld) { Q._bst = Q.st; Q.st = 6; LIFE_M.hidePerson(Q, true); } add--; healed++; } } }); }
  const A = B.ars[s]; A.mortar = Math.min(14, (A.mortar || 0) + 3); A.howitzer = Math.min(9, (A.howitzer || 0) + 1);
  toast(`Rifornimento: ${healed} soldati rientrati nelle squadre entro 500 m dal deposito, artiglieria ricaricata`, 'good', 3500); B.act = null; bSpend({ t: 'supply' }); }
function bReconOk(s, k) { const R = B.rc[s], cmd = bAlive(bCmd(s)); return k === 'air' ? cmd && R.air > 0 : k === 'sat' ? R.sat > 0 : k === 'radio' ? cmd && B.radioT[s] !== B.turn : true; }
function bReveal(s, ids) { const r = B.rv[s] && B.rv[s].turn === B.turn ? B.rv[s].ids : []; B.rv[s] = { turn: B.turn, ids: [...new Set([...r, ...ids])] }; }
function bRecon(x, z) { // a reconnaissance jet passes low over a part of the city: what is in the streets gets photographed, some men in buildings too
  const s = B.side; if (!bAlive(bCmd(s))) { toast('Senza comando non ci sono voli di ricognizione', 'bad'); return; } if (B.rc[s].air <= 0) { toast('Voli di ricognizione finiti: se ne aggiunge uno ogni 3 turni', 'bad'); return; } B.rc[s].air--;
  const ids = []; for (const u of B.units) { if (u.side === s || !u.placed || !bAlive(u)) continue; bPos(u); if (Math.hypot(u.x - x, u.z - z) < BZ.RR && (!u.bld || rnd() < 0.3)) ids.push(u.id); } bReconNews(1 - s, x, z);
  bReveal(s, ids); B.rvPing = { x, z, t: 2.5, r: BZ.RR }; toast(ids.length ? `Aereo da ricognizione: ${ids.length} unità nemiche individuate` : 'Aereo da ricognizione: nessuna unità nemica in vista', ids.length ? 'good' : '', 3200);
  try { sfxBoom(1500, false, 0.6); } catch (e) { /* no audio */ } B.act = null; bSpend({ t: 'recon', k: 'air', x: Math.round(x), z: Math.round(z) }); }
function bSat() { // a satellite pass: every vehicle out in the streets of the whole map, but men are too small to pick out
  const s = B.side; if (B.rc[s].sat <= 0) { toast('Passaggi del satellite finiti: uno nuovo ogni 6 turni', 'bad'); return; } B.rc[s].sat--;
  const ids = B.units.filter((u) => u.side !== s && u.placed && bAlive(u) && u.veh).map((u) => u.id); bReveal(s, ids);
  toast(ids.length ? `Satellite: ${ids.length} mezzi nemici fotografati, li vedi in questo turno e poi restano segnati` : 'Satellite: nessun mezzo nemico in giro', ids.length ? 'good' : '', 3500); B.act = null; bSpend({ t: 'recon', k: 'sat' }); }
function bRadio() { // listening to their radio: a rough fix on three units, give or take two hundred metres
  const s = B.side; if (!bAlive(bCmd(s))) { toast('Senza comando non si intercetta niente', 'bad'); return; } if (B.radioT[s] === B.turn) { toast('Intercettazioni già usate in questo turno', 'bad'); return; } B.radioT[s] = B.turn;
  const c = B.units.filter((u) => u.side !== s && u.placed && bAlive(u)); let n = 0;
  for (let i = 0; i < 3 && c.length; i++) { const u = c.splice(Math.floor(rnd() * c.length), 1)[0]; bPos(u); const a = rr(0, 6.283), d = rr(60, 220); B.seen[s][u.id] = { x: u.x + Math.cos(a) * d, z: u.z + Math.sin(a) * d, t: B.turn, k: u.kind, b: !!u.bld, r: 1 }; n++; }
  toast(n ? `Intercettazioni: ${n} unità nemiche localizzate a grandi linee (segni ? “radio”, ±200 m)` : 'Intercettazioni: silenzio radio', n ? 'good' : '', 3800); B.act = null; bSpend({ t: 'recon', k: 'radio' }); }
function bPatrol(u) { // a squad goes out and searches the blocks around it, buildings included: it may get noticed doing it
  if (!u || u.side !== B.side || u.kind !== 'squad' || !bAlive(u)) { toast('Tocca una tua squadra', 'bad'); return; } if (u.shot) { toast('Questa squadra ha già agito in questo turno', 'bad'); return; }
  bPos(u); const ids = B.units.filter((v) => v.side !== u.side && v.placed && bAlive(v) && Math.hypot(bPos(v).x - u.x, v.z - u.z) < 350).map((v) => v.id); bReveal(u.side, ids);
  u.shot = true; if (rnd() < 0.4) u.rev = Math.max(u.rev, B.turn + 1); B.rvPing = { x: u.x, z: u.z, t: 2.5, r: 350 }; bFocus(u.x, u.z, 900);
  toast(ids.length ? `Pattuglia di ${bLabel(u)}: ${ids.length} unità nemiche trovate nel raggio di 350 m` : `Pattuglia di ${bLabel(u)}: zona libera nel raggio di 350 m`, ids.length ? 'good' : '', 3200); B.act = null; bSpend({ t: 'recon', k: 'patrol', id: u.id }); }
function bReconList() { const s = B.side, R = B.rc[s], cmd = bAlive(bCmd(s));
  $('#bwl').innerHTML = [['air', `Aereo · ${R.air}`, !cmd ? 'Serve il comando' : R.air > 0 ? `Tocca la mappa: fotografa un cerchio di ${BZ.RR} m, vedi i nemici in strada e 3 su 10 nei palazzi` : 'Finiti: se ne aggiunge uno ogni 3 turni'],
    ['sat', `Satellite · ${R.sat}`, R.sat > 0 ? 'Subito: tutti i carri, blindati e camion nemici della mappa (la fanteria non si vede)' : 'Finito: uno nuovo ogni 6 turni'],
    ['radio', 'Intercettazioni', !cmd ? 'Serve il comando' : B.radioT[s] !== B.turn ? 'Subito: posizione approssimativa di 3 unità nemiche (±200 m), una volta per turno' : 'Già usate in questo turno'],
    ['patrol', 'Pattuglia', 'Poi tocca una tua squadra: perlustra 350 m intorno, palazzi compresi. Quella squadra non spara e può farsi notare']]
    .map(([k, n, d]) => `<button data-r="${k}" class="${B.rmode === k ? 'on' : ''}"${bReconOk(s, k) ? '' : ' disabled'}>${n}<small>${d}</small></button>`).join(''); }
$('#bwl').addEventListener('click', (e) => { const b = e.target.closest('button[data-r]'); if (!b || !B || !myTurn() || B.busy > 0) return; if (B.ap <= 0) { toast('Azioni finite', 'bad'); return; } const k = b.dataset.r;
  if (k === 'sat') { $('#bwl').hidden = true; return bSat(); } if (k === 'radio') { $('#bwl').hidden = true; return bRadio(); } B.rmode = k; bReconList(); bRender(); });
// ---------- input ----------
function bPickUnit(sx, sy, side, enemyOnly) { let best = null, bd = 40; for (const u of B.units) { if (!u.placed || !bAlive(u) || (enemyOnly ? u.side === side || !u.vis : u.side !== side)) continue; bPos(u); const [x, y, zz] = bScreen(u.x, u.z); if (zz > 1) continue; const d = Math.hypot(x - sx, y - sy); if (d < bd) { bd = d; best = u; } } return best; }
function battleTap(sx, sy) {
  if (!B || !myTurn()) return; if (B.busy > 0) { toast('Aspetta che finisca l’azione in corso', '', 1200); return; } const s = B.side, w = bToWorld(sx, sy);
  if (!bFighting()) { const own = bPickUnit(sx, sy, s, false); if (own && own !== B.sel && (!B.sel || B.sel.placed)) { B.sel = own; bRender(); return; } if (B.sel) bDeploy(B.sel, w.x, w.z); else toast('Scegli un’unità in basso', '', 1500); return; }
  if (B.act === 'strike') { S.map.x = w.x; S.map.z = w.z; return; }
  if (B.act === 'recon') { if (B.ap <= 0) return; if (B.rmode === 'patrol') { const u = bPickUnit(sx, sy, s, false); if (u) bPatrol(u); else toast('Tocca una tua squadra', '', 1400); } else bRecon(w.x, w.z); return; }
  const own = bPickUnit(sx, sy, s, false);
  if (B.act === 'move' && B.sel && !own) { if (B.ap > 0) bMove(B.sel, w.x, w.z); return; }
  if (B.act === 'attack' && B.sel) { const tg = bPickUnit(sx, sy, s, true); if (tg) { if (B.ap > 0) bAttack(B.sel, tg); return; } const b = bBldAt(w.x, w.z, 2); if (b && b !== B.sel.bld) { if (B.ap > 0) bShootBld(B.sel, b); return; } }
  if (own) { if (B.act === 'move' && own.moved) { toast('Questa unità si è già spostata in questo turno', 'bad'); return; } if (B.act === 'attack' && own.shot) { toast('Questa unità ha già sparato in questo turno', 'bad'); return; } if (B.act === 'attack' && !BUT[own.kind].range) { toast(`${bLabel(own)} non combatte`, 'bad'); return; } B.sel = own; bRender(); return; }
  B.sel = null; bRender();
}
{ let t0 = null; canvas.addEventListener('pointerdown', (e) => { t0 = { x: e.clientX, y: e.clientY, t: performance.now() }; });
  canvas.addEventListener('pointerup', (e) => { if (!t0 || !B) return; if (Math.hypot(e.clientX - t0.x, e.clientY - t0.y) < 9 && performance.now() - t0.t < 450) battleTap(e.clientX, e.clientY); t0 = null; }); }
$('#bact').addEventListener('click', (e) => { const b = e.target.closest('button[data-a],button[data-u]'); if (!b || !B) return; if (!myTurn()) { toast(B.over ? 'Partita finita' : 'Aspetta: è il turno dell’avversario', '', 1600); return; } if (B.busy > 0) { toast('Aspetta che finisca l’azione in corso', '', 1400); return; } click(1000, 0.03, 0.12);
  if (b.dataset.u) { B.sel = B.units.find((u) => u.id === b.dataset.u) || null; if (B.sel && B.sel.placed) { bPos(B.sel); S.map.x = B.sel.x; S.map.z = B.sel.z; } bRender(); return; }
  const a = b.dataset.a;
  if (a === 'auto') { bAutoDeploy(B.side); B.sel = null; bApplyVis(); bRender(); toast('Unità nascoste automaticamente: puoi ancora spostarle', 'good', 2500); return; }
  if (a === 'ready' || a === 'end') return bEndTurn();
  if (a === 'fire') return B.ap > 0 ? bStrike() : null;
  if (B.ap <= 0) { toast('Punti azione finiti', 'bad'); return; }
  if (a === 'supply') return bSupply();
  B.act = B.act === a ? null : a; if (a !== B.act || a === 'recon' || a === 'strike') B.sel = null; $('#bwl').hidden = B.act !== 'strike' && B.act !== 'recon'; mapUI.hidden = B.act !== 'strike'; if (B.act === 'strike') { B.wtab = 'arm'; bWeapons(); } if (B.act === 'recon') { if (!bReconOk(B.side, B.rmode)) B.rmode = ['air', 'patrol'].find((k) => bReconOk(B.side, k)); bReconList(); } bRender(); });
$('#bwl').addEventListener('click', (e) => { const b = e.target.closest('button[data-w]'); if (!b) return; S.weapon = b.dataset.w; bWeapons(); });
$('#bzoom').addEventListener('click', (e) => { const b = e.target.closest('button[data-bz]'); if (!b || !B) return; if (b.dataset.bz === 'help') { bPass('Come si gioca', BRULES, [['Ho capito', () => { $('#bpass').hidden = true; }]]); return; } if (b.dataset.bz === 'home') bHome(); else zoomBy(b.dataset.bz === 'in' ? 1.4 : 1 / 1.4); });
const BSHOPX = ['navgun', 'harpoon', 'torpedo', 'mortar_smk']; // ship guns and smoke: no use in this battle
const bShopList = () => Object.keys(WEAPONS).filter((k) => WEAPONS[k].kind === 'strike' && !BSHOPX.includes(k)).sort((a, b) => bPrice(a).price / bPrice(a).pack - bPrice(b).price / bPrice(b).pack);
function bPrice(k) { const it = CAR.SHOP.find((x) => x[0] === k), w = WEAPONS[k], pack = it ? it[1] : w.power < 2 ? 4 : w.power < 3 ? 2 : 1, per = it ? it[2] / it[1] : 250 * Math.pow(w.power, 3); return { pack, price: Math.max(500, Math.round(per * pack / 100) * 100) }; }
function bWeapons() { // the strike panel: what you have, or the shop where every strike weapon in the game can be bought with your credits during the battle
  const A = B.ars[B.side], shop = B.mode === 'ai', tab = shop ? B.wtab || 'arm' : 'arm', cr = CAR.C.credits || 0; // buying is for games against the AI: between two players it would decide the game
  const head = !shop ? '' : `<div style="grid-column:1/-1;display:grid;grid-template-columns:1fr 1fr;gap:6px"><button data-wt="arm" class="${tab === 'arm' ? 'on' : ''}">Le tue armi</button><button data-wt="buy" class="${tab === 'buy' ? 'on' : ''}">Acquista<small>${cr.toLocaleString('it-IT')} crediti</small></button></div>`;
  if (tab === 'buy') { $('#bwl').innerHTML = head + bShopList().map((k) => { const { pack, price } = bPrice(k), w = WEAPONS[k]; return `<button data-buy="${k}"${cr < price ? ' disabled' : ''}>${w.short} +${pack} · ${price.toLocaleString('it-IT')} cr<small>${w.name.slice(0, 46)}${bHeavy(k) ? ' · pesante' : ''} · ne hai ${A[k] || 0}</small></button>`; }).join(''); return; }
  if (!(A[S.weapon] > 0) || (bHeavy(S.weapon) && B.heavyUsed)) S.weapon = Object.keys(A).find((k) => A[k] > 0 && !(bHeavy(k) && B.heavyUsed)) || S.weapon;
  $('#bwl').innerHTML = head + Object.keys(A).filter((k) => WEAPONS[k] && (A[k] > 0 || k in BARS())).map((k) => `<button data-w="${k}" class="${S.weapon === k ? 'on' : ''}"${A[k] > 0 && !(bHeavy(k) && B.heavyUsed) ? '' : ' disabled'}>${WEAPONS[k].short} · ${A[k]}<small>${bHeavy(k) && B.heavyUsed ? 'Già usato un attacco pesante in questo turno' : WEAPONS[k].name.slice(0, 42) + (bHeavy(k) ? ' · pesante, 1 per turno' : '')}</small></button>`).join(''); }
$('#bwl').addEventListener('click', (e) => { const b = e.target.closest('button[data-wt],button[data-buy]'); if (!b || !B || !myTurn() || B.mode !== 'ai') return;
  if (b.dataset.wt) { B.wtab = b.dataset.wt; bWeapons(); return; }
  const k = b.dataset.buy, { pack, price } = bPrice(k); if ((CAR.C.credits || 0) < price) { toast('Crediti insufficienti: puoi aggiungerne dal negozio nel menu principale', 'bad', 3000); return; }
  CAR.addCredits(-price); const A = B.ars[B.side]; A[k] = (A[k] || 0) + pack; S.arsenal = A; click(1300, 0.04, 0.2); toast(`Acquistato: ${WEAPONS[k].short} +${pack} (restano ${(CAR.C.credits || 0).toLocaleString('it-IT')} crediti)`, 'good', 2200); bWeapons(); });
// ---------- AI: plays only with what its own units have seen ----------
function bAiStep() {
  const s = B.side, me = B.units.filter((u) => u.side === s && u.placed && bAlive(u)), A = B.ars[s];
  if (B.ap <= 0) { bEndTurn(); return; }
  const foes = B.units.filter((u) => u.side !== s && u.placed && bAlive(u) && bSees(s, u)), fresh = Object.entries(B.seen[s]).filter(([id, g]) => B.turn - g.t <= 4 && !foes.some((f) => f.id === id)).map(([id, g]) => Object.assign({ id }, g));
  let best = null, bs = 0; for (const u of me) { if (u.shot || !BUT[u.kind].range) continue; bPos(u); for (const f of foes) { bPos(f); const d = Math.hypot(f.x - u.x, f.z - u.z); if (d > BUT[u.kind].range || !bLOS(u.x, u.z, f.x, f.z, u.bld, f.bld)) continue; const sc = (u.kind === 'tank' && f.veh ? 3 : 1) + (f.kind === 'tank' ? 0.6 : 0) + (f.bld ? -0.4 : 0.3) + (1 - d / BUT[u.kind].range); if (sc > bs) { bs = sc; best = [u, f]; } } }
  if (best && rnd() < 0.85) { bAttack(best[0], best[1]); return; }
  for (const g of foes.filter((f) => f.bld).map((f) => ({ x: f.x, z: f.z, b: f.bld })).concat(fresh.filter((g) => g.b).map((g) => ({ x: g.x, z: g.z, b: bBldAt(g.x, g.z, 3) })))) { // men holed up in a building: put tank rounds into it
    if (!g.b || rnd() > 0.6) continue; const sh = me.find((u) => (u.kind === 'tank' || u.kind === 'apc') && !u.shot && Math.hypot(bPos(u).x - g.b.x, u.z - g.b.z) - Math.min(g.b.w, g.b.d) / 2 < BUT[u.kind].range && bLOS(u.x, u.z, g.b.x, g.b.z, u.bld, g.b)); if (sh) { bShootBld(sh, g.b); return; } }
  const tg = foes.map((f) => ({ x: bPos(f).x, z: f.z, k: f.kind, b: !!f.bld })).concat(fresh.filter((g) => !g.r && B.turn - g.t <= 2)); // artillery: what is in sight, then what was seen or heard lately (radio fixes are too rough to shell)
  if (tg.length && rnd() < 0.75) { const t = tg.sort((a, b) => (b.b ? 2 : 0) + (b.k === 'tank' ? 1 : 0) - (a.b ? 2 : 0) - (a.k === 'tank' ? 1 : 0))[0];
    const hv = B.heavyUsed ? null : ['lgb', 'cruise', 'iskm', 'fab500'].find((k) => A[k] > 0), w = t.b && hv ? hv : A.howitzer > 0 ? 'howitzer' : A.mortar > 0 ? 'mortar' : hv;
    if (w) { S.weapon = w; S.map.x = t.x + rr(-8, 8); S.map.z = t.z + rr(-8, 8); bStrike(); if (B.seen[s][t.id] && !foes.some((f) => f.id === t.id)) B.seen[s][t.id].t -= 2; return; } }
  const rough = fresh.filter((g) => g.r || B.turn - g.t > 2); // known only roughly: go and look
  if (rough.length && bReconOk(s, 'air') && rnd() < 0.45) { const g = pick(rough); bRecon(g.x, g.z); return; }
  if (!foes.length && fresh.length < 2 && B.turn >= 3) { // knows little: find them
    const sq = me.filter((u) => u.kind === 'squad' && !u.shot && Object.values(B.seen[s]).some((g) => Math.hypot(g.x - bPos(u).x, g.z - u.z) < 500));
    if (sq.length && rnd() < 0.6) { bPatrol(pick(sq)); return; }
    if (bReconOk(s, 'radio') && rnd() < 0.55) { bRadio(); return; }
    if (bReconOk(s, 'sat') && rnd() < 0.35) { bSat(); return; }
    if (bReconOk(s, 'air') && rnd() < 0.5) { const g = Object.values(B.seen[s]).filter((g) => g.r || g.h).pop(), p = g || bWorldOf((s ? -1 : 1) * rr(BZ.G + 400, 1600), rr(-1200, 1200)); bRecon(p.x, p.z); return; } }
  const dp = bDep(s); if (bAlive(dp) && me.some((u) => u.kind === 'squad' && bCount(u) <= 5 && Math.hypot(bPos(u).x - bPos(dp).x, u.z - dp.z) < 500) && rnd() < 0.7) { bSupply(); return; }
  const mov = me.filter((u) => !u.moved && !u.shot && BFIGHT.includes(u.kind) && (u.kind !== 'tank' || foes.length || fresh.length || B.turn > 6 || B.ap === 1)); // tanks wait until there is something to go for
  const known = foes.map((f) => ({ x: f.x, z: f.z })).concat(fresh);
  for (let tries = 0; tries < 4 && mov.length; tries++) { const u = mov.splice(Math.floor(rnd() * mov.length), 1)[0]; bPos(u);
    if (!u.goal || Math.hypot(u.goal.x - u.x, u.goal.z - u.z) < 150) { const L = bLim(), g = bWorldOf((s ? -1 : 1) * rr(BZ.G, 1800), rr(-1600, 1600)); u.goal = { x: clamp(g.x, -L, L), z: clamp(g.z, -L, L) }; } // nothing known: sweep the other half
    const kn = known.filter((g) => Math.hypot(g.x - u.x, g.z - u.z) > (u.veh ? 350 : 150)).sort((a, b) => Math.hypot(a.x - u.x, a.z - u.z) - Math.hypot(b.x - u.x, b.z - u.z))[0];
    const goal = kn && Math.hypot(kn.x - u.x, kn.z - u.z) < 2500 ? kn : u.goal, R = BUT[u.kind].move * 0.95;
    let pt = null, sc = -1e9; const cand = u.men ? B.blds.filter((b) => bStanding(b) && b.w * b.d > 70 && Math.hypot(b.x - u.x, b.z - u.z) < R && !B.units.some((v) => v.side === s && v.bld === b)).map((b) => ({ x: b.x, z: b.z })) : [];
    for (let i = 0; i < 30; i++) { const a = rr(0, 6.283), r = rr(R * 0.4, R); cand.push({ x: u.x + Math.cos(a) * r, z: u.z + Math.sin(a) * r }); }
    const d0 = Math.hypot(goal.x - u.x, goal.z - u.z);
    for (const c of cand) { const dg = Math.hypot(goal.x - c.x, goal.z - c.z); if (dg > d0 - 30) continue; const r = bCanStand(u, c.x, c.z); if (r.err || (r.foe && rnd() < 0.5)) continue; const v = -dg + (r.b ? 120 : 0) + rr(0, 60); if (v > sc) { sc = v; pt = c; } } // only places that get closer; a building to hide in is worth a detour
    if (pt) { bMove(u, pt.x, pt.z); return; } u.goal = null; }
  if (bReconOk(s, 'air') && B.rc[s].air > 2) { const p = bWorldOf((s ? -1 : 1) * rr(BZ.G + 300, 1500), rr(-1200, 1200)); bRecon(p.x, p.z); return; } // nothing better to do: look around
  const art = A.mortar > 4 ? 'mortar' : null; if (art && rnd() < 0.5) { const c = B.blds.filter((b) => bStanding(b) && bInZone(1 - s, b.x, b.z) && Math.abs(bLocal(b.x, b.z).a) < 1500 && Math.abs(bLocal(b.x, b.z).p) < 1500); if (c.length) { const b = pick(c); S.weapon = art; S.map.x = b.x; S.map.z = b.z; bStrike(); return; } } // probing fire on a building over there
  bEndTurn();
}
// ---------- per frame ----------
function battleUpdate(dt) {
  if (!B || CINE.on) return; /* the battle waits while a shot is filmed */
  for (const u of B.units) { const A = u.anim; if (!A) continue; A.t += dt; const k = Math.min(1, A.t / A.T), x = A.x0 + (A.x1 - A.x0) * k, z = A.z0 + (A.z1 - A.z0) * k;
    if (u.veh) { if (u.veh.alive) u.veh.placeAt(x, z); } else { const fx = Math.sin(u.yaw), fz = Math.cos(u.yaw); u.men.forEach((P, i) => { if (P.st === 4) return; const ox = ((i % 4) - 1.5) * 7, oz = Math.floor(i / 4) * 7; LIFE_M.moveCrew(P, x + fz * ox - fx * oz, z - fx * ox - fz * oz, u.yaw, k < 1, 0); }); }
    if (k >= 1) { u.anim = null; if (A.b) bSetIn(u, A.b); bApplyVis(); } }
  if (B.rvPing) { B.rvPing.t -= dt; if (B.rvPing.t <= 0) B.rvPing = null; }
  if (B.cam && S.map) { const c = B.cam, k = Math.min(1, dt * 2); S.map.x += (c.x - S.map.x) * k; S.map.z += (c.z - S.map.z) * k; S.map.h += (c.h - S.map.h) * k; if (Math.hypot(c.x - S.map.x, c.z - S.map.z) < 3 && Math.abs(c.h - S.map.h) < 4) B.cam = null; }
  if (B.waitStrike) { B.minWait = (B.minWait || 0) - dt; if (B.minWait <= 0 && !S.strikes.some((x) => x.alive)) { B.waitStrike = false; B.busy = 1; } } // salvos and multi-warhead strikes land over a few seconds
  else if (B.busy > 0) { B.busy -= dt; if (B.busy <= 0) { B.busy = 0; if (B.strikeCheck) bStrikeReport(); bApplyVis(); bCheckWin(); bRender(); } }
  if (B.mode === 'ai' && B.side === 1 && bFighting() && !B.over && B.busy <= 0 && !B.waitStrike) { B.aiT -= dt; if (B.aiT <= 0) { B.aiT = 0.5; bAiStep(); } }
  bDraw();
}
function bRender() {
  if (!B) return; const s = B.side, mine = myTurn(), v = bView(), act = $('#bact');
  if (!bFighting()) { // deployment
    const U = B.units.filter((u) => u.side === s), left = U.filter((u) => !u.placed).length;
    $('#btop').innerHTML = `<b style="color:${BSIDE[s].col}">Schieramento ${BSIDE[s].name}</b>${mine ? '' : ' · ' + (B.mode === 'ai' ? 'l’AI si schiera…' : 'in attesa dell’avversario…')}<br><small>${mine ? (left ? `Ancora ${left} unità da piazzare nella tua metà della mappa (${s ? 'rossa' : 'azzurra'})` : 'Tutto schierato: premi Pronto') : 'L’avversario nasconde le sue unità'}</small>`;
    act.className = 'dep';
    act.innerHTML = mine ? U.map((u) => `<button data-u="${u.id}" class="${u === B.sel ? 'on' : ''}${u.placed ? ' ok' : ''}">${u.kind === 'squad' ? 'Squadra ' + u.n : u.kind === 'tank' ? 'Carro ' + u.n : u.kind === 'apc' ? 'Blindato ' + u.n : u.kind === 'cmd' ? 'Comando' : 'Deposito'}${u.placed ? (u.bld ? ' ▣' : ' ✓') : ''}</button>`).join('') + `<button data-a="auto">Automatico</button><button data-a="ready" class="end"${left ? ' disabled' : ''}>Pronto</button>` : '';
    $('#bhint').textContent = !mine ? '' : B.sel ? (B.sel.men ? `${bLabel(B.sel)}: tocca un palazzo per nasconderla dentro, o una strada, nella tua metà` : `${bLabel(B.sel)}: tocca una strada nella tua metà, meglio vicino ai muri`) + (B.sel.placed ? ' (la sposti)' : '') : 'Scegli un’unità in basso, poi tocca la mappa. ▣ = dentro un palazzo';
    return; }
  act.className = ''; $('#bwl').hidden = !mine || (B.act !== 'strike' && B.act !== 'recon');
  const own = B.units.filter((u) => u.side === v), alive = (k) => own.filter((u) => u.kind === k && bAlive(u)).length, men = own.filter((u) => u.kind === 'squad').reduce((a, u) => a + bCount(u), 0);
  const kills = B.units.filter((u) => u.side !== v && BFIGHT.includes(u.kind) && !bAlive(u) && u.vis0 === v).length, tot = B.units.filter((u) => u.side !== v && BFIGHT.includes(u.kind)).length;
  $('#btop').innerHTML = `<b style="color:${BSIDE[s].col}">${mine ? (B.mode === 'hot' ? BSIDE[s].name : 'Tocca a te') : B.mode === 'ai' ? 'Turno dell’AI' : 'Turno dell’avversario'}</b> · turno ${bRound()}/${BROUNDS}${mine ? ` · <span class="ap">${'●'.repeat(Math.max(0, B.ap))}${'○'.repeat(Math.max(0, bAP(s) - B.ap))}</span>` : ''}<br><small>Tue forze: ${alive('squad')} squadre (${men} uomini), ${alive('tank')} carri, ${alive('apc')} blindati${bAlive(bCmd(v)) ? '' : ' · comando perso'}${bAlive(bDep(v)) ? '' : ' · deposito perso'} · nemici eliminati ${kills}/${tot}${!mine && !B.over ? (B.mode === 'ai' ? ' · l’AI sta giocando' : ' · in attesa dell’avversario…') : ''}</small>`;
  const dis = !mine || B.busy > 0 || B.ap <= 0 ? ' disabled' : '';
  act.innerHTML = (B.act === 'strike' ? `<button data-a="fire" class="fire"${dis}>SPARA</button>` : `<button data-a="strike"${dis}>Colpo</button>`) + `<button data-a="attack" class="${B.act === 'attack' ? 'on' : ''}"${dis}>Attacca</button><button data-a="move" class="${B.act === 'move' ? 'on' : ''}"${dis}>Muovi</button><button data-a="supply"${dis}>Rifornisci</button><button data-a="recon" class="${B.act === 'recon' ? 'on' : ''}"${dis}>Ricognizione</button><button data-a="end" class="end"${mine && B.busy <= 0 ? '' : ' disabled'}>Fine turno</button>`;
  const hint = !mine ? (B.over ? '' : 'Turno dell’avversario: aspetta. Poi vedrai cosa hanno visto e sentito le tue unità.') : B.act === 'move' ? (B.sel ? `Tocca dove andare (fino a ${BUT[B.sel.kind].move} m)${B.sel.men ? ': un palazzo per entrarci' : ''}` : 'Tocca una tua unità da spostare') : B.act === 'attack' ? (B.sel ? `Tocca un nemico visibile in linea di tiro (portata ${BUT[B.sel.kind].range} m)${B.sel.veh ? ', o un palazzo sospetto da colpire' : ''}. Sparare ti fa scoprire` : 'Tocca una tua unità che deve sparare') : B.act === 'strike' ? 'Scegli l’arma, trascina o tocca la mappa per mirare, poi SPARA. Non ti scopre' : B.act === 'recon' ? (B.rmode === 'patrol' ? 'Pattuglia: tocca la tua squadra che deve perlustrare' : `Aereo: tocca il punto da fotografare (cerchio di ${BZ.RR} m). Oppure scegli un altro tipo di ricognizione nella lista`) : B.ap > 0 ? `Scegli un’azione (costa 1 punto, ne hai ${B.ap}). Il pulsante ? spiega le regole` : 'Azioni finite: premi Fine turno';
  $('#bhint').textContent = hint; if (B.act === 'strike') bWeapons();
}
window.__G.objList = objList; window.__G.objDone = objDone; window.__G.WEAPONS = WEAPONS; window.__G.CAR = CAR;
window.__bToWorld = (x, y) => bToWorld(x, y); window.__B = { get B() { return B; }, bScreenW: (x, z) => { camera.updateMatrixWorld(); return bScreen(x, z); }, bAiStep, startBattle, bMove, bAttack, bStrike, bEndTurn, bSupply, bRecon, bShootBld, bPos, bAlive, bCount, bSees, bAutoDeploy, bDeploy, bLOS, bBldAt, bCanStand, bWorldOf, bLocal, bRender, bApplyVis };
function bDraw() { // markers floating above the units, last known enemy positions, range rings; zones and front line are drawn in 3D
  if (!S.map) { bsvg.innerHTML = ''; return; } camera.updateMatrixWorld(); const v = bView(), f = (n) => n.toFixed(1); let h = '';
  const P = (x, y, z) => { _mp.set(x, y, z).project(camera); return [(_mp.x * 0.5 + 0.5) * innerWidth, (-_mp.y * 0.5 + 0.5) * innerHeight, _mp.z]; };
  const ring = (x, z, R, attr) => { const pts = []; for (let i = 0; i <= 48; i++) { const a = i / 48 * 6.2832, px = x + Math.cos(a) * R, pz = z + Math.sin(a) * R, q = P(px, W.H(px, pz) + 2, pz); if (q[2] > 1) return ''; pts.push(f(q[0]) + ',' + f(q[1])); } return `<polyline points="${pts.join(' ')}" ${attr}/>`; };
  if (B.rvPing) h += ring(B.rvPing.x, B.rvPing.z, (B.rvPing.r || BZ.RR) * (1.15 - B.rvPing.t / 2.5 * 0.15), `fill="rgba(255,210,74,.08)" stroke="#ffd24a" stroke-width="2" opacity="${(B.rvPing.t / 2.5).toFixed(2)}"`);
  const sel = B.sel; if (sel && sel.placed && bAlive(sel) && myTurn() && bFighting() && (B.act === 'move' || B.act === 'attack')) { bPos(sel); h += ring(sel.x, sel.z, B.act === 'attack' ? BUT[sel.kind].range : BUT[sel.kind].move, `fill="rgba(255,255,255,.07)" stroke="${B.act === 'attack' ? '#ff8a6a' : '#ffffff'}" stroke-width="1.6" stroke-dasharray="8 6"`); }
  const far = S.map.h > 1500, near = S.map.h < 700;
  for (const [id, g] of Object.entries(B.seen[v])) { const u = B.units.find((x) => x.id === id); if (!u || (u.vis && bAlive(u))) continue; const gy = W.H(g.x, g.z), [x0, y0, z0] = P(g.x, gy, g.z), [x, y] = P(g.x, gy + 14, g.z); if (z0 > 1) continue; // last known position
    h += `<line x1="${f(x0)}" y1="${f(y0)}" x2="${f(x)}" y2="${f(y)}" stroke="${BSIDE[u.side].col}" stroke-opacity=".6" stroke-width="1.2"/><circle cx="${f(x)}" cy="${f(y)}" r="9" fill="rgba(0,0,0,.45)" stroke="${BSIDE[u.side].col}" stroke-width="1.6" stroke-dasharray="3 3"/><text x="${f(x)}" y="${f(y + 4)}" fill="${BSIDE[u.side].col}">?</text>${far ? '' : `<text x="${f(x)}" y="${f(y - 14)}" fill="#cfc6ad">${BUT[g.k].short}${g.b ? ' ▣' : ''} · ${g.r ? 'radio ' : g.h ? 'sentito ' : ''}t${Math.max(1, Math.floor((g.t - 2) / 2) + 1)}</text>`}`; }
  for (const u of B.units) { if (!u.placed || !bAlive(u) || (u.side !== v && !u.vis)) continue; bPos(u); const gy = W.H(u.x, u.z), top = gy + (u.bld ? u.bld.h + 10 : u.veh ? 12 : 9), [x0, y0, z0] = P(u.x, gy + 1, u.z), [x, y] = P(u.x, top, u.z); if (z0 > 1) continue;
    const c = BSIDE[u.side].col, isSel = u === sel, own = u.side === v, r = isSel ? 10 : near ? 6 : 8;
    const lab = (u.kind === 'squad' ? 'SQ' + u.n + ' ×' + bCount(u) : u.kind === 'cmd' ? 'COMANDO' : u.kind === 'dep' ? 'DEPOSITO' : BUT[u.kind].short + ' ' + u.n) + (u.bld ? ' ▣' : '') + (own && u.side === B.side && myTurn() && bFighting() ? (u.moved ? ' ·M' : '') + (u.shot ? ' ·S' : '') : '') + (own && u.rev >= B.turn + 1 && bFighting() ? ' · scoperta' : '');
    h += `<line x1="${f(x0)}" y1="${f(y0)}" x2="${f(x)}" y2="${f(y)}" stroke="${c}" stroke-opacity=".75" stroke-width="1.3"/>`; // a thin stem down to the unit itself, so the unit stays in view
    h += u.veh ? `<rect x="${f(x - r)}" y="${f(y - r)}" width="${2 * r}" height="${2 * r}" rx="3" fill="${c}" fill-opacity=".85" stroke="${isSel ? '#fff' : '#111'}" stroke-width="${isSel ? 3 : 1.5}"/>` : u.bld ? `<rect x="${f(x - r)}" y="${f(y - r)}" width="${2 * r}" height="${2 * r}" fill="rgba(0,0,0,.5)" stroke="${isSel ? '#fff' : c}" stroke-width="${isSel ? 3 : 2.2}"/><circle cx="${f(x)}" cy="${f(y)}" r="${r * 0.55}" fill="${c}"/>` : `<circle cx="${f(x)}" cy="${f(y)}" r="${r}" fill="${c}" fill-opacity=".85" stroke="${isSel ? '#fff' : '#111'}" stroke-width="${isSel ? 3 : 1.5}"/>`;
    if (!far || isSel || own) h += `<text x="${f(x)}" y="${f(y - r - 6)}" fill="${c}">${lab}</text>`; }
  if (bsvg._h !== h) { bsvg._h = h; bsvg.innerHTML = h; }
}
resize();
renderMenu();
goMenu();
payBoot();
requestAnimationFrame(frame);
