import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { floorData, safeName, variableData } from "../h5mota-adapter/static-project.mjs";

// The optional base and fetch function make the full download → map path testable offline.
export async function downloadTower(id, { work = process.env.H5MOTA_WORK || ".", base = "https://h5mota.com/games/", fetcher = fetch } = {}) {
  safeName(id);
  const url = new URL(encodeURIComponent(id) + "/project/", base);
  const dir = join(work, "towers", id);
  async function get(file, optional = false) {
    const r = await fetcher(new URL(file, url), { headers: { "user-agent": "Mozilla/5.0" } });
    if (r.status === 404 && optional) return null;
    if (!r.ok) throw new Error(`${id}/${file}: HTTP ${r.status}`);
    const s = await r.text();
    if (!s.trim() || /^\s*(?:<!doctype\s+html|<html)/i.test(s)) {
      if (optional) return null;
      throw new Error(`${id}/${file}: expected a project file`);
    }
    return s;
  }
  const files = new Map();
  const resources = await Promise.all(["data","maps","enemys","items"].map(async k => {
    const s = await get(k + ".js"); files.set(k + ".js", s); return variableData(s, k + "_");
  }));
  const ids = resources[0]?.main?.floorIds;
  if (!Array.isArray(ids) || !ids.length || new Set(ids).size !== ids.length)
    throw new Error(`${id}: expected distinct main.floorIds`);
  ids.forEach(safeName);
  const packed = await get("floors.min.js", true);
  const parsed = packed ? floorData(packed) : new Map();
  if (packed) files.set("floors.min.js", packed);
  for (const f of ids) {
    let floor = parsed.get(f);
    if (!floor) {
      const split = await get("floors/" + encodeURIComponent(f) + ".js");
      floor = floorData(split).get(f);
      if (!floor) throw new Error(`${id}: missing declared floor ${f}`);
    }
    // Keep split inputs current even in a previously populated cache.
    files.set(`floors/${f}.js`, `main.floors[${JSON.stringify(f)}] = ${JSON.stringify(floor)};\n`);
  }
  for (const optional of ["events.js","plugins.js","icons.js","functions.js","project.min.js"]) {
    const s = await get(optional, true);
    if (s !== null) files.set(optional, s);
  }
  // Validate all declared floors before updating any existing cached data.
  for (const [file, s] of files) {
    const dest = join(dir, file);
    await mkdir(dirname(dest), { recursive: true });
    await writeFile(dest, s);
  }
  return { dir, floors: ids, files: [...files.keys()].sort() };
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.argv[2]) throw new Error("Usage: node download_tower.mjs <tower> [...]");
  for (const name of process.argv.slice(2)) console.log(JSON.stringify(await downloadTower(name)));
}
