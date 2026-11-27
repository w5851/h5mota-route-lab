// 批量试搜：对若干候选塔跑 beam，打印是否能出完整路线
import { buildModel } from "./lib/model.mjs";
import { beamRoute, reconstructBeam } from "./lib/beam.mjs";

const list = (process.argv[2] || "").split(";").filter(Boolean).map((s) => {
  const [name, x, y] = s.split(",");
  return { name, x: Number(x), y: Number(y) };
});

for (const t of list) {
  try {
    const model = buildModel(t.name);
    const bossCell = t.y * model.W + t.x;
    const t0 = Date.now();
    const res = beamRoute(model, { bossCell, width: 20000, deadlineMs: 25000, log: () => {} });
    if (!res.best) { console.log(`${t.name}: NO ROUTE (${Date.now() - t0}ms)`); continue; }
    const chain = reconstructBeam(res.best);
    console.log(`${t.name}: finalHp=${res.best.finalHp} dmg=${res.best.dmg} bossDmg=${res.best.bossDmg} steps=${chain.length} (${Date.now() - t0}ms)`);
    console.log("   " + chain.map(({ via }) => { const b = model.blockers[via]; return `${b.kind[0]}:${b.id}(${b.x},${b.y})`; }).join(" "));
  } catch (e) {
    console.log(`${t.name}: ERR ${String(e.message).slice(0, 120)}`);
  }
}
