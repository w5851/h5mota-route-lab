// 通用单层塔加载器：把 h5mota 的 project/*.js 解析成可搜索的数据结构。
import fs from "node:fs";
import path from "node:path";
import { loadProject } from "./project.mjs";

export const WORK = process.env.H5MOTA_WORK || ".";

function readJsonVar(text) {
  let body = text.slice(text.indexOf("=") + 1).trim();
  if (body.endsWith(";")) body = body.slice(0, -1);
  return JSON.parse(body);
}

export function towerDir(name) {
  return path.join(WORK, "towers", name);
}

export function readFileIf(dir, f) {
  const p = path.join(dir, f);
  if (!fs.existsSync(p)) return null;
  return fs.readFileSync(p, "utf8");
}

// floors.min.js 形如 main.floors.F1={...} —— 用 Function 求值拿到 main
export function loadFloors(dir) {
  const src = readFileIf(dir, "floors.min.js");
  if (!src) throw new Error("floors.min.js missing in " + dir);
  const box = { main: { floors: {} } };
  new Function("main", src + "\n;return main;")(box.main);
  return box.main.floors;
}


const ALL_DIRS = ["up", "down", "left", "right"];

// 箭头格：引擎里 canPass=true，但只能顺着箭头方向进出（实测见
// docs/dev/active/2026-11-28_mlt2-arrow-semantics.md）。方向取 cannotOut 里唯一没被禁的那个；
// 若 cannotOut 不完整，退回到 cannotIn：实测 cannotIn:["right"] 的 arrowRight 允许按「右」进出。
export function arrowDirOf(d) {
  if (!d || (!d.cannotOut && !d.cannotIn)) return null;
  const out = Array.isArray(d.cannotOut) ? d.cannotOut : [];
  const free = ALL_DIRS.filter((dir) => !out.includes(dir));
  if (out.length && free.length === 1) return free[0];
  const inn = Array.isArray(d.cannotIn) ? d.cannotIn : [];
  if (inn.length === 1 && ALL_DIRS.includes(inn[0])) return inn[0];
  return null;
}

// 从 doorInfo.keys 推断门色（animate 类门把钥匙写在 doorInfo 里）
function doorColorOf(d) {
  const keys = d && d.doorInfo && d.doorInfo.keys;
  if (!keys) return null;
  const names = Object.keys(keys);
  if (!names.length) return null;
  const k = names[0];
  if (/yellow/i.test(k)) return "yellow";
  if (/blue/i.test(k)) return "blue";
  if (/red/i.test(k)) return "red";
  if (/green/i.test(k)) return "green";
  return "special";
}

export function loadTower(name) {
  const dir = towerDir(name);
  // 引擎真正加载的是 project.min.js（useCompress=false 时也会先读它），
  // 单独的 data.js/maps.js 可能是旧版本，必须以 project.min.js 为准。
  const proj = loadProject(dir);
  let data, maps, enemys, items;
  if (proj && !proj.error && proj.data && proj.maps && proj.enemys) {
    data = { main: proj.data.main, firstData: proj.data.firstData, values: proj.data.values, flags: proj.data.flags };
    maps = proj.maps;
    enemys = proj.enemys;
    items = proj.items || {};
  } else {
    data = readJsonVar(fs.readFileSync(path.join(dir, "data.js"), "utf8"));
    maps = readJsonVar(fs.readFileSync(path.join(dir, "maps.js"), "utf8"));
    enemys = readJsonVar(fs.readFileSync(path.join(dir, "enemys.js"), "utf8"));
    items = readJsonVar(fs.readFileSync(path.join(dir, "items.js"), "utf8"));
  }
  const floors = loadFloors(dir);
  const floorIds = Object.keys(floors);
  const F = floors[floorIds[0]];
  const W = F.map[0].length;
  const H = F.map.length;

  const cells = [];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const num = F.map[y][x];
      const d = maps[num] || {};
      const id = d.id || "";
      const cls = d.cls || "";
      let type = "floor";
      // 分类优先级（按引擎语义）：道具 > 敌人 > 门(doorInfo) > 显式 canPass >
      // 可破(canBreak) > 空地块 > 其余一律实心。
      // 引擎里 autotile/tileset/terrains/animates 默认多半是 noPass，宁可判实心也别当可走。
      if (cls === "items") type = "item";
      else if (cls === "enemys" || cls === "enemy48") type = "enemy";
      else if (d.doorInfo) {
        // 只有 doorInfo.keys 里真写了钥匙的才是"钥匙门"；
        // 空 keys 的是开关门/装饰门（引擎里永远 noPass），模型按实心处理，
        // 否则会算出一条根本开不了的路线（MMSingle 的 yellowWall 就是这样）。
        const names = d.doorInfo.keys ? Object.keys(d.doorInfo.keys) : [];
        type = names.length ? "door" : "solid";
      }
      else if (arrowDirOf(d)) type = "arrow";
      else if (/^(lava|poison)/i.test(id) || /lava|poison|swamp/i.test(id)) {
        // 岩浆/毒沼：踩上去会掉血（引擎里 core.values.lavaDamage / poisonDamage）。
        // 模型里先当"实心"处理——绕开它，保证回放数值一致；真需要踩过去再单独建模。
        type = d.canPass === true ? "hazard" : "hazard";
      }
      else if (d.canPass === true) type = "floor";
      else if (d.canBreak === true) type = "wall";
      else if (!id) type = "floor";
      else type = "solid";
      cells.push({
        x, y, num, id, cls, type,
        canBreak: !!d.canBreak,
        arrowDir: type === "arrow" ? arrowDirOf(d) : null,
        doorColor: type === "door"
          ? (doorColorOf(d) || (/yellow/i.test(id) ? "yellow" : /blue/i.test(id) ? "blue" : /red/i.test(id) ? "red" : /green/i.test(id) ? "green" : "special"))
          : null,
        enemyId: type === "enemy" ? d.id : null,
        itemId: type === "item" ? d.id : null,
      });
    }
  }
  return { name, dir, data, maps, enemys, items, floors, floorIds, W, H, cells, F };
}

export function enemyStats(tower, enemyId) {
  const e = tower.enemys[enemyId];
  if (!e) return null;
  return { id: enemyId, hp: e.hp, atk: e.atk, def: e.def, exp: e.exp, money: e.money, special: e.special || 0, name: e.name };
}

// h5mota 核心伤害公式（与 core.enemys.getDamage 对齐，需引擎抽样校验）
export function damageOf(enemy, heroAtk, heroDef) {
  const e = enemy;
  const per = Math.max(1, heroAtk - e.def);
  const rounds = Math.ceil(e.hp / per);
  const hit = Math.max(0, e.atk - heroDef);
  return rounds * hit;
}

export function cellAt(tower, x, y) {
  if (x < 0 || y < 0 || x >= tower.W || y >= tower.H) return null;
  return tower.cells[y * tower.W + x];
}

