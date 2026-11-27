// Build a self-contained player handoff only from an actual online victory.
import fs from 'node:fs';import path from 'node:path';import vm from 'node:vm';import {createHash} from 'node:crypto';import assert from 'node:assert/strict';
const [src,witness,out,boundPath,wholePath]=process.argv.slice(2),read=(p)=>fs.readFileSync(p,'utf8'),load=(p)=>JSON.parse(read(p));
assert.equal(Boolean(boundPath),Boolean(wholePath),'supply both bound reports or neither');
const root=path.dirname(src),rt='examples/h5mota/PokemonDemo/runtime/mota-js/project';
const r=load(path.join(src,'online.json')),local=load(path.join(src,'replay.json')),m=load(path.join(src,'search.json')),full=load(path.join(src,'full.json')),t=load(path.join(root,'tower.json')),bound=load(boundPath??path.join(root,'upper.json')),whole=load(wholePath??path.join(root,'upper-whole.json'));
assert.ok(bound.scope.startsWith('suffix from verified 4F') && whole.scope.startsWith('whole game'));
assert.ok(bound.upperBound>=m.best.score && bound.upperBound<=whole.upperBound);
const route=fs.readFileSync(path.join(src,'pokemon_demo.h5route')),sha=b=>createHash('sha256').update(b).digest('hex');
for(const x of [r,local]){assert.equal(x.win.hp,m.best.score);assert.equal(x.win.remaining,0);assert.equal(x.error,null);assert.equal(x.lose,null);assert.equal(x.timedOut,false);assert.equal(x.sha256,sha(route));assert.equal(x.fromNewGame,true);}
assert.equal(r.url,'https://h5mota.com/games/pokemon_demo/');assert.equal(r.actions,full.actions.length);
const tail=r.fights.slice(-m.ledger.length);
for(let i=0;i<tail.length;i++){const e=tail[i],p=m.ledger[i];assert.deepEqual([e.id,e.x,e.y,e.hp,e.damage,e.money,e.exp,e.lv],[p.id,p.x,p.y,p.before,p.damage,p.money,p.exp,p.lv]);}
const names={};for(const k of ['items','enemys','data']){const v={};vm.runInNewContext(read(path.join(rt,k+'.js')),v);names[k]=Object.values(v)[0];}
const ledger=(r.fights.map((f,i)=>({number:i+1,floor:f.floor,xy:[f.x,f.y],enemy:names.enemys[f.id].name,level:names.data.firstData.levelUp[f.lv-1].title,skills:f.skills.filter(Boolean).map(k=>names.items[k]?.name??k),equip:f.equipment.filter(Boolean).map(k=>names.items[k]?.name??k).join('、')||'无',hp:f.hp,damage:f.damage,after:f.hp-f.damage,money:f.money})));
const unused=t.foes.filter(f=>f.floor===0&&!tail.some(e=>e.floor==='WildArea'&&e.id===f.id)).map(f=>f.name);
fs.mkdirSync(out,{recursive:true});const put=(f,c)=>fs.writeFileSync(path.join(out,f),c);
const n=m.best.score,rf='pokemon_demo_'+n+'.h5route';put(rf,route);put('win.png',fs.readFileSync(path.join(src,'online-end.png')));
for(const [srcName,name] of [['online.json','online-replay.json'],['replay.json','local-replay.json'],['search.json','battle-plan.json'],['full.json','inputs.json']])put(name,fs.readFileSync(path.join(src,srcName)));
put('witness.path',fs.readFileSync(witness));put('upper-bound.json',JSON.stringify(bound,null,2));put('whole-game-bound.json',JSON.stringify(whole,null,2));
const pageWarnings=r.pageErrors.filter(e=>!e.includes('play() request was interrupted'));assert.equal(pageWarnings.length,0,'unexpected online runtime error');
const first=tail[0],last=ledger.at(-1),potion=r.win.tools;
const sourceDirectory=path.join(root,'published'),digests={};
for(const k of ['index.html','libs/libs.min.js','project/project.min.js','project/floors.min.js'])if(fs.existsSync(path.join(sourceDirectory,k)))digests[k]=sha(fs.readFileSync(path.join(sourceDirectory,k)));
put('manifest.json',JSON.stringify({name:full.name,version:full.version,seed:full.seed,file:rf,sha256:sha(route),actions:r.actions,score:n,leaderboardReference:268,submitted:false,replayedAtURL:r.url,verifiedFromNewGame:true,remaining:r.win.remaining,localWin:local.win.hp,onlineWin:r.win.hp,battles:r.fights.length,prefixActions:full.prefixLength,newActions:full.suffixLength,suffixBattles:tail.length,matchedPredictedBattles:tail.length,shopGoldAtWin:r.win.money,actualHP:last.after,potions:potion,skippedWildEnemies:unused,onlineAudioWarnings:r.pageErrors,publishedFilesSampledSeparately:digests},null,2));
const cn={Route01:'1F',Route02:'2F',Route03:'3F',WildArea:'4F',FinalTrial:'5F'};
put('路线说明.md',[
 '# 宝可梦塔 Demo：'+n+' 分通关录像','',
 '在[游戏](https://h5mota.com/games/pokemon_demo/)标题画面选择「录像回放」，选择同目录的 ['+rf+']('+rf+')。无需存档。','',
 '本地原版和线上游戏均从新游戏开始，消费完 '+r.actions+' 个录像操作，触发结局 1，取得 '+n+' 分。没有上传排名。旧录像提供前三层的 '+full.prefixLength+' 个操作；第四、五层的 '+full.suffixLength+' 个操作由本次搜索生成。','',
 '## 为什么这条路线能得分','',
 '- 第四层开局 '+first.hp+' HP、'+first.money+' 金。前期用幸运蛋冲升级，中段买好伤药过玛瑙水母，把地上的全满药留到结算。用过神秘水滴后卖掉，买地震。',
 '- 第四层清了 '+(tail.length-3)+'/32 只，跳过：'+unused.join('、')+'。战斗顺序见下表；购买、吃糖、遗忘技能的精确时点见 [操作计划](battle-plan.json) 中的 best.route。',
 '- 最终层依次击败美纳斯、沙奈朵、甲壳龙。击败最后一只后，原始剩余生命 '+last.after+'，加 '+(potion.lifeWand||0)+'×20 伤药、'+(potion.SuperPotion||0)+'×50 好伤药、'+(potion.MaxPotion||0)+'×100 全满药，总计 '+n+'。剩余 '+r.win.money+' 金不计分。','',
 '## 每场战斗（线上回放实测）','',
 'HP 为战前 → 扣除伤害后，不含随后可能触发的升级加血。「招式」只有一个时，表示连续使用同一个招式。等级为游戏画面显示等级。','',
 '| # | 层 / 坐标 | 对手 | 等级 | 携带 | 招式 | HP | 伤害 |','|---:|---|---|---|---|---|---:|---:|',
 ...ledger.map(f=>'| '+[f.number,cn[f.floor]+' ('+f.xy.join(',')+')',f.enemy,f.level,f.equip,f.skills.join(' → '),f.hp+' → '+f.after,f.damage].join(' | ')+' |'),'',
 '## 最优性与复核','',
 '这是已验证的可行分。搜索按击杀数分层，对每层只保留有限数量的局面，并使用若干技能保留策略，因此没有枚举所有合法路线。固定上述四层开局，放宽技能数量、地图可达性、战斗和花钱时机等条件，[四层起上界](upper-bound.json)为 '+bound.upperBound+'。进一步在前三层赠送所有金币、经验和药品且完全不扣血，[全塔上界](whole-game-bound.json)为 '+whole.upperBound+'。正常玩法下，目前得到的区间是 '+n+' ≤ MAX ≤ '+whole.upperBound+'；没有证明 '+n+' 是理论最优。','',
 '[线上记录](online-replay.json) · [结算截图](win.png) · [完整输入](inputs.json) · [文件指纹](manifest.json)。'+(r.pageErrors.length?'浏览器报告的音频播放中断与战斗和结算无关。':''),''
].join('\n'));
console.log('packaged',out,n,sha(route));
