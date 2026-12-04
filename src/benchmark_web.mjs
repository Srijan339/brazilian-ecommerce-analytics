// Dashboard timing in headless Edge/Chrome over the DevTools protocol (Node 22+, no npm packages).
// Serves docs/ on port 8769, loads the Overview LOADS times with the browser cache disabled, and records,
// from inside the page (performance.now(), ms since navigation start):
//   first_chart_ms  the first chart <svg> inserted into the page
//   loaded_ms       data loaded and no loading skeleton left on the visible page
// Then times filter changes: setParams + synchronous redraw + two animation frames.
// Prints one JSON object. Called by src/benchmark.py.   node src/benchmark_web.mjs [path-to-browser]
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PY = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const LOADS = 5, CHANGES = 12, PORT = 9355, BASE = 'http://localhost:8769';
const BROWSER = process.argv[2] || (process.platform === 'win32'
  ? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
  : process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = spawn(PY, ['-m', 'http.server', '8769', '--directory', join(ROOT, 'docs')], { stdio: 'ignore' });
const profile = mkdtempSync(join(tmpdir(), 'olbench-'));
const proc = spawn(BROWSER, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
let targets;
for (let i = 0; i < 50 && !targets; i++) { await sleep(200); try { targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); } catch { /* starting */ } }
const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let seq = 0; const pending = new Map();
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
const cdp = (method, params = {}) => new Promise((ok, no) => { const id = ++seq;
  pending.set(id, (m) => (m.error ? no(new Error(method + ': ' + m.error.message)) : ok(m.result))); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (expr) => (await cdp('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result.value;
const median = (a) => { const s = [...a].sort((x, y) => x - y), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
for (let i = 0; i < 50; i++) { try { if ((await fetch(BASE + '/index.html')).ok) break; } catch { /* starting */ } await sleep(200); }

await cdp('Page.enable'); await cdp('Runtime.enable'); await cdp('Network.enable'); await cdp('Network.setCacheDisabled', { cacheDisabled: true });
await cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `
  window.__bench = {};
  new MutationObserver((ms, obs) => { if (!__bench.first && document.querySelector('.ol-chart svg')) { __bench.first = performance.now(); obs.disconnect(); } })
    .observe(document, { childList: true, subtree: true });
  (function poll() {
    const ok = window.dash && dash.data('kpis').status === 'ok' && document.querySelector('.ol-page:not([hidden]) .ol-chart svg')
      && !document.querySelector('.ol-page:not([hidden]) .dash-skeleton');
    if (ok) __bench.loaded = performance.now(); else requestAnimationFrame(poll);
  })();` });

const first = [], loaded = [];
for (let i = 0; i < LOADS; i++) {
  await cdp('Page.navigate', { url: `${BASE}/?theme=dark&r=${Date.now()}#overview` });
  let b = null;
  for (let j = 0; j < 300 && !(b && b.loaded); j++) { await sleep(50); b = await ev('window.__bench').catch(() => null); }
  if (!b || !b.loaded) throw new Error('page did not load');
  first.push(b.first); loaded.push(b.loaded);
}
await sleep(1500);
const redraw = await ev(`(async () => {
  const frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const steps = [{ state: 'SP' }, { cat: 'bed_bath_table' }, { from: '2017-01', to: '2017-12' }, { state: '' }, { cat: '' }, { from: '2016-09', to: '2018-10' }];
  const out = [];
  for (let i = 0; i < ${CHANGES}; i++) { const t0 = performance.now(); dash.setParams(steps[i % steps.length]); dash.flush(); await frames(); out.push(performance.now() - t0); }
  dash.resetParams(); return out; })()`);
const round = (a) => a.map((x) => Math.round(x));
console.log(JSON.stringify({
  browser: (await cdp('Browser.getVersion')).product, viewport: '1440x900', cache: 'disabled', server: 'python -m http.server on localhost (no compression)',
  loads: LOADS, first_chart_ms: round(first), loaded_ms: round(loaded), first_chart_ms_median: Math.round(median(first)), loaded_ms_median: Math.round(median(loaded)),
  filter_changes: CHANGES, filter_redraw_ms: round(redraw), filter_redraw_ms_median: Math.round(median(redraw)),
}));
ws.close(); proc.kill(); server.kill(); await sleep(500);
try { rmSync(profile, { recursive: true, force: true }); } catch { /* browser releasing files */ }
process.exit(0);
