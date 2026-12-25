// Kolonins gemensamma hjärna: ett litet framåtmatat nätverk (indata -> dolt lager -> utdata, tanh).
// Vikterna ligger i en enda platt lista: först [dold][indata+bias], sedan [utdata][dold+bias].

export const INPUTS = [
  { id: 'scent', name: 'Doft, styrka' },
  { id: 'scentDir', name: 'Doft, sida' },
  { id: 'type', name: 'Dofttyp' },
  { id: 'typeDir', name: 'Dofttyp, sida' },
  { id: 'foodDir', name: 'Mat, sida' },
  { id: 'poison', name: 'Mat, giftlukt' },
  { id: 'enemyNear', name: 'Fiende, närhet' },
  { id: 'meet', name: 'Möter myra' },
  { id: 'carry', name: 'Bär mat' },
  { id: 'quality', name: 'Matens kvalitet' },
  { id: 'homeDir', name: 'Boet, sida' },
  { id: 'homeFwd', name: 'Boet, framåt' },
  { id: 'brood', name: 'Yngel behöver vård' },
  { id: 'energy', name: 'Energi' },
  { id: 'health', name: 'Hälsa' },
  { id: 'age', name: 'Ålder' },
  { id: 'nature', name: 'Läggning' },
  { id: 'light', name: 'Dagsljus' },
  { id: 'mem1', name: 'Minne 1' },
  { id: 'mem2', name: 'Minne 2' },
];
export const OUTPUTS = [
  { id: 'turn', name: 'Sväng' },
  { id: 'speed', name: 'Fart' },
  { id: 'emit', name: 'Släpp doft' },
  { id: 'emitType', name: 'Välj dofttyp' },
  { id: 'attack', name: 'Anfall' },
  { id: 'grab', name: 'Ta mat' },
  { id: 'mem1', name: 'Minne 1' },
  { id: 'mem2', name: 'Minne 2' },
];
export const IN = Object.fromEntries(INPUTS.map((d, i) => [d.id, i]));
export const OUT = Object.fromEntries(OUTPUTS.map((d, i) => [d.id, i]));
export const N_IN = INPUTS.length;
export const N_HID = 10;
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
  const hid = (h, spec) => {
    for (const [k, v] of Object.entries(spec)) w[hiddenIndex(h, k === 'bias' ? N_IN : IN[k])] = v;
  };
  const o = (id, spec) => {
    for (const [k, v] of Object.entries(spec)) w[outputIndex(OUT[id], k === 'bias' ? N_HID : +k)] = v;
  };
  hid(0, { homeDir: 2, carry: 4, bias: -4 }); // styr hem med mat
  hid(1, { foodDir: 2.5, scentDir: 0.6, typeDir: 0.6, homeDir: -0.3, carry: -5 }); // leta
  hid(2, { carry: 4, bias: -2 }); // bär jag mat?
  hid(3, { enemyNear: 6, bias: -1 }); // ser jag en fiende?
  hid(4, { homeDir: 2, energy: -12, bias: 3 }); // styr hem när jag är hungrig
  hid(8, { poison: 7, bias: -2 }); // luktar maten gift?
  hid(9, { foodDir: -4, poison: 5, bias: -5 }); // sväng bort från giftet
  o('turn', { 0: 2, 1: 2, 4: 2, 9: 2, bias: 6 });
  o('speed', { bias: 1.5 });
  o('emit', { 2: 1.5, 8: 1.5, bias: 0.8 });
  o('emitType', { 2: 1.5, 8: -3 }); // mat: typ nära 1, gift: nära -1
  o('attack', { 3: 2 });
  o('grab', { 8: -2, bias: 0.5 });
  return w;
}
