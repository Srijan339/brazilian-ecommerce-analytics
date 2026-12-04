"""
Build the standalone GitHub Pages site in docs/ from the dashboard sources:

  docs/index.html   page markup (dashboard/page.html) with the Gen Z shell and microcopy
  docs/app.js       runtime (src/web/runtime.js) + core.js + pages.js + extras.js
  docs/styles.css   theme.css + src/web/shell.css + style.css + extras.css + genz.css
  docs/data/*.json  the same extracts as dashboard/data, as columnar JSON

The engine (core.js / pages.js / extras.js) is copied unchanged, so every number matches
the Claude dashboard. Usage: python src/build_docs.py   (after pipeline.py and build_geo.py)
"""
import json
import re
import shutil
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
DASH, WEB, OUT = ROOT / "dashboard", ROOT / "src" / "web", ROOT / "docs"
REPO_URL = "https://github.com/Srijan339/brazilian-ecommerce-analytics"

# Section titles: casual microcopy, at most one emoji per heading, none in numbers.
TITLES = {
    "Monthly revenue": "Where the money's at 💸",
    "Order status distribution": "Did it actually ship? 📦",
    "Revenue performance by category": "Top-selling categories 🏆",
    "Revenue by month": "Revenue, month by month",
    "Month-over-month revenue growth": "Glow-up or slow-down? 📈",
    "Average order value over time": "Basket size over time 🛒",
    "Revenue by payment method": "How people pay 💳",
    "Credit-card instalments": "Buy now, pay in instalments",
    "When people shop: weekday × hour": "When the carts fill up 🕐",
    "Brazil map by customer state": "Brazil, state by state 🗺️",
    "Customers by state": "Where the customers live",
    "Revenue by customer state": "States that spend the most 💰",
    "Customer order frequency": "One and done? 🔁",
    "Customer value segments": "Big spenders vs small baskets",
    "Customer cohort retention": "Customer cohort retention",
    "Top categories by revenue": "Category leaderboard 🥇",
    "Product demand: items sold": "Flying off the shelves 🚀",
    "Category performance and contribution": "The full category breakdown 📊",
    "Top 10 sellers": "Top 10 sellers 👑",
    "Revenue by seller state": "Where the goods ship from 🚚",
    "Estimated versus actual delivery time": "Promised vs actual delivery ⏱️",
    "Delivery time distribution": "How long the wait is 📬",
    "Delivery against the estimate": "Early, on time or late? 🎯",
    "Late delivery rate by state": "Late-delivery hotspots 🔥",
    "Slowest states": "Slowest states to deliver 🐢",
    "Average review vs delivery delay": "Late deliveries = sad reviews 📉",
    "Review score distribution": "How the stars stack up ⭐",
    "Reviews versus delivery performance": "On time = happy customers 😊",
    "Lowest-rated categories": "Needs work 👎",
    "Highest-rated categories": "Fan favourites 💜",
    "Average review by month": "Vibes over time ✨",
}
TABS = {
    ">Executive overview<": ">Overview<",
    ">Delivery &amp; operations<": ">Delivery<",
    ">Customer satisfaction<": ">Reviews<",
}

GH_ICON = ('<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 '
           '0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 '
           '1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 '
           '2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 '
           '3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>')

GRADIENTS = """<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"><defs>
  <linearGradient id="gz-h1" x1="0" x2="1" y1="0" y2="0"><stop offset="0" style="stop-color:var(--g1)"/><stop offset="1" style="stop-color:var(--g1b)"/></linearGradient>
  <linearGradient id="gz-h2" x1="0" x2="1" y1="0" y2="0"><stop offset="0" style="stop-color:var(--g2)"/><stop offset="1" style="stop-color:var(--g2b)"/></linearGradient>
  <linearGradient id="gz-h3" x1="0" x2="1" y1="0" y2="0"><stop offset="0" style="stop-color:var(--g3)"/><stop offset="1" style="stop-color:var(--g3b)"/></linearGradient>
  <linearGradient id="gz-v1" x1="0" x2="0" y1="1" y2="0"><stop offset="0" style="stop-color:var(--g1)"/><stop offset="1" style="stop-color:var(--g1b)"/></linearGradient>
  <linearGradient id="gz-v2" x1="0" x2="0" y1="1" y2="0"><stop offset="0" style="stop-color:var(--g2)"/><stop offset="1" style="stop-color:var(--g2b)"/></linearGradient>
</defs></svg>"""

SHELL_TOP = f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Brazilian E-Commerce Analytics · Olist dashboard</title>
<meta name="description" content="Interactive analytics dashboard for ~100k Olist orders (Brazil, 2016–2018): revenue, customers, products, delivery and reviews, with cross-filtering.">
<meta name="theme-color" content="#0B0B10">
<meta property="og:title" content="Brazilian E-Commerce Analytics">
<meta property="og:description" content="Revenue, customers, delivery and reviews for ~100k Olist orders, fully cross-filtered.">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Cdefs%3E%3ClinearGradient id='g' x2='1' y2='1'%3E%3Cstop stop-color='%23A855F7'/%3E%3Cstop offset='1' stop-color='%23F472B6'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='32' height='32' rx='9' fill='url(%23g)'/%3E%3Ccircle cx='16' cy='16' r='7' fill='%23A3E635'/%3E%3C/svg%3E">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Space+Grotesk:wght@500;600;700&display=swap">
<link rel="stylesheet" href="styles.css">
<script src="https://cdn.jsdelivr.net/npm/d3@7.9.0/dist/d3.min.js"></script>
</head>
<body>
<div class="ol ol-dark gz">
  <header class="gz-bar">
    <div class="gz-bar-in">
      <a class="gz-brand" href="#overview"><i class="gz-logo" aria-hidden="true"></i><span>Brazilian E-Commerce Analytics</span></a>
      <span class="gz-spacer"></span>
      <a class="gz-btn is-gh" href="{REPO_URL}" target="_blank" rel="noopener">{GH_ICON}<span class="gz-hide-sm">View on GitHub</span><span class="gz-sr"> (opens in a new tab)</span></a>
      <button type="button" class="ol-theme" aria-pressed="true" aria-label="Switch between light and dark theme"><span data-mode="dark"><b aria-hidden="true">☾</b><span class="gz-hide-sm"> Dark</span></span><span data-mode="light"><b aria-hidden="true">☀</b><span class="gz-hide-sm"> Light</span></span></button>
    </div>
  </header>
  <main class="gz-wrap">
"""

SHELL_BOTTOM = f"""    <footer class="gz-foot">
      <span>Data: Olist Brazilian E-Commerce Public Dataset (Kaggle, CC BY-NC-SA 4.0). Built with Python, pandas and D3.js.</span>
      <a href="{REPO_URL}" target="_blank" rel="noopener">Source on GitHub</a>
    </footer>
  </main>
</div>
<script src="app.js"></script>
</body>
</html>
"""


def page_markup():
    html = (DASH / "page.html").read_text(encoding="utf-8")
    html = re.sub(r"<(meta|link)[^>]*>\n", "", html)
    html = re.sub(r"<script[^>]*></script>\n?", "", html)
    body = html.strip()
    body = re.sub(r'^<div class="ol[^"]*">', "", body)
    assert body.endswith("</div>")
    body = body[:-len("</div>")]

    head = re.search(r'<div class="ol-headrow">.*?</button></div>', body).group(0)
    body = body.replace(head, '<p class="gz-eyebrow"><i></i>Olist marketplace · Brazil · 2016–2018</p>\n'
                              '    <h1 class="ol-title">Brazil\'s online shopping, <em>by the numbers</em></h1>')
    take = [("In the selected period customers placed <b", "You're looking at <b"),
            ("</b> orders worth <b", "</b> orders and <b"),
            ("</b>. <b", "</b> in revenue. <b"),
            ("</b> of delivered orders arrived late, and late orders averaged <b", "</b> of deliveries showed up late, and those orders averaged <b"),
            ("</b> for on-time ones.</p>", "</b> when on time. Timing matters.</p>")]
    for a, b in take:
        assert body.count(a) == 1, a
        body = body.replace(a, b)
    body = body.replace("</b> stars against <b", "</b> stars vs <b", 1)

    def retitle(m):
        t = m.group(1)
        assert t in TITLES, f"no microcopy for {t!r}"
        return f"<h2>{TITLES[t]}</h2>"
    body = re.sub(r"<h2>(.*?)</h2>", retitle, body)
    for a, b in TABS.items():
        assert body.count(a) == 1, a
        body = body.replace(a, b)
    return "    " + body.strip() + "\n"


def columnar(path):
    """CSV extract -> {n, cols}: numeric columns as numbers (blank = null), text columns dictionary-coded."""
    df = pd.read_csv(path, dtype=str, keep_default_na=False)
    cols = {}
    for c in df.columns:
        s = df[c]
        nonblank = s[s != ""]
        num = pd.to_numeric(nonblank, errors="coerce")
        if len(nonblank) and num.notna().all():
            v = pd.to_numeric(s.replace("", None), errors="coerce")
            out = [None if pd.isna(x) else (int(x) if float(x).is_integer() else float(x)) for x in v]
            cols[c] = {"v": out}
        else:
            dict_ = sorted(nonblank.unique())
            ix = {k: i for i, k in enumerate(dict_)}
            cols[c] = {"dict": dict_, "v": [ix[x] if x != "" else None for x in s]}
    return {"n": len(df), "cols": cols}


def main():
    (OUT / "data").mkdir(parents=True, exist_ok=True)
    for name in ("orders", "items"):
        j = columnar(DASH / "data" / f"{name}.csv")
        (OUT / "data" / f"{name}.json").write_text(json.dumps(j, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    for name in ("brazil_states.json", "eda_summary.json"):
        shutil.copy(DASH / "data" / name, OUT / "data" / name)

    (OUT / "index.html").write_text(SHELL_TOP + page_markup() + SHELL_BOTTOM, encoding="utf-8")

    wrap = lambda name: f"\n/* ===== {name} ===== */\n;(function () {{\n" + (DASH / name).read_text(encoding="utf-8") + "\n})();\n"
    app = "/* Brazilian E-Commerce Analytics — GitHub Pages build (generated by src/build_docs.py; edit the sources, not this file). */\n"
    app += (WEB / "runtime.js").read_text(encoding="utf-8") + wrap("core.js") + wrap("pages.js") + wrap("extras.js")
    (OUT / "app.js").write_text(app, encoding="utf-8")

    css = "/* Generated by src/build_docs.py from dashboard/*.css and src/web/genz.css. */\n"
    for p in (DASH / "theme.css", WEB / "shell.css", DASH / "style.css", DASH / "extras.css", DASH / "genz.css"):
        css += f"\n/* ===== {p.name} ===== */\n" + p.read_text(encoding="utf-8")
    (OUT / "styles.css").write_text(css, encoding="utf-8")
    (OUT / ".nojekyll").write_text("")

    for p in sorted((OUT).glob("*.*")) + sorted((OUT / "data").glob("*.json")):
        if p.suffix in (".html", ".js", ".css", ".json"):
            print(f"{p.relative_to(ROOT)}  {p.stat().st_size / 1024:,.0f} KB")


if __name__ == "__main__":
    main()
