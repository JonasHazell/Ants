import { World, DT, DAY, WORLD_R, FOODS } from './sim.js';
import { View, SCENT_COLORS, FOOD } from './render.js';
import { BrainUI } from './ui-brain.js';
import { makeRng, randomWeights, mutateWeights, serialize, parseWeights } from './brain.js';
import { TRAINED } from './trained.js';

const $ = (id) => document.getElementById(id);
const KEY = 'myrkolonin';
const newSeed = () => Math.floor(Math.random() * 1e6);

// ---------- sparat läge ----------
let saved = {};
try { saved = JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { /* lagring saknas */ }
if (saved.v !== 2) {
  // Sparat före den stora världen: gamla standardvärden ska inte skugga de nya.
  const old = { persistence: '1', maxEnemies: '3', piles: '7', maxAnts: '160' };
  for (const id in old) if (saved[id] === old[id]) delete saved[id];
}
const SLIDERS = { persistence: (v) => `${v}×`, maxEnemies: String, piles: String, poison: String, maxAnts: String };
const fmtSpread = (v) => v.toFixed(1);
let weights = Float32Array.from(TRAINED);
let brainName = 'Tränad hjärna';
let oldBrain = false;
try {
  if (saved.weights && saved.name !== brainName) { weights = parseWeights(saved.weights); brainName = saved.name ?? 'Egen hjärna'; }
} catch { oldBrain = true; } // sparad med ett annat antal vikter

let saveTimer;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const s = { v: 2, weights: serialize(weights), name: brainName, seed: $('seed').value, spread: $('spread').value };
    for (const id in SLIDERS) s[id] = $(id).value;
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* lagring saknas */ }
  }, 300);
}

// ---------- vy och värld ----------
let view;
try {
  view = new View($('view'), matchMedia('(prefers-reduced-motion: reduce)').matches);
} catch (e) {
  const p = document.createElement('p');
  p.id = 'fatal';
  p.textContent = 'Webbläsaren kunde inte starta 3D-grafiken (WebGL). Slå på maskinvaruacceleration eller prova en annan webbläsare.';
  document.body.append(p);
  throw e;
}
let world, selected, speed = 1, tool = 'select';

function restart() {
  const opts = { seed: newSeed() };
  for (const id in SLIDERS) opts[id] = +$(id).value;
  opts.ants = Math.min(60, opts.maxAnts);
  world = new World(weights, opts);
  selected = world.ants[0];
  view.setWorld(world);
  $('extinct').hidden = true;
}

// ---------- hjärnan ----------
const undo = [];
const brainUI = new BrainUI($('net'), $('node-title'), $('weights'), (index, v) => {
  if (!editing) { pushUndo(); editing = true; }
  weights[index] = v;
  setName('Egen hjärna');
  $('text').value = serialize(weights);
  save();
});
let editing = false; // en följd av handändringar blir ett ångra-steg
$('weights').addEventListener('change', () => { editing = false; });

function pushUndo() {
  undo.push({ w: weights.slice(), name: brainName });
  if (undo.length > 50) undo.shift();
  $('undo').disabled = false;
}
function setName(n) {
  brainName = n;
  $('brain-name').textContent = `${n}. Alla myror delar den.`;
}
function setBrain(w, name, { fresh = true, remember = true } = {}) {
  if (remember) pushUndo();
  editing = false;
  weights = w;
  world.weights = w;
  setName(name);
  brainUI.setWeights(w);
  $('text').value = serialize(w);
  $('text-msg').textContent = '';
  save();
  if (fresh) restart();
}
const spread = () => +$('spread').value;
function useSeed() {
  const s = Math.max(0, Math.floor(+$('seed').value || 0));
  $('seed').value = s;
  setBrain(randomWeights(s, spread()), `Slumpad hjärna, frö ${s}, spridning ${fmtSpread(spread())}`);
}
function randomize() { $('seed').value = newSeed(); useSeed(); }

$('randomize').onclick = $('ex-random').onclick = randomize;
$('seed').onchange = useSeed;
$('spread').onchange = useSeed;
$('mutate').onclick = () =>
  setBrain(mutateWeights(weights, makeRng(newSeed())), `${brainName.replace(/ \(muterad\)$/, '')} (muterad)`, { fresh: false });
$('trained').onclick = () => setBrain(Float32Array.from(TRAINED), 'Tränad hjärna');
$('undo').onclick = () => {
  const u = undo.pop();
  if (u) setBrain(u.w, u.name, { fresh: false, remember: false });
  $('undo').disabled = !undo.length;
};
$('apply').onclick = () => {
  try {
    setBrain(parseWeights($('text').value), 'Inklistrad hjärna');
    $('text-msg').textContent = 'Hjärnan används nu.';
  } catch (e) { $('text-msg').textContent = e.message; }
};
$('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText($('text').value);
    $('text-msg').textContent = 'Kopierat.';
  } catch {
    $('text').select();
    $('text-msg').textContent = 'Kunde inte kopiera automatiskt. Texten är markerad, kopiera den med tangentbordet.';
  }
};

// ---------- reglage ----------
function slider(id, fmt, value, onChange) {
  const input = $(id);
  if (value !== undefined) input.value = value;
  const show = () => { input.parentElement.querySelector('output').textContent = fmt(+input.value); };
  input.addEventListener('input', () => { show(); onChange?.(+input.value); save(); });
  show();
}
for (const id in SLIDERS) slider(id, SLIDERS[id], saved[id], (v) => { world.opts[id] = v; });
slider('spread', fmtSpread, saved.spread);
$('seed').value = saved.seed ?? newSeed();
$('restart').onclick = $('ex-restart').onclick = restart;

const EFFECT = {
  snabb: 'dödar den som tar en bit',
  bete: 'luktar svagt, förgiftar förrådet',
  'ångor': 'skadar alla i närheten',
};
FOODS.forEach((f, i) => {
  const li = document.createElement('li');
  const dot = document.createElement('i');
  dot.style.setProperty('--c', FOOD[i].color);
  const text = document.createElement('div');
  const note = document.createElement('span');
  note.textContent = f.poison ? EFFECT[f.poison] : `värde ${String(f.value).replace('.', ',')}`;
  text.append(`${f.name}, `, note);
  li.append(dot, text);
  $('foods').append(li);
});
$('scale').style.background = `linear-gradient(90deg, ${SCENT_COLORS.join(', ')})`;
$('show-scent').onchange = (e) => { view.scentU.uOn.value = e.target.checked ? 1 : 0; };
for (const r of document.getElementsByName('speed')) r.onchange = () => { speed = +r.value; };
for (const r of document.getElementsByName('tool')) r.onchange = () => { tool = r.value; };
$('follow').onchange = (e) => {
  view.follow = e.target.checked;
  if (view.follow && $('overview').checked) { $('overview').checked = false; view.overview(false); }
};
$('overview').onchange = (e) => {
  view.follow = $('follow').checked = false;
  view.overview(e.target.checked);
};

const tabs = [...document.querySelectorAll('#tabs button')];
for (const b of tabs) b.onclick = () => {
  const open = b.getAttribute('aria-expanded') !== 'true';
  for (const t of tabs) {
    const on = open && t === b;
    t.setAttribute('aria-expanded', on);
    $(t.dataset.panel).classList.toggle('open', on);
  }
};

// ---------- klick i världen ----------
let down = null;
$('view').addEventListener('pointerdown', (e) => { down = e.isPrimary ? [e.clientX, e.clientY] : null; });
$('view').addEventListener('pointerup', (e) => {
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
  down = null;
  const hit = view.pick(e.clientX, e.clientY);
  if (!hit) return;
  const { x, z } = hit.point;
  if (tool === 'select') {
    let best = 1 + hit.distance * 0.035;
    for (const a of world.ants) {
      const d = Math.hypot(a.x - x, a.z - z);
      if (d < best) { best = d; selected = a; }
    }
  } else if (Math.hypot(x, z) < WORLD_R - 1) {
    if (tool === 'food') world.addFood(x, z);
    else if (tool === 'poison') world.addFood(x, z, 80, 4 + Math.floor(Math.random() * 3));
    else if (world.enemies.length < 40) world.addEnemy(x, z);
  }
});

// ---------- huvudloop ----------
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function showStats() {
  const s = world.stats;
  $('s-ants').textContent = world.ants.length;
  $('s-store').textContent = Math.floor(world.store);
  $('s-delivered').textContent = s.delivered;
  $('s-kills').textContent = s.kills;
  $('s-brood').textContent = world.brood.length;
  $('s-dead').textContent = s.eaten + s.starved + s.poisoned + s.aged;
  $('s-poisoned').textContent = s.poisoned;
  const hours = world.dayPhase * 24;
  $('s-day').textContent = `Dag ${Math.floor(world.time / DAY + 0.33) + 1}`;
  $('s-time').textContent = `${String(Math.floor(hours)).padStart(2, '0')}:${String(Math.floor((hours % 1) * 6) * 10).padStart(2, '0')}`;
  brainUI.showActivity(selected);
  if (!world.ants.length && $('extinct').hidden) {
    $('extinct').querySelector('p').textContent =
      `Den levde i ${clock(world.time)} och hämtade ${s.delivered} bitar mat. ${s.starved} myror svalt, ${s.eaten} blev uppätna, ${s.poisoned} förgiftades och ${s.aged} dog av ålder.`;
    $('extinct').hidden = false;
  }
}
let last = performance.now(), acc = 0, uiTimer = 0;
function loop(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (world.ants.length) acc += dt * speed;
  const start = performance.now();
  while (acc >= DT) {
    world.step();
    acc -= DT;
    if (performance.now() - start > 24) acc = 0; // långsam dator: tappa tid hellre än bildrutor
  }
  if (!selected || selected.dead) selected = world.ants[Math.floor(Math.random() * world.ants.length)];
  view.frame(dt, speed, selected);
  uiTimer += dt;
  if (uiTimer > 0.1) { uiTimer = 0; showStats(); }
  requestAnimationFrame(loop);
}
new ResizeObserver(() => view.resize()).observe($('view'));
const foot = document.querySelector('footer');
new ResizeObserver(() => document.body.style.setProperty('--foot', `${foot.offsetHeight}px`)).observe(foot);

restart();
setBrain(weights, brainName, { fresh: false, remember: false });
if (oldBrain) $('brain-name').textContent += ' Din sparade hjärna passar inte längre, nätverket har byggts om.';
requestAnimationFrame(loop);
// För felsökning i konsolen.
globalThis.ants = { get world() { return world; }, view };
