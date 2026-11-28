import fs from "node:fs";

const WORK = process.env.H5MOTA_WORK || ".";
import path from "node:path";
import { openSurvey } from "./tile-survey.mjs";

const list = JSON.parse(fs.readFileSync(path.join(WORK, "cand_survey.json"), "utf8"));
const AURA = { 15: "领域", 16: "夹击", 18: "阻击", 24: "激光", 25: "光环", 26: "支援", 27: "捕捉", 19: "自爆", 23: "重生" };

const rows = [];
for (const c of list) {
  if (!c.dir || c.err) continue;
  try {
    const {data, read, survey} = await openSurvey(c.dir);
    const enemys = await read("enemys"), counts = survey.byId.enemy;
    let aura = 0, tot = 0;
    const auraIds = new Set();
    for (const id of Object.keys(counts)) {
      const e = enemys[id];
      if (!e) throw new Error(`Missing enemy definition: ${id}`);
      tot += counts[id];
      const sp = Array.isArray(e.special) ? e.special : e.special == null ? [] : [e.special];
      if (sp.some((s) => AURA[s])) { aura += counts[id]; auraIds.add(id + ":" + sp.join("/")); }
    }
    rows.push({
      dir: c.dir, max: c.max, people: c.people,
      hp: data.firstData.hero.hp, atk: data.firstData.hero.atk, def: data.firstData.hero.def,
      enemies: tot, kinds: Object.keys(counts).length, aura, auraIds: [...auraIds].slice(0, 6),
    });
  } catch (e) { rows.push({ dir: c.dir, err: String(e).slice(0, 40) }); }
  await new Promise((s) => setTimeout(s, 50));
}
rows.sort((a, b) => (a.aura ?? 999) - (b.aura ?? 999));
console.log("dir | MAX | people | hero | enemies | kinds | aura | auraIds");
for (const r of rows) console.log(`${r.dir} | ${r.max} | ${r.people} | ${r.hp}/${r.atk}/${r.def} | ${r.enemies} | ${r.kinds} | ${r.aura} | ${(r.auraIds || []).join(",")}`);
fs.writeFileSync(path.join(WORK, "cand_analyzed.json"), JSON.stringify(rows, null, 1), "utf8");
