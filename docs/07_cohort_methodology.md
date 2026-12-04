# 7. Customer cohort methodology

This document explains how the **Customer cohort retention** heatmap on the Customers page is built, how it is validated, and what it can and cannot tell you.

Figures quoted here come from `reports/eda_summary.json` (key `cohorts`) and the reference matrix in `reports/validation.json` (key `cohorts`). Both are written by `src/analysis.py`. The key for each figure is shown in brackets.

## 7.1 Definitions

| Term | Rule |
|---|---|
| Customer | `customer_unique_id`. The raw `customer_id` is one per order, so it cannot be used to see repeat purchases. |
| Order counted | **Delivered** orders only (`order_status = delivered`). Canceled, unavailable and in-transit orders neither start a cohort nor count as a return. |
| Cohort | The purchase month of a customer's **first delivered order**. |
| Month k | Calendar months after the cohort month: an order in March for a January cohort is month 2. |
| Retention cell (M1–M12) | Customers in the cohort with **at least one more delivered order** in month k, divided by cohort size. A customer counts once per cell, however many orders they placed that month. |
| M0 | Customers with a **second** delivered order in the cohort month itself. It has its own column because most of these are same-day split checkouts, not returns (see 7.5). The tooltip shows the same-day share per cohort. |
| Second order | The first later delivered order placed on a **different purchase day** from the first order. Same-day orders do not count (see 7.5). |
| 90-day / 180-day repeat rate | Customers whose second order (different-day rule) came within 90 or 180 days of the first, divided by cohort size. This is cumulative, unlike the month cells. |
| Days to second order | Days between the purchase dates of the first order and the second order (different-day rule, so at least 1). The panel shows the median per cohort, only for cohorts observed for at least 180 days (see 7.2). |
| Purchase date | The date part of `order_purchase_timestamp`. The dashboard extract carries it as `dy`, days since the 1st of the first purchase month. |

## 7.2 Observation window and right-censoring

The data ends with the last **delivered** purchase on **29 Aug 2018** [`cohorts.end_date`]. Purchases run on to October 2018, but almost none of those later orders reached "delivered" before the snapshot. Counting them would make Sep–Oct 2018 look like zero retention.

* A month cell is **blank** (not 0%) when cohort month + k is after August 2018. We cannot see that month, so we do not report a value for it.
* A 90-day or 180-day rate is **blank** when the last day of the cohort month plus the window falls after 29 Aug 2018. Some customers in that cohort have not yet been observed for the full window.
* The **median days to second order** is shown as **—** for any cohort observed for fewer than 180 days (the last day of the cohort month plus 180 days falls after 29 Aug 2018). In those cohorts only short gaps can be seen yet, so the median would be **biased low**: before this rule, the last cohorts showed medians of 2 days. The overall median quoted in 7.4 pools only the cohorts that meet the rule.
* August 2018 itself is only partly observed. Orders placed late in the month that were still in transit at the snapshot are missing, so the last diagonal of the matrix may be slightly understated.

## 7.3 Greyed-out cohorts

Rows are greyed out when the cohort has **fewer than 300 customers** or starts **before January 2017**, i.e. Sep–Dec 2016, the platform's launch period, when the data holds very few orders. Three cohorts meet these rules: Sep 2016, Oct 2016 and Dec 2016 [`cohorts.greyed`]. Nov 2016 has no delivered first orders, so it has no row. Grey rows are still shown, but their percentages rest on fewer than 300 customers each, so do not compare them with the other cohorts.

## 7.4 What the matrix shows

| Measure (cohorts that are not greyed) | Value | Source |
|---|---:|---|
| Cohorts in the matrix | 23 | `cohorts.cohorts` |
| Median month-1 retention | 0.49% | `cohorts.month1_median` |
| Mean month-1 retention | 0.48% | `cohorts.month1_mean` |
| Highest cell from M1 onward | 0.72% | `cohorts.max_cell_k1_plus` |
| Median M0 (second order in the first month) | 1.30% | `cohorts.month0_median` |
| Median 90-day repeat rate (2nd order on a different day) | 1.31% | `cohorts.rate_90d_median` |
| Median 180-day repeat rate (2nd order on a different day) | 1.88% | `cohorts.rate_180d_median` |
| Customers with a different-day second order (all cohorts) | 2,015 | `cohorts.second_orders` |
| Median days to that second order (cohorts observed ≥ 180 days, pooled) | 106 | `cohorts.median_days_to_second` |
| Different-day second orders placed in the first-order month | 17.3% | `cohorts.second_same_month_share` |

**The finding is low repeat buying, not a retention curve that decays.** In every cohort, under 1% of customers return in any single later month. That fits the overall repeat-customer rate of 2.16% [`customers.repeat_rate_distinct_days`]. Many second orders come within weeks of the first, and a large share fall in the same month. Most same-month repeats are not returns: see 7.5. With them excluded, a typical returning customer comes back after about three and a half months.

**What the data cannot show:**

* **Missing future orders do not prove churn.** We only see Olist marketplace orders in this dataset. A customer who buys the same product elsewhere, or from the same seller through another channel, looks identical to one who left.
* `customer_unique_id` is Olist's de-duplication of customers. If one person used two identities, their repeat purchase is counted as a new customer, which understates retention.
* The data has no marketing, discount or acquisition-channel fields, so the matrix cannot explain *why* repeat rates differ between cohorts. For example, the Nov 2017 cohort includes Black Friday buyers, but nothing in the data identifies them.

## 7.5 Split checkouts and the repeat definition

**Rule change (round 3).** A second order placed on the same purchase day as the first no longer counts as a repeat purchase. This applies to the repeat-customer rate, the order-level repeat share, the cohort 90/180-day rates and days to second order. The M0 column still counts any second order in the cohort month, and its tooltip and the legend give the same-day share. The old figures stay on the dashboard as a secondary "incl. same-day orders" line.

**Why:**

| Measure (all delivered orders) | Value | Source |
|---|---:|---|
| Customers with any second delivered order | 2,801 | `cohorts.second_orders_any` |
| Second orders in the same calendar month as the first | 41.7% (1,168 customers) | `cohorts.second_any_same_month_share`, `cohorts.m0_repeaters` |
| … of those, placed on the same day as the first | 71.0% | `cohorts.m0_second_same_day_share` |
| … of those, placed within 1 hour of the first | 68.2% | `cohorts.m0_second_within_1h_share` |
| All second orders placed on the same day | 29.6% | `cohorts.second_same_day_share` |
| All second orders placed within 1 hour | 28.5% | `cohorts.second_within_1h_share` |
| Customers with 2+ orders whose extra orders were all same-day | 28.1% | `validation.overview_findings.same_day_only_share` |
| Repeat-customer rate, any 2+ orders (old, secondary) | 3.00% | `customers.repeat_rate_any_order` |
| Repeat-customer rate, 2+ different days (new, primary) | 2.16% | `customers.repeat_rate_distinct_days` |
| Orders from repeat customers, old → new | 6.14% → 4.48% | `customers.orders_from_repeat_any_order`, `orders_from_repeat_distinct_days` |

A second order within an hour of the first looks like one shopping session split into several orders: another basket, another seller, or an item that was forgotten. It does not look like a customer coming back. **Caveat:** order timestamps cannot prove intent. Some same-day orders may be genuine return visits, so the true repeat rate lies between the two figures, and the dashboard shows both.

## 7.6 Filters

The heatmap follows the **Customer state** filter only. With a state selected, it keeps customers whose **first delivered order** went to that state, and follows all their later delivered orders. The month range, category and order-status filters are ignored, and a note on the panel says so. A cohort needs each customer's full history: limiting it to a month range would cut off their later orders, and a category filter would turn "came back" into "came back for the same category". The status scope is fixed to delivered by definition.

## 7.7 Implementation and validation

| Step | Where |
|---|---|
| Reference matrix (pandas `groupby`), all states and SP | `src/analysis.py` → `cohort_matrix()` → `reports/validation.json` `cohorts.all_states` / `cohorts.state_SP` |
| Summary figures | `src/analysis.py` → `reports/eda_summary.json` `cohorts` |
| Dashboard (JavaScript, row loop over the extract) | `dashboard/core.js` → `OL.cohorts()`; drawn by `dashboard/extras.js` (`c-cohort`) |
| Independent re-check (plain Python loop, from the **raw** Kaggle CSVs and from the shipped `docs/data/*.json`) | `src/validate.py` |

`src/validate.py` compares, for every cohort: size, all 13 month counts (blank cells must be blank), 90-day and 180-day counts, the number of second orders, the median days (blank where the 180-day rule applies) and whether the row is greyed, plus the M0 same-day-only count. It does this for all states and for SP, and it exits with an error on any mismatch. Run with `--engine FILE`, it also checks numbers exported from the dashboard in a browser. The results of each run are logged in [`05_qa_report.md`](05_qa_report.md).

**Settings are defined once**, in `COHORT_CONFIG` in `src/analysis.py`: 12 months, a minimum cohort of 300, grey before January 2017, 90/180-day windows, the 180-day rule for medians and the 2% colour cap. They are written to `reports/eda_summary.json` (`cohort_config`), and `src/build_docs.py` ships that file as `docs/data/eda_summary.json`. The dashboard reads the settings from there, and so do `src/validate.py` and the legend under the chart. `validate.py` also checks that the copy in `validation.json` matches, and compares the greyed flag of every row.

**Browser check in one command:** `node src/screenshots.mjs --engine` serves `docs/` on port 8767, loads it in headless Edge/Chrome, exports the dashboard's own numbers, and runs `python src/validate.py --engine` on them.
