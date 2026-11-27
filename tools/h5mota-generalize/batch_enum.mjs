// 批量：枚举求解器扫所有已下载塔，输出"自算 vs 记录"，超过记录的写 route_<塔>.json
import fs from "node:fs";
import path from "node:path";
import { analyze } from "./lib/analyze.mjs";
import { buildModel } from "./lib/model.mjs";
import { enumerateSolve } from "./lib/enumerate.mjs";

const WORK = process.env.H5MOTA_WORK || ".";
const budget = Number(process.env.BUDGET_MS || 5000);
const towers = JSON.parse(fs.readFileSync(path.join(WORK, "towers.json"), "utf8"));
const maxOf = (content) => {
  const m = [...String(content || "").matchAll(/当前MAX为\s*(\d+)/g)].map((x) => Number(x[1]));
  return m.length ? Math.max(...m) : null;
};
const recOf = (name) => { const t = towers.find((x) => x.name === name); return t ? maxOf(t.content) : null; };

const dirs = fs.readdirSync(path.join(WORK, "towers")).filter((d) => fs.existsSync(path.join(WORK, "towers", d, "floors.min.js")) && fs.existsSync(path.join(WORK, `dmg_${d}.json`)));
const rows = [];
for (const name of dirs) {
  let info, model;
  try { info = analyze(name); model = buildModel(name); } catch (e) { continue; }
  if (!info || !info.boss) continue;
  const rec = recOf(name);
  if (rec == null) continue;
  const bossCell = info.boss.y * model.W + info.boss.x;
  let res;
  try { res = enumerateSolve(model, { bossCell, deadlineMs: budget, log: () => {}, trials: Number(process.env.TRIALS || 4) }); } catch (e) { continue; }
  if (!res.best) { console.log(`     ${name.padEnd(22)} rec=${String(rec).padStart(5)} no route`); continue; }
  const beat = res.best.finalHp > rec;
  rows.push({ name, record: rec, model: res.best.finalHp, bossDmg: res.best.bossDmg, steps: res.best.path.length, beat });
  console.log(`${beat ? "BEAT " : "     "}${name.padEnd(22)} rec=${String(rec).padStart(5)} model=${String(res.best.finalHp).padStart(5)} bossDmg=${res.best.bossDmg}`);
  if (beat) {
    fs.writeFileSync(path.join(WORK, `route_${name}.json`), JSON.stringify({
      name, boss: [info.boss.x, info.boss.y], record: rec, finalHp: res.best.finalHp, dmg: res.best.dmg, bossDmg: res.best.bossDmg,
      steps: res.best.path.map((bi) => { const b = model.blockers[bi]; return { x: b.x, y: b.y, kind: b.kind, id: b.id }; }),
    }, null, 1), "utf8");
  }
}
fs.writeFileSync(path.join(WORK, "batch_enum.json"), JSON.stringify(rows, null, 1), "utf8");
const beats = rows.filter((r) => r.beat).sort((a, b) => (b.model - b.record) - (a.model - a.record));
console.log(`\n有解 ${rows.length}，超记录 ${beats.length}`);
for (const b of beats) console.log(`  ${b.name}: ${b.model} vs ${b.record}`);
