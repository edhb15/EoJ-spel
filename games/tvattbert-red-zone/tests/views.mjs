// Captures fixed viewpoints for visual comparison: node tests/views.mjs outdir [quality]
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch { pw = require('/opt/node22/lib/node_modules/playwright'); }
const [out = 'tests/out/views', quality = 'high'] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const port = 8400 + Math.floor(Math.random() * 400);
const server = spawn('node', ['tools/serve.mjs', String(port)], { stdio: 'ignore' });
await new Promise(r => setTimeout(r, 500));
const browser = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !m.text().includes('GPU stall')) errors.push(m.text()); });
await page.goto(`http://localhost:${port}/?quality=${quality}`);
await page.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 240000 });
await page.click('#btn-new');
await page.waitForTimeout(800);
const VIEWS = [
  { name: 'street', x: 700, z: -1250, yaw: 0.6, pitch: 0.02, hour: 12.5, weather: 'mulet', zombies: [[0, -12], [2, -18], [-2.5, -24], [1, -9]] },
  { name: 'dusk', x: 100, z: -1200, yaw: 2.6, pitch: 0.0, hour: 19.3, weather: 'klart', zombies: [[1, -10], [-2, -15]] },
  { name: 'park', x: 230, z: -100, yaw: 3.6, pitch: -0.02, hour: 15, weather: 'klart', zombies: [[0, -14]] },
  { name: 'hospital', x: 1395, z: 270, yaw: 0, pitch: 0.12, hour: 11, weather: 'mulet', zombies: [] },
  { name: 'rain-night', x: 600, z: -1300, yaw: 0.8, pitch: 0, hour: 22.5, weather: 'regn', zombies: [[0, -8], [2, -13]], flashlight: true },
  { name: 'closeup', x: 640, z: -1180, yaw: 0, pitch: 0.05, hour: 13, weather: 'mulet', zombies: [[0.4, -3.2], [-1.8, -5.5]] },
];
for (const v of VIEWS) {
  await page.evaluate(v => {
    const g = window.__game, p = g.player;
    g.time.elapsed = (v.hour - 8) * 60; g.env.setWeather(v.weather, true); g.env.nextChange = 1e9;
    for (const z of g.zombies.active) { z.state = 7; z.deathT = 1e9; }
    g.zombies.active.length = 0; g.zombies.virtual.length = 0;
    const s = g.findOpenSpot(v.x, v.z, 40); p.spawn(s.x, s.z, v.yaw); p.pitch = v.pitch;
    const fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw), rx = Math.cos(v.yaw), rz = -Math.sin(v.yaw);
    for (const [l, d] of v.zombies) { const zb = g.zombies.spawnActive('walker', s.x + rx * l - fx * d, s.z + rz * l - fz * d, 'civil'); zb.state = 0; zb.stateT = 999; zb.yaw = v.yaw + Math.PI * 0 + Math.atan2(-rx * l + fx * d, -rz * l + fz * d) * 0; zb.yaw = Math.atan2(s.x - zb.x, s.z - zb.z); zb.walkSpeed = 0; }
    g.weapons.give('rifle', 30); g.weapons.select('rifle', true);
    if (g.weapons.flashlightOn !== !!v.flashlight) g.weapons.toggleFlashlight(!!v.flashlight);
    document.getElementById('messages').innerHTML = '';
  }, v);
  await page.waitForFunction(() => window.__game.terrain.update(window.__game.player.pos.x, window.__game.player.pos.z, 0) === 0, null, { timeout: 120000, polling: 500 }).catch(() => {});
  await page.waitForTimeout(4500);
  await page.screenshot({ path: `${out}/${v.name}.jpg`, type: 'jpeg', quality: 88 });
  console.log('shot', v.name);
}
console.log('errors', errors.slice(0, 5));
await browser.close(); server.kill();
