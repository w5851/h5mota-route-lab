"""Search distinct neighborhoods with exact movement and retain each improved ledger."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import random
import shutil
import subprocess
import time


SHOES = [203, 175, 120, 124, 154, 186, 211, 223, 29, 48, 50]
EARLY = [203, 175, 145, 370, 218, 101, 173, 171, 396, 185, 169, 200,
         215, 440, 168, 153, 138, 123, 108, 107, 91, 105, 120, 121, 346,
         75, 45, 15, 31, 256, 0, 1, 93, 61, 94, 124, 78, 159, 199]
NORTH = [25, 26, 38, 22, 21, 20, 36, 51, 52, 50, 49, 64, 48, 47, 3, 4,
         229, 17, 42, 43, 44, 29, 54, 81, 104, 134]
EAST = [147, 162, 163, 164, 149, 134, 179, 193, 208, 223, 224, 177, 132,
        102, 100, 73, 89, 104, 298, 58, 59, 43, 44, 29, 14, 239, 13, 12,
        11, 236, 26, 25, 21, 20, 42]
MIDDLE = [93, 61, 94, 319, 124, 141, 142, 82, 83, 84, 309, 98, 128, 114,
          143, 221, 126, 86, 71, 87, 70, 154, 199, 198, 213, 197, 196,
          421, 210, 211, 151, 165, 150, 78, 137, 186, 110, 96, 159]


def read_ledger(file):
    lines = file.read_text().splitlines()
    rows = [list(map(int, row.split())) for row in lines[2:]]
    if not rows or rows[-1][0] != 112 or any(len(r) != 13 for r in rows) or any(r[3] <= 0 for r in rows[:-1]):
        raise ValueError(f"Invalid ledger at {file}")
    return rows[-1][3], tuple(r[0] for r in rows)


def join_ids(values):
    return ",".join(map(str, values))


def neighborhood(rng, actions, mode):
    ids = set(actions)
    omitted, delayed, added, flags = [], [], [], []
    if mode == "coin":
        pool = EARLY + MIDDLE
        bat = rng.choice([218, 15, 1, 108, 93, 189])
        if bat in ids and actions.index(bat) < actions.index(220):
            delayed.append(bat)
        if rng.random() < .8:
            eligible = [s for s in [185, 153, 120, 124, 175, 203] if s in ids]
            omitted = rng.sample(eligible, min(len(eligible), rng.randint(1, 2)))
        if rng.random() < .23:
            group, anchor = rng.choice([([199, 198], 98), ([159, 147, 162], 98),
                                        ([58, 59], 98), ([25], 98), ([78], 98)])
            if anchor in ids and anchor not in omitted:
                added.extend(group)
                flags.append(f"add={join_ids(group)}@{anchor}")
    elif mode == "doors":
        pool = NORTH + SHOES
        omitted = [rng.choice([22, 51, 44, 58, 197, 185, 153])]
        if rng.random() < .52:
            eligible = [s for s in SHOES if s in ids]
            omitted += rng.sample(eligible, min(len(eligible), rng.randint(1, 2)))
        if rng.random() < .67:
            flags.append("skipshop=36")
        if rng.random() < .52:
            d, at = rng.choice([(19, 49), (65, 50), (63, 48), (53, 52), (148, 163), (167, 151)])
            if at in ids and at not in omitted:
                added.append(d)
                flags.append(f"add={d}@{at}")
    elif mode == "shoes":
        eligible = [s for s in SHOES if s in ids]
        omitted = rng.sample(eligible, min(len(eligible), rng.randint(1, 4)))
        pool = SHOES + rng.choice([EARLY, MIDDLE, NORTH, EAST])
    elif mode == "vamp":
        pool = EAST + NORTH
        if 42 not in ids and rng.random() < .62:
            flags.append("add=42@29")
            added.append(42)
        if rng.random() < .2:
            omitted.append(21)
        if rng.random() < .2:
            omitted.append(22)
    else:
        pool = rng.choice([SHOES + NORTH, EAST, EARLY, MIDDLE, NORTH, MIDDLE + EAST])
    omitted = list(dict.fromkeys(x for x in omitted if x in ids))
    if omitted:
        flags.append("omit=" + join_ids(omitted))
    if delayed:
        flags.append("late=" + join_ids(delayed))
    always = list(dict.fromkeys(added + delayed))
    pool = sorted((set(pool) & ids) - set(omitted) - set(always))
    count = min(len(pool), rng.choice([8, 9, 10, 11, 12]) - len(always))
    return sorted(always + rng.sample(pool, count)), flags


def run(args):
    base, job, root = (Path(p).resolve() for p in (args.base, args.job, args.out))
    root.mkdir(exist_ok=False)
    start = time.time()
    rng = random.Random(args.rng)
    seed = Path(args.seed).resolve()
    score, actions = read_ledger(seed)
    best, active = score, seed
    archive = root / f"score-{score}.txt"
    shutil.copyfile(seed, archive)
    sources = {"best": (score, archive, actions)}
    if args.alternates:
        for source in args.alternates:
            path = Path(source).resolve()
            value, candidate_actions = read_ledger(path)
            sources[("seed", path)] = (value,path,candidate_actions)
    attempts = feasible = errors = 0
    last_status = 0
    modes = (["coin", "coin", "shoes", "plain", "plain", "doors"] if args.style == "coin"
             else ["doors", "shoes", "vamp", "plain", "plain", "vamp"])
    with (root / "trials.jsonl").open("a", encoding="utf-8", buffering=1) as log:
        while time.time() - start < args.seconds and (not args.target or best < args.target):
            attempts += 1
            base_score, active, actions = sources["best"] if rng.random() < (.49 if args.free else .78) else rng.choice(list(sources.values()))
            mode = rng.choice(modes)
            floats, flags = neighborhood(rng, actions, mode)
            if args.free:
                if mode == "plain" and rng.random() < .4:
                    anchor = rng.randrange(len(actions) - 1)
                    pool = [g for g in actions[max(0, anchor-14):anchor+15] if g < 450 and g not in (220,112)]
                    floats = sorted(rng.sample(pool,min(len(pool),rng.choice([9,10,11,12]))))
                optional = [e for e in floats if (e in SHOES or e in [21,42,52,43,64,54,81,78,198,87,47,118,20,179,177,132,15,1,108,218])]
                if optional:
                    flags.append("optional=" + join_ids(optional))
                flags.append("cashout")
            if args.wide:
                fixed = set()
                for flag in flags:
                    if flag.startswith(("add=", "late=")):
                        fixed.update(map(int,flag.split("=")[1].split("@")[0].split(",")))
                excluded = set()
                for flag in flags:
                    if flag.startswith("omit="):
                        excluded.update(map(int,flag[5:].split(",")))
                available = [g for g in actions if g<546 and g not in (220,112) and g not in excluded]
                if rng.randrange(2):
                    targets = [g for g in floats if g in available]
                    anchor = available.index(rng.choice(targets)) if targets else rng.randrange(len(available))
                    span = rng.randint(5,12)
                    near = available[max(0,anchor-span):anchor+span+1]
                else:
                    sectors = [EARLY, MIDDLE, NORTH, EAST, SHOES + [450,451,452,453,454,482]]
                    near = [g for g in rng.choice(sectors) if g in available]
                size = rng.randint(15,21)
                addable = sorted(set(near)-set(floats)-excluded)
                floats = sorted(set(floats)|set(rng.sample(addable,min(len(addable),max(0,size-len(floats)))))|fixed)
                flags = [f for f in flags if not f.startswith("optional=")]
                elective = [g for g in floats if g in SHOES or g in (21,42,52,43,64,54,81,78,198,87,47,20,179,177,132,15,1,108,218,19,22,51,197,58,44) or 450<=g<546]
                if elective:
                    flags.append("optional="+join_ids(elective))
            case = root / f"case-{attempts:06d}"
            exe = "subset_wide.exe" if args.wide else "subset_free.exe" if args.free else "subset_economy.exe"
            command = [str(job / exe), str(active), "-1", str(case), *map(str, floats), *flags]
            try:
                result = subprocess.run(command, cwd=base, stdin=subprocess.DEVNULL,
                                        capture_output=True, timeout=20)
                if result.returncode:
                    raise ValueError(result.stderr.decode(errors="replace").strip()[:250])
                rec = {"trial": attempts, "from": active.name, "base_score": base_score, "mode": mode, "free": floats, "flags": flags}
                status = case / "status.json"
                if status.exists():
                    value = json.loads(status.read_text())["best"]
                    candidate = case / f"score-{value}.txt"
                    actual, order = read_ledger(candidate)
                    if value != actual:
                        raise ValueError("score does not match the final interaction")
                    feasible += 1
                    rec["score"] = value
                    if value > best:
                        archive = root / candidate.name
                        shutil.copyfile(candidate, archive.with_suffix(".tmp"))
                        os.replace(archive.with_suffix(".tmp"), archive)
                        best = value
                        sources["best"] = (value, archive, order)
                    elif value >= best - 550 and flags and mode not in sources:
                        sources[mode] = (value, candidate, order)
                    elif mode in sources and sources[mode][0] < value and value < best:
                        sources[mode] = (value, candidate, order)
                    if args.free and value >= best-900:
                        key = ("class",sum(x>=546 for x in order),tuple(x in order for x in (21,42,22,51,19,197)),
                               tuple(x in order and order.index(x)<order.index(220) for x in (218,15,1,108)),
                               21 in order and 104 in order and order.index(21)<order.index(104))
                        if key not in sources or value>sources[key][0]:
                            sources[key] = (value,candidate,order)
            except (ValueError, OSError, subprocess.TimeoutExpired) as error:
                errors += 1
                rec = {"trial": attempts, "mode": mode, "error": str(error)}
            log.write(json.dumps(rec) + "\n")
            if time.time() - last_status >= 6 or (args.target and best >= args.target):
                snapshot(root, "running", start, attempts, feasible, errors, best)
                last_status = time.time()
    snapshot(root, "finished", start, attempts, feasible, errors, best)


def snapshot(root, state, start, attempts, feasible, errors, best):
    ledger = root / f"score-{best}.txt"
    data = dict(state=state, elapsed=int(time.time()-start), trials=attempts,
                feasible=feasible, errors=errors, best=best,
                sha256=hashlib.sha256(ledger.read_bytes()).hexdigest())
    temp = root / "status.next"
    temp.write_text(json.dumps(data) + "\n", encoding="utf-8")
    os.replace(temp, root / "status.json")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    for key in ("base", "job", "seed", "out"):
        parser.add_argument("--" + key, required=True)
    parser.add_argument("--rng", type=int, required=True)
    parser.add_argument("--seconds", type=int, required=True)
    parser.add_argument("--target", type=int, default=558, help="Stop on this score. Zero uses the time limit alone.")
    parser.add_argument("--style", choices=["north","coin"], required=True)
    parser.add_argument("--free", action="store_true")
    parser.add_argument("--wide", action="store_true")
    parser.add_argument("--alternates", nargs="*")
    run(parser.parse_args())
