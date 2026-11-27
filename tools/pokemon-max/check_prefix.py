"""Independent grid flood and exhaustive opening-order check for the two bound reports.

Checks every reported prefix edge and pickup against table.mjs's separately
encoded grid; at each winning relaxation case checks the per-price correction
by visiting all orders instead of merging states. Run on the same inputs as upper.py.
"""
import argparse
import json
from collections import Counter
from functools import lru_cache
from pathlib import Path

import numpy as np
from prefix_bound import adjust_prefixes, validate_report


def check(table_dir, report_file, bound_files):
    load = lambda p: json.loads(p.read_text(encoding="utf-8"))
    t, report = load(table_dir / "tower.json"), load(report_file)
    groups = validate_report(report_file, t)
    grid, foes, levels = t["tiles"][0], t["foes"], t["levels"]
    d = np.fromfile(table_dir / "damage.bin", dtype="<i2").reshape(31, 35, 6, 10, 10)
    depth = len(groups)

    @lru_cache(None)
    def actual(mask):
        seen, stack, front, items, shop, stair = {0}, [0], set(), Counter(), False, False
        while stack:
            c = stack.pop()
            if grid[c] >= 200:
                items[t["free"][grid[c] - 200]["id"]] += 1
            x, y = c % 13, c // 13
            for xx, yy in ((x-1,y),(x+1,y),(x,y-1),(x,y+1)):
                n = xx + yy * 13
                if not (0 <= xx < 13 and 0 <= yy < 13) or n in seen:
                    continue
                seen.add(n)
                z = grid[n]
                if z == -3:
                    shop = True
                elif z == -2:
                    stair = True
                elif 100 <= z < 200 and not (mask >> (z - 100) & 1):
                    front.add(z-100)
                elif z >= 0:
                    stack.append(n)
        return front, items, shop, stair

    reachable = {0: 1}
    for layer in groups:
        assert set(reachable) == {m for m, _ in layer}
        next_layer = Counter()
        for m, n in layer:
            front, items, shop, stair = actual(m)
            assert not stair and front == set(n["frontier"])
            assert dict(items) == {k:v for k,v in n["accessibleCopies"].items() if v}
            assert shop == ("itemShop" in n["accessibleShops"])
            for f in front:
                next_layer[m | 1 << f] += reachable[m]
        reachable = next_layer
    if depth == 6:
        assert any(actual(m)[3] for m in reachable)
    print(f"{depth} wild battles: {sum(reachable.values())} orders, {len(reachable)} end masks")
    prices = np.array([0.0, .03, .20])
    for path in bound_files:
        bound = load(path)
        case = bound["maximizerOfRelaxation"]
        base, entry = (1, bound["maxTutorialXP"]) if "maxTutorialXP" in bound else (7, 85)
        l0 = case["bossLevels"][0]
        eq, skills = case["equipment"], case["skills"]
        thresholds = np.zeros(31, dtype=int)
        for lev in range(base, 30):
            thresholds[lev+1] = thresholds[lev] + int(levels[lev]["need"])

        @lru_cache(None)
        def gross(f, cap, gears, moves):
            xp, gold = foes[f]["exp"], foes[f]["money"]
            # Individual equip, move, level loops give an independent check on
            # advanced-index ordering in the vectorized bound calculation.
            return np.maximum.reduce([
                gold*(2 if g == 0 else 1)*50/45
                - min(int(d[base:cap+1, f, g, i, j].min()) for i in moves for j in moves)
                + prices * (xp * 3 // 2 if g == 1 else xp)
                for g in gears])

        optional = np.stack([np.maximum(0, gross(f, l0, tuple(eq), tuple(skills))) for f in range(32)], axis=1)

        @lru_cache(None)
        def opening(m, f):
            _, items, shop, _ = actual(m)
            xp = entry + 3*sum(foes[i]["exp"] for i in range(32) if m >> i & 1)//2
            xp += 200*items["ExpCandyXS"] + 1000*items["ExpCandyS"]
            cap = base
            while cap < 30 and xp >= int(levels[cap]["need"]):
                xp -= int(levels[cap]["need"])
                cap += 1
            cap = min(l0, cap + items["RareCandy"])
            moves = set(range(4)) | {levels[l]["skill"] for l in range(1, cap+1)}
            if shop:
                moves |= {8,9}
            return gross(f, cap, tuple(eq if shop else [0,1,2]), tuple(sorted(moves.intersection(skills))))

        best = np.full(len(prices), -np.inf)
        def visit(m, count, collected):
            if count == depth:
                # Price each remaining enemy directly, never subtract a used
                # foe from an accumulated prefix as the production DP does.
                remaining = [i for i in range(32) if not (m >> i & 1)]
                np.maximum(best, collected + optional[:, remaining].sum(axis=1), out=best)
                return
            for f in actual(m)[0]:
                visit(m | (1 << f), count+1, collected + opening(m, f))
        visit(0, 0, np.zeros(len(prices)))
        optimized = optional.sum(axis=1) + adjust_prefixes(
            groups, thresholds, base, entry, levels, d, foes, eq, skills, prices, optional, l0)
        np.testing.assert_allclose(best, optimized, rtol=0, atol=1e-8)
        assert case["xpPrice"] in prices
        j = list(prices).index(case["xpPrice"])
        reserve = levels[1]["hpmax"] + 20*bound["maxTutorialSmallPotions"] if base == 1 else 41
        cash = (54+25-case["netAcquisitionCost"])*50/45
        value = (reserve + bound["groundPotionScore"] + cash + case["levelHPGain"] + case["possibleExtraFullRestore"]
                 + best[j] - prices[j]*case["wildXPNeeded"] - sum(case["optimisticBossDamages"]))
        assert int(np.floor(value+1e-6)) == bound["upperBound"], (value, bound)
        print(f"{path.name}: all orders agree at prices {list(map(float, prices))}; bound case {value:.6f} -> {bound['upperBound']}")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("table_dir", type=Path)
    p.add_argument("report", type=Path)
    p.add_argument("bounds", type=Path, nargs="+")
    a = p.parse_args()
    check(a.table_dir, a.report, a.bounds)
