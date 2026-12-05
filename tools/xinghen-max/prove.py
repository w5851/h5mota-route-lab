"""Close the score bound for the stable-tile Normal route to 初入十夜门."""

import argparse
from dataclasses import replace
import hashlib
import json
from pathlib import Path
import subprocess

from bounds import from_values
from frontier import dump, load
from opening import loc
from skills import LATE, SkillRegion, at_entry


# The boundary, equipment and skill arguments in STABLE-MAX.md use this release.
RELEASE = {"name": "xinghen", "version": "Ver 1.2.0", "title": "星痕", "engine": 3309}
WORLD_SHA256 = "1961b2f54ae82e46c16d5a03d5a41b2a21fd22fb266d20d4b51adcac89ecda68"
SOURCES = {
    "main.js": "10ce5c8c132a639d033adb0d2817d8a8943a02fabe7ba0be5faee2196bf8a884",
    "libs.min.js": "1fb55711bf53cf18bd8e1635059cfc5dc6923dc4f7ad566d9601bf80aa8f8fa3",
    "project.min.js": "85d39b3552b9bf085c40fdf6a99fc1ef04861ef7c0e0c2cdadec0cfd1c9b4f2f",
    "floors.min.js": "8773f0bed6db806a170619d01a61ae8499d7dcc2284a0fe7010f48be5a1fbb93",
}


def fingerprint(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def enumerate_exits(solver, world, start, section, folder, cap, *, relaxed=False, goal=None, count=None):
    folder.mkdir()
    region = SkillRegion(world, section, start)
    pickups = 0 if relaxed else sum(1 << p for p, (field, _) in region.boost.items() if field == "hp")
    graph, exits, log = (folder / name for name in ("region.graph", "exits.txt", "search.log"))
    region.graph(graph, pickups)
    cmd = [solver, graph, exits, "0", str(cap), "--relax-power" if relaxed else "--carry-skill"]
    if goal is not None:
        coarse = folder / "goal.graph"
        region.graph(coarse)
        cmd.extend(("--goal", coarse, str(goal)))
        if count is not None:
            cmd.extend(("--goal-c1", str(count)))
    with log.open("w", encoding="utf8") as output:
        subprocess.run(cmd, stdout=output, check=True)
    lines = log.read_text(encoding="utf8").splitlines()
    stats = json.loads(lines[-1])
    if stats["truncated"] or stats["stateCapHit"]:
        raise ValueError(f"Incomplete enumeration: {log}")
    rows = [tuple(map(int, line.split()[:14])) for line in exits.read_text(encoding="utf8").splitlines()]
    if len(rows) != stats["exits"] or max((row[0] for row in rows), default=0) != stats["bestHp"]:
        raise ValueError(f"Exit rows disagree with solver totals: {folder}")
    report = {"dir": folder.name, "start": start.entry(), "mode": "relaxed" if relaxed else "all potions",
              "goal": goal, "bloodCountAtExit": count, "stats": stats}
    if goal is not None:
        report["goalTable"] = json.loads(lines[0])
    return rows, report


def entry_cover(rows, template, count):
    group = [r for r in rows if r[9] == count]
    if not group:
        raise ValueError(f"Expected a fux28 exit with blood count {count}")
    # This is deliberately a componentwise upper state, not a claimed witness.
    # EXP, level, cooldowns and equipment must match within each group.
    fixed = group[0][7:13]
    if any(r[7:13] != fixed for r in group):
        raise ValueError(f"Cannot bound heterogeneous fux28 entries with blood count {count}")
    resources = tuple(max(r[i] for r in group) for i in range(7))
    # The fux27 achievement flag is not read on any route to this ending.
    return from_values(template, (*resources, *fixed, 0), loc(28, 6, 10))


def early_chain(opening, middle, incoming, trace, sources):
    def complete(report, exit_floor, names):
        return (report["exit"] == exit_floor and report["sources"] == sources
                and set(report["stats"]) == names and report["completeForIncoming"]
                and all(not (r["truncated"] or r["stateCapHit"]) for r in report["stats"].values()))

    start = next(r for r in trace["input"] if r["floor"] == "fux14")
    if (not opening["complete"] or opening["sources"] != sources or opening["exit"] != "fux14"
            or opening["stats"]["truncated"] or opening["stats"]["stateCapHit"]
            or len(opening["exits"]) != 1
            or any(start[k] != v for k, v in opening["exits"][0]["state"].items())
            or not complete(middle, "fux18", {"baseline"}) or middle.get("incoming") is not None
            or middle["baseline"]["entryIndex"] != start["index"]):
        raise ValueError("The early proof requires the sole fux14 exit and the complete fux18 frontier")
    retained = [r for r in middle["exits"] if r["propagate"]]
    names = {r["witness"] or f"exit-{i:04}" for i, r in enumerate(retained)}
    if len(names) != len(retained) or not complete(incoming, "fux20", names):
        raise ValueError("The fux20 frontier must process every retained fux18 label")
    exits = [r["state"] for r in incoming["exits"] if r["propagate"]]
    return exits, [{"exit": "fux14", "reached": len(opening["exits"]), "retained": 1},
                   {"exit": "fux18", "reached": len(middle["exits"]), "retained": len(retained)},
                   {"exit": "fux20", "reached": len(incoming["exits"]), "retained": len(exits)}]


def prove(args):
    world, trace, incoming = map(load, (args.world, args.trace, args.incoming))
    win = trace["win"]
    if not (trace["pass"] and trace["importFromTitle"] and win["hard"] == "Normal"
            and trace["meta"] == RELEASE and win["reason"] == "初入十夜门"
            and {k: v["sha256"] for k, v in trace["sources"].items()} == SOURCES
            and win["remaining"] == 0 and not win["norank"] and trace["settlement"]["hp"] == win["hp"]
            and trace["sha256"] == fingerprint(args.route)
            and fingerprint(args.world) == WORLD_SHA256):
        raise ValueError("The replay and the exported world must match the identified release")
    if incoming["incoming"] is None:
        raise ValueError("Missing the incoming fux18 frontier")
    parent = Path(incoming["incoming"]).resolve(strict=True)
    covered, early = early_chain(load(args.opening), load(parent), incoming, trace, world["sources"])
    removes = [(e["where"], e["id"], "\n".join(e["trigger"])) for e in trace["keyArea"]
               if e["name"] == "removeBlock"]
    if (not any(f == "fux23" and tile == "exEnemy92" for f, tile, _ in removes)
            or any(f != "fux23" and "Object.afterBattle" not in stack and "events.getItem" not in stack
                   for f, _, stack in removes)):
        raise ValueError("The witness must finish the fux23 hide callback on its original floor")
    audit = world["boundaryAudit"]
    if (any(audit["crossBoundary"][str(f)] for f in (14, 18, 20, 24, 28, 31, 32))
            or audit["movementTiles"] or audit["movementScripts"]):
        raise ValueError("The extracted world has an unaccounted return path or movement tool")
    arrivals = {f: next(r for r in trace["input"] if r["floor"] == f"fux{f}") for f in (20, 24, 28, 31)}
    calibration = []
    for first, (last, _) in LATE.items():
        start, stop = arrivals[first], arrivals[last + 1]
        region = SkillRegion(world, first, at_entry(start, first))
        _, battles = region.calibrate(trace, start["index"], stop["index"])
        calibration.append({"first": first, "entryIndex": start["index"], "exitIndex": stop["index"],
                            "battlesCompared": battles})
    args.out = args.out.resolve()
    args.out.mkdir(parents=True)
    solver = args.solver.resolve(strict=True)
    score = win["hp"]
    target = score + 1
    result = {"scope": "Normal / 初入十夜门, stable tile events; one-way region boundaries",
              "release": trace["meta"], "sources": trace["sources"], "lowerBound": score,
              "excludeFrom": target, "calibration": calibration, "earlyFrontiers": early,
              "inputs": {k: {"path": str(p.resolve()), "sha256": fingerprint(p)} for k, p in {
                  **{k: getattr(args, k) for k in ("world", "trace", "route", "opening", "incoming", "solver")},
                  "fux18": parent}.items()},
              "fux20": [], "fux24Relaxed": [], "fux28": [], "fux24Count2": []}
    args_out = args.out / "proof.json"

    def run(start, section, name, **options):
        return enumerate_exits(solver, world, start, section, args.out / name, args.max_states, **options)

    fux24_rows = set()
    fux20_starts = [at_entry(row, 20) for row in covered]
    if not fux20_starts:
        raise ValueError("No fux20 inputs to prove")
    for i, start in enumerate(fux20_starts):
        raw, report = run(start, 20, f"fux20-{i:02}-relaxed", relaxed=True)
        if any(row[9] >= 3 for row in raw):
            raise ValueError("A locked skill may enter fux24; this certificate needs another group")
        rows, exact = run(start, 20, f"fux20-{i:02}-exact")
        fux24_rows.update(rows)
        result["fux20"].append({"relaxed": report, "relaxedExitCounts": sorted({r[9] for r in raw}), "exact": exact})
    fux24_starts = [from_values(fux20_starts[0], row, loc(24, 6, 10)) for row in sorted(fux24_rows, reverse=True)]
    result["fux24Entries"] = [start.entry() for start in fux24_starts]
    dump(args_out, result)
    print(f"fux24: {len(fux24_starts)} entries from {len(fux20_starts)} fux20 labels", flush=True)

    fux28_rows = []
    for i, start in enumerate(fux24_starts):
        rows, report = run(start, 24, f"fux24-{i:02}-relaxed", relaxed=True)
        fux28_rows.extend(rows)
        result["fux24Relaxed"].append(report)
    if {row[9] for row in fux28_rows} != set(range(4)):
        raise ValueError("Unexpected fux28 blood cooldown groups")
    witness = at_entry(arrivals[28], 28)
    for count in range(4):
        cap = entry_cover(fux28_rows, fux24_starts[0], count)
        _, report = run(cap, 28, f"fux28-count{count}-relaxed", relaxed=True)
        group = {"count": count, "relaxed": report, "closed": report["stats"]["bestHp"] < target}
        result["fux28"].append(group)
        if not group["closed"] and count == 1:
            rows, group["exact"] = run(cap, 28, "fux28-count1-goal", goal=target)
            group["closed"] = not rows
        elif not group["closed"] and count == 2 and witness.ready[0] == 2 and witness.hp < cap.hp:
            entrance = replace(cap, hp=witness.hp)
            rows, group["atWitnessHp"] = run(entrance, 28, "fux28-count2-goal", goal=target)
            if not rows:
                group["neededHp"] = witness.hp + 1
                _, group["atNeededHp"] = run(replace(entrance, hp=group["neededHp"]), 28,
                                             "fux28-count2-next-hp", goal=target)
                for i, start in enumerate(fux24_starts):
                    _, r = run(start, 24, f"fux24-{i:02}-count2-goal", goal=group["neededHp"], count=2)
                    result["fux24Count2"].append(r)
                group["closed"] = all(r["stats"]["exits"] == 0 for r in result["fux24Count2"])
        print(f"fux28: count {count}, entry cap {cap.hp}, relaxed score {report['stats']['bestHp']}, "
              f"excluded at {target}: {group['closed']}", flush=True)
        dump(args_out, result)
    result["closed"] = all(group["closed"] for group in result["fux28"])
    result["upperBound"] = score if result["closed"] else None
    dump(args_out, result)
    return result["closed"]


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("world", "trace", "route", "incoming", "out"):
        parser.add_argument(name, type=Path)
    parser.add_argument("--opening", type=Path, required=True, help="Complete fux14 frontier from frontier.py")
    parser.add_argument("--solver", type=Path, required=True)
    parser.add_argument("--max-states", type=int, default=1_800_000)
    raise SystemExit(0 if prove(parser.parse_args()) else 1)
