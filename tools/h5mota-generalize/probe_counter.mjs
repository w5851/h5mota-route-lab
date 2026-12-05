// 原版单步计数 / 领域探针：按给定的按键序列在实机走一遍，记录每一步之后的
// HP、金币、钥匙、道具、cishu、huoshan，以及引擎自己算出来的 checkBlock 领域伤害表。
//
// 用途：给 lib/qiyue.mjs 的 cishu/huoshan 计数和普通领域伤害做阳性对照。模型必须能复现这份录像，
// 复现不了就说明状态转移还缺东西，不能拿静态搜索分当路线。
//
// Usage: node probe_counter.mjs <runtimeDir> --out DIR [--keys up,down,right,...]
import { createServer } from "node:http";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { extname, join, resolve, sep } from "node:path";
import { chromium } from "playwright";

const argv = process.argv.slice(2);
const root = resolve(argv[0] || ".");
const opt = (n, d) => { const i = argv.indexOf("--" + n); return i >= 0 ? argv[i + 1] : d; };
const out = resolve(opt("out", "target/claims/counter-probe"));
const candidatePath = opt("candidate", null);
const candidate = candidatePath ? JSON.parse(await readFile(candidatePath, "utf8")) : null;
const plan = candidate?.plan ?? [];
const keys = candidate ? plan.flatMap((a) => a.keys) :
  opt("keys", "up,down,right,right,up,up,up,up,up,up").split(",").filter(Boolean);
const boundaries = new Map();
let cursor = 0;
for (const [index, action] of plan.entries()) {
  if (!action.keys.length) throw new Error("Empty action at index " + index);
  cursor += action.keys.length;
  boundaries.set(cursor - 1, { index, ...action });
}
const chrome = process.env.CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".png": "image/png", ".jpg": "image/jpeg", ".mp3": "audio/mpeg", ".h5data": "application/octet-stream" };
const server = createServer(async (req, res) => {
  try {
    const rel = decodeURIComponent(new URL(req.url, "http://x").pathname);
    const file = resolve(join(root, rel === "/" ? "index.html" : rel));
    if (!file.startsWith(root + sep)) return res.writeHead(403).end();
    const body = await readFile(file);
    res.writeHead(200, { "content-type": MIME[extname(file).toLowerCase()] || "application/octet-stream" });
    res.end(body);
  } catch { res.writeHead(404).end(); }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const browser = await chromium.launch({ headless: true, executablePath: existsSync(chrome) ? chrome : undefined,
  args: ["--no-sandbox", "--mute-audio"] });
const page = await browser.newPage({ viewport: { width: 1200, height: 700 } });
await page.route("**/*", (route) =>
  new URL(route.request().url()).origin === "http://127.0.0.1:" + server.address().port
    ? route.continue() : route.abort());
const pageErrors = [];
page.on("pageerror", (e) => {
  if (!/play\(\) failed|Failed to load because no supported source was found/.test(String(e))) {
    pageErrors.push(String(e).slice(0, 200));
  }
});
await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: "load" });
await page.waitForFunction(() => window.core?.dom?.startButtonGroup?.style.display === "block", null, { timeout: 120000 });

const readState = () => page.evaluate(() => {
  const h = core.status.hero;
  const dmg = (core.status.checkBlock && core.status.checkBlock.damage) || {};
  const nonzero = {};
  for (const k of Object.keys(dmg)) if (dmg[k]) nonzero[k] = dmg[k];
  const tools = {};
  for (const [k, v] of Object.entries(h.items.tools || {})) if (v) tools[k] = v;
  const keys = {};
  for (const [k, v] of Object.entries(h.items.keys || {})) keys[k] = v;
  return {
    x: core.getHeroLoc("x"), y: core.getHeroLoc("y"),
    hp: h.hp, atk: h.atk, def: h.def, mdef: h.mdef || 0, money: h.money,
    keys, tools, direction: h.loc.direction, coin: core.hasItem("coin"),
    cishu: core.getFlag("cishu", 0), huoshan: core.getFlag("huoshan", 0),
    event: core.status.event?.id ?? null,
    eventType: core.status.event?.data?.type ?? null,
    zone: nonzero,
  };
});
async function settle() {
  for (let i = 0; i < 20; i++) {
    const kind = await page.evaluate(() => {
      if (core.status.gameOver) return "gameOver";
      if (core.isMoving()) return "busy";
      const e = core.status.event;
      if (e?.id === "action" && e.data?.type === "text") return "text";
      if (e?.id === "action" && e.data?.type === "choices") return "choices";
      return e?.id || core.status.lockControl ? "busy" : "idle";
    });
    if (kind === "idle" || kind === "choices" || kind === "gameOver") return;
    if (kind === "text") await page.keyboard.press("Enter");
    await page.waitForTimeout(kind === "text" ? 90 : 75);
  }
  throw new Error("Engine did not settle");
}

// 合法开局：点开始游戏 → 最高难度（噩梦）→ 清掉开场事件
await page.click("#playGame");
await page.waitForTimeout(400);
const hardList = await page.$$eval("#levelChooseButtons .startButton", (e) => e.map((x) => x.innerText));
if (!hardList.length) throw new Error("no difficulty buttons");
await page.evaluate((i) => document.querySelectorAll("#levelChooseButtons .startButton")[i].click(), hardList.length - 1);
await page.waitForTimeout(1200);
for (let i = 0; i < 60; i++) {
  const st = await page.evaluate(() => ({ ev: core.status.event?.id ?? null, x: core.getHeroLoc("x") }));
  if (st.ev == null && st.x >= 0) break;
  if (st.ev != null) await page.keyboard.press("Enter");
  await page.waitForTimeout(200);
}
await settle();
const start = await readState();
const DIRNAME = { up: "ArrowUp", down: "ArrowDown", left: "ArrowLeft", right: "ArrowRight" };
// The native player's direction action calls moveHero with a callback.
// A physical keydown can repeat when a battle or a door resolves quickly.
async function moveOnce(dir) {
  await page.evaluate((dir) => new Promise((done, reject) => {
    const timeout = setTimeout(() => reject(new Error("Movement did not finish")), 1800);
    core.moveHero(dir, () => { clearTimeout(timeout); done(); });
  }), dir);
}
const FACE_ORDER = ["up", "right", "down", "left"];
async function face(direction, from) {
  const turns = (FACE_ORDER.indexOf(direction) - FACE_ORDER.indexOf(from) + 4) % 4;
  for (let i = 0; i < turns; i++) await page.keyboard.press("z");
}
// 道具栏用法与 play_plan.mjs 一致：打开道具栏、把光标移到目标格、确认使用。
// 2.7 的道具栏是 canvas UI，没有可枚举的 tools 数组；直接调用引擎自己的入口 core.useItem，
// 它和玩家点道具栏走同一条 useItemEffect，并且会把 "item:<id>" 记进 route。
async function useToolboxItem(itemId) {
  const ok = await page.evaluate((id) => {
    if (!core.canUseItem(id)) return false;
    core.useItem(id);
    return true;
  }, itemId);
  await page.waitForTimeout(200);
  return ok;
}
const steps = [];
let firstDivergence = null;
for (const [i, key] of keys.entries()) {
  const before = await readState();
  const faceMatch = /^face(Up|Down|Left|Right)$/.exec(key);
  const jumpMatch = /^jump(Up|Down|Left|Right)$/.exec(key);
  const toolMatch = /^(hop|take)(Up|Down|Left|Right)$/.exec(key);
  let failed = null;
  try {
  if (before.eventType === "choices" && !/^choose[1-9]$/.test(key)) {
    throw new Error("A choice is required before " + key);
  }
  if (DIRNAME[key]) {
    await moveOnce(key);
  } else if (faceMatch) {
    // 转身：按一下方向键；如果模型错判了可走性，这里会真的走一格，录像会抓出来
    await page.keyboard.press(DIRNAME[faceMatch[1].toLowerCase()]);
    await page.waitForTimeout(160);
  } else if (jumpMatch) {
    await page.keyboard.press(DIRNAME[jumpMatch[1].toLowerCase()]);
    await page.waitForTimeout(160);
    if (!await useToolboxItem("jumpShoes")) throw new Error("Cannot use jumpShoes");
  } else if (toolMatch) {
    await face(toolMatch[2].toLowerCase(), before.direction);
    await page.keyboard.press(toolMatch[1] === "hop" ? "4" : "Space");
    await page.waitForTimeout(35);
  } else if (key === "useCenter") {
    await page.keyboard.press("3");
    await page.waitForTimeout(40);
    await page.keyboard.press("Enter");
  } else if (key === "useJump") {
    await useToolboxItem("jumpShoes");
  } else if (key === "usePickaxe") {
    await useToolboxItem("pickaxe");
  } else if (/^choose[1-9]$/.test(key)) {
    if (before.eventType !== "choices") throw new Error("No choice menu is open");
    await page.keyboard.press(key.slice(6));
  } else {
    throw new Error(`bad token ${key}`);
  }
  await settle();
  } catch (e) {
    failed = e.message;
  }
  const after = await readState();
  steps.push({ index: i, key, before, after, ...(failed ? { failed } : {}) });
  const action = boundaries.get(i);
  const diffs = action ? stateDiff(action.expect, after) : [];
  if (action && candidate.schema >= 2 && after.eventType === "choices") diffs.push("choice menu still open");
  if (failed || diffs.length) {
    firstDivergence = { keyIndex: i, key, actionIndex: action?.index ?? null, at: action?.at, failed, diffs };
    break;
  }
}
function stateDiff(expect, engine) {
  const got = { ...engine, ky: engine.keys.yellowKey ?? 0, kb: engine.keys.blueKey ?? 0, kr: engine.keys.redKey ?? 0,
    shoes: engine.tools.jumpShoes ?? 0, fly: engine.tools.centerFly ?? 0 };
  return Object.entries(expect).filter(([k, v]) => got[k] !== v).map(([k, v]) => `${k} ${got[k]} != ${v}`);
}
await mkdir(out, { recursive: true });
await page.screenshot({ path: join(out, "counter-probe.png") });
const rep = {
  tower: await page.evaluate(() => core.firstData.name),
  version: await page.evaluate(() => core.firstData.version),
  hard: start.hp === null ? null : await page.evaluate(() => core.status.hard),
  difficultyButtons: hardList,
  start, keys, steps, pageErrors, firstDivergence,
  route: await page.evaluate(() => core.encodeRoute(core.status.route)),
};
await writeFile(join(out, "counter-probe.json"), JSON.stringify(rep, null, 2) + "\n", "utf8");
if (candidate) console.log(JSON.stringify({ out, tower: rep.tower, hard: rep.hard, planned: keys.length,
  executed: steps.length, firstDivergence, final: steps.at(-1)?.after }, (key, val) => key === "zone" ? undefined : val, 1));
else console.log(JSON.stringify({ out, tower: rep.tower, version: rep.version, hard: rep.hard, start,
  steps: steps.map((s) => ({ i: s.index, key: s.key, to: [s.after.x, s.after.y], hp: s.after.hp,
    money: s.after.money, cishu: s.after.cishu, huoshan: s.after.huoshan,
    tools: s.after.tools, zoneCells: Object.keys(s.after.zone).length })) }, null, 1));
await browser.close();
server.close();



