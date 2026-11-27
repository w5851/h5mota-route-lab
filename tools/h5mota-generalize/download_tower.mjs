import fs from "node:fs";

const WORK = process.env.H5MOTA_WORK || ".";
import path from "node:path";

const OUT = path.join(WORK, "towers");
const FILES = ["data.js", "maps.js", "enemys.js", "items.js", "floors.js", "floors.min.js", "project.min.js", "plugins.js", "events.js", "icons.js"];
const dirs = process.argv.slice(2);

for (const d of dirs) {
  const dir = path.join(OUT, d);
  fs.mkdirSync(dir, { recursive: true });
  const got = [];
  for (const f of FILES) {
    const u = `https://h5mota.com/games/${d}/project/${f}`;
    try {
      const r = await fetch(u, { headers: { "user-agent": "Mozilla/5.0" } });
      if (!r.ok) { continue; }
      const t = await r.text();
      fs.writeFileSync(path.join(dir, f), t, "utf8");
      got.push(`${f}:${t.length}`);
    } catch (e) {
      // ignore
    }
  }
  console.log(d, "->", got.join(" "));
}
