// Demo harness only. A tiny stand-in for the chrome.* APIs the shipped code calls (storage, runtime, tabs),
// backed by localStorage so the demo page and the popup page share it. Not part of the extension package.
(function () {
  const P = 'stub:';
  const listeners = [];
  const realNow = Date.now.bind(Date);
  Date.now = () => realNow() + (window.__skew || 0); // lets the demo show the "may be out of date" state
  const read = (k) => { const v = localStorage.getItem(P + k); return v === null ? undefined : JSON.parse(v); };
  const fire = (changes) => setTimeout(() => listeners.forEach((f) => f(changes, 'local')), 0);
  const keysOf = (k) => (k == null ? Object.keys(localStorage).filter((x) => x.startsWith(P)).map((x) => x.slice(P.length)) : Array.isArray(k) ? k : [k]);
  window.addEventListener('storage', (e) => {
    if (!e.key || !e.key.startsWith(P)) return;
    const c = {}; c[e.key.slice(P.length)] = { oldValue: e.oldValue ? JSON.parse(e.oldValue) : undefined, newValue: e.newValue ? JSON.parse(e.newValue) : undefined };
    listeners.forEach((f) => f(c, 'local'));
  });
  window.chrome = {
    runtime: { id: 'demo-harness', getManifest: () => window.__MANIFEST, lastError: undefined, getURL: (p) => '/' + p, sendMessage: (m) => { window.__lastMsg = m; } },
    storage: {
      local: {
        get(keys, cb) { const out = {}; keysOf(keys).forEach((k) => { const v = read(k); if (v !== undefined) out[k] = v; }); setTimeout(() => cb && cb(out), 0); },
        set(obj, cb) { const ch = {}; for (const k in obj) { ch[k] = { oldValue: read(k), newValue: obj[k] }; localStorage.setItem(P + k, JSON.stringify(obj[k])); } fire(ch); cb && setTimeout(cb, 0); },
        remove(keys, cb) { const ch = {}; keysOf(keys).forEach((k) => { if (read(k) !== undefined) { ch[k] = { oldValue: read(k) }; localStorage.removeItem(P + k); } }); fire(ch); cb && setTimeout(cb, 0); },
      },
      onChanged: { addListener: (f) => listeners.push(f), removeListener: (f) => { const i = listeners.indexOf(f); if (i >= 0) listeners.splice(i, 1); } },
    },
    tabs: { create: (o) => { window.__lastTab = o; } },
  };
})();
