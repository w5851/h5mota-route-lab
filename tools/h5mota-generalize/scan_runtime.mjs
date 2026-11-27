// 用运行时快照扫描所有塔：boss 位置、到 boss 的最少付费、满属性 boss 伤害、血池
import fs from "node:fs";
import path from "node:path";
import { analyze } from "./lib/analyze.mjs";
import { buildModel } from "./lib/model.mjs";
import { buildGateDistance } from "./lib/prune.mjs";

const WORK = process.env.H5MOTA_WORK || ".";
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
  try { info = analyze(name); model = buildModel(name); } catch (e) { continue; }
  if (!info || !info.boss) continue;
  const rec = recOf(name);
  const bossCell = info.boss.y * model.W + info.boss.x;
  const bi = model.blockerAt.get(bossCell);
  if (bi == null) continue;
  const b = model.blockers[bi];
  const dist = buildGateDistance(model, bossCell);
  const gates = dist ? dist[model.startComp] : null;
  // 血池 & 属性上限（从模型物品里粗算）
  const potionIds = ["redPotion", "bluePotion", "yellowPotion", "greenPotion"];
  let pool = model.hero.hp;
  let atkMax = model.hero.atk, defMax = model.hero.def;
  for (const items of model.compItems) for (const it of items) {
    if (model.keyHp[it.id]) pool += model.keyHp[it.id];
    else if (it.id === "redGem") atkMax += model.gem.redGem || 1;
    else if (it.id === "blueGem") defMax += model.gem.blueGem || 1;
    else if (it.id === "greenGem") { const g = model.gem.greenGem || 1; atkMax += g; defMax += g; }
  }
  const bossDmg = model.enemyDamage(b.enemyId, atkMax, defMax);
  rows.push({
    name, rec, boss: b.id, gates, bossDmg,
    margin: bossDmg == null ? null : pool - bossDmg,
    doors: model.blockers.filter((x) => x.kind === "door").length,
    enemies: model.blockers.filter((x) => x.kind === "enemy").length,
  });
}
rows.sort((a, b) => (b.margin ?? -1e9) - (a.margin ?? -1e9));
console.log("塔名".padEnd(18), "记录", "门", "怪", "付费", "满属性boss伤害", "余量");
for (const r of rows) {
  console.log(
    r.name.padEnd(18),
    String(r.rec ?? "-").padStart(5),
    String(r.doors).padStart(3),
    String(r.enemies).padStart(3),
    String(r.gates).padStart(4),
    String(r.bossDmg ?? "-").padStart(10),
    String(r.margin ?? "-").padStart(7),
  );
}
fs.writeFileSync(path.join(WORK, "scan_runtime.json"), JSON.stringify(rows, null, 1), "utf8");
