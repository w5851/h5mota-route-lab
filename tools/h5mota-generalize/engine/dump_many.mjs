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
    // 有些塔的方块是开局后由脚本放上去的：等"方块数量连续两次相同"再落盘
    {
      let prevCount = -1, stable = 0;
      for (let i = 0; i < 40; i++) {
        const cnt = await page.evaluate(() => {
          const F = core.floors[core.status.floorId];
          if (!F || !F.map) return -1;
          let n = 0;
          for (let y = 0; y < F.map.length; y++) for (let x = 0; x < F.map[0].length; x++) if (core.getBlock(x, y)) n++;
          return n;
        });
        if (cnt >= 0 && cnt === prevCount) { stable++; if (stable >= 2) break; } else stable = 0;
        prevCount = cnt;
        await page.waitForTimeout(250);
      }
    }
    try { await page.keyboard.press("Enter"); } catch (e) {}
    await page.waitForTimeout(300);
    const dump = await page.evaluate(() => {
      const fid = core.status.floorId;
      const F = core.floors[fid];
      const H = F.map.length, W = F.map[0].length;
      const cells = [];
      // 有些塔的运行时方块表还没建好（core.status.maps[fid].map 为空），这时 getBlock 全是 null。
      // 退化方案：直接用 floors[fid].map 的方块编号去 core.material.maps 里查定义。
      let runtimeMapOk = false;
      try {
        const sm = core.status.maps && core.status.maps[fid];
        runtimeMapOk = !!(sm && sm.map && sm.map.length && sm.map[0] && sm.map[0].length);
      } catch (e) { runtimeMapOk = false; }
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        let ev = null;
        if (runtimeMapOk) { const b = core.getBlock(x, y); ev = b && b.event; }
        if (!ev) {
          const n = F.map[y][x];
          const m = n ? core.material.maps[n] : null;
          if (m) ev = m;
        }
        let noPass;
        if (runtimeMapOk) noPass = core.noPass(x, y);
        else noPass = ev ? (ev.canPass === true ? false : true) : true;
        cells.push({
          x, y, id: ev ? ev.id : "", cls: ev ? ev.cls : "",
          noPass,
          canBreak: !!(ev && ev.canBreak), empty: !ev,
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
