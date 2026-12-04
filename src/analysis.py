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


def month_num(m):
    y, mo = str(m).split("-")
    return int(y) * 12 + int(mo) - 1


def cohort_matrix(d, state=None):
    """Customer cohorts by month of first DELIVERED order (customer_unique_id).

    d: delivered orders with customer_unique_id, customer_state, purchase_month, order_purchase_timestamp.
    Cell k: customers of the cohort with another delivered order in calendar month cohort+k
    (k = 0 means a second delivered order in the cohort month itself). A cell is right-censored
    (None) when cohort+k is after the month of the last delivered purchase. 90/180-day repeat
    counts are None when the cohort's last day + window is after that date. The median days to the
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
    second = rest[rest.seq == 1].assign(gap=lambda x: (x.day - x.customer_unique_id.map(first.day)).dt.days)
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
                     "second_orders": int(len(s2)),
                     "median_days_to_second": None if s2.empty or not observed else float(s2.gap.median()),
                     "greyed": size < MIN_COHORT or cohort < COHORT_CONFIG["grey_before"]})
    return {"end_date": end_day.strftime("%Y-%m-%d"), "end_month": end_day.strftime("%Y-%m"), "rows": rows,
            "second_orders": int(len(second)),
            # pooled over cohorts observed for median_min_observed_days (shorter histories bias it low)
            "median_days_to_second": float(second[second.cohort.isin([r["cohort"] for r in rows if r["median_days_to_second"] is not None])].gap.median()),
            "second_same_month_share": round(float((second.k == 0).mean()), 4) if len(second) else None}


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

    # B. Products
    c = di.groupby("category").agg(revenue=("rev", "sum"), items=("order_item_id", "size")).sort_values("revenue", ascending=False)
    c["share"] = c.revenue / c.revenue.sum()
    out["products"] = {
        "categories": len(c), "top5": c.head(5).round(4).reset_index().to_dict("records"),
        "bottom5": c.tail(5).round(4).reset_index().to_dict("records"),
        "top10_share": round(c.share.head(10).sum(), 4),
        "categories_for_80pct": int((c.share.cumsum() < 0.8).sum() + 1),
        "items_per_order_mean": round(it.groupby("order_id").size().mean(), 3),
        "single_item_order_share": round((it.groupby("order_id").size() == 1).mean(), 4),
    }

    # C. Customers
    cu = d.groupby("customer_unique_id").agg(n=("order_id", "size"), spend=("order_revenue", "sum"))
    st = d.groupby("customer_state").agg(orders=("order_id", "size"), revenue=("order_revenue", "sum"), aov=("order_revenue", "mean"))
    out["customers"] = {
        "customers": len(cu), "repeat_rate": round((cu.n > 1).mean(), 4),
        "orders_from_repeat": round(cu.n[cu.n > 1].sum() / cu.n.sum(), 4),
        "top3_states_order_share": round(st.orders.nlargest(3).sum() / st.orders.sum(), 4),
        "sp_order_share": round(st.loc["SP", "orders"] / st.orders.sum(), 4),
        "sp_aov": round(st.loc["SP", "aov"], 2),
        "highest_aov_states": st[st.orders >= 100].aov.nlargest(3).round(2).to_dict(),
        "spend_p50": round(cu.spend.median(), 2), "spend_p90": round(cu.spend.quantile(0.9), 2),
    }

    # D. Sellers
    sr = di.groupby("seller_id").rev.sum().sort_values(ascending=False)
    k = max(1, int(np.ceil(len(sr) * 0.1)))
    ss = di.merge(se[["seller_id", "seller_state"]], on="seller_id").groupby("seller_state").rev.sum()
    out["sellers"] = {"active": len(sr), "top10pct_share": round(sr.head(k).sum() / sr.sum(), 4),
                      "sp_seller_revenue_share": round(ss["SP"] / ss.sum(), 4),
                      "median_seller_revenue": round(sr.median(), 2)}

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
    days = ds.assign(day=ds.order_purchase_timestamp.dt.normalize()).groupby("customer_unique_id").day.nunique()
    out["customers"]["repeat_rate_distinct_days"] = round(float((days > 1).mean()), 4)
    out["cohort_config"] = COHORT_CONFIG
    out["cohorts"] = {
        "end_date": co["end_date"], "cohorts": len(co["rows"]), "greyed": [x["cohort"] for x in co["rows"] if x["greyed"]],
        "month1_median": round(float(np.median(pick(1))), 4), "month1_mean": round(float(np.mean(pick(1))), 4),
        "month0_median": round(float(np.median(pick(0))), 4), "max_cell_k1_plus": round(max(cells), 4),
        "rate_90d_median": round(float(np.median([x["rate_90d"] for x in big if x["rate_90d"] is not None])), 4),
        "rate_180d_median": round(float(np.median([x["rate_180d"] for x in big if x["rate_180d"] is not None])), 4),
        "second_orders": co["second_orders"], "median_days_to_second": co["median_days_to_second"],
        "second_same_month_share": co["second_same_month_share"],
        "second_same_day_share": round(float(same_day.mean()), 4),
        "second_within_1h_share": round(float((dt <= pd.Timedelta(hours=1)).mean()), 4),
        "m0_second_same_day_share": round(float(same_day[m0].mean()), 4),
        "m0_second_within_1h_share": round(float((dt[m0] <= pd.Timedelta(hours=1)).mean()), 4),
    }
    vp = ROOT / "reports" / "validation.json"
    v = json.loads(vp.read_text())
    v["cohorts"] = {"definition": cohort_matrix.__doc__.strip(), "config": COHORT_CONFIG,
                    "all_states": co, "state_SP": cohort_matrix(d, "SP")}
    vp.write_text(json.dumps(v, indent=2, default=str))

    out["note"] = "Delivered orders only, unless a field says otherwise. Months with <10% of the median monthly orders are 'partial'."
    (ROOT / "reports" / "eda_summary.json").write_text(json.dumps(out, indent=1, default=str))
    # the dashboard reads cohort_config (and nothing else yet) from a minified copy next to its data
    (ROOT / "dashboard" / "data" / "eda_summary.json").write_text(json.dumps(out, separators=(",", ":"), default=str))
    print(json.dumps(out, default=str))


if __name__ == "__main__":
    main()
