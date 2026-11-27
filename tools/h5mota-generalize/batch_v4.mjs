// 批量 v4：运行时快照模型 + 三种求解器，输出"自算 vs 记录"
import fs from "node:fs";
import path from "node:path";
import { analyze } from "./lib/analyze.mjs";
import { buildModel } from "./lib/model.mjs";
import { astarRoute, reconstructPath } from "./lib/astar.mjs";
import { beamRoute, reconstructBeam } from "./lib/beam.mjs";
import { enumerateSolve } from "./lib/enumerate.mjs";
import { rolloutRoute, rolloutChain } from "./lib/rollout.mjs";

process.env.KEY_SIMPLE = "1";
const WORK = process.env.H5MOTA_WORK || ".";
const budget = Number(process.env.BUDGET_MS || 6000);
const towers = JSON.parse(fs.readFileSync(path.join(WORK, "towers.json"), "utf8"));
const maxOf = (content) => {
  const m = [...String(content || "").matchAll(/当前MAX为\s*(\d+)/g)].map((x) => Number(x[1]));
  return m.length ? Math.max(...m) : null;
};
const recOf = (name) => { const t = towers.find((x) => x.name === name); return t ? maxOf(t.content) : null; };

const names = fs.readdirSync(WORK).filter((f) => /^runtime_.*\.json$/.test(f)).map((f) => f.replace(/^runtime_/, "").replace(/\.json$/, ""));
const rows = [];
for (const name of names) {
  if (!fs.existsSync(path.join(WORK, `dmg_${name}.json`))) continue;
  let info, model;
  try { info = analyze(name); model = buildModel(name); } catch (e) { console.log(`SKIP ${name}`); continue; }
  if (!info || !info.boss) continue;
  const rec = recOf(name);
  if (rec == null) continue;
  const bossCell = info.boss.y * model.W + info.boss.x;
  if (model.blockerAt.get(bossCell) == null) { console.log(`     ${name.padEnd(20)} boss 不是 blocker`); continue; }
  const results = [];
  try {
    const r = astarRoute(model, { bossCell, maxPops: 800000, deadlineMs: budget, log: () => {} });
    if (r.best) results.push({ tag: "astar", hp: r.best.finalHp, bossDmg: r.best.bossDmg, chain: reconstructPath(r.best) });
  } catch (e) { /* ignore */ }
  try {
    const r = beamRoute(model, { bossCell, width: 6000, deadlineMs: budget, log: () => {} });
    if (r.best) results.push({ tag: "beam", hp: r.best.finalHp, bossDmg: r.best.bossDmg, chain: reconstructBeam(r.best) });
  } catch (e) { /* ignore */ }
  try {
    const r = enumerateSolve(model, { bossCell, deadlineMs: budget, log: () => {}, trials: 4 });
    if (r.best) results.push({ tag: "enum", hp: r.best.finalHp, bossDmg: r.best.bossDmg, chain: r.best.path.map((via) => ({ via })) });
  } catch (e) { /* ignore */ }
  try {
    const r = rolloutRoute(model, { bossCell, runs: 20000, deadlineMs: budget, log: () => {} });
    if (r.best) results.push({ tag: "rollout", hp: r.best.finalHp, bossDmg: r.best.bossDmg, chain: rolloutChain(model, r.best) });
  } catch (e) { /* ignore */ }
  if (!results.length) { console.log(`     ${name.padEnd(20)} rec=${String(rec).padStart(5)} no route`); continue; }
  results.sort((a, b) => b.hp - a.hp);
  const best = results[0];
  const beat = best.hp > rec;
  rows.push({ name, record: rec, hp: best.hp, tag: best.tag, bossDmg: best.bossDmg, steps: best.chain.length, beat });
  console.log(`${beat ? "BEAT " : "     "}${name.padEnd(20)} rec=${String(rec).padStart(5)} model=${String(best.hp).padStart(6)} via=${best.tag} steps=${best.chain.length}`);
  if (beat) {
    // 存成可回放路线（并保留模型终局值，回放时用引擎对照）
    fs.writeFileSync(path.join(WORK, `route_${name}.json`), JSON.stringify({
      name, boss: [info.boss.x, info.boss.y], record: rec, finalHp: best.hp, bossDmg: best.bossDmg, via: best.tag,
      steps: best.chain.map(({ via }) => { const b = model.blockers[via]; return { x: b.x, y: b.y, kind: b.kind, id: b.id }; }),
    }, null, 1), "utf8");
  }
}
fs.writeFileSync(path.join(WORK, "batch_v4.json"), JSON.stringify(rows, null, 1), "utf8");
const beats = rows.filter((r) => r.beat).sort((a, b) => (b.hp - b.record) - (a.hp - a.record));
console.log(`\n有解 ${rows.length}，超记录 ${beats.length}`);
for (const b of beats) console.log(`  ${b.name}: ${b.hp} vs ${b.record} (${b.tag})`);
