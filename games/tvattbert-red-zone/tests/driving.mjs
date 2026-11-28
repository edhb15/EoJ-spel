// Headless driving test: node tests/driving.mjs [outdir]
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch { pw = require('/opt/node22/lib/node_modules/playwright'); }
const out = process.argv[2] || 'tests/out/drive'; fs.mkdirSync(out, { recursive: true });
const port = 8700 + Math.floor(Math.random() * 200);
const server = spawn('node', ['tools/serve.mjs', String(port)], { stdio: 'ignore' });
await new Promise(r => setTimeout(r, 500));
const browser = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errors = []; page.on('pageerror', e => errors.push(e.message + ' ' + (e.stack || '').split('\n')[1])); page.on('console', m => { if (m.type() === 'error' && !/GPU stall|404/.test(m.text())) errors.push(m.text()); });
const results = []; const check = (n, ok, info = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${info ? '  — ' + info : ''}`); };
const ev = (f, a) => page.evaluate(f, a);
const waitGame = async sec => { const t0 = await ev(() => window.__game.t); await page.waitForFunction(t => window.__game.t >= t, t0 + sec, { timeout: 300000, polling: 50 }); };
await page.goto(`http://localhost:${port}/?quality=${process.argv[3] || 'low'}`);
await page.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 240000 });
await page.click('#btn-new'); await page.waitForTimeout(600);
const info = await ev(() => {
  const g = window.__game; const V = g.vehicles;
  for (const z of g.zombies.active) z.state = 7; g.zombies.virtual.length = 0;
  // a car with an open stretch of road ahead
  const cands = V.list.filter(c => c.type === 'car' || c.type === 'police');
  let pick = null;
  for (const c of cands) {
    // three parallel rays (centre and both sides of the body) so trees/bollards beside the centre line count
    const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), rx = Math.cos(c.yaw), rz = -Math.sin(c.yaw), V2 = 2.6;
    const blocked = [-1.1, 0, 1.1].some(l => g.collision.raycast(c.x + fx * V2 + rx * l, c.y + 0.8, c.z + fz * V2 + rz * l, fx, 0, fz, 45, 1, true));
    if (!blocked) { pick = c; break; }
  }
  window.__car = pick;
  const s = g.findOpenSpot(pick.x + Math.cos(pick.yaw) * 2.2, pick.z - Math.sin(pick.yaw) * 2.2, 6);
  g.player.spawn(s.x, s.z, Math.atan2(-(pick.x - s.x), -(pick.z - s.z))); g.player.pitch = -0.2;
  return { n: V.list.length, types: [...new Set(V.list.map(c => c.type))], car: pick.type, fuel: Math.round(pick.fuel) };
});
check('Drivable vehicles exist in the city', info.n > 50, JSON.stringify(info));
await waitGame(0.3);
const prompt = await ev(() => document.getElementById('prompt').textContent);
await page.keyboard.press('KeyE'); await waitGame(0.3);
const inCar = await ev(() => !!window.__game.driving && !document.getElementById('vehicle').classList.contains('hidden'));
check('Enter a car with E (speedometer shown)', inCar, `prompt "${prompt}"`);
const p0 = await ev(() => ({ x: window.__car.x, z: window.__car.z, fuel: window.__car.fuel }));
await page.keyboard.down('KeyW'); await waitGame(2.5);
const p1 = await ev(() => ({ x: window.__car.x, z: window.__car.z, speed: window.__car.speed, fuel: window.__car.fuel, py: window.__game.player.pos.x }));
await page.screenshot({ path: `${out}/drive-chase.jpg`, type: 'jpeg', quality: 85 });
check('Throttle accelerates the car', p1.speed > 6 && Math.hypot(p1.x - p0.x, p1.z - p0.z) > 6, `speed ${(p1.speed * 3.6).toFixed(0)} km/h`);
check('Driving uses fuel', p1.fuel < p0.fuel, `${p0.fuel.toFixed(2)} -> ${p1.fuel.toFixed(2)} %`);
const y0 = await ev(() => window.__car.yaw);
await page.keyboard.down('KeyA'); await waitGame(0.8); await page.keyboard.up('KeyA');
const y1 = await ev(() => window.__car.yaw);
check('Steering turns the car', Math.abs(y1 - y0) > 0.15, `yaw ${y0.toFixed(2)} -> ${y1.toFixed(2)}`);
await page.keyboard.up('KeyW');
// run over a zombie
const z0 = await ev(() => { const g = window.__game, c = window.__car; c.speed = 14; c.vx = Math.sin(c.yaw) * 14; c.vz = Math.cos(c.yaw) * 14;
  const zb = g.zombies.spawnActive('walker', c.x + Math.sin(c.yaw) * 6, c.z + Math.cos(c.yaw) * 6, 'civil'); zb.state = 0; zb.stateT = 99; zb.walkSpeed = 0; window.__rz = zb; return g.stats.kills; });
await page.keyboard.down('KeyW'); await waitGame(1.0); await page.keyboard.up('KeyW');
const z1 = await ev(() => ({ state: window.__rz.state, kills: window.__game.stats.kills, hp: window.__car.hp }));
check('Running over a zombie kills it', z1.state === 7 && z1.kills > z0, JSON.stringify(z1));
await page.keyboard.press('KeyV'); await waitGame(0.4);
await page.screenshot({ path: `${out}/drive-cockpit.jpg`, type: 'jpeg', quality: 85 });
await page.keyboard.press('KeyV');
// brake to a stop and exit
await page.keyboard.down('KeyS'); await waitGame(2.0); await page.keyboard.up('KeyS');
await ev(() => { window.__car.speed = 0; window.__car.vx = window.__car.vz = 0; });
await waitGame(0.2);
await page.keyboard.press('KeyE'); await waitGame(0.4);
const ex = await ev(() => { const g = window.__game, c = window.__car; return { driving: !!g.driving, d: Math.hypot(g.player.pos.x - c.x, g.player.pos.z - c.z), walk: g.isWalkable(g.player.pos.x, g.player.pos.z, 0.3), parked: !!c.segs }; });
check('Exit the car with E (placed beside it, car parked as an obstacle)', !ex.driving && ex.d < 5 && ex.parked, JSON.stringify(ex));
await page.screenshot({ path: `${out}/drive-exit.jpg`, type: 'jpeg', quality: 85 });
// jerry can refuels
const rf = await ev(() => { const g = window.__game, c = window.__car; const f0 = c.fuel; g.inventory.add('jerrycan', 1); const ok = g.useItem('jerrycan'); return { ok, f0, f1: c.fuel }; });
check('Jerry can refuels the nearby car', rf.ok && rf.f1 > rf.f0, JSON.stringify(rf));
check('No runtime errors', errors.length === 0, errors.slice(0, 3).join(' | '));
console.log(`\n${results.filter(Boolean).length}/${results.length} driving checks passed`);
await browser.close(); server.kill();
process.exit(results.every(Boolean) ? 0 : 1);
