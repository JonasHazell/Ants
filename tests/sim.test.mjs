import test from 'node:test';
import assert from 'node:assert/strict';
import { generateWorld, T } from '../js/world.js';
import { findPath } from '../js/path.js';
import { newArmy, newUnit, spent } from '../js/armies.js';
import { aiPlan, autoDeploy } from '../js/ai.js';
import { Battle } from '../js/sim.js';

const world = generateWorld({ seed: 7, size: 6000 });
const flat = (() => { // Öppen, platt testvärld
  const w = generateWorld({ seed: 1, size: 4000 });
  w.H.fill(10); w.cell.fill(T.OPEN); w.cellBridge.fill(-1); w.cover.fill(T.OPEN); w.reach.fill(1); w.bridges = []; w.season = 'sommar';
  return w;
})();
const duel = (a, b) => {
  const A = [newArmy(0, 'sverige', 500), newArmy(1, 'ryssland', 500)];
  [a, b].forEach((list, s) => list.forEach(([type, x, z, extra]) => { const u = newUnit(A[s], type, x, z); Object.assign(u, extra); A[s].units.push(u); }));
  return new Battle(flat, A, 5);
};
// Klockan stannar när slaget är avgjort, så loopen måste också sluta då
const run = (b, min) => { while (b.t < min * 60 && !b.over) b.step(); };

test('samma seed ger samma värld och samma slag', () => {
  const go = () => {
    const w = generateWorld({ seed: 3, size: 4000 });
    const b = new Battle(w, [aiPlan(w, newArmy(0, 'sverige', 90), 1), aiPlan(w, newArmy(1, 'ryssland', 90), 2)], 3);
    run(b, 40);
    return b.units.map(u => [u.x, u.z, u.men, u.status].join()).join('|');
  };
  assert.equal(go(), go());
});

test('ingen marscherar genom djupt vatten', () => {
  const w = [7, 4, 8].map(seed => generateWorld({ seed, size: 6000 })).find(x => x.river);
  const b = new Battle(w, [aiPlan(w, newArmy(0, 'sverige', 150), 1), aiPlan(w, newArmy(1, 'danmark', 150), 2)], 1);
  while (b.t < 60 * 60 && !b.over) {
    b.step();
    for (const u of b.units) if (u.status === 'ok' && w.groundY(u.x, u.z) < -1.2) assert.fail(`${u.name} (${u.act}, ${u.form}, ruta ${w.terrainAt(u.x, u.z)}, bro ${w.bridges.map(k => Math.hypot(k.x - u.x, k.z - u.z) | 0)}) i vattnet vid ${u.x | 0},${u.z | 0}`);
  }
});

test('gå hit: förbandet når målet och vänder sig dit det ska', () => {
  const b = duel([['inf', 2000, 3000, { steps: [{ t: 'move', x: 1500, z: 2500, f: 0 }] }]], [['inf', 3900, 100, {}]]);
  run(b, 12);
  const u = b.units[0];
  assert.ok(Math.hypot(u.x - 1500, u.z - 2500) < 5);
  assert.ok(Math.abs(u.facing) < 0.05);
});

test('om fienden kommer hit, gå dit', () => {
  const b = duel(
    [['inf', 500, 3500, { triggers: [{ cond: { t: 'zone', x: 3000, z: 1500, r: 200 }, steps: [{ t: 'move', x: 900, z: 3500 }] }] }]],
    [['cav', 3000, 500, { stance: 'avoid', steps: [{ t: 'move', x: 3000, z: 1500 }] }]]);
  run(b, 3);
  assert.equal(b.units[0].x, 500);
  run(b, 20);
  assert.ok(Math.hypot(b.units[0].x - 900, b.units[0].z - 3500) < 5);
  assert.equal(b.log.filter(e => e.kind === 'trigger').length, 1);
});

test('att gräva ner sig minskar förlusterna', () => {
  const loss = dig => {
    const b = duel([['inf', 2000, 2600, { stance: 'stand', steps: dig ? [{ t: 'dig' }] : [] }]], [['art', 2000, 1900, { steps: [{ t: 'wait', min: 0 }] }]]);
    b.units[1].setup = -400; // låt skansen bli klar
    run(b, 25);
    return b.units[0].men0 - b.units[0].men;
  };
  const open = loss(false), dug = loss(true);
  assert.ok(open > 20 && dug < open * 0.6, `öppet ${open}, nedgrävt ${dug}`);
});

test('kavalleri i flanken slår infanteri, men inte rakt mot en skans', () => {
  const flank = duel([['cav', 1500, 2000, { facing: 0, steps: [{ t: 'attack' }] }]], [['inf', 2000, 2000, {}]]);
  flank.units[1].facing = 0; flank.units[1].home = 0;
  run(flank, 15);
  assert.notEqual(flank.units[1].status, 'ok');
  const front = duel([['cav', 2000, 2800, { steps: [{ t: 'wait', min: 8 }, { t: 'attack' }] }]], [['inf', 2000, 2000, { steps: [{ t: 'dig' }] }]]);
  run(front, 25);
  assert.equal(front.units[1].status, 'ok');
  assert.notEqual(front.units[0].status, 'ok');
});

test('uppställningen håller sig inom zon och budget', () => {
  for (const side of [0, 1]) {
    const a = newArmy(side, 'sverige', 230); autoDeploy(world, a);
    assert.ok(spent(a) <= 230 && a.units.length > 10);
    for (const u of a.units) assert.ok(world.inZone(side, u.x, u.z) && world.passable(u.x, u.z), u.name);
  }
});

