// 全图核对：模型 cell 类型 vs 引擎 getBlock（发现地图/数据不一致）
import { launch, openTower, startGame, WORK } from "./driver.mjs";
import path from "node:path";
import fs from "node:fs";

const name = process.argv[2] || "BlueTower";
const { buildModel } = await import(new URL("../lib/model.mjs", import.meta.url).href);
const model = buildModel(name);

const browser = await launch();
const { page } = await openTower(browser, name, { log: (s) => console.log(s) });
await startGame(page, { log: (s) => console.log(s) });
const engineCells = await page.evaluate(({ W, H }) => {
  const out = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const b = core.getBlock(x, y);
    out.push(b && b.event ? { x, y, id: b.event.id, cls: b.event.cls, disable: !!b.disable } : { x, y, id: null, cls: null });
  }
  return out;
}, { W: model.W, H: model.H });
await browser.close();

const norm = (t) => (t === "enemy" ? "enemys" : t === "item" ? "items" : t === "door" ? "door" : t);
let diff = 0;
for (let i = 0; i < engineCells.length; i++) {
  const e = engineCells[i];
  const c = model.cells[i];
  const modelCls = c.type === "floor" ? (c.id && c.id !== "" ? c.cls : null) : norm(c.type);
  const eCls = e.cls;
  const modelId = c.type === "enemy" ? c.enemyId : c.type === "item" ? c.itemId : c.id;
  const same = (eCls || null) === (modelCls || null) && (e.id || null) === (modelId || null);
  if (!same) {
    diff++;
    if (diff <= 40) console.log(`DIFF (${c.x},${c.y}) model=${c.type}:${modelId} engine=${eCls}:${e.id}`);
  }
}
console.log(`total cells ${engineCells.length}, diffs ${diff}`);
fs.writeFileSync(path.join(WORK, `mapdiff_${name}.json`), JSON.stringify({ engineCells, model: model.cells.map((c) => ({ x: c.x, y: c.y, type: c.type, id: c.type === "enemy" ? c.enemyId : c.type === "item" ? c.itemId : c.id })) }, null, 1));
