// Tränar fram standardhjärnan med en enkel evolutionsalgoritm och skriver src/trained.js.
// Användning: node tools/train.js [generationer] [sekunder per försök]
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
import { World, DT } from '../src/sim.js';
import { TRAINED } from '../src/trained.js';
import { N_WEIGHTS, handmadeWeights, makeRng, mutateWeights, serialize } from '../src/brain.js';

export function evaluate(weights, seeds, seconds) {
  const sum = {};
  for (const seed of seeds) {
    const w = new World(weights, { seed });
    for (let t = 0; t < seconds / DT && w.ants.length; t++) w.step();
    const s = w.stats;
    const r = {
      fitness: s.income + 3 * w.ants.length + 2 * s.born + 8 * s.kills - s.eaten - 2 * s.poisoned - 0.5 * s.starved,
      income: s.income, ants: w.ants.length, born: s.born, kills: s.kills,
      poisoned: s.poisoned, eaten: s.eaten, starved: s.starved, aged: s.aged,
    };
    for (const k in r) sum[k] = (sum[k] ?? 0) + r[k] / seeds.length;
  }
  for (const k in sum) sum[k] = +sum[k].toFixed(1);
  return sum;
}

if (!isMainThread) {
  parentPort.on('message', ({ i, w, seeds, seconds }) =>
    parentPort.postMessage({ i, r: evaluate(w, seeds, seconds) }));
} else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const gens = +(process.argv[2] ?? 26);
  const seconds = +(process.argv[3] ?? 270);
  const POP = 32;
  const ELITE = 6;
  const rng = makeRng(2024);
  const pool = cpus().map(() => new Worker(new URL(import.meta.url)));
  const evalAll = (list, seeds) => new Promise((done, fail) => {
    const res = [];
    let next = 0;
    let left = list.length;
    for (const wk of pool) {
      const feed = () => next < list.length && wk.postMessage({ i: next, w: list[next++], seeds, seconds });
      wk.removeAllListeners('message');
      wk.once('error', fail);
      wk.on('message', ({ i, r }) => { res[i] = r; if (--left === 0) done(res); else feed(); });
      feed();
    }
  });

  const start = handmadeWeights();
  let elite = [start, Float32Array.from(TRAINED)]; // bygg vidare på förra träningen
  for (let g = 0; g < gens; g++) {
    const amount = 0.7 * (1 - g / gens) + 0.15;
    const pop = [...elite];
    while (pop.length < POP) {
      const a = elite[Math.floor(rng() * elite.length)];
      const b = elite[Math.floor(rng() * elite.length)];
      const child = Float32Array.from({ length: N_WEIGHTS }, (_, i) => (rng() < 0.5 ? a[i] : b[i]));
      pop.push(mutateWeights(child, rng, 0.12, amount));
    }
    // Nya världar varje generation, så att hjärnan inte lär sig en enda karta utantill.
    const res = await evalAll(pop, [g * 3 + 100, g * 3 + 101, g * 3 + 102]);
    const order = res.map((r, i) => [r.fitness, i]).sort((x, y) => y[0] - x[0]);
    elite = order.slice(0, ELITE).map(([, i]) => pop[i]);
    console.log(g, JSON.stringify(res[order[0][1]]));
  }
  const seeds = Array.from({ length: 12 }, (_, i) => 9000 + i);
  const final = await evalAll([start, Float32Array.from(TRAINED), ...elite], seeds);
  console.log('handgjord', JSON.stringify(final[0]));
  console.log('förra    ', JSON.stringify(final[1]));
  let best = 2;
  for (let i = 3; i < final.length; i++) if (final[i].fitness > final[best].fitness) best = i;
  console.log('tränad   ', JSON.stringify(final[best]));
  writeFileSync(new URL('../src/trained.js', import.meta.url),
    `// Genererad av tools/train.js\nexport const TRAINED = ${serialize(elite[best - 2])};\n`);
  for (const wk of pool) wk.terminate();
}
