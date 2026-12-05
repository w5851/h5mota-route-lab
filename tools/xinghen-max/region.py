"""Build and verify exit states for the Normal sections before skill use."""

import argparse
from collections import defaultdict
from dataclasses import replace
import hashlib
import json
from pathlib import Path
import subprocess

from frontier import dump, export_graph, load, replay_targets
from opening import BOOSTS, DIRECTIONS, DOORS, KEYS, SIZE, Opening, State, additive, coords, loc, neighbor, positions


SECTIONS = {14: (17, (6, 2)), 18: (19, (6, 2))}
WALLS = {"star", "yellowWall"}


def actions(event):
    if isinstance(event, dict):
        event = event["data"]
    return [step for step in event if isinstance(step, dict) and step["type"] != "comment"]


def state_at(row):
    return State(loc(row["floor"], row["x"], row["y"]), row["hp"], row["atk"], row["def"], row["mdef"],
                 row["exp"], row["level"], tuple(row["keys"]), row["counter11"])


def signature(state):
    return (state.atk, state.defense, state.mdef, state.exp, state.level, state.counter, *state.keys)


def restore_prefix(path, row, world, trace, inputs):
    if row["witness"]:
        return load(path.parent / row["witness"] / "prefix.json")["route"]
    prior = load(path)
    entry = prior["baseline"]["entryIndex"]
    first = int(prior["region"][0][3:])
    parent = prior.get("incoming")
    if parent:
        parent = Path(parent)
        incoming = next(r for i, r in enumerate(r for r in load(parent)["exits"] if r["propagate"])
                        if (r["witness"] or f"exit-{i:04}") == row["from"])
        prefix = restore_prefix(parent, incoming, world, trace, inputs)
        start = state_at(incoming["state"])
    else:
        if first == 18:
            raise ValueError("Missing fux18 incoming frontier; regenerate this report with --incoming")
        prefix = inputs[:entry]
        start = state_at(trace["input"][entry])
    region = Region(world, first, start)
    state, route, _ = replay_targets(region, [loc(*p) for p in row["targets"]], graph=True)
    if state.snapshot() != row["state"]:
        raise ValueError("Incoming target sequence does not reproduce its exit")
    return prefix + route


class Region(Opening):
    def __init__(self, world, first, start):
        last, exit_xy = SECTIONS[first]
        self.first = first
        self.last = last
        self.start = start
        self.special_door = -1
        self.exit = loc(last, *exit_xy)
        self.entry_exp = ()
        self.increment = set()
        self.unlock = {}
        self.tiles = {}
        self.floor = {}
        self.boost = {}
        self.enemies = {}
        self.keys = {}
        self.doors = {}
        self.portal = {}
        self.adjacent = {}
        self.empty = self.items = self.decisions = 0
        self.levels = {}
        self.script_battles = frozenset()
        self.left = sum(1 << loc(f, 0, y) for f in range(first, last + 1) for y in range(SIZE))
        self.right = self.left << (SIZE - 1)
        self.top = sum(((1 << SIZE) - 1) << loc(f, 0, 0) for f in range(first, last + 1))
        self.bottom = self.top << (SIZE * (SIZE - 1))
        self.level_rules = world["firstData"]["levelUp"]
        max_exp = self.start.exp
        for num in range(first, last + 1):
            floor = world["regions"][f"fux{num}"]
            assert all(not actions(event) for event in floor["afterBattle"].values())
            assert all(not actions(event) for event in floor["afterGetItem"].values())
            if num != first and (arrival := actions(floor["firstArrive"])):
                assert num == 15 and len(arrival) == 1 and arrival[0]["condition"] == "flag:hard==1"
                assert not arrival[0]["false"]
            for xy in floor["defaultPortals"]:
                x, y = map(int, xy.split(","))
                assert floor["ids"][y][x] in WALLS
                assert all(floor["ids"][ny][nx] in WALLS for dx, dy in DIRECTIONS.values()
                           if 0 <= (nx := x + dx) < SIZE and 0 <= (ny := y + dy) < SIZE)
            for y, row in enumerate(floor["ids"]):
                for x, tile in enumerate(row):
                    p = loc(num, x, y)
                    event = actions(floor["events"].get(f"{x},{y}", []))
                    if p == loc(14, 6, 6):
                        assert tile == "exEnemy98" and event[0]["type"] == "switch"
                        tile, event = None, []  # The preceding entry script hides it.
                    if tile in WALLS:
                        assert not event
                        continue
                    self.tiles[p], self.floor[p] = tile, num
                    self.adjacent[p] = {d: neighbor(p, d) for d in DIRECTIONS}
                    bit = 1 << p
                    if event:
                        transit = event[-1]
                        assert transit["type"] == "changeFloor"
                        if len(event) > 1:
                            assert p == self.exit == loc(19, 6, 2)
                            assert self.check_gear_exit(event[:-1])
                        self.portal[p] = loc(transit["floorId"], *transit["loc"])
                    elif tile is None:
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
                        enemy = world["enemies"][tile]
                        assert enemy["special"] in (0, 1)
                        self.enemies[p] = (enemy["hp"], enemy["atk"], enemy["def"], enemy["experience"],
                                           enemy["special"])
                        max_exp += enemy["experience"]
                        self.decisions |= bit
                    else:
                        raise ValueError(f"Unhandled tile {coords(p)}: {tile}")
        self.landing = self.portal[self.exit]
        assert coords(self.landing)[0] == f"fux{last + 1}"
        self.inner_portals = {p: q for p, q in self.portal.items() if p != self.exit}
        assert all(self.inner_portals.get(q) == p for p, q in self.inner_portals.items())
        self.portal_approaches = {p: self.near(1 << p) for p in self.portal}
        # fux19 has a nonessential invulnerable NPC. Bound its reachability before
        # discarding its EXP, so a future route or data change cannot cross the skill threshold.
        self.remove_invulnerable(max_exp)

    @staticmethod
    def check_gear_exit(steps):
        expected = [("flag:wqup", "10"), ("flag:exSwitch58", "true")]
        expected.extend((f"flag:exVar{i}", f"flag:exVar{i} * 2") for i in range(61, 68))
        return (steps[:2] == [{"type": "function", "function": f"function(){{\ncore.getItem('{item}');\n}}"}
                              for item in ("sword2", "shield2")]
                and [(step["name"], step["value"]) for step in steps[2:] if step["type"] == "setValue"] == expected
                and all(step["type"] == "setValue" for step in steps[2:]))

    def remove_invulnerable(self, max_exp):
        ordinary = sum(boost for field, boost in self.boost.values() if field == "atk")
        potential = self.start.atk + ordinary + sum(
            additive(step, "atk") for row in self.level_rules[self.start.level:] if int(row["need"]) <= max_exp
            for step in actions(row["action"]) if step.get("name") == "status:atk")
        for p, enemy in list(self.enemies.items()):
            if potential <= enemy[2]:
                max_exp -= enemy[3]
                self.decisions ^= 1 << p
                del self.enemies[p]
        for level, row in enumerate(self.level_rules):
            if not level or int(row["need"]) > max_exp:
                continue
            grants = dict.fromkeys(("hp", "atk", "def"), 0)
            for step in actions(row["action"]):
                field = step["name"].removeprefix("status:")
                grants[field] += additive(step, field)
            self.levels[level] = int(row["need"]), grants["hp"], grants["atk"], grants["def"]

    def near(self, mask):
        return (((mask & ~self.left) >> 1) | ((mask & ~self.right) << 1)
                | ((mask & ~self.top) >> SIZE) | ((mask & ~self.bottom) << SIZE))

    def add_exp(self, s, exp):
        s = replace(s, exp=s.exp + exp)
        while s.level in self.levels and s.exp >= self.levels[s.level][0]:
            _, hp, atk, defense = self.levels[s.level]
            s = replace(s, level=s.level + 1, hp=s.hp + hp, atk=s.atk + atk, defense=s.defense + defense)
        return s

    def consume(self, s, p):
        if p == self.exit:
            return replace(s, position=self.landing)
        return super().consume(s, p)

    def cleared_tiles(self, state):
        result = {f"fux{i}": [] for i in range(self.first, self.last + 1)}
        for p in positions(state.cleared):
            floor, x, y = coords(p)
            result[floor].append(f"{x},{y}")
        if self.first == 14:
            result["fux14"].append("6,6")
        return {floor: sorted(xy) for floor, xy in result.items()}

    def calibrate_slice(self, trace, start, end):
        """Check every replay input and battle against the region's original starting state."""
        state = self.start
        battles = {e["index"]: e for e in trace["events"] if e["type"] == "battle" and start <= e["index"] < end}
        order = []
        for row in trace["input"][start:end]:
            i = row["index"]
            self.compare(state, row, i)
            before = state
            state = self.step(state, row["action"])
            if i in battles:
                e = battles[i]
                p = loc(e["floor"], e["tx"], e["ty"])
                if self.tiles[p] != e["id"] or before.hp - state.hp + sum(
                    self.levels[level][1] for level in range(before.level, state.level)) != e["damage"]:
                    raise ValueError(f"Incorrect battle at input {i}: {e}")
            order.extend(positions((state.cleared & ~before.cleared) & self.decisions))
        self.compare(state, trace["input"][end], end)
        return state, order


def graph_search(region, baseline, solver, directory, width, max_states):
    graph = directory / "region.graph"
    raw = directory / "graph-exits.txt"
    report = directory / "search.log"
    export_graph(region, baseline, graph)
    with report.open("w", encoding="utf-8") as log:
        subprocess.run([str(solver.resolve()), str(graph), str(raw), str(width), str(max_states), "--project"],
                       stdout=log, check=True)
    stats = json.loads(report.read_text(encoding="utf-8").splitlines()[-1])
    witnesses = []
    for line in raw.read_text(encoding="utf-8").splitlines():
        hp, atk, defense, mdef, exp, level, yellow, blue, red, counter, *sequence = map(int, line.split())
        expected = State(region.landing, hp, atk, defense, mdef, exp, level, (yellow, blue, red), counter)
        witnesses.append((expected, sequence))
    return witnesses, stats


def pareto(rows):
    """Compare only among equal EXP, level and counters."""
    groups = defaultdict(list)
    for i, (s, *_) in enumerate(rows):
        groups[s.exp, s.level, s.counter].append((i, (s.hp, s.atk, s.defense, s.mdef, *s.keys)))
    kept = set()
    for group in groups.values():
        for i, resources in group:
            if not any(j != i and all(a >= b for a, b in zip(other, resources)) for j, other in group):
                kept.add(i)
    return kept


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("world", type=Path)
    parser.add_argument("full_trace", type=Path)
    parser.add_argument("route", type=Path)
    parser.add_argument("out", type=Path)
    parser.add_argument("--first", type=int, choices=SECTIONS, required=True)
    parser.add_argument("--solver", type=Path, required=True)
    parser.add_argument("--incoming", type=Path, help="Previous region frontier with replay witnesses")
    parser.add_argument("--max-incoming", type=int, help="Limit incoming witnesses for a trial run")
    parser.add_argument("--summary-only", action="store_true", help="Keep action targets without materializing each route")
    parser.add_argument("--width", type=int, default=0)
    parser.add_argument("--max-states", type=int, default=1_000_000)
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    world = load(args.world)
    trace = load(args.full_trace)
    if (not trace["pass"] or trace["sha256"] != hashlib.sha256(args.route.read_bytes()).hexdigest()
            or any(trace["sources"][k]["sha256"] != v for k, v in world["sources"].items())):
        raise ValueError("The route, native transcript and release scripts must match")
    pack = load(args.route)
    inputs = [r["action"] for r in trace["input"]]
    entry = next(r["index"] for r in trace["input"] if r["floor"] == f"fux{args.first}")
    last = SECTIONS[args.first][0]
    exit_index = next(r["index"] for r in trace["input"] if r["floor"] == f"fux{last + 1}")
    entry_state = state_at(trace["input"][entry])
    baseline_region = Region(world, args.first, entry_state)
    baseline, baseline_order = baseline_region.calibrate_slice(trace, entry, exit_index)
    incoming = [(baseline_region, inputs[:entry], "baseline")]
    if args.incoming:
        prior = load(args.incoming)
        if prior["exit"] != f"fux{args.first}" or prior["sources"] != world["sources"]:
            raise ValueError("Previous frontier has a different exit or release")
        incoming = []
        prior_rows = [row for row in prior["exits"] if row["propagate"]]
        for i, row in enumerate(prior_rows[:args.max_incoming]):
            incoming_region = Region(world, args.first, state_at(row["state"]))
            prefix = restore_prefix(args.incoming, row, world, trace, inputs)
            incoming.append((incoming_region, prefix, row["witness"] or f"exit-{i:04}"))
    best = {}
    stats = {}
    for region, prefix, name in incoming:
        group = args.out / ("from-" + name)
        group.mkdir(exist_ok=True)
        rows, report = graph_search(region, baseline, args.solver, group, args.width, args.max_states)
        stats[name] = report
        for state, seq in rows:
            key = signature(state)
            if key not in best or state.hp > best[key][0].hp:
                best[key] = (state, seq, region, prefix, name)
    ranked = sorted(best.values(), key=lambda row: (row[0].hp, signature(row[0])), reverse=True)
    surviving = pareto(ranked)
    exits = []
    for i, (state, seq, region, prefix, name) in enumerate(ranked):
        # Keep a route for every different continuation. EXP and level stay exact for
        # pruning, even when one exit has more of both.
        group = args.out / f"exit-{i:03}"
        record = {"state": state.snapshot(), "targets": [coords(t) for t in seq], "from": name,
                  "propagate": i in surviving, "witness": None}
        if (i in surviving and not args.summary_only) or signature(state) == signature(baseline) or i == 0:
            witnessed, route, checks = replay_targets(region, seq, graph=True)
            if witnessed.snapshot() != state.snapshot():
                raise ValueError(f"Graph and grid disagree: {state.snapshot()} != {witnessed.snapshot()}")
            group.mkdir(exist_ok=True)
            record["witness"] = group.name
            record["cleared"] = region.cleared_tiles(witnessed)
            dump(group / "prefix.json", {**pack, "route": prefix + list(route)})
            checks = [{**c, "index": c["index"] + len(prefix)} for c in checks]
            dump(group / "checkpoints.json", checks)
            dump(group / "plan.json", record)
            if state.exp == baseline.exp and state.level == baseline.level and all(
                    a >= b for a, b in zip((state.hp, state.atk, state.defense, state.mdef, *state.keys),
                                           (baseline.hp, baseline.atk, baseline.defense, baseline.mdef, *baseline.keys))):
                dump(group / "splice.json", {**pack, "route": prefix + list(route) + inputs[exit_index:]})
        exits.append(record)
    result = {"region": [f"fux{i}" for i in range(args.first, last + 1)], "exit": f"fux{last + 1}",
              "sources": world["sources"], "stats": stats, "width": args.width,
              "incoming": str(args.incoming.resolve()) if args.incoming else None,
              "completeForIncoming": bool(stats) and args.max_incoming is None
              and all(not (s["truncated"] or s["stateCapHit"]) for s in stats.values()),
              "autoCollect": "all reachable additive pickups before skills",
              "baseline": {"state": baseline.snapshot(), "entryIndex": entry, "exitIndex": exit_index,
                           "order": [coords(t) for t in baseline_order]}, "exits": exits}
    dump(args.out / "frontier.json", result)
    print(json.dumps({"found": len(exits), "propagate": sum(r["propagate"] for r in exits),
                      "best": exits[0]["state"] if exits else None, "baseline": baseline.snapshot(),
                      "completeForIncoming": result["completeForIncoming"], "incoming": len(stats),
                      "expanded": sum(s["expanded"] for s in stats.values()),
                      "truncated": sum(s["truncated"] for s in stats.values())}))


if __name__ == "__main__":
    main()
