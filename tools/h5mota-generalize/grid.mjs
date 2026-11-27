import fs from "node:fs";

const WORK = process.env.H5MOTA_WORK || ".";
import path from "node:path";

const name = process.argv[2];
const dir = path.join(WORK, "towers", name);
const rd = (f) => fs.readFileSync(path.join(dir, f), "utf8");
const j = (f) => { let b = rd(f).slice(rd(f).indexOf("=") + 1).trim(); if (b.endsWith(";")) b = b.slice(0, -1); return JSON.parse(b); };
const maps = j("maps.js");
const sb = { main: { floors: {} } };
new Function("main", rd("floors.min.js") + "; return main;")(sb.main);
const fid = Object.keys(sb.main.floors)[0];
const f = sb.main.floors[fid];

const sym = (t) => {
  const d = maps[t];
  if (!d) return "?";
  const c = d.cls, id = d.id || "";
  if (c === "terrains") {
    if (/Door/.test(id)) return id[0].toUpperCase();   // Y/B/R door
    if (/Wall/.test(id)) return "#";
    if (/lava/i.test(id)) return "^";
    return ".";
  }
  if (c === "animates") return /wall|lava/i.test(id) ? "#" : ".";
  if (c.startsWith("enem")) return "E";
  if (c === "items") return "i";
  if (c === "npcs") return "N";
  return ".";
};
console.log(`== ${name} ${f.map.length}x${f.map[0].length} ==`);
for (let y = 0; y < f.map.length; y++) {
  let line = "";
  for (let x = 0; x < f.map[y].length; x++) {
    let s = sym(f.map[y][x]);
    if (f.events && f.events[`${x},${y}`]) s = "!";
    line += s;
  }
  console.log(line);
}
// 门统计
const doors = {};
for (const row of f.map) for (const t of row) {
  const d = maps[t] || {};
  if (d.cls === "terrains" && /Door/.test(d.id || "")) doors[d.id] = (doors[d.id] || 0) + 1;
  if (d.cls === "animates" && /wall|lava/i.test(d.id || "")) { const k = "anim:" + d.id; doors[k] = (doors[k] || 0) + 1; }
}
console.log("门/墙:", JSON.stringify(doors));
