"""Search the regions with equipment and skills, then materialize native routes."""

import argparse
from dataclasses import dataclass, replace
import hashlib
import json
import math
from pathlib import Path
import subprocess

from frontier import contract_graph, dump, load
from opening import BOOSTS, DIRECTIONS, DOORS, KEYS, SIZE, State, additive, coords, loc, neighbor
from region import Region, WALLS, actions, state_at
from timing import heal


LATE = {20: (23, (6, 4)), 24: (27, (6, 10)), 28: (30, (6, 4))}
HIDDEN = {loc(23, x, y) for x, y in [(5, 8), (7, 8), (6, 7)]} | {loc(30, 6, y) for y in (3, 7)}
WAIT = ["right"] + ["move:9:10", "up", "move:7:9", "down"] * 20


@dataclass(frozen=True, slots=True)
class Hero(State):
    ready: tuple = (-1, -1)
    sword: int = 2
    equipped: int = 0
    shield: bool = False
    kills: int = 0
    achievement: int = 0
    power: float | None = None

    def snapshot(self):
        equipment = []
        if self.equipped or self.shield:
            equipment.append(f"sword{self.equipped}" if self.equipped else None)
        if self.shield:
            equipment.append("shield2")
        return {**State.snapshot(self), "ready": list(self.ready), "equipment": equipment}

    def entry(self):
        return {**self.snapshot(), "sword": self.sword, "kills": self.kills, "achievement": self.achievement,
                "power": self.power}

    def compact(self):
        return (self.hp, self.atk, self.defense, self.mdef, *self.keys, self.exp, self.level,
                *self.ready, self.sword, self.kills, self.achievement)


def at_entry(row, floor):
    s = state_at(row)
    ready = row.get("ready", [min(3, row["cooldown"][0]) if s.exp >= 6000 else -1,
                             min(5, row["cooldown"][1]) if s.exp >= 12400 else -1] if "cooldown" in row else [-1, -1])
    equipment = row.get("equipment", [])
    assert not (row.get("power") or row.get("skill"))
    return Hero(s.position, s.hp, s.atk, s.defense, s.mdef, s.exp, s.level, s.keys, s.counter,
                ready=tuple(ready), sword=row.get("sword", 2 if floor == 20 else 3),
                equipped=int(equipment[0][-1]) if equipment and equipment[0] else 0,
                shield="shield2" in equipment, kills=row.get("kills", 0 if floor == 20 else 10),
                achievement=row.get("achievement", 0))


def dominates(a, b):
    # With fixed experience, gear and route flags, the remaining ordinary enemies
    # deal no extra damage for better stats. More ready skills may be left unused.
    fixed = (7, 8, 11, 12, 13)
    return a != b and all(a[i] == b[i] for i in fixed) and all(
        a[i] >= b[i] for i in range(len(a)) if i not in fixed)


class SkillRegion(Region):
    def __init__(self, world, first, start):
        self.first = first
        self.last, xy = LATE[first]
        self.start = start
        self.exit = loc(self.last, *xy)
        self.landing = loc(self.last + 1, 6, 10)
        self.extra_exp = 0
        self.special_door = -1
        self.tiles, self.floor, self.boost, self.enemies = {}, {}, {}, {}
        self.keys, self.doors, self.portal, self.adjacent = {}, {}, {}, {}
        self.empty = self.items = self.decisions = 0
        self.script_battles = frozenset((loc(22, 6, 3),))
        self.left = sum(1 << loc(f, 0, y) for f in range(first, self.last + 1) for y in range(SIZE))
        self.right = self.left << (SIZE - 1)
        self.top = sum(((1 << SIZE) - 1) << loc(f, 0, 0) for f in range(first, self.last + 1))
        self.bottom = self.top << (SIZE * (SIZE - 1))
        self.levels = {}
        for level, row in enumerate(world["firstData"]["levelUp"][:18]):
            if not level:
                continue
            gains = dict.fromkeys(("hp", "atk", "def"), 0)
            for a in actions(row["action"]):
                if a.get("name", "").startswith("status:"):
                    field = a["name"][7:]
                    gains[field] += additive(a, field)
            need = int(row["need"])
            self.levels[level] = need, *gains.values(), {6000: 500, 12400: 600}.get(need, 0)
        for f in range(first, self.last + 1):
            floor = world["regions"][f"fux{f}"]
            assert all(not actions(e) for e in floor["afterGetItem"].values())
            assert all(not actions(e) or (f, xy) == (30, "6,4") for xy, e in floor["afterBattle"].items())
            for y, row in enumerate(floor["ids"]):
                for x, tile in enumerate(row):
                    p = loc(f, x, y)
                    if tile in WALLS:
                        continue
                    self.tiles[p], self.floor[p] = tile, f
                    self.adjacent[p] = {d: neighbor(p, d) for d in DIRECTIONS}
                    bit = 1 << p
                    event = actions(floor["events"].get(f"{x},{y}", []))
                    if p in HIDDEN:
                        self.empty |= bit
                    elif event and event[-1]["type"] == "changeFloor":
                        a = event[-1]
                        self.portal[p] = loc(a["floorId"], *a["loc"])
                        if p == self.exit and self.first == 24:
                            self.extra_exp = sum(additive(a, "experience") for a in event if a.get("name") == "status:experience")
                    elif tile is None:
                        assert not event
                        self.empty |= bit
                    elif tile in BOOSTS:
                        self.boost[p] = BOOSTS[tile], world["values"][tile] * floor["ratio"]
                        self.items |= bit
                    elif tile in KEYS:
                        self.keys[p] = KEYS.index(tile)
                        self.items |= bit
                    elif tile in DOORS:
                        self.doors[p] = DOORS.index(tile)
                        self.decisions |= bit
                    elif tile in world["enemies"]:
                        e = world["enemies"][tile]
                        kinds = e["special"] if isinstance(e["special"], list) else [e["special"]]
                        assert all(k in (0, 1, 4) for k in kinds)
                        assert not event or p in self.script_battles
                        self.enemies[p] = e["hp"], e["atk"], e["def"], e["experience"], sum(kinds)
                        self.decisions |= bit
                    else:
                        raise ValueError(f"Unhandled tile {coords(p)}: {tile}")
        self.inner_portals = {p: q for p, q in self.portal.items() if p != self.exit}
        assert all(self.inner_portals.get(q) == p for p, q in self.inner_portals.items())
        # The last region's exit is a battle followed by a floor change.
        if first != 28:
            assert self.portal[self.exit] == self.landing
        self.portal_approaches = {p: self.near(1 << p) for p in self.portal}

    def equip(self, s, item):
        if item == "shield2" and not s.shield:
            return replace(s, defense=s.defense + 50, mdef=s.mdef + 50, shield=True)
        if item == f"sword{s.sword}" and s.equipped != s.sword:
            assert not s.equipped
            return replace(s, atk=s.atk + {2: 50, 3: 75}[s.sword], equipped=s.sword)
        if item in ("shield2", f"sword{s.sword}"):
            return s
        raise ValueError(f"Unavailable equipment {item}")

    def add_exp(self, s, exp):
        s = replace(s, exp=s.exp + exp)
        while s.level in self.levels and s.exp >= self.levels[s.level][0]:
            _, hp, atk, defense, skill = self.levels[s.level]
            ready = {500: (3, s.ready[1]), 600: (s.ready[0], 5)}.get(skill, s.ready)
            s = replace(s, level=s.level+1, hp=s.hp+hp, atk=s.atk+atk, defense=s.defense+defense, ready=ready)
        assert s.exp < 25200
        return s

    def damage_for(self, p, s):
        hp, atk, defense, _, special = self.enemies[p]
        power = s.power or 0
        hit = s.atk + power - defense
        if hit <= 0:
            return None
        turns = math.ceil(hp / hit)
        per = max(0, atk-s.defense) * (2 if special & 4 else 1)
        return math.floor(max(0, (turns - 1 + (special & 1)) * per - s.mdef) + power)

    def consume(self, s, p):
        if p in self.enemies and not (s.cleared & (1 << p)):
            d = self.damage_for(p, s)
            if d is None or d >= s.hp:
                return None if p in self.script_battles else s
            c1, c2 = s.ready
            ready = (c1 if c1 < 0 else 0 if s.power is not None else min(c1+1, 3),
                     c2 if c2 < 0 else min(c2+1, 5))
            s = self.add_exp(replace(s, hp=s.hp-d, ready=ready, power=None, cleared=s.cleared | (1 << p)),
                             self.enemies[p][3])
            if self.first == 20 and s.kills < 10:
                s = replace(s, kills=s.kills+1)
                if s.kills == 10:
                    s = replace(s, atk=s.atk - (50 if s.equipped == 2 else 0), equipped=0, sword=3)
            return replace(s, position=self.landing) if p == self.exit else s
        if p == self.exit:
            y, b, r = s.keys
            if self.first == 20:
                s = replace(s, keys=(0, 0, r))
            elif self.first == 24:
                s = self.add_exp(replace(s, keys=(0, b, r), achievement=s.achievement+(2 if y else 0)),
                                 self.extra_exp)
            return replace(s, position=self.landing)
        return super().consume(s, p)

    def step(self, s, a):
        if a == "item:500":
            if s.power is not None or s.ready[0] == 3:
                return replace(s, power=None if s.power is not None else s.hp * 0.03)
            return s
        if a == "item:600":
            if s.power is None and s.ready[1] == 5:
                return replace(s, hp=heal(s.hp), ready=(s.ready[0], 0))
            return s
        if a.startswith("equip:"):
            return self.equip(s, a[6:])
        return super().step(s, a)

    @staticmethod
    def compare_native(s, row):
        a = s.snapshot()
        if "ready" not in row:
            row = {**row, "ready": [min(row["cooldown"][i], cap) if s.exp >= exp else -1
                                    for i, (cap, exp) in enumerate(((3, 6000), (5, 12400)))]}
        Region.compare(s, row, row["index"])
        if bool(row["skill"]) != (s.power is not None) or (s.power is not None and not math.isclose(s.power, row["skillPower"])):
            raise ValueError(f"Skill mismatch at {row['index']}: {a}, {s.power}, {row}")

    def calibrate(self, trace, start, end):
        s = self.start
        battles = {e["index"]: e for e in trace["events"] if e["type"] == "battle" and start <= e["index"] < end}
        for row in trace["input"][start:end]:
            i = row["index"]
            self.compare_native(s, row)
            if i in battles:
                e = battles[i]
                p = (loc(e["floor"], e["tx"], e["ty"]) if e["tx"] is not None
                     else self.adjacent[s.position][row["action"]])
                if self.tiles[p] != e["id"] or self.damage_for(p, s) != e["damage"]:
                    raise ValueError(f"Battle mismatch at {i}: {e}")
            if row["action"] == "getNext":
                p = self.adjacent[s.position][row["direction"]]
                assert self.items & (1 << p) and not s.cleared & (1 << p)
                s = replace(self.consume(s, p), position=s.position)
            else:
                s = self.step(s, row["action"])
        self.compare_native(s, trace["input"][end])
        return s, len(battles)

    def graph(self, path, explicit_pickups=0):
        ds, index, rooms, room_ids, neighbors = contract_graph(self, explicit_pickups)
        start = self.start
        if self.first == 20:
            start = self.equip(self.equip(start, "sword2"), "shield2")
        with path.open("w", encoding="utf8") as out:
            def row(*fields):
                print(*fields, file=out)
            row(len(ds), len(rooms), room_ids[start.position], self.first, index[self.exit], self.extra_exp, len(self.levels))
            row(*start.compact())
            for v in self.levels.values():
                row(*v)
            for *gain, ns in rooms:
                row(*gain, len(ns), *ns)
            for p in ds:
                manual = explicit_pickups & (1 << p)
                k = ("p" if manual else "b" if p == self.exit and p in self.enemies else "x" if p == self.exit
                     else "m" if p in self.enemies else "d")
                e = self.enemies.get(p, (0, 0, 0, 0, 0))
                if manual:
                    field, gain = self.boost[p]
                    assert field == "hp"
                    e = (gain, 0, 0, 0, 0)
                ds1 = sorted({index[n] for n in neighbors(p) if n in index})
                rs1 = sorted({room_ids[n] for n in neighbors(p) if n in room_ids})
                row(p, k, self.doors.get(p, -1), *e, len(ds1), *ds1, len(rs1), *rs1)

    def witness(self, sequence, explicit_pickups=0):
        s = self.start
        route, checks = [], []
        waited = False

        def execute(action):
            nonlocal s
            s = self.step(s, action)
            route.append(action)

        def perform(p):
            nonlocal s, waited
            old = s
            s, steps = self.materialize(s, p)
            if s is None or (p != self.exit and not s.cleared & (1 << p)):
                raise ValueError(f"Interaction at {coords(p)} did not clear its target: {old.snapshot()}")
            if not waited and self.first == 20 and coords(old.position)[0] != "fux23" and self.floor.get(p) == 23:
                # Wait east of the landing. Re-entering (6,10) from there
                # would trigger the return portal, so replan the rest.
                before = old
                cut = None
                for i, a in enumerate(steps):
                    before = self.step(before, a)
                    if coords(before.position)[0] == "fux23":
                        cut = i+1
                        break
                assert cut is not None and coords(before.position) == ("fux23", 6, 10)
                for a in WAIT:
                    before = self.step(before, a)
                after, tail = self.materialize(before, p)
                assert after == s
                steps = (*steps[:cut], *WAIT, *tail)
                waited = True
            route.extend(steps)
            if s.sword != s.equipped:
                execute(f"equip:sword{s.sword}")
            checks.append({"index": len(route), **s.snapshot()})

        if self.first == 20:
            execute("equip:sword2")
            execute("equip:shield2")
        pending = ()
        for encoded in sequence:
            p, mode = divmod(encoded, 9)
            healing, blood = divmod(mode, 3)
            if healing == 1:
                execute("item:600")
            if blood == 1:
                execute("item:500")
            for q in pending:
                perform(q)
            pending = ()
            _, picks, _ = self.collect(s, skip=explicit_pickups)
            for q in picks:
                perform(q)
            if healing == 2:
                execute("item:600")
            if blood == 2:
                execute("item:500")
            if explicit_pickups & (1 << p):
                # The graph books this potion with the newly reached room.
                # A skill before that batch must precede the physical pickup.
                pending = (p,)
            else:
                perform(p)
        assert s.position == self.landing
        if self.first == 28:
            if s.ready[1] == 5:
                h = heal(s.hp)
                s = replace(s, hp=h, ready=(s.ready[0], 0))
                route.append("item:600")
            route.extend(["up"] * 7 + ["right"])
        return s, route, checks


def main():
    p = argparse.ArgumentParser(description=__doc__)
    for name in ("world", "trace", "route", "out"):
        p.add_argument(name, type=Path)
    p.add_argument("--first", type=int, choices=LATE, required=True)
    p.add_argument("--solver", type=Path, required=True)
    p.add_argument("--incoming", type=Path)
    p.add_argument("--width", type=int, default=20000)
    p.add_argument("--max-states", type=int, default=500000)
    p.add_argument("--limit", type=int, default=12)
    p.add_argument("--carry-frontier", action="store_true", help="Materialize every nondominated exit")
    p.add_argument("--pickup", action="append", default=[], metavar="FLOOR,X,Y",
                   help="Branch on this potion rather than collecting it as soon as it is reached")
    p.add_argument("--all-potions", action="store_true", help="Make every potion in the region optional")
    p.add_argument("--carry-skill", action="store_true", help="Allow a locked skill through pickups and doors")
    p.add_argument("--order", type=Path, help="Space-separated tile IDs in a fixed battle and door order")
    p.add_argument("--goal", type=int, help="Discard states that cannot reach this HP at the exit")
    p.add_argument("--goal-c1", type=int, choices=range(4), help="Required blood skill cooldown at the fux24 region exit")
    args = p.parse_args()
    if args.goal is not None and (args.first not in (24, 28) or args.goal <= 0):
        p.error("--goal requires fux24 or fux28 and a positive score")
    if (args.goal_c1 is not None) != (args.first == 24 and args.goal is not None):
        p.error("--goal-c1 is required for an fux24 goal and only supported there")
    w, t, pack = map(load, (args.world, args.trace, args.route))
    if not t["pass"] or t["sha256"] != hashlib.sha256(args.route.read_bytes()).hexdigest() or any(
            t["sources"][k]["sha256"] != v for k, v in w["sources"].items()):
        raise ValueError("Route and release trace fingerprints differ")
    first, stop = args.first, LATE[args.first][0]+1
    ins = [r["action"] for r in t["input"]]
    a, b = [next(r["index"] for r in t["input"] if r["floor"] == f"fux{f}") for f in (first, stop)]
    baseline = SkillRegion(w, first, at_entry(t["input"][a], first))
    end, n_battles = baseline.calibrate(t, a, b)
    pickup_tiles = {loc(*map(int, xy.split(","))) for xy in args.pickup}
    if args.all_potions:
        pickup_tiles.update(p for p, (kind, _) in baseline.boost.items() if kind == "hp")
    if any(baseline.boost.get(p, (None,))[0] != "hp" for p in pickup_tiles):
        raise ValueError("Each explicit pickup must be a potion in this region")
    explicit_pickups = sum(1 << p for p in pickup_tiles)
    entries = [(baseline, ins[:a], "baseline")]
    if args.incoming:
        f = load(args.incoming)
        assert f["exit"] == f"fux{first}" and f["sources"] == w["sources"]
        for row in f["exits"]:
            if row["witness"] and row.get("propagate", True):
                path = args.incoming.parent / row["witness"] / "prefix.json"
                entries.append((SkillRegion(w, first, at_entry(row["state"], first)), load(path)["route"], row["witness"]))
    args.out.mkdir(parents=True, exist_ok=True)
    merged = {}
    stats = {}
    for region, prefix, name in entries:
        g = args.out / ("from-" + name)
        g.mkdir(exist_ok=True)
        graph, raw, report = (g / f for f in ("region.graph", "exits.txt", "search.log"))
        region.graph(graph, explicit_pickups)
        cmd = [str(args.solver.resolve()), str(graph), str(raw), str(args.width), str(args.max_states)]
        if args.carry_skill:
            cmd.append("--carry-skill")
        if args.order:
            cmd.extend(("--order", str(args.order.resolve())))
        if args.goal:
            coarse = g / "goal.graph"
            region.graph(coarse)
            cmd.extend(("--goal", str(coarse.resolve()), str(args.goal)))
        if args.goal_c1 is not None:
            cmd.extend(("--goal-c1", str(args.goal_c1)))
        with report.open("w", encoding="utf-8") as log:
            subprocess.run(cmd, stdout=log, check=True)
        stats[name] = json.loads(report.read_text(encoding="utf8").splitlines()[-1])
        for row in raw.read_text(encoding="utf8").splitlines():
            values = list(map(int, row.split()))
            hp, key = values[0], tuple(values[1:14])
            if key not in merged or hp > merged[key][0]:
                merged[key] = hp, key, values[14:], region, prefix, name
    ranked = sorted(merged.values(), key=lambda row: (row[0], row[1]), reverse=True)
    front = {i for i, (hp, key, *_) in enumerate(ranked)
             if not any(dominates((better_hp, *better_key), (hp, *key))
                        for better_hp, better_key, *_ in ranked[:i])} if first != 28 else ({0} if ranked else set())
    exits = []
    for i, (hp, key, seq, region, prefix, name) in enumerate(ranked):
        candidate = {"compact": [hp, *key], "targets": seq, "from": name, "witness": None,
                     "propagate": i in front}
        matching = key == end.compact()[1:]
        if i < args.limit or matching or (i in front and args.carry_frontier):
            state, chunk, checks = region.witness(seq, explicit_pickups)
            actual = state.compact()
            if first == 28 and key[9] == 5:
                # The score includes the post-boss heal. The graph reports its pre-use cooldown.
                actual = (*actual[:10], 5, *actual[11:])
            if actual != (hp, *key):
                raise ValueError(f"Exit {i}: graph and grid disagree: {(hp, *key)} != {actual}")
            group = args.out / f"exit-{i:03}"
            group.mkdir(exist_ok=True)
            candidate.update(state=state.entry(), witness=group.name)
            dump(group / "prefix.json", {**pack, "route": prefix + chunk})
            dump(group / "checkpoints.json", [{**c, "index": c["index"] + len(prefix)} for c in checks])
            dump(group / "plan.json", candidate)
            if first == 28 or matching:
                dump(group / "splice.json", {**pack, "route": prefix + chunk + ([] if first == 28 else ins[b:])})
        exits.append(candidate)
    report = {"region": [f"fux{i}" for i in range(first, stop)], "exit": f"fux{stop}", "sources": w["sources"],
              "baseline": {"state": end.entry(), "entryIndex": a, "exitIndex": b, "battles": n_battles},
              "autoCollect": "all reachable additive pickups except explicit potions; skills before or after the newest batch",
              "explicitPickups": [coords(p) for p in sorted(pickup_tiles)],
              "carrySkill": args.carry_skill,
              "order": str(args.order.resolve()) if args.order else None,
              "goal": args.goal,
              "goalC1": args.goal_c1,
              "stats": stats, "width": args.width, "exits": exits,
              "incoming": str(args.incoming.resolve()) if args.incoming else None,
              "frontierCount": len(front),
              "completeForInputsAndPolicy": not any(s["truncated"] or s["stateCapHit"] for s in stats.values())}
    dump(args.out / "frontier.json", report)
    print(json.dumps({"baseline": end.entry(), "best": exits[0] if exits else None, "found": len(exits),
                      "frontierCount": len(front), "stats": stats}))


if __name__ == "__main__":
    main()
