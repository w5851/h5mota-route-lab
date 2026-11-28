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
const report = {
  schema: 1,
  candidate: candidatePath,
  probe: probePath,
  actionsCompared: rows.length,
  actionsInPlan: plan.length,
  keysInPlan: plan.reduce((n, a) => n + (a.keys || []).length, 0),
  keysExecuted: steps.length,
  complete: !firstDivergence,
  firstDivergence,
  rows,
};
mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, JSON.stringify(report, null, 1) + "\n", "utf8");
console.log(JSON.stringify({ out: outPath, complete: report.complete, actionsCompared: rows.length,
  keysExecuted: steps.length, firstDivergence }, null, 1));
