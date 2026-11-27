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
// 忽略墙/门/怪，看起点能否连到 boss 邻格
const seen = new Uint8Array(W * H);
const q = [12 * W + 5]; seen[q[0]] = 1;
while (q.length) {
  const c = q.pop(); const cx = c % W, cy = (c / W) | 0;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const nx = cx + dx, ny = cy + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
    const ni = ny * W + nx; if (seen[ni]) continue; seen[ni] = 1; q.push(ni);
  }
}
console.log("全部忽略障碍时可达:", seen[7] ? "boss 可达" : "boss 不可达");
// 只把墙当障碍（门/怪可过）
const seen2 = new Uint8Array(W * H); const q2 = [12 * W + 5]; seen2[q2[0]] = 1;
while (q2.length) {
  const c = q2.pop(); const cx = c % W, cy = (c / W) | 0;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const nx = cx + dx, ny = cy + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
    const ni = ny * W + nx; if (seen2[ni]) continue;
    if (g[ni].t === "wall") continue;
    seen2[ni] = 1; q2.push(ni);
  }
}
console.log("仅墙为障碍时 boss 邻格 (7,1) 可达:", seen2[7 * W + 1] ? "是" : "否", " (8,1) 可达:", seen2[1 * W + 8] ? "是" : "否");
// 拆墙最少数量：BFS 带上"已拆墙数"
const best = new Int32Array(W * H).fill(1e9);
const dq = [[12 * W + 5, 0]]; best[12 * W + 5] = 0;
while (dq.length) {
  const [c, k] = dq.shift(); const cx = c % W, cy = (c / W) | 0;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const nx = cx + dx, ny = cy + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
    const ni = ny * W + nx;
    const w = g[ni].t === "wall" ? 1 : 0;
    if (best[ni] > k + w) { best[ni] = k + w; dq.push([ni, k + w]); }
  }
}
console.log("到达 boss 格所需最少拆墙数:", best[7], "; 到 (7,1):", best[7 * W + 1]);
const line = [];
for (const [x, y] of [[7, 1], [8, 1], [7, 2], [6, 0], [9, 0]]) line.push(`(${x},${y})=${g[y * W + x].t}/${g[y * W + x].id} walls=${best[y * W + x]}`);
console.log(line.join("  "));
