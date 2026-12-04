# Olist Marketplace Performance · Brazil 2016–2018

An interactive dashboard and analysis of 99,441 orders from Olist, a Brazilian online marketplace: what was sold, who bought it, how fast it arrived, and how customers rated it.

**Live dashboard:** https://srijan339.github.io/brazilian-ecommerce-analytics/

| Dark (default) | Light |
|---|---|
| ![Overview, dark theme](docs/screenshots/dark-overview.png) | ![Overview, light theme](docs/screenshots/light-overview.png) |
| ![Customers page with the cohort retention heatmap](docs/screenshots/dark-customers.png) | ![Delivery page](docs/screenshots/light-delivery.png) |

<p align="center"><img src="docs/screenshots/mobile-dark.png" width="260" alt="Phone, dark theme"> &nbsp; <img src="docs/screenshots/mobile-light.png" width="260" alt="Phone, light theme"></p>

## What is this useful for?

Olist connects small Brazilian shops to big online marketplaces. This dashboard puts the whole business on one page, so a manager can see what is working and where to act first, and drill into any month, product category or state.

**Who would use it**

* **Marketplace managers**: how sales are growing, which categories and regions matter most.
* **Operations and logistics**: where deliveries arrive late, and how far the promised dates are from reality.
* **Seller success teams**: which sellers are late far more often than others, and how that shows up in reviews.
* **Marketing and CRM**: how many customers come back, and when, to plan retention offers.

**Decisions it supports**: where to fix delivery first, which sellers to coach, whether retention offers are worth testing, and which categories to grow.

**Three example questions it answers**

1. *"Do late deliveries really hurt reviews?"* Yes, strongly: late orders average 2.27 stars against 4.29 for on-time orders.
2. *"Where should operations start?"* In SP and RJ: together they account for 50.7% of all late orders, even though AL has the worst late rate (21.4%).
3. *"Do customers come back?"* Rarely: 2.16% of customers ordered again on a different day.

## Key findings in plain English

* **About 7 in every 100 orders arrive late (6.8%), and those customers give about 2 stars less** (2.27★ vs 4.29★). Late orders are only 6.8% of deliveries but 32.5% of all 1–2★ reviews.
* **Most late orders are in the two biggest states.** SP and RJ hold 50.7% of all late orders. AL has the worst late rate (21.4%) but only 1.3% of late orders, so fixing SP and RJ helps far more customers.
* **Almost nobody comes back.** Only 2.16% of 93,358 customers placed a second order on a different day. Counting same-day orders gives 3.0%, but most of those are one shopping trip split into several orders, not a return visit.
* **A small group of sellers causes a tenth of late orders.** 52 sellers are late at least twice as often as average; they account for 11.0% of late seller-orders, and their customers rate them 3.81★ against 4.14★ for other sellers.
* **Sales grew fast, then levelled off.** Jan–Aug 2018 sales were 143% higher than a year earlier, then stayed flat at about R$1.0–1.1M a month.

## Metric glossary

Exact formulas, DAX equivalents and reference values are in [docs/03_kpi_dictionary.md](docs/03_kpi_dictionary.md).

| Metric | In one sentence | Why it matters |
|---|---|---|
| **GMV** (gross merchandise value) | Everything customers paid for the items and their shipping (item price + freight). | The size of the marketplace. It is not Olist's revenue, which is a commission the data does not include. |
| **AOV** (average order value) | GMV divided by the number of orders. | Shows whether customers buy bigger baskets over time or in some regions. |
| **Repeat customer rate** | Share of customers who ordered again on a different day from their first order. | The clearest signal of loyalty; same-day orders are excluded because they are usually one trip split into several orders. |
| **Cohort retention** | Of the customers who first bought in a given month, the share who bought again 1, 2, … 12 months later. | Shows whether loyalty improves for newer customers and how fast customers drop away. |
| **On-time rate** | Share of delivered orders that arrived on or before the promised day. | Customers judge the marketplace on whether the promise was kept. |
| **Late rate** | Share of delivered orders that arrived after the promised day (1 minus the on-time rate). | The biggest driver of bad reviews in this data. |
| **Review score** | Average of the 1–5 star rating customers give after delivery. | The customer's own verdict, and a warning sign for churn. |

---

## Dataset

[Brazilian E-Commerce Public Dataset by Olist](https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce) (Kaggle, CC BY-NC-SA 4.0): 9 related tables (orders, items, payments, reviews, customers, sellers, products, a category translation table and zip-code geolocation), from 2016-09-04 to 2018-10-17 by purchase date. Exact row counts are under [Benchmarks](#benchmarks); the data dictionary is in [docs/01](docs/01_data_understanding.md).

## Method

**Raw CSVs → cleaning and star schema → independent validation → interactive dashboard.**

1. **Profile and clean** (`src/pipeline.py`): quality issues logged in `reports/data_quality.json`; geolocation de-duplicated to one row per zip prefix; outliers flagged, not dropped ([docs/02](docs/02_cleaning_and_model.md)).
2. **Star schema** with every fact at its own grain (orders, items, payments, reviews), so totals are never double counted.
3. **Reference numbers** (`src/analysis.py` → `reports/eda_summary.json`, `reports/validation.json`).
4. **Independent validation** (`src/validate.py`): the same figures are recomputed three other ways and compared (see [How correctness is proven](#how-correctness-is-proven)).
5. **Dashboard** (`dashboard/*`, D3.js): recomputes every KPI in the browser from order- and item-level data under any filter combination.

## Findings

* **GMV R$15.42M** from 96,478 delivered orders; average order value **R$159.83**. Jan–Aug 2018 GMV was +143% on Jan–Aug 2017; Nov 2017 (Black Friday) was the peak month.
* **Delivery**: 12.6 days on average against a promised 23.7 days, yet 6.8% still arrive late. Late orders average 2.27★ vs 4.29★ on time [association, not proven cause].
* **Where late orders are**: SP 27.9% and RJ 22.9% of all late orders (50.7% together); AL has the highest late rate among states with 100+ orders, 21.4%, on 397 orders.
* **Split-checkout discovery**: 28.1% of customers with 2+ orders placed every extra order on the same day as the first, and 68.2% of same-month second orders came within an hour. These are split baskets, not loyalty, so the repeat-customer rate is reported as **2.16%** (different day) rather than 3.00% (any second order). See [docs/07](docs/07_cohort_methodology.md).
* **Cohorts**: no monthly cohort retains more than 0.72% of customers in any later month; the median different-day second order comes 106 days after the first.
* **Sellers**: 52 of the 627 sellers with 30+ orders are late at least twice as often as average → 11.0% of late seller-orders, 3.81★ vs 4.14★. Re-ranked on single-seller orders only, 51 of the 52 still qualify. The top 10% of sellers earn 66.3% of GMV.
* **Shopping times**: a plateau from 10:00 to 22:00 (about 6.3% of orders per hour); Monday busiest, Saturday quietest; weekends 23% of orders.

Evidence, hypotheses and recommendations: [docs/04_insights.md](docs/04_insights.md). What the data cannot show: [docs/08_limitations.md](docs/08_limitations.md).

## Features

* **Six pages**: Overview · Sales · Customers · Products & sellers · Delivery · Reviews.
* **Executive Overview**: a headline finding, six KPIs and three findings cards (observation → metric → implication → action → caveat), all recomputed under the current filters.
* **Customer cohort retention** heatmap with 90/180-day repeat rates and right-censoring handled explicitly.
* **Filters** (month range, category, customer state, order status) and **cross-filtering**: click a bar, table row, state tile or a state on the Brazil map to filter every page.
* **Brazil choropleth** built from the dataset's own zip-code coordinates (`src/build_geo.py`), no external GeoJSON.
* **Export CSV** on every chart, with business column names ("GMV (item price + freight)") and the filters in the file name.
* **Accessible**: everything works from the keyboard (Enter/Space to filter, arrow keys in heatmaps), every chart is described by its caption, the headline card meets WCAG AA contrast, and motion is switched off for `prefers-reduced-motion`.
* **Light/dark theme**, responsive down to phone width, and a **print** layout (always light, each page starting on a new A4 sheet).

## Benchmarks

Measured with `python src/benchmark.py` → [`reports/benchmark.json`](reports/benchmark.json). **This is an analytics project: nothing is trained and there is no machine-learning model.** "Performance" here means data scale, run time and how much checking backs the numbers.

**Machine:** 12th Gen Intel(R) Core(TM) i7-12700H (20 logical cores), 15.7 GB RAM, Windows 11, Python `3.13.7`, pandas `2.2.3`, Node `24.8.0`; measured 2026-12-04.

**Data scale**

| Raw table (Kaggle CSV) | Rows |
|---|---:|
| `olist_customers_dataset.csv` | 99,441 |
| `olist_geolocation_dataset.csv` | 1,000,163 |
| `olist_order_items_dataset.csv` | 112,650 |
| `olist_order_payments_dataset.csv` | 103,886 |
| `olist_order_reviews_dataset.csv` | 99,224 |
| `olist_orders_dataset.csv` | 99,441 |
| `olist_products_dataset.csv` | 32,951 |
| `olist_sellers_dataset.csv` | 3,095 |
| `product_category_name_translation.csv` | 71 |
| **Total raw rows** | **1,550,922** |

| Cleaned star schema | Rows |
|---|---:|
| `fact_order_items` (fact) | 112,650 |
| `fact_orders` (fact) | 99,441 |
| `fact_payments` (fact) | 103,886 |
| `fact_reviews` (fact) | 99,224 |
| `dim_category` (dimension) | 73 |
| `dim_customers` (dimension) | 99,441 |
| `dim_date` (dimension) | 800 |
| `dim_geography` (dimension) | 19,010 |
| `dim_products` (dimension) | 32,951 |
| `dim_sellers` (dimension) | 3,095 |
| **Total rows after cleaning** | **570,571** |

Orders placed 2016-09-04 to 2018-10-17: 99,441 orders from 96,096 unique customers in 27 states, 3,095 sellers, 32,951 products in 74 categories. The cleaned model is smaller than the raw files mainly because the 1,000,163 geolocation rows collapse to one row per zip prefix (19,010).

**Pipeline run time** (wall clock, each script as its own process, median of 3 runs)

| Step | Median | Runs |
|---|---:|---|
| `pipeline.py`: clean raw CSVs, build the star schema and extracts | 36.35 s | 38.29 / 36.35 / 23.93 s |
| `analysis.py`: findings and KPIs → `eda_summary.json` | 4.48 s | 4.8 / 4.48 / 4.31 s |
| `build_docs.py`: build the GitHub Pages site | 4.7 s | 4.7 / 4.74 / 4.69 s |
| `validate.py`: independent recomputation from the raw CSVs | 27.55 s | 66.18 / 27.55 / 27.28 s |
| **End to end** (sum of medians) | **73.08 s** | |

Run times on a laptop vary by tens of percent between runs (see the spread); the first `validate.py` run includes a cold disk cache.

**Dashboard**

| File the site loads | Raw | gzip |
|---|---:|---:|
| `index.html` | 34.0 KB | 6.9 KB |
| `app.js` | 91.1 KB | 26.9 KB |
| `styles.css` | 42.8 KB | 9.1 KB |
| `data/brazil_states.json` | 30.7 KB | 7.2 KB |
| `data/eda_summary.json` | 5.2 KB | 2.2 KB |
| `data/items.json` | 3.04 MB | 904.6 KB |
| `data/orders.json` | 6.86 MB | 1.37 MB |
| **Total** | **10.11 MB** | **2.33 MB** |

MB = 10⁶ bytes. d3 and the web fonts load from CDNs and are not counted; GitHub Pages serves the files gzip-compressed.

| Browser timing (headless Edge `158`, `1440x900`, cache disabled, local server) | Median | Measurements |
|---|---:|---|
| First chart drawn | 597 ms | 5 loads: 865, 571, 597, 572, 602 |
| Fully loaded (every chart drawn) | 598 ms | 865, 579, 598, 573, 603 |
| Redraw after a filter change | 71 ms | 12 changes: 92, 65, 46, 55, 78, 133, 85, 63, 47, 47, 76, 115 |

Load times are from localhost, so they exclude network transfer; over the internet, downloading the gzip payload adds to them.

**Validation**

| Source | Checks passed |
|---|---:|
| config: cohort settings in validation.json vs eda_summary.json | 6 of 6 |
| raw: recomputed from the 9 raw Kaggle CSVs with separate pandas code and plain loops | 427 of 427 |
| extract: recomputed from the JSON files the website ships (docs/data) | 377 of 377 |
| engine: numbers exported from the dashboard's own JavaScript in headless Edge | 419 of 419 |
| docs: every figure in the README and docs matches a value in `reports/*.json` | 1 of 1 |
| **Total** | **1230 of 1230** |

Mutation test: 17 known errors planted one at a time, 17 caught. Docs check: 419 figures traced.

## How correctness is proven

* **Three independent recomputations.** `src/validate.py` recomputes the headline KPIs, the filtered slice (bed_bath_table × SP × 2017), the overview findings, the seller analysis and both cohort matrices from (1) the **raw Kaggle CSVs**, with separate pandas code and plain Python loops, and (2) the **JSON files the website ships**. With an export from the browser it also checks (3) the **dashboard's own JavaScript engine**. Every value must equal `reports/validation.json`.
* **One command for the browser check**: `node src/screenshots.mjs --engine` serves the site, loads it in headless Edge/Chrome, exports the engine's numbers and runs the comparison.
* **Mutation tests**: `python src/validate.py --mutation-test` plants known errors (an order too many, a cohort cell filled in where data is censored, a wrong worst state, a changed setting …) one at a time; each must be caught.
* **Docs match the data**: every figure in this README and in `docs/` (except the dated QA log) must equal a value in `reports/*.json`, or `validate.py` fails.
* Test log and defect history: [docs/05_qa_report.md](docs/05_qa_report.md).

## Repository structure

```
├── src/
│   ├── pipeline.py          # profile → clean → star schema → dashboard extracts → validation.json
│   ├── analysis.py          # EDA, cohorts, findings → reports/eda_summary.json, validation.json
│   ├── build_geo.py         # Brazil state shapes from zip-code centroids
│   ├── build_docs.py        # assembles the GitHub Pages site in docs/
│   ├── validate.py          # independent re-check, mutation tests, docs-vs-JSON check
│   ├── benchmark.py         # measured benchmarks → reports/benchmark.json
│   ├── benchmark_web.mjs    # browser load and redraw timings (headless Edge/Chrome)
│   ├── screenshots.mjs      # docs/screenshots/*.png and the --engine check
│   └── web/                 # runtime.js + shell.css (Pages-only shell)
├── dashboard/               # shared dashboard engine (core.js, pages.js, extras.js), page.html, styles, data/
├── docs/                    # GitHub Pages root (index.html, app.js, styles.css, data/ are generated)
│   ├── 01…08_*.md           # project documents
│   └── screenshots/
├── reports/                 # data_quality.json, eda_summary.json, validation.json, benchmark.json
├── data/raw/                # put the Kaggle CSVs here (git-ignored)
└── requirements.txt         # pandas, numpy
```

## Run, rebuild, deploy

**Run** (the data is fetched over HTTP, so serve the folder rather than opening the file):

```bash
python -m http.server 8000 --directory docs        # open http://localhost:8000
```

**Rebuild** (Python 3 with pandas and NumPy; Node 22+ and Edge or Chrome for the browser steps):

```bash
pip install -r requirements.txt
# download the Kaggle CSVs into data/raw/ (see data/raw/README.md)
python src/pipeline.py          # clean, model → data/processed, dashboard/data, reports/
python src/analysis.py          # reference numbers
python src/build_geo.py         # state shapes
python src/build_docs.py        # regenerate the site in docs/
python src/validate.py          # independent re-check + docs-vs-JSON check
node src/screenshots.mjs --engine   # the same check, including the browser engine
python src/benchmark.py         # optional: re-measure benchmarks
```

Edit the sources (`dashboard/*`, `src/*`), never the generated files in `docs/`.

**Deploy**: push with the generated `docs/` folder, then **Settings → Pages → Deploy from a branch → `main` / `/docs`**. `docs/.nojekyll` stops GitHub from running Jekyll.

## Limitations

GMV is not profit (no commission or cost data); repeat buying is inferred from timestamps; lateness is recorded per order, not per seller; review links to delivery are associations, not proven causes; the last months of 2018 are right-censored. Details, and what a profitability analysis would need: [docs/08_limitations.md](docs/08_limitations.md).

## Documents

[01 Data understanding](docs/01_data_understanding.md) · [02 Cleaning and model](docs/02_cleaning_and_model.md) · [03 KPI dictionary and DAX](docs/03_kpi_dictionary.md) · [04 Insights](docs/04_insights.md) · [05 QA report](docs/05_qa_report.md) · [06 Portfolio and interview](docs/06_portfolio_and_interview.md) · [07 Cohort methodology](docs/07_cohort_methodology.md) · [08 Limitations](docs/08_limitations.md)

## License and data attribution

Code: [MIT](LICENSE). Data: [Brazilian E-Commerce Public Dataset by Olist](https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce), **CC BY-NC-SA 4.0**. Raw files are not committed. `dashboard/data/` and `docs/data/` contain derived extracts with customer and seller ids replaced by integers, shared under the same license.
