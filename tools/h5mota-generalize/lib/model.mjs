// 单层塔的区域图模型：
// - 把"可自由行走"的格子（地板/道具）收缩成连通块（component）
// - 门 / 可破墙 / 敌人 是"压缩点"（blocker），付代价才能通过
// - 走过 blocker 即可扩张到它相邻的未访问块
// 这样搜索状态 = (已访问块集合, 钥匙, 镐, 炸弹)，而不是 2^(格子数)
import fs from "node:fs";
import path from "node:path";
import { loadTower, damageOf, arrowDirOf } from "./tower.mjs";
import { isOneShotId, makeOneShotIndex } from "./oneshot.mjs";

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export function loadDamageTable(name) {
  const work = process.env.H5MOTA_WORK || ".";
  const candidates = [`dmg_${name}.json`, name === "qiyuehuoshan" ? "dmg_qiyue.json" : null].filter(Boolean);
  const p = candidates.map((f) => path.join(work, f)).find((f) => fs.existsSync(f));
  if (!p) return null;
  const raw = JSON.parse(fs.readFileSync(p, "utf8"));
  const payload = typeof raw.result === "string" ? JSON.parse(raw.result) : raw;
  const map = new Map();
  for (const row of payload.rows || []) {
    const values = row.v || row.dmg;
    if (!values) continue;
    const normalized = {};
    for (const [key, value] of Object.entries(values)) {
      const pair = key.replace("/", ",");
      normalized[pair] = value == null ? -1 : value;
    }
    map.set(row.id, normalized);
  }
  return map;
}

export function dmgLookup(table, id, atk, def, fallbackEnemy) {
  if (table && table.has(id)) {
    const v = table.get(id)[Math.round(atk) + "," + Math.round(def)];
    if (v === undefined) return null;
    if (v === -2) return null;
    if (v === -1) return null; // -1 = 打不过
    return v;
  }
  if (!fallbackEnemy) return null;
  if (atk <= fallbackEnemy.def) return null;
  return damageOf(fallbackEnemy, atk, def);
}

// 一次性单向格（light → darkLight）的判别与状态机都在 lib/oneshot.mjs；这里只是转出，
// 让老的调用方继续能从 model.mjs 拿到同名函数。
export { isOneShotId };

export function buildModel(name, opts = {}) {
  const t = loadTower(name);

  // 运行时快照优先：engine/dump_runtime.mjs 直接用引擎的 core.getBlock/core.noPass 导出整张图，
  // 门/开关门/实心/岩浆全部是真实状态，比解析 project.min.js 可靠。
  let usedRuntime = false;
  let runtimeSnap = null;
  const rtFile = path.join(process.env.H5MOTA_WORK || ".", `runtime_${name}.json`);
  // 允许直接注入一份"刚 dump 的"运行时快照（闭环规划用：每步都重建模型）
  if (opts.runtimeDump) { try { t.__rt = opts.runtimeDump; } catch (e) {} }
  if (opts.useRuntime !== false && (opts.runtimeDump || fs.existsSync(rtFile))) {
    try {
      const rt = opts.runtimeDump || JSON.parse(fs.readFileSync(rtFile, "utf8"));
      if (Array.isArray(rt.cells) && rt.cells.length === rt.W * rt.H) {
        t.W = rt.W; t.H = rt.H;
        t.cells = rt.cells.map((c) => {
          let type = "solid";
          // 箭头格在引擎里 noPass=false、canPass=true，但只能顺着箭头方向进出；必须先判箭头，
          // 否则会被当成双向空地并进连通块（神灯塔2 的「下一步走不到」就是这么来的）。
          const arrowDir = arrowDirOf(c);
          // 一次性单向格（神灯塔2 的 light → darkLight）：踩上去就把自己变成实心墙，能离开但回不去。
          // 只按“当前这张图里的 noPass”判会两头都错：dump 在踩之前是 light(可走)、踩之后是 darkLight(实心)，
          // 所以两种形态都要认成 oneshot，交给上层按“只能过一次”处理。
          const oneShot = isOneShotId(c.id) || isOneShotId(c.cls);
          if (c.cls === "items") type = "item";
          else if (c.cls === "enemys" || c.cls === "enemy48") type = "enemy";
          else if (c.keys && c.keys.length) type = "door";
          else if (arrowDir) type = "arrow";
          else if (oneShot) type = "oneshot";
          else if (c.canBreak) type = "wall";       // 可破墙（镐能砸开）——引擎里 noPass 但 canBreak
          else if (!c.noPass) type = "floor";
          const k = (c.keys && c.keys[0]) || "";
          return {
            x: c.x, y: c.y, num: 0, id: c.id, cls: c.cls, type,
            canBreak: !!c.canBreak,
            arrowDir: type === "arrow" ? arrowDir : null,
            doorColor: type === "door"
              ? (/yellow/i.test(k) ? "yellow" : /blue/i.test(k) ? "blue" : /red/i.test(k) ? "red" : /green/i.test(k) ? "green" : "special")
              : null,
            enemyId: type === "enemy" ? c.id : null,
            itemId: type === "item" ? c.id : null,
          };
        });
        t.data = t.data || {};
        t.data.firstData = t.data.firstData || {};
        t.data.firstData.hero = {
          hp: rt.hero.hp, atk: rt.hero.atk, def: rt.hero.def, mdef: rt.hero.mdef || 0,
          loc: { x: rt.hero.loc.x, y: rt.hero.loc.y, direction: "up" },
          items: { keys: rt.items.keys || {}, tools: rt.items.tools || {}, constants: rt.items.constants || {} },
        };
        if (rt.values) t.data.values = rt.values;
        runtimeSnap = rt;
        usedRuntime = true;
      }
    } catch (err) { /* 快照坏了就用原来的 */ }
  }

  const W = t.W, H = t.H;
  const N = W * H;
  const cells = t.cells;

  // 引擎实测可走性覆盖（engine/verify_walkable.mjs 生成 walk_<塔名>.json）。
  // 只修正"非门/非怪"的格子，避免把门和怪判成地板。
  const walkFile = path.join(process.env.H5MOTA_WORK || ".", `walk_${name}.json`);
  if (opts.useEngineWalk !== false && fs.existsSync(walkFile)) {
    try {
      const { eng } = JSON.parse(fs.readFileSync(walkFile, "utf8"));
      // 校验：必须是完整网格，且至少有一格 noPass（否则是"游戏没开起来"时录的空图）
      if (!Array.isArray(eng) || eng.length !== N || !eng.some((e) => e.noPass)) throw new Error("bad walk file");
      for (const e of eng || []) {
        const c = cells[e.y * W + e.x];
        if (!c) continue;
        if (c.type === "door" || c.type === "enemy") continue;
        if (!e.noPass && c.type !== "item" && c.type !== "floor" && c.type !== "special" && c.type !== "hazard") c.type = "floor";
        else if (e.noPass && (c.type === "floor" || c.type === "special")) c.type = "solid";
        else if (e.noPass && c.type === "wall" && !c.canBreak) c.type = "solid";
      }
    } catch (err) { /* 覆盖文件坏了就忽略 */ }
  }
  const hero = t.data.firstData.hero;
  const values = t.data.values;
  const table = opts.dmgTable !== null ? loadDamageTable(name) : null;

  const isFree = (c) => c.type === "floor" || c.type === "item" || c.type === "special";
  const isBlocker = (c) => c.type === "wall" || c.type === "door" || c.type === "enemy" || c.type === "arrow";

  // 连通块划分（只看自由格）
  const comp = new Int32Array(N).fill(-1);
  let nComp = 0;
  for (let i = 0; i < N; i++) {
    if (!isFree(cells[i]) || comp[i] >= 0) continue;
    const stack = [i];
    comp[i] = nComp;
    while (stack.length) {
      const c = stack.pop();
      const cx = c % W, cy = (c / W) | 0;
      for (const [dx, dy] of DIRS) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const ni = ny * W + nx;
        if (comp[ni] >= 0 || !isFree(cells[ni])) continue;
        comp[ni] = nComp;
        stack.push(ni);
      }
    }
    nComp++;
  }

  // 每块的物品汇总
  const compItems = Array.from({ length: nComp }, () => []);
  for (let i = 0; i < N; i++) if (comp[i] >= 0 && cells[i].type === "item") compItems[comp[i]].push({ cell: i, id: cells[i].itemId });

  // blocker 列表 + 相邻块
  const blockers = [];
  const blockerAt = new Map();
  for (let i = 0; i < N; i++) {
    const c = cells[i];
    if (!isBlocker(c)) continue;
    const adj = new Set();
    const cx = i % W, cy = (i / W) | 0;
    for (const [dx, dy] of DIRS) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const ni = ny * W + nx;
      if (comp[ni] >= 0) adj.add(comp[ni]);
    }
    blockerAt.set(i, blockers.length);
    blockers.push({
      cell: i, x: cx, y: cy, kind: c.type, id: c.id,
      adj: [...adj],
      adjBlockers: [],
      canBreak: c.canBreak,
      arrowDir: c.type === "arrow" ? (c.arrowDir || null) : null,
      enemyId: c.type === "enemy" ? c.enemyId : null,
      doorColor: c.type === "door" ? (c.doorColor || null) : null,
    });
  }
  // 箭头是单向边：只能从「背后」的连通块跨到箭头正前方的连通块，反向不允许（引擎逐格实测）。
  const NEIGHBOUR_OF = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  for (const b of blockers) {
    if (b.kind !== "arrow" || !b.arrowDir) continue;
    const [dx, dy] = NEIGHBOUR_OF[b.arrowDir];
    const behind = comp[(b.y - dy) * W + (b.x - dx)];
    const front = comp[(b.y + dy) * W + (b.x + dx)];
    b.arrow = { from: behind ?? -1, to: front ?? -1 };
  }
  // blocker 与 blocker 直接相邻（门旁边是怪/墙的链式结构，必须建模）
  for (const b of blockers) {
    const cx = b.x, cy = b.y;
    for (const [dx, dy] of DIRS) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const ni = ny * W + nx;
      const bi2 = blockerAt.get(ni);
      if (bi2 != null && bi2 !== blockerAt.get(b.cell)) b.adjBlockers.push(bi2);
    }
  }
  // blocker -> 相邻块 的倒排
  const compBlockers = Array.from({ length: nComp }, () => []);
  blockers.forEach((b, bi) => b.adj.forEach((c) => compBlockers[c].push(bi)));

  // 每块的格子列表（用于还原行走路线）
  const compCells = Array.from({ length: nComp }, () => []);
  for (let i = 0; i < N; i++) if (comp[i] >= 0) compCells[comp[i]].push(i);

  // 英雄可能正站在"模型判成 blocker"的格子上（刚杀完怪、刚破墙、刚开门那一瞬间），
  // 这时按最近的自由格兜底，否则 startComp=-1 会把后面全搞崩。
  let startComp = comp[(hero.loc.y * W + hero.loc.x)];
  if (startComp < 0) {
    const sx = hero.loc.x, sy = hero.loc.y;
    let bestD = Infinity;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const c2 = comp[y * W + x];
      if (c2 < 0) continue;
      const d = Math.abs(x - sx) + Math.abs(y - sy);
      if (d < bestD) { bestD = d; startComp = c2; }
    }
    if (startComp < 0) startComp = 0;
  }

  // 初始道具：hero.items 里已经带的数量 + firstData.startText 的 setValue item:xxx
  // 注意：不同塔把钥匙放在 keys 或 tools 里（1minute 就放在 tools），两边都要读
  const hi = (hero.items && hero.items.tools) || {};
  const hk = (hero.items && hero.items.keys) || {};
  const initial = {
    pick: hi.pickaxe || 0, bomb: hi.bomb || 0, fly: (hi.fly || 0) + (hi.centerFly || 0),
    ky: hk.yellowKey || hi.yellowKey || 0,
    kb: hk.blueKey || hi.blueKey || 0,
    kr: hk.redKey || hi.redKey || 0,
    other: 0,
  };
  const st = (t.data.firstData && t.data.firstData.startText) || [];
  for (const act of Array.isArray(st) ? st : []) {
    // 用运行时快照时，startText 里的道具**不能**算进去：
    // 快照里的 hero.items 才是引擎真实开局道具（1minute 的 startText 写了黄/蓝钥匙+镐，
    // 但引擎开局实际一把都没有，照抄会让模型凭空多 3 件道具）。
    if (usedRuntime) break;
    if (!act || act.type !== "setValue" || typeof act.name !== "string") continue;
    const n = Number(act.value);
    if (!Number.isFinite(n)) continue;
    if (act.name === "item:pickaxe") initial.pick = n;
    else if (act.name === "item:bomb") initial.bomb = n;
    else if (act.name === "item:yellowKey") initial.ky = n;
    else if (act.name === "item:blueKey") initial.kb = n;
    else if (act.name === "item:redKey") initial.kr = n;
    else if (act.name === "item:fly") initial.fly = n;
  }
  // 兜底：如果塔没写 startText 的镐，沿用 0（别默认给 1，会把塔算简单）

  const keyHp = { redPotion: values.redPotion, bluePotion: values.bluePotion, yellowPotion: values.yellowPotion, greenPotion: values.greenPotion };
  const gem = { redGem: values.redGem, blueGem: values.blueGem, greenGem: values.greenGem };

  // centerFly（对称飞行）：目标是 **bigmap** 的镜像格（不是当前层尺寸！），
  // 且引擎的 canUseItemEffect 要求目标格完全没有方块（getBlockId == null）。
  const flyTo = new Map();
  {
    const bigW = (runtimeSnap && runtimeSnap.bigW) || W;
    const bigH = (runtimeSnap && runtimeSnap.bigH) || H;
    let hasFly = !!(hero.items && hero.items.tools && hero.items.tools.centerFly);
    if (!hasFly) for (let i = 0; i < N; i++) if (cells[i].type === "item" && cells[i].id === "centerFly") { hasFly = true; break; }
    if (hasFly) {
      for (let i = 0; i < N; i++) {
        const c1 = comp[i];
        if (c1 < 0) continue;
        const x = i % W, y = (i / W) | 0;
        const tx = bigW - 1 - x, ty = bigH - 1 - y;
        if (tx < 0 || ty < 0 || tx >= W || ty >= H) continue;
        const j = ty * W + tx;
        const cj = cells[j];
        const emptyJ = cj.empty != null ? cj.empty : (cj.id === "" && cj.cls === "");
        if (!emptyJ) continue; // 目标必须是 getBlockId==null 的真空格
        const c2 = comp[j];
        if (c2 < 0 || c2 === c1) continue;
        if (!flyTo.has(c1)) flyTo.set(c1, new Set());
        flyTo.get(c1).add(c2);
      }
    }
  }

  // 通用道具效果：直接从引擎的 itemEffect 源码里跑出增量（剑/盾/超级药水/自定义书都能覆盖）
  // 注意 greenGem 加的是 **mdef** 而不是 def，greenGem 加错了会让模型凭空多防御。
  const itemFx = {};
  const fxSrc = (runtimeSnap && runtimeSnap.itemEffects) || null;
  if (fxSrc) {
    const ratioNow = (runtimeSnap && runtimeSnap.ratio) || 1;
    for (const [id, srcRaw] of Object.entries(fxSrc)) {
      const eff = String(srcRaw);
      const hero0 = { hp: 1, atk: 0, def: 0, mdef: 0 };
      const fake = { values: Object.assign({}, values), status: { hero: hero0, thisMap: { ratio: ratioNow } } };
      try { new Function("core", eff)(fake); } catch (e) { continue; }
      const fx = { hp: hero0.hp - 1, atk: hero0.atk, def: hero0.def, mdef: hero0.mdef };
      const m = eff.match(/hero\.hp\s*\*\s*=\s*([0-9.]+)/);
      if (m) fx.mulHp = Number(m[1]);
      if (fx.hp || fx.atk || fx.def || fx.mdef || fx.mulHp) itemFx[id] = fx;
    }
  }

  // 一次性单向格（light→darkLight）：不进连通块、也不进 blocker 列表——
  // 它只能过一次，用过就变墙，静态连通性不能依赖它。这里单独登记，供搜索/报告明确“这条边没建模”。
  const oneShotIndex = makeOneShotIndex(cells);
  const oneShotCells = [...oneShotIndex.keys()];

  return {
    name, W, H, N, cells, values, hero, table, nComp, comp, compCells, compItems, compBlockers, blockers, blockerAt, startComp,
    oneshot: { index: oneShotIndex, cells: oneShotCells },
    gaps: oneShotCells.length ? [{ kind: "oneshot", cells: oneShotCells }] : [],
    isBlocker, isFree, initial,
    keyHp, gem, itemFx, flyTo,
    boss: opts.bossCell != null ? opts.bossCell : null,
    applyItems(state, compIdx) {
      for (const it of compItems[compIdx]) {
        const id = it.id;
        if (id === "yellowKey") { state.ky++; continue; }
        if (id === "blueKey") { state.kb++; continue; }
        if (id === "redKey") { state.kr++; continue; }
        if (id === "pickaxe") { state.pick++; continue; }
        if (id === "bomb") { state.bomb++; continue; }
        if (id === "centerFly") { continue; } // 保守化：地图上的飞行器不计入背包，只认真实 inventory（否则会"凭空飞"）
        const fx = itemFx[id];
        if (fx) {
          state.hp += fx.hp || 0;
          state.atk += fx.atk || 0;
          state.def += fx.def || 0;
          state.mdef = (state.mdef || 0) + (fx.mdef || 0);
          if (fx.mulHp) state.hp = Math.round(state.hp * fx.mulHp);
          continue;
        }
        if (keyHp[id]) state.hp += keyHp[id];
        else if (id === "redGem") state.atk += gem.redGem;
        else if (id === "blueGem") state.def += gem.blueGem;
        else if (id === "greenGem") state.mdef = (state.mdef || 0) + gem.greenGem;
        else state.other = (state.other || 0) + 1;
      }
    },
    enemyDamage(enemyId, atk, def) {
      return dmgLookup(table, enemyId, atk, def, t.enemys[enemyId]);
    },
    enemyStats(enemyId) {
      return t.enemys[enemyId];
    },
    tower: t,
  };
}



