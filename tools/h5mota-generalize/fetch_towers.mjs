import fs from "node:fs";
import path from "node:path";

const WORK = process.env.H5MOTA_WORK || ".";

const BASE = "https://h5mota.com/backend/towers/list.php";
const OUT = path.join(WORK, "towers.json");

async function getPage(page) {
  const url = `${BASE}?sections=[]&colors=[]&scope=section&sortmode=hot&page=${page}&tags=[]&mod_of_str=`;
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers: { "user-agent": "Mozilla/5.0" } });
      if (!r.ok) throw new Error("http " + r.status);
      return await r.json();
    } catch (e) {
      if (i === 2) throw e;
      await new Promise((s) => setTimeout(s, 800));
    }
  }
}

const first = await getPage(1);
const total = first.total;
const perPage = first.towers.length;
const pages = Math.ceil(total / perPage);
console.log("total", total, "perPage", perPage, "pages", pages);

const all = [...first.towers];
for (let p = 2; p <= pages; p++) {
  const d = await getPage(p);
  all.push(...(d.towers || []));
  if (p % 25 === 0) console.log("page", p, "got", all.length);
}
fs.writeFileSync(OUT, JSON.stringify(all, null, 1), "utf8");
console.log("saved", all.length, "towers ->", OUT);
