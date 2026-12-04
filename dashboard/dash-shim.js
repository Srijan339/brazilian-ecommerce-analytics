/* Standalone runtime: a small stand-in for the Claude dashboard API (dash.*) so the same
   page.html / core.js / pages.js run on GitHub Pages or any static server. */
(function () {
  const SOURCES = { orders: 'data/orders.csv', items: 'data/items.csv', brazil_states: 'data/brazil_states.json', eda_summary: 'data/eda_summary.json' };
  const store = {}, calcs = {}, draws = {}, listeners = [];
  // Defaults come from core.js (OL.DEFAULTS), which loads after this file, so params start lazily.
  let params = null;
  const cur = () => params || (params = Object.assign({}, window.OL.DEFAULTS, JSON.parse(sessionStorage.getItem('ol-params') || '{}')));
  const pkey = () => JSON.stringify(cur());

  function load(id) {
    if (store[id]) return;
    store[id] = { status: 'loading', data: [] };
    (SOURCES[id].endsWith('.json') ? d3.json(SOURCES[id]) : d3.csv(SOURCES[id])).then((rows) => { store[id] = { status: 'ok', data: rows }; schedule(); })
      .catch((e) => { store[id] = { status: 'error', data: [], message: String(e) }; schedule(); });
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
  }
  let queued = false;
  function schedule() { if (!queued) { queued = true; setTimeout(() => { queued = false; render(); }, 0); } }

  window.dash = {
    data, calc: (id, o) => { calcs[id] = { inputs: o.inputs, fn: o.fn, key: null, ins: [] }; },
    draw: (name, fn) => { if (fn) draws[name] = typeof fn === 'function' ? fn : fn.update; schedule(); },
    onData: (fn) => { listeners.push(fn); schedule(); },
    params: () => Object.assign({}, cur()),
    setParams: (o) => { Object.assign(cur(), o); sessionStorage.setItem('ol-params', JSON.stringify(cur())); schedule(); },
    resetParams: () => { params = Object.assign({}, window.OL.DEFAULTS); sessionStorage.removeItem('ol-params'); schedule(); },
    setLink: (id) => { history.replaceState(null, '', '#' + id); },
    refresh: () => {},
    flush: () => { queued = false; render(); }, // synchronous redraw (print)
    colors: ['var(--c1)', 'var(--c2)', 'var(--c3)', 'var(--c4)'],
  };

  window.OL_SAVE = async (filename, data) => {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type: 'text/csv' }));
    a.download = filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  // Mount page.html into #dash-root, then run its scripts in order.
  addEventListener('DOMContentLoaded', async () => {
    const root = document.getElementById('dash-root');
    try {
      const html = await (await fetch('page.html')).text();
      const tpl = document.createElement('template'); tpl.innerHTML = html;
      const scripts = [...tpl.content.querySelectorAll('script')].map((s) => s.getAttribute('src'));
      tpl.content.querySelectorAll('script').forEach((s) => s.remove());
      root.replaceChildren(tpl.content); root.classList.remove('dash-skeleton'); root.removeAttribute('aria-busy');
      for (const src of scripts) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.body.append(s); });
      // redraw when a tab page is shown or hidden (not when a tooltip toggles its own hidden flag)
    new MutationObserver((ms) => { if (ms.some((m) => m.target.classList && m.target.classList.contains('ol-page'))) schedule(); })
      .observe(root, { attributes: true, attributeFilter: ['hidden'], subtree: true });
      addEventListener('resize', schedule);
      schedule();
    } catch (e) {
      root.textContent = 'The dashboard could not start: ' + e.message + '. Serve this folder over HTTP (python -m http.server).';
    }
  });
})();
