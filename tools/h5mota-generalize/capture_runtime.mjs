// Capture a complete local H5Mota runtime (index.html + libs + project) for one tower so
// replay_native.py can play a native route with every external request blocked.
// Usage: node capture_runtime.mjs <tower> --out DIR [--keep-going]
// Only same-origin files under the tower directory are stored; every other request is recorded
// in manifest.json as external so a reviewer can see exactly what was left out.
import { mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { chromium } from "playwright";

const [tower, ...rest] = process.argv.slice(2);
if (!tower) throw new Error("Usage: node capture_runtime.mjs <tower> --out DIR");
const outIdx = rest.indexOf("--out");
const out = resolve(outIdx >= 0 ? rest[outIdx + 1] : join(process.env.H5MOTA_WORK || ".", "runtime", tower));
const base = `https://h5mota.com/games/${tower}/`;
const basePath = new URL(base).pathname;

// Prefer a machine-installed Chrome (same fallback replay_native.py uses) so a fresh checkout
// needs no `playwright install` and both steps hash/execute the same browser build.
const chrome = process.env.CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const browser = await chromium.launch({
  headless: true, executablePath: existsSync(chrome) ? chrome : undefined,
  args: ["--no-sandbox", "--mute-audio"],
});
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const page = await ctx.newPage();
const saved = new Map(), external = new Map(), failed = [];
page.on("response", async (r) => {
  const u = new URL(r.request().url());
  if (u.origin !== "https://h5mota.com") { external.set(r.url(), r.status()); return; }
  if (!u.pathname.startsWith(basePath)) { external.set(r.url(), r.status()); return; }
  // The directory URL is the start page; store it under the name the runtime expects on disk.
  const rel = decodeURIComponent(u.pathname.slice(basePath.length)) || "index.html";
  if (rel.endsWith("/")) return;
  try {
    const buf = await r.body();
    saved.set(rel, buf);
  } catch (e) { failed.push(rel + ": " + String(e).slice(0, 120)); }
});
await page.goto(base, { waitUntil: "load", timeout: 120000 });
await page.waitForFunction(() => typeof window.core !== "undefined" && window.core.status, null, { timeout: 120000 });
await page.waitForTimeout(4000);
// A start press pulls the remaining lazily loaded material (images/animates/sounds).
await page.evaluate(() => { try { core.events.startGame(""); } catch (e) {} });
await page.waitForTimeout(6000);
for (let i = 0; i < 20; i++) { await page.keyboard.press("Enter"); await page.waitForTimeout(200); }
await page.waitForTimeout(2000);
await browser.close();

for (const [rel, buf] of saved) {
  if (rel.split("/").some((p) => p === "..")) throw new Error("unsafe path " + rel);
  const dest = join(out, rel);
  await mkdir(dirname(dest), { recursive: true });
  await writeFile(dest, buf);
}
await mkdir(out, { recursive: true });
await writeFile(join(out, "capture-manifest.json"), JSON.stringify({
  tower, base, capturedAt: new Date().toISOString(), files: saved.size,
  paths: [...saved.keys()].sort(), external: [...external].map(([u, s]) => ({ url: u, status: s })), failed,
}, null, 2) + "\n", "utf8");
console.log(JSON.stringify({ out, files: saved.size, external: external.size, failed }, null, 2));
