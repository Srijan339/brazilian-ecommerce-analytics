// Capture docs/screenshots/*.png from the GitHub Pages build with headless Edge/Chrome over the
// DevTools protocol (Node 22+, no npm packages).
//   python -m http.server 8766 --directory docs      (in another terminal)
//   node src/screenshots.mjs [http://localhost:8766] [path-to-browser]
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = process.argv[2] || 'http://localhost:8766';
const BROWSER = process.argv[3] || (process.platform === 'win32'
  ? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
  : process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome');
const OUT = process.env.SHOT_OUT || join(dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'screenshots');
const PORT = 9333;
const SHOTS = [
  { name: 'dark-overview', url: '/?theme=dark#overview', w: 1440, h: 1700 },
  { name: 'light-overview', url: '/?theme=light#overview', w: 1440, h: 1700 },
  { name: 'dark-customers', url: '/?theme=dark#customers', w: 1440, h: 1900 },
  { name: 'light-delivery', url: '/?theme=light#delivery', w: 1440, h: 1900 },
  { name: 'mobile-dark', url: '/?theme=dark#overview', w: 390, h: 2200, mobile: true },
  { name: 'mobile-light', url: '/?theme=light#sales', w: 390, h: 2200, mobile: true },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = mkdtempSync(join(tmpdir(), 'olshot-'));
const proc = spawn(BROWSER, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });

let targets;
for (let i = 0; i < 50 && !targets; i++) {
  await sleep(200);
  try { targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); } catch { /* not up yet */ }
}
const page = targets.find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let seq = 0; const pending = new Map();
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
const cdp = (method, params = {}, ms = 20000) => new Promise((ok, no) => {
  const id = ++seq;
  const t = setTimeout(() => { pending.delete(id); no(new Error(method + ' timed out')); }, ms);
  pending.set(id, (m) => { clearTimeout(t); m.error ? no(new Error(method + ': ' + m.error.message)) : ok(m.result); });
  ws.send(JSON.stringify({ id, method, params }));
});
const evaluate = async (expr) => (await cdp('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result.value;

await cdp('Page.enable'); await cdp('Runtime.enable');
async function shoot(s) {
  await cdp('Emulation.setDeviceMetricsOverride', { width: s.w, height: s.h, deviceScaleFactor: 1, mobile: !!s.mobile });
  await cdp('Page.navigate', { url: BASE + s.url.replace('#', '&r=' + Date.now() + '#') });
  let ready = false;
  for (let i = 0; i < 150 && !ready; i++) {
    await sleep(200);
    ready = await evaluate(`!!(window.dash && dash.data('kpis').status === 'ok' && !document.querySelector('.ol-page:not([hidden]) .dash-skeleton'))`).catch(() => false);
  }
  if (!ready) throw new Error('page did not finish loading: ' + s.url);
  await sleep(1800); // count-up and chart animations
  await evaluate('scrollTo(0, 0)'); await sleep(300);
  const empty = await evaluate(`document.querySelectorAll('.ol-empty').length`);
  const { data } = await cdp('Page.captureScreenshot', { format: 'png' }, 60000);
  writeFileSync(join(OUT, s.name + '.png'), Buffer.from(data, 'base64'));
  console.log(`${s.name}.png  ${s.w}x${s.h}${empty ? `  (${empty} empty-state charts)` : ''}`);
}
let failed = 0;
for (const s of SHOTS.filter((x) => !process.env.SHOT_ONLY || process.env.SHOT_ONLY.split(',').includes(x.name))) {
  try { await shoot(s); } catch (e) {
    console.warn(`${s.name}: ${e.message}; retrying`);
    try { await shoot(s); } catch (e2) { console.error(`${s.name}: ${e2.message}`); failed++; }
  }
}
ws.close(); proc.kill();
await sleep(500);
try { rmSync(profile, { recursive: true, force: true }); } catch { /* browser still releasing files */ }
process.exit(failed ? 1 : 0);
