// 打印塔的连通块 / 物品 / 门和墙的邻接关系，便于人工规划
import { buildModel } from "./lib/model.mjs";

const name = process.argv[2];
const model = buildModel(name);
const W = model.W;
const posOf = (i) => `${i % W},${(i / W) | 0}`;

console.log(`== ${name} comps=${model.nComp} blockers=${model.blockers.length} startComp=${model.startComp} ==`);
for (let c = 0; c < model.nComp; c++) {
  const items = model.compItems[c].map((it) => it.id);
  const cells = model.compCells[c].map(posOf);
  console.log(`comp ${String(c).padStart(2)} cells[${cells.length}] ${cells.slice(0, 8).join(" ")}${cells.length > 8 ? "…" : ""} items=[${items.join(",")}]`);
}
console.log("\n-- blockers --");
for (let bi = 0; bi < model.blockers.length; bi++) {
  const b = model.blockers[bi];
  console.log(`${String(bi).padStart(3)} ${b.kind.padEnd(5)} ${String(b.id).padEnd(14)} @${posOf(b.cell).padEnd(6)} adjComps=[${b.adj.join(",")}] adjBlk=[${b.adjBlockers.join(",")}]${b.doorColor ? " color=" + b.doorColor : ""}${b.canBreak ? " canBreak" : ""}`);
}
