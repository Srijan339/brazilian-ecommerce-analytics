"""
Measured benchmarks for the project -> reports/benchmark.json. Nothing here is estimated.

This is an analytics project: nothing is trained and there is no machine-learning model. "Performance"
means data scale, how long the pipeline takes to run, how fast the dashboard loads, and how much
validation backs the numbers.

  * data scale: rows in every raw CSV and every model table, date range, entity counts
  * pipeline: wall-clock time of pipeline.py, analysis.py, build_docs.py, validate.py (median of 3 runs)
  * dashboard: payload size raw vs gzip; load and filter-redraw times in headless Edge/Chrome
    (src/benchmark_web.mjs, median of 5 loads)
  * validation: checks per source (incl. the browser engine), planted-error (mutation) tests
  * the machine it ran on

Usage: python src/benchmark.py [--runs 3] [--skip-web]
"""
import argparse
import gzip
import json
import os
import platform
import re
import statistics
import subprocess
import sys
import time
from datetime import date
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
PY = sys.executable
NODE = "node"



def data_scale():
    raw_dir = next(p for p in (ROOT / "data" / "raw", ROOT) if (p / "olist_orders_dataset.csv").exists())
    raw = {}
    for f in sorted(raw_dir.glob("*.csv")):
        raw[f.name] = len(pd.read_csv(f, usecols=[0]))  # pandas count: correct even if a quoted field has a newline
    model = {f.stem: len(pd.read_csv(f, usecols=[0])) for f in sorted((ROOT / "data" / "processed").glob("*.csv"))}
    o = pd.read_csv(ROOT / "data" / "processed" / "fact_orders.csv", parse_dates=["order_purchase_timestamp"])
    it = pd.read_csv(ROOT / "data" / "processed" / "fact_order_items.csv", usecols=["seller_id", "product_id"])
    pr = pd.read_csv(ROOT / "data" / "processed" / "dim_products.csv")
    cat_col = next(c for c in pr.columns if "category" in c)
    cu = pd.read_csv(ROOT / "data" / "processed" / "dim_customers.csv")
    state_col = next(c for c in cu.columns if c.endswith("state"))
    return {
        "raw_tables": raw, "raw_rows_total": sum(raw.values()),
        "model_tables": model, "model_rows_total": sum(model.values()),
        "facts": {k: v for k, v in model.items() if k.startswith("fact_")},
        "dimensions": {k: v for k, v in model.items() if k.startswith("dim_")},
        "purchase_date_range": [str(o.order_purchase_timestamp.min().date()), str(o.order_purchase_timestamp.max().date())],
        "orders": int(o.order_id.nunique()),
        "customer_states": int(cu[state_col].nunique()),
        "product_categories": int(pr[cat_col].dropna().nunique()),
        "sellers": int(pd.read_csv(ROOT / "data" / "processed" / "dim_sellers.csv", usecols=[0]).iloc[:, 0].nunique()),
        "unique_customers": int(cu["customer_unique_id"].nunique()) if "customer_unique_id" in cu else None,
        "products": int(len(pr)),
        "note": "raw_tables: rows of the 9 original Kaggle CSVs; model_tables: rows of the cleaned star schema in data/processed.",
    }


def timed(cmd, runs):
    times = []
    for _ in range(runs):
        t = time.perf_counter()
        r = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, encoding="utf-8", errors="replace")
        times.append(time.perf_counter() - t)
        if r.returncode:
            sys.exit(f"{' '.join(cmd)} failed:\n{r.stdout[-2000:]}\n{r.stderr[-2000:]}")
    return {"runs_s": [round(x, 2) for x in times], "median_s": round(statistics.median(times), 2)}, r.stdout


def payload():
    files = [ROOT / "docs" / n for n in ("index.html", "app.js", "styles.css")] + sorted((ROOT / "docs" / "data").glob("*.json"))
    out = {}
    for f in files:
        b = f.read_bytes()
        out[str(f.relative_to(ROOT / "docs")).replace("\\", "/")] = {"raw_bytes": len(b), "gzip_bytes": len(gzip.compress(b, 6))}
    tot = {"raw_bytes": sum(v["raw_bytes"] for v in out.values()), "gzip_bytes": sum(v["gzip_bytes"] for v in out.values())}
    return {"files": out, "total": tot, "note": "Files the Pages site loads from its own origin (d3 and fonts come from CDNs and are not counted). gzip level 6, as a static host would serve it."}


def machine():
    cpu, ram = platform.processor(), None
    if sys.platform == "win32":
        import ctypes, winreg
        try:
            k = winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, r"HARDWARE\DESCRIPTION\System\CentralProcessor\0")
            cpu = winreg.QueryValueEx(k, "ProcessorNameString")[0].strip()
        except OSError:
            pass

        class MS(ctypes.Structure):
            _fields_ = [("l", ctypes.c_ulong), ("load", ctypes.c_ulong), ("total", ctypes.c_ulonglong), ("avail", ctypes.c_ulonglong),
                        ("tp", ctypes.c_ulonglong), ("ap", ctypes.c_ulonglong), ("tv", ctypes.c_ulonglong), ("av", ctypes.c_ulonglong), ("x", ctypes.c_ulonglong)]
        m = MS(); m.l = ctypes.sizeof(MS); ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(m)); ram = m.total
    elif Path("/proc/meminfo").exists():
        ram = int(re.search(r"MemTotal:\s+(\d+)", Path("/proc/meminfo").read_text()).group(1)) * 1024
        cpu = next((l.split(":", 1)[1].strip() for l in Path("/proc/cpuinfo").read_text().splitlines() if l.startswith("model name")), cpu)
    elif sys.platform == "darwin":
        ram = int(subprocess.run(["sysctl", "-n", "hw.memsize"], capture_output=True, text=True).stdout)
        cpu = subprocess.run(["sysctl", "-n", "machdep.cpu.brand_string"], capture_output=True, text=True).stdout.strip() or cpu
    node = subprocess.run([NODE, "--version"], capture_output=True, text=True).stdout.strip()
    return {"cpu": cpu, "logical_cores": os.cpu_count(), "ram_gb": round(ram / 2 ** 30, 1) if ram else None,
            "os": f"{platform.system()} {platform.release()} ({platform.version()})", "python": platform.python_version(),
            "pandas": pd.__version__, "node": node}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--runs", type=int, default=3)
    ap.add_argument("--skip-web", action="store_true")
    a = ap.parse_args()
    out = {"measured_on": str(date.today()), "kind": "analytics project: nothing is trained, there is no machine-learning model",
           "machine": machine(), "data_scale": data_scale()}
    print("data scale measured")
    steps = {}
    for name in ("pipeline.py", "analysis.py", "build_docs.py", "validate.py"):
        steps[name], _ = timed([PY, str(ROOT / "src" / name)], a.runs)
        print(f"{name}: {steps[name]}")
    out["pipeline"] = {"runs": a.runs, "statistic": "median wall-clock seconds, run as separate processes in this order", "steps": steps,
                       "end_to_end_median_s": round(sum(s["median_s"] for s in steps.values()), 2)}
    out["dashboard"] = {"payload": payload()}
    if not a.skip_web:
        r = subprocess.run([NODE, str(ROOT / "src" / "benchmark_web.mjs")], cwd=ROOT, capture_output=True, text=True)
        if r.returncode:
            sys.exit("benchmark_web.mjs failed:\n" + r.stderr[-2000:])
        out["dashboard"]["browser"] = json.loads(r.stdout.strip().splitlines()[-1])
        print("browser timings measured")
    # validation: every check including the browser engine, then the planted-error test
    r = subprocess.run([NODE, str(ROOT / "src" / "screenshots.mjs"), "--engine"], cwd=ROOT, capture_output=True, text=True, encoding="utf-8", errors="replace")
    groups = {}
    for m in re.finditer(r"(PASS|FAIL)\s+(\w+)\.\S+\s+(\d+) passed, (\d+) failed", r.stdout):
        g = groups.setdefault(m.group(2), [0, 0]); g[0] += int(m.group(3)); g[1] += int(m.group(4))
    tot = re.search(r"(\d+)/(\d+) checks passed", r.stdout)
    mut = subprocess.run([PY, str(ROOT / "src" / "validate.py"), "--mutation-test"], cwd=ROOT, capture_output=True, text=True, encoding="utf-8", errors="replace")
    caught = re.search(r"(\d+)/(\d+) planted errors caught", mut.stdout)
    out["validation"] = {
        "checks_passed": int(tot.group(1)) if tot else None, "checks_total": int(tot.group(2)) if tot else None,
        "by_source": {k: {"passed": p, "failed": f} for k, (p, f) in groups.items()},
        "sources": {"config": "cohort settings in validation.json vs eda_summary.json",
                    "raw": "recomputed from the 9 raw Kaggle CSVs with separate pandas code and plain loops",
                    "extract": "recomputed from the JSON files the website ships (docs/data)",
                    "engine": "numbers exported from the dashboard's own JavaScript in headless Edge"},
        "mutation_tests_run": int(caught.group(2)) if caught else None, "mutation_tests_caught": int(caught.group(1)) if caught else None,
        "docs_figures_checked": None,
    }
    d = subprocess.run([PY, str(ROOT / "src" / "validate.py"), "--docs-only"], cwd=ROOT, capture_output=True, text=True, encoding="utf-8", errors="replace")
    m = re.search(r"(\d+) figures in docs traced", d.stdout)
    out["validation"]["docs_figures_checked"] = int(m.group(1)) if m else None
    path = ROOT / "reports" / "benchmark.json"
    path.write_text(json.dumps(out, indent=2))
    print(f"wrote {path.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
