// Streams terrain chunks around the player and renders water surfaces.
import * as THREE from 'three';

const CHUNK_CELLS = 64; // 64 * 2 m = 128 m

export class Terrain {
  constructor(world, scene, tex, Q) {
    this.world = world; this.scene = scene;
    this.chunks = new Map();
    this.viewDist = Q.viewDist; this.Q = Q;
    this.nChunks = Math.ceil((world.NV - 1) / CHUNK_CELLS);
    this.group = new THREE.Group(); scene.add(this.group);
    // class weights texture: R lawn, G park/forest, B water/shore, A building
    const NC = world.NC; const data = new Uint8Array(NC * NC * 4);
    for (let i = 0; i < NC * NC; i++) {
      const c = world.cls[i];
      data[i * 4] = c === 1 ? 255 : 0; data[i * 4 + 1] = c === 2 ? 255 : 0;
      data[i * 4 + 2] = c === 3 ? 255 : 0; data[i * 4 + 3] = c === 4 ? 255 : 0;
    }
    this.classTex = new THREE.DataTexture(data, NC, NC, THREE.RGBAFormat);
    this.classTex.magFilter = THREE.LinearFilter; this.classTex.minFilter = THREE.LinearFilter;
    this.classTex.needsUpdate = true;
    // distance (m) from every 2 m cell to the nearest building wall -> sidewalks, curbs, contact shadows
    const dist = new Float32Array(NC * NC).fill(1e9);
    for (let i = 0; i < NC * NC; i++) if (world.cls[i] === 4) dist[i] = 0;
    const D1 = 2, D2 = 2 * Math.SQRT2;
    for (let k = 0; k < NC; k++) for (let i = 0; i < NC; i++) { const j = k * NC + i; let d = dist[j];
      if (i > 0) d = Math.min(d, dist[j - 1] + D1);
      if (k > 0) { d = Math.min(d, dist[j - NC] + D1); if (i > 0) d = Math.min(d, dist[j - NC - 1] + D2); if (i < NC - 1) d = Math.min(d, dist[j - NC + 1] + D2); }
      dist[j] = d; }
    for (let k = NC - 1; k >= 0; k--) for (let i = NC - 1; i >= 0; i--) { const j = k * NC + i; let d = dist[j];
      if (i < NC - 1) d = Math.min(d, dist[j + 1] + D1);
      if (k < NC - 1) { d = Math.min(d, dist[j + NC] + D1); if (i < NC - 1) d = Math.min(d, dist[j + NC + 1] + D2); if (i > 0) d = Math.min(d, dist[j + NC - 1] + D2); }
      dist[j] = d; }
    const d8 = new Uint8Array(NC * NC);
    for (let i = 0; i < NC * NC; i++) d8[i] = Math.min(255, Math.round((dist[i] + 1) * 8)); // cell centre -> wall face ~1 m
    this.distTex = new THREE.DataTexture(d8, NC, NC, THREE.RedFormat);
    this.distTex.magFilter = THREE.LinearFilter; this.distTex.minFilter = THREE.LinearFilter; this.distTex.needsUpdate = true;
    this.material = makeTerrainMaterial(tex, this.classTex, this.distTex, world);
    this.buildWater(tex);
  }

  buildWater() {
    const w = this.world.water;
    const pos = new Float32Array(w.length);
    for (let i = 0; i < w.length; i += 9) { // flip winding (mirrored coordinate system)
      pos.set(w.subarray(i, i + 3), i); pos.set(w.subarray(i + 6, i + 9), i + 3); pos.set(w.subarray(i + 3, i + 6), i + 6);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.computeVertexNormals();
    // animated ripple normal map
    const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
    const x = c.getContext('2d'), img = x.createImageData(S, S);
    const h = new Float32Array(S * S);
    for (let k = 0; k < 40; k++) {
      const fx = (1 + (k % 7)) * 2 * Math.PI / S, fy = (1 + ((k * 3) % 5)) * 2 * Math.PI / S, ph = k * 1.7, a = 1 / (1 + k * 0.15);
      for (let yy = 0; yy < S; yy++) for (let xx = 0; xx < S; xx++) h[yy * S + xx] += Math.sin(xx * fx * (k % 2 ? 1 : -1) + yy * fy + ph) * a;
    }
    for (let yy = 0; yy < S; yy++) for (let xx = 0; xx < S; xx++) {
      const dx = h[yy * S + (xx + 1) % S] - h[yy * S + (xx + S - 1) % S];
      const dy = h[((yy + 1) % S) * S + xx] - h[((yy + S - 1) % S) * S + xx];
      const o = (yy * S + xx) * 4;
      img.data[o] = 128 + dx * 20; img.data[o + 1] = 128 + dy * 20; img.data[o + 2] = 255; img.data[o + 3] = 255;
    }
    x.putImageData(img, 0, 0);
    const nt = new THREE.CanvasTexture(c); nt.wrapS = nt.wrapT = THREE.RepeatWrapping; nt.repeat.set(1, 1);
    this.waterNormal = nt;
    this.waterMat = new THREE.MeshStandardMaterial({
      color: 0x0b1a20, roughness: 0.05, metalness: 0.55, normalMap: nt, normalScale: new THREE.Vector2(0.45, 0.45),
      transparent: true, opacity: 0.94, envMapIntensity: 2.2,
    });
    // world-space UVs for the ripples
    const uv = new Float32Array((pos.length / 3) * 2);
    for (let i = 0; i < pos.length / 3; i++) { uv[i * 2] = pos[i * 3] / 22; uv[i * 2 + 1] = pos[i * 3 + 2] / 22; }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    this.water = new THREE.Mesh(g, this.waterMat);
    this.water.receiveShadow = true;
    this.scene.add(this.water);
  }

  buildChunk(ci, ck, st = 1) {
    const W = this.world, N = W.NV, G = W.G * st, H = W.height;
    const i0 = ci * CHUNK_CELLS, k0 = ck * CHUNK_CELLS;
    const i1 = Math.min(N - 1, i0 + CHUNK_CELLS), k1 = Math.min(N - 1, k0 + CHUNK_CELLS);
    const w = Math.floor((i1 - i0) / st) + 1, h = Math.floor((k1 - k0) / st) + 1;
    const pos = new Float32Array(w * h * 3), nor = new Float32Array(w * h * 3);
    const hAt = (i, k) => H[Math.min(N - 1, Math.max(0, k)) * N + Math.min(N - 1, Math.max(0, i))];
    for (let k = 0; k < h; k++) for (let i = 0; i < w; i++) {
      const gi = i0 + i * st, gk = k0 + k * st, o = (k * w + i) * 3;
      pos[o] = -W.half + gi * W.G; pos[o + 1] = hAt(gi, gk) - (st > 1 ? 0.15 : 0); pos[o + 2] = -W.half + gk * W.G;
      const nx = hAt(gi - 1, gk) - hAt(gi + 1, gk), nz = hAt(gi, gk - 1) - hAt(gi, gk + 1), ny = 2 * W.G;
      const L = Math.hypot(nx, ny, nz); nor[o] = nx / L; nor[o + 1] = ny / L; nor[o + 2] = nz / L;
    }
    const idx = new Uint32Array((w - 1) * (h - 1) * 6); let n = 0;
    for (let k = 0; k < h - 1; k++) for (let i = 0; i < w - 1; i++) {
      const a = k * w + i, b = a + 1, c = a + w, d = c + 1;
      idx[n++] = a; idx[n++] = c; idx[n++] = b; idx[n++] = b; idx[n++] = c; idx[n++] = d;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    const m = new THREE.Mesh(g, this.material);
    m.receiveShadow = true; m.castShadow = !!this.Q.cornices && st === 1; m.userData.st = st;
    return m;
  }

  rebuildArea(x0, z0, x1, z1) { // after terrain edits (hospital plaza)
    for (const [key, m] of this.chunks) {
      const bb = m.geometry.boundingBox;
      if (bb.max.x < x0 || bb.min.x > x1 || bb.max.z < z0 || bb.min.z > z1) continue;
      this.group.remove(m); m.geometry.dispose(); this.chunks.delete(key);
    }
  }

  update(px, pz, maxBuild = 2) {
    const W = this.world, cs = CHUNK_CELLS * W.G;
    const vd = this.viewDist;
    const cands = [];
    for (let ck = 0; ck < this.nChunks; ck++) for (let ci = 0; ci < this.nChunks; ci++) {
      const cx = -W.half + (ci + 0.5) * cs, cz = -W.half + (ck + 0.5) * cs;
      const d = Math.hypot(cx - px, cz - pz);
      const key = ck * 1000 + ci;
      const have = this.chunks.get(key);
      const st = this.Q.name === 'Mobil' || d > 220 ? 2 : 1;
      if (d < vd + cs * 0.75) { if (!have || have.userData.st > st) cands.push([d, ci, ck, key, st]); }
      else if (have && d > vd + cs * 1.5) { this.group.remove(have); have.geometry.dispose(); this.chunks.delete(key); }
    }
    cands.sort((a, b) => a[0] - b[0]);
    for (let i = 0; i < Math.min(maxBuild, cands.length); i++) {
      const [, ci, ck, key, st] = cands[i];
      const old = this.chunks.get(key); if (old) { this.group.remove(old); old.geometry.dispose(); }
      const m = this.buildChunk(ci, ck, st); this.group.add(m); this.chunks.set(key, m);
    }
    return cands.length;
  }
  tick(t) { this.waterNormal.offset.set(t * 0.012, t * 0.007); }
}

function makeTerrainMaterial(tex, classTex, distTex, world) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0 });
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, {
      tAsphalt: { value: tex.asphalt }, tGrass: { value: tex.grass }, tForest: { value: tex.forest }, tRock: { value: tex.rock }, tPaving: { value: tex.paving },
      tAsphaltN: { value: tex.asphaltN }, tGrassN: { value: tex.grassN }, tForestN: { value: tex.forestN }, tRockN: { value: tex.rockN }, tPavingN: { value: tex.pavingN },
      tClass: { value: classTex }, tDist: { value: distTex }, uHalf: { value: world.half }, uSize: { value: world.size }, uWet: { value: 0 },
    });
    mat.userData.shader = sh;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying vec3 vWNorm;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWPos = (modelMatrix * vec4(transformed,1.0)).xyz; vWNorm = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vWPos; varying vec3 vWNorm;
uniform sampler2D tAsphalt, tGrass, tForest, tRock, tPaving, tAsphaltN, tGrassN, tForestN, tRockN, tPavingN, tClass, tDist;
uniform float uHalf, uSize, uWet;
float hn(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(hn(i),hn(i+vec2(1,0)),f.x), mix(hn(i+vec2(0,1)),hn(i+vec2(1,1)),f.x), f.y); }
float distAt(vec2 xz){ return texture2D(tDist, (xz + uHalf) / uSize).r * 31.875 - 1.0; }`)
      .replace('#include <map_fragment>', `
vec2 cuv = (vWPos.xz + uHalf) / uSize;
vec4 cw = texture2D(tClass, cuv);
float dW = distAt(vWPos.xz);
vec2 tuv = vWPos.xz * 0.11;
float big = vn(vWPos.xz * 0.02);
float urban = clamp(1.0 - cw.r - cw.g - cw.b, 0.0, 1.0);
// sidewalk (paving slabs) next to facades, granite curb, gutter, then asphalt
float side = 1.0 - smoothstep(3.15, 3.25, dW);
float curb = smoothstep(3.15, 3.25, dW) * (1.0 - smoothstep(3.5, 3.6, dW));
float gutter = smoothstep(3.5, 3.6, dW) * (1.0 - smoothstep(3.9, 4.1, dW));
vec3 cAsph = mix(texture2D(tAsphalt, tuv).rgb, texture2D(tAsphalt, tuv * 0.31 + 0.37).rgb, 0.4) * (0.86 + 0.28 * big);
vec3 cPave = texture2D(tPaving, vWPos.xz / 2.4).rgb * (0.9 + 0.2 * big);
vec3 cCurb = vec3(0.42, 0.41, 0.4) * (0.85 + 0.3 * vn(vWPos.xz * 3.0));
vec3 cUrban = mix(cAsph, cPave, side);
cUrban = mix(cUrban, cCurb, curb);
cUrban *= 1.0 - gutter * 0.28;
cUrban *= mix(0.62, 1.0, smoothstep(0.0, 1.3, dW)); // contact shadow at wall bases
vec3 cGrass = mix(texture2D(tGrass, tuv * 0.9).rgb, texture2D(tGrass, tuv * 0.23).rgb, 0.5) * (0.8 + 0.4 * big);
vec3 cForest = mix(texture2D(tForest, tuv * 0.7).rgb, texture2D(tForest, tuv * 0.19).rgb, 0.5);
vec3 cRock = texture2D(tRock, tuv * 0.45).rgb;
vec3 col = cUrban * urban + cGrass * cw.r + cForest * cw.g + cAsph * 0.6 * cw.b;
float slope = 1.0 - clamp(vWNorm.y, 0.0, 1.0);
float rockiness = smoothstep(0.18, 0.42, slope + (vn(vWPos.xz * 0.05) - 0.5) * 0.25 * (cw.g + cw.r));
rockiness = max(rockiness * (1.0 - urban * 0.6), cw.g * smoothstep(0.62, 0.75, vn(vWPos.xz * 0.035 + 7.0)) * 0.9);
col = mix(col, cRock, rockiness);
// rain: darker, puddles in dips of the road
float puddle = uWet * urban * (1.0 - side) * smoothstep(0.58, 0.68, vn(vWPos.xz * 0.12) * 0.7 + vn(vWPos.xz * 0.6) * 0.3);
col *= mix(1.0, 0.55, uWet * urban);
col *= 1.0 - puddle * 0.35;
diffuseColor.rgb *= col;
// blended tangent-space normal (terrain is mostly horizontal: T = +X, B = +Z)
vec3 nA = texture2D(tAsphaltN, tuv).xyz * 2.0 - 1.0;
vec3 nP = texture2D(tPavingN, vWPos.xz / 2.4).xyz * 2.0 - 1.0;
vec3 nG = texture2D(tGrassN, tuv * 0.9).xyz * 2.0 - 1.0;
vec3 nF = texture2D(tForestN, tuv * 0.7).xyz * 2.0 - 1.0;
vec3 nR = texture2D(tRockN, tuv * 0.45).xyz * 2.0 - 1.0;
vec3 nT = mix(mix(nA, nP, side), vec3(0, 0, 1), curb) * urban + nG * cw.r + nF * cw.g + nA * cw.b;
nT = mix(nT, nR, rockiness);
nT = mix(nT, vec3(0.0, 0.0, 1.0), puddle);
// curb edge bevel: tilt toward the road
vec2 dg = vec2(distAt(vWPos.xz + vec2(0.5, 0.0)) - distAt(vWPos.xz - vec2(0.5, 0.0)), distAt(vWPos.xz + vec2(0.0, 0.5)) - distAt(vWPos.xz - vec2(0.0, 0.5)));
float bevel = urban * smoothstep(3.42, 3.5, dW) * (1.0 - smoothstep(3.5, 3.62, dW));
vec3 nWorld = normalize(vWNorm + vec3(nT.x, 0.0, -nT.y) * 0.55 + vec3(dg.x, 0.0, dg.y) * bevel * 1.5);
float terrRough = mix(0.92, 0.88, side) - curb * 0.1;
terrRough = mix(terrRough, 0.28, uWet * urban); terrRough = mix(terrRough, 0.04, puddle);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = terrRough;`)
      .replace('#include <normal_fragment_maps>', `normal = normalize((viewMatrix * vec4(nWorld, 0.0)).xyz);`);
  };
  return mat;
}
