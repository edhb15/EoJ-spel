#!/usr/bin/env node
// Minimal static file server for local play: node tools/serve.mjs [port]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const root = process.env.ROOT ? path.resolve(process.env.ROOT) : path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const port = Number(process.argv[2] || 8080);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.gz': 'application/octet-stream', '.png': 'image/png', '.stl': 'model/stl' };
http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(root, p);
  if (!f.startsWith(root)) { res.writeHead(403); return res.end(); }
  // Inside the EoJ-spel repo the page also loads ../../shared/eoj.js (resolves to /shared/… here).
  const shared = path.join(root, '..', '..', 'shared');
  let alt = p.startsWith('/shared/') ? path.join(root, '..', '..', p) : null;
  if (alt && !alt.startsWith(shared + path.sep)) alt = null;
  fs.readFile(f, (err, data) => {
    if (err && alt) return fs.readFile(alt, (e2, d2) => send(e2, d2, alt));
    send(err, data, f);
  });
  function send(err, data, f) {
    if (err) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  }
}).listen(port, () => console.log(`TVÄTTBERT: RED ZONE – http://localhost:${port}/`));
