// CLI：随机 rollout 求解单层塔
import fs from "node:fs";
import path from "node:path";
import { buildModel } from "./lib/model.mjs";
import { rolloutRoute, rolloutChain } from "./lib/rollout.mjs";

const name = process.argv[2];
const bx = Number(process.argv[3]), by = Number(process.argv[4]);
const WORK = process.env.H5MOTA_WORK || ".";
const model = buildModel(name);
const bossCell = by * model.W + bx;
console.log(`== ${name} comps=${model.nComp} blockers=${model.blockers.length} boss=(${bx},${by}) ==`);
const res = rolloutRoute(model, {
  bossCell,
  runs: Number(process.env.RUNS || 3000),
  deadlineMs: Number(process.env.DEADLINE_MS || 120000),
  temp: Number(process.env.TEMP || 0.35),
  log: (s) => console.log(s),
});
if (!res.best) { console.log("NO SOLUTION"); process.exit(1); }
const chain = rolloutChain(model, res.best);
console.log(`BEST finalHp=${res.best.finalHp} dmg=${res.best.dmg} bossDmg=${res.best.bossDmg} steps=${chain.length}`);
console.log(chain.map(({ via }) => { const b = model.blockers[via]; return `${b.kind[0]}:${b.id}(${b.x},${b.y})`; }).join(" "));
fs.writeFileSync(path.join(WORK, `route_${name}.json`), JSON.stringify({ name, boss: [bx, by], finalHp: res.best.finalHp, dmg: res.best.dmg, bossDmg: res.best.bossDmg, steps: chain.map(({ via }) => { const b = model.blockers[via]; return { x: b.x, y: b.y, kind: b.kind, id: b.id }; }) }, null, 1), "utf8");
