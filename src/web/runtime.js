/* GitHub Pages runtime: a small stand-in for the Claude dashboard API (dash.*), so the same
   core.js / pages.js / extras.js run as a static site. Data: columnar JSON in data/. */
(function () {
  const SOURCES = { orders: 'data/orders.json', items: 'data/items.json', brazil_states: 'data/brazil_states.json' };
  const COLUMNAR = { orders: true, items: true };
  const DEFAULTS = { from: '2016-09', to: '2018-10', cat: '', state: '', scope: 'delivered' };
  const store = {}, calcs = {}, draws = {}, listeners = [];
  const REDUCE = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let saved = {}; try { saved = JSON.parse(sessionStorage.getItem('ol-params') || '{}'); } catch (e) { /* storage blocked */ }
  let params = Object.assign({}, DEFAULTS, saved);
  const pkey = () => JSON.stringify(params);
  // #tab links select a tab; they must not act as a scroll target (the sections share the tab ids),
  // so re-set the hash with replaceState, which never scrolls, and start at the top.
  if (location.hash) {
    const h = location.hash;
    history.replaceState(null, '', location.pathname + location.search);
    history.replaceState(null, '', location.pathname + location.search + h);
  }
  // ?theme=light|dark picks the theme (stored the same way as the header toggle).
  const qTheme = new URLSearchParams(location.search).get('theme');
  if (qTheme === 'light' || qTheme === 'dark') { try { localStorage.setItem('ol-theme', qTheme); } catch (e) { /* storage blocked */ } }
  const persist = () => { try { sessionStorage.setItem('ol-params', JSON.stringify(params)); } catch (e) { /* storage blocked */ } };

  // Columnar {n, cols: {name: {v: [...], dict?: [...]}}} -> row objects shaped like d3.csv output
  // (blank cells become '', exactly as in the CSV extracts the engine was written for).
  function decode(j) {
    const names = Object.keys(j.cols);
    const cols = names.map((k) => { const c = j.cols[k]; return c.dict ? c.v.map((i) => (i == null ? '' : c.dict[i])) : c.v; });
    const rows = new Array(j.n);
    for (let i = 0; i < j.n; i++) {
      const r = {};
      for (let k = 0; k < names.length; k++) { const v = cols[k][i]; r[names[k]] = v == null ? '' : v; }
      rows[i] = r;
    }
    return rows;
  }
  function load(id) {
    if (store[id]) return;
    store[id] = { status: 'loading', data: [] };
    fetch(SOURCES[id]).then((r) => { if (!r.ok) throw new Error(r.status + ' ' + SOURCES[id]); return r.json(); })
      .then((j) => { store[id] = { status: 'ok', data: COLUMNAR[id] ? decode(j) : j }; schedule(); })
      .catch((e) => { console.error(e); store[id] = { status: 'error', data: [], message: String(e) }; schedule(); });
  }
  function data(id) {
    if (SOURCES[id]) { load(id); return store[id]; }
    const c = calcs[id];
    if (!c) return { status: 'missing', data: [] };
    const ins = c.inputs.map(data);
    const bad = ins.find((d) => d.status !== 'ok');
    if (bad) return { status: bad.status, data: null };
    const key = pkey();
    if (c.key !== key || c.ins.some((d, i) => d !== ins[i].data)) {
      try { c.value = { status: 'ok', data: c.fn(...ins.map((d) => d.data)) }; }
      catch (e) { console.error(e); c.value = { status: 'error', data: null, message: String(e) }; }
      c.key = key; c.ins = ins.map((d) => d.data);
    }
    return c.value;
  }
  const visible = (el) => !el.closest('[hidden]');
  function render() {
    listeners.forEach((fn) => { try { fn(); } catch (e) { console.error(e); } });
    for (const [name, fn] of Object.entries(draws)) {
      document.querySelectorAll(`[data-draw="${name}"]`).forEach((el) => {
        if (!visible(el)) return;
        try { fn(el); } catch (e) { console.error(name, e); }
      });
    }
    ink();
  }
  let queued = false;
  function schedule() { if (!queued) { queued = true; setTimeout(() => { queued = false; render(); }, 0); } }

  // ---- count-up for KPI figures: on first show and whenever a filter changes the value ----
  const NUMERIC = new Set(['brl', 'brl2', 'int', 'intS', 'pct', 'pct0', 'd1', 'd2', 'sgn']);
  function countUp(el, from, to, f) {
    if (el._raf) cancelAnimationFrame(el._raf);
    const t0 = performance.now(), dur = 700;
    const step = (t) => {
      const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      el.textContent = f(from + (to - from) * e);
      if (k < 1) el._raf = requestAnimationFrame(step); else { el._raf = 0; el.textContent = f(to); }
    };
    el._raf = requestAnimationFrame(step);
  }
  function kvWrap(fn) {
    return (el) => {
      fn(el);
      const d = data('kpis'), fmt = el.dataset.fmt;
      if (d.status !== 'ok' || !d.data || !d.data[0]) return;
      const v = d.data[0][el.dataset.field], f = window.OL && OL.fmt[fmt];
      if (typeof v !== 'number' || !isFinite(v) || !f || !NUMERIC.has(fmt)) { el._v = v; return; }
      const prev = typeof el._v === 'number' && isFinite(el._v) ? el._v : 0;
      const show = fmt === 'int' || fmt === 'intS' ? (x) => f(Math.round(x)) : f; // no fractions mid-count
      if (!REDUCE && prev !== v) countUp(el, prev, v, show);
      el._v = v;
    };
  }

  // ---- active filters glow in the accent colour ----
  const FILTER_PARAM = { 'f-from': 'from', 'f-to': 'to', 'f-cat': 'cat', 'f-state': 'state' };
  function glow() {
    document.querySelectorAll('.ol-f select').forEach((sel) => {
      const p = sel.classList.contains('ol-scope') ? 'scope' : FILTER_PARAM[sel.dataset.draw];
      if (p) sel.closest('.ol-f').classList.toggle('is-active', (params[p] || '') !== DEFAULTS[p]);
    });
  }

  // ---- animated tab underline ----
  function ink() {
    glow();
    document.querySelectorAll('.ol-tabs').forEach((nav) => {
      const on = nav.querySelector('.ol-tab.is-on'); if (!on) return;
      nav.style.setProperty('--ink-x', on.offsetLeft + 'px');
      nav.style.setProperty('--ink-w', on.offsetWidth + 'px');
    });
  }

  window.dash = {
    data,
    calc: (id, o) => { calcs[id] = { inputs: o.inputs, fn: o.fn, key: null, ins: [] }; },
    draw: (name, fn) => {
      if (fn) { const f = typeof fn === 'function' ? fn : fn.update; draws[name] = name === 'kv' ? kvWrap(f) : f; }
      schedule();
    },
    onData: (fn) => { listeners.push(fn); schedule(); },
    params: () => Object.assign({}, params),
    setParams: (o) => { Object.assign(params, o); persist(); schedule(); },
    resetParams: () => { params = Object.assign({}, DEFAULTS); try { sessionStorage.removeItem('ol-params'); } catch (e) { /* */ } schedule(); },
    setLink: (id) => { history.replaceState(null, '', '#' + id); ink(); },
    refresh: () => {},
    colors: ['var(--c1)', 'var(--c2)', 'var(--c3)', 'var(--c4)'],
  };

  // CSV export without the Claude downloads capability: a plain browser download.
  window.OL_SAVE = async (filename, text) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
    a.download = filename; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  // The page markup is already in index.html; this script runs at the end of <body>.
  const start = () => {
    const root = document.querySelector('.ol');
    new MutationObserver(schedule).observe(root, { attributes: true, attributeFilter: ['hidden'], subtree: true });
    let rt = 0; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(schedule, 120); });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(schedule);
    // #tab links open that tab; don't let the browser jump to the section anchor under the sticky header.
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
    if (location.hash) { scrollTo(0, 0); addEventListener('load', () => scrollTo(0, 0), { once: true }); }
    schedule();
  };
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', start); else setTimeout(start, 0);
})();
