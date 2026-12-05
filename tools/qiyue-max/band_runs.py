"""Repeat bounded route reorderings and preserve every improvement as its own witness."""
import argparse
import json
import random
import subprocess
from pathlib import Path

p = argparse.ArgumentParser()
p.add_argument("lane")
p.add_argument("seeds", nargs="+", type=Path)
p.add_argument("--rounds", type=int, default=70)
p.add_argument("--seed", type=int, default=8)
p.add_argument("--width", type=int, default=420)
p.add_argument("--optional", type=int, default=0)
p.add_argument("--section", action="store_true")
args = p.parse_args()
root = Path("target/qiyue-max")
out = root / args.lane
out.mkdir(exist_ok=True)
rng = random.Random(args.seed)
pool = []

def enter(path):
    rows = path.read_text().splitlines()
    h = [list(map(int, r.split())) for r in rows[2:]]
    score = h[-1][3]
    floor = min(x[3] for x in h[:-1])
    pool.append((score + min(0, floor-1)*2, path, score, floor))

for path in args.seeds:
    enter(path)
for it in range(args.rounds):
    pool.sort(reverse=True, key=lambda p: p[0])
    seed = pool[0 if rng.random()<.65 else rng.randrange(min(len(pool),6))][1]
    stem = out / str(it)
    win = rng.choice([3,4,5,6,7,8,10,12,15])
    width = rng.choice([args.width, args.width//2, int(args.width*1.7)])
    binary = "section.exe" if args.section else "bandOpt.exe" if args.optional else "band.exe"
    cmd = [str(root/binary),str(seed),str(stem),str(width),str(win),str(rng.randrange(10000000)),str(rng.choice([100,165,220,260,310,350,430]))]
    if args.section:
        sz = sum(1 for l in seed.read_text().splitlines()[2:] if int(l.split()[0])<546)+2
        left = rng.randrange(max(1,sz-5))
        right = min(left+rng.choice([10,15,20,25,32,42,52]),sz+1)
        cmd[4] = str(rng.choice([7,9,13,15,19,26,32]))
        cmd += [str(rng.randrange(0,args.optional+1)),str(left),str(right),str(rng.choice([0,1,2,4,6]))]
    elif args.optional:
        cmd.append(str(rng.randrange(1,args.optional+1)))
    ret = subprocess.run(cmd,capture_output=True)
    if ret.returncode==0:
        enter(stem.with_suffix(".txt"))
        if pool[-1][0]>pool[0][0] or it%10==0:
            print(json.dumps(dict(round=it,score=pool[-1][2],floor=pool[-1][3],source=str(seed),window=win,width=width)),flush=True)
