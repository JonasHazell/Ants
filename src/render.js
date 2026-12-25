import * as THREE from 'three';
import { OrbitControls } from '../vendor/OrbitControls.js';
import { GRID, CELL, HALF, WORLD_R, NEST_R, FOODS, FUME_R } from './sim.js';
import { makeRng } from './brain.js';
import { antGeometry, spiderGeometry, walkerMesh } from './models.js';

export const SCENT_COLORS = ['#4aa8ff', '#ff5aa5', '#c6ee48']; // dofttyp -1, 0 och 1
const HOME_CAM = [-27, 40, 54];
const MAX_ANTS = 420;
const MAX_CORPSES = 80;
const MAX_ENEMIES = 40;
const CRUMBS = 46; // synliga matbitar per hög
const MAX_CRUMBS = CRUMBS * 40;
// Utseende för matsorterna i sim.js, i samma ordning.
export const FOOD = [
  { color: '#6b2f7d', s: [0.42, 0.42, 0.42] }, // blåbär
  { color: '#e3a53a', s: [0.5, 0.26, 0.3] }, // frön
  { color: '#f1ebdf', s: [0.36, 0.32, 0.36] }, // socker
  { color: '#7a6a80', s: [0.42, 0.28, 0.3] }, // fälld fiende
  { color: '#e0301e', s: [0.5, 0.3, 0.5] }, // flugsvamp
  { color: '#2fc4b2', s: [0.4, 0.4, 0.4] }, // giftbete
  { color: '#8fce1c', s: [0.52, 0.24, 0.52] }, // giftsav
];
const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Markens höjd: mjuka gupp, en stack med krater kring boet och kullar utanför världen. */
export function groundHeight(x, z) {
  const d = Math.hypot(x, z);
  const bumps = Math.sin(x * 0.13 + 1) * Math.cos(z * 0.11) * 0.55 + Math.sin(x * 0.31 + z * 0.23) * 0.16;
  const mound = 2.6 * (1 - smooth(1.4, 9, d)) - 1.3 * (1 - smooth(0.3, 1.9, d));
  const rim = smooth(WORLD_R, WORLD_R + 45, d) * (9 + 5 * Math.sin(x * 0.05) * Math.cos(z * 0.06 + 1));
  return bumps * smooth(4, 14, d) + mound + rim;
}

export class View {
  constructor(canvas, reducedMotion) {
    this.still = reducedMotion;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.4;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog('#b08a72', 150, 420);
    this.camera = new THREE.PerspectiveCamera(45, 1, 0.5, 1400);
    this.camera.position.set(...HOME_CAM);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.maxPolarAngle = 1.45;
    this.controls.minDistance = 4;
    this.controls.maxDistance = 520;
    this.time = 0;
    this.follow = false;
    this.wind = { value: 0 };
    this.o = new THREE.Object3D();
    this.o.rotation.order = 'YXZ';
    this.c = new THREE.Color();

    this._light();
    this._ground();
    this._plants();
    this._creatures();
    this._scents();
    this.resize();
  }

  _light() {
    this.hemi = new THREE.HemisphereLight('#a9b9cf', '#4a3626', 1.25);
    this.scene.add(this.hemi);
    this.sunDir = new THREE.Vector3();
    const sun = this.sun = new THREE.DirectionalLight('#ffc58a', 3.1);
    sun.position.set(-55, 48, -30);
    sun.castShadow = true;
    sun.shadow.mapSize.set(4096, 4096);
    const c = sun.shadow.camera;
    c.near = 1; c.far = 420;
    sun.shadow.normalBias = 0.05;
    sun.shadow.bias = -0.0005;
    this.scene.add(sun, sun.target);
    this.skyU = { low: { value: new THREE.Color() }, high: { value: new THREE.Color() } };
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(900, 24, 12),
      new THREE.ShaderMaterial({
        uniforms: this.skyU, side: THREE.BackSide, depthWrite: false, fog: false,
        vertexShader: 'varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `varying vec3 p; uniform vec3 low, high; void main(){
          float h = clamp(p.y * 1.6, 0.0, 1.0);
          vec3 c = mix(low, high, pow(h, 0.6));
          gl_FragColor = vec4(c, 1.0); }`,
      }),
    );
    this.scene.add(sky);
  }

  _ground() {
    const g = new THREE.PlaneGeometry(500, 500, 330, 330).rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    const col = new Float32Array(p.count * 3);
    const rng = makeRng(5);
    // Tätt rutnät i världen, glest utanför: marken når då bortom synhåll.
    const far = (v) => Math.sign(v) * (Math.abs(v) + Math.max(0, Math.abs(v) - 150) * 5);
    const soil = new THREE.Color('#4c3727'), moss = new THREE.Color('#4a5a2b'), sand = new THREE.Color('#94683f');
    for (let i = 0; i < p.count; i++) {
      const x = far(p.getX(i)), z = far(p.getZ(i)), d = Math.hypot(x, z);
      p.setXYZ(i, x, groundHeight(x, z), z);
      // Brusiga fläckar i tre vridna skalor, så att mönstret inte upprepar sig.
      const n = Math.sin(x * 0.043 + Math.sin(z * 0.061 + 1) * 2.1) * Math.sin(z * 0.037 - x * 0.019 + 2)
        + 0.6 * Math.sin(x * 0.11 + z * 0.083 + Math.sin(z * 0.17) * 1.4) * Math.sin(z * 0.131 - x * 0.071)
        + 0.3 * Math.sin(x * 0.29 - z * 0.21) * Math.sin(z * 0.33 + x * 0.13) + (rng() - 0.5) * 0.5;
      this.c.copy(soil).lerp(moss, smooth(0, 0.9, n) * 0.75 + smooth(WORLD_R - 3, WORLD_R + 8, d) * 0.6);
      this.c.lerp(sand, 1 - smooth(4, 11 + n * 2, d)).multiplyScalar(0.85 + rng() * 0.3);
      this.c.toArray(col, i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    this.ground = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
    this.ground.receiveShadow = true;
    this.scene.add(this.ground);
    const hole = new THREE.Mesh(new THREE.CircleGeometry(1.05, 24).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#120b07' }));
    hole.position.y = groundHeight(0, 0) + 0.25;
    this.scene.add(hole);
  }

  _instances(geo, mat, items, shadow = true) {
    const m = new THREE.InstancedMesh(geo, mat, items.length);
    items.forEach((it, i) => {
      this.o.position.set(it.x, it.y ?? groundHeight(it.x, it.z), it.z);
      this.o.rotation.set(it.rx ?? 0, it.ry ?? 0, it.rz ?? 0);
      this.o.scale.set(...(it.s ?? [1, 1, 1]));
      this.o.updateMatrix();
      m.setMatrixAt(i, this.o.matrix);
      if (it.color) m.setColorAt(i, this.c.set(it.color));
    });
    m.castShadow = shadow;
    m.receiveShadow = true;
    this.scene.add(m);
    return m;
  }

  _plants() {
    const rng = makeRng(11);
    const ring = (min, max) => {
      const a = rng() * Math.PI * 2, r = Math.sqrt(min * min + rng() * (max * max - min * min));
      return { x: Math.cos(a) * r, z: Math.sin(a) * r };
    };
    // Grässtrån: ett böjt, avsmalnande blad som vajar i toppen.
    const blade = new THREE.PlaneGeometry(0.34, 1, 1, 5).translate(0, 0.5, 0);
    const bp = blade.attributes.position;
    for (let i = 0; i < bp.count; i++) {
      const y = bp.getY(i);
      bp.setX(i, bp.getX(i) * (1 - y * 0.92));
      bp.setZ(i, y * y * 0.35);
    }
    blade.computeVertexNormals();
    const grassMat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.8 });
    grassMat.onBeforeCompile = (s) => {
      s.uniforms.uWind = this.wind;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uWind;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          transformed.z += sin(uWind * 1.3 + instanceMatrix[3].x * 0.3 + instanceMatrix[3].z * 0.2) * position.y * position.y * 0.09;`);
    };
    const greens = ['#5d7a2e', '#7c9436', '#46662f', '#94993f'];
    const grass = [];
    const tuft = (p, n, lo, hi, spread) => {
      for (let i = 0; i < n; i++) {
        const h = lo + rng() * (hi - lo);
        grass.push({
          x: p.x + (rng() - 0.5) * spread, z: p.z + (rng() - 0.5) * spread,
          ry: rng() * 6.3, rx: (rng() - 0.5) * 0.4, s: [0.6 + h * 0.12, h, h], color: greens[Math.floor(rng() * 4)],
        });
      }
    };
    for (let i = 0; i < 380; i++) tuft(ring(13, WORLD_R - 2), 5, 0.8, 2.2, 0.9);
    for (let i = 0; i < 800; i++) tuft(ring(WORLD_R + 1, WORLD_R + 42), 9, 3, 10, 3.5);
    this._instances(blade, grassMat, grass, false);

    // Svampar i utkanten
    const stem = [], cap = [], dots = [];
    for (let i = 0; i < 38; i++) {
      const p = ring(WORLD_R + 2, WORLD_R + 22);
      const h = 3.5 + rng() * 6, y = groundHeight(p.x, p.z), w = h * 0.55;
      stem.push({ ...p, y: y + h / 2, s: [h * 0.11, h, h * 0.11] });
      cap.push({ ...p, y: y + h * 0.93, s: [w, h * 0.42, w], color: rng() < 0.6 ? '#b5482f' : '#b88a52' });
      for (let k = 0; k < 9; k++) {
        const a = rng() * 6.3, t = 0.2 + rng() * 1.1;
        dots.push({
          x: p.x + Math.cos(a) * Math.sin(t) * w, z: p.z + Math.sin(a) * Math.sin(t) * w,
          y: y + h * 0.93 + Math.cos(t) * h * 0.42, s: [w * 0.09, w * 0.06, w * 0.09],
        });
      }
    }
    const pale = new THREE.MeshStandardMaterial({ color: '#e6d8bf', roughness: 0.9 });
    this._instances(new THREE.CylinderGeometry(0.8, 1.2, 1, 12), pale, stem);
    this._instances(new THREE.SphereGeometry(1, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshStandardMaterial({ roughness: 0.55, side: THREE.DoubleSide }), cap);
    this._instances(new THREE.SphereGeometry(1, 8, 6), pale, dots, false);

    // Grus, och barr som stacken är byggd av
    const grit = [];
    for (let i = 0; i < 4500; i++) {
      const s = 0.06 + rng() * 0.18;
      grit.push({ ...ring(3, WORLD_R + 5), s: [s, s * 0.7, s], ry: rng() * 6, color: ['#7b6a58', '#9c8466', '#5b4a3c'][i % 3] });
    }
    this._instances(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true }), grit, false);
    const needles = [];
    for (let i = 0; i < 620; i++) {
      const p = ring(1.7, 7.5);
      needles.push({
        ...p, y: groundHeight(p.x, p.z) + 0.04, ry: rng() * 6.3, rz: Math.PI / 2 + (rng() - 0.5) * 0.35,
        s: [0.045, 0.7 + rng() * 1.1, 0.045], color: ['#8d5c30', '#b17c45', '#6b4425'][i % 3],
      });
    }
    this._instances(new THREE.CylinderGeometry(1, 0.6, 1, 4), new THREE.MeshStandardMaterial({ roughness: 1 }), needles, false);
  }

  _creatures() {
    this.ants = walkerMesh(antGeometry(), MAX_ANTS + MAX_CORPSES, 0.22);
    this.enemies = walkerMesh(spiderGeometry(), MAX_ENEMIES, 0.3);
    const dyn = (geo, mat, n) => {
      const m = new THREE.InstancedMesh(geo, mat, n);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.setColorAt(0, this.c.set('#fff'));
      m.count = 0;
      m.frustumCulled = false;
      this.scene.add(m);
      return m;
    };
    const foodMat = new THREE.MeshStandardMaterial({ roughness: 0.4 });
    this.crumbs = dyn(new THREE.SphereGeometry(1, 10, 8), foodMat, MAX_CRUMBS);
    this.crumbs.castShadow = true;
    this.carried = dyn(new THREE.SphereGeometry(1, 10, 8), foodMat, MAX_ANTS);
    this.bars = dyn(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ depthTest: false, transparent: true, fog: false }), MAX_ENEMIES * 2);
    this.bars.renderOrder = 5;
    this.scene.add(this.ants, this.enemies);
    // Yngel, drottning och fläckarna under giftiga högar
    this.brood = dyn(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshStandardMaterial({ roughness: 0.45 }), 80);
    this.brood.castShadow = true;
    const stainMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.32, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
    this.stains = dyn(new THREE.RingGeometry(0.05, 1, 40, 5).rotateX(-Math.PI / 2), stainMat, 60);
    this.queen = new THREE.Mesh(antGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35 }));
    this.queen.scale.setScalar(2.1);
    this.queen.position.set(0.2, groundHeight(0, 0) + 0.3, 0);
    this.queen.castShadow = true;
    this.scene.add(this.queen);
    this.marker = new THREE.Mesh(new THREE.RingGeometry(1.35, 1.55, 40).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#fff4dc', transparent: true, opacity: 0.9, depthTest: false }));
    this.marker.renderOrder = 4;
    this.scene.add(this.marker);
  }

  /** Doftpartiklar. De läser doftfältet direkt, så det som syns är exakt det myrorna luktar. */
  _scents() {
    this.scentData = new Uint8Array(GRID * GRID * 4);
    this.scentTex = new THREE.DataTexture(this.scentData, GRID, GRID);
    this.scentTex.magFilter = this.scentTex.minFilter = THREE.LinearFilter;
    const rng = makeRng(3);
    const pos = [], info = [];
    const PER_CELL = 7;
    for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
      const cx = (i + 0.5) * CELL - HALF, cz = (j + 0.5) * CELL - HALF;
      if (Math.hypot(cx, cz) > WORLD_R + 1) continue;
      for (let k = 0; k < PER_CELL; k++) {
        const x = cx + (rng() - 0.5) * CELL, z = cz + (rng() - 0.5) * CELL;
        pos.push(x, groundHeight(x, z), z);
        info.push((k + rng()) / PER_CELL, rng());
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aInfo', new THREE.Float32BufferAttribute(info, 2)); // tröskel, slump
    this.scentU = {
      uField: { value: this.scentTex }, uTime: { value: 0 }, uScale: { value: 1 }, uOn: { value: 1 },
      uColors: { value: SCENT_COLORS.map((h) => new THREE.Color(h)) },
    };
    const m = new THREE.ShaderMaterial({
      uniforms: this.scentU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `
        uniform sampler2D uField; uniform float uTime, uScale, uOn; uniform vec3 uColors[3];
        attribute vec2 aInfo; varying vec4 vCol;
        void main() {
          vec2 f = texture2D(uField, position.xz / ${(GRID * CELL).toFixed(1)} + 0.5).rg;
          float v = f.r * f.r * uOn;
          float type = clamp(f.g / max(f.r, 0.004), 0.0, 1.0); // 0..1 motsvarar typ -1..1
          vec3 col = type < 0.5 ? mix(uColors[0], uColors[1], type * 2.0) : mix(uColors[1], uColors[2], type * 2.0 - 1.0);
          // Fler partiklar tänds ju starkare doften är.
          float lit = smoothstep(aInfo.x * 0.75, aInfo.x * 0.75 + 0.12, v);
          float t = fract(uTime * (0.12 + aInfo.y * 0.12) + aInfo.y * 7.0);
          vec3 p = position;
          p.y += 0.15 + t * (0.7 + v * 1.3);
          p.x += sin(uTime * 0.7 + aInfo.y * 40.0) * 0.25;
          p.z += cos(uTime * 0.6 + aInfo.y * 60.0) * 0.25;
          vCol = vec4(col, lit * sin(t * 3.1416) * (0.35 + v * 0.55));
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = lit > 0.001 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0);
          gl_PointSize = clamp(uScale * (0.24 + v * 0.4) / -mv.z, 1.5, 60.0);
        }`,
      fragmentShader: `
        varying vec4 vCol;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float a = smoothstep(1.0, 0.0, d);
          gl_FragColor = vec4(vCol.rgb, a * a * vCol.a);
        }`,
    });
    const pts = new THREE.Points(g, m);
    pts.frustumCulled = false;
    pts.renderOrder = 3;
    this.scene.add(pts);
  }

  /** Kallas när en ny värld skapas: stenarna hör till världen. */
  setWorld(world) {
    this.world = world;
    if (this.rocks) { this.scene.remove(this.rocks); this.rocks.dispose(); }
    if (!this.rockGeo) {
      const g = new THREE.IcosahedronGeometry(1, 3);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const k = 1 + 0.1 * Math.sin(x * 4 + 1) * Math.cos(z * 3) + 0.07 * Math.sin(y * 6 + x * 3);
        p.setXYZ(i, x * k, y * k * 0.75, z * k);
      }
      g.computeVertexNormals();
      this.rockGeo = g;
      this.rockMat = new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true });
    }
    this.rocks = this._instances(this.rockGeo, this.rockMat, world.rocks.map((r, i) => ({
      x: r.x, z: r.z, y: groundHeight(r.x, r.z) + r.r * 0.25, ry: r.spin, s: [r.r, r.r, r.r],
      color: ['#8a8178', '#776d66', '#9a8d7c'][i % 3],
    })));
  }

  resize() {
    const c = this.renderer.domElement;
    const w = c.clientWidth, h = c.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = w < h ? 60 : 45;
    // På breda skärmar ligger panelerna över kanterna: centrera i ytan mellan dem.
    this.free = w > 1080 ? w - 672 : w;
    if (w > 1080) this.camera.setViewOffset(w, h, 72, 0, w, h);
    else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
    this.scentU.uScale.value = this.renderer.domElement.height / Math.tan((this.camera.fov * Math.PI) / 360) / 2;
  }

  /** Solens gång, månljus om natten, och himlens färger. */
  _daylight(w) {
    const { light } = w;
    const { c } = this;
    const dusk = 1 - Math.abs(light - 0.5) * 2; // 1 i gryning och skymning
    const night = light < 0.02;
    // Solen går från öster till väster; på natten står månen stilla.
    const day = Math.max(0, Math.min(1, (w.dayPhase - 0.2) / 0.6));
    const az = night ? 2.6 : Math.PI * (0.15 + day * 1.1);
    const up = night ? 0.85 : 0.3 + 0.65 * light;
    this.sunDir.set(Math.cos(az), up, -Math.sin(az)).normalize();
    this.sun.color.set('#8fb2ff').lerp(c.set('#ff9a52'), Math.min(1, light * 4)).lerp(c.set('#fff0d8'), light * light);
    this.sun.intensity = night ? 2.2 : 1.8 + 1.7 * light + (light < 0.1 ? 0.4 * (1 - light * 10) : 0);
    this.hemi.intensity = 1.9 - 0.4 * light;
    this.hemi.color.set('#6f8fd6').lerp(c.set('#c4d2e2'), light);
    this.skyU.low.value.set('#1b2440').lerp(c.set('#b9c9cf'), light).lerp(c.set('#d98a5c'), dusk * 0.8);
    this.skyU.high.value.set('#0b1024').lerp(c.set('#5f8fc4'), light).lerp(c.set('#5a4a6e'), dusk * 0.5);
    this.scene.fog.color.copy(this.skyU.low.value);
  }

  /** Skuggorna täcker området man tittar på, inte hela världen. */
  _aimSun() {
    const t = this.controls.target;
    const half = this.camera.position.distanceTo(t) > 110 ? 145 : 65;
    const x = half > 100 ? 0 : Math.round(t.x / 8) * 8, z = half > 100 ? 0 : Math.round(t.z / 8) * 8;
    this.sun.target.position.set(x, 0, z);
    this.sun.position.copy(this.sunDir).multiplyScalar(195).add(this.sun.target.position);
    const c = this.sun.shadow.camera;
    if (c.right !== half) {
      c.left = c.bottom = -half;
      c.right = c.top = half;
      c.updateProjectionMatrix();
    }
  }

  /** Växlar mellan hela världen rakt uppifrån och boet på nära håll. */
  overview(on) {
    this.controls.target.set(0, 0, 0);
    const fit = (WORLD_R + 6) / Math.tan((this.camera.fov * Math.PI) / 360) / Math.min(1, this.free / this.renderer.domElement.clientHeight);
    if (on) this.camera.position.set(0, Math.min(fit, 519), 1);
    else this.camera.position.set(...HOME_CAM);
  }

  /** Markpunkten under en skärmposition, eller null. */
  pick(clientX, clientY) {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, 1 - ((clientY - r.top) / r.height) * 2), this.camera);
    return ray.intersectObject(this.ground)[0] ?? null;
  }

  // Simuleringen går i 30 steg/s; mjuka upp läget så att bilden flyter.
  _glide(o, k) {
    if (o.rx === undefined) { o.rx = o.x; o.rz = o.z; o.rd = o.dir; }
    o.rx += (o.x - o.rx) * k;
    o.rz += (o.z - o.rz) * k;
    o.rd += Math.atan2(Math.sin(o.dir - o.rd), Math.cos(o.dir - o.rd)) * k;
  }

  _place(mesh, i, a, len, scale) {
    const c = Math.cos(a.rd), s = Math.sin(a.rd);
    const front = groundHeight(a.rx + c * len, a.rz + s * len);
    const back = groundHeight(a.rx - c * len, a.rz - s * len);
    this.o.position.set(a.rx, (front + back) / 2, a.rz);
    this.o.rotation.set(0, -a.rd, Math.atan2(front - back, len * 2));
    this.o.scale.setScalar(scale);
    this.o.updateMatrix();
    mesh.setMatrixAt(i, this.o.matrix);
  }

  frame(dt, speed, selected) {
    const w = this.world;
    this.time += dt;
    this.scentU.uTime.value = this.still ? 0 : this.time;
    this.wind.value = this.still ? 0 : this.time;

    const k = 1 - Math.exp(-dt * 18 * Math.max(1, speed));
    const { o, c } = this;
    const v = new THREE.Vector3();

    // På långt håll ritas djuren större, annars syns de inte.
    const big = Math.max(1, Math.min(2.4, this.camera.position.distanceTo(this.controls.target) / 130));
    let nc = 0;
    const na = Math.min(w.ants.length, MAX_ANTS);
    const walk = this.ants.geometry.attributes.aWalk;
    for (let i = 0; i < na; i++) {
      const a = w.ants[i];
      this._glide(a, k);
      this._place(this.ants, i, a, 0.6, big);
      walk.array[i] = a.walked * 5;
      if (a.biting) c.setRGB(2.4, 1.1, 0.9);
      else {
        // Nykläckta är ljusa, gamla mörka, förgiftade gröna.
        const old = a.age / a.life, pale = Math.max(0, 1 - old * 6);
        c.setRGB(1.05 + pale * 1.1, 1.05 + pale * 1.6, 1.05 + pale * 1.3).multiplyScalar(1 - old * 0.45);
        if (a.poisoned && a.health < 1) c.setRGB(0.5, 2.1, 0.5);
      }
      this.ants.setColorAt(i, c);
      if (a.carry) {
        const f = FOOD[a.kind];
        v.set(1.05, 0.5, 0).applyMatrix4(o.matrix);
        o.position.copy(v);
        o.scale.set(...f.s).multiplyScalar(0.8 * big);
        o.updateMatrix();
        this.carried.setMatrixAt(nc, o.matrix);
        this.carried.setColorAt(nc++, c.set(f.color));
      }
    }
    // Döda myror ligger kvar en stund, på rygg.
    let nd = 0;
    for (const d of w.corpses) {
      if (nd === MAX_CORPSES) break;
      const fade = Math.min(1, d.left / 4);
      o.position.set(d.x, groundHeight(d.x, d.z) + 0.55 * big * fade, d.z);
      o.rotation.set(Math.PI, d.dir, 0);
      o.scale.setScalar(big * fade);
      o.updateMatrix();
      walk.array[na + nd] = 0;
      this.ants.setMatrixAt(na + nd, o.matrix);
      this.ants.setColorAt(na + nd++, d.cause === 'poisoned' ? c.setRGB(0.4, 1.3, 0.4) : c.setScalar(0.4));
    }
    this.ants.count = na + nd;
    this.carried.count = nc;
    walk.needsUpdate = true;

    const ne = Math.min(w.enemies.length, MAX_ENEMIES);
    const ew = this.enemies.geometry.attributes.aWalk;
    let nb = 0;
    for (let i = 0; i < ne; i++) {
      const e = w.enemies[i];
      this._glide(e, k);
      this._place(this.enemies, i, e, 1.2, big);
      ew.array[i] = e.walked * 2.6;
      this.enemies.setColorAt(i, e.hurt > 0 ? c.setRGB(2.6, 1.2, 1.1) : c.set('#fff'));
      if (e.hp < e.maxHp) {
        for (const [frac, col, h] of [[1, '#2a1512', 0.34], [Math.max(0, e.hp / e.maxHp), '#ff5470', 0.2]]) {
          o.position.set(e.rx, groundHeight(e.rx, e.rz) + 3, e.rz);
          o.quaternion.copy(this.camera.quaternion);
          o.scale.set((h > 0.3 ? 2.9 : 2.7) * frac, h, 1);
          o.updateMatrix();
          this.bars.setMatrixAt(nb, o.matrix);
          this.bars.setColorAt(nb++, c.set(col));
        }
      }
    }
    this.enemies.count = ne;
    this.bars.count = nb;
    ew.needsUpdate = true;

    let n = 0;
    for (const p of w.piles) {
      const f = FOOD[p.kind];
      const show = Math.max(1, Math.ceil((p.amount / p.max) * CRUMBS * Math.min(1, p.max / 70)));
      const size = 0.75 + 0.25 * Math.min(1, p.max / 80);
      for (let i = 0; i < show && n < MAX_CRUMBS; i++) {
        // Solrosmönster i en kupol: första biten ligger överst i mitten.
        const r = p.r * Math.sqrt(i / show), ang = i * 2.4 + p.spin;
        const x = p.x + Math.cos(ang) * r, z = p.z + Math.sin(ang) * r;
        o.position.set(x, groundHeight(x, z) + 0.2 + (1 - i / show) * p.r * 0.65, z);
        o.rotation.set(0, ang * 3, 0);
        o.scale.set(...f.s).multiplyScalar(size);
        o.updateMatrix();
        this.crumbs.setMatrixAt(n, o.matrix);
        c.set(f.color).multiplyScalar(0.8 + ((i * 7) % 5) * 0.09);
        this.crumbs.setColorAt(n++, c);
      }
    }
    this.crumbs.count = n;

    let ns = 0;
    for (const p of w.piles) {
      const f = FOODS[p.kind];
      if (!f.poison || ns === 60) continue;
      const r = p.r + (f.poison === 'ångor' ? FUME_R : 1.1);
      o.position.set(p.x, groundHeight(p.x, p.z) + 0.22, p.z);
      o.rotation.set(0, 0, 0);
      o.scale.set(r, 1, r);
      o.updateMatrix();
      this.stains.setMatrixAt(ns, o.matrix);
      this.stains.setColorAt(ns++, c.set(FOOD[p.kind].color));
    }
    this.stains.count = ns;

    let nq = 0;
    for (const b of w.brood) {
      if (nq === 80) break;
      const g = Math.min(1, Math.max(0, (b.age - 12) / 24)); // ägg till fullvuxen larv
      const pupa = b.age > 36;
      const s = 0.16 + 0.2 * g;
      o.position.set(b.x, groundHeight(b.x, b.z) + s * 0.8, b.z);
      o.rotation.set(0, b.id * 2.4, 0);
      o.scale.set(s * 1.6, s, s);
      o.updateMatrix();
      this.brood.setMatrixAt(nq, o.matrix);
      this.brood.setColorAt(nq++, c.set(pupa ? '#d9b98a' : '#f7f1e4'));
    }
    this.brood.count = nq;
    for (const m of [this.ants, this.carried, this.enemies, this.crumbs, this.bars, this.stains, this.brood]) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }

    // Röd: roten ur styrkan (ger precision åt svag doft). Grön: samma gånger typen omräknad till 0..1.
    for (let i = 0; i < w.scent.length; i++) {
      const m = w.scent[i];
      const v = Math.sqrt(m / (m + 1)) * 255;
      this.scentData[i * 4] = v;
      this.scentData[i * 4 + 1] = m > 0 ? v * (w.scentSum[i] / m + 1) * 0.5 : 0;
    }
    this.scentTex.needsUpdate = true;

    this.marker.visible = !!selected;
    this.marker.scale.setScalar(big * big);
    if (selected && selected.rx !== undefined) {
      const y = groundHeight(selected.rx, selected.rz);
      this.marker.position.set(selected.rx, y + 0.15, selected.rz);
      if (this.follow) {
        v.set(selected.rx, y + 0.4, selected.rz).sub(this.controls.target).multiplyScalar(1 - Math.exp(-dt * 6));
        this.controls.target.add(v);
        this.camera.position.add(v);
      }
    }
    this.controls.update();
    const floor = groundHeight(this.camera.position.x, this.camera.position.z) + 0.8;
    if (this.camera.position.y < floor) this.camera.position.y = floor;
    const dist = this.camera.position.distanceTo(this.controls.target);
    this.scene.fog.near = 90 + dist;
    this.scene.fog.far = 330 + dist;
    this._daylight(w);
    this._aimSun();
    this.renderer.render(this.scene, this.camera);
  }
}
