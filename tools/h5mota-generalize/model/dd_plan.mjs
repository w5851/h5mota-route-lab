import fs from "node:fs";

const WORK = process.env.H5MOTA_WORK || ".";
import path from "node:path";

const NAME = process.argv[2] || "DD459No2";
const dir = path.join(WORK, "towers", NAME);
const rd = (f) => fs.readFileSync(path.join(dir, f), "utf8");
const js = (f) => { const s = rd(f); let b = s.slice(s.indexOf("=") + 1).trim(); if (b.endsWith(";")) b = b.slice(0, -1); return JSON.parse(b); };
const data = js("data.js"), maps = js("maps.js");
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
const V = data.values, hero0 = data.firstData.hero;
const N = W * H, BOSS = 7;
const st = { hp: hero0.hp, atk: hero0.atk, def: hero0.def, mdef: hero0.mdef || 0, ky: 0, kb: 0, pick: 1, bomb: 0, fly: 0, pos: 12 * W + 5 };
const dead = new Set();
const take = (id) => {
  if (id === "redPotion") st.hp += V.redPotion;
  else if (id === "bluePotion") st.hp += V.bluePotion;
  else if (id === "yellowPotion") st.hp += V.yellowPotion;
  else if (id === "greenPotion") st.hp += V.greenPotion;
  else if (id === "redGem") st.atk += V.redGem;
  else if (id === "blueGem") st.def += V.blueGem;
  else if (id === "greenGem") st.mdef += V.greenGem;
  else if (id === "yellowKey") st.ky++;
  else if (id === "blueKey") st.kb++;
  else if (id === "pickaxe") st.pick++;
  else if (id === "bomb") st.bomb++;
  else if (id === "centerFly") st.fly++;
};
const C_WALL = 20000, C_DOOR = 1200;
const costOf = (c) => {
  const g = grid[c];
  if (dead.has(c)) return 0;
  if (g.type === "wall") return C_WALL;
  if (g.type === "door") return C_DOOR;
  if (g.type === "enemy") { const d = dmgOf(g.id, st.atk, st.def); return d == null || d < 0 ? 1e7 : d; }
  return 0;
};
function pathTo(from, to) {
  const dist = new Array(N).fill(Infinity), prev = new Array(N).fill(-1);
  dist[from] = 0; const q = [from], inq = new Set([from]);
  while (q.length) {
    const c = q.shift(); inq.delete(c);
    const cx = c % W, cy = (c / W) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const ni = ny * W + nx;
      const nd = dist[c] + costOf(ni);
      if (nd < dist[ni] - 1e-9) { dist[ni] = nd; prev[ni] = c; if (!inq.has(ni)) { inq.add(ni); q.push(ni); } }
    }
  }
  if (dist[to] === Infinity) return null;
  const route = []; let c = to, g = 0;
  while (c !== -1 && g++ < 300) { route.push(c); c = prev[c]; }
  return route.reverse();
}
function walk(route) {
  let progressed = false;
  for (const c of route) {
    const g = grid[c];
    if (c === BOSS) { st.pos = c; return { boss: true }; }
    if (dead.has(c) || g.type === "floor" || g.type === "item") {
      if (g.type === "item" && !dead.has(c)) { dead.add(c); take(g.id); progressed = true; }
      st.pos = c;
      continue;
    }
    if (g.type === "wall") {
      if (st.pick <= 0) return { blocked: "wall" };
      st.pick--; dead.add(c); st.pos = c; progressed = true;
      continue;
    }
    if (g.type === "door") {
      const y = /yellow/i.test(g.id), b = /blue/i.test(g.id);
      if (y && st.ky <= 0) return { blocked: "yellow" };
      if (b && st.kb <= 0) return { blocked: "blue" };
      if (y) st.ky--; else st.kb--;
      dead.add(c); st.pos = c; progressed = true;
      continue;
    }
    const d = dmgOf(g.id, st.atk, st.def);
    if (d == null || d >= st.hp) return { blocked: "hp" };
    if (st.bomb > 0 && d > 600) st.bomb--; else st.hp -= d;
    dead.add(c); st.pos = c; progressed = true;
  }
  return { done: true, progressed };
}
// 最近的可达目标（按路径代价）
function nearestItem(kind) {
  let best = null, bestCost = Infinity;
  for (let c = 0; c < N; c++) {
    const g = grid[c];
    if (g.type !== "item" || dead.has(c)) continue;
    if (kind === "yellow" && g.id !== "yellowKey") continue;
    if (kind === "blue" && g.id !== "blueKey") continue;
    if (kind === "pick" && g.id !== "pickaxe") continue;
    if (kind === "gem" && !/Gem/.test(g.id)) continue;
    if (kind === "potion" && !/Potion/.test(g.id)) continue;
    const p = pathTo(st.pos, c);
    if (!p) continue;
    let cost = 0;
    for (const cell of p) cost += costOf(cell);
    if (cost < bestCost) { bestCost = cost; best = c; }
  }
  return best;
}
for (let round = 0; round < 80; round++) {
  const route = pathTo(st.pos, BOSS);
  if (!route) { console.log("无路径"); break; }
  const r = walk(route);
  if (r.boss) {
    const d = dmgOf(grid[BOSS].id, st.atk, st.def);
    if (d != null && d < st.hp) { console.log(`\n击杀 boss：伤害=${d}，终局 HP=${st.hp - d}（记录 109）`); break; }
  }
  if (r.blocked) {
    const need = r.blocked === "yellow" ? "yellow" : r.blocked === "blue" ? "blue" : r.blocked === "wall" ? "pick" : "gem";
    const target = nearestItem(need);
    if (target == null) { console.log(`\n需要 ${need} 但已无可用目标：hp=${st.hp} atk=${st.atk} def=${st.def}`); break; }
    const p2 = pathTo(st.pos, target);
    if (!p2) { console.log("目标不可达"); break; }
    const r2 = walk(p2);
    if (r2.blocked) { console.log(`\n去取 ${need} 途中被阻 (${r2.blocked})：hp=${st.hp} atk=${st.atk} def=${st.def}`); break; }
  }
  console.log(`round ${round}: hp=${st.hp} atk=${st.atk} def=${st.def} 镐=${st.pick} 黄=${st.ky} 蓝=${st.kb} pos=${st.pos % W},${(st.pos / W) | 0}`);
}
