// Demo harness: renders the REAL extension UI on the synthetic demo portal (tools/demo/portal.html?demo=1, invented data)
// and composes the five store screenshots (1280x800, RGB, no alpha) in the dark Vyasa Kit style. Run after any UI change.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { startServer } from './server.mjs';
import { launch } from './cdp.mjs';

const OUT = (process.env.TMPDIR || '/tmp') + '/vk-demo/shots';
const STORE = new URL('../../store/', import.meta.url).pathname;
fs.mkdirSync(OUT, { recursive: true });
const BASE = 'http://127.0.0.1:8765';
const PORTAL = `${BASE}/tools/demo/portal.html?demo=1`;
const srv = await startServer();
const b = await launch({ width: 1280, height: 800, port: 9555 });
const b64 = (f) => 'data:image/png;base64,' + fs.readFileSync(f).toString('base64');
const logo = fs.readFileSync(new URL('../../assets/logo.svg', import.meta.url), 'utf8').replace(/ width="128" height="128"/, ' width="44" height="44"');

async function fresh(h) {
  await b.viewport(1280, h, 2);
  await b.goto(PORTAL);
  await b.eval('localStorage.clear()');
  await b.goto(PORTAL);
  await b.sleep(2200);
}
async function panelShot(name) {
  await b.eval(`document.getAnimations().forEach((a) => { try { a.finish(); } catch (_) {} })`);
  const r = await b.rect('#sv-panel');
  await b.shot(`${OUT}/${name}.png`, r);
  return { img: `${OUT}/${name}.png`, w: Math.round(r.width), h: Math.round(r.height) };
}
const scrollPanel = (expr) => b.eval(`(()=>{const p=document.getElementById('sv-panel');p.scrollTop=${expr};})()`);

const CSS = `
*{box-sizing:border-box;margin:0}
body{width:1280px;height:800px;overflow:hidden;font-family:"Noto Sans","Adwaita Sans","Liberation Sans",sans-serif;color:#f2f2f4;background:#121214;position:relative;font-variant-numeric:tabular-nums}
.brand{position:absolute;left:80px;top:48px;display:flex;align-items:center;gap:12px;font-size:20px;font-weight:500}
h1{font-size:56px;line-height:1.1;font-weight:500;letter-spacing:-0.5px}
p.sub{font-size:24px;line-height:1.5;color:#a3a3ab;margin-top:20px}
.bar{width:64px;height:4px;border-radius:2px;background:#1D9E75;margin-bottom:24px}
.shot{position:absolute;border-radius:12px;overflow:hidden;border:1px solid #2c2c32}
.shot img{display:block}
.tag{position:absolute;left:80px;bottom:36px;border:1px solid #2c2c32;color:#a3a3ab;font-size:16px;padding:4px 16px;border-radius:16px}
.foot{position:absolute;left:80px;bottom:84px;font-size:16px;color:#8a8a91}
body.top .tag{left:auto;right:80px;top:52px;bottom:auto}body.top .foot{left:auto;right:80px;top:92px;bottom:auto}
`;
const page = (inner, cls = '') => `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${CSS}</style></head><body class="${cls}"><div class="brand">${logo}<span>Vyasa Kit</span></div>${inner}
<div class="tag">Sample data</div><div class="foot">Vyasa Kit (Unofficial) · not affiliated with S-VYASA</div></body></html>`;
const imgBox = (p, x, y) => `<div class="shot" style="left:${x}px;top:${y}px;width:${p.w}px;height:${p.h}px"><img src="${b64(p.img)}" width="${p.w}" height="${p.h}"></div>`;
const side = (title, sub, p) => page(`<div style="position:absolute;left:80px;top:200px;width:560px"><div class="bar"></div><h1>${title}</h1><p class="sub">${sub}</p></div>${imgBox(p, 760, Math.max(24, Math.round((800 - p.h) / 2)))}`);
const two = (title, sub, ps) => page(`<div style="position:absolute;left:80px;top:120px;width:1120px"><div class="bar" style="margin-bottom:16px"></div><h1 style="font-size:48px">${title}</h1><p class="sub" style="font-size:22px;margin-top:12px">${sub}</p></div>${imgBox(ps[0], 80, 290)}${imgBox(ps[1], 520, 290)}`, 'top');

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
const pick = (id, v) => b.eval(`(()=>{const s=document.getElementById('${id}');s.value=${JSON.stringify(v)};s.dispatchEvent(new Event('change',{bubbles:true}))})()`);

try {
  // 1: the verdict and the subjects worst first (two crops of the same panel; the second is the panel scrolled to the rows)
  await fresh(480);
  const s1a = await panelShot('s1a');
  await scrollPanel(`p.querySelector('.sv-section-hdr').offsetTop - 64`); await b.sleep(300);
  const s1b = await panelShot('s1b');
  await compose(1, two('Know before you skip', 'How many subjects are below 75%, and what each one needs, worst first.', [s1a, s1b]));

  // 2: one subject open: the next-class effect and the planner
  await fresh(640);
  await b.eval(`(()=>{const p=document.getElementById('sv-panel');const r=[...p.querySelectorAll('.sv-row')].find(x=>x.dataset.k==='DT');p.scrollTop=r.offsetTop-260;})()`); await b.sleep(300);
  const pos = await b.eval(`(()=>{const r=[...document.querySelectorAll('#sv-panel .sv-row')].find(x=>x.dataset.k==='DT');const q=r.querySelector('.sv-row-btn').getBoundingClientRect();return {x:q.x+q.width/2,y:q.y+q.height/2}})()`);
  await b.click(pos.x, pos.y); await b.sleep(400);
  for (let i = 0; i < 2; i++) { // plan 3 classes
    const plus = await b.eval(`(()=>{const r=[...document.querySelectorAll('#sv-panel .sv-row')].find(x=>x.dataset.k==='DT');const q=r.querySelector('.sv-step[data-d="1"]').getBoundingClientRect();return {x:q.x+q.width/2,y:q.y+q.height/2}})()`);
    await b.click(plus.x, plus.y); await b.sleep(250);
  }
  await b.eval(`(()=>{const p=document.getElementById('sv-panel');const r=[...p.querySelectorAll('.sv-row')].find(x=>x.dataset.k==='DT');p.scrollTop=r.offsetTop-96;})()`);
  await b.sleep(300); await b.mouse('mouseMoved', 300, 300); await b.sleep(300);
  const s2 = await panelShot('s2');
  await compose(2, side('Plan before you decide', 'Open a subject, pick a number of classes, and see where attending or skipping them would leave you.', s2));

  // 3: the calendar fills itself (auto-read opens the day cells while you are idle)
  await fresh(660);
  await pick('course', 'AM'); await b.sleep(900); await pick('mode', 'calendar'); await b.sleep(11000);
  await scrollPanel('0'); await b.mouse('mouseMoved', 300, 700);
  const s3 = await panelShot('s3');
  await compose(3, side('Your calendar fills itself', 'Present and absent for every day, read from your own calendar while you are idle. Stop it with one click, or turn it off.', s3));

  // 4: CIA marks exactly as printed
  await fresh(640);
  await b.eval(`location.hash = '#/assessment-angular/assessment/student/scores/overall'`); await b.sleep(3500);
  const s4 = await panelShot('s4');
  await compose(4, side('Marks, exactly as printed', 'IA-1, IA-2 and the IA total as the page shows them. A dash on the page is shown as not published, never as zero.', s4));

  // 5: the toolbar badge and popup, from the real badge logic and the state icon
  await fresh(700);
  const badge = await b.eval(`(async()=>{const src=await (await fetch('/badge.js')).text();const f=new Function(src+'; return svBadgeState;')();const r=JSON.parse(localStorage.getItem('stub:svyasaAttendance'));return f(r,null,Date.now());})()`);
  await b.viewport(380, 600, 2);
  await b.goto(`${BASE}/popup.html`); await b.sleep(1400);
  const ph = await b.eval(`Math.min(600, document.documentElement.scrollHeight)`);
  await b.shot(`${OUT}/s5.png`, { x: 0, y: 0, width: 380, height: ph });
  const pop = { img: `${OUT}/s5.png`, w: 380, h: ph };
  const tip = String(badge.title).split('\n').map((l) => `<div>${l.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</div>`).join('');
  const tb = `<div style="position:absolute;left:760px;top:36px;width:380px;height:56px;border-radius:12px;background:#1a1a1e;border:1px solid #2c2c32;display:flex;align-items:center;justify-content:flex-end;padding:0 16px;gap:12px">
      <span style="font-size:14px;color:#8a8a91;margin-right:auto">Browser toolbar</span>
      <span style="position:relative;display:inline-block;width:36px;height:36px"><img src="${b64(new URL(`../../icons/badge-${badge.iconKey}-32.png`, import.meta.url).pathname)}" width="32" height="32" style="border-radius:6px"><span style="position:absolute;right:-6px;bottom:-4px;min-width:20px;height:18px;padding:0 4px;border-radius:9px;font:500 12px/18px sans-serif;color:#fff;text-align:center;background:${badge.color}">${badge.text}</span></span></div>
    <div style="position:absolute;left:760px;top:104px;width:380px;font-size:14px;line-height:1.5;color:#a3a3ab;background:#222227;border:1px solid #2c2c32;border-radius:8px;padding:8px 12px">${tip}</div>`;
  await compose(5, page(`<div style="position:absolute;left:80px;top:200px;width:560px"><div class="bar"></div><h1>Also in your toolbar</h1><p class="sub">A badge and a popup say the same thing. Hover the icon for the one-line reason.</p></div>${tb}${imgBox(pop, 760, 180)}`));
} finally { await b.close(); srv.close(); }
