// 批量导出多座塔的引擎伤害真值表（复用同一个浏览器进程）
// 用法: node probe_many.mjs <塔1> <塔2> ...   或   node probe_many.mjs --all
import fs from "node:fs";
import path from "node:path";
import { launch, openTower, startGame, saveDamage } from "./driver.mjs";

const WORK = process.env.H5MOTA_WORK || ".";
let names = process.argv.slice(2);
if (names[0] === "--all") {
  names = fs.readdirSync(path.join(WORK, "towers")).filter((d) => fs.existsSync(path.join(WORK, "towers", d, "floors.min.js")));
}
const skipExisting = process.env.FORCE !== "1";

const browser = await launch();
const done = [];
for (const name of names) {
  const outPath = path.join(WORK, `dmg_${name}.json`);
  if (skipExisting && fs.existsSync(outPath)) { console.log("skip", name); continue; }
  try {
    const { ctx, page } = await openTower(browser, name, { log: () => {} });
    const st = await startGame(page, { log: () => {} });
    if (!st || !st.hp) { console.log("FAIL start", name); await ctx.close(); continue; }
    const { outPath: p, raw } = await saveDamage(page, name);
    console.log(`OK ${name} rows=${raw.rows.length} hp=${st.hp} atk=${st.atk} def=${st.def}`);
    done.push(name);
    await ctx.close();
  } catch (e) {
    console.log(`ERR ${name}: ${String(e.message).slice(0, 120)}`);
  }
}
await browser.close();
console.log(`done ${done.length}/${names.length}`);
