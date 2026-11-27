// 通用塔体检：找通关格、算资源池/上限、判"可打性"（不需要引擎）
import fs from "node:fs";
import path from "node:path";

const WORK = process.env.H5MOTA_WORK || ".";

function readJsonVar(text) {
  let body = text.slice(text.indexOf("=") + 1).trim();
  if (body.endsWith(";")) body = body.slice(0, -1);
  return JSON.parse(body);
}

export function loadRaw(dir) {
  const p = (f) => path.join(dir, f);
  const j = (f) => (fs.existsSync(p(f)) ? readJsonVar(fs.readFileSync(p(f), "utf8")) : null);
  const data = j("data.js"), maps = j("maps.js"), enemys = j("enemys.js"), items = j("items.js");
  let floors = null;
  if (fs.existsSync(p("floors.min.js"))) {
    const box = { main: { floors: {} } };
    new Function("main", fs.readFileSync(p("floors.min.js"), "utf8") + "\n;return main;")(box.main);
    floors = box.main.floors;
  }
  return { data, maps, enemys, items, floors };
}

// 找到通关格：afterBattle 里带 win 的坐标
export function findWinCells(floors) {
  const out = [];
  if (!floors) return out;
  for (const [fid, F] of Object.entries(floors)) {
    const ab = F.afterBattle || {};
    for (const [coord, acts] of Object.entries(ab)) {
      const s = JSON.stringify(acts);
      if (/"type"\s*:\s*"win"/.test(s)) out.push({ floorId: fid, coord });
    }
  }
  return out;
}

export function analyze(name) {
  const dir = path.join(WORK, "towers", name);
  const raw = loadRaw(dir);
  if (!raw.floors || !raw.data || !raw.maps) return { name, error: "missing data" };
  const floorIds = Object.keys(raw.floors);
  const F = raw.floors[floorIds[0]];
  const W = F.map[0].length, H = F.map.length;
  const cells = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const d = raw.maps[F.map[y][x]] || {};
    const id = d.id || "", cls = d.cls || "";
    let type = "floor";
    if (/wall/i.test(id)) type = "wall";
    else if (/door/i.test(id)) type = "door";
    else if (cls.startsWith("enem")) type = "enemy";
    else if (cls === "items") type = "item";
    else if (/stair|portal|fly/i.test(id)) type = "special";
    cells.push({ x, y, id, cls, type, canBreak: !!d.canBreak, enemyId: type === "enemy" ? d.id : null, itemId: type === "item" ? d.id : null });
  }
  const hero = raw.data.firstData.hero;
  const values = raw.data.values || {};
  const wins = findWinCells(raw.floors).map((w) => {
    const [x, y] = w.coord.split(",").map(Number);
    const c = cells[y * W + x];
    return { ...w, x, y, cell: c };
  });
  const cnt = (t) => cells.filter((c) => c.type === t).length;
  const potions = cells.filter((c) => c.type === "item" && /Potion/i.test(c.itemId));
  const gems = cells.filter((c) => c.type === "item" && /Gem/i.test(c.itemId));
  const keys = cells.filter((c) => c.type === "item" && /Key/i.test(c.itemId));
  const picks = cells.filter((c) => c.type === "item" && /pickaxe/i.test(c.itemId));
  const hpPool = hero.hp + potions.reduce((s, c) => s + (values[c.itemId] || 0), 0);
  const atkMax = hero.atk + gems.filter((c) => c.itemId === "redGem").reduce((s, c) => s + (values.redGem || 0), 0);
  const defMax = hero.def + gems.filter((c) => c.itemId === "blueGem").reduce((s, c) => s + (values.blueGem || 0), 0);
  const boss = wins.find((w) => w.cell && w.cell.type === "enemy");
  const bossStats = boss ? raw.enemys[boss.cell.enemyId] : null;
  return {
    name, W, H, floors: floorIds.length,
    counts: { wall: cnt("wall"), door: cnt("door"), enemy: cnt("enemy"), item: cnt("item"), floor: cnt("floor") },
    hero: { hp: hero.hp, atk: hero.atk, def: hero.def },
    hpPool, atkMax, defMax,
    keys: keys.length, picks: picks.length, potions: potions.length, gems: gems.length,
    boss: boss ? { x: boss.x, y: boss.y, id: boss.cell.enemyId, ...bossStats } : null,
    wins: wins.map((w) => `${w.coord}:${w.cell ? w.cell.type + ":" + w.cell.id : "?"}`),
  };
}

if (process.argv[1] && import.meta.url === `file://${process.argv[1].replace(/\\/g, "/")}`) {
  const names = process.argv.slice(2);
  for (const n of names) console.log(JSON.stringify(analyze(n)));
}
