// Reload the unpacked extension from disk inside the RUNNING rig (browser and login stay), then reload the portal tab.
// Uses the debugging-only Extensions domain (the rig starts with --enable-unsafe-extension-debugging).
import { connect, extensionId } from './cdp.mjs';
import path from 'node:path';
const ROOT = path.resolve(import.meta.dirname, '../..');
const DIR = path.join(ROOT, 'private/rig-ext');
const ID = extensionId(DIR);
const BASE = 'https://svyasauniversity.dhi-edu.com/svyasa_svyasa/';
const br = await connect();
await br.send('Extensions.uninstall', { id: ID }).catch((e) => console.log('uninstall:', e.message));
const r = await br.send('Extensions.loadUnpacked', { path: DIR });
console.log('loaded', r.id === ID ? 'same id' : 'NEW ID ' + r.id);
await new Promise((x) => setTimeout(x, 1500));
const tg = (await br.targets()).find((t) => t.type === 'page' && t.url.startsWith(BASE));
if (tg) { const p = await br.attach(tg.targetId); await p.send('Page.reload'); }
await new Promise((x) => setTimeout(x, 5000));
console.log('portal tab reloaded');
br.close();
