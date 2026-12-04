/* Olist dashboard — added features: choropleth map, theme toggle, CSV export,
   weekday × hour heatmap, review vs delivery delay. Self-contained (shares only window.OL). */
(function () {
  const OL = window.OL, F = OL.fmt, IN = ['orders', 'items'];
  const P = () => dash.params(), setP = (o) => dash.setParams(o);
  const val = (v) => v != null && !isNaN(v);
  const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

  // ---------- aggregations ----------
  function wdhr(c) { // weekday (0 = Monday, from the purchase-day column dy) and hour, built once
    if (c.wd) return;
    const d0 = (new Date(c.months[0] + '-01T00:00:00Z').getUTCDay() + 6) % 7; // weekday of day 0
    c.wd = new Int8Array(c.n); c.hr = new Int8Array(c.n);
    c.ro.forEach((r, i) => { c.wd[i] = r.dy === '' || r.dy == null ? -1 : (d0 + +r.dy) % 7; c.hr[i] = +r.hr || 0; });
  }
  OL.dowHour = function (S) {
    wdhr(S.c);
    const N = new Float64Array(168), R = new Float64Array(168);
    for (const i of S.idx) { const d = S.c.wd[i]; if (d < 0) continue; const k = d * 24 + S.c.hr[i]; N[k]++; R[k] += S.rev[i]; }
    const rows = [];
    for (let d = 0; d < 7; d++) for (let h = 0; h < 24; h++) rows.push({ day: DAYS[d], hour: h, orders: N[d * 24 + h], revenue: R[d * 24 + h] });
    return rows;
  };
  OL.reviewDelay = function (S) {
    const O = S.c.O, lo = -20, hi = 20, N = new Map(), RS = new Map();
    for (const i of S.idx) {
      if (isNaN(O.dl[i]) || O.rv[i] <= 0) continue;
      const d = Math.max(lo, Math.min(hi, Math.floor(O.dl[i])));
      N.set(d, (N.get(d) || 0) + 1); RS.set(d, (RS.get(d) || 0) + O.rv[i]);
    }
    const rows = [];
    for (let d = lo; d <= hi; d++) {
      const n = N.get(d) || 0;
      rows.push({ delay_days: d, bucket: d === lo ? '20+ days early' : d === hi ? '20+ days late' : d < 0 ? -d + ' days early' : d === 0 ? 'Estimated day' : d + ' days late',
        reviews: n, review_avg: n >= 20 ? RS.get(d) / n : null });
    }
    return rows;
  };

  dash.calc('dow_hour', { inputs: IN, title: 'Orders by weekday and hour', description: 'Orders and GMV by purchase weekday and hour (local time of the timestamp).',
    fn: (orders, items) => OL.dowHour(OL.sel(orders, items, dash.params())) });
  dash.calc('review_delay', { inputs: IN, title: 'Review vs delivery delay', description: 'Average review score by days between actual and estimated delivery (negative = early). Days with fewer than 20 reviews are left blank.',
    fn: (orders, items) => OL.reviewDelay(OL.sel(orders, items, dash.params())) });

  // ---------- choropleth ----------
  let metric = 'revenue';
  const MET = {
    revenue: { label: 'GMV', fmt: F.brl2, short: F.brl },
    orders: { label: 'Orders', fmt: F.int, short: F.intS },
    deliv_days: { label: 'Avg delivery', fmt: F.days, short: (v) => F.d1(v) + ' d' },
  };
  dash.draw('c-choro', (el) => {
    const rows = OL.get(el, 'states'); if (!rows) return;
    const shapes = OL.get(el, 'brazil_states'); if (!shapes) return;
    if (!Array.isArray(shapes) || !shapes.length) return OL.empty(el, 'Map shapes unavailable.');
    el.replaceChildren();
    const m = MET[metric], by = new Map(rows.map((r) => [r.state, r]));
    const vs = rows.map((r) => r[metric]).filter(val), ext = d3.extent(vs);
    const op = (metric === 'deliv_days' ? d3.scaleLinear() : d3.scaleSqrt()).domain(ext[0] === ext[1] ? [0, ext[1] || 1] : ext).range([0.12, 1]);
    const col = metric === 'deliv_days' ? 'var(--cds-chart-status-critical)' : dash.colors[0];
    const sel = P().state, t = OL.tip(el);
    const svg = d3.select(el).append('svg').attr('class', 'ol-choro').attr('viewBox', `0 0 ${shapes[0].vw} ${shapes[0].vh}`)
      .attr('role', 'img').attr('aria-label', `Map of Brazil, ${m.label.toLowerCase()} by customer state`);
    const g = svg.append('g').selectAll('g').data(shapes).join('g')
      .attr('class', (s) => 'ol-st' + (sel && sel !== s.state ? ' is-dim' : '') + (sel === s.state ? ' is-sel' : '') + (by.has(s.state) ? ' is-click' : ''));
    g.append('path').attr('d', (s) => s.d).attr('fill-rule', 'evenodd').style('fill', col)
      .style('fill-opacity', (s) => (by.has(s.state) && val(by.get(s.state)[metric]) ? op(by.get(s.state)[metric]) : 0.05));
    g.filter((s) => +s.cells > 120).append('text').attr('class', 'ol-st-k').attr('x', (s) => s.cx).attr('y', (s) => s.cy).attr('text-anchor', 'middle').attr('dy', '0.35em')
      .classed('on-dark', (s) => by.has(s.state) && op(by.get(s.state)[metric]) > 0.6).text((s) => s.state);
    g.on('pointermove', (ev, s) => {
      const r = by.get(s.state);
      t.show(ev, s.state, r ? [[m.label, m.fmt(r[metric])], ['Orders', F.int(r.orders)], ['GMV', F.brl2(r.revenue)],
        ['Avg delivery', r.deliv_days == null ? '—' : F.days(r.deliv_days)], ['Late rate', r.late_rate == null ? '—' : F.pct(r.late_rate)]] : [['No orders', '']]);
    }).on('pointerleave', () => t.hide())
      .on('click', (ev, s) => { if (by.has(s.state)) setP({ state: sel === s.state ? '' : s.state }); });
    OL.describe(el, svg);
    const stTip = (s) => { const r = by.get(s.state); return [s.state, [[m.label, m.fmt(r[metric])], ['Orders', F.int(r.orders)], ['GMV', F.brl2(r.revenue)],
      ['Avg delivery', r.deliv_days == null ? '—' : F.days(r.deliv_days)], ['Late rate', r.late_rate == null ? '—' : F.pct(r.late_rate)]]]; };
    OL.kbd(g.filter((s) => by.has(s.state)), el, t, { key: (s) => s.state, pressed: (s) => sel === s.state, tip: stTip,
      label: (s) => `${s.state}: ${m.label} ${m.fmt(by.get(s.state)[metric])}. ${sel === s.state ? 'Clear the state filter.' : 'Filter the dashboard by this state.'}`,
      activate: (s) => setP({ state: sel === s.state ? '' : s.state }) });
    const lg = document.createElement('div'); lg.className = 'ol-legend';
    const a = document.createElement('span'); a.textContent = m.short(ext[0]);
    const bar = document.createElement('i'); bar.style.background = `linear-gradient(90deg, color-mix(in srgb, ${col} 12%, transparent), ${col})`;
    const b = document.createElement('span'); b.textContent = m.short(ext[1]);
    lg.append(a, bar, b); el.append(lg);
  });
  document.querySelectorAll('.ol-segb').forEach((b) => b.addEventListener('click', () => {
    metric = b.dataset.metric;
    document.querySelectorAll('.ol-segb').forEach((x) => { const on = x.dataset.metric === metric; x.classList.toggle('is-on', on); x.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    dash.draw('c-choro');
  }));

  // ---------- weekday × hour heatmap ----------
  const heatTip = (r) => [`${r.day} ${String(r.hour).padStart(2, '0')}:00–${String(r.hour).padStart(2, '0')}:59`, [['Orders', F.int(r.orders)], ['GMV', F.brl2(r.revenue)]]];
  dash.draw('c-heat', (el) => {
    const rows = OL.get(el, 'dow_hour'); if (!rows) return;
    if (!rows.some((r) => r.orders > 0)) return OL.empty(el);
    el.replaceChildren();
    const W = Math.max(300, el.clientWidth), left = 38, top = 6, bottom = 22, ch = 24, H = top + ch * 7 + bottom, cw = (W - left - 4) / 24;
    const t = OL.tip(el), max = d3.max(rows, (r) => r.orders) || 1;
    const svg = d3.select(el).append('svg').attr('width', W).attr('height', H).attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', 'Heatmap of orders by weekday and hour');
    svg.append('g').attr('class', 'ol-ax').selectAll('text').data(DAYS).join('text').attr('x', left - 6).attr('y', (d, i) => top + i * ch + ch / 2).attr('dy', '0.32em').attr('text-anchor', 'end').text((d) => d);
    const step = cw < 18 ? 6 : 3;
    svg.append('g').attr('class', 'ol-ax').selectAll('text').data(d3.range(0, 24, step)).join('text').attr('x', (h) => left + h * cw + cw / 2).attr('y', H - 6).attr('text-anchor', 'middle').text((h) => h + 'h');
    svg.append('g').selectAll('rect').data(rows).join('rect')
      .attr('x', (r) => left + r.hour * cw + 1).attr('y', (r) => top + DAYS.indexOf(r.day) * ch + 1).attr('width', Math.max(1, cw - 2)).attr('height', ch - 2).attr('rx', 3)
      .style('fill', dash.colors[0]).style('fill-opacity', (r) => 0.06 + 0.94 * (r.orders / max))
      .on('pointermove', (ev, r) => t.show(ev, ...heatTip(r)))
      .on('pointerleave', () => t.hide());
    OL.describe(el, svg);
    OL.gridNav(el, svg, t, svg.selectAll('rect').filter((r) => r && r.day).nodes().map((node) => { const r = d3.select(node).datum();
      return { node, r: DAYS.indexOf(r.day), c: r.hour, tip: () => heatTip(r) }; }), 'Heatmap of orders by weekday and hour');
  });

  // ---------- review vs delivery delay ----------
  dash.draw('c-rev-delay', (el) => {
    const all = OL.get(el, 'review_delay'); if (!all) return;
    const rows = all.filter((r) => val(r.review_avg));
    if (!rows.length) return OL.empty(el);
    el.replaceChildren();
    const W = Math.max(300, el.clientWidth), H = 240, left = 34, right = 12, top = 12, bottom = 34;
    const x = d3.scaleLinear().domain([-20.5, 20.5]).range([left, W - right]);
    const y = d3.scaleLinear().domain([1, 5]).range([H - bottom, top]);
    const r = d3.scaleSqrt().domain([0, d3.max(rows, (d) => d.reviews)]).range([2, 9]);
    const t = OL.tip(el), bad = 'var(--cds-chart-status-critical)';
    const svg = d3.select(el).append('svg').attr('width', W).attr('height', H).attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', 'Average review score by days late or early');
    OL.describe(el, svg);
    svg.append('g').selectAll('line').data([1, 2, 3, 4, 5]).join('line').attr('class', 'ol-gl').attr('x1', left).attr('x2', W - right).attr('y1', y).attr('y2', y);
    svg.append('g').attr('class', 'ol-ax').selectAll('text').data([1, 2, 3, 4, 5]).join('text').attr('x', left - 8).attr('y', y).attr('dy', '0.32em').attr('text-anchor', 'end').text((v) => v + '★');
    const ticks = W < 420 ? [-20, -10, 0, 10, 20] : [-20, -15, -10, -5, 0, 5, 10, 15, 20];
    svg.append('g').attr('class', 'ol-ax').selectAll('text').data(ticks).join('text').attr('x', x).attr('y', H - bottom + 16).attr('text-anchor', 'middle')
      .text((v) => (v === 0 ? '0' : v < 0 ? v + 'd' : '+' + v + 'd'));
    svg.append('text').attr('class', 'ol-ax').attr('x', (left + W - right) / 2).attr('y', H - 4).attr('text-anchor', 'middle').text('← early · days vs estimated delivery · late →');
    svg.append('line').attr('class', 'ol-rule').style('opacity', 1).attr('x1', x(0.5)).attr('x2', x(0.5)).attr('y1', top).attr('y2', H - bottom);
    svg.append('path').attr('class', 'ol-line').style('stroke', 'var(--cds-chart-muted)')
      .attr('d', d3.line().x((d) => x(d.delay_days)).y((d) => y(d.review_avg))(rows));
    svg.append('g').selectAll('circle').data(rows).join('circle').attr('cx', (d) => x(d.delay_days)).attr('cy', (d) => y(d.review_avg)).attr('r', (d) => r(d.reviews))
      .style('fill', (d) => (d.delay_days >= 1 ? bad : dash.colors[0])).style('fill-opacity', 0.85)
      .on('pointermove', (ev, d) => t.show(ev, d.bucket, [['Avg review', F.d2(d.review_avg)], ['Reviewed orders', F.int(d.reviews)]]))
      .on('pointerleave', () => t.hide());
  });

  // ---------- customer cohort retention ----------
  const cohortCfg = (j) => j && j.cohort_config;
  dash.calc('seller_late', { inputs: ['orders', 'items', 'eda_summary'], title: 'Sellers late at 2x the average',
    description: 'Sellers with enough orders that have a delivery date, flagged when their late rate is at least twice the overall rate; with the same ranking on single-seller orders only.',
    fn: (orders, items, eda) => OL.sellerLate(OL.sel(orders, items, dash.params()), eda.findings_config.min_seller_orders) });
  dash.calc('cohorts', { inputs: ['orders', 'items', 'eda_summary'], title: 'Customer cohort retention',
    description: 'Customers by month of first delivered order; share with another delivered order 0–12 months later, 90/180-day repeat rates and median days to the second order. Follows the customer-state filter only.',
    fn: (orders, items, eda) => OL.cohorts(orders, items, dash.params().state, cohortCfg(eda)) });
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const dayLabel = (s) => +s.slice(8, 10) + ' ' + MON[+s.slice(5, 7) - 1] + ' ' + s.slice(0, 4);
  dash.draw('c-cohort', (el) => {
    const rows = OL.get(el, 'cohorts'); if (!rows) return;
    const cfg = cohortCfg(dash.data('eda_summary').data);
    if (!rows.length) return OL.empty(el, 'No delivered orders for this state.');
    el.replaceChildren();
    const K = cfg.max_k, CAP = cfg.color_cap, t = OL.tip(el), muted = 'var(--cds-chart-muted)', col = dash.colors[0];
    const W = Math.max(640, el.clientWidth), lab = 62, size = 64, gap = 10, SW = [52, 52, 84], side = 188, top = 22, rh = 22;
    const cw = (W - lab - size - gap * 2 - side) / (K + 1), H = top + rows.length * rh + 4;
    const cx = (k) => lab + size + (k > 0 ? gap : 0) + k * cw;               // M0 stands apart from M1..M12
    const sx = (j) => lab + size + gap * 2 + (K + 1) * cw + d3.sum(SW.slice(0, j + 1)); // right edge: 90 d, 180 d, days to 2nd
    const op = (v) => 0.08 + 0.92 * Math.min(v / CAP, 1);
    const svg = d3.select(el).append('svg').attr('width', W).attr('height', H).attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img')
      .attr('aria-label', `Cohort retention heatmap: ${rows.length} monthly cohorts, share of customers ordering again 0 to ${K} months after their first delivered order`);
    const head = svg.append('g').attr('class', 'ol-ax');
    head.append('text').attr('x', lab - 8).attr('y', 12).attr('text-anchor', 'end').text('Cohort');
    head.append('text').attr('x', lab + size - 8).attr('y', 12).attr('text-anchor', 'end').text('Customers');
    head.selectAll('.k').data(d3.range(K + 1)).join('text').attr('x', (k) => cx(k) + cw / 2).attr('y', 12).attr('text-anchor', 'middle').text((k) => 'M' + k);
    head.selectAll('.s').data(['90 d', '180 d', 'Days to 2nd']).join('text').attr('x', (d, j) => sx(j) - 4).attr('y', 12).attr('text-anchor', 'end').text((d) => d);
    const g = svg.append('g').selectAll('g').data(rows).join('g').attr('transform', (r, i) => `translate(0,${top + i * rh})`)
      .attr('class', (r) => 'ol-co-row' + (r.greyed ? ' is-grey' : ''));
    g.append('text').attr('class', 'ol-ax').attr('x', lab - 8).attr('y', rh / 2).attr('dy', '0.32em').attr('text-anchor', 'end').text((r) => OL.mlabel(r.cohort));
    g.append('text').attr('class', 'ol-co-v').attr('x', lab + size - 8).attr('y', rh / 2).attr('dy', '0.32em').attr('text-anchor', 'end').text((r) => F.int(r.customers));
    const cells = g.selectAll('g').data((r) => d3.range(K + 1).filter((k) => r['m' + k] != null).map((k) => ({ r, k, v: r['m' + k] }))).join('g');
    cells.append('rect').attr('x', (d) => cx(d.k) + 1).attr('y', 1).attr('width', Math.max(1, cw - 2)).attr('height', rh - 2).attr('rx', 3)
      .style('fill', (d) => (d.r.greyed ? muted : col)).style('fill-opacity', (d) => op(d.v));
    if (cw >= 36) cells.append('text').attr('class', 'ol-co-v').classed('on-dark', (d) => !d.r.greyed && op(d.v) > 0.55)
      .attr('x', (d) => cx(d.k) + cw / 2).attr('y', rh / 2).attr('dy', '0.32em').attr('text-anchor', 'middle').text((d) => F.pct(d.v));
    const coTip = (d) => [`${OL.mlong(d.r.cohort)} cohort · month ${d.k}`, [
      [d.k === 0 ? 'Second order in the same month' : 'Ordered again in month ' + d.k, F.pct(d.v)],
      ['Customers', F.int(Math.round(d.v * d.r.customers)) + ' of ' + F.int(d.r.customers)],
      ...(d.k === 0 && d.v > 0 ? [['Same day as the first order only', F.pct(d.r.m0_same_day_only / d.v) + ' of them']] : []),
      ...(d.r.greyed ? [['Note', d.r.customers < cfg.min_cohort ? 'small cohort' : 'launch period']] : [])]];
    cells.on('pointermove', (ev, d) => t.show(ev, ...coTip(d))).on('pointerleave', () => t.hide());
    OL.describe(el, svg);
    const rowIx = new Map(rows.map((r, i) => [r, i]));
    OL.gridNav(el, svg, t, cells.nodes().map((node) => { const d = d3.select(node).datum(); return { node, r: rowIx.get(d.r), c: d.k, tip: () => coTip(d) }; }),
      'Cohort retention heatmap');
    const side3 = (r) => [r.repeat_90d == null ? '' : F.pct(r.repeat_90d), r.repeat_180d == null ? '' : F.pct(r.repeat_180d),
      r.median_days_to_second == null ? '—' : F.d1(r.median_days_to_second).replace(/\.0$/, '')];
    g.selectAll('.ol-co-s').data((r) => side3(r).map((s, j) => ({ s, j, r }))).join('text').attr('class', 'ol-co-v ol-co-s')
      .attr('x', (d) => sx(d.j) - 4).attr('y', rh / 2).attr('dy', '0.32em').attr('text-anchor', 'end').text((d) => d.s);
    const end = rows[0].observed_until;
    const m0All = d3.sum(rows, (r) => (r.m0 == null ? 0 : r.m0 * r.customers)), m0Same = d3.sum(rows, (r) => (r.m0_same_day_only == null ? 0 : r.m0_same_day_only * r.customers));
    const lg = document.createElement('div'); lg.className = 'ol-legend ol-co-legend';
    const a = document.createElement('span'); a.textContent = '0%';
    const bar = document.createElement('i'); bar.style.background = `linear-gradient(90deg, color-mix(in srgb, ${col} 8%, transparent), ${col})`;
    const b = document.createElement('span'); b.textContent = F.pct0(CAP) + '+';
    const n = document.createElement('span'); n.className = 'ol-co-key';
    n.textContent = `Colour scale 0 to ${F.pct0(CAP)}. Grey rows: under ${F.int(cfg.min_cohort)} customers or before ${OL.mlong(cfg.grey_before)}. Blank: not observable yet (last delivered purchase ${dayLabel(end)}). M0: ${m0All ? F.pct0(m0Same / m0All) : '—'} of these customers only ordered again on the same day as their first order (likely split checkouts), so 90 d, 180 d and days to 2nd count a second order only on a different day. Days to 2nd shows — for cohorts observed for under ${cfg.median_min_observed_days} days, whose short history would bias the median low.`;
    lg.append(a, bar, b, n); el.append(lg);
  });

  // ---------- Overview findings cards: observation → metric → implication → action → caveat ----------
  // Every number comes from the engine under the current filters (kpis, states); thresholds from
  // findings_config in data/eda_summary.json. src/validate.py checks the default-view values.
  dash.draw('ov-findings', (el) => {
    const k = OL.get(el, 'kpis'), st = OL.get(el, 'states'), eda = OL.get(el, 'eda_summary');
    if (!k || !st || !eda) return;
    const K = k[0], cfg = eda.findings_config;
    const pick = st.filter((r) => r.orders >= cfg.min_state_orders && r.late_rate != null).sort((a, b) => b.late_rate - a.late_rate);
    const w = pick[0];
    const t = (s) => document.createTextNode(s), b = (s) => { const x = document.createElement('b'); x.textContent = s; return x; };
    const cards = [];
    if (K.repeat_rate_any) cards.push({ area: 'Customers', kind: 'Descriptive', title: 'Repeat buying is lower than it looks',
      rows: [['Observation', [b(F.pct0(K.same_day_only_share)), t(' of customers with two or more orders placed every extra order on the same day as their first.')]],
        ['Metric', [t('Repeat customers: '), b(F.pct2(K.repeat_rate)), t(' with a 2nd order on a different day, vs '), b(F.pct(K.repeat_rate_any)), t(' counting same-day orders.')]],
        ['Implication', [t('Same-day second orders look like split checkouts, not loyalty. Retention is lower than the raw count suggests.')]],
        ['Action', [t('Track repeat buying on the different-day rule, and test a post-delivery offer aimed at the first-to-second purchase.')]],
        ['Caveat', [t("Order timestamps can't prove intent: some same-day orders may be real return visits.")]]] });
    // where the late orders are: share of all late orders by state (volume) vs the worst rate (outlier)
    const lateTot = d3.sum(st, (r) => r.late_orders), vol = st.filter((r) => r.late_orders > 0).sort((a, b) => b.late_orders - a.late_orders);
    const v1 = vol[0], v2 = vol[1], volShare = (r) => F.pct(r.late_orders / lateTot);
    if (w && v1 && K.late_rate != null) {
      const top = v2 ? `${v1.state} and ${v2.state}` : v1.state, topShare = F.pct(((v1.late_orders + (v2 ? v2.late_orders : 0)) / lateTot));
      cards.push({ area: 'Delivery', kind: 'Association', title: `Most late orders are in ${top}; ${w.state} has the worst rate`,
        rows: [['Observation', [b(top), t(' account for '), b(topShare), t(' of all late orders' + (v2 ? ` (${volShare(v1)} and ${volShare(v2)}).` : '.'))]],
          ['Metric', [t('Late rate: '), b(`${w.state} ${F.pct(w.late_rate)}`), t(` (highest among states with ${F.int(cfg.min_state_orders)}+ orders, ${F.int(w.orders)} orders, ${volShare(w)} of late orders); `),
            t(`${v1.state} ${F.pct(v1.late_rate)}`), ...(v2 ? [t(`, ${v2.state} ${F.pct(v2.late_rate)}`)] : []), t('; '), b(F.pct(K.late_rate)), t(' overall.')]],
          ['Implication', [t(`Cutting late orders at scale means fixing ${top}, where the volume is. ${w.state} is a rate outlier with few orders.`)]],
          ['Action', [t(`Set on-time targets and review carriers for ${top} first; check separately whether the delivery estimate for ${w.state} and similar outlier states is too tight.`)]],
          ['Caveat', [t('Compares states, so the state filter is not applied. Distance and carrier coverage differ by state; the data has no carrier field.')]]] });
    }
    const sl = OL.get(el, 'seller_late'), L = sl && sl[0];
    if (L && L.flagged && L.review_flagged != null && L.review_other != null) cards.push({ area: 'Sellers', kind: 'Association', title: 'A small group of sellers drives a tenth of late orders',
      rows: [['Observation', [b(F.int(L.flagged)), t(` of the ${F.int(L.ranked)} sellers with ${F.int(cfg.min_seller_orders)}+ orders are late at least twice as often as average (${F.pct(L.overall_late)}).`)]],
        ['Metric', [t('They account for '), b(F.pct(L.share_of_late)), t(' of late seller-orders, and their orders are rated '), b(L.review_flagged.toFixed(2) + '★'), t(' vs '), b(L.review_other.toFixed(2) + '★'), t(' for the other ranked sellers.')]],
        ['Implication', [t('Part of the lateness is seller-specific (slow dispatch), not only distance or carrier.')]],
        ['Action', [t('Give these sellers a dispatch-time plan and a late-rate target, reviewed monthly with the same threshold.')]],
        ['Caveat', [t(`Association: these sellers also differ in region and category. Orders with 2+ sellers count for each seller; on single-seller orders only, ${F.int(L.kept_single_seller_orders)} of the ${F.int(L.flagged)} still qualify.`)]]] });
    if (!cards.length) return OL.empty(el);
    el.replaceChildren(...cards.map((c) => {
      const a = document.createElement('article'); a.className = 'ol-find';
      const h = document.createElement('p'); h.className = 'ol-find-tag'; h.append(t(c.area));
      const kind = document.createElement('span'); kind.className = 'ol-find-kind'; kind.textContent = c.kind; h.append(kind);
      const h3 = document.createElement('h3'); h3.textContent = c.title;
      const dl = document.createElement('dl');
      for (const [term, parts] of c.rows) { const dt = document.createElement('dt'); dt.textContent = term; const dd = document.createElement('dd'); dd.append(...parts); dl.append(dt, dd); }
      a.append(h, h3, dl); return a;
    }));
  });

  // ---------- CSV export ----------
  OL.saveFile = window.OL_SAVE || (async (filename, data) => {
    const dl = window.claude && (await claude.use('downloads'));
    if (!dl) throw new Error('Downloads are not available here');
    await dl.save({ filename, data });
  });
  const cell = (v) => {
    if (v == null || (typeof v === 'number' && isNaN(v))) return '';
    let s = typeof v === 'number' ? String(Math.round(v * 1e4) / 1e4) : String(v);
    if (typeof v !== 'number' && /^[=+\-@]/.test(s)) s = "'" + s;
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  // User-facing headers: money columns are GMV, not revenue. Internal keys stay as they are.
  const HEAD = { revenue: 'GMV (item price + freight)', revenue_share: 'GMV share', rev_per_customer: 'GMV per customer',
    product: 'Item price total', freight: 'Freight total' };
  const head = (k, row) => HEAD[k] || ('revenue' in row && k === 'share' ? 'GMV share' : 'revenue' in row && k === 'cum_share' ? 'Cumulative GMV share' : k);
  OL.toCSV = (rows) => {
    const cols = Object.keys(rows[0] || {}).filter((k) => !['d', 'vw', 'vh'].includes(k));
    return [cols.map((c) => cell(head(c, rows[0]))).join(','),...rows.map((r) => cols.map((c) => cell(r[c])).join(','))].join('\n');
  };
  document.querySelectorAll('.ol-dl').forEach((b) => b.addEventListener('click', async () => {
    const d = dash.data(b.dataset.export);
    if (d.status !== 'ok' || !Array.isArray(d.data) || !d.data.length) return;
    const p = P(), tag = [p.from, p.to, p.cat, p.state, p.scope].filter(Boolean).join('_');
    b.classList.add('is-busy');
    try { await OL.saveFile(`olist_${b.dataset.export}_${tag}.csv`, OL.toCSV(d.data)); } catch (e) { /* declined or unavailable */ }
    b.classList.remove('is-busy');
  }));
  if (!window.OL_SAVE && window.claude) {
    claude.use('downloads').then((dl) => { if (!dl) document.querySelectorAll('.ol-dl').forEach((b) => { b.hidden = true; }); });
  }

  // ---------- light / dark toggle ----------
  const lum = (c) => { const m = (c.match(/[\d.]+/g) || [0, 0, 0]).map(Number); return (0.299 * m[0] + 0.587 * m[1] + 0.114 * m[2]) / 255; };
  const roots = () => document.querySelectorAll('.ol');
  const mode = () => { const r = document.querySelector('.ol'); return r && lum(getComputedStyle(r).color) > 0.5 ? 'dark' : 'light'; };
  function syncTheme() {
    const m = mode();
    document.querySelectorAll('.ol-theme').forEach((b) => {
      b.setAttribute('aria-pressed', m === 'dark' ? 'true' : 'false');
      b.querySelectorAll('[data-mode]').forEach((s) => { s.hidden = s.dataset.mode === m; });
    });
  }
  function setTheme(m) {
    roots().forEach((r) => { r.classList.toggle('ol-dark', m === 'dark'); r.classList.toggle('ol-light', m === 'light'); });
    try { localStorage.setItem('ol-theme', m); } catch (e) { /* storage blocked */ }
    syncTheme(); dash.draw('c-choro'); dash.draw('c-heat'); dash.draw('c-cohort');
  }
  document.querySelectorAll('.ol-theme').forEach((b) => b.addEventListener('click', () => setTheme(mode() === 'dark' ? 'light' : 'dark')));
  let saved = null; try { saved = localStorage.getItem('ol-theme'); } catch (e) { /* storage blocked */ }
  if (saved === 'dark' || saved === 'light') setTheme(saved); else syncTheme();

  // ---------- active filter pills glow; animated tab underline (class/style only) ----------
  const DEF = OL.DEFAULTS;
  const FILTER_PARAM = { 'f-from': 'from', 'f-to': 'to', 'f-cat': 'cat', 'f-state': 'state' };
  function glow() {
    const p = P();
    document.querySelectorAll('.ol-f select').forEach((sel) => {
      const k = sel.classList.contains('ol-scope') ? 'scope' : FILTER_PARAM[sel.dataset.draw];
      const f = sel.closest('.ol-f');
      if (k && f) f.classList.toggle('is-active', (p[k] || '') !== DEF[k]);
    });
  }
  function ink() {
    document.querySelectorAll('.ol-tabs').forEach((nav) => {
      const on = nav.querySelector('.ol-tab.is-on'); if (!on) return;
      nav.style.setProperty('--ink-x', on.offsetLeft + 'px');
      nav.style.setProperty('--ink-w', on.offsetWidth + 'px');
    });
  }
  dash.onData(() => { glow(); ink(); });
  document.querySelectorAll('.ol-tab').forEach((b) => b.addEventListener('click', () => setTimeout(ink, 0)));
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(ink);
  glow(); ink();
})();
