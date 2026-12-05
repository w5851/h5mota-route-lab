"""Reorder original gate visits while testing exact map connectivity and key balances."""
from world import *
import sys

ALL_ITEMS = sum(1<<i for i,t in enumerate(types) if t in ITEMS)
class State:
    def __init__(self):
        self.done=0; self.front=start_adj
        self.hp=150; self.atk=10; self.defense=self.ky=self.kr=self.money=0
        self.seq=[]
    def feasible(self,i):
        if not self.front>>i&1: return False
        t=types[i]
        if t==81: return self.ky>0
        if t==83: return self.kr>0
        if t in ENEMIES: return damage(t,self.atk,self.defense)<self.hp
        return True
    def take(self,i):
        t=types[i]
        if t in ENEMIES:
            self.hp-=damage(t,self.atk,self.defense); self.money+=1
        elif t==81: self.ky-=1
        elif t==83: self.kr-=1
        elif t==21: self.ky+=1
        elif t==23: self.kr+=1
        elif t==27: self.atk+=1
        elif t==28: self.defense+=1
        elif t==35: self.atk+=5
        elif t==36: self.defense+=5
        elif t==31: self.hp+=300
        self.seq.append(i)
        self.done |= 1<<i
        self.front=(self.front|adj[i]) & ~self.done
    def collect(self):
        while self.front & ALL_ITEMS:
            self.take(next(ids(self.front & ALL_ITEMS)))

def optimize(window=6):
    gates=[i for i in baseline() if types[i] in DOORS|ENEMIES.keys()]
    initial=State();initial.collect()
    current={0:initial}
    for depth in range(len(gates)):
        future={}
        for mask,s in current.items():
            left=(~mask & (mask+1)).bit_length()-1
            for k in range(left,min(left+window,len(gates))):
                if mask>>k&1: continue
                i=gates[k]
                if not s.feasible(i): continue
                child=State.__new__(State); child.__dict__=s.__dict__.copy()
                child.seq=s.seq.copy();child.take(i);child.collect()
                m=mask|1<<k
                if m not in future or child.hp>future[m].hp: future[m]=child
        current=future
    s=next(iter(current.values()))
    assert s.front>>index[GOAL]&1 and s.money>=40
    val=s.hp+500
    print("w",window,"hp",val,"atk",s.atk,"def",s.defense,"gold",s.money,flush=True)
    (OUT/f"seed-{val}.json").write_text(json.dumps(s.seq),encoding="utf-8")

if __name__=="__main__":
    for w in map(int,sys.argv[1:] or [1,5,9]):optimize(w)
