// Demo harness only: a minimal Chrome DevTools Protocol client (no dependencies).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';

export async function launch({ width, height, port = 9333, bin = '/usr/bin/chromium' }) {
  const profile = fs.mkdtempSync(os.tmpdir() + '/vk-prof-');
  const proc = spawn(bin, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-sandbox', '--hide-scrollbars',
    '--force-device-scale-factor=1', '--disable-gpu', '--font-render-hinting=none', '--no-first-run', `--window-size=${width},${height}`, 'about:blank'], { stdio: 'ignore' });
  let list;
  for (let i = 0; i < 50; i++) { try { list = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); if (list.length) break; } catch (_) {} await new Promise((r) => setTimeout(r, 200)); }
  const page = list.find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0; const pending = new Map(); const handlers = new Map();
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)) { const { res, rej } = pending.get(d.id); pending.delete(d.id); d.error ? rej(new Error(JSON.stringify(d.error))) : res(d.result); }
    else if (d.method && handlers.has(d.method)) handlers.get(d.method).forEach((f) => f(d.params));
  };
  const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
  const on = (ev, f) => { if (!handlers.has(ev)) handlers.set(ev, []); handlers.get(ev).push(f); };
  const api = {
    send, on,
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    async viewport(w, h, dpr = 1) { await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr, mobile: false }); },
    async goto(url) { await send('Page.navigate', { url }); await api.sleep(600); },
    async eval(expr) { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 400)); return r.result.value; },
    async shot(file, clip) { const r = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) }); fs.writeFileSync(file, Buffer.from(r.data, 'base64')); },
    async rect(sel) { return api.eval(`(()=>{const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height}})()`); },
    async mouse(type, x, y, extra = {}) { await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...extra }); },
    async click(x, y) { await api.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }); await api.mouse('mousePressed', x, y); await api.mouse('mouseReleased', x, y); },
    async close() { try { ws.close(); } catch (_) {} proc.kill('SIGKILL'); fs.rmSync(profile, { recursive: true, force: true }); },
  };
  await send('Page.enable'); await send('Runtime.enable');
  return api;
}
