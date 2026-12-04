"""
Olist Brazilian E-Commerce — cleaning, modelling and dashboard extracts.

Reads the 9 original CSVs (never modified), writes:
  data/processed/   star-schema model (facts + dimensions, original grain preserved)
  dashboard/data/   two compact extracts the dashboard loads (orders.csv, items.csv)
  reports/          data_quality.json (before/after), validation.json (reference totals)

Usage:  python src/pipeline.py [--raw PATH_TO_RAW_CSVS]
"""
import argparse
import json
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
FILES = {
    "customers": "olist_customers_dataset.csv",
    "geolocation": "olist_geolocation_dataset.csv",
    "items": "olist_order_items_dataset.csv",
    "payments": "olist_order_payments_dataset.csv",
    "reviews": "olist_order_reviews_dataset.csv",
    "orders": "olist_orders_dataset.csv",
    "products": "olist_products_dataset.csv",
    "sellers": "olist_sellers_dataset.csv",
    "translation": "product_category_name_translation.csv",
}
ORDER_TS = ["order_purchase_timestamp", "order_approved_at", "order_delivered_carrier_date",
            "order_delivered_customer_date", "order_estimated_delivery_date"]
# Two Portuguese categories have no row in the translation file.
EXTRA_TRANSLATION = {"pc_gamer": "pc_gamer",
                     "portateis_cozinha_e_preparadores_de_alimentos": "portable_kitchen_food_preparers"}


def find_raw(arg):
    for p in [Path(arg)] if arg else [ROOT / "data" / "raw", ROOT]:
        if (p / FILES["orders"]).exists():
            return p
    raise SystemExit("Raw Olist CSVs not found: pass --raw or put them in data/raw/")


def profile(dfs):
    out = {}
    for name, df in dfs.items():
        out[name] = {
            "rows": int(len(df)), "columns": int(df.shape[1]),
            "dtypes": {c: str(t) for c, t in df.dtypes.items()},
            "nulls": {c: int(n) for c, n in df.isna().sum().items() if n},
            "duplicate_rows": int(df.duplicated().sum()),
        }
    return out


def slice_reference(d, it, cat="bed_bath_table", state="SP", lo="2017-01", hi="2017-12"):
    """Dashboard rule for a category filter: an order is in scope if it has at least one item of the
    category; revenue counts only that category's items."""
    o = d[(d.customer_state == state) & d.purchase_month.between(lo, hi)]
    ci = it[it.order_id.isin(o.order_id) & (it.category == cat)]
    o = o[o.order_id.isin(ci.order_id)]
    return {"filters": {"category": cat, "state": state, "from": lo, "to": hi, "scope": "delivered"},
            "revenue": round(float(ci.price.sum() + ci.freight_value.sum()), 2), "orders": int(len(o)),
            "customers_unique": int(o.customer_unique_id.nunique()), "avg_review": round(float(o.review_score.mean()), 3),
            "late_rate": round(float(o.is_late.mean()), 4)}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw")
    raw = find_raw(ap.parse_args().raw)
    dfs = {k: pd.read_csv(raw / f, encoding="utf-8-sig", dtype={"customer_zip_code_prefix": str,
           "seller_zip_code_prefix": str, "geolocation_zip_code_prefix": str}) for k, f in FILES.items()}
    before = profile(dfs)
    issues = {}

    # ---------- orders ----------
    o = dfs["orders"].copy()
    for c in ORDER_TS:
        o[c] = pd.to_datetime(o[c], errors="coerce")
    issues["orders_status_counts"] = o.order_status.value_counts().to_dict()
    issues["delivered_without_delivery_date"] = int(((o.order_status == "delivered") & o.order_delivered_customer_date.isna()).sum())
    issues["delivery_date_on_non_delivered_status"] = int(((o.order_status != "delivered") & o.order_delivered_customer_date.notna()).sum())
    issues["delivered_before_purchase"] = int((o.order_delivered_customer_date < o.order_purchase_timestamp).sum())
    issues["carrier_before_purchase"] = int((o.order_delivered_carrier_date < o.order_purchase_timestamp).sum())
    issues["approved_before_purchase"] = int((o.order_approved_at < o.order_purchase_timestamp).sum())
    o["is_delivered"] = (o.order_status == "delivered") & o.order_delivered_customer_date.notna()
    o["delivery_days"] = np.where(o.is_delivered,
        (o.order_delivered_customer_date - o.order_purchase_timestamp).dt.total_seconds() / 86400, np.nan)
    o["delay_days"] = np.where(o.is_delivered,
        (o.order_delivered_customer_date - o.order_estimated_delivery_date).dt.total_seconds() / 86400, np.nan)
    # late = delivered on a calendar day after the estimated date
    o["is_late"] = np.where(o.is_delivered,
        (o.order_delivered_customer_date.dt.normalize() > o.order_estimated_delivery_date.dt.normalize()).astype(float), np.nan)
    issues["delivery_days_over_60"] = int((o.delivery_days > 60).sum())
    o["purchase_month"] = o.order_purchase_timestamp.dt.to_period("M").astype(str)
    o["purchase_date"] = o.order_purchase_timestamp.dt.normalize()

    # ---------- customers / sellers / geo ----------
    cu = dfs["customers"].copy()
    cu["customer_city"] = cu.customer_city.str.strip().str.lower()
    cu["customer_state"] = cu.customer_state.str.strip().str.upper()
    se = dfs["sellers"].copy()
    se["seller_city"] = se.seller_city.str.strip().str.lower()
    se["seller_state"] = se.seller_state.str.strip().str.upper()
    g = dfs["geolocation"]
    issues["geolocation_duplicate_rows"] = int(g.duplicated().sum())
    issues["geolocation_out_of_brazil_bbox"] = int(((g.geolocation_lat > 5.3) | (g.geolocation_lat < -33.8) |
                                                   (g.geolocation_lng > -34.7) | (g.geolocation_lng < -73.99)).sum())
    g = g[(g.geolocation_lat.between(-33.8, 5.3)) & (g.geolocation_lng.between(-73.99, -34.7))]
    dim_geo = g.groupby("geolocation_zip_code_prefix").agg(
        lat=("geolocation_lat", "median"), lng=("geolocation_lng", "median"),
        city=("geolocation_city", lambda s: s.str.lower().mode().iat[0]),
        state=("geolocation_state", lambda s: s.mode().iat[0])).reset_index().rename(
        columns={"geolocation_zip_code_prefix": "zip_code_prefix"})
    issues["customer_zip_without_geo"] = int((~cu.customer_zip_code_prefix.isin(dim_geo.zip_code_prefix)).sum())

    # ---------- products ----------
    p = dfs["products"].copy()
    tr = dict(zip(dfs["translation"].product_category_name, dfs["translation"].product_category_name_english))
    tr.update(EXTRA_TRANSLATION)
    issues["products_without_category"] = int(p.product_category_name.isna().sum())
    issues["categories_missing_translation"] = sorted(set(p.product_category_name.dropna()) - set(dfs["translation"].product_category_name))
    p["category"] = p.product_category_name.map(tr).fillna("unknown")
    p = p.rename(columns={"product_name_lenght": "product_name_length", "product_description_lenght": "product_description_length"})

    # ---------- items ----------
    it = dfs["items"].copy()
    it["shipping_limit_date"] = pd.to_datetime(it.shipping_limit_date)
    issues["items_zero_or_negative_price"] = int((it.price <= 0).sum())
    issues["items_orphan_order"] = int((~it.order_id.isin(o.order_id)).sum())
    issues["items_orphan_product"] = int((~it.product_id.isin(p.product_id)).sum())
    issues["items_orphan_seller"] = int((~it.seller_id.isin(se.seller_id)).sum())
    issues["orders_without_items"] = int((~o.order_id.isin(it.order_id)).sum())
    issues["orders_without_items_by_status"] = o[~o.order_id.isin(it.order_id)].order_status.value_counts().to_dict()
    it = it.merge(p[["product_id", "category"]], on="product_id", how="left")

    # ---------- payments ----------
    pay = dfs["payments"].copy()
    issues["payments_zero_installments"] = int((pay.payment_installments == 0).sum())
    issues["payments_not_defined_type"] = int((pay.payment_type == "not_defined").sum())
    issues["payments_zero_value"] = int((pay.payment_value == 0).sum())
    pay.loc[pay.payment_installments == 0, "payment_installments"] = 1  # a payment is at least 1 instalment
    issues["orders_without_payment"] = int((~o.order_id.isin(pay.order_id)).sum())
    order_items_total = it.groupby("order_id")[["price", "freight_value"]].sum().sum(axis=1)
    order_pay_total = pay.groupby("order_id").payment_value.sum()
    diff = (order_pay_total - order_items_total).dropna()
    issues["orders_payment_vs_items_diff_gt_1brl"] = int((diff.abs() > 1).sum())

    # ---------- reviews ----------
    rv = dfs["reviews"].copy()
    rv["review_creation_date"] = pd.to_datetime(rv.review_creation_date)
    rv["review_answer_timestamp"] = pd.to_datetime(rv.review_answer_timestamp)
    issues["review_id_duplicated"] = int(rv.review_id.duplicated().sum())
    issues["orders_with_multiple_reviews"] = int((rv.groupby("order_id").size() > 1).sum())
    issues["orders_without_review"] = int((~o.order_id.isin(rv.order_id)).sum())
    rv = rv.drop_duplicates()
    # order-level score: the most recently answered review of each order
    rv_order = rv.sort_values("review_answer_timestamp").drop_duplicates("order_id", keep="last")[["order_id", "review_score"]]

    # ---------- model ----------
    out = ROOT / "data" / "processed"
    out.mkdir(parents=True, exist_ok=True)
    fact_orders = o.merge(cu[["customer_id", "customer_unique_id", "customer_state"]], on="customer_id", how="left")
    fact_orders = fact_orders.merge(rv_order, on="order_id", how="left")
    agg_it = it.groupby("order_id").agg(items=("order_item_id", "size"), product_value=("price", "sum"),
                                        freight_value=("freight_value", "sum"))
    fact_orders = fact_orders.merge(agg_it, on="order_id", how="left")
    fact_orders = fact_orders.merge(order_pay_total.rename("payment_value"), on="order_id", how="left")
    fact_orders[["items", "product_value", "freight_value"]] = fact_orders[["items", "product_value", "freight_value"]].fillna(0)
    fact_orders["order_revenue"] = fact_orders.product_value + fact_orders.freight_value

    dim_date = pd.DataFrame({"date": pd.date_range(o.purchase_date.min(), o.order_estimated_delivery_date.max().normalize())})
    dim_date = dim_date.assign(year=dim_date.date.dt.year, quarter=dim_date.date.dt.quarter, month=dim_date.date.dt.month,
                               month_key=dim_date.date.dt.to_period("M").astype(str), weekday=dim_date.date.dt.day_name(),
                               is_weekend=dim_date.date.dt.weekday >= 5)
    tables = {
        "fact_orders": fact_orders,
        "fact_order_items": it,
        "fact_payments": pay,
        "fact_reviews": rv.drop(columns=["review_comment_title", "review_comment_message"]),
        "dim_customers": cu, "dim_products": p.drop(columns=["product_category_name"]).merge(
            p[["product_id", "product_category_name"]], on="product_id"),
        "dim_sellers": se, "dim_geography": dim_geo, "dim_date": dim_date,
        "dim_category": pd.DataFrame(sorted(tr.items()), columns=["category_pt", "category_en"]),
    }
    for name, df in tables.items():
        df.to_csv(out / f"{name}.csv", index=False)

    # ---------- key validation (after) ----------
    after_checks = {
        "fact_orders_pk_unique": bool(fact_orders.order_id.is_unique),
        "fact_order_items_pk_unique": bool(not it.duplicated(["order_id", "order_item_id"]).any()),
        "fact_payments_pk_unique": bool(not pay.duplicated(["order_id", "payment_sequential"]).any()),
        "dim_customers_pk_unique": bool(cu.customer_id.is_unique),
        "dim_products_pk_unique": bool(p.product_id.is_unique),
        "dim_sellers_pk_unique": bool(se.seller_id.is_unique),
        "dim_geography_pk_unique": bool(dim_geo.zip_code_prefix.is_unique),
        "items_fk_orphans": issues["items_orphan_order"] + issues["items_orphan_product"] + issues["items_orphan_seller"],
        "orders_fk_customer_orphans": int(fact_orders.customer_unique_id.isna().sum()),
        "fact_orders_rows_equal_raw": len(fact_orders) == len(o),
        "item_revenue_preserved": round(float(it.price.sum() + it.freight_value.sum()), 2)
                                   == round(float(fact_orders.order_revenue.sum()), 2),
        "products_unknown_category": int((p.category == "unknown").sum()),
    }

    # ---------- dashboard extracts ----------
    dash = ROOT / "dashboard" / "data"
    dash.mkdir(parents=True, exist_ok=True)
    fo = fact_orders.sort_values("order_purchase_timestamp").reset_index(drop=True)
    cust_idx = {c: i for i, c in enumerate(fo.customer_unique_id.unique())}
    order_idx = {oid: i for i, oid in enumerate(fo.order_id)}
    seller_idx = {s: i for i, s in enumerate(se.seller_id)}
    pt = pay.pivot_table(index="order_id", columns="payment_type", values="payment_value", aggfunc="sum").fillna(0)
    inst = pay[pay.payment_type == "credit_card"].groupby("order_id").payment_installments.max()
    status_code = {"delivered": "delivered", "shipped": "shipped", "canceled": "canceled", "unavailable": "unavailable",
                   "invoiced": "invoiced", "processing": "processing", "created": "created", "approved": "approved"}

    def r(x, n=2):
        return x.round(n)

    day0 = fo.purchase_date.min().to_period("M").start_time

    ex = pd.DataFrame({
        "m": fo.purchase_month,
        "cu": fo.customer_unique_id.map(cust_idx),
        "st": fo.customer_state,
        "s": fo.order_status.map(status_code),
        "pv": r(fo.product_value), "fv": r(fo.freight_value),
        "cc": r(fo.order_id.map(pt.get("credit_card"))).replace(0, np.nan),
        "bo": r(fo.order_id.map(pt.get("boleto"))).replace(0, np.nan),
        "vo": r(fo.order_id.map(pt.get("voucher"))).replace(0, np.nan),
        "dc": r(fo.order_id.map(pt.get("debit_card"))).replace(0, np.nan),
        "ins": fo.order_id.map(inst).astype("Int64"),
        "dd": r(fo.delivery_days, 1), "dl": r(fo.delay_days, 1), "lt": fo.is_late.astype("Int64"),
        "rv": fo.review_score.astype("Int64"),
        # purchase day as days since the 1st of the first purchase month (the engine derives the
        # weekday from it, so no separate weekday column is shipped)
        "dy": (fo.purchase_date - day0).dt.days,
        "hr": fo.order_purchase_timestamp.dt.hour,
    })
    ex.to_csv(dash / "orders.csv", index=False)
    ix = pd.DataFrame({"o": it.order_id.map(order_idx), "cat": it.category, "p": it.price.round(2),
                       "f": it.freight_value.round(2), "se": it.seller_id.map(seller_idx),
                       "ss": it.seller_id.map(dict(zip(se.seller_id, se.seller_state)))}).sort_values("o")
    ix.to_csv(dash / "items.csv", index=False)

    # ---------- reference totals for QA ----------
    d = fact_orders[fact_orders.order_status == "delivered"]
    d_items = it[it.order_id.isin(d.order_id)]
    validation = {
        "after_checks": after_checks,
        "reference_delivered_all_months": {
            "revenue_price_plus_freight": round(float(d_items.price.sum() + d_items.freight_value.sum()), 2),
            "product_value": round(float(d_items.price.sum()), 2),
            "freight_value": round(float(d_items.freight_value.sum()), 2),
            "orders": int(len(d)),
            "customers_unique": int(d.customer_unique_id.nunique()),
            "aov": round(float((d_items.price.sum() + d_items.freight_value.sum()) / len(d)), 2),
            "payment_value": round(float(d.payment_value.sum()), 2),
            "avg_delivery_days": round(float(d.delivery_days.mean()), 2),
            "late_rate": round(float(d.is_late.mean()), 4),
            "avg_review": round(float(d.review_score.mean()), 3),
            # primary: a repeat customer has delivered orders on 2+ different purchase days (same-day second
            # orders are mostly split checkouts, docs/07 7.5); secondary: any 2+ delivered orders (old rule)
            "repeat_customer_rate_distinct_days": round(float((d.groupby("customer_unique_id").purchase_date.nunique() > 1).mean()), 4),
            "repeat_customer_rate_any_order": round(float((d.groupby("customer_unique_id").size() > 1).mean()), 4),
            "repeat_order_share_distinct_days": round(float(d.customer_unique_id.map(d.groupby("customer_unique_id").purchase_date.nunique() > 1).mean()), 4),
            "repeat_order_share_any_order": round(float(d.customer_unique_id.map(d.groupby("customer_unique_id").size() > 1).mean()), 4),
            "avg_estimated_days": round(float((d.delivery_days - d.delay_days).mean()), 2),
            "avg_delay_when_late": round(float(d.delay_days[d.is_late == 1].mean()), 2),
            "review_late": round(float(d.review_score[d.is_late == 1].mean()), 3),
            "review_ontime": round(float(d.review_score[d.is_late == 0].mean()), 3),
            "payment_value_by_method": {k: round(float(v), 2) for k, v in
                pay[pay.order_id.isin(d.order_id)].groupby("payment_type").payment_value.sum().items()},
            "top8_category_revenue": {k: round(float(v), 2) for k, v in
                d_items.assign(rev=d_items.price + d_items.freight_value).groupby("category").rev.sum().nlargest(8).items()},
        },
        "reference_status_counts_all_months": {k: int(v) for k, v in o.order_status.value_counts().items()},
        "reference_slice_bed_bath_table_SP_2017": slice_reference(d, it),
        "reference_all_statuses": {
            "orders": int(len(o)), "customers_unique": int(cu.customer_unique_id.nunique()),
            "items": int(len(it)), "payment_value": round(float(pay.payment_value.sum()), 2),
            "product_value": round(float(it.price.sum()), 2),
        },
        "extract_sizes": {"orders.csv": int(len(ex)), "items.csv": int(len(ix))},
    }
    rep = ROOT / "reports"
    rep.mkdir(exist_ok=True)
    (rep / "data_quality.json").write_text(json.dumps({"before": before, "issues": issues,
        "after": profile({k: v for k, v in tables.items() if k != "dim_date"})}, indent=2, default=str))
    (rep / "validation.json").write_text(json.dumps(validation, indent=2, default=str))
    print(json.dumps({"issues": issues, "validation": validation}, indent=1, default=str))


if __name__ == "__main__":
    main()
