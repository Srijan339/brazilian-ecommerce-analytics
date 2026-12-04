# Brazilian E-Commerce Analytics Dashboard

An end-to-end analytics project on the **Olist Brazilian E-Commerce dataset** (99,441 orders, 2016–2018). It covers data profiling, cleaning into a star schema, EDA, and a KPI framework with DAX equivalents. The result is an **interactive, fully cross-filtered 6-page dashboard** whose numbers are validated against an independent pandas calculation.

**Live demo:** https://srijan339.github.io/brazilian-ecommerce-analytics/

<!-- Screenshots: regenerate with `node src/screenshots.mjs` (see "Rebuild the data") -->
| Dark (default) | Light |
|---|---|
| ![Dashboard, dark mode](docs/screenshots/dark-overview.png) | ![Dashboard, light mode](docs/screenshots/light-overview.png) |
| ![Customers tab with Brazil map](docs/screenshots/dark-customers.png) | ![Delivery tab](docs/screenshots/light-delivery.png) |

<p align="center"><img src="docs/screenshots/mobile-dark.png" width="260" alt="Mobile, dark"> &nbsp; <img src="docs/screenshots/mobile-light.png" width="260" alt="Mobile, light"></p>

## Project summary

Olist connects small Brazilian merchants to large marketplaces. Management needs one place to see how sales, customers, products, delivery and satisfaction are performing, and where the biggest levers are. This project:

1. profiles 9 raw tables and fixes 11 categories of data-quality issues;
2. models a star schema (4 facts, 6 dimensions) that keeps every fact at its own grain, so nothing is double counted;
3. defines 20+ KPIs with explicit rules (GMV = item price + freight; customers = `customer_unique_id`; a repeat customer orders on 2+ different days);
4. ships a dashboard that recomputes every KPI in the browser from order- and item-level data under any filter combination.

## Key insights

| | |
|---|---|
| GMV (item price + freight) | **R$15.42M** from **96,478** delivered orders, AOV **R$159.83**. GMV is what customers paid; Olist's own revenue is its commission, which the data does not contain |
| Growth | Jan–Aug 2018 GMV **+143%** vs Jan–Aug 2017, then flat at about R$1.0–1.1M a month through 2018 |
| Delivery | **12.6 days** on average against a **23.7-day** promise; **6.8%** arrive late |
| Late = sad reviews | **2.27★** for late orders vs **4.29★** on time; late orders make up 32.5% of all 1–2★ reviews |
| Retention | Only **2.16%** of 93,358 customers came back on a different day (3.0% counting same-day orders, most of which are split checkouts). No monthly cohort retains more than 0.72% in any later month |
| Concentration | SP = 42% of orders; the top 10% of sellers earn 66% of GMV; the top 10 categories make up 62% |
| When people shop | A flat plateau from 10:00 to 22:00 (about 6% of orders per hour) and almost nothing from 02:00 to 07:00. Monday is the busiest day and Saturday the quietest; weekends are 23% of orders |

Evidence, hypotheses and recommendations: [docs/04_insights.md](docs/04_insights.md).

## Features

* **Six pages**: Overview · Sales · Customers · Products & sellers · Delivery · Reviews.
* **Executive Overview**: a headline finding (late vs on-time reviews), six KPIs and three findings cards (observation → metric → implication → action → caveat): split checkouts, where late orders are (volume vs worst rate), and sellers late at 2× the average. Every number is recomputed under the current filters.
* **Customer cohort retention** heatmap: monthly cohorts × months 0–12, with 90/180-day repeat rates and right-censoring handled explicitly ([docs/07](docs/07_cohort_methodology.md)).
* **Filters**: month range, product category, customer state, order-status scope. Active filters glow and appear as removable chips.
* **Cross-filtering**: clicking a category bar, table row, state tile or **state on the Brazil map** filters every chart on every page.
* **Brazil choropleth**: toggle between GMV, orders and average delivery days. The state shapes are derived from the dataset's own zip-code coordinates (`src/build_geo.py`), so no external GeoJSON is needed.
* **Weekday × hour heatmap** of purchases, and a **review score vs delivery delay** chart.
* **Export CSV** on every chart card. It downloads exactly the data behind that chart under the current filters, and the file name records the filters.
* **Light/dark theme toggle** (dark by default), remembered between visits. `?theme=light` in the URL also works.
* Count-up KPI numbers, animated charts and tab underline, hover tooltips, loading skeletons and empty states. All motion is switched off for `prefers-reduced-motion`.
* **Accessible**: every control, map state, clickable bar, tile and table row is reachable by keyboard (Enter/Space to filter), heatmaps take arrow keys, every chart is described by its caption (`aria-describedby`), and the headline card meets WCAG AA contrast in both themes.
* **Print**: always light, one A4 page per tab (scaled to fit), plus a page of definitions.
* **CSV exports** use business headers ("GMV (item price + freight)") while the data keys stay unchanged.
* Responsive bento layout that collapses to a single column on phones, with a sideways-scrolling filter bar.

## Tech stack

| Layer | Tools |
|---|---|
| Data pipeline | Python 3, pandas, NumPy |
| Dashboard | Vanilla JavaScript, D3.js v7, HTML/CSS (CSS grid bento layout, glassmorphism), Space Grotesk + Inter |
| BI equivalents | DAX measure library for Power BI ([docs/03_kpi_dictionary.md](docs/03_kpi_dictionary.md)) |
| Hosting | GitHub Pages (static `/docs` folder), no backend and no build step needed to serve |
| Tooling | Node 22+ (screenshots only), headless Edge/Chrome |

The dashboard engine (`dashboard/core.js`, `pages.js`, `extras.js`) is shared by two front ends: the Claude artifact version and the GitHub Pages site in `docs/`. In `docs/`, `src/web/runtime.js` provides the same small `dash.*` API, so both show identical numbers.

## Repository structure

```
├── src/
│   ├── pipeline.py        # profile → clean → star schema → dashboard extracts → validation
│   ├── analysis.py        # EDA / KPI reference numbers → reports/eda_summary.json
│   ├── build_geo.py       # Brazil state shapes from zip-code centroids → dashboard/data/brazil_states.json
│   ├── build_docs.py      # assembles the GitHub Pages site in docs/
│   ├── screenshots.mjs    # regenerates docs/screenshots/*.png
│   └── web/               # runtime.js + genz.css (Pages-only shell and theme)
├── dashboard/             # shared dashboard engine + the Claude-artifact page
│   ├── page.html          # markup for the 6 pages
│   ├── core.js / pages.js / extras.js   # data prep, aggregations, charts, filters, new features
│   ├── style.css / extras.css / theme.css / dash-shim.js / index.html
│   └── data/              # orders.csv, items.csv (derived, anonymised), brazil_states.json
├── docs/                  # ← GitHub Pages root
│   ├── index.html, app.js, styles.css, data/*.json   (generated by build_docs.py)
│   ├── 01…06_*.md         # project documents (data understanding → interview prep)
│   └── screenshots/
├── reports/               # data_quality.json, validation.json, eda_summary.json
├── data/raw/              # put the Kaggle CSVs here (git-ignored)
├── requirements.txt
└── LICENSE
```

## Run it locally

```bash
python -m http.server 8000 --directory docs        # open http://localhost:8000
```

The JSON data is fetched over HTTP, so opening `docs/index.html` straight from disk will not work. Serve the folder instead.

## Rebuild the data

```bash
pip install -r requirements.txt
# 1. Download the dataset from Kaggle into data/raw/ (see data/raw/README.md)
python src/pipeline.py      # clean, model, validate → data/processed, dashboard/data, reports/
python src/analysis.py      # EDA reference numbers
python src/build_geo.py     # state shapes for the choropleth
python src/build_docs.py    # regenerate docs/index.html, app.js, styles.css, data/*.json
# optional: refresh screenshots (needs Node 22+ and Edge or Chrome)
python -m http.server 8766 --directory docs &
node src/screenshots.mjs http://localhost:8766
```

Edit the sources (`dashboard/*`, `src/web/*`), not the generated files in `docs/`.

## Deploy to GitHub Pages

1. Push the repository to GitHub, including the generated `docs/` folder.
2. Go to **Settings → Pages**.
3. Under **Build and deployment**, set **Source: Deploy from a branch**, **Branch: `main`**, **Folder: `/docs`**, then click **Save**.
4. After a minute the site is live at `https://<your-github-username>.github.io/<repo-name>/`.
5. If you fork or rename the repo, update the **View on GitHub** link: change `REPO_URL` in `src/build_docs.py` and run `python src/build_docs.py`.

`docs/.nojekyll` stops GitHub from running Jekyll over the folder.

## Methodology and documents

1. **Data understanding**: inventory, data dictionary, ERD, double-counting risks → [docs/01_data_understanding.md](docs/01_data_understanding.md)
2. **Cleaning and modelling**: star schema, GMV rules, key validation → [docs/02_cleaning_and_model.md](docs/02_cleaning_and_model.md)
3. **KPI framework and DAX library** → [docs/03_kpi_dictionary.md](docs/03_kpi_dictionary.md)
4. **EDA and storytelling** → [docs/04_insights.md](docs/04_insights.md)
5. **QA**: figures cross-checked against pandas, browser test log, defect log → [docs/05_qa_report.md](docs/05_qa_report.md)
6. **Resume bullets and interview prep** → [docs/06_portfolio_and_interview.md](docs/06_portfolio_and_interview.md)
7. **Cohort methodology** (definitions, censoring, split checkouts, validation) → [docs/07_cohort_methodology.md](docs/07_cohort_methodology.md)
8. **Limitations**, and what a profitability analysis would need → [docs/08_limitations.md](docs/08_limitations.md)

```mermaid
erDiagram
    dim_customers ||--o{ fact_orders : customer_id
    fact_orders ||--o{ fact_order_items : order_id
    fact_orders ||--o{ fact_payments : order_id
    fact_orders ||--o{ fact_reviews : order_id
    dim_products ||--o{ fact_order_items : product_id
    dim_sellers ||--o{ fact_order_items : seller_id
    dim_date ||--o{ fact_orders : purchase_date
    dim_geography ||--o{ dim_customers : zip_code_prefix
```

## License and data attribution

Code: [MIT](LICENSE). Data: [Brazilian E-Commerce Public Dataset by Olist](https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce), licensed **CC BY-NC-SA 4.0**. Raw files are not committed. `dashboard/data/` and `docs/data/` contain derived extracts with customer and seller ids replaced by integers, shared under the same CC BY-NC-SA 4.0 license.
