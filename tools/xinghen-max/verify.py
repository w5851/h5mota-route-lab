"""Import an unchanged H5Mota recording through the title screen and log the replay."""

import argparse
import hashlib
import json
from pathlib import Path

from playwright.sync_api import sync_playwright, TimeoutError as PlaywrightTimeout


PUBLISHED = "https://h5mota.com/games/xinghen/"
ENDING = "初入十夜门"
WATCH = Path(__file__).with_name("watch.js").read_text(encoding="utf-8")


def dump(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def verify(args):
    args.out.mkdir(parents=True, exist_ok=True)
    data = json.loads(args.source.read_text(encoding="utf-8-sig"))
    filename = args.source.resolve()
    if filename.suffix != ".h5route":
        filename = (args.out / f"{args.source.stem}.h5route").resolve()
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", headless=True, args=[
            "--mute-audio", "--disable-background-timer-throttling",
            "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows",
        ])
        page = browser.new_page(viewport={"width": 1100, "height": 760})
        page.route("**/*", lambda r: r.continue_() if r.request.method == "GET" else r.abort())
        errors, dialogs, console = [], [], []
        sources = {}
        page.on("pageerror", lambda err: errors.append(str(err)))
        page.on("console", lambda msg: console.append(msg.text) if "录像文件出错" in msg.text else None)

        def record_source(request):
            name = request.url.split("?", 1)[0].rsplit("/", 1)[-1]
            if name in {"main.js", "libs.min.js", "project.min.js", "floors.min.js"}:
                response = request.response()
                sources[name] = {"url": response.url, "sha256": hashlib.sha256(response.body()).hexdigest()}

        page.on("requestfinished", record_source)

        def dismiss(dialog):
            dialogs.append(dialog.message)
            dialog.dismiss()

        page.on("dialog", dismiss)
        page.goto(args.url, wait_until="domcontentloaded", timeout=60_000)
        meta = page.wait_for_function("""() => window.core?.dom?.startButtonGroup?.style.display === 'block'
            && core.firstData?.name === 'xinghen' && {name:core.firstData.name, version:core.firstData.version,
                title:core.firstData.title, engine:main.version} """, timeout=80_000).json_value()
        if args.source.suffix != ".h5route":
            pack = {k: data[k] for k in ("name", "hard", "seed", "route")}
            pack["seed"] = int(pack["seed"])
            pack["version"] = meta["version"]
            if isinstance(pack["route"], list):
                pack["route"] = page.evaluate("a => core.encodeRoute(a)", pack["route"])
            dump(filename, pack)
        else:
            pack = data
        if pack["name"] != meta["name"] or pack["hard"] != "Normal":
            raise ValueError("Unexpected tower or difficulty")
        actions = page.evaluate("s => core.decodeRoute(s)", pack["route"])
        if isinstance(data["route"], list) and data["route"] != actions:
            raise ValueError("The action sequence failed to round trip")
        if args.actions and actions != json.loads(args.actions.read_text(encoding="utf-8-sig")):
            raise ValueError("The imported route differs from the reference decode")
        if args.prefix is not None:
            if not 0 < args.prefix <= len(actions):
                raise ValueError("Prefix length is outside the route")
            actions = actions[:args.prefix]
            pack["route"] = page.evaluate("a => core.encodeRoute(a)", actions)
            filename = (args.out / "prefix.h5route").resolve()
            dump(filename, pack)
        page.evaluate(WATCH, {"speed": args.speed, "captureOpening": args.prefix is not None})
        page.screenshot(path=str(args.out / "title.png"))
        with page.expect_file_chooser(timeout=15_000) as picker:
            page.locator("#replayGame").click()
        picker.value.set_files(str(filename))
        timed_out = False
        try:
            page.wait_for_function("""() => {
                const r = window.xinghenReplay;
                return r.error || r.loss || r.finish || r.settlement || r.confirms.length;
            }""", timeout=args.timeout * 1000)
        except PlaywrightTimeout:
            timed_out = True
        page.wait_for_timeout(350)
        trace = page.evaluate("() => ({...xinghenReplay, live: xinghenSnapshot()})")
        page.screenshot(path=str(args.out / "end.png"))
        browser.close()
    trace["dialogs"] = dialogs
    trace["console"] = console
    trace["pageErrors"] = errors
    trace["timedOut"] = timed_out
    trace["url"] = args.url
    trace["importFromTitle"] = True
    trace["speed"] = args.speed
    trace["meta"] = meta
    trace["sources"] = sources
    trace["actions"] = len(actions)
    trace["sha256"] = hashlib.sha256(filename.read_bytes()).hexdigest()
    win = trace["win"] or {}
    trace["pass"] = (win.get("reason") == ENDING and win.get("hard") == "Normal"
                     and win.get("remaining") == 0 and not win.get("norank")
                     and (trace["settlement"] or {}).get("hp") == win.get("hp")
                     and (args.expect is None or win.get("hp") == args.expect)
                     and len(trace["input"]) == len(actions)
                     and not trace["error"] and not trace["loss"] and not trace["timedOut"]
                     and not trace["pageErrors"] and not trace["confirms"] and not trace["dialogs"])
    if args.prefix is not None:
        expected = json.loads(args.checkpoints.read_text(encoding="utf-8-sig")) if args.checkpoints else []
        logged = {entry["index"]: entry for entry in trace["input"]}
        if trace["finish"]:
            logged[len(actions)] = trace["finish"]
        mismatch = next(({"index": i, "wanted": action, "actual": logged.get(i, {}).get("action")}
                         for i, action in enumerate(actions) if logged.get(i, {}).get("action") != action), None)
        for check in expected:
            row = logged.get(check["index"], {})
            for k, value in check.items():
                if k != "index" and row.get(k) != value:
                    mismatch = mismatch or {"index": check["index"], "field": k, "wanted": value, "actual": row.get(k)}
        trace["prefix"] = {"checks": len(expected), "firstDiff": mismatch, "observedInputs": len(logged) - bool(trace["finish"])}
        trace["pass"] = (mismatch is None and trace["finish"] is not None and not trace["timedOut"]
                         and not trace["error"] and not trace["loss"] and not trace["win"]
                         and not trace["pageErrors"] and not trace["confirms"] and not trace["dialogs"])
    dump(args.out / "replay.json", trace)
    print(json.dumps({k: trace[k] for k in (
        "pass", "win", "loss", "error", "finish", "live", "timedOut", "pageErrors", "meta", "initialKeyTile", "sources", "actions",
    )}, ensure_ascii=False), flush=True)
    return trace["pass"]


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("out", type=Path)
    parser.add_argument("--actions", type=Path)
    parser.add_argument("--url", default=PUBLISHED)
    parser.add_argument("--speed", type=int, default=1)
    parser.add_argument("--timeout", type=int, default=700)
    parser.add_argument("--expect", type=int)
    parser.add_argument("--prefix", type=int, help="Import only this many inputs and require replay completion")
    parser.add_argument("--checkpoints", type=Path, help="JSON partial snapshots indexed by inputs consumed; requires --prefix")
    args = parser.parse_args()
    if args.checkpoints and args.prefix is None:
        parser.error("--checkpoints requires --prefix")
    raise SystemExit(0 if verify(args) else 1)
