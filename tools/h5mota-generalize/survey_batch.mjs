// 批量体检：目录下所有塔通吃，按"可打性"排序输出
import fs from "node:fs";
import path from "node:path";
import { analyze } from "./lib/analyze.mjs";

const WORK = process.env.H5MOTA_WORK || ".";
const dirs = process.argv.slice(2);
const names = dirs.length ? dirs : fs.readdirSync(path.join(WORK, "towers")).filter((d) => fs.existsSync(path.join(WORK, "towers", d, "floors.min.js")));

const rows = [];
for (const n of names) {
  try {
    const a = analyze(n);
    if (a.error) { console.log(n, "SKIP", a.error); continue; }
    rows.push(a);
  } catch (e) {
    console.log(n, "ERR", String(e.message).slice(0, 120));
  }
}
for (const a of rows) {
  const b = a.boss;
  const bossInfo = b ? `${b.id} hp=${b.hp} atk=${b.atk} def=${b.def} special=${b.special ?? ""}` : "NONE";
  console.log(`${a.name.padEnd(22)} ${a.W}x${a.H} wins=${a.wins.join(",") || "-"} | hero ${a.hero.hp}/${a.hero.atk}/${a.hero.def} pool=${a.hpPool} atkMax=${a.atkMax} defMax=${a.defMax} keys=${a.keys} picks=${a.picks} | ${a.counts.door}doors ${a.counts.wall}walls ${a.counts.enemy}enem | boss ${bossInfo}`);
}
