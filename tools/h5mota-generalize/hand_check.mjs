import { buildModel } from "./lib/model.mjs";
const name = process.argv[2], bx = Number(process.argv[3]), by = Number(process.argv[4]);
const model = buildModel(name);
const bossCell = by * model.W + bx;
const bossBi = model.blockerAt.get(bossCell);
// 手摇：从初始状态出发，按结构 BFS 的最短付费链逐项支付，检查资源/血量
const key=(cm,bm)=>cm.toString()+"|"+bm.toString();
const start={cm:1n<<BigInt(model.startComp),bm:0n,parent:null,via:null};
const seen=new Set([key(start.cm,start.bm)]);
let q=[start], found=null;
while(q.length && !found){
  const nq=[];
  for(const st of q){
    for(let bi=0;bi<model.blockers.length;bi++){
      if((st.bm>>BigInt(bi))&1n) continue;
      const b=model.blockers[bi];let ok=false;
      for(const c of b.adj) if((st.cm>>BigInt(c))&1n){ok=true;break;}
      if(!ok) for(const bj of b.adjBlockers) if((st.bm>>BigInt(bj))&1n){ok=true;break;}
      if(!ok) continue;
      if(bi===bossBi){found=st;break;}
      const fresh=b.adj.filter(c=>((st.cm>>BigInt(c))&1n)===0n);
      if(!fresh.length && !b.adjBlockers.some(bj=>((st.bm>>BigInt(bj))&1n)===0n)) continue;
      let cm=st.cm,bm=st.bm|(1n<<BigInt(bi));
      for(const c of fresh) cm|=1n<<BigInt(c);
      const k=key(cm,bm); if(seen.has(k))continue; seen.add(k);
      nq.push({cm,bm,parent:st,via:bi});
    }
    if(found)break;
  }
  q=nq;
}
const chain=[];{let cur=found;while(cur){if(cur.via!=null)chain.push(cur.via);cur=cur.parent;}chain.reverse();}
console.log("chain:",chain.map(bi=>{const b=model.blockers[bi];return `${b.kind}:${b.id}(${b.x},${b.y}) canBreak=${b.canBreak} color=${b.doorColor} adj=${b.adj}`;}).join("\n         "));
// 逐步支付
let s={hp:model.hero.hp,atk:model.hero.atk,def:model.hero.def,mdef:0,ky:model.initial.ky,kb:model.initial.kb,kr:model.initial.kr,pick:model.initial.pick,bomb:model.initial.bomb,fly:model.initial.fly,dmg:0,compMask:1n<<BigInt(model.startComp),blkMask:0n};
model.applyItems(s,model.startComp);
console.log("after start items: hp",s.hp,"atk",s.atk,"def",s.def,"pick",s.pick,"ky",s.ky,"kb",s.kb);
for(const bi of chain){
  const b=model.blockers[bi];
  if(b.kind==="wall"){ if(s.pick<=0){console.log("STUCK: no pick at",b.id,b.x,b.y);break;} s.pick--; }
  else if(b.kind==="door"){ if(b.doorColor==="yellow"){if(s.ky<=0){console.log("STUCK: no yellow key at",b.x,b.y);break;} s.ky--;} else if(b.doorColor==="blue"){if(s.kb<=0){console.log("STUCK: no blue key at",b.x,b.y);break;} s.kb--;} }
  else if(b.kind==="enemy"){ const d=model.enemyDamage(b.enemyId,s.atk,s.def); if(d==null||d>=s.hp){console.log("STUCK: can't kill",b.enemyId,b.x,b.y,"dmg",d,"hp",s.hp);break;} s.hp-=d; s.dmg+=d; }
  s.blkMask|=1n<<BigInt(bi);
  for(const c of b.adj) if(((s.compMask>>BigInt(c))&1n)===0n){ s.compMask|=1n<<BigInt(c); model.applyItems(s,c); }
  console.log(` pay ${b.kind}:${b.id}(${b.x},${b.y}) -> hp=${s.hp} atk=${s.atk} def=${s.def} pick=${s.pick} ky=${s.ky} kb=${s.kb}`);
}
const bd=model.enemyDamage(model.blockers[bossBi].enemyId,s.atk,s.def);
console.log("boss dmg", bd, "hp", s.hp, "final", s.hp-bd);
