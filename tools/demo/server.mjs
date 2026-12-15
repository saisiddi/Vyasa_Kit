// Demo harness only: serves the repo over http://127.0.0.1 so the REAL shipped files can run against the demo page.
// popup.html is served with the chrome stub injected; no shipped file is modified.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '../..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json' };
const BLOCKED = /^\/(\.git|private|research|dist|video)(\/|$)/;

export function startServer(port = 8765) {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
  const stub = `window.__MANIFEST=${JSON.stringify(manifest)};\n` + fs.readFileSync(path.join(root, 'tools/demo/chrome-stub.js'), 'utf8');
  const srv = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    let p = decodeURIComponent(url.pathname);
    if (p === '/__stub.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end(stub); }
    if (BLOCKED.test(p)) { res.writeHead(404); return res.end(); }
    const file = path.join(root, p);
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end('not found'); }
    let body = fs.readFileSync(file);
    if (p === '/popup.html' || p === '/dashboard.html') body = Buffer.from(body.toString().replace('<script src="shared.js">', '<script src="/__stub.js"></script>\n  <script src="shared.js">'));
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(body);
  });
  return new Promise((r) => srv.listen(port, '127.0.0.1', () => r(srv)));
}
