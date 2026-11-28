// Drivable vehicles: enter/exit, arcade physics on the STL terrain, collisions, running over
// zombies, fuel and damage, chase/driver camera, engine audio.
import * as THREE from 'three';
import { VEH, vehicleGeo, makeBuckets, bucketsToMeshes } from '../world/props.js';
import { F } from '../world/collision.js';
import { clamp, lerp, rand, wrapAngle, chance } from '../core/util.js';
import { roll } from './loot.js';
import { ST } from '../ai/zombies.js';

const SPEC = {
  car: { max: 36, accel: 8.5, brake: 20, rev: 8, steer: 0.6, wb: 2.7, hp: 100, grip: 7 },
  police: { max: 42, accel: 10.5, brake: 22, rev: 8, steer: 0.6, wb: 2.85, hp: 120, grip: 7.5 },
  ambulance: { max: 31, accel: 7, brake: 17, rev: 7, steer: 0.55, wb: 3.4, hp: 150, grip: 6.5 },
  military: { max: 25, accel: 6, brake: 15, rev: 6, steer: 0.5, wb: 4.5, hp: 420, grip: 8, armored: true },
};
const LABEL = { car: 'bilen', police: 'polisbilen', ambulance: 'ambulansen', military: 'militärfordonet' };

function wheelSpots(type) {
  const V = VEH[type], W = V.W;
  if (type === 'military') { const a = []; for (let i = 0; i < 4; i++) for (const sd of [-1, 1]) a.push([sd * (W / 2 - 0.05), -V.L * 0.36 + i * V.L * 0.24, 0.52, 0.36, i >= 2]); return a; }
  const r = type === 'ambulance' ? 0.38 : 0.34, k = type === 'ambulance' ? 0.3 : 0.31;
  return [[W / 2 - 0.12, V.L * k, r, 0.24, true], [-W / 2 + 0.12, V.L * k, r, 0.24, true], [W / 2 - 0.12, -V.L * k, r, 0.24, false], [-W / 2 + 0.12, -V.L * k, r, 0.24, false]];
}

export class Vehicles {
  constructor(game) {
    this.g = game; this.list = [];
    this.tire = new THREE.MeshStandardMaterial({ color: 0x161616, roughness: 0.9 });
    this.rimMat = game.propMats.chrome;
    for (const c of game.props.drivable) {
      const S = SPEC[c.type]; if (!S) continue;
      const car = Object.assign(c, { hp: S.hp, maxHp: S.hp, speed: 0, steer: 0, vx: 0, vz: 0, pitch: 0, rollA: 0, spin: 0, group: null, segs: null, dead: false, glovebox: true });
      this.park(car);
      car.inter = game.interact.add({ x: car.x, y: car.y + 1, z: car.z, r: Math.max(3.2, VEH[car.type].L * 0.55),
        label: () => car.dead ? `${cap(LABEL[car.type])} är förstörd` : `Kör ${LABEL[car.type]} (bränsle ${Math.round(car.fuel)} %)`,
        enabled: () => !this.current, action: () => this.enter(car) });
      this.list.push(car);
    }
    this.current = null; this.camYaw = 0; this.camPitch = 0.12; this.lookT = 0; this.view = 'chase';
    this.cam = new THREE.Vector3(); this.noiseT = 0;
  }

  // ---------------------------------------------------------------- meshes (built lazily near the player)
  buildMesh(car) {
    const g = new THREE.Group();
    const B = makeBuckets();
    vehicleGeo({ ...car, x: 0, y: 0, z: 0, yaw: 0, tilt: 0, open: false, noWheels: true }, B);
    bucketsToMeshes(B, this.g.propMats, g);
    car.wheels = wheelSpots(car.type).map(([x, z, r, w, front]) => {
      const pivot = new THREE.Group(); pivot.position.set(x, r, z);
      const spin = new THREE.Group(); pivot.add(spin);
      const t = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 16), this.tire); t.rotation.z = Math.PI / 2; t.castShadow = true; spin.add(t);
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.58, r * 0.58, w + 0.02, 10), this.rimMat); rim.rotation.z = Math.PI / 2; spin.add(rim);
      g.add(pivot); return { pivot, spin, front };
    });
    this.g.scene.add(g); car.group = g; this.place(car);
  }
  dropMesh(car) { if (!car.group) return; this.g.scene.remove(car.group); car.group.traverse(o => { if (o.isMesh && o.geometry) o.geometry.dispose(); }); car.group = null; }
  place(car) {
    if (!car.group) return;
    car.group.position.set(car.x, car.y, car.z);
    car.group.rotation.set(car.pitch, car.yaw, car.rollA, 'YXZ');
  }
  park(car) { // static collision box while parked
    const V = VEH[car.type];
    car.segs = this.g.collision.addBox(car.x, car.z, car.yaw, V.W / 2, V.L / 2, car.y - 0.5, car.y + V.H, F.ALL, { metal: true, vehicle: car });
  }
  unpark(car) { if (car.segs) { for (const s of car.segs) this.g.collision.removeSegment(s); car.segs = null; } }

  // ---------------------------------------------------------------- enter / exit
  enter(car) {
    const g = this.g;
    if (car.dead) { g.hud.message(`${cap(LABEL[car.type])} är för skadad för att köras.`, 'warn'); return; }
    this.current = car; g.driving = car; this.enteredAt = g.t;
    this.unpark(car); car.speed = 0; car.vx = car.vz = 0;
    if (!car.group) this.buildMesh(car);
    this.camYaw = 0; this.view = 'chase';
    g.audio?.door({ x: car.x, y: car.y + 1, z: car.z }, true);
    g.hud.message(`Du sätter dig i ${LABEL[car.type]}. [W/S] gas/broms · [A/D] styr · [Space] handbroms · [V] kamera · [G] tuta · [E] kliv ur`, 'good');
    if (car.glovebox) { car.glovebox = false; const items = roll('car'); if (items.length && chance(0.7)) g.loot.give(items, 'Handskfacket'); }
    g.vehicleHud(true);
  }
  exit() {
    const g = this.g, car = this.current; if (!car) return;
    if (Math.abs(car.speed) > 6) { g.hud.message('Du kör för fort för att kliva ur!', 'warn'); return; }
    const V = VEH[car.type];
    const c = Math.cos(car.yaw), s = Math.sin(car.yaw);
    let spot = null;
    for (const side of [-1, 1]) for (const along of [0.4, -0.8, 1.4]) {
      const lx = side * (V.W / 2 + 0.8), x = car.x + lx * c + along * s, z = car.z - lx * s + along * c;
      if (!spot && g.isWalkable(x, z, 0.4)) spot = { x, z };
    }
    if (!spot) { g.hud.message('Det finns ingen plats att kliva ur här.', 'warn'); return; }
    car.speed = 0; this.park(car);
    g.interact.move(car.inter, car.x, car.z); car.inter.y = car.y + 1;
    this.current = null; g.driving = null;
    g.player.spawn(spot.x, spot.z, car.yaw); g.player.pitch = 0;
    g.audio?.door({ x: car.x, y: car.y + 1, z: car.z }, false);
    g.audio?.engine(false);
    g.vehicleHud(false);
  }

  // ---------------------------------------------------------------- per frame
  update(dt) {
    const g = this.g, p = g.player.pos;
    for (const car of this.list) {
      const d = Math.hypot(car.x - p.x, car.z - p.z);
      if (d < 260 && !car.group) this.buildMesh(car);
      else if (d > 330 && car.group && car !== this.current) this.dropMesh(car);
    }
    const car = this.current;
    if (!car) { g.audio?.engine(false); return; }
    this.drive(car, dt);
  }
  drive(car, dt) {
    const g = this.g, inp = g.uiOpen ? null : g.input, S = SPEC[car.type], V = VEH[car.type];
    const ax = inp ? (inp.axis ? inp.axis.x : 0) : 0, ay = inp ? (inp.axis ? inp.axis.y : 0) : 0;
    let throttle = inp ? (inp.down('KeyW') ? 1 : 0) - (inp.down('KeyS') ? 1 : 0) : 0;
    let steerIn = inp ? (inp.down('KeyA') ? 1 : 0) - (inp.down('KeyD') ? 1 : 0) : 0;
    if (Math.abs(ay) > 0.15) throttle = -ay; if (Math.abs(ax) > 0.1) steerIn = -ax;
    const handbrake = inp && (inp.down('Space') || inp.down('Handbrake'));
    if (inp && inp.hit('KeyE') && g.t - this.enteredAt > 0.25) { this.exit(); return; }
    if (inp && inp.hit('KeyV')) this.view = this.view === 'chase' ? 'cockpit' : 'chase';
    if (inp && inp.hit('KeyG')) { g.audio?.horn(); g.noise(car.x, car.z, 90, 'horn'); }
    const noFuel = car.fuel <= 0, broken = car.hp <= 0;
    if (noFuel || broken) throttle = Math.min(0, throttle) * (broken ? 0 : 1);
    // longitudinal
    const fwd = car.speed;
    if (throttle > 0) car.speed += (fwd < -0.5 ? S.brake : S.accel * (1 - Math.max(0, fwd) / S.max)) * throttle * dt;
    else if (throttle < 0) car.speed -= (fwd > 0.5 ? S.brake : S.rev * (1 + Math.min(0, fwd) / 12)) * -throttle * dt;
    else car.speed -= Math.sign(car.speed) * Math.min(Math.abs(car.speed), (1.2 + Math.abs(car.speed) * 0.04) * dt);
    if (handbrake) car.speed -= Math.sign(car.speed) * Math.min(Math.abs(car.speed), 9 * dt);
    // slope: gravity along the heading
    car.speed += Math.sin(car.pitch) * 9.8 * dt * 0.8; // pitch < 0 = nose up (uphill) -> slows down
    car.speed = clamp(car.speed, -12, S.max);
    if (throttle !== 0 && !noFuel && !broken) car.fuel = Math.max(0, car.fuel - Math.abs(throttle) * dt * 0.22);
    if (noFuel && throttle > 0 && !this.fuelWarned) { this.fuelWarned = true; g.hud.message('Bensinen är slut! Leta upp en bensindunk.', 'warn'); }
    if (!noFuel) this.fuelWarned = false;
    // steering (bicycle model) with speed-sensitive lock
    const lock = S.steer * (1 - Math.min(0.65, Math.abs(car.speed) / 55));
    car.steer = lerp(car.steer, steerIn * lock, clamp(dt * 6, 0, 1));
    const yawRate = car.speed * Math.tan(car.steer) / S.wb;
    car.yaw += yawRate * dt;
    // lateral grip: velocity follows the heading, less with the handbrake -> drift
    const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
    const grip = handbrake ? 1.4 : S.grip;
    car.vx = lerp(car.vx, fx * car.speed, clamp(grip * dt, 0, 1)); car.vz = lerp(car.vz, fz * car.speed, clamp(grip * dt, 0, 1));
    const slip = Math.abs(car.vx * fz - car.vz * fx);
    // integrate + collide with three circles along the body
    const ox = car.x, oz = car.z;
    car.x += car.vx * dt; car.z += car.vz * dt;
    let pushX = 0, pushZ = 0;
    const rr = V.W / 2 * 1.02, half = V.L / 2 - rr;
    for (const k of [-1, 0, 1]) {
      const cx = car.x + fx * half * k, cz = car.z + fz * half * k;
      const pos = { x: cx, z: cz };
      g.collision.collideCircle(pos, rr, car.y + 0.25, V.H - 0.2, F.PLAYER, 0.35);
      pushX += pos.x - cx; pushZ += pos.z - cz;
    }
    if (Math.hypot(pushX, pushZ) > 1e-4) {
      car.x += pushX; car.z += pushZ;
      const pl = Math.hypot(pushX, pushZ), nx = pushX / pl, nz = pushZ / pl;
      const impact = -(car.vx * nx + car.vz * nz);
      if (impact > 3) {
        const dmg = (impact - 3) * (S.armored ? 0.5 : 1.6);
        car.hp = Math.max(0, car.hp - dmg); g.audio?.crash(impact / 10); g.shakeT = 0.3; g.damageFlash = Math.min(1, impact / 25);
        if (impact > 18 && !S.armored) g.player.damage((impact - 18) * 1.5, 'crash');
        g.noise(car.x, car.z, 40, 'crash');
        if (car.hp <= 0 && !car.dead) { car.dead = true; g.fx.addEmitter(car.x, car.y + 1, car.z, 'fire', 0.8); g.hud.message('Motorn har lagt av – fordonet är förstört!', 'warn'); }
      }
      car.speed *= impact > 3 ? 0.35 : 0.9;
      car.vx += nx * impact * 0.5; car.vz += nz * impact * 0.5;
    }
    if (!g.world.inBounds(car.x, car.z, 8)) { car.x = ox; car.z = oz; car.speed = 0; }
    // terrain: height, pitch and roll from the wheel contact points
    const hL = V.L * 0.38, hW = V.W * 0.45, rx = Math.cos(car.yaw), rz = -Math.sin(car.yaw);
    const G = (x, z) => g.world.groundHeight(x, z);
    const hf = G(car.x + fx * hL, car.z + fz * hL), hb = G(car.x - fx * hL, car.z - fz * hL);
    const hr = G(car.x + rx * hW, car.z + rz * hW), hl = G(car.x - rx * hW, car.z - rz * hW);
    const ty = (hf + hb + hr + hl) / 4;
    car.y = lerp(car.y, ty, clamp(dt * 14, 0, 1));
    car.pitch = lerp(car.pitch, -Math.atan2(hf - hb, hL * 2) - clamp(throttle * car.speed * 0.0008, -0.03, 0.03), clamp(dt * 8, 0, 1));
    car.rollA = lerp(car.rollA, Math.atan2(hr - hl, hW * 2) + clamp(yawRate * car.speed * 0.004, -0.06, 0.06), clamp(dt * 6, 0, 1));
    // wheels
    if (car.wheels) for (const w of car.wheels) { w.spin.rotation.x += car.speed * dt / 0.34; if (w.front) w.pivot.rotation.y = car.steer; }
    this.place(car);
    // zombies: run over at speed, bang on the car when slow
    const Z = g.zombies;
    for (const z of Z.active) {
      if (z.state === ST.DEAD) continue;
      const dx = z.x - car.x, dz = z.z - car.z;
      if (Math.abs(dx) > V.L || Math.abs(dz) > V.L) continue;
      const lz = dx * fx + dz * fz, lx = dx * rx + dz * rz;
      if (Math.abs(lz) < V.L / 2 + 0.35 && Math.abs(lx) < V.W / 2 + 0.35) {
        const sp = Math.abs(car.speed);
        if (sp > 3.5) {
          const kill = Z.damage(z, sp * (S.armored ? 40 : 14), 'torso', { x: fx * Math.sign(car.speed), z: fz * Math.sign(car.speed) }, true);
          g.fx.bloodHit(z.x, z.y + 1, z.z, fx, fz, 2); g.audio?.thump({ x: z.x, y: z.y + 1, z: z.z });
          if (kill) { z.x += fx * Math.sign(car.speed) * 2.5; z.z += fz * Math.sign(car.speed) * 2.5; g.stats.roadkills = (g.stats.roadkills || 0) + 1; }
          car.speed *= S.armored ? 0.97 : 0.9; car.hp = Math.max(0, car.hp - (S.armored ? 0.3 : 2.5)); g.shakeT = 0.15;
        } else {
          // push the zombie outside the body and let it pound on the car
          const px = Math.sign(lx || 1) * (V.W / 2 + 0.4 - Math.abs(lx));
          if (Math.abs(lx) / (V.W / 2) > Math.abs(lz) / (V.L / 2)) { z.x += rx * px; z.z += rz * px; } else { const pz = Math.sign(lz || 1) * (V.L / 2 + 0.4 - Math.abs(lz)); z.x += fx * pz; z.z += fz * pz; }
          car.hp = Math.max(0, car.hp - dt * 2.5); z.bangT = (z.bangT || 0) - dt;
          if (z.bangT <= 0) { z.bangT = rand(0.7, 1.3); g.audio?.bang({ x: z.x, y: z.y + 1, z: z.z }); }
        }
      }
    }
    // player follows the car (zombie targets, minimap, noise)
    g.player.pos.set(car.x, car.y + 0.3, car.z); g.player.yaw = car.yaw + Math.PI; g.player.vel.set(car.vx, 0, car.vz);
    g.player.onGround = true;
    this.noiseT -= dt;
    if (this.noiseT <= 0) { this.noiseT = 0.5; g.noise(car.x, car.z, 22 + Math.abs(car.speed) * 1.6, 'engine'); }
    const rpm = broken ? 0 : clamp(Math.abs(car.speed) / S.max * 1.6 + Math.abs(throttle) * 0.3, 0.12, 2);
    g.audio?.engine(!broken, rpm, Math.abs(throttle), clamp((slip - 2) / 6, 0, 1) * (Math.abs(car.speed) > 5 ? 1 : 0));
    // camera look offset (mouse / touch drag)
    if (inp && (inp.mouse.dx || inp.mouse.dy)) { this.camYaw -= inp.mouse.dx * 0.004 * inp.sensitivity; this.camPitch = clamp(this.camPitch + inp.mouse.dy * 0.003 * inp.sensitivity, -0.2, 0.9); this.lookT = 1.5; }
    this.lookT -= dt; if (this.lookT <= 0 && Math.abs(car.speed) > 2) this.camYaw = lerp(this.camYaw, 0, clamp(dt * 2, 0, 1));
    g.hud.vehicle(car, Math.abs(car.speed) * 3.6);
  }
  applyCamera(cam, dt, shake) {
    const car = this.current; if (!car) return false;
    const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
    cam.rotation.order = 'YXZ';
    if (this.view === 'cockpit') {
      const c = Math.cos(car.yaw), s = Math.sin(car.yaw), V = VEH[car.type];
      const lx = -0.38, ly = car.type === 'military' ? 2.1 : car.type === 'ambulance' ? 1.85 : 1.22, lz = car.type === 'ambulance' ? V.L / 2 - 1.6 : 0.15;
      cam.position.set(car.x + lx * c + lz * s, car.y + ly, car.z - lx * s + lz * c);
      cam.rotation.set(-car.pitch * 0.9 - this.camPitch * 0.4 + 0.05 + (shake.pitch || 0), car.yaw + Math.PI + this.camYaw, -car.rollA + (shake.roll || 0));
      return true;
    }
    const V = VEH[car.type];
    const dist = 6.5 + V.L * 0.35 + Math.abs(car.speed) * 0.06, height = 1.9 + V.H * 0.5 + this.camPitch * 4;
    const a = car.yaw + this.camYaw;
    const tx = car.x, ty = car.y + V.H * 0.75, tz = car.z;
    let wx = tx - Math.sin(a) * dist, wy = ty + height - 0.5, wz = tz - Math.cos(a) * dist;
    // keep the camera out of walls
    const dx = wx - tx, dy = wy - ty, dz = wz - tz, L = Math.hypot(dx, dy, dz);
    const hit = this.g.collision.raycast(tx, ty, tz, dx / L, dy / L, dz / L, L, F.SIGHT);
    if (hit) { const k = Math.max(0.15, (hit.t - 0.4) / L); wx = tx + dx * k; wy = ty + dy * k; wz = tz + dz * k; }
    wy = Math.max(wy, this.g.world.groundHeight(wx, wz) + 0.6);
    if (!this.camInit) { this.cam.set(wx, wy, wz); this.camInit = true; }
    this.cam.lerp(new THREE.Vector3(wx, wy, wz), clamp(dt * 8, 0, 1));
    cam.position.copy(this.cam);
    cam.lookAt(tx + fx * 2, ty + 0.4, tz + fz * 2);
    cam.rotation.z += shake.roll || 0;
    return true;
  }
  refuel(amount) {
    const g = this.g, p = g.player.pos;
    const car = this.current || this.list.filter(c => Math.hypot(c.x - p.x, c.z - p.z) < 4.5).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
    if (!car) return false;
    car.fuel = Math.min(100, car.fuel + amount); g.hud.message(`Tankade ${LABEL[car.type]} – ${Math.round(car.fuel)} % bensin.`, 'good');
    return true;
  }
  serialize() { return this.list.map(c => [c.id, +c.x.toFixed(2), +c.z.toFixed(2), +c.yaw.toFixed(3), Math.round(c.fuel), Math.round(c.hp), c.glovebox ? 1 : 0]); }
  restore(arr) {
    const byId = new Map(this.list.map(c => [c.id, c]));
    for (const [id, x, z, yaw, fuel, hp, gb] of arr || []) {
      const c = byId.get(id); if (!c) continue;
      this.unpark(c); Object.assign(c, { x, z, yaw, fuel, hp, glovebox: !!gb, dead: hp <= 0 }); c.y = this.g.world.groundHeight(x, z);
      this.park(c); this.g.interact.move(c.inter, x, z); c.inter.y = c.y + 1; this.place(c);
    }
  }
}
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
