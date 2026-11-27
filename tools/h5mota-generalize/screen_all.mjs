// 全量筛查：对 Work 下所有已下载塔输出可打性指标
import fs from "node:fs";
import path from "node:path";
import { analyze } from "./lib/analyze.mjs";
import { buildModel } from "./lib/model.mjs";
import { minPaymentsToBoss } from "./lib/screen.mjs";

const WORK = process.env.H5MOTA_WORK || ".";
const only = process.argv.slice(2);
const dirs = only.length ? only : fs.readdirSync(path.join(WORK, "towers")).filter((d) => fs.existsSync(path.join(WORK, "towers", d, "floors.min.js")));

const rows = [];
for (const n of dirs) {
  try {
    const a = analyze(n);
    if (a.error || !a.boss) continue;
    const model = buildModel(n);
    const bossCell = a.boss.y * model.W + a.boss.x;
    const st = minPaymentsToBoss(model, bossCell);
    // boss 在各攻防下的代价（用引擎真值表；没有表则用公式兜底）
    const bossDmg = (atk, def) => model.enemyDamage(a.boss.id, atk, def);
    const dAtMax = bossDmg(a.atkMax, a.defMax);
    const dAtHero = bossDmg(a.hero.atk, a.hero.def);
    rows.push({
      name: n, W: a.W, H: a.H, max: null,
      minPay: st.reachable ? st.depth : -1,
      pool: a.hpPool, atkMax: a.atkMax, defMax: a.defMax,
      keys: a.keys, picks: a.picks, doors: a.counts.door, walls: a.counts.wall, enem: a.counts.enemy,
      bossDmgMax: dAtMax, bossDmgHero: dAtHero,
      headroom: dAtMax == null ? null : a.hpPool - dAtMax,
      comps: model.nComp,
    });
  } catch (e) {
    // 忽略
  }
}
rows.sort((x, y) => (x.minPay < 0 ? 99 : x.minPay) - (y.minPay < 0 ? 99 : y.minPay) || (y.headroom ?? -1e9) - (x.headroom ?? -1e9));
for (const r of rows) {
  console.log(`${r.name.padEnd(22)} ${r.W}x${r.H} comps=${String(r.comps).padStart(3)} minPay=${String(r.minPay).padStart(2)} pool=${String(r.pool).padStart(5)} atkMax=${r.atkMax} defMax=${r.defMax} keys=${r.keys} picks=${r.picks} d=${r.doors} w=${r.walls} e=${r.enem} bossDmgMax=${r.bossDmgMax} headroom=${r.headroom}`);
}
fs.writeFileSync(path.join(WORK, "screen.json"), JSON.stringify(rows, null, 1), "utf8");
