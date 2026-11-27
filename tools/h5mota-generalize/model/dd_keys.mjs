import fs from "node:fs";

const WORK = process.env.H5MOTA_WORK || ".";
import path from "node:path";

const NAME = process.argv[2] || "DD459No2";
const dir = path.join(WORK, "towers", NAME);
const rd = (f) => fs.readFileSync(path.join(dir, f), "utf8");
const js = (f) => { const s = rd(f); let b = s.slice(s.indexOf("=") + 1).trim(); if (b.endsWith(";")) b = b.slice(0, -1); return JSON.parse(b); };
const maps = js("maps.js");
const sb = { main: { floors: {} } };
new Function("main", rd("floors.min.js") + "; return main;")(sb.main);
const F = sb.main.floors[Object.keys(sb.main.floors)[0]];
const W = F.map[0].length, H = F.map.length;
const g = [];
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const d = maps[F.map[y][x]] || {}; const id = d.id || "";
  let t = "floor";
  if (/wall/i.test(id)) t = "wall"; else if (/Door/i.test(id)) t = "door";
  else if ((d.cls || "").startsWith("enem")) t = "enemy"; else if (d.cls === "items") t = "item";
  g.push({ x, y, t, id });
}
// 以「门」为代价的 Dijkstra：到达每格至少需要开几扇门（墙/怪视为可通行，后续再算）
const INF = 1e9;
const best = new Int32Array(W * H).fill(INF);
const start = 12 * W + 5;
best[start] = 0;
const pq = [[0, start]];
while (pq.length) {
  pq.sort((a, b) => a[0] - b[0]);
  const [k, c] = pq.shift();
  if (k > best[c]) continue;
  const cx = c % W, cy = (c / W) | 0;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const nx = cx + dx, ny = cy + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
    const ni = ny * W + nx;
    const w = g[ni].t === "door" ? 1 : 0;
    if (best[ni] > k + w) { best[ni] = k + w; pq.push([k + w, ni]); }
  }
}
console.log("道具（钥匙/镐/炸弹/飞行器）位置与所需开门数：");
for (let i = 0; i < W * H; i++) {
  const c = g[i];
  if (c.t !== "item") continue;
  if (!["yellowKey", "blueKey", "pickaxe", "bomb", "centerFly"].includes(c.id)) continue;
  console.log(` (${c.x},${c.y}) ${c.id}  需开门数=${best[i] === INF ? "∞" : best[i]}`);
}
const bossDoors = best[7];
console.log(`\n到 boss(7,0) 至少需要开 ${bossDoors === INF ? "∞" : bossDoors} 扇门`);
// 黄/蓝门分别统计
let yCount = 0, bCount = 0;
