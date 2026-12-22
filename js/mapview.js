// Ritar världen som en fältmätarkarta och symbolerna ovanpå den.
import { T, densify } from './world.js';
import { rng, clamp } from './rng.js';
import { NATIONS } from './armies.js';

export const INK = '#26323f';
const PX = 3072;

export function mapImage(w) {
  if (w.mapCanvas) return w.mapCanvas;
  const c = document.createElement('canvas'); c.width = c.height = PX;
  const g = c.getContext('2d'), k = PX / w.size, r = rng(w.seed + 77), { N, H, step } = w;
  // Grundton, laverad per marktyp med svag bergsskuggning
  const im = new ImageData(768, 768), d = im.data, q = w.size / 768;
  for (let j = 0; j < 768; j++) for (let i = 0; i < 768; i++) {
    const x = (i + 0.5) * q, z = (j + 0.5) * q, h = w.height(x, z), t = w.coverAt(x, z), o = (j * 768 + i) * 4;
    const sh = clamp((w.height(x + 14, z + 14) - w.height(x - 14, z - 14)) * -2.6, -24, 24), n = (r() - 0.5) * 7;
    let R = 229, G = 229, B = 206;
    if (h < 0) { R = 158; G = 190; B = 196; } else if (t === T.FOREST) { R = 180; G = 196; B = 149; } else if (t === T.SWAMP) { R = 196; G = 208; B = 189; } else if (t === T.FIELD) { const f = w.fieldId(x, z).id % 3; R = [232, 224, 218][f]; G = [218, 222, 208][f]; B = [170, 178, 164][f]; }
    const s = h < 0 ? 0 : sh;
    d[o] = R + s + n; d[o + 1] = G + s + n; d[o + 2] = B + s + n; d[o + 3] = 255;
  }
  const t = document.createElement('canvas'); t.width = t.height = 768; t.getContext('2d').putImageData(im, 0, 0);
  g.imageSmoothingQuality = 'high'; g.drawImage(t, 0, 0, PX, PX);
  g.lineCap = g.lineJoin = 'round';

  // Höjdkurvor och strandlinjer
  const contour = (lv, col, lw) => {
    g.beginPath();
    const s = step * k;
    for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) {
      const o = j * N + i, a = H[o] - lv, b = H[o + 1] - lv, c2 = H[o + N + 1] - lv, e = H[o + N] - lv;
      const m = (a > 0) | ((b > 0) << 1) | ((c2 > 0) << 2) | ((e > 0) << 3);
      if (m === 0 || m === 15) continue;
      const p = [];
      if ((a > 0) !== (b > 0)) p.push([i + a / (a - b), j]);
      if ((b > 0) !== (c2 > 0)) p.push([i + 1, j + b / (b - c2)]);
      if ((c2 > 0) !== (e > 0)) p.push([i + e / (e - c2), j + 1]);
      if ((e > 0) !== (a > 0)) p.push([i, j + a / (a - e)]);
      for (let n = 0; n + 1 < p.length; n += 2) { g.moveTo(p[n][0] * s, p[n][1] * s); g.lineTo(p[n + 1][0] * s, p[n + 1][1] * s); }
    }
    g.strokeStyle = col; g.lineWidth = lw; g.stroke();
  };
  for (let lv = 10; lv < w.maxH; lv += 5) contour(lv, lv % 20 ? 'rgba(122,92,58,.3)' : 'rgba(122,92,58,.62)', lv % 20 ? 1.2 : 1.8);
  for (const lv of [-1.1, -2.3]) contour(lv, 'rgba(48,92,110,.4)', 1.2);
  contour(0, '#2f5566', 2.6);

  // Åkrar med plogfåror
  g.strokeStyle = 'rgba(110,92,48,.34)'; g.lineWidth = 1.1; g.beginPath();
  for (let z = 10; z < w.size; z += 26) for (let x = 10; x < w.size; x += 26) if (w.coverAt(x, z) === T.FIELD && w.fieldId(x, z).id % 2) { g.moveTo((x - 11) * k, (z - 4) * k); g.lineTo((x + 11) * k, (z + 4) * k); }
  g.stroke();
  // Kärr
  g.strokeStyle = 'rgba(48,92,110,.7)'; g.lineWidth = 1.5; g.beginPath();
  for (let z = 20; z < w.size; z += 38) for (let x = 20; x < w.size; x += 44) {
    const px = x + r.range(-12, 12), pz = z + r.range(-10, 10);
    if (w.coverAt(px, pz) !== T.SWAMP) continue;
    g.moveTo((px - 13) * k, pz * k); g.lineTo((px + 13) * k, pz * k); g.moveTo((px - 6) * k, (pz - 7) * k); g.lineTo((px + 6) * k, (pz - 7) * k);
  }
  g.stroke();
  // Vägar
  for (const [col, lw] of [[INK, 6.5], ['#ece6c6', 3.6]]) {
    g.strokeStyle = col; g.lineWidth = lw;
    for (const rd of w.roads) { g.beginPath(); rd.forEach((p, i) => i ? g.lineTo(p[0] * k, p[1] * k) : g.moveTo(p[0] * k, p[1] * k)); g.stroke(); }
  }
  // Träd
  const tree = Math.max(5.5, 13 * k);
  for (const o of w.trees) {
    const inF = w.coverAt(o.x, o.z) === T.FOREST;
    if (o.t > (inF ? 0.42 : 0.5)) continue;
    const x = o.x * k, y = o.z * k, s = tree * (0.8 + o.s * 0.3);
    g.fillStyle = o.pine ? '#7f9a74' : '#93a86b'; g.strokeStyle = '#3c5340'; g.lineWidth = 1.2; g.beginPath();
    if (o.pine) { g.moveTo(x, y - s * 1.35); g.lineTo(x + s * 0.5, y); g.lineTo(x - s * 0.5, y); g.closePath(); } else g.arc(x, y - s * 0.5, s * 0.5, 0, 7);
    g.fill(); g.stroke();
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + s * 0.55, y + s * 0.1); g.stroke();
  }
  // Broar
  for (const b of w.bridges) {
    g.save(); g.translate(b.x * k, b.z * k); g.rotate(b.a); const l = b.len * k, bw = Math.max(13, 18 * k);
    g.fillStyle = '#ece6c6'; g.fillRect(-l / 2, -bw / 2, l, bw); g.strokeStyle = INK; g.lineWidth = 3;
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(-l / 2 - 5, s * (bw / 2 + 5)); g.lineTo(-l / 2, s * bw / 2); g.lineTo(l / 2, s * bw / 2); g.lineTo(l / 2 + 5, s * (bw / 2 + 5)); g.stroke(); }
    g.restore();
  }
  // Byar
  for (const h of w.houses) {
    g.save(); g.translate(h.x * k, h.z * k); g.rotate(h.a); const m = Math.max(k * 1.25, 0.65);
    g.fillStyle = h.church ? INK : '#a8392f'; g.strokeStyle = INK; g.lineWidth = 1.2;
    const l = (h.church ? 24 : h.l) * m, b = (h.church ? 11 : h.w) * m; g.fillRect(-l / 2, -b / 2, l, b); g.strokeRect(-l / 2, -b / 2, l, b); g.restore();
    if (h.church) { g.strokeStyle = INK; g.lineWidth = 3; g.beginPath(); g.moveTo(h.x * k, h.z * k - 9); g.lineTo(h.x * k, h.z * k - 32); g.moveTo(h.x * k - 7, h.z * k - 25); g.lineTo(h.x * k + 7, h.z * k - 25); g.stroke(); }
  }
  g.strokeStyle = 'rgba(38,50,63,.16)'; g.lineWidth = 1.5; g.beginPath();
  for (let m = 1000; m < w.size; m += 1000) { g.moveTo(m * k, 0); g.lineTo(m * k, PX); g.moveTo(0, m * k); g.lineTo(PX, m * k); }
  g.stroke();
  const s = document.createElement('canvas'); s.width = s.height = 440; const sg = s.getContext('2d'); sg.imageSmoothingQuality = 'high'; sg.drawImage(c, 0, 0, 440, 440);
  w.miniCanvas = s;
  return w.mapCanvas = c;
}

// Taktisk symbol: rektangel med fronten markerad
export function drawUnit(g, x, y, facing, type, nation, { size = 1, sel = false, alpha = 1, rout = false } = {}) {
  const N = NATIONS[nation], W = (type === 'art' ? 30 : 38) * size, D = (type === 'art' ? 19 : 16) * size;
  g.save(); g.globalAlpha *= alpha; g.translate(x, y); g.rotate(facing + Math.PI / 2);
  if (sel) { g.fillStyle = 'rgba(255,214,64,.95)'; g.beginPath(); g.roundRect(-W / 2 - 5, -D / 2 - 5, W + 10, D + 10, 5); g.fill(); g.strokeStyle = INK; g.lineWidth = 1; g.stroke(); }
  g.fillStyle = rout ? '#d8d5c4' : N.main; g.strokeStyle = '#101820'; g.lineWidth = 1.6 * Math.min(1, size + 0.2);
  g.fillRect(-W / 2, -D / 2, W, D);
  g.fillStyle = g.strokeStyle = rout ? N.main : N.accent;
  if (type === 'cav') { g.beginPath(); g.moveTo(-W / 2, D / 2); g.lineTo(W / 2, -D / 2); g.lineTo(W / 2, D / 2); g.fill(); }
  else if (type === 'art') { for (const i of [-1, 0, 1]) { g.beginPath(); g.arc(i * W * 0.29, 0, D * 0.15, 0, 7); g.fill(); } }
  else { g.lineWidth = 1.8 * size; g.beginPath(); g.moveTo(-W / 2, -D / 2); g.lineTo(W / 2, D / 2); g.moveTo(W / 2, -D / 2); g.lineTo(-W / 2, D / 2); g.stroke(); }
  g.strokeStyle = '#101820'; g.lineWidth = 1.6 * Math.min(1, size + 0.2); g.strokeRect(-W / 2, -D / 2, W, D);
  g.fillStyle = '#101820'; g.beginPath(); g.moveTo(-5 * size, -D / 2); g.lineTo(0, -D / 2 - 6 * size); g.lineTo(5 * size, -D / 2); g.fill();
  g.restore();
}

export class MapView {
  constructor(canvas, world) { this.c = canvas; this.g = canvas.getContext('2d'); this.w = world; this.img = mapImage(world); this.pad = [0, 0, 0, 0]; this.resize(); }
  resize() {
    const r = this.c.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2);
    this.W = r.width; this.Hh = r.height; this.c.width = r.width * dpr; this.c.height = r.height * dpr; this.dpr = dpr;
  }
  // pad: yta som panelerna täcker [topp, höger, botten, vänster]
  fit(x0 = 0, z0 = 0, x1 = this.w.size, z1 = this.w.size) {
    const [t, r, b, l] = this.pad, aw = this.W - l - r, ah = this.Hh - t - b;
    this.k = Math.min(aw / (x1 - x0), ah / (z1 - z0)) * 0.96;
    this.ox = l + aw / 2 - (x0 + x1) / 2 * this.k; this.oy = t + ah / 2 - (z0 + z1) / 2 * this.k; this.clampView();
  }
  minK() { const [t, r, b, l] = this.pad; return Math.min(this.W - l - r, this.Hh - t - b) / this.w.size * 0.8; }
  clampView() {
    const S = this.w.size, [t, r, b, l] = this.pad, cx = l + (this.W - l - r) / 2, cy = t + (this.Hh - t - b) / 2;
    this.k = clamp(this.k, this.minK(), 1.3);
    this.ox = clamp(this.ox, cx - S * this.k, cx); this.oy = clamp(this.oy, cy - S * this.k, cy);
  }
  zoom(f, px, py) { const [x, z] = this.toWorld(px, py); this.k = clamp(this.k * f, this.minK(), 1.3); this.ox = px - x * this.k; this.oy = py - z * this.k; this.clampView(); }
  toWorld(px, py) { return [(px - this.ox) / this.k, (py - this.oy) / this.k]; }
  toScreen(x, z) { return [x * this.k + this.ox, z * this.k + this.oy]; }
  begin() {
    const g = this.g, S = this.w.size * this.k;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.fillStyle = '#173a66'; g.fillRect(0, 0, this.W, this.Hh);
    g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(this.ox + 7, this.oy + 9, S, S);
    g.fillStyle = '#e5e5ce'; g.fillRect(this.ox - 12, this.oy - 12, S + 24, S + 24);
    g.imageSmoothingQuality = 'high'; g.drawImage(this.img, this.ox, this.oy, S, S);
    g.strokeStyle = INK; g.lineWidth = 2; g.strokeRect(this.ox, this.oy, S, S); g.lineWidth = 1; g.strokeRect(this.ox - 6, this.oy - 6, S + 12, S + 12);
    return g;
  }
  text(s, x, y, size, { col = INK, align = 'center', font = '"IM Fell English", Georgia, serif', style = '' } = {}) {
    const g = this.g; g.font = `${style} ${size}px ${font}`; g.textAlign = align; g.textBaseline = 'middle'; g.lineJoin = 'round';
    g.strokeStyle = 'rgba(233,232,210,.88)'; g.lineWidth = 4; g.strokeText(s, x, y); g.fillStyle = col; g.fillText(s, x, y);
  }
  names() {
    for (const v of this.w.villages) { const [x, y] = this.toScreen(v.x, v.z); this.text(v.name, x, y - v.r * this.k - 13, v.main ? 23 : 17); }
    if (this.k > 0.085) for (const h of this.w.hills) { const [x, y] = this.toScreen(h.x, h.z); this.g.fillStyle = INK; this.g.beginPath(); this.g.moveTo(x, y - 5); this.g.lineTo(x + 5, y + 3); this.g.lineTo(x - 5, y + 3); this.g.fill(); this.text(`${h.name} ${Math.round(h.h)}`, x, y + 13, 14, { style: 'italic', col: '#6a4526' }); }
  }
}
export { densify };
