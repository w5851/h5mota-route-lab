// CLI：格子级 A* 搜索，输出"要付的 blocker 顺序"与自算终局 HP
import fs from "node:fs";
import path from "node:path";
import { buildModel } from "./lib/model.mjs";
import { astarRoute, reconstructPath } from "./lib/astar.mjs";

const name = process.argv[2] || "DD459No2";
const bossX = Number(process.argv[3] ?? 7);
const bossY = Number(process.argv[4] ?? 0);
const WORK = process.env.H5MOTA_WORK || ".";
const maxPops = Number(process.env.MAX_POPS || 2_000_000);
const deadlineMs = Number(process.env.DEADLINE_MS || 600_000);

const model = buildModel(name);
const bossCell = bossY * model.W + bossX;
console.log(`== ${name} ${model.W}x${model.H} comps=${model.nComp} blockers=${model.blockers.length} ==`);
console.log(`boss (${bossX},${bossY}) = ${model.cells[bossCell].type}:${model.cells[bossCell].id}  hero hp=${model.hero.hp} atk=${model.hero.atk} def=${model.hero.def}`);

const res = astarRoute(model, { bossCell, maxPops, deadlineMs, log: (s) => console.log(s) });
if (!res.best) { console.log("NO SOLUTION"); process.exit(1); }

console.log(`\nBEST finalHp=${res.best.finalHp} totalDamage=${res.best.dmg} bossDamage=${res.best.bossDmg}`);
const chain = reconstructPath(res.best);
const steps = chain.map(({ via, st }) => {
  const b = model.blockers[via];
  return { x: b.x, y: b.y, kind: b.kind, id: b.id, after: { hp: st.hp, atk: st.atk, def: st.def, ky: st.ky, kb: st.kb, pick: st.pick, bomb: st.bomb, dmg: st.dmg } };
});
const out = { name, boss: { x: bossX, y: bossY }, finalHp: res.best.finalHp, totalDamage: res.best.dmg, bossDamage: res.best.bossDmg, pops: res.pops, steps };
const outPath = path.join(WORK, `route_${name}.json`);
fs.writeFileSync(outPath, JSON.stringify(out, null, 1), "utf8");
console.log(`steps=${steps.length} -> ${outPath}`);
console.log(steps.map((s) => `${s.kind[0]}:${s.id}(${s.x},${s.y})`).join(" "));
