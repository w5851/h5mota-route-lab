import { openSurvey } from "./tile-survey.mjs";
const [name, id] = process.argv.slice(2);
const { survey: s } = await openSurvey(name, id);
console.log(`== ${name}/${s.floorId} ${s.width}x${s.height} ==`);
console.log(s.rows.join("\n"));
console.log("格子:", JSON.stringify(s.totals), "门:", JSON.stringify(s.byId.door));
