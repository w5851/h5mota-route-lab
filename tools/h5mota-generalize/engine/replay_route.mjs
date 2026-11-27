// 回放已求出的路线：读 $H5MOTA_WORK/route_<塔>.json -> 引擎逐步执行 -> 出证据
// 用法: node replay_route.mjs <Tower> [out.json]
import fs from "node:fs";
import path from "node:path";
import { launch, openTower, startGame, getState } from "./driver.mjs";
import { moveStep, bfsPath, dirOf } from "./replay_lib.mjs";

const WORK = process.env.H5MOTA_WORK || ".";
const LIB = new URL("../lib/", import.meta.url).href;
const { buildModel } = await import(LIB + "model.mjs");

const name = process.argv[2];
const outPath = process.argv[3] || path.join(WORK, `evidence_${name}.json`);
const routeFile = path.join(WORK, `route_${name}.json`);
if (!fs.existsSync(routeFile)) { console.log("没有路线文件", routeFile); process.exit(1); }
const route = JSON.parse(fs.readFileSync(routeFile, "utf8"));

const model = buildModel(name);
const W = model.W, H = model.H;
const [bx, by] = route.boss;
const bossCell = by * W + bx;
console.log(`[route] ${name} finalHp=${route.finalHp} bossDmg=${route.bossDmg} steps=${route.steps.length}`);

const chain = [];
for (const s of route.steps) {
  const bi = model.blockerAt.get(s.y * W + s.x);
  if (bi == null) { console.log("路线里的 blocker 不在模型里", s); process.exit(1); }
  chain.push({ via: bi });
}

function baseState() {
  return {
    hp: model.hero.hp, atk: model.hero.atk, def: model.hero.def,
    ky: model.initial.ky, kb: model.initial.kb, pick: model.initial.pick, bomb: model.initial.bomb,
  };
}
function isKnownItem(id) {
  return !!model.keyHp[id] || id === "redGem" || id === "blueGem" || id === "greenGem"
    || id === "yellowKey" || id === "blueKey" || id === "redKey" || id === "pickaxe" || id === "bomb";
}

function applyItem(s, id) {
  if (model.keyHp[id]) s.hp += model.keyHp[id];
  else if (id === "redGem") s.atk += model.gem.redGem;
  else if (id === "blueGem") s.def += model.gem.blueGem;
  else if (id === "greenGem") { s.atk += model.gem.greenGem || 0; s.def += model.gem.greenGem || 0; }
  else if (id === "yellowKey") s.ky++;
  else if (id === "blueKey") s.kb++;
  else if (id === "pickaxe") s.pick++;
  else if (id === "bomb") s.bomb++;
}

const walkable = new Set();
for (const c of model.compCells[model.startComp]) walkable.add(c);

const browser = await launch();
const { page } = await openTower(browser, name, { log: (s) => console.log("[engine] " + s) });
const st0 = await startGame(page, { log: (s) => console.log("[engine] " + s) });

const trace = [];
let mismatches = 0;
let pos = st0.pos[1] * W + st0.pos[0];
const exp = baseState();
const collected = new Set();
if (model.cells[pos] && model.cells[pos].type === "item") { collected.add(pos); applyItem(exp, model.cells[pos].itemId); }
console.log(`[engine] start pos=(${st0.pos}) hp=${st0.hp} atk=${st0.atk} def=${st0.def} keys=${st0.yellowKey}/${st0.blueKey} pick=${st0.pickaxe}`);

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
    if (!got || got[0] !== ex || got[1] !== ey) { console.log(`[DIVERGE] 计划 (${ex},${ey}) 实际 ${r.pos}`); return false; }
    pos = p[i];
    const c = model.cells[pos];
    if (c.type === "item" && !collected.has(pos)) {
      collected.add(pos);
      const known = isKnownItem(c.itemId);
      applyItem(exp, c.itemId);
      if (!known) {
        const st = await getState(page);
        console.log(`[LEARN] 道具 ${c.itemId} 引擎实测: hp=${st.hp} atk=${st.atk} def=${st.def} (模型值未知，按引擎校正)`);
        exp.hp = st.hp; exp.atk = st.atk; exp.def = st.def;
      }
    }
    const { ok } = await check(`walk ${ex},${ey}`);
    if (!ok) return false;
  }
  return true;
}

let stepIdx = 0;
for (const { via } of chain) {
  const b = model.blockers[via];
  stepIdx++;
  let paid = false;
  // 只能站在"紧挨着 blocker"的格子上再撞进去；连通块里的远处格子不算
  const near = (cell) => Math.abs((cell % W) - b.x) + Math.abs(((cell / W) | 0) - b.y) === 1;
  const passCells = b.adj.flatMap((c) => model.compCells[c]).filter(near)
    .concat(b.adjBlockers.flatMap((bj) => [model.blockers[bj].cell]).filter(near));
  passCells.sort((p1, p2) => (Math.abs((p1 % W) - (pos % W)) + Math.abs(((p1 / W) | 0) - ((pos / W) | 0))) - (Math.abs((p2 % W) - (pos % W)) + Math.abs(((p2 / W) | 0) - ((pos / W) | 0))));
  for (const passCell of passCells) {
    if (!walkable.has(passCell)) continue;
    if (!bfsPath(model, pos, passCell, walkable)) continue;
    if (!(await walkTo(passCell))) { await browser.close(); throw new Error("walk failed"); }
    const adj = Math.abs((pos % W) - b.x) + Math.abs(((pos / W) | 0) - b.y) === 1;
    if (!adj) { console.log(`[SKIP PASS] 走到 (${pos % W},${(pos / W) | 0}) 并不挨着 ${b.id}(${b.x},${b.y})`); continue; }
    const d = dirOf(pos, b.cell, W);
    const hpBefore = (await getState(page)).hp;
    const r = await moveStep(page, d);
    const got = r.pos ? r.pos.split(",").map(Number) : null;
    if (!got || got[0] !== b.x || got[1] !== b.y) { console.log(`[PAY FAIL] ${b.kind}:${b.id} -> ${r.pos}`); break; }
    pos = b.cell;
    walkable.add(b.cell);
    if (b.kind === "enemy") {
      for (let i = 0; i < 40; i++) {
        const st = await getState(page);
        if (st.hp !== hpBefore || st.win || st.gameOver) break;
        await page.keyboard.press("Enter");
        await page.waitForTimeout(180);
      }
      const dmg = model.enemyDamage(b.enemyId, exp.atk, exp.def);
      exp.hp -= dmg;
    } else if (b.kind === "door") {
      if (b.doorColor === "yellow") exp.ky--; else if (b.doorColor === "blue") exp.kb--; else exp.kr--;
    } else if (b.kind === "wall") exp.pick--;
    for (const c of b.adj) {
      if (walkable.has(model.compCells[c][0])) continue;
      for (const cell of model.compCells[c]) walkable.add(cell);
    }
    const { ok } = await check(`pay ${b.kind}:${b.id}(${b.x},${b.y})`);
    trace.push({ step: stepIdx, act: `${b.kind}:${b.id}`, at: [b.x, b.y], expectHp: exp.hp, ok });
    paid = ok;
    break;
  }
  if (!paid) { console.log(`[STOP] 支付失败 ${b.kind}:${b.id}(${b.x},${b.y})`); break; }
}

const preBoss = await getState(page);
console.log(`[engine] pre-boss pos=(${pos % W},${(pos / W) | 0}) hp=${preBoss.hp} atk=${preBoss.atk} def=${preBoss.def}`);
let bossRes = null;
const withBoss = new Set([...walkable, bossCell]);
const p = bfsPath(model, pos, bossCell, withBoss);
if (p) {
  for (let i = 1; i < p.length - 1; i++) {
    await moveStep(page, dirOf(p[i - 1], p[i], W));
    pos = p[i];
    const c = model.cells[pos];
    if (c.type === "item" && !collected.has(pos)) { collected.add(pos); applyItem(exp, c.itemId); }
  }
  await check("before boss");
  const d = dirOf(pos, bossCell, W);
  const r = await moveStep(page, d);
  await page.waitForTimeout(2000);
  const post = await getState(page);
  bossRes = { moveDir: d, result: r, post };
  console.log(`[engine] boss -> pos=${post.pos} hp=${post.hp} win=${post.win} gameOver=${post.gameOver}`);
}

await page.screenshot({ path: path.join(WORK, `evidence_${name}.png`) });
const finalState = await getState(page);
const report = {
  tower: name, boss: [bx, by],
  record: route.record ?? Number(process.env.RECORD || 0),
  modelFinalHp: route.finalHp,
  modelBossDamage: route.bossDmg,
  routeSteps: chain.length,
  engineStart: st0,
  enginePreBoss: preBoss,
  engineBoss: bossRes,
  engineFinal: finalState,
  mismatches,
  trace,
  ts: new Date().toISOString(),
};
fs.writeFileSync(outPath, JSON.stringify(report, null, 1), "utf8");
console.log(`[done] engine final hp=${finalState.hp} win=${finalState.win} mismatches=${mismatches} -> ${outPath}`);
await browser.close();
