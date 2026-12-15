// Demo harness: renders the REAL extension UI on the demo page and composes the five store screenshots (1280x800, RGB, no alpha).
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { startServer } from './server.mjs';
import { launch } from './cdp.mjs';

const OUT = (process.env.TMPDIR || '/tmp') + '/vk-demo/shots';
const STORE = new URL('../../store/', import.meta.url).pathname;
fs.mkdirSync(OUT, { recursive: true });
const BASE = 'http://127.0.0.1:8765';
const srv = await startServer();
const b = await launch({ width: 1280, height: 800 });
const b64 = (f) => 'data:image/png;base64,' + fs.readFileSync(f).toString('base64');

async function fresh(h) {
  await b.viewport(1280, h, 2);
  await b.goto(`${BASE}/tools/demo/index.html`);
  await b.eval('localStorage.clear()');
  await b.goto(`${BASE}/tools/demo/index.html`);
  await b.sleep(1800);
}
// scroll the panel so the element found by `finder` (JS expression returning an element) sits just under the sticky header
async function scrollUnderHeader(finder) {
  await b.eval(`(()=>{const p=document.getElementById('sv-panel');const el=${finder};const h=p.querySelector('.sv-header').getBoundingClientRect().height;p.scrollTop+=el.getBoundingClientRect().top-p.getBoundingClientRect().top-h-10})()`);
  await b.sleep(350);
}
async function panelShot(name) {
  const r = await b.rect('#sv-panel');
  await b.shot(`${OUT}/${name}.png`, r);
  return { img: `${OUT}/${name}.png`, w: Math.round(r.width), h: Math.round(r.height) };
}

// ── composition: dark maroon canvas, large caption, real UI image(s), "Sample data" tag ──
const CSS = `
*{box-sizing:border-box;margin:0}
body{width:1280px;height:800px;overflow:hidden;font-family:"Noto Sans","Adwaita Sans","Liberation Sans",sans-serif;color:#fff;
 background:radial-gradient(120% 120% at 15% 10%,#4a1517 0%,#241012 45%,#120d0e 100%);position:relative}
h1{font-size:58px;line-height:1.08;font-weight:700;letter-spacing:-0.5px}
p.sub{font-size:27px;line-height:1.45;color:#f0e3e0;margin-top:20px}
.bar{width:84px;height:6px;border-radius:3px;background:#c24141;margin-bottom:24px}
.shot{position:absolute;border-radius:12px;overflow:hidden;box-shadow:0 18px 60px rgba(0,0,0,.6);outline:1px solid #4a3336}
.shot img{display:block}
.tag{position:absolute;left:80px;bottom:36px;background:#fff3c4;color:#5c4300;font-size:18px;font-weight:600;padding:5px 16px;border-radius:16px}
.foot{position:absolute;right:80px;bottom:40px;font-size:17px;color:#d9c9c6}
`;
const page = (inner) => `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${CSS}</style></head><body>${inner}
<div class="tag">Sample data</div><div class="foot">Vyasa Kit (Unofficial) · not affiliated with S-VYASA</div></body></html>`;
const imgBox = (p, x, y) => `<div class="shot" style="left:${x}px;top:${y}px;width:${p.w}px;height:${p.h}px"><img src="${b64(p.img)}" width="${p.w}" height="${p.h}"></div>`;

async function compose(n, html) {
  await b.viewport(1280, 800, 1);
  await b.send('Page.navigate', { url: 'about:blank' }); await b.sleep(200);
  const { frameTree } = await b.send('Page.getFrameTree');
  await b.send('Page.setDocumentContent', { frameId: frameTree.frame.id, html });
  await b.sleep(500);
  const raw = `${OUT}/raw-${n}.png`;
  await b.shot(raw);
  execFileSync('magick', [raw, '-alpha', 'off', '-type', 'TrueColor', '-strip', `PNG24:${STORE}screenshot-${n}.png`]);
  console.log('wrote screenshot-' + n);
}
const side = (title, sub, p) => page(`<div style="position:absolute;left:80px;top:150px;width:520px"><div class="bar"></div><h1>${title}</h1><p class="sub">${sub}</p></div>${imgBox(p, 760, Math.round((800 - p.h) / 2))}`);
const top = (title, sub, ps) => page(`<div style="position:absolute;left:80px;top:44px;width:1120px"><div class="bar" style="margin-bottom:16px"></div><h1 style="font-size:50px">${title}</h1><p class="sub" style="font-size:24px;margin-top:12px">${sub}</p></div>${ps.map((p, i) => imgBox(p, 80 + i * (p.w + 40), 196)).join('')}`);

try {
  // 1: verdict + By subject list (two crops of the same panel)
  await fresh(520);
  const s1a = await panelShot('s1a');
  await scrollUnderHeader(`p.querySelector('.sv-section-title')`);
  const s1b = await panelShot('s1b');
  await compose(1, top('Know before you skip', 'Your weakest subject sets the verdict, with every subject placed against the 75% line.', [s1a, s1b]));

  // 2: one subject expanded with the what-if planner
  await fresh(640);
  const row = await b.eval(`(()=>{const r=[...document.querySelectorAll('#sv-panel .sv-row')].find(x=>x.dataset.k==='DT');const b=r.querySelector('.sv-row-btn');const q=b.getBoundingClientRect();return {x:q.x+q.width/2,y:q.y+20}})()`);
  await b.eval(`document.getElementById('sv-panel').scrollTop=0`);
  await b.eval(`(()=>{const p=document.getElementById('sv-panel');const r=[...p.querySelectorAll('.sv-row')].find(x=>x.dataset.k==='DT');p.scrollTop=r.offsetTop-300})()`);
  await b.sleep(300);
  const pos = await b.eval(`(()=>{const r=[...document.querySelectorAll('#sv-panel .sv-row')].find(x=>x.dataset.k==='DT');const q=r.querySelector('.sv-row-btn').getBoundingClientRect();return {x:q.x+q.width/2,y:q.y+q.height/2}})()`);
  await b.click(pos.x, pos.y); await b.sleep(400);
  for (let i = 0; i < 2; i++) { // plan 3 classes
    const plus = await b.eval(`(()=>{const r=[...document.querySelectorAll('#sv-panel .sv-row')].find(x=>x.dataset.k==='DT');const q=r.querySelector('.sv-step[data-d="1"]').getBoundingClientRect();return {x:q.x+q.width/2,y:q.y+q.height/2}})()`);
    await b.click(plus.x, plus.y); await b.sleep(250);
  }
  await scrollUnderHeader(`[...p.querySelectorAll('.sv-row')].find(x=>x.dataset.k==='DT')`);
  await b.mouse('mouseMoved', 300, 300); await b.sleep(400);
  const s2 = await panelShot('s2');
  await compose(2, side('Plan before you decide', 'Tap a subject, choose a number of classes, and see where skipping or attending them would leave you.', s2));

  // 3: selected-subject view
  await fresh(640);
  await b.eval(`__demo.setCourse('SYN-AM')`); await b.sleep(2300);
  await b.eval(`document.getElementById('sv-panel').scrollTop=0`);
  const s3 = await panelShot('s3');
  await compose(3, side('Filtered views stay safe', 'Pick a course or a month on the page and the panel says so, dims the verdict, and keeps your last full numbers. Nothing is overwritten.', s3));

  // 4: popup at real size + simulated toolbar badge
  await fresh(700); // (data is in the shared stub storage)
  const badge = await b.eval(`(()=>{const r=svBadge(JSON.parse(localStorage.getItem('stub:svyasaAttendance')).subjects);return r})()`);
  await b.viewport(380, 600, 2);
  await b.goto(`${BASE}/popup.html`); await b.sleep(1200);
  const ph = await b.eval(`Math.min(600, document.documentElement.scrollHeight)`);
  await b.shot(`${OUT}/s4.png`, { x: 0, y: 0, width: 380, height: ph });
  const pop = { img: `${OUT}/s4.png`, w: 380, h: ph };
  const tb = `<div style="position:absolute;left:760px;top:36px;width:380px;height:56px;border-radius:12px;background:#dfe3ea;display:flex;align-items:center;justify-content:flex-end;padding:0 16px;gap:10px">
      <span style="font-size:14px;color:#3d4756;margin-right:auto">Browser toolbar</span>
      <span style="position:relative;display:inline-block;width:36px;height:36px"><img src="${b64(new URL('../../icons/icon48.png', import.meta.url).pathname)}" width="32" height="32" style="border-radius:6px;margin:2px"><span style="position:absolute;right:-12px;bottom:-9px;min-width:22px;height:20px;border-radius:10px;background:${badge.color};color:#fff;font:700 13px/20px sans-serif;text-align:center;border:2px solid #dfe3ea;padding:0 4px">${badge.text}</span></span></div>`;
  await compose(4, page(`<div style="position:absolute;left:80px;top:150px;width:520px"><div class="bar"></div><h1>Also in your toolbar</h1><p class="sub">A badge and a popup show the same verdict. Open the portal from the popup. Everything stays on your device.</p></div>${tb}${imgBox(pop, 760, 110)}`));

  // 5: clear saved data: two-step confirm, then the empty state
  await fresh(520);
  await b.eval(`(()=>{const p=document.getElementById('sv-panel');p.scrollTop=p.scrollHeight})()`); await b.sleep(400);
  const cb = await b.eval(`(()=>{const q=document.getElementById('sv-clear').getBoundingClientRect();return {x:q.x+q.width/2,y:q.y+q.height/2}})()`);
  await b.click(cb.x, cb.y); await b.sleep(400);
  await b.mouse('mouseMoved', 300, 100);
  const s5a = await panelShot('s5a');
  const cb2 = await b.eval(`(()=>{const q=document.getElementById('sv-clear').getBoundingClientRect();return {x:q.x+q.width/2,y:q.y+q.height/2}})()`);
  await b.click(cb2.x, cb2.y); await b.sleep(900);
  await b.mouse('mouseMoved', 300, 100); await b.sleep(300);
  const s5b = await panelShot('s5b');
  await compose(5, top('Your data, your control', 'Clear saved data takes two clicks. On a shared computer, log out and clear it when you are done.', [s5a, s5b]));
} finally { await b.close(); srv.close(); }
