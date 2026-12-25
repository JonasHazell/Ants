// Simuleringen, helt fristående från renderingen. Världen är en cirkelrund skiva runt boet i (0, 0).
import { IN, OUT, N_IN, N_HID, N_OUT, forward, makeRng, gauss } from './brain.js';

export const WORLD_R = 130;
export const NEST_R = 3.6;
export const GRID = 176; // doftfältets rutor per sida
export const CELL = 1.5;
export const HALF = (GRID * CELL) / 2;
export const DT = 1 / 30;
export const DAY = 180; // sekunder per dygn
export const FUME_R = 4; // hur långt giftångor når utanför högen

/**
 * Matsorter. value: hur mycket förrådet växer per bit. smell: hur tydligt myran känner att maten är giftig.
 * poison: 'snabb' dödar den som tar en bit, 'bete' förgiftar förrådet, 'ångor' skadar alla i närheten.
 */
export const FOODS = [
  { name: 'Blåbär', value: 1, smell: 0 },
  { name: 'Frön', value: 0.5, smell: 0 },
  { name: 'Socker', value: 1.8, smell: 0 },
  { name: 'Byte', value: 1.4, smell: 0 },
  { name: 'Flugsvamp', value: 0.5, smell: 1, poison: 'snabb' },
  { name: 'Giftbete', value: 1.8, smell: 0.35, poison: 'bete' },
  { name: 'Giftsav', value: 1, smell: 0.8, poison: 'ångor' },
];

const ANT_SPEED = 5;
const TURN_RATE = 5;
const FOOD_SIGHT = 6;
const ENEMY_SIGHT = 7;
const NEST_SIGHT = 11; // så här nära känner myran igen boet på riktigt
const ANTENNA = 1.6; // avstånd till doftproverna
const TOUCH = 1; // avstånd där två myror känner på varandra
const FIELD_EVERY = 3; // doftfältet uppdateras var tredje steg
const FIELD_MAX = 6;
// Maten ligger glest och långt bort: myrorna ser bara FOOD_SIGHT och måste leta.
const PILE_MIN = 32;
const PILE_MAX = WORLD_R - 10;
const ENEMY_HP = 45;
// Yngel: tid i varje stadium. Larver behöver mat och vård.
const EGG = 12, LARVA = 24, PUPA = 14;
export const HATCH = EGG + LARVA + PUPA;
const LARVA_FOOD = 3;
const LARVAE_PER_NURSE = 3;
const MAX_BROOD = 45;
const SCENT_DIFFUSE = 0.02;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** Halveringstid i sekunder vid medeltemperatur: typ -1 är flyktig som ett larm, typ 1 sitter kvar som ett spår. */
export const scentHalfLife = (type) => 20 * Math.exp(type * 1.1);

export class Ant {
  constructor(id, x, z, dir) {
    this.id = id;
    this.x = x;
    this.z = z;
    this.dir = dir; // framåt = (cos dir, sin dir)
    this.energy = 1;
    this.health = 1;
    this.toxin = 0; // gift i kroppen: så mycket hälsa kommer att försvinna
    this.poisoned = false; // senaste skadan kom av gift
    this.carry = false;
    this.kind = 0; // sorts mat den bär
    this.speed = 0;
    this.walked = 0;
    this.biting = false;
    this.meet = 0;
    this.age = 0;
    this.life = 400;
    this.nature = 0; // medfödd läggning, -1 till 1
    // Vägintegration: var myran tror att den är. Kompassen driver, så felet växer med sträckan.
    this.guessX = x;
    this.guessZ = z;
    this.compass = 0;
    this.mem1 = 0;
    this.mem2 = 0;
    this.dead = false;
    this.input = new Float32Array(N_IN);
    this.hidden = new Float32Array(N_HID);
    this.output = new Float32Array(N_OUT);
  }
}

export class World {
  constructor(weights, opts = {}) {
    this.weights = weights;
    this.opts = { ants: 60, maxAnts: 160, maxEnemies: 5, piles: 6, poison: 4, persistence: 1, ...opts };
    this.rng = makeRng(opts.seed ?? 1);
    this.scent = new Float32Array(GRID * GRID); // mängd doft
    this.scentSum = new Float32Array(GRID * GRID); // mängd gånger typ
    this._tmpM = new Float32Array(GRID * GRID);
    this._tmpS = new Float32Array(GRID * GRID);
    this._keep = new Float32Array(65);
    this._head = new Int32Array(GRID * GRID).fill(-1);
    this._next = [];
    this.time = 0;
    this.tick = 0;
    this.nextId = 1;
    this.store = 80;
    this.toxic = 0; // hur mycket av förrådet som är förgiftat
    this.stats = {
      delivered: 0, income: 0, kills: 0, born: 0, starved: 0, eaten: 0, stolen: 0, poisoned: 0, aged: 0, broodLost: 0,
    };
    this.ants = [];
    this.brood = [];
    this.corpses = [];
    this.enemies = [];
    this.piles = [];
    this.rocks = [];
    this.care = 1;
    this.layTimer = 0;
    this.enemyTimer = 25;
    this.pileTimer = 0;
    this._daylight();
    for (let i = 0; i < 48; i++) {
      const r = 1 + this.rng() * 1.7;
      const p = this._freeSpot(12, WORLD_R - 4, r + 2);
      this.rocks.push({ ...p, r, spin: this.rng() * 6 });
    }
    for (let i = 0; i < this.opts.piles; i++) this._randomPile(PILE_MIN, i === 0 ? 50 : PILE_MAX);
    for (let i = 0; i < this.opts.poison; i++) this._randomPile(PILE_MIN, i === 0 ? 60 : PILE_MAX, true);
    for (let i = 0; i < this.opts.ants; i++) {
      this._hatch();
      const a = this.ants[i];
      a.age = this.rng() * 0.6 * a.life;
      a.energy = 0.75 + this.rng() * 0.25;
    }
    if (this.opts.ants) for (let i = 0; i < 10; i++) this._layEgg(this.rng() * HATCH);
  }

  _daylight() {
    this.dayPhase = (this.time / DAY + 0.33) % 1; // 0 är midnatt, 0.5 är mitt på dagen
    this.light = clamp(0.5 + 0.9 * Math.sin((this.dayPhase - 0.25) * Math.PI * 2), 0, 1);
    this.temp = 0.5 + 0.5 * Math.sin((this.dayPhase - 0.33) * Math.PI * 2); // värmen släpar efter ljuset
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
    a.life = 300 + this.rng() * 180;
    a.nature = this.rng() * 2 - 1;
    this.ants.push(a);
  }

  _layEgg(age = 0) {
    const p = this._polar(1.9, NEST_R - 0.3);
    this.brood.push({ id: this.nextId++, x: p.x, z: p.z, age, dose: 0, hunger: 0, dead: false });
  }

  _randomPile(min, max, poison = false) {
    const p = this._freeSpot(min, max, 2.5);
    if (poison) this.addFood(p.x, p.z, 60 + Math.floor(this.rng() * 40), 4 + Math.floor(this.rng() * 3));
    else this.addFood(p.x, p.z, 140 + Math.floor(this.rng() * 140));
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

  /** Sprider och avdunstar doften. Farten beror på typen, och värme skyndar på. */
  _updateScent(dt) {
    const keep = this._keep;
    const heat = 0.6 + 0.8 * this.temp;
    for (let i = 0; i <= 64; i++) {
      keep[i] = Math.pow(0.5, (dt * heat) / (scentHalfLife(i / 32 - 1) * this.opts.persistence));
    }
    const side = SCENT_DIFFUSE;
    const mid = 1 - 4 * SCENT_DIFFUSE;
    const m = this.scent, s = this.scentSum, m2 = this._tmpM, s2 = this._tmpS;
    for (let j = 1; j < GRID - 1; j++) {
      for (let k = j * GRID + 1, end = k + GRID - 2; k < end; k++) {
        const v = m[k] * mid + (m[k - 1] + m[k + 1] + m[k - GRID] + m[k + GRID]) * side;
        if (v < 0.002) { m2[k] = 0; s2[k] = 0; continue; }
        const t = s[k] * mid + (s[k - 1] + s[k + 1] + s[k - GRID] + s[k + GRID]) * side;
        const f = keep[clamp(Math.round((t / v + 1) * 32), 0, 64)];
        m2[k] = v * f;
        s2[k] = t * f;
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

  /** Myror som rör vid varandra känner av varandra, delar mat och tar plats. */
  _contacts() {
    const { ants, _head: head, _next: next } = this;
    head.fill(-1);
    for (let i = 0; i < ants.length; i++) {
      const a = ants[i];
      a.meet = 0;
      const k = this._cell(a.x, a.z);
      next[i] = head[k];
      head[k] = i;
    }
    for (let i = 0; i < ants.length; i++) {
      const a = ants[i];
      const c = this._cell(a.x, a.z);
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        for (let n = head[c + dj * GRID + di] ?? -1; n > i; n = next[n]) {
          const b = ants[n];
          const dx = b.x - a.x, dz = b.z - a.z;
          const d = Math.hypot(dx, dz);
          if (d > TOUCH) continue;
          a.meet = Math.max(a.meet, b.carry ? 1 : 0.5);
          b.meet = Math.max(b.meet, a.carry ? 1 : 0.5);
          // Trofallaxi: den mätta matar den hungriga.
          const gap = a.energy - b.energy;
          if (Math.abs(gap) > 0.3) {
            const give = clamp(gap * 0.05, -0.02, 0.02);
            a.energy -= give;
            b.energy += give;
          }
          if (d < 0.75 && Math.hypot(a.x, a.z) > NEST_R) {
            const push = ((0.75 - d) * 0.25) / (d || 1);
            a.x -= dx * push; a.z -= dz * push;
            b.x += dx * push; b.z += dz * push;
          }
        }
      }
    }
  }

  /** Fyller myrans indata. Sidvärden och sväng är positiva åt höger, negativa åt vänster. */
  _sense(a) {
    const v = a.input;
    const kr = this._cell(a.x + Math.cos(a.dir + 0.7) * ANTENNA, a.z + Math.sin(a.dir + 0.7) * ANTENNA);
    const kl = this._cell(a.x + Math.cos(a.dir - 0.7) * ANTENNA, a.z + Math.sin(a.dir - 0.7) * ANTENNA);
    const mr = kr < 0 ? 0 : this.scent[kr], ml = kl < 0 ? 0 : this.scent[kl];
    const sr = kr < 0 ? 0 : this.scentSum[kr], sl = kl < 0 ? 0 : this.scentSum[kl];
    const sum = mr + ml;
    v[IN.scent] = sum / (sum + 1);
    v[IN.scentDir] = (mr - ml) / (sum + 0.05);
    v[IN.type] = (sr + sl) / (sum + 0.05);
    // Åt vilket håll typen drar mot 1. Ihop med doftens sida räcker det för att skilja ut spår av olika typ.
    v[IN.typeDir] = (sr - sl) / (sum + 0.05);
    const food = this._nearest(this.piles, a, FOOD_SIGHT);
    v[IN.foodDir] = food ? Math.sin(Math.atan2(food.o.z - a.z, food.o.x - a.x) - a.dir) : 0;
    v[IN.poison] = food ? FOODS[food.o.kind].smell : 0;
    const enemy = this._nearest(this.enemies, a, ENEMY_SIGHT);
    v[IN.enemyNear] = enemy ? 1 - enemy.d / ENEMY_SIGHT : 0;
    v[IN.meet] = a.meet;
    v[IN.carry] = a.carry ? 1 : 0;
    v[IN.quality] = a.carry ? FOODS[a.kind].value / 1.8 : 0;
    // Hemriktningen bygger på var myran tror att den är, och bleknar när den tror att den är framme.
    const d = Math.hypot(a.guessX, a.guessZ);
    const home = Math.atan2(-a.guessZ, -a.guessX) - a.dir;
    const sure = d / (d + 1);
    v[IN.homeDir] = Math.sin(home) * sure;
    v[IN.homeFwd] = Math.cos(home) * sure;
    v[IN.brood] = Math.hypot(a.x, a.z) < NEST_R + 2 ? 1 - this.care : 0;
    v[IN.energy] = a.energy;
    v[IN.health] = a.health;
    v[IN.age] = Math.min(1, a.age / a.life);
    v[IN.nature] = a.nature;
    v[IN.light] = this.light;
    v[IN.mem1] = a.mem1;
    v[IN.mem2] = a.mem2;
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

  _navigate(a, dt, home) {
    if (home < NEST_SIGHT) {
      a.guessX = a.x; a.guessZ = a.z; a.compass = 0;
      return;
    }
    a.compass += -a.compass * 0.1 * dt + gauss(this.rng) * 0.09 * Math.sqrt(dt);
    a.guessX += Math.cos(a.dir + a.compass) * a.speed * dt;
    a.guessZ += Math.sin(a.dir + a.compass) * a.speed * dt;
  }

  _stepAnt(a, dt) {
    const enemy = this._sense(a);
    const out = a.output;
    forward(this.weights, a.input, a.hidden, out);
    const attack = out[OUT.attack] > 0;
    // Minnet är trögt: det följer utdata med ungefär en halv sekunds fördröjning.
    a.mem1 += (out[OUT.mem1] - a.mem1) * dt * 2;
    a.mem2 += (out[OUT.mem2] - a.mem2) * dt * 2;

    a.dir = wrap(a.dir + out[OUT.turn] * TURN_RATE * dt);
    a.speed = ANT_SPEED * (out[OUT.speed] * 0.5 + 0.5) * (a.carry ? 0.85 : 1) * (attack ? 0.8 : 1)
      * (0.75 + 0.35 * this.temp) * (a.toxin > 0 ? 0.7 : 1);
    a.x += Math.cos(a.dir) * a.speed * dt;
    a.z += Math.sin(a.dir) * a.speed * dt;
    a.walked += a.speed * dt;
    if (this._collide(a, 0.4)) a.dir = wrap(Math.atan2(-a.z, -a.x) + (this.rng() - 0.5) * 2);
    const home = Math.hypot(a.x, a.z);
    this._navigate(a, dt, home);

    if (out[OUT.emit] > 0) this.emit(a.x, a.z, out[OUT.emit] * 1.6 * dt, out[OUT.emitType]);

    a.age += dt;
    // Vila i boet är billigare än att gå, stridsberedskap är dyrast.
    a.energy -= dt * (0.003 + 0.004 * (a.speed / ANT_SPEED) + (attack ? 0.004 : 0));
    a.biting = false;
    if (attack && enemy && !enemy.dead && Math.hypot(enemy.x - a.x, enemy.z - a.z) < 2.1) {
      a.biting = true;
      enemy.hp -= 3.5 * dt;
      enemy.hurt = 0.2;
    }
    if (a.toxin > 0) {
      const t = Math.min(a.toxin, 0.2 * dt);
      a.toxin -= t;
      a.health -= t;
      a.poisoned = true;
    }

    if (home < NEST_R) {
      if (a.carry) this._deliver(a);
      if (a.energy < 0.8 && this.store > 0) this._eat(a);
      if (a.toxin <= 0) a.health = Math.min(1, a.health + dt * 0.2);
    } else {
      this._touchFood(a, dt, out[OUT.grab] > 0);
    }
    if (a.health <= 0) this._die(a, a.poisoned ? 'poisoned' : 'eaten');
    else if (a.energy <= 0) this._die(a, 'starved');
    else if (a.age > a.life) this._die(a, 'aged');
  }

  _die(a, cause) {
    a.dead = true;
    this.stats[cause]++;
    if (Math.hypot(a.x, a.z) > NEST_R) this.corpses.push({ x: a.x, z: a.z, dir: a.dir, cause, left: 25 });
  }

  _deliver(a) {
    const f = FOODS[a.kind];
    a.carry = false;
    this.store += f.value;
    this.stats.delivered++;
    if (f.poison) this.toxic += f.value;
    else this.stats.income += f.value;
  }

  /** Tar mat ur förrådet och returnerar hur stor del av den som var giftig. */
  _take(amount) {
    const part = this.store > 0 ? this.toxic / this.store : 0;
    const got = Math.min(this.store, amount);
    this.store -= got;
    this.toxic = Math.max(0, this.toxic - got * part);
    return part;
  }

  _eat(a) {
    const part = this._take((1 - a.energy) * 0.5);
    a.energy = 1;
    if (part > 0.02) a.toxin += 2 * part;
  }

  _touchFood(a, dt, grab) {
    for (const p of this.piles) {
      const dx = p.x - a.x, dz = p.z - a.z;
      const reach = p.r + FUME_R;
      if (dx > reach || dx < -reach || dz > reach || dz < -reach) continue;
      const f = FOODS[p.kind];
      const d = Math.hypot(dx, dz) - p.r;
      if (f.poison === 'ångor' && d < FUME_R) {
        a.health -= 0.22 * dt * (1 - Math.max(0, d) / FUME_R);
        a.poisoned = true;
      }
      if (grab && !a.carry && p.amount > 0 && d < 0.6) {
        p.amount--;
        this._sizePile(p);
        a.carry = true;
        a.kind = p.kind;
        if (f.poison === 'snabb') a.toxin += 2;
        else if (f.poison) a.toxin += 0.25;
        return;
      }
    }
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
      prey.poisoned = false;
      if (prey.health <= 0) e.kills++;
      if (e.kills >= 10) e.leaving = true; // mätt
    }
    if (!e.leaving && Math.hypot(e.x, e.z) < NEST_R + 1 && this.store > 0) {
      const s = Math.min(this.store, dt * 1.5);
      this._take(s);
      this.stats.stolen += s;
    }
    if (e.hp <= 0) {
      e.dead = true;
      this.stats.kills++;
      this.addFood(e.x, e.z, 25, 3); // en fälld fiende blir mat
    }
  }

  /** Drottningen lägger ägg. Larver växer bara med mat, och fort bara om någon i boet sköter dem. */
  _stepBrood(dt) {
    let nurses = 0;
    for (const a of this.ants) if (!a.carry && Math.hypot(a.x, a.z) < NEST_R) nurses++;
    let larvae = 0;
    for (const b of this.brood) if (b.age >= EGG && b.age < EGG + LARVA) larvae++;
    this.care = larvae ? Math.min(1, (nurses * LARVAE_PER_NURSE) / larvae) : 1;
    for (const b of this.brood) {
      if (b.age < EGG || b.age >= EGG + LARVA) { b.age += dt; }
      else if (this.store > 0) {
        const grow = dt * (0.15 + 0.85 * this.care);
        const food = (grow / LARVA) * LARVA_FOOD;
        b.dose += this._take(food) * food;
        b.age += grow;
        b.hunger = 0;
        if (b.dose > 0.8) b.dead = true;
      } else if ((b.hunger += dt) > 40) b.dead = true;
      if (b.dead) this.stats.broodLost++;
      else if (b.age >= HATCH) {
        b.dead = true;
        this.stats.born++;
        this._hatch();
      }
    }
    this.layTimer += dt;
    if (this.layTimer > 0.8) {
      this.layTimer = 0;
      if (this.ants.length && this.brood.length < MAX_BROOD && this.store > 15
        && this.ants.length + this.brood.length < this.opts.maxAnts) this._layEgg();
    }
  }

  step(dt = DT) {
    this.time += dt;
    this._daylight();
    this._contacts();
    for (const a of this.ants) this._stepAnt(a, dt);
    for (const e of this.enemies) this._stepEnemy(e, dt);
    for (const a of this.ants) if (!a.dead && a.health <= 0) this._die(a, a.poisoned ? 'poisoned' : 'eaten');
    this.ants = this.ants.filter((a) => !a.dead);
    this._stepBrood(dt);
    this.brood = this.brood.filter((b) => !b.dead);
    this.enemies = this.enemies.filter((e) => !e.dead);
    this.piles = this.piles.filter((p) => p.amount > 0);
    for (const c of this.corpses) c.left -= dt;
    this.corpses = this.corpses.filter((c) => c.left > 0);
    this.toxic *= Math.pow(0.5, dt / 90); // giftet bryts ner
    if (++this.tick % FIELD_EVERY === 0) this._updateScent(dt * FIELD_EVERY);

    this.pileTimer += dt;
    if (this.pileTimer > 20) {
      this.pileTimer = 0;
      const bad = this.piles.filter((p) => FOODS[p.kind].poison).length;
      if (this.piles.length - bad < this.opts.piles) this._randomPile(PILE_MIN, PILE_MAX);
      if (bad < this.opts.poison) this._randomPile(PILE_MIN, PILE_MAX, true);
    }
    this.enemyTimer -= dt * (1.4 - 0.8 * this.light); // spindlarna är mest aktiva på natten
    if (this.enemyTimer <= 0) {
      this.enemyTimer = 14 + this.rng() * 14;
      if (this.enemies.length < this.opts.maxEnemies) this.addEnemy();
    }
  }
}
