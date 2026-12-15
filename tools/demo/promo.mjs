// Demo harness: renders the 440x280 small promo tile (HTML -> PNG, RGB, no alpha).
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { launch } from './cdp.mjs';
fs.mkdirSync((process.env.TMPDIR || '/tmp') + '/vk-demo', { recursive: true });
const icon = 'data:image/png;base64,' + fs.readFileSync(new URL('../../icons/icon128.png', import.meta.url)).toString('base64');
const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0}
body{width:440px;height:280px;overflow:hidden;font-family:"Noto Sans","Adwaita Sans","Liberation Sans",sans-serif;color:#fff;
 background:radial-gradient(120% 140% at 0% 0%,#6b1d1f 0%,#3a1214 55%,#1a0d0e 100%);padding:28px 30px;position:relative}
.row{display:flex;align-items:center;gap:16px}
img{width:64px;height:64px;border-radius:14px;box-shadow:0 6px 18px rgba(0,0,0,.5)}
h1{font-size:40px;line-height:1.05;font-weight:700;letter-spacing:-.5px}
.u{font-size:18px;font-weight:600;color:#f3d6d2;margin-top:4px}
.tag{margin-top:26px;font-size:21px;line-height:1.35;font-weight:600;max-width:380px}
.tag b{color:#ffd27a}
.small{position:absolute;left:30px;bottom:20px;font-size:13px;color:#e8d3cf}
.bar{position:absolute;left:30px;right:30px;top:0;height:5px;border-radius:0 0 4px 4px;background:#c24141}
</style></head><body><div class="bar"></div>
<div class="row" style="margin-top:6px"><img src="${icon}" alt=""><div><h1>Vyasa Kit</h1><div class="u">(Unofficial)</div></div></div>
<p class="tag">Attendance, subject by subject: <b>skip</b> or <b>attend</b>? Know before you decide.</p>
<div class="small">Not affiliated with S-VYASA</div></body></html>`;
const b = await launch({ width: 440, height: 280 });
try {
  await b.viewport(440, 280, 1);
  await b.send('Page.navigate', { url: 'about:blank' }); await b.sleep(200);
  const { frameTree } = await b.send('Page.getFrameTree');
  await b.send('Page.setDocumentContent', { frameId: frameTree.frame.id, html }); await b.sleep(400);
  await b.shot('' + (process.env.TMPDIR || '/tmp') + '/vk-demo/promo-raw.png');
  execFileSync('magick', ['' + (process.env.TMPDIR || '/tmp') + '/vk-demo/promo-raw.png', '-alpha', 'off', '-type', 'TrueColor', '-strip', 'PNG24:' + new URL('../../store/promo-440x280.png', import.meta.url).pathname]);
  console.log('wrote promo');
} finally { await b.close(); }
