// 找"白给塔"：boss 就在起始区域旁边（0 付费可达）且初始就能打过
import fs from "node:fs";
import path from "node:path";
import { analyze } from "./lib/analyze.mjs";
import { buildModel } from "./lib/model.mjs";

const WORK = process.env.H5MOTA_WORK || ".";
const towers = JSON.parse(fs.readFileSync(path.join(WORK, "towers.json"), "utf8"));
const maxOf = (content) => {
  const m = [...String(content || "").matchAll(/当前MAX为\s*(\d+)/g)].map((x) => Number(x[1]));
  return m.length ? Math.max(...m) : null;
};
const recordOf = (name) => {
  const t = towers.find((x) => x.name === name);
  return t ? maxOf(t.content) : null;
};

const dirs = fs.readdirSync(path.join(WORK, "towers")).filter((d) => fs.existsSync(path.join(WORK, "towers", d, "floors.min.js")) && fs.existsSync(path.join(WORK, `dmg_${d}.json`)));
const rows = [];
for (const name of dirs) {
  let info, model;
  try { info = analyze(name); model = buildModel(name); } catch (e) { continue; }
  if (!info || !info.boss) continue;
  const rec = recordOf(name);
  if (rec == null) continue;
  const bossCell = info.boss.y * model.W + info.boss.x;
  const bi = model.blockerAt.get(bossCell);
  if (bi == null) continue;
  const b = model.blockers[bi];
  // 起始区域是否邻接 boss（门/怪/墙均可，代价另算）
  const startMask = 1n << BigInt(model.startComp);
  const reachableNow = [];
  for (let i = 0; i < model.blockers.length; i++) {
    const bb = model.blockers[i];
    let ok = false;
    for (const c of bb.adj) if (((startMask >> BigInt(c)) & 1n) === 1n) { ok = true; break; }
    if (ok) reachableNow.push(i);
  }
  const bossAdjacent = reachableNow.includes(bi);
  if (!bossAdjacent) continue;
  const dmg = model.enemyDamage(b.enemyId, model.hero.atk, model.hero.def);
  const pool = model.hero.hp;
  rows.push({ name, rec, boss: b.enemyId, bossDmg: dmg, hp: pool, final: dmg == null ? null : pool - dmg, beat: dmg != null && pool - dmg > rec });
}
rows.sort((a, b) => (b.final ?? -1e9) - (a.final ?? -1e9));
for (const r of rows) console.log(`${r.beat ? "BEAT " : "     "}${r.name.padEnd(22)} rec=${String(r.rec).padStart(5)} bossDmg=${String(r.bossDmg).padStart(6)} hp=${String(r.hp).padStart(5)} final=${r.final}`);
