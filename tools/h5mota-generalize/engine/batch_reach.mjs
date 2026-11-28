// 对"通关格不是 blocker（走上去就通关）"的塔求解：把通往该格的最后一个 blocker 当目标
import fs from "node:fs";
import path from "node:path";
const LIB = "../lib/";
const { buildModel } = await import(LIB + "model.mjs");
const { astarRoute, reconstructPath } = await import(LIB + "astar.mjs");

const WORK = process.env.H5MOTA_WORK || ".";
const REC = JSON.parse(fs.readFileSync(path.join(WORK, "records.json"), "utf8"));
const budget = Number(process.env.PLAN_MS || 15000);
let names = process.argv.slice(2);
if (names[0] === "--all") {
  names = fs.readdirSync(WORK).filter((f) => /^runtime_.*\.json$/.test(f)).map((f) => f.replace(/^runtime_/, "").replace(/\.json$/, ""));
}
const out = [];

for (const name of names) {
  const rtPath = path.join(WORK, `runtime_${name}.json`);
  if (!fs.existsSync(rtPath)) { out.push({ name, tag: "no runtime" }); continue; }
  const rt = JSON.parse(fs.readFileSync(rtPath, "utf8"));
  if (!rt.winCells || !rt.winCells.length) { out.push({ name, tag: "no winCells" }); continue; }
  let m;
  try { m = buildModel(name, { runtimeDump: rt }); } catch (e) { out.push({ name, tag: "model err" }); continue; }
  const W = m.W;
  const [wx, wy] = rt.winCells[0].split(",").map(Number);
  const winCell = wy * W + wx;
  const goalComp = m.comp[winCell];
  if (goalComp < 0) { out.push({ name, tag: "win cell not passable" }); continue; }
  // 所有能开启 goalComp 的 blocker
  const unlocks = [];
  for (let bi = 0; bi < m.blockers.length; bi++) {
    const b = m.blockers[bi];
    if ((b.adj || []).includes(goalComp) || (b.adjBlockers || []).some((bj) => (m.blockers[bj].adj || []).includes(goalComp))) unlocks.push(bi);
  }
  if (!unlocks.length) { out.push({ name, tag: "goal comp unreachable" }); continue; }
  let best = null;
  for (const bi of unlocks.slice(0, Number(process.env.MAX_UNLOCKS || 6))) {
    const b = m.blockers[bi];
    const r = astarRoute(m, { bossCell: b.cell, maxPops: 1500000, deadlineMs: budget, log: () => {} });
    if (!r.best) continue;
    // 通关格所在组件的道具也算进终局
    const st = Object.assign({}, r.best.state);
    m.applyItems(st, goalComp);
    if (!best || st.hp > best.hp) best = { hp: st.hp, via: bi, id: b.id, kind: b.kind, x: b.x, y: b.y, pops: r.pops };
  }
  const rec = REC[name];
  if (!best) { out.push({ name, rec, tag: "no route" }); continue; }
  const beat = rec != null && best.hp > rec;
  out.push({ name, rec, hp: best.hp, beat, via: `${best.kind}:${best.id}(${best.x},${best.y})` });
  console.log(`${beat ? "★BEAT " : "      "}${name.padEnd(22)} rec=${String(rec).padStart(6)} hp=${String(best.hp).padStart(6)} 目标=${best.kind}:${best.id}(${best.x},${best.y})`);
}
fs.writeFileSync(path.join(WORK, "batch_reach.json"), JSON.stringify(out, null, 1), "utf8");
console.log(`完成 ${out.length} 座，超记录 ${out.filter((x) => x.beat).length}`);
