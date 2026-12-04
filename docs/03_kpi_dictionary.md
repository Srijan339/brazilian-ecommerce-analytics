# 3. KPI dictionary and DAX measure library

Reference values are for **delivered orders, all months** (dashboard defaults) and come from `reports/validation.json` and `reports/eda_summary.json`. Thresholds marked *proposed* are suggestions: Olist publishes no official targets.

The dashboard computes these in JavaScript (`dashboard/core.js`, `OL.kpis`). The DAX below expresses the same logic for a Power BI model built on `data/processed/` (relationships: `fact_orders[customer_unique_id]`, `fact_order_items[order_id] → fact_orders[order_id]`, `fact_payments[order_id] → fact_orders[order_id]`, `dim_date[date] → fact_orders[purchase_date]`).

## Base measures

```dax
-- Scope: delivered orders only (matches the dashboard default)
Delivered Orders Filter = fact_orders[order_status] = "delivered"

Product Sales = CALCULATE ( SUM ( fact_order_items[price] ), fact_orders[order_status] = "delivered" )
Freight = CALCULATE ( SUM ( fact_order_items[freight_value] ), fact_orders[order_status] = "delivered" )
Total Revenue = [Product Sales] + [Freight]
Total Orders = CALCULATE ( DISTINCTCOUNT ( fact_orders[order_id] ), fact_orders[order_status] = "delivered" )
Total Customers = CALCULATE ( DISTINCTCOUNT ( fact_orders[customer_unique_id] ), fact_orders[order_status] = "delivered" )
```

## Sales KPIs

| KPI | Definition / formula | Tables | Reference | Proposed target / warning | Significance |
|---|---|---|---|---|---|
| Total Revenue | Σ price + Σ freight, delivered orders | items, orders | R$15.42M | Trend ≥ 0% MoM / warn < −10% | Size of the business (GMV) |
| Total Orders | Distinct delivered order_id | orders | 96,478 | — | Volume |
| Average Order Value | Revenue ÷ orders | items, orders | R$159.83 (median R$105.28) | warn if −10% vs trailing 3-month | Basket value |
| Monthly Revenue Growth | Revenue(m) ÷ Revenue(m−1) − 1, full months only | items, orders, date | Aug 2018: −4.1% | > 0% / warn < −10% | Momentum |
| Revenue per Customer | Revenue ÷ unique customers | items, orders | R$165.17 | — | Customer value |

```dax
Average Order Value = DIVIDE ( [Total Revenue], [Total Orders] )
Revenue Prev Month = CALCULATE ( [Total Revenue], DATEADD ( dim_date[date], -1, MONTH ) )
Monthly Revenue Growth = DIVIDE ( [Total Revenue] - [Revenue Prev Month], [Revenue Prev Month] )
Revenue per Customer = DIVIDE ( [Total Revenue], [Total Customers] )
```

## Customer KPIs

| KPI | Definition | Reference | Proposed target | Note |
|---|---|---|---|---|
| Total Customers | Distinct `customer_unique_id` | 93,358 | — | Never count `customer_id` (one per order) |
| Repeat Customer Rate (customer level) | Customers with ≥ 2 orders ÷ customers | 3.0% | 5% / warn < 2% | "What share of people came back?" |
| Orders from Repeat Customers (order level) | Orders by those customers ÷ orders | 6.1% | — | "What share of volume is repeat business?" Always higher than the customer-level rate, because each repeat customer contributes at least 2 orders |
| Average Customer Value | Revenue ÷ customers | R$165.17 | — | Same as revenue per customer |
| Customer Distribution | Customers by state | SP 42% of orders | — | Concentration risk |
| Cohort Retention, month k | Customers whose first delivered order was in cohort month c and who placed another delivered order in month c + k, ÷ cohort size. Blank once c + k is after the last delivered purchase | Median month 1: 0.49% (`eda_summary.cohorts.month1_median`) | — | Full method in [07_cohort_methodology.md](07_cohort_methodology.md) |
| 90 / 180-Day Repeat Rate | Customers with a second delivered order within 90 / 180 days of the first, ÷ cohort size (cohorts with a complete window only) | Medians 2.32% / 3.15% (`cohorts.rate_90d_median`, `rate_180d_median`) | — | Cumulative, so not comparable with a single month cell |
| Days to Second Order | Days between the first and second delivered purchase dates | Median 43, cohorts observed ≥ 180 days (`cohorts.median_days_to_second`) | — | Not shown for cohorts with a shorter history (right-censoring) |

```dax
Customer Order Count = CALCULATE ( DISTINCTCOUNT ( fact_orders[order_id] ), fact_orders[order_status] = "delivered" )
Repeat Customers =
    COUNTROWS ( FILTER ( VALUES ( fact_orders[customer_unique_id] ), [Customer Order Count] >= 2 ) )
Repeat Customer Rate = DIVIDE ( [Repeat Customers], [Total Customers] )
Orders from Repeat Customers =
    DIVIDE (
        SUMX ( FILTER ( VALUES ( fact_orders[customer_unique_id] ), [Customer Order Count] >= 2 ), [Customer Order Count] ),
        [Total Orders] )
```

## Product KPIs

| KPI | Definition | Reference |
|---|---|---|
| Total Products Sold | Count of order-item rows (each row is one unit) | 110,197 |
| Best-Selling Categories | Rank categories by revenue (and units) | health_beauty R$1.41M; bed_bath_table most units (10,953) |
| Category Revenue Contribution | Category revenue ÷ total revenue | Top 10 = 62.4%; 18 categories reach 80% |

```dax
Products Sold = CALCULATE ( COUNTROWS ( fact_order_items ), fact_orders[order_status] = "delivered" )
Category Revenue Share = DIVIDE ( [Total Revenue], CALCULATE ( [Total Revenue], ALL ( dim_products[category] ) ) )
Category Rank = RANKX ( ALL ( dim_products[category] ), [Total Revenue] )
```

## Delivery KPIs

| KPI | Definition | Reference | Proposed target / warning |
|---|---|---|---|
| Average Delivery Time | Mean (delivered_customer − purchase) in days, delivered orders with a date | 12.56 days (median 10.2) | ≤ 10 d / warn > 15 d |
| On-Time Delivery Rate | Delivered on or before the estimated **day** | 93.2% | ≥ 95% / warn < 90% |
| Late Delivery Rate | 1 − on-time | 6.8% | ≤ 5% / warn > 10% |
| Average Delivery Delay | Mean days past estimate, late orders only | 11.3 days | ≤ 5 d |

```dax
Delivery Days = AVERAGEX ( FILTER ( fact_orders, NOT ISBLANK ( fact_orders[order_delivered_customer_date] ) && fact_orders[order_status] = "delivered" ),
    fact_orders[delivery_days] )
Late Orders = CALCULATE ( COUNTROWS ( fact_orders ), fact_orders[is_late] = 1 )
Measured Deliveries = CALCULATE ( COUNTROWS ( fact_orders ), NOT ISBLANK ( fact_orders[is_late] ) )
Late Delivery Rate = DIVIDE ( [Late Orders], [Measured Deliveries] )
On-Time Delivery Rate = 1 - [Late Delivery Rate]
Avg Delay When Late = CALCULATE ( AVERAGE ( fact_orders[delay_days] ), fact_orders[is_late] = 1 )
```

## Satisfaction KPIs

| KPI | Definition | Reference | Proposed target / warning |
|---|---|---|---|
| Average Review Score | Mean of the order-level score (latest review per order) | 4.16 | ≥ 4.3 / warn < 4.0 |
| Positive Review % | Score 4–5 ÷ reviewed orders | 78.9% | ≥ 80% |
| Negative Review % | Score 1–2 ÷ reviewed orders | 12.8% | ≤ 10% / warn > 15% |

```dax
Average Review Score = CALCULATE ( AVERAGE ( fact_orders[review_score] ), fact_orders[order_status] = "delivered" )
Reviewed Orders = CALCULATE ( COUNT ( fact_orders[review_score] ), fact_orders[order_status] = "delivered" )
Positive Review % = DIVIDE ( CALCULATE ( [Reviewed Orders], fact_orders[review_score] >= 4 ), [Reviewed Orders] )
Negative Review % = DIVIDE ( CALCULATE ( [Reviewed Orders], fact_orders[review_score] <= 2 ), [Reviewed Orders] )
```

## Payment KPIs

| KPI | Definition | Reference |
|---|---|---|
| Total Payment Value | Σ payment_value, delivered orders | R$15,422,461.77 |
| Average Payment Value | Payment value ÷ orders with a payment | R$159.86 |
| Payment Method Distribution | Value share by type | Credit card 78.5%, boleto 18.0%, voucher 2.2%, debit 1.4% |

```dax
Total Payment Value = CALCULATE ( SUM ( fact_payments[payment_value] ), fact_orders[order_status] = "delivered" )
Average Payment Value = DIVIDE ( [Total Payment Value], CALCULATE ( DISTINCTCOUNT ( fact_payments[order_id] ), fact_orders[order_status] = "delivered" ) )
Payment Method Share = DIVIDE ( [Total Payment Value], CALCULATE ( [Total Payment Value], ALL ( fact_payments[payment_type] ) ) )
```

## Validation methodology

Each KPI was computed twice, independently: in pandas (`src/pipeline.py`, `src/analysis.py`) and in the dashboard's JavaScript. Since round 3, `src/validate.py` recomputes the headline KPIs, the filtered slice and the cohort matrix a third time from the raw CSVs, and again from the shipped `docs/data/*.json`, and exits with an error on any difference from `reports/validation.json`. The two were compared for the default view and for a filtered slice (see [`05_qa_report.md`](05_qa_report.md)). Revenue never sums `payment_value` together with item values, and order-level averages are computed on `fact_orders` (one row per order), never on an item join.
