"""Tower-specific consumer of the generic static floor-resources prefix graph."""
import json
from pathlib import Path

import numpy as np


def validate_report(path, tower):
    report = json.loads(Path(path).read_text(encoding="utf-8"))
    source = report["source"]
    if (report["schema"], source["towerId"], source["floor"], source["start"]) != (
        "floor-resources/v1", "pokemon_demo", "WildArea", {"x": 0, "y": 0}
    ):
        raise ValueError("Expected the WildArea graph from (0,0)")
    expected = [(f["id"], f["x"], f["y"], f["exp"], f["money"]) for f in tower["foes"] if f["floor"] == 0]
    actual = [(f["id"], f["x"], f["y"], f["baseXp"], f["baseGold"]) for f in report["enemies"]]
    if expected != actual:
        raise ValueError("Enemy coordinates, order or rewards do not match the damage table")
    free = sorted((t["id"], t["x"], t["y"]) for t in tower["free"] if t["floor"] == 0)
    terminals = report["earliestTerminals"]
    if free != sorted((t["id"], t["x"], t["y"]) for t in report["earliestItems"]) or \
       {(t["x"], t["y"]) for t in terminals if t["changeFloor"]} != {(12, 12)} or \
       {(t["x"], t["y"]) for t in terminals if t["shopIds"] == ["itemShop"]} != {(6, 0)}:
        raise ValueError("Ground items, shop or exit mismatch")
    depth = source["prefixDepth"]
    exits = [t["minKills"] for t in terminals if t["changeFloor"]]
    if (depth < 1 or report["coverage"]["lastCompleteDepth"] < depth - 1
        or any(d is None or d < depth for d in exits)):
        raise ValueError("Need complete prefix layers and no earlier exit")
    nodes = {int(n["mask"], 16): n for n in report["prefix"]}
    layer = {0}
    ordered = []
    for k in range(depth):
        if len(layer) != report["layers"][k]["masks"]:
            raise ValueError("Incomplete topology layer")
        group = []
        following = set()
        for m in sorted(layer):
            n = nodes[m]
            if m.bit_count() != k or n["kills"] != k or not n["frontier"]:
                raise ValueError("Bad topology node")
            if n["baseXp"] != sum(f[3] for i, f in enumerate(expected) if m >> i & 1):
                raise ValueError("Bad prefix XP")
            for i in n["frontier"]:
                if not 0 <= i < len(actual) or m & 1 << i:
                    raise ValueError("Bad topology edge")
                following.add(m | 1 << i)
            group.append((m, n))
        ordered.append(group)
        layer = following
    return ordered


def adjust_prefixes(groups, by_lvl, base, entry_xp, levels, damage, foes, gears, skills,
                    lambdas, contribution, l0):
    """For each XP price, replace optional rewards for the first K foes
    by the best ordered legal opening in the static graph. DP stores at
    each mask the largest accumulated correction, independently per price."""
    best = {0: np.zeros(len(lambdas))}
    edge_cache = {}
    for group in groups:
        following = {}
        for mask, n in group:
            copies = n["accessibleCopies"]
            sugar = 200 * copies.get("ExpCandyXS", 0) + 1000 * copies.get("ExpCandyS", 0)
            # Grant an egg on every kill, all reachable sweets before this
            # fight, and postpone Rare Candy in the level calculation. Costs
            # of successive levels increase; this can only raise the ceiling.
            xp = entry_xp + n["baseXp"] * 3 // 2 + sugar
            cap = min(l0, base - 1 + int(np.searchsorted(by_lvl[base:], xp, side="right"))
                      + copies.get("RareCandy", 0))
            has_shop = "itemShop" in n["accessibleShops"]
            eq = gears if has_shop else [0, 1, 2]
            moves = {0, 1, 2, 3}  # also grant RockSmash before its tutorial unlock
            moves.update(lv["skill"] for lv in levels[1:cap+1] if lv["skill"] >= 0)
            if has_shop:
                moves.update(s for s in skills if s in (8, 9))
            moves = sorted(moves.intersection(skills))
            for f in n["frontier"]:
                key = (cap, has_shop, f)
                if key not in edge_cache:
                    # All levels and skill pairs up to the ceiling are allowed,
                    # including impossible sets; damage is favorable to the player.
                    raw = damage[base:cap+1, f][:, eq][:, :, moves][:, :, :, moves].min(axis=(0, 2, 3))
                    gold = foes[f]["money"] * np.array([2 if e == 0 else 1 for e in eq]) * (50/45)
                    ex = foes[f]["exp"]
                    xp_by_gear = np.array([ex * 3 // 2 if e == 1 else ex for e in eq])
                    edge_cache[key] = (gold - raw + lambdas[:, None] * xp_by_gear).max(axis=1) - contribution[:, f]
                nxt = mask | 1 << f
                candidate = best[mask] + edge_cache[key]
                if nxt in following:
                    np.maximum(following[nxt], candidate, out=following[nxt])
                else:
                    following[nxt] = candidate
        best = following
    return np.maximum.reduce(list(best.values()))
