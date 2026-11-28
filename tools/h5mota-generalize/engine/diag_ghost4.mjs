// 诊断：GhostTower4 前两步（红史莱姆 -> 那个"幽灵怪"）的详细状态
import fs from "node:fs";
import path from "node:path";
import { launch, openTower, startGame, getState } from "./driver.mjs";
import { moveStep } from "./replay_lib.mjs";

const WORK = process.env.H5MOTA_WORK || ".";
const DIRS = [[1, 0, "right"], [-1, 0, "left"], [0, 1, "down"], [0, -1, "up"]];
const browser = await launch();
const { page } = await openTower(browser, "GhostTower4", { log: () => {} });
await startGame(page, { log: () => {} });

const peek = (x, y) => page.evaluate(({ x, y }) => {
  const b = core.getBlock(x, y); const ev = b && b.event;
  return { id: ev ? ev.id : "", cls: ev ? ev.cls : "", noPass: core.noPass(x, y), hero: [core.getHeroLoc("x"), core.getHeroLoc("y")], hp: core.status.hero.hp };
}, { x, y });

const grid = () => page.evaluate(() => {
  const F = core.floors[core.status.floorId]; const H = F.map.length, W = F.map[0].length;
  const cells = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const b = core.getBlock(x, y); const ev = b && b.event;
    cells.push({ x, y, id: ev ? ev.id : "", cls: ev ? ev.cls : "", noPass: core.noPass(x, y) });
  }
  return { W, H, cells, hero: [core.getHeroLoc("x"), core.getHeroLoc("y")], hp: core.status.hero.hp };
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
      if (prev.has(ni) || (!pass[ni] && ni !== to)) continue;
      prev.set(ni, cur); q.push(ni);
    }
  }
  if (!prev.has(to)) return null;
  const p = []; let c = to; while (c != null) { p.push(c); c = prev.get(c); } return p.reverse();
}

async function walkTo(tx, ty) {
  const g = await grid();
  const pass = g.cells.map((c) => !c.noPass);
  const from = g.hero[1] * g.W + g.hero[0];
  const p = bfs(pass, g.W, g.H, from, ty * g.W + tx);
  if (!p) return false;
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1], b = p[i];
    const dir = b - a === 1 ? "right" : b - a === -1 ? "left" : b - a === g.W ? "down" : "up";
    await moveStep(page, dir);
    await page.waitForTimeout(60);
  }
  return true;
}

// 观察 E369 是否在移动：记录它的位置随时间变化
const count369 = async () => (await grid()).cells.filter((c) => c.id === "E369").map((c) => `${c.x},${c.y}`).join(" ");
console.log("[t0] E369 位置:", await count369());
await page.waitForTimeout(1500);
console.log("[t1] E369 位置:", await count369());

// 走一步看它是否跟着动
const g0 = await grid();
const target = g0.cells.find((c) => c.id === "redSlime");
console.log("redSlime at", target.x, target.y);
for (const [dx, dy] of DIRS) {
  if (await walkTo(target.x + dx, target.y + dy)) break;
}
console.log("[after walk] hero", JSON.stringify((await peek(target.x, target.y)).hero), "E369:", await count369());
await moveStep(page, "up");
await page.waitForTimeout(1200);
console.log("[after battle] hero", JSON.stringify((await peek(target.x, target.y)).hero), "hp", (await getState(page)).hp, "E369:", await count369());
await page.waitForTimeout(1500);
console.log("[t+1.5s] E369:", await count369());
await page.screenshot({ path: path.join(WORK, "diag_ghost4.png") });
await browser.close();
