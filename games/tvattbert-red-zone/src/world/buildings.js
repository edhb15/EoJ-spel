// Builds the building meshes from the STL footprints: roofs with rooftop details, textured
// walls with reflective windows and normal maps, cornices and string courses.
import * as THREE from 'three';
import { seeded, hash2 } from '../core/util.js';
import { ZONES } from './locations.js';

const TILE = 250;
const PALETTE = [
  [0.95, 0.86, 0.70], [0.92, 0.80, 0.62], [0.85, 0.74, 0.62], [0.97, 0.94, 0.86], [0.80, 0.84, 0.80],
  [0.92, 0.78, 0.70], [0.78, 0.78, 0.76], [0.98, 0.9, 0.78], [0.86, 0.9, 0.95], [0.75, 0.70, 0.66],
];

export class Buildings {
  constructor(world, scene, tex, Q = {}) {
    this.world = world; this.scene = scene; this.Q = Q;
    const rng = seeded(99);
    for (const b of world.buildings) {
      const h = b.roof - b.base - 1;
      b.style = h > 14 && b.area > 400 ? (rng() < 0.6 ? 2 : 0) : h < 9 && b.area < 500 ? (rng() < 0.6 ? 3 : 0) : rng() < 0.3 ? 1 : rng() < 0.75 ? 0 : 2;
      if (b.area < 40) b.style = 2;
      b.tint = PALETTE[(rng() * PALETTE.length) | 0];
      b.burnt = rng() < 0.07 && !ZONES.some(zn => zn.type === 'safe' && Math.hypot(zn.x - b.cx, zn.z - b.cz) < zn.r + 80);
      b.collapsed = !b.burnt && h > 8 && b.area < 1500 && rng() < 0.035;
      if (b.collapsed) b.roof = b.base + 1 + h * (0.35 + rng() * 0.25);
    }
    this.wallMat = makeFacadeMaterial(tex);
    this.roofMat = new THREE.MeshStandardMaterial({ map: tex.roof, normalMap: tex.roofN, roughness: 0.92, vertexColors: true });
    this.trimMat = new THREE.MeshStandardMaterial({ map: tex.concrete, normalMap: tex.concreteN, roughness: 0.85, vertexColors: true });
    this.group = new THREE.Group(); scene.add(this.group);
    this.build();
  }

  build() {
    for (const c of [...this.group.children]) { this.group.remove(c); c.geometry.dispose(); }
    const W = this.world, tiles = new Map();
    for (const b of W.buildings) {
      if (b.removed) continue;
      const key = Math.floor((b.cx + W.half) / TILE) * 100 + Math.floor((b.cz + W.half) / TILE);
      if (!tiles.has(key)) tiles.set(key, []);
      tiles.get(key).push(b);
    }
    for (const list of tiles.values()) {
      const walls = { pos: [], nor: [], uv: [], col: [], sty: [] };
      const roofs = { pos: [], nor: [], uv: [], col: [] };
      const trims = { pos: [], nor: [], uv: [], col: [] };
      for (const b of list) this.addBuilding(b, walls, roofs, trims);
      this.group.add(makeMesh(walls, this.wallMat, true));
      this.group.add(makeMesh(roofs, this.roofMat, false));
      if (trims.pos.length) this.group.add(makeMesh(trims, this.trimMat, false));
    }
  }

  addBuilding(b, walls, roofs, trims) {
    const v = b.verts, t = b.tris, e = b.edges, Q = this.Q;
    const dim = b.burnt ? 0.5 : 1;
    const [r, g, bl] = b.tint;
    const roofC = b.burnt ? [0.2, 0.2, 0.2] : [0.75 + hash2(b.id, 1) * 0.25, 0.75, 0.74];
    for (let i = 0; i < t.length; i += 3) {
      for (const j of [t[i], t[i + 2], t[i + 1]]) {
        const x = v[j * 2], z = v[j * 2 + 1];
        roofs.pos.push(x, b.roof, z); roofs.nor.push(0, 1, 0); roofs.uv.push(x * 0.12, z * 0.12); roofs.col.push(...roofC);
      }
    }
    const floorH = 3.1, base0 = b.base + 1, height = b.roof - base0;
    const trimC = b.burnt ? [0.22, 0.21, 0.2] : [Math.min(1, r * 1.08), Math.min(1, g * 1.08), Math.min(1, bl * 1.08)];
    const ornate = !b.collapsed && (b.style === 0 || b.style === 1) && height > 6;
    for (let i = 0; i < e.length; i += 2) {
      const ax = v[e[i] * 2], az = v[e[i] * 2 + 1], bx = v[e[i + 1] * 2], bz = v[e[i + 1] * 2 + 1];
      const len = Math.hypot(bx - ax, bz - az); if (len < 0.05) continue;
      let nx = -(bz - az) / len, nz = (bx - ax) / len;
      if (pointInBuilding(b, (ax + bx) / 2 + nx * 0.2, (az + bz) / 2 + nz * 0.2)) { nx = -nx; nz = -nz; }
      const modules = Math.max(1, Math.round(len / 3.6));
      const y0 = b.base, y1 = b.roof;
      const v0 = (y0 - base0) / floorH, v1 = (y1 - base0) / floorH;
      const A0 = [ax, y0, az], B0 = [bx, y0, bz], B1 = [bx, y1, bz], A1 = [ax, y1, az];
      const shade = 0.88 + hash2(b.id, i) * 0.12;
      quad(walls, A0, B0, B1, A1, nx, nz, [0, v0], [modules, v0], [modules, v1], [0, v1], [r * dim * shade, g * dim * shade, bl * dim * shade]);
      const sty = b.style + (b.burnt ? 10 : 0) + (b.id % 97) / 100;
      for (let q = 0; q < 6; q++) walls.sty.push(sty);
      // cornice along the roof edge + string course above the ground floor
      if (Q.cornices && !b.collapsed && height > 3 && len > 0.6) {
        const o = ornate ? 0.38 : 0.18, hgt = ornate ? 0.55 : 0.3;
        ledge(trims, ax, az, bx, bz, nx, nz, y1 - hgt, y1 + 0.08, o, trimC);
        if (ornate && height > 7) ledge(trims, ax, az, bx, bz, nx, nz, base0 + floorH - 0.12, base0 + floorH + 0.14, 0.14, trimC);
      }
    }
    if (Q.roofDetail && !b.collapsed && b.area > 120) this.roofDetails(b, roofs);
  }
  roofDetails(b, roofs) {
    const rng = seeded(b.id * 7 + 3);
    const n = Math.min(5, 1 + Math.floor(b.area / 500));
    for (let k = 0; k < n; k++) {
      for (let tries = 0; tries < 8; tries++) {
        const x = b.x0 + rng() * (b.x1 - b.x0), z = b.z0 + rng() * (b.z1 - b.z0);
        if (![[0, 0], [1.8, 0], [-1.8, 0], [0, 1.8], [0, -1.8]].every(([dx, dz]) => pointInBuilding(b, x + dx, z + dz))) continue;
        const kind = rng();
        const c = b.burnt ? [0.18, 0.18, 0.18] : kind < 0.45 ? [0.62, 0.64, 0.66] : kind < 0.75 ? [0.55, 0.5, 0.46] : [0.45, 0.32, 0.26];
        if (kind < 0.45) box(roofs, x, b.roof, z, 1.4, 1.0, 2.0, c, rng() * 3);           // ventilation unit
        else if (kind < 0.75) box(roofs, x, b.roof, z, 3.0, 2.6, 3.2, c, rng() * 3);      // stair housing
        else { box(roofs, x, b.roof, z, 0.7, 1.6, 0.7, c, 0); box(roofs, x, b.roof + 1.6, z, 0.85, 0.12, 0.85, [0.3, 0.3, 0.3], 0); } // chimney
        break;
      }
    }
  }
  buildingAt(x, z) {
    for (const b of this.world.buildings) {
      if (b.removed || x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) continue;
      if (pointInBuilding(b, x, z)) return b;
    }
    return null;
  }
}

// wall quad with an outward normal (winding chosen so the face points outward)
function quad(d, A0, B0, B1, A1, nx, nz, uA0, uB0, uB1, uA1, col) {
  const ux = B0[0] - A0[0], uz = B0[2] - A0[2];
  const ok = -uz * nx + ux * nz > 0;
  const P = ok ? [A0, B0, B1, A0, B1, A1] : [A0, B1, B0, A0, A1, B1];
  const U = ok ? [uA0, uB0, uB1, uA0, uB1, uA1] : [uA0, uB1, uB0, uA0, uA1, uB1];
  for (let q = 0; q < 6; q++) { d.pos.push(...P[q]); d.nor.push(nx, 0, nz); d.uv.push(...U[q]); d.col.push(...col); }
}
// protruding ledge: front face, top and bottom faces
function ledge(d, ax, az, bx, bz, nx, nz, ya, yb, o, col) {
  const ex = 0.12 * (bx - ax) / Math.hypot(bx - ax, bz - az), ez = 0.12 * (bz - az) / Math.hypot(bx - ax, bz - az);
  const fx0 = ax - ex + nx * o, fz0 = az - ez + nz * o, fx1 = bx + ex + nx * o, fz1 = bz + ez + nz * o;
  const L = Math.hypot(bx - ax, bz - az);
  quad(d, [fx0, ya, fz0], [fx1, ya, fz1], [fx1, yb, fz1], [fx0, yb, fz0], nx, nz, [0, 0], [L / 3, 0], [L / 3, 0.2], [0, 0.2], col);
  // top (normal up) and bottom (normal down)
  const top = [[ax, yb, az], [bx, yb, bz], [fx1, yb, fz1], [fx0, yb, fz0]], bot = [[ax, ya, az], [bx, ya, bz], [fx1, ya, fz1], [fx0, ya, fz0]];
  const cross = (p, q, r) => ((q[2] - p[2]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[2] - p[2]));
  const up = cross(top[0], top[1], top[2]) > 0;
  const tri = (pts, idx, ny) => { for (const i of idx) { d.pos.push(...pts[i]); d.nor.push(0, ny, 0); d.uv.push(pts[i][0] / 3, pts[i][2] / 3); d.col.push(col[0] * 0.95, col[1] * 0.95, col[2] * 0.95); } };
  tri(top, up ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2], 1);
  tri(bot, up ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3], -1);
}
function box(d, x, y, z, w, h, dp, col, rot) {
  const g = new THREE.BoxGeometry(w, h, dp); g.rotateY(rot); g.translate(x, y + h / 2, z);
  const p = g.attributes.position, n = g.attributes.normal, ix = g.index.array;
  for (const i of ix) { d.pos.push(p.getX(i), p.getY(i), p.getZ(i)); d.nor.push(n.getX(i), n.getY(i), n.getZ(i)); d.uv.push((p.getX(i) + p.getZ(i)) * 0.25, p.getY(i) * 0.25); d.col.push(...col); }
  g.dispose();
}

export function pointInBuilding(b, x, z) {
  if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) return false;
  const v = b.verts, t = b.tris;
  for (let i = 0; i < t.length; i += 3) {
    const ax = v[t[i] * 2], az = v[t[i] * 2 + 1], bx = v[t[i + 1] * 2], bz = v[t[i + 1] * 2 + 1], cx = v[t[i + 2] * 2], cz = v[t[i + 2] * 2 + 1];
    const d1 = (x - bx) * (az - bz) - (ax - bx) * (z - bz);
    const d2 = (x - cx) * (bz - cz) - (bx - cx) * (z - cz);
    const d3 = (x - ax) * (cz - az) - (cx - ax) * (z - az);
    const neg = d1 < 0 || d2 < 0 || d3 < 0, pos = d1 > 0 || d2 > 0 || d3 > 0;
    if (!(neg && pos)) return true;
  }
  return false;
}

function makeMesh(d, mat, styled) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(d.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(d.nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(d.uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(d.col, 3));
  if (styled) g.setAttribute('aStyle', new THREE.Float32BufferAttribute(d.sty, 1));
  g.computeBoundingSphere();
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

function makeFacadeMaterial(tex) {
  const mat = new THREE.MeshStandardMaterial({ map: tex.facade, normalMap: tex.facadeN, normalScale: new THREE.Vector2(1.2, 1.2), vertexColors: true, roughness: 0.86, metalness: 0.0,
    emissive: 0xffffff, emissiveMap: tex.facadeEmissive, emissiveIntensity: 1, envMapIntensity: 1.6 });
  mat.onBeforeCompile = sh => {
    sh.uniforms.uNight = { value: 0 }; sh.uniforms.uTime = { value: 0 };
    mat.userData.shader = sh;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aStyle; varying float vStyle; varying vec2 vCell;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvStyle = aStyle; vCell = uv;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying float vStyle; varying vec2 vCell; uniform float uNight; uniform float uTime;
float h21(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
vec2 atlasUV(vec2 cell, float st){ float fl = floor(cell.y); vec2 f = fract(cell);
  float row = fl < 1.0 ? 0.0 : 0.5; return vec2((st + f.x) * 0.25, row + f.y * 0.5); }`)
      .replace('#include <map_fragment>', `
float stRaw = floor(vStyle); float burnt = step(9.5, stRaw); float st = mod(stRaw, 10.0);
vec2 auv = atlasUV(vCell, st);
vec2 gx = dFdx(vCell) * vec2(0.25, 0.5), gy = dFdy(vCell) * vec2(0.25, 0.5);
vec4 texel = textureGrad(map, auv, gx, gy);
float bid = fract(vStyle) * 100.0;
float cellId = h21(floor(vCell) + bid * 13.0);
vec4 em = textureGrad(emissiveMap, auv, gx, gy);
float broken = step(0.8, cellId);
float glass = em.r * (1.0 - broken) * (1.0 - burnt);
texel.rgb = mix(texel.rgb, texel.rgb * 0.2, em.r * broken);
// stone plinth band at street level
float plinth = 1.0 - smoothstep(0.24, 0.27, vCell.y);
texel.rgb = mix(texel.rgb, vec3(0.36, 0.34, 0.32), plinth * 0.7);
float soot = burnt * clamp(smoothstep(0.35, 0.0, abs(fract(vCell.x) - 0.5) - 0.05) * (0.4 + 0.6 * fract(vCell.y)) + 0.25 * sin(vCell.x * 0.7 + vCell.y * 0.9), 0.0, 1.0);
texel.rgb *= mix(1.0, 0.25, soot);
// grime gathers near the ground
texel.rgb *= mix(0.78, 1.0, smoothstep(0.0, 1.2, vCell.y));
diffuseColor *= texel;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.06, 0.07), glass * 0.65);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, 0.05, glass);`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
metalnessFactor = mix(metalnessFactor, 0.85, glass);`)
      .replace('#include <normal_fragment_maps>', `
vec3 mapN = textureGrad(normalMap, auv, gx, gy).xyz * 2.0 - 1.0; mapN.xy *= normalScale;
normal = normalize(tbn * mapN);`)
      .replace('#include <emissivemap_fragment>', `
float lit = step(0.975, cellId) * step(1.0, floor(vCell.y)) * (1.0 - burnt);
float flick = 0.75 + 0.25 * sin(uTime * 7.0 + bid * 3.0 + floor(vCell.x) * 2.1);
totalEmissiveRadiance = vec3(1.0, 0.62, 0.3) * em.r * lit * uNight * flick * 3.4;`);
  };
  return mat;
}
