// 按 route_<tower>.json 顺序执行（静态塔用；敌人不追人时最稳）
// 用法: node exec_route.mjs <Tower>
import fs from "node:fs";
import path from "node:path";
import { launch, openTower, startGame, getState } from "./driver.mjs";
import { moveStep } from "./replay_lib.mjs";

const WORK = process.env.H5MOTA_WORK || ".";
const name = process.argv[2];
const LOGF = path.join(WORK, "exec_" + name + ".log");
// 单实例锁（同上）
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

const route = JSON.parse(fs.readFileSync(path.join(WORK, `route_${name}.json`), "utf8"));
const DIRS = [[1, 0, "right"], [-1, 0, "left"], [0, 1, "down"], [0, -1, "up"]];

const browser = await launch();
const { page } = await openTower(browser, name, { log: () => {} });
const st0 = await startGame(page, { log: () => {} });
console.log(`[start] hp=${st0.hp} atk=${st0.atk} def=${st0.def} pos=${st0.pos} 目标记录=${route.record} 模型=${route.modelHp}`);

const dump = () => page.evaluate(() => {
  const F = core.floors[core.status.floorId];
  const H = F.map.length, W = F.map[0].length;
  const cells = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const b = core.getBlock(x, y); const ev = b && b.event;
    cells.push({ x, y, id: ev ? ev.id : "", cls: ev ? ev.cls : "", noPass: core.noPass(x, y), isArrow: !!(ev && /^arrow/i.test(ev.id)), canBreak: !!(ev && ev.canBreak), empty: core.getBlockId ? (core.getBlockId(x, y) == null) : !ev, keys: ev && ev.doorInfo && ev.doorInfo.keys ? Object.keys(ev.doorInfo.keys) : null });
  }
  return { W, H, bigW: core.bigmap ? core.bigmap.width : W, bigH: core.bigmap ? core.bigmap.height : H, cells, hero: { x: core.getHeroLoc("x"), y: core.getHeroLoc("y"), hp: core.status.hero.hp, atk: core.status.hero.atk, def: core.status.hero.def }, win: !!core.status.gameOver && core.status.hero.hp > 0, over: !!core.status.gameOver, items: core.status.hero.items };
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
      if (prev.has(ni) || !pass[ni]) continue;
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

async function goToCell(target, allowTarget = false) {
  const d = await dump();
  const W = d.W, H = d.H;
  const pass = d.cells.map((c) => !c.noPass && !c.isArrow); // 箭头是一向的传送带，踩上去就走不回来
  const from = d.hero.y * W + d.hero.x;
  if (from < 0 || from >= pass.length) return false;
  pass[from] = true; // 英雄脚下永远可站
  pass[target] = true; // 目标格允许是箭头/门
  const p = bfs(pass, W, H, from, target);
  if (!p) {
    console.log(`   [dbg] 走不到 target=${target % W},${(target / W) | 0} from=${d.hero.x},${d.hero.y}`);
    return false;
  }
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1], b = p[i];
    const dir = b === a + 1 ? "right" : b === a - 1 ? "left" : b === a + W ? "down" : "up";
    await moveStep(page, dir);
    await page.waitForTimeout(55);
  }
  return true;
}

// 开局先把当前可达道具全捡掉（模型的"进入组件即拿到该组件全部道具"要靠这一步兜底）
async function pickupReachable() {
  for (let t = 0; t < 25; t++) {
    const d = await dump();
    const W = d.W, H = d.H;
    const pass = d.cells.map((c) => !c.noPass && !c.isArrow);
    const pos = d.hero.y * W + d.hero.x;
    if (pos < 0 || pos >= pass.length) return;
    pass[pos] = true;
    let bestPath = null;
    for (let i = 0; i < d.cells.length; i++) {
      if (d.cells[i].cls !== "items" || !pass[i]) continue;
      const p = bfs(pass, W, H, pos, i);
      if (p && (!bestPath || p.length < bestPath.length)) bestPath = p;
    }
    if (!bestPath || bestPath.length <= 1) return;
    for (let i = 1; i < bestPath.length; i++) {
      const a = bestPath[i - 1], b = bestPath[i];
      const dir = b === a + 1 ? "right" : b === a - 1 ? "left" : b === a + W ? "down" : "up";
      await moveStep(page, dir);
      await page.waitForTimeout(45);
    }
    const s = await getState(page);
    if (s.gameOver) return;
  }
}
await pickupReachable();
{
  const d = await dump();
  console.log(`[pickup] hp=${d.hero.hp} atk=${d.hero.atk} def=${d.hero.def} items=${JSON.stringify(d.items.keys || {})}${JSON.stringify(d.items.tools || {})}`);
}

// 先走到 boss 旁边，最后再打；这里按 route 顺序
for (const step of route.steps) {
  const d0 = await dump();
  if (d0.win || d0.over) break;
  // centerFly：走到"镜像格是空位"的格子上，再用道具
  if (step.kind === "fly") {
    const pass0 = d0.cells.map((c) => !c.noPass && !c.isArrow);
    const from0 = d0.hero.y * d0.W + d0.hero.x;
    pass0[from0] = true;
    // 找可达且镜像为空格的位置
    const seen0 = new Set([from0]); const q0 = [from0]; let pick = null;
    while (q0.length) {
      const cur = q0.shift();
      const x = cur % d0.W, y = (cur / d0.W) | 0;
      const tx = d0.bigW - 1 - x, ty = d0.bigH - 1 - y;
      if (tx >= 0 && ty >= 0 && tx < d0.W && ty < d0.H) {
        const j = ty * d0.W + tx;
        if (d0.cells[j].empty) { pick = cur; break; }
      }
      for (const [dx, dy] of DIRS) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= d0.W || ny >= d0.H) continue;
        const ni = ny * d0.W + nx;
        if (seen0.has(ni) || !pass0[ni]) continue;
        seen0.add(ni); q0.push(ni);
      }
    }
    if (pick == null) { console.log("[skip] 找不到可飞行的位置"); continue; }
    if (!(await goToCell(pick))) { console.log("[skip] 走不到飞行点"); continue; }
    const before = await dump();
    await page.evaluate(() => { try { core.useItem("centerFly"); } catch (e) {} });
    await page.waitForTimeout(900);
    const after = await dump();
    console.log(`  fly (${before.hero.x},${before.hero.y}) -> (${after.hero.x},${after.hero.y})`);
    continue;
  }
  const d = d0;
  const target = step.y * d.W + step.x;
  // 找一个可站的相邻格
  let stand = null;
  for (const [dx, dy] of DIRS) {
    const nx = step.x + dx, ny = step.y + dy;
    if (nx < 0 || ny < 0 || nx >= d.W || ny >= d.H) continue;
    const ni = ny * d.W + nx;
    if (d.cells[ni].noPass) continue;
    if (await goToCell(ni)) { stand = ni; break; }
  }
  if (stand == null) { console.log(`[skip] 走不到 ${step.id}(${step.x},${step.y})`); continue; }
  const d2 = await dump();
  const W = d2.W;
  const pos = d2.hero.y * W + d2.hero.x;
  const dir = target === pos + 1 ? "right" : target === pos - 1 ? "left" : target === pos + W ? "down" : "up";
  const hpBefore = d2.hero.hp;
  const cellNow = d2.cells[target];
  if (step.kind === "wall") {
    await page.evaluate((dd) => { core.setHeroLoc("direction", dd); core.drawHero(); }, dir);
    await page.waitForTimeout(120);
    await page.evaluate(() => { try { core.useItem("pickaxe"); } catch (e) {} });
    await page.waitForTimeout(650);
  } else if (step.bombed) {
    await page.evaluate(({ x, y }) => { try { core.useItem("bomb", x, y); } catch (e) {} }, { x: step.x, y: step.y });
    await page.waitForTimeout(900);
  } else {
    await moveStep(page, dir);
    await settle(hpBefore);
  }
  const fin = await getState(page);
  console.log(`  ${step.kind}:${step.id}(${step.x},${step.y}) -> hp=${fin.hp} atk=${fin.atk} def=${fin.def}${fin.gameOver ? (fin.win ? " WIN" : " DEAD") : ""}`);
  if (fin.gameOver) break;
}

// 最后打 boss
let d = await dump();
if (!d.over) {
  const bossCell = route.bossCell;
  const bx = bossCell % d.W, by = (bossCell / d.W) | 0;
  for (const [dx, dy] of DIRS) {
    const nx = bx + dx, ny = by + dy;
    if (nx < 0 || ny < 0 || nx >= d.W || ny >= d.H) continue;
    if (d.cells[ny * d.W + nx].noPass) continue;
    if (await goToCell(ny * d.W + nx)) break;
  }
  d = await dump();
  const pos = d.hero.y * d.W + d.hero.x;
  const dir = bossCell === pos + 1 ? "right" : bossCell === pos - 1 ? "left" : bossCell === pos + d.W ? "down" : "up";
  const hpB = d.hero.hp;
  await moveStep(page, dir);
  await settle(hpB);
  for (let i = 0; i < 20; i++) { const s = await getState(page); if (s.gameOver) break; await page.waitForTimeout(250); }
  const fin = await getState(page);
  console.log(`[BOSS] hp ${hpB} -> ${fin.hp} atk=${fin.atk} def=${fin.def}${fin.gameOver ? (fin.win ? " WIN" : " DEAD") : ""}`);
}

const fin = await getState(page);
await page.screenshot({ path: path.join(WORK, `exec_${name}.png`) });
fs.writeFileSync(path.join(WORK, `exec_${name}.json`), JSON.stringify({ tower: name, record: route.record, modelHp: route.modelHp, win: !!fin.win, gameOver: !!fin.gameOver, hp: fin.hp, atk: fin.atk, def: fin.def, ts: new Date().toISOString() }, null, 1), "utf8");
console.log(`[done] win=${fin.win} gameOver=${fin.gameOver} hp=${fin.hp}`);
await browser.close();
