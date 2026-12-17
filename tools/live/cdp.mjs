// Live rig only: a tiny browser-level Chrome DevTools Protocol client (flat sessions, no dependencies).
import fs from 'node:fs';
import crypto from 'node:crypto';

/** Chrome derives an unpacked extension's id from its absolute path: sha256, first 32 hex digits mapped to a-p. */
export function extensionId(dir) {
  return [...crypto.createHash('sha256').update(dir).digest('hex').slice(0, 32)].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('');
}

export async function connect(port = 9333) {
  const v = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
  const ws = new WebSocket(v.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0; const pending = new Map(); const listeners = [];
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)) { const { res, rej } = pending.get(d.id); pending.delete(d.id); d.error ? rej(new Error(d.error.message)) : res(d.result); }
    else if (d.method) listeners.forEach((f) => f(d));
  };
  const send = (method, params = {}, sessionId) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params, ...(sessionId ? { sessionId } : {}) })); });
  const session = (sessionId) => ({
    sessionId,
    send: (m, p) => send(m, p, sessionId),
    on: (fn) => listeners.push((d) => d.sessionId === sessionId && fn(d)),
    /** Run a function in the page; args must be JSON. */
    async run(fn, ...args) {
      const r = await send('Runtime.evaluate', { expression: `(${fn})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true }, sessionId);
      if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception?.description || r.exceptionDetails.text).slice(0, 300));
      return r.result.value;
    },
    async shot(file) { const r = await send('Page.captureScreenshot', { format: 'png' }, sessionId); fs.writeFileSync(file, Buffer.from(r.data, 'base64')); },
    async click(x, y) {
      await send('Page.bringToFront', {}, sessionId); // a background tab ignores mouse input (the checks also open extension pages)
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }, sessionId);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 }, sessionId);
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 }, sessionId);
    },
  });
  return {
    send, session, onEvent: (fn) => listeners.push(fn),
    targets: async () => (await send('Target.getTargets')).targetInfos,
    async attach(targetId) { const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true }); return session(sessionId); },
    async open(url) { const { targetId } = await send('Target.createTarget', { url }); return { targetId, ...(await (async () => { const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true }); return session(sessionId); })()) }; },
    close: () => ws.close(),
  };
}
