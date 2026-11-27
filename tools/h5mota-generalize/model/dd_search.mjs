import fs from "node:fs";

const WORK = process.env.H5MOTA_WORK || ".";
import path from "node:path";

const NAME = process.argv[2] || "DD459No2";
const BEAM = Number(process.argv[3] || 300000);
const PROG = Number(process.argv[4] || 1000);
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
const BOSS_CELL = 7;
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

function applyItem(st, id) {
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
}

function collect(st, dead) {
  const frontier = new Map();
  for (let round = 0; round < 8; round++) {
    const seen = new Uint8Array(W * H);
    const q = [st.pos]; seen[st.pos] = 1;
    let got = 0;
    frontier.clear();
    while (q.length) {
      const c = q.pop(); const cx = c % W, cy = (c / W) | 0;
      for (const [dx, dy] of DIRS) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const ni = ny * W + nx;
        if (seen[ni]) continue;
        const g = grid[ni];
        if (g.type === "wall" && !dead.has(ni)) { frontier.set(ni, "wall"); continue; }
        if (g.type === "door" && !dead.has(ni)) { frontier.set(ni, "door"); continue; }
        if (g.type === "enemy" && !dead.has(ni)) { frontier.set(ni, "enemy"); continue; }
        seen[ni] = 1;
        if (g.type === "item" && !dead.has(ni)) { dead.add(ni); applyItem(st, g.id); got++; }
        q.push(ni);
      }
    }
    if (!got) break;
  }
  return frontier;
}

// 状态用紧凑结构，dead 用位集（BigInt 太慢，用两个 32 位 + 一个 8 位 → 169 位，用 Uint8Array 拷贝）
const NBY = Math.ceil(W * H / 8);
function newState(pos, hp, atk, def, mdef, ky, kb, pick, bomb, fly) {
  return { pos, hp, atk, def, mdef, ky, kb, pick, bomb, fly, bits: new Uint8Array(NBY), parent: -1, layer: -1 };
}
const has = (s, i) => (s.bits[i >> 3] >> (i & 7)) & 1;
const setb = (s, i) => { s.bits[i >> 3] |= 1 << (i & 7); };
const copy = (s) => ({ pos: s.pos, hp: s.hp, atk: s.atk, def: s.def, mdef: s.mdef, ky: s.ky, kb: s.kb, pick: s.pick, bomb: s.bomb, fly: s.fly, bits: Uint8Array.from(s.bits), parent: -1, layer: -1 });

// collect 需要 Set 接口，包一层
function collectFast(st) {
  const proxy = {
    pos: st.pos, hp: st.hp, atk: st.atk, def: st.def, mdef: st.mdef, ky: st.ky, kb: st.kb, pick: st.pick, bomb: st.bomb, fly: st.fly,
    dead: { has: (i) => has(st, i), add: (i) => setb(st, i) },
  };
  // applyItem 作用在 proxy 上，回写
  const fr = collect(proxy, proxy.dead);
  st.hp = proxy.hp; st.atk = proxy.atk; st.def = proxy.def; st.mdef = proxy.mdef;
  st.ky = proxy.ky; st.kb = proxy.kb; st.pick = proxy.pick; st.bomb = proxy.bomb; st.fly = proxy.fly;
  return fr;
}

let s0 = newState(12 * W + 5, hero0.hp, hero0.atk, hero0.def, hero0.mdef || 0, 0, 0, 1, 0, 0);
collectFast(s0);
console.log(`初始: hp=${s0.hp} atk=${s0.atk} def=${s0.def} pick=${s0.pick} bomb=${s0.bomb} ky=${s0.ky}`);

const layers = [[s0]];
let best = -1, bestInfo = null;
for (let depth = 0; depth < 90; depth++) {
  const prev = layers[layers.length - 1];
  const nextMap = new Map();
  const keyOf = (s) => {
    let k = 0;
    for (let i = 0; i < NBY; i++) k += s.bits[i] * (i + 1);
    return `${k}|${s.atk},${s.def},${s.mdef},${s.ky},${s.kb},${s.pick},${s.bomb},${s.fly}`;
  };
  for (let pi = 0; pi < prev.length; pi++) {
    const st = prev[pi];
    const fr = collectFast(st);
    for (const [c, kind] of fr) {
      const g = grid[c];
      if (kind === "wall") {
        if (st.pick <= 0) continue;
        const ns = copy(st); ns.pick--; setb(ns, c); ns.pos = c; collectFast(ns);
        ns.parent = pi; ns.layer = depth;
        const k = keyOf(ns); const p = nextMap.get(k); if (!p || p.hp < ns.hp) nextMap.set(k, ns);
      } else if (kind === "door") {
        const isY = /yellow/i.test(g.id), isB = /blue/i.test(g.id);
        if (isY && st.ky <= 0) continue;
        if (isB && st.kb <= 0) continue;
        const ns = copy(st);
        if (isY) ns.ky--; else if (isB) ns.kb--;
        setb(ns, c); ns.pos = c; collectFast(ns);
        ns.parent = pi; ns.layer = depth;
        const k = keyOf(ns); const p = nextMap.get(k); if (!p || p.hp < ns.hp) nextMap.set(k, ns);
      } else {
        const d = dmgOf(g.id, st.atk, st.def);
        if (c === BOSS_CELL) {
          if (d != null && d < st.hp && st.hp - d > best) { best = st.hp - d; bestInfo = { st, depth, c }; }
          continue;
        }
        if (d != null && d < st.hp) {
          const ns = copy(st); ns.hp -= d; setb(ns, c); ns.pos = c; collectFast(ns);
          ns.parent = pi; ns.layer = depth;
          const k = keyOf(ns); const p = nextMap.get(k); if (!p || p.hp < ns.hp) nextMap.set(k, ns);
        }
        if (st.bomb > 0) {
          const ns = copy(st); ns.bomb--; setb(ns, c); ns.pos = c; collectFast(ns);
          ns.parent = pi; ns.layer = depth;
          const k = keyOf(ns); const p = nextMap.get(k); if (!p || p.hp < ns.hp) nextMap.set(k, ns);
        }
      }
    }
    if (st.fly > 0) {
      const ti = ((H - 1) - ((st.pos / W) | 0)) * W + ((W - 1) - (st.pos % W));
      const g2 = grid[ti];
      if (g2.type === "floor" || g2.type === "item") {
        const ns = copy(st); ns.fly--; ns.pos = ti; collectFast(ns);
        ns.parent = pi; ns.layer = depth;
        const k = keyOf(ns); const p = nextMap.get(k); if (!p || p.hp < ns.hp) nextMap.set(k, ns);
      }
    }
  }
  const areaOf = (s) => {
    // 到 boss 的曼哈顿距离（越小越好），用作启发式
    const bx = 7, by = 0;
    return -(Math.abs((s.pos % W) - bx) + Math.abs(((s.pos / W) | 0) - by));
  };
  const arr = [...nextMap.values()].map((s) => ({ s, sc: s.hp + PROG * areaOf(s) })).sort((a, b) => b.sc - a.sc).slice(0, BEAM).map((x) => x.s);
  layers.push(arr);
  if (depth % 10 === 0) console.log(`depth ${depth} states ${nextMap.size} beam ${arr.length} best=${best} hp_top=${arr.length ? arr[0].hp : "-"}`);
  if (!arr.length) break;
}
console.log(`\n最佳终局 HP = ${best}   （记录 109）`);
if (bestInfo) {
  // 回溯
  const path = [];
  let cur = bestInfo.st, layer = bestInfo.depth;
  path.push({ act: "boss", cell: bestInfo.c, dmg: dmgOf(grid[bestInfo.c].id, cur.atk, cur.def) });
  while (layer >= 0 && cur) {
    const p = layers[layer][cur.parent];
    if (!p) break;
    // 找出这一步新增的 cell
    for (let i = 0; i < W * H; i++) if (has(cur, i) && !has(p, i) && grid[i].type !== "item") path.push({ act: grid[i].type, x: i % W, y: (i / W) | 0, id: grid[i].id });
    cur = p; layer--;
  }
  path.reverse();
  fs.writeFileSync(path.join(WORK, "dd_route.json"), JSON.stringify({ best, path }, null, 1), "utf8");
  console.log(`路线关键步骤 ${path.length}`);
  console.log(path.map((m) => `${m.act}(${m.x},${m.y})`).join(" "));
}
