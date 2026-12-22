// Små figurer byggda av lådor, sammanslagna till en geometri per figurtyp.
// Attributet "limb" styr animationen i skuggaren: ±1 ben, 3 vapen, +10 = hästens färg.
import * as THREE from '../vendor/three.module.min.js';

class Builder {
  constructor() { this.p = []; this.n = []; this.c = []; this.l = []; }
  add(geo, color, limb = 0, m) {
    let g = geo.index ? geo.toNonIndexed() : geo; if (m) g.applyMatrix4(m);
    const c = new THREE.Color(color), P = g.attributes.position, N = g.attributes.normal;
    for (let i = 0; i < P.count; i++) { this.p.push(P.getX(i), P.getY(i), P.getZ(i)); this.n.push(N.getX(i), N.getY(i), N.getZ(i)); this.c.push(c.r, c.g, c.b); this.l.push(limb); }
    return this;
  }
  box(w, h, d, x, y, z, color, limb = 0, rx = 0, rz = 0) {
    return this.add(new THREE.BoxGeometry(w, h, d), color, limb, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, rz)), new THREE.Vector3(1, 1, 1)));
  }
  cyl(r0, r1, h, seg, x, y, z, color, limb = 0, rx = 0, rz = 0, ry = 0) {
    return this.add(new THREE.CylinderGeometry(r0, r1, h, seg), color, limb, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));
  }
  done() {
    const g = new THREE.BufferGeometry(), f = (a, n) => new THREE.Float32BufferAttribute(a, n);
    g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3)); g.setAttribute('color', f(this.c, 3)); g.setAttribute('limb', f(this.l, 1));
    return g;
  }
}
const SKIN = 0xd9a883, BLACK = 0x1a1a1c, WOOD = 0x5a3a22, STEEL = 0xc4ccd2, BRASS = 0xb98a2e;

function man(b, N, y0 = 0, seated = false) {
  if (!seated) for (const s of [-1, 1]) { b.box(0.17, 0.5, 0.2, s * 0.12, 0.62, 0, N.legs, s); b.box(0.16, 0.34, 0.2, s * 0.12, 0.22, 0, N.legs, s); b.box(0.17, 0.12, 0.32, s * 0.12, 0.06, 0.05, BLACK, s); }
  else for (const s of [-1, 1]) { b.box(0.17, 0.62, 0.24, s * 0.36, y0 + 0.6, 0.12, N.legs, 0, -0.35); b.box(0.18, 0.45, 0.22, s * 0.38, y0 + 0.22, 0.2, BLACK); }
  b.cyl(0.25, 0.4, 0.5, 6, 0, y0 + 0.88, 0, N.coat); b.box(0.5, 0.58, 0.32, 0, y0 + 1.28, 0, N.coat);
  b.box(0.13, 0.5, 0.34, 0, y0 + 1.26, 0.01, N.cuff); b.box(0.53, 0.08, 0.36, 0, y0 + 1.03, 0, 0xc9a35a);
  b.box(0.15, 0.42, 0.18, -0.32, y0 + 1.3, 0.04, N.coat, 0, -0.35); b.box(0.17, 0.15, 0.2, -0.3, y0 + 1.08, 0.16, N.cuff); b.box(0.12, 0.1, 0.13, -0.24, y0 + 1.03, 0.26, SKIN);
  b.box(0.15, 0.4, 0.18, 0.32, y0 + 1.3, 0.04, N.coat, 0, -0.55); b.box(0.17, 0.15, 0.2, 0.31, y0 + 1.1, 0.2, N.cuff);
  b.box(0.24, 0.27, 0.25, 0, y0 + 1.74, 0.01, SKIN); b.box(0.29, 0.26, 0.12, 0, y0 + 1.69, -0.12, 0x6a4a2c); b.box(0.34, 0.09, 0.3, 0, y0 + 1.58, 0, 0xeee8d8);
  b.cyl(0.36, 0.3, 0.11, 3, 0, y0 + 1.91, 0, N.hat, 0, 0, 0, Math.PI); b.cyl(0.37, 0.37, 0.03, 3, 0, y0 + 1.97, 0, N.cuff, 0, 0, 0, Math.PI); b.cyl(0.14, 0.17, 0.15, 6, 0, y0 + 2.0, 0, N.hat);
}
export function infantry(N) {
  const b = new Builder(); man(b, N);
  b.box(0.06, 1.35, 0.09, 0.26, 1.55, 0.2, WOOD, 3); b.box(0.035, 0.5, 0.035, 0.26, 2.45, 0.2, STEEL, 3); b.box(0.09, 0.32, 0.13, 0.26, 0.98, 0.18, WOOD, 3);
  return b.done();
}
export function pikeman(N) {
  const b = new Builder(); man(b, N);
  b.box(0.05, 4.6, 0.05, 0.26, 2.7, 0.2, WOOD, 3); b.cyl(0, 0.07, 0.34, 4, 0.26, 5.15, 0.2, STEEL, 3);
  return b.done();
}
export function gunner(N) {
  const b = new Builder(); man(b, { ...N, coat: new THREE.Color(N.coat).lerp(new THREE.Color(0x8a8f95), 0.45).getHex() });
  b.box(0.05, 2.1, 0.05, 0.26, 1.5, 0.2, WOOD, 3); b.cyl(0.08, 0.08, 0.26, 6, 0.26, 2.6, 0.2, 0x3a332c, 3);
  return b.done();
}
export function rider(N) {
  const b = new Builder(), H = 0xffffff, D = 0.62;
  b.box(0.62, 0.66, 1.75, 0, 1.28, 0, H, 10); b.box(0.56, 0.56, 0.5, 0, 1.36, 0.78, H, 10);
  b.box(0.3, 0.95, 0.42, 0, 1.82, 1.08, H, 10, 0.5); b.box(0.27, 0.32, 0.72, 0, 2.22, 1.5, H, 10, 0.45); b.box(0.09, 0.8, 0.2, 0, 1.95, 0.88, 0x18130f, 0, 0.5); b.box(0.06, 0.16, 0.06, 0.08, 2.42, 1.27, H, 10); b.box(0.06, 0.16, 0.06, -0.08, 2.42, 1.27, H, 10);
  b.box(0.13, 0.85, 0.16, 0, 1.12, -1.0, 0x18130f, 0, 0.25);
  for (const [x, z, s] of [[-1, 0.68, 1], [1, 0.68, -1], [-1, -0.66, -1], [1, -0.66, 1]]) { b.box(0.17, 0.55, 0.2, x * 0.2, 0.78, z, H, 10 + s); b.box(0.12, 0.5, 0.13, x * 0.2, 0.3, z, H, 10 + s); }
  b.box(0.7, 0.12, 0.85, 0, 1.64, -0.12, N.coat); b.box(0.73, 0.4, 0.8, 0, 1.42, -0.16, N.coat); b.box(0.75, 0.07, 0.82, 0, 1.21, -0.16, N.cuff);
  man(b, N, 0.92, true);
  b.box(0.05, 1.05, 0.03, 0.42, 2.85, 0.28, STEEL, 3); b.box(0.16, 0.06, 0.12, 0.42, 2.33, 0.28, BRASS, 3);
  void D; return b.done();
}
export function cannon() {
  const b = new Builder();
  for (const s of [-1, 1]) { b.cyl(0.62, 0.62, 0.11, 12, s * 0.62, 0.62, 0, 0x7a2f26, 0, 0, Math.PI / 2); b.cyl(0.46, 0.46, 0.13, 12, s * 0.62, 0.62, 0, 0x3c2a1c, 0, 0, Math.PI / 2); b.cyl(0.13, 0.13, 0.22, 8, s * 0.62, 0.62, 0, 0x7a2f26, 0, 0, Math.PI / 2); }
  b.box(1.2, 0.12, 0.14, 0, 0.62, 0, WOOD); for (const s of [-1, 1]) b.box(0.12, 0.28, 2.3, s * 0.22, 0.6, -0.8, 0x7a2f26, 0, -0.2);
  b.cyl(0.13, 0.2, 1.9, 10, 0, 0.98, 0.4, 0xb58a3a, 0, Math.PI / 2 - 0.06); b.cyl(0.17, 0.17, 0.12, 10, 0, 1.03, 1.33, 0xb58a3a, 0, Math.PI / 2 - 0.06);
  return b.done();
}
export function pine(snow, seg = 5) {
  const b = new Builder(), g = [0x35523a, 0x3b5b40, 0x436448];
  b.cyl(0.25, 0.4, 3, 4, 0, 1.5, 0, 0x5a4636);
  for (let i = 0; i < 3; i++) b.add(new THREE.ConeGeometry(3.3 - i * 0.85, 6.2 - i * 0.6, seg), g[i], 0, new THREE.Matrix4().makeRotationY(i).setPosition(0, 5 + i * 3.4, 0));
  if (snow) for (let i = 0; i < 3; i++) b.add(new THREE.ConeGeometry(2.35 - i * 0.6, 3.6 - i * 0.4, seg), 0xe8eef2, 0, new THREE.Matrix4().makeRotationY(i).setPosition(0, 6.75 + i * 3.35, 0));
  return b.done();
}
export function leafy(season) {
  const b = new Builder(); b.cyl(0.25, 0.5, 5, 5, 0, 2.5, 0, 0x5b4a39);
  if (season === 'vinter') { for (let i = 0; i < 7; i++) { const a = i * 0.9; b.box(0.16, 5.4, 0.16, Math.cos(a) * 1.3, 7, Math.sin(a) * 1.3, 0x65564a, 0, Math.sin(a) * 0.5, -Math.cos(a) * 0.5); } b.add(new THREE.IcosahedronGeometry(2.7, 0), 0xaeb4b6, 0, new THREE.Matrix4().makeScale(1, 0.9, 1).setPosition(0, 9, 0)); return b.done(); }
  const c = season === 'host' ? [0xc98a35, 0xb8662b, 0xd6a844] : [0x62823e, 0x6f9146, 0x557538];
  [[0, 8, 0, 3.7], [1.9, 6.6, 0.8, 2.5], [-1.6, 6.9, -1.2, 2.7]].forEach(([x, y, z, r], i) => b.add(new THREE.IcosahedronGeometry(r, 0), c[i], 0, new THREE.Matrix4().makeRotationY(i * 2).setPosition(x, y, z)));
  return b.done();
}
export function house(wall, roof) {
  const b = new Builder(); b.box(1, 1, 1, 0, 0.5, 0, wall);
  const s = new THREE.Shape(); s.moveTo(-0.6, 0); s.lineTo(0.6, 0); s.lineTo(0, 1); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 1.1, bevelEnabled: false }); g.translate(0, 0, -0.55); g.rotateY(Math.PI / 2); g.translate(0, 1, 0); b.add(g, roof);
  b.box(0.1, 0.5, 0.02, 0.05, 0.27, 0.505, 0x3a2a20); for (const x of [-0.28, 0.32]) { b.box(0.1, 0.24, 0.02, x, 0.58, 0.505, 0xf0ece0); b.box(0.1, 0.24, 0.02, x, 0.58, -0.505, 0xf0ece0); }
  b.box(0.08, 0.55, 0.13, 0.2, 1.85, 0, 0x6d6660);
  return b.done();
}
export function church(snow) {
  const b = new Builder(), W = 0xe9e5d8, R = snow ? 0xdfe6ea : 0x3b3a3c;
  b.box(22, 9, 10, 3, 4.5, 0, W); const s = new THREE.Shape(); s.moveTo(-5.8, 0); s.lineTo(5.8, 0); s.lineTo(0, 7); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 23, bevelEnabled: false }); g.rotateY(Math.PI / 2); g.translate(-8.5, 9, 0); b.add(g, R);
  b.box(8, 19, 8, -11, 9.5, 0, W); b.add(new THREE.ConeGeometry(6, 16, 4), 0x3b3a3c, 0, new THREE.Matrix4().makeRotationY(Math.PI / 4).setPosition(-11, 27, 0)); b.box(0.3, 3, 0.3, -11, 36, 0, BRASS); b.box(1.5, 0.3, 0.3, -11, 36.3, 0, BRASS);
  for (let i = 0; i < 4; i++) for (const q of [-5.05, 5.05]) b.box(1.4, 4, 0.1, -3 + i * 5, 5, q, 0x33434d);
  return b.done();
}
export function flagTexture(bg, fg, nation, type) {
  const c = document.createElement('canvas'); c.width = 192; c.height = 160; const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, 192, 160); g.strokeStyle = g.fillStyle = fg; g.lineWidth = 9; g.lineCap = 'round'; g.lineJoin = 'round'; g.translate(96, 80);
  const line = (...p) => { g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); };
  if (nation === 'danmark') { g.fillRect(-46, -80, 26, 160); g.fillRect(-96, -13, 192, 26); }
  else if (nation === 'ryssland') { g.lineWidth = 20; line(-96, -80, 96, 80); line(96, -80, -96, 80); }
  else if (nation === 'sachsen') { line(-42, 42, 42, -42); line(42, 42, -42, -42); line(-44, 20, -20, 44); line(44, 20, 20, 44); }
  else { line(-38, 48, 38, -14); line(38, 48, -38, -14); g.beginPath(); g.moveTo(-32, -22); g.lineTo(-38, -56); g.lineTo(-18, -40); g.lineTo(0, -62); g.lineTo(18, -40); g.lineTo(38, -56); g.lineTo(32, -22); g.closePath(); g.fill(); }
  g.setTransform(1, 0, 0, 1, 0, 0); g.lineWidth = 6; g.strokeStyle = type === 'cav' ? '#d9a514' : fg; g.strokeRect(3, 3, 186, 154);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
