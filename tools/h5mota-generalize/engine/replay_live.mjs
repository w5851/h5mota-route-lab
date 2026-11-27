// 闭环回放：每一步都用引擎真实可走性 BFS 导航，不依赖模型的可走区域
// 用法: node replay_live.mjs <Tower> [out.json]
import fs from "node:fs";
import path from "node:path";
import { launch, openTower, startGame, getState } from "./driver.mjs";
import { moveStep } from "./replay_lib.mjs";

const WORK = process.env.H5MOTA_WORK || ".";
const LIB = new URL("../lib/", import.meta.url).href;
const { buildModel } = await import(LIB + "model.mjs");

const name = process.argv[2];
const outPath = process.argv[3] || path.join(WORK, `evidence_${name}.json`);
const route = JSON.parse(fs.readFileSync(path.join(WORK, `route_${name}.json`), "utf8"));
const model = buildModel(name);
const W = model.W, H = model.H;
const DIRS = [[1, 0, "right"], [-1, 0, "left"], [0, 1, "down"], [0, -1, "up"]];

const browser = await launch();
const { page } = await openTower(browser, name, { log: (s) => console.log("[engine] " + s) });
const st0 = await startGame(page, { log: (s) => console.log("[engine] " + s) });
console.log(`[start] pos=${st0.pos} hp=${st0.hp} atk=${st0.atk} def=${st0.def} k=${st0.yellowKey}/${st0.blueKey} pick=${st0.pickaxe}`);
console.log(`[route] ${route.steps.length} 步, 模型终局 hp=${route.finalHp}, 记录=${route.record}`);

// 读引擎真实可走性
async function liveGrid() {
  return page.evaluate(({ W, H }) => {
    const out = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      // core.noPass 才是引擎判定（门/锁/怪都会算进去），block.noPass 只是静态属性
      out.push(!core.noPass(x, y));
    }
    return out;
  }, { W, H });
}

async function heroPos() {
  return page.evaluate(() => [core.getHeroLoc("x"), core.getHeroLoc("y")]);
}

function bfs(pass, from, to) {
  if (from === to) return [from];
  const prev = new Map([[from, null]]);
  const q = [from];
  while (q.length) {
    const cur = q.shift();
    const x = cur % W, y = (cur / W) | 0;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const ni = ny * W + nx;
      if (prev.has(ni)) continue;
      if (!pass[ni] && ni !== to) continue;
      prev.set(ni, cur);
      if (ni === to) {
        const p = [];
        let c = ni;
        while (c != null) { p.push(c); c = prev.get(c); }
        return p.reverse();
      }
      q.push(ni);
    }
  }
  return null;
}

const dirOf = (a, b) => {
  const ax = a % W, ay = (a / W) | 0, bx = b % W, by = (b / W) | 0;
  if (bx === ax + 1) return "right";
  if (bx === ax - 1) return "left";
  if (by === ay + 1) return "down";
  if (by === ay - 1) return "up";
  return null;
};

async function settle(hpBefore, expectWin) {
  for (let i = 0; i < 40; i++) {
    const st = await getState(page);
    if (st.win || st.gameOver) return st;
    if (st.hp !== hpBefore) { await page.waitForTimeout(260); return getState(page); }
    await page.keyboard.press("Enter");
    await page.waitForTimeout(170);
  }
  return getState(page);
}

const trace = [];
let ok = true;
for (let si = 0; si < route.steps.length; si++) {
  const s = route.steps[si];
  const target = s.y * W + s.x;
  let [hx, hy] = await heroPos();
  let pos = hy * W + hx;
  const pass = await liveGrid();
  // 找 blocker 旁边可站的格子
  const neigh = [];
  for (const [dx, dy] of DIRS) {
    const nx = s.x + dx, ny = s.y + dy;
    if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
    const ni = ny * W + nx;
    if (pass[ni]) neigh.push(ni);
  }
  let bestPath = null, bestLen = Infinity;
  for (const nb of neigh) {
    const p = bfs(pass, pos, nb);
    if (p && p.length < bestLen) { bestLen = p.length; bestPath = p; }
  }
  if (!bestPath) {
    console.log(`[UNREACHABLE] 第 ${si + 1} 步 ${s.kind}:${s.id}(${s.x},${s.y}) 当前引擎里走不到旁边`);
    ok = false;
    break;
  }
  // 走过去
  for (let i = 1; i < bestPath.length; i++) {
    const d = dirOf(bestPath[i - 1], bestPath[i]);
    const r = await moveStep(page, d);
    const got = r.pos ? r.pos.split(",").map(Number) : null;
    if (!got || got[1] * W + got[0] !== bestPath[i]) {
      console.log(`[DIVERGE] 计划 ${bestPath[i] % W},${(bestPath[i] / W) | 0} 实际 ${r.pos}`);
      ok = false;
      break;
    }
    pos = bestPath[i];
  }
  if (!ok) break;
  // 支付
  const hpBefore = (await getState(page)).hp;
  const d = dirOf(pos, target);
  const r = await moveStep(page, d);
  const st = await settle(hpBefore, si === route.steps.length - 1);
  const after = await heroPos();
  const atTarget = after[1] * W + after[0] === target;
  const line = `#${si + 1} ${s.kind}:${s.id}(${s.x},${s.y}) -> hp ${hpBefore}→${st.hp} atk=${st.atk} def=${st.def} k=${st.yellowKey}/${st.blueKey} pick=${st.pickaxe} ${atTarget ? "paid" : "NOT-PAID"}${st.win ? " WIN" : ""}`;
  console.log(line);
  trace.push({ step: si + 1, act: `${s.kind}:${s.id}`, at: [s.x, s.y], hpBefore, hpAfter: st.hp, paid: atTarget, win: !!st.win });
  if (!atTarget && !st.win) {
    console.log(`[STOP] 第 ${si + 1} 步没打/没开成（引擎拒绝或方向不对）`);
    ok = false;
    break;
  }
  if (st.win) break;
}

const finalState = await getState(page);
await page.screenshot({ path: path.join(WORK, `evidence_${name}.png`) });
const report = {
  tower: name, boss: route.boss, record: route.record,
  modelFinalHp: route.finalHp, modelBossDamage: route.bossDmg,
  routeSteps: route.steps.length,
  engineStart: st0, engineFinal: finalState, completed: ok && !!finalState.win,
  trace, ts: new Date().toISOString(),
};
fs.writeFileSync(outPath, JSON.stringify(report, null, 1), "utf8");
console.log(`[done] win=${finalState.win} hp=${finalState.hp} record=${route.record} -> ${outPath}`);
await browser.close();
