// Dump the live 13x13 map of a locally served runtime as text, using the engine's own block data.
// Usage: node dump_local_map.mjs <runtimeDir> [floorId]
import { createServer } from "node:http";
import { readFile, readFile as rf } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { existsSync } from "node:fs";
import { chromium } from "playwright";

const [dirArg, floorArg] = process.argv.slice(2);
const root = resolve(dirArg || ".");
const chrome = process.env.CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".png": "image/png", ".jpg": "image/jpeg", ".mp3": "audio/mpeg", ".h5data": "application/octet-stream" };

const server = createServer(async (req, res) => {
  try {
    const rel = decodeURIComponent(new URL(req.url, "http://x").pathname);
    const file = resolve(join(root, rel === "/" ? "index.html" : rel));
    if (!file.startsWith(root)) { res.writeHead(403).end(); return; }
    const body = await rf(file);
    res.writeHead(200, { "content-type": MIME[extname(file).toLowerCase()] || "application/octet-stream" });
    res.end(body);
  } catch { res.writeHead(404).end(); }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const port = server.address().port;

const browser = await chromium.launch({ headless: true, executablePath: existsSync(chrome) ? chrome : undefined,
  args: ["--no-sandbox", "--mute-audio"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "load" });
await page.waitForFunction(() => window.core?.dom?.startButtonGroup?.style.display === "block", null, { timeout: 90000 });
console.log(JSON.stringify(await page.evaluate(() => ({
  name: core.firstData.name, version: core.firstData.version, title: core.firstData.title,
  floors: core.floorIds, levelChoose: main.levelChoose, mf: Object.keys(core.floors),
})), null, 1));
await page.evaluate(() => core.events.startGame("Easy"));
await page.waitForTimeout(1500);
for (let i = 0; i < 20 && !(await page.evaluate(() => core.status.floorId && !core.status.event?.id)); i++) {
  await page.keyboard.press("Enter"); await page.waitForTimeout(200);
}
const dump = await page.evaluate((floorArg) => {
  const fid = floorArg || core.status.floorId;
  const F = core.floors[fid];
  const H = F.map.length, W = F.map[0].length;
  const rows = [];
  for (let y = 0; y < H; y++) {
    const cells = [];
    for (let x = 0; x < W; x++) {
      const b = core.getBlock(x, y), ev = b && b.event;
      cells.push({ x, y, id: ev ? ev.id : null, cls: ev ? ev.cls : null,
        noPass: core.noPass(x, y), canBreak: !!(ev && ev.canBreak),
        keys: ev && ev.doorInfo && ev.doorInfo.keys ? Object.keys(ev.doorInfo.keys) : null });
    }
    rows.push(cells);
  }
  return { floorId: fid, W, H, rows, hero: { x: core.getHeroLoc("x"), y: core.getHeroLoc("y"),
    hp: core.status.hero.hp, atk: core.status.hero.atk, def: core.status.hero.def,
    items: core.status.hero.items } };
}, floorArg ?? null);
const legend = (c) => (!c.id ? (c.noPass ? "#" : ".") : c.cls === "enemys" || c.cls === "enemy48" ? "E" :
  c.cls === "items" ? "i" : c.keys ? c.keys[0][0].toUpperCase() : c.canBreak ? "w" : "?");
console.log(`floor ${dump.floorId} ${dump.W}x${dump.H} hero=(${dump.hero.x},${dump.hero.y}) hp=${dump.hero.hp} atk=${dump.hero.atk} def=${dump.hero.def}`);
for (let y = 0; y < dump.H; y++) console.log(String(y).padStart(2) + " " + dump.rows[y].map(legend).join(""));
const named = [];
for (const row of dump.rows) for (const c of row) if (c.id) named.push(`${c.x},${c.y} ${c.cls}/${c.id}${c.keys ? " keys=" + c.keys : ""}${c.noPass ? " noPass" : ""}`);
console.log(named.join("\n"));
await browser.close();
server.close();
