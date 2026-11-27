// 引擎内闭环贪心：不用静态模型，每一步都读引擎真实状态，边走边收集、边打边判断
// 用法: node live_plan.mjs <Tower> <bossX> <bossY>
import fs from "node:fs";
import path from "node:path";
import { launch, openTower, startGame, getState } from "./driver.mjs";
import { moveStep } from "./replay_lib.mjs";

const WORK = process.env.H5MOTA_WORK || ".";
const name = process.argv[2];
const bx = Number(process.argv[3]), by = Number(process.argv[4]);
const LOGF = path.join(WORK, "live_" + name + ".log");
fs.writeFileSync(LOGF, "", "utf8");
const cLog = console.log;
console.log = (...a) => { const l = a.join(" "); cLog(l); fs.appendFileSync(LOGF, l + "\n", "utf8"); };

const browser = await launch();
const { page } = await openTower(browser, name, { log: () => {} });
const st0 = await startGame(page, { log: () => {} });
console.log(`[start] pos=${st0.pos} hp=${st0.hp} atk=${st0.atk} def=${st0.def} k=${st0.yellowKey}/${st0.blueKey} pick=${st0.pickaxe} boss=(${bx},${by})`);

const W = await page.evaluate(() => core.floors[core.status.floorId].map[0].length);
const H = await page.evaluate(() => core.floors[core.status.floorId].map.length);
const DIRS = [[1, 0, "right"], [-1, 0, "left"], [0, 1, "down"], [0, -1, "up"]];

const world = () => page.evaluate(({ W, H }) => {
  const cells = new Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const b = core.getBlock(x, y);
    const ev = b && b.event;
    cells[y * W + x] = {
      id: ev ? ev.id : "",
      cls: ev ? ev.cls : "",
      pass: !core.noPass(x, y),
      isItem: !!ev && ev.cls === "items",
      isEnemy: !!ev && (ev.cls === "enemys" || ev.cls === "enemy48"),
      keys: ev && ev.doorInfo && ev.doorInfo.keys ? Object.keys(ev.doorInfo.keys) : null,
      isBreak: !!(ev && ev.canBreak),
    };
  }
  return { cells, hero: { x: core.getHeroLoc("x"), y: core.getHeroLoc("y"), hp: core.status.hero.hp, atk: core.status.hero.atk, def: core.status.hero.def }, keys: core.status.hero.items.keys, tools: core.status.hero.items.tools, win: !!core.status.win, over: !!core.status.gameOver };
}, { W, H });

const dmgOf = (cellIdx) => page.evaluate(({ W, i }) => {
  const x = i % W, y = (i / W) | 0;
  const b = core.getBlock(x, y);
  if (!b || !b.event) return null;
  try { return core.enemys.getDamage(b.event.id); } catch (e) { return null; }
}, { W, i: cellIdx });

function bfs(pass, from, to) {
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

async function walkToCell(target, w) {
  const hero = w.hero;
  const from = hero.y * W + hero.x;
  const path = bfs(w.cells.map((c) => c.pass), from, target);
  if (!path) return false;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b2 = path[i];
    const d = b2 === a + 1 ? "right" : b2 === a - 1 ? "left" : b2 === a + W ? "down" : "up";
    await moveStep(page, d);
    await page.waitForTimeout(40);
  }
  return true;
}

async function pickupAll() {
  for (let round = 0; round < 30; round++) {
    const w = await world();
    const hero = w.hero.y * W + w.hero.x;
    const items = [];
    for (let i = 0; i < w.cells.length; i++) if (w.cells[i].isItem && w.cells[i].pass) items.push(i);
    if (!items.length) return;
    // 逐个走过去捡（从近到远）
    const reach = items.filter((i) => bfs(w.cells.map((c) => c.pass), hero, i));
    if (!reach.length) return;
    reach.sort((a, b2) => (Math.abs((a % W) - w.hero.x) + Math.abs(((a / W) | 0) - w.hero.y)) - (Math.abs((b2 % W) - w.hero.x) + Math.abs(((b2 / W) | 0) - w.hero.y)));
    let moved = false;
    for (const it of reach.slice(0, 1)) {
      if (await walkToCell(it, w)) moved = true;
    }
    const w2 = await world();
    if (w2.win || w2.over) return;
    if (!moved) return;
  }
}

let win = false;
for (let step = 0; step < 150 && !win; step++) {
  await pickupAll();
  let w = await world();
  if (w.win) { win = true; break; }
  const hero = w.hero;
  const pos = hero.y * W + hero.x;
  // 前沿：贴着可走区域的 blocker
  const passGrid = w.cells.map((c) => c.pass);
  const reach = new Set([pos]);
  const q = [pos];
  while (q.length) {
    const cur = q.shift();
    const x = cur % W, y = (cur / W) | 0;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const ni = ny * W + nx;
      if (reach.has(ni) || !passGrid[ni]) continue;
      reach.add(ni); q.push(ni);
    }
  }
  const frontier = new Set();
  for (const c of reach) {
    const x = c % W, y = (c / W) | 0;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const ni = ny * W + nx;
      if (!passGrid[ni]) frontier.add(ni);
    }
  }
  // boss 优先
  const bossIdx = by * W + bx;
  if (frontier.has(bossIdx)) {
    const d = await dmgOf(bossIdx);
    if (d != null && d < hero.hp) {
      const ok = await walkToCell(pos, w) && true;
      // 走到 boss 旁边并撞进去
      const path = bfs(passGrid, pos, bossIdx);
      const stand = path ? path[path.length - 2] : null;
      if (stand != null) {
        await walkToCell(stand, await world());
        const ww = await world();
        const p2 = (ww.hero.y * W + ww.hero.x);
        const dd = bossIdx === p2 + 1 ? "right" : bossIdx === p2 - 1 ? "left" : bossIdx === p2 + W ? "down" : "up";
        const hpBefore = ww.hero.hp;
        await moveStep(page, dd);
        for (let i = 0; i < 30; i++) { const s2 = await getState(page); if (s2.win || s2.gameOver || s2.hp !== hpBefore) break; await page.keyboard.press("Enter"); await page.waitForTimeout(160); }
        const fin = await getState(page);
        console.log(`[BOSS] hp ${hpBefore}→${fin.hp} win=${fin.win}`);
        if (fin.win) { win = true; break; }
      }
    }
  }
  // 区域收益：把某格当成已开，看能新开多少格 / 捡到多少道具
  const regionOf = (extra) => {
    const pass2 = passGrid.slice();
    if (extra != null) pass2[extra] = true;
    const seen = new Set([pos]);
    const q = [pos];
    let items = 0;
    while (q.length) {
      const cur = q.shift();
      const x = cur % W, y = (cur / W) | 0;
      for (const [dx, dy] of DIRS) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const ni = ny * W + nx;
        if (seen.has(ni) || !pass2[ni]) continue;
        seen.add(ni); q.push(ni);
        if (w.cells[ni].isItem) items++;
      }
    }
    return { cells: seen.size, items };
  };
  const base = regionOf(null);
  const cands = [];
  for (const fi of frontier) {
    const c = w.cells[fi];
    let kind = null, cost = 0;
    if (c.isEnemy) {
      const d = await dmgOf(fi);
      if (d == null || d >= hero.hp) continue;
      kind = "enemy"; cost = d;
    } else if (c.isBreak) {
      const picks = (w.tools && (w.tools.pickaxe || w.tools.pick)) || 0;
      if (picks <= 0) continue;
      kind = "wall";
    } else if (c.keys && c.keys.length) {
      const kk = c.keys[0];
      if (((w.keys && (w.keys[kk] || 0)) || 0) <= 0) continue;
      kind = "door";
    } else continue;
    const g = regionOf(fi);
    const gainItems = g.items - base.items;
    const gainCells = g.cells - base.cells;
    const score = gainItems * 5 + gainCells * 0.5 - cost;
    cands.push({ idx: fi, kind, id: c.id, cost, gainCells, gainItems, score });
  }
  if (!cands.length) {
    // 还有炸弹就炸开一道口子（引擎的 useItem 需要先站到旁边）
    const bombs = (w.tools && w.tools.bomb) || 0;
    if (bombs > 0) {
      const enemies = [...frontier].filter((fi) => w.cells[fi].isEnemy);
      if (enemies.length) {
        const tgt = enemies[0];
        const path = bfs(passGrid, pos, tgt);
        const stand = path ? path[path.length - 2] : null;
        if (stand != null) {
          await walkToCell(stand, await world());
          const w3 = await world();
          const hpB = w3.hero.hp;
          try {
            await page.evaluate(({ W2, t }) => {
              const x = t % W2, y = (t / W2) | 0;
              try { return String(core.useItem("bomb", x, y)); } catch (e) { return "ERR " + e; }
            }, { W2: W, t: tgt });
          } catch (e) { console.log("[BOMB ERR] " + e.message); }
          await page.waitForTimeout(1200);
          const fin2 = await getState(page);
          console.log("[BOMB] " + (tgt % W) + "," + ((tgt / W) | 0) + " hp " + hpB + "→" + fin2.hp);
          if (fin2.win) { win = true; break; }
          continue;
        }
      }
    }
    console.log("[STOP] 前沿没有能打/能开的东西"); break;
  }
  cands.sort((a, b2) => b2.score - a.score);
  const act = cands[0];
  // 走到它旁边
  const path = bfs(passGrid, pos, act.idx);
  const stand = path ? path[path.length - 2] : null;
  if (stand == null) { console.log(`[STOP] ${act.id} 走不到旁边`); break; }
  await walkToCell(stand, await world());
  const w2 = await world();
  const p2 = w2.hero.y * W + w2.hero.x;
  const dd = act.idx === p2 + 1 ? "right" : act.idx === p2 - 1 ? "left" : act.idx === p2 + W ? "down" : "up";
  const hpBefore = w2.hero.hp;
  if (act.kind === "wall") {
    // 破墙镐是"使用道具"，不是走过去：面向墙 -> core.useItem('pickaxe')
    await page.evaluate((dir) => { core.setHeroLoc("direction", dir); core.drawHero(); }, dd);
    await page.waitForTimeout(120);
    await page.evaluate(() => { try { core.useItem("pickaxe"); } catch (e) {} });
    await page.waitForTimeout(700);
  } else {
    await moveStep(page, dd);
  }
  for (let i = 0; i < 30; i++) { const s2 = await getState(page); if (s2.win || s2.gameOver || s2.hp !== hpBefore) break; await page.keyboard.press("Enter"); await page.waitForTimeout(160); }
  const fin = await getState(page);
  const after = await world();
  // 破墙：英雄不会移动，判据是"墙没了"
  const at = act.kind === "wall" ? !!after.cells[act.idx].pass : after.hero.y * W + after.hero.x === act.idx;
  console.log(`[ACT] ${act.kind}:${act.id}(${act.idx % W},${(act.idx / W) | 0}) hp ${hpBefore}→${fin.hp} atk=${fin.atk} def=${fin.def} ${at ? "ok" : "FAIL"}${fin.win ? " WIN" : ""}`);
  if (fin.win) { win = true; break; }
  if (!at) { console.log("[STOP] 动作没生效（引擎拒绝）"); break; }
}

const fin = await getState(page);
await page.screenshot({ path: path.join(WORK, `live_${name}.png`) });
fs.writeFileSync(path.join(WORK, `live_${name}.json`), JSON.stringify({ tower: name, win: !!fin.win, hp: fin.hp, atk: fin.atk, def: fin.def, done: true }, null, 1), "utf8");
console.log(`[done] win=${fin.win} hp=${fin.hp}`);
await browser.close();
