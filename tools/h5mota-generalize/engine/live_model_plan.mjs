// 闭环模型规划：每一步都从引擎重新 dump 整张图 -> 重建模型 -> 短 A* -> 执行第一步
// 这样"会移动的敌人""临时开关"都能被跟上（静态路线必然漂移）
// 用法: node live_model_plan.mjs <Tower> <bossX> <bossY>
import fs from "node:fs";
import path from "node:path";
import { launch, openTower, startGame, getState } from "./driver.mjs";
import { moveStep } from "./replay_lib.mjs";

const WORK = process.env.H5MOTA_WORK || ".";
const LIB = new URL("../lib/", import.meta.url).href;
const { buildModel } = await import(LIB + "model.mjs");
const { astarRoute, reconstructPath } = await import(LIB + "astar.mjs");

const name = process.argv[2];
const bx = Number(process.argv[3]), by = Number(process.argv[4]);
const LOGF = path.join(WORK, "livemodel_" + name + ".log");
fs.writeFileSync(LOGF, "", "utf8");
const cLog = console.log;
console.log = (...a) => { const l = a.join(" "); cLog(l); fs.appendFileSync(LOGF, l + "\n", "utf8"); };

const browser = await launch();
const { page } = await openTower(browser, name, { log: () => {} });
const st0 = await startGame(page, { log: () => {} });
console.log(`[start] pos=${st0.pos} hp=${st0.hp} atk=${st0.atk} def=${st0.def} boss=(${bx},${by})`);

const DIRS = [[1, 0, "right"], [-1, 0, "left"], [0, 1, "down"], [0, -1, "up"]];

async function dumpRT() {
  return page.evaluate(() => {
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
        canBreak: !!(ev && ev.canBreak),
        keys: ev && ev.doorInfo && ev.doorInfo.keys ? Object.keys(ev.doorInfo.keys) : null,
      });
    }
    return {
      floorId: fid, W, H, cells,
      ratio: core.status.thisMap ? core.status.thisMap.ratio : 1,
      values: core.values || {},
      hero: { hp: core.status.hero.hp, atk: core.status.hero.atk, def: core.status.hero.def, mdef: core.status.hero.mdef || 0, loc: { x: core.getHeroLoc("x"), y: core.getHeroLoc("y") } },
      items: { keys: core.status.hero.items.keys || {}, tools: core.status.hero.items.tools || {}, constants: core.status.hero.items.constants || {} },
      win: !!core.status.win, over: !!core.status.gameOver,
    };
  });
}

function bfs(pass, W, H, from, to) {
  const prev = new Map([[from, null]]);
  const q = [from];
  while (q.length) {
    const cur = q.shift();
    if (cur === to) break;
    const x = cur % W, y = (cur / W) | 0;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const ni = ny * W + nx;
      if (prev.has(ni)) continue;
      if (!pass[ni] && ni !== to) continue;
      prev.set(ni, cur); q.push(ni);
    }
  }
  if (!prev.has(to)) return null;
  const p = []; let c = to;
  while (c != null) { p.push(c); c = prev.get(c); }
  return p.reverse();
}

async function settle(hpBefore) {
  for (let i = 0; i < 30; i++) {
    const st = await getState(page);
    if (st.win || st.gameOver) return st;
    if (st.hp !== hpBefore) { await page.waitForTimeout(220); return getState(page); }
    await page.keyboard.press("Enter");
    await page.waitForTimeout(150);
  }
  return getState(page);
}

// 先把当前可达的道具全部捡掉（钥匙在后方的塔很常见，不捡就开不了门）
async function pickupReachable() {
  for (let t = 0; t < 25; t++) {
    const rt = await dumpRT();
    const W = rt.W, H = rt.H;
    const pass = rt.cells.map((c) => !c.noPass);
    const pos = rt.hero.loc.y * W + rt.hero.loc.x;
    const items = [];
    for (let i = 0; i < rt.cells.length; i++) if (rt.cells[i].cls === "items" && pass[i]) items.push(i);
    let best = null, bestPath = null;
    for (const it of items) {
      const p2 = bfs(pass, W, H, pos, it);
      if (p2 && (!bestPath || p2.length < bestPath.length)) { best = it; bestPath = p2; }
    }
    if (!bestPath || bestPath.length <= 1) return;
    for (let i = 1; i < bestPath.length; i++) {
      const a = bestPath[i - 1], b2 = bestPath[i];
      const d = b2 === a + 1 ? "right" : b2 === a - 1 ? "left" : b2 === a + W ? "down" : "up";
      await moveStep(page, d);
      await page.waitForTimeout(50);
    }
    const st2 = await getState(page);
    if (st2.win || st2.gameOver) return;
  }
}

let win = false;
for (let round = 0; round < 60 && !win; round++) {
  await pickupReachable();
  const rt = await dumpRT();
  if (rt.win) { win = true; break; }
  const model = buildModel(name, { runtimeDump: rt });
  const W = model.W, H = model.H;
  const bossCell = by * W + bx;
  if (model.blockerAt.get(bossCell) == null) { console.log("[STOP] 当前快照里 boss 不是 blocker"); break; }
  const res = astarRoute(model, { bossCell, maxPops: 400000, deadlineMs: Number(process.env.PLAN_MS || 2500), log: () => {} });
  if (!res.best) { console.log(`[STOP] 第 ${round + 1} 轮模型无解 (hp=${rt.hero.hp} atk=${rt.hero.atk} def=${rt.hero.def})`); break; }
  const chain = reconstructPath(res.best);
  const first = model.blockers[chain[0].via];
  const isBoss = first.cell === bossCell;
  console.log(`[plan ${round + 1}] hp=${rt.hero.hp} 模型终局=${res.best.finalHp} 下一步=${first.kind}:${first.id}(${first.x},${first.y})${isBoss ? " [BOSS]" : ""}`);

  // 走到它旁边
  const passGrid = rt.cells.map((c) => !c.noPass);
  const pos = rt.hero.loc.y * W + rt.hero.loc.x;
  let stand = null, path2 = null;
  for (const [dx, dy] of DIRS) {
    const nx = first.x + dx, ny = first.y + dy;
    if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
    const ni = ny * W + nx;
    if (!passGrid[ni]) continue;
    const p = bfs(passGrid, W, H, pos, ni);
    if (p) { stand = ni; path2 = p; break; }
  }
  if (stand == null) { console.log("[STOP] 目标旁边走不到"); break; }
  for (let i = 1; i < path2.length; i++) {
    const a = path2[i - 1], b2 = path2[i];
    const d = b2 === a + 1 ? "right" : b2 === a - 1 ? "left" : b2 === a + W ? "down" : "up";
    await moveStep(page, d);
    await page.waitForTimeout(60);
  }
  // 执行
  const w2 = await dumpRT();
  const p2 = w2.hero.loc.y * W + w2.hero.loc.x;
  const dd = first.cell === p2 + 1 ? "right" : first.cell === p2 - 1 ? "left" : first.cell === p2 + W ? "down" : "up";
  const hpBefore = w2.hero.hp;
  if (first.kind === "wall") {
    await page.evaluate((dir) => { core.setHeroLoc("direction", dir); core.drawHero(); }, dd);
    await page.waitForTimeout(120);
    await page.evaluate(() => { try { core.useItem("pickaxe"); } catch (e) {} });
    await page.waitForTimeout(600);
  } else {
    await moveStep(page, dd);
    await settle(hpBefore);
  }
  const fin = await getState(page);
  console.log(`   -> hp=${fin.hp} atk=${fin.atk} def=${fin.def} k=${fin.yellowKey}/${fin.blueKey} pick=${fin.pickaxe}${fin.win ? " WIN" : ""}`);
  if (fin.win) { win = true; break; }
}

const fin = await getState(page);
await page.screenshot({ path: path.join(WORK, `livemodel_${name}.png`) });
fs.writeFileSync(path.join(WORK, `livemodel_${name}.json`), JSON.stringify({ tower: name, win: !!fin.win, hp: fin.hp, atk: fin.atk, def: fin.def, keys: [fin.yellowKey, fin.blueKey] }, null, 1), "utf8");
console.log(`[done] win=${fin.win} hp=${fin.hp} atk=${fin.atk} def=${fin.def}`);
await browser.close();
