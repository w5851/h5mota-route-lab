"""List witnessed, positive-prefix itineraries by modeled HP after the boss."""
from pathlib import Path
import sys

root = Path("target/qiyue-max")
best = []
for p in root.glob("*.txt"):
    if p.name in ("board.txt",) or "opening" in p.name:
        continue
    try:
        with p.open(encoding="utf-8") as f:
            head = [int(v) for v in f.readline().split()]
            if len(head) != 9 or head[1] != 1:
                continue
            f.readline()
            rows = [list(map(int, line.split())) for line in f if line.strip()]
        if not rows or rows[-1][0]!=112 or min(r[3] for r in rows[:-1])<1:
            continue
        best.append((rows[-1][3], min(r[3] for r in rows[:-1]), p, len(rows)))
    except (ValueError, OSError, IndexError):
        continue
best.sort(key=lambda v:v[0],reverse=True)
for score, floor, p, count in best[:int(sys.argv[1]) if len(sys.argv)>1 else 8]:
    print(f"{score:7}  min {floor:4}  events {count:3}  {p}")
