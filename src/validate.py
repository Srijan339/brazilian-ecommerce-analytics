"""
Independent re-check of the reference numbers in reports/validation.json.

Recomputes, with separate pandas code that starts from the raw Kaggle CSVs:
  * the §5.1 headline KPIs (docs/05_qa_report.md),
  * the filtered slice bed_bath_table x SP x 2017 (delivered),
  * the customer-cohort matrix (all states and SP),
then recomputes the same figures from the shipped dashboard data (docs/data/*.json), and,
with --engine FILE, compares numbers dumped from the dashboard in a browser.
Exits 1 on any mismatch.  Usage: python src/validate.py [--raw DIR] [--engine FILE]
"""
import argparse
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
REF = json.loads((ROOT / "reports" / "validation.json").read_text())
# cohort settings: the one definition, written by analysis.py and shipped to the dashboard
EDA = json.loads((ROOT / "reports" / "eda_summary.json").read_text())
CFG, FCFG = EDA["cohort_config"], EDA["findings_config"]
EXTRA_TRANSLATION = {"pc_gamer": "pc_gamer",
                     "portateis_cozinha_e_preparadores_de_alimentos": "portable_kitchen_food_preparers"}
SLICE = REF["reference_slice_bed_bath_table_SP_2017"]["filters"]
results = []


def check(name, got, want, dp=None):
    if isinstance(want, dict):
        for k in sorted(set(want) | set(got)):
            check(f"{name}.{k}", got.get(k), want.get(k), dp)
        return
    if want is None or got is None:
        ok = want is None and got is None
    elif dp is None or isinstance(want, (bool, str)):
        ok = got == want
    else:
        ok = abs(float(got) - float(want)) <= 0.5 * 10 ** -dp + 1e-9
    results.append((ok, name, got, want))


# ---------------------------------------------------------------- raw CSVs
def from_raw(raw):
    rd = lambda f, **k: pd.read_csv(raw / f, encoding="utf-8-sig", **k)
    o = rd("olist_orders_dataset.csv", parse_dates=["order_purchase_timestamp", "order_delivered_customer_date",
                                                     "order_estimated_delivery_date"])
    cu = rd("olist_customers_dataset.csv")
    it = rd("olist_order_items_dataset.csv")
    pay = rd("olist_order_payments_dataset.csv")
    rv = rd("olist_order_reviews_dataset.csv", parse_dates=["review_answer_timestamp"])
    pr = rd("olist_products_dataset.csv")
    tr = rd("product_category_name_translation.csv")
    tmap = {**dict(zip(tr.product_category_name, tr.product_category_name_english)), **EXTRA_TRANSLATION}
    pr["cat"] = pr.product_category_name.map(tmap).fillna("unknown")
    it = it.merge(pr[["product_id", "cat"]], on="product_id", how="left")
    o = o.merge(cu[["customer_id", "customer_unique_id", "customer_state"]], on="customer_id", how="left")
    score = rv.sort_values("review_answer_timestamp").groupby("order_id").review_score.last()
    o["score"] = o.order_id.map(score)
    o["month"] = o.order_purchase_timestamp.dt.strftime("%Y-%m")
    has_date = o.order_delivered_customer_date.notna()
    o["days"] = (o.order_delivered_customer_date - o.order_purchase_timestamp).dt.total_seconds() / 86400
    o["delay"] = (o.order_delivered_customer_date - o.order_estimated_delivery_date).dt.total_seconds() / 86400
    o["late"] = np.where(has_date, (o.order_delivered_customer_date.dt.floor("D") > o.order_estimated_delivery_date.dt.floor("D")), np.nan)
    d = o[o.order_status == "delivered"].copy()
    di = it[it.order_id.isin(d.order_id)]
    dd = d[d.order_delivered_customer_date.notna()]
    late = dd[dd.late == 1]
    rev = di.price.sum() + di.freight_value.sum()
    k = {
        "revenue_price_plus_freight": rev, "product_value": di.price.sum(), "freight_value": di.freight_value.sum(),
        "orders": len(d), "customers_unique": d.customer_unique_id.nunique(), "aov": rev / len(d),
        "payment_value": pay[pay.order_id.isin(d.order_id)].payment_value.sum(),
        "avg_delivery_days": dd.days.mean(), "late_rate": dd.late.mean(), "avg_review": d.score.mean(),
        **repeat_measures(d.customer_unique_id, d.order_purchase_timestamp.dt.floor("D")),
        "avg_estimated_days": (dd.days - dd.delay).mean(), "avg_delay_when_late": late.delay.mean(),
        "review_late": late.score.mean(), "review_ontime": dd[dd.late == 0].score.mean(),
        "payment_value_by_method": pay[pay.order_id.isin(d.order_id)].groupby("payment_type").payment_value.sum().to_dict(),
        "top8_category_revenue": (di.price + di.freight_value).groupby(di.cat).sum().nlargest(8).to_dict(),
    }
    s = d[(d.customer_state == SLICE["state"]) & (d.month >= SLICE["from"]) & (d.month <= SLICE["to"])]
    si = it[it.order_id.isin(s.order_id) & (it.cat == SLICE["category"])]
    s = s[s.order_id.isin(si.order_id)]
    sl = {"revenue": si.price.sum() + si.freight_value.sum(), "orders": len(s), "customers_unique": s.customer_unique_id.nunique(),
          "avg_review": s.score.mean(), "late_rate": s.late.mean()}
    # overview findings
    rated = d[d.score.notna()]
    neg = rated[rated.score <= 2]
    st = dd.groupby("customer_state").late.agg(["mean", "size"])
    st = st[st["size"] >= FCFG["min_state_orders"]]
    sv = (di.price + di.freight_value).groupby(di.seller_id).sum().sort_values(ascending=False)
    f = {"review_late": late.score.mean(), "review_ontime": dd[dd.late == 0].score.mean(),
         "late_share_of_negative": (neg.late == 1).sum() / len(neg), "worst_late_state": st["mean"].idxmax(),
         "worst_late_state_rate": st["mean"].max(), "worst_late_state_orders": int(st.loc[st["mean"].idxmax(), "size"]),
         "top10pct_seller_share": sv.head(int(np.ceil(len(sv) * 0.1))).sum() / sv.sum()}
    n, nd = d.customer_unique_id.value_counts(), d.groupby("customer_unique_id").order_purchase_timestamp.apply(lambda x: x.dt.floor("D").nunique())
    f["same_day_only_share"] = ((n > 1) & (nd.reindex(n.index) == 1)).sum() / (n > 1).sum()
    # where the late orders are (all states, delivered orders with a delivery date)
    lc = dd.groupby("customer_state").late.sum().sort_values(ascending=False)
    f.update({"late_orders_total": int(lc.sum()), "top_late_state": lc.index[0], "top_late_state_share": lc.iloc[0] / lc.sum(),
              "second_late_state": lc.index[1], "second_late_state_share": lc.iloc[1] / lc.sum(),
              "top2_late_states_share": lc.iloc[:2].sum() / lc.sum(), "worst_late_state_share": lc[f["worst_late_state"]] / lc.sum(),
              "top_late_state_rate": dd[dd.customer_state == lc.index[0]].late.mean()})
    # sellers late >= 2x the overall rate: plain loop over (order, seller) pairs
    f.update(seller_late_loop(dd, di))
    ds = d.sort_values("order_purchase_timestamp")
    rows = zip(ds.customer_unique_id, ds.customer_state, ds.month, ds.order_purchase_timestamp.dt.floor("D"))
    return k, sl, o.order_status.value_counts().to_dict(), cohorts_loop(rows), f


def repeat_measures(cust, day):
    """Both repeat definitions: primary = delivered orders on 2+ different days; secondary = any 2+ orders."""
    n, nd = cust.value_counts(), pd.Series(day.values, index=cust.values).groupby(level=0).nunique()
    return {"repeat_customer_rate_distinct_days": (nd > 1).mean(), "repeat_customer_rate_any_order": (n > 1).mean(),
            "repeat_order_share_distinct_days": cust.map(nd > 1).mean(), "repeat_order_share_any_order": cust.map(n > 1).mean()}


# ------------------------------------------- cohorts: plain loop, unlike analysis.py's groupby
def cohorts_loop(rows):
    """rows: delivered orders in purchase order, (customer, state, 'YYYY-MM', day). Returns {state|'': {cohort: row}}."""
    max_k = CFG["max_k"]
    mnum = lambda m: int(m[:4]) * 12 + int(m[5:7]) - 1
    first, seen, gaps, m0 = {}, {}, {}, {}
    end_day = None
    for cust, state, month, day in rows:
        end_day = day if end_day is None or day > end_day else end_day
        if cust not in first:
            first[cust] = (state, month, day); seen[cust] = set(); continue
        k = mnum(month) - mnum(first[cust][1])
        gap = (day - first[cust][2]).days
        if k <= max_k: seen[cust].add(k)
        if k == 0: m0[cust] = m0.get(cust, False) or gap > 0       # True once an M0 order is on another day
        if cust not in gaps and gap > 0: gaps[cust] = gap           # second order = first one on a different day
    end_mn = mnum(pd.Timestamp(end_day).strftime("%Y-%m"))
    out = {}
    for key in ("", "SP"):
        tab = {}
        for cust, (state, month, day) in first.items():
            if key and state != key: continue
            r = tab.setdefault(month, {"customers": 0, "counts": [0] * (max_k + 1), "gaps": [], "m0_same_day_only": 0})
            r["customers"] += 1
            if cust in m0 and not m0[cust]: r["m0_same_day_only"] += 1
            for k in seen[cust]: r["counts"][k] += 1
            if cust in gaps: r["gaps"].append(gaps[cust])
        for month, r in tab.items():
            last = pd.Period(month, "M").end_time.normalize()
            r["counts"] = [c if mnum(month) + k <= end_mn else None for k, c in enumerate(r["counts"])]
            if r["counts"][0] is None: r["m0_same_day_only"] = None
            for w in CFG["windows"]:
                r[f"repeat_{w}d"] = sum(g <= w for g in r["gaps"]) if last + pd.Timedelta(days=w) <= end_day else None
            r["second_orders"] = len(r["gaps"])
            long_enough = last + pd.Timedelta(days=CFG["median_min_observed_days"]) <= end_day
            r["median_days_to_second"] = float(np.median(r["gaps"])) if r["gaps"] and long_enough else None
            r["greyed"] = r["customers"] < CFG["min_cohort"] or month < CFG["grey_before"]
            del r["gaps"]
        out[key] = tab
    return out


def check_cohorts(prefix, got):
    for key, ref_key in (("", "all_states"), ("SP", "state_SP")):
        ref = {r["cohort"]: r for r in REF["cohorts"][ref_key]["rows"]}
        check(f"{prefix}.cohorts.{ref_key}.cohort_list", sorted(got[key]), sorted(ref))
        for c, r in ref.items():
            g = got[key].get(c, {})
            for f in ("customers", "counts", *[f"repeat_{w}d" for w in CFG["windows"]], "second_orders", "median_days_to_second", "greyed", "m0_same_day_only"):
                check(f"{prefix}.cohorts.{ref_key}.{c}.{f}", g.get(f), r[f], 1 if f == "median_days_to_second" else None)


# ------------------------------------------- the shipped dashboard data (docs/data/*.json)
def decode(path):
    j = json.loads(path.read_text())
    return pd.DataFrame({k: ([c["dict"][i] if i is not None else None for i in c["v"]] if "dict" in c else c["v"])
                         for k, c in j["cols"].items()})


def from_extract():
    o = decode(ROOT / "docs" / "data" / "orders.json")
    it = decode(ROOT / "docs" / "data" / "items.json")
    o["i"] = np.arange(len(o))
    d = o[o.s == "delivered"]
    di = it[it.o.isin(d.i)]
    rev = di.p.sum() + di.f.sum()
    k = {"revenue_price_plus_freight": rev, "orders": len(d), "customers_unique": d.cu.nunique(), "aov": rev / len(d),
         "late_rate": d["lt"].mean(), "avg_review": d.rv.mean()}
    s = d[(d.st == SLICE["state"]) & (d.m >= SLICE["from"]) & (d.m <= SLICE["to"])]
    si = it[it.o.isin(s.i) & (it.cat == SLICE["category"])]
    s = s[s.i.isin(si.o)]
    sl = {"revenue": si.p.sum() + si.f.sum(), "orders": len(s), "customers_unique": s.cu.nunique(),
          "avg_review": s.rv.mean(), "late_rate": s["lt"].mean()}
    day0 = pd.Timestamp(o.m.min() + "-01")
    k.update(repeat_measures(d.cu, d.dy))
    rows = zip(d.cu, d.st, d.m, day0 + pd.to_timedelta(d.dy, unit="D"))
    return k, sl, cohorts_loop(rows)


def seller_late_loop(dd, di, single_only=False):
    """Each (order, seller) pair counts the order's late flag and review once for that seller."""
    sellers = {}
    for oid, sid in zip(di.order_id, di.seller_id):
        sellers.setdefault(oid, set()).add(sid)
    stats = {}   # seller -> [orders, late, review_sum, review_n]
    for oid, late, score in zip(dd.order_id, dd.late, dd.score):
        ss = sellers.get(oid, ())
        if single_only and len(ss) != 1: continue
        for sid in ss:
            r = stats.setdefault(sid, [0, 0, 0.0, 0])
            r[0] += 1; r[1] += late
            if score == score: r[2] += score; r[3] += 1
    overall = dd.late.mean()
    ranked = {sid: r for sid, r in stats.items() if r[0] >= FCFG["min_seller_orders"]}
    hot = {sid for sid, r in ranked.items() if r[1] / r[0] >= 2 * overall}
    if single_only:
        return hot
    pool = lambda ids: sum(ranked[i][2] for i in ids) / sum(ranked[i][3] for i in ids)
    return {"sellers_late_2x": len(hot), "sellers_late_2x_share_of_late": sum(ranked[i][1] for i in hot) / sum(r[1] for r in stats.values()),
            "sellers_late_2x_review": pool(hot), "ranked_other_review": pool(set(ranked) - hot),
            "sens_single_seller_late_2x": len(h1 := seller_late_loop(dd, di, True)), "sens_single_seller_late_2x_kept": len(h1 & hot)}


DP = {"repeat_customer_rate_distinct_days": 4, "repeat_customer_rate_any_order": 4, "repeat_order_share_distinct_days": 4,
      "repeat_order_share_any_order": 4, "late_share_of_negative": 4, "worst_late_state_rate": 4, "top10pct_seller_share": 4, "same_day_only_share": 4, "top_late_state_share": 4, "second_late_state_share": 4, "top2_late_states_share": 4,
      "worst_late_state_share": 4, "top_late_state_rate": 4, "sellers_late_2x_share_of_late": 4, "sellers_late_2x_review": 3, "ranked_other_review": 3, "aov": 2, "avg_delivery_days": 2, "avg_estimated_days": 2, "avg_delay_when_late": 2, "late_rate": 4,
      "repeat_customer_rate": 4, "avg_review": 3, "review_late": 3, "review_ontime": 3}


def compare_kpis(prefix, got, ref_section, slice_got):
    ref = REF[ref_section]
    for key, v in got.items():
        if key not in ref: continue
        if isinstance(v, dict):
            check(f"{prefix}.{key}", {a: round(float(b), 2) for a, b in v.items()}, ref[key], 2)
        else:
            check(f"{prefix}.{key}", v, ref[key], DP.get(key, 2 if isinstance(ref[key], float) else None))
    sref = REF["reference_slice_bed_bath_table_SP_2017"]
    for key, v in slice_got.items():
        check(f"{prefix}.slice.{key}", v, sref[key], {"avg_review": 3, "late_rate": 4, "revenue": 2}.get(key))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw")
    ap.add_argument("--engine", help="JSON dumped from the dashboard in a browser (see docs/05_qa_report.md)")
    a = ap.parse_args()
    raw = next((p for p in ([Path(a.raw)] if a.raw else [ROOT / "data" / "raw", ROOT]) if (p / "olist_orders_dataset.csv").exists()), None)
    if raw is None:
        sys.exit("Raw Olist CSVs not found: pass --raw or put them in data/raw/")

    check("config.validation_json_matches_eda_summary", REF["cohorts"]["config"], CFG)
    k, sl, status, co, f = from_raw(raw)
    compare_kpis("raw", k, "reference_delivered_all_months", sl)
    for key, val in f.items():
        check(f"raw.findings.{key}", val, REF["overview_findings"][key], DP.get(key, 3 if isinstance(val, float) else None))
    check("raw.status_counts", status, REF["reference_status_counts_all_months"])
    check_cohorts("raw", co)

    k, sl, co = from_extract()
    compare_kpis("extract", k, "reference_delivered_all_months", sl)
    check_cohorts("extract", co)

    if a.engine:
        e = json.loads(Path(a.engine).read_text())
        compare_kpis("engine", e["kpis"], "reference_delivered_all_months", e["slice"])
        for key, val in e["findings"].items():
            check(f"engine.findings.{key}", val, REF["overview_findings"][key], DP.get(key, 3 if isinstance(val, float) else None))
        check_cohorts("engine", {key: {r["cohort"]: r for r in rows} for key, rows in e["cohorts"].items()})

    bad = [r for r in results if not r[0]]
    groups = {}
    for ok, name, *_ in results:
        g = name.split(".")[0] + "." + (name.split(".")[1] if name.split(".")[1] != "cohorts" else "cohorts")
        groups.setdefault(g, [0, 0])[0 if ok else 1] += 1
    for g, (p, f) in groups.items():
        print(f"{'PASS' if not f else 'FAIL'}  {g:<40} {p} passed, {f} failed")
    for ok, name, got, want in bad[:40]:
        print(f"  MISMATCH {name}: got {got!r}, expected {want!r}")
    print(f"\n{len(results) - len(bad)}/{len(results)} checks passed" + ("" if a.engine else " (no --engine file: browser numbers not compared)"))
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
