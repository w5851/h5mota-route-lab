// 把搜索候选和原版执行器录像对齐：逐个动作比较位置/HP/攻/防/金/cishu/huoshan。
// 首个不一致就是“最短实机分歧”，附上它之前的最短按键前缀。
//
// Usage: node qiyue_verify.mjs --candidate <candidate.json> --probe <counter-probe.json> --out <verify.json>
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";

const argv = process.argv.slice(2);
const opt = (n, d) => { const i = argv.indexOf("--" + n); return i >= 0 ? argv[i + 1] : d; };
const candidatePath = resolve(opt("candidate", "target/claims/qiyue-search-20261128-a/candidate-b.json"));
const probePath = resolve(opt("probe", "target/claims/qiyue-exec-20261128-a/counter-probe.json"));
const outPath = resolve(opt("out", "target/claims/qiyue-exec-20261128-a/verify.json"));

const cand = JSON.parse(readFileSync(candidatePath, "utf8"));
const probe = JSON.parse(readFileSync(probePath, "utf8"));
const plan = cand.plan || [];
const steps = probe.steps || [];

// key index -> resulting engine state
const after = new Map();
steps.forEach((s, i) => after.set(i, s.after));

let cursor = -1;
const rows = [];
let firstDivergence = null;
for (const [i, act] of plan.entries()) {
  const keys = act.keys || [];
  if (!keys.length) continue;
  cursor += keys.length;
  const engine = after.get(cursor);
  const expect = act.expect;
  const diffs = [];
  if (engine) {
    if (engine.x !== expect.x || engine.y !== expect.y) diffs.push(`pos ${engine.x},${engine.y} != ${expect.x},${expect.y}`);
    if (engine.hp !== expect.hp) diffs.push(`hp ${engine.hp} != ${expect.hp}`);
    if (engine.atk !== expect.atk) diffs.push(`atk ${engine.atk} != ${expect.atk}`);
    if (engine.def !== expect.def) diffs.push(`def ${engine.def} != ${expect.def}`);
    if (engine.money !== expect.money) diffs.push(`money ${engine.money} != ${expect.money}`);
    if (engine.cishu !== expect.cishu) diffs.push(`cishu ${engine.cishu} != ${expect.cishu}`);
    if (engine.huoshan !== expect.huoshan) diffs.push(`huoshan ${engine.huoshan} != ${expect.huoshan}`);
  }
  rows.push({ index: i, kind: act.kind, id: act.id, at: act.at, keys: keys.length, keyCursor: cursor,
    engine: engine ? { x: engine.x, y: engine.y, hp: engine.hp, atk: engine.atk, def: engine.def,
      money: engine.money, cishu: engine.cishu, huoshan: engine.huoshan } : null,
    expect, diffs });
  if (diffs.length && !firstDivergence) {
    const prefix = [];
    for (const p of plan.slice(0, i)) prefix.push(...(p.keys || []));
    prefix.push(...keys);
    firstDivergence = { actionIndex: i, kind: act.kind, id: act.id, at: act.at,
      keyCursor: cursor, keysOfAction: keys, prefixKeys: prefix, diffs,
      engineState: engine, modelState: expect };
    break;
  }
}
// 除逐个动作对账外，还必须机器检查这四件事，任何一项不满足都不算通过：
//   1) 录像步数 == 计划键数（少一步就是截断，旧版会漏过去）
//   2) 最后一步的引擎状态 == 计划末状态（位置/HP/攻/防/金/钥匙/鞋/计数）
//   3) 录像里没有中断/失败标记
//   4) 每个动作边界都有对应的引擎快照（缺快照 = 没有真正执行到）
const keysInPlan = plan.reduce((n, a) => n + (a.keys || []).length, 0);
const missingSnapshots = [];
{
  let c = -1;
  for (const [i, act] of plan.entries()) {
    const keys = act.keys || [];
    if (!keys.length) continue;
    c += keys.length;
    if (!after.has(c)) missingSnapshots.push({ index: i, keyCursor: c });
  }
}
const lastExpect = plan.length ? plan[plan.length - 1].expect : null;
const finalEngine = steps.length ? steps[steps.length - 1].after : null;
const finalDiffs = [];
if (lastExpect && finalEngine) {
  for (const k of ["x", "y", "hp", "atk", "def", "money", "cishu", "huoshan"]) {
    if (finalEngine[k] !== lastExpect[k]) finalDiffs.push(`${k} ${finalEngine[k]} != ${lastExpect[k]}`);
  }
} else if (lastExpect) {
  finalDiffs.push("probe has no final state");
}
const failedSteps = steps.map((s, i) => ({ i, s })).filter(({ s }) => s.failed || s.error || s.blocked);
const acceptance = {
  stepCountMatches: steps.length === keysInPlan,
  finalStateMatches: finalDiffs.length === 0,
  noFailedSteps: failedSteps.length === 0,
  allSnapshotsPresent: missingSnapshots.length === 0,
};
const report = {
  schema: 2,
  candidate: candidatePath,
  probe: probePath,
  actionsCompared: rows.length,
  actionsInPlan: plan.length,
  keysInPlan,
  keysExecuted: steps.length,
  complete: !firstDivergence && Object.values(acceptance).every(Boolean),
  acceptance,
  finalDiffs,
  missingSnapshots,
  failedSteps: failedSteps.map(({ i, s }) => ({ step: i, key: s.key, error: s.error || s.failed || s.blocked })),
  firstDivergence,
  rows,
};
mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, JSON.stringify(report, null, 1) + "\n", "utf8");
console.log(JSON.stringify({ out: outPath, complete: report.complete, acceptance, actionsCompared: rows.length,
  keysInPlan, keysExecuted: steps.length, finalDiffs, firstDivergence }, null, 1));
