// A* över terrängrutnätet. Kostnaden är tidsåtgång per meter relativt öppen mark.
const CELL = 30, INF = 1e9;
//             öppet skog  kärr  vatten vad  bro  by   väg   åker
export const COST = {
  inf:  [1, 1.6, 2.6, INF, 2.0, 1, 1.15, 0.8, 1.05],
  cav:  [1, 2.5, 3.6, INF, 1.7, 1, 1.3, 0.85, 1.05],
  art:  [1, 4.0, 8.0, INF, 4.0, 1, 1.2, 0.7, 1.25],
  road: [1, 1.9, 4.0, INF, 7.0, 1, 0.9, 0.5, 1.0],
};
const DI = [1, -1, 0, 0, 1, 1, -1, -1], DJ = [0, 0, 1, -1, 1, -1, 1, -1];
let buf = null;
function buffers(n) {
  if (!buf || buf.g.length < n) buf = { g: new Float32Array(n), from: new Int32Array(n), stamp: new Int32Array(n), done: new Int32Array(n), run: 0 };
  buf.run++;
  return buf;
}

export function findPath(w, sx, sz, tx, tz, kind) {
  const G = w.G, cost = COST[kind], s = w.cellIdx(sx, sz), t = w.cellIdx(tx, tz), { g, from, stamp, done, run } = buffers(G * G);
  const ti = t % G, tj = (t / G) | 0, minC = 0.7;
  const heur = k => { const a = Math.abs(k % G - ti), b = Math.abs(((k / G) | 0) - tj); return CELL * minC * (Math.max(a, b) + 0.414 * Math.min(a, b)); };
  const heap = [], pr = [];
  const push = (k, p) => { let i = heap.length; heap.push(k); pr.push(p); while (i) { const q = (i - 1) >> 1; if (pr[q] <= p) break; heap[i] = heap[q]; pr[i] = pr[q]; i = q; } heap[i] = k; pr[i] = p; };
  const pop = () => {
    const top = heap[0], k = heap.pop(), p = pr.pop(), n = heap.length;
    if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && pr[c + 1] < pr[c]) c++; if (pr[c] >= p) break; heap[i] = heap[c]; pr[i] = pr[c]; i = c; } heap[i] = k; pr[i] = p; }
    return top;
  };
  g[s] = 0; from[s] = -1; stamp[s] = run; push(s, heur(s));
  let best = s, bestH = heur(s), ok = false;
  while (heap.length) {
    const k = pop();
    if (done[k] === run) continue;
    done[k] = run;
    if (k === t) { best = k; ok = true; break; }
    const hk = heur(k); if (hk < bestH) { bestH = hk; best = k; }
    const i = k % G, j = (k / G) | 0, hh = w.height((i + 0.5) * CELL, (j + 0.5) * CELL);
    for (let d = 0; d < 8; d++) {
      const a = i + DI[d], b = j + DJ[d];
      if (a < 0 || b < 0 || a >= G || b >= G) continue;
      const q = b * G + a;
      if (done[q] === run) continue;
      const c = cost[w.cell[q]];
      if (c >= INF) continue;
      if (d > 3 && (cost[w.cell[j * G + a]] >= INF || cost[w.cell[b * G + i]] >= INF)) continue;
      const len = d > 3 ? CELL * 1.414 : CELL, sl = Math.abs(w.height((a + 0.5) * CELL, (b + 0.5) * CELL) - hh) / len;
      const ng = g[k] + len * c * (1 + sl * 4);
      if (stamp[q] !== run || ng < g[q]) { stamp[q] = run; g[q] = ng; from[q] = k; push(q, ng + heur(q)); }
    }
  }
  const cells = [];
  for (let k = best; k !== -1; k = from[k]) cells.push(k);
  cells.reverse();
  return { ok, cells, points: toPoints(w, cells, sx, sz, ok ? [tx, tz] : null, cost) };
}

// Kostnad längs en rak linje. Broar räknas som hinder så att genvägar aldrig hamnar bredvid bron.
export function lineCost(w, ax, az, bx, bz, cost) {
  const d = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(d / 9)); let s = 0;
  for (let i = 0; i <= n; i++) {
    const t = w.cell[w.cellIdx(ax + (bx - ax) * i / n, az + (bz - az) * i / n)];
    if (cost[t] >= INF || t === 5) return INF;
    s += cost[t] * d / (n + 1);
  }
  return s;
}

function toPoints(w, cells, sx, sz, end, cost) {
  // Dela upp i brosträckor (snäpps till brons mittlinje) och fria sträckor (rätas ut)
  const out = []; let free = [[sx, sz]];
  const flush = () => { if (free.length > 1) out.push(...straighten(w, free, cost)); free = []; };
  for (let i = 1; i < cells.length; i++) {
    const k = cells[i], b = w.cellBridge[k];
    if (b < 0) { free.push([(k % w.G + 0.5) * CELL, (((k / w.G) | 0) + 0.5) * CELL]); continue; }
    let j = i; while (j + 1 < cells.length && w.cellBridge[cells[j + 1]] === b) j++;
    const br = w.bridges[b], h = br.len / 2 + 4, last = free[free.length - 1] || out[out.length - 1];
    const e = [[br.x - br.dx * h, br.z - br.dz * h], [br.x + br.dx * h, br.z + br.dz * h]];
    const d = p => Math.hypot(p[0] - last[0], p[1] - last[1]);
    // Utfarten är den ände som ligger närmast nästa ruta (viktigt när man redan står på bron)
    if (j + 1 < cells.length) {
      const nx = (cells[j + 1] % w.G + 0.5) * CELL, nz = (((cells[j + 1] / w.G) | 0) + 0.5) * CELL;
      if (Math.hypot(e[0][0] - nx, e[0][1] - nz) < Math.hypot(e[1][0] - nx, e[1][1] - nz)) e.reverse();
    } else if (d(e[0]) > d(e[1])) e.reverse();
    if (w.cellBridge[cells[0]] !== b) free.push(e[0]);
    else free.push(onAxis(br, sx, sz)); // startar på bron: in till mittlinjen först
    flush();
    if (j + 1 < cells.length || !end) { out.push(e[1]); free = [e[1]]; } else free = [e[0]];
    i = j;
  }
  const tb = w.cellBridge[cells[cells.length - 1]];
  if (end && tb >= 0) end = onAxis(w.bridges[tb], ...end);
  if (end) { if (free.length > 1) free.pop(); free.push(end); }
  if (free.length === 1 && end) out.push(end); else flush();
  return out;
}
// Närmaste punkt på brons mittlinje, eller brofästet om man står på stranden
function onAxis(b, x, z) {
  let l = (x - b.x) * b.dx + (z - b.z) * b.dz;
  if (Math.abs(l) > b.len / 2 - 14) l = Math.sign(l) * (b.len / 2 + 4);
  return [b.x + b.dx * l, b.z + b.dz * l];
}
function straighten(w, p, cost) {
  const cum = [0];
  for (let i = 1; i < p.length; i++) { const c = lineCost(w, ...p[i - 1], ...p[i], cost); cum.push(cum[i - 1] + (c >= INF ? 60 : c)); }
  const out = []; let i = 0;
  while (i < p.length - 1) {
    let j = i + 1;
    for (let k = i + 2; k < Math.min(p.length, i + 45); k++) if (lineCost(w, ...p[i], ...p[k], cost) <= (cum[k] - cum[i]) * 1.03 + 2) j = k;
    out.push(p[j]); i = j;
  }
  return out;
}
