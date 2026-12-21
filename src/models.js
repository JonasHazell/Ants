// Procedurella modeller: små byggklossar som slås ihop till en geometri per djurart.
import * as THREE from 'three';

/** Slår ihop delar [{geo, color, leg}] till en geometri med vertexfärger och benattribut. */
function merge(parts) {
  const pos = [], nor = [], col = [], leg = [];
  const c = new THREE.Color();
  for (const p of parts) {
    const g = p.geo.index ? p.geo.toNonIndexed() : p.geo;
    const P = g.attributes.position;
    const N = g.attributes.normal;
    c.set(p.color);
    for (let i = 0; i < P.count; i++) {
      pos.push(P.getX(i), P.getY(i), P.getZ(i));
      nor.push(N.getX(i), N.getY(i), N.getZ(i));
      col.push(c.r, c.g, c.b);
      // aLeg = (fas i gångcykeln, hur långt ut på benet punkten sitter)
      leg.push(p.phase ?? 0, p.hip ? Math.hypot(P.getX(i) - p.hip[0], P.getZ(i) - p.hip[2]) / p.len : 0);
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.setAttribute('aLeg', new THREE.Float32BufferAttribute(leg, 2));
  return out;
}

const blob = (x, y, z, sx, sy, sz, detail = 12) =>
  new THREE.SphereGeometry(1, detail, Math.round(detail * 0.7)).scale(sx, sy, sz).translate(x, y, z);

function tube(a, b, r0, r1) {
  const A = new THREE.Vector3(...a);
  const d = new THREE.Vector3(...b).sub(A);
  const g = new THREE.CylinderGeometry(r1, r0, d.length(), 5, 1);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
  return g.translate(A.x + d.x / 2, A.y + d.y / 2, A.z + d.z / 2);
}

function legs(parts, specs, color, r) {
  specs.forEach(({ hip, knee, foot }, i) => {
    for (const s of [1, -1]) {
      const m = (p) => [p[0], p[1], p[2] * s];
      const h = m(hip);
      const base = {
        color, hip: h, len: Math.hypot(foot[0] - hip[0], foot[2] - hip[2]),
        phase: (i % 2 === 0) === (s > 0) ? 0 : Math.PI, // tripodgång: varannat ben i takt
      };
      parts.push({ ...base, geo: tube(h, m(knee), r, r * 0.8) });
      parts.push({ ...base, geo: tube(m(knee), m(foot), r * 0.8, r * 0.4) });
    }
  });
}

// Alla modeller tittar mot +X.
export function antGeometry() {
  const body = '#a3441f', dark = '#5a2413';
  const p = [
    { geo: blob(-0.62, 0.42, 0, 0.42, 0.28, 0.29), color: dark },
    { geo: blob(-0.2, 0.36, 0, 0.09, 0.1, 0.09, 8), color: body },
    { geo: blob(0.06, 0.4, 0, 0.27, 0.17, 0.16), color: body },
    { geo: blob(0.5, 0.45, 0, 0.23, 0.18, 0.21), color: body },
    { geo: blob(0.58, 0.52, 0.17, 0.05, 0.06, 0.04, 6), color: '#120a08' },
    { geo: blob(0.58, 0.52, -0.17, 0.05, 0.06, 0.04, 6), color: '#120a08' },
  ];
  for (const s of [1, -1]) {
    p.push({ geo: tube([0.62, 0.55, 0.08 * s], [0.82, 0.8, 0.24 * s], 0.025, 0.02), color: dark });
    p.push({ geo: tube([0.82, 0.8, 0.24 * s], [1.18, 0.66, 0.36 * s], 0.02, 0.025), color: dark });
    p.push({ geo: tube([0.66, 0.38, 0.1 * s], [0.86, 0.34, 0.03 * s], 0.04, 0.015), color: dark });
  }
  legs(p, [
    { hip: [0.18, 0.36, 0.1], knee: [0.42, 0.62, 0.42], foot: [0.68, 0, 0.66] },
    { hip: [0.05, 0.36, 0.12], knee: [0.05, 0.64, 0.5], foot: [0.03, 0, 0.84] },
    { hip: [-0.08, 0.36, 0.1], knee: [-0.35, 0.64, 0.45], foot: [-0.72, 0, 0.76] },
  ], dark, 0.035);
  return merge(p);
}

export function spiderGeometry() {
  const body = '#3b3440', mark = '#d9b45b';
  const p = [
    { geo: blob(-0.95, 0.95, 0, 0.95, 0.75, 0.8, 16), color: body },
    { geo: blob(-1.0, 1.52, 0, 0.5, 0.2, 0.14, 8), color: mark },
    { geo: blob(-0.95, 1.5, 0, 0.13, 0.21, 0.42, 8), color: mark },
    { geo: blob(0.25, 0.8, 0, 0.52, 0.38, 0.45), color: body },
  ];
  for (const s of [1, -1]) {
    p.push({ geo: blob(0.68, 0.98, 0.13 * s, 0.09, 0.09, 0.09, 8), color: '#ffd9a0' });
    p.push({ geo: blob(0.62, 0.95, 0.31 * s, 0.06, 0.06, 0.06, 6), color: '#ffd9a0' });
    p.push({ geo: tube([0.66, 0.68, 0.14 * s], [0.95, 0.28, 0.08 * s], 0.1, 0.02), color: mark });
  }
  legs(p, [
    { hip: [0.45, 0.8, 0.3], knee: [1.1, 1.65, 0.95], foot: [1.95, 0, 1.35] },
    { hip: [0.25, 0.8, 0.35], knee: [0.55, 1.75, 1.3], foot: [0.95, 0, 2.15] },
    { hip: [0.05, 0.8, 0.35], knee: [-0.3, 1.75, 1.35], foot: [-0.6, 0, 2.2] },
    { hip: [-0.1, 0.8, 0.3], knee: [-0.9, 1.65, 1.15], foot: [-1.8, 0, 1.75] },
  ], '#4d4350', 0.085);
  return merge(p);
}

/** InstancedMesh vars ben rör sig efter hur långt varje djur har gått. */
export function walkerMesh(geometry, count, stride) {
  geometry.setAttribute('aWalk', new THREE.InstancedBufferAttribute(new Float32Array(count), 1));
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42 });
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aLeg;\nattribute float aWalk;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float gait = aWalk + aLeg.x;
        transformed.x += sin(gait) * aLeg.y * ${stride.toFixed(3)};
        transformed.y += max(0.0, cos(gait)) * aLeg.y * ${(stride * 0.8).toFixed(3)};`);
  };
  const m = new THREE.InstancedMesh(geometry, mat, count);
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  m.count = 0;
  m.frustumCulled = false;
  m.castShadow = true;
  return m;
}
