"""Replay one native route in a fresh, locally served H5Mota. HP-scoring template only.
Usage: python replay_native.py ROUTE --project DIR_WITH_INDEX_HTML --out NEW_RUN_DIR
Requires Python Playwright and Chromium. No model actions or browser save are imported.
"""
import argparse
import functools
import hashlib
import json
import os
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright


def sha(buf):
    return hashlib.sha256(buf).hexdigest()


def put(path, obj):
    data = (json.dumps(obj, ensure_ascii=False, indent=2) + "\n").encode("utf8")
    path.write_bytes(data)
    return sha(data)


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


CAPTURE = r"""r => {
  const c = window.core, meta = c.firstData;
  if (r.name !== meta.name || r.version !== meta.version) throw Error("tower/version does not match native route");
  const actions = c.decodeRoute(r.route);
  if (!Array.isArray(actions) || !actions.length) throw Error("empty or undecodable route");
  const a = window.nativeEvidence = {tower:meta.name, version:meta.version, inputs:actions.length,
    win:null, lose:null, error:null, settlement:null, battles:[]};
  const snap = () => ({floor:c.status.floorId,hard:c.status.hard,hp:c.status.hero?.hp,
    remaining:c.status.replay?.toReplay?.length ?? null});
  const observe = (obj, key, callback) => {
    const old = obj[key]; if (typeof old !== "function") throw Error("unsupported observer: " + key);
    obj[key] = function(...args) { callback(...args); return old.apply(this,args); };
  };
  observe(c.events,"win",(reason,norank,noexit) => {
    if (!noexit) a.win = {...snap(),ending:String(reason ?? ""),norank:!!norank};
  });
  observe(c.events,"lose",reason => {a.lose = {...snap(),reason:String(reason ?? "")};});
  observe(c.control,"_replay_error",action => {a.error = {...snap(),action};});
  observe(c,"drawText",lines => {
    if (!a.win) return;
    for (const line of (Array.isArray(lines) ? lines : [lines])) {
      if (typeof line !== "string") continue;
      const hit = line.match(/你的分数是\s*(?:\$\{status:hp\}|(-?\d+))\s*[。.!！]/);
      if (hit) a.settlement = {text:line, hp:c.status.hero.hp, score:hit[1] == null ? c.status.hero.hp : Number(hit[1])};
    }
  });
  if (typeof c.events.eventdata.afterBattle === "function") observe(c.events.eventdata,"afterBattle",(id,x,y) => {
    a.battles.push({id,x,y,...snap()});
  });
  // Keep the ending frame on screen for the screenshot: once the score text is captured, skip the
  // gameOver hand-off, which is what clears the canvas and brings the title splash back.
  const oldGameOver = c.events.gameOver;
  if (typeof oldGameOver === "function") c.events.gameOver = function(...args) {
    if (a.settlement) { a.frozen = true; return; }
    return oldGameOver.apply(this,args);
  };
  c.startGame(r.hard,r.seed,actions);
  setInterval(() => {
    const v=c.status.replay;
    if (c.isReplaying() && v) {
      v.speed = 24;
      // Hold the ending on screen: once the settlement text is observed the replay must not resume,
      // otherwise the engine walks past it and the screenshot shows the title splash instead.
      if (a.settlement) { v.pausing = true; return; }
      if (v.pausing && !v.failed && !c.status.event?.id && !c.isMoving() && !v.animate) c.resumeReplay();
    }
  },10);
}"""


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("route", type=Path)
    p.add_argument("--project", type=Path, required=True)
    p.add_argument("--out", type=Path, required=True)
    p.add_argument("--timeout", type=int, default=150)
    p.add_argument("--chrome", default=os.environ.get("CHROME_PATH"))
    args = p.parse_args()
    root, dest = args.project.resolve(), args.out.resolve()
    if not (root/"index.html").is_file() or not (root/"project").is_dir():
        p.error("--project must be a complete game runtime with index.html and project/")
    route_bytes = args.route.read_bytes()
    route = json.loads(route_bytes.decode("utf-8-sig"))
    if not all(isinstance(route.get(k), str) for k in ("name","hard","version","route")):
        p.error("unsupported native route header")
    if not isinstance(route.get("seed"), int) or isinstance(route["seed"], bool):
        p.error("native route has no reproducible integer seed; use a tested adapter")
    dest.mkdir(parents=True, exist_ok=False)
    files = sorted({root/"index.html", *root.glob("*.js"), *(root/"libs").rglob("*.js"), *(root/"project").rglob("*.js")}, key=lambda f:f.relative_to(root).as_posix())
    game_hash = put(dest/"game-files.json", {f.relative_to(root).as_posix():sha(f.read_bytes()) for f in files})
    route_hash = sha(route_bytes)
    rec, errors = {}, []
    server = ThreadingHTTPServer(("127.0.0.1",0), functools.partial(QuietHandler, directory=str(root)))
    server.daemon_threads = True
    url = "http://127.0.0.1:" + str(server.server_port)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as pw:
            win_chrome = Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe")
            browser = pw.chromium.launch(executable_path=args.chrome or (str(win_chrome) if win_chrome.is_file() else None))
            context = browser.new_context(viewport={"width":960,"height":700}, service_workers="block")
            def only_local_read(req):
                u = urlsplit(req.request.url)
                if u.scheme in ("data", "blob") or (u.netloc == urlsplit(url).netloc and req.request.method in ("GET","HEAD")):
                    req.continue_()
                else:
                    req.abort()
            context.route("**/*", only_local_read)
            page = context.new_page()
            page.on("pageerror", lambda e: errors.append(str(e)))
            try:
                page.goto(url, wait_until="domcontentloaded")
                page.wait_for_function("""() => window.core?.events?.eventdata?.win && core.firstData?.name &&
                  !core.status?.played && core.dom?.startTop?.style.display==='none' &&
                  core.dom?.startButtonGroup?.style.display==='block'""", timeout=args.timeout*1000)
                page.evaluate(CAPTURE,route)
                page.wait_for_function("""() => nativeEvidence.settlement || nativeEvidence.lose || nativeEvidence.error""", timeout=args.timeout*1000)
                page.wait_for_timeout(450)
            except Exception as exc:
                errors.append(str(exc)[:1200])
            finally:
                if not page.is_closed():
                    rec = page.evaluate("() => window.nativeEvidence || {}")
                    # The title splash overlay is unrelated to the game canvas and sits on top of it;
                    # hide it so the screenshot shows the actual ending frame.
                    page.evaluate("""() => { const d = document.getElementById('startImageBackgroundDiv');
                      if (d) d.style.display = 'none'; }""")
                    page.wait_for_timeout(120)
                    page.screenshot(path=str(dest/"settlement.png"), timeout=8000)
                browser.close()
    finally:
        server.shutdown()
        server.server_close()
    win, screen = rec.get("win") or {}, rec.get("settlement") or {}
    if not win or win.get("norank") or win.get("hard") != route["hard"] or win.get("remaining") != 0:
        errors.append("missing eligible final win, difficulty mismatch, or unused replay inputs")
    if not screen or screen.get("hp") != screen.get("score"):
        errors.append("HP settlement not observed; custom score/text needs a tested adapter")
    if rec.get("error") is not None or rec.get("lose") is not None:
        errors.append("engine rejected route or triggered loss")
    image_file = dest/"settlement.png"
    raw = {**rec,"routeSha256":route_hash,"gameSha256":game_hash,"errors":errors,
           "screenshotSha256":sha(image_file.read_bytes()) if image_file.exists() else None}
    log_hash = put(dest/"replayLog.json", raw)
    result = {"tower":rec.get("tower"),"hard":win.get("hard"),"ending":win.get("ending"),"metric":"hp",
              "version":rec.get("version"),"seed":route["seed"],"score":screen.get("score"),"finalHp":screen.get("hp"),
              "routeSha256":route_hash,"gameSha256":game_hash,"replayLogSha256":log_hash,"run":"native-replay-from-title",
              "outcome":"win" if not errors else "unverified","remaining":win.get("remaining"),
              "inputsConsumed":rec.get("inputs") if win.get("remaining")==0 else None,"errors":errors,
              "winEvidence":"win-event" if win else None}
    put(dest/"engine.json",result)
    print(json.dumps(result,ensure_ascii=False))
    return 1 if errors else 0


if __name__ == "__main__":
    raise SystemExit(main())
