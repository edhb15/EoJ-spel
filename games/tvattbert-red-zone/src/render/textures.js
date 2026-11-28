// Procedurally generated textures (no external image assets) – colour maps plus normal maps
// derived from height fields, at 1024 px on medium/high and 512 px on mobile/low.
import * as THREE from 'three';
import { seeded } from '../core/util.js';

function canvas(w, h = w) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

function tileNoise(size, cells, octaves, rng) {
  const out = new Float32Array(size * size);
  let amp = 1, tot = 0;
  for (let o = 0; o < octaves; o++) {
    const n = cells << o;
    const lat = new Float32Array(n * n).map(() => rng());
    const inv = n / size;
    for (let y = 0; y < size; y++) {
      const fy = y * inv, y0 = fy | 0, ty = fy - y0, sy = ty * ty * (3 - 2 * ty), r0 = (y0 % n) * n, r1 = ((y0 + 1) % n) * n;
      for (let x = 0; x < size; x++) {
        const fx = x * inv, x0 = fx | 0, tx = fx - x0, sx = tx * tx * (3 - 2 * tx), c0 = x0 % n, c1 = (x0 + 1) % n;
        const a = lat[r0 + c0], b = lat[r0 + c1], c = lat[r1 + c0], d = lat[r1 + c1];
        out[y * size + x] += amp * ((a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy);
      }
    }
    tot += amp; amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= tot;
  return out;
}
function paintNoise(ctx, size, stops, cells, oct, rng, contrast = 1) {
  const n = tileNoise(size, cells, oct, rng);
  const img = ctx.createImageData(size, size);
  for (let i = 0; i < n.length; i++) {
    let v = (n[i] - 0.5) * contrast + 0.5; v = v < 0 ? 0 : v > 1 ? 1 : v;
    let k = 0; while (k < stops.length - 2 && v > stops[k + 1][0]) k++;
    const [p0, c0] = stops[k], [p1, c1] = stops[k + 1];
    const t = Math.min(1, Math.max(0, (v - p0) / (p1 - p0 || 1)));
    img.data[i * 4] = c0[0] + (c1[0] - c0[0]) * t; img.data[i * 4 + 1] = c0[1] + (c1[1] - c0[1]) * t; img.data[i * 4 + 2] = c0[2] + (c1[2] - c0[2]) * t; img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}
function toTex(c, repeat = true, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function speckle(ctx, size, n, colors, rmin, rmax, rng, alpha = 1) {
  for (let i = 0; i < n; i++) {
    ctx.globalAlpha = alpha * (0.3 + rng() * 0.7);
    ctx.fillStyle = colors[(rng() * colors.length) | 0];
    const x = rng() * size, y = rng() * size, r = rmin + rng() * (rmax - rmin);
    for (const [ox, oy] of [[0, 0], [size, 0], [-size, 0], [0, size], [0, -size]]) { ctx.beginPath(); ctx.arc(x + ox, y + oy, r, 0, Math.PI * 2); ctx.fill(); }
  }
  ctx.globalAlpha = 1;
}
function cracks(ctx, size, n, color, width, rng) {
  ctx.strokeStyle = color; ctx.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    let x = rng() * size, y = rng() * size, a = rng() * Math.PI * 2;
    ctx.lineWidth = width * (0.5 + rng());
    ctx.beginPath(); ctx.moveTo(x, y);
    const segs = 4 + (rng() * 10) | 0;
    for (let s = 0; s < segs; s++) { a += (rng() - 0.5) * 1.4; const l = (6 + rng() * 18) * size / 512; x += Math.cos(a) * l; y += Math.sin(a) * l; ctx.lineTo(x, y); }
    ctx.stroke();
  }
}
// Normal map from a height canvas (luminance = height). Tileable via wrap-around.
export function normalMap(c, strength = 2, repeat = true) {
  const w = c.width, h = c.height, src = c.getContext('2d').getImageData(0, 0, w, h).data;
  const H = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) H[i] = (src[i * 4] * 0.299 + src[i * 4 + 1] * 0.587 + src[i * 4 + 2] * 0.114) / 255;
  const out = canvas(w, h), ctx = out.getContext('2d'), img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const xl = (x - 1 + w) % w, xr = (x + 1) % w, yu = (y - 1 + h) % h, yd = (y + 1) % h;
    const dx = (H[y * w + xr] - H[y * w + xl]) * strength, dy = (H[yd * w + x] - H[yu * w + x]) * strength;
    const L = Math.hypot(dx, dy, 1), o = (y * w + x) * 4;
    img.data[o] = (-dx / L * 0.5 + 0.5) * 255; img.data[o + 1] = (dy / L * 0.5 + 0.5) * 255; img.data[o + 2] = (1 / L * 0.5 + 0.5) * 255; img.data[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return toTex(out, repeat, false);
}
const lumCanvas = c => c; // colour canvases double as height fields

export function makeTextures(Q = { texScale: 1 }) {
  const rng = seeded(4242);
  const T = {};
  const S = Q.texScale >= 2 ? 1024 : 512, k = S / 512;
  // ---- asphalt: aggregate, tar repairs, cracks, oil stains
  {
    const c = canvas(S), x = c.getContext('2d');
    paintNoise(x, S, [[0, [40, 40, 42]], [0.5, [62, 61, 60]], [1, [86, 84, 80]]], 8, 6, rng, 1.6);
    speckle(x, S, 9000 * k * k, ['#1e1e1e', '#6a6864', '#4a4846', '#84807a'], 0.4 * k, 1.2 * k, rng, 0.6);
    for (let i = 0; i < 6; i++) { x.globalAlpha = 0.5; x.fillStyle = '#3a3a3c'; const w = (40 + rng() * 120) * k, h = (30 + rng() * 90) * k; x.fillRect(rng() * S, rng() * S, w, h); }
    x.globalAlpha = 1;
    speckle(x, S, 14, ['rgba(20,18,16,0.5)'], 10 * k, 34 * k, rng, 0.35);
    cracks(x, S, 34, 'rgba(12,12,12,0.85)', 1.3 * k, rng);
    speckle(x, S, 90, ['#4b3a22', '#3a3a1e', '#5a4528'], 2 * k, 5 * k, rng, 0.5);
    T.asphalt = toTex(c); T.asphaltN = normalMap(c, 3.5);
  }
  // ---- sidewalk paving: concrete slabs with joints (Göteborg "trottoarplattor")
  {
    const c = canvas(S), x = c.getContext('2d');
    paintNoise(x, S, [[0, [128, 126, 120]], [1, [168, 164, 156]]], 6, 5, rng, 1.2);
    const n = 4, s = S / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      x.fillStyle = `rgba(${rng() < 0.5 ? '0,0,0' : '255,255,255'},${rng() * 0.08})`; x.fillRect(i * s, j * s, s, s);
      if (rng() < 0.15) { x.strokeStyle = 'rgba(30,30,30,0.6)'; x.lineWidth = k; x.beginPath(); x.moveTo(i * s + rng() * s, j * s); x.lineTo(i * s + rng() * s, (j + 1) * s); x.stroke(); }
    }
    x.strokeStyle = 'rgba(40,38,36,0.9)'; x.lineWidth = 3 * k;
    for (let i = 0; i <= n; i++) { x.beginPath(); x.moveTo(i * s, 0); x.lineTo(i * s, S); x.stroke(); x.beginPath(); x.moveTo(0, i * s); x.lineTo(S, i * s); x.stroke(); }
    speckle(x, S, 2000 * k, ['#6a6862', '#bdb8ae'], 0.5 * k, 1.4 * k, rng, 0.6);
    speckle(x, S, 30, ['rgba(60,50,30,0.6)', 'rgba(30,30,30,0.5)'], 3 * k, 12 * k, rng, 0.4);
    T.paving = toTex(c); T.pavingN = normalMap(c, 4);
  }
  // ---- grass
  {
    const c = canvas(S), x = c.getContext('2d');
    paintNoise(x, S, [[0, [40, 54, 24]], [0.45, [70, 86, 38]], [0.75, [98, 98, 52]], [1, [118, 100, 62]]], 6, 6, rng, 1.6);
    x.lineWidth = k;
    for (let i = 0; i < 26000 * k * k; i++) {
      const px = rng() * S, py = rng() * S, l = (2 + rng() * 6) * k;
      x.strokeStyle = rng() < 0.5 ? 'rgba(26,44,16,0.55)' : rng() < 0.7 ? 'rgba(126,136,72,0.4)' : 'rgba(150,120,60,0.35)';
      x.beginPath(); x.moveTo(px, py); x.lineTo(px + (rng() - 0.5) * 3 * k, py - l); x.stroke();
    }
    T.grass = toTex(c); T.grassN = normalMap(c, 2.5);
  }
  // ---- forest floor: moss, needles, leaves, stones
  {
    const c = canvas(S), x = c.getContext('2d');
    paintNoise(x, S, [[0, [26, 32, 16]], [0.45, [46, 54, 26]], [0.7, [70, 58, 34]], [1, [92, 76, 50]]], 7, 6, rng, 1.7);
    speckle(x, S, 5000 * k * k, ['#6b4f2a', '#3d2f1a', '#8c6a32', '#2c3a1a', '#a0703a'], 0.8 * k, 2.6 * k, rng, 0.75);
    speckle(x, S, 50, ['#6e6a66', '#5a5652', '#807a72'], 6 * k, 18 * k, rng, 0.85);
    T.forest = toTex(c); T.forestN = normalMap(c, 3);
  }
  // ---- granite (Göteborgs berghällar)
  {
    const c = canvas(S), x = c.getContext('2d');
    paintNoise(x, S, [[0, [92, 84, 82]], [0.5, [130, 120, 116]], [1, [166, 156, 150]]], 5, 7, rng, 1.5);
    speckle(x, S, 14000 * k * k, ['#3a3432', '#d8ccc4', '#a78e86', '#5a4e4a'], 0.4 * k, 1.4 * k, rng, 0.7);
    cracks(x, S, 22, 'rgba(40,34,32,0.75)', 1.6 * k, rng);
    speckle(x, S, 40, ['#3c4a2a', '#56602e', '#8a8a5a'], 4 * k, 16 * k, rng, 0.5);
    T.rock = toTex(c); T.rockN = normalMap(c, 4);
  }
  // ---- roof (tar felt / gravel) and bark
  {
    const c = canvas(512), x = c.getContext('2d');
    paintNoise(x, 512, [[0, [40, 40, 42]], [1, [82, 80, 78]]], 8, 5, rng, 1.4);
    x.strokeStyle = 'rgba(0,0,0,0.3)'; x.lineWidth = 3;
    for (let i = 0; i < 512; i += 64) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 512); x.stroke(); }
    speckle(x, 512, 1500, ['#222', '#666'], 0.6, 1.4, rng, 0.5); speckle(x, 512, 60, ['#2b3a22', '#555'], 2, 10, rng, 0.4);
    T.roof = toTex(c); T.roofN = normalMap(c, 3);
    const b = canvas(256), bx = b.getContext('2d');
    paintNoise(bx, 256, [[0, [40, 32, 26]], [1, [96, 82, 68]]], 4, 4, rng, 1.6);
    bx.strokeStyle = 'rgba(20,14,10,0.7)';
    for (let i = 0; i < 70; i++) { bx.lineWidth = 1 + rng() * 2; const xx = rng() * 256; bx.beginPath(); bx.moveTo(xx, 0); bx.bezierCurveTo(xx + (rng() - 0.5) * 20, 80, xx + (rng() - 0.5) * 20, 170, xx + (rng() - 0.5) * 10, 256); bx.stroke(); }
    T.bark = toTex(b); T.barkN = normalMap(b, 5);
  }
  // ---- facade atlas: 4 styles (columns) x [upper floor (top), ground floor (bottom)] + height map for normals
  {
    const TS = 256 * k, c = canvas(TS * 4, TS * 2), x = c.getContext('2d');
    const e = canvas(TS * 4, TS * 2), ex = e.getContext('2d'); ex.fillStyle = '#000'; ex.fillRect(0, 0, TS * 4, TS * 2);
    const hm = canvas(TS * 4, TS * 2), hx = hm.getContext('2d'); hx.fillStyle = '#808080'; hx.fillRect(0, 0, TS * 4, TS * 2);
    const styles = [
      { wall: [[0, [196, 170, 120]], [1, [226, 204, 160]]], frame: '#ece6d8', glass: '#1d2328', win: [0.28, 0.18, 0.44, 0.6], orn: true },
      { wall: [[0, [120, 58, 44]], [1, [160, 82, 62]]], frame: '#ded6c8', glass: '#1a2024', win: [0.3, 0.2, 0.4, 0.56], brick: true },
      { wall: [[0, [150, 150, 148]], [1, [186, 184, 180]]], frame: '#3a3c3e', glass: '#25303a', win: [0.1, 0.22, 0.8, 0.52], panel: true },
      { wall: [[0, [170, 176, 150]], [1, [204, 208, 184]]], frame: '#f2eee2', glass: '#1c2226', win: [0.3, 0.2, 0.4, 0.52], planks: true },
    ];
    styles.forEach((st, i) => {
      const ox = i * TS;
      const tile = canvas(TS), tx = tile.getContext('2d');
      paintNoise(tx, TS, st.wall, 4, 5, rng, 1.25);
      const L = TS / 256;
      hx.fillStyle = '#909090'; hx.fillRect(ox, 0, TS, TS);
      if (st.brick) {
        const bh = 10 * L, bw = 26 * L;
        for (let y = 0, row = 0; y < TS; y += bh, row++) for (let bx = -(row % 2) * bw / 2; bx < TS; bx += bw) {
          tx.fillStyle = `rgba(${90 + rng() * 60},${40 + rng() * 25},${30 + rng() * 20},0.35)`; tx.fillRect(bx + L, y + L, bw - 2 * L, bh - 2 * L);
          hx.fillStyle = '#a8a8a8'; hx.fillRect(ox + bx + L, y + L, bw - 2 * L, bh - 2 * L);
        }
        tx.strokeStyle = 'rgba(190,175,160,0.5)'; tx.lineWidth = 1.5 * L;
        for (let y = 0; y < TS; y += bh) { tx.beginPath(); tx.moveTo(0, y); tx.lineTo(TS, y); tx.stroke(); }
      }
      if (st.planks) { for (let px = 0; px < TS; px += 14 * L) { tx.fillStyle = 'rgba(80,80,60,0.45)'; tx.fillRect(px, 0, 2 * L, TS); hx.fillStyle = '#606060'; hx.fillRect(ox + px, 0, 2 * L, TS); } }
      if (st.panel) { tx.fillStyle = 'rgba(60,60,60,0.35)'; tx.fillRect(0, TS - 4 * L, TS, 4 * L); tx.fillRect(TS - 3 * L, 0, 3 * L, TS); hx.fillStyle = '#505050'; hx.fillRect(ox, TS - 4 * L, TS, 4 * L); hx.fillRect(ox + TS - 3 * L, 0, 3 * L, TS); }
      if (st.orn) { tx.fillStyle = 'rgba(255,250,235,0.35)'; tx.fillRect(0, TS - 12 * L, TS, 8 * L); hx.fillStyle = '#c8c8c8'; hx.fillRect(ox, TS - 12 * L, TS, 8 * L); }
      for (let kk = 0; kk < 14; kk++) { const gx = rng() * TS; const g = tx.createLinearGradient(0, 0, 0, TS); g.addColorStop(0, 'rgba(20,20,15,0)'); g.addColorStop(1, 'rgba(20,20,15,0.25)'); tx.fillStyle = g; tx.fillRect(gx, rng() * TS * 0.5, (2 + rng() * 6) * L, TS); }
      x.drawImage(tile, ox, 0);
      const [wx, wy, ww, wh] = st.win.map(v => v * TS);
      // window: frame (raised), reveal shadow, glass (recessed), mullions, sill
      x.fillStyle = st.frame; x.fillRect(ox + wx - 6 * L, wy - 6 * L, ww + 12 * L, wh + 12 * L);
      x.fillStyle = 'rgba(0,0,0,0.45)'; x.fillRect(ox + wx - 2 * L, wy - 2 * L, ww + 4 * L, 5 * L);
      x.fillStyle = st.glass; x.fillRect(ox + wx, wy, ww, wh);
      const g = x.createLinearGradient(ox + wx, wy, ox + wx + ww, wy + wh);
      g.addColorStop(0, 'rgba(160,180,200,0.22)'); g.addColorStop(0.5, 'rgba(255,255,255,0.02)'); g.addColorStop(1, 'rgba(120,140,160,0.12)');
      x.fillStyle = g; x.fillRect(ox + wx, wy, ww, wh);
      x.fillStyle = st.frame; x.fillRect(ox + wx + ww / 2 - 2.5 * L, wy, 5 * L, wh); x.fillRect(ox + wx, wy + wh * 0.33, ww, 4 * L);
      x.fillStyle = '#d8d2c4'; x.fillRect(ox + wx - 9 * L, wy + wh + 4 * L, ww + 18 * L, 6 * L);
      x.fillStyle = 'rgba(0,0,0,0.3)'; x.fillRect(ox + wx - 9 * L, wy + wh + 10 * L, ww + 18 * L, 5 * L);
      hx.fillStyle = '#e0e0e0'; hx.fillRect(ox + wx - 6 * L, wy - 6 * L, ww + 12 * L, wh + 12 * L);
      hx.fillStyle = '#202020'; hx.fillRect(ox + wx, wy, ww, wh);
      hx.fillStyle = '#c0c0c0'; hx.fillRect(ox + wx + ww / 2 - 2.5 * L, wy, 5 * L, wh); hx.fillRect(ox + wx, wy + wh * 0.33, ww, 4 * L);
      hx.fillStyle = '#ffffff'; hx.fillRect(ox + wx - 9 * L, wy + wh + 4 * L, ww + 18 * L, 6 * L);
      ex.fillStyle = '#fff'; ex.fillRect(ox + wx, wy, ww, wh);
      ex.fillStyle = '#000'; ex.fillRect(ox + wx + ww / 2 - 2.5 * L, wy, 5 * L, wh); ex.fillRect(ox + wx, wy + wh * 0.33, ww, 4 * L);
      // ground floor: plinth, shop window (boarded), door, graffiti
      const gy = TS;
      paintNoise(tile.getContext('2d'), TS, [[0, [74, 70, 66]], [1, [124, 118, 110]]], 4, 5, rng, 1.3);
      x.drawImage(tile, ox, gy);
      hx.fillStyle = '#a0a0a0'; hx.fillRect(ox, gy, TS, TS);
      x.fillStyle = 'rgba(40,38,36,0.6)'; x.fillRect(ox, gy + TS - 26 * L, TS, 26 * L); hx.fillStyle = '#c8c8c8'; hx.fillRect(ox, gy + TS - 26 * L, TS, 26 * L);
      x.fillStyle = '#121618'; x.fillRect(ox + 18 * L, gy + 40 * L, TS - 36 * L, TS - 70 * L);
      hx.fillStyle = '#1a1a1a'; hx.fillRect(ox + 18 * L, gy + 40 * L, TS - 36 * L, TS - 70 * L);
      x.fillStyle = 'rgba(200,210,220,0.12)'; x.fillRect(ox + 18 * L, gy + 40 * L, (TS - 36 * L) / 2, TS - 70 * L);
      for (let bI = 0; bI < 4; bI++) {
        x.save(); x.translate(ox + TS / 2, gy + (70 + bI * 40) * L); const rot = (rng() - 0.5) * 0.25; x.rotate(rot);
        x.fillStyle = ['#6b5236', '#5a4630', '#7a5e3e'][bI % 3]; x.fillRect(-TS / 2 + 10 * L, -9 * L, TS - 20 * L, 18 * L);
        x.fillStyle = 'rgba(0,0,0,0.5)'; x.fillRect(-TS / 2 + 16 * L, -2 * L, 3 * L, 3 * L); x.fillRect(TS / 2 - 19 * L, -2 * L, 3 * L, 3 * L);
        x.restore();
        hx.save(); hx.translate(ox + TS / 2, gy + (70 + bI * 40) * L); hx.rotate(rot); hx.fillStyle = '#f0f0f0'; hx.fillRect(-TS / 2 + 10 * L, -9 * L, TS - 20 * L, 18 * L); hx.restore();
      }
      x.font = `bold ${(30 + rng() * 14) * L}px sans-serif`;
      x.fillStyle = ['rgba(200,20,30,0.85)', 'rgba(30,30,30,0.8)', 'rgba(230,230,230,0.7)', 'rgba(40,160,60,0.7)'][i];
      x.save(); x.translate(ox + 30 * L, gy + 150 * L); x.rotate(-0.1); x.fillText(['RED ZONE', 'SPRING', 'HJÄLP!', 'ZOMBIES'][i], 0, 0); x.restore();
    });
    T.facade = toTex(c, false); T.facadeEmissive = toTex(e, false); T.facadeN = normalMap(hm, 6, false);
  }
  // ---- concrete, wood, metal
  {
    const c = canvas(512), x = c.getContext('2d');
    paintNoise(x, 512, [[0, [110, 108, 104]], [1, [172, 168, 160]]], 6, 6, rng, 1.35);
    speckle(x, 512, 1600, ['#555', '#888', '#999'], 0.5, 1.5, rng, 0.5); cracks(x, 512, 8, 'rgba(40,40,40,0.6)', 1, rng);
    T.concrete = toTex(c); T.concreteN = normalMap(c, 3);
    const w = canvas(256), wx = w.getContext('2d');
    paintNoise(wx, 256, [[0, [80, 56, 34]], [1, [134, 98, 64]]], 3, 4, rng, 1.2);
    wx.strokeStyle = 'rgba(30,20,10,0.6)'; wx.lineWidth = 2; for (let y = 0; y < 256; y += 32) { wx.beginPath(); wx.moveTo(0, y); wx.lineTo(256, y); wx.stroke(); }
    for (let i = 0; i < 120; i++) { wx.strokeStyle = 'rgba(40,26,14,0.25)'; wx.lineWidth = 1; const yy = rng() * 256; wx.beginPath(); wx.moveTo(0, yy); wx.bezierCurveTo(80, yy + 3, 170, yy - 3, 256, yy); wx.stroke(); }
    T.wood = toTex(w); T.woodN = normalMap(w, 3);
    const m = canvas(128), mx = m.getContext('2d');
    paintNoise(mx, 128, [[0, [190, 190, 190]], [1, [235, 235, 235]]], 4, 3, rng, 0.8);
    speckle(mx, 128, 60, ['#5a3a20', '#3a2a1a', '#777'], 0.5, 2.5, rng, 0.6);
    T.metal = toTex(m);
  }
  // ---- hospital: floor tiles, walls, ceiling
  {
    const c = canvas(256), x = c.getContext('2d');
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const v = 190 + ((i + j) % 2) * 22 + rng() * 10; x.fillStyle = `rgb(${v},${v + 2},${v - 4})`; x.fillRect(i * 64, j * 64, 64, 64); }
    x.strokeStyle = 'rgba(80,80,80,0.5)'; x.lineWidth = 2;
    for (let i = 0; i <= 256; i += 64) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 256); x.stroke(); x.beginPath(); x.moveTo(0, i); x.lineTo(256, i); x.stroke(); }
    speckle(x, 256, 80, ['rgba(70,60,40,0.6)', 'rgba(40,40,40,0.5)'], 1, 6, rng, 0.5);
    T.tiles = toTex(c); T.tilesN = normalMap(c, 2);
    const w = canvas(256), wx2 = w.getContext('2d');
    paintNoise(wx2, 256, [[0, [170, 186, 172]], [1, [206, 216, 204]]], 4, 4, rng, 0.9);
    wx2.fillStyle = 'rgba(60,90,80,0.9)'; wx2.fillRect(0, 196, 256, 6);
    wx2.fillStyle = 'rgba(40,40,35,0.25)'; wx2.fillRect(0, 220, 256, 36);
    for (let kk = 0; kk < 10; kk++) { wx2.fillStyle = `rgba(30,25,20,${0.08 + rng() * 0.12})`; wx2.fillRect(rng() * 256, rng() * 120, 3 + rng() * 10, 60 + rng() * 140); }
    T.hospWall = toTex(w);
    const ce = canvas(128), cx2 = ce.getContext('2d');
    cx2.fillStyle = '#c8c8c0'; cx2.fillRect(0, 0, 128, 128); cx2.strokeStyle = '#8a8a84'; cx2.lineWidth = 2; cx2.strokeRect(1, 1, 126, 126);
    speckle(cx2, 128, 200, ['#aaa', '#999'], 0.5, 1, rng, 0.6);
    T.ceiling = toTex(ce);
  }
  // ---- foliage cards (alpha): autumn leaf clusters, spruce branches, grass tufts
  {
    const c = canvas(256), x = c.getContext('2d');
    const cols = ['#7a6a22', '#8a5a1e', '#a0681c', '#5a6a28', '#6e7a30', '#b08a2a', '#7a3a18'];
    for (let i = 0; i < 900; i++) {
      const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * 118, px = 128 + Math.cos(a) * r, py = 128 + Math.sin(a) * r * 0.9;
      x.fillStyle = cols[(rng() * cols.length) | 0]; x.globalAlpha = 0.85 + rng() * 0.15;
      x.save(); x.translate(px, py); x.rotate(rng() * 6.28); x.beginPath(); x.ellipse(0, 0, 5 + rng() * 4, 2.5 + rng() * 2, 0, 0, 7); x.fill();
      x.fillStyle = 'rgba(0,0,0,0.25)'; x.fillRect(-4, -0.4, 8, 0.8); x.restore();
    }
    x.globalAlpha = 1;
    T.leaves = toTex(c, false);
    const n = canvas(256), nx = n.getContext('2d');
    nx.strokeStyle = '#2a1e12'; nx.lineWidth = 3; nx.beginPath(); nx.moveTo(128, 250); nx.lineTo(128, 8); nx.stroke();
    for (let i = 0; i < 1400; i++) {
      const y = 10 + rng() * 236, spread = (1 - y / 256) * 120 + 10, side = rng() < 0.5 ? -1 : 1;
      const len = rng() * spread;
      nx.strokeStyle = ['#1e3a22', '#24442a', '#2e4a2c', '#18301c'][(rng() * 4) | 0]; nx.lineWidth = 1.6;
      nx.beginPath(); nx.moveTo(128, y); nx.lineTo(128 + side * len, y + 8 + rng() * 10); nx.stroke();
    }
    T.needles = toTex(n, false);
    const gtuft = canvas(128), gx = gtuft.getContext('2d');
    for (let i = 0; i < 70; i++) {
      const bx = 10 + rng() * 108, h = 50 + rng() * 75, lean = (rng() - 0.5) * 40;
      const grd = gx.createLinearGradient(0, 128, 0, 128 - h); grd.addColorStop(0, '#2a3a18'); grd.addColorStop(1, rng() < 0.3 ? '#a89850' : '#7a8a40');
      gx.fillStyle = grd; gx.beginPath(); gx.moveTo(bx - 2.5, 128); gx.quadraticCurveTo(bx + lean * 0.4, 128 - h * 0.6, bx + lean, 128 - h); gx.quadraticCurveTo(bx + lean * 0.4 + 1, 128 - h * 0.6, bx + 2.5, 128); gx.fill();
    }
    T.grassBlades = toTex(gtuft, false);
  }
  // ---- fabric + skin for zombies
  {
    const c = canvas(256), x = c.getContext('2d');
    paintNoise(x, 256, [[0, [190, 190, 190]], [1, [236, 236, 236]]], 16, 3, rng, 0.8);
    x.strokeStyle = 'rgba(0,0,0,0.06)'; x.lineWidth = 1; for (let i = 0; i < 256; i += 3) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 256); x.stroke(); }
    for (let i = 0; i < 14; i++) { const g2 = x.createLinearGradient(0, 0, 40, 0); x.strokeStyle = 'rgba(0,0,0,0.18)'; x.lineWidth = 3 + rng() * 5; x.beginPath(); const yy = rng() * 256; x.moveTo(0, yy); x.bezierCurveTo(80, yy + 20 * (rng() - 0.5), 170, yy + 30 * (rng() - 0.5), 256, yy); x.stroke(); }
    const fabricH = canvas(256); fabricH.getContext('2d').drawImage(c, 0, 0);
    for (let i = 0; i < 14; i++) { x.fillStyle = i < 10 ? `rgba(${80 + rng() * 60},6,6,${0.55 + rng() * 0.4})` : 'rgba(40,30,20,0.5)'; x.beginPath(); x.arc(rng() * 256, rng() * 256, 6 + rng() * 26, 0, 7); x.fill(); speckle(x, 256, 12, ['rgba(110,8,8,0.8)'], 1, 3, rng); }
    x.strokeStyle = 'rgba(20,10,10,0.7)'; x.lineWidth = 2; for (let i = 0; i < 8; i++) { x.beginPath(); const a = rng() * 256, b = rng() * 256; x.moveTo(a, b); x.lineTo(a + 12, b + 30); x.lineTo(a - 4, b + 50); x.stroke(); }
    T.fabric = toTex(c); T.fabricN = normalMap(fabricH, 3);
    const s = canvas(256, 128), sx = s.getContext('2d');
    paintNoise(sx, 128, [[0, [200, 205, 190]], [1, [236, 238, 226]]], 8, 4, rng, 1.2); sx.drawImage(s, 0, 0, 128, 128, 128, 0, 128, 128);
    for (let i = 0; i < 40; i++) { sx.strokeStyle = `rgba(${60 + rng() * 40},${70 + rng() * 40},${110 + rng() * 40},0.3)`; sx.lineWidth = 1; sx.beginPath(); let a = rng() * 128, b = rng() * 128; sx.moveTo(a, b); for (let j = 0; j < 5; j++) { a += (rng() - 0.5) * 18; b += (rng() - 0.5) * 18; sx.lineTo(a, b); } sx.stroke(); }
    for (let i = 0; i < 8; i++) { sx.fillStyle = `rgba(${110 + rng() * 40},8,8,0.75)`; sx.beginPath(); sx.arc(rng() * 128, rng() * 128, 3 + rng() * 8, 0, 7); sx.fill(); }
    // face (right half): sunken eyes, gaping mouth, wounds
    sx.fillStyle = 'rgba(45,30,30,0.85)'; sx.beginPath(); sx.ellipse(170, 48, 13, 9, 0, 0, 7); sx.fill(); sx.beginPath(); sx.ellipse(214, 48, 13, 9, 0, 0, 7); sx.fill();
    sx.fillStyle = 'rgba(15,8,8,1)'; sx.beginPath(); sx.ellipse(170, 49, 8, 6, 0, 0, 7); sx.fill(); sx.beginPath(); sx.ellipse(214, 49, 8, 6, 0, 0, 7); sx.fill();
    sx.fillStyle = 'rgba(235,225,160,0.95)'; sx.beginPath(); sx.arc(172, 48, 2.2, 0, 7); sx.fill(); sx.beginPath(); sx.arc(212, 48, 2.2, 0, 7); sx.fill();
    sx.fillStyle = 'rgba(120,90,90,0.5)'; sx.fillRect(188, 55, 8, 22);
    sx.fillStyle = 'rgba(30,4,4,1)'; sx.beginPath(); sx.ellipse(192, 98, 22, 13, 0, 0, 7); sx.fill();
    sx.fillStyle = 'rgba(210,198,160,0.95)'; for (let i = 0; i < 7; i++) { sx.fillRect(176 + i * 5, 87, 3, 5); sx.fillRect(177 + i * 5, 106, 3, 4); }
    sx.fillStyle = 'rgba(120,0,0,0.85)'; sx.fillRect(184, 108, 6, 18); sx.fillRect(198, 110, 4, 14);
    T.skin = toTex(s, false); T.skinN = normalMap(s, 3, false);
  }
  // ---- sprites
  T.blood = spriteTex(64, (x, s) => { for (let i = 0; i < 14; i++) { x.fillStyle = `rgba(${90 + rng() * 60},0,0,${0.5 + rng() * 0.5})`; x.beginPath(); x.arc(s / 2 + (rng() - 0.5) * s * 0.6, s / 2 + (rng() - 0.5) * s * 0.6, 3 + rng() * 10, 0, 7); x.fill(); } });
  T.flash = spriteTex(64, (x, s) => {
    const g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(255,250,220,1)'); g.addColorStop(0.25, 'rgba(255,200,80,0.9)'); g.addColorStop(1, 'rgba(255,120,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, s, s); x.strokeStyle = 'rgba(255,220,140,0.9)'; x.lineWidth = 3;
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + rng(); x.beginPath(); x.moveTo(s / 2, s / 2); x.lineTo(s / 2 + Math.cos(a) * s / 2, s / 2 + Math.sin(a) * s / 2); x.stroke(); }
  });
  T.smoke = spriteTex(64, (x, s) => { for (let i = 0; i < 10; i++) { const g = x.createRadialGradient(0, 0, 0, 0, 0, 12 + rng() * 14); g.addColorStop(0, 'rgba(255,255,255,0.35)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.save(); x.translate(s / 2 + (rng() - 0.5) * 24, s / 2 + (rng() - 0.5) * 24); x.fillStyle = g; x.fillRect(-32, -32, 64, 64); x.restore(); } });
  T.hole = spriteTex(32, (x, s) => { const g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.3, 'rgba(20,20,20,0.9)'); g.addColorStop(0.6, 'rgba(60,60,60,0.4)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, s, s); });
  T.fire = spriteTex(64, (x, s) => { const g = x.createRadialGradient(s / 2, s * 0.65, 0, s / 2, s * 0.6, s / 2); g.addColorStop(0, 'rgba(255,240,180,1)'); g.addColorStop(0.3, 'rgba(255,150,40,0.85)'); g.addColorStop(0.7, 'rgba(200,40,0,0.35)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, s, s); });
  T.glow = spriteTex(64, (x, s) => { const g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.2, 'rgba(255,255,255,0.5)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, s, s); });
  return T;
}

function spriteTex(s, draw) {
  const c = canvas(s), x = c.getContext('2d'); draw(x, s);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function textTexture(text, { w = 512, h = 128, bg = '#1b3a6b', fg = '#fff', font = 'bold 64px sans-serif' } = {}) {
  const c = canvas(w, h), x = c.getContext('2d');
  x.fillStyle = bg; x.fillRect(0, 0, w, h);
  x.fillStyle = fg; x.font = font; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(text, w / 2, h / 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
