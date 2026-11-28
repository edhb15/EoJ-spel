// Instanced grass tufts around the player on lawns and in parks, swaying in the wind.
// Positions are hashed per world cell so the grass stays put while the player moves.
import * as THREE from 'three';
import { CLASS } from '../world/worldData.js';
import { hash2 } from '../core/util.js';

export class Grass {
  constructor(game) {
    this.g = game; this.N = game.Q.grass || 0;
    if (!this.N) return;
    this.R = this.N > 5000 ? 34 : 24;
    this.cell = Math.sqrt(Math.PI * this.R * this.R / this.N) * 0.9;
    const geo = new THREE.BufferGeometry();
    const P = [], U = [], Nn = [];
    for (let i = 0; i < 3; i++) {
      const a = i * Math.PI / 3, c = Math.cos(a) * 0.38, s = Math.sin(a) * 0.38;
      const quad = [[-c, 0, -s, 0, 0], [c, 0, s, 1, 0], [c, 0.5, s, 1, 1], [-c, 0, -s, 0, 0], [c, 0.5, s, 1, 1], [-c, 0.5, -s, 0, 1]];
      for (const [x, y, z, u, v] of quad) { P.push(x, y, z); U.push(u, v); Nn.push(0, 1, 0); }
    }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3));
    const mat = new THREE.MeshStandardMaterial({ map: game.tex.grassBlades, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.9 });
    mat.onBeforeCompile = sh => {
      sh.uniforms.uTime = { value: 0 }; this.shader = sh;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
vec4 gw = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
float sw = sin(uTime * 1.8 + gw.x * 0.35 + gw.z * 0.27) * 0.12 + sin(uTime * 4.0 + gw.x * 1.3) * 0.03;
transformed.x += sw * uv.y; transformed.z += sw * 0.5 * uv.y;`);
    };
    this.mesh = new THREE.InstancedMesh(geo, mat, this.N);
    this.mesh.receiveShadow = true; this.mesh.castShadow = false; this.mesh.frustumCulled = false; this.mesh.count = 0;
    this.mesh.setColorAt(0, new THREE.Color());
    game.scene.add(this.mesh);
    this.cx = 1e9; this.cz = 1e9;
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._s = new THREE.Vector3(); this._p = new THREE.Vector3(); this._c = new THREE.Color(); this._up = new THREE.Vector3(0, 1, 0);
  }
  update(px, pz, t, indoor) {
    if (!this.N) return;
    if (this.shader) this.shader.uniforms.uTime.value = t;
    this.mesh.visible = !indoor;
    if (Math.hypot(px - this.cx, pz - this.cz) < 5) return;
    this.cx = px; this.cz = pz;
    const W = this.g.world, c = this.cell, R = this.R;
    let n = 0;
    const i0 = Math.floor((px - R) / c), i1 = Math.floor((px + R) / c), k0 = Math.floor((pz - R) / c), k1 = Math.floor((pz + R) / c);
    for (let k = k0; k <= k1 && n < this.N; k++) for (let i = i0; i <= i1 && n < this.N; i++) {
      const x = (i + hash2(i, k)) * c, z = (k + hash2(k * 3, i)) * c;
      const d = Math.hypot(x - px, z - pz); if (d > R) continue;
      const cl = W.classAt(x, z); if (cl !== CLASS.LAWN && cl !== CLASS.PARK) continue;
      if (W.floorZoneAt(x, z)) continue;
      const h = hash2(i * 7, k * 5);
      if (cl === CLASS.PARK && h < 0.35) continue;
      const y = W.terrainHeight(x, z);
      const sc = 0.65 + h * 0.75;
      this._q.setFromAxisAngle(this._up, h * 6.283);
      this._m.compose(this._p.set(x, y - 0.03, z), this._q, this._s.set(sc, sc * (0.8 + hash2(i, k * 9) * 0.6), sc));
      this.mesh.setMatrixAt(n, this._m);
      const tone = 0.75 + h * 0.4; this._c.setRGB(tone * (cl === CLASS.PARK ? 0.85 : 1), tone, tone * 0.85);
      this.mesh.setColorAt(n, this._c);
      n++;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true; if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
