import fs from "node:fs";
import path from "node:path";
import { downloadTower } from "./download_tower.mjs";
import { openSurvey } from "./tile-survey.mjs";

const WORK = process.env.H5MOTA_WORK || ".";

// 从塔表里选候选，逐个统计复杂度
const towers = JSON.parse(fs.readFileSync(path.join(WORK, "towers.json"), "utf8"));
function maxes(c) { const out = []; const re = /当前MAX为\s*(\d+)/g; let m; while ((m = re.exec(c || ""))) out.push(Number(m[1])); return out; }
const cands = towers.filter((t) => !t.hidden && !Number(t.private) && Number(t.floors) === 1)
  .map((t) => ({ name: t.name, dir: (t.link || "/games/x/").split("/")[2], max: Math.max(...maxes(t.content), 0), people: Number(t.people) || 0 }))
  .filter((t) => t.max >= 30 && t.max <= 3000 && t.people >= 100)
  .sort((a, b) => b.people - a.people)
  .slice(0, 28);

const out = [];
for (const c of cands) {
  try {
    let p;
    try { p = await openSurvey(c.dir); }
    catch (e) { if (e.code !== "ENOENT") throw e; await downloadTower(c.dir); p = await openSurvey(c.dir); }
    const enemys = await p.read("enemys"), {byId, totals, width, height} = p.survey;
    const specialKinds = Object.keys(byId.enemy).filter(id => {
      if (!enemys[id]) throw new Error(`Missing enemy definition: ${id}`);
      return [enemys[id].special].flat().some(s => Number(s) > 0);
    });
    out.push({ ...c, enemies:Object.keys(byId.enemy).length, enemyCells:totals.enemy ?? 0,
      items:Object.keys(byId.item).length, specEnemies:specialKinds.length,
      specs:[...new Set(specialKinds.map(id => JSON.stringify(enemys[id].special)))].slice(0,8),
      map:`${width}x${height}` });
  } catch (e) {
    out.push({ ...c, err: String(e.message) });
  }
  await new Promise((s) => setTimeout(s, 60));
}
console.log("dir | MAX | people | enemies | specEnemies | specs | map");
for (const o of out) console.log(`${o.dir} | ${o.max} | ${o.people} | ${o.enemies ?? "-"} | ${o.specEnemies ?? "-"} | ${(o.specs || []).join(",") || "-"} | ${o.map || o.err || ""}`);
fs.writeFileSync(path.join(WORK, "cand_survey.json"), JSON.stringify(out, null, 1), "utf8");
