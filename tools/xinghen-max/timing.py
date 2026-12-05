"""Optimize skill timing for a verified non-skill action sequence."""

import argparse
from collections import defaultdict
from dataclasses import dataclass
import hashlib
import math
from pathlib import Path

from frontier import dump, load


@dataclass(frozen=True)
class Battle:
    index: int
    row: dict
    enemy: dict
    after: int
    learn: tuple

    def damage(self, power):
        enemy = self.enemy
        kinds = enemy["special"]
        kinds = kinds if isinstance(kinds, list) else [kinds]
        assert all(k in (0, 1, 2, 4, 7, 9) for k in kinds)
        hit = self.row["atk"] + power - enemy["def"]
        if hit <= 0:
            return None
        turns = math.ceil(enemy["hp"] / hit)
        per_hit = max(0, enemy["atk"] - (0 if 2 in kinds else self.row["def"]))
        if 4 in kinds:
            per_hit *= 2
        initial = (math.floor(self.row["def"] * 0.9) if 7 in kinds else 0)
        initial += self.row["mdef"] * 3 if 9 in kinds else 0
        return math.floor(max(0, initial + (turns - 1 + (1 in kinds)) * per_hit - self.row["mdef"]) + power)


def heal(hp):
    return math.floor(hp + min(hp * 0.2, 20_000_000))


class Timing:
    def __init__(self, world, trace, entry=0):
        self.trace = trace
        self.inputs = inputs = trace["input"]
        self.win = trace["win"]
        self.entry = entry
        self.battles = {}
        self.grants = defaultdict(list)
        self.delta = {}
        by_index = defaultdict(list)
        for event in trace["events"]:
            if event["index"] >= entry:
                by_index[event["index"]].append(event)
        ready = [None, None]  # None until the corresponding item has been learned.
        power = None
        hp = inputs[entry]["hp"]
        self.learn_at_entry = (inputs[entry]["exp"] >= 6000, inputs[entry]["exp"] >= 12400)
        for k in range(2):
            if self.learn_at_entry[k]:
                ready[k] = inputs[entry]["cooldown"][k]
        assert not inputs[entry]["skill"]
        for i, row in enumerate(inputs[entry:], entry):
            after = inputs[i+1] if i+1 < len(inputs) else self.win
            events = by_index[i]
            fights = [e for e in events if e["type"] == "battle"]
            assert len(fights) <= 1 and row["index"] == i and row["cooldown"][2] == 1
            assert hp == row["hp"] and (power is not None) == bool(row["skill"])
            if power is not None:
                assert math.isclose(power, row["skillPower"])
            assert [r or 0 for r in ready] == row["cooldown"][:2]
            for e in events:
                if e["type"] == "pickup" and e["id"] in ("500", "600"):
                    self.grants[i].append(e["id"] == "600")
            if row["action"] == "item:500":
                if power is not None:
                    power = None
                elif ready[0] is not None and ready[0] >= 3:
                    power = hp * 0.03
                assert after["hp"] == hp
            elif row["action"] == "item:600":
                if power is None and ready[1] is not None and ready[1] >= 5:
                    hp = heal(hp)
                    ready[1] = 0
                assert after["hp"] == hp
            elif fights:
                e, = fights
                battle = Battle(i, row, world["enemies"][e["id"]], after["hp"] - hp + e["damage"],
                                tuple(self.grants[i]))
                damage = battle.damage(power or 0)
                if damage != e["damage"] or hp <= damage:
                    raise ValueError(f"Damage discrepancy at {i}: {damage}, native {e['damage']}")
                hp += battle.after - damage
                if ready[0] is not None:
                    ready[0] = 0 if power is not None else ready[0] + 1
                if ready[1] is not None:
                    ready[1] += 1
                power = None
                self.battles[i] = battle
            else:
                self.delta[i] = after["hp"] - hp
                hp = after["hp"]
            for k in self.grants[i]:
                ready[k] = (3, 5)[k]
        assert hp == self.win["hp"] and [r or 0 for r in ready] == self.win["cooldown"][:2]

    def optimize(self, initial_hp=None):
        inputs = self.inputs
        start = inputs[self.entry]
        threshold = (3, 5)
        initial_cd = tuple(min(c, threshold[k]) if self.learn_at_entry[k] else -1
                           for k, c in enumerate(start["cooldown"][:2]))
        labels = {initial_cd: (initial_hp if initial_hp is not None else start["hp"], ())}
        lo = self.entry
        visited = 0
        for battle_i in [*self.battles, len(inputs) - 1]:
            battle = self.battles.get(battle_i)
            following = {}
            for cooldown, (hp, path) in labels.items():
                # A skill can be inserted immediately before any change in HP or
                # availability, and before the next battle or the terminal event.
                moments = []
                bonus = 0
                active_cd = list(cooldown)
                for i in range(lo, battle_i + 1):
                    if i == lo or i == battle_i or self.delta.get(i, 0) or self.grants.get(i):
                        moments.append((i, bonus, tuple(active_cd)))
                    bonus += self.delta.get(i, 0)
                    for k in self.grants.get(i, ()) if i != battle_i else ():
                        active_cd[k] = threshold[k]
                    if self.grants.get(i) and i != battle_i:
                        moments.append((i+1, bonus, tuple(active_cd)))
                battle_cd = moments[-1][2]
                before = moments[-1][1]
                heal_choices = [(None, 0)]
                heal_choices.extend((i, heal(hp+d) - (hp+d)) for i, d, cd in moments if cd[1] == 5)
                for when_heal, added in heal_choices:
                    skill_choices = [(None, 0)]
                    if battle:
                        skill_choices.extend((i, (hp+d+added)*0.03) for i, d, cd in moments
                                             if cd[0] == 3 and (when_heal is None or i >= when_heal))
                    for when_skill, power in skill_choices:
                        visited += 1
                        cd = list(battle_cd)
                        if when_heal is not None:
                            cd[1] = 0
                        after = hp + before + added
                        if battle:
                            damage = battle.damage(power)
                            if damage is None or damage >= after:
                                continue
                            after += battle.after - damage
                            if cd[0] >= 0:
                                cd[0] = 0 if when_skill is not None else min(3, cd[0]+1)
                            if cd[1] >= 0:
                                cd[1] = min(5, cd[1]+1)
                            for k in battle.learn:
                                cd[k] = threshold[k]
                        else:
                            after += self.delta.get(battle_i, 0)
                        key = tuple(cd)
                        if key in following and following[key][0] >= after:
                            continue
                        uses = ()
                        if when_heal is not None:
                            uses += ((when_heal, "item:600"),)
                        if when_skill is not None:
                            uses += ((when_skill, "item:500"),)
                        following[key] = after, path + uses
            if not following:
                raise ValueError(f"No route survives through input {battle_i}")
            labels = following
            lo = battle_i + 1
        score, path = max(labels.values())
        insertions = defaultdict(list)
        for i, item in path:
            insertions[i].append(item)
        route = []
        for i, row in enumerate(inputs):
            route.extend(insertions[i])
            if i < self.entry or row["action"] not in ("item:500", "item:600"):
                route.append(row["action"])
        return score, path, route, visited


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("world", type=Path)
    parser.add_argument("replay", type=Path)
    parser.add_argument("route", type=Path)
    parser.add_argument("out", type=Path)
    args = parser.parse_args()
    world, trace, pack = map(load, (args.world, args.replay, args.route))
    if (not trace["pass"] or trace["sha256"] != hashlib.sha256(args.route.read_bytes()).hexdigest()
            or any(trace["sources"][k]["sha256"] != v for k, v in world["sources"].items())):
        raise ValueError("Route, native replay and world fingerprints must agree")
    timing = Timing(world, trace)
    score, path, route, visited = timing.optimize()
    args.out.mkdir(parents=True, exist_ok=True)
    dump(args.out / "candidate.json", {**pack, "route": route})
    result = {"baseline": trace["win"]["hp"], "predicted": score, "trials": visited,
              "newSkillActions": path, "inputs": len(route), "calibratedBattles": len(timing.battles)}
    dump(args.out / "timing.json", result)
    print(result)


if __name__ == "__main__":
    main()
