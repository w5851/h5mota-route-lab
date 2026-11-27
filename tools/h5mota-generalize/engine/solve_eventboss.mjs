// 用运行时快照里的 eventCells（楼层事件格）当 boss 格来求解，并与榜单记录比较
import fs from "node:fs";
import path from "node:path";
const LIB = "../lib/";
const { buildModel } = await import(LIB + "model.mjs");
const { astarRoute, reconstructPath } = await import(LIB + "astar.mjs");

const WORK = process.env.H5MOTA_WORK || ".";
const REC = JSON.parse(fs.readFileSync(path.join(WORK, "records.json"), "utf8"));
const names = process.argv.slice(2);
const budget = Number(process.env.PLAN_MS || 8000);

for (const name of names) {
  const rtPath = path.join(WORK, `runtime_${name}.json`);
  if (!fs.existsSync(rtPath)) { console.log(name.padEnd(16), "no runtime"); continue; }
  const rt = JSON.parse(fs.readFileSync(rtPath, "utf8"));
  const m = buildModel(name, { runtimeDump: rt });
  const W = m.W;
  // boss 候选：楼层事件格 ∩ 敌人格
  const cands = [];
  for (const key of rt.eventCells || []) {
    const [x, y] = key.split(",").map(Number);
    const i = y * W + x;
    if (m.blockerAt.get(i) != null) cands.push({ x, y, i, b: m.blockers[m.blockerAt.get(i)] });
  }
  if (!cands.length) { console.log(name.padEnd(16), "no boss candidate"); continue; }
  const boss = cands[0];
  const rec = REC[name];
  const r = astarRoute(m, { bossCell: boss.i, maxPops: 600000, deadlineMs: budget, log: () => {} });
  if (!r.best) { console.log(`${name.padEnd(16)} rec=${String(rec).padStart(5)} 无解 pops=${r.pops} boss=${boss.b.kind}:${boss.b.id}(${boss.x},${boss.y})`); continue; }
  const ok = rec != null && r.best.finalHp > rec;
  console.log(`${name.padEnd(16)} rec=${String(rec).padStart(5)} model=${String(r.best.finalHp).padStart(6)} ${ok ? "★BEAT" : ""} boss=${boss.b.kind}:${boss.b.id}(${boss.x},${boss.y}) pops=${r.pops}`);
  if (ok) {
    const chain = reconstructPath(r.best);
    fs.writeFileSync(path.join(WORK, `route_${name}.json`), JSON.stringify({
      tower: name, record: rec, modelHp: r.best.finalHp, bossCell: boss.i, boss: { x: boss.x, y: boss.y, id: boss.b.id },
      steps: chain.map((c) => { const b = m.blockers[c.via]; return { x: b.x, y: b.y, kind: b.kind, id: b.id, bombed: !!(c.st && c.st.bombedNow) }; }),
    }, null, 1), "utf8");
  }
}
