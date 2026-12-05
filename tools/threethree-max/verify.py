"""Import an exported .h5route through the published game's title screen and observe settlement."""
import argparse, hashlib, json
from pathlib import Path
from playwright.sync_api import sync_playwright
from world import OUT, read

URL="https://h5mota.com/games/threethree/"
WATCH=r"""() => {
 const r=window.verified={win:null,loss:null,error:null,settlement:null,fights:[]};
 function snap(){
   const h=core.status.hero, v=core.status.replay;
   return {floor:core.status.floorId,x:h.loc.x,y:h.loc.y,hp:h.hp,atk:h.atk,def:h.def,money:h.money,
           yellow:core.itemCount('yellowKey'),red:core.itemCount('redKey'),remaining:v?.toReplay?.length,
           routeLength:core.status.route?.length};
 }
 const observe=(obj,k,fn)=>{if(typeof obj[k]!=='function')return;const orig=obj[k];
    obj[k]=function(...args){fn(...args);return orig.apply(this,args)};};
 for(const [k,key] of [['win','win'],['lose','loss']])
    observe(core.events,k,(reason,norank)=>r[key]={reason,norank:!!norank,...snap()});
 observe(core.events,'battle',(id,x,y)=>r.fights.push({id,x,y,...snap()}));
 observe(core.control,'_replay_error',action=>{r.error={action,...snap()}});
 observe(core,'drawText',data=>{if(!r.win)return;for(const line of (Array.isArray(data)?data:[data]))
     if(typeof line==='string' && (line.includes('分数')||line.includes('成绩')))r.settlement={line,...snap()};});
 window.vsnap=snap;
 setInterval(()=>{const v=core.status.replay;if(v?.replaying){v.speed=128;
     if(v.pausing&&!v.failed&&!core.status.event?.id&&!core.isMoving()&&!v.animate)core.resumeReplay();}},12);
}"""

def verify(source, score, label, file=None):
    folder=OUT/label;folder.mkdir(exist_ok=True)
    actions=read(source)
    filename=Path(file).resolve() if file else folder/f"threethree_{score}.h5route"
    with sync_playwright() as p:
        browser=p.chromium.launch(channel="chrome",headless=True,args=["--mute-audio","--disable-background-timer-throttling","--disable-renderer-backgrounding"])
        page=browser.new_page(viewport={"width":1050,"height":770})
        page.route("**/*",lambda r:r.continue_() if r.request.method=="GET" else r.abort())
        page.goto(URL,wait_until="domcontentloaded",timeout=60000)
        page.wait_for_function("window.core?.dom?.startButtonGroup?.style.display==='block' && core.firstData.name==='threethree'",timeout=90000)
        if not filename.exists():
            meta=page.evaluate("a=>({name:core.firstData.name,hard:'',seed:1073699978,version:core.firstData.version,route:core.encodeRoute(a)})",actions)
            filename.write_text(json.dumps(meta,separators=(",",":")),encoding="utf-8")
        pack=read(filename)
        assert page.evaluate("s=>core.decodeRoute(s)",pack["route"])==actions
        page.evaluate(WATCH)
        with page.expect_file_chooser(timeout=15000) as picker: page.locator("#replayGame").click()
        picker.value.set_files(str(filename))
        try: page.wait_for_function("verified.win||verified.loss||verified.error",timeout=100000)
        except Exception: pass
        page.wait_for_timeout(450)
        r=page.evaluate("()=>({...verified,live:vsnap(),title:core.firstData.title,version:core.firstData.version,event:core.status.event?.id,queue:core.status.replay?.toReplay?.slice(0,6)})")
        page.screenshot(path=str(folder/"published.png"));browser.close()
    r.update(url=URL,actions=len(actions),sha256=hashlib.sha256(filename.read_bytes()).hexdigest(),importFromTitle=True)
    w=r["win"] or {}
    r["pass"]=(w.get("hp")==score and w.get("reason")=="3-咸鱼难度" and w.get("remaining")==0
               and (r["settlement"] or {}).get("hp")==score and not w.get("norank")
               and not r["error"] and not r["loss"])
    (folder/"published.json").write_text(json.dumps(r,ensure_ascii=False,indent=2),encoding="utf-8")
    print(json.dumps({k:r[k] for k in ("pass","actions","win","error","live","event","queue","settlement")},ensure_ascii=False),flush=True)
    return r["pass"]

if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("source",type=Path);parser.add_argument("score",type=int);parser.add_argument("label");parser.add_argument("--file")
    a=parser.parse_args()
    raise SystemExit(0 if verify(a.source,a.score,a.label,a.file) else 1)
