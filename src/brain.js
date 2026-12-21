// Kolonins gemensamma hjärna: ett litet framåtmatat nätverk (indata -> dolt lager -> utdata, tanh).
// Vikterna ligger i en enda platt lista: först [dold][indata+bias], sedan [utdata][dold+bias].

export const INPUTS = [
  { id: 'aStr', name: 'Doft A, styrka' },
  { id: 'aDir', name: 'Doft A, sida' },
  { id: 'bStr', name: 'Doft B, styrka' },
  { id: 'bDir', name: 'Doft B, sida' },
  { id: 'cStr', name: 'Doft C, styrka' },
  { id: 'cDir', name: 'Doft C, sida' },
  { id: 'foodNear', name: 'Mat, närhet' },
  { id: 'foodDir', name: 'Mat, sida' },
  { id: 'enemyNear', name: 'Fiende, närhet' },
  { id: 'enemyDir', name: 'Fiende, sida' },
  { id: 'carry', name: 'Bär mat' },
  { id: 'homeDir', name: 'Boet, sida' },
  { id: 'homeFwd', name: 'Boet, framåt' },
  { id: 'energy', name: 'Energi' },
  { id: 'noise', name: 'Slump' },
];
export const OUTPUTS = [
  { id: 'turn', name: 'Sväng' },
  { id: 'speed', name: 'Fart' },
  { id: 'emitA', name: 'Släpp doft A' },
  { id: 'emitB', name: 'Släpp doft B' },
  { id: 'emitC', name: 'Släpp doft C' },
  { id: 'attack', name: 'Anfall' },
];
export const N_IN = INPUTS.length;
export const N_HID = 8;
export const N_OUT = OUTPUTS.length;
export const N_WEIGHTS = N_HID * (N_IN + 1) + N_OUT * (N_HID + 1);
export const W_MAX = 8; // vikter hålls inom ±W_MAX

export const hiddenIndex = (h, i) => h * (N_IN + 1) + i; // i === N_IN är bias
export const outputIndex = (o, h) => N_HID * (N_IN + 1) + o * (N_HID + 1) + h; // h === N_HID är bias

export function forward(w, input, hidden, output) {
  let k = 0;
  for (let h = 0; h < N_HID; h++) {
    let s = 0;
    for (let i = 0; i < N_IN; i++) s += w[k++] * input[i];
    hidden[h] = Math.tanh(s + w[k++]);
  }
  for (let o = 0; o < N_OUT; o++) {
    let s = 0;
    for (let h = 0; h < N_HID; h++) s += w[k++] * hidden[h];
    output[o] = Math.tanh(s + w[k++]);
  }
}

export function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const gauss = (rng) =>
  Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());

const clampW = (v) => Math.max(-W_MAX, Math.min(W_MAX, v));

/** Slumpar alla vikter. Samma frö och spridning ger alltid samma hjärna. */
export function randomWeights(seed, spread = 1.5) {
  const rng = makeRng(seed);
  return Float32Array.from({ length: N_WEIGHTS }, () => clampW(gauss(rng) * spread));
}

/** Knuffar en andel av vikterna lite grann. */
export function mutateWeights(w, rng, rate = 0.15, amount = 0.5) {
  return Float32Array.from(w, (v) => (rng() < rate ? clampW(v + gauss(rng) * amount) : v));
}

export function serialize(w) {
  return JSON.stringify(Array.from(w, (v) => +v.toFixed(3)));
}

/** Läser vikter från text (JSON-lista eller tal åtskilda av mellanslag, komma eller radbrytning). */
export function parseWeights(text) {
  const parts = text.replace(/[[\]]/g, ' ').split(/[\s,;]+/).filter(Boolean);
  const nums = parts.map(Number);
  const bad = nums.findIndex((n) => !Number.isFinite(n));
  if (bad >= 0) throw new Error(`"${parts[bad].slice(0, 20)}" är inte ett tal.`);
  if (nums.length !== N_WEIGHTS)
    throw new Error(`Hjärnan behöver ${N_WEIGHTS} vikter, texten innehåller ${nums.length}.`);
  return Float32Array.from(nums, clampW);
}

/** Handgjord utgångspunkt som tools/train.js tränar vidare från. */
export function handmadeWeights() {
  const w = new Float32Array(N_WEIGHTS);
  const inp = Object.fromEntries(INPUTS.map((d, i) => [d.id, i]));
  const out = Object.fromEntries(OUTPUTS.map((d, i) => [d.id, i]));
  const hid = (h, spec) => {
    for (const [k, v] of Object.entries(spec)) w[hiddenIndex(h, k === 'bias' ? N_IN : inp[k])] = v;
  };
  const o = (id, spec) => {
    for (const [k, v] of Object.entries(spec)) w[outputIndex(out[id], k === 'bias' ? N_HID : +k)] = v;
  };
  hid(0, { homeDir: 2, carry: 4, bias: -4 }); // styr hem med mat
  hid(1, { foodDir: 2.5, aDir: 1.2, enemyDir: 1.5, cDir: 0.8, homeDir: -0.3, noise: 1, carry: -5 }); // leta
  hid(2, { carry: 4, bias: -2 }); // bär jag mat?
  hid(3, { enemyNear: 6, bias: -1 }); // ser jag en fiende?
  hid(4, { homeDir: 2, energy: -12, bias: 3 }); // styr hem när jag är hungrig
  o('turn', { 0: 2, 1: 2, 4: 2, bias: 4 });
  o('speed', { bias: 1.5 });
  o('emitA', { 2: 1.5, bias: -0.2 });
  o('emitB', { 2: -0.5, bias: -0.2 });
  o('emitC', { 3: 1.5 });
  o('attack', { 3: 2 });
  return w;
}
