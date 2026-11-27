// 批量求解：对所有已下载塔跑 A*（短预算），比较自算终局 HP 与榜单 MAX
import fs from "node:fs";
import path from "node:path";
import { analyze } from "./lib/analyze.mjs";
import { buildModel } from "./lib/model.mjs";
import { astarRoute, reconstructPath } from "./lib/astar.mjs";

const WORK = process.env.H5MOTA_WORK || ".";
const budget = Number(process.env.BUDGET_MS || 8000);
const tops = Number(process.env.TOPS || 0);
const towers = JSON.parse(fs.readFileSync(path.join(WORK, "towers.json"), "utf8"));
const maxOf = (content) => {
  const m = [...String(content || "").matchAll(/当前MAX为\s*(\d+)/g)].map((x) => Number(x[1]));
  return m.length ? Math.max(...m) : null;
};
const recordOf = (name) => {
  const t = towers.find((x) => x.name === name);
  return t ? maxOf(t.content) : null;
};

let dirs = fs.readdirSync(path.join(WORK, "towers")).filter((d) => fs.existsSync(path.join(WORK, "towers", d, "floors.min.js")));
if (tops) dirs = dirs.slice(0, tops);

const out = [];
for (const name of dirs) {
  let info;
  try { info = analyze(name); } catch (e) { continue; }
  if (!info || info.error || !info.boss) continue;
  const rec = recordOf(name);
  if (rec == null) continue;
  let model;
  try { model = buildModel(name); } catch (e) { continue; }
  const bossCell = info.boss.y * model.W + info.boss.x;
  const t0 = Date.now();
  let res;
  try { res = astarRoute(model, { bossCell, maxPops: 400000, deadlineMs: budget, log: () => {} }); } catch (e) { continue; }
  const best = res.best ? res.best.finalHp : null;
  const row = { name, record: rec, modelBest: best, dmg: res.best ? res.best.dmg : null, bossDmg: res.best ? res.best.bossDmg : null, pops: res.pops, ms: Date.now() - t0, beat: best != null && best > rec };
  out.push(row);
  console.log(`${row.beat ? "BEAT" : "    "} ${name.padEnd(20)} record=${String(rec).padStart(7)} model=${best == null ? "-" : String(best).padStart(7)} pops=${res.pops} ${row.ms}ms`);
}
fs.writeFileSync(path.join(WORK, "batch_solve.json"), JSON.stringify(out, null, 1), "utf8");
const beats = out.filter((r) => r.beat).sort((a, b) => (b.modelBest - b.record) - (a.modelBest - a.record));
console.log(`\n总共 ${out.length} 座可解，${beats.length} 座自算超过记录`);
for (const b of beats.slice(0, 10)) console.log(`  ${b.name}: 自算 ${b.modelBest} vs 记录 ${b.record}`);
