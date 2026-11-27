// 把"引擎运行时"的整张图 dump 成模型数据（比 project.min.js 更准：门/开关/实心全都反映真实状态）
// 用法: node dump_runtime.mjs <Tower>
import fs from "node:fs";
import path from "node:path";
import { launch, openTower, startGame, getState } from "./driver.mjs";

const WORK = process.env.H5MOTA_WORK || ".";
const name = process.argv[2];
const browser = await launch();
const { page } = await openTower(browser, name, { log: () => {} });
const st = await startGame(page, { log: () => {} });
const dump = await page.evaluate(() => {
  const fid = core.status.floorId;
  const F = core.floors[fid];
  const H = F.map.length, W = F.map[0].length;
  const cells = [];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const b = core.getBlock(x, y);
      const ev = b && b.event;
      cells.push({
        x, y,
        id: ev ? ev.id : "",
        cls: ev ? ev.cls : "",
        noPass: core.noPass(x, y),
          canBreak: !!(ev && ev.canBreak), empty: core.getBlockId ? (core.getBlockId(x, y) == null) : !ev,
          canPass: !!(ev && ev.canPass),
        keys: ev && ev.doorInfo && ev.doorInfo.keys ? Object.keys(ev.doorInfo.keys) : null,
        winAfter: !!(ev && ev.afterBattle && /win/.test(JSON.stringify(ev.afterBattle))),
        trigger: ev ? ev.trigger : null,
        enemyId: ev && (ev.cls === "enemys" || ev.cls === "enemy48") ? ev.id : null,
      });
    }
  }
  const bigW = core.bigmap ? core.bigmap.width : W;
      const bigH = core.bigmap ? core.bigmap.height : H;
      const itemEffects = {};
  for (const [iid, it] of Object.entries(core.material.items || {})) {
    if (it && it.itemEffect) itemEffects[iid] = String(it.itemEffect);
  }
  const ratio = core.status.thisMap ? core.status.thisMap.ratio : 1;
  const values = core.values || {};
  return {
    floorId: fid, W, H, bigW, bigH, cells, itemEffects, ratio, values,
    hero: { hp: core.status.hero.hp, atk: core.status.hero.atk, def: core.status.hero.def, mdef: core.status.hero.mdef || 0, loc: { x: core.getHeroLoc("x"), y: core.getHeroLoc("y") } },
    items: { keys: core.status.hero.items.keys, tools: core.status.hero.items.tools },
    startText: null,
  };
});
dump.name = name;
const out = path.join(WORK, `runtime_${name}.json`);
fs.writeFileSync(out, JSON.stringify(dump, null, 0), "utf8");
console.log(`runtime dump -> ${out} W=${dump.W} H=${dump.H} hero=${dump.hero.hp}/${dump.hero.atk}/${dump.hero.def} @${dump.hero.loc.x},${dump.hero.loc.y} start=${JSON.stringify(st.pos)}`);
await browser.close();
