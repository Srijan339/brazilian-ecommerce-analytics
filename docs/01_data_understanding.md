# 1. Dataset discovery and data understanding

Source: [Olist Brazilian E-Commerce Public Dataset](https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce) (Kaggle, CC BY-NC-SA 4.0). All numbers below come from `reports/data_quality.json`, produced by `src/pipeline.py`. The original files are never modified.

## 1.1 Dataset inventory

| File | Rows | Cols | Grain (one row per…) | Role |
|---|---:|---:|---|---|
| olist_orders_dataset.csv | 99,441 | 8 | order | **Fact** (header) |
| olist_order_items_dataset.csv | 112,650 | 7 | order × item sequence | **Fact** (lines) |
| olist_order_payments_dataset.csv | 103,886 | 5 | order × payment sequence | **Fact** |
| olist_order_reviews_dataset.csv | 99,224 | 7 | review (≈ order) | **Fact** |
| olist_customers_dataset.csv | 99,441 | 5 | customer_id (= one per order) | Dimension |
| olist_products_dataset.csv | 32,951 | 9 | product | Dimension |
| olist_sellers_dataset.csv | 3,095 | 4 | seller | Dimension |
| olist_geolocation_dataset.csv | 1,000,163 | 5 | zip prefix × coordinate sample | Dimension (needs aggregation) |
| product_category_name_translation.csv | 71 | 2 | category | Lookup |

## 1.2 Data dictionary

| Table | Column | Type | Business meaning |
|---|---|---|---|
| orders | order_id | text (PK) | Order identifier |
| | customer_id | text (FK→customers) | **Per-order** customer key (a new one for every order) |
| | order_status | category | delivered, shipped, canceled, unavailable, invoiced, processing, created, approved |
| | order_purchase_timestamp | datetime | When the customer placed the order — the analysis date |
| | order_approved_at | datetime | Payment approval |
| | order_delivered_carrier_date | datetime | Handed to the logistics partner |
| | order_delivered_customer_date | datetime | Delivered to the customer |
| | order_estimated_delivery_date | date | Delivery date promised at purchase |
| order_items | order_id + order_item_id | text + int (PK) | Line number within an order (1, 2, 3…) |
| | product_id / seller_id | text (FK) | What was sold and by whom |
| | shipping_limit_date | datetime | Deadline for the seller to hand over to the carrier |
| | price | decimal (BRL) | Item price, excluding freight |
| | freight_value | decimal (BRL) | Freight charged for that item (order freight is split across items) |
| payments | order_id + payment_sequential | (PK) | One row per payment instrument used |
| | payment_type | category | credit_card, boleto, voucher, debit_card, not_defined |
| | payment_installments | int | Number of instalments chosen |
| | payment_value | decimal (BRL) | Amount paid with that instrument (includes instalment interest) |
| reviews | review_id | text | Review id (**not unique**: 814 duplicates) |
| | order_id | text (FK) | Reviewed order |
| | review_score | int 1–5 | Satisfaction score |
| | review_comment_title / _message | text | Optional free text (88% / 59% empty) |
| | review_creation_date / review_answer_timestamp | datetime | Survey sent / answered |
| customers | customer_id | text (PK) | Per-order key |
| | customer_unique_id | text | **The real person**; use this for customer counts |
| | customer_zip_code_prefix, city, state | text | Delivery location |
| products | product_id | text (PK) | Product |
| | product_category_name | text | Portuguese category (610 nulls) |
| | name/description length, photos_qty | int | Listing quality attributes (column names misspelt "lenght" in source) |
| | weight_g, length/height/width_cm | number | Package dimensions |
| sellers | seller_id (PK), zip prefix, city, state | text | Seller location |
| geolocation | zip prefix, lat, lng, city, state | mixed | Many coordinates per zip prefix |
| translation | product_category_name → _english | text | Category translation |

## 1.3 Entity relationship diagram

```mermaid
erDiagram
    CUSTOMERS ||--o{ ORDERS : "customer_id (1:1 in practice)"
    ORDERS ||--o{ ORDER_ITEMS : order_id
    ORDERS ||--o{ PAYMENTS : order_id
    ORDERS ||--o{ REVIEWS : order_id
    PRODUCTS ||--o{ ORDER_ITEMS : product_id
    SELLERS ||--o{ ORDER_ITEMS : seller_id
    TRANSLATION ||--o{ PRODUCTS : product_category_name
    GEOLOCATION }o--o{ CUSTOMERS : zip_code_prefix
    GEOLOCATION }o--o{ SELLERS : zip_code_prefix
```

## 1.4 Relationship mapping

| From → To | Key | Cardinality | Note |
|---|---|---|---|
| orders → customers | customer_id | 1 : 1 | customer_id is per order; people are `customer_unique_id` (96,096 people for 99,441 orders) |
| orders → order_items | order_id | 1 : 0..21 | 775 orders have no items (603 unavailable, 164 canceled) |
| orders → payments | order_id | 1 : 0..29 | 1 order has no payment; vouchers create multi-row payments |
| orders → reviews | order_id | 1 : 0..3 | 547 orders have 2+ reviews; 768 have none |
| order_items → products / sellers | product_id / seller_id | many : 1 | No orphans |
| geolocation → customers / sellers | zip prefix | **many : many** | Must be aggregated to one row per prefix before joining |

## 1.5 Double-counting risks

* **items ⋈ payments** on order_id is many-to-many: an order with 3 items and 2 payments becomes 6 rows, inflating both sums. Aggregate each to order level first.
* **orders ⋈ items** repeats order-level fields (status, delivery dates, review score) once per item. Average delivery time or review score over that join is item-weighted, not order-weighted.
* **reviews** may repeat per order; joining all reviews multiplies orders.
* **geolocation** joins multiply rows by about 37 on average (1M rows / ≈19k prefixes).
* Counting `customer_id` as customers counts orders, not people.

## 1.6 Data-quality assessment (raw)

| Check | Result |
|---|---:|
| Orders `delivered` without a delivery date | 8 |
| Non-delivered orders that carry a delivery date | 6 |
| Carrier hand-over before purchase (timestamp error) | 166 |
| Delivered orders taking > 60 days (outliers, kept) | 306 |
| Products without category | 610 |
| Categories missing from translation file | 2 (`pc_gamer`, `portateis_cozinha_e_preparadores_de_alimentos`) |
| Payments with 0 instalments / `not_defined` type / zero value | 2 / 3 / 9 |
| Orders where payments ≠ items + freight by > R$1 | 249 (mostly instalment interest) |
| Duplicate review_id | 814 |
| Geolocation exact duplicate rows | 261,831 |
| Geolocation points outside Brazil's bounding box | 42 |
| Customer zip prefixes with no geolocation | 279 |

## 1.7 Analytical limitations

* About 2 years of data (Sep 2016 – Oct 2018); Sep–Dec 2016 and Sep–Oct 2018 are sparse, so seasonality rests on one full year (2017) plus most of 2018.
* No cost, margin, marketing or traffic data, so profit, CAC and conversion cannot be measured.
* Customer identity only exists inside Olist; repeat behaviour is under-observed for a 2-year window.
* Reviews come from a post-delivery survey, so non-responders (768 orders) may differ from responders.
* Product names are not provided (only categories); seller and customer ids are anonymised.
