"""Validate visits through the tower's fairy and generate the remaining map for a normal replay."""
from world import *
from seed import State
from pathlib import Path
import sys

def validate(events):
    s=State()
    for k in events:
        if k==-8:
            s.hp=150;s.atk=10;s.defense=0;s.ky=0;s.kr=0;s.money=0
        else:
            if not s.feasible(k):raise ValueError((cells[k],s.hp,s.atk,s.defense,s.ky,s.kr))
            s.take(k)
    if events and events[-1]!=-8:raise ValueError("A preparation ends on re-entry")
    return s

def write(name,events):
    validate(events)
    (OUT/(name+".prep.json")).write_text(json.dumps(events),encoding="utf-8")
    graph=(OUT/"graph.txt").read_text().splitlines()
    for k in set(events)-{-8}:
        graph[k+1]="0 "+graph[k+1].split(" ",1)[1]
    (OUT/(name+".graph")).write_text("\n".join(graph)+"\n",encoding="ascii")

def left():
    steps=[(6,9),(4,9),(3,10),(1,10),(1,11),None,(1,12),(3,8),(3,11),None,(3,13),None]
    return [-8 if xy is None else index[("F21",*xy)] for xy in steps]

if __name__=="__main__":
    if len(sys.argv)==1: write("left",left())
    else:
        name,source=sys.argv[1:3]
        j=read(Path(source));j["prep"]=read(OUT/(name+".prep.json"))
        (OUT/f"witness-{name}-{j['score']}.json").write_text(json.dumps(j),encoding="utf-8")
