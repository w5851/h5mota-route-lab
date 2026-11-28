// Probe arrow-tile semantics in a locally served runtime, from the title screen with real keypresses.
// Records, for one representative arrow: the opening mode actually chosen, the hero position before a
// press, the position right after it, the position after a long no-input wait (does the tile push the
// hero by itself?), the arrow's own cannotIn/cannotOut, the neighbouring cells' own restrictions, and
// any event that fired.
//
// Usage: node probe_arrow.mjs <runtimeDir> --out DIR [--mode 1..3] [--arrow x,y]
import { createServer } from "node:http";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { chromium } from "playwright";

const argv = process.argv.slice(2);
const root = resolve(argv[0] || ".");
const opt = (n, d) => { const i = argv.indexOf("--" + n); return i >= 0 ? argv[i + 1] : d; };
const out = resolve(opt("out", "target/ds-runtime/arrow-probe"));
const mode = Number(opt("mode", "1"));
const wanted = (opt("arrow", "") || "").split(",").filter(Boolean).map(Number);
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

const browser = await chromium.launch({ headless: true, executablePath: existsSync(chrome) ? chrome : undefined,
  args: ["--no-sandbox", "--mute-audio"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const pageErrors = [];
page.on("pageerror", (e) => { if (!/play\(\) failed/.test(String(e))) pageErrors.push(String(e).slice(0, 200)); });
await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: "load" });
await page.waitForFunction(() => window.core?.dom?.startButtonGroup?.style.display === "block", null, { timeout: 120000 });

const state = () => page.evaluate(() => {
  const cur = core.status.event?.data?.list?.slice(-1)[0]?.current ?? null;
  return {
    floor: core.status.floorId, x: core.getHeroLoc("x"), y: core.getHeroLoc("y"), dir: core.getHeroLoc("direction"),
    hp: core.status.hero?.hp, atk: core.status.hero?.atk, def: core.status.hero?.def,
    keys: core.status.hero?.items?.tools ?? null,
    event: core.status.event?.id ?? null, currentType: cur?.type ?? null,
    choices: cur?.type === "choices" ? (cur.choices || []).map((c) => c.text) : null,
    moving: core.isMoving(), lock: core.status.lockControl, gameOver: !!core.status.gameOver,
    routeLen: core.status.route.length, flags: core.status.hero?.flags ?? null,
  };
});
async function waitIdle(timeout = 20000) {
  const t0 = Date.now();
  for (;;) {
    const st = await state();
    if (st.gameOver || (!st.moving && !st.event && !st.lock)) return st;
    if (Date.now() - t0 > timeout) return st;
    await page.waitForTimeout(50);
  }
}

const log = [];
const say = (s) => { log.push(s); console.log(s); };

await page.click("#playGame");
await page.waitForTimeout(400);
await page.click("#levelChooseButtons .startButton").catch(() => {});
await page.waitForTimeout(800);

// Advance the intro. The mode list is a choices action nested inside the opening "action" event, so
// look at the current pending action, not just core.status.event.id.
let modeChosen = null;
for (let i = 0; i < 120; i++) {
  const st = await state();
  if (st.choices) {
    modeChosen = { options: st.choices, picked: mode };
    for (let k = 1; k < mode; k++) { await page.keyboard.press("ArrowDown"); await page.waitForTimeout(150); }
    await page.keyboard.press("Enter");
    await page.waitForTimeout(1500);
    say("[mode] " + JSON.stringify(st.choices) + " -> #" + mode);
    continue;
  }
  if (st.event) { await page.keyboard.press("Enter"); await page.waitForTimeout(200); continue; }
  if (st.flags && Object.keys(st.flags).length) break;
  await page.waitForTimeout(200);
}
const afterMode = await waitIdle(30000);
say(`[start] floor=${afterMode.floor} pos=${afterMode.x},${afterMode.y} hp=${afterMode.hp} flags=${JSON.stringify(afterMode.flags)}`);

const dumpFloor = () => page.evaluate(() => {
  const fid = core.status.floorId, F = core.floors[fid];
  const H = F.map.length, W = F.map[0].length, cells = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const b = core.getBlock(x, y), ev = b && b.event;
    cells.push({ x, y, id: ev ? ev.id : null, cls: ev ? ev.cls : null, canBreak: !!(ev && ev.canBreak),
      noPass: core.noPass(x, y),
      ev: ev ? { cannotIn: ev.cannotIn ?? null, cannotOut: ev.cannotOut ?? null, trigger: ev.trigger ?? null,
        keys: ev.doorInfo ? Object.keys(ev.doorInfo.keys || {}) : null } : null });
  }
  return { floorId: fid, W, H, cells, hero: { x: core.getHeroLoc("x"), y: core.getHeroLoc("y") } };
});
const map = await dumpFloor();
const legend = (c) => (!c.id ? (c.noPass ? "#" : ".") : c.cls === "enemys" || c.cls === "enemy48" ? "E" :
  c.cls === "items" ? "i" : /arrow/i.test(c.id) ? "A" : /Door/i.test(c.id) ? "D" : c.canBreak ? "w" : "?");

const DIRNAME = { up: "ArrowUp", down: "ArrowDown", left: "ArrowLeft", right: "ArrowRight" };
const OPPOSITE = { up: "down", down: "up", left: "right", right: "left" };
const dirFromTo = (a, b) => (b.x > a.x ? "right" : b.x < a.x ? "left" : b.y > a.y ? "down" : "up");
function bfs(from, to, { allowBlocked = false } = {}) {
  const W = map.W, H = map.H, idx = (x, y) => y * W + x;
  const pass = (i) => map.cells[i] && (allowBlocked || !map.cells[i].noPass);
  const startI = idx(from.x, from.y), target = idx(to.x, to.y);
  const prev = new Int32Array(W * H).fill(-1), seen = new Uint8Array(W * H);
  const q = [startI]; seen[startI] = 1;
  while (q.length) {
    const cur = q.shift();
    if (cur === target) break;
    const cx = cur % W, cy = (cur / W) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const ni = ny * W + nx;
      if (seen[ni] || !pass(ni)) continue;
      seen[ni] = 1; prev[ni] = cur; q.push(ni);
    }
  }
  if (!seen[target]) return null;
  const path = []; let c = target;
  while (c !== startI) { path.push(c); c = prev[c]; if (c < 0) return null; }
  return path.reverse().map((i) => ({ x: i % W, y: (i / W) | 0 }));
}

const arrows = map.cells.filter((c) => /arrow/i.test(c.id || "") &&
  (!wanted.length || (c.x === wanted[0] && c.y === wanted[1])));
const experiments = [];
for (const arrow of arrows) {
  const cellRestrictions = [];
  for (const [dx, dy, D] of [[0, -1, "up"], [0, 1, "down"], [-1, 0, "left"], [1, 0, "right"]]) {
    const n = map.cells[(arrow.y + dy) * map.W + (arrow.x + dx)];
    if (n) cellRestrictions.push({ dir: D, at: [n.x, n.y], id: n.id, noPass: n.noPass, cannotIn: n.ev?.cannotIn ?? null, cannotOut: n.ev?.cannotOut ?? null });
  }
  // Try every free side, not just the ones the tile metadata suggests: the point of the probe is to
  // learn whether cannotIn forbids "pressing D" or "coming from side D", which the engine decides.
  const entryPoints = [[-1, 0, "right"], [1, 0, "left"], [0, -1, "down"], [0, 1, "up"]]
    .map(([dx, dy, D]) => ({ cell: { x: arrow.x + dx, y: arrow.y + dy }, dir: D }))
    .filter((e) => {
      const c = map.cells[e.cell.y * map.W + e.cell.x];
      return !!c && !c.noPass;
    });
  for (const entry of entryPoints.slice(0, 3)) {
    const here = await state();
    const path = bfs(here, entry.cell);
    if (!path) continue;
    for (const cell of path) {
      const cur = await state();
      await page.keyboard.press(DIRNAME[dirFromTo(cur, cell)]);
      await waitIdle();
    }
    const before = await state();
    if (before.x !== entry.cell.x || before.y !== entry.cell.y) continue;
    // 1) press into the arrow
    await page.keyboard.press(DIRNAME[entry.dir]);
    const afterPress = await waitIdle();
    // 2) absolutely no input; does the tile keep moving the hero?
    await page.waitForTimeout(1500);
    const afterWaitA = await state();
    await page.waitForTimeout(1500);
    const afterWaitB = await state();
    // 3) if the hero stands on the arrow and faces away, try the forbidden exit
    let forbiddenExit = null;
    if (afterWaitB.x === arrow.x && afterWaitB.y === arrow.y) {
      const blockedDirs = arrow.ev?.cannotOut || [];
      for (const D of blockedDirs) {
        const st0 = await state();
        await page.keyboard.press(DIRNAME[D]);
        await page.waitForTimeout(400);
        const st1 = await state();
        forbiddenExit = { dir: D, from: [st0.x, st0.y], to: [st1.x, st1.y], moved: st0.x !== st1.x || st0.y !== st1.y };
        if (!forbiddenExit.moved) await page.keyboard.press(DIRNAME[OPPOSITE[D]]);
        break;
      }
    }
    // 4) allowed exit: press the arrow's own direction and watch one more step
    let allowedExit = null;
    if (afterWaitB.x === arrow.x && afterWaitB.y === arrow.y) {
      const arrowDir = String(arrow.id).replace(/^arrow/i, "").toLowerCase();
      const st0 = await state();
      await page.keyboard.press(DIRNAME[arrowDir]);
      const st1 = await waitIdle();
      allowedExit = { dir: arrowDir, from: [st0.x, st0.y], to: [st1.x, st1.y], moved: st0.x !== st1.x || st0.y !== st1.y };
    }
    experiments.push({
      arrow: { x: arrow.x, y: arrow.y, id: arrow.id, cannotIn: arrow.ev?.cannotIn ?? null, cannotOut: arrow.ev?.cannotOut ?? null, noPass: arrow.noPass },
      entry: { stand: [entry.cell.x, entry.cell.y], press: entry.dir },
      before: { x: before.x, y: before.y, dir: before.dir, hp: before.hp },
      afterPress: { x: afterPress.x, y: afterPress.y, dir: afterPress.dir, hp: afterPress.hp, event: afterPress.event },
      afterNoInput1: { x: afterWaitA.x, y: afterWaitA.y, dir: afterWaitA.dir, hp: afterWaitA.hp },
      afterNoInput2: { x: afterWaitB.x, y: afterWaitB.y, dir: afterWaitB.dir, hp: afterWaitB.hp },
      pushedWithoutInput: !(afterPress.x === afterWaitA.x && afterPress.y === afterWaitA.y &&
        afterWaitA.x === afterWaitB.x && afterWaitA.y === afterWaitB.y),
      forbiddenExit, allowedExit, neighbours: cellRestrictions,
    });
    say(`[arrow ${arrow.id}@${arrow.x},${arrow.y}] entry ${entry.dir} from ${entry.cell.x},${entry.cell.y}: ` +
      `before=${before.x},${before.y} afterPress=${afterPress.x},${afterPress.y} afterWait=${afterWaitB.x},${afterWaitB.y} ` +
      `pushedWithoutInput=${experiments.at(-1).pushedWithoutInput} forbiddenExit=${JSON.stringify(forbiddenExit)} allowedExit=${JSON.stringify(allowedExit)}`);
    // Keep going until one side really enters the tile: blocked sides are evidence too.
    if (afterPress.x === arrow.x && afterPress.y === arrow.y) break;
  }
}

await mkdir(out, { recursive: true });
await page.screenshot({ path: join(out, "arrow-probe.png") });
const report = {
  tower: await page.evaluate(() => core.firstData.name),
  version: await page.evaluate(() => core.firstData.version),
  mode, modeChosen, start: afterMode, floor: map.floorId, pageErrors, routeLength: afterMode.routeLen,
  route: await page.evaluate(() => core.encodeRoute(core.status.route)),
  rows: Array.from({ length: map.H }, (_, y) => map.cells.slice(y * map.W, y * map.W + map.W).map(legend).join("")),
  arrowCells: arrows.map((c) => ({ x: c.x, y: c.y, id: c.id, noPass: c.noPass, ev: c.ev })),
  experiments, log,
};
await writeFile(join(out, "arrow-probe.json"), JSON.stringify(report, null, 2) + "\n", "utf8");
console.log(JSON.stringify({ out, mode, arrows: arrows.length, experiments: experiments.length, rows: report.rows }, null, 1));
await browser.close();
server.close();


