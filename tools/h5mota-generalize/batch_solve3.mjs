// 批量求解 v3：beam + A*(简化key) + rollout 三管齐下，记录最好成绩与记录对比
import fs from "node:fs";
import path from "node:path";
import { analyze } from "./lib/analyze.mjs";
import { buildModel } from "./lib/model.mjs";
import { beamRoute, reconstructBeam } from "./lib/beam.mjs";
import { astarRoute, reconstructPath } from "./lib/astar.mjs";
import { rolloutRoute, rolloutChain } from "./lib/rollout.mjs";

process.env.KEY_SIMPLE = process.env.KEY_SIMPLE || "1";
const WORK = process.env.H5MOTA_WORK || ".";
const budget = Number(process.env.BUDGET_MS || 5000);
const towers = JSON.parse(fs.readFileSync(path.join(WORK, "towers.json"), "utf8"));
const maxOf = (content) => {
  const m = [...String(content || "").matchAll(/当前MAX为\s*(\d+)/g)].map((x) => Number(x[1]));
  return m.length ? Math.max(...m) : null;
};
const recordOf = (name) => {
  const t = towers.find((x) => x.name === name);
  return t ? maxOf(t.content) : null;
};

const dirs = fs.readdirSync(path.join(WORK, "towers")).filter((d) => fs.existsSync(path.join(WORK, "towers", d, "floors.min.js")) && fs.existsSync(path.join(WORK, `dmg_${d}.json`)));
const out = [];
for (const name of dirs) {
  let info;
  try { info = analyze(name); } catch (e) { console.log(`SKIP ${name} analyze err`); continue; }
  if (!info || info.error || !info.boss) continue;
  const rec = recordOf(name);
  if (rec == null) continue;
  let model;
  try { model = buildModel(name); } catch (e) { continue; }
  const bossCell = info.boss.y * model.W + info.boss.x;
  const results = [];
  try {
    const r = beamRoute(model, { bossCell, width: 8000, deadlineMs: budget, log: () => {} });
    if (r.best) results.push({ tag: "beam", ...r.best, chain: reconstructBeam(r.best) });
  } catch (e) { /* ignore */ }
  try {
    const r = astarRoute(model, { bossCell, maxPops: 400000, deadlineMs: budget, log: () => {} });
    if (r.best) results.push({ tag: "astar", ...r.best, chain: reconstructPath(r.best) });
  } catch (e) { /* ignore */ }
  try {
    const r = rolloutRoute(model, { bossCell, runs: 20000, deadlineMs: budget, log: () => {} });
    if (r.best) results.push({ tag: "rollout", ...r.best, chain: rolloutChain(model, r.best) });
  } catch (e) { /* ignore */ }
  if (!results.length) { console.log(`     ${name.padEnd(22)} record=${String(rec).padStart(6)}  no route`); continue; }
  results.sort((a, b) => b.finalHp - a.finalHp);
  const best = results[0];
  const row = { name, record: rec, modelBest: best.finalHp, tag: best.tag, bossDmg: best.bossDmg, steps: best.chain.length, beat: best.finalHp > rec };
  out.push(row);
  console.log(`${row.beat ? "BEAT " : "     "}${name.padEnd(22)} record=${String(rec).padStart(6)} model=${String(best.finalHp).padStart(6)} via=${best.tag} steps=${best.chain.length}`);
}
fs.writeFileSync(path.join(WORK, "batch_solve3.json"), JSON.stringify(out, null, 1), "utf8");
const beats = out.filter((r) => r.beat).sort((a, b) => (b.modelBest - b.record) - (a.modelBest - a.record));
console.log(`\n有解 ${out.length} 座，超过记录 ${beats.length} 座`);
for (const b of beats) console.log(`  ${b.name}: 自算 ${b.modelBest} vs 记录 ${b.record} (${b.tag}, ${b.steps} 步)`);
