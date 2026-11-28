// 用运行时快照里的 winCells（floors[fid].afterBattle 里含 win 的格）当 boss 格，批量求解并与记录比较
import fs from "node:fs";
import path from "node:path";
const LIB = "../lib/";
const { buildModel } = await import(LIB + "model.mjs");
const { astarRoute, reconstructPath } = await import(LIB + "astar.mjs");

const WORK = process.env.H5MOTA_WORK || ".";
const REC = JSON.parse(fs.readFileSync(path.join(WORK, "records.json"), "utf8"));
const budget = Number(process.env.PLAN_MS || 6000);
const out = [];
const files = fs.readdirSync(WORK).filter((f) => /^runtime_.*\.json$/.test(f));

for (const f of files) {
  const name = f.replace(/^runtime_/, "").replace(/\.json$/, "");
  let rt, m;
  try { rt = JSON.parse(fs.readFileSync(path.join(WORK, f), "utf8")); } catch (e) { continue; }
  if (!rt.winCells || !rt.winCells.length) { out.push({ name, rec: REC[name], tag: "no winCells" }); continue; }
  try { m = buildModel(name, { runtimeDump: rt }); } catch (e) { out.push({ name, rec: REC[name], tag: "model err" }); continue; }
  const W = m.W;
  let best = null;
  for (const key of rt.winCells) {
    const [x, y] = key.split(",").map(Number);
    const i = y * W + x;
    const bi = m.blockerAt.get(i);
    if (bi == null) continue;
    const r = astarRoute(m, { bossCell: i, maxPops: 600000, deadlineMs: budget, log: () => {} });
    if (r.best && (!best || r.best.finalHp > best.hp)) best = { hp: r.best.finalHp, cell: i, x, y, pops: r.pops, route: reconstructPath(r.best), id: m.blockers[bi].id };
  }
  const rec = REC[name];
  if (!best) { out.push({ name, rec, tag: "no route" }); continue; }
  const beat = rec != null && best.hp > rec;
  out.push({ name, rec, hp: best.hp, beat, boss: `${best.x},${best.y}:${best.id}` });
  if (beat) {
    fs.writeFileSync(path.join(WORK, `route_${name}.json`), JSON.stringify({
      tower: name, record: rec, modelHp: best.hp, bossCell: best.cell, bossId: best.id,
      steps: best.route.map((c) => {
        if (c.via === -1) return { kind: "fly" };
        const b = m.blockers[c.via];
        return { x: b.x, y: b.y, kind: b.kind, id: b.id, bombed: !!(c.st && c.st.bombedNow) };
      }),
    }, null, 1), "utf8");
  }
}
fs.writeFileSync(path.join(WORK, "batch_win.json"), JSON.stringify(out, null, 1), "utf8");
const beats = out.filter((x) => x.beat);
const solved = out.filter((x) => x.hp != null);
solved.sort((a, b) => (b.hp - b.rec) - (a.hp - a.rec));
console.log(`总 ${out.length} 座；能定位 boss ${out.filter((x) => x.tag == null || x.hp != null).length}；有解 ${solved.length}；超记录 ${beats.length}`);
for (const x of solved.slice(0, 15)) console.log(`${x.beat ? "★BEAT " : "      "}${x.name.padEnd(22)} rec=${String(x.rec).padStart(6)} model=${String(x.hp).padStart(6)} boss=${x.boss}`);
