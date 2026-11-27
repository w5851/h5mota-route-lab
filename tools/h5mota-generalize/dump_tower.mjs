// 打印单塔全貌：网格、敌人、道具、英雄初始状态、特殊格
import { loadTower, enemyStats, damageOf } from "./lib/tower.mjs";

const name = process.argv[2] || "DD459No2";
const t = loadTower(name);
const W = t.W, H = t.H;

console.log(`== ${name} ${W}x${H} floors=${t.floorIds.join(",")} ==`);
const hero = t.data.firstData && t.data.firstData.hero;
console.log("hero0:", JSON.stringify(hero));
console.log("values:", JSON.stringify(t.data.values));
console.log("firstData:", JSON.stringify(t.data.firstData));

const counts = {};
for (const c of t.cells) counts[c.type + ":" + c.id] = (counts[c.type + ":" + c.id] || 0) + 1;
console.log("cells:", JSON.stringify(counts, null, 0));

// ASCII 图
const legend = { floor: ".", wall: "#", door: "D", enemy: "E", item: "i", special: "S" };
const lines = [];
for (let y = 0; y < H; y++) {
  let s = "";
  for (let x = 0; x < W; x++) s += legend[t.cells[y * W + x].type];
  lines.push(s);
}
console.log(lines.join("\n"));

// 敌人清单
const seen = new Map();
for (const c of t.cells) {
  if (c.type !== "enemy") continue;
  const k = c.enemyId;
  if (!seen.has(k)) seen.set(k, []);
  seen.get(k).push(`${c.x},${c.y}`);
}
console.log("\n-- enemies --");
for (const [k, pos] of seen) {
  const s = enemyStats(t, k);
  const d = s ? damageOf(s, hero.atk, hero.def) : null;
  console.log(`${k} @${pos.length}处 ${pos.slice(0, 6).join(" ")}${pos.length > 6 ? " ..." : ""} hp=${s.hp} atk=${s.atk} def=${s.def} special=${s.special} 初始伤害=${d}`);
}

// 道具清单
const items = new Map();
for (const c of t.cells) {
  if (c.type !== "item") continue;
  const k = c.itemId;
  if (!items.has(k)) items.set(k, []);
  items.get(k).push(`${c.x},${c.y}`);
}
console.log("\n-- items --");
for (const [k, pos] of items) console.log(`${k} x${pos.length}: ${pos.join(" ")}`);

// 特殊格
const sp = t.cells.filter((c) => c.type === "special");
if (sp.length) console.log("\n-- special --", sp.map((c) => `${c.id}(${c.x},${c.y})`).join(" "));

// 不可破墙 / 可破墙
const walls = t.cells.filter((c) => c.type === "wall");
console.log("\n-- walls --", walls.map((c) => `${c.id}${c.canBreak ? "*" : ""}`).reduce((a, b) => (a[b] = (a[b] || 0) + 1, a), {}));
