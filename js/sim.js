// Stridssimuleringen. Ren logik utan grafik, fast tidssteg och seedad slump: samma order ger samma slag.
import { rng, clamp, angDiff } from './rng.js';
import { TYPES, NATIONS } from './armies.js';
import { findPath, lineCost, COST } from './path.js';
import { lineOfSight, T } from './world.js';

export const DT = 0.5;
const TICKS_SEE = 4;               // sikten räknas om varannan sekund
export const MAX_TIME = 150 * 60;
const WORK_R = 48;                 // så nära ett värn måste förbandet stå för att få skydd

export class Battle {
  constructor(world, armies, seed = 1) {
    this.w = world; this.t = 0; this.tick = 0; this.r = rng(seed * 7 + 99);
    this.events = []; this.log = []; this.works = []; this.over = null; this.lastFight = 0; this.contact = false;
    this.armies = armies.map(a => ({ side: a.side, nation: a.nation }));
    this.units = [];
    for (const a of armies) for (const p of a.units) {
      const ty = TYPES[p.type], m = NATIONS[a.nation].mod, men = p.type === 'art' ? ty.men : Math.round(ty.men * m.men);
      this.units.push({
        id: this.units.length, planId: p.id, side: a.side, nation: a.nation, mod: m, type: p.type, ty, name: p.name, bg: p.bg, fg: p.fg,
        x: p.x, z: p.z, facing: p.facing, men, men0: men, morale: 1, status: 'ok', // ok | rout | gone | dead
        act: 'idle', form: 'line', stance: p.stance, home: p.facing,
        steps: structuredClone(p.steps), triggers: structuredClone(p.triggers).map(t => ({ ...t, fired: false })),
        path: null, goal: null, reload: this.r.range(2, 10), setup: 0, see: [], near: null, nearD: 1e9, anchor: null,
        chargeT: 0, kills: 0, dug: null, speed: 0, rallied: false, safe: 0, meleeT: 0, stepT: 0, spent: false,
      });
    }
    this.start = [0, 1].map(s => this.value(s, true));
    this.look(true);
  }

  // Slagvärde: hur mycket av armén som fortfarande strider
  value(side, full) {
    let v = 0;
    for (const u of this.units) if (u.side === side && (full || u.status === 'ok')) v += u.ty.cost * (full ? 1 : u.men / u.men0);
    return v;
  }
  strength(side) { return this.start[side] ? this.value(side) / this.start[side] : 0; }
  say(u, text, kind = 'order') { const e = { t: this.t, side: u ? u.side : -1, unit: u ? u.id : -1, text, kind }; this.log.push(e); this.events.push({ kind: 'log', e }); }

  look(all) {
    for (const u of this.units) {
      if (u.status === 'gone' || u.status === 'dead' || (!all && (this.tick + u.id) % TICKS_SEE)) continue;
      u.see = []; u.near = null; u.nearD = 1e9;
      const tu = this.w.terrainAt(u.x, u.z);
      for (const e of this.units) {
        if (e.side === u.side || e.status === 'gone' || e.status === 'dead') continue;
        const d = Math.hypot(e.x - u.x, e.z - u.z);
        if (d > u.ty.sight) continue;
        const te = this.w.terrainAt(e.x, e.z);
        if (d > 170 && (te === T.FOREST || tu === T.FOREST) && d > 260) continue;
        if (d > 60 && !lineOfSight(this.w, u.x, u.z, e.x, e.z)) continue;
        u.see.push(e);
        if (e.status === 'ok' && d < u.nearD) { u.near = e; u.nearD = d; }
      }
    }
  }

  step() {
    if (this.over && this.t > this.over.t + 45) return;
    const dt = DT; this.t += dt; this.tick++;
    this.look(false);
    for (const u of this.units) { u.px = u.x; u.pz = u.z; }
    for (const u of this.units) {
      if (u.status === 'gone' || u.status === 'dead') continue;
      u.reload -= dt; u.speed = 0;
      if (u.status === 'rout') { this.rout(u, dt); continue; }
      const foe = this.contactOf(u);
      this.triggers(u);
      if (foe) this.melee(u, foe, dt); else { u.meleeT = Math.max(0, u.meleeT - dt); this.decide(u, dt); }
      u.chargeT = Math.max(0, u.chargeT - dt);
      if (this.t - (u.hitT ?? -999) > 60) u.morale = Math.min(1, u.morale + dt * 0.0009);
      if (u.status === 'ok' && u.morale < 0.25) this.breakUnit(u);
    }
    this.separate(dt);
    if (this.tick % 4 === 0 && !this.over) this.judge();
  }

  // ---------- Vad gör förbandet? ----------
  decide(u, dt) {
    const step = u.steps[0], w = u.dug && u.dug.progress > 0.25 && Math.hypot(u.dug.x - u.x, u.dug.z - u.z) < WORK_R, moving = step && (step.t === 'move' || step.t === 'attack');
    const holding = w && !moving;
    if (u.type === 'art') return this.decideArt(u, step, dt);

    // Gå på! – anfall fiender som kommer nära
    if ((u.stance === 'charge' && !holding && !(step && step.t === 'dig')) || (step && step.t === 'attack' && u.stance !== 'stand')) {
      const R = step && step.t === 'attack' ? 420 : u.type === 'cav' ? 400 : 230;
      let e = u.near && u.nearD < R ? u.near : null;
      if (!e && u.type === 'cav') e = u.see.find(o => o.status === 'rout' && Math.hypot(o.x - u.x, o.z - u.z) < 260) || null;
      if (e) {
        if (!u.anchor) u.anchor = { x: u.x, z: u.z };
        if (step?.t === 'attack' || Math.hypot(u.x - u.anchor.x, u.z - u.anchor.z) < 520) return this.charge(u, e, dt);
      } else u.anchor = null;
    }
    // Stå och skjut
    const range = u.type === 'cav' ? 130 : u.ty.range;
    if (u.near && u.nearD < range && (u.stance !== 'avoid' || !moving)) {
      if (u.type === 'cav') { if (!holding) return this.charge(u, u.near, dt); }
      else {
        u.form = 'line'; u.act = 'fire';
        this.turn(u, this.bearing(u, u.near), dt, holding ? 0.12 : 0.35);
        if (Math.abs(angDiff(u.facing, this.bearing(u, u.near))) < 0.9) this.volley(u, u.near, u.nearD);
        return;
      }
    }
    if (!step) { u.act = holding ? 'dug' : 'idle'; u.form = 'line'; this.turn(u, u.home, dt, 0.2); return; }
    this.doStep(u, step, dt);
  }

  doStep(u, step, dt) {
    const next = () => { u.steps.shift(); u.path = null; u.stepT = 0; };
    if (step.t === 'move') {
      if (!u.path) {
        const [x, z] = this.w.snap(step.x, step.z);
        u.path = findPath(this.w, u.x, u.z, x, z, u.type).points; u.goal = [x, z];
        u.dug = null;
      }
      if (this.follow(u, dt, 1)) { u.home = step.f ?? (u.steps[1]?.t === 'move' ? u.facing : u.side === 0 ? -Math.PI / 2 : Math.PI / 2); next(); }
    } else if (step.t === 'wait') {
      u.act = u.dug ? 'dug' : 'idle'; u.form = 'line'; this.turn(u, u.home, dt, 0.2); u.stepT += dt;
      if (u.stepT >= step.min * 60) next();
    } else if (step.t === 'dig') {
      u.form = 'line'; u.act = 'dig'; this.turn(u, u.home, dt, 0.2);
      if (Math.abs(angDiff(u.facing, u.home)) > 0.1) return;
      if (!u.dug || Math.hypot(u.dug.x - u.x, u.dug.z - u.z) > WORK_R) {
        u.dug = this.works.find(k => k.side === u.side && Math.hypot(k.x - u.x, k.z - u.z) < 25) || null;
        if (!u.dug) { u.dug = { id: this.works.length, side: u.side, x: u.x, z: u.z, facing: u.facing, w: this.halfW(u) * 2 + 8, art: u.type === 'art', progress: 0 }; this.works.push(u.dug); }
      }
      u.dug.progress = Math.min(1, u.dug.progress + dt / (u.type === 'inf' ? 300 : 480));
      if (u.dug.progress >= 1) { this.say(u, `${u.name} har grävt ner sig`, 'dig'); next(); }
    } else if (step.t === 'attack') {
      const e = this.prey(u);
      if (!e) { u.act = 'idle'; return; }
      const d = Math.hypot(e.x - u.x, e.z - u.z);
      if (u.type === 'art' && d < 620 && u.see.includes(e)) { u.act = 'fire'; return; }
      this.chase(u, e, dt, 1);
    }
  }

  decideArt(u, step, dt) {
    const moving = step && (step.t === 'move' || step.t === 'attack');
    const e = this.artTarget(u), d = e ? Math.hypot(e.x - u.x, e.z - u.z) : 1e9;
    const stop = !moving || (step.t === 'attack' && d < 700) || (u.stance === 'stand' && d < 280);
    if (e && stop && !(step?.t === 'dig' && d > 500)) {
      u.form = 'line'; u.setup += dt; u.act = 'fire';
      const b = this.bearing(u, e); this.turn(u, b, dt, 0.06);
      if (u.setup > 40 && Math.abs(angDiff(u.facing, b)) < 0.15) this.cannon(u, e, d);
      return;
    }
    if (!step) { u.setup += dt; u.act = u.dug ? 'dug' : 'idle'; u.form = 'line'; this.turn(u, u.home, dt, 0.06); return; }
    if (moving) u.setup = 0; else u.setup += dt;
    this.doStep(u, step, dt);
  }
  artTarget(u) {
    let best = null, bs = 0;
    for (const e of u.see) {
      if (e.status !== 'ok') continue;
      const d = Math.hypot(e.x - u.x, e.z - u.z);
      if (d > u.ty.range) continue;
      const s = (1.2 - d / u.ty.range) * (d < 250 ? 3 : 1) * (this.workFor(e, u) ? 0.5 : 1) * (e.id === u.lastT ? 1.3 : 1);
      if (s > bs) { bs = s; best = e; }
    }
    if (best) u.lastT = best.id;
    return best;
  }

  prey(u) {
    let best = null, bd = 1e9;
    for (const e of this.units) {
      if (e.side === u.side || e.status !== 'ok') continue;
      const d = Math.hypot(e.x - u.x, e.z - u.z) * (u.see.includes(e) ? 1 : 1.3);
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }

  charge(u, e, dt) {
    const d = Math.hypot(e.x - u.x, e.z - u.z);
    u.form = 'line';
    // Karolinsk stötattack: en salva på nära håll, sedan blanka vapen
    if (u.type === 'inf' && d < 48 && u.reload < 8 && !u.spent && e.status === 'ok') {
      this.turn(u, this.bearing(u, e), dt, 0.5); u.act = 'fire';
      if (Math.abs(angDiff(u.facing, this.bearing(u, e))) < 0.7) { u.reload = 0; this.volley(u, e, d, 1.7); u.spent = true; }
      return;
    }
    const rush = d < (u.type === 'cav' ? 220 : 110);
    if (rush && u.chargeT <= 0 && e.status === 'ok') { if (!u.chT || this.t - u.chT > 120) { this.say(u, `${u.name} går till anfall mot ${e.name}`, 'charge'); u.chT = this.t; } }
    if (rush) u.chargeT = 9;
    this.chase(u, e, dt, rush ? u.ty.charge / u.ty.speed : u.type === 'cav' ? 1.5 : 1.15);
    u.act = rush ? 'charge' : 'march';
  }
  chase(u, e, dt, k) {
    const d = Math.hypot(e.x - u.x, e.z - u.z), c = COST[u.type];
    if (d < 900 && lineCost(this.w, u.x, u.z, e.x, e.z, c) < d * 1.7) { u.path = [[e.x, e.z]]; u.chaseT = 0; }
    else if (!u.path || !u.path.length || u.goal?.[2] !== e.id || (u.chaseT = (u.chaseT || 0) + dt) > 12) {
      u.path = findPath(this.w, u.x, u.z, e.x, e.z, u.type).points; u.goal = [e.x, e.z, e.id]; u.chaseT = 0;
    }
    if (u.dug) u.dug = null;
    this.follow(u, dt, k);
  }

  follow(u, dt, k) {
    const p = u.path;
    u.act = 'march';
    let left = 0;
    if (p.length) { left = Math.hypot(p[0][0] - u.x, p[0][1] - u.z); for (let i = 1; i < p.length && left < 200; i++) left += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); }
    const ter = this.w.terrainAt(u.x, u.z);
    if (ter === T.BRIDGE || (left > 110 && !(u.near && u.nearD < 480))) u.form = 'column'; else if (left < 60 || (u.near && u.nearD < 450)) u.form = 'line';
    const slope = Math.max(0, this.w.height(u.x + Math.cos(u.facing) * 15, u.z + Math.sin(u.facing) * 15) - this.w.height(u.x, u.z)) / 15;
    let v = u.ty.speed * k / Math.min(COST[u.type][ter], 9) / (1 + slope * 3) * (this.w.season === 'vinter' ? 0.88 : 1);
    if (u.form === 'column') v *= 1.12;
    let go = v * dt;
    if (p.length) {
      const b = Math.atan2(p[0][1] - u.z, p[0][0] - u.x), off = Math.abs(angDiff(u.facing, b));
      this.turn(u, b, dt, u.form === 'column' ? 0.5 : u.type === 'cav' ? 0.4 : 0.22);
      if (off > 1) go *= 0.15; else if (off > 0.5) go *= 0.6;
    }
    const x0 = u.x, z0 = u.z;
    while (p.length && go > 0) {
      const dx = p[0][0] - u.x, dz = p[0][1] - u.z, d = Math.hypot(dx, dz);
      if (d <= go) { u.x = p[0][0]; u.z = p[0][1]; go -= d; p.shift(); } else { u.x += dx / d * go; u.z += dz / d * go; go = 0; }
    }
    u.speed = Math.hypot(u.x - x0, u.z - z0) / dt;
    return !p.length;
  }
  turn(u, a, dt, rate) { const d = angDiff(u.facing, a), m = rate * dt; u.facing += Math.abs(d) < m ? d : Math.sign(d) * m; }
  bearing(u, e) { return Math.atan2(e.z - u.z, e.x - u.x); }

  // ---------- Villkorade order ----------
  triggers(u) {
    if ((this.tick + u.id) % 2) return;
    for (const g of u.triggers) {
      if (g.fired || !g.steps.length) continue;
      const c = g.cond; let hit = false, why = '';
      if (c.t === 'zone') { const e = this.units.find(o => o.side !== u.side && o.status === 'ok' && Math.hypot(o.x - c.x, o.z - c.z) < c.r); if (e) { hit = true; why = `${e.name} är i zonen`; } }
      else if (c.t === 'near') { if (u.near && u.nearD < c.r) { hit = true; why = `fienden är inom ${c.r} m`; } }
      else if (c.t === 'loss') { if (1 - u.men / u.men0 >= c.p / 100) { hit = true; why = `förlusterna är över ${c.p} %`; } }
      else if (c.t === 'time') { if (this.t >= c.min * 60) { hit = true; why = `${c.min} minuter har gått`; } }
      if (!hit) continue;
      g.fired = true; u.steps = structuredClone(g.steps); u.path = null; u.anchor = null; u.stepT = 0;
      const act = { move: 'går till ny position', dig: 'gräver ner sig', attack: 'går till anfall', wait: 'avvaktar' }[u.steps[0].t];
      this.say(u, `${u.name}: ${why} – ${act}`, 'trigger');
      break;
    }
  }

  // ---------- Strid ----------
  halfW(u) { return u.type === 'art' ? 40 : (u.form === 'column' ? 9 : u.ty.files * u.ty.gapX / 2 * Math.sqrt(clamp(u.men / u.men0, 0.25, 1))); }
  extent(u, a) { const d = a - u.facing, w = this.halfW(u), dep = u.form === 'column' ? 30 : u.type === 'cav' ? 12 : 8; return Math.hypot(w * Math.sin(d), dep * Math.cos(d)); }
  contactOf(u) {
    let best = null, bg = 9;
    for (const e of this.units) {
      if (e.side === u.side || e.status === 'gone' || e.status === 'dead') continue;
      const d = Math.hypot(e.x - u.x, e.z - u.z);
      if (d > 130) continue;
      const a = Math.atan2(e.z - u.z, e.x - u.x), gap = d - this.extent(u, a) - this.extent(e, a) + (e.status === 'rout' ? 6 : 0);
      if (gap < bg) { bg = gap; best = e; }
    }
    return best;
  }
  // 0 = rakt framifrån, 1 = flank, 2 = rygg (sett från e som blir anfallen av u)
  side(e, u) { const a = Math.abs(angDiff(e.facing, Math.atan2(u.z - e.z, u.x - e.x))); return a < 1.05 ? 0 : a < 2.2 ? 1 : 2; }
  workFor(e, u) {
    const k = e.dug; if (!k || k.progress < 0.1 || Math.hypot(k.x - e.x, k.z - e.z) > WORK_R) return 0;
    return Math.abs(angDiff(k.facing, Math.atan2(u.z - e.z, u.x - e.x))) < 1.15 ? k.progress : k.progress * 0.25;
  }
  cover(e, u) {
    const t = this.w.terrainAt(e.x, e.z);
    return (t === T.FOREST ? 0.6 : t === T.VILLAGE ? 0.55 : 1) * (1 - 0.62 * this.workFor(e, u));
  }
  hurt(e, n, shock, by) {
    n = Math.min(e.men, n); e.men -= n; if (by) by.kills += n; e.hitT = this.t; this.lastFight = this.t;
    e.morale -= n / e.men0 * 1.75 * shock / e.mod.morale;
    const whole = Math.floor((e.acc || 0) + n); e.acc = (e.acc || 0) + n - whole;
    if (whole) this.events.push({ kind: 'fall', unit: e.id, n: whole });
    if (e.men < (e.type === 'art' ? 12 : e.men0 * 0.06) && e.status !== 'dead') { e.status = 'dead'; this.say(e, `${e.name} är förintat`, 'rout'); }
  }
  firstBlood() { if (!this.contact) { this.contact = true; this.say(null, 'Första skotten faller', 'info'); } }

  volley(u, e, d, boost = 1) {
    if (u.reload > 0) return;
    this.firstBlood();
    u.reload = u.ty.reload * this.r.range(0.9, 1.15) / u.mod.fire;
    const p = 0.055 * Math.pow(clamp(1 - d / 130, 0, 1), 1.3) + 0.004, up = this.w.height(u.x, u.z) - this.w.height(e.x, e.z), sd = this.side(e, u);
    const inWood = this.w.terrainAt(u.x, u.z) === T.FOREST ? 0.8 : 1;
    const close = boost === 1 && d < 60 ? 1.6 : 1; // den som står still hinner sikta på nära håll
    const n = u.men * 0.85 * p * boost * close * this.cover(e, u) * (0.6 + 0.4 * u.morale) * this.r.range(0.7, 1.3) * clamp(1 + up * 0.012, 0.85, 1.2) * (e.type === 'cav' ? 0.6 : e.type === 'art' ? 0.25 : 1) * (sd ? 1.35 : 1) * inWood;
    this.events.push({ kind: 'volley', unit: u.id, target: e.id });
    this.hurt(e, n, sd ? 1.5 : boost > 1 ? 1.25 : 1, u);
  }
  cannon(u, e, d) {
    if (u.reload > 0) return;
    this.firstBlood();
    u.reload = u.ty.reload * this.r.range(0.9, 1.15);
    const guns = Math.max(1, Math.ceil(6 * u.men / u.men0)), can = d < 230, per = can ? 5.2 : 1.55 * (1 - d / 1150) + 0.35, sd = this.side(e, u);
    const n = guns * per * u.mod.art * this.cover(e, u) * this.r.range(0.45, 1.55) * (e.form === 'column' ? 1.5 : 1) * (e.type === 'cav' ? 0.65 : e.type === 'art' ? 0.3 : 1) * (sd ? 1.6 : 1);
    this.events.push({ kind: 'cannon', unit: u.id, target: e.id, guns, can });
    this.hurt(e, n, can ? 1.3 : 1.25, u);
  }

  melee(u, e, dt) {
    u.act = 'melee'; u.meleeT += dt; u.anchor = null; this.lastFight = this.t; this.firstBlood();
    const b = this.bearing(u, e), sd = this.side(e, u);
    this.turn(u, b, dt, u.form === 'column' ? 0.02 : 0.035);
    // Tryck ihop leden tills de möts
    const d = Math.hypot(e.x - u.x, e.z - u.z);
    if (d > 16) { const v = (e.status === 'rout' ? u.ty.charge * 0.9 : 1.2) * dt, nx = u.x + Math.cos(b) * v, nz = u.z + Math.sin(b) * v; if (this.w.passable(nx, nz) && !(u.dug && u.dug.progress > 0.25)) { u.x = nx; u.z = nz; } }
    let p = u.ty.melee * u.mod.melee * (u.type === 'cav' ? u.mod.cavm / u.mod.melee : 1) * (0.5 + 0.5 * u.morale);
    if (u.chargeT > 0) p *= u.type === 'cav' ? 2.3 : 1.6;
    if (u.form === 'column') p *= 0.5;
    if (u.type === 'cav') {
      if (e.type === 'inf' && sd === 0 && e.form === 'line' && e.morale > 0.4) p *= 0.5;
      const t = this.w.terrainAt(e.x, e.z); if (t === T.FOREST || t === T.VILLAGE) p *= 0.5;
    }
    if (sd) p *= sd === 2 ? 1.7 : 1.4;
    const mine = this.side(u, e); if (mine) p *= mine === 2 ? 0.25 : 0.4; // anfallen från sidan kan bara få slå tillbaka
    p *= 1 - (u.type === 'cav' ? 0.7 : 0.5) * this.workFor(e, u);
    const t = this.w.terrainAt(u.x, u.z); if (t === T.FORD || t === T.BRIDGE) p *= 0.6;
    if (e.status === 'rout') p *= 1.8;
    if (!u.hitOn || u.hitOn !== e.id) {
      u.hitOn = e.id;
      this.events.push({ kind: 'clash', unit: u.id, target: e.id });
      if (u.chargeT > 0 && e.status === 'ok') e.morale -= (u.type === 'cav' ? 0.1 : 0.05) * (sd ? 2 : 1) * (1 - 0.7 * this.workFor(e, u)) / e.mod.morale;
    }
    if (this.tick % 4 === 0) this.events.push({ kind: 'steel', unit: u.id });
    this.hurt(e, u.men * 0.00165 * p * dt * this.r.range(0.6, 1.4), sd ? 1.9 : 1.55, u);
    u.reload = Math.max(u.reload, 6);
  }

  breakUnit(u) {
    u.status = 'rout'; u.act = 'rout'; u.steps = []; u.form = 'line'; u.path = null; u.dug = null; u.safe = 0; u.hitOn = null;
    this.say(u, u.type === 'art' ? `${u.name} överger kanonerna` : `${u.name} bryter samman och flyr`, 'rout');
    this.events.push({ kind: 'rout', unit: u.id });
    for (const o of this.units) {
      if (o === u || o.status !== 'ok') continue;
      const d = Math.hypot(o.x - u.x, o.z - u.z);
      if (o.side === u.side && d < 300) o.morale -= 0.07 / o.mod.morale; else if (o.side !== u.side && d < 250) o.morale = Math.min(1, o.morale + 0.07);
      if (o.hitOn === u.id) o.spent = false;
    }
  }
  rout(u, dt) {
    if (!u.path || !u.path.length) {
      const ez = u.side === 0 ? this.w.size - 45 : 45, [x, z] = this.w.snap(u.x, ez);
      if (Math.abs(u.z - z) < 40) { u.status = 'gone'; return; }
      u.path = findPath(this.w, u.x, u.z, x, z, u.type).points;
    }
    this.follow(u, dt, u.type === 'inf' ? 1.75 : u.type === 'cav' ? 1.9 : 1.7);
    u.form = 'line'; u.act = 'rout';
    u.safe = u.near && u.nearD < 450 ? 0 : u.safe + dt;
    if (!u.rallied && u.type !== 'art' && u.safe > 75 && u.men > u.men0 * 0.42) {
      u.rallied = true; u.status = 'ok'; u.morale = 0.5; u.path = null; u.act = 'idle'; u.spent = false; u.anchor = null;
      u.home = u.side === 0 ? -Math.PI / 2 : Math.PI / 2;
      this.say(u, `${u.name} samlar sig igen`, 'rally');
    }
  }

  separate(dt) {
    const a = this.units;
    for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) {
      const u = a[i], v = a[j];
      if (u.side !== v.side || u.status !== 'ok' || v.status !== 'ok') continue;
      const dx = v.x - u.x, dz = v.z - u.z, d = Math.hypot(dx, dz);
      if (d > 90 || (u.act === 'march' && u.form === 'column') || (v.act === 'march' && v.form === 'column')) continue;
      const b = Math.atan2(dz, dx + 0.01), want = (this.extent(u, b) + this.extent(v, b)) * 0.75;
      if (d >= want) continue;
      const k = 0.7 * dt, ux = Math.cos(b), uz = Math.sin(b);
      const push = (o, s) => { if (o.dug || o.act === 'melee' || this.w.terrainAt(o.x, o.z) === T.BRIDGE) return; const nx = o.x + ux * s * k, nz = o.z + uz * s * k; if (this.w.passable(nx, nz) && this.w.terrainAt(nx, nz) !== T.BRIDGE) { o.x = nx; o.z = nz; } };
      push(u, -1); push(v, 1);
    }
  }

  // ---------- Avgörande ----------
  holder() {
    const v = this.w.villages[0]; let h = -1;
    for (const u of this.units) if (u.status === 'ok' && Math.hypot(u.x - v.x, u.z - v.z) < v.r + 130) { if (h >= 0 && h !== u.side) return -1; h = u.side; }
    return h;
  }
  judge() {
    const s = [this.strength(0), this.strength(1)], lost = s.map(v => v < 0.3);
    const end = (winner, why) => { this.over = { t: this.t, winner, why, strength: s, holder: this.holder() }; this.say(null, 'Slaget är avgjort', 'info'); };
    if (lost[0] || lost[1]) {
      if (lost[0] && lost[1]) return end(Math.abs(s[0] - s[1]) < 0.05 ? -1 : s[0] > s[1] ? 0 : 1, 'broken');
      return end(lost[0] ? 1 : 0, 'broken');
    }
    const quiet = this.t - this.lastFight > 720 && this.units.every(u => u.status !== 'ok' || (!u.steps.length && !u.triggers.some(g => !g.fired && g.cond.t === 'time' && g.steps.length))) && !this.units.some(u => u.status === 'rout');
    if (this.t < MAX_TIME && !quiet) return;
    const h = this.holder(), score = s[0] - s[1] + (h === 0 ? 0.15 : h === 1 ? -0.15 : 0);
    end(Math.abs(score) < 0.07 ? -1 : score > 0 ? 0 : 1, quiet ? 'quiet' : 'dusk');
  }
}
