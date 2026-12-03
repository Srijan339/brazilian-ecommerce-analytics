# Brazilian E-Commerce Analytics Dashboard

An end-to-end analytics project on the **Olist Brazilian E-Commerce dataset** (99,441 orders, 2016–2018): data profiling, cleaning into a star schema, EDA, a KPI framework with DAX equivalents, and an **interactive 6-page dashboard** with cross-filtering, validated against an independent pandas calculation.

**Live demo:** `https://<your-github-username>.github.io/<repo-name>/` (deployed from `dashboard/` by GitHub Actions)

![Executive overview](docs/screenshots/overview.png)

## Business problem

Olist connects small Brazilian merchants to large marketplaces. Management needs one place to see how sales, customers, products, delivery and satisfaction are performing, and where the biggest levers are.

## Headline findings (delivered orders, measured)

| | |
|---|---|
| Revenue (price + freight) | **R$15.42M** from **96,478** orders, AOV **R$159.83** |
| Growth | Jan–Aug 2018 revenue **+143%** vs Jan–Aug 2017; flat at about R$1.0–1.1M/month through 2018 |
| Delivery | 12.6 days on average against a 23.7-day promise; **6.8%** late |
| Satisfaction | 4.16 / 5 overall; **2.27** for late orders vs **4.29** on time. Late orders are 32.5% of all 1–2 star reviews |
| Retention | Only **3.0%** of 93,358 customers ordered twice or more |
| Concentration | SP = 42% of orders; top 10% of sellers = 66% of revenue; top 10 categories = 62% |

Full analysis with evidence, hypotheses and recommendations: [docs/04_insights.md](docs/04_insights.md).

## Dashboard

Six pages: **Executive overview · Sales · Customers · Products & sellers · Delivery & operations · Customer satisfaction**.

* Filters: month range, product category, customer state, order-status scope (delivered / valid / all).
* Cross-filtering: click a category bar, table row or state tile to filter every page; chips show and clear active filters.
* Hover tooltips, a Brazil state tile map, a Pareto category table, loading and empty states, and a responsive layout.
* Every figure is recomputed in the browser from order- and item-level extracts, so distinct counts (customers, orders) stay exact under any filter.

| Sales | Customers | Products & sellers |
|---|---|---|
| ![](docs/screenshots/sales.png) | ![](docs/screenshots/customers.png) | ![](docs/screenshots/products.png) |
| **Delivery & operations** | **Customer satisfaction** | |
| ![](docs/screenshots/delivery.png) | ![](docs/screenshots/satisfaction.png) | |

## Methodology

1. **Data understanding**: inventory, data dictionary, ERD, relationships, double-counting risks, quality issues → [docs/01_data_understanding.md](docs/01_data_understanding.md)
2. **Cleaning and modelling**: star schema with original grain preserved (4 facts, 6 dimensions), explicit revenue rules, key validation → [docs/02_cleaning_and_model.md](docs/02_cleaning_and_model.md)
3. **KPI framework**: 20+ KPIs with definitions, proposed thresholds and a DAX measure library → [docs/03_kpi_dictionary.md](docs/03_kpi_dictionary.md)
4. **EDA and storytelling** → [docs/04_insights.md](docs/04_insights.md)
5. **QA**: dashboard figures cross-checked against pandas, including a filtered slice; defect log → [docs/05_qa_report.md](docs/05_qa_report.md)
6. **Interview preparation and resume bullets** → [docs/06_portfolio_and_interview.md](docs/06_portfolio_and_interview.md)

### Data model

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

**Revenue rule:** revenue = item price + freight. Payment value (which includes instalment interest) is reported separately and never added to it. Customers are counted by `customer_unique_id`, never by the per-order `customer_id`.

## Tech stack

Python (pandas, NumPy) · JavaScript + D3.js v7 (no framework) · HTML/CSS · DAX (Power BI equivalents) · GitHub Actions / Pages. The dashboard is also published as a Claude artifact; `dashboard/dash-shim.js` provides the same small runtime API so the page also runs as a static site.

## Repository structure

```
├── src/
│   ├── pipeline.py        # profile → clean → star schema → dashboard extracts → validation
│   └── analysis.py        # EDA / KPI reference numbers → reports/eda_summary.json
├── dashboard/             # static site (GitHub Pages root)
│   ├── index.html         # standalone host page
│   ├── page.html          # dashboard markup (6 pages)
│   ├── core.js            # data prep, aggregations, D3 chart components
│   ├── pages.js           # calculations, filters, tabs, chart wiring
│   ├── style.css / theme.css / dash-shim.js
│   └── data/              # orders.csv, items.csv (derived, anonymised)
├── docs/                  # 6 project documents + screenshots
├── reports/               # data_quality.json, validation.json, eda_summary.json
├── data/raw/              # put the Kaggle CSVs here (git-ignored)
└── requirements.txt
```

## Run it locally

```bash
pip install -r requirements.txt
# 1. download the dataset from Kaggle into data/raw/ (see data/raw/README.md)
python src/pipeline.py      # cleans the data, writes data/processed, dashboard/data and reports
python src/analysis.py      # EDA reference numbers
python -m http.server 8000 --directory dashboard   # open http://localhost:8000
```

## Dataset attribution

[Brazilian E-Commerce Public Dataset by Olist](https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce), licensed CC BY-NC-SA 4.0. Raw files are not committed. `dashboard/data/` contains derived extracts with customer and seller ids replaced by integers, shared under the same license.
