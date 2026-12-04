"""
Approximate Brazilian state boundaries derived from the dataset itself (no external GeoJSON):
each 0.2-degree grid cell takes the state of its nearest zip-prefix centroid (dim_geography),
cells far from any zip are sea/empty unless enclosed by land, a 3x3 majority filter removes
mislabelled specks, and cell edges are traced into one SVG path per state.

Output: dashboard/data/brazil_states.json  rows [{state, d, cx, cy}] in a 1000-wide viewBox.
Usage:  python src/build_geo.py   (after src/pipeline.py)
"""
import json
from collections import Counter, defaultdict, deque
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
STEP, NEAR = 0.2, 0.45  # grid size, max distance (deg) from a zip centroid to count as land


def main():
    g = pd.read_csv(ROOT / "data" / "processed" / "dim_geography.csv")
    g = g[g.state.str.len() == 2]
    lon0, lon1, lat0, lat1 = -74.2, -34.6, -34.0, 5.4
    xs = np.arange(lon0, lon1, STEP) + STEP / 2
    ys = np.arange(lat1, lat0, -STEP) - STEP / 2           # north → south rows
    W, H = len(xs), len(ys)
    gx, gy = np.meshgrid(xs, ys)
    cells = np.c_[gx.ravel(), gy.ravel()]
    pts = g[["lng", "lat"]].to_numpy()
    st = g.state.to_numpy()
    best_d = np.full(len(cells), np.inf)
    best_i = np.zeros(len(cells), dtype=int)
    for k in range(0, len(cells), 2000):                    # brute-force nearest, chunked
        c = cells[k:k + 2000]
        d = ((c[:, None, 0] - pts[None, :, 0]) * np.cos(np.radians(c[:, None, 1]))) ** 2 + (c[:, None, 1] - pts[None, :, 1]) ** 2
        best_i[k:k + 2000] = d.argmin(1)
        best_d[k:k + 2000] = np.sqrt(d.min(1))
    land = (best_d < NEAR).reshape(H, W)
    # morphological closing (disk radius R cells) bridges the gaps between sparse Amazon zips
    R, pad = 12, 14
    disk = [(dr, dc) for dr in range(-R, R + 1) for dc in range(-R, R + 1) if dr * dr + dc * dc <= R * R]
    def morph(a, grow):
        out = np.zeros_like(a) if grow else np.ones_like(a)
        for dr, dc in disk:
            sh = np.roll(np.roll(a, dr, 0), dc, 1)
            out = (out | sh) if grow else (out & sh)
        return out
    big = np.pad(land, pad)
    land = morph(morph(big, True), False)[pad:-pad, pad:-pad]
    # fill enclosed gaps (sparse Amazon interior): anything not reachable from the border is land
    sea = np.zeros_like(land)
    q = deque([(r, c) for r in range(H) for c in (0, W - 1)] + [(r, c) for c in range(W) for r in (0, H - 1)])
    while q:
        r, c = q.popleft()
        if 0 <= r < H and 0 <= c < W and not land[r, c] and not sea[r, c]:
            sea[r, c] = True
            q.extend([(r + 1, c), (r - 1, c), (r, c + 1), (r, c - 1)])
    land = ~sea
    lab = np.where(land, st[best_i].reshape(H, W), "")
    for _ in range(2):                                      # majority filter
        out = lab.copy()
        for r in range(H):
            for c in range(W):
                if not lab[r, c]:
                    continue
                nb = [lab[rr, cc] for rr in range(max(0, r - 1), min(H, r + 2)) for cc in range(max(0, c - 1), min(W, c + 2)) if lab[rr, cc]]
                top, n = Counter(nb).most_common(1)[0]
                if top != lab[r, c] and n >= 6:
                    out[r, c] = top
        lab = out

    k = np.cos(np.radians(-15))
    S = 1000 / ((lon1 - lon0) * k)
    def P(i, j):  # grid vertex (col i, row j) -> svg coords
        return (round(i * STEP * k * S, 1), round(j * STEP * S, 1))

    VB = P(W, H)
    rows = []
    for s in sorted(set(lab[lab != ""])):
        m = lab == s
        # rebuild with lists (a vertex can start two edges at pinch points)
        out = defaultdict(list)
        for r, c in zip(*np.nonzero(m)):
            if r == 0 or not m[r - 1, c]: out[(c, r)].append((c + 1, r))
            if c == W - 1 or not m[r, c + 1]: out[(c + 1, r)].append((c + 1, r + 1))
            if r == H - 1 or not m[r + 1, c]: out[(c + 1, r + 1)].append((c, r + 1))
            if c == 0 or not m[r, c - 1]: out[(c, r + 1)].append((c, r))
        parts = []
        while out:
            start = next(iter(out))
            ring, v = [start], start
            while True:
                nxt = out[v].pop()
                if not out[v]: del out[v]
                if nxt == start: break
                ring.append(nxt); v = nxt
            # drop collinear vertices
            simp = [p for i, p in enumerate(ring)
                    if not ((ring[i - 1][0] == p[0] == ring[(i + 1) % len(ring)][0]) or (ring[i - 1][1] == p[1] == ring[(i + 1) % len(ring)][1]))]
            parts.append("M" + "L".join("%g,%g" % P(*p) for p in simp) + "Z")
        rr, cc = np.nonzero(m)
        cx, cy = P(cc.mean() + 0.5, rr.mean() + 0.5)
        rows.append({"state": s, "d": "".join(parts), "cx": cx, "cy": cy, "cells": int(m.sum()), "vw": VB[0], "vh": VB[1]})
    vb = P(W, H)
    out_path = ROOT / "dashboard" / "data" / "brazil_states.json"
    out_path.write_text(json.dumps(rows, separators=(",", ":")))
    print(len(rows), "states", out_path.stat().st_size // 1024, "KB", "viewBox", vb)


if __name__ == "__main__":
    main()
