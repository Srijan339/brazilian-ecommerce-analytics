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
