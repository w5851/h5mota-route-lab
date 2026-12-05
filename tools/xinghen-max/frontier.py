"""Enumerate opening exit states and write replay witnesses for selected points."""

import argparse
from collections import deque
import hashlib
import json
import random
import subprocess
from dataclasses import dataclass
from pathlib import Path

from opening import Opening, coords, positions


@dataclass(slots=True)
class Node:
    state: object
    region: int
    parent: object = None
    target: int = -1


def load(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def dump(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def targets(node):
    route = []
    while node.parent is not None:
        route.append(node.target)
        node = node.parent
    return route[::-1]


def state_key(s, region):
    return (s.cleared, region, s.atk, s.defense, s.mdef, s.keys, s.exp, s.level, s.counter)


def replay_targets(o, sequence, *, graph=False):
    """Rebuild actual native actions for an interaction order, verifying each closure."""
    state = o.start
    actions = []
    checkpoints = []

    def perform(p):
        nonlocal state
        state, route = o.materialize(state, p)
        if state is None:
            raise ValueError(f"Fatal generated interaction at {coords(p)}")
        actions.extend(route)
        checkpoints.append({"index": len(actions), **state.snapshot()})

    for target in sequence:
        normalized, picks, region = o.collect(state)
        for pickup in picks:
            perform(pickup)
        if state != normalized or (not graph and not (o.boundary(state, region) & (1 << target))):
            raise ValueError(f"Unexpected normalized state before {coords(target)}")
        perform(target)
    return state, actions, checkpoints


def contract_graph(o, explicit_pickups=0):
    """Contract empty cells and automatic pickups into rooms; keep the paywalls."""
    special = (1 << o.special_door) if o.special_door >= 0 else 0
    assert not explicit_pickups & ~o.items
    decision_positions = list(positions(o.decisions | special | (1 << o.exit) | explicit_pickups))
    decision_index = {p: i for i, p in enumerate(decision_positions)}
    portal_edges = {}
    for p, q in o.inner_portals.items():
        traversable = o.empty | o.items | o.decisions
        for source in positions(o.portal_approaches[p] & traversable):
            portal_edges.setdefault(source, set()).update(positions(o.portal_approaches[q] & traversable))

    def neighbors(p):
        adjacent = [q for q in o.adjacent[p].values() if q >= 0]
        adjacent.extend(sorted(portal_edges.get(p, ())))
        return adjacent

    rooms = []
    room_index = {}
    free = o.empty | (o.items & ~explicit_pickups)
    for p in positions(free):
        if p in room_index:
            continue
        queue = deque([p])
        members = [p]
        room_index[p] = len(rooms)
        while queue:
            here = queue.popleft()
            for target in neighbors(here):
                if (free & (1 << target)) and target not in room_index:
                    queue.append(target)
                    members.append(target)
                    room_index[target] = len(rooms)
        gains = dict.fromkeys(("hp", "atk", "defense", "mdef", 0, 1, 2), 0)
        boundary = set()
        for cell in members:
            if cell in o.boost:
                attribute, gain = o.boost[cell]
                gains[attribute] += gain
            if cell in o.keys:
                gains[o.keys[cell]] += 1
            boundary.update(decision_index[n] for n in neighbors(cell) if n in decision_index)
        rooms.append((*gains.values(), sorted(boundary)))

    if o.start.position not in room_index:
        raise ValueError(f"The initial landing {coords(o.start.position)} is not ordinary floor")
    return decision_positions, decision_index, rooms, room_index, neighbors


def export_graph(o, baseline, path):
    decision_positions, decision_index, rooms, room_index, neighbors = contract_graph(o)
    with path.open("w", encoding="utf-8") as out:
        def row(*fields):
            print(*fields, file=out)
        row(len(decision_positions), len(rooms), room_index[o.start.position],
            decision_index.get(o.special_door, -1), decision_index[o.exit], baseline.hp,
            baseline.atk, baseline.defense, baseline.mdef, baseline.exp, *baseline.keys, baseline.counter)
        row(o.start.hp, o.start.atk, o.start.defense, o.start.mdef, *o.start.keys,
            o.start.exp, o.start.level, o.start.counter)
        row(sum(o.entry_exp), len(o.levels))
        for effect in o.levels.values():
            row(*effect)
        for hp, atk, defense, mdef, yellow, blue, red, boundary in rooms:
            row(hp, atk, defense, mdef, yellow, blue, red, len(boundary), *boundary)
        for p in decision_positions:
            kind = "d" if p in o.doors else "m" if p in o.enemies else "s" if p == o.special_door else "x"
            need = o.doors.get(p, -1)
            hp, atk, defense, exp, first = o.enemies.get(p, (0, 0, 0, 0, 0))
            unlock = {None: 0, "eq": 1, "ge": 2}[o.unlock.get(p)]
            decision_neighbors = sorted({decision_index[n] for n in neighbors(p) if n in decision_index})
            room_neighbors = sorted({room_index[n] for n in neighbors(p) if n in room_index})
            row(p, kind, need, hp, atk, defense, exp, first, int(p in o.increment), unlock,
                len(decision_neighbors), *decision_neighbors, len(room_neighbors), *room_neighbors)


def follow(o, order):
    """Try a specified decision order, taking available items before each decision."""
    state, _, region = o.collect(o.start)
    node = Node(state, region)
    for target in order + [o.exit]:
        if not o.boundary(node.state, node.region) & (1 << target):
            # An isolated landing cannot be treated as freely reversible.
            crossing = next((p for p, q in o.inner_portals.items()
                             if o.floor[p] < o.floor[target] == o.floor[q]
                             and o.boundary(node.state, node.region) & (1 << p)), None)
            if crossing is not None:
                state, _, region = o.collect(o.consume(node.state, crossing))
                node = Node(state, region, node, crossing)
        if not o.boundary(node.state, node.region) & (1 << target):
            return None
        state = o.consume(node.state, target)
        if state is None or state == node.state:
            return None
        if target == o.exit:
            return Node(state, 1 << state.position, node, target)
        state, _, region = o.collect(state)
        node = Node(state, region, node, target)
    raise AssertionError("Decision order did not terminate")


def search(o, baseline, order, width, trials, rng):
    """The beam uses only rank to spend its budget. It retains separate exit masks."""
    state, _, region = o.collect(o.start)
    pool = [Node(state, region)]
    seen = {state_key(state, region): state.hp}
    exits = {}
    next_pool = {}
    stats = dict(expanded=0, generated=0, deduplicated=0, truncated=0,
                 orderTrials=0, reachableOrders=0)
    door_triggers = sum(1 << p for p in o.unlock)
    late_door_triggers = sum(1 << p for p in o.unlock if o.unlock[p] == "ge")
    target_order = {p: i for i, p in enumerate(order)}
    baseline_hp = baseline.hp

    def keep(node):
        s = node.state
        key = state_key(s, node.region)
        old = exits.get(key)
        if old is None or s.hp > old.state.hp:
            exits[key] = node

    def beam_rank(node):
        s = node.state
        remaining = o.decisions & ~s.cleared
        progress = min((target_order.get(p, 80) for p in positions(remaining)), default=80)
        return (s.hp + 75 * s.atk + 85 * s.defense + 30 * s.mdef
                + 30 * s.keys[0] + 25 * s.keys[1] + 1.4 * s.exp + 8 * progress)

    # A fixed order gives a useful incumbent even if a width limit drops a mandatory branch.
    incumbent = follow(o, order)
    if incumbent is not None:
        keep(incumbent)
    best_order = order[:]
    best_hp = max(baseline_hp, incumbent.state.hp if incumbent else 0)
    for _ in range(trials):
        pick = rng.randrange(len(order))
        other = min(len(order) - 1, max(0, pick + rng.randint(-18, 18)))
        candidate = best_order[:]
        p = candidate.pop(pick)
        candidate.insert(other, p)
        stats["orderTrials"] += 1
        node = follow(o, candidate)
        if node is not None:
            stats["reachableOrders"] += 1
            keep(node)
            if node.state.hp >= best_hp:
                best_order = candidate
                best_hp = node.state.hp

    while pool:
        for node in pool:
            s = node.state
            if seen.get(state_key(s, node.region)) != s.hp:
                continue
            stats["expanded"] += 1
            for p in positions(o.boundary(s, node.region)):
                next_state = o.consume(s, p)
                if next_state is None or next_state == s:
                    continue
                stats["generated"] += 1
                if p == o.exit:
                    keep(Node(next_state, 1 << next_state.position, node, p))
                    continue
                remaining_triggers = (late_door_triggers if next_state.counter >= 13 else door_triggers)
                if not next_state.cleared & (1 << o.special_door) and not remaining_triggers & ~next_state.cleared:
                    continue
                next_state, _, connected = o.collect(next_state)
                key = state_key(next_state, connected)
                if next_state.hp <= seen.get(key, -1):
                    stats["deduplicated"] += 1
                    continue
                seen[key] = next_state.hp
                next_pool[key] = Node(next_state, connected, node, p)
        pool = sorted(next_pool.values(), key=beam_rank, reverse=True)
        next_pool.clear()
        if len(pool) > width:
            discarded = pool[width:]
            stats["truncated"] += len(discarded)
            for node in discarded:
                seen.pop(state_key(node.state, node.region), None)
            pool = pool[:width]
    return exits, stats


def run_graph(o, baseline, args):
    graph_file = args.out / "opening.graph"
    export_graph(o, baseline, graph_file)
    raw = args.out / "graph-exits.txt"
    report = args.out / "search.log"
    with report.open("w", encoding="utf-8") as log:
        subprocess.run([str(args.solver.resolve()), str(graph_file), str(raw), str(args.width),
                        str(args.max_states)], stdout=log, check=True)
    stats = json.loads(report.read_text(encoding="utf-8").splitlines()[-1])
    exits = []
    for line in raw.read_text(encoding="utf-8").splitlines():
        hp, atk, defense, mdef, exp, level, yellow, blue, red, counter, *targets = map(int, line.split())
        state, route, checks = replay_targets(o, targets, graph=True)
        expected = [hp, atk, defense, mdef, exp, level, yellow, blue, red, counter]
        if [state.hp, state.atk, state.defense, state.mdef, state.exp, state.level,
                *state.keys, state.counter] != expected:
            raise ValueError(f"Compact graph and tile model disagree: {expected}, {state.snapshot()}")
        exits.append((state, targets, route, checks, checks[-2]))
    return exits, stats


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("world", type=Path)
    parser.add_argument("prefix_trace", type=Path)
    parser.add_argument("full_trace", type=Path)
    parser.add_argument("baseline_route", type=Path)
    parser.add_argument("out", type=Path)
    parser.add_argument("--width", type=int, default=512)
    parser.add_argument("--trials", type=int, default=1000)
    parser.add_argument("--witnesses", type=int, default=12)
    parser.add_argument("--solver", type=Path, help="Use the compact graph executable; --width 0 disables the beam")
    parser.add_argument("--max-states", type=int, default=4_000_000, help="Stop before exceeding this many states in a graph layer")
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    o = Opening(load(args.world))
    trace = load(args.prefix_trace)
    long_trace = load(args.full_trace)
    baseline, order, inputs, arrivals = o.calibrate(trace)
    if not trace["pass"] or any(o.sources[name] != trace["sources"][name]["sha256"] for name in o.sources):
        raise ValueError("Prefix verification and world script hashes must match")
    full_actions = [row["action"] for row in long_trace["input"]]
    if (not long_trace["pass"] or full_actions[:len(inputs)] != inputs
            or long_trace["input"][len(inputs)]["floor"] != "fux14"
            or long_trace["sha256"] != hashlib.sha256(args.baseline_route.read_bytes()).hexdigest()):
        raise ValueError("The suffix has to come from the matching full replay")
    suffix = full_actions[len(inputs):]
    pack = load(args.baseline_route)
    if args.solver:
        graph, stats = run_graph(o, baseline, args)
        summaries = [(state, sequence, route, checks, pre)
                     for state, sequence, route, checks, pre in graph]
        complete = stats["truncated"] == 0 and not stats["stateCapHit"]
    else:
        if args.width <= 0:
            parser.error("The tile beam requires a positive width")
        exits, stats = search(o, baseline, order, args.width, args.trials, random.Random(13014))
        summaries = [(n.state, targets(n), None, None, n.parent.state.snapshot()) for n in exits.values()]
        complete = False
    ranked = sorted(summaries, key=lambda n: (n[0].hp, n[0].atk, n[0].defense, n[0].mdef, n[0].exp,
                                              n[0].keys), reverse=True)
    baseline_key = state_key(baseline, 1 << baseline.position)
    def matches_baseline(row):
        return state_key(row[0], 1 << row[0].position) == baseline_key
    matching = next(filter(matches_baseline, ranked), None)
    prioritized = ([matching] if matching else []) + [row for row in ranked if row is not matching]
    witness_ids = {}
    for i, (state, sequence, route, checkpoints, pre) in enumerate(prioritized[:args.witnesses]):
        if route is None:
            witnessed, route, checkpoints = replay_targets(o, sequence)
            if witnessed != state:
                raise ValueError(f"Generated witness disagrees with exit state {witnessed} != {state}")
        group = args.out / f"exit-{i:02}"
        group.mkdir(exist_ok=True)
        dump(group / "checkpoints.json", checkpoints)
        dump(group / "prefix.json", {**pack, "route": route})
        dump(group / "plan.json", {"state": state.snapshot(), "preExit": pre,
                                  "cleared": state.cleared_tiles(), "targets": [coords(p) for p in sequence]})
        witness_ids[state_key(state, 1 << state.position)] = group.name
        if state.snapshot() | {"hp": baseline.hp} == baseline.snapshot() and state.cleared == baseline.cleared:
            dump(group / "splice.json", {**pack, "route": route + suffix})
    # Keep the full decision sequence for each distinct state, even when a replay was not materialized.
    output = {"region": ["fux9", "fux10", "fux11", "fux12", "fux13"], "exit": "fux14",
              "width": args.width, "complete": complete, "autoCollect": "all reachable additive pickups",
              "stats": stats, "sources": o.sources, "boundaryAudit": o.boundary_audit,
              "calibration": {"inputs": len(inputs), "decisions": len(order), "arrivals": arrivals,
                              "prefixReplaySha256": trace["sha256"]},
              "baseline": {"state": baseline.snapshot(), "cleared": baseline.cleared_tiles(),
                           "score": long_trace["win"]["hp"]},
              "exits": [{"state": s.snapshot(), "cleared": s.cleared_tiles(),
                         "targets": [coords(p) for p in sequence],
                         "witness": witness_ids.get(state_key(s, 1 << s.position))}
                        for s, sequence, _, _, _ in ranked]}
    dump(args.out / "frontier.json", output)
    print(json.dumps({"found": len(ranked), "best": ranked[0][0].snapshot() if ranked else None,
                      "bestMatchingBaseline": matching[0].snapshot() if matching else None,
                      "complete": output["complete"], **stats}, ensure_ascii=False))


if __name__ == "__main__":
    main()
