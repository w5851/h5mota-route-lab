"""Replay an action prefix in the real engine and dump the HP/XP trajectory.

Purpose: settle two engine rules empirically, on the real game, without guessing:
  1. on level-up, does `status:hp += 2` respect hpmax, and how much HP is actually restored;
  2. when a potion is used with hp+20 > hpmax, is the surplus dropped (and by how much).

It drives the game's own replay engine (`core.startGame(hard, seed, actions)`), so no save
injection and no synthetic key presses are involved. Every distinct hero state observed while the
replay runs is recorded with the action index it was seen at.

Usage (run from a directory that contains the actions file):
  python tutorial_probe.py --url https://h5mota.com/games/pokemon_demo/ --actions tutor390.json --out probe.json [--channel msedge] [--headless 1]
"""
import argparse, json, time
from pathlib import Path
from playwright.sync_api import sync_playwright

p = argparse.ArgumentParser()
p.add_argument("--url", default="https://h5mota.com/games/pokemon_demo/")
p.add_argument("--actions", required=True, help="Decoded action list or route JSON")
p.add_argument("--prefix", type=int, help="Replay only this many actions from the input")
p.add_argument("--out", default="tutorial-probe.json")
p.add_argument("--channel", default="msedge")
p.add_argument("--chrome", default=None)
p.add_argument("--headless", type=int, default=1)
p.add_argument("--speed", type=int, default=8)
p.add_argument("--timeout", type=int, default=300)
a = p.parse_args()

doc = json.loads(Path(a.actions).read_text(encoding="utf-8"))
actions = doc.get("actions") if isinstance(doc, dict) else doc
if not isinstance(actions, list) or not actions:
    p.error("--actions must contain a nonempty action list")
if a.prefix is not None:
    if not 1 <= a.prefix <= len(actions):
        p.error("--prefix is outside the input action list")
    actions = actions[:a.prefix]
hard = doc.get("hard") if isinstance(doc, dict) else None
seed = doc.get("seed") if isinstance(doc, dict) else None

launch = {"headless": bool(a.headless),
          "args": ["--autoplay-policy=no-user-gesture-required", "--disable-background-timer-throttling",
                   "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"]}
if a.chrome:
    launch["executable_path"] = a.chrome
else:
    launch["channel"] = a.channel

with sync_playwright() as pw:
    b = pw.chromium.launch(**launch)
    page = b.new_page(viewport={"width": 960, "height": 700})
    page.route("**/*", lambda r: r.continue_() if r.request.method == "GET" else r.abort())
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(a.url, wait_until="domcontentloaded", timeout=60000)
    page.wait_for_function("window.core && core.events && core.initStatus?.maps?.Route01 && "
                           "core.dom.startTop.style.display==='none' && "
                           "core.dom.startButtonGroup.style.display==='block'", timeout=120000)
    # 状态采样器：每次动作后把 (hp,hpmax,lv,exp,money,道具) 记下来，去重后按动作序号保存
    page.evaluate("""cfg => {
      window.trace = {states: [], fights: [], finished: false, error: null};
      const snap = () => {
        const h = core.status.hero;
        return {hp: h.hp, hpmax: h.hpmax, lv: h.lv, exp: h.exp, money: h.money,
                wands: h.items?.tools?.lifeWand ?? 0, coin: h.items?.tools?.coin ?? 0,
                equip: [...(h.equipment || [])], floor: core.status.floorId,
                loc: {...h.loc}, act: core.status.replay ? (core.status.replay.steps ?? 0) : null};
      };
      window.__snap = snap;
      const after = core.events.eventdata.afterBattle;
      core.events.eventdata.afterBattle = function (id, x, y, ...more) {
        const before = snap();
        const r = after.call(this, id, x, y, ...more);
        trace.fights.push({id, x, y, before, after: snap()});
        return r;
      };
      const win = core.events.win, lose = core.events.lose;
      core.events.win = function (...args) { trace.finished = 'win'; return win.apply(this, args); };
      core.events.lose = function (...args) { trace.finished = 'lose'; return lose.apply(this, args); };
      core.startGame(cfg.hard, cfg.seed, cfg.actions);
      window.__clock = setInterval(() => {
        const v = core.status.replay;
        if (v && core.isReplaying()) { v.speed = cfg.speed; if (v.pausing && !v.failed && !core.status.event?.id && !core.isMoving() && !v.animate) core.resumeReplay(); }
        const s = snap();
        const last = trace.states[trace.states.length - 1];
        if (!last || last.hp !== s.hp || last.hpmax !== s.hpmax || last.lv !== s.lv || last.exp !== s.exp ||
            last.money !== s.money || last.wands !== s.wands || last.floor !== s.floor ||
            JSON.stringify(last.equip) !== JSON.stringify(s.equip)) {
          trace.states.push(s);
        }
      }, 25);
    }""", {"hard": hard, "seed": seed, "actions": actions, "speed": a.speed})

    end = time.monotonic() + a.timeout
    info = None
    while time.monotonic() < end:
        page.wait_for_timeout(400)
        info = page.evaluate("() => ({done: !!trace.finished, floor: core.status.floorId, "
                             "remaining: core.status.replay?.toReplay?.length, failed: core.status.replay?.failed ?? false, "
                             "states: trace.states.length})")
        if info["done"] or (info["remaining"] == 0 and info["states"] > 0):
            break
    page.wait_for_timeout(800)
    rec = page.evaluate("() => ({states: trace.states, fights: trace.fights, finished: trace.finished, "
                        "version: core.firstData.version, title: core.firstData.title, "
                        "replayFailed: core.status.replay?.failed ?? false})")
    rec.update({"url": a.url, "actions": len(actions), "pageErrors": errors, "last": info})
    b.close()

out = Path(a.out)
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(json.dumps(rec, ensure_ascii=False, indent=1), encoding="utf-8")
print(json.dumps({"out": a.out, "states": len(rec["states"]), "fights": len(rec["fights"]),
                  "finished": rec["finished"], "last": rec["last"], "pageErrors": errors[:3]}, ensure_ascii=False))
raise SystemExit(0 if info and info["floor"] == "WildArea" and info["remaining"] == 0
                 and not info["failed"] and not rec["finished"] and not rec["replayFailed"] and not errors else 1)
