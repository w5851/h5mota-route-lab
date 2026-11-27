// Reconstruct a native search witness and feed the existing player-input materializer.
import fs from 'node:fs';import path from 'node:path';import {execFileSync} from 'node:child_process';
import {bestPotionPurchasePlan} from '../pokemon-demo-search.mjs';
const [source,out,savefile='../h5mota-route-lab-sync/examples/h5mota/PokemonDemo/routes/pokemon_demo_20260606085514.h5save']=process.argv.slice(2);
const rt='examples/h5mota/PokemonDemo/runtime/mota-js';
const t=JSON.parse(fs.readFileSync(path.join(path.dirname(source),'tower.json'),'utf8'));
const save=JSON.parse(fs.readFileSync(savefile)),h=save.data.hero;
const rows=fs.readFileSync(source,'utf8').trim().split(/\r?\n/),[expected,,,delay=0]=rows.shift().split(' ').map(Number),ranks=rows.pop().split(' ').slice(1).map(Number);
const route=[],ledger=[],killed=new Set,got=new Set,tools=t.itemIds.map(x=>h.items.tools[x]||0),owned=new Set([0,1,2]),cost=[0,0,0,50,125,125,40,125],sell=[0,0,25,25,63,63];
let x=h.exp,hp=h.hp,l=h.lv,m=h.money,floor=0,slots=Object.keys(h.items.constants).map(a=>t.skills.indexOf(a)).filter(a=>a>=0);
function learn(sk){if(sk<0||slots.includes(sk))return;const w=slots.reduce((a,b)=>ranks[a]<ranks[b]?a:b,sk);if(w===sk){route.push('learn:'+t.skills[sk]+':cancel');return;}const i=slots.indexOf(w);slots.splice(i,1);slots.push(sk);route.push('learn:'+t.skills[sk]+':replace:'+i);}
function exp(v){x+=Math.floor(v);while(l<30&&x>=+t.levels[l].need){x-=+t.levels[l].need;hp+=t.levels[l+1].hpmax-t.levels[l].hpmax;l++;learn(t.levels[l].skill);}}
function use(v){if(!tools[v])throw Error('missing candy');tools[v]--;route.push('use:'+t.itemIds[v]);exp(v===3?+t.levels[l].need-x:v===4?200:1000);}
const floors=['WildArea','FinalTrial'];
function pickup(){let added=[];
 while(true){let start=floor===0?0:156,queue=[start],seen=new Set(queue),which=-1;
 for(let a=0;a<queue.length&&which<0;a++){const k=queue[a],cx=k%13,cy=Math.floor(k/13);
 for(const n of [cx?k-1:-1,cx<12?k+1:-1,cy?k-13:-1,cy<12?k+13:-1]){
 if(n<0||seen.has(n))continue;seen.add(n);const v=t.tiles[floor][n];
 if(v<0||v>=100&&v<200&&!killed.has(v-100))continue;
 if(v>=200&&!got.has(v-200)){which=v-200;break;}queue.push(n);
 }}if(which<0)break;const o=t.free[which];got.add(which);const ti=t.itemIds.indexOf(o.id);tools[ti]++;if(ti>=4)added.push(ti);route.push('get:'+floors[floor]+':'+o.x+','+o.y+':'+o.id);
 }for(const ti of added)if(!(delay&(ti===4?1:2)))use(ti);
}
const floorsfile=fs.readFileSync('examples/h5mota/PokemonDemo/routes/pokemon_demo_best173_full_20260607.decoded.json','utf8');
const prefixDoc=JSON.parse(floorsfile),prefix=prefixDoc.actions.slice(0,prefixDoc.prefixLength);
for(const line of rows){const [f,e,i,j,rare,b,sale0,sale1,d,bl,bs,ul,us,um,xs=0,large=0,order=0]=line.split(' ').map(Number);
 const o=t.foes[f],zone=o.floor;
 if(floor!==zone){floor=zone;route.push('changeFloor:FinalTrial');pickup();}
 const candies=()=>{for(let k=0;k<xs;k++)use(4);for(let k=0;k<large;k++)use(5);};if(order)candies();for(let k=0;k<rare;k++)use(3);if(!order)candies();
 function sells(mask){for(let k=2;k<6;k++)if(mask>>k&1){if(!owned.delete(k))throw Error('selling missing equip');m+=sell[k];route.push('sell:'+t.equips[k]);}}
 sells(sale0);if(b){const sk=b===6?8:9;m-=cost[b];route.push('buy:'+(b<6?t.equips[b]:t.skills[sk]));if(b<6)owned.add(b);else learn(sk);}
 sells(sale1);
 if(bl||bs||ul||us||um){route.push('heal:buy'+bl+'xlifeWand/'+bs+'xSuperPotion:use'+ul+'xlifeWand/'+us+'xSuperPotion/'+um+'xMaxPotion');m-=bl*20+bs*45;tools[0]+=bl-ul;tools[1]+=bs-us;tools[2]-=um;hp=um?t.levels[l].hpmax:Math.min(t.levels[l].hpmax,hp+ul*20+us*50);}
 if(f===32){const p=bestPotionPurchasePlan(m);if(p.score){route.push('scoreShop:buy'+p.lifeWand+'xlifeWand/'+p.SuperPotion+'xSuperPotion');tools[0]+=p.lifeWand;tools[1]+=p.SuperPotion;m-=p.cost;}}
 if(tools.some(q=>q<0)||m<0||hp<=d||!slots.includes(i)||!slots.includes(j)||!owned.has(e))throw Error('invalid resources/skills at '+line+'; '+JSON.stringify({m,hp,tools,l,slots}));
 ledger.push({floor:floors[zone],x:o.x,y:o.y,id:o.id,name:o.name,lv:l,exp:x,before:hp,damage:d,after:hp-d,equip:t.equips[e],skills:[t.skills[i],t.skills[j]],money:m,potions:tools.slice(0,3)});
 route.push('fight:'+floors[zone]+':'+o.x+','+o.y+':'+o.id+':d'+d+':'+t.equips[e]+':'+t.skills[i]+'/'+t.skills[j]);
 hp-=d; m+=o.money*(e===0?2:1);exp(o.exp*(e===1?1.5:1));killed.add(f);pickup();
}
route.push('win');const score=hp+20*tools[0]+50*tools[1]+100*tools[2];if(score!==expected)throw Error('reconstruction '+score+' versus '+expected);
fs.mkdirSync(out,{recursive:true});const file=name=>path.join(out,name);
fs.writeFileSync(file('search.json'),JSON.stringify({best:{score,hp,money:m,tools,route},ledger},null,2));
execFileSync(process.execPath,['tools/pokemon-demo-materialize-route.mjs','--project',rt,'--save',savefile,'--search-report',file('search.json'),'--decoded-out',file('suffix.json'),'--checkpoint-out',file('checkpoint.json'),'--report-out',file('materialized.json')],{stdio:'inherit'});
const report=JSON.parse(fs.readFileSync(file('materialized.json')));if(report.skillConflicts.length)throw Error(JSON.stringify(report.skillConflicts));
const suffix=report.actions;const actions=[...prefix,...suffix];
fs.writeFileSync(file('full.json'),JSON.stringify({name:save.name,hard:prefixDoc.hard,seed:prefixDoc.seed,version:prefixDoc.version,prefixLength:prefix.length,suffixLength:suffix.length,routeLength:actions.length,actions}));
console.log('score',score,'actions',actions.length,'final hp',hp,'potions',tools.slice(0,3),'money',m);
