// Planeringsfasen: ställ upp förband på kartan och ge dem order.
import { MapView, drawUnit, INK } from './mapview.js';
import { TYPES, STANCES, NATIONS, newUnit, canAfford, spent } from './armies.js';
import { autoDeploy } from './ai.js';
import { findPath, COST } from './path.js';
import { TERRAIN_NAMES } from './world.js';
import { clamp } from './rng.js';

const $ = s => document.querySelector(s);
export const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
export const typeIcon = (type, nation) => {
  const N = NATIONS[nation], inner = type === 'cav' ? `<path d="M1 15 29 1v14z" fill="${N.accent}"/>` : type === 'art' ? [7, 15, 23].map(x => `<circle cx="${x}" cy="8" r="2.4" fill="${N.accent}"/>`).join('') : `<path d="M1 1 29 15M29 1 1 15" stroke="${N.accent}" stroke-width="2"/>`;
  return `<svg class="ti" viewBox="0 0 30 16" aria-hidden="true"><rect x="1" y="1" width="28" height="14" fill="${N.main}"/>${inner}<rect x="1" y="1" width="28" height="14" fill="none" stroke="#101820" stroke-width="1.6"/></svg>`;
};
let gid = 1;

export class Planner {
  constructor(world, army, onDone) {
    this.w = world; this.army = army; this.onDone = onDone; this.sel = new Set(); this.mode = null; this.undoStack = []; this.drag = null; this.ptr = new Map(); this.routes = new Map(); this.hover = null;
    this.view = new MapView($('#map'), world); this.ac = new AbortController();
    const o = { signal: this.ac.signal }, c = $('#map');
    c.addEventListener('pointerdown', e => this.down(e), o); c.addEventListener('pointermove', e => this.move(e), o);
    c.addEventListener('pointerup', e => this.up(e), o); c.addEventListener('pointercancel', e => { this.ptr.delete(e.pointerId); this.drag = null; }, o);
    c.addEventListener('contextmenu', e => e.preventDefault(), o);
    c.addEventListener('wheel', e => { e.preventDefault(); this.view.zoom(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), e.offsetX, e.offsetY); this.draw(); }, { ...o, passive: false });
    addEventListener('resize', () => { this.layout(); this.draw(); }, o);
    addEventListener('keydown', e => this.key(e), o);
    $('#panel').addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b) this.action(b.dataset.a, b.dataset, e); }, o);
    $('#panel').addEventListener('change', e => { if (e.target.dataset.c) this.change(e.target); }, o);
    $('#mode').addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b) this.action(b.dataset.a, b.dataset, e); }, o);
    document.fonts?.ready.then(() => !this.ac.signal.aborted && this.draw());
    this.layout(); this.home(); this.render();
  }
  destroy() { this.ac.abort(); $('#mode').hidden = true; }
  layout() {
    this.view.resize();
    const p = $('#panel').getBoundingClientRect(), side = p.height > innerHeight * 0.8;
    this.view.pad = side ? [14, 14, 14, p.right + 10] : [10, 8, innerHeight - p.top + 6, 8];
    if (this.view.k) this.view.clampView();
  }
  home() { this.view.fit(); }

  // ---------- Hjälpare ----------
  get units() { return this.army.units; }
  chosen() { return this.units.filter(u => this.sel.has(u.id)); }
  save() { this.undoStack.push(JSON.stringify(this.units)); if (this.undoStack.length > 80) this.undoStack.shift(); }
  undo() { const s = this.undoStack.pop(); if (!s) return; this.army.units = JSON.parse(s); this.sel = new Set([...this.sel].filter(i => this.units.some(u => u.id === i))); this.setMode(null); }
  list(u, ref) { return ref === 'main' ? u.steps : u.triggers.find(g => g.gid === ref)?.steps; }
  lastPos(u, ref) { const l = this.list(u, ref) || []; for (let i = l.length - 1; i >= 0; i--) if (l[i].t === 'move') return l[i]; return ref === 'main' ? u : this.lastPos(u, 'main'); }
  setMode(m) {
    // En villkorad order utan åtgärd tas bort om man avbryter
    if (this.mode?.ref && this.mode.ref !== 'main' && m?.ref !== this.mode.ref) for (const u of this.units) u.triggers = u.triggers.filter(g => g.gid !== this.mode.ref || g.steps.length);
    this.mode = m; this.render();
  }
  addStep(ref, make) { this.save(); for (const u of this.chosen()) this.list(u, ref)?.push(make(u)); }
  addMove(x, z, f, ref) {
    const us = this.chosen().filter(u => this.list(u, ref)); if (!us.length) return;
    const ps = us.map(u => this.lastPos(u, ref)), cx = ps.reduce((s, p) => s + p.x, 0) / us.length, cz = ps.reduce((s, p) => s + p.z, 0) / us.length;
    this.save();
    us.forEach((u, i) => { const [a, b] = this.w.snap(x + ps[i].x - cx, z + ps[i].z - cz); const s = { t: 'move', x: a, z: b }; if (f != null) s.f = f; this.list(u, ref).push(s); });
  }
  newTrigger(cond) { this.save(); const id = `g${gid++}`; for (const u of this.chosen()) u.triggers.push({ gid: id, cond: { ...cond }, steps: [] }); return id; }
  route(u, ax, az, bx, bz) {
    const key = [u.type, ax | 0, az | 0, bx | 0, bz | 0].join();
    let r = this.routes.get(key);
    if (!r) {
      const pts = [[ax, az], ...findPath(this.w, ax, az, bx, bz, u.type).points]; let sec = 0;
      for (let i = 1; i < pts.length; i++) { const [p, q] = [pts[i - 1], pts[i]], d = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.ceil(d / 25) || 1; for (let j = 0; j < n; j++) sec += d / n * Math.min(COST[u.type][this.w.terrainAt(p[0] + (q[0] - p[0]) * (j + 0.5) / n, p[1] + (q[1] - p[1]) * (j + 0.5) / n)], 9) / u_speed(u); }
      if (this.routes.size > 600) this.routes.clear();
      this.routes.set(key, r = { pts, min: sec / 60 * (this.w.season === 'vinter' ? 1.14 : 1) });
    }
    return r;
  }
  hit(px, py) {
    let best = null, bd = 24;
    for (const u of this.units) { const [x, y] = this.view.toScreen(u.x, u.z), d = Math.hypot(px - x, py - y); if (d < bd) { bd = d; best = { k: 'unit', u }; } }
    if (best) return best;
    for (const u of this.chosen()) {
      const all = [['main', u.steps], ...u.triggers.map(g => [g.gid, g.steps])];
      for (const [ref, l] of all) for (const s of l) if (s.t === 'move') { const [x, y] = this.view.toScreen(s.x, s.z); if (Math.hypot(px - x, py - y) < 16) return { k: 'way', s, u }; }
      for (const g of u.triggers) if (g.cond.t === 'zone') {
        const [x, y] = this.view.toScreen(g.cond.x, g.cond.z), d = Math.hypot(px - x, py - y), R = g.cond.r * this.view.k;
        if (Math.abs(d - R) < 9) return { k: 'zoneR', c: g.cond, gid: g.gid }; if (d < Math.min(18, R)) return { k: 'zone', c: g.cond, gid: g.gid };
      }
    }
    return null;
  }

  // ---------- Pekare ----------
  down(e) {
    const c = $('#map'); c.setPointerCapture(e.pointerId); const p = [e.offsetX, e.offsetY]; this.ptr.set(e.pointerId, p);
    if (this.ptr.size === 2) { this.drag = { k: 'pinch' }; return; }
    const [x, z] = this.view.toWorld(...p), m = this.mode, d = this.drag = { k: 'pan', p0: p, x, z, ox: this.view.ox, oy: this.view.oy, moved: false };
    if (e.button === 2) { if (this.sel.size) { d.k = 'face'; d.ref = m?.ref || 'main'; } return; }
    if (e.button === 1) return;
    if (m?.k === 'move') { d.k = 'face'; d.ref = m.ref; return; }
    if (m?.k === 'zone') { d.k = 'newzone'; d.r = 250; return; }
    if (m?.k === 'place') { d.k = 'place'; return; }
    const h = this.hit(...p); d.hit = h;
    if (h?.k === 'unit') {
      if (e.shiftKey) { this.sel.has(h.u.id) ? this.sel.delete(h.u.id) : this.sel.add(h.u.id); this.drag = null; this.render(); return; }
      if (!this.sel.has(h.u.id)) { this.sel = new Set([h.u.id]); this.render(); }
      d.k = 'unit'; d.from = this.chosen().map(u => [u, u.x, u.z]);
    } else if (h) { d.k = h.k; } else if (e.shiftKey) d.k = 'box';
  }
  move(e) {
    const p = [e.offsetX, e.offsetY]; this.hover = this.view.toWorld(...p);
    if (this.ptr.has(e.pointerId)) {
      const old = this.ptr.get(e.pointerId);
      if (this.drag?.k === 'pinch' && this.ptr.size === 2) {
        const o = [...this.ptr].find(([i]) => i !== e.pointerId)[1], a = Math.hypot(old[0] - o[0], old[1] - o[1]), b = Math.hypot(p[0] - o[0], p[1] - o[1]);
        this.view.ox += (p[0] - old[0]) / 2; this.view.oy += (p[1] - old[1]) / 2; this.view.zoom(b / (a || 1), (p[0] + o[0]) / 2, (p[1] + o[1]) / 2);
      }
      this.ptr.set(e.pointerId, p);
    }
    const d = this.drag;
    if (!d) { if (e.pointerType === 'mouse') { this.info(); if (this.mode) this.draw(); } return; }
    if (d.k === 'pinch') { this.draw(); return; }
    const [x, z] = this.hover, dx = p[0] - d.p0[0], dy = p[1] - d.p0[1];
    if (!d.moved && Math.hypot(dx, dy) < 5) return;
    if (!d.moved && ['unit', 'way', 'zone', 'zoneR'].includes(d.k)) this.save();
    d.moved = true; d.now = [x, z];
    if (d.k === 'pan') { this.view.ox = d.ox + dx; this.view.oy = d.oy + dy; this.view.clampView(); }
    else if (d.k === 'unit') for (const [u, ux, uz] of d.from) { const nx = ux + x - d.x, nz = uz + z - d.z; if (this.w.inZone(this.army.side, nx, nz) && this.w.passable(nx, nz)) { u.x = nx; u.z = nz; } }
    else if (d.k === 'way') { if (this.w.passable(x, z)) { d.hit.s.x = x; d.hit.s.z = z; } }
    else if (d.k === 'zone' || d.k === 'zoneR') for (const u of this.chosen()) for (const g of u.triggers) if (g.gid === d.hit.gid) { if (d.k === 'zone') { g.cond.x = x; g.cond.z = z; } else g.cond.r = clamp(Math.hypot(x - g.cond.x, z - g.cond.z), 60, 1500); }
    if (d.k === 'newzone') d.r = clamp(Math.hypot(x - d.x, z - d.z), 60, 1500);
    this.draw();
  }
  up(e) {
    this.ptr.delete(e.pointerId); const d = this.drag; this.drag = null; if (!d || d.k === 'pinch') { this.drag = this.ptr.size ? { k: 'dead' } : null; return; }
    const { x, z } = d;
    if (d.k === 'pan' && !d.moved) { if (this.sel.size) { this.sel.clear(); this.render(); } return; }
    if (d.k === 'face') { this.addMove(x, z, d.moved && Math.hypot(d.now[0] - x, d.now[1] - z) * this.view.k > 14 ? Math.atan2(d.now[1] - z, d.now[0] - x) : null, d.ref); if (!e.shiftKey) this.setMode(null); else this.render(); return; }
    if (d.k === 'newzone') { const id = this.newTrigger({ t: 'zone', x, z, r: Math.round(d.r / 10) * 10 }); this.mode = null; this.setMode({ k: 'move', ref: id }); return; }
    if (d.k === 'box' && d.moved) { const [a, b] = d.now; for (const u of this.units) if (u.x > Math.min(a, x) && u.x < Math.max(a, x) && u.z > Math.min(b, z) && u.z < Math.max(b, z)) this.sel.add(u.id); }
    if (d.k === 'place' && !d.moved) this.place(x, z);
    this.render();
  }
  place(x, z) {
    const type = this.mode.type, tag = this.w.inZone(this.army.side, x, z) && this.w.passable(x, z);
    if (!tag) return this.flash('Ställ upp inom den gula zonen, på framkomlig mark.');
    if (!canAfford(this.army, type)) return this.flash('Soldkassan räcker inte.');
    this.save(); const u = newUnit(this.army, type, x, z); this.units.push(u); this.sel = new Set([u.id]);
    if (!canAfford(this.army, type)) this.mode = null;
  }
  flash(t) { const m = $('#toast'); m.textContent = t; m.hidden = false; clearTimeout(this.ft); this.ft = setTimeout(() => m.hidden = true, 2600); }
  key(e) {
    if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
    if (e.key === 'Escape') { if (this.mode) this.setMode(null); else { this.sel.clear(); this.render(); } }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && this.sel.size) this.action('del', {});
    else if (e.key.toLowerCase() === 'z' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); this.undo(); }
    else if (e.key.toLowerCase() === 'a' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); this.sel = new Set(this.units.map(u => u.id)); this.render(); }
    else if (e.key.toLowerCase() === 'g' && this.sel.size) this.setMode({ k: 'move', ref: 'main' });
  }

  // ---------- Panelen ----------
  action(a, d) {
    const ref = d.ref || this.mode?.ref || 'main', us = this.chosen();
    if (a === 'place') return this.setMode(this.mode?.type === d.type ? null : { k: 'place', type: d.type });
    if (a === 'auto') { this.save(); autoDeploy(this.w, this.army); this.sel.clear(); return this.setMode(null); }
    if (a === 'undo') return this.undo();
    if (a === 'cancel') return this.setMode(null);
    if (a === 'go') { if (!this.units.length) return this.flash('Ställ upp minst ett förband först.'); this.setMode(null); return this.onDone(); }
    if (a === 'pick') { const id = +d.id; this.sel = new Set([id]); return this.setMode(null); }
    if (a === 'group') { this.sel = new Set(this.units.filter(u => u.type === d.type).map(u => u.id)); return this.setMode(null); }
    if (a === 'back') { this.sel.clear(); return this.setMode(null); }
    if (a === 'del') { this.save(); this.army.units = this.units.filter(u => !this.sel.has(u.id)); this.sel.clear(); return this.setMode(null); }
    if (a === 'clear') { this.save(); for (const u of us) { u.steps = []; u.triggers = []; } return this.setMode(null); }
    if (a === 'stance') { this.save(); for (const u of us) u.stance = d.v; return this.render(); }
    if (a === 'move') return this.setMode({ k: 'move', ref });
    if (a === 'dig' || a === 'attack' || a === 'wait') { this.addStep(ref, () => a === 'wait' ? { t: 'wait', min: 5 } : { t: a }); return this.setMode(null); }
    if (a === 'zone') return this.setMode({ k: 'zone' });
    if (a === 'cond') { const id = this.newTrigger({ near: { t: 'near', r: 300 }, loss: { t: 'loss', p: 30 }, time: { t: 'time', min: 30 } }[d.v]); this.mode = null; return this.setMode({ k: 'move', ref: id }); }
    if (a === 'rmstep') { this.save(); this.list(us[0], ref).splice(+d.i, 1); return this.render(); }
    if (a === 'rmtrig') { this.save(); us[0].triggers = us[0].triggers.filter(g => g.gid !== ref); return this.render(); }
  }
  change(el) {
    const u = this.chosen()[0], v = +el.value; if (!u || !Number.isFinite(v)) return this.render();
    this.save();
    if (el.dataset.c === 'wait') this.list(u, el.dataset.ref)[+el.dataset.i].min = clamp(v, 0, 140);
    else { const c = u.triggers.find(g => g.gid === el.dataset.ref).cond; if (c.t === 'near') c.r = clamp(v, 50, 1500); if (c.t === 'loss') c.p = clamp(v, 5, 90); if (c.t === 'time') c.min = clamp(v, 1, 140); }
    this.render();
  }
  stepsHtml(u, ref) {
    let from = ref === 'main' ? u : null, total = 0;
    const l = this.list(u, ref).map((s, i) => {
      let t = '';
      if (s.t === 'move') { let m = ''; if (from) { const r = this.route(u, from.x, from.z, s.x, s.z); total += r.min; m = ` <small>framme efter ca ${Math.max(1, Math.round(total))} min</small>`; } t = `Gå hit${m}`; if (from) from = s; }
      else if (s.t === 'dig') { t = 'Gräv ner er här <small>ca 5–8 min</small>'; total += u.type === 'inf' ? 5 : 8; }
      else if (s.t === 'attack') t = 'Anfall närmaste fiende';
      else { t = `Vänta <input type="number" aria-label="Minuter att vänta" data-c="wait" data-ref="${ref}" data-i="${i}" value="${s.min}" min="0" max="140"> min`; total += s.min; }
      return `<li><span>${t}</span><button class="x" data-a="rmstep" data-ref="${ref}" data-i="${i}" aria-label="Ta bort order">×</button></li>`;
    }).join('');
    return l ? `<ol class="steps">${l}</ol>` : '';
  }
  addHtml(ref) { return `<div class="adds"><button data-a="move" data-ref="${ref}" class="${this.mode?.k === 'move' && this.mode.ref === ref ? 'on' : ''}">Gå hit</button><button data-a="dig" data-ref="${ref}">Gräv ner er</button><button data-a="attack" data-ref="${ref}">Anfall</button><button data-a="wait" data-ref="${ref}">Vänta</button></div>`; }
  condHtml(g) {
    const c = g.cond, n = (v, u, l) => `<input type="number" aria-label="${l}" data-c="cond" data-ref="${g.gid}" value="${v}"> ${u}`;
    return c.t === 'zone' ? `Om fienden kommer in i zonen <small>${Math.round(c.r)} m radie</small>` : c.t === 'near' ? `Om fienden syns inom ${n(c.r, 'm', 'Avstånd i meter')}` : c.t === 'loss' ? `Om förlusterna når ${n(c.p, '%', 'Förluster i procent')}` : `När det gått ${n(c.min, 'min', 'Minuter')}`;
  }
  render() {
    const A = this.army, N = NATIONS[A.nation], us = this.chosen(), left = A.budget - spent(A), u = us[0]; let h = '';
    if (!us.length) {
      h = `<header><h2>Ställ upp din armé</h2><p>${esc(N.traits)}. Välj ett truppslag och klicka i den gula zonen på kartan.</p></header>
      <div class="kassa"><b>${left}</b> kvar av ${A.budget} i soldkassan</div>
      <div class="types">${Object.entries(TYPES).map(([k, t]) => `<button data-a="place" data-type="${k}" class="${this.mode?.type === k ? 'on' : ''}" ${canAfford(A, k) ? '' : 'disabled'}>${typeIcon(k, A.nation)}<b>${t.label}</b><i>${t.cost}</i><small>${t.info}</small></button>`).join('')}</div>
      <button class="wide" data-a="auto">${this.units.length ? 'Ställ upp på nytt åt mig' : 'Ställ upp en armé åt mig'}</button>
      ${this.units.length ? Object.entries(TYPES).map(([k, t]) => { const l = this.units.filter(x => x.type === k); return l.length ? `<section class="roster"><button class="gh" data-a="group" data-type="${k}">${t.label} <small>markera alla ${l.length}</small></button>${l.map(x => `<button data-a="pick" data-id="${x.id}">${typeIcon(k, A.nation)}<span>${esc(x.name)}</span><small>${x.steps.length + x.triggers.length ? `${x.steps.length + x.triggers.length} order` : 'inga order'}</small></button>`).join('')}</section>` : ''; }).join('') : ''}`;
    } else {
      const one = us.length === 1, mixed = new Set(us.map(x => x.stance)).size > 1;
      h = `<header class="sel"><button class="bk" data-a="back" aria-label="Tillbaka till armén">‹</button><div><h2>${one ? esc(u.name) : `${us.length} förband`}</h2><p>${one ? `${TYPES[u.type].label}, ${u.type === 'art' ? TYPES[u.type].men : Math.round(TYPES[u.type].men * N.mod.men)} man` : 'Ordern gäller alla markerade. De behåller sin inbördes plats.'}</p></div></header>
      <h3>Order i tur och ordning</h3>${one ? this.stepsHtml(u, 'main') || '<p class="none">Inga order: förbandet står kvar och försvarar sig.</p>' : ''}${this.addHtml('main')}
      <h3>Om något händer</h3>${one ? u.triggers.map(g => `<div class="trig"><div class="cond"><span>${this.condHtml(g)}</span><button class="x" data-a="rmtrig" data-ref="${g.gid}" aria-label="Ta bort villkor">×</button></div>${this.stepsHtml(u, g.gid)}${this.addHtml(g.gid)}</div>`).join('') : ''}
      <button class="wide zone ${this.mode?.k === 'zone' ? 'on' : ''}" data-a="zone">Om fienden kommer hit, gå dit</button>
      <div class="adds three"><button data-a="cond" data-v="near">Fienden nära</button><button data-a="cond" data-v="loss">Stora förluster</button><button data-a="cond" data-v="time">Efter en tid</button></div>
      <h3>När fienden är nära</h3><div class="stance">${Object.entries(STANCES).map(([k, s]) => `<button data-a="stance" data-v="${k}" class="${!mixed && u.stance === k ? 'on' : ''}"><b>${s.label}</b><small>${s.info}</small></button>`).join('')}</div>
      <div class="adds two"><button data-a="clear">Rensa order</button><button data-a="del">Ta bort ${one ? 'förbandet' : 'förbanden'}</button></div>`;
    }
    const p = $('#pbody'), st = p.scrollTop, key = us.map(x => x.id).join() || 'army'; p.innerHTML = h; p.scrollTop = key === this.pkey ? st : 0; this.pkey = key;
    $('#undo').disabled = !this.undoStack.length;
    const m = this.mode, mb = $('#mode'); mb.hidden = !m;
    if (m) {
      const trig = m.ref && m.ref !== 'main', alt = trig ? `<span>eller</span><button data-a="dig">Gräv ner er</button><button data-a="attack">Anfall</button>` : '';
      mb.innerHTML = `<p>${m.k === 'place' ? `Klicka i den gula zonen för att ställa upp ${TYPES[m.type].label.toLowerCase()}` : m.k === 'zone' ? 'Klicka där fienden kan komma. Dra för att ändra zonens storlek' : trig ? 'Klicka dit förbandet ska gå då' : 'Klicka på målet. Dra för att välja vart fronten ska peka'}</p>${alt}<button data-a="cancel">Avbryt</button>`;
    }
    $('#map').style.cursor = m ? 'crosshair' : 'grab';
    this.draw();
  }
  info() {
    const [x, z] = this.hover, el = $('#terrain'); if (x < 0 || z < 0 || x > this.w.size || z > this.w.size) { el.textContent = ''; return; }
    el.textContent = `${TERRAIN_NAMES[this.w.terrainAt(x, z)]}, ${Math.max(0, Math.round(this.w.height(x, z)))} m ö.h.`;
  }

  // ---------- Kartan ----------
  draw() {
    if (this.raf) return; this.raf = requestAnimationFrame(() => { this.raf = 0; if (!this.ac.signal.aborted) this.paint(); });
  }
  paint() {
    const v = this.view, g = v.begin(), S = this.w.size, me = this.army.side, q = this.w.zone(me), f = this.w.zone(1 - me);
    const band = (z, col, line) => { const [x0, y0] = v.toScreen(45, z.z0), [x1, y1] = v.toScreen(S - 45, z.z1); g.fillStyle = col; g.fillRect(x0, y0, x1 - x0, y1 - y0); g.setLineDash([10, 7]); g.strokeStyle = line; g.lineWidth = 2.5; g.strokeRect(x0, y0, x1 - x0, y1 - y0); g.setLineDash([]); };
    band(q, 'rgba(255,205,40,.2)', '#c08a00'); band(f, 'rgba(160,40,40,.09)', 'rgba(150,40,40,.55)');
    v.names();
    const [ex, ey] = v.toScreen(S / 2, (f.z0 + f.z1) / 2); v.text('Här ställer fienden upp', ex, ey, clamp(S * v.k * 0.04, 15, 32), { col: 'rgba(140,36,32,.85)', style: 'italic' });
    if (!this.units.length) { const [a, b] = v.toScreen(S / 2, (q.z0 + q.z1) / 2); v.text('Din uppställning', a, b, clamp(S * v.k * 0.04, 15, 32), { col: '#7a5600', style: 'italic' }); }
    const us = this.units, any = this.sel.size;
    for (const u of us) if (!this.sel.has(u.id)) this.paintOrders(g, u, any ? 0.25 : 0.6);
    for (const u of us) if (this.sel.has(u.id)) this.paintOrders(g, u, 1);
    const size = clamp(v.k * 2.7, 0.62, 1.5);
    for (const u of us) { const [x, y] = v.toScreen(u.x, u.z); drawUnit(g, x, y, u.facing, u.type, this.army.nation, { size, sel: this.sel.has(u.id) }); if (this.sel.has(u.id) && this.sel.size < 4 || v.k > 0.42) v.text(u.name, x, y + 24 * size + 4, 14); }
    const d = this.drag;
    if (d?.k === 'newzone') this.zone(g, d.x, d.z, d.r, 1);
    if (d?.k === 'box' && d.moved) { const [a, b] = v.toScreen(d.x, d.z), [c, e] = v.toScreen(...d.now); g.fillStyle = 'rgba(255,214,64,.25)'; g.strokeStyle = INK; g.lineWidth = 1.5; g.fillRect(a, b, c - a, e - b); g.strokeRect(a, b, c - a, e - b); }
    if (d?.k === 'face') { const [a, b] = v.toScreen(d.x, d.z); this.dot(g, a, b, '#ffd640'); if (d.moved) { const [c, e] = v.toScreen(...d.now); this.arrow(g, a, b, c, e, INK, 3); } }
    if (!d && this.mode?.k === 'zone' && this.hover) this.zone(g, ...this.hover, 250, 0.6);
    // Skalstock och norrpil
    const km = 1000 * v.k, [, r, b] = v.pad, x = v.W - r - 24 - km, y = v.Hh - b - 22;
    if (km < v.W * 0.6) { g.fillStyle = 'rgba(233,232,210,.9)'; g.fillRect(x - 12, y - 24, km + 24, 36); g.fillStyle = INK; g.fillRect(x, y, km / 2, 5); g.strokeStyle = INK; g.lineWidth = 1.2; g.strokeRect(x, y, km, 5); v.text('1 km', x + km / 2, y - 11, 14); }
  }
  dot(g, x, y, col) { g.beginPath(); g.arc(x, y, 6.5, 0, 7); g.fillStyle = col; g.fill(); g.strokeStyle = INK; g.lineWidth = 2; g.stroke(); }
  arrow(g, a, b, c, d, col, w) { const t = Math.atan2(d - b, c - a); g.strokeStyle = g.fillStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke(); g.beginPath(); g.moveTo(c + Math.cos(t) * 9, d + Math.sin(t) * 9); g.lineTo(c + Math.cos(t + 2.4) * 9, d + Math.sin(t + 2.4) * 9); g.lineTo(c + Math.cos(t - 2.4) * 9, d + Math.sin(t - 2.4) * 9); g.fill(); }
  zone(g, x, z, r, al) { const [a, b] = this.view.toScreen(x, z), R = r * this.view.k; g.save(); g.globalAlpha = al; g.beginPath(); g.arc(a, b, R, 0, 7); g.fillStyle = 'rgba(178,34,40,.16)'; g.fill(); g.setLineDash([8, 6]); g.strokeStyle = '#a4222a'; g.lineWidth = 2.5; g.stroke(); g.setLineDash([]); g.beginPath(); g.moveTo(a - 6, b - 6); g.lineTo(a + 6, b + 6); g.moveTo(a + 6, b - 6); g.lineTo(a - 6, b + 6); g.stroke(); g.restore(); }
  paintSteps(g, u, from, steps, col, dash) {
    const v = this.view; let p = from, n = 0;
    for (const s of steps) {
      const [px, py] = v.toScreen(p.x, p.z);
      if (s.t === 'move') {
        const r = this.route(u, p.x, p.z, s.x, s.z).pts;
        for (const [c, w] of [['rgba(240,238,216,.85)', 6], [col, 3]]) { g.setLineDash(dash && w === 3 ? [9, 7] : []); g.strokeStyle = c; g.lineWidth = w; g.beginPath(); r.forEach((q, i) => { const a = v.toScreen(...q); i ? g.lineTo(...a) : g.moveTo(...a); }); g.stroke(); }
        g.setLineDash([]); const [x, y] = v.toScreen(s.x, s.z); if (s.f != null) this.arrow(g, x, y, x + Math.cos(s.f) * 24, y + Math.sin(s.f) * 24, INK, 2.5); this.dot(g, x, y, dash ? '#e8a09a' : '#ffd640'); p = s; n = 0;
      } else {
        const x = px + 17 + n++ * 22, y = py - 17; g.fillStyle = '#f1efd9'; g.strokeStyle = INK; g.lineWidth = 1.6; g.beginPath(); g.arc(x, y, 10, 0, 7); g.fill(); g.stroke(); g.beginPath(); g.lineWidth = 2;
        if (s.t === 'dig') { g.moveTo(x - 6, y + 4); g.lineTo(x - 3, y - 3); g.lineTo(x + 3, y - 3); g.lineTo(x + 6, y + 4); g.stroke(); }
        else if (s.t === 'attack') { g.strokeStyle = '#a4222a'; g.moveTo(x - 5, y + 5); g.lineTo(x + 5, y - 5); g.moveTo(x + 5, y + 5); g.lineTo(x - 5, y - 5); g.stroke(); }
        else { g.moveTo(x, y - 6); g.lineTo(x, y); g.lineTo(x + 4, y + 2); g.stroke(); }
      }
    }
  }
  paintOrders(g, u, al) {
    g.save(); g.globalAlpha = al; this.paintSteps(g, u, u, u.steps, NATIONS[this.army.nation].main, false);
    for (const t of u.triggers) {
      if (al < 0.5) continue;
      if (t.cond.t === 'zone') this.zone(g, t.cond.x, t.cond.z, t.cond.r, al);
      this.paintSteps(g, u, this.lastPos(u, 'main'), t.steps, '#a4222a', true);
    }
    g.restore();
  }
}
const u_speed = u => TYPES[u.type].speed * 1.08;
