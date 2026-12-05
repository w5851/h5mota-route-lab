import fs from 'node:fs/promises';
import path from 'node:path';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
const {chromium}=createRequire(new URL('../h5mota-generalize/package.json',import.meta.url))('playwright');
const dirs=['up','right','down','left'], sha=b=>createHash('sha256').update(b).digest('hex');
function decodeSearch(input,beforeBoss,atBoss=false) {
 const lines=input.trimEnd().split(/\r?\n/), keys=lines[1].trim().split(/\s+/);
 const rows=lines.slice(2).map(x=>x.trim().split(/\s+/).map(Number));
 if(beforeBoss&&rows.at(-1)[0]===112){
  const last=rows.pop(),previous=rows.at(-1);
  if(atBoss&&last[1]-1>previous[1]){
   if(!['up','left','right','down'].includes(keys[last[1]-1])||last[4]!==27||last[5]!==27)throw Error('Unexpected final battle');
   const stand=[...last];stand[0]=-112;stand[1]--;stand[3]+=18312;stand[6]=previous[6];stand[12]=previous[12];rows.push(stand);
  }
 }
 let dir='up',used=0,actions=[],markers=[];
 for(const [id,end,pos,hp,atk,def,money,ky,kb,kr,shoe,fly,ev] of rows){
  while(used<end){const key=keys[used++],m=/^(take|hop)(Up|Down|Left|Right)$/.exec(key);
   if(m){const d=m[2].toLowerCase();while(dir!==d){actions.push('turn');dir=dirs[(dirs.indexOf(dir)+1)%4];}actions.push(m[1]==='hop'?'key:52':'getNext');}
   else if(dirs.includes(key)){actions.push(key);dir=key;}
   else if(key.startsWith('choose'))actions.push('choices:'+(Number(key.slice(6))-1));
   else if(key==='useCenter')actions.push('item:centerFly');
   else throw Error(key);
  }
  markers.push({end:actions.length,id,expect:{pos,hp,atk,def,money,ky,kb,kr,shoe,fly,ev}});
 }
 return {actions,markers};
}
export async function runReplay({source,out,online=false,beforeBoss=false,atBoss=false,imported=null,browser:existingBrowser=null}){
 const dir=path.resolve(out);await fs.mkdir(dir,{recursive:true});const root=path.resolve('../h5mota-ds-run/target/ds-runtime/qiyuehuoshan');
 const {actions,markers}=decodeSearch(await fs.readFile(source,'utf8'),beforeBoss,atBoss);
 const expected=markers.at(-1).expect;
 const name='qiyuehuoshan',version='Ver 2.7',hard='Hell';let server,browser=existingBrowser,ctx;
 try{
  let url='https://h5mota.com/games/qiyuehuoshan/';
  if(!online){const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.mp3':'audio/mpeg'};
   server=createServer(async(req,res)=>{try{const rel=decodeURIComponent(new URL(req.url,'http://localhost').pathname).slice(1), f=path.resolve(root,rel||'index.html');if(req.method!=='GET'||!f.startsWith(root+path.sep))return res.writeHead(403).end();
    const data=await fs.readFile(f);res.writeHead(200,{'content-type':mime[path.extname(f)]||'application/octet-stream'}).end(data);}catch{res.writeHead(404).end();}});
   await new Promise(r=>server.listen(0,'127.0.0.1',r));url='http://127.0.0.1:'+server.address().port+'/';
  }
  browser??=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--mute-audio','--disable-background-timer-throttling','--disable-backgrounding-occluded-windows']});
  ctx=await browser.newContext({viewport:{width:1120,height:740}});const page=await ctx.newPage();
  await page.route('**/*',r=>r.request().method()==='GET'&&(online||r.request().url().startsWith(url))?r.continue():r.abort());
  await page.goto(url,{waitUntil:'domcontentloaded',timeout:60000});
  await page.waitForFunction(()=>window.core?.dom?.startButtonGroup?.style.display==='block'&&window.core?.firstData?.name==='qiyuehuoshan',null,{timeout:90000});
  const routeFile=imported||path.join(dir,beforeBoss?'checkpoint.h5route':'qiyuehuoshan_'+expected.hp+'.h5route');
  if(!imported){const route=await page.evaluate(a=>core.encodeRoute(a),actions);await fs.writeFile(routeFile,JSON.stringify({name,version,hard,seed:112903,route}));}
  const bytes=await fs.readFile(routeFile),doc=JSON.parse(bytes);const decoded=await page.evaluate(s=>core.decodeRoute(s),doc.route);
  if(JSON.stringify(decoded)!==JSON.stringify(actions)||doc.hard!==hard||doc.name!==name||doc.version!==version)throw Error('Replay metadata or round-trip mismatch');
  await page.evaluate(markers=>{
   const check=new Map(markers.map(x=>[x.end,x]));
   const R=window.QResult={win:null,settlement:null,lose:null,error:null,finish:null,checks:0,firstDiff:null};
   const seen=new Set;
   const snap=()=>{const h=core.status.hero;return {pos:h.loc.y*15+h.loc.x,hp:h.hp,atk:h.atk,def:h.def,money:h.money,ky:h.items.keys.yellowKey||0,kb:h.items.keys.blueKey||0,kr:h.items.keys.redKey||0,shoe:h.items.tools.jumpShoes||0,fly:h.items.tools.centerFly||0,ev:core.getFlag('huoshan',0)*5+core.getFlag('cishu',0),hard:core.status.hard};};
   const mark=end=>{const m=check.get(end);if(!m||seen.has(end))return;seen.add(end);R.checks++;const got=snap(),diff=Object.keys(m.expect).filter(k=>got[k]!==m.expect[k]);if(diff.length&&!R.firstDiff)R.firstDiff={id:m.id,end,diff,got,expect:m.expect};};
   const ctl=core.control,wrap=(obj,k,f)=>{const old=obj[k];obj[k]=function(...args){f(...args);return old.apply(this,args);};};
   wrap(ctl,'_doReplayAction',()=>{mark(core.status.replay.totalList.length-core.status.replay.toReplay.length-1);});
   wrap(ctl,'_replay_finished',()=>{mark(core.status.replay.totalList.length);R.finish={...snap(),remaining:core.status.replay.toReplay.length};});
   wrap(ctl,'_replay_error',action=>{R.error={action,...snap(),remaining:core.status.replay.toReplay.length};});
   for(const k of ['win','lose'])wrap(core.events,k,(reason,norank)=>{let re=core.status.replay;mark(re.totalList.length-re.toReplay.length);R[k]={reason,norank:!!norank,...snap(),remaining:re.toReplay.length};});
   wrap(core,'drawText',lines=>{if(!R.win)return;for(const line of (Array.isArray(lines)?lines:[lines])){if(typeof line!=='string')continue;
    const m=line.match(/你的分数是\s*(?:\$\{status:hp\}|(-?\d+))\s*[。.!！]/);if(m)R.settlement={text:line,hp:core.status.hero.hp,score:m[1]===undefined?core.status.hero.hp:Number(m[1])};}});
   window.Qstat=()=>({...R,current:snap(),remaining:core.status.replay?.toReplay?.length,replaying:core.isReplaying()});
   setInterval(()=>{const r=core.status.replay;if(r&&r.replaying)r.speed=24;},15);
  },markers);
  const chooserP=page.waitForEvent('filechooser',{timeout:15000});
  await page.locator('#replayGame').click();
  await (await chooserP).setFiles(path.resolve(routeFile)); // 2.7 uses a detached input.
  let timedOut=false;try{await page.waitForFunction(prefix=>QResult.lose||QResult.error||(prefix?QResult.finish:QResult.settlement),beforeBoss,{timeout:155000});}catch{timedOut=true;}
  const rec=await page.evaluate(()=>({...Qstat(),version:core.firstData.version,title:core.firstData.title}));await page.waitForTimeout(250);
  const label=online?'published':'local';
  await page.screenshot({path:path.join(dir,label+'.png')});
  const got=beforeBoss?rec.finish:rec.win,pass=!!got&&!rec.lose&&!rec.error&&!rec.firstDiff&&rec.checks===markers.length&&!timedOut&&got.hp===expected.hp&&got.remaining===0&&got.hard===hard&&(beforeBoss||(!got.norank&&got.reason==='七月火山里跑出来啦！'&&rec.settlement?.score===expected.hp));
  const report={pass,url,fromTitle:true,hard,routeSha256:sha(bytes),actions:actions.length,interactions:markers.length,expected,timedOut,...rec};
  await fs.writeFile(path.join(dir,label+'.json'),JSON.stringify(report,null,2)+'\n');return report;
 }finally{await ctx?.close();if(!existingBrowser)await browser?.close();if(server)server.close();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
 const [source,out,...flags]=process.argv.slice(2);
 const r=await runReplay({source,out,online:flags.includes('--online'),beforeBoss:flags.includes('--prefix')||flags.includes('--at-boss'),atBoss:flags.includes('--at-boss'),imported:flags.find(f=>f.endsWith('.h5route'))});
 console.log(JSON.stringify(r));if(!r.pass)process.exitCode=1;
}
