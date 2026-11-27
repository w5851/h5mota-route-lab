// 一体化：搜索 -> 引擎逐步回放 -> 出证据
// 用法: node run_route.mjs <TowerName> <bossX> <bossY> [out.json]
import fs from "node:fs";
import path from "node:path";
import { launch, openTower, startGame, getState } from "./driver.mjs";
import { moveStep, bfsPath, dirOf } from "./replay_lib.mjs";

const WORK = process.env.H5MOTA_WORK || ".";
const LIB = new URL("../lib/", import.meta.url).href;
const { buildModel } = await import(LIB + "model.mjs");
const { beamRoute, reconstructBeam } = await import(LIB + "beam.mjs");

const name = process.argv[2] || "BlueTower";
const bx = Number(process.argv[3]);
const by = Number(process.argv[4]);
const outPath = process.argv[5] || path.join(WORK, `evidence_${name}.json`);

const model = buildModel(name);
const W = model.W, H = model.H;
const bossCell = by * W + bx;
console.log(`[model] ${name} ${W}x${H} comps=${model.nComp} blockers=${model.blockers.length} boss=(${bx},${by})`);

const t0 = Date.now();
const res = beamRoute(model, { bossCell, width: Number(process.env.WIDTH || 20000), deadlineMs: Number(process.env.DL || 120000), log: (s) => console.log("[search] " + s) });
if (!res.best) { console.log("NO SOLUTION"); process.exit(1); }
const chain = reconstructBeam(res.best);
console.log(`[search] finalHp=${res.best.finalHp} totalDamage=${res.best.dmg} bossDamage=${res.best.bossDmg} steps=${chain.length} (${Date.now() - t0}ms)`);
console.log("[search] route: " + chain.map(({ via }) => { const b = model.blockers[via]; return `${b.kind}:${b.id}(${b.x},${b.y})`; }).join(" "));

// ---------- 期望状态 ----------
function baseState() {
  return {
    hp: model.hero.hp, atk: model.hero.atk, def: model.hero.def,
    ky: model.initial.ky, kb: model.initial.kb, pick: model.initial.pick, bomb: model.initial.bomb,
  };
}
function applyItem(s, id) {
  if (model.keyHp[id]) s.hp += model.keyHp[id];
  else if (id === "redGem") s.atk += model.gem.redGem;
  else if (id === "blueGem") s.def += model.gem.blueGem;
  else if (id === "yellowKey") s.ky++;
  else if (id === "blueKey") s.kb++;
  else if (id === "pickaxe") s.pick++;
  else if (id === "bomb") s.bomb++;
}

// 走位：walkable = 已访问块的所有格子 + 已付费 blocker 格子
const walkable = new Set();
const visitedComps = new Set([model.startComp]);
for (const c of model.compCells[model.startComp]) walkable.add(c);

const browser = await launch();
const { page } = await openTower(browser, name, { log: (s) => console.log("[engine] " + s) });
const st0 = await startGame(page, { log: (s) => console.log("[engine] " + s) });

const trace = [];
let mismatches = 0;
let pos = st0.pos[1] * W + st0.pos[0];

// 起始格道具
const exp = baseState();
const collected = new Set();
if (model.cells[pos].type === "item") { collected.add(pos); applyItem(exp, model.cells[pos].itemId); }

console.log(`[engine] start pos=(${st0.pos}) hp=${st0.hp} atk=${st0.atk} def=${st0.def} keys=${st0.yellowKey}/${st0.blueKey} pick=${st0.pickaxe}`);
if (st0.hp !== exp.hp || st0.atk !== exp.atk || st0.def !== exp.def) {
  console.log("[FATAL] 初始状态不一致"); await browser.close(); process.exit(1);
}

async function check(tag) {
  const st = await getState(page);
  const ok = st.hp === exp.hp && st.atk === exp.atk && st.def === exp.def
    && st.yellowKey === exp.ky && st.blueKey === exp.kb && st.pickaxe === exp.pick;
  if (!ok) {
    mismatches++;
    console.log(`[MISMATCH] ${tag} engine hp=${st.hp} atk=${st.atk} def=${st.def} k=${st.yellowKey}/${st.blueKey} pick=${st.pickaxe} | model hp=${exp.hp} atk=${exp.atk} def=${exp.def} k=${exp.ky}/${exp.kb} pick=${exp.pick}`);
  }
  return { st, ok };
}

async function walkTo(target) {
  const p = bfsPath(model, pos, target, walkable);
  if (!p) return false;
  for (let i = 1; i < p.length; i++) {
    const d = dirOf(p[i - 1], p[i], W);
    const r = await moveStep(page, d);
    const ex = p[i] % W, ey = (p[i] / W) | 0;
    const got = r.pos ? r.pos.split(",").map(Number) : null;
    if (!got || got[0] !== ex || got[1] !== ey) {
      console.log(`[DIVERGE] 计划 (${ex},${ey}) 实际 ${r.pos}`);
      return false;
    }
    pos = p[i];
    const c = model.cells[pos];
    if (c.type === "item" && !collected.has(pos)) { collected.add(pos); applyItem(exp, c.itemId); }
    const { ok } = await check(`walk ${ex},${ey}`);
    if (!ok) return false;
    await page.waitForTimeout(20);
  }
  return true;
}

let stepIdx = 0;
for (const { via } of chain) {
  const b = model.blockers[via];
  stepIdx++;
  // 走到 blocker 的一个可走邻格
  let paid = false;
  for (const passCell of b.adj.flatMap((c) => model.compCells[c]).concat(b.adjBlockers.flatMap((bj) => [model.blockers[bj].cell]))) {
    if (!walkable.has(passCell)) continue;
    if (!bfsPath(model, pos, passCell, walkable)) continue;
    if (!(await walkTo(passCell))) { await browser.close(); throw new Error("walk failed"); }
    // 支付：走进 blocker
    const d = dirOf(pos, b.cell, W);
    const hpBefore = (await getState(page)).hp;
    const r = await moveStep(page, d);
    const got = r.pos ? r.pos.split(",").map(Number) : null;
    if (!got || got[0] !== b.x || got[1] !== b.y) { console.log(`[PAY FAIL] ${b.kind}:${b.id} -> ${r.pos}`); break; }
    pos = b.cell;
    walkable.add(b.cell);
    // 战斗结算是异步的：血要等动画结束才掉，必要时用 Enter 推进战斗结算框
    if (b.kind === "enemy") {
      for (let i = 0; i < 50; i++) {
        const st = await getState(page);
        if (st.hp !== hpBefore || st.win || st.gameOver) break;
        await page.keyboard.press("Enter");
        await page.waitForTimeout(180);
      }
    }
    // 模型侧结算
    if (b.kind === "enemy") {
      const dmg = model.enemyDamage(b.enemyId, exp.atk, exp.def);
      exp.hp -= dmg;
    } else if (b.kind === "door") {
      if (b.doorColor === "yellow") exp.ky--; else if (b.doorColor === "blue") exp.kb--;
    } else if (b.kind === "wall") exp.pick--;
    for (const c of b.adj) {
      if (visitedComps.has(c)) continue;
      visitedComps.add(c);
      for (const cell of model.compCells[c]) walkable.add(cell);
      for (const it of model.compItems[c]) { if (!collected.has(it.cell)) { collected.add(it.cell); } }
    }
    // 注意：进入新块后，块里的道具只有真正走过才拿，这里只放开可走性
    const { ok } = await check(`pay ${b.kind}:${b.id}(${b.x},${b.y})`);
    trace.push({ step: stepIdx, act: `${b.kind}:${b.id}`, at: [b.x, b.y], engine: { hp: exp.hp }, ok });
    if (!ok) { paid = false; break; }
    paid = true;
    break;
  }
  if (!paid) { console.log(`[STOP] 无法支付 ${b.kind}:${b.id}(${b.x},${b.y})`); break; }
}

// 打 boss
const preBoss = await getState(page);
console.log(`[engine] pre-boss pos=(${pos % W},${(pos / W) | 0}) hp=${preBoss.hp} atk=${preBoss.atk} def=${preBoss.def}`);
let bossRes = null;
if (bfsPath(model, pos, bossCell, new Set([...walkable, bossCell]))) {
  const p = bfsPath(model, pos, bossCell, new Set([...walkable, bossCell]));
  // 走到 boss 前最后一格，再撞进去
  for (let i = 1; i < p.length - 1; i++) {
    const d = dirOf(p[i - 1], p[i], W);
    await moveStep(page, d);
    pos = p[i];
    const c = model.cells[pos];
    if (c.type === "item" && !collected.has(pos)) { collected.add(pos); applyItem(exp, c.itemId); }
  }
  await check("before boss");
  const d = dirOf(pos, bossCell, W);
  const r = await moveStep(page, d);
  await page.waitForTimeout(1500);
  const post = await getState(page);
  bossRes = { moveDir: d, result: r, post };
  console.log(`[engine] boss move -> pos=${post.pos} hp=${post.hp} win=${post.win} gameOver=${post.gameOver}`);
}
await page.screenshot({ path: path.join(WORK, `evidence_${name}.png`) });

const finalState = await getState(page);
const report = {
  tower: name, boss: [bx, by],
  record: Number(process.env.RECORD || 0),
  modelFinalHp: res.best.finalHp,
  modelBossDamage: res.best.bossDmg,
  routeSteps: chain.length,
  engineFinal: finalState,
  enginePreBoss: preBoss,
  engineBoss: bossRes,
  mismatches,
  trace,
  ts: new Date().toISOString(),
};
fs.writeFileSync(outPath, JSON.stringify(report, null, 1), "utf8");
console.log(`[done] engine final hp=${finalState.hp} win=${finalState.win} mismatches=${mismatches} -> ${outPath}`);
await browser.close();
