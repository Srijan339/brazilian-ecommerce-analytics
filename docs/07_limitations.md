# 7. Limitations

What this dataset and analysis cannot show, and what would be needed to go further. This section was moved here from §1.7 of [01_data_understanding.md](01_data_understanding.md) and extended. Figures come from `reports/eda_summary.json` (E), `reports/validation.json` (V) or `reports/data_quality.json` (Q).

## 7.1 Data coverage

* **About two years of data** (Sep 2016 – Oct 2018). Sep–Dec 2016 are sparse (E `sales.partial_months`) and Sep–Oct 2018 have almost no delivered orders, so seasonality rests on one full year (2017) plus most of 2018.
* **Right-censoring at the end.** The last delivered purchase is 29 Aug 2018 (E `cohorts.end_date`). Orders placed later were mostly still in transit at the snapshot, so retention after that date cannot be observed. August 2018 itself is only partly observed. See [06_cohort_methodology.md](06_cohort_methodology.md) §6.2.
* **Reviews come from a post-delivery survey.** Orders without a review (768, Q `issues.orders_without_review`) may differ from those with one.
* **No product names**, only categories, and 610 products have no category (Q `issues.products_without_category`). Seller and customer ids are anonymised.
* **Customer identity exists only inside Olist.** A person who buys the same product on another site, or uses two identities, looks like a lost or a new customer. Repeat behaviour is therefore under-observed.

## 7.2 Definitions that limit interpretation

* **GMV is not revenue.** Every money figure is GMV (item price + freight), i.e. what customers paid. Olist's own revenue is its commission on GMV, and the dataset contains no commission rates.
* **Repeat purchases are inferred from timestamps.** A second order on the same day as the first is not counted as a repeat (2.16% vs 3.0% including same-day, V `repeat_customer_rate_distinct_days`, `repeat_customer_rate_any_order`). Timestamps cannot prove whether an order was a split checkout or a genuine return visit. See 06 §6.5.
* **Late delivery is an order-level flag.** The data has one delivery date per order, so in orders with several sellers (1.32%, E `sellers.multi_seller_order_share`) lateness is attributed to every seller in the order.
* **Associations, not causes.** The late-vs-on-time review gap (2.27★ vs 4.29★, V `overview_findings`) is an association. Late orders also differ in region, distance, category and seller. Proving cause would need an experiment or a quasi-experimental design, such as comparing orders on the same route before and after a carrier change.
* **No marketing, traffic or acquisition-channel data**, so conversion rate, CAC and campaign effects cannot be measured, and cohorts cannot be explained by how customers were acquired.

## 7.3 What a profitability analysis would need

The dashboard ranks categories, sellers and states by GMV. A ranking by profit would need data the dataset does not contain:

| Needed | Why | Example use |
|---|---|---|
| **Commission rate** per seller, category or contract (and its history) | Turns GMV into Olist revenue | Revenue by category, not just GMV |
| **Payment processing fees** by method and number of instalments | Card instalments carry interest and fees, and 78.5% of payment value is by card (E `payments.value_share`) | Net revenue by payment method |
| **Freight cost paid to carriers** vs the freight charged to customers (`freight_value`) | Freight is 14% of GMV (E `sales.freight_share_of_revenue`), but whether it makes or loses money is unknown | Freight margin by route |
| **Subsidies, vouchers and promotions** funded by Olist vs by sellers | Voucher payments exist, but who paid for them is not recorded | Promotion ROI |
| **Cost of returns, refunds and cancellations** | Canceled and unavailable orders are counted, but their cost is not | True cost of operational failures |
| **Customer service cost per order** (contacts, complaints) | Late orders likely cost more to support | Cost of a late delivery beyond the review |
| **Marketing spend by channel and month** | Needed for CAC and payback | Whether retention offers pay back |
| **Platform fixed costs** (technology, staff) allocated by volume | Needed for contribution margin vs net profit | Break-even GMV per seller |

With these fields, the existing star schema would gain a `fact_order_costs` table at order grain, keyed on `order_id`, and the KPI dictionary would add contribution margin per order, per seller and per category. The current numbers do **not** support claims about profitability. Recommendations in [04_insights.md](04_insights.md) are therefore framed in terms of GMV, delivery and customer experience.
