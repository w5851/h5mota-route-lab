import fs from "node:fs";
import path from "node:path";

const WORK = process.env.H5MOTA_WORK || ".";

const towers = JSON.parse(fs.readFileSync(path.join(WORK, "towers.json"), "utf8"));
const maxes = (c) => { const o = []; const re = /当前MAX为\s*(\d+)/g; let m; while ((m = re.exec(c || ""))) o.push(Number(m[1])); return o; };
const rows = towers
  .filter((t) => !t.hidden && !Number(t.private) && Number(t.floors) === 1)
  .map((t) => ({ dir: (t.link || "/games/x/").split("/")[2], max: Math.max(0, ...maxes(t.content)), people: Number(t.people) || 0, win: Number(t.stat_win) || 0 }))
  .filter((t) => t.max >= 50 && t.max <= 5000 && t.people >= 20 && t.people <= 600)
  .sort((a, b) => a.people - b.people);
console.log("候选数:", rows.length);
console.log("dir | MAX | people | win");
for (const r of rows.slice(0, 45)) console.log(`${r.dir} | ${r.max} | ${r.people} | ${r.win}`);
fs.writeFileSync(path.join(WORK, "cand_lowpop.json"), JSON.stringify(rows, null, 1), "utf8");
