// 七月火山动作级搜索的 CLI。产出“合法静态候选”（动作链 + 按键序列），并明确标注这只是模型自算。
// 候选必须再经原版执行器回放（probe_counter.mjs --keys）才算路线，见 docs/research/ds-mota-search-sop.md。
//
// Usage:
//   node qiyue_search.mjs --runtime target/claims/qiyue-counter-20261128-a/runtime_qiyuehuoshan.json \
//     --project target/ds-work/towers/qiyuehuoshan --out target/claims/qiyue-search-20261128-a/candidate.json \
//     --pops 20000 --beam 1500
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { loadQiyue } from "./lib/qiyue.mjs";
import { makeSearchWorld, reconstructQiyue, searchQiyue, sweepQiyue } from "./lib/qiyue-search.mjs";
import { qiyueInputs, resumeQiyue } from "./lib/qiyue-plan.mjs";

const argv = process.argv.slice(2);
const opt = (n, d) => { const i = argv.indexOf("--" + n); return i >= 0 ? argv[i + 1] : d; };
const runtime = resolve(opt("runtime", join("target", "claims", "qiyue-counter-20261128-a", "runtime_qiyuehuoshan.json")));
const project = resolve(opt("project", join("target", "ds-work", "towers", "qiyuehuoshan")));
const outPath = resolve(opt("out", join("target", "claims", "qiyue-search-20261128-a", "candidate.json")));
const pops = Number(opt("pops", 20000));
const beam = argv.includes("--beam") ? Number(opt("beam", 1500)) : Infinity;
// 血量地板：低于它就不扩张（可选；默认 0 = 不设）。七月火山实测用 400 能避免“攒钱饿死”的状态霸占 beam。
const hpFloor = Number(opt("hp-floor", 0));
// 分桶 beam：每个 (攻,防) 档保留多少个状态（默认不限）
const beamPerStat = argv.includes("--beam-per-stat") ? Number(opt("beam-per-stat", 60)) : Infinity;

const load = loadQiyue({ runtimePath: runtime, projectDir: project });
const t0 = Date.now();
const counterfactual = opt("counterfactual", "none");   // none | no-zone | no-damage | both
const heuristic = opt("heuristic", "stats");
const bounds = opt("bounds", "on") !== "off";
const objective = opt("objective", "boss");
const goalHp = Number(opt("goal-hp", 1));
const minScore = Number(opt("min-score", 1));
const stopScore = Number(opt("stop-score", Infinity));
const mergePending = opt("merge-pending", "on") !== "off";
const prefixPath = opt("prefix", null);
let prefixActions = 0;
let start;
if (prefixPath) {
  const prefix = JSON.parse(readFileSync(prefixPath, "utf8"));
  prefixActions = Number(opt("prefix-actions", prefix.plan.length));
  start = resumeQiyue(load, prefix, prefixActions);
}
const res = searchQiyue(load, { maxPops: pops, beam, hpFloor, beamPerStat, heuristic, bounds, objective, start, goalHp, minScore, stopScore, mergePending,
  ignoreZone: counterfactual === "no-zone" || counterfactual === "both",
  ignoreDamage: counterfactual === "no-damage" || counterfactual === "both" });
const searchMs = Date.now() - t0;
// 贪心扫尾：搜索稳定只到 40 个动作上下，完整计划要 ~120 个，所以从搜索终点继续贪心延伸。
// 它只是把同一套 applyQiyueAction 串起来，产出的仍是合法动作链；模型分依旧只是模型自算分。
const boss = { x: 7, y: 7, id: "E300" };
const base = res.best || res.bestPartial;
const sweepActions = Number(opt("sweep", 0));
let swept = null;
if (base && !res.best && !res.goal && sweepActions > 0 && counterfactual === "none") {
  // 扫尾只用“硬合法性”（血量地板是搜索的剪枝启发式，不是游戏规则），否则从贴地板的状态一步都走不动
  swept = sweepQiyue(makeSearchWorld(load), load, base, { maxActions: sweepActions, sweepHpFloor: 0, bossIdx: boss.y * load.W + boss.x });
}
const ms = Date.now() - t0;
const chosen = res.best || res.goal || (swept?.boss ? swept.state : base);
const chain = chosen ? reconstructQiyue(chosen) : [];
const popcount = (m) => { let n = 0; let v = m || 0n; while (v) { if (v & 1n) n++; v >>= 1n; } return n; };
// 把动作链展开成按键序列：先走 path，再按一次朝向键完成交互（打怪/开门/买摊位/走到道具上）
const plan = chain.map((step, index) => ({
  index, kind: step.kind, id: step.id, at: step.at, keys: qiyueInputs(step), expect: step.after,
}));
const keys = plan.flatMap((s) => s.keys);
const summary = {
  schema: 2,
  tower: load.tower, version: load.version, hard: load.hard,
  prefix: prefixPath ? { actions: prefixActions } : null,
  model: "qiyue-search (HP/shoe labels, directional movement, and native item actions)",
  scoring: { kind: "model-self-scored", note: "候选分只是模型自算分，不是原版结算分，也不是榜单分" },
  options: { pops, beam: beam === Infinity ? null : beam, hpFloor, beamPerStat: beamPerStat === Infinity ? null : beamPerStat,
    sweep: sweepActions, heuristic, bounds, counterfactual, objective, goalHp, minScore, stopScore: Number.isFinite(stopScore) ? stopScore : null, mergePending },
  stats: { pops: res.pops, states: res.states, heap: res.heapSize, ms, searchMs, sweepActions: swept ? swept.actions.length : 0, counters: res.counters },
  log: res.log,
  unsupported: res.unsupported,
  completeness: chosen?.via?.boss ? "boss-killed" : (chosen?.via ? "partial" : "none"),
  milestoneReached: !!res.goal,
  best: chosen ? {
    hp: chosen.hp, atk: chosen.atk, def: chosen.def, money: chosen.money,
    regionsVisited: popcount(chosen.regionMask),
    cishu: chosen.cishu, huoshan: chosen.huoshan, depth: chosen.depth, x: chosen.x, y: chosen.y,
    ky: chosen.ky, kb: chosen.kb, kr: chosen.kr, shoes: chosen.shoes, fly: chosen.fly, coin: !!chosen.constants?.coin,
  } : null,
  plan,
  chain: chain.map((c) => ({ kind: c.kind, id: c.id, at: c.at, hp: c.after.hp, atk: c.after.atk,
    def: c.after.def, money: c.after.money, cishu: c.after.cishu, huoshan: c.after.huoshan,
    damage: c.damage, movementHp: c.cost, price: c.price, reward: c.reward, option: c.option,
    jumps: c.jumps, pathLen: (c.path || []).length })),
  keys,
};
mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, JSON.stringify(summary, null, 1) + "\n", "utf8");
console.log(JSON.stringify({ out: outPath, ms, pops: res.pops, states: res.states,
  best: summary.best, chainLen: chain.length,
  unsupported: res.unsupported.slice(0, 8), logTail: res.log.slice(-3) }, null, 1));
















