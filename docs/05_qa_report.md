# 5. Dashboard QA report

Round 1 (v1) was tested 2026-12-04 on the live Claude dashboard and the standalone build (`dashboard/index.html`, Chromium/Edge, 1280–1360 px). Round 2 (new features plus the GitHub Pages site in `docs/`) is in sections 5.6–5.8. Only tests that were actually run are marked as passed.

## 5.1 Data accuracy (dashboard vs independent pandas calculation)

| Check | Dashboard | pandas | Status |
|---|---:|---:|---|
| Revenue, delivered, all months | R$15.42M | R$15,419,773.75 | ✅ Pass |
| Orders | 96,478 | 96,478 | ✅ Pass |
| Unique customers | 93,358 | 93,358 | ✅ Pass |
| AOV | R$159.83 | R$159.83 | ✅ Pass |
| Average review | 4.16 | 4.156 | ✅ Pass |
| Late rate | 6.8% | 6.77% | ✅ Pass |
| Review late vs on time | 2.27 / 4.29 | 2.270 / 4.290 | ✅ Pass |
| Avg delivery / estimate / delay when late | 12.6 / 23.7 / 11.3 d | 12.56 / 23.74 / 11.30 | ✅ Pass |
| Order status counts (8 statuses) | 96,478 … 2 | identical | ✅ Pass |
| Top-8 category revenue | health_beauty R$1.41M … cool_stuff R$691.7K | identical ranking and values | ✅ Pass |
| **Filtered slice**: bed_bath_table × SP × 2017 | R$235,620.48 · 1,891 orders · 1,840 customers · 4.14 · 4.2% late | identical | ✅ Pass |
| Payment totals by method | displayed per method | not compared line by line | ⚪ Not tested |

## 5.2 Visualisation and interaction

| Test | Result |
|---|---|
| All 6 pages render with no console errors | ✅ Pass |
| Tab navigation, URL hash (`#delivery`) opens the right page, arrow keys move between tabs | ✅ Pass (click and hash tested; keyboard reviewed in code only) |
| Month range, category, state and status filters update KPIs and charts | ✅ Pass |
| Cross-filter: click a category bar → whole page filters (96,478 → 9,272 orders), chip appears, × clears it | ✅ Pass (bar click tested; state tiles use the same code path) |
| Tooltips | ✅ Pass on a bar chart (values match the bar); line and tile tooltips reviewed in code only |
| Number / date formatting (R$, %, "Jan 17") | ✅ Pass |
| Empty-data state ("No orders match these filters.") | ⚪ Code path present, not triggered in testing |
| Loading skeletons while 11 MB of CSV loads | ✅ Observed |
| Narrow (≈550 px) layout | ✅ Live dashboard check passed at 547 px; phone width not tested |
| Print / PDF layout | ⚪ Not tested |

## 5.3 Defects found and fixed

| # | Severity | Defect | Fix |
|---|---|---|---|
| 1 | High | Months with zero delivered orders (Sep–Oct 2018) were plotted as R$0, suggesting a revenue collapse | Revenue is null for empty months, so the line ends instead of dropping |
| 2 | Medium | Review-distribution labels showed counts formatted as percentages ("9352800%") | Labels use the share column (`vkey: 'share'`) |
| 3 | Medium | 2016 months with a handful of orders distorted the estimated-vs-actual chart | Sparse months excluded from that chart |
| 4 | Low | Delivery-timing axis labels were skipped for lack of room | Shorter labels ("1–7 late") |
| 5 | Low | CSS class clash between layout grid and chart gridlines | Gridlines renamed `.ol-gl` |
| 6 | Medium | Standalone build only: redraws waited on `requestAnimationFrame`, so a background tab didn't update after a filter | Timer-based scheduling in `dash-shim.js` |

## 5.4 Performance

* Payload: 6.4 MB + 4.5 MB CSV, parsed once into typed arrays (`OL.prep`).
* Each filter change re-filters about 99k orders and 113k items once per filter combination; the results are cached (12 entries) and shared by 15 calculations.
* **Recommended optimisations:** encode category and state as integer codes (≈ −40% size); serve the CSVs gzip-compressed (orders.csv shrinks 4.0×, measured); pre-aggregate a month × state × category cube for the unfiltered view.

## 5.5 Final status (round 1)

**Pass, with the open items above.** All data-accuracy checks that were run match the independent pandas calculation, and the six defects found were fixed and re-verified.

## 5.6 Round 2: new features and the GitHub Pages build (`docs/`)

Tested 2026-12-04 by serving `docs/` with `python -m http.server`. Browser runs used the Claude desktop browser pane (≈800–1024 px wide, and 375 × 812 mobile emulation) plus headless Edge 158 via the DevTools protocol (`src/screenshots.mjs`) at 1440 px and 390 px.

| Check | Pages build (`docs/`) | Original dashboard / pandas | Status |
|---|---:|---:|---|
| Orders · revenue · AOV · customers | 96,478 · R$15,419,773.75 · R$159.83 · 93,358 | identical | ✅ Pass |
| Avg review · late rate · review late vs on time | 4.16 · 6.8% · 2.27 / 4.29 | identical | ✅ Pass |
| **Filtered slice** bed_bath_table × SP × 2017, set through the UI (map click + dropdowns) | R$235,620.48 · 1,891 orders · 1,840 customers | identical | ✅ Pass |
| Sales, Products, Delivery and Review KPIs | R$13.22M product · R$2.20M freight · 110,197 items · 2,970 sellers · 12.6 d · 93.2% on time | match round 1 | ✅ Pass |

| Test | Result |
|---|---|
| All 6 tabs: every chart draws (3 + 6 + 5 + 4 + 6 + 5 = 29 charts and the 20-row table), no empty states, no stuck skeletons | ✅ Pass (desktop and 375 px) |
| Console errors on load, tab switching, filtering, theme switch, export | ✅ None |
| Choropleth: 27 states; clicking SP sets the state filter, adds a "State SP ×" chip, outlines SP and dims the other 26 tiles in the tile map | ✅ Pass |
| Choropleth metric toggle (revenue / orders / avg delivery days) redraws the colours and the legend | ✅ Pass (tested in the `dashboard/` standalone build; the Pages build runs the same extras.js) |
| Weekday × hour heatmap: 168 cells, tooltips give orders + revenue | ✅ Pass |
| Review vs delivery delay: one dot per day from −20 to +20, sized by reviews, late days in red | ✅ Pass (4.14★ at 5 days early, 4.04★ on the estimated day, 3.81★ at 1 day late) |
| **CSV export** (states, customer frequency, heatmap, review-delay) under active filters | ✅ Pass: file names carry the filters (`olist_states_2017-01_2017-12_bed_bath_table_SP_delivered.csv`), contents match the filtered calcs (SP row = 1,891 orders, R$235,620.48), 168 heatmap rows |
| Export in the Claude artifact | Uses the runtime's `downloads` capability; the button hides itself if the capability is unavailable (code path reviewed, not clicked in the live artifact) |
| Theme toggle: dark default → light → saved across reloads; `?theme=light` URL option | ✅ Pass |
| Active filter pills glow; chips clear filters; Reset restores defaults (96,478 orders) | ✅ Pass |
| Count-up KPIs on load and on filter change; final value equals the formatted figure | ✅ Pass (after the fix in defect 9) |
| Animated tab underline follows the active tab | ✅ Pass |
| Mobile 375–390 px: single column, no horizontal page overflow, filter bar scrolls sideways (1,303 px of content in a 375 px bar), tabs scroll | ✅ Pass |
| `prefers-reduced-motion` disables animations | ⚪ CSS rule present, not tested with the OS setting |
| Keyboard: tab arrows, focus rings on pills and buttons | ⚪ Focus styles reviewed visually; full keyboard pass not run |

## 5.7 Round 2 defects found and fixed

| # | Severity | Defect | Fix |
|---|---|---|---|
| 7 | Medium | Bento spans set with `#id` selectors outranked the mobile media query, so phones got a 7-track grid with 0-px columns | Spans use `[id="…"]` selectors with lower specificity; mobile rules win |
| 8 | Medium | Bar gradients rendered grey: the SVG `<linearGradient>` defs sat outside the themed root, so `var(--g1)` was undefined | Defs moved inside `.ol` |
| 9 | Medium | Count-up showed fractions mid-animation ("93,245.9075851") because the integer formatter got interpolated floats | Integer formats round each frame |
| 10 | Low | At 800–1180 px the sticky filter bar wrapped to two rows and covered panel titles | Sticky only above 1180 px |
| 11 | Low | Delivery tab bento rows didn't add up to 12 columns (gaps beside two charts) | Delivery histogram spans 4 columns |
| 12 | Low | Deep links (`#customers`) scrolled the page to the section anchor under the sticky header | Hash re-set with `history.replaceState`; page opens at the top with the tab selected |

## 5.8 Performance (Pages build)

* Payload: `orders.json` 6.5 MB + `items.json` 3.0 MB (columnar, text columns dictionary-coded) + 30 KB shapes. GitHub Pages serves them gzip-compressed. The CSV extracts were 6.9 + 4.5 MB.
* The JS engine is unchanged (`core.js`, `pages.js`, `extras.js` are concatenated into `app.js` by `src/build_docs.py`), so the filter-cache behaviour in 5.4 still applies.

## 5.9 Final status (round 2)

**Pass.** Every number checked on the Pages build matches the original dashboard and the pandas reference, including the filtered slice. Cross-filtering, CSV export, both themes and the mobile layout work, and the six round-2 defects were fixed and re-verified. Open items: an OS-level reduced-motion test and a full keyboard-only pass.

## 5.10 Round 3, phase 2: customer cohorts

Tested 2026-12-04. Browsers actually run: the Claude desktop browser pane (Chromium-based) at 1280 × 1000 and 375 × 812 (mobile emulation), serving `docs/` with `python -m http.server`. No other browser was run in this phase.

| ID | Test | Expected | Actual | Status | Evidence | Open issue |
|---|---|---|---|---|---|---|
| P2-1 | `python src/validate.py` vs raw CSVs: §5.1 KPIs, payment by method, top-8 categories, status counts, slice, cohort matrix (all states + SP) | All equal to `reports/validation.json` | 312/312 checks | ✅ Pass | validate.py output | — |
| P2-2 | Same checks on the shipped `docs/data/*.json` | Equal | 284/284 checks (KPIs, slice, cohorts) | ✅ Pass | validate.py output | — |
| P2-3 | Dashboard engine in the browser (`--engine` dump: KPIs, slice, both cohort matrices) | Equal | 304/304 checks | ✅ Pass | validate.py `--engine` | Dump was taken by hand from the browser console; there is no script for it |
| P2-4 | validate.py catches a wrong number | Exit 1 | One cohort count and the order total changed in a copy of validation.json → 4 mismatches, exit 1; file restored | ✅ Pass | console | — |
| P2-5 | Extract change `wd` → `dy`: every other column unchanged; weekday derivable | Identical | 99,441 rows; all other columns identical; derived weekday = old `wd` for every row | ✅ Pass | pandas comparison | — |
| P2-6 | Weekday × hour heatmap after deriving weekday from `dy` | Monday busiest, Saturday quietest | Mon 15,701 … Sat 10,555 orders | ✅ Pass | browser | — |
| P2-7 | Cohort heatmap draws: 23 cohorts; blank censored cells; 3 grey rows; colour capped at 2% | As specified | 221 filled cells, staircase of blanks after Aug 2018, Sep/Oct/Dec 2016 grey | ✅ Pass | screenshots (dark 1280, light 1280) | — |
| P2-8 | Heatmap follows the state filter only | State changes rows; month/category do not | SP → 22 cohorts; adding bed_bath_table + 2017 leaves the matrix identical | ✅ Pass | browser | — |
| P2-9 | Cohort CSV export under a filter | Matches screen | SP export: 22 rows; Feb 2017 M0 = 0.0135 (8 of 592) as in the tooltip | ✅ Pass | `OL.toCSV` output | Download dialog not clicked |
| P2-10 | Tooltip on a cell | Cohort, month, rate, count | "Jan 2017 cohort · month 0 … 3.2% … 23 of 717" | ✅ Pass | browser | — |
| P2-11 | Mobile 375 px | No page overflow; heatmap scrolls inside its card | Page overflow 0 px; chart 640 px wide in a 314 px box | ✅ Pass | browser | 390 px not run in this phase |
| P2-12 | All six tabs still draw, no console errors | 30 charts, 0 errors | 3 + 6 + 6 + 4 + 6 + 5 charts drawn, 0 empty, 0 console errors | ✅ Pass | browser | — |
| P2-13 | Keyboard access to heatmap cells | — | Cells are pointer-only (as for the other charts) | ⚪ Not tested | — | Phase 4 adds text descriptions and keyboard work |
| P2-14 | Claude artifact | — | Frozen by decision; not updated | ⚪ Not tested | — | Sync decided at the end |

**Payload change (phase 2):** `orders.json` swaps the weekday column `wd` for the purchase-day column `dy`. Raw size 6,665,853 → 6,864,405 bytes (+3.0%); gzip −9: 1,338,077 → 1,339,630 bytes (+0.1%). `items.json` is unchanged.

**Validated numbers unchanged:** all §5.1 values and the filtered slice are the same as before this phase.

**Defaults:** the default filter range is now one constant, `OL.DEFAULTS` in `dashboard/core.js`, read by `src/web/runtime.js`, `dashboard/dash-shim.js` and `dashboard/extras.js`.


### 5.10.1 Phase 2 follow-ups

| ID | Test | Expected | Actual | Status | Evidence | Open issue |
|---|---|---|---|---|---|---|
| P2-15 | Median days to 2nd order blank for cohorts observed < 180 days | "—" from Mar 2018 on | Mar–Aug 2018 show "—"; Feb 2018 (observed 182 days) shows 1 | ✅ Pass | browser DOM read | — |
| P2-16 | Cohort settings defined once (`COHORT_CONFIG` → `eda_summary.json` → dashboard, legend, validate.py) | No copies in JS/HTML | `OL.COHORT` removed; legend reads "under 300 customers or before Jan 2017 … 180 days" from the config | ✅ Pass | code + browser | — |
| P2-17 | validate.py checks greyed rows and that validation.json's config matches | Pass; fails if config changes in the shipped data | 1041/1041; with `min_cohort` set to 200 in `docs/data/eda_summary.json`: SP Jan 2017 (277 customers) greyed flag mismatches, exit 1; file restored | ✅ Pass | console | — |
| P2-18 | Automated engine check `node src/screenshots.mjs --engine` | Serves docs/, dumps engine numbers headless, runs validate.py --engine | Headless Edge, 8 s, 1041/1041, exit 0 | ✅ Pass | console | Chromium only |

## 5.11 Definition change: repeat customer (round 3)

| Field | Detail |
|---|---|
| Metric | Repeat customer rate (customer level) and orders from repeat customers (order level); also the cohort 90/180-day repeat rates and days to second order |
| Old definition | Customer with any 2+ delivered orders |
| New definition (primary) | Customer with delivered orders on **2+ different purchase days** |
| Old value → new value | Repeat customer rate **3.00% → 2.16%**; orders from repeat customers **6.14% → 4.48%**; customers with a second order 2,801 → 2,015; median 180-day cohort repeat rate 3.15% → 1.88%; median days to second order 43 → 106 (cohorts observed ≥ 180 days) |
| Reason | 71.0% of second orders in the first-order month were placed on the same day as the first, and 68.2% within one hour. These are most likely split checkouts, not return visits (docs/07 §7.5) |
| Evidence | `reports/eda_summary.json` `cohorts.m0_second_same_day_share`, `m0_second_within_1h_share`; `reports/validation.json` `reference_delivered_all_months.repeat_customer_rate_distinct_days` / `_any_order` |
| Old check kept | `repeat_customer_rate_any_order` = 0.03 and `repeat_order_share_any_order` = 0.0614 stay in validation.json. validate.py checks them from the raw CSVs, the shipped JSON and the browser engine (secondary metric, shown as "incl. same-day orders") |
| Other §5.1 values | Unchanged (GMV, orders, customers, AOV, delivery, late rate, reviews, payments, categories, slice) |

## 5.12 Round 3, phase 3: executive Overview and GMV labelling

Tested 2026-12-04 by serving `docs/`. Browsers actually run: headless Edge via `src/screenshots.mjs` at 1440 px and 390 px (mobile emulation), and the Claude desktop browser pane (Chromium) for filter interactions. No non-Chromium browser was run.

| ID | Test | Expected | Actual | Status | Evidence | Open issue |
|---|---|---|---|---|---|---|
| P3-1 | `node src/screenshots.mjs --engine` (raw CSVs, shipped JSON, browser engine; both repeat definitions, overview findings, cohorts with M0 same-day counts) | All equal | 1201/1201 checks; config 6, raw 413, extract 377, engine 405 | ✅ Pass | console | — |
| P3-2 | Overview KPI row: GMV, orders, unique customers, AOV, repeat customers, on-time | 6 cards, default values match validation.json | R$15.42M · 96,478 · 93,358 · R$159.83 · 2.16% (3.0% incl. same-day) · 93.2% | ✅ Pass | screenshot (1440 dark and light) | — |
| P3-3 | Headline finding | Gap and both averages from the engine | "Late orders are rated 2.02 stars lower"; 2.27 vs 4.29; 6.8% of deliveries, 32.5% of 1–2★ reviews | ✅ Pass | screenshot | Hero white-on-gradient contrast fails WCAG AA (known; Phase 4) |
| P3-4 | Findings cards follow filters | Numbers change with filters | health_beauty × RJ: repeat 1.09% vs 2.0%, 44% same-day only; headline gap 2.32 | ✅ Pass | browser | — |
| P3-5 | Empty selection (pc_gamer × AC × Sep–Oct 2016) | No errors; empty states | Findings show "No orders match these filters."; KPIs and headline show "—" | ✅ Pass | browser | The headline reads "rated — stars lower"; Phase 5 to polish |
| P3-6 | GMV label wherever item price + freight is shown (KPIs, chart titles, tooltips, map toggle, table header, definitions); values unchanged | GMV wording, same numbers | Pass; payment chart renamed "Payment value by method" (it is not GMV) | ✅ Pass | code + screenshot | Data keys and CSV columns are still named `revenue` |
| P3-7 | Mobile 390 px | No overflow; KPI values fit | First capture clipped the GMV value (the old hero-card font rule won); fixed and re-captured | ✅ Pass after fix | screenshot | — |
| P3-8 | Console errors (load, filter, empty state) | None | None | ✅ Pass | browser | — |
| P3-9 | 768 px tablet, keyboard-only, print | — | Not run in this phase | ⚪ Not tested | — | Phase 4/5 |
| P3-10 | Claude artifact | — | Frozen by decision | ⚪ Not tested | — | Sync decided at the end |
