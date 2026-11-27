import fs from "node:fs";

const WORK = process.env.H5MOTA_WORK || ".";
import path from "node:path";

const NAME = process.argv[2] || "DD459No2";
const TRIALS = Number(process.argv[3] || 20000);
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
  return t[a + "," + d];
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
const BOSS = 7, DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const N = W * H;

function playout(rng) {
  const st = { hp: hero0.hp, atk: hero0.atk, def: hero0.def, mdef: hero0.mdef || 0, ky: 0, kb: 0, pick: 1, bomb: 0, fly: 0, pos: 12 * W + 5 };
  const dead = new Set();
  const apply = (id) => {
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
  const reach = () => {
    const seen = new Uint8Array(N); const q = [st.pos]; seen[st.pos] = 1;
    const items = []; const frontier = [];
    while (q.length) {
      const c = q.pop(); const cx = c % W, cy = (c / W) | 0;
      for (const [dx, dy] of DIRS) {
        const nx = cx + dx, ny = cy + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const ni = ny * W + nx; if (seen[ni]) continue;
        const g = grid[ni];
        if (g.type === "wall" && !dead.has(ni)) { frontier.push(ni); continue; }
        if (g.type === "door" && !dead.has(ni)) { frontier.push(ni); continue; }
        if (g.type === "enemy" && !dead.has(ni)) { frontier.push(ni); continue; }
        seen[ni] = 1;
        if (g.type === "item" && !dead.has(ni)) items.push(ni);
        q.push(ni);
      }
    }
    return { items, frontier };
  };
  const takeItems = () => { for (;;) { const { items } = reach(); if (!items.length) break; for (const c of items) { dead.add(c); apply(grid[c].id); } } };

  takeItems();
  for (let step = 0; step < 120; step++) {
    const { frontier } = reach();
    if (frontier.includes(BOSS)) {
      const d = dmgOf(grid[BOSS].id, st.atk, st.def);
      if (d != null && d < st.hp) return { hp: st.hp - d, st, dead };
    }
    const opts = [];
    for (const c of frontier) {
      const g = grid[c];
      if (g.type === "wall") { if (st.pick > 0) opts.push({ c, kind: "wall", cost: 0 }); }
      else if (g.type === "door") {
        const y = /yellow/i.test(g.id), b = /blue/i.test(g.id);
        if ((y && st.ky > 0) || (b && st.kb > 0)) opts.push({ c, kind: "door", cost: 1 });
      } else {
        const d = dmgOf(g.id, st.atk, st.def);
        if (d != null && d < st.hp) opts.push({ c, kind: "enemy", cost: d });
        if (st.bomb > 0) opts.push({ c, kind: "bomb", cost: 0 });
      }
    }
    if (!opts.length) return { hp: -1, st, dead };
    // 偏向：成本低的 + 解锁面积大的 + 随机
    const scored = opts.map((o) => {
      const gain = (() => {
        const save = o.c; dead.add(save);
        const { items } = reach();
        dead.delete(save);
        return items.length;
      })();
      return { ...o, sc: (o.cost + 1) / (1 + gain * 30 + (o.kind === "wall" ? 200 : 0)) * (0.6 + 0.8 * rng()) };
    }).sort((a, b) => a.sc - b.sc);
    const pickO = scored[0];
    const g = grid[pickO.c];
    if (pickO.kind === "wall") { st.pick--; dead.add(pickO.c); st.pos = pickO.c; }
    else if (pickO.kind === "door") { if (/yellow/i.test(g.id)) st.ky--; else st.kb--; dead.add(pickO.c); st.pos = pickO.c; }
    else if (pickO.kind === "bomb") { st.bomb--; dead.add(pickO.c); st.pos = pickO.c; }
    else { st.hp -= pickO.cost; dead.add(pickO.c); st.pos = pickO.c; }
    takeItems();
  }
  return { hp: -1, st, dead };
}

let seed = 12345;
const rng = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
let best = -1, bestSt = null, reached = 0, maxDead = 0, deadSum = 0;
for (let t = 0; t < TRIALS; t++) {
  const r = playout(rng);
  deadSum += r.dead.size;
  if (r.dead.size > maxDead) maxDead = r.dead.size;
  if (r.hp >= 0) reached++;
  if (r.hp > best) { best = r.hp; bestSt = r.st; console.log(`trial ${t}: best=${best} atk=${r.st.atk} def=${r.st.def} hp0=${r.st.hp}`); }
}
console.log(`\n${TRIALS} 次尝试：到达 boss ${reached} 次，最大开启格数 ${maxDead}，平均 ${(deadSum / TRIALS).toFixed(1)}`);
console.log(`最佳终局 HP = ${best}   （记录 109）`);
