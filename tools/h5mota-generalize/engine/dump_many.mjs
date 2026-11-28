// 批量导出运行时快照（复用同一个浏览器）
// 用法: node dump_many.mjs --all   /   node dump_many.mjs <塔1> <塔2> ...
import fs from "node:fs";
import path from "node:path";
import { launch, openTower, startGame } from "./driver.mjs";

const WORK = process.env.H5MOTA_WORK || ".";
let names = process.argv.slice(2);
if (names[0] === "--all") {
  names = fs.readdirSync(path.join(WORK, "towers")).filter((d) => fs.existsSync(path.join(WORK, "towers", d, "floors.min.js")));
}
const browser = await launch();
let ok = 0;
for (const name of names) {
  const out = path.join(WORK, `runtime_${name}.json`);
  if (process.env.FORCE !== "1" && fs.existsSync(out)) { continue; }
  try {
    const { ctx, page } = await openTower(browser, name, { log: () => {} });
    const st = await startGame(page, { log: () => {} });
    if (!st || !st.floorId) { console.log(`FAIL ${name} (没进入楼层)`); await ctx.close(); continue; }
    // 有些塔的怪/地形是在开局后由脚本放上去的：等一会儿再 dump，否则会漏怪
    await page.waitForTimeout(Number(process.env.DUMP_DELAY || 0));
    try { await page.keyboard.press("Enter"); } catch (e) {}
    await page.waitForTimeout(400);
    const dump = await page.evaluate(() => {
      const fid = core.status.floorId;
      const F = core.floors[fid];
      const H = F.map.length, W = F.map[0].length;
      const cells = [];
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const b = core.getBlock(x, y);
        const ev = b && b.event;
        cells.push({
          x, y, id: ev ? ev.id : "", cls: ev ? ev.cls : "",
          noPass: core.noPass(x, y),
          canBreak: !!(ev && ev.canBreak), empty: core.getBlockId ? (core.getBlockId(x, y) == null) : !ev,
          canPass: !!(ev && ev.canPass),
          keys: ev && ev.doorInfo && ev.doorInfo.keys ? Object.keys(ev.doorInfo.keys) : null,
          trigger: ev ? ev.trigger : null,
          isArrow: !!(ev && /^arrow/i.test(ev.id)),
          winAfter: !!(ev && ev.afterBattle && /win/.test(JSON.stringify(ev.afterBattle))),
        });
      }
      const bigW = core.bigmap ? core.bigmap.width : W;
      const bigH = core.bigmap ? core.bigmap.height : H;
      const itemEffects = {};
      for (const [iid, it] of Object.entries(core.material.items || {})) {
        if (it && it.itemEffect) itemEffects[iid] = String(it.itemEffect);
      }
      // floors[fid].afterBattle 是 "x,y" -> 动作数组；含 win 的就是通关格（boss 格）
      const abMap = F.afterBattle || {};
      const afterBattleCells = Object.keys(abMap);
      const winCells = afterBattleCells.filter((k) => /win/.test(JSON.stringify(abMap[k])));
      return {
        floorId: fid, W, H, bigW, bigH, cells, itemEffects,
        eventCells: Object.keys(F.events || {}),
        afterBattleCells, winCells,
        ratio: core.status.thisMap ? core.status.thisMap.ratio : 1,
        values: core.values || {},
        hero: { hp: core.status.hero.hp, atk: core.status.hero.atk, def: core.status.hero.def, mdef: core.status.hero.mdef || 0, loc: { x: core.getHeroLoc("x"), y: core.getHeroLoc("y") } },
        items: { keys: core.status.hero.items.keys, tools: core.status.hero.items.tools, constants: core.status.hero.items.constants },
      };
    });
    dump.name = name;
    fs.writeFileSync(out, JSON.stringify(dump), "utf8");
    ok++;
    console.log(`OK ${name} ${dump.W}x${dump.H} doors=${dump.cells.filter((c) => c.keys && c.keys.length).length} enemies=${dump.cells.filter((c) => c.cls === "enemys" || c.cls === "enemy48").length} start=${st.pos}`);
    await ctx.close();
  } catch (e) {
    console.log(`ERR ${name}: ${String(e.message).slice(0, 80)}`);
  }
}
await browser.close();
console.log(`dumped ${ok}/${names.length}`);
