// CLI：枚举门/墙用法 + 贪心打怪
import fs from "node:fs";
import path from "node:path";
import { buildModel } from "./lib/model.mjs";
import { enumerateSolve } from "./lib/enumerate.mjs";

const name = process.argv[2];
const bx = Number(process.argv[3]), by = Number(process.argv[4]);
const WORK = process.env.H5MOTA_WORK || ".";
const model = buildModel(name);
const bossCell = by * model.W + bx;
console.log(`== ${name} comps=${model.nComp} blockers=${model.blockers.length} ==`);
const res = enumerateSolve(model, {
  bossCell,
  deadlineMs: Number(process.env.DEADLINE_MS || 60000),
  maxConfigs: Number(process.env.MAX_CONFIGS || 300000),
  log: (s) => console.log(s),
});
if (!res.best) { console.log("NO SOLUTION"); process.exit(1); }
console.log(`BEST finalHp=${res.best.finalHp} dmg=${res.best.dmg} bossDmg=${res.best.bossDmg} steps=${res.best.path.length}`);
console.log(res.best.path.map((bi) => { const b = model.blockers[bi]; return `${b.kind[0]}:${b.id}(${b.x},${b.y})`; }).join(" "));
fs.writeFileSync(path.join(WORK, `route_${name}.json`), JSON.stringify({ name, boss: [bx, by], finalHp: res.best.finalHp, dmg: res.best.dmg, bossDmg: res.best.bossDmg, steps: res.best.path.map((bi) => { const b = model.blockers[bi]; return { x: b.x, y: b.y, kind: b.kind, id: b.id }; }) }, null, 1), "utf8");
