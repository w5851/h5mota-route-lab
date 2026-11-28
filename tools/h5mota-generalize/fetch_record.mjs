// Capture the site's own record listing for one tower: the raw JSON/text the page fetches plus the
// rendered page, so a claim can cite "what the scoreboard returned at observedAt".
// Usage: node fetch_record.mjs <tower> --out DIR [--page /tower/?name=<tower>]
import { mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { createHash } from "node:crypto";
import { chromium } from "playwright";

const argv = process.argv.slice(2);
const tower = argv[0];
if (!tower) throw new Error("Usage: node fetch_record.mjs <tower> --out DIR");
const outIdx = argv.indexOf("--out");
const out = resolve(outIdx >= 0 ? argv[outIdx + 1] : join("target", "record", tower));
const pageIdx = argv.indexOf("--page");
const path = pageIdx >= 0 ? argv[pageIdx + 1] : `/tower/?name=${encodeURIComponent(tower)}`;
const url = "https://h5mota.com" + path;
const sha = (b) => createHash("sha256").update(b).digest("hex");

const chrome = process.env.CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const browser = await chromium.launch({ headless: true, executablePath: existsSync(chrome) ? chrome : undefined,
  args: ["--no-sandbox", "--mute-audio"] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await ctx.newPage();
const responses = [];
page.on("response", async (r) => {
  const u = r.url();
  if (!/backend|score|record|rank/i.test(u)) return;
  try {
    const body = await r.body();
    if (body.length > 4_000_000) return;
    responses.push({ url: u, status: r.status(), bytes: body.length, sha256: sha(body), body });
  } catch { /* opaque */ }
});
await page.goto(url, { waitUntil: "networkidle", timeout: 120000 }).catch(() => {});
await page.waitForTimeout(5000);
const text = await page.evaluate(() => document.body.innerText);
const html = await page.content();
await mkdir(out, { recursive: true });
await page.screenshot({ path: join(out, "record-page.png"), fullPage: true });
await writeFile(join(out, "record-page.html"), html, "utf8");
await writeFile(join(out, "record-page.txt"), text, "utf8");
for (const [i, r] of responses.entries()) {
  const name = `response-${i}.raw`;
  await writeFile(join(out, name), r.body);
  r.file = name;
  delete r.body;
}
await writeFile(join(out, "record-capture.json"), JSON.stringify({
  tower, url, observedAt: new Date().toISOString(), pageTextSha256: sha(Buffer.from(text, "utf8")),
  htmlSha256: sha(Buffer.from(html, "utf8")), responses,
}, null, 2) + "\n", "utf8");
console.log(JSON.stringify({ out, url, observedAt: new Date().toISOString(), responses: responses.map((r) => ({ url: r.url, status: r.status, file: r.file, sha256: r.sha256 })) }, null, 2));
await browser.close();
