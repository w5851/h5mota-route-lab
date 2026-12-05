// 公开探测：打开一个塔的页面，抓它自己发出的 /backend/ 请求与响应体，
// 目的是确认榜单/录像是否是公开数据（不需要登录态）。
// 用法: node probe_public.mjs <towerName> [url]
import { existsSync } from "node:fs";
import { chromium } from "playwright";

const tower = process.argv[2] ?? "qiyuehuoshan";
const url = process.argv[3] ?? `https://h5mota.com/tower/?name=${encodeURIComponent(tower)}`;
const chrome = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const browser = await chromium.launch({ headless: true, executablePath: existsSync(chrome) ? chrome : undefined, args: ["--mute-audio"] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await ctx.newPage();
const seen = [];
page.on("response", async (r) => {
  const u = r.url();
  if (!/\/backend\//.test(u)) return;
  let body = null;
  try { body = await r.text(); } catch { /* opaque */ }
  if (body && body.length > 200000) body = body.slice(0, 200000) + "…";
  seen.push({ url: u, status: r.status(), body });
});
await page.goto(url, { waitUntil: "networkidle", timeout: 90000 }).catch(() => {});
await page.waitForTimeout(4000);
const text = (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, " ").slice(0, 600);
await browser.close();
console.log("page text:", text);
console.log("backend calls:", seen.length);
for (const s of seen) {
  console.log("\n---", s.status, s.url);
  console.log((s.body ?? "").slice(0, 700));
}
