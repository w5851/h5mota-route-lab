// 生成 GhostTower4 的路线（含 centerFly 步），并打印 HP 轨迹
import fs from "node:fs";
import path from "node:path";
const LIB = "../lib/";
const { buildModel } = await import(LIB + "model.mjs");
const { astarRoute, reconstructPath } = await import(LIB + "astar.mjs");

const WORK = process.env.H5MOTA_WORK || ".";
const name = process.argv[2] || "GhostTower4";
const t = buildModel(name);
const rt = JSON.parse(fs.readFileSync(path.join(WORK, `runtime_${name}.json`), "utf8"));
const [bx, by] = rt.winCells[0].split(",").map(Number);
const bc = by * t.W + bx;
const r = astarRoute(t, { bossCell: bc, maxPops: 1500000, deadlineMs: Number(process.env.PLAN_MS || 30000), log: () => {} });
if (!r.best) { console.log("no route"); process.exit(1); }
const chain = reconstructPath(r.best);
const steps = chain.map((c) => {
  if (c.via === -1) return { kind: "fly", comp: c.st.flyComp };
  const b = t.blockers[c.via];
  return { x: b.x, y: b.y, kind: b.kind, id: b.id, bombed: !!(c.st && c.st.bombedNow) };
});
const out = { tower: name, modelHp: r.best.finalHp, bossCell: bc, bossId: t.blockers[t.blockerAt.get(bc)].id, steps };
fs.writeFileSync(path.join(WORK, `route_${name}.json`), JSON.stringify(out, null, 1), "utf8");
console.log(`finalHp=${r.best.finalHp} steps=${steps.length} 飞行=${steps.filter((s) => s.kind === "fly").length} bossDmg=${r.best.bossDmg}`);
console.log(steps.map((s) => (s.kind === "fly" ? `fly→c${s.comp}` : `${s.kind[0]}:${s.id}(${s.x},${s.y})${s.bombed ? "[B]" : ""}`)).join(" "));
