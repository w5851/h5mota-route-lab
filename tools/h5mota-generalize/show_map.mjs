import { openSurvey } from "./tile-survey.mjs";
const [name, id] = process.argv.slice(2);
const { data, read, survey:s } = await openSurvey(name, id);
const [enemys, items] = await Promise.all([read("enemys"), read("items")]);
const hero = data.firstData.hero;
console.log(`== ${name}/${s.floorId} == floors=${data.main.floorIds.length} map=${s.width}x${s.height} hero=${hero.hp}/${hero.atk}/${hero.def}`);
console.log("values:", JSON.stringify(data.values));
console.log("对象统计:", JSON.stringify(s.byId));
for (const {x,y,kind,id} of s.cells) {
  const e = enemys[id], item = (items.items ?? items)[id];
  const extra = kind === "enemy" && e ? `hp=${e.hp} atk=${e.atk} def=${e.def} money=${e.money} sp=${e.special}`
    : kind === "item" ? (item?.text ?? "").toString().replace(/\s+/g, " ").slice(0,60) : "";
  console.log(` (${x},${y}) ${kind}:${id} ${extra}`.trimEnd());
}
