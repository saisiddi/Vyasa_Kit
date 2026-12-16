// Demo harness: records the REAL extension UI on the demo page (screencast frames -> ffmpeg). No voiceover; burned-in captions.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { startServer } from './server.mjs';
import { launch } from './cdp.mjs';

const SCR = '' + (process.env.TMPDIR || '/tmp') + '/vk-demo';
const FR = `${SCR}/frames`;
fs.rmSync(FR, { recursive: true, force: true }); fs.mkdirSync(FR, { recursive: true });
const OUT = new URL('../../video/vyasa-kit-demo.mp4', import.meta.url).pathname;
const BASE = 'http://127.0.0.1:8765/tools/demo/portal.html?demo=1';
const srv = await startServer();
const b = await launch({ width: 960, height: 540, port: 9555 });
const W = 960, H = 540; // CSS px; device scale 2 => 1920x1080 frames

const OVERLAY = `(()=>{
const st=document.createElement('style');st.textContent=\`
#vk-cap{position:fixed;left:20px;bottom:20px;max-width:540px;background:#1a1a1e;border:1px solid #2c2c32;color:#fff;font:500 20px/1.3 "Noto Sans","Adwaita Sans",sans-serif;padding:12px 18px;border-radius:10px;z-index:2147483647;transition:opacity .35s;opacity:0}
#vk-cur{position:fixed;left:0;top:0;width:26px;height:26px;pointer-events:none;z-index:2147483647;transform:translate(-100px,-100px)}
.vk-ring{position:fixed;width:34px;height:34px;margin:-17px 0 0 -17px;border:3px solid #378ADD;border-radius:50%;pointer-events:none;z-index:2147483647;animation:vkr .5s ease-out forwards}
@keyframes vkr{from{transform:scale(.3);opacity:1}to{transform:scale(1.6);opacity:0}}
#vk-card{position:fixed;inset:0;background:#121214;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;z-index:2147483647;text-align:center;transition:opacity .6s;font-family:"Noto Sans","Adwaita Sans",sans-serif}
#vk-card h1{font-size:46px;margin:0;font-weight:500}#vk-card p{font-size:22px;margin:0;color:#a3a3ab}#vk-card .t{font-size:19px;color:#8a8a91;font-weight:400}
\`;document.head.appendChild(st);
const cap=document.createElement('div');cap.id='vk-cap';document.body.appendChild(cap);
const cur=document.createElement('div');cur.id='vk-cur';cur.innerHTML='<svg viewBox="0 0 24 24" width="26" height="26"><path d="M3 2l17 8-7.5 2L9 20z" fill="#fff" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/></svg>';document.body.appendChild(cur);
document.addEventListener('mousemove',e=>{cur.style.transform='translate('+e.clientX+'px,'+e.clientY+'px)'},true);
document.addEventListener('mousedown',e=>{const r=document.createElement('div');r.className='vk-ring';r.style.left=e.clientX+'px';r.style.top=e.clientY+'px';document.body.appendChild(r);setTimeout(()=>r.remove(),600)},true);
window.__cap=(t)=>{cap.style.opacity=t?1:0;if(t)cap.textContent=t};
window.__card=(h,p,t)=>{let c=document.getElementById('vk-card');if(!c){c=document.createElement('div');c.id='vk-card';document.body.appendChild(c)}c.style.opacity=1;c.style.pointerEvents='auto';c.innerHTML='<h1>'+h+'</h1><p>'+p+'</p><div class="t">'+t+'</div>'};
window.__cardOff=()=>{const c=document.getElementById('vk-card');if(c){c.style.opacity=0;c.style.pointerEvents='none'}};
})()`;

let n = 0, lastTs = null; const frames = [];
b.on('Page.screencastFrame', (p) => {
  const f = `${FR}/f${String(++n).padStart(6, '0')}.jpg`;
  fs.writeFileSync(f, Buffer.from(p.data, 'base64'));
  frames.push({ f, ts: p.metadata.timestamp });
  b.send('Page.screencastFrameAck', { sessionId: p.sessionId }).catch(() => {});
});

// smooth, eased pointer movement (dispatches real mouse events; the overlay cursor follows them)
let mx = 700, my = 300;
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
async function moveTo(x, y, ms = 900) {
  const steps = Math.max(8, Math.round(ms / 16)); const x0 = mx, y0 = my;
  for (let i = 1; i <= steps; i++) { const e = ease(i / steps); await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x0 + (x - x0) * e, y: y0 + (y - y0) * e }); await b.sleep(16); }
  mx = x; my = y;
}
async function clickAt(x, y) { await moveTo(x, y); await b.sleep(150); await b.mouse('mousePressed', x, y); await b.sleep(70); await b.mouse('mouseReleased', x, y); await b.sleep(250); }
const ctr = (expr) => b.eval(`(()=>{const q=(${expr}).getBoundingClientRect();return {x:q.x+q.width/2,y:q.y+q.height/2}})()`);
async function scrollPanel(to, ms) { // eased scroll of the panel's own scrollbar
  const from = await b.eval(`document.getElementById('sv-panel').scrollTop`);
  const steps = Math.round(ms / 33);
  for (let i = 1; i <= steps; i++) { await b.eval(`document.getElementById('sv-panel').scrollTop=${from + (to - from) * ease(i / steps)}`); await b.sleep(33); }
}
const cap = async (t, hold) => { await b.eval(`__cap(${JSON.stringify(t)})`); await b.sleep(hold); };

try {
  await b.viewport(W, H, 2);
  await b.goto(BASE); await b.eval('localStorage.clear()');
  await b.goto(BASE); await b.sleep(500);
  await b.eval(OVERLAY);
  await b.eval(`__card('Vyasa Kit (Unofficial)','Attendance, subject by subject: skip or attend?','Unofficial - not affiliated with S-VYASA · Sample data on a demo page')`);
  await b.send('Page.startScreencast', { format: 'jpeg', quality: 88, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 });
  await b.sleep(4500);                                              // (a) title card
  await b.eval('__cardOff()'); await b.sleep(700);
  await cap('Open your attendance page and the panel appears', 3300);   // (b)
  await b.eval('__cap("")');
  await cap('How many subjects are below 75%, and what the worst one needs', 3800);   // (c)
  await b.eval(`__cap("Every subject, worst first")`);
  await scrollPanel(await b.eval(`(()=>{const p=document.getElementById('sv-panel');const t=p.querySelector('.sv-section-hdr');return p.scrollTop+t.getBoundingClientRect().top-p.getBoundingClientRect().top-64})()`), 1400);
  await b.sleep(1800);
  // (d) open a subject: next-class effect and the planner
  await cap('Open a subject to plan: attend or skip a few classes', 1200);
  let p = await ctr(`[...document.querySelectorAll('#sv-panel .sv-row')].find(x=>x.dataset.k==='DT').querySelector('.sv-row-btn')`);
  await clickAt(p.x, p.y); await b.sleep(500);
  for (let i = 0; i < 2; i++) { p = await ctr(`[...document.querySelectorAll('#sv-panel .sv-row')].find(x=>x.dataset.k==='DT').querySelector('.sv-step[data-d="1"]')`); await clickAt(p.x, p.y); await b.sleep(300); }
  await cap('3 classes: what skipping or attending would do to the percentage', 4200);
  p = await ctr(`[...document.querySelectorAll('#sv-panel .sv-row')].find(x=>x.dataset.k==='DT').querySelector('.sv-row-btn')`); await clickAt(p.x, p.y); await b.sleep(500);
  // (e) calendar: auto-read fills the days while idle
  await b.eval(`__cap("")`); await scrollPanel(0, 500);
  await cap('Pick a course and Calendar: the days fill in by themselves', 1200);
  await b.eval(`(()=>{const s=document.getElementById('course');s.value='AM';s.dispatchEvent(new Event('change',{bubbles:true}))})()`); await b.sleep(1000);
  await b.eval(`(()=>{const s=document.getElementById('mode');s.value='calendar';s.dispatchEvent(new Event('change',{bubbles:true}))})()`);
  await cap('While you are idle it opens each day to read present or absent', 4500);
  await cap('Stop it with one click, or turn it off in the footer', 3800);
  // (f) CIA marks as printed
  await b.eval(`location.hash='#/assessment-angular/assessment/student/scores/overall'`); await b.sleep(1500);
  await cap('CIA marks exactly as printed; a dash is "not published", never zero', 4500);
  await b.eval(`location.hash='#/attendance-angular/attendance/student/subjectwise'`); await b.sleep(1500);
  await b.eval(`(()=>{const s=document.getElementById('course');s.value='all';s.dispatchEvent(new Event('change',{bubbles:true}))})()`); await b.sleep(2500);
  // (g) read-at time and stale warning
  await b.eval(`__cap("")`); await scrollPanel(0, 400); await b.sleep(300);
  await cap('"Data read" time is always shown', 3000);
  await b.eval(`window.__skew = 13*60*1000; renderPanel()`); await b.sleep(400);
  await cap('After 10 minutes it warns the data may be out of date', 4200);
  await b.eval(`window.__skew = 0; renderPanel()`); await b.sleep(300);
  // (h) clear saved data, two-step confirm
  await b.eval(`__cap("")`); await scrollPanel(99999, 1500);
  await cap('Clear saved data: first click asks to confirm', 1000);
  p = await ctr(`document.getElementById('sv-clear')`); await clickAt(p.x, p.y); await b.sleep(1800);
  await cap('Second click clears everything this extension saved', 900);
  p = await ctr(`document.getElementById('sv-clear')`); await clickAt(p.x, p.y); await b.sleep(3300);
  await b.eval(`__cap("")`);
  // (i) end card
  await b.eval(`__card('Vyasa Kit (Unofficial)','Local only. No network requests. Nothing leaves your browser.','Unofficial - not affiliated with S-VYASA · Sample data on a demo page')`);
  await b.sleep(5000);
  await b.send('Page.stopScreencast'); await b.sleep(300);
} finally { await b.close(); srv.close(); }

// frames -> mp4 (one encode)
const list = [];
for (let i = 0; i < frames.length; i++) { const d = i + 1 < frames.length ? Math.max(0.001, frames[i + 1].ts - frames[i].ts) : 1; list.push(`file '${frames[i].f}'`, `duration ${d.toFixed(4)}`); }
list.push(`file '${frames[frames.length - 1].f}'`);
fs.writeFileSync(`${SCR}/frames.txt`, list.join('\n'));
console.log('frames:', frames.length, 'span s:', (frames[frames.length - 1].ts - frames[0].ts).toFixed(1));
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', `${SCR}/frames.txt`, '-vf', 'scale=1920:1080:flags=lanczos,fps=30,format=yuv420p',
  '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-movflags', '+faststart', '-an', OUT]);
console.log('wrote', OUT);
