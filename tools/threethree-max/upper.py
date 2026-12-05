"""Bound the ending score even when the fairy allows multiple preparation visits."""
from collections import Counter
from world import ENEMIES, OUT, cells, damage, index, types
import json

def ceiling():
    resources = Counter(types)
    maximum_attack = 10 + resources[27] + 5 * resources[35]
    maximum_defense = resources[28] + 5 * resources[36]
    potions = resources[31]
    guard = index["F23", 7, 6]
    guard_cost = damage(types[guard], maximum_attack, maximum_defense)
    other_costs = sorted(damage(tile, maximum_attack, maximum_defense)
                         for i, tile in enumerate(types) if tile in ENEMIES and i != guard)
    assert len(other_costs) + 1 == 66 and potions == 8 and guard_cost > 150
    cases = [{"lastVisit": "no HP purchase", "upper": 150 + 300 * potions}]
    for coins, health in [(40, 500), (60, 650)]:
        # Every coin comes from a distinct enemy. The final visit starts with zero coins.
        for earlier in (False, True):
            # An earlier guard kill leaves at most 26 kills for all earlier visits if the final
            # one spends 40+. No prior HP or stat purchase is affordable. The guard alone then
            # costs at least 286, so at least one of the eight bottles was consumed previously.
            bottles = potions - int(earlier)
            other_kills = coins - int(not earlier)
            damage_floor = sum(other_costs[:other_kills]) + (0 if earlier else guard_cost)
            cases.append({"lastVisit": f"HP +{health}", "priorGuard": earlier,
                          "lastVisitBottlesAtMost": bottles, "otherKillsAtLeast": other_kills,
                          "damageAtLeast": damage_floor, "upper": 150 + bottles*300 + health - damage_floor})
    return {"enemies":len(other_costs)+1, "potions":potions, "hpPerPotion":300,
            "maxStatsWithHPPurchase":[maximum_attack,maximum_defense],
            "minimumGuardDamage":guard_cost,"cases":cases,"upper":max(c["upper"] for c in cases)}

if __name__=="__main__":
    result=ceiling()
    (OUT/"universal-upper.json").write_text(json.dumps(result,indent=2),encoding="utf-8")
    print(json.dumps(result))
