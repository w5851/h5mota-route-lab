// Play a planned blocker sequence in a locally served, unmodified runtime using only real player
// input (difficulty button, arrow keys, toolbox clicks/keys), then export the native .h5route.
// The route is what the engine itself recorded in core.status.route; nothing is injected into it.
//
// Usage:
//   node play_plan.mjs <runtimeDir> --plan <plan.json> --out <runDir> [--hard Easy]
// plan.json: { "name": "1minute", "steps": [ {"x":8,"y":10,"kind":"door"}, ... , {"x":6,"y":1,"kind":"enemy","boss":true} ] }
//   kind: "door" | "enemy" | "wall" (break with pickaxe) | "enemyBomb" (use bomb on it)
import { createServer } from "node:http";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { chromium } from "playwright";

const argv = process.argv.slice(2);
const root = resolve(argv[0] || ".");
const opt = (name, dflt) => { const i = argv.indexOf("--" + name); return i >= 0 ? argv[i + 1] : dflt; };
const planPath = opt("plan");
const outDir = resolve(opt("out", join("target", "claims", "run")));
const hardName = opt("hard-name", null);   // pick a difficulty by its displayed label; default = highest
const mode = Number(opt("mode", "1"));     // opening "mode" choices index (map rewrite), 1-based
if (!planPath) throw new Error("--plan is required");
const plan = JSON.parse(await readFile(planPath, "utf8"));

const chrome = process.env.CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".png": "image/png", ".jpg": "image/jpeg", ".mp3": "audio/mpeg", ".h5data": "application/octet-stream" };
const server = createServer(async (req, res) => {
  try {
    const rel = decodeURIComponent(new URL(req.url, "http://x").pathname);
    const file = resolve(join(root, rel === "/" ? "index.html" : rel));
    if (!file.startsWith(root)) return res.writeHead(403).end();
    const body = await readFile(file);
    res.writeHead(200, { "content-type": MIME[extname(file).toLowerCase()] || "application/octet-stream" });
    res.end(body);
  } catch { res.writeHead(404).end(); }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const base = `http://127.0.0.1:${server.address().port}/`;

const browser = await chromium.launch({ headless: true, executablePath: existsSync(chrome) ? chrome : undefined,
  args: ["--no-sandbox", "--mute-audio"] });
const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const page = await context.newPage();
const pageErrors = [];
page.on("pageerror", (e) => { if (!/play\(\) failed/.test(String(e))) pageErrors.push(String(e).slice(0, 300)); });

const log = [];
const trace = [];
const say = (line) => { log.push(line); console.log(line); };

await page.goto(base, { waitUntil: "load" });
await page.waitForFunction(() => window.core?.dom?.startButtonGroup?.style.display === "block" &&
  core.firstData?.name && !core.status?.played, null, { timeout: 120000 });

const state = () => page.evaluate(() => {
  const h = core.status.hero, it = h?.items || {}, tools = it.tools || {}, keys = it.keys || {};
  const cnt = (n) => (tools[n] || 0) + (keys[n] || 0);
  return {
    floor: core.status.floorId, x: core.getHeroLoc("x"), y: core.getHeroLoc("y"),
    hp: h.hp, atk: h.atk, def: h.def, mdef: h.mdef || 0, lv: h.lv, money: h.money, exp: h.exp,
    ky: cnt("yellowKey"), kb: cnt("blueKey"), kr: cnt("redKey"),
    pickaxe: cnt("pickaxe"), bomb: cnt("bomb"),
    event: core.status.event?.id ?? null, moving: core.isMoving(), lock: core.status.lockControl,
    gameOver: !!core.status.gameOver, routeLen: core.status.route.length,
    toolsList: (core.getToolboxItems ? core.getToolboxItems("tools") : Object.keys(tools).sort()),
  };
});

async function waitIdle(label = "", timeoutMs = 20000) {
  const t0 = Date.now();
  for (;;) {
    const st = await state();
    if (st.gameOver || (!st.moving && !st.event && !st.lock)) return st;
    if (Date.now() - t0 > timeoutMs) throw new Error(`waitIdle timeout ${label} event=${st.event} moving=${st.moving} lock=${st.lock}`);
    await page.waitForTimeout(40);
  }
}

// Legal start: click 开始游戏, then the difficulty button, exactly like a player.
await page.click("#playGame");
await page.waitForTimeout(300);
// Policy: when a tower offers a difficulty list, always play the highest one (the listed category).
const difficulties = await page.$$eval("#levelChooseButtons .startButton", (els) => els.map((e) => e.innerText));
let chosenHard = "";
if (difficulties.length) {
  const index = hardName ? difficulties.findIndex((t) => t === hardName) : difficulties.length - 1;
  if (index < 0) throw new Error(`difficulty ${hardName} not in ${JSON.stringify(difficulties)}`);
  await page.locator("#levelChooseButtons .startButton").nth(index).click();
  chosenHard = difficulties[index];
  await page.waitForTimeout(1000);
} else {
  await page.click("#levelChooseButtons .startButton").catch(() => {});
  await page.waitForTimeout(1000);
}
// A "mode" is an opening choices event (it rewrites the map), separate from the difficulty list.
let modeChosen = null;
for (let i = 0; i < 160; i++) {
  const probe = await page.evaluate(() => {
    const cur = core.status.event?.data?.current ?? core.status.event?.data?.list?.slice(-1)[0]?.current ?? null;
    return { event: core.status.event?.id ?? null,
      choices: cur?.type === "choices" ? (cur.choices || []).map((c) => c.text) : null };
  });
  if (probe.choices) {
    modeChosen = { options: probe.choices, picked: mode };
    for (let k = 1; k < mode; k++) { await page.keyboard.press("ArrowDown"); await page.waitForTimeout(150); }
    await page.keyboard.press("Enter");
    await page.waitForTimeout(2000);
    continue;
  }
  if (probe.event) { await page.keyboard.press("Enter"); await page.waitForTimeout(200); continue; }
  break;
}
let st = await waitIdle("start");
const header = await page.evaluate(() => ({
  name: core.firstData.name, version: core.firstData.version, title: core.firstData.title,
  hard: core.status.hard, seed: core.getFlag("__seed__", null),
}));
if (hardName && chosenHard !== hardName) throw new Error(`difficulty mismatch: engine label=${chosenHard} expected=${hardName}`);
say(`[start] ${header.name} ${header.version} hard=${JSON.stringify(header.hard)} mode=${JSON.stringify(modeChosen?.picked ?? null)} seed=${header.seed} pos=${st.x},${st.y} hp=${st.hp} atk=${st.atk} def=${st.def}`);

const PASSABLE = async () => page.evaluate(() => {
  const fid = core.status.floorId, F = core.floors[fid];
  const H = F.map.length, W = F.map[0].length, cells = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const b = core.getBlock(x, y), ev = b && b.event;
    const out = ev && Array.isArray(ev.cannotOut) ? ev.cannotOut : [];
    const free = ["up", "down", "left", "right"].filter((d) => !out.includes(d));
    const arrowDir = (out.length && free.length === 1) ? free[0] : null;
    cells.push({ x, y, id: ev ? ev.id : null, cls: ev ? ev.cls : null, noPass: core.noPass(x, y), arrowDir });
  }
  return { W, H, cells };
});

function bfsPath({ W, H, cells }, from, to, { allowTargetBlocked = true } = {}) {
  const idx = (x, y) => y * W + x;
  // Arrow cells are one-way: walk them only as explicit plan steps, never as an incidental path cell.
  const free = (i) => cells[i] && !cells[i].noPass && !cells[i].arrowDir;
  const target = idx(to.x, to.y);
  const prev = new Int32Array(W * H).fill(-1);
  const seen = new Uint8Array(W * H);
  const start = idx(from.x, from.y);
  const q = [start]; seen[start] = 1;
  while (q.length) {
    const cur = q.shift();
    if (cur === target) break;
    const cx = cur % W, cy = (cur / W) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const ni = ny * W + nx;
      if (seen[ni]) continue;
      if (!free(ni) && !(allowTargetBlocked && ni === target)) continue;
      seen[ni] = 1; prev[ni] = cur; q.push(ni);
    }
  }
  if (!seen[target]) return null;
  const path = []; let c = target;
  while (c !== start) { path.push(c); c = prev[c]; if (c < 0) return null; }
  return path.reverse().map((i) => ({ x: i % W, y: (i / W) | 0 }));
}

const DIRNAME = { up: "ArrowUp", down: "ArrowDown", left: "ArrowLeft", right: "ArrowRight" };
const dirTo = (a, b) => (b.x > a.x ? "right" : b.x < a.x ? "left" : b.y > a.y ? "down" : "up");

async function stepTo(cell) {
  const before = await state();
  const dir = dirTo(before, cell);
  await page.keyboard.press(DIRNAME[dir]);
  return waitIdle(`step ${cell.x},${cell.y}`);
}

async function walkPath(path, note) {
  for (const cell of path) {
    const was = await state();
    const after = await stepTo(cell);
    trace.push({ note, press: dirTo(was, cell), from: [was.x, was.y], to: [cell.x, cell.y],
      hp: after.hp, atk: after.atk, def: after.def, ky: after.ky, kb: after.kb,
      pickaxe: after.pickaxe, bomb: after.bomb, routeLen: after.routeLen });
    if (after.gameOver) return after;
  }
  return state();
}

// Collect every item the model assumes is reachable for free in the current region: walking onto
// an item cell picks it up in this engine, so the model's per-component item sum is realised here.
async function collectRegion(note) {
  for (let round = 0; round < 40; round++) {
    const st0 = await state();
    const map = await PASSABLE();
    const free = new Set();
    const start = st0.y * map.W + st0.x;
    const q = [start]; free.add(start);
    while (q.length) {
      const cur = q.shift();
      const cx = cur % map.W, cy = (cur / map.W) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= map.W || ny >= map.H) continue;
        const ni = ny * map.W + nx;
        if (free.has(ni) || map.cells[ni].noPass || map.cells[ni].arrowDir) continue;   // arrows are one-way: plan them as steps
        free.add(ni); q.push(ni);
      }
    }
    const targets = [...free].map((i) => map.cells[i])
      .filter((c) => c.cls === "items" && c.id)
      .sort((a, b) => a.y - b.y || a.x - b.x);
    if (!targets.length) return st0;
    for (const t of targets) {
      const cur = await state();
      const path = bfsPath(map, cur, t);
      if (!path) throw new Error(`unreachable item cell ${t.x},${t.y}`);
      const before = cur;
      const after = await walkPath(path, `item ${t.id}@${t.x},${t.y} (${note})`);
      if (after.gameOver) return after;
      say(`   pick ${t.id}@${t.x},${t.y} hp=${before.hp}->${after.hp} atk=${after.atk} def=${after.def}`);
    }
  }
  throw new Error("item collection did not converge");
}

async function openToolbox() {
  const st0 = await state();
  if (st0.event) await waitIdle("pre-toolbox");
  await page.click("#img-toolbox");
  for (let i = 0; i < 60; i++) {
    const st = await state();
    if (st.event === "toolbox") return st;
    await page.waitForTimeout(50);
  }
  throw new Error("toolbox did not open");
}

// Use a field item the way a player does: open 道具栏, move the cursor onto the item, confirm.
// Opening the toolbox already selects the item under the cursor, so one confirm uses it; a cursor
// move selects the new cell, and then one more confirm uses it.
async function useToolboxItem(itemId) {
  let st = await openToolbox();
  const list = st.toolsList;
  const index = list.indexOf(itemId);
  if (index < 0) throw new Error(`item ${itemId} not in toolbox: ${JSON.stringify(list)}`);
  const sel = await page.evaluate(() => core.status.event.selection ?? 0);
  const LAST = await page.evaluate(() => core.actions.LAST ?? 12);
  const pageOf = Math.floor(index / LAST);
  const posOnPage = index % LAST;
  if (pageOf > 0) throw new Error("multi-page toolbox is not implemented; extend before using it");
  let cur = sel;
  while (cur < posOnPage) { await page.keyboard.press("ArrowRight"); cur++; await page.waitForTimeout(60); }
  while (cur > posOnPage) { await page.keyboard.press("ArrowLeft"); cur--; await page.waitForTimeout(60); }
  const pre = await page.evaluate(() => core.status.event?.data?.selectId ?? null);
  if (pre !== itemId) {
    await page.keyboard.press("Enter");   // select the cell
    await page.waitForTimeout(150);
    const chosen = await page.evaluate(() => core.status.event?.data?.selectId ?? null);
    if (chosen !== itemId) throw new Error(`toolbox select failed: ${chosen} != ${itemId}`);
  }
  await page.keyboard.press("Enter");     // use it
  for (let i = 0; i < 80; i++) {
    st = await state();
    if (!st.event && !st.moving) break;
    await page.waitForTimeout(40);
  }
  st = await waitIdle("after-use");
  const last = await page.evaluate(() => core.status.route[core.status.route.length - 1]);
  if (last !== "item:" + itemId) throw new Error(`route did not record item use: ${last}`);
  say(`   used ${itemId} -> hp=${st.hp} atk=${st.atk} def=${st.def} pickaxe=${st.pickaxe} bomb=${st.bomb}`);
  return st;
}

// Field items (pickaxe / bomb) act on the cell the hero is facing. Walking into an enemy starts the
// battle, so a bomb target has to be approached from behind: the last step of the path must be a move
// in the direction that points at the enemy, which leaves the hero facing it without triggering it.
async function approachFacing(cell) {
  const before = await state();
  const map = await PASSABLE();
  const dirs = [[1, 0, "right"], [-1, 0, "left"], [0, 1, "down"], [0, -1, "up"]];
  const opposite = { right: "left", left: "right", down: "up", up: "down" };
  let best = null;
  for (const [dx, dy, D] of dirs) {
    const n = { x: cell.x + dx, y: cell.y + dy };
    if (n.x < 0 || n.y < 0 || n.x >= map.W || n.y >= map.H) continue;
    const nc = map.cells[n.y * map.W + n.x];
    if (!nc || nc.noPass) continue;
    const behind = { x: n.x + dx, y: n.y + dy };
    if (behind.x < 0 || behind.y < 0 || behind.x >= map.W || behind.y >= map.H) continue;
    const bc = map.cells[behind.y * map.W + behind.x];
    if (!bc || bc.noPass) continue;
    const path = bfsPath(map, before, behind);
    if (!path) continue;
    const full = path.concat([n]);
    // The last step is behind -> n, i.e. opposite(D), which is exactly the direction n -> cell.
    if (!best || full.length < best.path.length) best = { path: full, dir: opposite[D] };
  }
  if (!best) return null;
  const st = await walkPath(best.path, `approach-facing ${cell.x},${cell.y}`);
  const facing = await page.evaluate(() => core.getHeroLoc("direction"));
  if (facing !== best.dir) throw new Error(`facing ${facing} != ${best.dir} after approach`);
  return { st, dir: best.dir };
}

async function bumpInto(cell, kind) {
  const before = await state();
  const map = await PASSABLE();
  if (kind === "arrow") {
    // One-way gate: stand behind, press the arrow direction to enter, press it again to leave.
    const here = map.cells[cell.y * map.W + cell.x];
    const dir = here?.arrowDir || String(cell.id || "").replace(/^arrow/i, "").toLowerCase();
    if (!DIRNAME[dir]) throw new Error(`unknown arrow direction for ${cell.x},${cell.y}`);
    const [dx, dy] = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[dir];
    const behind = { x: cell.x - dx, y: cell.y - dy };
    const front = { x: cell.x + dx, y: cell.y + dy };
    const path = bfsPath(map, before, behind);
    if (!path) throw new Error(`no path to the cell behind arrow ${cell.x},${cell.y}`);
    let st = await walkPath(path, `behind arrow ${cell.x},${cell.y}`);
    if (st.gameOver) return st;
    for (const [target, note] of [[cell, `enter arrow ${cell.x},${cell.y}`], [front, `leave arrow ${cell.x},${cell.y}`]]) {
      const was = await state();
      await page.keyboard.press(DIRNAME[dir]);
      const after = await waitIdle(note);
      trace.push({ note, press: dir, from: [was.x, was.y], to: [after.x, after.y],
        hp: after.hp, atk: after.atk, def: after.def, ky: after.ky, kb: after.kb,
        pickaxe: after.pickaxe, bomb: after.bomb, routeLen: after.routeLen });
      if (after.x !== target.x || after.y !== target.y) {
        throw new Error(`${note}: expected ${target.x},${target.y} but hero is at ${after.x},${after.y}`);
      }
      if (after.gameOver) return after;
      st = after;
    }
    return st;
  }
  if (kind === "wall" || kind === "enemyBomb") {
    if (kind === "wall") {
      // A wall is not a trigger: standing next to it and pressing into it only turns the hero.
      let path = null;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = { x: cell.x + dx, y: cell.y + dy };
        if (n.x < 0 || n.y < 0 || n.x >= map.W || n.y >= map.H) continue;
        const nc = map.cells[n.y * map.W + n.x];
        if (!nc || nc.noPass) continue;
        const p = bfsPath(map, before, n);
        if (p && (!path || p.length < path.length)) path = p;
      }
      if (!path) throw new Error(`no reachable neighbour for wall ${cell.x},${cell.y}`);
      let st = await walkPath(path, `approach wall ${cell.x},${cell.y}`);
      if (st.gameOver) return st;
      const dir = dirTo(st, cell);
      await page.keyboard.press(DIRNAME[dir]);
      st = await waitIdle(`face wall ${cell.x},${cell.y}`);
      if (st.gameOver) return st;
      return useToolboxItem("pickaxe");
    }
    const approach = await approachFacing(cell);
    if (!approach) throw new Error(`no behind-cell approach for bomb target ${cell.x},${cell.y}; model and engine disagree here`);
    if (approach.st.gameOver) return approach.st;
    return useToolboxItem("bomb");
  }
  // Plain blocker: stand next to it and walk into it (door opens, or the battle starts).
  let stand = null;
  let path = null;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const cand = { x: cell.x + dx, y: cell.y + dy };
    if (cand.x < 0 || cand.y < 0 || cand.x >= map.W || cand.y >= map.H) continue;
    const cc = map.cells[cand.y * map.W + cand.x];
    if (!cc || cc.noPass) continue;
    const p = bfsPath(map, before, cand);
    if (p && (!path || p.length < path.length)) { path = p; stand = cand; }
  }
  if (!path) {
    const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => {
      const cand = { x: cell.x + dx, y: cell.y + dy };
      const cc = map.cells[cand.y * map.W + cand.x];
      return { at: [cand.x, cand.y], id: cc?.id ?? null, noPass: cc?.noPass ?? null, arrowDir: cc?.arrowDir ?? null,
        reachable: cc && !cc.noPass ? !!bfsPath(map, before, cand) : false };
    });
    throw new Error(`no reachable neighbour for blocker ${cell.x},${cell.y} (hero at ${before.x},${before.y}) ` +
      JSON.stringify({ near, heroCell: (() => {
        const hc = map.cells[before.y * map.W + before.x];
        return { id: hc?.id ?? null, cls: hc?.cls ?? null, noPass: hc?.noPass ?? null };
      })(), heroNeighbours: [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => {
        const cand = { x: before.x + dx, y: before.y + dy };
        const cc = map.cells[cand.y * map.W + cand.x];
        return { at: [cand.x, cand.y], id: cc?.id ?? null, cls: cc?.cls ?? null, noPass: cc?.noPass ?? null, arrowDir: cc?.arrowDir ?? null };
      }) }));
  }
  let st = await walkPath(path, `approach ${cell.x},${cell.y}`);
  if (st.gameOver) return st;
  const was = await state();
  const after = await stepTo(cell);
  trace.push({ note: `bump ${kind} ${cell.x},${cell.y}`, press: dirTo(was, cell), from: [was.x, was.y],
    to: [cell.x, cell.y], hp: after.hp, atk: after.atk, def: after.def, ky: after.ky, kb: after.kb,
    pickaxe: after.pickaxe, bomb: after.bomb, routeLen: after.routeLen });
  return after;
}

for (const [i, step] of plan.steps.entries()) {
  const tag = `[step ${i + 1}/${plan.steps.length}] ${step.kind}:${step.id ?? ""}@${step.x},${step.y}`;
  let current = await state();
  if (current.gameOver) throw new Error("game over before step " + tag);
  say(tag);
  let st = await collectRegion(tag);
  if (st.gameOver) throw new Error("game over during item collection " + tag);
  st = await bumpInto(step, step.kind === "wall" ? "wall" : step.kind === "enemyBomb" ? "enemyBomb" : step.kind);
  if (st.gameOver) { say(`   game over after ${tag}`); break; }
  const now = await state();
  say(`   -> hp=${now.hp} atk=${now.atk} def=${now.def} ky=${now.ky} kb=${now.kb} pickaxe=${now.pickaxe} bomb=${now.bomb} route=${now.routeLen}`);
}

// Let the engine settle on the ending screen (win text / settlement).
for (let i = 0; i < 40; i++) {
  const st = await state();
  if (st.gameOver) break;
  await page.keyboard.press("Enter");
  await page.waitForTimeout(250);
}
await page.waitForTimeout(1500);
const final = await state();
const settlement = await page.evaluate(() => {
  const out = { texts: [], route: null, hard: core.status.hard, seed: core.getFlag("__seed__", null),
    gameOver: !!core.status.gameOver, hp: core.status.hero?.hp ?? null };
  try { out.route = core.encodeRoute(core.status.route); } catch (e) { out.error = String(e); }
  out.routeLength = core.status.route.length;
  // The engine prints the ending through drawText; keep every line it queued so the score text is auditable.
  return out;
});
await page.screenshot({ path: join(outDir, "capture-settlement.png") });
await mkdir(outDir, { recursive: true });
await writeFile(join(outDir, "capture-settlement.png"), await page.screenshot());

const routeFile = { name: header.name, hard: header.hard, seed: header.seed, version: header.version, route: settlement.route };
await writeFile(join(outDir, `${header.name}.h5route`), JSON.stringify(routeFile), "utf8");
await writeFile(join(outDir, "capture.json"), JSON.stringify({
  tower: header.name, title: header.title, version: header.version, hard: header.hard, seed: header.seed,
  routeLength: settlement.routeLength, finalHp: final.hp, finalAtk: final.atk, finalDef: final.def,
  gameOver: settlement.gameOver, pageErrors, trace, log,
}, null, 2) + "\n", "utf8");
say(`[done] gameOver=${settlement.gameOver} hp=${final.hp} atk=${final.atk} def=${final.def} routeLen=${settlement.routeLength}`);
await browser.close();
server.close();



