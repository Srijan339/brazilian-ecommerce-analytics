"""
EDA + KPI reference numbers from the cleaned model (data/processed). Writes reports/eda_summary.json
and adds the customer-cohort reference matrix to reports/validation.json (run after pipeline.py).
Every figure quoted in README.md and docs/04_insights.md comes from eda_summary.json or validation.json.
Usage: python src/analysis.py
"""
import json
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
P = ROOT / "data" / "processed"
# Cohort settings: the single source of truth. Written to reports/eda_summary.json ("cohort_config"),
# which build_docs.py ships as docs/data/eda_summary.json; the dashboard reads it from there.
COHORT_CONFIG = {
    "max_k": 12,                       # matrix: months 0..12 after the first delivered order
    "min_cohort": 300,                 # smaller cohorts are greyed out
    "grey_before": "2017-01",          # cohorts before this month (2016 launch period) are greyed out
    "windows": [90, 180],              # cumulative repeat-rate windows, in days
    "median_min_observed_days": 180,   # median days to 2nd order only for cohorts observed this long
    "color_cap": 0.02,                 # heatmap colour scale is fitted to 0..2%
}
MAX_K, MIN_COHORT, WINDOWS = COHORT_CONFIG["max_k"], COHORT_CONFIG["min_cohort"], COHORT_CONFIG["windows"]
# Overview findings and seller view: minimum volumes before a state or seller is ranked.
FINDINGS_CONFIG = {"min_state_orders": 100, "min_seller_orders": 30}


def month_num(m):
    y, mo = str(m).split("-")
    return int(y) * 12 + int(mo) - 1


def cohort_matrix(d, state=None):
    """Customer cohorts by month of first DELIVERED order (customer_unique_id).

    d: delivered orders with customer_unique_id, customer_state, purchase_month, order_purchase_timestamp.
    Cell k: customers of the cohort with another delivered order in calendar month cohort+k
    (k = 0 means a second delivered order in the cohort month itself; m0_same_day_only counts the M0
    customers whose extra orders that month were all on the first-order day). A cell is right-censored
    (None) when cohort+k is after the month of the last delivered purchase. 90/180-day repeat
    counts are None when the cohort's last day + window is after that date. "Second order" (90/180-day
    rates, days to second order) is the first delivered order on a DIFFERENT purchase day from the
    first order: same-day second orders are mostly split checkouts. The median days to the
    second order is None unless the cohort's last day + median_min_observed_days is on or before that date.
    state: keep customers whose FIRST delivered order went to this customer state.
    """
    d = d.sort_values(["order_purchase_timestamp", "order_id"])
    d = d.assign(day=d.order_purchase_timestamp.dt.normalize(), mn=d.purchase_month.map(month_num))
    end_day = d.day.max()
    end_mn = month_num(end_day.strftime("%Y-%m"))
    d = d.assign(seq=d.groupby("customer_unique_id").cumcount())
    first = d[d.seq == 0].set_index("customer_unique_id")
    if state:
        first = first[first.customer_state == state]
    rest = d[(d.seq > 0) & d.customer_unique_id.isin(first.index)]
    rest = rest.assign(cohort=rest.customer_unique_id.map(first.purchase_month),
                       k=rest.mn - rest.customer_unique_id.map(first.mn))
    cells = rest[rest.k <= MAX_K].drop_duplicates(["customer_unique_id", "k"]).groupby(["cohort", "k"]).size()
    rest = rest.assign(gap=(rest.day - rest.customer_unique_id.map(first.day)).dt.days)
    m0 = rest[rest.k == 0].groupby("customer_unique_id").agg(cohort=("cohort", "first"), other_day=("gap", lambda g: (g > 0).any()))
    m0_same = m0[~m0.other_day].groupby("cohort").size()
    second = rest[rest.gap > 0].drop_duplicates("customer_unique_id")  # first order on a different day
    rows = []
    for cohort, g in first.groupby("purchase_month"):
        c_mn = month_num(cohort)
        size = int(len(g))
        counts = [int(cells.get((cohort, k), 0)) if c_mn + k <= end_mn else None for k in range(MAX_K + 1)]
        s2 = second[second.cohort == cohort]
        last_day = (pd.Period(cohort, "M").end_time).normalize()
        win = {f"repeat_{w}d": (int((s2.gap <= w).sum()) if last_day + pd.Timedelta(days=w) <= end_day else None) for w in WINDOWS}
        observed = last_day + pd.Timedelta(days=COHORT_CONFIG["median_min_observed_days"]) <= end_day
        rows.append({"cohort": cohort, "customers": size, "counts": counts,
                     "rates": [None if c is None else round(c / size, 6) for c in counts],
                     **win, **{f"rate_{w}d": (None if win[f"repeat_{w}d"] is None else round(win[f"repeat_{w}d"] / size, 6)) for w in WINDOWS},
                     "m0_same_day_only": int(m0_same.get(cohort, 0)) if counts[0] is not None else None,
                     "second_orders": int(len(s2)),
                     "median_days_to_second": None if s2.empty or not observed else float(s2.gap.median()),
                     "greyed": size < MIN_COHORT or cohort < COHORT_CONFIG["grey_before"]})
    return {"end_date": end_day.strftime("%Y-%m-%d"), "end_month": end_day.strftime("%Y-%m"), "rows": rows,
            "second_orders": int(len(second)),
            # pooled over cohorts observed for median_min_observed_days (shorter histories bias it low)
            "median_days_to_second": float(second[second.cohort.isin([r["cohort"] for r in rows if r["median_days_to_second"] is not None])].gap.median()),
            "second_same_month_share": round(float((second.k == 0).mean()), 4) if len(second) else None,
            "m0_repeaters": int(len(m0)), "m0_same_day_only": int((~m0.other_day).sum())}


def main():
    fo = pd.read_csv(P / "fact_orders.csv", parse_dates=["order_purchase_timestamp"])
    it = pd.read_csv(P / "fact_order_items.csv")
    pay = pd.read_csv(P / "fact_payments.csv")
    se = pd.read_csv(P / "dim_sellers.csv")
    d = fo[fo.order_status == "delivered"].copy()
    di = it[it.order_id.isin(d.order_id)].assign(rev=lambda x: x.price + x.freight_value)
    out = {}

    # A. Sales
    m = d.groupby("purchase_month").agg(revenue=("order_revenue", "sum"), orders=("order_id", "size"))
    full = m[m.orders >= 0.1 * m.orders.median()]
    out["sales"] = {
        "revenue": round(d.order_revenue.sum(), 2), "orders": len(d), "aov": round(d.order_revenue.mean(), 2),
        "aov_median": round(d.order_revenue.median(), 2),
        "revenue_2017_jan_aug": round(m.loc["2017-01":"2017-08", "revenue"].sum(), 2),
        "revenue_2018_jan_aug": round(m.loc["2018-01":"2018-08", "revenue"].sum(), 2),
        "peak_month": m.revenue.idxmax(), "peak_month_revenue": round(m.revenue.max(), 2),
        "nov2017_vs_oct2017": round(m.loc["2017-11", "revenue"] / m.loc["2017-10", "revenue"] - 1, 4),
        "partial_months": sorted(set(m.index) - set(full.index)),
        "freight_share_of_revenue": round(d.freight_value.sum() / d.order_revenue.sum(), 4),
        "weekday_orders": d.order_purchase_timestamp.dt.day_name().value_counts().to_dict(),
    }
    out["sales"]["yoy_jan_aug"] = round(out["sales"]["revenue_2018_jan_aug"] / out["sales"]["revenue_2017_jan_aug"] - 1, 4)
    out["sales"]["last_full_month"] = full.index[-1]
    out["sales"]["last_full_month_growth"] = round(full.revenue.iloc[-1] / full.revenue.iloc[-2] - 1, 4)

    # B. Products
    c = di.groupby("category").agg(revenue=("rev", "sum"), items=("order_item_id", "size")).sort_values("revenue", ascending=False)
    c["share"] = c.revenue / c.revenue.sum()
    out["products"] = {
        "categories": len(c), "top5": c.head(5).round(4).reset_index().to_dict("records"),
        "bottom5": c.tail(5).round(4).reset_index().to_dict("records"),
        "top10_share": round(c.share.head(10).sum(), 4),
        "categories_for_80pct": int((c.share.cumsum() < 0.8).sum() + 1), "pareto_share": 0.8,
        "items_sold": int(c["items"].sum()),
        "items_per_order_mean": round(it.groupby("order_id").size().mean(), 3),
        "single_item_order_share": round((it.groupby("order_id").size() == 1).mean(), 4),
    }

    # C. Customers
    cu = d.assign(day=d.order_purchase_timestamp.dt.normalize()).groupby("customer_unique_id").agg(
        n=("order_id", "size"), spend=("order_revenue", "sum"), days=("day", "nunique"))
    st = d.groupby("customer_state").agg(orders=("order_id", "size"), revenue=("order_revenue", "sum"), aov=("order_revenue", "mean"))
    out["customers"] = {
        "customers": len(cu),
        # primary rule: 2+ delivered orders on different purchase days; secondary: any 2+ orders
        "repeat_rate_distinct_days": round((cu.days > 1).mean(), 4), "repeat_rate_any_order": round((cu.n > 1).mean(), 4),
        "orders_from_repeat_distinct_days": round(cu.n[cu.days > 1].sum() / cu.n.sum(), 4),
        "orders_from_repeat_any_order": round(cu.n[cu.n > 1].sum() / cu.n.sum(), 4),
        "top3_states_order_share": round(st.orders.nlargest(3).sum() / st.orders.sum(), 4),
        "sp_order_share": round(st.loc["SP", "orders"] / st.orders.sum(), 4),
        "sp_aov": round(st.loc["SP", "aov"], 2),
        "highest_aov_states": st[st.orders >= 100].aov.nlargest(3).round(2).to_dict(),
        "spend_p50": round(cu.spend.median(), 2), "spend_p90": round(cu.spend.quantile(0.9), 2),
        "gmv_per_customer": round(cu.spend.sum() / len(cu), 2),
        "one_extra_point_customers": round(0.01 * len(cu)),  # what +1 percentage point of repeat rate means
    }

    # D. Sellers
    sr = di.groupby("seller_id").rev.sum().sort_values(ascending=False)
    k = max(1, int(np.ceil(len(sr) * 0.1)))
    ss = di.merge(se[["seller_id", "seller_state"]], on="seller_id").groupby("seller_state").rev.sum()
    out["sellers"] = {"active": len(sr), "top10pct_share": round(sr.head(k).sum() / sr.sum(), 4),
                      "sp_seller_revenue_share": round(ss["SP"] / ss.sum(), 4),
                      "median_seller_revenue": round(sr.median(), 2)}

    # D2. Seller delivery view. Attribution rule: an order's lateness counts once for EVERY seller with
    # items in it (orders with 2+ sellers are rare, see multi_seller_order_share). Sellers need
    # min_seller_orders delivered orders with a delivery date to be ranked.
    so = di[["order_id", "seller_id"]].drop_duplicates().merge(d[["order_id", "is_late", "review_score"]], on="order_id")
    so = so.dropna(subset=["is_late"])
    nsel = di.groupby("order_id").seller_id.nunique()
    sl = so.groupby("seller_id").agg(orders=("order_id", "size"), late=("is_late", "sum"), review=("review_score", "mean"))
    sl["late_rate"] = sl.late / sl.orders
    ranked = sl[sl.orders >= FINDINGS_CONFIG["min_seller_orders"]]
    overall_late = float(d.is_late.mean())
    hot = ranked[ranked.late_rate >= 2 * overall_late]
    out["sellers"].update({
        "multi_seller_order_share": round(float((nsel > 1).mean()), 4), "multi_seller_orders": int((nsel > 1).sum()),
        "ranked_sellers": int(len(ranked)), "ranked_share_of_sellers": round(len(ranked) / len(sl), 4),
        "ranked_share_of_seller_orders": round(float(ranked.orders.sum() / sl.orders.sum()), 4),
        "ranked_late_rate_median": round(float(ranked.late_rate.median()), 4),
        "ranked_late_rate_p90": round(float(ranked.late_rate.quantile(0.9)), 4),
        "sellers_late_2x_overall": int(len(hot)),
        "sellers_late_2x_share_of_late_orders": round(float(hot.late.sum() / sl.late.sum()), 4),
        # pooled over (order, seller) pairs with a review, so the dashboard can recompute it under filters
        "sellers_late_2x_review": round(float(so[so.seller_id.isin(hot.index)].review_score.mean()), 4),
        "ranked_other_review": round(float(so[so.seller_id.isin(ranked.index.difference(hot.index))].review_score.mean()), 4),
        "sellers_late_2x_late_orders": int(hot.late.sum()), "seller_late_orders": int(sl.late.sum()),
    })
    # Sensitivity: the same ranking with orders that have 2+ sellers left out (same 2x threshold),
    # so no seller is charged for another seller's lateness.
    so1 = so[so.order_id.map(nsel) == 1]
    s1 = so1.groupby("seller_id").agg(orders=("order_id", "size"), late=("is_late", "sum"))
    s1 = s1[s1.orders >= FINDINGS_CONFIG["min_seller_orders"]]
    hot1 = s1[s1.late / s1.orders >= 2 * overall_late]
    out["sellers"].update({
        "sens_single_seller_late_2x": int(len(hot1)),
        "sens_single_seller_late_2x_kept": int(len(hot1.index.intersection(hot.index))),
    })

    # E. Payments
    pv = pay[pay.order_id.isin(d.order_id)]
    t = pv.groupby("payment_type").payment_value.sum()
    cc = pv[pv.payment_type == "credit_card"]
    out["payments"] = {"value_share": (t / t.sum()).round(4).to_dict(), "total": round(t.sum(), 2),
                       "cc_orders_installments_gt1": round((cc.groupby("order_id").payment_installments.max() > 1).mean(), 4),
                       "cc_avg_installments": round(cc.payment_installments.mean(), 2),
                       "avg_payment_per_order": round(pv.groupby("order_id").payment_value.sum().mean(), 2),
                       "corr_installments_value": round(cc[["payment_installments", "payment_value"]].corr().iloc[0, 1], 3)}

    # F. Delivery
    dd = d.dropna(subset=["delivery_days"])
    est = dd.delivery_days - dd.delay_days
    sd = dd.groupby("customer_state").agg(days=("delivery_days", "mean"), late=("is_late", "mean"), n=("order_id", "size"))
    sd = sd[sd.n >= 100]
    lm = dd.groupby("purchase_month").is_late.mean()
    out["delivery"] = {
        "avg_days": round(dd.delivery_days.mean(), 2), "median_days": round(dd.delivery_days.median(), 2),
        "avg_estimated_days": round(est.mean(), 2), "late_rate": round(dd.is_late.mean(), 4),
        "ontime_rate": round(1 - dd.is_late.mean(), 4),
        "avg_delay_when_late": round(dd.delay_days[dd.is_late == 1].mean(), 2),
        "avg_days_early_when_on_time": round(-dd.delay_days[dd.is_late == 0].mean(), 2),
        "slowest_states": sd.days.nlargest(3).round(1).to_dict(), "fastest_states": sd.days.nsmallest(3).round(1).to_dict(),
        "highest_late_states": sd.late.nlargest(3).round(4).to_dict(),
        "worst_late_months": lm[lm.index.isin(full.index)].nlargest(3).round(4).to_dict(),
        "status_counts": fo.order_status.value_counts().to_dict(),
        "outliers_over_60_days": int((dd.delivery_days > 60).sum()),
    }

    # G. Satisfaction
    r = d.dropna(subset=["review_score"])
    cr = di.drop_duplicates(["order_id", "category"]).merge(d[["order_id", "review_score"]], on="order_id").dropna()
    cg = cr.groupby("category").review_score.agg(["mean", "size"])
    cg = cg[cg["size"] >= 100]
    out["satisfaction"] = {
        "avg": round(r.review_score.mean(), 3), "dist": (r.review_score.value_counts(normalize=True).sort_index().round(4)).to_dict(),
        "late_avg": round(r[r.is_late == 1].review_score.mean(), 3), "ontime_avg": round(r[r.is_late == 0].review_score.mean(), 3),
        "neg_rate_late": round((r[r.is_late == 1].review_score <= 2).mean(), 4),
        "neg_rate_ontime": round((r[r.is_late == 0].review_score <= 2).mean(), 4),
        "corr_delivery_days_score": round(r[["delivery_days", "review_score"]].corr(method="spearman").iloc[0, 1], 3),
        "corr_delay_score": round(r[["delay_days", "review_score"]].corr(method="spearman").iloc[0, 1], 3),
        "multi_item_avg": round(r[r["items"] > 1].review_score.mean(), 3), "single_item_avg": round(r[r["items"] == 1].review_score.mean(), 3),
        "lowest_categories": cg["mean"].nsmallest(3).round(3).to_dict(), "highest_categories": cg["mean"].nlargest(3).round(3).to_dict(),
    }
    neg = r[r.review_score <= 2]
    out["satisfaction"]["late_share_of_negative"] = round((neg.is_late == 1).sum() / len(neg), 4)
    out["satisfaction"]["pos_rate"] = round(float((r.review_score >= 4).mean()), 4)
    out["satisfaction"]["neg_rate"] = round(float((r.review_score <= 2).mean()), 4)

    # H. Shopping times (purchase timestamp, local time as recorded)
    hs = d.order_purchase_timestamp.dt.hour.value_counts(normalize=True).sort_index()
    wk = d.order_purchase_timestamp.dt.day_name().value_counts()
    out["sales"].update({
        "hour_share": hs.round(4).to_dict(),
        "hour_share_10_22_mean": round(hs.loc[10:22].mean(), 4),
        "hour_share_02_07_total": round(hs.loc[2:7].sum(), 4),
        "busiest_weekday": wk.idxmax(), "quietest_weekday": wk.idxmin(),
        "weekend_share": round(wk[["Saturday", "Sunday"]].sum() / wk.sum(), 4),
    })

    # I. Customer cohorts (month of first delivered order)
    co = cohort_matrix(d)
    big = [x for x in co["rows"] if not x["greyed"]]
    pick = lambda k: [x["rates"][k] for x in big if x["rates"][k] is not None]
    cells = [v for x in big for v in x["rates"][1:] if v is not None]
    # split checkouts: second orders placed on the same day / within an hour of the first
    ds = d.sort_values(["order_purchase_timestamp", "order_id"])
    ds = ds.assign(seq=ds.groupby("customer_unique_id").cumcount())
    f1 = ds[ds.seq == 0].set_index("customer_unique_id")
    s2 = ds[ds.seq == 1]
    dt = s2.order_purchase_timestamp - s2.customer_unique_id.map(f1.order_purchase_timestamp)
    same_day = s2.order_purchase_timestamp.dt.normalize() == s2.customer_unique_id.map(f1.order_purchase_timestamp).dt.normalize()
    m0 = (s2.purchase_month == s2.customer_unique_id.map(f1.purchase_month)).values
    out["cohort_config"] = COHORT_CONFIG
    out["findings_config"] = FINDINGS_CONFIG
    out["cohorts"] = {
        "end_date": co["end_date"], "cohorts": len(co["rows"]), "greyed": [x["cohort"] for x in co["rows"] if x["greyed"]],
        "month1_median": round(float(np.median(pick(1))), 4), "month1_mean": round(float(np.mean(pick(1))), 4),
        "month0_median": round(float(np.median(pick(0))), 4), "max_cell_k1_plus": round(max(cells), 4),
        "rate_90d_median": round(float(np.median([x["rate_90d"] for x in big if x["rate_90d"] is not None])), 4),
        "rate_180d_median": round(float(np.median([x["rate_180d"] for x in big if x["rate_180d"] is not None])), 4),
        "second_orders": co["second_orders"], "median_days_to_second": co["median_days_to_second"],
        "second_same_month_share": co["second_same_month_share"],
        # the next five use ANY second delivered order (old rule), to show the split-checkout effect
        "second_orders_any": int(len(s2)), "second_any_same_month_share": round(float(m0.mean()), 4),
        "second_same_day_share": round(float(same_day.mean()), 4),
        "second_within_1h_share": round(float((dt <= pd.Timedelta(hours=1)).mean()), 4),
        "m0_second_same_day_share": round(float(same_day[m0].mean()), 4),
        "m0_second_within_1h_share": round(float((dt[m0] <= pd.Timedelta(hours=1)).mean()), 4),
        "m0_repeaters": co["m0_repeaters"], "m0_same_day_only": co["m0_same_day_only"],
        "m0_same_day_only_share": round(co["m0_same_day_only"] / co["m0_repeaters"], 4),
    }
    vp = ROOT / "reports" / "validation.json"
    v = json.loads(vp.read_text())
    v["cohorts"] = {"definition": cohort_matrix.__doc__.strip(), "config": COHORT_CONFIG,
                    "all_states": co, "state_SP": cohort_matrix(d, "SP")}
    # Overview: hero finding and findings cards, default view (validate.py recomputes these from raw)
    worst = sd[sd.n >= FINDINGS_CONFIG["min_state_orders"]].late.idxmax()
    # where the late orders are: each state's share of all late delivered orders (all states)
    lc = dd.groupby("customer_state").is_late.sum().sort_values(ascending=False)
    lshare = lc / lc.sum()
    neg = r[r.review_score <= 2]
    v["overview_findings"] = {
        "review_late": round(float(r[r.is_late == 1].review_score.mean()), 3),
        "review_ontime": round(float(r[r.is_late == 0].review_score.mean()), 3),
        "late_share_of_negative": round(float((neg.is_late == 1).sum() / len(neg)), 4),
        "worst_late_state": worst, "worst_late_state_rate": round(float(sd.loc[worst, "late"]), 4),
        "worst_late_state_orders": int(sd.loc[worst, "n"]),
        "late_orders_total": int(lc.sum()),
        "top_late_state": lc.index[0], "top_late_state_share": round(float(lshare.iloc[0]), 4),
        "top_late_state_rate": round(float(sd.loc[lc.index[0], "late"]), 4),
        "second_late_state": lc.index[1], "second_late_state_share": round(float(lshare.iloc[1]), 4),
        "top2_late_states_share": round(float(lshare.iloc[:2].sum()), 4),
        "worst_late_state_share": round(float(lshare[worst]), 4),
        "top10pct_seller_share": out["sellers"]["top10pct_share"],
        "sellers_late_2x": out["sellers"]["sellers_late_2x_overall"],
        "sellers_late_2x_share_of_late": out["sellers"]["sellers_late_2x_share_of_late_orders"],
        "sellers_late_2x_review": out["sellers"]["sellers_late_2x_review"],
        "ranked_other_review": out["sellers"]["ranked_other_review"],
        "sens_single_seller_late_2x": out["sellers"]["sens_single_seller_late_2x"],
        "sens_single_seller_late_2x_kept": out["sellers"]["sens_single_seller_late_2x_kept"],
        # customers with 2+ orders whose extra orders were all on their first purchase day
        "same_day_only_share": round(float(((cu.n > 1) & (cu.days == 1)).sum() / (cu.n > 1).sum()), 4),
    }
    vp.write_text(json.dumps(v, indent=2, default=str))

    out["note"] = "Delivered orders only, unless a field says otherwise. Months with <10% of the median monthly orders are 'partial'."
    (ROOT / "reports" / "eda_summary.json").write_text(json.dumps(out, indent=1, default=str))
    # the dashboard reads cohort_config (and nothing else yet) from a minified copy next to its data
    (ROOT / "dashboard" / "data" / "eda_summary.json").write_text(json.dumps(out, separators=(",", ":"), default=str))
    print(json.dumps(out, default=str))


if __name__ == "__main__":
    main()
