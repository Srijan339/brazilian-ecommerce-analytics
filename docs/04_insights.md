# 4. EDA findings and business insights

All figures are **measured** from `reports/eda_summary.json` (delivered orders, Sep 2016 – Aug 2018, unless stated). Labels: **[M]** measured finding · **[H]** hypothesis the data cannot confirm · **[R]** recommendation. Correlations are associations, not causes.

## 4.1 Exploratory analysis by area

| Area | Question | Method | Finding [M] |
|---|---|---|---|
| Sales | How big and how fast-growing? | Sums by purchase month; YoY on matching Jan–Aug windows | R$15.42M revenue from 96,478 orders; Jan–Aug 2018 revenue R$8.45M vs R$3.47M in Jan–Aug 2017 (**+143%**) |
| Sales | Seasonality? | Monthly series | Peak month Nov 2017 (R$1.15M, **+54%** vs Oct 2017, Black Friday month); 2018 plateaus around R$1.0–1.1M/month |
| Sales | Typical basket? | Mean vs median AOV | Mean R$159.83, median R$105.28: right-skewed, a few large orders pull the mean up |
| Sales | Weekly pattern | Orders by weekday | Monday highest (15,701), Saturday lowest (10,555) |
| Products | Concentration | Pareto of category revenue | 74 categories; top 10 = **62.4%** of revenue; 18 categories make up 80% |
| Products | Leaders | Rank by revenue / units | Revenue: health_beauty (9.2%), watches_gifts (8.2%), bed_bath_table (8.0%). Units: bed_bath_table (10,953) |
| Products | Basket size | Items per order | 90.1% of orders contain a single item (mean 1.14) |
| Customers | Retention | Orders per unique customer | **3.0%** of customers ordered twice or more; they place 6.1% of orders |
| Customers | Geography | Orders by state | SP alone = 42.0% of orders; SP+RJ+MG = 66.6% |
| Customers | Value by state | AOV by state (100+ orders) | Highest AOV in PB R$266.61, AL R$237.21, RO R$234.43 vs SP R$142.46 |
| Sellers | Concentration | Revenue of top 10% sellers | 2,970 active sellers; top 10% earn **66.3%** of revenue; median seller R$1,039 |
| Sellers | Geography | Seller state share | SP sellers ship 64.6% of revenue |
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

**1. Growth was real but has flattened.** [M] Revenue grew 143% year on year (Jan–Aug), peaked in Nov 2017, and has held near R$1.0–1.1M/month since Jan 2018 (Aug 2018: −4.1% MoM). *Matters:* the platform-level growth engine is slowing. *Area:* commercial / marketing. [H] Possible saturation of SP demand or marketing pull-back; the dataset has no spend data to test this. [R] Track growth by state and category monthly to find where the flattening starts.

**2. Late delivery is the strongest lever on satisfaction.** [M] Late orders average 2.27 stars against 4.29, and 62% of late orders get a 1–2 star review. Late orders are 6.8% of deliveries, yet they account for **32.5%** of all 1–2 star reviews. *Area:* logistics, customer experience. [H] The delay causes the bad review; the association is strong but other factors (product, seller) may co-vary. [R] Prioritise on-time delivery over faster average delivery.

**3. Estimates are padded, but still missed in the North-East and North.** [M] Delivery takes 12.6 days against a 23.7-day promise, yet AL, MA and SE miss the estimate 15–21% of the time. *Area:* logistics, pricing of shipping. [R] Calibrate estimates by route: shorter promises where delivery is reliable (SP), more realistic ones where it isn't.

**4. Customers rarely come back.** [M] Only 3.0% of customers ordered twice in about two years. *Area:* CRM / marketing. [H] Olist is a marketplace behind other storefronts, so customers may not know they are buying "from Olist". [R] Post-delivery re-engagement for happy (4–5 star) customers, measured with a holdout group.

**5. Revenue depends heavily on SP and a few sellers.** [M] SP is 42% of orders and 65% of seller revenue; the top 10% of sellers earn 66% of revenue. *Area:* risk, seller management. [R] Seller-success programme for the long tail; recruit sellers outside SP to shorten routes to the North-East.

**6. Higher-value baskets come from distant states.** [M] AOV in PB, AL and RO is R$234–267, against R$142 in SP. [H] Higher freight and fewer local alternatives push customers to bigger, rarer purchases. [R] Test free-shipping thresholds in high-AOV states.

**7. Instalments are central to payment.** [M] 78.5% of value is paid by card and two-thirds of card orders use instalments; instalment count rises with basket value (r = 0.38). [R] Keep interest-free instalment offers prominent, especially for high-ticket categories.

## 4.3 Summary lists

**Three opportunities**
1. Retention: lift the 3.0% repeat rate. Each extra point is about 930 additional repeat customers at today's base.
2. High-AOV states (PB, AL, RO) where better logistics could unlock volume.
3. Category depth: 18 categories make 80% of revenue. Growing mid-tier categories reduces dependence on the top 5.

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
