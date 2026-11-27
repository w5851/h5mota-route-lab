// 从 towers.json 里筛候选塔并下载 project 数据
import fs from "node:fs";
import path from "node:path";

const WORK = process.env.H5MOTA_WORK || ".";
const towers = JSON.parse(fs.readFileSync(path.join(WORK, "towers.json"), "utf8"));

const maxOf = (content) => {
  if (!content) return null;
  const m = [...String(content).matchAll(/当前MAX为\s*(\d+)/g)].map((x) => Number(x[1]));
  return m.length ? Math.max(...m) : null;
};

const minFloors = Number(process.env.MIN_FLOORS || 1);
const maxFloors = Number(process.env.MAX_FLOORS || 15);
const minPeople = Number(process.env.MIN_PEOPLE || 20);
const maxPeople = Number(process.env.MAX_PEOPLE || 5000);
const minMax = Number(process.env.MIN_MAX || 20);
const maxMax = Number(process.env.MAX_MAX || 5000);
const limit = Number(process.env.LIMIT || 40);

const cands = towers.filter((t) => {
  const f = Number(t.floors);
  if (f < minFloors || f > maxFloors) return false;
  const p = Number(t.people);
  if (p < minPeople || p > maxPeople) return false;
  const mx = maxOf(t.content);
  if (mx == null || mx < minMax || mx > maxMax) return false;
  return true;
}).map((t) => ({ name: t.name, dir: t.dir || t.name, floors: Number(t.floors), people: Number(t.people), max: maxOf(t.content), hot: Number(t.hot), score: Number(t.score) }));

cands.sort((a, b) => a.max - b.max);
console.log(`candidates: ${cands.length}`);
const picked = cands.slice(0, limit);
fs.writeFileSync(path.join(WORK, "cands1.json"), JSON.stringify(cands, null, 1), "utf8");
console.log(picked.map((c) => `${c.name} floors=${c.floors} max=${c.max} people=${c.people}`).join("\n"));

// 下载
for (const c of picked) {
  const dir = path.join(WORK, "towers", c.dir);
  if (fs.existsSync(path.join(dir, "floors.min.js"))) continue;
  fs.mkdirSync(dir, { recursive: true });
  for (const f of ["data.js", "maps.js", "enemys.js", "items.js", "floors.min.js", "plugins.js", "events.js", "icons.js", "functions.js"]) {
    const u = `https://h5mota.com/games/${c.dir}/project/${f}`;
    try {
      const r = await fetch(u, { headers: { "user-agent": "Mozilla/5.0" } });
      if (!r.ok) continue;
      fs.writeFileSync(path.join(dir, f), await r.text(), "utf8");
    } catch (e) { /* ignore */ }
  }
  console.log("downloaded", c.dir);
}
