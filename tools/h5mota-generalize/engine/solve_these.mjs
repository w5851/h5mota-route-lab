// 对指定塔逐个求解并与榜单记录比较
import fs from "node:fs";
import path from "node:path";
const LIB = "../lib/";
const { buildModel } = await import(LIB + "model.mjs");
const { astarRoute, reconstructPath } = await import(LIB + "astar.mjs");
const { analyze } = await import(LIB + "analyze.mjs");

const WORK = process.env.H5MOTA_WORK || ".";
const REC = JSON.parse(fs.readFileSync(path.join(WORK, "records.json"), "utf8"));
const names = process.argv.slice(2);
const budget = Number(process.env.PLAN_MS || 8000);

for (const name of names) {
  let a, m;
  try { a = analyze(name); m = buildModel(name); } catch (e) { console.log(name.padEnd(16), "ERR", e.message); continue; }
  const W = m.W;
  if (!a.boss) { console.log(name.padEnd(16), "no boss"); continue; }
  const bossCell = a.boss.y * W + a.boss.x;
  if (m.blockerAt.get(bossCell) == null) { console.log(name.padEnd(16), "boss 不是 blocker"); continue; }
  const r = astarRoute(m, { bossCell, maxPops: 600000, deadlineMs: budget, log: () => {} });
  const rec = REC[name];
  if (!r.best) { console.log(`${name.padEnd(16)} rec=${String(rec).padStart(5)} 无解 pops=${r.pops}`); continue; }
  const ok = rec != null && r.best.finalHp > rec;
  console.log(`${name.padEnd(16)} rec=${String(rec).padStart(5)} model=${String(r.best.finalHp).padStart(6)} ${ok ? "★BEAT" : ""} pops=${r.pops}`);
  if (ok) {
    const chain = reconstructPath(r.best);
    fs.writeFileSync(path.join(WORK, `route_${name}.json`), JSON.stringify({ tower: name, finalHp: r.best.finalHp, bossCell, steps: chain.map((c) => { const b = m.blockers[c.via]; return { x: b.x, y: b.y, kind: b.kind, id: b.id, bombed: !!(c.st && c.st.bombedNow) }; }) }, null, 1), "utf8");
  }
}
