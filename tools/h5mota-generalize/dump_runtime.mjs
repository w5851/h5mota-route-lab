// Dump a locally served runtime's live map into the shape lib/model.mjs reads (runtime_<tower>.json).
// Unlike the old site-side dumper it keeps the tile metadata the model needs to be exact: cannotIn /
// cannotOut (arrow tiles), canPass, door keys, afterBattle win cells, item effects.
//
// Difficulty: when a tower offers a difficulty list, the LAST entry is taken (the highest one, the one
// the leaderboard counts). A "mode" chosen by an opening choices event is separate: pass --mode N.
//
// Usage: node dump_runtime.mjs <runtimeDir> --out runtime_<tower>.json [--mode 1] [--hard-name X]
import { createServer } from "node:http";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { extname, join, resolve, dirname } from "node:path";
import { chromium } from "playwright";
import { parseProjectMin } from "./lib/project.mjs";

const argv = process.argv.slice(2);
const root = resolve(argv[0] || ".");
const opt = (n, d) => { const i = argv.indexOf("--" + n); return i >= 0 ? argv[i + 1] : d; };
const out = resolve(opt("out", "runtime_dump.json"));
const mode = Number(opt("mode", "1"));
const hardName = opt("hard-name", null);
let staticMaps = null;
try {
  const packed = await readFile(join(root, "project", "project.min.js"), "utf8");
  staticMaps = parseProjectMin(packed).maps;
} catch {}
const chrome = process.env.CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".png": "image/png", ".jpg": "image/jpeg", ".mp3": "audio/mpeg", ".h5data": "application/octet-stream" };
const server = createServer(async (req, res) => {
  try {
    const rel = decodeURIComponent(new URL(req.url, "http://x").pathname);
    const file = resolve(join(root, rel === "/" ? "index.html" : rel));
    if (req.method !== "GET" || !file.startsWith(root + sep)) return res.writeHead(403).end();
    const body = await readFile(file);
    res.writeHead(200, { "content-type": MIME[extname(file).toLowerCase()] || "application/octet-stream" });
    res.end(body);
  } catch { res.writeHead(404).end(); }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));

const browser = await chromium.launch({ headless: true, executablePath: existsSync(chrome) ? chrome : undefined,
  args: ["--no-sandbox", "--mute-audio"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const pageErrors = [];
page.on("pageerror", (e) => { if (!/play\(\) failed/.test(String(e))) pageErrors.push(String(e).slice(0, 200)); });
await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: "load" });
await page.waitForFunction(() => window.core?.dom?.startButtonGroup?.style.display === "block", null, { timeout: 120000 });

const state = () => page.evaluate(() => {
  const cur = core.status.event?.data?.list?.slice(-1)[0]?.current ?? null;
  return { x: core.getHeroLoc("x"), y: core.getHeroLoc("y"), floor: core.status.floorId,
    event: core.status.event?.id ?? null, choices: cur?.type === "choices" ? (cur.choices || []).map((c) => c.text) : null,
    moving: core.isMoving(), lock: core.status.lockControl, gameOver: !!core.status.gameOver };
});
async function waitIdle(timeout = 30000) {
  const t0 = Date.now();
  for (;;) {
    const st = await state();
    if (st.gameOver || (!st.moving && !st.event && !st.lock)) return st;
    if (Date.now() - t0 > timeout) return st;
    await page.waitForTimeout(50);
  }
}

await page.click("#playGame");
await page.waitForTimeout(400);
const difficulties = await page.$$eval("#levelChooseButtons .startButton", (els) => els.map((e) => e.innerText));
let chosenHard = null;
if (difficulties.length) {
  // Highest difficulty = last entry in the tower's own list.
  const index = hardName ? difficulties.findIndex((t) => t === hardName) : difficulties.length - 1;
  if (index < 0) throw new Error(`difficulty ${hardName} not in ${JSON.stringify(difficulties)}`);
  await page.locator("#levelChooseButtons .startButton").nth(index).evaluate((el) => el.click());
  chosenHard = difficulties[index];
  await page.waitForTimeout(1000);
} else {
  await page.click("#levelChooseButtons .startButton").catch(() => {});
  await page.waitForTimeout(1000);
}

let modeChosen = null;
for (let i = 0; i < 160; i++) {
  const st = await state();
  if (st.choices) {
    modeChosen = { options: st.choices, picked: mode };
    for (let k = 1; k < mode; k++) { await page.keyboard.press("ArrowDown"); await page.waitForTimeout(150); }
    await page.keyboard.press("Enter");
    await page.waitForTimeout(2000);
    continue;
  }
  if (st.event) { await page.keyboard.press("Enter"); await page.waitForTimeout(200); continue; }
  break;
}
const after = await waitIdle();

const dump = await page.evaluate((staticMaps) => {
  const fid = core.status.floorId, F = core.floors[fid];
  const H = F.map.length, W = F.map[0].length;
  const cells = [];
  // 2.8 keeps a number map (`sm.map`) next to the block list; 2.7 ("Ver 2.7", e.g. qiyuehuoshan) has
  // only `sm.blocks`. Read the live block list, because it holds the post-event state (items already
  // picked up, doors already opened) and the authored passability flags.
  let sm = null;
  try { sm = core.status.maps && core.status.maps[fid]; } catch (e) {}
  const liveBlocks = !!(sm && Array.isArray(sm.blocks));
  const byXY = new Map();
  if (liveBlocks) for (const b of sm.blocks) byXY.set(b.x + "," + b.y, b);
  // Every event that sits on a cell (background tile first, then the event layer). Towers like
  // qiyuehuoshan put items on top of lava, and only the stack tells passability apart from the pickup.
  const stackXY = new Map();
  if (liveBlocks) for (const b of sm.blocks) {
    const k = b.x + "," + b.y;
    if (!stackXY.has(k)) stackXY.set(k, []);
    stackXY.get(k).push({ id: b.event?.id ?? "", cls: b.event?.cls ?? "", noPass: b.event?.noPass,
      trigger: b.event?.trigger ?? null });
  }
  // 2.7's getBlock returns {index, block}; 2.8 returns {x, y, event}. Never rely on one shape.
  const liveEventAt = (x, y) => {
    const live = byXY.get(x + "," + y);
    if (live && live.event) return live.event;
    try {
      const b = core.getBlock(x, y);
      return (b && (b.event || (b.block && b.block.event))) || null;
    } catch (e) { return null; }
  };
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let ev = liveBlocks ? liveEventAt(x, y) : null;
      if (!ev) {
        const n = F.map[y][x];
        ev = n ? (staticMaps?.[String(n)] ?? staticMaps?.[n] ?? null) : null;
      }
      const fallbackNoPass = ev ? ev.canPass !== true : true;
      // The engine derives passability in maps._addEvent: an event without an explicit noPass flag is
      // passable exactly when it is an item (`cls === "items"`), everything else defaults to solid.
      const derivedNoPass = ev ? (ev.noPass == null ? ev.cls !== "items" : !!ev.noPass) : false;
      const engineNoPass = (() => { try { return core.noPass ? core.noPass(x, y) : null; } catch (e) { return null; } })();
      const noPass = liveBlocks ? derivedNoPass
        : (engineNoPass != null ? !!engineNoPass : fallbackNoPass);
      cells.push({
        x, y,
        id: ev ? ev.id : "",
        cls: ev ? ev.cls : "",
        // Keep the live event object for project-specific hazards and shop/NPC triggers.
        eventData: ev ? { trigger: ev.trigger ?? null, canBreak: !!ev.canBreak, keys: ev.doorInfo?.keys ? Object.keys(ev.doorInfo.keys) : null } : null,
        noPass,
        noPassSource: liveBlocks ? "live-block+engine-default" : "core.noPass",
        engineNoPass,
        live: !!(liveBlocks && byXY.has(x + "," + y)),
        stack: liveBlocks ? (stackXY.get(x + "," + y) || []) : null,
        canBreak: !!(ev && ev.canBreak),
        empty: !ev,
        canPass: !!(ev && ev.canPass),
        keys: ev && ev.doorInfo && ev.doorInfo.keys ? Object.keys(ev.doorInfo.keys) : null,
        winAfter: !!(ev && ev.afterBattle && /win/.test(JSON.stringify(ev.afterBattle))),
        trigger: ev ? ev.trigger : null,
        enemyId: ev && (ev.cls === "enemys" || ev.cls === "enemy48") ? ev.id : null,
        cannotIn: ev && Array.isArray(ev.cannotIn) && ev.cannotIn.length ? ev.cannotIn.slice() : null,
        cannotOut: ev && Array.isArray(ev.cannotOut) && ev.cannotOut.length ? ev.cannotOut.slice() : null,
      });
    }
  }
  const bigW = core.bigmap ? core.bigmap.width : W;
  const bigH = core.bigmap ? core.bigmap.height : H;
  const itemEffects = {};
  for (const [iid, it] of Object.entries(core.material.items || {})) if (it && it.itemEffect) itemEffects[iid] = String(it.itemEffect);
  // afterBattle tables make the win condition auditable instead of guessed from "gameOver && hp>0".
  const afterBattle = {};
  for (const [loc, actions] of Object.entries(F.afterBattle || {})) {
    const wins = (Array.isArray(actions) ? actions : []).filter((a) => a && a.type === "win");
    if (wins.length) afterBattle[loc] = wins.map((a) => ({ type: "win", reason: a.reason ?? "" }));
  }
  return {
    floorId: fid, W, H, bigW, bigH, cells, itemEffects, afterBattle,
    ratio: core.status.thisMap ? core.status.thisMap.ratio : 1, values: core.values || {},
    hero: { hp: core.status.hero.hp, atk: core.status.hero.atk, def: core.status.hero.def,
      mdef: core.status.hero.mdef || 0, loc: { x: core.getHeroLoc("x"), y: core.getHeroLoc("y") } },
    items: { keys: core.status.hero.items.keys, tools: core.status.hero.items.tools, constants: core.status.hero.items.constants },
    flags: core.status.hero.flags, startText: null,
  };
}, staticMaps);
dump.name = await page.evaluate(() => core.firstData.name);
dump.version = await page.evaluate(() => core.firstData.version);
dump.hard = chosenHard;
dump.hardList = difficulties;
dump.mode = modeChosen;
dump.pageErrors = pageErrors;
await mkdir(dirname(out), { recursive: true });
await writeFile(out, JSON.stringify(dump), "utf8");
console.log(JSON.stringify({ out, tower: dump.name, floor: dump.floorId, W: dump.W, H: dump.H,
  hard: chosenHard, hardness: difficulties, mode, modeOptions: modeChosen?.options ?? null,
  hero: `${dump.hero.hp}/${dump.hero.atk}/${dump.hero.def} @${after.x},${after.y}`,
  arrows: dump.cells.filter((c) => c.cannotOut || c.cannotIn).length,
  winCells: Object.keys(dump.afterBattle), pageErrors }, null, 1));
await browser.close();
server.close();
