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
| M0 | Customers with a **second** delivered order in the cohort month itself. It has its own column because same-month repeats behave differently from returns in later months (see 7.4). |
| 90-day / 180-day repeat rate | Customers whose second delivered order came within 90 or 180 days of the first (purchase dates), divided by cohort size. This is cumulative, unlike the month cells. |
| Days to second order | Days between the purchase dates of the first and second delivered orders. The panel shows the median per cohort. |
| Purchase date | The date part of `order_purchase_timestamp`. The dashboard extract carries it as `dy`, days since the 1st of the first purchase month. |

## 7.2 Observation window and right-censoring

The data ends with the last **delivered** purchase on **29 Aug 2018** [`cohorts.end_date`]. Purchases run on to October 2018, but almost none of those later orders reached "delivered" before the snapshot. Counting them would make Sep–Oct 2018 look like zero retention.

* A month cell is **blank** (not 0%) when cohort month + k is after August 2018. We cannot see that month, so we do not report a value for it.
* A 90-day or 180-day rate is **blank** when the last day of the cohort month plus the window falls after 29 Aug 2018. Some customers in that cohort have not yet been observed for the full window.
* The **median days to second order** is shown for every cohort with at least one second order. For cohorts whose 180-day window is incomplete it is marked `*`: only short gaps can be observed so far, so the median is **biased low**. The very short medians of the last cohorts (a few days) reflect this, not a change in behaviour.
* August 2018 itself is only partly observed. Orders placed late in the month that were still in transit at the snapshot are missing, so the last diagonal of the matrix may be slightly understated.

## 7.3 Greyed-out cohorts

Rows are greyed out when the cohort has **fewer than 300 customers** or falls in **Sep–Dec 2016**, the platform's launch period, when the data holds very few orders. Three cohorts meet these rules: Sep 2016, Oct 2016 and Dec 2016 [`cohorts.greyed`]. Nov 2016 has no delivered first orders, so it has no row. Grey rows are still shown, but their percentages rest on 1 to 262 customers, so do not compare them with the other cohorts.

## 7.4 What the matrix shows

| Measure (cohorts that are not greyed) | Value | Source |
|---|---:|---|
| Cohorts in the matrix | 23 | `cohorts.cohorts` |
| Median month-1 retention | 0.49% | `cohorts.month1_median` |
| Mean month-1 retention | 0.48% | `cohorts.month1_mean` |
| Highest cell from M1 onward | 0.72% | `cohorts.max_cell_k1_plus` |
| Median M0 (second order in the first month) | 1.30% | `cohorts.month0_median` |
| Median 90-day repeat rate | 2.32% | `cohorts.rate_90d_median` |
| Median 180-day repeat rate | 3.15% | `cohorts.rate_180d_median` |
| Customers with a second delivered order (all cohorts) | 2,801 | `cohorts.second_orders` |
| Median days to the second order (all cohorts) | 29 | `cohorts.median_days_to_second` |
| Share of second orders placed in the same calendar month as the first | 41.7% | `cohorts.second_same_month_share` |

**The finding is low repeat buying, not a retention curve that decays.** In every cohort, under 1% of customers return in any single later month. That fits the overall repeat-customer rate of 3.0% [`customers.repeat_rate`]. Many second orders come within weeks of the first, and a large share fall in the same month. That pattern looks more like split baskets or a quick follow-up purchase than loyalty built over time.

**What the data cannot show:**

* **Missing future orders do not prove churn.** We only see Olist marketplace orders in this dataset. A customer who buys the same product elsewhere, or from the same seller through another channel, looks identical to one who left.
* `customer_unique_id` is Olist's de-duplication of customers. If one person used two identities, their repeat purchase is counted as a new customer, which understates retention.
* The data has no marketing, discount or acquisition-channel fields, so the matrix cannot explain *why* repeat rates differ between cohorts. For example, the Nov 2017 cohort includes Black Friday buyers, but nothing in the data identifies them.

## 7.5 Filters

The heatmap follows the **Customer state** filter only. With a state selected, it keeps customers whose **first delivered order** went to that state, and follows all their later delivered orders. The month range, category and order-status filters are ignored, and a note on the panel says so. A cohort needs each customer's full history: limiting it to a month range would cut off their later orders, and a category filter would turn "came back" into "came back for the same category". The status scope is fixed to delivered by definition.

## 7.6 Implementation and validation

| Step | Where |
|---|---|
| Reference matrix (pandas `groupby`), all states and SP | `src/analysis.py` → `cohort_matrix()` → `reports/validation.json` `cohorts.all_states` / `cohorts.state_SP` |
| Summary figures | `src/analysis.py` → `reports/eda_summary.json` `cohorts` |
| Dashboard (JavaScript, row loop over the extract) | `dashboard/core.js` → `OL.cohorts()`; drawn by `dashboard/extras.js` (`c-cohort`) |
| Independent re-check (plain Python loop, from the **raw** Kaggle CSVs and from the shipped `docs/data/*.json`) | `src/validate.py` |

`src/validate.py` compares, for every cohort: size, all 13 month counts (blank cells must be blank), 90-day and 180-day counts, the number of second orders and the median days. It does this for all states and for SP, and it exits with an error on any mismatch. Run with `--engine FILE`, it also checks numbers exported from the dashboard in a browser. The results of each run are logged in [`05_qa_report.md`](05_qa_report.md).

Thresholds live in one place per implementation: `MAX_K`, `MIN_COHORT` and `WINDOWS` in `src/analysis.py`, and `OL.COHORT` in `dashboard/core.js`. `src/validate.py` fails if the two disagree on any cell.
