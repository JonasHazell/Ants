// Hjärnpanelen: ritar nätverket och låter en ändra vikterna till och från en vald nod.
import { INPUTS, OUTPUTS, N_IN, N_HID, N_OUT, W_MAX, hiddenIndex, outputIndex } from './brain.js';

const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs, parent) => {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  parent?.append(e);
  return e;
};
const W = 352, H = 456;
const POS = [255, 183, 102], NEG = [169, 155, 245], OFF = [38, 27, 20];
const fill = (v) => {
  const t = Math.min(1, Math.abs(v));
  const c = v >= 0 ? POS : NEG;
  return `rgb(${OFF.map((o, i) => Math.round(o + (c[i] - o) * t)).join(',')})`;
};

export class BrainUI {
  /** onEdit(index, värde) anropas när en vikt ändras för hand. */
  constructor(svg, title, list, onEdit) {
    this.title = title;
    this.list = list;
    this.onEdit = onEdit;
    this.lines = [];
    this.nodes = [];
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const y = (i, n, pad) => pad + (i * (H - 2 * pad)) / (n - 1);
    const pos = {
      in: INPUTS.map((_, i) => [138, y(i, N_IN, 11)]),
      hid: Array.from({ length: N_HID }, (_, i) => [196, y(i, N_HID, 40)]),
      out: OUTPUTS.map((_, i) => [254, y(i, N_OUT, 62)]),
    };
    const wires = el('g', { fill: 'none' }, svg);
    const wire = (index, a, b) => {
      const m = (a[0] + b[0]) / 2;
      this.lines[index] = el('path', { d: `M${a} C${m},${a[1]} ${m},${b[1]} ${b}` }, wires);
    };
    for (let h = 0; h < N_HID; h++) for (let i = 0; i < N_IN; i++) wire(hiddenIndex(h, i), pos.in[i], pos.hid[h]);
    for (let o = 0; o < N_OUT; o++) for (let h = 0; h < N_HID; h++) wire(outputIndex(o, h), pos.hid[h], pos.out[o]);

    const node = (layer, i, p, label) => {
      const g = el('g', { class: 'node', tabindex: 0, role: 'button', 'aria-label': label }, svg);
      const x0 = layer === 'in' ? 0 : p[0] - 12;
      el('rect', { x: x0, y: p[1] - 11, width: layer === 'hid' ? 24 : layer === 'in' ? 150 : W - x0, height: 22, fill: 'transparent' }, g);
      const c = el('circle', { cx: p[0], cy: p[1], r: layer === 'in' ? 6 : 9 }, g);
      if (layer !== 'hid') {
        el('text', { x: p[0] + (layer === 'in' ? -12 : 15), y: p[1] + 4.5, 'text-anchor': layer === 'in' ? 'end' : 'start' }, g).textContent = label;
      }
      const pick = () => this.select(layer, i);
      g.addEventListener('click', pick);
      g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
      this.nodes.push({ layer, i, g, c });
    };
    INPUTS.forEach((d, i) => node('in', i, pos.in[i], d.name));
    for (let h = 0; h < N_HID; h++) node('hid', h, pos.hid[h], `Dold nod ${h + 1}`);
    OUTPUTS.forEach((d, i) => node('out', i, pos.out[i], d.name));
    this.sel = { layer: 'out', i: 0 };
  }

  select(layer, i) {
    this.sel = { layer, i };
    this._buildList();
    this._paintWires();
  }

  setWeights(w) {
    this.w = w;
    this._buildList();
    this._paintWires();
  }

  _rows() {
    const { layer, i } = this.sel;
    const hid = Array.from({ length: N_HID }, (_, h) => h);
    if (layer === 'in') return [`Från ${INPUTS[i].name} till`, hid.map((h) => [`Dold nod ${h + 1}`, hiddenIndex(h, i)])];
    if (layer === 'hid') return [`Till Dold nod ${i + 1} från`, [...INPUTS.map((d, k) => [d.name, hiddenIndex(i, k)]), ['Grundnivå', hiddenIndex(i, N_IN)]]];
    return [`Till ${OUTPUTS[i].name} från`, [...hid.map((h) => [`Dold nod ${h + 1}`, outputIndex(i, h)]), ['Grundnivå', outputIndex(i, N_HID)]]];
  }

  _buildList() {
    const [title, rows] = this._rows();
    this.title.textContent = title;
    this.shown = new Set(rows.map((r) => r[1]));
    this.list.replaceChildren(...rows.map(([name, index]) => {
      const row = document.createElement('div');
      row.className = 'w';
      const label = document.createElement('span');
      label.textContent = name;
      const make = (type, step) => Object.assign(document.createElement('input'), {
        type, min: -W_MAX, max: W_MAX, step, value: this.w[index].toFixed(2), ariaLabel: `Vikt, ${name}`,
      });
      const slider = make('range', 0.05);
      const num = make('number', 0.01);
      const set = (from, to) => from.addEventListener('input', () => {
        const v = parseFloat(from.value);
        if (!Number.isFinite(v)) return;
        const c = Math.max(-W_MAX, Math.min(W_MAX, v));
        to.value = c.toFixed(2);
        this.onEdit(index, c);
        this._paintWires();
      });
      set(slider, num);
      set(num, slider);
      num.addEventListener('blur', () => { num.value = this.w[index].toFixed(2); });
      row.append(label, slider, num);
      return row;
    }));
    for (const n of this.nodes) n.g.classList.toggle('on', n.layer === this.sel.layer && n.i === this.sel.i);
  }

  _paintWires() {
    this.lines.forEach((l, k) => {
      const v = this.w[k];
      const a = Math.min(1, Math.abs(v) / 4);
      l.setAttribute('stroke', v >= 0 ? '#ffb766' : '#a99bf5');
      l.setAttribute('stroke-width', (0.4 + a * 3).toFixed(2));
      l.setAttribute('opacity', this.shown.has(k) ? (0.35 + a * 0.65).toFixed(2) : (a * 0.3).toFixed(2));
    });
  }

  /** Visar den valda myrans signaler i noderna. */
  showActivity(ant) {
    for (const n of this.nodes) {
      const v = !ant ? 0 : n.layer === 'in' ? ant.input[n.i] : n.layer === 'hid' ? ant.hidden[n.i] : ant.output[n.i];
      n.c.setAttribute('fill', fill(v));
    }
  }
}
