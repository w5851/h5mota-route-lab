"""Precompute minimal gate sets to each tile, then project them onto the gates of each region."""
from world import *

def make_paths():
    reached=[set() for _ in cells]
    work=deque((i,0) for i in ids(start_adj))
    while work:
        i,needed=work.popleft()
        if any(mask & needed==mask for mask in reached[i]):
            continue
        reached[i]={mask for mask in reached[i] if mask & needed != needed}
        reached[i].add(needed)
        if types[i]==89:continue
        if types[i] in DOORS or types[i] in ENEMIES:
            if needed>>i&1:continue
            needed|=1<<i
        work.extend((k,needed) for k in ids(adj[i]))
    return reached

def create():
    reached=make_paths()
    old=[list(map(int,line.split()))[1:] for line in (OUT/"groups.txt").read_text().splitlines()[1:]]
    center=[index["F21",x,y] for x,y in [(4,9),(3,8),(10,9),(11,8),(7,7),(7,4),(4,5),(3,6),(10,5),(11,6)]]
    gear=[index[f,x,7] for f,x in [("F22",5),("F22",4),("F24",9),("F24",10)]]
    wings=[index[f,x,y] for f,x in [("F22",11),("F24",3)] for y in (6,8)]
    upper=[index["F23",x,y] for x,y in [(13,5),(13,3),(11,4),(1,5),(1,3),(3,4)]]
    coreitems=[i for i,(f,x,y) in enumerate(cells) if types[i] in ITEMS and
        (types[i] in (35,36) or (f=="F21" and (5<=x<=9 or types[i]==31)))]
    layouts=[]
    # Every tile belongs to exactly one reward/damage group within a layout.
    for select in [center+gear+wings, center+gear+upper, center+gear+wings[:2]+upper[:3]]:
        first=set(select+coreitems)
        layouts.append([sorted(first)]+[sorted(set(g)-first) for g in old if set(g)-first])
    with (OUT/"patterns.txt").open("w") as out:
        print(len(layouts),file=out)
        for layout in layouts:
            print(len(layout),file=out)
            for owned in layout:
                print(len(owned),*owned,file=out)
                gates=[i for i in owned if types[i] in ENEMIES or types[i] in DOORS]
                for paths in reached:
                    local={sum((mask>>gate&1)<<bit for bit,gate in enumerate(gates)) for mask in paths}
                    minimal=[m for m in local if not any(s!=m and s&m==s for s in local)]
                    print(len(minimal),*sorted(minimal),file=out)
if __name__=="__main__":create()
