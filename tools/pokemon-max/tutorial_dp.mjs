// 宝可梦塔前三层（Route01/02/03）：枚举放宽模型中的 WildArea（4F）入口前沿。
//
// 前段没有每步伤害、层内商店或回合限制，走路免费，
// 所以一层内的"能做什么"只取决于 (已杀敌人集合, 已捡道具)，而楼层的可达性用洪泛图判；
// 每战从已学招式中重选最低伤害组合；不跟踪引擎技能槽和换招动作。
//
// 输出：进入 WildArea 时的 (钱, 等级, 经验, HP, 小药) 帕累托前沿，以及记录前缀那一点落在哪里。
//
// Usage: node tools/pokemon-max/tutorial_dp.mjs [--project <mota-js/project>] [--out <file>]
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import vm from "node:vm";

const argv = process.argv.slice(2);
const opt = (n, d) => { const i = argv.indexOf("--" + n); return i >= 0 ? argv[i + 1] : d; };
const ROOT = resolve(opt("project", "examples/h5mota/PokemonDemo/runtime/mota-js/project"));
const OUT = resolve(opt("out", "target/pokemon-max/tutorial-frontier.json"));

const readJs = (file, init = {}) => { vm.runInNewContext(readFileSync(`${ROOT}/${file}.js`, "utf8"), init); return init; };
const first = (f) => Object.values(readJs(f))[0];
const data = first("data");
const maps = first("maps");
const enemies = first("enemys");
const itemsDb = first("items");
const sbox = readJs("functions");

// ---- 与原塔一致的伤害函数（同 table.mjs 的做法）----
let equip;
const core = {
  status: { floorId: "Route01", hero: {}, checkBlock: { needCache: false }, maps: {} },
  flags: data.flags, values: data.values, material: { items: itemsDb, enemys: enemies }, enemys: {},
  hasSpecial: (s, c) => (Array.isArray(s) ? s.includes(c) : s === c),
  hasEquip: (id) => id === equip,
  getFlag: (n, d = 0) => core.status.hero.flags[n] ?? d,
  getRealStatusOrDefault: (h, k) => h[k] ?? 0,
  getStatusOrDefault: (h, k) => h[k] ?? 0,
  extractBlocks: () => [],
};
Object.assign(core.enemys, { getEnemyInfo: sbox[Object.keys(sbox)[0]].enemys.getEnemyInfo, hasSpecial: core.hasSpecial });
sbox.core = core;
const enemyInfo = sbox[Object.keys(sbox)[0]].enemys;
const skills = [" Tackle", " Growl", " WaterGun", " RockSmash", " RockThrow", " MudShot", " WaterPulse", " RockSlide", " Curse", " Earthquake"];

// ---- 等级表（原塔 levelUp 逐级 setValue 推出 hpmax/atk/def/need）----
const levels = [null];
{
  // 与原塔 levelUp 一致：每级 setValue 是**累加**（table.mjs 同一写法），不是覆盖。
  const lu = data.firstData.levelUp;
  const h = { ...data.firstData.hero };
  for (let l = 1; l <= lu.length; l++) {
    let skill = -1;
    if (l > 1) for (const a of lu[l - 1].action) {
      if (a?.type === "setValue" && String(a.name).startsWith("status:")) h[a.name.slice(7)] += Number(a.value);
      if (a?.type === "function") {
        const m = /core\.getItem\("([^"]+)"\)/.exec(a.function);
        if (m) skill = skills.indexOf(m[1]);
        if (a.function.includes('type2 = "Ground"')) h.type2 = "Ground";
      }
    }
    levels.push({ hpmax: h.hpmax, atk: h.atk, def: h.def, mana: h.mana, type1: h.type1, type2: h.type2,
      need: Number(lu[l]?.need ?? 1000000), skill });
  }
}

// ---- 三层地图 ----
const FLOORS = ["Route01", "Route02", "Route03"];
const floorData = FLOORS.map((f) => readJs("floors/" + f, { main: { floors: {} } }).main.floors[f]);

// 可走性（按原塔实测归纳）：
//   空地板 / 牌子与 NPC（只对话，man 讲完话后自己 hide）/ 道具格 —— 可走；
//   autotile*（树篱）与 lava —— 墙；
//   specialDoor —— 只有本层计数门 flag 达标（= 本层敌人全灭）才开。
// 依据：Route02 三只敌人各自 afterBattle +1、autoEvent 在 flag===3 时 openDoor；Route03 同理 flag===6。
const passable = (fl, x, y, doorOpen) => {
  if (x < 0 || y < 0 || y >= fl.height || x >= fl.width) return false;
  const p = maps[fl.map[y][x]];
  if (!p) return true;
  if (p.cls === "npcs" || p.cls === "items") return true;
  if (p.cls === "animates" && p.id === "specialDoor") return !!doorOpen;
  if (p.noPass === false || p.canPass === true) return true;
  return false;
};

// 敌人 / 道具清单（全局编号：0..9）
const foes = [];
const free = [];
floorData.forEach((fl, fi) => {
  for (let y = 0; y < fl.height; y++) for (let x = 0; x < fl.width; x++) {
    const p = maps[fl.map[y][x]];
    if (!p) continue;
    if (["enemys", "enemy48"].includes(p.cls)) {
      const e = enemies[p.id] || {};
      foes.push({ idx: foes.length, floor: fi, x, y, id: p.id, hp: Number(e.hp), money: Number(e.money) || 0, exp: Number(e.exp) || 0, def: Number(e.def), atk: Number(e.atk) });
    } else if (p.cls === "items") {
      free.push({ idx: free.length, floor: fi, x, y, id: p.id });
    }
  }
});

// 楼层入口与楼梯
const starts = [{ x: 6, y: 12 }, null, null];   // Route01 起始点（firstData.hero.loc）
const stairs = floorData.map((fl, fi) => {
  const out = [];
  for (const [loc, cfg] of Object.entries(fl.changeFloor || {})) {
    const [sx, sy] = loc.split(",").map(Number);
    let arrive = null;
    if (Array.isArray(cfg.loc)) arrive = { x: cfg.loc[0], y: cfg.loc[1] };
    else if (typeof cfg.stair === "string" && cfg.stair.includes("symmetry_y")) arrive = { x: sx, y: fl.height - 1 - sy };
    out.push({ from: { x: sx, y: sy }, toFloor: FLOORS.indexOf(cfg.floorId) >= 0 ? FLOORS.indexOf(cfg.floorId) : 3, arrive });
  }
  return out;
});
// 进入下一层的落点：Route02/03 都是上一层楼梯的对称点
for (let fi = 1; fi < FLOORS.length; fi++) {
  const prevStair = stairs[fi - 1][0];
  starts[fi] = prevStair?.arrive ?? { x: 6, y: 12 };
}

// ---- 伤害表：min over 招式对 ----
const learnedAt = (level) => {
  const s = [0, 1, 2];                       // Tackle / Growl / WaterGun（Route01 剧情给）
  if (level >= 4) s.push(3);                 // RockSmash
  if (level >= 8) s.push(4);                 // RockThrow
  return s;
};
const dmgCache = new Map();
function damageOf(foe, level, equipName) {
  const key = foe.idx + ":" + level + ":" + (equipName || "-");
  if (dmgCache.has(key)) return dmgCache.get(key);
  const pool = learnedAt(level);
  let best = Infinity, bestPair = null;
  for (const i of pool) for (const j of pool) {
    const hero = { ...levels[level], hp: levels[level].hpmax, mdef: 0, flags: { skill1: skills[i], skill2: i === j ? 0 : skills[j] } };
    equip = equipName || null; hero.equipment = [equip];
    core.status.hero = hero;
    core.status.floorId = FLOORS[foe.floor];
    let d;
    try { d = enemyInfo.getDamageInfo(enemies[foe.id], hero, null, null, core.status.floorId)?.damage; } catch { d = undefined; }
    if (!Number.isFinite(d)) d = Infinity;
    if (d < best) { best = d; bestPair = [skills[i], skills[j]]; }
  }
  const res = { dmg: best, pair: bestPair };
  dmgCache.set(key, res);
  return res;
}

// ---- 洪泛：当前可达格 ----
function reachable(fi, killed) {
  const fl = floorData[fi];
  const floorFoes = foes.filter((f) => f.floor === fi);
  const allDead = floorFoes.every((f) => killed & (1 << f.idx));
  const doorOpen = allDead;
  const st = starts[fi];
  const seen = new Uint8Array(fl.width * fl.height);
  const q = [[st.x, st.y]];
  seen[st.y * fl.width + st.x] = 1;
  const out = [];
  while (q.length) {
    const [x, y] = q.pop();
    out.push(y * fl.width + x);
    for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= fl.width || ny >= fl.height) continue;
      const ni = ny * fl.width + nx;
      if (seen[ni]) continue;
      const foe = foes.find((f) => f.floor === fi && f.x === nx && f.y === ny);
      if (foe) { if (!(killed & (1 << foe.idx))) continue; }
      else if (!passable(fl, nx, ny, doorOpen)) continue;
      seen[ni] = 1;
      q.push([nx, ny]);
    }
  }
  return { cells: new Set(out), width: fl.width };
}

// 装备必须按**字符串**进 key：之前写成 s.equip ? 1 : 0，把幸运蛋和神秘水滴合并成同一个状态，
// 于是"带蛋攒经验 / 带水滴减伤"这条取舍在搜索里被抹掉了（真机账正好需要两者切换）。
const stateKey = (s) => [s.floor, s.killed, s.got, s.level, s.xp, s.hp, s.money, s.wand, s.coin, s.equip ?? "-"].join("|");

const frontierStates = [];

// 工作队列版搜索（比分层 BFS 少一层"什么时候生成/什么时候展开"的心智负担）：
// 一个状态只展开一次，所有成功状态都进 seen；进入 WildArea 的状态直接进前沿池。
const successorsOf = (s) => {
  const out = [];
  const rc = reachable(s.floor, s.killed);
  const fl = floorData[s.floor];
  // 捡道具（生效：lifeWand 进背包，LuckyEgg/MysticWater 进持有）
  for (const it of free) {
    if (it.floor !== s.floor) continue;
    if (s.got & (1 << it.idx)) continue;
    if (!rc.cells.has(it.y * rc.width + it.x)) continue;
    out.push({ ...s, got: s.got | (1 << it.idx), wand: s.wand + (it.id === "lifeWand" ? 1 : 0),
      path: [...s.path, { k: "pick", id: it.id }] });
  }
  // 装备切换
  for (const eq of ["LuckyEgg", "MysticWater"]) {
    const bit = free.findIndex((x) => x.id === eq);
    if (bit < 0 || !(s.got & (1 << bit)) || s.equip === eq) continue;
    out.push({ ...s, equip: eq, path: [...s.path, { k: "equip", id: eq }] });
  }
  if (s.equip) out.push({ ...s, equip: null, path: [...s.path, { k: "unequip" }] });
  // 喝药
  if (s.wand > 0 && s.hp < levels[s.level].hpmax) {
    out.push({ ...s, wand: s.wand - 1, hp: Math.min(levels[s.level].hpmax, s.hp + 20), path: [...s.path, { k: "potion" }] });
  }
  // 打怪
  for (const foe of foes) {
    if (foe.floor !== s.floor) continue;
    if (s.killed & (1 << foe.idx)) continue;
    const adj = [[0, -1], [0, 1], [-1, 0], [1, 0]].some(([dx, dy]) => {
      const nx = foe.x + dx, ny = foe.y + dy;
      return nx >= 0 && ny >= 0 && nx < fl.width && ny < fl.height && rc.cells.has(ny * rc.width + nx);
    });
    if (!adj) continue;
    const { dmg, pair } = damageOf(foe, s.level, s.equip);
    if (!(dmg < s.hp)) continue;
    let hp = s.hp - dmg;
    let xp = s.xp + Math.floor(foe.exp * (s.equip === "LuckyEgg" ? 1.5 : 1));
    let money = s.money + foe.money * (s.coin ? 2 : 1);
    let wand = s.wand, coin = s.coin, level = s.level;
    while (level < 30 && xp >= levels[level].need) {
      xp -= levels[level].need;
      hp += levels[level + 1].hpmax - levels[level].hpmax;
      level++;
    }
    const killedNow = s.killed | (1 << foe.idx);
    const floorFoes = foes.filter((f) => f.floor === s.floor);
    if (floorFoes.every((f) => killedNow & (1 << f.idx)) && FLOORS[s.floor] === "Route03") { coin = 1; wand += 2; }
    out.push({ ...s, killed: killedNow, hp, xp, level, money, wand, coin,
      path: [...s.path, { k: "kill", id: foe.id, at: [foe.x, foe.y], dmg, pair, lv: level, xp, hp }] });
  }
  // 下楼
  for (const st of stairs[s.floor]) {
    if (!rc.cells.has(st.from.y * rc.width + st.from.x)) continue;
    out.push({ ...s, floor: Math.min(3, st.toFloor), path: [...s.path, { k: "stair" }] });
  }
  return out;
};

const start = { floor: 0, killed: 0, got: 0, level: 1, xp: 0, hp: levels[1].hpmax, money: 0, wand: 0, coin: 0, equip: null, path: [] };
const seenAll = new Set([stateKey(start)]);
const queue = [start];
let expanded = 0;
while (queue.length) {
  const s = queue.pop();
  expanded++;
  for (const cand of successorsOf(s)) {
    if (cand.floor === 3) { frontierStates.push(cand); continue; }
    const k = stateKey(cand);
    if (seenAll.has(k)) continue;
    seenAll.add(k);
    queue.push(cand);
  }
  if (expanded > 4_000_000) throw new Error("Tutorial search hit the state cap; no complete frontier");
}

// ---- --force-order：把真机（dh2-node2 Edge 回放）里那条固定顺序灌进来，逐场对账 ----
// 真机账（tutorial-probe390.json）：4,6,6,7,7,0,10,2,10,19；升级 6 次；两瓶药在两处喝；第 7/10 场带神秘水滴。
if (argv.includes("--force-order")) {
  const ENGINE = [
    { id: "vampire",           dmg: 4,  hpBefore: 20, lv: 1, equip: null },
    { id: "skeletonKing",      dmg: 6,  hpBefore: 16, lv: 1, equip: null },
    { id: "skeletonPresbyter", dmg: 6,  hpBefore: 12, lv: 2, equip: null },
    { id: "skeletonPriest",    dmg: 7,  hpBefore: 8,  lv: 3, equip: null },
    { id: "skeletonWarrior",   dmg: 7,  hpBefore: 21, lv: 3, equip: "LuckyEgg" },
    { id: "skeleton",          dmg: 0,  hpBefore: 16, lv: 4, equip: "LuckyEgg" },
    { id: "soldier",           dmg: 10, hpBefore: 18, lv: 5, equip: "MysticWater" },
    { id: "ghostSoldier",      dmg: 2,  hpBefore: 10, lv: 6, equip: "LuckyEgg" },
    { id: "zombie",            dmg: 10, hpBefore: 28, lv: 6, equip: "LuckyEgg" },
    { id: "brownWizard",       dmg: 19, hpBefore: 20, lv: 7, equip: "MysticWater" },
  ];
  let hp = levels[1].hpmax, lv = 1, xp = 0, money = 0, wand = 0;
  console.log("force-order vs engine:");
  console.log(" # | foe                | lv | HP before (model/engine) | damage (model/engine) | model XP and level after");
  let bad = 0;
  for (const [i, e] of ENGINE.entries()) {
    if (i === 4) wand += 2;  // The trace has picked up both map potions before this fight.
    if (i === 4 || i === 8) {
      if (wand <= 0) throw new Error("Recorded heal requires a potion");
      wand--;
      hp = Math.min(levels[lv].hpmax, hp + 20);
    }
    const foe = foes.find((f) => f.id === e.id);
    const { dmg } = damageOf(foe, lv, e.equip);
    const hpBefore = hp;
    const hpOk = hpBefore === e.hpBefore ? "=" : "DIFF";
    if (hpBefore !== e.hpBefore || lv !== e.lv) bad++;
    const dmgOk = dmg === e.dmg ? "=" : "DIFF";
    if (dmg !== e.dmg) bad++;
    hp = hp - dmg;
    xp += Math.floor(foe.exp * (e.equip === "LuckyEgg" ? 1.5 : 1));
    let lvBefore = lv;
    while (lv < 30 && xp >= levels[lv].need) { xp -= levels[lv].need; hp += levels[lv + 1].hpmax - levels[lv].hpmax; lv++; }
    money += foe.money * 1;
    console.log(
      String(i + 1).padStart(2), e.id.padEnd(18), "Lv" + lvBefore,
      String(hpBefore).padStart(3) + "/" + String(e.hpBefore).padEnd(4) + hpOk,
      String(dmg).padStart(3) + "/" + String(e.dmg).padStart(3) + dmgOk,
      String(xp).padStart(4), "lv" + lvBefore + "->" + lv,
    );
  }
  wand += 2; // Route03 gate reward.
  if (hp !== 1 || lv !== 7 || xp !== 85 || money !== 54 || wand !== 2) bad++;
  console.log("mismatches:", bad, "| first arrival: hp", hp, "lv", lv, "xp", xp, "money", money, "wand", wand);
  process.exit(bad ? 1 : 0);
}
// ---- 帕累托前沿 ----
const dom = (a, b) =>
  a.money >= b.money && a.level >= b.level && (a.level > b.level || a.xp >= b.xp) &&
  a.hp >= b.hp && a.wand >= b.wand && (a.got & b.got) === b.got &&
  a.money + a.level + a.hp + a.wand + popcount(a.got) > b.money + b.level + b.hp + b.wand + popcount(b.got);
function popcount(m) { let n = 0; while (m) { n += m & 1; m >>= 1; } return n; }

const sorted = [...frontierStates].sort((a, b) => (b.money - a.money) || (b.level - a.level) || (b.xp - a.xp) || (b.hp - a.hp));
const front = [];
for (const s of sorted) if (!front.some((f) => dom(f, s))) front.push(s);

const recorded = { money: 54, level: 7, xp: 85, hp: 21, wand: 1, coin: 1 };
const domByFront = front.filter((f) => f.money >= recorded.money && f.level >= recorded.level && (f.level > recorded.level || f.xp >= recorded.xp) && f.hp >= recorded.hp && f.wand >= recorded.wand && (f.coin || 0) >= recorded.coin);
const recordedDominates = front.filter((f) => recorded.money >= f.money && recorded.level >= f.level && (recorded.level > f.level || recorded.xp >= f.xp) && recorded.hp >= f.hp && recorded.wand >= f.wand);

mkdirSync(dirname(OUT), { recursive: true });
const report = {
  schema: 1,
  tower: data.firstData.name,
  scope: "Route01–03 model; best learned move pair chosen independently for each fight",
  expandedStates: expanded,
  frontierStates: frontierStates.length,
  frontier: front.map((f) => ({ money: f.money, level: f.level, xp: f.xp, hp: f.hp, wand: f.wand, coin: f.coin || 0, equip: f.equip, gotMask: f.got, kills: popcount(f.killed),
    order: f.path.filter((p) => p.k === "kill").map((p) => p.id) })),
  recorded,
  recordedDominatedBy: domByFront.map((f) => ({ money: f.money, level: f.level, xp: f.xp, hp: f.hp, wand: f.wand, equip: f.equip })),
  recordedDominatesSome: recordedDominates.length,
  foes: foes.map((f) => ({ id: f.id, floor: f.floor, x: f.x, y: f.y, hp: f.hp, money: f.money, exp: f.exp })),
  free: free.map((f) => ({ id: f.id, floor: f.floor, x: f.x, y: f.y })),
  levels: levels.slice(1, 9).map((l, i) => ({ lv: i + 1, hpmax: l.hpmax, atk: l.atk, def: l.def, need: l.need })),
};
writeFileSync(OUT, JSON.stringify(report, null, 2) + "\n", "utf8");
console.log(JSON.stringify({ out: OUT, expandedStates: expanded, frontierStates: frontierStates.length, frontier: report.frontier.length, recordedDominatedBy: report.recordedDominatedBy.length }, null, 1));
if (process.env.DBG) {
  const byFloor = {};
  for (const k of seenAll) { const f = k.split("|")[0]; byFloor[f] = (byFloor[f] || 0) + 1; }
  console.log("states by floor", JSON.stringify(byFloor));
  {
    const byKills = {};
    let maxHp = { 0: -1, 1: -1, 2: -1 };
    for (const k of seenAll) {
      const p2 = k.split("|").map(Number);
      const [fl2, killed2, , , , hp2] = p2;
      const nk = popcount(killed2);
      byKills[nk] = (byKills[nk] || 0) + 1;
      if (hp2 > maxHp[fl2]) maxHp[fl2] = hp2;
    }
    console.log("states by killcount", JSON.stringify(byKills));
    console.log("max hp reached per floor", JSON.stringify(maxHp));
  }
  {
    // 9 杀状态的账：还剩哪只、当前等级/血/装备、打它要掉多少
    const nine = [...seenAll].map((k) => k.split("|").map(Number)).filter((p3) => popcount(p3[1]) === 9);
    console.log("9-kill states:", nine.length);
    let maxLv = 0, maxHp = 0, lv7plus = 0, withWand = 0;
    const top = nine.slice().sort((a, b) => b[5] - a[5]).slice(0, 6).map((p4) => ({ hp: p4[5], lv: p4[3], xp: p4[4], wand: p4[7], got: p4[2], eq: p4[9] }));
    console.log("9-kill top by hp", JSON.stringify(top));
    for (const p3 of nine) { if (p3[3] > maxLv) maxLv = p3[3]; if (p3[5] > maxHp) maxHp = p3[5]; if (p3[3] >= 7) lv7plus++; if (p3[7] > 0) withWand++; }
    console.log("9-kill: maxLv", maxLv, "maxHp", maxHp, "lv7plus", lv7plus, "withWand", withWand);
    const rows = [];
    for (const p3 of nine.slice(0, 8)) {
      const [fl3, killed3, got3, lv3, xp3, hp3, money3, wand3, coin3, eq3] = p3;
      const left = foes.find((f) => !(killed3 & (1 << f.idx)));
      const d = damageOf(left, lv3, eq3 ? "LuckyEgg" : null);
      const dm = damageOf(left, lv3, "MysticWater");
      rows.push({ left: left.id, lv: lv3, xp: xp3, hp: hp3, wand: wand3, dmgNone: d.dmg, dmgMystic: dm.dmg, pair: dm.pair });
    }
    console.log("9-kill sample", JSON.stringify(rows, null, 1));
  }
  const best = [...seenAll].filter((k) => k.startsWith("2|")).slice(0, 6);
  console.log("sample floor-2 states", JSON.stringify(best));
  console.log("levels", JSON.stringify(levels.slice(1, 9)));
  const firstF1 = [...seenAll].find((k) => k.startsWith("1|"));
  if (firstF1) {
    const [fl0, killed, got, lv, xp, hp, money, wand] = firstF1.split("|").map(Number);
    const rc = reachable(fl0, killed);
    console.log("probe floor", fl0, "killed", killed, "reachableCells", rc.cells.size, "of", floorData[fl0].width * floorData[fl0].height);
    const fl = floorData[fl0];
    const rcSet = rc.cells;
    for (const st of stairs[fl0]) console.log("  stair from", st.from, "-> floor", st.toFloor, "reachable:", rcSet.has(st.from.y * rc.width + st.from.x));
    for (const it of free.filter((x) => x.floor === fl0)) console.log("  item", it.id, it.x + "," + it.y, "reachable:", rcSet.has(it.y * rc.width + it.x));
    const grid = [];
    for (let y = 0; y < fl.height; y++) { let line = ""; for (let x = 0; x < fl.width; x++) line += rcSet.has(y * rc.width + x) ? "+" : "."; grid.push(line); }
    console.log(grid.join("\n"));
  }
}
console.log("frontier:");
for (const f of report.frontier.slice(0, 40)) console.log(" ", JSON.stringify({ money: f.money, lv: f.level, xp: f.xp, hp: f.hp, wand: f.wand, coin: f.coin, eq: f.equip, kills: f.kills }));
console.log("recorded dominated by:", JSON.stringify(report.recordedDominatedBy.slice(0, 6)));
