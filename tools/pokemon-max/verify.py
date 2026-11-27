"""Replay the actual exported .h5route in a fresh Chromium context. No save injection."""
import argparse, json, time, hashlib, os
from pathlib import Path
from playwright.sync_api import sync_playwright
p=argparse.ArgumentParser();p.add_argument('candidate');p.add_argument('--url',default='http://127.0.0.1:10577/');p.add_argument('--timeout',type=int,default=110);p.add_argument('--expect',type=int);p.add_argument('--out',default='replay');p.add_argument('--import-route');p.add_argument('--proxy');p.add_argument('--chrome',default=r'C:\Program Files\Google\Chrome\Application\chrome.exe');a=p.parse_args()
out=Path(a.candidate);doc=json.loads((out/'full.json').read_text(encoding='utf-8'))
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=a.chrome,headless=True,proxy=({'server':a.proxy} if a.proxy else None),args=['--autoplay-policy=no-user-gesture-required','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows'])
    page=b.new_page(viewport={'width':960,'height':700},device_scale_factor=1)
    errors=[];page.on('pageerror',lambda e: errors.append(str(e)))
    page.goto(a.url,wait_until='domcontentloaded',timeout=60000)
    page.wait_for_function("window.core && core.events && core.initStatus?.maps?.Route01 && core.dom.startTop.style.display==='none' && core.dom.startButtonGroup.style.display==='block' && main.floors.FinalTrial && !!core.events.eventdata?.win",timeout=120000)
    page.screenshot(path=str(out/(a.out+'-title.png')),timeout=8000)
    if a.import_route:
        filename=Path(a.import_route)
    else:
        filename=out/'pokemon_demo.h5route'
        compact=page.evaluate("x=>core.encodeRoute(x)",doc['actions'])
        filename.write_text(json.dumps({k:doc[k] for k in ['name','hard','seed','version']}|{'route':compact},ensure_ascii=False,separators=(',',':')),encoding='utf-8')
    replay=json.loads(filename.read_text(encoding='utf-8'))
    decoded=page.evaluate("x=>core.decodeRoute(x)",replay['route'])
    if decoded!=doc['actions']: raise ValueError('The exported route does not round trip through core.decodeRoute')
    page.evaluate("""r=>{
     window.rec={fights:[],win:null,lose:null,error:null,n:r.actions.length};
     function snap(){const h=core.status.hero,R=core.status.replay;return {hp:h.hp,hpmax:h.hpmax,money:h.money,exp:h.exp,lv:h.lv,tools:{...h.items.tools},equipment:[...h.equipment],skills:[h.flags.skill1||null,h.flags.skill2||null],floor:core.status.floorId,loc:{...h.loc},remaining:R?.toReplay?.length,steps:R?.steps,gameOver:core.status.gameOver??false};}
     for(const k of ['win','lose']){const fn=core.events[k];core.events[k]=function(...args){rec[k]={reason:args[0],...snap()};return fn.apply(this,args);};}
     const a=core.events.eventdata.afterBattle;core.events.eventdata.afterBattle=function(id,x,y,...more){rec.fights.push({id,x,y,damage:core.enemys.getDamage(id,x,y),...snap()});return a.call(this,id,x,y,...more);};
     const err=core.control._replay_error;core.control._replay_error=function(action,...rest){rec.error={action,...snap(),next:core.status.replay.toReplay.slice(0,10)};return err.call(this,action,...rest);};
     core.startGame(r.hard,r.seed,r.actions);
     window.replayClock=setInterval(()=>{const v=core.status.replay;if(core.isReplaying()&&v){v.speed=24;if(v.pausing&&!v.failed&&!core.status.event?.id&&!core.isMoving()&&!v.animate)core.resumeReplay();}},6);
    }""",{'hard':replay['hard'],'seed':replay['seed'],'actions':decoded})
    end=time.monotonic()+a.timeout; info=None
    while time.monotonic()<end:
        page.wait_for_timeout(300)
        info=page.evaluate("()=>({done:!!(rec.win||rec.lose||rec.error),floor:core.status.floorId,hp:core.status.hero?.hp,remaining:core.status.replay?.toReplay?.length,evt:core.status.event?.id})")
        if info['done']:break
    page.wait_for_timeout(650)
    record=page.evaluate("()=>({...rec,gameOver:core.status.gameOver??false,version:core.firstData.version,title:core.firstData.title,replayFailed:core.status.replay?.failed??false})")
    record.update({'url':a.url,'title':page.title(),'file':filename.name,'sha256':hashlib.sha256(filename.read_bytes()).hexdigest(),'actions':len(decoded),'fromNewGame':True,'pageErrors':errors,'timedOut':not info['done'],'last':info})
    page.screenshot(path=str(out/(a.out+'-end.png')),timeout=8000);b.close()
    (out/(a.out+'.json')).write_text(json.dumps(record,ensure_ascii=False,indent=2),encoding='utf-8')
    print(json.dumps({k:record[k] for k in ['win','lose','error','timedOut','last','pageErrors','actions','sha256']},ensure_ascii=False))
    if not record['win'] or record['error'] or record['lose'] or record['win']['remaining']!=0 or (a.expect is not None and record['win']['hp']!=a.expect):raise SystemExit(1)
