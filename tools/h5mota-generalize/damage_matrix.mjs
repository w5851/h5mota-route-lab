// 数值体检：关键敌人在不同攻防下的伤害、资源收支、boss 成本
import { buildModel } from "./lib/model.mjs";

const name = process.argv[2] || "DD459No2";
const model = buildModel(name);
const present = new Map();
for (const c of model.cells) if (c.type === "enemy") present.set(c.enemyId, (present.get(c.enemyId) || 0) + 1);

const combos = [[8, 3], [10, 4], [12, 5], [13, 6], [14, 7], [15, 9]];
console.log("enemy            count  " + combos.map(([a, d]) => `${a}/${d}`.padStart(7)).join(""));
for (const [id, cnt] of present) {
  const row = combos.map(([a, d]) => {
    const v = model.enemyDamage(id, a, d);
    return (v == null ? "X" : String(v)).padStart(7);
  }).join("");
  console.log(`${id.padEnd(17)}${String(cnt).padStart(5)}  ${row}`);
}
const totalPotion = model.cells.reduce((s, c) => s + (c.type === "item" && model.keyHp[c.itemId] ? model.keyHp[c.itemId] : 0), 0);
console.log(`\nHP 池: 初始 ${model.hero.hp} + 血瓶 ${totalPotion} = ${model.hero.hp + totalPotion}`);
const cntItem = {};
for (const c of model.cells) if (c.type === "item") cntItem[c.itemId] = (cntItem[c.itemId] || 0) + 1;
console.log("道具:", JSON.stringify(cntItem));
const cntDoor = {};
for (const c of model.cells) if (c.type === "door") cntDoor[c.id] = (cntDoor[c.id] || 0) + 1;
console.log("门:", JSON.stringify(cntDoor));
const cntWall = {};
for (const c of model.cells) if (c.type === "wall") cntWall[c.id] = (cntWall[c.id] || 0) + 1;
console.log("墙:", JSON.stringify(cntWall));
