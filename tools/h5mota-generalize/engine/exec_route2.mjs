// 路线驱动 + 失败重规划的混合执行器
// 用法: node exec_route2.mjs <Tower> <bossX> <bossY>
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
const LOGF = path.join(WORK, "exec2_" + name + ".log");
fs.writeFileSync(LOGF, "", "utf8");
const cLog = console.log;
console.log = (...a) => { const l = a.join(" "); cLog(l); fs.appendFileSync(LOGF, l + "\n", "utf8"); };

const LOCK = path.join(WORK, `lock2_${name}.pid`);
if (fs.existsSync(LOCK)) {
  const pid = Number(fs.readFileSync(LOCK, "utf8")) || 0;
  let alive = false;
  try { process.kill(pid, 0); alive = true; } catch (e) { alive = false; }
  if (alive) { console.log(`[abort] 已有进程 pid=${pid}`); process.exit(1); }
}
fs.writeFileSync(LOCK, String(process.pid), "utf8");
process.on("exit", () => { try { fs.unlinkSync(LOCK); } catch (e) {} });

const DIRS = [[1, 0, "right"], [-1, 0, "left"], [0, 1, "down"], [0, -1, "up"]];
const browser = await launch();
const { page } = await openTower(browser, name, { log: () => {} });
const st0 = await startGame(page, { log: () => {} });
console.log(`[start] hp=${st0.hp} atk=${st0.atk} def=${st0.def} pos=${st0.pos} boss=(${bx},${by})`);

const dump = () => page.evaluate(() => {
  const F = core.floors[core.status.floorId];
  const H = F.map.length, W = F.map[0].length;
  const cells = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const b = core.getBlock(x, y); const ev = b && b.event;
    cells.push({
      x, y, id: ev ? ev.id : "", cls: ev ? ev.cls : "", noPass: core.noPass(x, y),
      canBreak: !!(ev && ev.canBreak), isArrow: !!(ev && /^arrow/i.test(ev.id)),
      empty: core.getBlockId ? (core.getBlockId(x, y) == null) : !ev,
      keys: ev && ev.doorInfo && ev.doorInfo.keys ? Object.keys(ev.doorInfo.keys) : null,
    });
  }
  const itemEffects = {};
  for (const [iid, it] of Object.entries(core.material.items || {})) if (it && it.itemEffect) itemEffects[iid] = String(it.itemEffect);
  return {
    floorId: core.status.floorId, W, H, cells, itemEffects,
    bigW: core.bigmap ? core.bigmap.width : W, bigH: core.bigmap ? core.bigmap.height : H,
    ratio: core.status.thisMap ? core.status.thisMap.ratio : 1, values: core.values || {},
    hero: { hp: core.status.hero.hp, atk: core.status.hero.atk, def: core.status.hero.def, mdef: core.status.hero.mdef || 0, loc: { x: core.getHeroLoc("x"), y: core.getHeroLoc("y") } },
    items: { keys: core.status.hero.items.keys || {}, tools: core.status.hero.items.tools || {}, constants: core.status.hero.items.constants || {} },
    win: !!core.status.win || (!!core.status.gameOver && core.status.hero.hp > 0), over: !!core.status.gameOver,
  };
});

function bfs(pass, W, H, from, to) {
  const prev = new Map([[from, null]]); const q = [from];
  while (q.length) {
    const cur = q.shift(); if (cur === to) break;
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
    const s = await getState(page);
    if (s.win || s.gameOver) return s;
    if (s.hp !== hpBefore) { await page.waitForTimeout(220); return getState(page); }
    await page.keyboard.press("Enter");
    await page.waitForTimeout(150);
  }
  return getState(page);
}

function passOf(d, avoidArrow = true) {
  const pass = d.cells.map((c) => !c.noPass && (!avoidArrow || !c.isArrow));
  const from = d.hero.loc.y * d.W + d.hero.loc.x;
  if (from >= 0 && from < pass.length) pass[from] = true;
  return { pass, from };
}

async function walkPath(p) {
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1], b = p[i];
    const dir = b === a + 1 ? "right" : b === a - 1 ? "left" : b === a + 1 * 0 + (p[i] - p[i - 1] === 0 ? 0 : 0) ? "right" : "up";
    const d2 = b - a === 1 ? "right" : b - a === -1 ? "left" : b - a === dW ? "down" : "up";
    await moveStep(page, d2);
    await page.waitForTimeout(50);
  }
}

let dW = 0;
async function walkTo(target, d) {
  const { pass, from } = passOf(d);
  const p = bfs(pass, d.W, d.H, from, target);
  if (!p) return false;
  dW = d.W;
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1], b = p[i];
    const dir = b - a === 1 ? "right" : b - a === -1 ? "left" : b - a === d.W ? "down" : "up";
    await moveStep(page, dir);
    await page.waitForTimeout(50);
  }
  return true;
}

// 开局：只捡起始组件里的道具（模型假设"进入组件即拿到全部道具"）
async function pickupStartComp() {
  const d0 = await dump();
  const m0 = buildModel(name, { runtimeDump: d0 });
  const allowed = new Set((m0.compItems[m0.startComp] || []).map((it) => it.cell));
  for (let t = 0; t < 25; t++) {
    const d = await dump();
    const { pass, from } = passOf(d);
    let bestPath = null;
    for (let i = 0; i < d.cells.length; i++) {
      if (d.cells[i].cls !== "items" || !pass[i] || !allowed.has(i)) continue;
      const p = bfs(pass, d.W, d.H, from, i);
      if (p && (!bestPath || p.length < bestPath.length)) bestPath = p;
    }
    if (!bestPath || bestPath.length <= 1) return;
    for (let i = 1; i < bestPath.length; i++) {
      const a = bestPath[i - 1], b = bestPath[i];
      const dir = b - a === 1 ? "right" : b - a === -1 ? "left" : b - a === d.W ? "down" : "up";
      await moveStep(page, dir);
      await page.waitForTimeout(45);
    }
    const s = await getState(page);
    if (s.gameOver) return;
  }
}

async function grabFly() {
  for (let t = 0; t < 6; t++) {
    const d = await dump();
    const have = (d.items.tools && d.items.tools.centerFly) || 0;
    if (have > 0) return true;
    const { pass, from } = passOf(d);
    let bestPath = null;
    for (let i = 0; i < d.cells.length; i++) {
      if (d.cells[i].id !== "centerFly" || d.cells[i].cls !== "items" || !pass[i]) continue;
      const p = bfs(pass, d.W, d.H, from, i);
      if (p && (!bestPath || p.length < bestPath.length)) bestPath = p;
    }
    if (!bestPath) return false;
    for (let i = 1; i < bestPath.length; i++) {
      const a = bestPath[i - 1], b = bestPath[i];
      const dir = b - a === 1 ? "right" : b - a === -1 ? "left" : b - a === d.W ? "down" : "up";
      await moveStep(page, dir);
      await page.waitForTimeout(45);
    }
  }
  const d = await dump();
  return ((d.items.tools && d.items.tools.centerFly) || 0) > 0;
}

async function doFly() {
  const ok = await grabFly();
  if (!ok) { console.log("  [fly] 没有飞行器"); return false; }
  const d = await dump();
  const { pass, from } = passOf(d);
  const seen = new Set([from]); const q = [from];
  let pick = null;
  while (q.length) {
    const cur = q.shift();
    const x = cur % d.W, y = (cur / d.W) | 0;
    const tx = d.bigW - 1 - x, ty = d.bigH - 1 - y;
    if (tx >= 0 && ty >= 0 && tx < d.W && ty < d.H && d.cells[ty * d.W + tx].empty) { pick = cur; break; }
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= d.W || ny >= d.H) continue;
      const ni = ny * d.W + nx;
      if (seen.has(ni) || !pass[ni]) continue;
      seen.add(ni); q.push(ni);
    }
  }
  if (pick == null) { console.log("  [fly] 没有可用落点"); return false; }
  if (!(await walkTo(pick, d))) return false;
  const before = await dump();
  await page.evaluate(() => { try { core.useItem("centerFly"); } catch (e) {} });
  await page.waitForTimeout(900);
  const after = await dump();
  console.log(`  fly (${before.hero.loc.x},${before.hero.loc.y}) → (${after.hero.loc.x},${after.hero.loc.y}) hp=${after.hero.hp}`);
  return after.hero.loc.x !== before.hero.loc.x || after.hero.loc.y !== before.hero.loc.y;
}

const bossCellOf = (W) => by * W + bx;

async function planFrom(d) {
  const model = buildModel(name, { runtimeDump: d });
  const bc = bossCellOf(model.W);
  if (model.blockerAt.get(bc) == null) return null;
  const res = astarRoute(model, { bossCell: bc, maxPops: 1500000, deadlineMs: Number(process.env.PLAN_MS || 20000), log: () => {} });
  if (!res.best) return null;
  const chain = reconstructPath(res.best);
  const steps = chain.map((c) => {
    if (c.via === -1) return { kind: "fly" };
    const b = model.blockers[c.via];
    return { x: b.x, y: b.y, kind: b.kind, id: b.id, bombed: !!(c.st && c.st.bombedNow) };
  });
  return { steps, modelHp: res.best.finalHp, model };
}

// 走完一步就把"当前可达的道具"捡掉：模型假设"进入组件即拿到该组件道具"，
// 执行器必须真的把这些道具吃到嘴里，否则账目会越差越多。
async function lootReachable(maxItems = 6) {
  for (let t = 0; t < maxItems; t++) {
    const d = await dump();
    if (d.over) return;
    const { pass, from } = passOf(d);
    let bestPath = null;
    for (let i = 0; i < d.cells.length; i++) {
      if (d.cells[i].cls !== "items" || !pass[i]) continue;
      const p = bfs(pass, d.W, d.H, from, i);
      if (p && (!bestPath || p.length < bestPath.length)) bestPath = p;
    }
    if (!bestPath || bestPath.length <= 1) return;
    for (let i = 1; i < bestPath.length; i++) {
      const a = bestPath[i - 1], b = bestPath[i];
      const dir = b - a === 1 ? "right" : b - a === -1 ? "left" : b - a === d.W ? "down" : "up";
      await moveStep(page, dir);
      await page.waitForTimeout(45);
    }
  }
}

// 默认不提前全捡：模型按"进入组件即拿到该组件全部道具"记账，提前捡会让账目对不上
if (process.env.NO_PICKUP === "1") console.log("[skip] NO_PICKUP=1，不提前拾取");
else await pickupStartComp();
let d = await dump();
console.log(`[pickup] hp=${d.hero.hp} atk=${d.hero.atk} def=${d.hero.def} tools=${JSON.stringify(d.items.tools)}`);

let plan = await planFrom(d);
if (!plan) { console.log("[stop] 起点无解"); await browser.close(); process.exit(0); }
console.log(`[plan] 模型终局=${plan.modelHp} 步数=${plan.steps.length}`);

let idx = 0, replans = 0, guard = 0;
while (guard++ < 60) {
  const cur = await dump();
  if (cur.win) { console.log("[WIN]"); break; }
  if (cur.over) { console.log("[DEAD]"); break; }
  if (idx >= plan.steps.length) {
    // 计划走完：直接打 boss
    const bc = bossCellOf(cur.W);
    const bxx = bc % cur.W, byy = (bc / cur.W) | 0;
    let ok = false;
    for (const [dx, dy] of DIRS) {
      const nx = bxx + dx, ny = byy + dy;
      if (nx < 0 || ny < 0 || nx >= cur.W || ny >= cur.H) continue;
      if (cur.cells[ny * cur.W + nx].noPass) continue;
      if (await walkTo(ny * cur.W + nx, await dump())) { ok = true; break; }
    }
    if (!ok) { console.log("[stop] 走不到 boss 旁"); break; }
    const d3 = await dump();
    const pos = d3.hero.loc.y * d3.W + d3.hero.loc.x;
    const dir = bc === pos + 1 ? "right" : bc === pos - 1 ? "left" : bc === pos + d3.W ? "down" : "up";
    const hpB = d3.hero.hp;
    await moveStep(page, dir);
    await settle(hpB);
    for (let i = 0; i < 20; i++) { const s = await getState(page); if (s.gameOver) break; await page.waitForTimeout(250); }
    const fin = await getState(page);
    console.log(`[BOSS] hp ${hpB} -> ${fin.hp} atk=${fin.atk} def=${fin.def}${fin.gameOver ? (fin.win ? " WIN" : " DEAD") : ""}`);
    break;
  }
  const step = plan.steps[idx];
  if (step.kind === "fly") {
    const okFly = await doFly();
    if (okFly) { idx++; continue; }
    // 飞不了 -> 重规划
  } else {
    // 走到它旁边
    let standOk = false;
    for (const [dx, dy] of DIRS) {
      const nx = step.x + dx, ny = step.y + dy;
      if (nx < 0 || ny < 0 || nx >= cur.W || ny >= cur.H) continue;
      if (cur.cells[ny * cur.W + nx].noPass) continue;
      if (await walkTo(ny * cur.W + nx, await dump())) { standOk = true; break; }
    }
    if (standOk) {
      const d2 = await dump();
      const target = step.y * d2.W + step.x;
      const pos = d2.hero.loc.y * d2.W + d2.hero.loc.x;
      const dir = target === pos + 1 ? "right" : target === pos - 1 ? "left" : target === pos + d2.W ? "down" : "up";
      const hpB = d2.hero.hp;
      if (step.kind === "wall") {
        await page.evaluate((dd) => { core.setHeroLoc("direction", dd); core.drawHero(); }, dir);
        await page.waitForTimeout(120);
        await page.evaluate(() => { try { core.useItem("pickaxe"); } catch (e) {} });
        await page.waitForTimeout(600);
      } else if (step.bombed) {
        await page.evaluate(({ x, y }) => { try { core.useItem("bomb", x, y); } catch (e) {} }, { x: step.x, y: step.y });
        await page.waitForTimeout(900);
      } else {
        await moveStep(page, dir);
        await settle(hpB);
      }
      const fin = await getState(page);
      console.log(`  ${step.kind}:${step.id}(${step.x},${step.y}) -> hp=${fin.hp} atk=${fin.atk} def=${fin.def}${fin.gameOver ? (fin.win ? " WIN" : " DEAD") : ""}`);
      idx++;
      await lootReachable(4); // 走完一步就把可达道具吃掉，跟模型的"进入组件即拿到"对齐
      continue;
    }
  }
  // 失败 -> 重规划
  if (++replans > 15) { console.log("[stop] 重规划太多次"); break; }
  const dd = await dump();
  const np = await planFrom(dd);
  if (!np) { console.log(`[stop] 重规划无解 (hp=${dd.hero.hp})`); break; }
  console.log(`[replan ${replans}] 模型终局=${np.modelHp} 步数=${np.steps.length}`);
  plan = np; idx = 0;
}

const fin = await getState(page);
await page.screenshot({ path: path.join(WORK, `exec2_${name}.png`) });
fs.writeFileSync(path.join(WORK, `exec2_${name}.json`), JSON.stringify({ tower: name, win: !!fin.win, gameOver: !!fin.gameOver, hp: fin.hp, atk: fin.atk, def: fin.def, ts: new Date().toISOString() }, null, 1), "utf8");
console.log(`[done] win=${fin.win} gameOver=${fin.gameOver} hp=${fin.hp}`);
await browser.close();
