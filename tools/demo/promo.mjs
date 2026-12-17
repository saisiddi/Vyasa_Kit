// Demo harness: renders the 440x280 small promo tile (HTML -> PNG, RGB, no alpha).
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { launch } from './cdp.mjs';
fs.mkdirSync((process.env.TMPDIR || '/tmp') + '/vk-demo', { recursive: true });
const logo = fs.readFileSync(new URL('../../assets/logo.svg', import.meta.url), 'utf8').replace(/ width="128" height="128"/, ' width="72" height="72"');
const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0}
body{width:440px;height:280px;overflow:hidden;font-family:"Noto Sans","Adwaita Sans","Liberation Sans",sans-serif;color:#f2f2f4;background:#121214;padding:32px;position:relative}
.row{display:flex;align-items:center;gap:16px}
h1{font-size:40px;line-height:1.15;font-weight:500;letter-spacing:-.5px}
.u{font-size:16px;font-weight:400;color:#a3a3ab;margin-top:4px}
.tag{margin-top:32px;font-size:20px;line-height:1.5;font-weight:400;max-width:376px;color:#f2f2f4}
.tag b{font-weight:500;color:#1ea278}
.small{position:absolute;left:32px;bottom:24px;font-size:12px;color:#8a8a91}
</style></head><body>
<div class="row">${logo}<div><h1>Vyasa Kit</h1><div class="u">(Unofficial)</div></div></div>
<p class="tag">Attendance, subject by subject: <b>skip</b> or <b>attend</b>? Know before you decide.</p>
<div class="small">Not affiliated with S-VYASA</div></body></html>`;
const b = await launch({ width: 440, height: 280, port: 9555 });
try {
  await b.viewport(440, 280, 1);
  await b.send('Page.navigate', { url: 'about:blank' }); await b.sleep(200);
  const { frameTree } = await b.send('Page.getFrameTree');
  await b.send('Page.setDocumentContent', { frameId: frameTree.frame.id, html }); await b.sleep(400);
  await b.shot('' + (process.env.TMPDIR || '/tmp') + '/vk-demo/promo-raw.png');
  execFileSync('magick', ['' + (process.env.TMPDIR || '/tmp') + '/vk-demo/promo-raw.png', '-alpha', 'off', '-type', 'TrueColor', '-strip', 'PNG24:' + new URL('../../store/promo-440x280.png', import.meta.url).pathname]);
  console.log('wrote promo');
} finally { await b.close(); }
