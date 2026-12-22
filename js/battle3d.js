// Visar världen och slaget i 3D. Läser simuleringen men påverkar den aldrig.
import * as THREE from '../vendor/three.module.min.js';
import { T } from './world.js';
import { rng, makeNoise, clamp, lerp, smooth, angDiff } from './rng.js';
import { NATIONS, TYPES } from './armies.js';
import * as M from './models.js';
import { Effects } from './effects.js';
import { volleySound, cannonSound, steelSound } from './sound.js';

const PAL = {
  sommar: { open: [126, 146, 78], dry: [160, 158, 92], forest: [84, 100, 56], swamp: [104, 116, 76], fields: [[196, 172, 92], [146, 156, 78], [164, 140, 88], [118, 142, 70]], mud: [122, 104, 76], road: '#a8916a', water: 0x4d7482, sky: [0x3f7fc0, 0xd4e3ea], sun: 0xfff0d2, sunI: 2.7, amb: 1.25, dust: [0.66, 0.58, 0.42] },
  host: { open: [142, 136, 78], dry: [168, 146, 86], forest: [112, 92, 54], swamp: [112, 106, 72], fields: [[172, 142, 82], [126, 98, 64], [182, 156, 96], [138, 130, 72]], mud: [108, 90, 66], road: '#8f7a5a', water: 0x4a6670, sky: [0x5d84a8, 0xe6dcc6], sun: 0xffdca4, sunI: 2.7, amb: 1.1, dust: [0.55, 0.47, 0.34] },
  vinter: { open: [226, 232, 238], dry: [214, 220, 226], forest: [196, 204, 210], swamp: [190, 194, 190], fields: [[232, 236, 240], [216, 220, 222], [222, 226, 230], [206, 206, 202]], mud: [180, 180, 178], road: '#b9b4aa', water: 0x7d97a4, sky: [0x7d9dbb, 0xe3e9ee], sun: 0xffeeda, sunI: 2.2, amb: 1.35, dust: [0.94, 0.96, 0.98] },
};
const FIG = 1.75; // figurerna är större än verkligheten för att synas

export class Battle3D {
  constructor(canvas, world) {
    this.w = world; this.c = canvas;
    this.r = Battle3D.renderer ??= new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.r.toneMapping = THREE.ACESFilmicToneMapping; this.r.toneMappingExposure = 1.02; this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.pr = Math.min(devicePixelRatio || 1, 2); this.P = PAL[world.season];
    this.s = new THREE.Scene(); const sky = new THREE.Color(this.P.sky[1]); this.s.fog = new THREE.Fog(sky, 1400, Math.max(6500, world.size * 1.15)); this.s.background = sky;
    this.cam = new THREE.PerspectiveCamera(46, 1, 2, 24000);
    this.v = { x: world.size / 2, z: world.size * 0.8, d: 420, yaw: 0, pitch: 0.5 }; this.goal = { ...this.v };
    this.uT = { value: 0 }; this.time = 0;
    this.light(); this.terrain(); this.water(); this.trees(); this.buildings();
    this.fx = new Effects(this.s, sky); this.resize();
  }
  resize() { const w = this.c.clientWidth || innerWidth, h = this.c.clientHeight || innerHeight; this.r.setPixelRatio(this.pr); this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.W = w; this.Hh = h; }
  dispose() { this.s.traverse(o => { o.geometry?.dispose(); if (o.material) for (const m of [o.material].flat()) { m.map?.dispose(); m.dispose(); } o.dispose?.(); }); this.sun.shadow.map?.dispose(); }

  light() {
    const P = this.P; this.s.add(new THREE.HemisphereLight(new THREE.Color(P.sky[0]).lerp(new THREE.Color(0xffffff), 0.55), this.w.season === 'vinter' ? 0xdfe6ec : 0xb3a980, P.amb * 1.75));
    const s = this.sun = new THREE.DirectionalLight(P.sun, P.sunI); this.sunDir = new THREE.Vector3(-0.62, 0.62, 0.48).normalize(); s.castShadow = true; s.shadow.mapSize.set(2048, 2048); s.shadow.bias = -0.0006; s.shadow.normalBias = 0.6; this.s.add(s, s.target);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(20000, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { a: { value: new THREE.Color(P.sky[0]) }, b: { value: new THREE.Color(P.sky[1]) }, t: this.uT, sd: { value: this.sunDir } }, vertexShader: 'varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `varying vec3 p;uniform vec3 a,b,sd;uniform float t;
      float h(vec2 q){return fract(sin(dot(q,vec2(127.1,311.7)))*43758.5);}float n(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
      void main(){vec3 d=normalize(p);float y=max(d.y,0.);vec3 c=mix(b,a,pow(y,.55));vec2 q=d.xz/(y+.12)*1.5+t*.004;float k=n(q)*.5+n(q*2.1)*.27+n(q*4.3)*.15+n(q*9.)*.08;
      c=mix(c,vec3(1.,.985,.96),smoothstep(.5,.78,k)*smoothstep(.02,.22,y)*.8);c+=vec3(1.,.85,.6)*pow(max(dot(d,sd),0.),180.)*.8;gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
      }` }));
    dome.renderOrder = -1; this.dome = dome; this.s.add(dome);
  }

  terrain() {
    const w = this.w, { N, H, step } = w, P = this.P, S = w.size, nz = makeNoise(w.seed + 9);
    // Markfärg i en stor textur
    const R = 1024, im = new ImageData(R, R), d = im.data, q = S / R;
    for (let j = 0; j < R; j++) for (let i = 0; i < R; i++) {
      const x = (i + 0.5) * q, z = (j + 0.5) * q, jx = x + nz.n(x / 40, z / 40) * 14, jz = z + nz.n(z / 40 + 50, x / 40) * 14, t = w.coverAt(jx, jz), h = w.height(x, z), o = (j * R + i) * 4;
      let c = P.open; const m = clamp(nz.fbm(x / 260, z / 260, 4) + 0.5 + (h - 22) * 0.006, 0, 1);
      if (t === T.FOREST) c = P.forest; else if (t === T.SWAMP) c = P.swamp; else if (t === T.FIELD) c = P.fields[w.fieldId(x, z).id % 4];
      let [r, g, b] = c; if (t === T.OPEN) { r = lerp(r, P.dry[0], m); g = lerp(g, P.dry[1], m); b = lerp(b, P.dry[2], m); }
      if (t === T.FIELD) { const f = w.fieldId(x, z), e = f.u < 0.03 || f.v < 0.05; if (e) { r *= 0.82; g *= 0.86; b *= 0.8; } }
      const s = smooth(1.5, 0.1, h); r = lerp(r, P.mud[0], s); g = lerp(g, P.mud[1], s); b = lerp(b, P.mud[2], s);
      for (const v of w.villages) { const k = smooth(v.r + 15, v.r * 0.4, Math.hypot(v.x - x, v.z - z)) * 0.6; if (k) { r = lerp(r, P.mud[0] + 14, k); g = lerp(g, P.mud[1] + 14, k); b = lerp(b, P.mud[2] + 8, k); } }
      const k = 1 + nz.n(x / 17, z / 17) * 0.1; d[o] = r * k; d[o + 1] = g * k; d[o + 2] = b * k; d[o + 3] = 255;
    }
    const a = document.createElement('canvas'); a.width = a.height = R; a.getContext('2d').putImageData(im, 0, 0);
    const c = document.createElement('canvas'); c.width = c.height = 4096 <= this.r.capabilities.maxTextureSize && innerWidth > 900 ? 4096 : 2048; const g = c.getContext('2d'), k = c.width / S; g.imageSmoothingQuality = 'high'; g.drawImage(a, 0, 0, c.width, c.width); g.lineCap = g.lineJoin = 'round';
    for (const [wd, al, col] of [[15, 0.35, P.road], [9, 0.9, P.road], [2, 0.35, '#5a4a36']]) { g.globalAlpha = al; g.strokeStyle = col; g.lineWidth = wd * k; for (const rd of w.roads) { g.beginPath(); rd.forEach((p, i) => i ? g.lineTo(p[0] * k, p[1] * k) : g.moveTo(p[0] * k, p[1] * k)); g.stroke(); } }
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.flipY = false;
    const pos = new Float32Array(N * N * 3), nor = new Float32Array(N * N * 3), uv = new Float32Array(N * N * 2), idx = new Uint32Array((N - 1) ** 2 * 6);
    const at = (i, j) => H[clamp(j, 0, N - 1) * N + clamp(i, 0, N - 1)];
    for (let j = 0, o = 0; j < N; j++) for (let i = 0; i < N; i++, o++) { pos.set([i * step, H[o], j * step], o * 3); const nx = at(i - 1, j) - at(i + 1, j), nzz = at(i, j - 1) - at(i, j + 1), l = Math.hypot(nx, 2 * step, nzz); nor.set([nx / l, 2 * step / l, nzz / l], o * 3); uv.set([i / (N - 1), j / (N - 1)], o * 2); }
    for (let j = 0, o = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) { const p = j * N + i; idx[o++] = p; idx[o++] = p + N; idx[o++] = p + 1; idx[o++] = p + 1; idx[o++] = p + N; idx[o++] = p + N + 1; }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setIndex(new THREE.BufferAttribute(idx, 1));
    const mat = new THREE.MeshLambertMaterial({ map: tex }); this.detail(mat);
    const mesh = new THREE.Mesh(geo, mat); mesh.receiveShadow = true; this.s.add(mesh);
    // Marken fortsätter utanför kartans kant
    const ed = []; for (let i = 0; i <= 96; i++) ed.push(i / 96 * S); const ax = [-9000, -3500, -1200, -300, ...ed, S + 300, S + 1200, S + 3500, S + 9000], n = ax.length, p2 = [], c2 = [], i2 = [], col = new THREE.Color().setRGB(...lerp3(P.open, P.dry, 0.5).map(v => v / 255), THREE.SRGBColorSpace);
    for (const z of ax) for (const x of ax) { const out = Math.max(-x, x - S, -z, z - S, 0); p2.push(x, w.height(x, z) + nz.fbm(x / 900, z / 900, 2) * Math.min(out * 0.03, 60) - 0.05, z); const m = 0.94 + nz.n(x / 500, z / 500) * 0.12; c2.push(col.r * m, col.g * m, col.b * m); }
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { if (i > 3 && j > 3 && i < n - 5 && j < n - 5) continue; const p = j * n + i; i2.push(p, p + n, p + 1, p + 1, p + n, p + n + 1); }
    const g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.Float32BufferAttribute(p2, 3)); g2.setAttribute('color', new THREE.Float32BufferAttribute(c2, 3)); g2.setIndex(i2); g2.computeVertexNormals();
    const m2 = new THREE.MeshLambertMaterial({ vertexColors: true }); this.detail(m2); this.s.add(new THREE.Mesh(g2, m2));
  }
  // Fint markbrus i skuggaren så att texturen håller även på nära håll
  detail(mat) {
    mat.onBeforeCompile = s => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=(modelMatrix*vec4(position,1.)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vW;float hh(vec2 q){q=fract(q*vec2(.1031,.1030));q+=dot(q,q.yx+33.33);return fract((q.x+q.y)*q.x);}float vn(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x),f.y);}`)
        .replace('#include <color_fragment>', '#include <color_fragment>\nfloat dd=length(vW-cameraPosition);float g1=vn(vW.xz*1.7)*.5+vn(vW.xz*.5)*.5;float g2=vn(vW.xz*vec2(6.,5.));diffuseColor.rgb*=1.+(g1-.5)*.42*smoothstep(1600.,200.,dd)+(g2-.5)*.34*smoothstep(260.,30.,dd);');
    };
  }
  water() {
    const S = this.w.size, m = new THREE.MeshPhongMaterial({ color: this.P.water, transparent: true, opacity: 0.86, shininess: 90, specular: 0x9aa6a8 });
    m.onBeforeCompile = s => { s.uniforms.uT = this.uT; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=(modelMatrix*vec4(position,1.)).xyz;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uT;varying vec3 vW;').replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nvec2 q=vW.xz;vec2 b=vec2(sin(q.x*.5+q.y*.21+uT*1.3)+sin(q.x*.17-q.y*.43+uT*.8)+.6*sin(q.x*1.3+q.y*.9-uT*2.),sin(q.y*.47-q.x*.19+uT*1.1)+sin(q.y*.21+q.x*.33-uT*.7))*.035;normal=normalize(normal+(viewMatrix*vec4(b.x,0.,b.y,0.)).xyz);'); };
    const p = new THREE.Mesh(new THREE.PlaneGeometry(S + 18000, S + 18000), m); p.rotation.x = -Math.PI / 2; p.position.set(S / 2, 0, S / 2); p.receiveShadow = true; this.s.add(p);
  }
  trees() {
    const w = this.w, K = 8, tiles = new Map(), snow = w.season === 'vinter', mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    for (const t of w.trees) { const k = `${t.pine ? 'p' : 'l'}${Math.floor(t.x / w.size * K)},${Math.floor(t.z / w.size * K)}`; if (!tiles.has(k)) tiles.set(k, []); tiles.get(k).push(t); }
    const geo = { p: M.pine(snow), l: M.leafy(w.season) }, m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
    for (const [k, l] of tiles) {
      const im = new THREE.InstancedMesh(geo[k[0]], mat, l.length);
      l.forEach((t, i) => { const s = t.s * (t.pine ? 1.5 : 1.42); m.compose(new THREE.Vector3(t.x, w.height(t.x, t.z) - 0.4, t.z), q.setFromAxisAngle(up, t.a), new THREE.Vector3(s, s * (0.9 + t.t * 0.35), s)); im.setMatrixAt(i, m); im.setColorAt(i, c.setHSL(0.12 * (t.t - 0.5) + 0.12, 0.25, 0.78 + ((t.t * 7) % 1) * 0.22)); });
      im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere(); this.s.add(im);
    }
  }
  buildings() {
    const w = this.w, snow = w.season === 'vinter', mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), roof = snow ? 0xe6ecf0 : w.theme === 'stapp' ? 0xb79a5c : 0x6c6a45, wall = w.theme === 'stapp' ? [0xe6dfcc, 0xd9cba8] : w.theme === 'slatt' ? [0xe2dccb, 0xa64a3a] : [0x86796a, 0x98392e];
    const put = (geo, l, f) => { if (!l.length) return; const im = new THREE.InstancedMesh(geo, mat, l.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0); l.forEach((h, i) => { const s = f(h); let y = 1e9; for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]]) y = Math.min(y, w.height(h.x + a * 5, h.z + b * 5)); m.compose(new THREE.Vector3(h.x, y - 0.2, h.z), q.setFromAxisAngle(up, -h.a), s); im.setMatrixAt(i, m); }); im.castShadow = im.receiveShadow = true; im.computeBoundingSphere(); this.s.add(im); };
    [0, 1].forEach(r => put(M.house(wall[r], roof), w.houses.filter(h => !h.church && +h.red === r), h => new THREE.Vector3(h.l * 1.15, 4.4, h.w * 1.15)));
    put(M.church(snow), w.houses.filter(h => h.church), () => new THREE.Vector3(1.15, 1.15, 1.15));
    const wood = new THREE.MeshLambertMaterial({ color: snow ? 0xb8b2a6 : 0x8d7350 }), dark = new THREE.MeshLambertMaterial({ color: 0x5a4632 });
    for (const b of w.bridges) {
      const g = new THREE.Group(), box = (x, y, z, px, py, pz, m) => { const o = new THREE.Mesh(new THREE.BoxGeometry(x, y, z), m); o.position.set(px, py, pz); o.castShadow = o.receiveShadow = true; g.add(o); };
      box(b.len, 0.5, 15, 0, b.y - 0.25, 0, wood); for (const s of [-1, 1]) { box(b.len, 0.25, 0.25, 0, b.y + 1.6, s * 7.2, dark); for (let x = -b.len / 2; x <= b.len / 2; x += b.len / 12) box(0.3, 1.8, 0.3, x, b.y + 0.8, s * 7.2, dark); }
      for (let x = -b.len / 2 + 12; x < b.len / 2 - 6; x += 13) box(1.3, 6.5, 14, x, b.y - 3.6, 0, dark);
      g.position.set(b.x, 0, b.z); g.rotation.y = -b.a; this.s.add(g);
    }
  }

  // ---------- Arméerna ----------
  figMat() {
    const m = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    m.onBeforeCompile = s => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float limb;attribute vec4 aAnim;').replace('#include <begin_vertex>', `vec3 transformed=position;float L=limb;bool dye=L>8.;if(dye)L-=10.;
        float hip=dye?1.05:.9;if(abs(L)>.5&&abs(L)<1.5){float a=sin(aAnim.x)*aAnim.y*L;float y=transformed.y-hip;transformed.z-=y*a;transformed.y=hip+y*sqrt(max(0.,1.-a*a*.5));}
        if(L>2.5&&L<3.5){vec3 pv=vec3(.26,1.3,.2);if(position.y>2.2&&aAnim.w<0.)pv=vec3(.42,2.3,.28);vec3 r=transformed-pv;float a=aAnim.z*1.5;transformed=pv+vec3(r.x,r.y*cos(a)-r.z*sin(a),r.y*sin(a)+r.z*cos(a));}
        transformed.y+=abs(cos(aAnim.x))*aAnim.y*.12;`).replace('#include <color_vertex>', '#include <color_vertex>\nif(limb>8.){float k=abs(aAnim.w);vColor.rgb*=k<1.5?vec3(.15,.075,.04):k<2.5?vec3(.045,.032,.026):vec3(.27,.13,.055);}');
    };
    return m;
  }
  setBattle(b) {
    this.b = b; if (this.army) { this.army.removeFromParent(); this.army.traverse(o => { o.geometry?.dispose(); if (o.material?.map) { o.material.map.dispose(); o.material.dispose(); } if (o.isInstancedMesh) o.dispose(); }); this.focus = null; } const G = this.army = new THREE.Group(); this.s.add(G); this.mat ??= this.figMat(); this.heat = new Map(); this.workMesh = new Map(); this.U = [];
    const cap = {}, r = rng(4), kinds = {};
    for (const u of b.units) { const add = (k, n) => cap[k + u.side] = (cap[k + u.side] || 0) + n; const n = u.ty.figs; if (u.type === 'inf') { add('pike', Math.ceil(n / 5) + 1); add('inf', n); } else if (u.type === 'cav') add('cav', n); else { add('gunner', 24); add('gun', 6); add('cav', 6); } }
    const build = { inf: M.infantry, pike: M.pikeman, cav: M.rider, gunner: M.gunner, gun: M.cannon };
    for (const [k, n] of Object.entries(cap)) {
      const kind = k.slice(0, -1), side = +k.slice(-1), N = NATIONS[b.armies[side].nation]; const mk = (count, name, dyn) => { const g = build[kind](N), im = new THREE.InstancedMesh(g, this.mat, count); g.setAttribute('aAnim', im.an = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4)); im.an.setUsage(THREE.DynamicDrawUsage); if (dyn) im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; im.castShadow = im.receiveShadow = true; im.count = 0; G.add(im); kinds[name] = im; };
      mk(n, k, true); if (kind !== 'gun' && kind !== 'pike') mk(kind === 'cav' ? 260 : 1100, `dead${k}`, false);
    }
    this.kinds = kinds; this.deadN = {};
    const pole = new THREE.CylinderGeometry(0.09, 0.12, 13, 5), pm = new THREE.MeshLambertMaterial({ color: 0x4a3524 });
    for (const u of b.units) {
      const n = u.type === 'art' ? 24 : u.ty.figs, f = { n, x: new Float32Array(n), z: new Float32Array(n), yaw: new Float32Array(n), ph: new Float32Array(n), jx: new Float32Array(n), jz: new Float32Array(n), v: new Float32Array(n) }, trail = [], sd = { u, f, trail, yaw: u.facing, ox: u.x, oz: u.z, gx: new Float32Array(6), gz: new Float32Array(6), hx: new Float32Array(6), hz: new Float32Array(6), fall: 0 };
      for (let i = 0; i < n; i++) { f.ph[i] = r() * 6.3; f.jx[i] = r() - 0.5; f.jz[i] = r() - 0.5; const [x, z] = this.slot(sd, i); f.x[i] = x; f.z[i] = z; f.yaw[i] = u.facing; }
      if (u.type === 'art') for (let i = 0; i < 6; i++) { const [x, z] = this.gunSlot(sd, i); sd.gx[i] = x; sd.gz[i] = z; sd.hx[i] = x; sd.hz[i] = z; }
      const tx = M.flagTexture(u.bg, u.fg, u.nation, u.type), fm = new THREE.MeshLambertMaterial({ map: tx, side: THREE.DoubleSide }); fm.onBeforeCompile = s => { s.uniforms.uT = this.uT; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT;').replace('#include <begin_vertex>', `vec3 transformed=position;float k=position.x/6.4;transformed.z+=sin(position.x*1.1-uT*5.+${(u.id % 7).toFixed(1)})*k*.75;transformed.y-=k*k*.7;`); };
      const fl = new THREE.Group(), cloth = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 5.2, 12, 4).translate(3.2, 10.2, 0), fm), po = new THREE.Mesh(pole, pm); po.position.y = 6.5; cloth.castShadow = true; fl.add(cloth, po); G.add(fl); sd.flag = fl; this.U.push(sd);
    }
  }
  back(sd, s) { // punkt s meter bakom på den väg förbandet gått
    const t = sd.trail, u = sd.u; let px = u.x, pz = u.z;
    for (let i = t.length - 1; i >= 0; i--) { const d = Math.hypot(t[i][0] - px, t[i][1] - pz); if (d >= s && d > 0) { const k = s / d; return [px + (t[i][0] - px) * k, pz + (t[i][1] - pz) * k, Math.atan2(pz - t[i][1], px - t[i][0])]; } s -= d; px = t[i][0]; pz = t[i][1]; }
    return [px - Math.cos(sd.yaw) * s, pz - Math.sin(sd.yaw) * s, sd.yaw];
  }
  slot(sd, i) {
    const u = sd.u, f = sd.f, a = sd.yaw; let s, b;
    if (u.type === 'art') { const g = i % 6, k = (i / 6) | 0, [gx, gz, ga] = this.gunSlot(sd, g), o = [[1.9, 1], [-1.9, 0.4], [1.6, -3.6], [-1.6, -4.6]][k]; return [gx - Math.sin(ga) * o[0] * 1.3 + Math.cos(ga) * o[1] * 1.2, gz + Math.cos(ga) * o[0] * 1.3 + Math.sin(ga) * o[1] * 1.2, ga]; }
    if (u.status === 'rout') { s = f.jx[i] * 95; b = f.jz[i] * 80 + 10; }
    else if (u.form === 'column') { const w = u.type === 'cav' ? 3 : 4, r = (i / w) | 0, c = (i % w) - (w - 1) / 2, [x, z, h] = this.back(sd, r * (u.type === 'cav' ? 6 : 3.1)), l = c * (u.type === 'cav' ? 3.6 : 2.7) + f.jx[i] * 0.5; return [x - Math.sin(h) * l, z + Math.cos(h) * l, h]; }
    else {
      const T2 = u.ty, files = Math.max(8, Math.round(T2.files * Math.sqrt(sd.f.n / T2.figs))), r = (i / files) | 0; s = ((i % files) - (files - 1) / 2) * T2.gapX + f.jx[i] * 0.7; b = (r - 1) * T2.gapZ + f.jz[i] * 0.7;
      if (u.act === 'melee') { const t = this.time * 0.35 + f.ph[i]; b -= 9 + Math.sin(t * 1.7) * 5 + f.jz[i] * 9; s += Math.sin(t) * 3 + f.jx[i] * 5; }
    }
    return [u.x - Math.sin(a) * s - Math.cos(a) * b, u.z + Math.cos(a) * s - Math.sin(a) * b, a];
  }
  gunSlot(sd, i) { const u = sd.u, a = sd.yaw; if (u.form === 'column') return this.back(sd, i * 17 + 8); const s = (i - 2.5) * u.ty.gapX; return [u.x - Math.sin(a) * s, u.z + Math.cos(a) * s, a]; }

  events() {
    const b = this.b, w = this.w, cx = this.cam.position; const out = [];
    for (const e of b.events) {
      if (e.kind === 'log') { out.push(e.e); continue; }
      const sd = this.U[e.unit], u = sd.u, D = Math.hypot(u.x - cx.x, u.z - cx.z, cx.y * 0.7); this.heat.set(u.id, (this.heat.get(u.id) || 0) + (e.kind === 'steel' ? 0.6 : e.kind === 'volley' ? 2 : e.kind === 'clash' ? 6 : e.kind === 'cannon' ? 1 : 0));
      if (e.kind === 'volley') {
        volleySound(D); const n = Math.min(36, Math.ceil(sd.f.n / 3)), c = Math.cos(sd.yaw), s = Math.sin(sd.yaw);
        for (let k = 0; k < n; k++) { const i = (Math.random() * Math.min(sd.f.n, u.ty.files * 2)) | 0, x = sd.f.x[i] + c * 3.4, z = sd.f.z[i] + s * 3.4; this.fx.smoke(x, w.groundY(x, z) + 2.5, z, c, s, 0.9 + Math.random() * 0.4, Math.random() * 1.6); }
      } else if (e.kind === 'cannon') {
        const t = this.U[e.target].u; cannonSound(D);
        for (let g = 0; g < e.guns; g++) { const x = sd.gx[g] + Math.cos(sd.yaw) * 4, z = sd.gz[g] + Math.sin(sd.yaw) * 4, y = w.groundY(x, z) + 2, dl = g * 1.3 + Math.random(); for (let k = 0; k < 3; k++) this.fx.smoke(x + k * Math.cos(sd.yaw) * 2, y, z + k * Math.sin(sd.yaw) * 2, Math.cos(sd.yaw), Math.sin(sd.yaw), 2.1, dl); const tx = t.x + (Math.random() - 0.5) * 80, tz = t.z + (Math.random() - 0.5) * 34, ty = w.groundY(tx, tz); if (!e.can) { const T1 = this.fx.ball(x, y, z, tx, ty, tz, dl); this.fx.impact(tx, ty, tz, this.P.dust, dl + T1); } }
      } else if (e.kind === 'steel') steelSound(D);
      else if (e.kind === 'fall') { sd.fall += e.n / u.men0 * u.ty.figs; }
    }
    b.events.length = 0; return out;
  }
  corpse(sd, i) {
    const u = sd.u, k = `dead${u.type === 'art' ? 'gunner' : u.type}${u.side}`, im = this.kinds[k]; if (!im) return;
    const n = this.deadN[k] = (this.deadN[k] ?? -1) + 1, j = n % im.instanceMatrix.count, x = sd.f.x[i], z = sd.f.z[i], cav = u.type === 'cav'; if (this.w.height(x, z) < 0) return;
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, this.w.groundY(x, z) + (cav ? 0.5 : 0.3), z), new THREE.Quaternion().setFromEuler(new THREE.Euler(cav ? 0 : -Math.PI / 2, Math.random() * 6.3, cav ? Math.PI / 2 : Math.random() - 0.5, 'YXZ')), new THREE.Vector3(FIG, FIG, FIG));
    im.setMatrixAt(j, m); im.an.setXYZW(j, Math.random() * 6, 0.4, 0.6, cav ? -(1 + (n % 3)) : 1); im.instanceMatrix.needsUpdate = im.an.needsUpdate = true; im.count = Math.min(im.instanceMatrix.count, n + 1);
  }
  works() {
    for (const k of this.b.works) {
      const q = Math.ceil(k.progress * 8); let o = this.workMesh.get(k.id); if (o && o.q === q) continue; if (o) { o.m.removeFromParent(); o.m.geometry.dispose(); }
      const n = 26, h = 0.4 + q / 8 * 2.4, p = [], ix = [], c = Math.cos(k.facing), s = Math.sin(k.facing);
      for (let i = 0; i <= n; i++) { const t = i / n * 2 - 1, side = t * (k.w / 2 + 6), bend = 12 - Math.max(0, Math.abs(t) - 0.8) * 70, e = Math.min(1, (1 - Math.abs(t)) * 9 + 0.15); for (const [d, y] of [[-2.4, -0.5], [-1.1, h], [0.9, h], [4.4, -0.5]]) { const f = bend + d, x = k.x + c * f - s * side, z = k.z + s * f + c * side; p.push(x, this.w.groundY(x, z) + (y > 0 ? y * e * (0.9 + 0.1 * Math.sin(i * 2.1)) : y), z); } if (i < n) for (let a = 0; a < 3; a++) { const v = i * 4 + a; ix.push(v, v + 1, v + 4, v + 1, v + 5, v + 4); } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals();
      this.wm ??= new THREE.MeshLambertMaterial({ color: 0x7d6446, side: THREE.DoubleSide, flatShading: true }); const m = new THREE.Mesh(g, this.wm); m.castShadow = m.receiveShadow = true; this.army.add(m); this.workMesh.set(k.id, { q, m });
    }
  }
  figures(ds) {
    const K = this.kinds, cnt = {}, w = this.w, seen = 1600;
    for (const k in K) if (!k.startsWith('dead')) cnt[k] = 0;
    const put = (im, k, x, y, z, yaw, s, ph, amp, pose, tint) => { const o = cnt[k]++, a = im.instanceMatrix.array, j = o * 16, th = Math.PI / 2 - yaw, c = Math.cos(th) * s, n = Math.sin(th) * s; a[j] = c; a[j + 1] = 0; a[j + 2] = -n; a[j + 3] = 0; a[j + 4] = 0; a[j + 5] = s; a[j + 6] = 0; a[j + 7] = 0; a[j + 8] = n; a[j + 9] = 0; a[j + 10] = c; a[j + 11] = 0; a[j + 12] = x; a[j + 13] = y; a[j + 14] = z; a[j + 15] = 1; const q = im.an.array, v = o * 4; q[v] = ph; q[v + 1] = amp; q[v + 2] = pose; q[v + 3] = tint; };
    for (const sd of this.U) {
      const u = sd.u, f = sd.f, side = u.side;
      if (u.status === 'gone') { sd.flag.visible = false; continue; }
      if (Math.hypot(u.x - sd.ox, u.z - sd.oz) > 2.5) { sd.trail.push([sd.ox, sd.oz]); sd.ox = u.x; sd.oz = u.z; if (sd.trail.length > 64) sd.trail.shift(); }
      sd.yaw += angDiff(sd.yaw, u.facing) * Math.min(1, ds * 0.8);
      // Fallna: någon stupar, figuren längst bak kliver fram och fyller luckan
      const want = u.status === 'dead' ? 0 : Math.ceil(u.men / u.men0 * (u.type === 'art' ? 24 : u.ty.figs)); let q = 0;
      while (f.n > want && q++ < 60) { const i = (Math.random() * Math.min(f.n, Math.max(8, f.n * 0.7))) | 0; this.corpse(sd, i); f.n--; for (const a of ['x', 'z', 'yaw', 'ph', 'jx', 'jz']) f[a][i] = f[a][f.n]; }
      const cav = u.type === 'cav', cap = (Math.max(u.speed * 1.45, 1.2) + (cav ? 2.5 : 1.3)) * ds, far = Math.hypot(u.x - this.cam.position.x, u.z - this.cam.position.z) > seen;
      const pose = u.act === 'fire' ? 1 : u.act === 'charge' ? 0.92 : u.act === 'melee' ? 0.9 : 0;
      for (let i = 0; i < f.n; i++) {
        const [tx, tz, h] = this.slot(sd, i), dx = tx - f.x[i], dz = tz - f.z[i], d = Math.hypot(dx, dz), st = Math.min(d, Math.max(cap, d * 0.02 * ds)); let v = 0;
        if (d > 0.04) { const k = d > 60 ? Math.min(1, st * 2 / d) : st / d; f.x[i] += dx * k; f.z[i] += dz * k; v = d * k / Math.max(ds, 1e-4); }
        f.v[i] += (v - f.v[i]) * Math.min(1, ds * 3); const go = f.v[i], wy = d > 2.5 && go > 0.5 ? Math.atan2(dz, dx) : h; f.yaw[i] += angDiff(f.yaw[i], wy) * Math.min(1, ds * 2.5);
        f.ph[i] += Math.min(ds, 0.12) * (cav ? 1.5 + go * 0.75 : 1.2 + go * 2.1); const amp = clamp(go * (cav ? 0.13 : 0.34), 0, cav ? 0.75 : 0.62) + (u.act === 'melee' ? 0.2 : 0);
        const kind = u.type === 'inf' ? (i % 5 === 2 ? 'pike' : 'inf') : cav ? 'cav' : 'gunner', k = kind + side; let ps = pose;
        if (u.type === 'inf' && u.act === 'fire') ps = kind === 'pike' ? 0.15 : i < u.ty.files * 2 ? 1 : 0; if (u.act === 'melee') ps += Math.sin(f.ph[i] * 2) * 0.35; if (cav && !pose) ps = -0.25; if (u.type === 'art') ps = u.act === 'fire' ? 0.5 + Math.sin(f.ph[i]) * 0.5 : 0.1; if (u.act === 'dig') ps = 0.7 + Math.sin(this.time * 1.4 + f.ph[i]) * 0.5; if (u.status === 'rout') ps = 0.6 + f.jx[i];
        put(K[k], k, f.x[i], w.groundY(f.x[i], f.z[i]), f.z[i], f.yaw[i], FIG, f.ph[i], amp, ps, cav ? -(1 + (i * 7 % 3)) : 1);
        if (cav && !far && go > 4 && Math.random() < ds * 0.12) this.fx.dust(f.x[i], w.groundY(f.x[i], f.z[i]) + 0.5, f.z[i], this.P.dust, 1.3);
      }
      if (u.type === 'art' && u.status !== 'dead') {
        const left = u.status === 'rout' ? 6 : Math.ceil(6 * u.men / u.men0), mv = u.act === 'march';
        for (let i = 0; i < 6; i++) {
          if (u.status !== 'rout') { const [x, z] = this.gunSlot(sd, i), dx = x - sd.gx[i], dz = z - sd.gz[i], d = Math.hypot(dx, dz), k = d > 0 ? Math.min(1, cap * 1.2 / d) : 0; sd.gx[i] += dx * k; sd.gz[i] += dz * k; }
          const [, , a] = this.gunSlot(sd, i), y = w.groundY(sd.gx[i], sd.gz[i]), ga = u.status === 'rout' ? sd.gunYaw ?? a : a; if (u.status !== 'rout') sd.gunYaw = a;
          put(K[`gun${side}`], `gun${side}`, sd.gx[i], y, sd.gz[i], mv ? ga + Math.PI : ga + (i >= left ? 0.7 : 0), FIG * 1.15, 0, 0, 0, 1);
          if (mv) { const x = sd.gx[i] + Math.cos(a) * 7, z = sd.gz[i] + Math.sin(a) * 7; put(K[`cav${side}`], `cav${side}`, x, w.groundY(x, z), z, a, FIG, this.time * 3 + i, 0.3, -0.25, -(1 + (i % 3))); }
        }
      }
      const fi = Math.min(f.n - 1, u.form === 'column' ? 1 : Math.floor(u.ty.files / 2)); sd.flag.visible = f.n > 0 && u.status !== 'dead';
      if (fi >= 0) { const p = sd.flag.position, x = f.x[fi], z = f.z[fi], y = w.groundY(x, z); const k = Math.min(1, ds * 2 + 0.05); if (Math.hypot(p.x - x, p.z - z) > 80) p.set(x, y, z); else p.set(lerp(p.x, x, k), lerp(p.y, y, k), lerp(p.z, z, k)); sd.flag.rotation.y = 0.35 + Math.sin(this.time * 0.05) * 0.2; sd.flag.scale.setScalar(clamp(this.v.d / 420, 0.85, 2.3)); }
    }
    for (const k in cnt) { const im = K[k]; im.count = cnt[k]; im.instanceMatrix.clearUpdateRanges(); im.instanceMatrix.addUpdateRange(0, cnt[k] * 16); im.instanceMatrix.needsUpdate = true; im.an.clearUpdateRanges(); im.an.addUpdateRange(0, cnt[k] * 4); im.an.needsUpdate = true; }
  }

  // Regissören söker upp det som händer
  direct(dr, mySide) {
    for (const [k, v] of this.heat) this.heat.set(k, v * Math.exp(-dr * 0.35));
    this.hold = (this.hold ?? 0) - dr; const alive = this.U.filter(s => s.u.status === 'ok' || s.u.status === 'rout');
    if (!alive.length) return; const score = s => { let v = 0; for (const o of alive) { const d = Math.hypot(o.u.x - s.u.x, o.u.z - s.u.z); if (d < 350) v += (this.heat.get(o.u.id) || 0) * (1 - d / 400); } return v; };
    let f = this.focus; const best = alive.reduce((a, s) => { const v = score(s); return v > a[1] ? [s, v] : a; }, [null, 0.4]);
    if (!f || !alive.includes(f) || (this.hold < 0 && (best[0] ? score(f) < best[1] * 0.6 : true))) { const mine = alive.filter(s => s.u.side === mySide && s.u.type !== 'art'); const mv = mine.filter(s => s.u.act !== 'idle'); f = this.focus = best[0] || (mv.length ? mv : mine.length ? mine : alive)[(Math.random() * (mv.length || mine.length || alive.length)) | 0]; this.hold = best[0] ? 11 : 14; this.act = !!best[0]; }
    const g = this.goal, k = 1 - Math.exp(-dr * 1.2); g.x += (f.u.x - g.x) * k; g.z += (f.u.z - g.z) * k; g.d += ((this.act ? 235 : 330) - g.d) * k * 0.5; g.pitch += ((this.act ? 0.3 : 0.36) - g.pitch) * k * 0.5; g.yaw += dr * 0.045;
  }
  heatOf() { let a = 0; for (const v of this.heat.values()) a = Math.max(a, v); return a; }
  frame(dr, ds) {
    this.time += ds; this.uT.value += dr;
    if (this.b) { this.works(); this.figures(ds); }
    const v = this.v, g = this.goal, k = 1 - Math.exp(-dr * 7), S = this.w.size;
    g.x = clamp(g.x, -100, S + 100); g.z = clamp(g.z, -100, S + 100); g.d = clamp(g.d, 28, S * 0.75); g.pitch = clamp(g.pitch, 0.06, 1.5);
    for (const a of ['x', 'z', 'yaw', 'pitch']) v[a] += (g[a] - v[a]) * k; v.d *= Math.exp(Math.log(g.d / v.d) * k);
    const gy = Math.max(0, this.w.height(v.x, v.z)); this.gy = this.gy == null ? gy : lerp(this.gy, gy, 1 - Math.exp(-dr * 4)); const c = this.cam, h = Math.cos(v.pitch) * v.d;
    const x = v.x + Math.sin(v.yaw) * h, z = v.z + Math.cos(v.yaw) * h; c.position.set(x, Math.max(this.gy + Math.sin(v.pitch) * v.d, Math.max(0, this.w.height(x, z)) + 5), z); c.lookAt(v.x, this.gy + 3, v.z);
    c.near = clamp(v.d * 0.02, 1, 20); c.updateProjectionMatrix(); this.dome.position.copy(c.position);
    const R = clamp(v.d * 1.1, 130, 900), q = this.sun.shadow.camera; if (Math.abs((this.sr || 0) - R) > this.sr * 0.12 || !this.sr) { this.sr = R; q.left = q.bottom = -R; q.right = q.top = R; q.near = 10; q.far = 4200; q.updateProjectionMatrix(); this.sun.shadow.normalBias = R / 500; }
    const tx = this.sr * 2 / 2048 * 8, sx = Math.round(v.x / tx) * tx, sz = Math.round(v.z / tx) * tx; this.sun.target.position.set(sx, this.gy, sz); this.sun.position.set(sx, this.gy, sz).addScaledVector(this.sunDir, 2000);
    this.fx.frame(ds, dr, this.Hh * this.pr / (2 * Math.tan(c.fov * Math.PI / 360))); this.r.render(this.s, c);
    // Sänk kvaliteten om datorn inte hinner med
    this.ft = lerp(this.ft ?? 16, dr * 1000, 0.05); this.fc = (this.fc || 0) + 1; if (this.fc > 90 && this.ft > 34 && !this.locked) { this.fc = 0; if (this.pr > 1) this.pr = Math.max(1, this.pr * 0.75); else if (this.r.shadowMap.enabled && this.sun.castShadow) this.sun.castShadow = false; else if (this.pr > 0.6) this.pr *= 0.8; this.resize(); }
  }
  project(x, y, z) { const p = new THREE.Vector3(x, y, z).project(this.cam); return p.z < 1 ? [(p.x + 1) / 2 * this.W, (1 - p.y) / 2 * this.Hh] : null; }
  pan(dx, dy) { const g = this.goal, k = g.d / this.Hh * 0.95, c = Math.cos(g.yaw), s = Math.sin(g.yaw), f = 1 / Math.max(0.35, Math.sin(g.pitch)); g.x -= (dx * c + dy * s * f) * k; g.z -= (-dx * s + dy * c * f) * k; }
}
const lerp3 = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
void TYPES;
