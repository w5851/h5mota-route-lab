// 检查塔是否含"动态机制"，用于挑回放靶子
import fs from "node:fs";
import path from "node:path";

const WORK = process.env.H5MOTA_WORK || ".";
const names = process.argv.slice(2);

for (const name of names) {
  const dir = path.join(WORK, "towers", name);
  const fp = path.join(dir, "floors.min.js");
  if (!fs.existsSync(fp)) { console.log(name, "no floors"); continue; }
  const box = { main: { floors: {} } };
  new Function("main", fs.readFileSync(fp, "utf8") + "\n;return main;")(box.main);
  const floors = box.main.floors;
  const info = [];
  for (const [fid, F] of Object.entries(floors)) {
    const nonEmpty = (v) => v && ((Array.isArray(v) && v.length) || (typeof v === "object" && Object.keys(v).length));
    const flags = [];
    if (nonEmpty(F.autoEvent)) flags.push("autoEvent");
    if (nonEmpty(F.eachArrive)) flags.push("eachArrive");
    if (nonEmpty(F.events)) flags.push("events:" + Object.keys(F.events).length);
    if (nonEmpty(F.beforeBattle)) flags.push("beforeBattle");
    if (nonEmpty(F.afterBattle)) flags.push("afterBattle:" + Object.keys(F.afterBattle).join("/"));
    const txt = JSON.stringify(F);
    if (/moveEnemyOnPoint|setEnemyOnPoint/.test(txt)) flags.push("enemyMove");
    info.push(`${fid}[${flags.join(",") || "static"}]`);
  }
  // data.flags
  let flagInfo = "";
  try {
    const s = fs.readFileSync(path.join(dir, "project.min.js"), "utf8");
    const m = s.match(/flags:\{[^}]{0,400}/);
    if (m) flagInfo = m[0].slice(0, 200);
  } catch (e) { /* ignore */ }
  console.log(`${name}: ${info.join(" ")}\n    data.flags≈ ${flagInfo}`);
}
