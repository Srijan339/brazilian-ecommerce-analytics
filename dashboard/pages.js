/* Olist dashboard — calculations (dash.calc), filters, tabs and every drawing. */
const F = OL.fmt;
const IN = ['orders', 'items'];

// ---------- calculations: each re-runs when its inputs or the page filters change ----------
dash.calc('dims', { inputs: IN, title: 'Filter choices', description: 'Months, categories and customer states found in the data.',
  fn: (orders, items) => OL.dims(orders, items) });
dash.calc('kpis', { inputs: IN, title: 'Headline KPIs', description: 'All headline figures for the current filters. GMV = item price + freight of in-scope items.',
  fn: (orders, items) => OL.kpis(OL.sel(orders, items, dash.params())) });
dash.calc('monthly', { inputs: IN, title: 'Monthly trend', description: 'GMV, orders, delivery and reviews by purchase month.',
  fn: (orders, items) => OL.monthly(OL.sel(orders, items, dash.params())) });
dash.calc('status', { inputs: IN, title: 'Orders by status', description: 'Order count per status; ignores the order-status filter.',
  fn: (orders, items) => OL.status(OL.sel(orders, items, dash.params(), 'scope')) });
dash.calc('categories', { inputs: IN, title: 'Categories', description: 'GMV, items, orders and average review per product category; ignores the category filter so all categories stay comparable.',
  fn: (orders, items) => OL.categories(OL.sel(orders, items, dash.params(), 'cat')) });
dash.calc('states', { inputs: IN, title: 'Customer states', description: 'Orders, GMV, customers, delivery and reviews per customer state; ignores the state filter.',
  fn: (orders, items) => OL.states(OL.sel(orders, items, dash.params(), 'state')) });
dash.calc('payments', { inputs: IN, title: 'Payment methods', description: 'Payment value and orders per payment type (an order can use several).',
  fn: (orders, items) => OL.payments(OL.sel(orders, items, dash.params())) });
dash.calc('installments', { inputs: IN, title: 'Credit-card instalments', description: 'Credit-card orders by number of instalments.',
  fn: (orders, items) => OL.installments(OL.sel(orders, items, dash.params())) });
dash.calc('cust_freq', { inputs: IN, title: 'Customer order frequency', description: 'Unique customers by number of orders in the filtered period.',
  fn: (orders, items) => OL.custFreq(OL.sel(orders, items, dash.params())) });
dash.calc('cust_value', { inputs: IN, title: 'Customer value segments', description: 'Unique customers by total spend (price + freight) in the filtered period.',
  fn: (orders, items) => OL.custValue(OL.sel(orders, items, dash.params())) });
dash.calc('deliv_hist', { inputs: IN, title: 'Delivery time distribution', description: 'Delivered orders by days from purchase to customer delivery.',
  fn: (orders, items) => OL.delivHist(OL.sel(orders, items, dash.params())) });
dash.calc('delay', { inputs: IN, title: 'Delivery vs estimate', description: 'Delivered orders by delivery day relative to the estimated day, with average review.',
  fn: (orders, items) => OL.delay(OL.sel(orders, items, dash.params())) });
dash.calc('reviews', { inputs: IN, title: 'Review scores', description: 'Orders by review score (latest review per order).',
  fn: (orders, items) => OL.reviews(OL.sel(orders, items, dash.params())) });
dash.calc('sellers_top', { inputs: IN, title: 'Top sellers', description: 'Ten sellers with the most GMV (anonymised ids).',
  fn: (orders, items) => OL.sellersTop(OL.sel(orders, items, dash.params())) });
dash.calc('seller_states', { inputs: IN, title: 'Seller states', description: 'GMV and active sellers by seller state.',
  fn: (orders, items) => OL.sellerStates(OL.sel(orders, items, dash.params())) });

// ---------- tabs ----------
const TABS = ['overview', 'sales', 'customers', 'products', 'delivery', 'satisfaction'];
let current = 'overview';
function openTab(id) {
  if (!TABS.includes(id)) id = 'overview';
  current = id;
  document.querySelectorAll('.ol-page').forEach((s) => { s.hidden = s.id !== id; });
  document.querySelectorAll('.ol-tab').forEach((b) => {
    const on = b.dataset.tab === id;
    b.setAttribute('aria-selected', on ? 'true' : 'false'); b.classList.toggle('is-on', on); b.tabIndex = on ? 0 : -1;
  });
  dash.setLink(id);
}
document.querySelectorAll('.ol-tab').forEach((b) => b.addEventListener('click', () => openTab(b.dataset.tab)));
document.querySelectorAll('.ol-tabs').forEach((nav) => nav.addEventListener('keydown', (e) => {
  const k = TABS.indexOf(current) + (e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0);
  if (k !== TABS.indexOf(current) && TABS[k]) { openTab(TABS[k]); nav.querySelectorAll('.is-on').forEach((b) => b.focus()); }
}));
openTab((location.hash || '').slice(1));
// Print: always the light theme, every tab starting on a new A4 page at normal text size (@page in
// genz.css); a long tab continues on the next page. .ol-printing lays the page out at the printable
// width so the charts are drawn at the size they print at.
let printDark = null;
window.addEventListener('beforeprint', () => {
  const root = document.querySelector('.ol'); if (!root) return;
  printDark = root.classList.contains('ol-dark');
  root.classList.remove('ol-dark'); root.classList.add('ol-light', 'ol-printing');
  document.querySelectorAll('.ol-page').forEach((s) => { s.hidden = false; });
  if (dash.flush) dash.flush();
});
window.addEventListener('afterprint', () => {
  const root = document.querySelector('.ol'); if (!root) return;
  root.classList.remove('ol-printing');
  if (printDark) { root.classList.remove('ol-light'); root.classList.add('ol-dark'); }
  openTab(current); if (dash.flush) dash.flush();
});

// ---------- filters ----------
const setP = (o) => dash.setParams(o);
function fillSelect(sel, type, param, label, allLabel) {
  const d = dash.data('dims');
  const vals = d.status === 'ok' && d.data ? d.data.filter((r) => r.type === type).map((r) => r.value) : [];
  const opts = vals.map((v) => new Option(label ? label(v) : v, v));
  if (allLabel) opts.unshift(new Option(allLabel, ''));
  sel.replaceChildren(...opts);
  sel.value = dash.params()[param] ?? '';
  sel.onchange = () => setP({ [param]: sel.value });
}
dash.draw('f-from', (sel) => fillSelect(sel, 'month', 'from', OL.mlong));
dash.draw('f-to', (sel) => fillSelect(sel, 'month', 'to', OL.mlong));
dash.draw('f-cat', (sel) => fillSelect(sel, 'category', 'cat', OL.cname, 'All categories'));
dash.draw('f-state', (sel) => fillSelect(sel, 'state', 'state', null, 'All states'));
document.querySelectorAll('.ol-scope').forEach((sel) => sel.addEventListener('change', () => setP({ scope: sel.value })));
document.querySelectorAll('.ol-reset').forEach((b) => b.addEventListener('click', () => dash.resetParams()));
dash.onData(() => {
  const p = dash.params();
  document.querySelectorAll('.ol-scope').forEach((sel) => { if (document.activeElement !== sel) sel.value = p.scope || 'delivered'; });
});
dash.draw('f-chips', (el) => {
  const p = dash.params(), chips = [];
  const chip = (text, clear) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'ol-chip';
    b.textContent = text + ' ×'; b.setAttribute('aria-label', 'Clear filter ' + text); b.onclick = () => setP(clear); chips.push(b);
  };
  if (p.cat) chip(OL.cname(p.cat), { cat: '' });
  if (p.state) chip('State ' + p.state, { state: '' });
  el.replaceChildren(...chips);
});

// ---------- headline card when the selection cannot support the comparison ----------
dash.draw('hero-state', (el) => {
  const hero = el.closest('.ol-hero'), d = dash.data('kpis'), K = d.status === 'ok' && d.data && d.data[0];
  if (!K) return;
  const msg = !K.orders ? ['No orders match these filters.', 'Widen the month range or clear a filter to see the late vs on-time comparison.']
    : K.review_gap == null ? ['Not enough reviewed orders to compare.', `This selection has ${K.orders.toLocaleString('en-US')} orders, but not both late and on-time orders with a review. Widen the month range or clear a filter.`]
    : null;
  hero.classList.toggle('is-empty', !!msg);
  if (msg) { const b = document.createElement('b'); b.textContent = msg[0]; el.replaceChildren(b, document.createTextNode(' ' + msg[1])); }
});

// ---------- KPI values and figures inside sentences ----------
dash.draw('kv', (el) => {
  const rows = OL.get(el, 'kpis', true); if (!rows) return;
  const v = rows[0][el.dataset.field];
  el.textContent = v == null || (typeof v === 'number' && isNaN(v)) ? '—' : F[el.dataset.fmt || 'txt'](v);
  if (el.dataset.good) {
    const good = el.dataset.good === 'up' ? v > 0 : v < 0;
    el.classList.toggle('is-good', v != null && good); el.classList.toggle('is-bad', v != null && !good && v !== 0);
  }
});

// ---------- charts ----------
const P = () => dash.params();
const catClick = (r) => setP({ cat: P().cat === r.category ? '' : r.category });
const stateClick = (r) => setP({ state: P().state === r.state ? '' : r.state });
const C = (i) => dash.colors[i];
const ok = 'var(--color-ok)', bad = 'var(--cds-chart-status-critical)', muted = 'var(--cds-chart-muted)';
const charts = {
  // Overview
  'c-trend': (el, d) => OL.line(el, d, { aria: 'Monthly GMV line chart', yfmt: F.brl,
    series: [{ key: 'revenue', label: 'GMV', fmt: F.brl2 }],
    extra: (r) => [['Orders', F.int(r.orders)], ['Avg order value', F.brl2(r.aov)]] }),
  'c-status': (el, d) => OL.barH(el, d, { aria: 'Orders by status', label: (r) => OL.cname(r.status), y: 'orders', fmt: F.int, ylab: 'Orders',
    extra: (r) => [['Share', F.pct(r.share)]] }),
  'c-topcat': (el, d) => OL.barH(el, d, { aria: 'Top categories by GMV', max: 8, label: (r) => OL.cname(r.category), y: 'revenue', fmt: F.brl, ylab: 'GMV',
    sel: () => P().cat, onClick: catClick, extra: (r) => [['Share of GMV', F.pct(r.share)], ['Orders', F.int(r.orders)]] }),
  // Sales
  'c-growth': (el, d) => OL.barV(el, d.filter((r) => r.growth != null), { aria: 'Month-over-month GMV growth', x: 'month', xlab: (r) => OL.mlabel(r.month),
    y: 'growth', yfmt: F.pct0, vfmt: F.sgn, ylab: 'Growth', labels: false, color: (r) => (r.growth >= 0 ? ok : bad), extra: (r) => [['GMV', F.brl2(r.revenue)]] }),
  'c-aov': (el, d) => OL.line(el, d.filter((r) => !r.partial), { aria: 'Average order value by month', yfmt: F.brl, zero: false, h: 220,
    series: [{ key: 'aov', label: 'Avg order value', fmt: F.brl2 }], extra: (r) => [['Orders', F.int(r.orders)]] }),
  'c-paymethod': (el, d) => OL.barH(el, d, { aria: 'Payment value by method', label: (r) => r.method, y: 'value', fmt: F.brl, ylab: 'Payment value',
    extra: (r) => [['Share of value', F.pct(r.share)], ['Orders using it', F.int(r.orders)]] }),
  'c-install': (el, d) => OL.barV(el, d, { aria: 'Credit-card orders by instalments', x: 'installments', y: 'orders', yfmt: F.intS, ylab: 'Orders',
    labels: false, extra: (r) => [['Share', F.pct(r.share)], ['Avg card value', r.avg_value == null ? '—' : F.brl2(r.avg_value)]] }),
  // Customers
  'c-state-rev': (el, d) => OL.barH(el, d, { aria: 'GMV by customer state', label: (r) => r.state, y: 'revenue', fmt: F.brl, ylab: 'GMV',
    sel: () => P().state, onClick: stateClick, extra: (r) => [['Orders', F.int(r.orders)], ['Customers', F.int(r.customers)]] }),
  'c-freq': (el, d) => OL.barV(el, d, { aria: 'Customers by number of orders', x: 'bucket', y: 'customers', yfmt: F.intS, vfmt: F.int, ylab: 'Customers',
    extra: (r) => [['Share', F.pct(r.share)]] }),
  'c-value': (el, d) => OL.barV(el, d, { aria: 'Customers by spend segment', x: 'segment', y: 'customers', yfmt: F.intS, vfmt: F.int, ylab: 'Customers',
    extra: (r) => [['Share of customers', F.pct(r.customer_share)], ['GMV', F.brl2(r.revenue)], ['Share of GMV', F.pct(r.revenue_share)]] }),
  // Products & sellers
  'c-cat-items': (el, d) => OL.barH(el, d.slice().sort((a, b) => b.items - a.items), { aria: 'Items sold by category', max: 12, label: (r) => OL.cname(r.category),
    y: 'items', fmt: F.int, ylab: 'Items sold', sel: () => P().cat, onClick: catClick, color: () => C(1), extra: (r) => [['Orders', F.int(r.orders)]] }),
  'c-sellers': (el, d) => OL.barH(el, d, { aria: 'Top sellers by GMV', label: (r) => r.seller + ' · ' + r.state, y: 'revenue', fmt: F.brl, ylab: 'GMV',
    color: () => C(2), extra: (r) => [['Items sold', F.int(r.items)], ['Share of GMV', F.pct(r.share)]] }),
  'c-seller-states': (el, d) => OL.barH(el, d, { aria: 'GMV by seller state', max: 8, label: (r) => r.state, y: 'revenue', fmt: F.brl, ylab: 'GMV',
    color: () => C(2), extra: (r) => [['Active sellers', F.int(r.sellers)]] }),
  // Delivery
  'c-est-act': (el, d) => OL.line(el, d.filter((r) => r.deliv_days != null && !r.partial), { aria: 'Actual versus estimated delivery days by month', yfmt: (v) => v + ' d',
    series: [{ key: 'deliv_days', label: 'Actual', fmt: F.days }, { key: 'est_days', label: 'Estimated', fmt: F.days }],
    extra: (r) => [['Late rate', r.late_rate == null ? '—' : F.pct(r.late_rate)]] }),
  'c-dhist': (el, d) => OL.barV(el, d, { aria: 'Delivered orders by delivery days', x: 'days', xlab: (r) => r.days + ' d', y: 'orders', yfmt: F.intS, vfmt: F.intS, ylab: 'Orders',
    extra: (r) => [['Share', F.pct(r.share)]] }),
  'c-delay': (el, d) => OL.barV(el, d, { aria: 'Delivered orders by timing versus estimate', x: 'timing', xlab: (r) => r.timing.replace(' days', '').replace('On the estimated day', 'Same day'),
    y: 'orders', yfmt: F.intS, vfmt: F.intS, ylab: 'Orders', color: (r) => (r.late ? bad : C(0)), extra: (r) => [['Share', F.pct(r.share)], ['Avg review', r.review_avg == null ? '—' : F.d2(r.review_avg)]] }),
  'c-map-late': (el, d) => OL.tiles(el, d, { aria: 'Late delivery rate by state, tile map', y: 'late_rate', fmt: F.pct, short: F.pct0, ylab: 'Late rate', color: bad,
    sel: () => P().state, onClick: stateClick, extra: (r) => [['Avg delivery', r.deliv_days == null ? '—' : F.days(r.deliv_days)], ['Orders', F.int(r.orders)]] }),
  'c-state-days': (el, d) => OL.barH(el, d.filter((r) => r.orders >= 100 && r.deliv_days != null).sort((a, b) => b.deliv_days - a.deliv_days), {
    aria: 'Slowest states by average delivery days', label: (r) => r.state, y: 'deliv_days', fmt: (v) => F.d1(v) + ' d', ylab: 'Avg delivery', color: () => C(1),
    sel: () => P().state, onClick: stateClick, extra: (r) => [['Late rate', F.pct(r.late_rate)], ['Orders', F.int(r.orders)]] }),
  // Satisfaction
  'c-rdist': (el, d) => OL.barV(el, d, { aria: 'Orders by review score', x: 'score', y: 'reviews', yfmt: F.intS, vfmt: F.pct0, vkey: 'share', ylab: 'Reviews',
    color: (r) => (r.score[0] >= '4' ? ok : r.score[0] <= '2' ? bad : muted), extra: (r) => [['Share', F.pct(r.share)]] }),
  'c-r-low': (el, d) => OL.barH(el, d.filter((r) => r.reviews >= 100).sort((a, b) => a.review_avg - b.review_avg), { aria: 'Lowest rated categories', max: 8,
    label: (r) => OL.cname(r.category), y: 'review_avg', fmt: F.d2, ylab: 'Avg review', color: () => bad, sel: () => P().cat, onClick: catClick,
    extra: (r) => [['Reviewed orders', F.int(r.reviews)]] }),
  'c-r-high': (el, d) => OL.barH(el, d.filter((r) => r.reviews >= 100).sort((a, b) => b.review_avg - a.review_avg), { aria: 'Highest rated categories', max: 8,
    label: (r) => OL.cname(r.category), y: 'review_avg', fmt: F.d2, ylab: 'Avg review', color: () => ok, sel: () => P().cat, onClick: catClick,
    extra: (r) => [['Reviewed orders', F.int(r.reviews)]] }),
  'c-r-month': (el, d) => OL.line(el, d.filter((r) => r.review_avg != null && !r.partial), { aria: 'Average review by month', yfmt: F.d1, zero: false, h: 220,
    series: [{ key: 'review_avg', label: 'Avg review', fmt: F.d2 }, ], extra: (r) => [['Late rate', r.late_rate == null ? '—' : F.pct(r.late_rate)]] }),
};
for (const [name, fn] of Object.entries(charts)) {
  dash.draw(name, (el) => { const d = OL.get(el, el.dataset.source); if (d) fn(el, d); });
}

// ---------- category table ----------
let catFocus = null;
dash.draw('t-cats', (tb) => {
  const d = dash.data('categories');
  if (d.status !== 'ok' || !d.data) { tb.replaceChildren(); return; }
  const sel = P().cat;
  tb.replaceChildren(...d.data.slice(0, 20).map((r) => {
    const tr = document.createElement('tr'); tr.dataset.key = encodeURIComponent(r.category);
    tr.className = 'is-click' + (sel && sel !== r.category ? ' is-dim' : '') + (sel === r.category ? ' is-sel' : '');
    tr.onclick = () => catClick(r);
    const cells = [r.rank, OL.cname(r.category), F.brl2(r.revenue), F.pct(r.share), F.pct(r.cum_share), F.int(r.items), F.int(r.orders),
      r.review_avg == null ? '—' : F.d2(r.review_avg)];
    cells.forEach((v, i) => {
      const td = document.createElement('td');
      if (i === 1) { // keyboard: the category name is a toggle button; focus comes back to it after the redraw
        const b = document.createElement('button'); b.type = 'button'; b.className = 'ol-rowbtn'; b.textContent = v;
        b.setAttribute('aria-pressed', String(sel === r.category));
        b.onclick = (e) => { e.stopPropagation(); catFocus = r.category; catClick(r); };
        td.append(b);
      } else { td.textContent = v; td.className = 'num'; }
      tr.append(td);
    });
    return tr;
  }));
  if (catFocus) { const b = tb.querySelector(`tr[data-key="${encodeURIComponent(catFocus)}"] .ol-rowbtn`); catFocus = null; if (b) b.focus({ preventScroll: true }); }
});
