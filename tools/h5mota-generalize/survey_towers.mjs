import fs from "node:fs";
import path from "node:path";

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
  const base = `https://h5mota.com/games/${c.dir}/project/`;
  const get = async (f) => { try { const r = await fetch(base + f, { headers: { "user-agent": "Mozilla/5.0" } }); return r.ok ? await r.text() : null; } catch { return null; } };
  const [en, fl, it] = await Promise.all([get("enemys.js"), get("floors.min.js"), get("items.js")]);
  if (!en || !fl) { out.push({ ...c, err: "nodata" }); continue; }
  let enemys = {};
  try { let b = en.slice(en.indexOf("=") + 1).trim(); if (b.endsWith(";")) b = b.slice(0, -1); enemys = JSON.parse(b); } catch { out.push({ ...c, err: "enemys" }); continue; }
  let main = { floors: {} };
  try { new Function("main", fl + "; return main;")(main); } catch { out.push({ ...c, err: "floors" }); continue; }
  const fid = Object.keys(main.floors)[0];
  const f = main.floors[fid];
  if (!f || !f.map) { out.push({ ...c, err: "nomap" }); continue; }
  // 统计：地图里出现的敌人（用 maps.js 才能映射 tile→enemy，这里用 floors 的 block 列表）
  const blocks = [];
  const seen = {};
  const collect = (arr) => { for (const b of arr || []) blocks.push(b); };
  for (const k of Object.keys(f.events || {})) seen[k] = true;
  // floors 里每个格子是 tile id，需要 maps.js 映射；这里退化为统计 events
  let enemyIds = new Set(), itemIds = new Set(), doors = 0;
  for (const k of Object.keys(f.events || {})) {
    const ev = f.events[k];
    for (const act of JSON.stringify(ev).matchAll(/"id":"([^"]+)"/g)) {
      const id = act[1];
      if (enemys[id]) enemyIds.add(id);
      else itemIds.add(id);
    }
  }
  const specs = new Set();
  let specialCount = 0;
  for (const id of enemyIds) {
    const e = enemys[id];
    if (e && e.special != null && JSON.stringify(e.special) !== "0") { specialCount++; specs.add(JSON.stringify(e.special)); }
  }
  out.push({ ...c, enemies: enemyIds.size, items: itemIds.size, specEnemies: specialCount, specs: [...specs].slice(0, 8), map: `${f.map.length}x${f.map[0].length}` });
  await new Promise((s) => setTimeout(s, 60));
}
console.log("dir | MAX | people | enemies | specEnemies | specs | map");
for (const o of out) console.log(`${o.dir} | ${o.max} | ${o.people} | ${o.enemies ?? "-"} | ${o.specEnemies ?? "-"} | ${(o.specs || []).join(",") || "-"} | ${o.map || o.err || ""}`);
fs.writeFileSync(path.join(WORK, "cand_survey.json"), JSON.stringify(out, null, 1), "utf8");
