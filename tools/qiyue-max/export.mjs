import fs from 'node:fs';
import path from 'node:path';
import {loadQiyue} from '../h5mota-generalize/lib/qiyue.mjs';
const base='../h5mota-ds-run/target', out='target/qiyue-max';
fs.mkdirSync(out,{recursive:true});
const l=loadQiyue({runtimePath:base+'/claims/qiyue-counter-20261128-a/runtime_qiyuehuoshan.json',projectDir:base+'/ds-work/towers/qiyuehuoshan'});
const types=['','lava','arrowUp','man','yellowDoor','blueDoor','redDoor','specialDoor','redJewel','blueJewel','sword1','shield1','jumpShoes','redPotion','bluePotion','yellowPotion','greenPotion','moneyPocket','blueKey','centerFly','coin','superPotion','bigBat','redSlime','blackSlime','bat','redBat','slimelord','greenSlime','skeleton','blackKing','yellowKing','greenKing','redKing','E300'];
fs.writeFileSync(out+'/board.txt',l.cells.map(c=>{let t=types.indexOf(c.id);if(t<0)throw Error(c.id);return t}).join(' '));
for(const name of fs.readdirSync('target/claims/qiyue-core-20261128').filter(n=>n.endsWith('.json'))){
 const doc=JSON.parse(fs.readFileSync(path.join('target/claims/qiyue-core-20261128',name),'utf8').replace(/^\uFEFF/,''));if(!doc.plan?.length||doc.options?.counterfactual&&doc.options.counterfactual!=='none')continue;
 let seen=new Set,counts=[0,0,0,0],order=[];for(const a of doc.plan){
   let c=a.at[1]*15+a.at[0];
   if(a.kind==='merchant'){let type=Number(a.keys.at(-2).slice(6))-1;order.push(450+32*type+counts[type]++);continue;}
   if(a.kind==='fly')continue;
   if(seen.has(c))c+=225;
   if(!seen.has(c)){order.push(c);seen.add(c)}
 }
 fs.writeFileSync(out+'/'+name.replace('.json','.seed'),order.join(' '));
}
