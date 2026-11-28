// Probe a map-mutating tile: does stepping on / off it change the map? 神灯塔2's `light` tiles flip to
// `darkLight` (noPass) and wall the hero in, which no static model can see.
//
// Usage: node probe_light.mjs <runtimeDir> --out DIR [--mode 1] [--tile x,y]
import { createServer } from "node:http";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { chromium } from "playwright";

const argv = process.argv.slice(2);
const root = resolve(argv[0] || ".");
const opt = (n, d) => { const i = argv.indexOf("--" + n); return i >= 0 ? argv[i + 1] : d; };
const out = resolve(opt("out", "target/ds-runtime/light-probe"));
const mode = Number(opt("mode", "1"));
const wantTile = (opt("tile", "") || "").split(",").filter(Boolean).map(Number);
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

const state = () => page.evaluate(() => ({ x: core.getHeroLoc("x"), y: core.getHeroLoc("y"), dir: core.getHeroLoc("direction"),
  hp: core.status.hero?.hp, event: core.status.event?.id ?? null, moving: core.isMoving(), lock: core.status.lockControl,
  routeLen: core.status.route.length }));
async function waitIdle(timeout = 20000) {
  const t0 = Date.now();
  for (;;) { const st = await state(); if (!st.moving && !st.event && !st.lock) return st;
    if (Date.now() - t0 > timeout) return st; await page.waitForTimeout(50); }
}
await page.click("#playGame");
await page.waitForTimeout(300);
const difficulties = await page.$$eval("#levelChooseButtons .startButton", (els) => els.map((e) => e.innerText));
if (difficulties.length) { await page.locator("#levelChooseButtons .startButton").nth(difficulties.length - 1).click(); }
else { await page.click("#levelChooseButtons .startButton").catch(() => {}); }
await page.waitForTimeout(900);
for (let i = 0; i < 160; i++) {
  const probe = await page.evaluate(() => {
    const cur = core.status.event?.data?.current ?? core.status.event?.data?.list?.slice(-1)[0]?.current ?? null;
    return { ev: core.status.event?.id ?? null, choices: cur?.type === "choices" ? (cur.choices || []).map((c) => c.text) : null };
  });
  if (probe.choices) {
    for (let k = 1; k < mode; k++) { await page.keyboard.press("ArrowDown"); await page.waitForTimeout(150); }
    await page.keyboard.press("Enter"); await page.waitForTimeout(2000); continue;
  }
  if (probe.ev) { await page.keyboard.press("Enter"); await page.waitForTimeout(200); continue; }
  break;
}
await waitIdle(30000);

const dumpMap = () => page.evaluate(() => {
  const fid = core.status.floorId, F = core.floors[fid];
  const H = F.map.length, W = F.map[0].length, cells = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const b = core.getBlock(x, y), ev = b && b.event;
    cells.push({ x, y, id: ev ? ev.id : "", cls: ev ? ev.cls : "", noPass: core.noPass(x, y), canPass: !!(ev && ev.canPass) });
  }
  return { W, H, cells };
});
const signature = (m) => new Map(m.cells.map((c) => [`${c.x},${c.y}`, `${c.id}|${c.noPass}`]));
function diffMaps(before, after) {
  const a = signature(before), b = signature(after), out = [];
  for (const [k, v] of b) if (a.get(k) !== v) out.push({ at: k, before: a.get(k), after: v });
  return out;
}

const map0 = await dumpMap();
const here0 = await state();
const lights = map0.cells.filter((c) => /light/i.test(c.id || "") && !c.noPass);
const firstLight = wantTile.length ? map0.cells[wantTile[1] * map0.W + wantTile[0]] : lights[0];
if (!firstLight) throw new Error("no light tile found");
const DIRNAME = { up: "ArrowUp", down: "ArrowDown", left: "ArrowLeft", right: "ArrowRight" };
const dirFromTo = (a, b) => (b.x > a.x ? "right" : b.x < a.x ? "left" : b.y > a.y ? "down" : "up");
function bfs(from, to) {
  const W = map0.W, H = map0.H, idx = (x, y) => y * W + x;
  const pass = (i) => map0.cells[i] && !map0.cells[i].noPass;
  const s = idx(from.x, from.y), t = idx(to.x, to.y);
  const prev = new Int32Array(W * H).fill(-1), seen = new Uint8Array(W * H);
  const q = [s]; seen[s] = 1;
  while (q.length) { const cur = q.shift(); if (cur === t) break; const cx = cur % W, cy = (cur / W) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const ni = ny * W + nx;
      if (seen[ni] || !pass(ni)) continue; seen[ni] = 1; prev[ni] = cur; q.push(ni); } }
  if (!seen[t]) return null;
  const p = []; let c = t; while (c !== s) { p.push(c); c = prev[c]; if (c < 0) return null; }
  return p.reverse().map((i) => ({ x: i % W, y: (i / W) | 0 }));
}

// Stand on a free neighbour of the light, then step onto it and one step off.
let stand = null, path = null, target = null;
const candidates = wantTile.length ? [firstLight] : lights;
for (const light of candidates) {
  if (!light) continue;
  for (const [dx, dy] of [[0, 1], [1, 0], [-1, 0], [0, -1]]) {
    const cand = { x: light.x + dx, y: light.y + dy };
    const cc = map0.cells[cand.y * map0.W + cand.x];
    if (!cc || cc.noPass) continue;
    const p = bfs(here0, cand);
    if (p && (!path || p.length < path.length)) { path = p; stand = cand; target = light; }
  }
}
if (!target) throw new Error("no light tile found");
if (!path) throw new Error("cannot reach any light tile from the start");
for (const cell of path) { const cur = await state(); await page.keyboard.press(DIRNAME[dirFromTo(cur, cell)]); await waitIdle(); }

const before = await waitIdle();
const mapBefore = await dumpMap();
const cellBefore = mapBefore.cells[target.y * mapBefore.W + target.x];

await page.keyboard.press(DIRNAME[dirFromTo(before, target)]);
const onTile = await waitIdle();
const mapOn = await dumpMap();
const cellOn = mapOn.cells[target.y * mapOn.W + target.x];

await page.waitForTimeout(1200);
const idleA = await state();
await page.waitForTimeout(1200);
const idleB = await state();

// step off in any direction that is open now
let offDir = null, offSt = null, offMap = null;
const dirs = [["up", 0, -1], ["down", 0, 1], ["left", -1, 0], ["right", 1, 0]];
for (const [name, dx, dy] of dirs) {
  const nx = onTile.x + dx, ny = onTile.y + dy;
  const cc = mapOn.cells[ny * mapOn.W + nx];
  if (!cc || cc.noPass || (nx === stand.x && ny === stand.y)) continue;
  await page.keyboard.press(DIRNAME[name]);
  const st = await waitIdle();
  if (st.x !== onTile.x || st.y !== onTile.y) { offDir = name; offSt = st; offMap = await dumpMap(); break; }
}
const rep = {
  tower: await page.evaluate(() => core.firstData.name), mode, pageErrors,
  start: here0, light: { x: target.x, y: target.y, idBefore: cellBefore?.id, noPassBefore: cellBefore?.noPass },
  standAt: [stand.x, stand.y], pressInto: dirFromTo(before, target),
  onTile: { x: onTile.x, y: onTile.y, idOn: cellOn?.id, noPassOn: cellOn?.noPass },
  idleReads: { a: [idleA.x, idleA.y], b: [idleB.x, idleB.y], movedWithoutInput: idleA.x !== onTile.x || idleA.y !== onTile.y },
  stepOff: offDir ? { dir: offDir, at: [offSt.x, offSt.y],
    idAfterLeaving: offMap.cells[target.y * offMap.W + target.x]?.id,
    noPassAfterLeaving: offMap.cells[target.y * offMap.W + target.x]?.noPass } : null,
  diffOnStep: diffMaps(mapBefore, mapOn),
  diffAfterLeaving: offMap ? diffMaps(mapOn, offMap) : [],
  route: await page.evaluate(() => core.encodeRoute(core.status.route)),
};
await mkdir(out, { recursive: true });
await page.screenshot({ path: join(out, "light-probe.png") });
await writeFile(join(out, "light-probe.json"), JSON.stringify(rep, null, 2) + "\n", "utf8");
console.log(JSON.stringify({ out, tower: rep.tower, mode, light: rep.light, onTile: rep.onTile,
  stepOff: rep.stepOff, idleMoved: rep.idleReads.movedWithoutInput,
  diffOnStep: rep.diffOnStep.slice(0, 8), diffAfterLeaving: rep.diffAfterLeaving.slice(0, 8) }, null, 1));
await browser.close();
server.close();

