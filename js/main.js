// Spelets flöde: titel, planering, strid, resultat.
import { generateWorld } from './world.js';
import { newArmy, newUnit, NATIONS, TYPES } from './armies.js';
import { aiPlan } from './ai.js';
import { Battle, DT } from './sim.js';
import { Planner, typeIcon, esc } from './planner.js';
import { mapImage, drawUnit } from './mapview.js';
import { Battle3D } from './battle3d.js';
import { initSound, soundOn, drums } from './sound.js';
import { clamp } from './rng.js';

const $ = s => document.querySelector(s), later = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 30)));
const G = { phase: 'title', world: null, view: null, armies: [], battle: null, planner: null, speed: 'auto', director: true, follow: null, cfg: null };
window.__game = G;
const phase = p => { G.phase = document.body.dataset.phase = p; };
const loading = async (t, fn) => { $('#load p').textContent = t; $('#load').hidden = false; await later(); try { return await fn(); } finally { $('#load').hidden = true; } };
const dialog = (html, solid) => { const d = $('#dialog'); d.hidden = !html; d.classList.toggle('solid', !!solid); if (html) { $('#dbox').innerHTML = html; $('#dbox').focus(); } };
const ask = (html, solid) => new Promise(r => { dialog(html, solid); $('#dbox').onclick = e => { const b = e.target.closest('[data-r]'); if (b) { $('#dbox').onclick = null; dialog(''); r(b.dataset.r); } }; });

// ---------- Titel ----------
function show3D(world) { G.view?.dispose(); return G.view = new Battle3D($('#gl'), world); }
function titleScene() {
  const w = generateWorld({ seed: 21, size: 4000, theme: 'slatt', season: 'sommar' }), a = newArmy(0, 'sverige', 500);
  const [x, z] = w.snap(w.size * 0.5, w.size * 0.8, (p, q) => { for (let i = -3; i < 4; i++) for (let j = -2; j < 3; j++) if (w.coverAt(p + i * 45, q + j * 45) === 1 || w.height(p + i * 45, q + j * 45) < 2 || w.terrainAt(p + i * 45, q + j * 45) === 6) return false; return true; });
  [['inf', -60, 0], ['inf', 60, 0], ['inf', -60, 45], ['inf', 60, 45], ['cav', 178, 12], ['art', -170, 5]].forEach(([t, dx, dz]) => { const u = newUnit(a, t, x + dx, z + dz); u.facing = Math.PI / 2; a.units.push(u); });
  const b = new Battle(w, [a, newArmy(1, 'ryssland', 0)], 1); b.judge = () => {}; b.events.length = 0;
  const v = show3D(w); v.setBattle(b); Object.assign(v.goal, { x: x - 74, z: z + 22, d: 92, yaw: 0.5, pitch: 0.15 }); Object.assign(v.v, v.goal); G.tb = b;
}

$('#setup').addEventListener('submit', async e => {
  e.preventDefault(); initSound(); const f = new FormData(e.target), n = parseInt($('#seed').value, 10);
  G.cfg = { mode: f.get('mode'), enemy: f.get('enemy'), size: +f.get('size'), budget: +f.get('budget'), theme: $('#theme').value, season: $('#season').value, seed: Number.isFinite(n) ? n : Math.floor(Math.random() * 1e6) };
  await newBattle();
});

async function newBattle() {
  const c = G.cfg;
  await loading('Lantmätarna ritar kartan', async () => { G.world = generateWorld(c); await document.fonts?.load('20px "IM Fell English"').catch(() => {}); mapImage(G.world); });
  G.view3dReady = false; G.armies = [newArmy(0, 'sverige', c.budget), newArmy(1, c.enemy, c.budget)];
  if (c.mode === 'ai') aiPlan(G.world, G.armies[1], c.seed);
  plan(0);
}

// ---------- Planering ----------
async function plan(side) {
  const two = G.cfg.mode === 'two', N = NATIONS[G.armies[side].nation];
  if (two) { G.planner?.destroy(); G.planner = null; phase('wait'); await ask(`<h2>${side ? 'Spelare 2' : 'Spelare 1'}: ${N.label}</h2><p>Du för den ${N.adj} armén. ${side ? 'Be spelare 1 att titta bort.' : 'Be spelare 2 att titta bort.'} Ingen ska se den andres order före slaget.</p><div class="btns"><button class="go" data-r="ok">Jag är redo</button></div>`, true); }
  phase('plan'); $('#ptitle').textContent = `${N.label}, vid ${G.world.name}`; $('#go').textContent = two && side === 0 ? 'Klar, lämna över' : 'Kör!';
  G.planner?.destroy();
  G.planner = new Planner(G.world, G.armies[side], () => { if (two && side === 0) plan(1); else fight(); });
}

// ---------- Strid ----------
async function fight() {
  initSound(); G.planner?.destroy(); G.planner = null; phase('wait');
  await loading('Arméerna ställer upp', async () => {
    if (!G.view3dReady) { G.tb = null; show3D(G.world); G.view3dReady = true; }
    G.battle = new Battle(G.world, G.armies, G.cfg.seed); G.view.setBattle(G.battle); G.view.heat.clear(); G.view.fx.p.forEach(p => p.life = 0);
  });
  const u = G.battle.units.find(x => x.side === 0) || G.battle.units[0]; Object.assign(G.view.goal, { x: u.x, z: u.z - 60, d: 420, yaw: 0.2, pitch: 0.42 }); Object.assign(G.view.v, G.view.goal); G.view.focus = null; G.view.gy = null;
  G.acc = 0; G.rate = 20; G.done = false; G.follow = null; G.logs = []; $('#log').innerHTML = ''; $('#card').hidden = true; setSpeed('auto'); setDir(true); labels(); phase('battle'); drums();
  const [a, b] = G.battle.armies.map(x => NATIONS[x.nation]); $('#score .a b').textContent = a.label; $('#score .b b').textContent = b.label; $('#score .a s').style.background = '#5b9be0'; $('#score .b s').style.background = b.main === '#2e6b3a' ? '#5aa96a' : '#d6574a';
}
const SPEEDS = [['0', 'Paus'], ['auto', 'Auto'], ['1', '1×'], ['5', '5×'], ['15', '15×'], ['40', '40×']];
$('.speeds').innerHTML = SPEEDS.map(([v, l]) => `<button data-s="${v}">${l}</button>`).join('');
$('.speeds').addEventListener('click', e => e.target.dataset.s && setSpeed(e.target.dataset.s));
function setSpeed(s) { G.speed = s; for (const b of $('.speeds').children) { b.classList.toggle('on', b.dataset.s === s); b.setAttribute('aria-pressed', b.dataset.s === s); } }
function setDir(v) { G.director = v; $('#dir').classList.toggle('on', v); $('#dir').setAttribute('aria-pressed', v); if (v) { G.follow = null; $('#card').hidden = true; if (G.view) G.view.hold = 0; } }
$('#dir').onclick = () => setDir(!G.director);
const snd = () => { $('#snd').classList.toggle('on', soundOn()); $('#snd').setAttribute('aria-pressed', soundOn()); }; $('#snd').onclick = () => { soundOn(!soundOn()); initSound(); snd(); }; snd();
$('#skip').onclick = () => { const b = G.battle; let n = 0; while (!b.over && n++ < 20000) { b.step(); if (b.events.length > 400) b.events = b.events.filter(e => e.kind === 'log'); } b.events = b.events.filter(e => e.kind === 'log'); G.view.setBattle(b); labels(); finish(); };

function autoRate(b) {
  if (!b.contact) return b.units.some(u => u.nearD < 700 && u.status === 'ok') ? 14 : 45;
  let r = 45; for (const u of b.units) { if (u.status !== 'ok') continue; if (u.act === 'melee' || u.act === 'charge') return 4; if (u.act === 'fire') r = Math.min(r, u.type === 'art' ? 13 : 7); } return r;
}

function labels() {
  const L = $('#labels'); L.innerHTML = '';
  G.lbs = G.battle.units.map(u => { const d = document.createElement('div'); d.className = 'lb'; d.innerHTML = `<button aria-label="${esc(u.name)}">${typeIcon(u.type, u.nation)}<div class="hp"><s></s></div></button><span>${esc(u.name)}</span>`; d.firstChild.onclick = () => pick(u); L.append(d); return { u, d, s: d.querySelector('s') }; });
}
function pick(u) { setDir(false); G.follow = u; G.view.goal.d = Math.min(G.view.goal.d, 260); card(); }
const ACT = { idle: 'Håller ställningen', march: 'Marscherar', fire: 'Skjuter', charge: 'Går till anfall', melee: 'I närstrid', dig: 'Gräver skansar', dug: 'Nedgrävda', rout: 'Flyr' };
const morale = u => u.status === 'rout' ? 'bruten' : u.morale > 0.8 ? 'god' : u.morale > 0.55 ? 'vacklande' : 'nära att brista';
function card() {
  const u = G.follow, c = $('#card'); c.hidden = !u; if (!u) return;
  c.innerHTML = `<button class="x" aria-label="Stäng">×</button><h2>${esc(u.name)}</h2><p>${u.status === 'dead' ? 'Förintat' : u.status === 'gone' ? 'Har lämnat fältet' : ACT[u.act]}</p><p><b>${Math.round(u.men)}</b> av ${u.men0} man. Moralen är ${morale(u)}.</p><p>Har fällt ${Math.round(u.kills)} fiender.</p>`; c.firstChild.onclick = () => { G.follow = null; card(); };
}
function pushLog(e) {
  const col = e.side < 0 ? '#f5c52f' : e.side === 0 ? '#5b9be0' : G.battle.armies[1].nation === 'ryssland' ? '#5aa96a' : '#d6574a', li = document.createElement('li'); li.style.setProperty('--c', col); li.textContent = e.text; const L = $('#log'); L.append(li); while (L.children.length > 5) L.firstChild.remove(); setTimeout(() => li.remove(), 14000);
}
function hud() {
  const b = G.battle; [0, 1].forEach(s => $(`#score .${'ab'[s]} s`).style.width = `${clamp(b.strength(s), 0, 1) * 100}%`); const m = Math.floor(b.t / 60); $('#clock').textContent = m < 60 ? `${m} min` : `${Math.floor(m / 60)} tim ${m % 60} min`; if (G.follow) card();
  const c = $('#mini'), dpr = Math.min(devicePixelRatio || 1, 2), W = c.clientWidth; if (c.width !== W * dpr) c.width = c.height = W * dpr; const g = c.getContext('2d'), k = W / G.world.size; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.drawImage(G.world.miniCanvas, 0, 0, W, W);
  for (const u of b.units) if (u.status === 'ok' || u.status === 'rout') drawUnit(g, u.x * k, u.z * k, u.facing, u.type, u.nation, { size: 0.36, rout: u.status === 'rout' });
  const v = G.view.v; g.save(); g.translate(v.x * k, v.z * k); g.rotate(-v.yaw); g.strokeStyle = '#111'; g.lineWidth = 3; const q = clamp(v.d * k * 0.8, 9, 60); for (const [col, lw] of [['#111', 3.4], ['#ffd640', 1.8]]) { g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); g.moveTo(-q * 0.75, -q * 0.6); g.lineTo(-q * 0.3, q * 0.6); g.lineTo(q * 0.3, q * 0.6); g.lineTo(q * 0.75, -q * 0.6); g.closePath(); g.stroke(); } g.restore();
}
const mini = e => { const r = $('#mini').getBoundingClientRect(); setDir(false); G.follow = null; card(); G.view.goal.x = (e.clientX - r.left) / r.width * G.world.size; G.view.goal.z = (e.clientY - r.top) / r.height * G.world.size; };
$('#mini').addEventListener('pointerdown', e => { $('#mini').setPointerCapture(e.pointerId); mini(e); }); $('#mini').addEventListener('pointermove', e => e.buttons && mini(e));

function finish() {
  if (G.done) return; G.done = true; const b = G.battle, o = b.over, two = G.cfg.mode === 'two', N = b.armies.map(a => NATIONS[a.nation]), w = o.winner;
  const head = w < 0 ? 'Oavgjort' : two ? `${N[w].plural} vinner` : w === 0 ? 'Seger!' : 'Nederlag';
  const why = o.why === 'broken' ? (w < 0 ? 'Båda arméerna bröt samman samtidigt.' : `Den ${N[1 - w].adj} armén bröt samman och lämnade fältet.`) : `${o.why === 'dusk' ? 'Mörkret föll' : 'Striden ebbade ut'} innan någon armé brutit samman. ${o.holder < 0 ? `Ingen höll ${esc(G.world.name)}.` : `${N[o.holder].plural} höll ${esc(G.world.name)}.`}`;
  const st = { ok: 'Kvar på fältet', rout: 'På flykt', gone: 'Flydde fältet', dead: 'Förintat' };
  const col = s => { const us = b.units.filter(u => u.side === s), men = us.reduce((a, u) => a + u.men0, 0), left = us.reduce((a, u) => a + u.men, 0); return `<div><h3><span>${N[s].label}</span><span>${Math.round(men - left).toLocaleString('sv')} förluster</span></h3><div class="bar"><s style="width:${clamp(b.strength(s), 0, 1) * 100}%;background:${N[s].main}"></s></div><ul>${us.sort((x, y) => y.kills - x.kills).map(u => `<li><b>${esc(u.name)}</b><span>${Math.round(u.men)} av ${u.men0}</span><small>${st[u.status]}, fällde ${Math.round(u.kills)}</small></li>`).join('')}</ul></div>`; };
  ask(`<h2>${head}</h2><p>Slaget vid ${esc(G.world.name)} varade i ${Math.round(o.t / 60)} minuter. ${why}</p><div class="cmp">${col(0)}${col(1)}</div><div class="btns"><button class="go" data-r="edit">Ändra ordrarna och försök igen</button><button data-r="again">Se slaget igen</button><button data-r="look">Titta på fältet</button><button data-r="new">Nytt slagfält</button></div>`).then(r => {
    if (r === 'edit') plan(0); else if (r === 'again') fight(); else if (r === 'new') { G.battle = null; phase('title'); loading('Lägret slås upp', async () => titleScene()); } else setDir(false);
  });
  $('#skip').textContent = 'Resultat'; $('#skip').onclick = () => { G.done = false; finish(); };
}
const skip0 = $('#skip').onclick;

// ---------- Kamera ----------
const ptr = new Map(), gl = $('#gl');
gl.addEventListener('pointerdown', e => { gl.setPointerCapture(e.pointerId); ptr.set(e.pointerId, [e.clientX, e.clientY, e.button || e.ctrlKey || e.shiftKey ? 1 : 0]); });
gl.addEventListener('pointermove', e => {
  const o = ptr.get(e.pointerId); if (!o || G.phase !== 'battle') return; const dx = e.clientX - o[0], dy = e.clientY - o[1], g = G.view.goal; if (Math.abs(dx) + Math.abs(dy) < 1) return; if (G.director) setDir(false);
  if (ptr.size === 2) { const q = [...ptr].find(([i]) => i !== e.pointerId)[1], a = Math.hypot(o[0] - q[0], o[1] - q[1]), b = Math.hypot(e.clientX - q[0], e.clientY - q[1]); g.d *= a / (b || 1); g.yaw -= (Math.atan2(e.clientY - q[1], e.clientX - q[0]) - Math.atan2(o[1] - q[1], o[0] - q[0]) + Math.PI * 3) % (Math.PI * 2) - Math.PI; g.pitch += dy * 0.0025; }
  else if (o[2]) { g.yaw -= dx * 0.005; g.pitch += dy * 0.004; } else { if (G.follow) { G.follow = null; card(); } G.view.pan(dx, dy); }
  o[0] = e.clientX; o[1] = e.clientY;
});
for (const t of ['pointerup', 'pointercancel']) gl.addEventListener(t, e => ptr.delete(e.pointerId));
gl.addEventListener('contextmenu', e => e.preventDefault());
gl.addEventListener('wheel', e => { e.preventDefault(); if (G.phase !== 'battle') return; if (G.director) setDir(false); G.view.goal.d *= Math.exp(e.deltaY * 0.0012); }, { passive: false });
const keys = new Set(); addEventListener('keydown', e => { if (G.phase !== 'battle' || !$('#dialog').hidden) return; const k = e.key.toLowerCase(); keys.add(k); if (k === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); if (G.speed === '0') setSpeed(G.prev || 'auto'); else { G.prev = G.speed; setSpeed('0'); } } if (k.startsWith('arrow')) e.preventDefault(); }); addEventListener('keyup', e => keys.delete(e.key.toLowerCase())); addEventListener('blur', () => keys.clear());
addEventListener('resize', () => G.view?.resize());

// ---------- Bildloopen ----------
let last = performance.now(), hudT = 0;
function loop(now) {
  requestAnimationFrame(loop); const dr = Math.min(0.1, (now - last) / 1000); last = now; const V = G.view; if (!V) return;
  if (G.phase === 'title' && G.tb) { V.goal.yaw = 0.5 + Math.sin(now / 14000) * 0.14; G.tb.t += dr; V.frame(dr, dr); return; }
  if (G.phase !== 'battle' || !G.battle) return;
  const b = G.battle, want = G.speed === 'auto' ? autoRate(b) : +G.speed; G.rate = G.speed === 'auto' ? G.rate + (want - G.rate) * (1 - Math.exp(-dr * (want < G.rate ? 5 : 1.2))) : want;
  let ds = Math.min(dr * G.rate, 3.5); if (!$('#dialog').hidden) ds = Math.min(ds, dr * 2);
  G.acc += ds; while (G.acc >= DT) { b.step(); G.acc -= DT; }
  // Mjuk rörelse mellan simuleringsstegen
  const f = G.acc / DT - 1, keep = b.units.map(u => [u.x, u.z]); for (const u of b.units) if (u.px !== undefined && Math.hypot(u.x - u.px, u.z - u.pz) < 30) { u.x += (u.x - u.px) * f; u.z += (u.z - u.pz) * f; }
  for (const e of V.events()) pushLog(e);
  const g = V.goal, k = g.d * dr * 0.9, sp = (x, z) => { setDir(false); G.follow = null; $('#card').hidden = true; g.x += (Math.cos(g.yaw) * x + Math.sin(g.yaw) * z) * k; g.z += (-Math.sin(g.yaw) * x + Math.cos(g.yaw) * z) * k; };
  if (keys.has('w') || keys.has('arrowup')) sp(0, -1); if (keys.has('s') || keys.has('arrowdown')) sp(0, 1); if (keys.has('a') || keys.has('arrowleft')) sp(-1, 0); if (keys.has('d') || keys.has('arrowright')) sp(1, 0); if (keys.has('q')) g.yaw -= dr * 1.2; if (keys.has('e')) g.yaw += dr * 1.2;
  if (G.follow) { g.x = G.follow.x; g.z = G.follow.z; } else if (G.director) V.direct(dr, 0);
  V.frame(dr, ds);
  const near = V.v.d < 260, taken = [];
  for (const l of G.lbs) {
    const u = l.u, vis = u.status === 'ok' || u.status === 'rout', p = vis && V.project(u.x, G.world.groundY(u.x, u.z) + 15 * clamp(V.v.d / 420, 0.85, 2.3) + 3, u.z), on = p && p[0] > -40 && p[0] < V.W + 40 && p[1] > -40 && p[1] < V.Hh + 40;
    if (l.on !== !!on) { l.d.style.display = on ? '' : 'none'; l.on = !!on; } if (!on) continue;
    l.d.style.transform = `translate(${p[0].toFixed(1)}px,${p[1].toFixed(1)}px) translate(-50%,-100%)`; const nm = G.follow === u || (near && Math.hypot(u.x - V.v.x, u.z - V.v.z) < 380 && !taken.some(q => Math.abs(q[0] - p[0]) < 170 && Math.abs(q[1] - p[1]) < 24)); if (nm) taken.push(p); // bara namn som får plats
    l.d.classList.toggle('show', nm); l.d.classList.toggle('rout', u.status === 'rout'); l.s.style.width = `${u.men / u.men0 * 100}%`;
  }
  b.units.forEach((u, i) => { [u.x, u.z] = keep[i]; });
  if (now - hudT > 180) { hudT = now; hud(); }
  if (b.over && !G.done && b.t > b.over.t + 18) finish(); else if (!b.over && $('#skip').onclick !== skip0) { $('#skip').textContent = 'Till slutet'; $('#skip').onclick = skip0; }
}
await loading('Lägret slås upp', async () => titleScene());
requestAnimationFrame(loop);
