"""Compose the relaxed skill bounds for stable Normal gameplay through fux31."""

import argparse
from dataclasses import replace
import hashlib
import json
from pathlib import Path
import subprocess

from frontier import dump, load
from opening import loc
from skills import SkillRegion, at_entry, dominates


def from_values(state, values, landing):
    hp, atk, defense, mdef, y, b, r, exp, level, c1, c2, sword, kills, achievement = values
    return replace(state, position=landing, hp=hp, atk=atk, defense=defense, mdef=mdef, keys=(y, b, r),
                   exp=exp, level=level, ready=(c1, c2), sword=sword, equipped=sword, shield=True,
                   kills=kills, achievement=achievement)


def frontier(rows):
    ranked = sorted(set(rows), reverse=True)
    return [row for i, row in enumerate(ranked) if not any(dominates(a, row) for a in ranked[:i])]


def run(solver, region, folder, cap):
    folder.mkdir(parents=True, exist_ok=True)
    graph = folder / "region.graph"
    result = folder / "exits.txt"
    log = folder / "search.log"
    region.graph(graph)
    with log.open("w", encoding="utf8") as f:
        subprocess.run([str(solver), str(graph), str(result), "0", str(cap), "--relax-power"], stdout=f, check=True)
    stat = json.loads(log.read_text(encoding="utf8").splitlines()[-1])
    if stat["stateCapHit"] or stat["truncated"]:
        raise ValueError(f"Search did not finish: {log}")
    return [tuple(map(int, raw.split()[:14])) for raw in result.read_text(encoding="utf8").splitlines()], stat


def main():
    p = argparse.ArgumentParser(description=__doc__)
    for name in ("world", "incoming", "trace", "route", "out"):
        p.add_argument(name, type=Path)
    p.add_argument("--solver", type=Path, required=True)
    p.add_argument("--max-states", type=int, default=1_600_000)
    args = p.parse_args()
    world, incoming, trace = map(load, (args.world, args.incoming, args.trace))
    assert trace["pass"] and trace["sha256"] == hashlib.sha256(args.route.read_bytes()).hexdigest()
    assert incoming["exit"] == "fux20" and incoming["sources"] == world["sources"]
    assert incoming["completeForIncoming"]
    assert all(trace["sources"][k]["sha256"] == v for k, v in world["sources"].items())
    for f in (14, 18, 20, 24, 28, 31, 32):
        assert not world["boundaryAudit"]["crossBoundary"][str(f)]
    assert not world["boundaryAudit"]["movementTiles"] and not world["boundaryAudit"]["movementScripts"]
    starts = [at_entry(row["state"], 20) for row in incoming["exits"] if row["propagate"]]
    summary = {"sources": world["sources"], "lowerBound": trace["win"]["hp"],
               "scope": "stable tile events, Normal, original cooldowns, optional pickup timing relaxed",
               "inputs": [s.entry() for s in starts], "sections": {}}
    for first, target in ((20, 24), (24, 28), (28, 31)):
        merged, stats = [], []
        for i, start in enumerate(starts):
            rows, stat = run(args.solver.resolve(), SkillRegion(world, first, start),
                             args.out / f"fux{first}" / f"from-{i:02}", args.max_states)
            merged.extend(rows)
            stats.append({"start": start.entry(), **stat})
        assert merged
        reduced = frontier(merged) if first != 28 else [max(merged)]
        starts = [from_values(starts[0], row, loc(target, 6, 10)) for row in reduced]
        summary["sections"][f"fux{first}"] = {"runs": stats, "rawExitCount": len(merged),
                                                  "exits": [s.entry() for s in starts], "best": max(merged)[0]}
        print(json.dumps({"section": first, "best": max(merged)[0], "incoming": len(stats),
                          "outgoing": len(starts), "expanded": sum(s["expanded"] for s in stats)}), flush=True)
        dump(args.out / "bounds.json", summary)
    summary["upperBound"] = starts[0].hp
    if summary["upperBound"] < summary["lowerBound"]:
        raise ValueError("Relaxed upper result is below the verified route")
    dump(args.out / "bounds.json", summary)


if __name__ == "__main__":
    main()
