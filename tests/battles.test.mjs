import test from 'node:test';
import assert from 'node:assert/strict';
import { generateWorld } from '../js/world.js';
import { findPath } from '../js/path.js';
import { newArmy } from '../js/armies.js';
import { aiPlan } from '../js/ai.js';
import { Battle, MAX_TIME } from '../js/sim.js';

test('varje seed ger en spelbar karta med väg mellan arméerna', () => {
  for (let s = 1; s <= 25; s++) {
    const w = generateWorld({ seed: s, size: [4000, 6000, 8000][s % 3] });
    const [ax, az] = w.snap(w.size / 2, w.size * 0.88), [bx, bz] = w.snap(w.size / 2, w.size * 0.12);
    for (const k of ['inf', 'cav', 'art']) assert.ok(findPath(w, ax, az, bx, bz, k).ok, `seed ${s} ${k}`);
  }
});

test('slag mellan datorgeneraler avgörs utan kraschar', () => {
  for (let s = 1; s <= 6; s++) {
    const w = generateWorld({ seed: s * 11, size: 4000 });
    const b = new Battle(w, [aiPlan(w, newArmy(0, 'sverige', 90), s), aiPlan(w, newArmy(1, 'ryssland', 90), s + 50)], s);
    while (!b.over) { b.step(); assert.ok(b.t <= MAX_TIME + 5); }
    for (const u of b.units) assert.ok(Number.isFinite(u.x + u.z + u.men + u.morale));
    assert.ok(b.contact, 'arméerna möttes');
  }
});
