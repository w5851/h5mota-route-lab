// 可走性总核对：引擎 noPass vs 模型分类（一次把地图规则对齐）
import fs from "node:fs";
import { launch, openTower, startGame, WORK } from "./driver.mjs";
import path from "node:path";

const name = process.argv[2] || "AppleHut";
const { buildModel } = await import(new URL("../lib/model.mjs", import.meta.url).href);
const model = buildModel(name);
const W = model.W, H = model.H;

const browser = await launch();
const { page } = await openTower(browser, name, { log: (s) => console.log(s) });
await startGame(page, { log: (s) => console.log(s) });
const floorId = await page.evaluate(() => core.status.floorId);
if (!floorId) { console.log("!! 游戏没进入楼层，拒绝写 walk 文件"); await browser.close(); process.exit(2); }
const eng = await page.evaluate(({ W, H }) => {
  const out = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const b = core.getBlock(x, y);
    out.push({ x, y, noPass: core.noPass(x, y), cls: b && b.event ? b.event.cls : null, id: b && b.event ? b.event.id : null, disable: !!(b && b.disable) });
  }
  return out;
}, { W, H });
await browser.close();

const rows = [];
for (const e of eng) {
  const c = model.cells[e.y * W + e.x];
  const modelPass = c.type === "floor" || c.type === "item" || c.type === "special";
  const enginePass = !e.noPass;
  if (modelPass !== enginePass) rows.push({ x: e.x, y: e.y, model: c.type + ":" + (c.type === "enemy" ? c.enemyId : c.type === "item" ? c.itemId : c.id), engine: (e.cls || "-") + ":" + (e.id || "-") + (e.disable ? "(disabled)" : "") + " noPass=" + e.noPass });
}
console.log(`mismatches ${rows.length}`);
for (const r of rows.slice(0, 60)) console.log(`(${r.x},${r.y}) model=${r.model} engine=${r.engine}`);
fs.writeFileSync(path.join(WORK, `walk_${name}.json`), JSON.stringify({ rows, eng }, null, 1), "utf8");
