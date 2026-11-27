// 模型结构自检：打印连通块、boss 周边、可达性（忽略代价）
import { buildModel } from "./lib/model.mjs";
import { searchRoute, reconstruct } from "./lib/search.mjs";

const name = process.argv[2] || "DD459No2";
const bx = Number(process.argv[3] ?? 7), by = Number(process.argv[4] ?? 0);
const model = buildModel(name);
const W = model.W;
const cellName = (i) => `${model.cells[i].type}:${model.cells[i].id}`;

console.log(`comps=${model.nComp} blockers=${model.blockers.length} startComp=${model.startComp}`);
// 每块的大小与物品
for (let c = 0; c < model.nComp; c++) {
  const cells = [];
  for (let i = 0; i < model.N; i++) if (model.comp[i] === c) cells.push(`${i % W},${(i / W) | 0}`);
  const items = model.compItems[c].map((it) => it.id);
  console.log(`comp ${c}: ${cells.length} cells ${cells.slice(0, 12).join(" ")}${cells.length > 12 ? " ..." : ""} items=[${items.join(",")}]`);
}
const bossCell = by * W + bx;
const boss = model.blockers.find((b) => b.cell === bossCell);
console.log("\nboss blocker:", JSON.stringify(boss));
console.log("boss adj comps:", boss.adj, boss.adj.map((c) => model.compItems[c].map((i) => i.id)));
// boss 相邻块 的 blocker
for (const c of boss.adj) {
  console.log(` comp ${c} blockers: ${model.compBlockers[c].map((bi) => { const b = model.blockers[bi]; return `${b.kind}:${b.id}(${b.x},${b.y})->[${b.adj}]`; }).join(" ; ")}`);
}

// 资源充足时的可行性
const res = searchRoute(model, { bossCell, maxPops: 400000, mode: "greedy", log: (s) => console.log(s) });
console.log("\nfull-resource greedy best:", res.best ? res.best.finalHp : "none", "pops", res.pops);
if (res.best) {
  const chain = reconstruct(res.best);
  console.log("steps:", chain.map(({ via }) => { const b = model.blockers[via]; return `${b.kind[0]}${b.id}(${b.x},${b.y})`; }).join(" "));
}
