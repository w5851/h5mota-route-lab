"""Enumerate feasible preparation visits that spend no blood bottles, gems or equipment."""
from world import *
from preparation import validate

def enumerate_openings():
    def collect_books(mask,front):
        books=[]
        while True:
            i=next((i for i in ids(front) if types[i] in (45,46)),None)
            if i is None:return mask,front,books
            books.append(i);mask|=1<<i;front=(front|adj[i])&~mask
    mask,front,books=collect_books(0,start_adj)
    start=(mask,0,150)
    queue=deque([start]);paths={start:books}
    masks={};reachable={mask:front}
    while queue:
        m,yellow,hp=state=queue.popleft()
        seq=paths[state]
        masks.setdefault(m,seq if seq and seq[-1]==-8 else seq+[-8])
        for i in ids(reachable[m]):
            t=types[i]
            if t not in (21,23,81,201) or (t==81 and not yellow) or (t==201 and hp<=40):continue
            child,adjacent,books=collect_books(m|1<<i,(reachable[m]|adj[i])&~(m|1<<i))
            nxt=child,yellow+(t==21)-(t==81),hp-40*(t==201)
            if nxt in paths:continue
            reachable[child]=adjacent;paths[nxt]=seq+[i]+books;queue.append(nxt)
        nxt=m,0,150
        if hp!=150 and nxt not in paths:
            paths[nxt]=seq+[-8];queue.append(nxt)
    entries=[]
    for mask,actions in masks.items():
        validate(actions)
        entries.append({"mask":[(mask>>(64*i))&((1<<64)-1) for i in range(3)],"prep":actions})
    (OUT/"pure-openings.json").write_text(json.dumps(entries),encoding="utf-8")
    with (OUT/"pure-openings.txt").open("w") as f:
        print(len(entries),file=f)
        for entry in entries:print(*entry["mask"],file=f)
    print(len(entries),"feasible openings")

if __name__=="__main__":enumerate_openings()
