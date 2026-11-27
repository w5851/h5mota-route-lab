import fs from "node:fs";

const WORK = process.env.H5MOTA_WORK || ".";
import path from "node:path";

const NAME = process.argv[2] || "DD459No2";
const ATK = Number(process.argv[3] || 8);
const DEF = Number(process.argv[4] || 3);
const dir = path.join(WORK, "towers", NAME);
const rd = (f) => fs.readFileSync(path.join(dir, f), "utf8");
const js = (f) => { const s = rd(f); let b = s.slice(s.indexOf("=") + 1).trim(); if (b.endsWith(";")) b = b.slice(0, -1); return JSON.parse(b); };
const maps = js("maps.js");
const sb = { main: { floors: {} } };
new Function("main", rd("floors.min.js") + "; return main;")(sb.main);
const F = sb.main.floors[Object.keys(sb.main.floors)[0]];
const W = F.map[0].length, H = F.map.length;
const raw = JSON.parse(fs.readFileSync(path.join(WORK, "dmg_dd3.json"), "utf8"));
const dd = JSON.parse(raw.result).r;
const DMG = new Map(dd.rows.map((r) => [r.id, r.v]));
const dmgOf = (id, atk, def) => {
  const t = DMG.get(id); if (!t) return null;
  const a = Math.max(5, Math.min(45, Math.round(atk))), d = Math.max(0, Math.min(45, Math.round(def)));
  const v = t[a + "," + d];
  return typeof v === "number" ? v : null;
};
const grid = [];
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const d = maps[F.map[y][x]] || {}; const id = d.id || "";
  let type = "floor";
  if (/wall/i.test(id)) type = "wall";
  else if (/Door/i.test(id)) type = "door";
  else if ((d.cls || "").startsWith("enem")) type = "enemy";
  else if (d.cls === "items") type = "item";
  grid.push({ x, y, type, id });
}
const costOf = (c) => {
  const g = grid[c];
  if (g.type === "wall") return 3000;
  if (g.type === "door") return 2000;
  if (g.type === "enemy") { const d = dmgOf(g.id, ATK, DEF); return d == null || d < 0 ? 1e6 : d; }
  return 0;
};
const N = W * H;
const INF = Number.POSITIVE_INFINITY;
const dist = new Array(N).fill(INF);
const prev = new Array(N).fill(-1);
const start = 12 * W + 5, goal = 7;
dist[start] = 0;
const inq = new Array(N).fill(false);
const q = [start]; inq[start] = true;
let iters = 0;
while (q.length && iters++ < 100000) {
  const c = q.shift(); inq[c] = false;
  const cx = c % W, cy = (c / W) | 0;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const nx = cx + dx, ny = cy + dy;
    if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
    const ni = ny * W + nx;
    const nd = dist[c] + costOf(ni);
    if (nd < dist[ni] - 1e-9) { dist[ni] = nd; prev[ni] = c; if (!inq[ni]) { inq[ni] = true; q.push(ni); } }
  }
}
console.log(`iters=${iters} atk=${ATK} def=${DEF} 到 boss 最小代价=${dist[goal]}`);
const route = [];
let c = goal, guard = 0;
while (c !== -1 && guard++ < 300) { route.push(c); c = prev[c]; }
route.reverse();
let kills = [];
for (const cell of route) {
  const g = grid[cell];
  if (g.type === "enemy") kills.push(`${g.id}@(${g.x},${g.y})=${dmgOf(g.id, ATK, DEF)}`);
  if (g.type === "wall") kills.push(`wall@(${g.x},${g.y})`);
  if (g.type === "door") kills.push(`${g.id}@(${g.x},${g.y})`);
}
console.log("路径上的阻挡：\n" + kills.join("\n"));
console.log(`路径格数 ${route.length}`);
