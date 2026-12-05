"""Read the tower's four maps and contract connected empty squares for route search."""
import json
from collections import deque
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
INPUTS = ROOT / "examples/h5mota/threethree/inputs"
OUT = ROOT / "target/threethree-max"
OUT.mkdir(parents=True, exist_ok=True)
def read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))

floors = read(INPUTS / "board.json")
START = ("F21", 7, 12)
SHOP = ("F21", 7, 13)
GOAL = ("F23", 5, 5)
DIRS = [(0,-1,"up"), (1,0,"right"), (0,1,"down"), (-1,0,"left")]
ENEMIES = {201:(30,20,0), 203:(20,30,15), 204:(50,15,15), 206:(35,15,10),
           207:(60,70,10), 216:(100,25,0), 222:(600,30,0)}
ITEMS = {21,23,27,28,31,35,36,45,46}
DOORS = {81,83}
tiles, portals = {}, {}
for floor, data in floors.items():
    for y,row in enumerate(data["map"]):
        for x,tile in enumerate(row):
            tiles[floor,x,y] = tile
    for xy,dst in data["changeFloor"].items():
        x,y = map(int,xy.split(","))
        portals[floor,x,y] = (dst["floorId"], *dst["loc"])

def neighbors(cell):
    f,x,y=cell
    for dx,dy,action in DIRS:
        other=f,x+dx,y+dy
        if other in tiles:
            yield other,action

cells=[p for p,t in tiles.items() if t in ITEMS or t in DOORS or t in ENEMIES or p==GOAL]
index={p:i for i,p in enumerate(cells)}
types=[tiles[p] for p in cells]
def next_events(p):
    seen={p}
    queue=deque([p]); mask=0
    while queue:
        at=queue.popleft()
        adj=[n for n,_ in neighbors(at)]
        if at in portals:
            adj.append(portals[at])
        for n in adj:
            if n in seen: continue
            seen.add(n)
            if n in index: mask |= 1 << index[n]
            elif tiles[n]==0: queue.append(n)
    return mask
adj=[next_events(p) for p in cells]
start_adj=next_events(START)
def ids(mask):
    while mask:
        low=mask & -mask
        yield low.bit_length()-1
        mask ^= low
def damage(tile,atk,defense):
    h,a,d=ENEMIES[tile]
    return 100000 if atk<=d else ((h-1)//(atk-d))*max(0,a-defense)

def baseline():
    return [index[tuple(position)] for position in read(INPUTS/"baseline-events.json")]

if __name__=="__main__":
    j={"cells":cells,"types":types,"adj":[list(ids(m)) for m in adj],
       "start":list(ids(start_adj)),"baseline":baseline(),"goal":index[GOAL]}
    (OUT/"graph.json").write_text(json.dumps(j),encoding="utf-8")
    with (OUT/"graph.txt").open("w") as f:
        print(len(cells),index[GOAL],file=f)
        for i,typ in enumerate(types):
            nb=list(ids(adj[i]));print(typ,len(nb),*nb,file=f)
        nb=list(ids(start_adj));print(len(nb),*nb,file=f)
        seq=baseline();print(len(seq),*seq,file=f)
    groups = {}
    for i,(floor,x,y) in enumerate(cells):
        if floor in ("F22","F24"):
            part="top" if y<7 else "bottom" if y>7 else "middle"
        else:
            part="middle" if 5<=x<=9 else ("left" if x<7 else "right")+("top" if y<7 else "bottom")
        groups.setdefault((floor,part),[]).append(i)
    with (OUT/"groups.txt").open("w") as f:
        print(len(groups),file=f)
        for members in groups.values():print(len(members),*members,file=f)
    print("graph",len(cells),"events, seed",len(baseline()))
