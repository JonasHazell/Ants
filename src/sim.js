// Simuleringen, helt fristående från renderingen. Världen är en cirkelrund skiva runt boet i (0, 0).
import { N_IN, N_HID, N_OUT, forward, makeRng } from './brain.js';

export const WORLD_R = 130;
export const NEST_R = 3.6;
export const GRID = 176; // doftfältets rutor per sida
export const CELL = 1.5;
export const HALF = (GRID * CELL) / 2;
export const DT = 1 / 30;

const ANT_SPEED = 5;
const TURN_RATE = 5;
const FOOD_SIGHT = 6;
const ENEMY_SIGHT = 7;
const ANTENNA = 1.6; // avstånd till doftproverna
const FIELD_EVERY = 3; // doftfältet uppdateras var tredje steg
const FIELD_MAX = 6;
// Maten ligger glest och långt bort: myrorna ser bara FOOD_SIGHT och måste leta.
const PILE_MIN = 32;
const PILE_MAX = WORLD_R - 10;
const SPAWN_COST = 4;
const ENEMY_HP = 45;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

const SCENT_DIFFUSE = 0.02;
const SCENT_HALF_LIFE = 45;

export class Ant {
  constructor(id, x, z, dir) {
    this.id = id;
    this.x = x;
    this.z = z;
    this.dir = dir; // framåt = (cos dir, sin dir)
    this.energy = 1;
    this.health = 1;
    this.carry = false;
    this.kind = 0; // sorts mat den bär
    this.speed = 0;
    this.walked = 0;
    this.biting = false;
    this.age = 0;
    this.dead = false;
    this.input = new Float32Array(N_IN);
    this.hidden = new Float32Array(N_HID);
    this.output = new Float32Array(N_OUT);
  }
}

export class World {
  constructor(weights, opts = {}) {
    this.weights = weights;
    this.opts = { ants: 60, maxAnts: 160, maxEnemies: 5, piles: 6, persistence: 1, ...opts };
    this.rng = makeRng(opts.seed ?? 1);
    this.scent = new Float32Array(GRID * GRID); // mängd doft
    this.scentSum = new Float32Array(GRID * GRID); // mängd gånger typ
    this._tmpM = new Float32Array(GRID * GRID);
    this._tmpS = new Float32Array(GRID * GRID);
    this.time = 0;
    this.tick = 0;
    this.nextId = 1;
    this.store = 80;
    this.stats = { delivered: 0, kills: 0, born: 0, starved: 0, eaten: 0, stolen: 0 };
    this.ants = [];
    this.enemies = [];
    this.piles = [];
    this.rocks = [];
    this.spawnTimer = 0;
    this.enemyTimer = 25;
    this.pileTimer = 0;
    for (let i = 0; i < 48; i++) {
      const r = 1 + this.rng() * 1.7;
      const p = this._freeSpot(12, WORLD_R - 4, r + 2);
      this.rocks.push({ ...p, r, spin: this.rng() * 6 });
    }
    for (let i = 0; i < this.opts.piles; i++) this._randomPile(PILE_MIN, i === 0 ? 50 : PILE_MAX);
    for (let i = 0; i < this.opts.ants; i++) this._hatch();
  }

  _polar(min, max) {
    const a = this.rng() * Math.PI * 2;
    const r = Math.sqrt(min * min + this.rng() * (max * max - min * min));
    return { x: Math.cos(a) * r, z: Math.sin(a) * r };
  }

  _freeSpot(min, max, clear) {
    let p;
    for (let t = 0; t < 30; t++) {
      p = this._polar(min, max);
      const hit = (o) => Math.hypot(o.x - p.x, o.z - p.z) < o.r + clear;
      if (!this.rocks.some(hit) && !this.piles.some(hit)) break;
    }
    return p;
  }

  _hatch() {
    const p = this._polar(0, NEST_R * 0.7);
    const a = new Ant(this.nextId++, p.x, p.z, this.rng() * Math.PI * 2);
    a.energy = 0.75 + this.rng() * 0.25;
    this.ants.push(a);
  }

  _randomPile(min, max) {
    const p = this._freeSpot(min, max, 2.5);
    this.addFood(p.x, p.z, 140 + Math.floor(this.rng() * 140));
  }

  addFood(x, z, amount = 80, kind = Math.floor(this.rng() * 3)) {
    const d = Math.hypot(x, z);
    const lim = WORLD_R - 2;
    if (d > lim) { x *= lim / d; z *= lim / d; }
    const pile = { id: this.nextId++, x, z, amount, max: amount, kind, r: 0, spin: this.rng() * 6 };
    this._sizePile(pile);
    this.piles.push(pile);
    return pile;
  }

  _sizePile(p) { p.r = 0.45 + 0.27 * Math.cbrt(p.amount); }

  addEnemy(x, z) {
    if (x === undefined) {
      const a = this.rng() * Math.PI * 2;
      x = Math.cos(a) * (WORLD_R - 1);
      z = Math.sin(a) * (WORLD_R - 1);
    }
    const e = {
      id: this.nextId++, x, z, dir: Math.atan2(-z, -x), hp: ENEMY_HP, maxHp: ENEMY_HP,
      kills: 0, bite: 0, walked: 0, hurt: 0, goal: null, leaving: false, dead: false,
    };
    this.enemies.push(e);
    return e;
  }

  _cell(x, z) {
    const i = Math.floor((x + HALF) / CELL);
    const j = Math.floor((z + HALF) / CELL);
    return i < 0 || j < 0 || i >= GRID || j >= GRID ? -1 : j * GRID + i;
  }

  /** Doften på en plats: {amount, type}, där type är blandningens snitt mellan -1 och 1. */
  scentAt(x, z) {
    const k = this._cell(x, z);
    const amount = k < 0 ? 0 : this.scent[k];
    return { amount, type: amount > 0 ? this.scentSum[k] / amount : 0 };
  }

  emit(x, z, amount, type) {
    const k = this._cell(x, z);
    if (k < 0) return;
    const total = this.scent[k] + amount;
    const fit = Math.min(1, FIELD_MAX / total); // full ruta: mängden kapas, blandningen behålls
    this.scent[k] = total * fit;
    this.scentSum[k] = (this.scentSum[k] + amount * type) * fit;
  }

  /** Sprider och avdunstar doften. Mängd och typsumma följs åt, så typen bevaras när doften försvagas. */
  _updateScent(dt) {
    const keep = Math.pow(0.5, dt / (SCENT_HALF_LIFE * this.opts.persistence));
    const side = SCENT_DIFFUSE * keep;
    const mid = (1 - 4 * SCENT_DIFFUSE) * keep;
    const m = this.scent, s = this.scentSum, m2 = this._tmpM, s2 = this._tmpS;
    for (let j = 1; j < GRID - 1; j++) {
      for (let k = j * GRID + 1, end = k + GRID - 2; k < end; k++) {
        const v = m[k] * mid + (m[k - 1] + m[k + 1] + m[k - GRID] + m[k + GRID]) * side;
        if (v < 0.002) { m2[k] = 0; s2[k] = 0; continue; }
        m2[k] = v;
        s2[k] = s[k] * mid + (s[k - 1] + s[k + 1] + s[k - GRID] + s[k + GRID]) * side;
      }
    }
    this.scent = m2; this.scentSum = s2; this._tmpM = m; this._tmpS = s;
  }

  /** Närmaste föremål inom räckhåll som {o, d}, eller null. */
  _nearest(list, a, range) {
    let best = null;
    let bd = range;
    for (const o of list) {
      const reach = range + (o.r || 0);
      if (Math.abs(o.x - a.x) > reach || Math.abs(o.z - a.z) > reach) continue;
      const d = Math.hypot(o.x - a.x, o.z - a.z) - (o.r || 0);
      if (d < bd) { bd = d; best = o; }
    }
    return best && { o: best, d: Math.max(0, bd) };
  }

  /** Fyller myrans indata. Sidvärden och sväng är positiva åt höger, negativa åt vänster. */
  _sense(a) {
    const v = a.input;
    const kr = this._cell(a.x + Math.cos(a.dir + 0.7) * ANTENNA, a.z + Math.sin(a.dir + 0.7) * ANTENNA);
    const kl = this._cell(a.x + Math.cos(a.dir - 0.7) * ANTENNA, a.z + Math.sin(a.dir - 0.7) * ANTENNA);
    const mr = kr < 0 ? 0 : this.scent[kr], ml = kl < 0 ? 0 : this.scent[kl];
    const sr = kr < 0 ? 0 : this.scentSum[kr], sl = kl < 0 ? 0 : this.scentSum[kl];
    const sum = mr + ml;
    v[0] = sum / (sum + 1);
    v[1] = (mr - ml) / (sum + 0.05);
    v[2] = (sr + sl) / (sum + 0.05);
    // Åt vilket håll typen drar mot 1. Ihop med v[1] räcker det för att skilja ut spår av olika typ.
    v[3] = (sr - sl) / (sum + 0.05);
    const food = this._nearest(this.piles, a, FOOD_SIGHT);
    v[4] = food ? Math.sin(Math.atan2(food.o.z - a.z, food.o.x - a.x) - a.dir) : 0;
    const enemy = this._nearest(this.enemies, a, ENEMY_SIGHT);
    v[5] = enemy ? 1 - enemy.d / ENEMY_SIGHT : 0;
    const home = Math.atan2(-a.z, -a.x) - a.dir;
    v[6] = a.carry ? 1 : 0;
    v[7] = Math.sin(home);
    v[8] = Math.cos(home);
    v[9] = a.energy;
    return enemy && enemy.o;
  }

  _collide(o, radius) {
    for (const r of this.rocks) {
      const dx = o.x - r.x, dz = o.z - r.z;
      if (dx > 4 || dx < -4 || dz > 4 || dz < -4) continue; // större än någon sten
      const d = Math.hypot(dx, dz) || 0.001;
      const min = r.r + radius;
      if (d < min) {
        o.x = r.x + (dx / d) * min;
        o.z = r.z + (dz / d) * min;
        // Glid runt stenen åt det håll man redan lutar åt.
        const side = Math.cos(o.dir) * -dz + Math.sin(o.dir) * dx >= 0 ? 1 : -1;
        o.x += (-dz / d) * side * 0.06;
        o.z += (dx / d) * side * 0.06;
      }
    }
    const d = Math.hypot(o.x, o.z);
    if (d > WORLD_R - 1) {
      o.x *= (WORLD_R - 1) / d;
      o.z *= (WORLD_R - 1) / d;
      return true;
    }
    return false;
  }

  _stepAnt(a, dt) {
    const enemy = this._sense(a);
    const out = a.output;
    forward(this.weights, a.input, a.hidden, out);
    const attack = out[4] > 0;

    a.dir = wrap(a.dir + out[0] * TURN_RATE * dt);
    a.speed = ANT_SPEED * (out[1] * 0.5 + 0.5) * (a.carry ? 0.85 : 1) * (attack ? 0.8 : 1);
    a.x += Math.cos(a.dir) * a.speed * dt;
    a.z += Math.sin(a.dir) * a.speed * dt;
    a.walked += a.speed * dt;
    if (this._collide(a, 0.4)) a.dir = wrap(Math.atan2(-a.z, -a.x) + (this.rng() - 0.5) * 2);

    if (out[2] > 0) this.emit(a.x, a.z, out[2] * 1.6 * dt, out[3]);

    a.age += dt;
    a.energy -= dt * (attack ? 0.011 : 0.007); // stridsberedskap kostar energi
    a.biting = false;
    if (attack && enemy && !enemy.dead && Math.hypot(enemy.x - a.x, enemy.z - a.z) < 2.1) {
      a.biting = true;
      enemy.hp -= 3.5 * dt;
      enemy.hurt = 0.2;
    }

    if (Math.hypot(a.x, a.z) < NEST_R) {
      if (a.carry) {
        a.carry = false;
        this.store++;
        this.stats.delivered++;
      }
      if (a.energy < 0.8 && this.store > 0) {
        this.store = Math.max(0, this.store - (1 - a.energy) * 0.5);
        a.energy = 1;
      }
      a.health = Math.min(1, a.health + dt * 0.2);
    } else if (!a.carry) {
      for (const p of this.piles) {
        if (p.amount > 0 && Math.hypot(p.x - a.x, p.z - a.z) < p.r + 0.6) {
          p.amount--;
          this._sizePile(p);
          a.carry = true;
          a.kind = p.kind;
          break;
        }
      }
    }
    if (a.health <= 0) { a.dead = true; this.stats.eaten++; }
    else if (a.energy <= 0) { a.dead = true; this.stats.starved++; }
  }

  _stepEnemy(e, dt) {
    let prey = null;
    let bd = 7;
    if (!e.leaving) {
      for (const a of this.ants) {
        const d = a.dead || Math.abs(a.x - e.x) > bd || Math.abs(a.z - e.z) > bd ? Infinity : Math.hypot(a.x - e.x, a.z - e.z);
        if (d < bd) { bd = d; prey = a; }
      }
    }
    e.bite -= dt;
    e.hurt = Math.max(0, e.hurt - dt);
    let target = prey;
    let speed = 3.4;
    if (e.leaving) {
      const d = Math.hypot(e.x, e.z) || 1;
      target = { x: (e.x / d) * WORLD_R, z: (e.z / d) * WORLD_R };
      if (d > WORLD_R - 1.5) e.dead = true;
    } else if (!prey) {
      speed = 2;
      if (!e.goal || Math.hypot(e.goal.x - e.x, e.goal.z - e.z) < 1.5) {
        e.goal = this.rng() < 0.35 ? { x: 0, z: 0 } : this._polar(5, WORLD_R - 6);
      }
      target = e.goal;
    }
    const turn = wrap(Math.atan2(target.z - e.z, target.x - e.x) - e.dir);
    e.dir = wrap(e.dir + Math.max(-3 * dt, Math.min(3 * dt, turn)));
    const reach = prey && bd < 1.7;
    if (!reach) {
      e.x += Math.cos(e.dir) * speed * dt;
      e.z += Math.sin(e.dir) * speed * dt;
      e.walked += speed * dt;
      this._collide(e, 1.1);
    } else if (e.bite <= 0) {
      e.bite = 0.8;
      prey.health -= 0.5;
      if (prey.health <= 0) e.kills++;
      if (e.kills >= 10) e.leaving = true; // mätt
    }
    if (!e.leaving && Math.hypot(e.x, e.z) < NEST_R + 1 && this.store > 0) {
      const s = Math.min(this.store, dt * 1.5);
      this.store -= s;
      this.stats.stolen += s;
    }
    if (e.hp <= 0) {
      e.dead = true;
      this.stats.kills++;
      this.addFood(e.x, e.z, 25, 3); // en fälld fiende blir mat
    }
  }

  step(dt = DT) {
    this.time += dt;
    for (const a of this.ants) this._stepAnt(a, dt);
    for (const e of this.enemies) this._stepEnemy(e, dt);
    this.ants = this.ants.filter((a) => !a.dead);
    this.enemies = this.enemies.filter((e) => !e.dead);
    this.piles = this.piles.filter((p) => p.amount > 0);
    if (++this.tick % FIELD_EVERY === 0) this._updateScent(dt * FIELD_EVERY);

    this.spawnTimer += dt;
    if (this.spawnTimer > 1) {
      this.spawnTimer = 0;
      if (this.ants.length > 0 && this.ants.length < this.opts.maxAnts && this.store > 15 + SPAWN_COST) {
        this.store -= SPAWN_COST;
        this.stats.born++;
        this._hatch();
      }
    }
    this.pileTimer += dt;
    if (this.pileTimer > 20) {
      this.pileTimer = 0;
      if (this.piles.length < this.opts.piles) this._randomPile(PILE_MIN, PILE_MAX);
    }
    this.enemyTimer -= dt;
    if (this.enemyTimer <= 0) {
      this.enemyTimer = 14 + this.rng() * 14;
      if (this.enemies.length < this.opts.maxEnemies) this.addEnemy();
    }
  }
}
