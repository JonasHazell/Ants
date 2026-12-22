// Slumpar fram slagfältet. Koordinater i meter: x åt öster, z åt söder. Vattenytan ligger på höjd 0.
import { rng, makeNoise, clamp, lerp, smooth } from './rng.js';
import { findPath } from './path.js';

export const T = { OPEN: 0, FOREST: 1, SWAMP: 2, WATER: 3, FORD: 4, BRIDGE: 5, VILLAGE: 6, ROAD: 7, FIELD: 8 };
export const TERRAIN_NAMES = ['Öppen mark', 'Skog', 'Kärr', 'Djupt vatten', 'Vadställe', 'Bro', 'By', 'Väg', 'Åker'];
export const CELL = 30;

export const THEMES = {
  slatt: {
    label: 'Skånska slätten', amp: 26, forest: 0.12, swamp: 0.02, lake: 0.015, fields: 0.55,
    names: ['Vallkärra', 'Borgeby', 'Fjelie', 'Stångby', 'Håstad', 'Norrvidinge', 'Örtofta', 'Igelösa', 'Hofterup'],
  },
  skog: {
    label: 'Småländska skogar', amp: 62, forest: 0.4, swamp: 0.06, lake: 0.06, fields: 0.18,
    names: ['Älmeboda', 'Hovmantorp', 'Lenhovda', 'Virestad', 'Ryssby', 'Linneryd', 'Sjösås', 'Tolg', 'Dädesjö'],
  },
  stapp: {
    label: 'Ukrainska stäppen', amp: 34, forest: 0.09, swamp: 0.02, lake: 0.01, fields: 0.25,
    names: ['Jakivtsi', 'Semenivka', 'Budysjtje', 'Reshetylivka', 'Petrivka', 'Opisjnja', 'Kobeljaky', 'Dykanka'],
  },
  baltikum: {
    label: 'Baltikum', amp: 30, forest: 0.27, swamp: 0.09, lake: 0.03, fields: 0.3,
    names: ['Lagena', 'Pühajõgi', 'Rappin', 'Errastfer', 'Hummelshof', 'Gemäuerthof', 'Wesenberg', 'Sagnitz'],
  },
};
export const SEASONS = { sommar: 'Sommar', host: 'Höst', vinter: 'Vinter' };
const HILLS = ['Galgbacken', 'Kvarnberget', 'Vårdkasen', 'Korpklinten', 'Hjortåsen', 'Kapellhöjden', 'Vargkullen', 'Långa åsen'];

export function generateWorld(opt) {
  for (let i = 0; ; i++) {
    const w = build(opt, i);
    if (w || i > 30) return w;
  }
}

function build({ seed, size = 6000, theme, season }, attempt) {
  const r = rng(seed * 31 + attempt * 7919 + 5);
  theme = THEMES[theme] ? theme : r.pick(Object.keys(THEMES));
  season = SEASONS[season] ? season : r.pick(Object.keys(SEASONS));
  const th = THEMES[theme], S = size, N = 385, step = S / (N - 1);
  const nBase = makeNoise(r() * 1e9), nLake = makeNoise(r() * 1e9), nFor = makeNoise(r() * 1e9), nSw = makeNoise(r() * 1e9), nField = makeNoise(r() * 1e9);

  // Floden beskrivs som en funktion v(u), längs öst-väst eller nord-syd
  const kind = r(), river = kind < 0.7 ? { ns: kind > 0.47 } : null;
  if (river) {
    const mid = S * (0.5 + r.range(-0.06, 0.06)) + (river.ns ? S * r.pick([-0.17, 0.17]) : 0);
    const a1 = S * r.range(0.03, 0.07), a2 = S * r.range(0.012, 0.028), p1 = r() * 6.3, p2 = r() * 6.3, k1 = r.range(1.0, 1.7) * 6.283 / S, k2 = r.range(3, 4.6) * 6.283 / S;
    river.w = r.range(23, 30);
    river.v = u => mid + a1 * Math.sin(u * k1 + p1) + a2 * Math.sin(u * k2 + p2);
    river.slope = u => a1 * k1 * Math.cos(u * k1 + p1) + a2 * k2 * Math.cos(u * k2 + p2);
    river.pos = u => river.ns ? [river.v(u), u] : [u, river.v(u)];
    river.uv = (x, z) => river.ns ? [z, x] : [x, z];
    const us = r.shuffle([0.2, 0.5, 0.78]).slice(0, r() < 0.55 ? 3 : 2);
    if (!us.includes(0.5)) us[0] = 0.5;
    river.bridgeU = us.map(u => S * (u + r.range(-0.05, 0.05)));
    river.fordU = r.shuffle([0.08, 0.35, 0.64, 0.92]).slice(0, r() < 0.5 ? 1 : 2).map(u => S * (u + r.range(-0.03, 0.03)));
  }

  // Tröskel för sjöar tas som kvantil så att andelen blir ungefär rätt oavsett brus
  const quant = (fn, share) => {
    const v = [];
    for (let i = 0; i < 1600; i++) v.push(fn(((i % 40) + 0.5) * S / 40, (Math.floor(i / 40) + 0.5) * S / 40));
    v.sort((a, b) => a - b);
    return v[Math.floor(clamp(share, 0, 0.999) * v.length)];
  };
  const lakeN = (x, z) => nLake.fbm(x / 1300, z / 1300, 3), lakeT = quant(lakeN, th.lake);

  const H = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = i * step, z = j * step;
    const b = clamp(nBase.fbm(x / 1700, z / 1700, 5) * 1.25 + 0.5, 0, 1.2);
    let h = 3.5 + th.amp * Math.pow(b, 1.7) * 1.35 + nBase.fbm(x / 160, z / 160, 2) * 1.6;
    const c = Math.hypot(x - S / 2, z - S / 2);
    const lk = smooth(lakeT + 0.07, lakeT - 0.015, lakeN(x, z)) * smooth(300, 650, c);
    h = lerp(h, -4, lk);
    if (river) {
      const [u, v] = river.uv(x, z), sl = river.slope(u), d = Math.abs(v - river.v(u)) / Math.hypot(1, sl);
      h = lerp(h, Math.min(h, 2.2), smooth(420, river.w + 10, d));
      let bed = -3.4;
      for (const f of river.fordU) bed = lerp(bed, -0.32, smooth(95, 55, Math.abs(u - f)));
      h = lerp(h, Math.min(h, bed), smooth(river.w + 14, river.w - 6, d));
    }
    H[j * N + i] = h;
  }

  const w = { seed, size: S, theme, season, themeLabel: th.label, seasonLabel: SEASONS[season], N, step, H, river, bridges: [], villages: [], houses: [], trees: [], hills: [], roads: [] };
  w.height = (x, z) => {
    const fx = clamp(x / step, 0, N - 1.001), fz = clamp(z / step, 0, N - 1.001), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * N + i;
    return (H[k] * (1 - u) + H[k + 1] * u) * (1 - v) + (H[k + N] * (1 - u) + H[k + N + 1] * u) * v;
  };

  if (river) for (const u of river.bridgeU) {
    const [x, z] = river.pos(u), s = river.slope(u);
    // Riktning tvärs över floden
    const a = river.ns ? Math.atan2(-s, 1) : Math.atan2(1, -s);
    const len = river.w * 2 + 44;
    w.bridges.push({ x, z, a, len, dx: Math.cos(a), dz: Math.sin(a), y: 2.6 });
  }
  const bridgeAt = (x, z, lat) => {
    for (let i = 0; i < w.bridges.length; i++) {
      const b = w.bridges[i], px = x - b.x, pz = z - b.z;
      if (Math.abs(px * b.dx + pz * b.dz) < b.len / 2 + 8 && Math.abs(-px * b.dz + pz * b.dx) < lat) return i;
    }
    return -1;
  };
  w.groundY = (x, z) => {
    const b = w.bridges.length ? bridgeAt(x, z, 9) : -1, h = w.height(x, z);
    return b >= 0 ? Math.max(h, w.bridges[b].y) : h;
  };

  // Byar: en i mitten (slagets mål) och några runt om
  const dry = (x, z, rad = 90) => {
    for (let a = 0; a < 8; a++) if (w.height(x + Math.cos(a * 0.785) * rad, z + Math.sin(a * 0.785) * rad) < 1) return false;
    return w.height(x, z) > 1;
  };
  const names = r.shuffle(th.names);
  for (let t = 0; t < 400 && !w.villages.length; t++) {
    const d = 120 + t * 3, x = S / 2 + r.range(-d, d) * 1.4, z = S / 2 + r.range(-d, d);
    if (dry(x, z, 130)) w.villages.push({ x, z, r: 115, name: names[0], main: true });
  }
  if (!w.villages.length) return null;
  const want = Math.round(3 + S / 2000);
  for (let t = 0; t < 600 && w.villages.length < want; t++) {
    const x = r.range(0.08, 0.92) * S, z = r.range(0.06, 0.94) * S;
    if (dry(x, z) && w.villages.every(v => Math.hypot(v.x - x, v.z - z) > S * 0.2)) w.villages.push({ x, z, r: 75, name: names[w.villages.length % names.length] });
  }

  // Marktäcke på höjdrutnätet
  const cover = w.cover = new Uint8Array(N * N);
  const forN = (x, z) => nFor.fbm(x / 900, z / 900, 4), forT = quant(forN, 1 - th.forest);
  const swN = (x, z) => nSw.fbm(x / 700, z / 700, 3) - w.height(x, z) * 0.02, swT = quant(swN, 1 - th.swamp);
  const ca = Math.cos(0.35), sa = Math.sin(0.35);
  // Åkertegar i ett svagt vridet rutnät
  w.fieldId = (x, z) => {
    const u = (x * ca + z * sa) / 210, v = (-x * sa + z * ca) / 130, iu = Math.floor(u), iv = Math.floor(v);
    return { id: ((iu * 73856093) ^ (iv * 19349663)) >>> 0, cx: ((iu + 0.5) * 210) * ca - ((iv + 0.5) * 130) * sa, cz: ((iu + 0.5) * 210) * sa + ((iv + 0.5) * 130) * ca, u: u - iu, v: v - iv };
  };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = i * step, z = j * step, h = H[j * N + i];
    if (h < 0.6) continue;
    let nearV = 1e9;
    for (const v of w.villages) nearV = Math.min(nearV, Math.hypot(v.x - x, v.z - z) - v.r);
    if (nearV > 60 && swN(x, z) > swT) { cover[j * N + i] = T.SWAMP; continue; }
    if (nearV > 90 && forN(x, z) > forT) { cover[j * N + i] = T.FOREST; continue; }
    const f = w.fieldId(x, z);
    let fv = 1e9;
    for (const v of w.villages) fv = Math.min(fv, Math.hypot(v.x - f.cx, v.z - f.cz));
    if (nField(f.cx / 1500, f.cz / 1500) * 0.6 + 0.5 + smooth(900, 250, fv) * 0.5 > 1.02 - th.fields * 0.75) cover[j * N + i] = T.FIELD;
  }
  w.coverAt = (x, z) => cover[clamp(Math.round(z / step), 0, N - 1) * N + clamp(Math.round(x / step), 0, N - 1)];

  // Rutnät för stigfinning
  const G = w.G = Math.ceil(S / CELL), cell = w.cell = new Uint8Array(G * G), cellBridge = w.cellBridge = new Int8Array(G * G).fill(-1);
  const classify = () => {
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      const x = (i + 0.5) * CELL, z = (j + 0.5) * CELL, k = j * G + i, q = CELL / 2;
      const m = Math.min(w.height(x, z), w.height(x - q, z - q), w.height(x + q, z - q), w.height(x - q, z + q), w.height(x + q, z + q));
      let t = m < -0.7 ? T.WATER : w.height(x, z) < 0.1 ? T.FORD : w.coverAt(x, z);
      if (t !== T.WATER && t !== T.FORD) for (const v of w.villages) if (Math.hypot(v.x - x, v.z - z) < v.r) t = T.VILLAGE;
      const b = w.bridges.length ? bridgeAt(x, z, 29) : -1;
      if (b >= 0) { t = T.BRIDGE; cellBridge[k] = b; }
      cell[k] = t;
    }
  };
  classify();
  w.cellIdx = (x, z) => clamp(Math.floor(z / CELL), 0, G - 1) * G + clamp(Math.floor(x / CELL), 0, G - 1);
  w.terrainAt = (x, z) => cell[w.cellIdx(x, z)];

  // Vägar: söder till norr genom huvudbyn, sedan mellan byarna
  const main = w.villages[0], ends = [];
  const edge = (z0) => {
    for (let t = 0; t < 60; t++) { const x = S * 0.5 + r.range(-1, 1) * S * 0.25; if (w.height(x, z0) > 1) return { x, z: z0 }; }
    return null;
  };
  const so = edge(S - 40), no = edge(40);
  if (!so || !no) return null;
  ends.push([so, main], [main, no]);
  for (const v of w.villages.slice(1)) ends.push([v, main]);
  const roadCells = [];
  for (const [a, b] of ends) {
    const p = findPath(w, a.x, a.z, b.x, b.z, 'road');
    if (!p.ok) { if (a === so || b === no) return null; continue; }
    const pts = [[a.x, a.z], ...p.points];
    w.roads.push(chaikin(pts));
    roadCells.push(...p.cells);
  }
  // Röj skog och kärr längs vägarna
  for (const rd of w.roads) for (const [x, z] of densify(rd, 10)) {
    const ci = Math.round(x / step), cj = Math.round(z / step);
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const i = ci + di, j = cj + dj;
      if (i >= 0 && j >= 0 && i < N && j < N) { const k = j * N + i; if (cover[k] === T.FOREST || cover[k] === T.SWAMP) cover[k] = T.OPEN; }
    }
  }
  classify();
  for (const k of roadCells) if (cell[k] !== T.BRIDGE && cell[k] !== T.WATER && cell[k] !== T.FORD && cell[k] !== T.VILLAGE) cell[k] = T.ROAD;

  // Vilka rutor går att nå från huvudbyn?
  const reach = w.reach = new Uint8Array(G * G), st = [w.cellIdx(main.x, main.z)];
  reach[st[0]] = 1;
  while (st.length) {
    const k = st.pop(), i = k % G, j = (k / G) | 0;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const a = i + di, b = j + dj;
      if (a < 0 || b < 0 || a >= G || b >= G) continue;
      const q = b * G + a;
      if (!reach[q] && cell[q] !== T.WATER) { reach[q] = 1; st.push(q); }
    }
  }
  w.passable = (x, z) => x >= 0 && z >= 0 && x < S && z < S && reach[w.cellIdx(x, z)] === 1;
  w.snap = (x, z, good) => {
    x = clamp(x, 45, S - 45); z = clamp(z, 45, S - 45);
    const ok = (a, b) => w.passable(a, b) && (!good || good(a, b));
    if (ok(x, z)) return [x, z];
    for (let d = 20; d < S; d += 20) for (let a = 0; a < 16; a++) {
      const nx = x + Math.cos(a * 0.3927) * d, nz = z + Math.sin(a * 0.3927) * d;
      if (nx > 40 && nz > 40 && nx < S - 40 && nz < S - 40 && ok(nx, nz)) return [nx, nz];
    }
    return [x, z];
  };
  // Uppställningszoner: söder (sida 0) och norr (sida 1)
  w.zone = side => side === 0 ? { z0: S * 0.79, z1: S - 45 } : { z0: 45, z1: S * 0.21 };
  w.inZone = (side, x, z) => { const q = w.zone(side); return x >= 45 && x <= S - 45 && z >= q.z0 && z <= q.z1; };
  for (const side of [0, 1]) {
    let ok = 0, n = 0; const q = w.zone(side);
    for (let x = 100; x < S; x += 100) for (let z = q.z0; z < q.z1; z += 100) { n++; if (w.passable(x, z)) ok++; }
    if (ok / n < 0.7) return null;
  }

  // Hus och kyrka
  const roadPts = w.roads.flatMap(rd => densify(rd, 12));
  const nearRoad = (x, z, d) => roadPts.some(p => Math.abs(p[0] - x) < d && Math.abs(p[1] - z) < d);
  for (const v of w.villages) {
    const n = v.main ? 22 : 11, mine = [];
    for (let t = 0; t < 300 && mine.length < n; t++) {
      const a = r() * 6.283, d = Math.sqrt(r()) * v.r, x = v.x + Math.cos(a) * d, z = v.z + Math.sin(a) * d;
      const church = v.main && !mine.length;
      if (w.height(x, z) < 1.2 || nearRoad(x, z, church ? 20 : 12) || mine.some(o => Math.hypot(o.x - x, o.z - z) < (o.church || church ? 36 : 20))) continue;
      mine.push({ x, z, a: Math.round(r() * 4) * 0.785 + r.range(-0.1, 0.1), church, l: r.range(10, 17), w: r.range(6.5, 8), red: r() < 0.45 });
    }
    w.houses.push(...mine);
  }

  // Träd
  const gap = S > 7000 ? 27 : 21;
  for (let z = gap / 2; z < S; z += gap) for (let x = gap / 2; x < S; x += gap) {
    const px = x + r.range(-0.45, 0.45) * gap, pz = z + r.range(-0.45, 0.45) * gap, c = w.coverAt(px, pz), h = w.height(px, pz);
    if (h < 0.8) continue;
    const p = c === T.FOREST ? 0.93 : c === T.SWAMP ? 0.12 : c === T.FIELD ? 0.0015 : 0.012;
    if (r() > p || nearVillageHouse(w, px, pz)) continue;
    if (c !== T.FOREST && nearRoad(px, pz, 9)) continue;
    const pine = theme === 'skog' ? 0.75 : theme === 'baltikum' ? 0.55 : 0.12;
    w.trees.push({ x: px, z: pz, pine: r() < (c === T.FOREST ? pine : pine * 0.4), s: r.range(0.75, 1.3) * (c === T.SWAMP ? 0.55 : 1), a: r() * 6.283, t: r() });
  }

  // Namngivna höjder
  const cand = [];
  for (let j = 12; j < N - 12; j += 4) for (let i = 12; i < N - 12; i += 4) {
    const h = H[j * N + i]; let top = true;
    for (let a = 0; a < 8 && top; a++) if (H[(j + Math.round(Math.sin(a * 0.785) * 11)) * N + i + Math.round(Math.cos(a * 0.785) * 11)] > h) top = false;
    if (top) cand.push({ x: i * step, z: j * step, h });
  }
  cand.sort((a, b) => b.h - a.h);
  const hn = r.shuffle(HILLS);
  for (const c of cand) if (w.hills.length < 6 && w.hills.every(o => Math.hypot(o.x - c.x, o.z - c.z) > S * 0.14) && w.villages.every(o => Math.hypot(o.x - c.x, o.z - c.z) > S * 0.085)) w.hills.push({ ...c, name: hn[w.hills.length] });

  w.maxH = H.reduce((a, b) => Math.max(a, b), 0);
  w.name = main.name;
  return w;
}

function nearVillageHouse(w, x, z) {
  for (const h of w.houses) if (Math.abs(h.x - x) < 14 && Math.abs(h.z - z) < 14) return true;
  return false;
}
export function chaikin(p, n = 2) {
  for (let k = 0; k < n; k++) {
    const o = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const [a, b] = [p[i], p[i + 1]];
      o.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    o.push(p[p.length - 1]); p = o;
  }
  return p;
}
export function densify(p, d) {
  const o = [];
  for (let i = 0; i < p.length - 1; i++) {
    const [a, b] = [p[i], p[i + 1]], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / d));
    for (let k = 0; k < n; k++) o.push([lerp(a[0], b[0], k / n), lerp(a[1], b[1], k / n)]);
  }
  o.push(p[p.length - 1]);
  return o;
}

// Fri sikt mellan två punkter: höjder skymmer, och skog efter en bit
export function lineOfSight(w, ax, az, bx, bz) {
  const d = Math.hypot(bx - ax, bz - az), n = Math.max(2, Math.ceil(d / 25)), ha = w.height(ax, az) + 5, hb = w.height(bx, bz) + 5;
  let wood = 0;
  for (let i = 1; i < n; i++) {
    const t = i / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
    if (w.height(x, z) > ha + (hb - ha) * t) return false;
    if (w.coverAt(x, z) === T.FOREST) { wood += d / n; if (wood > 110) return false; }
  }
  return true;
}
