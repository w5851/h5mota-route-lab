// 引擎逐步回放：把搜索出的 blocker 序列变成真实按键，逐步核对状态
import fs from "node:fs";
import path from "node:path";
import { launch, openTower, startGame, getState } from "./driver.mjs";

const WORK = process.env.H5MOTA_WORK || ".";
const DIRS = [[1, 0, "right"], [-1, 0, "left"], [0, 1, "down"], [0, -1, "up"]];

export async function waitIdle(page, timeoutMs = 8000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const busy = await page.evaluate(() => core.status.heroMoving != 0 || core.status.lockControl);
    if (!busy) return true;
    await page.waitForTimeout(40);
  }
  return false;
}

async function tryStep(page, dir) {
  await waitIdle(page);
  const before = await page.evaluate(() => core.getHeroLoc("x") + "," + core.getHeroLoc("y"));
  await page.evaluate((d) => new Promise((resolve) => {
    try { core.control.moveHero(d, () => resolve()); } catch (e) { resolve(); }
    setTimeout(resolve, 4000);
  }), dir);
  const t0 = Date.now();
  let pos = before, stable = 0, lastSig = null, pressed = 0;
  while (Date.now() - t0 < 12000) {
    const st = await page.evaluate(() => ({
      pos: core.getHeroLoc("x") + "," + core.getHeroLoc("y"),
      hp: core.status.hero ? core.status.hero.hp : null,
      atk: core.status.hero ? core.status.hero.atk : null,
      moving: core.status.heroMoving,
      lock: core.status.lockControl,
      evId: core.status.event ? core.status.event.id : null,
      over: !!core.status.gameOver || !!core.status.win,
    }));
    pos = st.pos;
    if (st.over) return { pos, changed: pos !== before, win: true };
    // 战斗/事件是异步的：事件队列非空时要推进（Enter），否则掉血会拖到下一步才结算
    if (st.evId != null && pressed < 12) {
      await page.keyboard.press("Enter");
      pressed++;
      await page.waitForTimeout(220);
      continue;
    }
    const sig = `${st.pos}|${st.hp}|${st.atk}|${st.moving}|${st.lock}|${st.evId}`;
    if (sig === lastSig && st.moving == 0 && !st.lock) stable++;
    else stable = 0;
    lastSig = sig;
    if (stable >= 3 && pos !== before) return { pos, changed: true };
    await page.waitForTimeout(90);
  }
  return { pos, changed: pos !== before };
}

export async function moveStep(page, dir) {
  let last = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    last = await tryStep(page, dir);
    if (last.changed || last.win) return last;
    // 引擎可能因为上一帧还在移动而忽略了这次输入，稍等重试
    await page.waitForTimeout(200);
  }
  return { ...last, blocked: true };
}

export function bfsPath(model, from, to, walkable) {
  const W = model.W, H = model.H;
  const prev = new Map();
  const q = [from];
  prev.set(from, null);
  while (q.length) {
    const cur = q.shift();
    if (cur === to) break;
    const x = cur % W, y = (cur / W) | 0;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const ni = ny * W + nx;
      if (prev.has(ni)) continue;
      if (!walkable.has(ni) && ni !== to) continue;
      prev.set(ni, cur);
      q.push(ni);
    }
  }
  if (!prev.has(to)) return null;
  const path = [];
  let cur = to;
  while (cur != null) { path.push(cur); cur = prev.get(cur); }
  return path.reverse();
}

export function dirOf(a, b, W) {
  const ax = a % W, ay = (a / W) | 0, bx = b % W, by = (b / W) | 0;
  if (bx === ax + 1) return "right";
  if (bx === ax - 1) return "left";
  if (by === ay + 1) return "down";
  if (by === ay - 1) return "up";
  return null;
}

// 回放：route.steps 是顺序支付的 blocker 列表
export async function replayRoute({ name, routePath, log = console.log, maxMoves = 4000 }) {
  const route = JSON.parse(fs.readFileSync(routePath, "utf8"));
  const browser = await launch();
  const trace = [];
  try {
    const { page } = await openTower(browser, name, { log });
    const st0 = await startGame(page, { log });
    log("start state " + JSON.stringify(st0));
    const W = 13; // 由调用方保证；实际从模型拿
    return { browser, page, st0, route, trace };
  } catch (e) {
    await browser.close();
    throw e;
  }
}
