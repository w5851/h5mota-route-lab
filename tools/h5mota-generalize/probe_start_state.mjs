// Probe the initial hero state of a locally served runtime after a legal Easy start.
// Usage: node probe_start_state.mjs <runtimeDir> [hard]
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { existsSync } from "node:fs";
import { chromium } from "playwright";

const [dirArg, hard = "Easy"] = process.argv.slice(2);
const root = resolve(dirArg || ".");
const chrome = process.env.CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".png": "image/png", ".jpg": "image/jpeg", ".mp3": "audio/mpeg", ".h5data": "application/octet-stream" };
const server = createServer(async (req, res) => {
  try {
    const rel = decodeURIComponent(new URL(req.url, "http://x").pathname);
    const file = resolve(join(root, rel === "/" ? "index.html" : rel));
    if (!file.startsWith(root)) return res.writeHead(403).end();
    const body = await readFile(file);
    res.writeHead(200, { "content-type": MIME[extname(file).toLowerCase()] || "application/octet-stream" });
    res.end(body);
  } catch { res.writeHead(404).end(); }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const browser = await chromium.launch({ headless: true, executablePath: existsSync(chrome) ? chrome : undefined,
  args: ["--no-sandbox", "--mute-audio"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: "load" });
await page.waitForFunction(() => window.core?.dom?.startButtonGroup?.style.display === "block", null, { timeout: 90000 });
// Same path a player takes: click 开始游戏, then the difficulty button.
await page.click("#playGame");
await page.waitForTimeout(400);
const buttons = await page.$$eval("#levelChooseButtons .startButton", (els) => els.map((e) => e.innerText));
await page.click("#levelChooseButtons .startButton");
await page.waitForTimeout(1200);
for (let i = 0; i < 20 && !(await page.evaluate(() => core.status.floorId && !core.status.event?.id)); i++) {
  await page.keyboard.press("Enter"); await page.waitForTimeout(150);
}
console.log(JSON.stringify(await page.evaluate(() => ({
  hard: core.status.hard, hardFlag: core.getFlag("hard", null), seed: core.getFlag("__seed__", null),
  pos: [core.getHeroLoc("x"), core.getHeroLoc("y")], floorId: core.status.floorId,
  hero: core.status.hero, routeLen: core.status.route.length,
})), null, 1));
await browser.close();
server.close();
