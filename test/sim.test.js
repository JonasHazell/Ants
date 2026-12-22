import test from 'node:test';
import assert from 'node:assert/strict';
import { World, DT } from '../src/sim.js';
import { N_WEIGHTS, handmadeWeights, parseWeights, randomWeights, serialize } from '../src/brain.js';
import { TRAINED } from '../src/trained.js';

const run = (w, seconds) => { for (let t = 0; t < seconds / DT; t++) w.step(); return w; };
const trained = () => Float32Array.from(TRAINED);

test('samma frö ger samma hjärna, olika frön olika', () => {
  assert.deepEqual(randomWeights(7), randomWeights(7));
  assert.notDeepEqual(randomWeights(7), randomWeights(8));
});

test('vikter överlever text fram och tillbaka, trasig text ger fel', () => {
  const w = randomWeights(3);
  parseWeights(serialize(w)).forEach((v, i) => assert.ok(Math.abs(v - w[i]) < 0.001));
  assert.throws(() => parseWeights('[1, 2, 3]'), new RegExp(`${N_WEIGHTS} vikter`));
  assert.throws(() => parseWeights('hej'), /inte ett tal/);
});

test('simuleringen är deterministisk', () => {
  const a = run(new World(trained(), { seed: 4 }), 30);
  const b = run(new World(trained(), { seed: 4 }), 30);
  assert.deepEqual(a.stats, b.stats);
  assert.equal(a.ants[0].x, b.ants[0].x);
});

test('den tränade kolonin hämtar mat, fäller fiender och växer', () => {
  const w = run(new World(trained(), { seed: 9 }), 240);
  assert.ok(w.stats.delivered > 100, `hämtat ${w.stats.delivered}`);
  assert.ok(w.stats.kills > 0, `fällda ${w.stats.kills}`);
  assert.ok(w.ants.length > 60, `myror ${w.ants.length}`);
});

test('en hjärna med bara nollor krymper av svält', () => {
  const w = run(new World(new Float32Array(N_WEIGHTS), { seed: 1, maxEnemies: 0 }), 200);
  // Några klarar sig: de studsar mot kanten och råkar gå genom boet.
  assert.ok(w.stats.starved > 30, `svultit ${w.stats.starved}`);
  assert.ok(w.ants.length < 30, `kvar ${w.ants.length}`);
});

test('doft sprids till grannrutor och avtar', () => {
  const w = new World(handmadeWeights(), { seed: 1, ants: 0 });
  w._emit(0, 10.5, 10.5, 5);
  run(w, 5);
  const mid = w.fieldAt(0, 10.5, 10.5);
  assert.ok(mid > 0 && mid < 5);
  assert.ok(w.fieldAt(0, 11.5, 10.5) > 0);
});
