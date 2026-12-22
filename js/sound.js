// Syntetiserade ljud: musköter, kanoner och marschtrummor. Inga ljudfiler.
let ctx, out, noise, on = true;
export function initSound() {
  if (ctx) { ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)(); out = ctx.createDynamicsCompressor(); const g = ctx.createGain(); g.gain.value = 0.55; out.connect(g); g.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  } catch { ctx = null; }
}
export const soundOn = v => { if (v !== undefined) on = v; return on; };
function burst(t, vol, freq, dur, q = 0.7) {
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = noise; f.type = 'lowpass'; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(Math.max(60, freq * 0.18), t + dur); f.Q.value = q;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur); s.connect(f); f.connect(g); g.connect(out); s.start(t, Math.random()); s.stop(t + dur);
}
let last = 0;
const near = d => 1 / (1 + (d / 280) ** 1.5);
export function volleySound(dist) { if (!ctx || !on) return; const v = near(dist); if (v < 0.02 || ctx.currentTime - last < 0.05) return; last = ctx.currentTime; const n = 11, t = ctx.currentTime + dist / 1400; for (let i = 0; i < n; i++) burst(t + Math.random() * 0.4, v * 0.4, 1200 + 3200 * v, 0.16 + Math.random() * 0.2); }
export function cannonSound(dist) { if (!ctx || !on) return; const v = near(dist * 0.5), t = ctx.currentTime + dist / 1400; if (v < 0.02) return; burst(t, v * 1.1, 700, 1.5); const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(28, t + 0.5); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.7); o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.75); }
export function steelSound(dist) { if (!ctx || !on || Math.random() > 0.5) return; const v = near(dist) * 0.09, t = ctx.currentTime; if (v < 0.004) return; const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'triangle'; o.frequency.value = 1700 + Math.random() * 2600; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.22); o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.25); }
export function drums(bars = 3) { if (!ctx || !on) return; const t = ctx.currentTime + 0.1, b = 0.52; for (let k = 0; k < bars * 4; k++) { const p = k % 4 === 3 ? [0, 0.25, 0.5, 0.75] : k % 4 === 2 ? [0, 0.5, 0.75] : [0]; for (const q of p) { burst(t + (k + q) * b, q ? 0.13 : 0.26, 2600, 0.11); burst(t + (k + q) * b, q ? 0.1 : 0.34, 240, 0.2); } } }
