// Weapons: definitions, viewmodels, firing, reloading, melee, flashlight.
import * as THREE from 'three';
import { clamp, lerp, rand } from '../core/util.js';
import { RoundedBoxGeometry } from 'three/addons/RoundedBoxGeometry.js';
import { F } from '../world/collision.js';
import { ITEMS } from '../game/items.js';

export const WEAPONS = {
  knife: { name: 'Kniv', slot: 1, melee: true, damage: 45, range: 2.1, rate: 0.55, noise: 2 },
  pistol: { name: 'Glock 17', slot: 2, ammo: 'ammo_9mm', mag: 17, damage: 34, pellets: 1, rate: 0.17, auto: false, spread: 0.02, aimSpread: 0.006, recoil: 0.035, reload: 1.5, reloadEmpty: 1.9, noise: 90, range: 70, sound: 'pistol', fov: 60 },
  shotgun: { name: 'Pumphagelgevär', slot: 3, ammo: 'ammo_12g', mag: 6, damage: 17, pellets: 9, rate: 0.9, auto: false, spread: 0.075, aimSpread: 0.055, recoil: 0.12, reloadShell: 0.55, noise: 125, range: 30, sound: 'shotgun', fov: 62, pump: true },
  rifle: { name: 'Automatkarbin 5', slot: 4, ammo: 'ammo_556', mag: 30, damage: 38, pellets: 1, rate: 0.088, auto: true, spread: 0.022, aimSpread: 0.004, recoil: 0.028, reload: 2.3, reloadEmpty: 2.8, noise: 150, range: 250, sound: 'rifle', fov: 55 },
  hunting: { name: 'Jaktgevär .308', slot: 5, ammo: 'ammo_308', mag: 5, damage: 130, pellets: 1, rate: 1.2, auto: false, spread: 0.03, aimSpread: 0.0006, recoil: 0.13, reload: 2.9, reloadEmpty: 2.9, noise: 160, range: 400, sound: 'hunting', fov: 16, scope: true, bolt: true },
};
const ORDER = ['knife', 'pistol', 'shotgun', 'rifle', 'hunting'];

export class Weapons {
  constructor(game) {
    this.g = game;
    this.owned = { knife: { mag: 0 } };
    this.current = 'knife';
    this.cool = 0; this.reloading = 0; this.reloadTotal = 0; this.shellReload = false;
    this.aiming = false; this.aimT = 0; this.kick = 0; this.bloom = 0; this.swap = 0; this.swingT = 0; this.actionT = 0;
    this.flashlightOn = false; this.battery = 100;
    this.models = {};
    this.buildModels();
    this.flashlight = new THREE.SpotLight(0xfff2d8, 0, 70, 0.5, 0.55, 1.1);
    this.flashlight.castShadow = game.settings.quality === 'high';
    game.camera.add(this.flashlight); game.camera.add(this.flashlight.target);
    this.flashlight.position.set(0.2, -0.15, 0); this.flashlight.target.position.set(0, 0, -10);
    // viewmodel lights
    this.vmHemi = new THREE.HemisphereLight(0xe8e4dc, 0x3a3630, 1); game.vmScene.add(this.vmHemi);
    this.vmDir = new THREE.DirectionalLight(0xffffff, 1); this.vmDir.position.set(1, 2, 1); game.vmScene.add(this.vmDir);
    this.vmFlash = new THREE.PointLight(0xffaa55, 0, 3); this.vmFlash.position.set(0.1, -0.05, -0.8); game.vmScene.add(this.vmFlash);
    this.select('knife', true);
  }

  // ---------------------------------------------------------------- models
  buildModels() {
    const T = this.g.tex;
    const gm = new THREE.MeshStandardMaterial({ color: 0x3c3e42, metalness: 0.7, roughness: 0.36 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x18191b, metalness: 0.5, roughness: 0.5 });
    const poly = new THREE.MeshStandardMaterial({ color: 0x26272a, metalness: 0.05, roughness: 0.6 });
    const od = new THREE.MeshStandardMaterial({ color: 0x3f4834, metalness: 0.05, roughness: 0.72 });
    const wood = new THREE.MeshStandardMaterial({ map: T.wood, normalMap: T.woodN, color: 0xb07444, roughness: 0.42, metalness: 0.02 });
    const steel = new THREE.MeshStandardMaterial({ color: 0xb4b8be, metalness: 0.9, roughness: 0.22 });
    const lens = new THREE.MeshStandardMaterial({ color: 0x18304a, metalness: 0.9, roughness: 0.04 });
    const sleeve = new THREE.MeshStandardMaterial({ map: T.fabric, normalMap: T.fabricN, color: 0x3a4048, roughness: 0.95 });
    const glove = new THREE.MeshStandardMaterial({ color: 0x24211e, normalMap: T.fabricN, roughness: 0.7 });
    const add = (g, geo, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); g.add(o); return o; };
    const rb = (w, h, d, r = 0.004) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.2, h / 2.2, d / 2.2));
    const cz = (r, l, seg = 16, r2 = r) => { const c = new THREE.CylinderGeometry(r, r2, l, seg); c.rotateX(Math.PI / 2); return c; };
    // side profile (x = forward, y = up) extruded to a thickness, barrel along -Z
    const prof = (pts, th, bevel = 0.003) => {
      const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([a, b]) => new THREE.Vector2(a, b))), { depth: th - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 6 });
      g.translate(0, 0, -(th - bevel * 2) / 2); g.rotateY(Math.PI / 2); return g;
    };
    const hand = (g, x, y, z, ry, curl = 1, left = false) => {
      const h = new THREE.Group(); h.position.set(x, y, z); h.rotation.set(0.1, ry, left ? 0.35 : -0.1); g.add(h);
      add(h, rb(0.085, 0.045, 0.1, 0.018), glove, 0, 0, 0.02);
      for (let i = 0; i < 4; i++) { const f = add(h, new THREE.CapsuleGeometry(0.0105, 0.045, 3, 6), glove, (left ? 1 : -1) * 0.035, 0.012 - i * 0.012 * 0, -0.035 - i * 0.0, 0, 0, 0); f.position.set(-0.03 + i * 0.02, -0.022, -0.035); f.rotation.set(curl * 1.2, 0, 0); }
      add(h, new THREE.CapsuleGeometry(0.012, 0.04, 3, 6), glove, (left ? -1 : 1) * 0.045, 0.012, -0.02, 0.9, 0, (left ? -1 : 1) * 0.9);
      const arm = add(h, new THREE.CapsuleGeometry(0.048, 0.32, 4, 10), sleeve, 0, -0.01, 0.23, Math.PI / 2 - 0.12, 0, 0);
      add(h, cz(0.053, 0.05, 14), sleeve, 0, -0.005, 0.085);
      return h;
    };
    const M = {};
    // ---- knife
    { const g = new THREE.Group();
      add(g, prof([[0, 0.004], [0.13, 0.008], [0.19, 0.0], [0.15, -0.012], [0, -0.016]], 0.005, 0.001), steel, 0, 0.0, -0.04);
      add(g, rb(0.032, 0.012, 0.02, 0.003), dark, 0, -0.004, -0.035);
      add(g, rb(0.026, 0.03, 0.11, 0.009), poly, 0, -0.006, 0.025);
      for (let i = 0; i < 4; i++) add(g, rb(0.027, 0.004, 0.006, 0.001), dark, 0, -0.006, 0.0 + i * 0.022);
      hand(g, 0, -0.02, 0.03, 0, 1.3);
      g.userData = { hip: [0.22, -0.2, -0.36], ads: [0.22, -0.2, -0.36], muzzle: [0, 0, -0.22] }; M.knife = g; }
    // ---- Glock 17
    { const g = new THREE.Group();
      const slide = new THREE.Group(); g.add(slide);
      add(slide, rb(0.03, 0.033, 0.19, 0.005), gm, 0, 0.024, -0.076);
      for (let i = 0; i < 7; i++) for (const sx of [-1, 1]) add(slide, new THREE.BoxGeometry(0.002, 0.024, 0.0025), dark, sx * 0.0155, 0.024, 0.004 + i * 0.0052);
      add(slide, new THREE.BoxGeometry(0.008, 0.006, 0.05), dark, 0.012, 0.03, -0.03); // ejection port
      add(slide, new THREE.BoxGeometry(0.004, 0.008, 0.005), dark, 0, 0.044, -0.162);
      add(slide, new THREE.BoxGeometry(0.006, 0.008, 0.006), dark, -0.006, 0.044, 0.01); add(slide, new THREE.BoxGeometry(0.006, 0.008, 0.006), dark, 0.006, 0.044, 0.01);
      add(g, cz(0.0065, 0.012, 10), dark, 0, 0.02, -0.171);
      add(g, rb(0.028, 0.026, 0.165, 0.006), poly, 0, -0.002, -0.07);
      add(g, rb(0.022, 0.006, 0.05, 0.002), poly, 0, -0.008, -0.13); // rail
      add(g, new THREE.TorusGeometry(0.019, 0.0035, 6, 14, Math.PI), poly, 0, -0.016, -0.03, 0, Math.PI / 2, Math.PI);
      add(g, rb(0.005, 0.02, 0.006, 0.0015), dark, 0, -0.018, -0.028, 0.3);
      const grip = add(g, rb(0.03, 0.115, 0.052, 0.009), poly, 0, -0.062, 0.03, -0.32);
      add(g, rb(0.032, 0.012, 0.055, 0.003), dark, 0, -0.118, 0.05, -0.32);
      for (let i = 0; i < 6; i++) add(g, new THREE.BoxGeometry(0.031, 0.003, 0.05), dark, 0, -0.03 - i * 0.014, 0.028 + i * 0.0045, -0.32);
      hand(g, 0.002, -0.07, 0.045, 0, 1.15); hand(g, -0.03, -0.085, 0.035, 0.45, 1.25, true);
      g.userData = { hip: [0.15, -0.15, -0.42], ads: [0, -0.046, -0.33], muzzle: [0, 0.022, -0.18], slide }; M.pistol = g; }
    // ---- pump shotgun
    { const g = new THREE.Group();
      add(g, rb(0.046, 0.066, 0.21, 0.008), gm, 0, 0.0, 0.0);
      add(g, cz(0.0115, 0.52, 16), gm, 0, 0.02, -0.36); add(g, cz(0.0125, 0.4, 14), dark, 0, -0.01, -0.3);
      add(g, new THREE.SphereGeometry(0.004, 8, 6), steel, 0, 0.034, -0.61);
      add(g, new THREE.BoxGeometry(0.012, 0.004, 0.46), dark, 0, 0.033, -0.36); // vent rib
      const pump = new THREE.Group(); g.add(pump);
      add(pump, rb(0.052, 0.046, 0.16, 0.014), poly, 0, -0.012, -0.3);
      for (let i = 0; i < 7; i++) add(pump, new THREE.BoxGeometry(0.054, 0.005, 0.006), dark, 0, -0.012 + 0.0, -0.37 + i * 0.022);
      add(g, prof([[-0.095, 0.03], [-0.1, -0.03], [-0.2, -0.062], [-0.42, -0.105], [-0.43, -0.03], [-0.425, 0.035], [-0.2, 0.022]], 0.044, 0.006), wood, 0, 0.0, 0.0);
      add(g, new THREE.TorusGeometry(0.02, 0.0035, 6, 14, Math.PI), dark, 0, -0.036, 0.03, 0, Math.PI / 2, Math.PI);
      hand(g, 0.0, -0.058, 0.095, 0, 1.15); hand(g, -0.005, -0.045, -0.3, 0.15, 1.0, true);
      g.userData = { hip: [0.2, -0.19, -0.46], ads: [0, -0.035, -0.36], muzzle: [0, 0.02, -0.63], pump }; M.shotgun = g; }
    // ---- Automatkarbin 5
    { const g = new THREE.Group();
      add(g, rb(0.05, 0.072, 0.29, 0.007), gm, 0, 0, 0);
      add(g, rb(0.062, 0.062, 0.21, 0.016), od, 0, 0.004, -0.24);
      for (let i = 0; i < 5; i++) for (const sx of [-1, 1]) add(g, rb(0.003, 0.014, 0.022, 0.001), dark, sx * 0.031, 0.012, -0.31 + i * 0.035);
      add(g, cz(0.0095, 0.25, 14), gm, 0, 0.012, -0.44); add(g, cz(0.013, 0.055, 12), dark, 0, 0.012, -0.585);
      for (let i = 0; i < 3; i++) add(g, new THREE.BoxGeometry(0.027, 0.003, 0.03), gm, 0, 0.012 - 0.008 + i * 0.008, -0.585);
      add(g, rb(0.006, 0.04, 0.008, 0.002), dark, 0, 0.05, -0.37); add(g, rb(0.022, 0.006, 0.012, 0.002), dark, 0, 0.068, -0.37);
      add(g, rb(0.026, 0.02, 0.03, 0.004), dark, 0, 0.046, 0.08); add(g, new THREE.BoxGeometry(0.004, 0.012, 0.01), dark, 0, 0.058, 0.08);
      add(g, cz(0.005, 0.03, 8), dark, 0.028, 0.025, -0.06, 0, Math.PI / 2, 0);
      const mag = new THREE.Group(); mag.position.set(0, -0.04, -0.035); g.add(mag);
      for (let i = 0; i < 4; i++) add(mag, rb(0.028, 0.05, 0.064, 0.006), dark, 0, -0.022 - i * 0.042, -0.008 - i * 0.012, 0.12 + i * 0.07);
      add(g, rb(0.03, 0.1, 0.045, 0.008), poly, 0, -0.07, 0.085, -0.35);
      add(g, new THREE.TorusGeometry(0.02, 0.0035, 6, 14, Math.PI), dark, 0, -0.038, 0.045, 0, Math.PI / 2, Math.PI);
      add(g, rb(0.012, 0.012, 0.25, 0.004), dark, 0.012, -0.005, 0.27); add(g, rb(0.012, 0.012, 0.25, 0.004), dark, -0.012, -0.005, 0.27);
      add(g, rb(0.04, 0.09, 0.02, 0.008), poly, 0, -0.025, 0.4);
      hand(g, 0.0, -0.075, 0.1, 0, 1.15); hand(g, -0.006, -0.04, -0.25, 0.1, 1.0, true);
      g.userData = { hip: [0.19, -0.18, -0.42], ads: [0, -0.066, -0.38], muzzle: [0, 0.012, -0.61], mag }; M.rifle = g; }
    // ---- hunting rifle (.308) with scope
    { const g = new THREE.Group();
      add(g, prof([[0.3, 0.0], [0.3, -0.03], [0.05, -0.04], [-0.02, -0.03], [-0.09, -0.11], [-0.13, -0.1], [-0.1, -0.03], [-0.2, -0.035], [-0.55, -0.11], [-0.56, -0.03], [-0.54, 0.035], [-0.2, 0.025], [-0.05, 0.012]], 0.046, 0.006), wood, 0, 0, 0);
      add(g, cz(0.016, 0.22, 16), gm, 0, 0.022, -0.02); add(g, cz(0.0095, 0.62, 14), gm, 0, 0.024, -0.42); add(g, cz(0.012, 0.04, 12), dark, 0, 0.024, -0.73);
      const bolt = new THREE.Group(); g.add(bolt); add(bolt, cz(0.004, 0.05, 8), steel, 0.03, 0.026, 0.06, 0, Math.PI / 2, 0); add(bolt, new THREE.SphereGeometry(0.009, 10, 8), steel, 0.056, 0.026, 0.06);
      add(g, cz(0.014, 0.3, 18), dark, 0, 0.075, -0.03); add(g, cz(0.024, 0.075, 18, 0.014), dark, 0, 0.075, -0.205); add(g, cz(0.02, 0.06, 16, 0.014), dark, 0, 0.075, 0.13);
      add(g, cz(0.021, 0.004, 18), lens, 0, 0.075, -0.244); add(g, cz(0.017, 0.004, 16), lens, 0, 0.075, 0.161);
      add(g, cz(0.008, 0.02, 10), dark, 0, 0.094, -0.03, Math.PI / 2); add(g, cz(0.008, 0.02, 10), dark, 0.019, 0.075, -0.03, 0, Math.PI / 2, 0);
      for (const z of [-0.1, 0.05]) add(g, rb(0.03, 0.04, 0.014, 0.003), dark, 0, 0.05, z);
      add(g, new THREE.TorusGeometry(0.02, 0.0035, 6, 14, Math.PI), dark, 0, -0.03, 0.0, 0, Math.PI / 2, Math.PI);
      hand(g, 0.0, -0.07, 0.14, 0, 1.15); hand(g, -0.006, -0.05, -0.24, 0.1, 1.0, true);
      g.userData = { hip: [0.2, -0.19, -0.46], ads: [0, -0.075, -0.24], muzzle: [0, 0.024, -0.75], bolt }; M.hunting = g; }
    for (const [k, m] of Object.entries(M)) { m.visible = false; m.traverse(o => { if (o.isMesh) o.frustumCulled = false; }); this.g.vmScene.add(m); }
    this.models = M;
    this.flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.g.tex.flash, color: new THREE.Color(3.2, 2.7, 2.1), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    this.flash.scale.setScalar(0.25); this.flash.visible = false; this.g.vmScene.add(this.flash);
  }

  // ---------------------------------------------------------------- state
  give(id, magRounds = null) {
    const def = WEAPONS[id];
    if (!this.owned[id]) { this.owned[id] = { mag: magRounds ?? Math.floor(def.mag * rand(0.3, 1)) }; return true; }
    return false;
  }
  get def() { return WEAPONS[this.current]; }
  get mag() { return this.owned[this.current]?.mag || 0; }
  reserve(id = this.current) { const d = WEAPONS[id]; return d.ammo ? this.g.inventory.count(d.ammo) : 0; }
  select(id, instant = false) {
    if (!this.owned[id] || (id === this.current && !instant)) return;
    this.current = id; this.reloading = 0; this.shellReload = false; this.swap = instant ? 0 : 0.45; this.aimT = 0;
    for (const [k, m] of Object.entries(this.models)) m.visible = k === id;
    this.g.audio && this.g.audio.click(900, 0.3);
  }
  aimSensMul() { return this.def.scope ? 0.25 : 0.65; }
  cycle(dir) {
    const own = ORDER.filter(k => this.owned[k]);
    const i = own.indexOf(this.current);
    this.select(own[(i + dir + own.length) % own.length]);
  }
  startReload() {
    const d = this.def;
    if (d.melee || this.reloading > 0 || this.mag >= d.mag || this.reserve() <= 0) return;
    if (d.reloadShell) { this.shellReload = true; this.reloading = d.reloadShell; this.reloadTotal = d.reloadShell; this.g.audio?.reloadSound('shell'); return; }
    const t = this.mag === 0 ? d.reloadEmpty : d.reload;
    this.reloading = t; this.reloadTotal = t; this.g.audio?.reloadSound(this.current, t);
  }
  finishReload() {
    const d = this.def, o = this.owned[this.current];
    if (d.reloadShell) {
      if (this.g.inventory.remove(d.ammo, 1)) o.mag++;
      if (o.mag < d.mag && this.reserve() > 0 && this.shellReload) { this.reloading = d.reloadShell; this.reloadTotal = d.reloadShell; this.g.audio?.reloadSound('shell'); }
      else { this.shellReload = false; this.actionT = 0.5; this.g.audio?.pump(); }
      return;
    }
    const need = d.mag - o.mag;
    o.mag += this.g.inventory.remove(d.ammo, need);
  }

  update(dt) {
    const g = this.g, inp = g.input, p = g.player;
    if (!p.alive) return;
    // switching
    for (let i = 0; i < ORDER.length; i++) if (inp.hit(`Digit${i + 1}`)) this.select(ORDER[i]);
    if (inp.mouse.wheel) this.cycle(inp.mouse.wheel > 0 ? 1 : -1);
    if (inp.hit('KeyR')) this.startReload();
    if (inp.hit('KeyF')) this.toggleFlashlight();
    const d = this.def;
    this.cool -= dt; this.swap = Math.max(0, this.swap - dt); this.actionT = Math.max(0, this.actionT - dt);
    this.kick = Math.max(0, this.kick - dt * 6); this.bloom = Math.max(0, this.bloom - dt * 2.5);
    this.swingT = Math.max(0, this.swingT - dt);
    if (this.reloading > 0) { this.reloading -= dt; if (this.reloading <= 0) { this.reloading = 0; this.finishReload(); } }
    this.aiming = inp.mouse.right && !d.melee && !p.sprinting && this.swap === 0 && (this.reloading === 0 || this.shellReload);
    this.aimT = clamp(this.aimT + (this.aiming ? 1 : -1) * dt * (d.scope ? 4 : 7), 0, 1);
    const busy = this.swap > 0 || (this.reloading > 0 && !this.shellReload) || p.sprinting || g.uiOpen;
    const trig = d.auto ? inp.mouse.left : inp.mouse.leftPressed;
    if (trig && !busy && this.cool <= 0 && this.actionT <= 0) {
      if (d.melee) this.melee();
      else if (this.mag > 0) { if (this.shellReload) { this.shellReload = false; this.reloading = 0; } this.fire(); }
      else { this.g.audio?.dryFire(); this.cool = 0.3; if (this.reserve() > 0) this.startReload(); }
    }
    // flashlight battery
    if (this.flashlightOn) {
      this.battery = Math.max(0, this.battery - dt * 0.12);
      if (this.battery <= 0) { this.toggleFlashlight(false); g.hud.message('Ficklampans batterier är slut.', 'warn'); }
      this.flashlight.intensity = (this.battery < 10 ? 500 * (0.6 + 0.4 * Math.random()) : 600);
    }
    // camera FOV
    const targetFov = lerp(72, d.fov || 72, this.aimT);
    if (Math.abs(g.camera.fov - targetFov) > 0.05) { g.camera.fov = lerp(g.camera.fov, targetFov, clamp(dt * 14, 0, 1)); g.camera.updateProjectionMatrix(); }
    g.post.uniforms.uScope.value = d.scope && this.aimT > 0.9 ? 1 : 0;
    g.hud.crosshair(this.currentSpread() * 600, this.aimT > 0.6 || d.melee && false);
  }
  toggleFlashlight(v) {
    this.flashlightOn = v ?? !this.flashlightOn;
    if (this.flashlightOn && this.battery <= 0) { this.flashlightOn = false; this.g.hud.message('Inga batterier i ficklampan.', 'warn'); }
    this.flashlight.intensity = this.flashlightOn ? 600 : 0;
    this.g.audio?.click(2000, 0.3);
  }
  currentSpread() {
    const d = this.def, p = this.g.player;
    if (d.melee) return 0;
    let s = lerp(d.spread, d.aimSpread, this.aimT);
    const sp = Math.hypot(p.vel.x, p.vel.z);
    s *= 1 + sp * 0.25 + (p.onGround ? 0 : 1.5);
    if (p.crouch > 0.5) s *= 0.75;
    return s + this.bloom * (d.pellets > 1 ? 0 : 0.03);
  }

  fire() {
    const g = this.g, d = this.def, p = g.player, cam = g.camera;
    this.owned[this.current].mag--;
    this.cool = d.rate;
    if (d.bolt) this.actionT = d.rate * 0.9; // bolt cycle happens in cool
    const origin = cam.getWorldPosition(new THREE.Vector3());
    const fwd = cam.getWorldDirection(new THREE.Vector3());
    const right = new THREE.Vector3().crossVectors(fwd, cam.up).normalize();
    const up = new THREE.Vector3().crossVectors(right, fwd).normalize();
    const spread = this.currentSpread();
    let anyHit = false, kill = false;
    for (let i = 0; i < d.pellets; i++) {
      const a = rand(0, Math.PI * 2), r = spread * Math.sqrt(Math.random());
      const dir = fwd.clone().addScaledVector(right, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r).normalize();
      const res = this.trace(origin, dir, d.range * 2.5, d.damage);
      if (res.hit) anyHit = true; if (res.kill) kill = true;
    }
    if (anyHit) g.hud.hitmarker(kill);
    // feedback
    g.audio?.gunshot(d.sound);
    g.noise(p.pos.x, p.pos.z, d.noise, 'gunshot');
    const recoil = d.recoil * (p.crouch > 0.5 ? 0.7 : 1) * (this.aiming ? 0.75 : 1);
    p.pitch = clamp(p.pitch + recoil * rand(0.7, 1.1), -1.5, 1.5);
    p.yaw += recoil * rand(-0.35, 0.35);
    this.kick = 1; this.bloom = Math.min(1.5, this.bloom + 0.35);
    const mz = this.muzzleWorld();
    g.fx.muzzle(mz.x, mz.y, mz.z, fwd.x, fwd.y, fwd.z);
    this.flash.visible = true; this.flashT = 0.045; this.vmFlash.intensity = 1.6;
    this.flash.material.rotation = rand(0, 6.28);
    if (d.pump) setTimeout(() => g.audio?.pump(), 300);
    if (d.bolt) setTimeout(() => g.audio?.click(1200, 0.4), 500);
    g.stats.shots++;
  }
  muzzleWorld() {
    const m = this.models[this.current]; const u = m.userData.muzzle;
    const v = new THREE.Vector3(u[0], u[1], u[2]).applyMatrix4(m.matrixWorld); // in camera space
    return v.applyMatrix4(this.g.camera.matrixWorld);
  }
  // hitscan: zombies, NPCs and world
  trace(origin, dir, maxDist, damage) {
    const g = this.g;
    const wh = g.collision.raycast(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, maxDist, F.BULLET);
    const wt = wh ? wh.t : maxDist;
    const zh = g.zombies ? g.zombies.raycast(origin, dir, wt) : null;
    const nh = g.npcs ? g.npcs.raycast(origin, dir, zh ? zh.t : wt) : null;
    if (nh) { g.npcs.damage(nh.npc, damage, dir); g.fx.bloodHit(nh.x, nh.y, nh.z, dir.x, dir.z); return { hit: true }; }
    if (zh) {
      const falloff = zh.t > this.def.range ? 0.6 : 1;
      const kill = g.zombies.damage(zh.zombie, damage * falloff, zh.part, dir);
      g.fx.bloodHit(zh.x, zh.y, zh.z, dir.x, dir.z, zh.part === 'head' ? 1.6 : 1);
      // blood spray on the wall behind
      if (wh && wh.t - zh.t < 3 && Math.random() < 0.5) g.fx.decal(wh.x, wh.y, wh.z, wh.nx, wh.ny, wh.nz, rand(0.5, 1), true);
      g.audio?.flesh({ x: zh.x, y: zh.y, z: zh.z });
      g.stats.hits++;
      return { hit: true, kill };
    }
    if (wh) {
      g.fx.decal(wh.x, wh.y, wh.z, wh.nx, wh.ny, wh.nz, 0.12);
      const metal = wh.seg && wh.seg.owner && wh.seg.owner.metal;
      g.fx.dust(wh.x, wh.y, wh.z, wh.nx, wh.ny, wh.nz, metal);
      if (Math.random() < 0.4) g.audio?.impact({ x: wh.x, y: wh.y, z: wh.z }, metal);
      if (wh.seg && wh.seg.owner && wh.seg.owner.onShot) wh.seg.owner.onShot(wh);
    }
    return { hit: false };
  }
  melee() {
    const g = this.g, d = this.def, cam = g.camera;
    this.cool = d.rate; this.swingT = 0.35;
    g.audio?.swing();
    setTimeout(() => {
      if (!g.player.alive) return;
      const origin = cam.getWorldPosition(new THREE.Vector3()), fwd = cam.getWorldDirection(new THREE.Vector3());
      const z = g.zombies ? g.zombies.meleeTarget(origin, fwd, d.range) : null;
      if (z) {
        const kill = g.zombies.damage(z.zombie, d.damage * (g.player.stamina > 10 ? 1 : 0.6), z.part, fwd, true);
        g.fx.bloodHit(z.x, z.y, z.z, fwd.x, fwd.z, 1.2); g.audio?.flesh({ x: z.x, y: z.y, z: z.z }, 1);
        g.hud.hitmarker(kill);
      } else {
        const wh = g.collision.raycast(origin.x, origin.y, origin.z, fwd.x, fwd.y, fwd.z, d.range, F.BULLET);
        if (wh) { g.fx.dust(wh.x, wh.y, wh.z, wh.nx, wh.ny, wh.nz, true); g.audio?.impact(wh, true); }
      }
      g.player.stamina = Math.max(0, g.player.stamina - 4);
      g.noise(g.player.pos.x, g.player.pos.z, d.noise, 'melee');
    }, 140);
  }

  // ---------------------------------------------------------------- per-frame viewmodel animation
  animate(dt) {
    const g = this.g, p = g.player, d = this.def, m = this.models[this.current];
    if (!m) return;
    m.visible = !g.driving && !(d.scope && this.aimT > 0.9);
    if (g.driving) { this.flash.visible = false; return; }
    const ud = m.userData;
    const hip = ud.hip, ads = ud.ads;
    const t = this.aimT;
    const pos = new THREE.Vector3(lerp(hip[0], ads[0], t), lerp(hip[1], ads[1], t), lerp(hip[2], ads[2], t));
    const rot = new THREE.Euler(0, 0, 0);
    // bob & sway
    const sp = Math.min(1, Math.hypot(p.vel.x, p.vel.z) / 6) * (p.onGround ? 1 : 0);
    const bobK = (1 - t * 0.85);
    pos.x += Math.cos(p.bob) * 0.012 * sp * bobK;
    pos.y += Math.abs(Math.sin(p.bob)) * 0.014 * sp * bobK;
    this.sway = this.sway || { x: 0, y: 0 };
    this.sway.x = lerp(this.sway.x, -g.input.mouse.dx * 0.0006, clamp(dt * 8, 0, 1));
    this.sway.y = lerp(this.sway.y, g.input.mouse.dy * 0.0006, clamp(dt * 8, 0, 1));
    pos.x += this.sway.x * (1 - t * 0.7); pos.y += this.sway.y * (1 - t * 0.7);
    rot.z += this.sway.x * 2;
    // sprint pose
    this.sprintT = lerp(this.sprintT || 0, p.sprinting ? 1 : 0, clamp(dt * 8, 0, 1));
    pos.x += this.sprintT * 0.05; pos.y -= this.sprintT * 0.06; rot.y += this.sprintT * 0.7; rot.x -= this.sprintT * 0.25;
    // recoil
    pos.z += this.kick * (d.pellets > 1 || d.bolt ? 0.09 : 0.045); rot.x += this.kick * (d.pellets > 1 || d.bolt ? 0.18 : 0.08);
    // reload / swap animation
    if (this.reloading > 0 && !this.shellReload) {
      const k = 1 - this.reloading / this.reloadTotal; const s = Math.sin(k * Math.PI);
      pos.y -= s * 0.12; rot.x -= s * 0.5; rot.z += s * 0.4;
      if (ud.mag) ud.mag.position.y = -0.04 - (k > 0.15 && k < 0.6 ? 0.25 : 0);
    } else if (ud.mag) ud.mag.position.y = -0.04;
    if (this.shellReload) { pos.y -= 0.03; rot.z += 0.25; }
    if (this.swap > 0) { pos.y -= this.swap * 0.5; rot.x -= this.swap * 1.2; }
    if (ud.pump) ud.pump.position.z = (this.cool > d.rate * 0.3 && this.cool < d.rate * 0.85 ? 0.08 : 0) + (this.actionT > 0 ? 0.08 : 0);
    if (ud.slide) ud.slide.position.z = this.kick * 0.04 + (this.mag === 0 ? 0.03 : 0);
    if (ud.bolt) ud.bolt.position.z = (this.actionT > 0 ? 0.06 : 0);
    // melee swing
    if (d.melee && this.swingT > 0) {
      const k = 1 - this.swingT / 0.35; const s = Math.sin(k * Math.PI);
      pos.x -= s * 0.25; pos.z -= s * 0.2; rot.y += s * 1.1; rot.x -= s * 0.4;
    }
    m.position.copy(pos); m.rotation.copy(rot);
    m.updateMatrixWorld(true);
    // muzzle flash
    this.flashT = (this.flashT || 0) - dt;
    if (this.flashT <= 0) { this.flash.visible = false; this.vmFlash.intensity = 0; }
    else { const mz = new THREE.Vector3(...ud.muzzle).applyMatrix4(m.matrixWorld); this.flash.position.copy(mz); this.flash.position.z -= 0.05; }
    // lighting of the viewmodel follows the world
    const env = g.env;
    this.vmHemi.intensity = clamp(env.hemi.intensity * 1.1, 0.9, 3.2) + (this.flashlightOn ? 1.5 : 0) + (g.isIndoor() ? 0.8 : 0);
    this.vmDir.intensity = clamp(env.sun.intensity * 0.45, 0.4, 3);
    g.vmScene.environment = g.scene.environment; g.vmScene.environmentIntensity = 0.45;
  }
  serialize() { return { owned: this.owned, current: this.current, battery: this.battery }; }
  restore(o) { this.owned = o.owned || { knife: { mag: 0 } }; this.battery = o.battery ?? 100; this.select(o.current || 'knife', true); }
}
export { ITEMS };
