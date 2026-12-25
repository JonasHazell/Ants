import test from 'node:test';
import assert from 'node:assert/strict';
import { World, DT, HATCH, scentHalfLife } from '../src/sim.js';
import { N_WEIGHTS, N_HID, OUT, outputIndex, handmadeWeights, parseWeights, randomWeights, serialize } from '../src/brain.js';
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

test('den tränade kolonin hämtar mat, fäller fiender och föder upp yngel', () => {
  const w = run(new World(trained(), { seed: 9 }), 300);
  assert.ok(w.stats.income > 100, `värde ${w.stats.income}`);
  assert.ok(w.stats.kills > 0, `fällda ${w.stats.kills}`);
  assert.ok(w.stats.born > 30, `födda ${w.stats.born}`);
  assert.ok(w.ants.length > 40, `myror ${w.ants.length}`);
});

// En tom värld med myror som står still. set ger grundnivåer för enskilda utdata.
const still = (set = {}, opts = {}) => {
  const w = new Float32Array(N_WEIGHTS);
  const bias = { speed: -8, emit: -8, attack: -8, grab: -8, ...set };
  for (const k in bias) w[outputIndex(OUT[k], N_HID)] = bias[k];
  return new World(w, { seed: 1, ants: 0, piles: 0, poison: 0, maxEnemies: 0, ...opts });
};
const put = (w, x, z) => {
  w._hatch();
  const a = w.ants.at(-1);
  a.x = a.guessX = x; a.z = a.guessZ = z;
  return a;
};

test('en hjärna med bara nollor krymper av svält', () => {
  const w = run(new World(new Float32Array(N_WEIGHTS), { seed: 1, maxEnemies: 0 }), 260);
  assert.ok(w.stats.starved > 20, `svultit ${w.stats.starved}`);
});

test('flugsvamp dödar den som tar en bit, men inte den som låter bli', () => {
  for (const grab of [8, -8]) {
    const w = still({ grab });
    w.rocks = [];
    w.addFood(40, 0, 50, 4);
    put(w, 40, 0);
    run(w, 10);
    assert.equal(w.stats.poisoned, grab > 0 ? 1 : 0);
  }
});

test('giftbete i förrådet förgiftar dem som äter, och bryts ner med tiden', () => {
  const w = still();
  const a = put(w, 0, 0);
  w.store = 10;
  a.carry = true; a.kind = 5;
  w.step();
  assert.equal(w.stats.delivered, 1);
  assert.equal(w.stats.income, 0);
  assert.ok(w.toxic > 0);
  w.toxic = w.store;
  a.energy = 0.5;
  run(w, 8);
  assert.equal(w.stats.poisoned, 1);
  assert.ok(w.toxic < w.store);
});

test('giftsav skadar på avstånd', () => {
  const w = still();
  w.rocks = [];
  const p = w.addFood(40, 0, 50, 6);
  put(w, 40 + p.r + 1, 0);
  const safe = put(w, 40 + p.r + 6, 0);
  run(w, 12);
  assert.equal(w.stats.poisoned, 1);
  assert.equal(safe.health, 1);
});

test('hemsinnet driver med sträckan och nollställs vid boet', () => {
  const w = still({ speed: 8 });
  w.rocks = [];
  const ants = Array.from({ length: 20 }, (_, i) => put(w, 20, i - 10));
  for (const a of ants) a.dir = 0;
  const drift = () => ants.reduce((s, a) => s + Math.hypot(a.guessX - a.x, a.guessZ - a.z), 0) / ants.length;
  run(w, 4);
  const early = drift();
  run(w, 12);
  assert.ok(early > 0 && drift() > early * 2, `${early} -> ${drift()}`);
  const a = ants[0];
  a.x = 5; a.z = 0;
  w.step();
  assert.equal(a.guessX, a.x);
});

test('flyktig doft försvinner fortare än långlivad', () => {
  assert.ok(scentHalfLife(-1) < 10 && scentHalfLife(1) > 50);
  const w = still();
  w.emit(-30, 0, 3, -1);
  w.emit(30, 0, 3, 1);
  run(w, 10);
  assert.ok(w.scentAt(-30, 0).amount < w.scentAt(30, 0).amount / 2);
});

test('ägg blir myror, och larver växer fortare med vård', () => {
  const grow = (nurse) => {
    const w = still();
    w.store = 14; // för lite för att drottningen ska lägga fler
    w._layEgg(12);
    put(w, nurse ? 0 : 60, 0);
    run(w, 10);
    return w.brood[0].age;
  };
  assert.ok(grow(true) > grow(false) + 5);
  const w = still();
  w.store = 14;
  w._layEgg();
  put(w, 0, 0);
  run(w, HATCH + 1);
  assert.equal(w.stats.born, 1);
});

test('myror som möts delar mat, och gamla myror dör', () => {
  const w = still();
  const a = put(w, 30, 0), b = put(w, 30.8, 0);
  b.energy = 0.2;
  w.step();
  assert.equal(a.meet, 0.5);
  assert.ok(b.energy > 0.2 && a.energy < 1);
  a.age = a.life;
  w.step();
  assert.equal(w.stats.aged, 1);
});

test('dag blir natt', () => {
  const w = still();
  const seen = new Set();
  for (let i = 0; i < 180; i++) { run(w, 1); seen.add(Math.round(w.light)); }
  assert.deepEqual([...seen].sort(), [0, 1]);
});

test('doft sprids till grannrutor, avtar och behåller sin typ', () => {
  const w = new World(handmadeWeights(), { seed: 1, ants: 0 });
  w.emit(10.5, 10.5, 5, -0.37);
  run(w, 5);
  const mid = w.scentAt(10.5, 10.5);
  assert.ok(mid.amount > 0 && mid.amount < 5);
  assert.ok(Math.abs(mid.type + 0.37) < 0.001);
  const near = w.scentAt(12, 10.5);
  assert.ok(near.amount > 0 && Math.abs(near.type + 0.37) < 0.001);
});

test('olika dofttyper på samma plats blandas efter mängd', () => {
  const w = new World(handmadeWeights(), { seed: 1, ants: 0 });
  w.emit(0, 0, 3, 1);
  w.emit(0, 0, 1, -1);
  assert.equal(w.scentAt(0, 0).type, 0.5);
  w.emit(0, 0, 100, -1);
  const full = w.scentAt(0, 0);
  assert.ok(full.amount <= 6 && full.type >= -1 && full.type < -0.9);
});
