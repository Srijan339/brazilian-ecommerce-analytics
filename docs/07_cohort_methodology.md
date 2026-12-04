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
| Days to second order | Days between the purchase dates of the first and second delivered orders. The panel shows the median per cohort, only for cohorts observed for at least 180 days (see 7.2). |
| Purchase date | The date part of `order_purchase_timestamp`. The dashboard extract carries it as `dy`, days since the 1st of the first purchase month. |

## 7.2 Observation window and right-censoring

The data ends with the last **delivered** purchase on **29 Aug 2018** [`cohorts.end_date`]. Purchases run on to October 2018, but almost none of those later orders reached "delivered" before the snapshot. Counting them would make Sep–Oct 2018 look like zero retention.

* A month cell is **blank** (not 0%) when cohort month + k is after August 2018. We cannot see that month, so we do not report a value for it.
* A 90-day or 180-day rate is **blank** when the last day of the cohort month plus the window falls after 29 Aug 2018. Some customers in that cohort have not yet been observed for the full window.
* The **median days to second order** is shown as **—** for any cohort observed for fewer than 180 days (the last day of the cohort month plus 180 days falls after 29 Aug 2018). In those cohorts only short gaps can be seen yet, so the median would be **biased low**: before this rule, the last cohorts showed medians of 2 days. The overall median quoted in 7.4 pools only the cohorts that meet the rule.
* August 2018 itself is only partly observed. Orders placed late in the month that were still in transit at the snapshot are missing, so the last diagonal of the matrix may be slightly understated.

## 7.3 Greyed-out cohorts

Rows are greyed out when the cohort has **fewer than 300 customers** or starts **before January 2017**, i.e. Sep–Dec 2016, the platform's launch period, when the data holds very few orders. Three cohorts meet these rules: Sep 2016, Oct 2016 and Dec 2016 [`cohorts.greyed`]. Nov 2016 has no delivered first orders, so it has no row. Grey rows are still shown, but their percentages rest on 1 to 262 customers, so do not compare them with the other cohorts.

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
| Median days to the second order (cohorts observed ≥ 180 days, pooled) | 43 | `cohorts.median_days_to_second` |
| Share of second orders placed in the same calendar month as the first | 41.7% | `cohorts.second_same_month_share` |
| … of those M0 second orders, placed on the same day as the first | 71.0% | `cohorts.m0_second_same_day_share` |
| … of those M0 second orders, placed within 1 hour of the first | 68.2% | `cohorts.m0_second_within_1h_share` |
| All second orders placed on the same day as the first | 29.6% | `cohorts.second_same_day_share` |
| Repeat-customer rate, any second order | 3.0% | `customers.repeat_rate` |
| Repeat-customer rate, second order on a different day | 2.16% | `customers.repeat_rate_distinct_days` |

**The finding is low repeat buying, not a retention curve that decays.** In every cohort, under 1% of customers return in any single later month. That fits the overall repeat-customer rate of 3.0% [`customers.repeat_rate`]. Many second orders come within weeks of the first, and a large share fall in the same month. Most same-month repeats are not returns at all: about seven in ten come on the same day as the first order, and most of those within an hour. These look like split checkouts (a second basket, a different seller, a forgotten item) rather than a customer coming back. Counting a repeat only when the second order is on a different day lowers the repeat-customer rate from 3.0% to 2.16%. The M0 column is kept, but read it as mostly checkout behaviour, not retention.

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

`src/validate.py` compares, for every cohort: size, all 13 month counts (blank cells must be blank), 90-day and 180-day counts, the number of second orders, the median days (blank where the 180-day rule applies) and whether the row is greyed. It does this for all states and for SP, and it exits with an error on any mismatch. Run with `--engine FILE`, it also checks numbers exported from the dashboard in a browser. The results of each run are logged in [`05_qa_report.md`](05_qa_report.md).

**Settings are defined once**, in `COHORT_CONFIG` in `src/analysis.py`: 12 months, a minimum cohort of 300, grey before January 2017, 90/180-day windows, the 180-day rule for medians and the 2% colour cap. They are written to `reports/eda_summary.json` (`cohort_config`), and `src/build_docs.py` ships that file as `docs/data/eda_summary.json`. The dashboard reads the settings from there, and so do `src/validate.py` and the legend under the chart. `validate.py` also checks that the copy in `validation.json` matches, and compares the greyed flag of every row.

**Browser check in one command:** `node src/screenshots.mjs --engine` serves `docs/` on port 8767, loads it in headless Edge/Chrome, exports the dashboard's own numbers, and runs `python src/validate.py --engine` on them.
