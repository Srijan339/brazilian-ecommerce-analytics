# 4. EDA findings and business insights

All figures are **measured** from `reports/eda_summary.json` or `reports/validation.json` (delivered orders, Sep 2016 – Aug 2018, unless stated). **GMV** = item price + freight (what customers paid), labelled "GMV (item price + freight)" in the dashboard. It is not Olist's revenue: that is Olist's commission, which the data does not contain. Labels: **[M]** measured finding · **[H]** hypothesis the data cannot confirm · **[R]** recommendation. Correlations are associations, not causes.

## 4.1 Exploratory analysis by area

| Area | Question | Method | Finding [M] |
|---|---|---|---|
| Sales | How big and how fast-growing? | Sums by purchase month; YoY on matching Jan–Aug windows | R$15.42M GMV from 96,478 orders; Jan–Aug 2018 GMV R$8.45M vs R$3.47M in Jan–Aug 2017 (**+143%**) |
| Sales | Seasonality? | Monthly series | Peak month Nov 2017 (R$1.15M, **+54%** vs Oct 2017, Black Friday month); 2018 plateaus around R$1.0–1.1M/month |
| Sales | Typical basket? | Mean vs median AOV | Mean R$159.83, median R$105.28: right-skewed, a few large orders pull the mean up |
| Sales | Weekly pattern | Orders by weekday | Monday highest (15,701), Saturday lowest (10,555) |
| Products | Concentration | Pareto of category GMV | 74 categories; top 10 = **62.4%** of GMV; 18 categories make up 80% |
| Products | Leaders | Rank by GMV / units | GMV: health_beauty (9.2%), watches_gifts (8.2%), bed_bath_table (8.0%). Units: bed_bath_table (10,953) |
| Products | Basket size | Items per order | 90.1% of orders contain a single item (mean 1.14) |
| Customers | Retention | Customers with delivered orders on 2+ different days | **2.16%** of customers came back on a different day (`customers.repeat_rate_distinct_days`); they place 4.48% of orders. Counting same-day second orders gives 3.0% / 6.14%, but 71% of same-month second orders are same-day split checkouts (`cohorts.m0_second_same_day_share`) |
| Customers | Geography | Orders by state | SP alone = 42.0% of orders; SP+RJ+MG = 66.6% |
| Customers | Value by state | AOV by state (100+ orders) | Highest AOV in PB R$266.61, AL R$237.21, RO R$234.43 vs SP R$142.46 |
| Sellers | Concentration | GMV of top 10% sellers | 2,970 active sellers; top 10% earn **66.3%** of GMV; median seller R$1,039 |
| Sellers | Geography | Seller state share | SP sellers ship 64.6% of GMV |
| Payments | Mix | Value share | Credit card 78.5%, boleto 18.0%, voucher 2.2%, debit 1.4% |
| Payments | Instalments | Card orders by instalments | 66.8% of card orders use >1 instalment (mean 3.5); instalments vs value Pearson r = 0.38 |
| Delivery | Speed | Purchase → delivery | Mean 12.6 days, median 10.2; promised 23.7 days on average |
| Delivery | Reliability | Late = delivered after estimated day | **6.8%** late, average 11.3 days past the estimate; on-time orders arrive 12.8 days early on average |
| Delivery | Geography | By customer state (100+ orders) | Slowest AM 26.4 d, AL 24.5 d, PA 23.8 d; fastest SP 8.8 d. Highest late rate AL 21.4%, MA 17.4%, SE 15.2% |
| Delivery | Time | Late rate by month | Worst Mar 2018 (19.0%), Feb 2018 (14.1%), Nov 2017 (12.4%) |
| Satisfaction | Level | Distribution of order score | Mean 4.16; 59.2% five-star, 9.8% one-star (bimodal) |
| Satisfaction | vs delivery | Score by late flag; Spearman | Late 2.27 vs on-time 4.29; 62.4% of late orders score 1–2 vs 9.3% on time; ρ(delivery days, score) = −0.24 |
| Satisfaction | Basket | Single vs multi-item orders | 4.21 vs 3.64 |
| Satisfaction | Category | Mean score, categories with 100+ reviewed orders | Lowest office_furniture 3.65, fashion_male_clothing 3.82, audio 3.84; highest books_general_interest 4.54 |
| Outliers | Long tails | Delivery > 60 days | 306 orders (kept; reported) |

Supporting visuals for each row are on the matching dashboard page (see the README screenshots).

## 4.2 Storytelling: what happened, why it matters, what to do

**1. Growth was real but has flattened.** [M] GMV grew 143% year on year (Jan–Aug), peaked in Nov 2017, and has held near R$1.0–1.1M/month since Jan 2018 (Aug 2018: −4.1% MoM). *Matters:* the platform-level growth engine is slowing. *Area:* commercial / marketing. [H] Possible saturation of SP demand or marketing pull-back; the dataset has no spend data to test this. [R] Track growth by state and category monthly to find where the flattening starts.

**2. Late delivery is the strongest lever on satisfaction.** [M] Late orders average 2.27 stars against 4.29, and 62% of late orders get a 1–2 star review. Late orders are 6.8% of deliveries, yet they account for **32.5%** of all 1–2 star reviews. *Area:* logistics, customer experience. [H] The delay causes the bad review; the association is strong but other factors (product, seller) may co-vary. [R] Prioritise on-time delivery over faster average delivery.

**3. Estimates are padded, but still missed in the North-East and North.** [M] Delivery takes 12.6 days against a 23.7-day promise, yet AL, MA and SE miss the estimate 15–21% of the time. *Area:* logistics, pricing of shipping. [R] Calibrate estimates by route: shorter promises where delivery is reliable (SP), more realistic ones where it isn't.

**4. Customers rarely come back, and fewer than the raw count suggests.** [M] Only 2.16% of customers placed a second delivered order on a different day in about two years. Counting any second order gives 3.0%, but most same-month repeats are placed within an hour of the first order and look like split checkouts. Cohorts confirm it: under 1% of any cohort orders again in a single later month (`cohorts.max_cell_k1_plus` 0.72%). *Area:* CRM / marketing. [H] Olist is a marketplace behind other storefronts, so customers may not know they are buying "from Olist". [R] Post-delivery re-engagement for happy (4–5 star) customers, measured with a holdout group.

**5. GMV depends heavily on SP and a few sellers.** [M] SP is 42% of orders and 65% of seller GMV; the top 10% of sellers earn 66% of GMV. *Area:* risk, seller management. [R] Seller-success programme for the long tail; recruit sellers outside SP to shorten routes to the North-East.

**6. Higher-value baskets come from distant states.** [M] AOV in PB, AL and RO is R$234–267, against R$142 in SP. [H] Higher freight and fewer local alternatives push customers to bigger, rarer purchases. [R] Test free-shipping thresholds in high-AOV states.

**7. Instalments are central to payment.** [M] 78.5% of value is paid by card and two-thirds of card orders use instalments; instalment count rises with basket value (r = 0.38). [R] Keep interest-free instalment offers prominent, especially for high-ticket categories.

## 4.3 Summary lists

**Three opportunities**
1. Retention: lift the 2.16% repeat rate (2nd order on a different day). Each extra point is about 934 additional repeat customers at today's base of 93,358.
2. High-AOV states (PB, AL, RO) where better logistics could unlock volume.
3. Category depth: 18 categories make 80% of GMV. Growing mid-tier categories reduces dependence on the top 5.

**Three operational problems**
1. Late deliveries concentrated in AL, MA, SE, PI and CE (15–21% late in the worst states).
2. Late-rate spikes in Feb–Mar 2018 (14–19%) and Nov 2017: capacity problems at peak.
3. Multi-item orders score lower (3.64 vs 4.21). [H] Split shipments from several sellers.

**Three unexpected patterns**
1. Delivery estimates are almost twice actual delivery time, yet 6.8% still arrive late.
2. Ratings are bimodal: 59% five-star and 10% one-star, with few in between.
3. Monday is the busiest purchase day; weekends are the quietest.

**Five recommendations [R]**
1. Set an operational on-time target of ≥ 95% (from 93.2%) with weekly monitoring by state.
2. Build per-route delivery estimates from the historical distribution, not a single padded value.
3. Launch a post-delivery retention campaign for 4–5 star customers; A/B test it against a holdout group.
4. Add seller scorecards (late rate, review score) and coach or penalise the weakest sellers in the long tail.
5. Plan peak-season logistics capacity (Nov, Feb–Mar) using the 2017–18 late-rate history.

## 4.4 Recommendations by area

Tags: **[Correlation]** the evidence is an association in historical data, so a test is needed before the effect can be claimed. **[Descriptive]** a measured fact about the business, with no causal claim. Every figure maps to a key in `reports/eda_summary.json` (E) or `reports/validation.json` (V).

### Retention
* **Measure repeat buying on the different-day rule** and report the same-day figure alongside it. 2.16% vs 3.0% (V `repeat_customer_rate_distinct_days`, `repeat_customer_rate_any_order`). [Descriptive]
* **Target the first-to-second purchase.** The median customer who returns does so after 106 days (E `cohorts.median_days_to_second`, cohorts observed ≥ 180 days), and the median 180-day repeat rate is 1.88% (E `cohorts.rate_180d_median`). Test a post-delivery offer around the median gap to a second order, 106 days after the first order against a holdout group. [Correlation: a lift can only be claimed from the test]
* **Investigate split checkouts.** 28.1% of customers with two or more orders placed every extra order on the same day as the first (V `overview_findings.same_day_only_share`). If one shopping session is breaking into several orders, it may also mean several freight charges for the customer. Check the checkout flow before treating this as demand. [Descriptive; intent not provable from timestamps]

### Delivery
* **Cut late orders where the volume is: SP and RJ.** Together they account for 50.7% of all late orders (SP 27.9%, RJ 22.9%; V `overview_findings.top2_late_states_share`, `top_late_state_share`, `second_late_state_share`), although SP's own late rate is only 4.5% (V `top_late_state_rate`). Set state-level on-time targets and review carriers on these routes first. [Descriptive]
* **Treat AL as a rate outlier, not the main lever.** AL has the highest late rate among states with 100+ orders, 21.4% vs 6.8% overall, but only 397 orders and 1.3% of late orders (V `overview_findings.worst_late_state_rate`, `worst_late_state_orders`, `worst_late_state_share`). Check whether its delivery estimate is too tight for North-East routes. [Descriptive]
* **Prioritise on time over faster.** Late orders average 2.27★ against 4.29★ on time, and late orders are 32.5% of all 1–2★ reviews while being 6.8% of deliveries (V `overview_findings.review_late`, `review_ontime`, `late_share_of_negative`). [Correlation: late orders also differ in region, distance and product]

### Products
* **Reduce dependence on the top categories.** The top 10 categories are 62.4% of GMV and 18 categories make up 80% (E `products.top10_share`, `categories_for_80pct`). Grow mid-tier categories through seller recruitment. [Descriptive]
* **Look at multi-item orders.** They score 3.64★ vs 4.21★ for single items (E `satisfaction.multi_item_avg`, `single_item_avg`). Check split shipments and partial deliveries. [Correlation]

### Sellers
* **Seller delivery scorecard, with a minimum volume.** Rank a seller's late rate only once they have **30+ delivered orders** (E `findings_config.min_seller_orders`). Smaller sellers' rates are too noisy to rank. 627 sellers meet the threshold: 21.1% of sellers, carrying 83.5% of seller-orders (E `sellers.ranked_sellers`, `ranked_share_of_sellers`, `ranked_share_of_seller_orders`). Their median late rate is 5.47%, and the 90th percentile is 12.6% (E `sellers.ranked_late_rate_median`, `ranked_late_rate_p90`).
* **Attribution rule for late orders.** When an order has items from several sellers, its late flag counts once for **every** seller in it, because the data records one delivery date per order, not per seller. This affects 1.32% of delivered orders (1,275; E `sellers.multi_seller_order_share`, `multi_seller_orders`), so seller rankings barely depend on it.
* **Coach or review the outliers.** 52 ranked sellers are late at least twice as often as the marketplace. They account for 11.0% of late seller-orders, and their orders average 3.81★ vs 4.14★ for the other ranked sellers (E `sellers.sellers_late_2x_overall`, `sellers_late_2x_share_of_late_orders`, `sellers_late_2x_review`, `ranked_other_review`). [Correlation: seller location and category mix also differ]
* **Sensitivity check: the list does not depend on multi-seller orders.** Re-ranking on single-seller orders only (same 30-order minimum, same 2× threshold) flags 54 sellers, and 51 of the original 52 are among them (E `sellers.sens_single_seller_late_2x`, `sens_single_seller_late_2x_kept`). The review averages are pooled over each group's reviewed seller-orders. `src/validate.py` recomputes all of these from the raw CSVs with a plain loop. [Descriptive]
* **Account-manage the top decile.** The top 10% of sellers earn 66% of GMV (E `sellers.top10pct_share`). [Descriptive]

### Customer experience
* **Manage expectations with realistic estimates.** Deliveries take 12.6 days against a 23.7-day promise (E `delivery.avg_days`, `avg_estimated_days`), yet 6.8% still arrive late. Use per-route estimates rather than a single padded value. [Correlation between missed estimates and low reviews]
* **Follow up on 1–2★ reviews of late orders first:** that is where the low ratings concentrate (see Delivery). [Descriptive]

For what profit-based recommendations would need, see [08_limitations.md](08_limitations.md).

