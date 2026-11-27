// 闭环模型规划：每一步都从引擎重新 dump 整张图 -> 重建模型 -> 短 A* -> 执行第一步
// 这样"会移动的敌人""临时开关"都能被跟上（静态路线必然漂移）
// 用法: node live_model_plan.mjs <Tower> <bossX> <bossY>
import fs from "node:fs";
import path from "node:path";
import { launch, openTower, startGame, getState } from "./driver.mjs";
import { moveStep } from "./replay_lib.mjs";

const WORK = process.env.H5MOTA_WORK || ".";
const LIB = "../lib/";
const { buildModel } = await import(LIB + "model.mjs");
const { astarRoute, reconstructPath } = await import(LIB + "astar.mjs");

const name = process.argv[2];
const bx = Number(process.argv[3]), by = Number(process.argv[4]);
const LOGF = path.join(WORK, "livemodel_" + name + ".log");
// 单实例锁：并发跑两个规划器会各开一个浏览器写同一个日志，看起来像"游戏自己重开"
const LOCK = path.join(WORK, `lock_${name}.pid`);
if (fs.existsSync(LOCK)) {
  const pid = Number(fs.readFileSync(LOCK, "utf8")) || 0;
  let alive = false;
  try { process.kill(pid, 0); alive = true; } catch (e) { alive = false; }
  if (alive) { console.log(`[abort] ${name} 已有进程在跑 pid=${pid}`); process.exit(1); }
}
fs.writeFileSync(LOCK, String(process.pid), "utf8");
process.on("exit", () => { try { fs.unlinkSync(LOCK); } catch (e) {} });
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
        canBreak: !!(ev && ev.canBreak), empty: core.getBlockId ? (core.getBlockId(x, y) == null) : !ev,
        isArrow: !!(ev && /^arrow/i.test(ev.id)),
        keys: ev && ev.doorInfo && ev.doorInfo.keys ? Object.keys(ev.doorInfo.keys) : null,
      });
    }
    const itemEffects = {};
    for (const [iid, it] of Object.entries(core.material.items || {})) {
      if (it && it.itemEffect) itemEffects[iid] = String(it.itemEffect);
    }
    return {
      floorId: fid, W, H,
      bigW: core.bigmap ? core.bigmap.width : W,
      bigH: core.bigmap ? core.bigmap.height : H,
      cells, itemEffects,
      ratio: core.status.thisMap ? core.status.thisMap.ratio : 1,
      values: core.values || {},
      hero: { hp: core.status.hero.hp, atk: core.status.hero.atk, def: core.status.hero.def, mdef: core.status.hero.mdef || 0, loc: { x: core.getHeroLoc("x"), y: core.getHeroLoc("y") } },
      items: { keys: core.status.hero.items.keys || {}, tools: core.status.hero.items.tools || {}, constants: core.status.hero.items.constants || {} },
      win: !!core.status.win || (!!core.status.gameOver && !!core.status.hero && core.status.hero.hp > 0), over: !!core.status.gameOver,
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

// 只捡"模型认为开局就属于起始组件"的道具（乱捡会掉进单向箭头/死角，整局报废）
async function pickupReachable() {
  const rt0 = await dumpRT();
  const m0 = buildModel(name, { runtimeDump: rt0 });
  const allowed = new Set((m0.compItems[m0.startComp] || []).map((it) => it.cell));
  for (let t = 0; t < 25; t++) {
    const rt = await dumpRT();
    const W = rt.W, H = rt.H;
    const pass = rt.cells.map((c) => !c.noPass && !c.isArrow);
    const pos = rt.hero.loc.y * W + rt.hero.loc.x;
    if (pos < 0 || pos >= pass.length) return;
    pass[pos] = true;
    const items = [];
    for (let i = 0; i < rt.cells.length; i++) if (rt.cells[i].cls === "items" && pass[i] && allowed.has(i)) items.push(i);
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
// 开局只捡一次：模型的"进入组件即拿到该组件全部道具"需要这里兜底，
// 但每轮都捡会非常慢（而且会把人带进危险区）。
if (process.env.NO_PICKUP !== "1") await pickupReachable();
for (let round = 0; round < 60 && !win; round++) {
  const rt = await dumpRT();
  if (rt.win) { win = true; break; }
  // 英雄阵亡时必须立刻停：否则回车会被当成"重新开始"，整局重开、后面全是假数据
  if (rt.over) { console.log("[STOP] 英雄阵亡 gameOver"); break; }
  const model = buildModel(name, { runtimeDump: rt });
  const W = model.W, H = model.H;
  if (process.env.DBG === "1") console.log(`[dbg] hero=${rt.hero.loc.x},${rt.hero.loc.y} startComp=${model.startComp} comps=${model.nComp} hp=${rt.hero.hp} atk=${rt.hero.atk} def=${rt.hero.def}`);
  const bossCell = by * W + bx;
  if (model.blockerAt.get(bossCell) == null) { console.log("[STOP] 当前快照里 boss 不是 blocker"); break; }
  const res = astarRoute(model, { bossCell, maxPops: 400000, deadlineMs: Number(process.env.PLAN_MS || 2500), log: () => {} });
  if (!res.best) {
    // 模型这一步无解：退化成"贪心走一步"（挑区域收益最大且打得过的目标），下一轮再重新规划
    if ((globalThis.__fallback || 0) >= 25) { console.log(`[STOP] 贪心兜底用尽 (hp=${rt.hero.hp})`); break; }
    const grid = rt.cells.map((c) => !c.noPass);
    const W0 = rt.W, H0 = rt.H;
    const hp0 = rt.hero.loc.y * W0 + rt.hero.loc.x;
    const reach = new Set([hp0]); const q = [hp0];
    while (q.length) { const cur = q.shift(); const x = cur % W0, y = (cur / W0) | 0;
      for (const [dx, dy] of DIRS) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W0 || ny >= H0) continue; const ni = ny * W0 + nx; if (reach.has(ni) || !grid[ni]) continue; reach.add(ni); q.push(ni); } }
    const front = new Set();
    for (const c of reach) { const x = c % W0, y = (c / W0) | 0;
      for (const [dx, dy] of DIRS) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W0 || ny >= H0) continue; const ni = ny * W0 + nx; if (!grid[ni]) front.add(ni); } }
    const picks = [];
    for (const fi of front) {
      const cell = rt.cells[fi];
      const isEnemy = cell.cls === "enemys" || cell.cls === "enemy48";
      if (isEnemy) {
        const d = await page.evaluate(({ W1, i }) => { const x = i % W1, y = (i / W1) | 0; const bl = core.getBlock(x, y); if (!bl || !bl.event) return null; try { return core.enemys.getDamage(bl.event.id); } catch (e) { return null; } }, { W1: W0, i: fi });
        if (d == null || d >= rt.hero.hp) continue;
        picks.push({ fi, kind: "enemy", cost: d });
      } else if (cell.canBreak && ((rt.items.tools && rt.items.tools.pickaxe) || 0) > 0) picks.push({ fi, kind: "wall", cost: 0 });
      else if (cell.keys && cell.keys.length) {
        const kk = cell.keys[0];
        const have = ((rt.items.keys && rt.items.keys[kk]) || (rt.items.tools && rt.items.tools[kk]) || 0);
        if (have > 0) picks.push({ fi, kind: "door", cost: 0 });
      }
    }
    if (!picks.length) { console.log("[STOP] 模型无解且贪心也没有合法动作"); break; }
    picks.sort((a, b) => a.cost - b.cost);
    const chosen = picks[0];
    const bi2 = model.blockerAt.get(chosen.fi);
    const tgt = bi2 != null ? model.blockers[bi2] : { x: chosen.fi % W0, y: (chosen.fi / W0) | 0, kind: chosen.kind, id: "?" };
    globalThis.__fallback = (globalThis.__fallback || 0) + 1;
    console.log(`[fallback ${globalThis.__fallback}] 模型无解 -> 贪心 ${tgt.kind}:${tgt.id}(${tgt.x},${tgt.y}) cost=${chosen.cost}`);
    // 复用下面的执行逻辑：把 first 指向这个目标
    const fbT = tgt;
    const passGrid2 = grid;
    const pos2 = hp0;
    let stand2 = null, path3 = null;
    for (const [dx, dy] of DIRS) { const nx = fbT.x + dx, ny = fbT.y + dy; if (nx < 0 || ny < 0 || nx >= W0 || ny >= H0) continue; const ni = ny * W0 + nx; if (!passGrid2[ni]) continue; const p3 = bfs(passGrid2, W0, H0, pos2, ni); if (p3) { stand2 = ni; path3 = p3; break; } }
    if (stand2 == null) { console.log("[STOP] 贪心目标旁边走不到"); break; }
    for (let i = 1; i < path3.length; i++) { const a = path3[i - 1], b2 = path3[i]; const d = b2 === a + 1 ? "right" : b2 === a - 1 ? "left" : b2 === a + W0 ? "down" : "up"; await moveStep(page, d); await page.waitForTimeout(60); }
    const w3 = await dumpRT();
    const p4 = w3.hero.loc.y * W0 + w3.hero.loc.x;
    const fbCell = fbT.y * W0 + fbT.x;
    const dd2 = fbCell === p4 + 1 ? "right" : fbCell === p4 - 1 ? "left" : fbCell === p4 + W0 ? "down" : "up";
    const hpB = w3.hero.hp;
    if (fbT.kind === "wall") {
      await page.evaluate((dir) => { core.setHeroLoc("direction", dir); core.drawHero(); }, dd2);
      await page.waitForTimeout(120);
      await page.evaluate(() => { try { core.useItem("pickaxe"); } catch (e) {} });
      await page.waitForTimeout(600);
    } else { await moveStep(page, dd2); await settle(hpB); }
    const f3 = await getState(page);
    console.log(`   -> hp=${f3.hp} atk=${f3.atk} def=${f3.def}${f3.win ? " WIN" : ""}`);
    if (f3.win) { win = true; break; }
    continue;
  }
  const chain = reconstructPath(res.best);
  // 飞行步（via = -1）：先保证背包里真的有一个 centerFly，再走到"镜像格为空"的位置用掉
  if (chain.length && chain[0].via === -1) {
    // 背包里没有飞行器 -> 先去捡一个（模型是"进入组件即拿到该组件道具"，执行器必须真去捡）
    let haveFly = (rt.items && rt.items.tools && rt.items.tools.centerFly) || 0;
    if (!haveFly) {
      const W0 = rt.W, H0 = rt.H;
      const pass0 = rt.cells.map((c) => !c.noPass && !c.isArrow);
      const from0 = rt.hero.loc.y * W0 + rt.hero.loc.x;
      pass0[from0] = true;
      let bestP = null;
      for (let i = 0; i < rt.cells.length; i++) {
        if (rt.cells[i].cls !== "items" || rt.cells[i].id !== "centerFly" || !pass0[i]) continue;
        const p0 = bfs(pass0, W0, H0, from0, i);
        if (p0 && (!bestP || p0.length < bestP.length)) bestP = p0;
      }
      if (bestP) {
        for (let i = 1; i < bestP.length; i++) {
          const a = bestP[i - 1], b2 = bestP[i];
          const dd0 = b2 === a + 1 ? "right" : b2 === a - 1 ? "left" : b2 === a + W0 ? "down" : "up";
          await moveStep(page, dd0);
          await page.waitForTimeout(55);
        }
        const stF = await getState(page);
        console.log(`   [拿走飞行器] hp=${stF.hp}`);
        continue; // 下一轮重新规划（此时 fly>0，模型会给同一条飞行步）
      }
      console.log("[stop] 找不到可捡的 centerFly");
      break;
    }
    const W1 = rt.W, H1 = rt.H;
    const pass1 = rt.cells.map((c) => !c.noPass && !c.isArrow);
    const from1 = rt.hero.loc.y * W1 + rt.hero.loc.x;
    pass1[from1] = true;
    const seen1 = new Set([from1]); const q1 = [from1];
    let pick1 = null;
    while (q1.length) {
      const cur = q1.shift();
      const x = cur % W1, y = (cur / W1) | 0;
      const tx = rt.bigW - 1 - x, ty = rt.bigH - 1 - y;
      if (tx >= 0 && ty >= 0 && tx < W1 && ty < H1) {
        const j = ty * W1 + tx;
        if (rt.cells[j].empty) { pick1 = cur; break; }
      }
      for (const [dx, dy] of DIRS) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W1 || ny >= H1) continue;
        const ni = ny * W1 + nx;
        if (seen1.has(ni) || !pass1[ni]) continue;
        seen1.add(ni); q1.push(ni);
      }
    }
    if (pick1 == null) { console.log("[stop] 没有可飞行位置"); break; }
    console.log(`[plan ${round + 1}] 飞行 -> 组件 c${chain[0].st.flyComp}`);
    const path1 = bfs(pass1, W1, H1, from1, pick1);
    if (path1) for (let i = 1; i < path1.length; i++) {
      const a = path1[i - 1], b2 = path1[i];
      const dd1 = b2 === a + 1 ? "right" : b2 === a - 1 ? "left" : b2 === a + W1 ? "down" : "up";
      await moveStep(page, dd1);
      await page.waitForTimeout(55);
    }
    const beforeFly = await dumpRT();
    await page.evaluate(() => { try { core.useItem("centerFly"); } catch (e) {} });
    await page.waitForTimeout(900);
    const afterFly = await dumpRT();
    console.log(`   -> fly (${beforeFly.hero.loc.x},${beforeFly.hero.loc.y}) → (${afterFly.hero.loc.x},${afterFly.hero.loc.y}) hp=${afterFly.hero.hp}`);
    continue;
  }
  // 空链 = boss 已经贴着可达区域，这一步就是打 boss
  const useBomb = !!(chain[0] && chain[0].st && chain[0].st.bombedNow);
  const first = chain.length ? model.blockers[chain[0].via] : model.blockers[model.blockerAt.get(bossCell)];
  const isBoss = first.cell === bossCell;
  console.log(`[plan ${round + 1}] hp=${rt.hero.hp} 模型终局=${res.best.finalHp} 下一步=${first.kind}:${first.id}(${first.x},${first.y})${isBoss ? " [BOSS]" : ""}`);

  // 走到它旁边
  const passGrid = rt.cells.map((c) => !c.noPass && !c.isArrow);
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
  } else if (useBomb) {
    console.log("   [BOMB] 模型要求用炸弹炸 " + first.id);
    await page.evaluate(({ W2, x, y }) => { try { core.useItem("bomb", x, y); } catch (e) {} }, { W2: W, x: first.x, y: first.y });
    await page.waitForTimeout(900);
  } else {
    await moveStep(page, dd);
    await settle(hpBefore);
  }
  let fin = await getState(page);
  if (isBoss || fin.win === false) {
    // 打完 boss 的 afterBattle 是异步的：多等一会儿再判定通关
    for (let i = 0; i < 20 && !fin.win && !fin.gameOver; i++) { await page.waitForTimeout(250); fin = await getState(page); }
  }
  console.log(`   -> hp=${fin.hp} atk=${fin.atk} def=${fin.def} k=${fin.yellowKey}/${fin.blueKey} pick=${fin.pickaxe}${fin.win ? " WIN" : ""}${fin.gameOver ? " DEAD" : ""}`);
  if (fin.win) { win = true; break; }
}

let fin0 = await getState(page);
// 打完 boss 的 afterBattle 是异步的：多等一会儿再判定
for (let i = 0; i < 24 && !fin0.win && !fin0.gameOver; i++) { await page.waitForTimeout(250); fin0 = await getState(page); }
const fin = fin0;
await page.screenshot({ path: path.join(WORK, `livemodel_${name}.png`) });
fs.writeFileSync(path.join(WORK, `livemodel_${name}.json`), JSON.stringify({ tower: name, win: !!fin.win, hp: fin.hp, atk: fin.atk, def: fin.def, keys: [fin.yellowKey, fin.blueKey] }, null, 1), "utf8");
console.log(`[done] win=${fin.win} hp=${fin.hp} atk=${fin.atk} def=${fin.def}`);
await browser.close();
