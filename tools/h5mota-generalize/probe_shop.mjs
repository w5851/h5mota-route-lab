// 全局商店可用性探针：七月火山的 data.js 里定义了
//   moneyShop1（金币商店：攻击+4 / 防御+4 / 生命+200 / 魔防+10，每次 4 金）
//   expShop1（经验商店）、keyShop1（回收钥匙：黄钥匙 10 金、蓝钥匙 50 金）
// 这些是“全局商店”（V 键快捷列表 / 商店按钮），不是地图格事件。它们只要可用，
// “攻防只能靠 26 个摊位”的结论就不成立，所以必须先测清楚：能不能开、开在哪儿、买一次扣多少钱。
//
// Usage: node probe_shop.mjs <runtimeDir> --out DIR
import { createServer } from "node:http";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { chromium } from "playwright";

const argv = process.argv.slice(2);
const root = resolve(argv[0] || ".");
const opt = (n, d) => { const i = argv.indexOf("--" + n); return i >= 0 ? argv[i + 1] : d; };
const out = resolve(opt("out", "target/claims/qiyue-shop"));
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
const page = await browser.newPage({ viewport: { width: 1200, height: 700 } });
const pageErrors = [];
page.on("pageerror", (e) => { if (!/play\(\) failed/.test(String(e))) pageErrors.push(String(e).slice(0, 200)); });
await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: "load" });
await page.waitForFunction(() => window.core?.dom?.startButtonGroup?.style.display === "block", null, { timeout: 120000 });

const report = { schema: 1, steps: [] };
const snap = (label) => page.evaluate((label) => {
  const h = core.status.hero;
  const rawShops = core.status.shops;
  const shopList = Array.isArray(rawShops) ? rawShops
    : (rawShops && typeof rawShops === "object" ? Object.values(rawShops) : []);
  const shops = shopList.map((s) => ({ id: s && s.id, use: s && s.use, need: s && s.need,
    textInList: s && s.textInList, mustEnable: s && s.mustEnable, commonTimes: s && s.commonTimes,
    choices: ((s && s.choices) || []).map((c) => ({ text: c.text, need: c.need, effect: c.effect })) }));
  return { label, money: h.money, atk: h.atk, def: h.def, hp: h.hp, mdef: h.mdef || 0,
    floorId: core.status.floorId, shopsType: Array.isArray(rawShops) ? "array" : typeof rawShops,
    shopsKeys: rawShops && typeof rawShops === "object" ? Object.keys(rawShops).slice(0, 12) : null,
    event: core.status.event?.id ?? null,
    eventUi: core.status.event?.ui ?? null, shops,
    shopApis: Object.keys(core).filter((k) => /shop/i.test(k)),
    uiApis: Object.keys(core.ui || {}).filter((k) => /shop|item|list/i.test(k)),
    domShopButtons: Array.from(document.querySelectorAll("[id*='shop'],[class*='shop'],[title*='商店'],[id*='Shop']"))
      .map((e) => e.id || e.className || e.getAttribute("title")).slice(0, 10) };
}, label);

// 1) 合法开局：点开始游戏 → 最高难度（噩梦）→ 清掉开场事件（与 probe_counter.mjs 一致）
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
report.hard = { names: hardList, picked: hardList[hardList.length - 1] };
report.steps.push(await snap("start"));
report.canvasSize = await page.evaluate(() => { const cv = document.querySelector("canvas"); return cv ? [cv.width, cv.height] : null; });

// 2) 按 V（快捷列表），看能不能开出全局商店列表
await page.keyboard.press("v");
await page.waitForTimeout(600);
report.steps.push(await snap("after-v"));
await page.screenshot({ path: join(out, "after-v.png") });

// 3) 直接把钱设够，调用引擎自己的商店流程，量一次购买的真实扣费与属性增量。
//    这一步是“语义探针”，不是合法输入：它回答“这个商店如果被打开会做什么”，
//    之后还要在路线里用合法输入复现（或用 --hp-floor 之类的搜索约束避开）。
const buy = await page.evaluate(() => {
  const raw = core.status.shops;
  const list = Array.isArray(raw) ? raw : (raw && typeof raw === "object" ? Object.values(raw) : []);
  const anyShop = list.find((x) => x && x.id === "moneyShop1") || null;
  const before = { money: core.status.hero.money, atk: core.status.hero.atk, def: core.status.hero.def };
  return {
    type: Array.isArray(raw) ? "array" : typeof raw,
    keys: raw && typeof raw === "object" ? Object.keys(raw).slice(0, 12) : null,
    listIds: list.map((s) => s && s.id).slice(0, 12),
    moneyShop: anyShop ? { id: anyShop.id, use: anyShop.use, need: anyShop.need,
      choices: (anyShop.choices || []).map((c) => ({ text: c.text, need: c.need, effect: c.effect })) } : null,
    before,
    fnNames: Object.keys(core).filter((k) => /shop/i.test(k)),
    uiFnNames: Object.keys(core.ui || {}).filter((k) => /shop|item|list/i.test(k)),
    listFnNames: Object.keys(core.status || {}).filter((k) => /shop/i.test(k)),
  };
});
report.steps.push(buy);

// 4) 能不能用“合法按键”开快捷商店？C 键是 2.7 的快捷商店入口（core.openQuickShop 绑定）。
report.dom = await page.evaluate(() => {
  const ids = Array.from(document.querySelectorAll("[id]")).map((e) => e.id);
  return { ids: ids.slice(0, 200), shopish: ids.filter((i) => /shop|Shop|商店/i.test(i)) };
});
report.quick = await page.evaluate(() => {
  let canUse = null, canErr = null;
  try { canUse = core.canUseQuickShop(); } catch (e) { canErr = String(e).slice(0, 120); }
  let src = null;
  try { src = String(core.canUseQuickShop).replace(/\s+/g, " ").slice(0, 400); } catch {}
  // 工具栏里有没有“商店”按钮（玩家唯一能点开全局商店的入口之一）
  const toolbar = Array.from(document.querySelectorAll("#toolbar button, #toolbar span, #bottomBar *, .toolbar *"))
    .map((e) => (e.id || "") + ":" + (e.innerText || e.title || "").trim()).filter((s) => s.length > 1).slice(0, 40);
  return { canUseQuickShop: canUse, canErr, src, toolbar,
    shopGateFlags: Object.fromEntries(Object.entries(core.status.shops || {}).map(([k, v]) => [k, { mustEnable: v.mustEnable, commonTimes: v.commonTimes, use: v.use }])) };
});
await page.keyboard.press("c");
await page.waitForTimeout(600);
report.steps.push(await snap("after-c"));
await page.screenshot({ path: join(out, "after-c.png") });

// 5) 语义探针：直接走引擎自己的 openShop，再按方向键 + Enter 选“攻击+4”，
//    记录扣费与属性增量。这一步不是合法输入，只回答“商店如果开着会做什么”。
const openShop = await page.evaluate(() => {
  if (typeof core.openShop !== "function") return { error: "no core.openShop" };
  core.status.hero.money = 100;
  const before = { money: core.status.hero.money, atk: core.status.hero.atk, def: core.status.hero.def };
  core.openShop("moneyShop1");
  return { before, event: core.status.event?.id ?? null, ui: core.status.event?.ui ?? null,
    uiKeys: core.status.event?.ui ? Object.keys(core.status.event.ui).slice(0, 10) : null };
});
report.steps.push(openShop);
await page.waitForTimeout(400);
await page.screenshot({ path: join(out, "shop-open.png") });
// 6) 用键盘选“攻击+4”：先 ArrowDown 到第 2 项再 Enter，看扣费与属性
await page.keyboard.press("ArrowDown");
await page.waitForTimeout(200);
await page.keyboard.press("ArrowDown");
await page.waitForTimeout(200);
await page.keyboard.press("Enter");
await page.waitForTimeout(600);
const afterBuyKey = await page.evaluate(() => ({ money: core.status.hero.money, atk: core.status.hero.atk,
  def: core.status.hero.def, event: core.status.event?.id ?? null, ui: core.status.event?.ui ?? null }));
report.steps.push({ label: "after-buy-keys", ...afterBuyKey });
// 7) 再试数字键选第 2 项
await page.keyboard.press("2");
await page.waitForTimeout(600);
const afterBuyNumeric = await page.evaluate(() => ({ money: core.status.hero.money, atk: core.status.hero.atk,
  def: core.status.hero.def, event: core.status.event?.id ?? null }));
report.steps.push({ label: "after-buy-numeric", ...afterBuyNumeric });
const clickBuy = await page.evaluate(() => {
  const ui = core.status.event?.ui;
  if (!ui) return { error: "no ui" };
  // 商店 UI 里每个选项有自己的坐标；优先找“攻击+4”
  const text = JSON.stringify(ui).slice(0, 600);
  let hit = null;
  const walk = (o, path) => {
    if (!o || typeof o !== "object" || hit) return;
    if (typeof o.text === "string" && o.text.includes("攻击")) hit = { path, ...o };
    for (const [k, v] of Object.entries(o)) walk(v, path + "." + k);
  };
  walk(ui, "ui");
  return { text, hit: hit ? { path: hit.path, text: hit.text, x: hit.x ?? hit.left, y: hit.y ?? hit.top, loc: hit.loc ?? null } : null };
});
report.steps.push(clickBuy);
// 8) 玩家入口：工具栏的 #img-shop 按钮
await page.evaluate(() => { const el = document.querySelector("#img-shop"); if (el) el.click(); });
await page.waitForTimeout(700);
const afterShopBtn = await page.evaluate(() => ({ event: core.status.event?.id ?? null, ui: core.status.event?.ui ?? null,
  money: core.status.hero.money, atk: core.status.hero.atk, def: core.status.hero.def }));
report.steps.push({ label: "after-shop-button", ...afterShopBtn });
await page.screenshot({ path: join(out, "after-shop-button.png") });
// 列表里用数字键选第 1 项（1F金币商店）
await page.keyboard.press("1");
await page.waitForTimeout(700);
const afterListPick = await page.evaluate(() => ({ event: core.status.event?.id ?? null, ui: core.status.event?.ui ?? null,
  money: core.status.hero.money, atk: core.status.hero.atk, def: core.status.hero.def }));
report.steps.push({ label: "after-list-pick", ...afterListPick });
// 再选“攻击+4”（数字键 2）
await page.keyboard.press("2");
await page.waitForTimeout(700);
const afterBuyViaUi = await page.evaluate(() => ({ event: core.status.event?.id ?? null, money: core.status.hero.money,
  atk: core.status.hero.atk, def: core.status.hero.def }));
report.steps.push({ label: "after-ui-buy", ...afterBuyViaUi });
await mkdir(out, { recursive: true });
report.pageErrors = pageErrors;
await writeFile(join(out, "shop-probe.json"), JSON.stringify(report, null, 1));
console.log(JSON.stringify({ out: join(out, "shop-probe.json"), hard: report.hard, shops: report.steps[0]?.shops?.map((s) => s.id),
  afterV: { event: report.steps[1]?.event, eventUi: report.steps[1]?.eventUi },
  buy: report.steps[2], errors: pageErrors.slice(0, 3) }, null, 1));
await browser.close();
server.close();









