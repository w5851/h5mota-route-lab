// CLI：对单层塔做区域图搜索，输出路线（blocker 顺序）与自算终局 HP
import fs from "node:fs";
import path from "node:path";
import { buildModel } from "./lib/model.mjs";
import { searchRoute, reconstruct } from "./lib/search.mjs";

const name = process.argv[2] || "DD459No2";
const bossX = Number(process.argv[3] ?? 7);
const bossY = Number(process.argv[4] ?? 0);
const WORK = process.env.H5MOTA_WORK || ".";

const model = buildModel(name);
const bossCell = bossY * model.W + bossX;
const bossCellObj = model.cells[bossCell];
console.log(`== ${name} ${model.W}x${model.H} comps=${model.nComp} blockers=${model.blockers.length} ==`);
console.log(`start comp=${model.startComp} hero hp=${model.hero.hp} atk=${model.hero.atk} def=${model.hero.def}`);
console.log(`boss cell (${bossX},${bossY}) = ${bossCellObj.type}:${bossCellObj.id}`);

const res = searchRoute(model, { bossCell, log: (s) => console.log(s) });
if (!res.best) {
  console.log("NO SOLUTION");
  process.exit(1);
}
console.log(`\nBEST finalHp=${res.best.finalHp} totalDamage=${res.best.dmg} bossDamage=${res.best.bossDmg}`);
const chain = reconstruct(res.best);
const steps = chain.map(({ via, state }) => {
  const b = model.blockers[via];
  return {
    x: b.x, y: b.y, kind: b.kind, id: b.id,
    after: { hp: state.hp, atk: state.atk, def: state.def, ky: state.ky, kb: state.kb, pick: state.pick, bomb: state.bomb, dmg: state.dmg },
  };
});
const out = {
  name, boss: { x: bossX, y: bossY },
  finalHp: res.best.finalHp, totalDamage: res.best.dmg, bossDamage: res.best.bossDmg,
  pops: res.pops, states: res.states.length, seen: res.seen.size,
  steps,
};
const outArgIdx = process.argv.indexOf("--out");
const outPath = outArgIdx >= 0 ? process.argv[outArgIdx + 1] : path.join(WORK, `route_${name}.json`);
fs.writeFileSync(outPath, JSON.stringify(out, null, 1), "utf8");
console.log(`steps=${steps.length} -> ${outPath}`);
console.log(steps.map((s) => `${s.kind[0]}:${s.id}(${s.x},${s.y})`).join(" "));
