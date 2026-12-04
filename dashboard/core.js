/* Olist dashboard — data preparation, aggregations and chart helpers (window.OL). */
(function () {
  const OL = (window.OL = {});
  // Default filters: the one place the full month range is set (runtimes and extras.js read it).
  OL.DEFAULTS = Object.freeze({ from: '2016-09', to: '2018-10', cat: '', state: '', scope: 'delivered' });
  const num = (v) => (v === '' || v == null ? NaN : +v);

  // ---------- parse the two extracts once into typed arrays ----------
  let P0 = null;
  OL.prep = function (orders, items) {
    if (P0 && (P0.ro === orders || (P0.n === orders.length && P0.r0 === orders[0]))
        && (P0.ri === items || (P0.ni === items.length && P0.i0 === items[0]))) return P0;
    const n = orders.length, f64 = () => new Float64Array(n);
    const O = { m: new Array(n), st: new Array(n), s: new Array(n), mi: new Int16Array(n), cu: new Int32Array(n),
      pv: f64(), fv: f64(), cc: f64(), bo: f64(), vo: f64(), dc: f64(), ins: new Int16Array(n),
      dd: new Float32Array(n), dl: new Float32Array(n), lt: new Int8Array(n), rv: new Int8Array(n), dy: new Int16Array(n) };
    const months = Array.from(new Set(orders.map((r) => r.m))).sort();
    const mIdx = new Map(months.map((m, i) => [m, i]));
    orders.forEach((r, i) => {
      O.m[i] = r.m; O.mi[i] = mIdx.get(r.m); O.cu[i] = +r.cu; O.st[i] = r.st; O.s[i] = r.s;
      O.pv[i] = num(r.pv) || 0; O.fv[i] = num(r.fv) || 0;
      O.cc[i] = num(r.cc) || 0; O.bo[i] = num(r.bo) || 0; O.vo[i] = num(r.vo) || 0; O.dc[i] = num(r.dc) || 0;
      O.ins[i] = num(r.ins) || 0; O.dd[i] = num(r.dd); O.dl[i] = num(r.dl);
      O.lt[i] = r.lt === '' || r.lt == null ? -1 : +r.lt; O.rv[i] = num(r.rv) || 0; O.dy[i] = +r.dy || 0;
    });
    const ni = items.length;
    const I = { o: new Int32Array(ni), cat: new Array(ni), p: new Float64Array(ni), f: new Float64Array(ni),
      se: new Int32Array(ni), ss: new Array(ni) };
    items.forEach((r, j) => { I.o[j] = +r.o; I.cat[j] = r.cat; I.p[j] = +r.p; I.f[j] = +r.f; I.se[j] = +r.se; I.ss[j] = r.ss; });
    P0 = { ro: orders, ri: items, n, ni, r0: orders[0], i0: items[0], O, I, months, mIdx, sel: new Map(), cats: new Map() };
    return P0;
  };

  function catMask(c, cat) {
    let m = c.cats.get(cat);
    if (!m) { m = new Uint8Array(c.n); for (let j = 0; j < c.ni; j++) if (c.I.cat[j] === cat) m[c.I.o[j]] = 1; c.cats.set(cat, m); }
    return m;
  }

  // ---------- apply the page filters; `ignore` lists filters a chart deliberately skips ----------
  OL.sel = function (orders, items, P, ignore) {
    const c = OL.prep(orders, items); ignore = ignore || '';
    const key = [P.from, P.to, P.cat, P.state, P.scope, ignore].join('|');
    let S = c.sel.get(key); if (S) return S;
    let lo = c.mIdx.get(P.from) ?? 0, hi = c.mIdx.get(P.to) ?? c.months.length - 1;
    if (lo > hi) [lo, hi] = [hi, lo];
    if (ignore.includes('months')) { lo = 0; hi = c.months.length - 1; }
    const scope = ignore.includes('scope') ? 'all' : P.scope || 'delivered';
    const st = ignore.includes('state') ? '' : P.state || '';
    const cat = ignore.includes('cat') ? '' : P.cat || '';
    const cm = cat ? catMask(c, cat) : null, O = c.O, om = new Uint8Array(c.n), idx = [];
    for (let i = 0; i < c.n; i++) {
      const mi = O.mi[i]; if (mi < lo || mi > hi) continue;
      if (st && O.st[i] !== st) continue;
      const s = O.s[i];
      if (scope === 'delivered' && s !== 'delivered') continue;
      if (scope === 'valid' && (s === 'canceled' || s === 'unavailable')) continue;
      if (cm && !cm[i]) continue;
      om[i] = 1; idx.push(i);
    }
    const it = [], rev = new Float64Array(c.n);
    for (let j = 0; j < c.ni; j++) {
      const o = c.I.o[j];
      if (om[o] && (!cat || c.I.cat[j] === cat)) { it.push(j); rev[o] += c.I.p[j] + c.I.f[j]; }
    }
    S = { c, idx, it, rev, lo, hi };
    if (c.sel.size > 12) c.sel.clear();
    c.sel.set(key, S);
    return S;
  };

  const mean = (s, n) => (n ? s / n : null);
  const inc = (m, k, v) => m.set(k, (m.get(k) || 0) + (v === undefined ? 1 : v));

  OL.monthly = function (S) {
    if (S.monthly) return S.monthly;
    const { c, idx, rev, lo, hi } = S, O = c.O, k = hi - lo + 1, z = () => new Float64Array(k);
    const R = z(), N = z(), dS = z(), dN = z(), eS = z(), lN = z(), lL = z(), rS = z(), rN = z(), cs = Array.from({ length: k }, () => new Set());
    for (const i of idx) {
      const t = O.mi[i] - lo; R[t] += rev[i]; N[t]++; cs[t].add(O.cu[i]);
      if (!isNaN(O.dd[i])) { dS[t] += O.dd[i]; dN[t]++; eS[t] += O.dd[i] - O.dl[i]; }
      if (O.lt[i] >= 0) { lN[t]++; lL[t] += O.lt[i]; }
      if (O.rv[i] > 0) { rS[t] += O.rv[i]; rN[t]++; }
    }
    const med = d3.median(Array.from(N).filter((v) => v > 0)) || 0;
    const rows = c.months.slice(lo, hi + 1).map((month, t) => ({
      month, revenue: N[t] ? R[t] : null, orders: N[t], aov: mean(R[t], N[t]), customers: cs[t].size,
      deliv_days: mean(dS[t], dN[t]), est_days: mean(eS[t], dN[t]), late_rate: mean(lL[t], lN[t]),
      review_avg: mean(rS[t], rN[t]), partial: N[t] < 0.1 * med, growth: null }));
    rows.forEach((r, t) => { const p = rows[t - 1]; if (p && !r.partial && !p.partial && p.revenue > 0 && r.revenue != null) r.growth = r.revenue / p.revenue - 1; });
    return (S.monthly = rows);
  };

  OL.kpis = function (S) {
    const { c, idx, it } = S, O = c.O, I = c.I;
    let prod = 0, fr = 0; for (const j of it) { prod += I.p[j]; fr += I.f[j]; }
    const custs = new Map();
    let pay = 0, payN = 0, dS = 0, dN = 0, eS = 0, late = 0, ltN = 0, lateDl = 0, rS = 0, rN = 0, pos = 0, neg = 0, negLate = 0, rlS = 0, rlN = 0, roS = 0, roN = 0;
    for (const i of idx) {
      const cr = custs.get(O.cu[i]); // [orders, first purchase day, ordered on 2+ different days]
      if (!cr) custs.set(O.cu[i], [1, O.dy[i], false]); else { cr[0]++; if (O.dy[i] !== cr[1]) cr[2] = true; }
      const p = O.cc[i] + O.bo[i] + O.vo[i] + O.dc[i]; if (p > 0) { pay += p; payN++; }
      if (!isNaN(O.dd[i])) { dS += O.dd[i]; dN++; eS += O.dd[i] - O.dl[i]; }
      if (O.lt[i] >= 0) { ltN++; if (O.lt[i] === 1) { late++; lateDl += O.dl[i]; } }
      const r = O.rv[i];
      if (r > 0) { rS += r; rN++; if (r >= 4) pos++; if (r <= 2) { neg++; if (O.lt[i] === 1) negLate++; }
        if (O.lt[i] === 1) { rlS += r; rlN++; } else if (O.lt[i] === 0) { roS += r; roN++; } }
    }
    // Repeat customer (primary): delivered orders on 2+ different purchase days; same-day second orders are
    // mostly split checkouts (docs/06). The *_any figures keep the older rule: any 2+ orders.
    let rep = 0, repOrders = 0, repAny = 0, repAnyOrders = 0;
    custs.forEach(([n, , multi]) => { if (n > 1) { repAny++; repAnyOrders += n; } if (multi) { rep++; repOrders += n; } });
    const sellers = new Map(), cats = new Set();
    for (const j of it) { inc(sellers, I.se[j], I.p[j] + I.f[j]); cats.add(I.cat[j]); }
    const sv = Array.from(sellers.values()).sort((a, b) => b - a), top = Math.max(1, Math.ceil(sv.length * 0.1));
    const revenue = prod + fr, orders = idx.length, cu = custs.size;
    const full = OL.monthly(S).filter((r) => !r.partial), last = full[full.length - 1], prev = full[full.length - 2];
    return [{ revenue, product: prod, freight: fr, orders, aov: mean(revenue, orders), customers: cu,
      rev_per_customer: mean(revenue, cu), orders_per_customer: mean(orders, cu), repeat_customers: rep,
      repeat_rate: mean(rep, cu), repeat_order_share: mean(repOrders, orders), repeat_customers_any: repAny,
      repeat_rate_any: mean(repAny, cu), repeat_order_share_any: mean(repAnyOrders, orders),
      same_day_only_share: mean(repAny - rep, repAny), items: it.length,
      avg_item_price: mean(prod, it.length), payment: pay, avg_payment: mean(pay, payN),
      deliv_days: mean(dS, dN), est_days: mean(eS, dN), ontime_rate: mean(ltN - late, ltN), late_rate: mean(late, ltN),
      avg_delay_late: mean(lateDl, late), review_avg: mean(rS, rN), reviews: rN, pos_rate: mean(pos, rN), neg_rate: mean(neg, rN),
      review_late: mean(rlS, rlN), review_ontime: mean(roS, roN), review_gap: rlN && roN ? roS / roN - rlS / rlN : null,
      late_share_of_negative: mean(negLate, neg), sellers: sv.length,
      top_seller_share: mean(sv.slice(0, top).reduce((a, b) => a + b, 0), revenue), categories: cats.size,
      last_month: last ? OL.mlong(last.month) : null,
      last_growth: last && prev && prev.revenue ? last.revenue / prev.revenue - 1 : null }];
  };

  OL.status = function (S) {
    const m = new Map(); for (const i of S.idx) inc(m, S.c.O.s[i]);
    const n = S.idx.length;
    return Array.from(m, ([status, orders]) => ({ status, orders, share: orders / n })).sort((a, b) => b.orders - a.orders);
  };

  OL.categories = function (S) {
    const { c, it } = S, I = c.I, O = c.O, m = new Map();
    for (const j of it) {
      const k = I.cat[j]; let r = m.get(k);
      if (!r) m.set(k, (r = { category: k, revenue: 0, items: 0, orders: 0, rS: 0, rN: 0, last: -1 }));
      r.revenue += I.p[j] + I.f[j]; r.items++;
      const o = I.o[j];
      if (r.last !== o) { r.last = o; r.orders++; if (O.rv[o] > 0) { r.rS += O.rv[o]; r.rN++; } }
    }
    const tot = d3.sum(m.values(), (r) => r.revenue); let cum = 0;
    return Array.from(m.values()).sort((a, b) => b.revenue - a.revenue).map((r, i) => {
      cum += r.revenue;
      return { rank: i + 1, category: r.category, revenue: r.revenue, items: r.items, orders: r.orders,
        share: r.revenue / tot, cum_share: cum / tot, review_avg: mean(r.rS, r.rN), reviews: r.rN };
    });
  };

  OL.states = function (S) {
    const { c, idx, rev } = S, O = c.O, m = new Map();
    for (const i of idx) {
      const k = O.st[i]; let r = m.get(k);
      if (!r) m.set(k, (r = { state: k, orders: 0, revenue: 0, cu: new Set(), dS: 0, dN: 0, lt: 0, lN: 0, rS: 0, rN: 0 }));
      r.orders++; r.revenue += rev[i]; r.cu.add(O.cu[i]);
      if (!isNaN(O.dd[i])) { r.dS += O.dd[i]; r.dN++; }
      if (O.lt[i] >= 0) { r.lN++; r.lt += O.lt[i]; }
      if (O.rv[i] > 0) { r.rS += O.rv[i]; r.rN++; }
    }
    return Array.from(m.values()).map((r) => ({ state: r.state, orders: r.orders, revenue: r.revenue, customers: r.cu.size,
      aov: mean(r.revenue, r.orders), deliv_days: mean(r.dS, r.dN), late_rate: mean(r.lt, r.lN), late_orders: r.lt, review_avg: mean(r.rS, r.rN) }))
      .sort((a, b) => b.revenue - a.revenue);
  };

  OL.payments = function (S) {
    const O = S.c.O, keys = [['cc', 'Credit card'], ['bo', 'Boleto'], ['vo', 'Voucher'], ['dc', 'Debit card']];
    const rows = keys.map(([k, method]) => {
      let value = 0, orders = 0; for (const i of S.idx) if (O[k][i] > 0) { value += O[k][i]; orders++; }
      return { method, value, orders };
    });
    const tot = d3.sum(rows, (r) => r.value);
    return rows.map((r) => ({ ...r, share: tot ? r.value / tot : null })).sort((a, b) => b.value - a.value);
  };

  OL.installments = function (S) {
    const O = S.c.O, N = new Array(11).fill(0), V = new Array(11).fill(0);
    for (const i of S.idx) if (O.cc[i] > 0 && O.ins[i] > 0) { const b = Math.min(O.ins[i], 11) - 1; N[b]++; V[b] += O.cc[i]; }
    const tot = d3.sum(N);
    return N.map((orders, b) => ({ installments: b === 10 ? '11+' : String(b + 1), orders, share: tot ? orders / tot : null, avg_value: mean(V[b], orders) }));
  };

  function perCustomer(S) {
    const O = S.c.O, n = new Map(), v = new Map();
    for (const i of S.idx) { inc(n, O.cu[i]); inc(v, O.cu[i], S.rev[i]); }
    return { n, v };
  }
  OL.custFreq = function (S) {
    const { n } = perCustomer(S), B = ['1 order', '2 orders', '3 orders', '4+ orders'], N = [0, 0, 0, 0];
    n.forEach((k) => N[Math.min(k, 4) - 1]++);
    const tot = n.size;
    return B.map((bucket, b) => ({ bucket, customers: N[b], share: tot ? N[b] / tot : null }));
  };
  OL.custValue = function (S) {
    const { v } = perCustomer(S), edges = [50, 100, 200, 500, Infinity];
    const B = ['Under R$50', 'R$50–100', 'R$100–200', 'R$200–500', 'R$500+'], N = [0, 0, 0, 0, 0], R = [0, 0, 0, 0, 0];
    v.forEach((x) => { const b = edges.findIndex((e) => x < e); N[b]++; R[b] += x; });
    const tc = v.size, tr = d3.sum(R);
    return B.map((segment, b) => ({ segment, customers: N[b], revenue: R[b], customer_share: tc ? N[b] / tc : null, revenue_share: tr ? R[b] / tr : null }));
  };

  OL.delivHist = function (S) {
    const O = S.c.O, edges = [5, 10, 15, 20, 30, 45, Infinity], B = ['0–5', '5–10', '10–15', '15–20', '20–30', '30–45', '45+'], N = new Array(7).fill(0);
    for (const i of S.idx) if (!isNaN(O.dd[i])) N[edges.findIndex((e) => O.dd[i] < e)]++;
    const tot = d3.sum(N);
    return B.map((days, b) => ({ days, orders: N[b], share: tot ? N[b] / tot : null }));
  };

  OL.delay = function (S) {
    const O = S.c.O, B = ['15+ days early', '8–14 days early', '1–7 days early', 'On the estimated day', '1–7 days late', '8+ days late'];
    const N = new Array(6).fill(0), rS = new Array(6).fill(0), rN = new Array(6).fill(0);
    for (const i of S.idx) {
      if (isNaN(O.dl[i])) continue;
      const d = Math.floor(O.dl[i]);
      const b = d <= -15 ? 0 : d <= -8 ? 1 : d <= -1 ? 2 : d === 0 ? 3 : d <= 7 ? 4 : 5;
      N[b]++; if (O.rv[i] > 0) { rS[b] += O.rv[i]; rN[b]++; }
    }
    const tot = d3.sum(N);
    return B.map((timing, b) => ({ timing, late: b >= 4, orders: N[b], share: tot ? N[b] / tot : null, review_avg: mean(rS[b], rN[b]) }));
  };

  OL.reviews = function (S) {
    const O = S.c.O, N = [0, 0, 0, 0, 0];
    for (const i of S.idx) if (O.rv[i] > 0) N[O.rv[i] - 1]++;
    const tot = d3.sum(N);
    return N.map((reviews, b) => ({ score: b + 1 + ' ★', reviews, share: tot ? reviews / tot : null }));
  };

  OL.sellersTop = function (S) {
    const I = S.c.I, m = new Map();
    for (const j of S.it) {
      const k = I.se[j]; let r = m.get(k);
      if (!r) m.set(k, (r = { seller: 'Seller ' + String(k).padStart(4, '0'), state: I.ss[j], revenue: 0, items: 0 }));
      r.revenue += I.p[j] + I.f[j]; r.items++;
    }
    const tot = d3.sum(m.values(), (r) => r.revenue);
    return Array.from(m.values()).sort((a, b) => b.revenue - a.revenue).slice(0, 10).map((r) => ({ ...r, share: r.revenue / tot }));
  };

  // Sellers late on at least 2x the overall late rate. Each (order, seller) pair counts the order's late
  // flag and review once for that seller (orders with 2+ sellers count for each). Only sellers with
  // `minOrders`+ orders that have a delivery date are ranked. Mirrors the seller block in src/analysis.py.
  OL.sellerLate = function (S, minOrders) {
    const { c, it } = S, I = c.I, O = c.O, pairs = new Map(); // order -> Set of sellers
    let late = 0, ltN = 0;
    for (const i of S.idx) if (O.lt[i] >= 0) { ltN++; late += O.lt[i]; }
    for (const j of it) { const o = I.o[j]; if (O.lt[o] < 0) continue; let q = pairs.get(o); if (!q) pairs.set(o, (q = new Set())); q.add(I.se[j]); }
    const overall = mean(late, ltN);
    const rank = (singleOnly) => {
      const m = new Map();
      pairs.forEach((ss, o) => {
        if (singleOnly && ss.size !== 1) return;
        for (const se of ss) {
          let r = m.get(se); if (!r) m.set(se, (r = { se, orders: 0, late: 0, rS: 0, rN: 0 }));
          r.orders++; r.late += O.lt[o]; if (O.rv[o] > 0) { r.rS += O.rv[o]; r.rN++; }
        }
      });
      const all = Array.from(m.values()), ranked = all.filter((r) => r.orders >= minOrders);
      const hot = ranked.filter((r) => overall != null && r.late / r.orders >= 2 * overall);
      return { all, ranked, hot };
    };
    const A = rank(false), B = rank(true), hotIds = new Set(A.hot.map((r) => r.se));
    const cold = A.ranked.filter((r) => !hotIds.has(r.se)), sum = (a, k) => a.reduce((t, r) => t + r[k], 0);
    return [{ overall_late: overall, ranked: A.ranked.length, flagged: A.hot.length,
      share_of_late: mean(sum(A.hot, 'late'), sum(A.all, 'late')),
      review_flagged: mean(sum(A.hot, 'rS'), sum(A.hot, 'rN')), review_other: mean(sum(cold, 'rS'), sum(cold, 'rN')),
      flagged_single_seller_orders: B.hot.length, kept_single_seller_orders: B.hot.filter((r) => hotIds.has(r.se)).length }];
  };

  OL.sellerStates = function (S) {
    const I = S.c.I, m = new Map();
    for (const j of S.it) {
      const k = I.ss[j]; let r = m.get(k);
      if (!r) m.set(k, (r = { state: k, revenue: 0, se: new Set() }));
      r.revenue += I.p[j] + I.f[j]; r.se.add(I.se[j]);
    }
    return Array.from(m.values()).map((r) => ({ state: r.state, sellers: r.se.size, revenue: r.revenue })).sort((a, b) => b.revenue - a.revenue);
  };

  // Customer cohorts by month of first DELIVERED order (customer_unique_id). Filter-independent except
  // `state`, which keeps customers whose first delivered order went to that customer state: a cohort
  // needs each customer's whole history, so the month, category and status filters are not applied.
  // Cell k: share of the cohort with another delivered order in calendar month cohort+k (k = 0: a
  // second order in the cohort month; m0_same_day_only: share whose extra M0 orders were all on the
  // first-order day). The "second order" behind the 90/180-day rates and days to 2nd order is the
  // first delivered order on a DIFFERENT purchase day (same-day ones are mostly split checkouts). Cells after the month of the last delivered purchase are
  // right-censored (null), as are 90/180-day rates whose window runs past that day.
  // Mirrors cohort_matrix() in src/analysis.py; src/validate.py checks both. `cfg` is cohort_config from
  // data/eda_summary.json (written by analysis.py, the only place the settings are defined).
  OL.cohorts = function (orders, items, state, cfg) {
    const c = OL.prep(orders, items), O = c.O, K = cfg.max_k, key = (state || '') + '|' + JSON.stringify(cfg);
    c.co = c.co || new Map();
    if (c.co.has(key)) return c.co.get(key);
    const mnum = (m) => +m.slice(0, 4) * 12 + +m.slice(5, 7) - 1, MN = c.months.map(mnum);
    const day0 = Date.UTC(+c.months[0].slice(0, 4), +c.months[0].slice(5, 7) - 1, 1);
    let maxCu = 0, endDy = -1, endMn = 0;
    for (let i = 0; i < c.n; i++) {
      if (O.cu[i] > maxCu) maxCu = O.cu[i];
      if (O.s[i] === 'delivered' && O.dy[i] >= endDy) { endDy = O.dy[i]; endMn = MN[O.mi[i]]; }
    }
    const first = new Int32Array(maxCu + 1).fill(-1), lastK = new Int16Array(maxCu + 1), nth = new Int8Array(maxCu + 1);
    const m0 = new Int8Array(maxCu + 1); // 0 no other M0 order, 1 same-day only, 2 one on another day
    const tab = new Map();
    for (let i = 0; i < c.n; i++) {
      if (O.s[i] !== 'delivered') continue;
      const cu = O.cu[i], f = first[cu];
      if (f < 0) {
        first[cu] = i; lastK[cu] = -1; nth[cu] = 1;
        if (state && O.st[i] !== state) continue;
        const m = O.m[i]; let r = tab.get(m);
        if (!r) tab.set(m, (r = { customers: 0, counts: new Array(K + 1).fill(0), gaps: [], cu: [] }));
        r.cu.push(cu);
        r.customers++; continue;
      }
      if (state && O.st[f] !== state) continue;
      const r = tab.get(O.m[f]), k = MN[O.mi[i]] - MN[O.mi[f]];
      const gap = O.dy[i] - O.dy[f];
      if (k === 0) m0[cu] = Math.max(m0[cu], gap > 0 ? 2 : 1);
      if (nth[cu] === 1 && gap > 0) { r.gaps.push(gap); nth[cu] = 2; }
      if (k <= K && k !== lastK[cu]) { r.counts[k]++; lastK[cu] = k; }
    }
    const endDay = new Date(day0 + endDy * 864e5).toISOString().slice(0, 10);
    const out = Array.from(tab.keys()).sort().map((cohort) => {
      const r = tab.get(cohort), cm = mnum(cohort), size = r.customers;
      const lastDy = (Date.UTC(+cohort.slice(0, 4), +cohort.slice(5, 7), 0) - day0) / 864e5; // last day of the cohort month
      const row = { cohort, customers: size };
      r.counts.forEach((n, k) => { row['m' + k] = cm + k <= endMn ? n / size : null; });
      row.m0_same_day_only = row.m0 == null ? null : r.cu.filter((u) => m0[u] === 1).length / size;
      for (const w of cfg.windows) row['repeat_' + w + 'd'] = lastDy + w <= endDy ? r.gaps.filter((g) => g <= w).length / size : null;
      row.second_orders = r.gaps.length;
      // too short a history only shows short gaps, so no median for it
      row.median_days_to_second = r.gaps.length && lastDy + cfg.median_min_observed_days <= endDy ? d3.median(r.gaps) : null;
      row.greyed = size < cfg.min_cohort || cohort < cfg.grey_before;
      row.observed_until = endDay;
      return row;
    });
    c.co.set(key, out);
    return out;
  };

  OL.dims = function (orders, items) {
    const c = OL.prep(orders, items);
    return [
      ...c.months.map((value) => ({ type: 'month', value })),
      ...Array.from(new Set(c.I.cat)).sort().map((value) => ({ type: 'category', value })),
      ...Array.from(new Set(c.O.st)).sort().map((value) => ({ type: 'state', value })),
    ];
  };

  // ---------- formatting ----------
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  OL.mlabel = (m) => MON[+m.slice(5) - 1] + ' ' + m.slice(2, 4);
  OL.mlong = (m) => MON[+m.slice(5) - 1] + ' ' + m.slice(0, 4);
  OL.cname = (s) => (s || '').replace(/_/g, ' ').replace(/^./, (x) => x.toUpperCase());
  const short = (v) => { const a = Math.abs(v); return a >= 1e6 ? (v / 1e6).toFixed(2) + 'M' : a >= 1e4 ? (v / 1e3).toFixed(1) + 'K' : d3.format(',.0f')(v); };
  OL.fmt = {
    brl: (v) => 'R$' + short(v), brl2: (v) => 'R$' + d3.format(',.2f')(v), int: d3.format(','), intS: short,
    pct: d3.format('.1%'), pct2: d3.format('.2%'), pct0: d3.format('.0%'), d1: d3.format('.1f'), d2: d3.format('.2f'),
    days: (v) => d3.format('.1f')(v) + ' days', sgn: (v) => (v > 0 ? '+' : '') + d3.format('.1%')(v), txt: (v) => String(v),
  };

  // ---------- drawing helpers ----------
  function note(t) { const p = document.createElement('p'); p.className = 'ol-empty'; p.textContent = t; return p; }
  OL.empty = (el, t) => el.replaceChildren(note(t || 'No orders match these filters.'));
  OL.get = function (el, id, text) {
    const d = dash.data(id);
    if (d.status === 'ok' && d.data != null) { el.classList.remove('dash-skeleton'); return d.data; }
    if (d.status === 'loading') { el.classList.add('dash-skeleton'); if (text) el.textContent = '—'; else el.replaceChildren(); return null; }
    el.classList.remove('dash-skeleton');
    if (text) el.textContent = '—'; else el.replaceChildren(note(d.status === 'error' ? 'This chart could not be loaded.' : '—'));
    return null;
  };

  function tip(el) {
    el.style.position = 'relative';
    const t = document.createElement('div'); t.className = 'ol-tip'; t.hidden = true; el.append(t);
    return {
      show(ev, title, lines) {
        t.replaceChildren();
        const h = document.createElement('div'); h.className = 'ol-tip-t'; h.textContent = title; t.append(h);
        for (const [k, v, col] of lines) {
          const r = document.createElement('div'); r.className = 'ol-tip-r';
          if (col) { const s = document.createElement('i'); s.style.background = col; r.append(s); }
          const a = document.createElement('span'); a.textContent = k;
          const b = document.createElement('b'); b.textContent = v; r.append(a, b); t.append(r);
        }
        t.hidden = false;
        // ev is a pointer event, or an element (keyboard focus): then the tip sits above that element
        const at = (n) => { const r = n.getBoundingClientRect(), e = el.getBoundingClientRect(); return [r.left - e.left + r.width / 2, r.top - e.top]; };
        const [x, y] = ev instanceof Element ? at(ev) : d3.pointer(ev, el), w = t.offsetWidth, W = el.clientWidth;
        let L = x + 14; if (L + w > W) L = Math.max(0, x - w - 14);
        t.style.left = L + 'px'; t.style.top = Math.max(0, y - t.offsetHeight - 10) + 'px';
      },
      hide() { t.hidden = true; },
    };
  }
  function textW(svg, strs) {
    const g = svg.append('g').attr('class', 'ol-ax'); let w = 0;
    for (const s of strs) w = Math.max(w, g.append('text').text(s).node().getComputedTextLength());
    g.remove(); return w;
  }
  function base(el, H, aria) {
    el.replaceChildren();
    const W = Math.max(260, el.clientWidth);
    const svg = d3.select(el).append('svg').attr('width', W).attr('height', H).attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', aria);
    OL.describe(el, svg);
    return { W, svg, t: tip(el) };
  }
  // Link a chart to its panel's caption (and note) as its text description.
  OL.describe = function (el, svg) {
    const p = el.closest('.ol-panel'); if (!p) return;
    const ids = Array.from(p.querySelectorAll('.ol-cap, .ol-note'), (c, i) => (c.id ||= `${p.id}-desc${i || ''}`));
    if (ids.length) svg.attr('aria-describedby', ids.join(' '));
  };

  // ---------- keyboard access ----------
  // Clickable marks (bars, tiles, map states): each is a tab stop; Enter or Space acts like a click and
  // focus returns to the same mark after the redraw. Focus shows the same tooltip as hover.
  const REFOCUS = new WeakMap();
  OL.kbd = function (sel, el, t, o) {
    const svg = sel.node() && sel.node().ownerSVGElement;
    if (svg) svg.setAttribute('role', 'group'); // an img role would hide the buttons inside from assistive tech
    sel.attr('tabindex', 0).attr('role', 'button').attr('aria-label', o.label)
      .attr('aria-pressed', o.pressed ? (d) => String(!!o.pressed(d)) : null)
      .on('focus', function (ev, d) { const [a, b] = o.tip(d); t.show(this, a, b); })
      .on('blur', () => t.hide())
      .on('keydown', (ev, d) => { if (ev.key !== 'Enter' && ev.key !== ' ') return; ev.preventDefault(); REFOCUS.set(el, o.key(d)); o.activate(d); });
    const k = REFOCUS.get(el);
    if (k != null) { REFOCUS.delete(el); const n = sel.filter((d) => o.key(d) === k).node(); if (n) n.focus({ preventScroll: true }); }
  };
  // Heatmaps: the whole grid is one tab stop; arrow keys move between cells, Home/End jump to the row
  // ends. The focused cell is outlined, shows its tooltip and is announced through a live region.
  OL.gridNav = function (el, svg, t, cells, label) {
    if (!cells.length) return;
    const live = document.createElement('p'); live.className = 'gz-sr'; live.setAttribute('aria-live', 'polite'); el.append(live);
    svg.attr('tabindex', 0).attr('role', 'group').attr('aria-roledescription', 'heatmap')
      .attr('aria-label', label + '. Use the arrow keys to move between cells.');
    let cur = null;
    const mark = (x) => {
      cells.forEach((y) => y.node.classList.toggle('is-kfocus', y === x)); cur = x;
      const [a, b] = x.tip(); t.show(x.node, a, b);
      live.textContent = a + ': ' + b.map(([k, v]) => k + ' ' + v).join(', ');
    };
    const move = (dr, dc) => {
      const c = cells.filter((x) => (dr ? Math.sign(x.r - cur.r) === dr : x.r === cur.r && Math.sign(x.c - cur.c) === dc));
      const dist = (x) => (dr ? Math.abs(x.r - cur.r) * 1e4 + Math.abs(x.c - cur.c) : Math.abs(x.c - cur.c));
      return c.sort((a, b) => dist(a) - dist(b))[0];
    };
    svg.on('focus', () => mark(cur || cells[0]))
      .on('blur', () => { t.hide(); cells.forEach((y) => y.node.classList.remove('is-kfocus')); })
      .on('keydown', (ev) => {
        const row = cells.filter((x) => x.r === cur.r);
        const n = { ArrowRight: () => move(0, 1), ArrowLeft: () => move(0, -1), ArrowDown: () => move(1, 0), ArrowUp: () => move(-1, 0),
          Home: () => row[0], End: () => row[row.length - 1] }[ev.key];
        if (!n || !cur) return;
        ev.preventDefault(); const x = n(); if (x) mark(x);
      });
  };
  const val = (v) => v != null && !isNaN(v);
  OL.tip = tip; OL.textW = textW;

  // Line chart over months. o: {series:[{key,label,fmt}], yfmt, h, aria, extra(r)}
  OL.line = function (el, rows, o) {
    if (!rows.length) return OL.empty(el);
    const H = o.h || 240, { W, svg, t } = base(el, H, o.aria);
    const vals = rows.flatMap((r) => o.series.map((s) => r[s.key])).filter(val);
    if (!vals.length) return OL.empty(el);
    const lo = o.zero === false ? d3.min(vals) : 0;
    const y = d3.scaleLinear().domain([lo, d3.max(vals) || 1]).nice();
    const yt = y.ticks(4), left = textW(svg, yt.map(o.yfmt)) + 12, right = 14, top = 10, bottom = 24;
    y.range([H - bottom, top]);
    const x = d3.scalePoint().domain(rows.map((r) => r.month)).range([left, W - right]).padding(0.3);
    svg.append('g').selectAll('line').data(yt).join('line').attr('class', 'ol-gl')
      .attr('x1', left).attr('x2', W - right).attr('y1', (d) => y(d)).attr('y2', (d) => y(d));
    svg.append('g').attr('class', 'ol-ax').selectAll('text').data(yt).join('text')
      .attr('x', left - 8).attr('y', (d) => y(d)).attr('dy', '0.32em').attr('text-anchor', 'end').text(o.yfmt);
    const step = Math.max(1, Math.ceil((rows.length * 46) / (W - left - right)));
    svg.append('g').attr('class', 'ol-ax').selectAll('text').data(rows.filter((r, i) => i % step === 0)).join('text')
      .attr('x', (r) => x(r.month)).attr('y', H - 6).attr('text-anchor', 'middle').text((r) => OL.mlabel(r.month));
    o.series.forEach((s, k) => {
      const col = dash.colors[k];
      svg.append('path').attr('class', 'ol-line').style('stroke', col)
        .attr('d', d3.line().defined((r) => val(r[s.key])).x((r) => x(r.month)).y((r) => y(r[s.key]))(rows));
      svg.append('g').selectAll('circle').data(rows.filter((r) => val(r[s.key]))).join('circle')
        .attr('cx', (r) => x(r.month)).attr('cy', (r) => y(r[s.key])).attr('r', 3)
        .style('stroke', col).style('fill', (r) => (r.partial ? 'var(--color-bg)' : col));
    });
    const rule = svg.append('line').attr('class', 'ol-rule').attr('y1', top).attr('y2', H - bottom).style('opacity', 0);
    svg.append('rect').attr('x', left).attr('y', 0).attr('width', W - left - right).attr('height', H).style('fill', 'transparent')
      .on('pointermove', (ev) => {
        const px = d3.pointer(ev)[0], i = d3.minIndex(rows, (r) => Math.abs(x(r.month) - px)), r = rows[i];
        rule.attr('x1', x(r.month)).attr('x2', x(r.month)).style('opacity', 1);
        const lines = o.series.map((s, k) => [s.label, val(r[s.key]) ? s.fmt(r[s.key]) : '—', dash.colors[k]]);
        if (o.extra) lines.push(...o.extra(r));
        if (r.partial) lines.push(['Note', 'few orders this month']);
        t.show(ev, OL.mlong(r.month), lines);
      })
      .on('pointerleave', () => { rule.style('opacity', 0); t.hide(); });
  };

  // Vertical bars. o: {x, y, xlab(r), yfmt, color(r), h, aria, extra(r), labels}
  OL.barV = function (el, rows, o) {
    if (!rows.length || !rows.some((r) => val(r[o.y]))) return OL.empty(el);
    const H = o.h || 220, { W, svg, t } = base(el, H, o.aria);
    const vs = rows.map((r) => r[o.y]).filter(val);
    const y = d3.scaleLinear().domain([Math.min(0, d3.min(vs)), Math.max(0, d3.max(vs))]).nice();
    const yt = y.ticks(4), left = textW(svg, yt.map(o.yfmt)) + 12, right = 8, top = 16, bottom = 24;
    y.range([H - bottom, top]);
    const xl = o.xlab || ((r) => r[o.x]);
    const x = d3.scaleBand().domain(rows.map((r) => r[o.x])).range([left, W - right]).padding(0.22);
    svg.append('g').selectAll('line').data(yt).join('line').attr('class', 'ol-gl')
      .attr('x1', left).attr('x2', W - right).attr('y1', (d) => y(d)).attr('y2', (d) => y(d));
    svg.append('g').attr('class', 'ol-ax').selectAll('text').data(yt).join('text')
      .attr('x', left - 8).attr('y', (d) => y(d)).attr('dy', '0.32em').attr('text-anchor', 'end').text(o.yfmt);
    const lw = textW(svg, rows.map(xl)) + 8, step = Math.max(1, Math.ceil(lw / x.step()));
    svg.append('g').attr('class', 'ol-ax').selectAll('text').data(rows.filter((r, i) => i % step === 0)).join('text')
      .attr('x', (r) => x(r[o.x]) + x.bandwidth() / 2).attr('y', H - 6).attr('text-anchor', 'middle').text(xl);
    svg.append('line').attr('class', 'ol-base').attr('x1', left).attr('x2', W - right).attr('y1', y(0)).attr('y2', y(0));
    svg.append('g').selectAll('rect').data(rows.filter((r) => val(r[o.y]))).join('rect')
      .attr('x', (r) => x(r[o.x])).attr('width', x.bandwidth())
      .attr('y', (r) => Math.min(y(0), y(r[o.y]))).attr('height', (r) => Math.abs(y(r[o.y]) - y(0)))
      .attr('rx', 2).style('fill', (r) => (o.color ? o.color(r) : dash.colors[0]))
      .on('pointermove', (ev, r) => t.show(ev, xl(r), [[o.ylab || 'Value', o.yfmt(r[o.y])], ...(o.extra ? o.extra(r) : [])]))
      .on('pointerleave', () => t.hide());
    if (o.labels !== false && x.bandwidth() > 30) {
      const vf = o.vfmt || o.yfmt;
      svg.append('g').attr('class', 'ol-val').selectAll('text').data(rows.filter((r) => val(r[o.y]))).join('text')
        .attr('x', (r) => x(r[o.x]) + x.bandwidth() / 2).attr('y', (r) => (r[o.y] >= 0 ? y(r[o.y]) - 4 : y(r[o.y]) + 12))
        .attr('text-anchor', 'middle').text((r) => vf(r[o.vkey || o.y]));
    }
  };

  // Horizontal bars. o: {label(r), y, fmt, max, sel(r), onClick(r), color(r), aria, extra(r)}
  OL.barH = function (el, rows, o) {
    rows = rows.filter((r) => val(r[o.y])).slice(0, o.max || 10);
    if (!rows.length) return OL.empty(el);
    const rh = 28, H = rows.length * rh + 6, { W, svg, t } = base(el, H, o.aria);
    const lab = o.label, maxL = Math.min(W * 0.42, 190);
    const labels = rows.map((r) => {
      let s = lab(r); if (textW(svg, [s]) <= maxL) return s;
      while (s.length > 3 && textW(svg, [s + '…']) > maxL) s = s.slice(0, -1);
      return s + '…';
    });
    const lw = textW(svg, labels) + 10, vw = textW(svg, rows.map((r) => o.fmt(r[o.y]))) + 10;
    const x = d3.scaleLinear().domain([0, d3.max(rows, (r) => r[o.y]) || 1]).range([lw, W - vw]);
    const g = svg.append('g').selectAll('g').data(rows).join('g').attr('transform', (r, i) => `translate(0,${i * rh + 3})`)
      .attr('class', (r) => 'ol-hrow' + (o.onClick ? ' is-click' : '') + (o.sel && o.sel() && !o.sel(r) ? ' is-dim' : ''));
    g.append('text').attr('class', 'ol-ax ol-lab').attr('x', lw - 8).attr('y', rh / 2 - 2).attr('dy', '0.32em').attr('text-anchor', 'end').text((r, i) => labels[i]);
    g.append('rect').attr('x', lw).attr('y', 4).attr('height', rh - 14).attr('rx', 2)
      .attr('width', (r) => Math.max(1, x(r[o.y]) - lw)).style('fill', (r) => (o.color ? o.color(r) : dash.colors[0]));
    g.append('text').attr('class', 'ol-val').attr('x', (r) => x(r[o.y]) + 6).attr('y', rh / 2 - 2).attr('dy', '0.32em').text((r) => o.fmt(r[o.y]));
    g.append('rect').attr('width', W).attr('height', rh).style('fill', 'transparent')
      .on('pointermove', (ev, r) => t.show(ev, lab(r), [[o.ylab || 'Value', o.fmt(r[o.y])], ...(o.extra ? o.extra(r) : [])]))
      .on('pointerleave', () => t.hide())
      .on('click', (ev, r) => o.onClick && o.onClick(r));
    if (o.onClick) OL.kbd(g, el, t, { key: lab, label: (r) => `${lab(r)}: ${o.fmt(r[o.y])}. Filter the dashboard by this item.`, activate: o.onClick,
      tip: (r) => [lab(r), [[o.ylab || 'Value', o.fmt(r[o.y])], ...(o.extra ? o.extra(r) : [])]] });
  };

  // Tile grid map of Brazilian states. o: {y, fmt, sel, onClick, color, aria, extra(r)}
  const TILES = { RR: [2, 0], AP: [4, 0], AM: [1, 1], PA: [3, 1], MA: [4, 1], CE: [5, 1], RN: [6, 1], AC: [0, 2], RO: [1, 2],
    MT: [2, 2], TO: [3, 2], PI: [4, 2], PE: [5, 2], PB: [6, 2], MS: [2, 3], GO: [3, 3], DF: [4, 3], BA: [5, 3], AL: [6, 3],
    PR: [2, 4], SP: [3, 4], MG: [4, 4], ES: [5, 4], SE: [6, 4], SC: [2, 5], RJ: [4, 5], RS: [2, 6] };
  OL.tiles = function (el, rows, o) {
    if (!rows.length) return OL.empty(el);
    const by = new Map(rows.map((r) => [r.state, r]));
    const s = Math.min(64, Math.floor((Math.max(260, el.clientWidth) - 4) / 7)), H = s * 7 + 4;
    const { svg, t } = base(el, H, o.aria);
    const vs = rows.map((r) => r[o.y]).filter(val), op = d3.scaleLinear().domain(d3.extent(vs)).range([0.12, 0.95]);
    const col = o.color || dash.colors[0];
    const g = svg.append('g').selectAll('g').data(Object.entries(TILES)).join('g')
      .attr('transform', ([, [cx, cy]]) => `translate(${cx * s + 2},${cy * s + 2})`)
      .attr('class', ([k]) => 'ol-tile' + (o.onClick ? ' is-click' : '') + (o.sel && o.sel() && o.sel() !== k ? ' is-dim' : ''));
    g.append('rect').attr('width', s - 4).attr('height', s - 4).attr('rx', 5).style('fill', col)
      .style('fill-opacity', ([k]) => (by.has(k) && val(by.get(k)[o.y]) ? op(by.get(k)[o.y]) : 0.04));
    const dark = ([k]) => by.has(k) && val(by.get(k)[o.y]) && op(by.get(k)[o.y]) > 0.55;
    g.append('text').attr('class', 'ol-tile-k').attr('x', (s - 4) / 2).attr('y', (s - 4) / 2 - 4).attr('text-anchor', 'middle')
      .classed('on-dark', dark).text(([k]) => k);
    if (s >= 44) g.append('text').attr('class', 'ol-tile-v').attr('x', (s - 4) / 2).attr('y', (s - 4) / 2 + 11).attr('text-anchor', 'middle')
      .classed('on-dark', dark).text(([k]) => (by.has(k) && val(by.get(k)[o.y]) ? o.short(by.get(k)[o.y]) : ''));
    g.on('pointermove', (ev, [k]) => { const r = by.get(k); t.show(ev, k, r ? [[o.ylab, o.fmt(r[o.y])], ...(o.extra ? o.extra(r) : [])] : [['No orders', '']]); })
      .on('pointerleave', () => t.hide())
      .on('click', (ev, [k]) => o.onClick && by.has(k) && o.onClick(by.get(k)));
    if (o.onClick) OL.kbd(g.filter(([k]) => by.has(k)), el, t, { key: ([k]) => k, activate: ([k]) => o.onClick(by.get(k)),
      pressed: o.sel ? ([k]) => o.sel() === k : null,
      label: ([k]) => `${k}: ${o.ylab} ${o.fmt(by.get(k)[o.y])}. Filter the dashboard by this state.`,
      tip: ([k]) => { const r = by.get(k); return [k, [[o.ylab, o.fmt(r[o.y])], ...(o.extra ? o.extra(r) : [])]]; } });
  };
})();
