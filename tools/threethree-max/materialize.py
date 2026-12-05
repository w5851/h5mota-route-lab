"""Turn a list of gate choices into ordinary direction keys and menu choices from New Game."""
from world import *
from seed import State

def expand(doc):
    s=State()
    for k in doc.get("prep",[]):
        if k>=0:s.done |= 1<<k;s.front |= adj[k]
    s.front &= ~s.done
    purchase={}
    spent=0
    for c in doc.get("policy","H"):
        old=spent
        spent+=20 if c=="K" else 40
        purchase[spent]=(c,old//20)
    def take(i):
        s.take(i)
        if types[i] not in ENEMIES or s.money not in purchase:return
        c,level=purchase[s.money]
        if c=="H":s.hp+=500+150*level
        elif c=="A":s.atk+=5+level
        elif c=="D":s.defense+=5+level
        else:s.ky+=1
        s.seq.append({"H":-1,"K":-2,"D":-3,"A":-4}[c])
    def free():
        while True:
            event=next((i for i in ids(s.front) if types[i] in ITEMS or
                       (types[i] in ENEMIES and types[i]!=222 and damage(types[i],s.atk,s.defense)==0)),None)
            if event is None: break
            take(event)
    free()
    for gate in doc["gates"]:
        if s.done>>gate&1: continue
        assert s.feasible(gate),(cells[gate],s.hp,s.atk,s.defense)
        take(gate)
        free()
    assert s.front>>index[GOAL]&1
    assert s.hp==doc["score"],(s.hp,doc)
    return s.seq

def make(events,score,compact=False):
    # Start in F1. Its fairy returns to the hub. The upper right entrance opens tower 3.
    actions=["move:7:10","right","choices:0","move:12:3","up"]
    at=START; cleared=set(); money=0; markers=[]
    def walk(path):
        if not compact:
            actions.extend(path)
            return
        pos=at
        run=[]
        def flush():
            if len(run)>1:actions.append(f"move:{pos[1]}:{pos[2]}")
            else:actions.extend(run)
            run.clear()
        direction={action:(dx,dy) for dx,dy,action in DIRS}
        for action in path:
            dx,dy=direction[action]
            dest=pos[0],pos[1]+dx,pos[2]+dy
            if dest in portals:
                flush();actions.append(action);pos=portals[dest]
            else:
                run.append(action);pos=dest
        flush()
    def reach(goal):
        nonlocal at
        q=deque([at]);parents={at:None}
        while q:
            here=q.popleft()
            for n,action in neighbors(here):
                if n==goal:
                    path=[];v=here
                    while parents[v] is not None:
                        v,step=parents[v];path.append(step)
                    walk(list(reversed(path)));actions.append(action)
                    return here
                if tiles[n]!=0 and n not in cleared: continue
                dst=portals.get(n,n)
                if dst not in parents:
                    parents[dst]=here,action
                    q.append(dst)
        raise ValueError(f"cannot reach {goal} from {at}")
    def buy(choice):
        nonlocal at
        at=reach(SHOP)
        actions.extend([f"choices:{choice}","choices:5"])
    for i in events:
        if i==-8:
            reach(("F21",8,13))
            actions.extend(["choices:0","move:12:3","up"])
            at=START;money=0
            continue
        if i<0:
            assert money >= (20 if i==-2 else 40)
            buy({-1:0,-2:3,-3:2,-4:1}[i]);money-=20 if i==-2 else 40
            continue
        goal=cells[i];t=types[i]
        adj_pos=reach(goal);at=goal if t in ITEMS else adj_pos
        cleared.add(goal)
        if t in ENEMIES:money+=1
        markers.append([len(actions),i,goal,t])
    reach(GOAL);actions.append("choices:1")
    mode="compact" if compact else "native"
    (OUT/f"{mode}-{score}.json").write_text(json.dumps(actions,separators=(",",":")),encoding="utf-8")
    (OUT/f"{mode}-markers-{score}.json").write_text(json.dumps(markers),encoding="utf-8")
    print("score",score,"events",len(events),"actions",len(actions))

if __name__=="__main__":
    from sys import argv
    doc=read(Path(argv[1]))
    make(doc.get("prep",[])+expand(doc),doc["score"],"--compact" in argv)
