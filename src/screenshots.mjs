// Capture docs/screenshots/*.png from the GitHub Pages build with headless Edge/Chrome over the
// DevTools protocol (Node 22+, no npm packages).
//   python -m http.server 8766 --directory docs      (in another terminal)
//   node src/screenshots.mjs [http://localhost:8766] [path-to-browser]
// Engine check: load the Pages build headless, dump the dashboard's own numbers (headline KPIs,
// the bed_bath_table x SP x 2017 slice, cohort matrices for all states and SP) and run
// `python src/validate.py --engine <dump>` on them. Serves docs/ itself on port 8767.
//   node src/screenshots.mjs --engine [path-to-browser]
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ENGINE = process.argv.includes('--engine');
const ARGS = process.argv.slice(2).filter((a) => a !== '--engine');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PY = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
let server = null;
if (ENGINE) server = spawn(PY, ['-m', 'http.server', '8767', '--directory', join(ROOT, 'docs')], { stdio: 'ignore' });
const BASE = ENGINE ? 'http://localhost:8767' : ARGS[0] || 'http://localhost:8766';
const BROWSER = (ENGINE ? ARGS[0] : ARGS[1]) || (process.platform === 'win32'
  ? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
  : process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome');
const OUT = process.env.SHOT_OUT || join(ROOT, 'docs', 'screenshots');
const PORT = 9333;
const SHOTS = [
  { name: 'dark-overview', url: '/?theme=dark#overview', w: 1440, h: 1700 },
  { name: 'light-overview', url: '/?theme=light#overview', w: 1440, h: 1700 },
  { name: 'dark-customers', url: '/?theme=dark#customers', w: 1440, h: 1500, at: '#p-cohort' }, // cohort retention heatmap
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
  // `at`: start the shot at that panel (below the sticky filter bar), else at the top of the page.
  await evaluate(s.at ? `(() => { const f = document.querySelector('.ol-filters'); scrollTo(0, document.querySelector('${s.at}').getBoundingClientRect().top + scrollY - (f ? f.offsetHeight + 24 : 24)); })()` : 'scrollTo(0, 0)');
  await sleep(500);
  const empty = await evaluate(`document.querySelectorAll('.ol-empty').length`);
  const { data } = await cdp('Page.captureScreenshot', { format: 'png' }, 60000);
  writeFileSync(join(OUT, s.name + '.png'), Buffer.from(data, 'base64'));
  console.log(`${s.name}.png  ${s.w}x${s.h}${empty ? `  (${empty} empty-state charts)` : ''}`);
}
// Same shape as reports/validation.json; cohort counts are recovered from rate x size (exact integers).
const DUMP = `(async () => {
  const wait = async (id) => { for (let i = 0; i < 300; i++) { const d = dash.data(id); if (d.status === 'ok' && d.data) return d.data; await new Promise((r) => setTimeout(r, 100)); } throw new Error('timeout ' + id); };
  const cfg = (await wait('eda_summary')).cohort_config;
  const conv = (rows) => rows.map((r) => { const n = (v) => (v == null ? null : Math.round(v * r.customers)), o = { cohort: r.cohort, customers: r.customers,
    counts: Array.from({ length: cfg.max_k + 1 }, (_, k) => n(r['m' + k])), second_orders: r.second_orders, median_days_to_second: r.median_days_to_second, greyed: r.greyed,
    m0_same_day_only: n(r.m0_same_day_only) };
    for (const w of cfg.windows) o['repeat_' + w + 'd'] = n(r['repeat_' + w + 'd']); return o; });
  dash.resetParams();
  const k = (await wait('kpis'))[0], coAll = await wait('cohorts');
  const pay = {}; (await wait('payments')).forEach((r) => { pay[{ 'Credit card': 'credit_card', Boleto: 'boleto', Voucher: 'voucher', 'Debit card': 'debit_card' }[r.method]] = r.value; });
  const top8 = {}; (await wait('categories')).slice(0, 8).forEach((r) => { top8[r.category] = r.revenue; });
  const fcfg = (await wait('eda_summary')).findings_config;
  const stAll = await wait('states'), L = (await wait('seller_late'))[0];
  const lateTot = stAll.reduce((t, r) => t + r.late_orders, 0), byLate = stAll.slice().sort((a, b) => b.late_orders - a.late_orders);
  const ws = stAll.filter((r) => r.orders >= fcfg.min_state_orders && r.late_rate != null).sort((a, b) => b.late_rate - a.late_rate)[0];
  dash.setParams({ state: 'SP' }); await new Promise((r) => setTimeout(r, 50)); const coSP = await wait('cohorts');
  dash.setParams({ cat: 'bed_bath_table', from: '2017-01', to: '2017-12' }); await new Promise((r) => setTimeout(r, 50));
  const s = (await wait('kpis'))[0];
  dash.resetParams();
  return JSON.stringify({ kpis: { revenue_price_plus_freight: k.revenue, product_value: k.product, freight_value: k.freight, orders: k.orders, customers_unique: k.customers,
    aov: k.aov, payment_value: k.payment, avg_delivery_days: k.deliv_days, late_rate: k.late_rate, avg_review: k.review_avg, repeat_customer_rate_distinct_days: k.repeat_rate, repeat_customer_rate_any_order: k.repeat_rate_any,
    repeat_order_share_distinct_days: k.repeat_order_share, repeat_order_share_any_order: k.repeat_order_share_any,
    avg_estimated_days: k.est_days, avg_delay_when_late: k.avg_delay_late, review_late: k.review_late, review_ontime: k.review_ontime,
    payment_value_by_method: pay, top8_category_revenue: top8 },
    findings: { review_late: k.review_late, review_ontime: k.review_ontime, late_share_of_negative: k.late_share_of_negative,
      worst_late_state: ws.state, worst_late_state_rate: ws.late_rate, worst_late_state_orders: ws.orders, top10pct_seller_share: k.top_seller_share, same_day_only_share: k.same_day_only_share,
      late_orders_total: lateTot, top_late_state: byLate[0].state, top_late_state_share: byLate[0].late_orders / lateTot, top_late_state_rate: byLate[0].late_rate,
      second_late_state: byLate[1].state, second_late_state_share: byLate[1].late_orders / lateTot, top2_late_states_share: (byLate[0].late_orders + byLate[1].late_orders) / lateTot,
      worst_late_state_share: ws.late_orders / lateTot, sellers_late_2x: L.flagged, sellers_late_2x_share_of_late: L.share_of_late,
      sellers_late_2x_review: L.review_flagged, ranked_other_review: L.review_other,
      sens_single_seller_late_2x: L.flagged_single_seller_orders, sens_single_seller_late_2x_kept: L.kept_single_seller_orders },
    slice: { revenue: s.revenue, orders: s.orders, customers_unique: s.customers, avg_review: s.review_avg, late_rate: s.late_rate },
    cohorts: { '': conv(coAll), SP: conv(coSP) } });
})()`;
async function engineCheck() {
  for (let i = 0; i < 50; i++) { try { if ((await fetch(BASE + '/index.html')).ok) break; } catch { /* server starting */ } await sleep(200); }
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await cdp('Page.navigate', { url: BASE + '/?r=' + Date.now() + '#overview' });
  let ready = false;
  for (let i = 0; i < 150 && !ready; i++) { await sleep(200); ready = await evaluate(`!!(window.dash && dash.data('kpis').status === 'ok')`).catch(() => false); }
  if (!ready) throw new Error('dashboard did not load');
  const file = join(profile, 'engine_dump.json');
  writeFileSync(file, await evaluate(DUMP));
  console.log('engine numbers dumped from ' + BASE + '; running validate.py --engine');
  return spawnSync(PY, [join(ROOT, 'src', 'validate.py'), '--engine', file], { stdio: 'inherit' }).status;
}

let failed = 0;
if (ENGINE) {
  try { failed = await engineCheck(); } catch (e) { console.error(e.message); failed = 1; }
}
for (const s of ENGINE ? [] : SHOTS.filter((x) => !process.env.SHOT_ONLY || process.env.SHOT_ONLY.split(',').includes(x.name))) {
  try { await shoot(s); } catch (e) {
    console.warn(`${s.name}: ${e.message}; retrying`);
    try { await shoot(s); } catch (e2) { console.error(`${s.name}: ${e2.message}`); failed++; }
  }
}
ws.close(); proc.kill(); if (server) server.kill();
await sleep(500);
try { rmSync(profile, { recursive: true, force: true }); } catch { /* browser still releasing files */ }
process.exit(failed ? 1 : 0);
