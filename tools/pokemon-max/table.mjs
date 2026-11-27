// Export the tower's own battle computation, in half-XP and integer HP units,
// for the native route search. Run from the repository root.
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
const root=process.argv[2]??'examples/h5mota/PokemonDemo/runtime/mota-js/project';
const out=process.argv[3]??'target/pokemon-max';
fs.mkdirSync(out,{recursive:true});
function read(file,init={}) {vm.runInNewContext(fs.readFileSync(path.join(root,file+'.js'),'utf8'),init);return init;}
const get=f=>Object.values(read(f))[0];
const data=get('data'), maps=get('maps'), items=get('items'), enemies=get('enemys'), sbox=read('functions');
const fn=Object.values(sbox)[0].enemys;
const core={status:{floorId:'WildArea',hero:{},checkBlock:{needCache:false},maps:{}},flags:data.flags,values:data.values,material:{items,enemys:enemies},enemys:{},hasSpecial:(s,c)=>Array.isArray(s)?s.includes(c):s===c,
hasEquip:id=>id===equip,getFlag:(n,d=0)=>core.status.hero.flags[n]??d,getRealStatusOrDefault:(h,k)=>h[k]??0,getStatusOrDefault:(h,k)=>h[k]??0,extractBlocks:()=>[]};
Object.assign(core.enemys,{getEnemyInfo:fn.getEnemyInfo,hasSpecial:core.hasSpecial});sbox.core=core;
let equip;
const floors=['WildArea','FinalTrial'].map(f=>read('floors/'+f,{main:{floors:{}}}).main.floors[f]);
const skills=[' Tackle',' Growl',' WaterGun',' RockSmash',' RockThrow',' MudShot',' WaterPulse',' RockSlide',' Curse',' Earthquake'];
const equips=['coin','LuckyEgg','MysticWater','SoftSand','ChoiceBand','ChoiceScarf'];
const itemIds=['lifeWand','SuperPotion','MaxPotion','RareCandy','ExpCandyXS','ExpCandyS'];
const foes=[],free=[];
const tiles=floors.map((f,fi)=>f.map.flatMap((r,y)=>r.map((t,x)=>{
  const p=maps[t];
  if(['enemys','enemy48'].includes(p?.cls)){const id=foes.length; foes.push({floor:fi,x,y,id:p.id,name:enemies[p.id].name,money:enemies[p.id].money,exp:enemies[p.id].exp});return 100+id;}
  if(p?.cls==='items'){const id=free.length;free.push({floor:fi,x,y,id:p.id});return 200+id;}
  if(fi===0&&x===6&&y===0)return -3;
  if(fi===0&&x===12&&y===12)return -2;
  if(fi===1&&x===6&&y===3)return -4;
  return t===0||p?.noPass===false||p?.canPass===true?0:-1;
})));
const first=data.firstData, levels=[null], lu=first.levelUp;
let h={...first.hero};
for(let l=1;l<=lu.length;l++){
 let skill=-1;
 if(l>1)for(const a of lu[l-1].action){
 if(a?.type==='setValue'&&a.name.startsWith('status:'))h[a.name.slice(7)]+=Number(a.value);
 if(a?.type==='function'){
  const m=/core\.getItem\("([^"]+)"\)/.exec(a.function);if(m)skill=skills.indexOf(m[1]);
  if(a.function.includes('type2 = "Ground"'))h.type2='Ground';
 }}
 levels.push({hpmax:h.hpmax,atk:h.atk,def:h.def,mana:h.mana,type1:h.type1,type2:h.type2,need:lu[l]?.need??1000000,skill});
}
const tutorial=['Route01','Route02','Route03'].map(f=>{
 const a=read('floors/'+f,{main:{floors:{}}}).main.floors[f];
 const ids=a.map.flat().map(v=>maps[v]).filter(Boolean);
 const foes=ids.filter(v=>['enemys','enemy48'].includes(v.cls)).map(v=>enemies[v.id]);
 return {floor:f,money:foes.reduce((n,v)=>n+v.money,0),maxXP:foes.reduce((n,v)=>n+(f==='Route03'?Math.floor(1.5*v.exp):v.exp),0),groundSmallPotions:ids.filter(v=>v.id==='lifeWand').length};
});
const meta={levels,skills,equips,itemIds,foes,free,tiles,tutorial};
fs.writeFileSync(path.join(out,'tower.json'),JSON.stringify(meta,null,2));
const lines=[foes.length+' '+free.length+' '+lu.length,...foes.map(e=>[e.x,e.y,e.money,e.exp].join(' ')),...free.map(e=>[e.x,e.y,itemIds.indexOf(e.id)].join(' ')),...levels.slice(1).map(e=>[e.hpmax,e.need,e.skill].join(' ')),...tiles.map(t=>t.join(' '))];
fs.writeFileSync(path.join(out,'tower.txt'),lines.join('\n'));
const table=Buffer.alloc((lu.length+1)*foes.length*equips.length*skills.length*skills.length*2,127);
for(let l=1;l<=lu.length;l++){
 let hero=core.status.hero={...levels[l],hp:levels[l].hpmax,mdef:0,flags:{}};
 for(let f=0;f<foes.length;f++){
 core.status.floorId=floors[foes[f].floor].floorId;
 for(let e=0;e<equips.length;e++){
 equip=equips[e];hero.equipment=[equip];
 for(let i=0;i<skills.length;i++)for(let j=0;j<skills.length;j++){
 if(e>=4&&i!==j)continue;
 hero.flags.skill1=skills[i];hero.flags.skill2=i===j?0:skills[j];
 const info=fn.getDamageInfo(enemies[foes[f].id],hero,null,null,core.status.floorId);
 let d=info?.damage??32000;if(!Number.isFinite(d))d=32000;
 table.writeInt16LE(Math.min(32000,Math.max(-32000,d)),2*((((l*foes.length+f)*6+e)*10+i)*10+j));
 }}}
}
fs.writeFileSync(path.join(out,'damage.bin'),table);
console.log('Original damage table ready',table.length,'bytes;',foes.length,'enemies;',levels[7]);
