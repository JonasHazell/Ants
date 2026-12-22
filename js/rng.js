// Seedad slump och brus. Samma seed ger alltid samma värld och samma slag.
export function rng(seed) {
  let a = seed >>> 0;
  const f = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.range = (lo, hi) => lo + (hi - lo) * f();
  f.pick = arr => arr[Math.floor(f() * arr.length)];
  f.shuffle = arr => {
    const a2 = arr.slice();
    for (let i = a2.length - 1; i > 0; i--) {
      const j = Math.floor(f() * (i + 1));
      [a2[i], a2[j]] = [a2[j], a2[i]];
    }
    return a2;
  };
  return f;
}

export function makeNoise(seed) {
  const r = rng(seed);
  const p = new Uint8Array(512), gx = new Float32Array(256), gz = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    p[i] = i;
    const a = r() * Math.PI * 2;
    gx[i] = Math.cos(a); gz[i] = Math.sin(a);
  }
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = p[i]; p[i] = p[j]; p[j] = t; }
  for (let i = 0; i < 256; i++) p[i + 256] = p[i];
  const n = (x, z) => {
    const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
    const X = xi & 255, Z = zi & 255;
    const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10), v = zf * zf * zf * (zf * (zf * 6 - 15) + 10);
    const g = (ix, iz, dx, dz) => { const h = p[p[(X + ix) & 255] + ((Z + iz) & 255)]; return gx[h] * dx + gz[h] * dz; };
    const a = g(0, 0, xf, zf), b = g(1, 0, xf - 1, zf), c = g(0, 1, xf, zf - 1), d = g(1, 1, xf - 1, zf - 1);
    return 1.5 * (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v);
  };
  n.fbm = (x, z, oct = 4) => {
    let s = 0, a = 0.5, f = 1;
    for (let i = 0; i < oct; i++) { s += a * n(x * f + i * 17.3, z * f - i * 9.1); a *= 0.5; f *= 2.03; }
    return s;
  };
  n.n = n;
  return n;
}

export const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
// Minsta vinkeln från a till b, i [-pi, pi]
export const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
