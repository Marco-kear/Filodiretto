// Career: missions unlock in order, each one unlocks new weapons or ammunition; credits buy ammo and customisations.
export const ORDER = ['fiume', 'valle', 'periferia', 'porto', 'oasi', 'montagna', 'base', 'industria', 'fronte', 'metropoli', 'aeroporto', 'notte', 'altopiano', 'gola', 'deserto', 'steppa', 'fiordo', 'oceano', 'arcipelago', 'ghiacciaio'];
// what each mission unlocks the first time it is completed
export const UNLOCK = {
  fiume: ['mg_tr', 'mg_ap'], valle: ['tow_frag'], periferia: ['sniper_sub', 'sniper_ap'], porto: ['jav_mp'],
  oasi: ['mortar_smk', 'agl_smk'], montagna: ['agl_tb', 'mortar_gd'], base: ['tow_tdm'], industria: ['cruise_pen'],
  fronte: ['mg_inc', 'mg_he', 'fab3000', 'fab3000tb'], metropoli: ['sniper_he', 'oreshnik'], aeroporto: ['nuke1'], notte: ['nuke2', 'icbm'], fiordo: ['b61'],
};
// available from the start
// everything the game had before the career existed stays available from the start
export const BASE = ['tow', 'towtb', 'javelin', 'mg', 'sniper', 'agl', 'mortar', 'cruise', 'cluster', 'srbm', 'foab', 'recon', 'rpg', 'barrett', 'howitzer', 'mlrs', 'lgb', 'squad', 'ifv', 'mbt', 'heli', 'air', 'fab500', 'fab500tb', 'fab1500', 'fab1500tb', 'iskm', 'iskk', 'kh22', 'kinzhal', 'zircon', 'gbu28', 'mop', 'navgun', 'harpoon', 'tomahawk', 'torpedo'];
// in free play these are unlimited once unlocked; everything else comes out of what you bought
export const CHEAP = ['navgun', 'harpoon', 'tomahawk', 'torpedo', 'gbu28', 'mop', 'fab500', 'fab500tb', 'fab1500', 'fab1500tb', 'iskm', 'iskk', 'kh22', 'kinzhal', 'zircon', 'rpg', 'barrett', 'howitzer', 'mlrs', 'lgb', 'squad', 'ifv', 'mbt', 'heli', 'air', 'tow', 'towtb', 'tow_frag', 'javelin', 'jav_mp', 'mg', 'mg_tr', 'mg_ap', 'sniper', 'sniper_sub', 'sniper_ap', 'agl', 'agl_smk', 'mortar', 'mortar_smk', 'cruise', 'cluster', 'srbm'];
// shop: [weapon/ammo key, rounds per pack, price]
export const SHOP = [
  ['tow', 2, 2400], ['tow_frag', 2, 3000], ['tow_tdm', 2, 5200], ['towtb', 2, 6800],
  ['javelin', 2, 6000], ['jav_mp', 2, 6400],
  ['mg', 200, 300], ['mg_tr', 200, 500], ['mg_ap', 100, 1400], ['mg_inc', 100, 8500], ['mg_he', 100, 12000],
  ['sniper', 10, 300], ['sniper_sub', 10, 900], ['sniper_ap', 10, 1600], ['sniper_he', 10, 9500],
  ['agl', 40, 1200], ['agl_smk', 20, 1400], ['agl_tb', 20, 11000],
  ['mortar', 6, 1800], ['mortar_smk', 6, 1300], ['mortar_gd', 4, 7500],
  ['recon', 1, 5000], ['cruise', 1, 15000], ['cruise_pen', 1, 24000], ['cluster', 1, 18000], ['srbm', 1, 45000], ['foab', 1, 95000], ['nuke1', 1, 260000], ['nuke2', 1, 950000], ['fab3000', 1, 70000], ['fab3000tb', 1, 90000], ['oreshnik', 1, 400000], ['icbm', 1, 1800000], ['b61', 1, 650000],
];
export const COSM = [
  { id: 'camo_std', grp: 'camo', label: 'Verde NATO', price: 0, val: 0x5c6633 }, { id: 'camo_des', grp: 'camo', label: 'Deserto', price: 4000, val: 0xb39d6c },
  { id: 'camo_wood', grp: 'camo', label: 'Bosco', price: 5000, val: 0x3c4628 }, { id: 'camo_blk', grp: 'camo', label: 'Nero opaco', price: 5000, val: 0x2a2b2c },
  { id: 'camo_urb', grp: 'camo', label: 'Urbano', price: 6500, val: 0x70747a }, { id: 'camo_win', grp: 'camo', label: 'Invernale', price: 7000, val: 0xd6d8d4 },
  { id: 'camo_sand', grp: 'camo', label: 'Terra di Siena', price: 8000, val: 0x9a6a46 },
  { id: 'ret_std', grp: 'ret', label: 'Reticolo standard', price: 0 }, { id: 'ret_mil', grp: 'ret', label: 'Reticolo mil-dot', price: 3000 },
  { id: 'ret_chev', grp: 'ret', label: 'Reticolo a chevron', price: 3500 }, { id: 'ret_dot', grp: 'ret', label: 'Cerchio e punto', price: 3500 },
  { id: 'rc_blk', grp: 'rc', label: 'Reticolo nero', price: 0, val: 'rgba(8,8,8,.9)' }, { id: 'rc_red', grp: 'rc', label: 'Reticolo rosso', price: 2000, val: 'rgba(235,40,30,.95)' },
  { id: 'rc_grn', grp: 'rc', label: 'Reticolo verde', price: 2000, val: 'rgba(60,240,90,.95)' }, { id: 'rc_amb', grp: 'rc', label: 'Reticolo ambra', price: 2500, val: 'rgba(255,180,40,.95)' },
];
const KEY = 'filoguidato.career.v1';
function def() { return { credits: 6000, done: {}, inv: {}, owned: { camo_std: 1, ret_std: 1, rc_blk: 1 }, cos: { camo: 'camo_std', ret: 'ret_std', rc: 'rc_blk' }, earned: 0 }; }
function load() { try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s) { const d = def(); return Object.assign(d, s, { owned: Object.assign(d.owned, s.owned), cos: Object.assign(d.cos, s.cos) }); } } catch (e) { /* storage blocked */ } return def(); }
export const C = load();
// credits from the shop or from a code; codes are kept as SHA-256 hashes, used once per player unless marked reuse
export function addCredits(n) { C.credits = Math.max(0, (C.credits || 0) + n); save(); }
export const CODES = { '08b41cb3c7b80b2624a544c24a73278dad6b3f10c66a99981ad7aef4a7a6efb1': { credits: 500000, label: 'Pacchetto di prova', reuse: true } };
export async function redeem(code) {
  const s = String(code || '').trim().toLowerCase(); if (!s) return { ok: false, msg: 'Scrivi un codice' };
  let h = ''; try { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); h = [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join(''); } catch (e) { return { ok: false, msg: 'Il browser non permette di verificare il codice' }; }
  const c = CODES[h]; if (!c) return { ok: false, msg: 'Codice non valido' };
  C.codes ||= {}; if (C.codes[h] && !c.reuse) return { ok: false, msg: 'Codice già usato' };
  C.codes[h] = Date.now(); addCredits(c.credits); return { ok: true, msg: `${c.label}: +${c.credits.toLocaleString('it-IT')} crediti`, credits: c.credits };
}
export function save() { try { localStorage.setItem(KEY, JSON.stringify(C)); } catch (e) { /* storage blocked */ } }
export function isOpen(id) { const i = ORDER.indexOf(id); return i <= 0 || !!C.done[ORDER[i - 1]]; }
export function unlocked() { const s = new Set(BASE); for (const id of ORDER) if (C.done[id]) for (const k of UNLOCK[id] || []) s.add(k); return s; }
export function source(k) { for (const id in UNLOCK) if (UNLOCK[id].includes(k)) return id; return null; }
export function cos(grp) { const id = C.cos[grp]; return COSM.find((c) => c.id === id) || COSM.find((c) => c.grp === grp); }
export function buy(k) {
  const it = SHOP.find((s) => s[0] === k); if (!it || !unlocked().has(k) || C.credits < it[2]) return false;
  C.credits -= it[2]; C.inv[k] = (C.inv[k] || 0) + it[1]; save(); return true;
}
export function buyCos(id) {
  const c = COSM.find((x) => x.id === id); if (!c) return false;
  if (!C.owned[id]) { if (C.credits < c.price) return false; C.credits -= c.price; C.owned[id] = 1; }
  C.cos[c.grp] = id; save(); return true;
}
// credits for a finished mission; first completion unlocks new kit
export function reward(id, win, score, civDead) {
  let cr = win ? 3000 + score * 0.8 + (civDead === 0 ? 4000 : Math.max(0, 2000 - civDead * 40)) : score * 0.25;
  const first = win && !C.done[id]; if (first) cr += 5000;
  cr = Math.max(0, Math.round(cr / 10) * 10); C.credits += cr; C.earned += cr;
  const news = first ? (UNLOCK[id] || []) : []; if (win) C.done[id] = 1; save();
  return { credits: cr, news, first, next: first ? ORDER[ORDER.indexOf(id) + 1] : null };
}
// after a mission: what was used beyond the mission's own issue comes out of the inventory
export function settle(base, start, left) {
  for (const k in start) { const used = Math.max(0, start[k] - (left[k] ?? 0)), fromInv = Math.max(0, used - (base[k] || 0)); if (fromInv && C.inv[k]) C.inv[k] = Math.max(0, C.inv[k] - fromInv); }
  save();
}
