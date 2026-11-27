import fs from "node:fs";

const WORK = process.env.H5MOTA_WORK || ".";
import path from "node:path";

const name = process.argv[2];
const dir = path.join(WORK, "towers", name);
const rd = (f) => fs.readFileSync(path.join(dir, f), "utf8");
const loadJson = (f) => {
  const s = rd(f);
  let b = s.slice(s.indexOf("=") + 1).trim();
  if (b.endsWith(";")) b = b.slice(0, -1);
  return JSON.parse(b);
};
const data = loadJson("data.js");
const maps = loadJson("maps.js");
const enemys = loadJson("enemys.js");
const items = loadJson("items.js");
const sandbox = { main: { floors: {} } };
new Function("main", rd("floors.min.js") + "; return main;")(sandbox.main);
const ids = Object.keys(sandbox.main.floors);
const f = sandbox.main.floors[ids[0]];

console.log(`== ${name} == floors=${ids.length} map=${f.map.length}x${f.map[0].length} hero=${JSON.stringify(data.firstData.hero.hp)}/${data.firstData.hero.atk}/${data.firstData.hero.def}`);
console.log("values:", JSON.stringify(data.values));

const cnt = {};
const cells = [];
for (let y = 0; y < f.map.length; y++) {
  for (let x = 0; x < f.map[y].length; x++) {
    const t = f.map[y][x];
    const d = maps[t] || {};
    if (!d.cls) continue;
    const key = `${d.cls}:${d.id}`;
    cnt[key] = (cnt[key] || 0) + 1;
    if (["enemys", "enemy48", "items", "doors", "npcs", "npc48", "terrains", "animates"].includes(d.cls)) {
      cells.push({ x, y, cls: d.cls, id: d.id });
    }
  }
}
console.log("\n对象统计:");
for (const [k, v] of Object.entries(cnt).sort((a, b) => b[1] - a[1])) {
  if (k.startsWith("terrains") || k.startsWith("animates")) continue;
  console.log(` ${k} x${v}`);
}
console.log("\n关键格（敌人/道具/门）:");
for (const c of cells) {
  if (c.cls === "terrains" || c.cls === "animates") continue;
  let extra = "";
  if (c.cls.startsWith("enem")) { const e = enemys[c.id] || {}; extra = `hp=${e.hp} atk=${e.atk} def=${e.def} money=${e.money} sp=${e.special}`; }
  if (c.cls === "items") { const it = (items.items || {})[c.id] || {}; extra = it.text ? String(it.text).replace(/\s+/g, " ").slice(0, 40) : ""; }
  console.log(` (${c.x},${c.y}) ${c.cls}:${c.id} ${extra}`);
}
