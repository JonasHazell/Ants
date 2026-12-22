// Datorgeneralen använder exakt samma ordersystem som spelaren.
import { rng, clamp } from './rng.js';
import { newUnit, canAfford, TYPES } from './armies.js';
import { T } from './world.js';

const good = w => (x, z) => { const t = w.terrainAt(x, z); return t !== T.FOREST && t !== T.SWAMP && t !== T.FORD && t !== T.BRIDGE; };

// Ställ upp en balanserad armé på två linjer med kavalleri på flyglarna
export function autoDeploy(w, army, r = rng(w.seed + army.side)) {
  army.units = [];
  const mix = ['inf', 'inf', 'cav', 'inf', 'art', 'inf', 'cav', 'inf', 'inf', 'art', 'cav', 'inf'], list = [];
  let left = army.budget;
  for (let i = 0; i < 60 && left >= 10; i++) { const t = mix[i % mix.length]; if (TYPES[t].cost <= left) { list.push(t); left -= TYPES[t].cost; } }
  const by = t => list.filter(x => x === t).length, q = w.zone(army.side), front = army.side === 0 ? q.z0 + 70 : q.z1 - 70, back = army.side === 0 ? 1 : -1;
  const cx = w.size / 2 + r.range(-0.08, 0.08) * w.size;
  const put = (type, x, z) => {
    if (!canAfford(army, type)) return;
    const free = (a, b) => w.inZone(army.side, a, b) && army.units.every(u => Math.abs(u.x - a) > 135 || Math.abs(u.z - b) > 65), g = good(w);
    let [px, pz] = w.snap(x, z, (a, b) => g(a, b) && free(a, b));
    if (!free(px, pz)) [px, pz] = w.snap(x, z, free);
    army.units.push(newUnit(army, type, px, pz));
  };
  const nI = by('inf'), f1 = Math.ceil(nI * 0.6), nC = by('cav'), nA = by('art');
  for (let i = 0; i < f1; i++) put('inf', cx + (i - (f1 - 1) / 2) * 170, front + back * 40);
  for (let i = 0; i < nI - f1; i++) put('inf', cx + (i - (nI - f1 - 1) / 2) * 200, front + back * 230);
  for (let i = 0; i < nC; i++) put('cav', cx + (i % 2 ? 1 : -1) * (f1 * 85 + 150 + Math.floor(i / 2) * 160), front + back * 110);
  for (let i = 0; i < nA; i++) put('art', cx + (i - (nA - 1) / 2) * 420, front + back * 135);
}

const highGround = (w, x, z, rad, r) => {
  let best = null, bs = -1e9; const g = good(w);
  for (let i = 0; i < 70; i++) {
    const a = r() * 6.283, d = Math.sqrt(r()) * rad, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
    if (!w.passable(px, pz) || !g(px, pz)) continue;
    const s = w.height(px, pz) - d / rad * 6;
    if (s > bs) { bs = s; best = [px, pz]; }
  }
  return best || w.snap(x, z);
};

export function aiPlan(w, army, seed) {
  const r = rng(seed * 13 + 7), S = w.size, me = army.side, home = me === 0 ? 1 : -1, main = w.villages[0];
  autoDeploy(w, army, r);
  const inf = army.units.filter(u => u.type === 'inf').sort((a, b) => a.x - b.x), cav = army.units.filter(u => u.type === 'cav').sort((a, b) => a.x - b.x), art = army.units.filter(u => u.type === 'art');
  const roll = r(), style = roll < 0.4 ? 'anfall' : roll < 0.68 ? 'flank' : 'försvar', wing = r() < 0.5 ? -1 : 1;
  const face = me === 0 ? -Math.PI / 2 : Math.PI / 2;
  const mv = (x, z, f = face) => { const [a, b] = w.snap(clamp(x, 100, S - 100), clamp(z, 100, S - 100), good(w)); return { t: 'move', x: a, z: b, f }; };
  const line = style === 'försvar' ? S / 2 + home * S * 0.1 : S / 2 + home * S * 0.045;
  const cx = main.x + (style === 'flank' ? wing * S * 0.13 : 0);
  const n1 = Math.ceil(inf.length * 0.6);

  inf.forEach((u, i) => {
    const first = i < n1, k = first ? i - (n1 - 1) / 2 : i - n1 - (inf.length - n1 - 1) / 2;
    const p = mv(cx + k * 180, line + (first ? 0 : home * 190));
    if (style === 'försvar') {
      u.steps = first ? [p, { t: 'dig' }] : [p];
      if (!first) u.triggers.push({ cond: { t: 'zone', x: cx, z: line, r: 260 }, steps: [{ t: 'attack' }] });
      u.triggers.push({ cond: { t: 'time', min: 62 + Math.round(r() * 8) }, steps: [{ t: 'attack' }] });
    } else {
      u.steps = [p, { t: 'wait', min: first ? 4 : 6 }, { t: 'attack' }];
      if (!first && r() < 0.6) u.stance = 'charge';
    }
    if (r() < 0.35) u.triggers.push({ cond: { t: 'loss', p: 45 }, steps: [mv(cx + k * 180, line + home * 480), { t: 'dig' }] });
  });
  art.forEach((u, i) => {
    const k = i - (art.length - 1) / 2, [x, z] = highGround(w, cx + k * 420, line + home * (style === 'försvar' ? 170 : 210), 230, r);
    u.steps = [{ t: 'move', x, z, f: face }, ...(style === 'försvar' ? [{ t: 'dig' }] : [])];
    u.triggers.push({ cond: { t: 'near', r: 130 }, steps: [mv(x, z + home * 500)] });
  });
  cav.forEach((u, i) => {
    const s = i < cav.length / 2 ? -1 : 1, off = inf.length * 60 + 330 + (i % 2) * 150;
    if (style === 'försvar') {
      u.steps = [mv(cx + s * off * 0.8, line + home * 260)]; u.stance = 'stand';
      u.triggers.push({ cond: { t: 'zone', x: cx + s * 250, z: line - home * 60, r: 380 }, steps: [{ t: 'attack' }] }, { cond: { t: 'time', min: 66 }, steps: [{ t: 'attack' }] });
    } else {
      u.steps = [mv(cx + s * off, line + home * 80), { t: 'wait', min: style === 'flank' && s === wing ? 9 : 13 }, mv(cx + s * (off + 180), line - home * 330), { t: 'attack' }];
    }
  });
  army.style = style;
  return army;
}
