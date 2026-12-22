// Krutrök, mynningsflammor, damm och kanonkulor i en enda partikelpool.
import * as THREE from '../vendor/three.module.min.js';
const MAX = 3600;
export class Effects {
  constructor(scene, fogColor) {
    this.n = 0; this.p = Array.from({ length: MAX }, () => ({ life: 0 })); this.i = 0;
    const g = this.g = new THREE.BufferGeometry();
    this.pos = new Float32Array(MAX * 3); this.dat = new Float32Array(MAX * 4); this.col = new Float32Array(MAX * 3);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('dat', new THREE.BufferAttribute(this.dat, 4).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('col', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { h: { value: 800 }, fog: { value: new THREE.Color(fogColor) } },
      vertexShader: 'attribute vec4 dat;attribute vec3 col;varying vec4 v;varying vec3 c;varying float d;uniform float h;void main(){v=dat;c=col;vec4 m=modelViewMatrix*vec4(position,1.);d=-m.z;gl_Position=projectionMatrix*m;gl_PointSize=clamp(dat.x*h/max(d,1.),1.,420.);}',
      fragmentShader: `varying vec4 v;varying vec3 c;varying float d;uniform vec3 fog;
        void main(){vec2 p=gl_PointCoord-.5;float a=v.z,s=sin(a),k=cos(a);p=mat2(k,-s,s,k)*p;float r=length(p)*2.;
        float e=r+.16*sin(atan(p.y,p.x)*3.+a*5.)*r+.08*sin(atan(p.y,p.x)*7.-a*3.)*r;float A=v.y*smoothstep(1.,mix(.25,.8,v.w),e);if(A<.004)discard;
        vec3 q=c*(1.+.16*(-p.y-.1)*(1.-v.w));gl_FragColor=vec4(mix(q,fog,smoothstep(1500.,7000.,d)*(1.-v.w)),A);
        #include <colorspace_fragment>
        }`,
    });
    this.pts = new THREE.Points(g, this.m); this.pts.frustumCulled = false; this.pts.renderOrder = 5; scene.add(this.pts);
  }
  add(o) { const p = this.p[this.i]; this.i = (this.i + 1) % MAX; Object.assign(p, { vx: 0, vy: 0, vz: 0, g: 0, grow: 0, hard: 0, a: 0.5, delay: 0, r: 0.9, gg: 0.9, b: 0.88, rot: Math.random() * 6.3, real: false }, o); p.max = p.life; return p; }
  smoke(x, y, z, dx, dz, s = 1, delay = 0) {
    this.add({ x, y, z, vx: dx * 5 * s + 1.1, vz: dz * 5 * s + 0.4, vy: 0.5, size: 2.2 * s, grow: 0.62 * s, a: 0.62, life: 15 + Math.random() * 13, delay });
    this.add({ x, y, z, size: 2.6 * s, grow: 2, a: 1, life: 0.13, real: true, r: 1, gg: 0.72, b: 0.25, hard: 0.25, delay });
  }
  dust(x, y, z, c, s = 1) { this.add({ x, y, z, vx: (Math.random() - 0.5) * 2, vz: (Math.random() - 0.5) * 2, vy: 0.7, size: 1.6 * s, grow: 1.1 * s, a: 0.26, life: 4 + Math.random() * 3, r: c[0], gg: c[1], b: c[2] }); }
  impact(x, y, z, c, delay) { for (let i = 0; i < 5; i++) this.add({ x, y, z, vx: (Math.random() - 0.5) * 5, vz: (Math.random() - 0.5) * 5, vy: 4 + Math.random() * 6, g: 6, size: 1.4, grow: 1.5, a: 0.75, life: 2.6, r: c[0], gg: c[1], b: c[2], delay }); }
  ball(x, y, z, tx, ty, tz, delay) { const d = Math.hypot(tx - x, tz - z), T = d / 260; this.add({ x, y, z, vx: (tx - x) / T, vz: (tz - z) / T, vy: (ty - y) / T + 4.9 * T, g: 9.8, size: 1.1, hard: 1, a: 1, life: T, r: 0.05, gg: 0.05, b: 0.06, delay }); return T; }
  frame(ds, dr, h) {
    let n = 0;
    for (const p of this.p) {
      if (p.life <= 0) continue;
      if (p.delay > 0) { p.delay -= ds; continue; }
      const dt = p.real ? dr : ds; p.life -= dt; if (p.life <= 0) continue;
      const drag = p.g || p.hard === 1 ? 1 : Math.exp(-dt * 0.55); p.vy -= p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vx = (p.vx - 1) * drag + 1; if (p.g) p.vx = p.vx; p.vz *= drag; p.vy *= p.g ? 1 : Math.exp(-dt * 0.12); p.size += p.grow * dt;
      const t = p.life / p.max, k = n * 4, j = n * 3;
      this.pos[j] = p.x; this.pos[j + 1] = p.y; this.pos[j + 2] = p.z; this.col[j] = p.r; this.col[j + 1] = p.gg; this.col[j + 2] = p.b;
      this.dat[k] = p.size; this.dat[k + 1] = p.hard ? p.a : p.a * Math.min(1, t * 1.6) * Math.min(1, (1 - t) * 14 + 0.3); this.dat[k + 2] = p.rot; this.dat[k + 3] = p.hard; n++;
    }
    this.g.setDrawRange(0, n); for (const a of ['position', 'dat', 'col']) { const q = this.g.attributes[a]; q.clearUpdateRanges(); q.addUpdateRange(0, n * q.itemSize); q.needsUpdate = true; } this.m.uniforms.h.value = h;
  }
}
