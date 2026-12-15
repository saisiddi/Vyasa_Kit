import { startServer } from './server.mjs';
import { launch } from './cdp.mjs';
const srv = await startServer();
const b = await launch({ width: 1280, height: 700 });
try {
  await b.viewport(1280, 700, 1);
  await b.goto('http://127.0.0.1:8765/tools/demo/index.html');
  await b.eval('localStorage.clear()'); await b.goto('http://127.0.0.1:8765/tools/demo/index.html'); await b.sleep(1500);
  console.log(await b.eval('document.getElementById("sv-panel") ? "panel ok: " + document.getElementById("sv-panel").innerText.slice(0,300).replace(/\\n/g," | ") : "NO PANEL"'));
  await b.shot('/tmp/vk-probe.png');
} finally { await b.close(); srv.close(); }
