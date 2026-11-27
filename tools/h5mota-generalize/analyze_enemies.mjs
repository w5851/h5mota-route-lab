import fs from "node:fs";

const WORK = process.env.H5MOTA_WORK || ".";
import path from "node:path";

const list = JSON.parse(fs.readFileSync(path.join(WORK, "cand_survey.json"), "utf8"));
const AURA = { 15: "领域", 16: "夹击", 18: "阻击", 24: "激光", 25: "光环", 26: "支援", 27: "捕捉", 19: "自爆", 23: "重生" };
const base = path.join(WORK, "towers");

async function get(u) {
  try { const r = await fetch(u, { headers: { "user-agent": "Mozilla/5.0" } }); return r.ok ? await r.text() : null; } catch { return null; }
}
function jsonOf(t) { let b = t.slice(t.indexOf("=") + 1).trim(); if (b.endsWith(";")) b = b.slice(0, -1); return JSON.parse(b); }

const rows = [];
for (const c of list) {
  if (!c.dir || c.err) continue;
  const dir = path.join(base, c.dir);
  fs.mkdirSync(dir, { recursive: true });
  const need = ["data.js", "maps.js", "enemys.js", "floors.min.js"];
  let ok = true;
  for (const f of need) {
    const p = path.join(dir, f);
    if (!fs.existsSync(p)) {
      const t = await get(`https://h5mota.com/games/${c.dir}/project/${f}`);
      if (!t) { ok = false; break; }
      fs.writeFileSync(p, t, "utf8");
    }
  }
  if (!ok) { rows.push({ dir: c.dir, skip: "no floors.min.js" }); continue; }
  try {
    const maps = jsonOf(fs.readFileSync(path.join(dir, "maps.js"), "utf8"));
    const enemys = jsonOf(fs.readFileSync(path.join(dir, "enemys.js"), "utf8"));
    const data = jsonOf(fs.readFileSync(path.join(dir, "data.js"), "utf8"));
    const sb = { main: { floors: {} } };
    new Function("main", fs.readFileSync(path.join(dir, "floors.min.js"), "utf8") + "; return main;")(sb.main);
    const fid = Object.keys(sb.main.floors)[0];
    const f = sb.main.floors[fid];
    const counts = {};
    for (const row of f.map) for (const t of row) {
      const d = maps[t];
      if (d && d.cls && d.cls.startsWith("enem")) counts[d.id] = (counts[d.id] || 0) + 1;
    }
    let aura = 0, tot = 0;
    const auraIds = new Set();
    for (const id of Object.keys(counts)) {
      const e = enemys[id];
      if (!e) continue;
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
