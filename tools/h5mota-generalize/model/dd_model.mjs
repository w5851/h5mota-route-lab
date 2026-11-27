import fs from "node:fs";

const WORK = process.env.H5MOTA_WORK || ".";
import path from "node:path";

const NAME = process.argv[2] || "DD459No2";
const dir = path.join(WORK, "towers", NAME);
const rd = (f) => fs.readFileSync(path.join(dir, f), "utf8");
const js = (f) => { const s = rd(f); let b = s.slice(s.indexOf("=") + 1).trim(); if (b.endsWith(";")) b = b.slice(0, -1); return JSON.parse(b); };

const data = js("data.js");
const maps = js("maps.js");
const enemys = js("enemys.js");
const items = js("items.js");
const sb = { main: { floors: {} } };
new Function("main", rd("floors.min.js") + "; return main;")(sb.main);
const fid = Object.keys(sb.main.floors)[0];
const f = sb.main.floors[fid];

// 引擎导出的伤害表
const raw = JSON.parse(fs.readFileSync(path.join(WORK, "dmg_dd.json"), "utf8"));
const dmgData = JSON.parse(raw.result);
const DMG = new Map();
for (const row of dmgData.dmg) DMG.set(row.id, row.v);
const dmg = (enemyId, atk, def) => {
  const v = DMG.get(enemyId);
  if (!v) return null;
  const key = atk + "," + def;
  if (key in v) return v[key];
  // 越界就用最近值
  const a = Math.max(5, Math.min(45, atk)), d = Math.max(0, Math.min(45, def));
  return v[a + "," + d];
};

const W = f.map[0].length, H = f.map.length;
const cell = [];
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const t = f.map[y][x];
    const d = maps[t] || {};
    const cls = d.cls || "empty";
    let type = "floor", id = d.id || null;
    if (cls === "animates" || cls === "terrains") type = /wall|Wall/.test(id || "") ? "wall" : "floor";
    else if (cls.startsWith("enem")) type = "enemy";
    else if (cls === "items") type = "item";
    else if (cls === "npcs") type = "npc";
    cell.push({ x, y, type, id, cls, raw: t });
  }
}
const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? { type: "wall" } : cell[y * W + x]);

const enemies = cell.filter((c) => c.type === "enemy");
const itms = cell.filter((c) => c.type === "item");
const wallCount = cell.filter((c) => c.type === "wall").length;
console.log(`== ${NAME} == ${W}x${H} walls=${wallCount} enemies=${enemies.length} items=${itms.length}`);
console.log("hero:", JSON.stringify(data.firstData.hero.hp) + "/" + data.firstData.hero.atk + "/" + data.firstData.hero.def);
console.log("values:", JSON.stringify(data.values));

console.log("\n敌人伤害（初始 8/3）：");
for (const e of enemies) {
  const st = enemys[e.id] || {};
  const d0 = dmg(e.id, 8, 3);
  console.log(` (${e.x},${e.y}) ${e.id} hp=${st.hp} atk=${st.atk} def=${st.def} sp=${JSON.stringify(st.special)} 初始伤害=${d0}`);
}
console.log("\n道具：");
const byId = {};
for (const it of itms) byId[it.id] = (byId[it.id] || 0) + 1;
for (const [k, v] of Object.entries(byId)) {
  const def = items[k] || {};
  console.log(` ${k} x${v} : ${String(def.text || "").replace(/\s+/g, " ").slice(0, 60)}`);
}

fs.writeFileSync(path.join(WORK, "dd_grid.json"), JSON.stringify({ W, H, cell, hero: data.firstData.hero, values: data.values, enemys, items }, null, 0), "utf8");
console.log("\n写出 dd_grid.json");
