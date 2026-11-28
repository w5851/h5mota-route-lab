// 全局商店“玩家可达性”探针：只测一条链——
//   开局（噩梦）→ 点工具栏 #img-shop → 看是否出现商店列表 → 数字键选 1F金币商店 → 看是否开出商店 → 试着买攻击。
// 之前 probe_shop.mjs 用 core.openShop 走的是引擎入口（语义探针），这里必须是纯点击/按键。
//
// Usage: node probe_shop_access.mjs <runtimeDir> --out DIR
import { createServer } from "node:http";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { chromium } from "playwright";

const argv = process.argv.slice(2);
const root = resolve(argv[0] || ".");
const opt = (n, d) => { const i = argv.indexOf("--" + n); return i >= 0 ? argv[i + 1] : d; };
const out = resolve(opt("out", "target/claims/qiyue-shop-access"));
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
await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: "load" });
await page.waitForFunction(() => window.core?.dom?.startButtonGroup?.style.display === "block", null, { timeout: 120000 });
await page.click("#playGame");
await page.waitForTimeout(400);
const hardList = await page.$$eval("#levelChooseButtons .startButton", (e) => e.map((x) => x.innerText));
await page.evaluate((i) => document.querySelectorAll("#levelChooseButtons .startButton")[i].click(), hardList.length - 1);
await page.waitForTimeout(1200);
for (let i = 0; i < 60; i++) {
  const st = await page.evaluate(() => ({ ev: core.status.event?.id ?? null, x: core.getHeroLoc("x") }));
  if (st.ev == null && st.x >= 0) break;
  if (st.ev != null) await page.keyboard.press("Enter");
  await page.waitForTimeout(200);
}
const snap = (label) => page.evaluate((label) => ({
  label,
  money: core.status.hero.money, atk: core.status.hero.atk, def: core.status.hero.def, hp: core.status.hero.hp,
  event: core.status.event?.id ?? null,
  ui: core.status.event?.ui ? JSON.parse(JSON.stringify(core.status.event.ui)) : null,
}), label);
const report = { schema: 1, hard: hardList, steps: [] };
report.steps.push(await snap("start"));
report.shopButton = await page.evaluate(() => {
  const el = document.querySelector("#img-shop");
  if (!el) return { found: false };
  const cs = getComputedStyle(el);
  const r = el.getBoundingClientRect();
  return { found: true, display: cs.display, visibility: cs.visibility, opacity: cs.opacity,
    rect: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)],
    cls: el.className, title: el.title, onclick: el.onclick ? String(el.onclick).slice(0, 80) : null,
    parent: el.parentElement ? el.parentElement.id : null };
});
try { await page.click("#img-shop", { force: true, timeout: 5000 }); } catch (e) { report.shopClickError = String(e).slice(0, 120); }
await page.waitForTimeout(800);
report.steps.push(await snap("after-toolbar-shop-click"));
await page.screenshot({ path: join(out, "after-toolbar-shop.png") });
await page.keyboard.press("1");
await page.waitForTimeout(800);
report.steps.push(await snap("after-digit-1"));
await page.screenshot({ path: join(out, "after-digit-1.png") });
await page.keyboard.press("2");
await page.waitForTimeout(800);
report.steps.push(await snap("after-digit-2"));
// 引擎入口（不是玩家输入）：openQuickShop 会不会开出列表？用来区分“按钮没接线”与“商店被禁用”。
const direct = await page.evaluate(() => {
  const before = { event: core.status.event?.id ?? null };
  let err = null;
  try { core.openQuickShop(); } catch (e) { err = String(e).slice(0, 160); }
  return { before, err, after: { event: core.status.event?.id ?? null,
    ui: core.status.event?.ui ? JSON.parse(JSON.stringify(core.status.event.ui)) : null } };
});
report.steps.push({ label: "openQuickShop-direct", event: direct.after.event, ui: direct.after.ui, money: 0, atk: 0, def: 0, err: direct.err });
await page.screenshot({ path: join(out, "openquickshop-direct.png") });
await mkdir(out, { recursive: true });
await writeFile(join(out, "shop-access.json"), JSON.stringify(report, null, 1));
console.log(JSON.stringify(report.steps.map((s) => ({ label: s.label, err: s.err ?? null, event: s.event, money: s.money, atk: s.atk, def: s.def,
  uiText: s.ui && s.ui.text ? s.ui.text.replace(/\s+/g, " ").slice(0, 120) : null,
  choices: s.ui && s.ui.choices ? s.ui.choices.map((c) => c.text) : null })), null, 1));
await browser.close();
server.close();


