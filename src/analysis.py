"""
EDA + KPI reference numbers from the cleaned model (data/processed). Writes reports/eda_summary.json.
Every figure quoted in docs/insights.md comes from this file.  Usage: python src/analysis.py
"""
import json
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
P = ROOT / "data" / "processed"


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
    out["note"] = "Delivered orders only, unless a field says otherwise. Months with <10% of the median monthly orders are 'partial'."
    (ROOT / "reports" / "eda_summary.json").write_text(json.dumps(out, indent=1, default=str))
    print(json.dumps(out, default=str))


if __name__ == "__main__":
    main()
