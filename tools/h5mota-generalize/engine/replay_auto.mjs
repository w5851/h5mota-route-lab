// 闭环回放 v2：按路线目标逐个推进；目标走不到时，用引擎实时可走性找"最省的一道门/怪"现场开
// 用法: node replay_auto.mjs <Tower> [out.json]
import fs from "node:fs";
import path from "node:path";
import { launch, openTower, startGame, getState } from "./driver.mjs";
import { moveStep } from "./replay_lib.mjs";

const WORK = process.env.H5MOTA_WORK || ".";
const LIB = new URL("../lib/", import.meta.url).href;
const { buildModel } = await import(LIB + "model.mjs");

const name = process.argv[2];
const outPath = process.argv[3] || path.join(WORK, `evidence_${name}.json`);
const routeFile = path.join(WORK, `route_${name}.json`);
const route = JSON.parse(fs.readFileSync(routeFile, "utf8"));
const model = buildModel(name);
const W = model.W, H = model.H;
const DIRS = [[1, 0, "right"], [-1, 0, "left"], [0, 1, "down"], [0, -1, "up"]];

const browser = await launch();
// 进度同时写日志文件，便于外部观察
const LOGF = path.join(WORK, "replay_" + name + ".log");
fs.writeFileSync(LOGF, "", "utf8");
const cLog = console.log;
console.log = (...a) => { const l = a.join(" "); cLog(l); fs.appendFileSync(LOGF, l + "\n", "utf8"); };
const { page } = await openTower(browser, name, { log: (s) => console.log("[engine] " + s) });
const st0 = await startGame(page, { log: (s) => console.log("[engine] " + s) });
console.log(`[start] pos=${st0.pos} hp=${st0.hp} atk=${st0.atk} def=${st0.def} k=${st0.yellowKey}/${st0.blueKey} pick=${st0.pickaxe}`);
console.log(`[route] ${route.steps.length} 步 模型终局=${route.finalHp} 记录=${route.record}`);

const liveGrid = () => page.evaluate(({ W, H }) => {
  const out = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) out.push(!core.noPass(x, y));
  return out;
}, { W, H });

const heroPos = () => page.evaluate(() => [core.getHeroLoc("x"), core.getHeroLoc("y")]);

// 带"开门代价"的 BFS：门/怪格可以过但计 1 道；返回路径（含门）与遇到的第一道门
function bfsGates(pass, from, to) {
  const dist = new Map([[from, 0]]);
  const prev = new Map([[from, null]]);
  const pq = [[0, from]];
  while (pq.length) {
    pq.sort((a, b) => a[0] - b[0]);
    const [d, cur] = pq.shift();
    if (d > (dist.get(cur) ?? Infinity)) continue;
    if (cur === to) break;
    const x = cur % W, y = (cur / W) | 0;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const ni = ny * W + nx;
      const step = pass[ni] ? 0 : 1;
      const nd = d + step;
      if (nd < (dist.get(ni) ?? Infinity)) {
        dist.set(ni, nd);
        prev.set(ni, cur);
        pq.push([nd, ni]);
      }
    }
  }
  if (!prev.has(to)) return null;
  const path = [];
  let c = to;
  while (c != null) { path.push(c); c = prev.get(c); }
  return path.reverse();
}

function pathToHero(path) { return path; }

async function walkPath(path) {
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i];
    const ax = a % W, ay = (a / W) | 0, bx = b % W, by = (b / W) | 0;
    const d = bx === ax + 1 ? "right" : bx === ax - 1 ? "left" : by === ay + 1 ? "down" : "up";
    const hpBefore = (await getState(page)).hp;
    const r = await moveStep(page, d);
    const got = r.pos ? r.pos.split(",").map(Number) : null;
    const st = await settle(hpBefore);
    if (!got || got[1] * W + got[0] !== b) return { ok: false, st, got };
    if (st.win || st.gameOver) return { ok: true, st, win: true };
  }
  return { ok: true, st: await getState(page) };
}

async function settle(hpBefore) {
  for (let i = 0; i < 30; i++) {
    const st = await getState(page);
    if (st.win || st.gameOver) return st;
    if (st.hp !== hpBefore) { await page.waitForTimeout(220); return getState(page); }
    await page.keyboard.press("Enter");
    await page.waitForTimeout(160);
  }
  return getState(page);
}

const trace = [];
let finished = false;
for (let si = 0; si < route.steps.length && !finished; si++) {
  const s = route.steps[si];
  const target = s.y * W + s.x;
  let guard = 0;
  while (guard++ < 12) {
    const pass = await liveGrid();
    const [hx, hy] = await heroPos();
    const pos = hy * W + hx;
    // 目标旁边可站且可达？
    let direct = null;
    for (const [dx, dy] of DIRS) {
      const nx = s.x + dx, ny = s.y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const ni = ny * W + nx;
      if (!pass[ni]) continue;
      const p = bfsGates(pass, pos, ni);
      if (p && p.every((c, i) => i === 0 || pass[c])) { direct = p; break; }
    }
    if (direct) {
      const w = await walkPath(direct);
      if (!w.ok) { console.log(`[DIVERGE] 走到 ${w.got} 失败`); break; }
      if (w.win) { finished = true; break; }
      const [ax, ay] = await heroPos();
      if (Math.abs(ax - s.x) + Math.abs(ay - s.y) !== 1) { console.log("[SKIP] 不挨着目标"); break; }
      const hpBefore = (await getState(page)).hp;
      const d = s.x === ax + 1 ? "right" : s.x === ax - 1 ? "left" : s.y === ay + 1 ? "down" : "up";
      await moveStep(page, d);
      const st = await settle(hpBefore);
      const [bx2, by2] = await heroPos();
      const at = by2 * W + bx2 === target;
      console.log(`#${si + 1} ${s.kind}:${s.id}(${s.x},${s.y}) hp ${hpBefore}→${st.hp} atk=${st.atk} def=${st.def} k=${st.yellowKey}/${st.blueKey} pick=${st.pickaxe} ${at ? "paid" : "NOT-PAID"}${st.win ? " WIN" : ""}`);
      trace.push({ step: si + 1, act: `${s.kind}:${s.id}`, at: [s.x, s.y], hpBefore, hpAfter: st.hp, paid: at, win: !!st.win });
      if (st.win) { finished = true; break; }
      if (!at) { console.log("[STOP] 目标没打/没开成"); guard = 99; break; }
      break;
    }
    // 走不到 -> 沿"最少门"的路径开第一道门
    const path = bfsGates(pass, pos, target);
    if (!path) { console.log(`[NO PATH] 第 ${si + 1} 步 ${s.id} 无法到达（连开门都不行）`); guard = 99; break; }
    const gate = path.find((c) => !pass[c]);
    if (gate == null) { console.log("[??] 路径上没有门却走不到"); guard = 99; break; }
    const gx = gate % W, gy = (gate / W) | 0;
    const bi = model.blockerAt.get(gate);
    console.log(`[OPEN] 为了 ${s.id}(${s.x},${s.y}) 现场开 (${gx},${gy}) ${bi != null ? model.blockers[bi].kind + ":" + model.blockers[bi].id : "?"}`);
    // 走到 gate 旁边
    let stand = null;
    for (const [dx, dy] of DIRS) {
      const nx = gx + dx, ny = gy + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const ni = ny * W + nx;
      if (!pass[ni]) continue;
      const p = bfsGates(pass, pos, ni);
      if (p && p.every((c, i) => i === 0 || pass[c])) { stand = p; break; }
    }
    if (!stand) { console.log("[OPEN FAIL] 门的旁边也走不到"); guard = 99; break; }
    const w = await walkPath(stand);
    if (!w.ok) { console.log("[DIVERGE] 去开门的路上走错"); guard = 99; break; }
    if (w.win) { finished = true; break; }
    const [ax, ay] = await heroPos();
    const hpBefore = (await getState(page)).hp;
    const d = gx === ax + 1 ? "right" : gx === ax - 1 ? "left" : gy === ay + 1 ? "down" : "up";
    const isWall = (() => { const bi2 = model.blockerAt.get(gate); return bi2 != null && model.blockers[bi2].kind === "wall"; })();
    if (isWall) {
      await page.evaluate((dir) => { core.setHeroLoc("direction", dir); core.drawHero(); }, d);
      await page.waitForTimeout(120);
      await page.evaluate(() => { try { core.useItem("pickaxe"); } catch (e) {} });
      await page.waitForTimeout(700);
    } else {
      await moveStep(page, d);
    }
    const st = await settle(hpBefore);
    const [bx2, by2] = await heroPos();
    const opened = isWall ? !(await liveGrid())[gate] === false || (await liveGrid())[gate] : by2 * W + bx2 === gate;
    console.log(`  开 ${bi != null ? model.blockers[bi].kind + ":" + model.blockers[bi].id : "?"}(${gx},${gy}) hp ${hpBefore}→${st.hp} ${opened ? "ok" : "FAIL"}`);
    trace.push({ act: "open", at: [gx, gy], hpBefore, hpAfter: st.hp, paid: opened });
    if (!opened) { guard = 99; break; }
  }
}

const finalState = await getState(page);
await page.screenshot({ path: path.join(WORK, `evidence_${name}.png`) });
const report = {
  tower: name, boss: route.boss, record: route.record,
  modelFinalHp: route.finalHp, modelBossDamage: route.bossDmg,
  engineStart: st0, engineFinal: finalState,
  win: !!finalState.win, finalHp: finalState.hp, beat: !!finalState.win && finalState.hp > route.record,
  trace, ts: new Date().toISOString(),
};
fs.writeFileSync(outPath, JSON.stringify(report, null, 1), "utf8");
console.log(`[done] win=${finalState.win} hp=${finalState.hp} record=${route.record} beat=${report.beat}`);
await browser.close();
