# 2. Data cleaning and analytical model

Code: [`src/pipeline.py`](../src/pipeline.py). Run `python src/pipeline.py`. It reads the raw CSVs read-only and writes `data/processed/`, `dashboard/data/` and `reports/`.

## 2.1 Cleaning methodology

| Issue | Decision | Why |
|---|---|---|
| Timestamps stored as text | Parsed with `pd.to_datetime(errors="coerce")` | Enables durations; bad values become NaT, not crashes |
| 610 products with no category | Category = `unknown` (kept) | Their sales are real; dropping would understate revenue |
| 2 categories missing from translation | Manual map: `pc_gamer`, `portable_kitchen_food_preparers` | Complete English labels |
| City/state text | Trimmed, city lower-case, state upper-case | Consistent grouping |
| Geolocation: 261,831 duplicates, 42 points outside Brazil, many points per zip | Removed out-of-bbox points, then one row per zip prefix (median lat/lng, modal city/state) | Turns a many-to-many join into many-to-one |
| 2 payments with 0 instalments | Set to 1 | A payment is at least one instalment |
| `not_defined` payment type (3 rows, R$0) | Kept and labelled | Too few to matter; zero value |
| 814 duplicate review ids, 547 orders with 2+ reviews | Exact duplicates dropped; order-level score = latest answered review | One score per order prevents double counting |
| 8 delivered orders without delivery date | Kept as delivered; excluded from delivery-time metrics | Status is valid; duration is unknown |
| 166 carrier dates before purchase, 306 deliveries > 60 days | Flagged in the quality report, **not** removed | Plausible data-entry errors or genuine long tails; removal would bias averages without evidence |
| Misspelt columns (`product_name_lenght`) | Renamed to `_length` | Readability |

**Genuine duplicates:** none of the fact tables contain duplicate rows on their primary keys (validated below). Only geolocation and reviews had duplicates.

## 2.2 Model (star schema, original grain preserved)

| Table | Grain | Key columns |
|---|---|---|
| `fact_orders` | order | order_id, customer_unique_id, status, 5 timestamps, delivery_days, delay_days, is_late, review_score, items, product_value, freight_value, order_revenue, payment_value |
| `fact_order_items` | order item | order_id, order_item_id, product_id, seller_id, category, price, freight_value |
| `fact_payments` | payment instrument | order_id, payment_sequential, type, instalments, value |
| `fact_reviews` | review | review_id, order_id, score, dates (free text dropped) |
| `dim_customers` | customer_id | customer_unique_id, zip, city, state |
| `dim_products` | product | category (EN + PT), dimensions |
| `dim_sellers` | seller | zip, city, state |
| `dim_geography` | zip prefix | lat, lng, city, state |
| `dim_category` | category | PT → EN |
| `dim_date` | calendar day | year, quarter, month, month_key, weekday, is_weekend |

`fact_orders` carries **pre-aggregated** item and payment totals so order-level analysis never joins items to payments.

## 2.3 Revenue rules

> **Naming (round 3):** "revenue" in this section and in column names such as `order_revenue` means **GMV**: item price + freight, what customers paid. The dashboard and the later documents label it "GMV (item price + freight)". Olist's own revenue is its commission, which the dataset does not contain. The values are unchanged.

| Measure | Definition | Included statuses |
|---|---|---|
| Product sales | Σ `order_items.price` | Order-status filter (default: delivered) |
| Freight | Σ `order_items.freight_value` | same |
| **Revenue (order-level revenue / GMV)** | Product sales + freight | same |
| Payment value | Σ `payments.payment_value` | same. Reported separately and **never added** to revenue: it is the same money plus instalment interest |
| Delivered-order revenue | Revenue where status = delivered | delivered only (dashboard default) |
| Cancelled / unavailable | Shown in the status distribution; excluded from revenue by default | — |

## 2.4 Validation results (`reports/validation.json`)

| Check | Result |
|---|---|
| Primary keys unique (orders, items, payments, customers, products, sellers, geography) | ✅ all true |
| Foreign-key orphans (items → orders/products/sellers, orders → customers) | ✅ 0 |
| `fact_orders` rows = raw orders (99,441) | ✅ |
| Σ items price + freight preserved in `fact_orders.order_revenue` | ✅ |
| Delivered revenue (price + freight) | R$15,419,773.75 |
| Delivered orders / unique customers | 96,478 / 93,358 |
| Delivered payment value (separate) | R$15,422,461.77 |

## 2.5 Dashboard extracts

The dashboard loads two compact files built from the model (sizes in the README, Benchmarks; ids anonymised to integers):

* `dashboard/data/orders.csv`: one row per order: month, customer number, customer state, status, product value, freight, payment by type, card instalments, delivery days, delay days, late flag and review score.
* `dashboard/data/items.csv`: one row per item: order row number, category, price, freight, seller number and seller state.

Keeping both grains lets every filter (month range, category, customer state, status) recompute exact distinct counts in the browser instead of reading pre-aggregated values that cannot be re-summed.

## 2.6 Design notes

**Each fact keeps its own grain.** Order items and payments are different grains: one order can have several items and several payment instruments, so joining items directly to payments is many-to-many and multiplies values. Each is aggregated to order level first (as `fact_orders` does) whenever both are needed.

**Distinct counts under filters.** The dashboard ships order- and item-level rows, not pre-summed cubes, and recounts distinct orders and customers (JavaScript `Set`s) for each filter combination, caching the result by filter key. Pre-aggregated distinct counts cannot be added up across months, categories or states, so this is what keeps every filtered KPI exact.

**Payload and scaling.** Those row-level extracts are almost all of the payload (README, Benchmarks). At a larger scale, aggregation would move into a warehouse (for example BigQuery or DuckDB) queried per filter, or common slices would be pre-built as cubes with drill-through to row-level detail. For the current size, integer-encoding the extracts or loading aggregates first would shrink the download.
