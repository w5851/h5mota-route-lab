import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { readProjectFloor, safeName, variableData } from "../h5mota-adapter/static-project.mjs";

export async function openSurvey(name, selectedFloor) {
  const dir = join(process.env.H5MOTA_WORK || ".", "towers", safeName(name));
  const read = async (k) => variableData(await readFile(join(dir, k + ".js"), "utf8"), k + "_");
  const [data, maps] = await Promise.all([read("data"), read("maps")]);
  const id = selectedFloor ?? data.firstData.floorId ?? data.main.floorIds[0];
  if (!data.main.floorIds.includes(id)) throw new Error(`Unknown floor: ${id}`);
  const floor = await readProjectFloor(dir, id);
  return { data, read, survey: surveyFloor(floor, maps) };
}
// Count tiles actually placed on the map; event strings are a separate input.
export function describeTile(tile, d) {
  if (tile === 0) return ["empty", "."];
  if (!d) return ["unknown", "?"];
  if (d.trigger === "openDoor" || d.cls === "doors" || /Door$/i.test(d.id || "") || Object.keys(d.doorInfo?.keys ?? {}).length)
    return ["door", /^yellow/i.test(d.id) ? "Y" : /^blue/i.test(d.id) ? "B" : /^red/i.test(d.id) ? "R" : "D"];
  if (d.cls === "enemys" || d.cls === "enemy48") return ["enemy", "E"];
  if (d.cls === "items") return ["item", "i"];
  if (d.cls === "npcs" || d.cls === "npc48") return ["npc", "N"];
  if (/wall/i.test(d.id)) return ["wall", "#"];
  if (/lava/i.test(d.id)) return ["lava", "^"];
  return ["other", "~"]; // Known tile, movement semantics not inferred here.
}
export function surveyFloor(f, maps) {
  const rows = [], totals = {}, byId = { door: Object.create(null), enemy: Object.create(null), item: Object.create(null) }, cells = [];
  for (const [y, row] of f.map.entries()) {
    let line = "";
    for (const [x, tile] of row.entries()) {
      const d = maps[tile], [kind, glyph] = describeTile(tile, d);
      const id = d?.id || String(tile);
      totals[kind] = (totals[kind] || 0) + 1;
      if (Object.hasOwn(byId, kind)) {
        const group = byId[kind];
        group[id] = (group[id] || 0) + 1;
        cells.push({ x, y, kind, id });
      }
      line += f.events?.[`${x},${y}`] != null ? "!" : glyph;
    }
    rows.push(line);
  }
  return { floorId:f.floorId, width:Math.max(...f.map.map(r => r.length)), height:f.map.length, rows, totals, byId, cells };
}
