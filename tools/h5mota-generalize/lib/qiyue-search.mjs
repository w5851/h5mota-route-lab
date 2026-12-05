// The outer search makes a decision at each battle, purchase, pickup or door.
// Movement in between is compressed only when it leaves the same world state.
import { battleDamage, keyOfDoor, zoneDamageMap } from "./qiyue.mjs";
import { aliveUpperBound, makeBounds, volcanoBudget } from "./qiyue-bounds.mjs";
import { accessFronts, buildAccessGraph } from "./qiyue-regions.mjs";
import { MinHeap, SearchFrontier } from "./qiyue-heap.mjs";

const ALL_DIRS = ["up", "down", "left", "right"];
const DELTA = [[0, -1], [0, 1], [-1, 0], [1, 0]];
const OPPOSITE_DIR = [1, 0, 3, 2];

// 静态可走性：只按“不用开门、不用杀怪就能站”判定（用于区块划分，和搜索时的动态可走性分开）。
function walkableStatic(load, state, cellIdx) {
  void state;
  const c = load.cells[cellIdx];
  if (!c) return false;
  if (!c.id) return true;
  if (c.trigger === "getItem" && !c.noPass) return true;
  return false;
}

export function makeSearchWorld(load) {
  const W = load.W, H = load.H;
  const itemIds = new Map(), enemyIds = new Map(), doorIds = new Map();
  const stallIds = new Map(), scriptDoorIds = new Map();
  const stallByLoc = load.stalls || {};
  load.cells.forEach((c, i) => {
    if (c.trigger === "getItem") { itemIds.set(i, itemIds.size); return; }
    if (c.cls && /^enem/.test(c.cls)) { enemyIds.set(i, enemyIds.size); return; }
    // 2.7 的 dump 里 doorInfo.keys 是 null，钥匙种类编在门 id 上（见 keyOfDoor）
    if (c.trigger === "openDoor" && keyOfDoor(c.id)) { doorIds.set(i, doorIds.size); return; }
    if (stallByLoc[c.x + "," + c.y]) { stallIds.set(i, stallIds.size); return; }
    if (c.id === "specialDoor") { scriptDoorIds.set(i, scriptDoorIds.size); return; }
  });
  // 击杀某格怪会打开某个 specialDoor（floors.afterBattle 里的 openDoor 脚本）
  const opensByEnemy = new Map();
  for (const [loc, gates] of Object.entries(load.scriptOpens || {})) {
    const [ex, ey] = loc.split(",").map(Number);
    const gateIdx = gates.map((g) => {
      const [gx, gy] = g.split(",").map(Number);
      return scriptDoorIds.get(gy * W + gx);
    }).filter((v) => v != null);
    if (gateIdx.length) opensByEnemy.set(ey * W + ex, gateIdx);
  }
  const stallByCell = new Map();
  for (const [cell, bitIdx] of stallIds) {
    const c = load.cells[cell];
    stallByCell.set(cell, { ...stallByLoc[c.x + "," + c.y], bit: bitIdx });
  }
  // 静态区块（只按“不用开门就能走的格子”分块，和 qiyue_regions.mjs 的严格层一致）。
  // 起始口袋只有 2 格、26 个摊位全在别的块里，所以“进了几个块”是比攻防更靠前的目标。
  const regionOf = new Int32Array(load.cells.length).fill(-1);
  let nRegions = 0;
  {
    const st0 = initialState(load);
    for (let i = 0; i < load.cells.length; i++) {
      if (regionOf[i] >= 0 || !walkableStatic(load, st0, i)) continue;
      const stack = [i];
      regionOf[i] = nRegions;
      while (stack.length) {
        const c = stack.pop();
        const cx = c % W, cy = (c / W) | 0;
        for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
          const nx = cx + dx, ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          const ni = ny * W + nx;
          if (regionOf[ni] >= 0 || !walkableStatic(load, st0, ni)) continue;
          regionOf[ni] = nRegions;
          stack.push(ni);
        }
      }
      nRegions++;
    }
  }
  const startRegion = regionOf[load.initial.loc.y * W + load.initial.loc.x];
  // 商人格：脚本在 floors.events 里（choices），不是 obj，所以要单独注册；同一个商人可反复买。
  const merchantByCell = new Map();
  for (const [loc, m] of Object.entries(load.merchants || {})) {
    const [mx, my] = loc.split(",").map(Number);
    merchantByCell.set(my * W + mx, m);
  }
  // coin：持有时战斗金币翻倍（functions.js: `if (core.hasItem("coin")) money *= 2;`），
  // 旧模型误把它当成一次性 +1 金。
  let coinBit = null;
  for (let i = 0; i < load.cells.length; i++) if (load.cells[i].id === "coin") coinBit = itemIds.get(i) ?? null;

  const steps = new Int16Array(load.cells.length * 4).fill(-1);
  const jumps = new Int16Array(load.cells.length * 4).fill(-1);
  const walkEdge = new Uint8Array(load.cells.length * 4);
  for (const [i, c] of load.cells.entries()) {
    for (let dir = 0; dir < 4; dir++) {
      const [dx, dy] = DELTA[dir];
      const name = ALL_DIRS[dir];
      const edge = i * 4 + dir;
      const x = c.x + dx, y = c.y + dy;
      if (x < 0 || x >= W || y < 0 || y >= H) continue;
      const next = y * W + x;
      steps[edge] = next;
      walkEdge[edge] = !c.cannotOut?.includes(name) && !load.cells[next].cannotIn?.includes(name)
        && !load.cannotMove?.[c.x + "," + c.y]?.includes(name);
      const lx = x + dx, ly = y + dy;
      if (lx >= 0 && lx < W && ly >= 0 && ly < H) jumps[edge] = ly * W + lx;
    }
  }
  return { load, W, H, itemIds, enemyIds, doorIds, stallIds, scriptDoorIds, opensByEnemy, stallByCell,
    steps, jumps, walkEdge,
    regionOf, nRegions, startRegion, merchantByCell, coinBit, zoneCache: new Map() };
}

export function zoneAt(world, huoshan) {
  if (!world.zoneCache.has(huoshan)) world.zoneCache.set(huoshan, zoneDamageMap(world.load, huoshan));
  return world.zoneCache.get(huoshan);
}

const EMPTY_ZONE = new Map();

const cellAt = (world, x, y) =>
  (x < 0 || y < 0 || x >= world.W || y >= world.H ? null : world.load.cells[y * world.W + x]);

const bit = (mask, i) => (((mask ?? 0n) >> BigInt(i)) & 1n) === 1n;
const setBit = (mask, i) => (mask ?? 0n) | (1n << BigInt(i));

// 走进去是否合法。已开的门、已杀的怪、已捡的道具所在的格子会变成空地；
// 摊位本身永远站不上去（只能按键交互）。
export function walkable(world, state, x, y) {
  const c = cellAt(world, x, y);
  if (!c) return false;
  const i = y * world.W + x;
  if (world.doorIds.has(i)) return bit(state.opened, world.doorIds.get(i));
  if (world.enemyIds.has(i)) return bit(state.killed, world.enemyIds.get(i));
  if (world.scriptDoorIds.has(i)) return bit(state.gates, world.scriptDoorIds.get(i));
  if (world.stallIds.has(i)) return bit(state.closed, world.stallIds.get(i));   // hide 之后摊位格变空地
  if (!c.id) return true;
  if (c.noPass) return false;
  return true;
}

// Labels trade HP for shoes, with both resources available to the outer search.
export function moveCosts(world, state) {
  const { W } = world;
  const { cells } = world.load;
  const zoneScale = world.zoneScale ?? 1;
  const zone = zoneScale ? zoneAt(world, state.huoshan) : EMPTY_ZONE;
  const maxJumps = state.shoes ?? 0;
  const stride = maxJumps + 1;
  const size = cells.length * stride;
  const labelCost = new Float64Array(size).fill(Infinity);
  const from = new Int32Array(size).fill(-1);
  const arrivalDir = new Uint8Array(size);
  const entryCost = new Float64Array(cells.length);
  const empty = new Uint8Array(cells.length);
  const pass = new Uint8Array(cells.length);
  const item = new Uint8Array(cells.length);
  const start = (state.y * W + state.x) * stride;
  const heap = new MinHeap();
  labelCost[start] = 0;
  arrivalDir[start] = state.dir ?? 0;
  heap.push(start, 0);
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    empty[i] = !c.id || removed(world, state, i);
    pass[i] = empty[i] || walkable(world, state, c.x, c.y);
    item[i] = !empty[i] && world.itemIds.has(i);
    entryCost[i] = Math.max(0, zone.get(c.x + "," + c.y) || 0) * zoneScale;
  }
  while (heap.size) {
    const { value: label, priority: paid } = heap.pop();
    if (paid !== labelCost[label]) continue;
    const cell = Math.floor(label / stride);
    const jumps = label % stride;
    if (item[cell]) continue;
    // Strictly fewer shoes for at most the same HP reaches the same position.
    let dominated = false;
    for (let j = 1; j <= jumps; j++) {
      if (labelCost[label - j] <= paid) { dominated = true; break; }
    }
    if (dominated) continue;
    for (let dir = 0; dir < 4; dir++) {
      const edge = cell * 4 + dir;
      const next = world.steps[edge];
      if (next >= 0 && pass[next] && world.walkEdge[edge]) {
        const cost = paid + entryCost[next];
        // With a pickup, the engine receives the item before charging this cell.
        if (cost < state.hp || item[next]) relax(next * stride + jumps, cost, label, dir);
      }
      if (jumps < maxJumps) {
        const landing = world.jumps[edge];
        if (landing >= 0 && empty[landing]) relax(landing * stride + jumps + 1, paid, label, dir);
      }
    }
  }
  function relax(label, paid, prev, dir) {
    if (paid >= labelCost[label]) return;
    labelCost[label] = paid;
    from[label] = prev;
    arrivalDir[label] = dir;
    heap.push(label, paid);
  }
  function* paths(cell) {
    if (cell < 0 || cell >= cells.length) return;
    let cheapest = Infinity;
    for (let jumps = 0; jumps <= maxJumps; jumps++) {
      const end = cell * stride + jumps;
      const cost = labelCost[end];
      if (!(cost < cheapest)) continue;
      const steps = [];
      for (let current = end; current !== start; current = from[current]) {
        const prev = from[current];
        steps.push({ dir: ALL_DIRS[arrivalDir[current]], jump: current % stride !== prev % stride });
      }
      cheapest = cost;
      yield { cost, jumps, path: steps.reverse(), dir: arrivalDir[end] };
    }
  }
  return { paths, empty, item, entryCost };
}

function removed(world, state, cell) {
  return (world.itemIds.has(cell) && bit(state.taken, world.itemIds.get(cell)))
    || (world.doorIds.has(cell) && bit(state.opened, world.doorIds.get(cell)))
    || (world.enemyIds.has(cell) && bit(state.killed, world.enemyIds.get(cell)))
    || (world.stallIds.has(cell) && bit(state.closed, world.stallIds.get(cell)))
    || (world.scriptDoorIds.has(cell) && bit(state.gates, world.scriptDoorIds.get(cell)));
}

export function expandQiyue(world, state) {
  const mc = moveCosts(world, state);
  const { load, W } = world;
  const out = [];
  const standAt = (i) => [i % W, Math.floor(i / W)];
  for (const [i, c] of load.cells.entries()) {
    if (mc.empty[i]) {
      if (!onHandFly(state)) continue;
      const mirror = load.cells.length - 1 - i;
      if (mirror === i || !mc.empty[mirror]) continue;
      const [x, y] = standAt(mirror);
      for (const p of mc.paths(i)) {
        out.push({ ...p, kind: "fly", cell: mirror, x, y, id: "centerFly" });
      }
      continue;
    }
    const base = { cell: i, x: c.x, y: c.y, id: c.id };
    if (mc.item[i]) {
      for (const p of mc.paths(i)) {
        out.push({ ...base, ...p, kind: "item", bit: world.itemIds.get(i), entryCost: mc.entryCost[i] });
      }
      if (!load.gentleClick) continue;
    }
    let choices;
    if (mc.item[i]) {
      choices = [{ kind: "item", bit: world.itemIds.get(i), gentle: true }];
    } else if (world.stallByCell.has(i)) {
      const stall = world.stallByCell.get(i);
      const stage = bit(state.stage, stall.bit) ? 1 : 0;
      const price = stage === 0 ? stall.price1 : stall.price2;
      if (price == null || state.money < price) continue;
      choices = [{ kind: "stall", bit: stall.bit, stage, price, reward: stall.reward, closes: stage === 1 || stall.closesAfterFirst }];
    } else if (world.enemyIds.has(i)) {
      choices = [{ kind: "enemy", id: c.enemyId || c.id, bit: world.enemyIds.get(i) }];
    } else if (world.merchantByCell.has(i)) {
      const merchant = world.merchantByCell.get(i);
      choices = merchant.options.flatMap((o, index) => o.price <= state.money
        ? [{ kind: "merchant", option: o.option ?? index, exitOption: merchant.exitOption, label: o.label, price: o.price, gain: o.gain }]
        : []);
    } else if (world.doorIds.has(i)) {
      const key = keyOfDoor(c.id);
      if (keyCount(state, key) <= 0) continue;
      choices = [{ kind: "door", key, bit: world.doorIds.get(i) }];
    } else continue;

    for (let dir = 0; dir < 4; dir++) {
      const standIdx = world.steps[i * 4 + OPPOSITE_DIR[dir]];
      if (standIdx < 0 || mc.item[standIdx] || !world.walkEdge[standIdx * 4 + dir]) continue;
      const stand = standAt(standIdx);
      for (const p of mc.paths(standIdx)) {
        for (const option of choices) out.push({ ...base, ...p, ...option, dir, stand });
      }
    }
  }
  return out;
}

const keyCount = (s, key) => (key === "yellowKey" ? s.ky : key === "blueKey" ? s.kb : s.kr) ?? 0;
const onHandFly = (state) => (state.fly ?? 0) > 0;

export const stateKey = (s) =>
  `${s.x},${s.y}|${s.taken}|${s.killed}|${s.opened}|${s.stage}|${s.closed}|${s.gates}|${s.cishu}|${s.huoshan}|${s.fly ?? 0}|${s.atk},${s.def},${s.mdef}`;

const dominates = (a, b) =>
  a.hp >= b.hp && a.atk >= b.atk && a.def >= b.def && a.mdef >= b.mdef &&
  a.money >= b.money && a.shoes >= b.shoes &&
  a.ky >= b.ky && a.kb >= b.kb && a.kr >= b.kr;

export function initialState(load) {
  const k = load.initial.keys || {};
  return {
    x: load.initial.loc.x, y: load.initial.loc.y, dir: Math.max(0, ALL_DIRS.indexOf(load.initial.dir)),
    hp: load.initial.hp, atk: load.initial.atk, def: load.initial.def, mdef: load.initial.mdef || 0,
    constants: { ...(load.initial.constants || {}) },
    money: load.initial.money, ky: k.yellowKey || 0, kb: k.blueKey || 0, kr: k.redKey || 0,
    shoes: (load.initial.tools || {}).jumpShoes || 0, fly: (load.initial.tools || {}).centerFly || 0,
    cishu: load.initial.cishu ?? 0, huoshan: load.initial.huoshan ?? 0, taken: 0n, killed: 0n, opened: 0n, stage: 0n, closed: 0n, gates: 0n, regionMask: 0n,
    depth: 0, parent: null, via: null,
  };
}

const withCountN = (s, n) => {
  let cishu = s.cishu + n, huoshan = s.huoshan;
  while (cishu >= 5) { cishu -= 5; huoshan += 1; }
  return { cishu, huoshan };
};

export function itemEffectOf(load, id) {
  const eff = String(load.itemEffect[id] || "");
  const scaled = eff.match(/core\.status\.hero\.(\w+) \+= core\.values\.(\w+)/);
  if (scaled) return { kind: scaled[1], amount: load.values[scaled[2]] ?? 0 };
  const flat = eff.match(/core\.status\.hero\.(\w+) \+= (\d+)/);
  if (flat) return { kind: flat[1], amount: Number(flat[2]) };
  // 乘法类道具：本塔的圣水 superPotion 是 core.status.hero.hp *= 2（生命翻倍），
  // 所以越晚拿越强，搜索自己会把它排到最后（早拿的血量被同一状态支配）。
  const mul = eff.match(/core\.status\.hero\.(\w+) \*= (\d+(?:\.\d+)?)/);
  if (mul) return { kind: mul[1], mul: Number(mul[2]) };
  if (id === "coin") return { kind: "constant", id: "coin" };
  if (id === "centerFly") return { kind: "fly", amount: 1 };
  if (/Key$/.test(id)) return { kind: "key", key: id, amount: 1 };
  return null;
}

function applyEffect(state, eff) {
  if (eff.mul != null) {
    if (eff.kind === "hp") state.hp = Math.floor(state.hp * eff.mul);
    else if (eff.kind === "atk") state.atk = Math.floor(state.atk * eff.mul);
    else if (eff.kind === "def") state.def = Math.floor(state.def * eff.mul);
    else if (eff.kind === "mdef") state.mdef = Math.floor(state.mdef * eff.mul);
    else if (eff.kind === "money") state.money = Math.floor(state.money * eff.mul);
    return;
  }
  if (eff.kind === "hp") state.hp += eff.amount;
  else if (eff.kind === "atk") state.atk += eff.amount;
  else if (eff.kind === "def") state.def += eff.amount;
  else if (eff.kind === "mdef") state.mdef += eff.amount;
  else if (eff.kind === "money") state.money += eff.amount;
  else if (eff.kind === "constant") state.constants = { ...state.constants, [eff.id]: (state.constants?.[eff.id] ?? 0) + 1 };
  else if (eff.kind === "fly") state.fly = (state.fly ?? 0) + eff.amount;
  else if (eff.kind === "key") {
    if (eff.key === "yellowKey") state.ky += eff.amount;
    else if (eff.key === "blueKey") state.kb += eff.amount;
    else if (eff.key === "redKey") state.kr += eff.amount;
  }
}

export function bossFinalHp(state, bossEnemy, load) {
  const dmg = battleDamage(bossEnemy, { hp: state.hp, atk: state.atk, def: state.def, mdef: state.mdef, items: {} }, load.values);
  return dmg ? state.hp - dmg.damage : -1e9;
}

// 把“一个动作作用到一个状态上”的语义从搜索主循环里抽出来，供搜索和贪心扫尾共用。
// 每个分支都对应一条实测事实（摊位不移动、跳跃跨门开锁、君王双计数……见 docs/dev/active/）。
// 返回 { state, boss } 表示成功；返回 { reject } 表示这一步当前不合法。
export function applyQiyueAction(world, load, cur, a, opts = {}) {
  const bossIdx = opts.bossIdx;
  const floorHp = opts.hpFloor ?? 0;
  const entryCost = a.entryCost ?? 0;
  if (a.cost - entryCost >= cur.hp) return { reject: "cost exceeds hp" };
  if (cur.hp - a.cost + entryCost < floorHp) return { reject: "below hp floor" };
  const jumpsNeeded = a.jumps || 0;
  if (jumpsNeeded > cur.shoes) return { reject: "not enough jumpShoes" };

  const markRegion = (nx) => {
    const idx = (nx.y ?? cur.y) * world.W + (nx.x ?? cur.x);
    const reg = world.regionOf[idx];
    if (reg >= 0) nx.regionMask = setBit(cur.regionMask, reg);
    return nx;
  };
  if (a.kind === "fly") {
    if (!onHandFly(cur)) return { reject: "no centerFly" };
    const nx = { ...cur, hp: cur.hp - a.cost, shoes: cur.shoes - jumpsNeeded, fly: cur.fly - 1,
      x: a.x, y: a.y, dir: a.dir, depth: cur.depth + 1, parent: cur, via: { ...a } };
    return { state: markRegion(nx) };
  }
  if (a.kind === "item") {
    const eff = itemEffectOf(load, a.id);
    if (!eff) return { reject: "no static item effect" };
    const [x, y] = a.stand ?? [a.x, a.y];
    const nx = { ...cur, hp: cur.hp - a.cost + entryCost, shoes: cur.shoes - jumpsNeeded, x, y, dir: a.dir,
      taken: setBit(cur.taken, a.bit), depth: cur.depth + 1, parent: cur, via: { ...a } };
    applyEffect(nx, eff);
    nx.hp -= entryCost;
    if (nx.hp <= 0) return { reject: "pickup tile is lethal" };
    Object.assign(nx, withCountN(nx, 1));
    return { state: markRegion(nx) };
  }
  if (a.kind === "stall") {
    const reward = itemEffectOf(load, a.reward) || (/jumpShoes/.test(a.reward) ? { kind: "tool", key: "jumpShoes", amount: 1 } : null);
    if (!reward) return { reject: "stall reward has no static effect" };
    if (a.price == null) return { reject: "stall has no price left" };
    if (cur.money < a.price) return { reject: "not enough money" };
    // 实测：摊位是按键触发的，勇士原地不动；摊位的 effect 在 trigger 里
    const nx = { ...cur, hp: cur.hp - a.cost, money: cur.money - a.price, shoes: cur.shoes - jumpsNeeded,
      x: a.stand ? a.stand[0] : cur.x, y: a.stand ? a.stand[1] : cur.y, dir: a.dir,
      stage: a.stage === 0 ? setBit(cur.stage, a.bit) : cur.stage,
      closed: a.closes ? setBit(cur.closed, a.bit) : cur.closed,
      depth: cur.depth + 1, parent: cur, via: { ...a } };
    if (reward.kind === "tool") nx.shoes += reward.amount;
    else applyEffect(nx, reward);
    Object.assign(nx, withCountN(nx, 1));
    return { state: markRegion(nx) };
  }
  if (a.kind === "merchant") {
    if (cur.money < a.price) return { reject: "not enough money" };
    // 实测（review 2026-11-28）：买钥匙会 +1 计数（钥匙是 item 获取，触发 afterGetItem→shengji），
    // 买 200HP 不计数（只改 status:hp）。商人不会让勇士移动，可以反复买。
    const nx = { ...cur, hp: cur.hp - a.cost, money: cur.money - a.price, shoes: cur.shoes - jumpsNeeded,
      x: a.stand ? a.stand[0] : cur.x, y: a.stand ? a.stand[1] : cur.y, dir: a.dir,
      depth: cur.depth + 1, parent: cur, via: { ...a } };
    if (a.gain.kind === "hp") nx.hp += a.gain.amount;
    else if (a.gain.id === "yellowKey") nx.ky += a.gain.amount;
    else if (a.gain.id === "blueKey") nx.kb += a.gain.amount;
    else if (a.gain.id === "redKey") nx.kr += a.gain.amount;
    else applyEffect(nx, { kind: "tool", key: a.gain.id, amount: a.gain.amount });
    if (a.gain.kind === "item") Object.assign(nx, withCountN(nx, 1));
    return { state: markRegion(nx) };
  }
  if (a.kind === "door") {
    const have = a.key === "yellowKey" ? cur.ky : a.key === "blueKey" ? cur.kb : a.key === "redKey" ? cur.kr : 0;
    if ((have || 0) <= 0) return { reject: "no key" };
    const nx = { ...cur, hp: cur.hp - a.cost, shoes: cur.shoes - jumpsNeeded, opened: setBit(cur.opened, a.bit),
      x: a.stand ? a.stand[0] : cur.x, y: a.stand ? a.stand[1] : cur.y, dir: a.dir,
      depth: cur.depth + 1, parent: cur, via: { ...a } };
    if (a.key === "yellowKey") nx.ky -= 1; else if (a.key === "blueKey") nx.kb -= 1; else if (a.key === "redKey") nx.kr -= 1;
    Object.assign(nx, withCountN(nx, 1));
    return { state: markRegion(nx) };
  }
  if (a.kind === "enemy") {
    const enemy = load.enemys[a.id];
    const dmg = battleDamage(enemy, { hp: cur.hp - a.cost, atk: cur.atk, def: cur.def, mdef: cur.mdef,
      items: cur.constants }, load.values);
    // 反事实模式（ignoreDamage）下，战斗伤害本来就是 0，所以也不能用“会打死我”当拒绝理由，
    // 否则“无限血”实验仍然会被真实伤害挡住（review 2026-11-28 指出）。
    const battleCost = world.ignoreDamage ? 0 : (dmg ? dmg.damage : Infinity);
    if (!dmg || a.cost + battleCost >= cur.hp) return { reject: "cannot win" };
    const hasCoin = !!cur.constants?.coin || (world.coinBit != null && bit(cur.taken, world.coinBit));
    const earned = (Number(enemy.money) || 0) * (hasCoin ? 2 : 1);
    const nx = { ...cur, hp: cur.hp - a.cost - battleCost, money: cur.money + earned,
      shoes: cur.shoes - jumpsNeeded,
      x: a.stand ? a.stand[0] : cur.x, y: a.stand ? a.stand[1] : cur.y, dir: a.dir,
      killed: setBit(cur.killed, a.bit), depth: cur.depth + 1, parent: cur,
      via: { ...a, damage: battleCost, boss: a.cell === bossIdx } };
    // 君王怪死后 afterBattle 的 openDoor 脚本：每扇 specialDoor 也是独立计数事件
    const gates = world.opensByEnemy.get(a.cell);
    let count = 1;
    for (const g of gates ?? []) {
      if (!bit(nx.gates, g)) { nx.gates = setBit(nx.gates, g); count++; }
    }
    Object.assign(nx, withCountN(nx, count));
    return { state: markRegion(nx), boss: a.cell === bossIdx };
  }
  return { reject: "unknown action kind" };
}

// 贪心扫尾：从某个状态出发，反复挑“当前最划算且合法”的一步，直到没有可做的为止。
// 用途是补搜索够不到的深度（本塔完整计划约 120 个动作，搜索稳定只到 40 上下）。
// 它只把 applyQiyueAction 串起来，所以产出的仍然是合法动作链，可以逐键回放。
export function sweepQiyue(world, load, start, opts = {}) {
  const maxActions = opts.maxActions ?? 60;
  const bossIdx = opts.bossIdx;
  const score = (a, r, cur) => {
    const s = r.state;
    const dAtk = s.atk - cur.atk, dDef = s.def - cur.def;
    let v = 0;
    if (a.kind === "stall") v = 100000 + (/redJewel|sword/.test(a.reward) ? 5000 : 0) + (/blueJewel|shield/.test(a.reward) ? 5000 : 0);
    else if (a.kind === "enemy") v = 2000 + (Number(load.enemys[a.id].money) || 0) * 120;
    else if (a.kind === "item") v = 5000;
    else if (a.kind === "door") v = 300;
    return v - a.cost * 0.5 - (a.price ?? 0) * 40 + dAtk * 900 + dDef * 900;
  };
  let cur = start;
  const actions = [];
  for (let i = 0; i < maxActions; i++) {
    let bestPick = null;
    for (const a of expandQiyue(world, cur)) {
      const r = applyQiyueAction(world, load, cur, a, { bossIdx, hpFloor: opts.sweepHpFloor ?? 0 });
      if (!r.state) continue;
      const sc = score(a, r, cur) + r.state.atk * 1e6 + r.state.def * 1e6;
      if (!bestPick || sc > bestPick.sc) bestPick = { a, r, sc };
    }
    if (!bestPick) break;
    actions.push(bestPick.a);
    cur = bestPick.r.state;
    if (bestPick.r.boss) break;
  }
  return { state: cur, actions, boss: cur.via ? !!cur.via.boss : false };
}

export function searchQiyue(load, options = {}) {
  const world = makeSearchWorld(load);
  // 反事实探针：zoneScale=0 关掉领域伤害；ignoreDamage 关掉战斗伤害。
  if (options.ignoreZone) world.zoneScale = 0;
  world.ignoreDamage = !!options.ignoreDamage;
  const boss = options.boss || { x: 7, y: 7, id: "E300" };
  const objective = options.objective ?? "boss";
  if (!["boss", "coin", "sword", "shield"].includes(objective)) {
    throw new Error("Invalid search objective: " + objective);
  }
  const hasCoin = (state) => !!state.constants?.coin;
  const itemReward = objective === "sword" ? "sword1" : objective === "shield" ? "shield1" : null;
  const targetBit = itemReward == null ? null : [...world.stallByCell.values()].find((stall) => stall.reward === itemReward)?.bit;
  if (itemReward && targetBit == null) throw new Error("No " + itemReward + " stall found");
  const acquired = (state) => objective === "coin" ? hasCoin(state) : targetBit != null && bit(state.closed, targetBit);
  const reached = (state) => acquired(state) && state.hp >= (options.goalHp ?? 1);
  const maxPops = options.maxPops ?? 20000;
  const beam = options.beam ?? Infinity;
  const bossEnemy = load.enemys[boss.id];
  const bossIdx = boss.y * world.W + boss.x;
  const store = new Map();
  const pending = options.mergePending === false ? null : new Map();
  const beamPerStat = options.beamPerStat ?? Infinity;
  const heap = new SearchFrontier(beam, beamPerStat);
  const unsupported = new Map();
  const start = { ...(options.start ?? initialState(load)) };
  start.regionMask = start.regionMask || (world.startRegion >= 0 ? (1n << BigInt(world.startRegion)) : 0n);
  // 上界剪枝：攻防上限不够 27、或血量上限连 boss 的下界伤害（18312）都不到的状态，永远赢不了。
  const bounds = options.bounds === false || options.ignoreDamage || (objective !== "boss" && options.heuristic !== "economy")
    ? null : makeBounds(load, world, load.enemys[boss.id]);
  // 到“最近的宝石摊位所在区块”的最省 (鞋,钥匙) 代价：从每个区块各跑一次标签扩散。
  let jewelCost = null;
  if (options.heuristic === "access2") {
    const graph = buildAccessGraph(load, world);
    const jewelRegions = new Set();
    // 摊位格不可走，按邻接区块归属
    for (const [cell, stall] of world.stallByCell) {
      if (!/Jewel/.test(stall.reward || "")) continue;
      const cx2 = cell % world.W, cy2 = (cell / world.W) | 0;
      for (const [dx2, dy2] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
        const nx2 = cx2 + dx2, ny2 = cy2 + dy2;
        if (nx2 < 0 || ny2 < 0 || nx2 >= world.W || ny2 >= world.H) continue;
        const rr = world.regionOf[ny2 * world.W + nx2];
        if (rr >= 0) jewelRegions.add(rr);
      }
    }
    jewelCost = new Array(world.nRegions).fill(null);
    for (let r = 0; r < world.nRegions; r++) {
      if (jewelRegions.has(r)) { jewelCost[r] = 0; continue; }
      const front = accessFronts(graph, r, { shoes: 12, keys: 26 });
      let best = null;
      for (const jr of jewelRegions) {
        for (const l of front[jr] || []) {
          const c2 = l.shoes * 1 + l.keys * 3;
          if (best == null || c2 < best) best = c2;
        }
      }
      jewelCost[r] = best;
    }
  }
  // “最好的状态”按“曾经进过堆的”算，不能只看 popped：
  // beam 截断会让好状态留在堆里没被弹出，否则同一配置换个预算就会报出更差的结果。
  let bestSeen = start;
  // 本塔的 boss（E300）要 atk>=27 才破防、def>=27 才把伤害压到 1/回合，
  // 所以“终局 HP”在前期恒为 -1e9、没有梯度；用攻防进度 + 血线 + 金币当启发式。详见
  // docs/dev/active/2026-11-28_qiyue-win-condition.md。
  const redKing = load.cells.findIndex((c) => c.enemyId === "redKing");
  const yellowKing = load.cells.findIndex((c) => c.enemyId === "yellowKing");
  const blackKing = load.cells.findIndex((c) => c.enemyId === "blackKing");
  const gearKing = objective === "sword" ? blackKing : redKing;
  const sword = [...world.stallByCell.values()].find((stall) => stall.reward === "sword1");
  const shield = [...world.stallByCell.values()].find((stall) => stall.reward === "shield1");
  const coinCell = load.cells.findIndex((c) => c.id === "coin");
  const target = itemReward ? load.cells.find((c) => world.stallByCell.get(c.y * world.W + c.x)?.bit === targetBit) : null;
  const isVolcano = load.tower === "qiyuehuoshan";
  const swordDoor = world.scriptDoorIds.get(5 * world.W + 13);
  const shoeDoor = world.doorIds.get(7 * world.W + 12);
  const swordShoe = world.stallByCell.get(7 * world.W + 13);
  const swordSkeleton = world.enemyIds.get(5 * world.W + 12);
  const late = (options.heuristic === "route");
  const invested = new Map();
  const hpSources = [...world.itemIds].flatMap(([i, bitIndex]) => {
    const c = load.cells[i];
    const hp = Number(load.values?.[c.id]);
    return /Potion$/.test(c.id) && hp > 0 ? [[1n << BigInt(bitIndex), hp]] : [];
  });
  const superIdx = world.itemIds.get(load.cells.findIndex((c) => c.id === "superPotion"));
  const lostHp = (s) => {
    let pickedHp = invested.get(s.taken);
    if (pickedHp == null) {
      pickedHp = hpSources.reduce((sum, [mask, hp]) => sum + ((s.taken & mask) ? hp : 0), 0);
      if (invested.size < 30_000) invested.set(s.taken, pickedHp);
    }
    return pickedHp + load.initial.hp - s.hp;
  };
  const landmark = (s, cell) => cell >= 0 && bit(s.killed, world.enemyIds.get(cell));
  const prio = (s, budget) => {
    if (options.heuristic === "south-sword" && objective === "sword" && isVolcano) {
      const open = swordDoor != null && bit(s.gates, swordDoor);
      const south = shoeDoor != null && bit(s.opened, shoeDoor);
      const shoesBought = swordShoe != null && bit(s.closed, swordShoe.bit);
      const skeletonGone = swordSkeleton != null && bit(s.killed, swordSkeleton);
      const nearSword = Math.abs(s.x - 13) + Math.abs(s.y - 7);
      const statValue = Math.min(20, s.atk) * 125 + Math.min(21, s.def) * 170;
      const necessaryGold = Math.max(0, 21 + (south ? 0 : 6) - s.money);
      return (reached(s) ? -30_000 : 0) - (open ? 2300 : 0)
        - (skeletonGone ? 2500 : 0) - (south ? 1600 : 0) - (shoesBought ? 950 : 0)
        - (!south && s.kr ? 1100 : 0) - statValue + necessaryGold * 30
        + nearSword * 26 - Math.min(3000, s.hp) * 0.31
        + lostHp(s) * 0.36 + (superIdx != null && bit(s.taken, superIdx) ? 5500 : 0)
        - Math.min(3, s.shoes) * 65;
    }
    if (options.heuristic === "economy" && budget) {
      const coin = hasCoin(s);
      const attack = s.atk - 10, defense = s.def - 10;
      const hpDeficit = Math.max(0, 550 - s.hp);
      const mobile = Math.min(s.shoes, 3) * 160 + Math.min(2, s.ky) * 65 + Math.min(2, s.kb) * 90 + Math.min(2, s.kr) * 95;
      const coinDistance = coinCell < 0 ? 0 : Math.abs(s.x - coinCell % world.W) + Math.abs(s.y - Math.floor(coinCell / world.W));
      const routeScore = Math.min(70, s.money) * 21 + mobile + Math.min(s.hp, 2200) * 0.21 - hpDeficit * 0.70;
      let progress;
      if (!coin) {
        const ready = Math.min(7, attack) * 570 + Math.min(6, defense) * 570;
        progress = ready + (attack + defense) * 110 + (landmark(s, yellowKing) ? 2800 - coinDistance * 55 : 0);
      } else {
        progress = (attack + defense) * 515 + 6800;
        if (shield && !bit(s.closed, shield.bit) && landmark(s, redKing)) progress += 650;
        if (sword && !bit(s.closed, sword.bit) && landmark(s, blackKing)) progress += 650;
      }
      const targetProgress = acquired(s) ? 12000 : target
        ? -70 * (Math.abs(s.x - target.x) + Math.abs(s.y - target.y)) : 0;
      return -(progress + routeScore + 0.25 * budget.margin + targetProgress);
    }
    if (itemReward) {
      const distance = Math.abs(s.x - target.x) + Math.abs(s.y - target.y);
      return (reached(s) ? -100_000 : 0) - (landmark(s, gearKing) ? 4000 : 0)
        + Math.max(0, 20 - s.money) * 140 + distance * 35 + lostHp(s) * 0.25
        - Math.min(2100, s.hp) * 0.65 - 90 * s.shoes - 40 * (s.ky + s.kb + s.kr)
        - Math.min(20, s.def) * 155 - Math.min(20, s.atk) * 130;
    }
    if (options.heuristic === "coin" || (late && !hasCoin(s))) {
      const attack = Math.min(17, s.atk) - 10;
      const defense = Math.min(16, s.def) - 10;
      const moreStats = Math.max(0, s.atk - 17) + Math.max(0, s.def - 16);
      return -360 * attack - 480 * defense - 200 * moreStats
        - (landmark(s, yellowKing) ? 4200 : 0) - (hasCoin(s) ? 5000 : 0)
        - (landmark(s, redKing) ? 450 : 0) - (landmark(s, blackKing) ? 500 : 0)
        + lostHp(s) * 0.6 + s.huoshan * 85 - Math.min(2600, s.hp) * 0.19
        - Math.min(45, s.money) * 20 - 50 * Math.min(2, s.shoes)
        - 25 * (Math.min(s.ky, 2) + Math.min(s.kb, 2) + Math.min(s.kr, 2));
    }
    if (late) {
      const lowHp = Math.max(0, 950 - s.hp);
      const consumedWater = superIdx != null && bit(s.taken, superIdx);
      return -(s.atk + s.def) * 800 - Math.min(s.atk, s.def) * 130
        + lostHp(s) * 0.45 + lowHp * 1.3 - Math.min(s.money, 80) * 33
        + s.huoshan * 135 - 60 * s.shoes + (consumedWater ? 3600 : 0)
        - (landmark(s, blackKing) ? 850 : 0) - (landmark(s, redKing) ? 850 : 0);
    }
    if (options.heuristic === "boss") return -bossFinalHp(s, bossEnemy, load) - s.hp * 1e-3;
    // The access scores are exploratory. Their approximate graph is never a pruning rule.
    // access2：在 access 的基础上把“离最近的宝石摊位还差几双鞋/几把钥匙”变成梯度。
    // 距离来自区块图的 Pareto 前沿（qiyue_access.mjs 的同一套算法），只当启发式用，不参与判定。
    if (options.heuristic === "access2" && jewelCost) {
      const here = world.regionOf[(s.y ?? 0) * world.W + (s.x ?? 0)];
      const dist = here >= 0 && jewelCost[here] != null ? jewelCost[here] : 99;
      let visited = 0, m = s.regionMask || 0n;
      while (m) { if (m & 1n) visited++; m >>= 1n; }
      return -visited * 1e8 + dist * 1e7 - (s.shoes || 0) * 1e5 - ((s.ky || 0) + (s.kb || 0) + (s.kr || 0)) * 1e4
        - (s.atk - 10) * 50 - (s.def - 10) * 50 + Math.max(0, 400 - s.hp) * 10 - s.depth * 0.01;
    }
    if (options.heuristic === "access") {
      let visited = 0, m = s.regionMask || 0n;
      while (m) { if (m & 1n) visited++; m >>= 1n; }
      const keys = (s.ky || 0) + (s.kb || 0) + (s.kr || 0);
      return -visited * 1e8 - (s.shoes || 0) * 1e5 - keys * 1e4
        - (s.atk - 10) * 50 - (s.def - 10) * 50 + Math.max(0, 400 - s.hp) * 10 - s.depth * 0.01;
    }
    // 实测（2026-11-28 第二轮）：E300 hp 18313 / atk 28 / def 26。
    //   atk 26 → 打不动；atk 27 → 1 伤/回合 × 18313 回合 = 18312 伤害；
    //   def 26 → 2 伤/回合（36624 伤害，必死）；def 27 → 1 伤/回合。
    // 所以门槛是 atk 27 / def 27 / HP > 18312，而 HP 只能靠“先把药水全喝了、最后再拿圣水（hp*=2）”。
    const atkNeed = 27, defNeed = 27;
    const progress = (Math.min(s.atk, atkNeed) - 10) * 1000 + (Math.min(s.def, defNeed) - 10) * 1000;
    // 只保一个“别把自己玩死”的血线；终局血量靠药水 + 圣水，不靠中途攒血。
    const hpFloor = 1200;
    const hpGap = Math.max(0, hpFloor - s.hp);
    // 金币按“能买到的最贵一步”封顶：再多的钱也超过不了 20 金的剑/盾
    const moneyUseful = Math.min(s.money, 20);
    // 字典序：先攻防进度，再血线，再血量，最后金币。之前用线性加权，
    // 结果“攒 30 金、血量 1”压过了“买掉宝石、血量 3000”，搜索自己把自己饿死。
    // huoshan 是全局敌人：每 5 次计数 +1 级，领域范围与每格伤害一起涨，走过的每一步都更贵。
    // 同样的攻防，huoshan 更低的路线一定更好，所以显式扣分（否则搜索会先花掉计数事件再想走路）。
    const volcanoCost = (s.huoshan || 0) * 3e5;
    // 堆取最小值，所以“坏”必须是正项、“好”必须是负项。
    // 之前 volcanoCost / hpGap 写成了负项，等于优先取“火山更高、血更少”的状态——排序符号反了。
    const toGo = (atkNeed - Math.min(s.atk, atkNeed)) * 1000 + (defNeed - Math.min(s.def, defNeed)) * 1000;
    return toGo * 1e6 + volcanoCost + hpGap * 1e4 - s.hp * 10 - moneyUseful * 100 - s.depth * 0.01;
  };
  let best = null;
  let goal = null;
  const rank = (s, budget) => prio(s, budget) + (options.adjustPriority?.(s, budget, world) ?? 0);
  const startBudget = bounds && volcanoBudget(start, bounds);
  let bestPriority = rank(start, startBudget);
  let pops = 0;
  const log = [];
  const counters = { stallOffered: 0, stallPushed: 0, enemyOffered: 0, itemOffered: 0, doorOffered: 0,
    pushed: 0, expanded: 0, prunedByBound: 0, prunedBeforeQueue: 0 };
  const floorHp = options.hpFloor ?? 0;
  const groupKey = (state) => {
    if (beamPerStat === Infinity) return undefined;
    const hpTier = Math.min(6, Math.floor(Math.log2(Math.max(1, state.hp) / 64)));
    return [state.atk, state.def, hpTier, Number(hasCoin(state))].join(":");
  };
  const enqueue = (state, priority, key) => {
    if (!pending) return heap.push(state, priority, groupKey(state));
    const entry = heap.push(state, priority, groupKey(state), (removed) => {
      const queued = pending.get(key);
      if (!queued) return;
      queued.delete(removed);
      if (!queued.size) pending.delete(key);
    });
    if (!entry) return null;
    const queued = pending.get(key) ?? new Set();
    queued.add(entry);
    pending.set(key, queued);
    return entry;
  };
  const pushIf = (nx) => {
    if (nx.hp < floorHp) return;
    const key = pending ? stateKey(nx) : undefined;
    if (pending && (store.get(key)?.some((s) => dominates(s, nx))
        || [...(pending.get(key) ?? [])].some((e) => dominates(e.value, nx)))) {
      counters.prunedBeforeQueue++;
      return;
    }
    const budget = bounds && volcanoBudget(nx, bounds);
    const minScore = Math.max(best?.hp ?? 1, options.minScore ?? 1);
    if (bounds && (budget ? budget.margin < minScore : !aliveUpperBound(nx, bounds))) {
      counters.prunedByBound++;
      return;
    }
    const value = rank(nx, budget);
    if (value < bestPriority) { bestPriority = value; bestSeen = nx; }
    const entry = enqueue(nx, value, key);
    if (pending && entry) {
      for (const other of pending.get(key)) {
        if (entry !== other && dominates(nx, other.value)) {
          heap.remove(other);
          counters.prunedBeforeQueue++;
        }
      }
    }
  };
  enqueue(start, bestPriority, pending ? stateKey(start) : undefined);
  while (heap.size && pops < maxPops) {
    const cur = heap.pop();
    pops++;
    if (cur.hp >= (options.goalHp ?? 1) && (options.acceptMilestone
      ? options.acceptMilestone(cur, world) : reached(cur))) { goal = cur; break; }
    if (pops % 2000 === 0) log.push({ pops, heap: heap.size, states: store.size, best: best ? best.hp : null,
      hp: cur.hp, atk: cur.atk, def: cur.def, money: cur.money, cishu: cur.cishu, huoshan: cur.huoshan });
    const k = stateKey(cur);
    const list = store.get(k);
    if (list && list.some((o) => dominates(o, cur))) continue;
    const kept = (list || []).filter((o) => !dominates(cur, o));
    kept.push(cur);
    store.set(k, kept);
    counters.expanded++;
    for (const a of expandQiyue(world, cur)) {
      if (options.allowAction && !options.allowAction(cur, a, world)) continue;
      if (a.kind === "stall") counters.stallOffered++;
      else if (a.kind === "enemy") counters.enemyOffered++;
      else if (a.kind === "item") counters.itemOffered++;
      else if (a.kind === "door") counters.doorOffered++;
      const r = applyQiyueAction(world, load, cur, a, { bossIdx });
      if (!r.state) {
        if (r.reject && r.reject !== "skip") unsupported.set(a.id || a.kind, r.reject);
        continue;
      }
      if (r.boss) {
        if (!best || r.state.hp > best.hp) { best = r.state; log.push({ boss: r.state.hp }); }
        if (best.hp >= (options.stopScore ?? Infinity)) break;
        continue;
      }
      if (a.kind === "stall") counters.stallPushed++;
      counters.pushed++;
      pushIf(r.state);
    }
    if (best && best.hp >= (options.stopScore ?? Infinity)) break;
  }
  counters.prunedByBeam = heap.dropped;
  return { best, goal, bestPartial: bestSeen, pops, heapSize: heap.size, states: store.size, log, counters,
    unsupported: [...unsupported.entries()].map(([id, reason]) => ({ id, reason })) };
}

export function reconstructQiyue(state) {
  const chain = [];
  let cur = state;
  while (cur) {
    if (cur.via) chain.push({ kind: cur.via.kind, id: cur.via.id, at: [cur.via.x, cur.via.y],
      cost: cur.via.cost, damage: cur.via.damage ?? 0, boss: !!cur.via.boss,
      price: cur.via.price, reward: cur.via.reward, stage: cur.via.stage,
      option: cur.via.option, exitOption: cur.via.exitOption, gain: cur.via.gain, label: cur.via.label,
      gentle: cur.via.gentle, jumps: cur.via.jumps ?? 0,
      dirName: ALL_DIRS[cur.via.dir ?? 0], path: cur.via.path,
      after: { x: cur.x, y: cur.y, hp: cur.hp, atk: cur.atk, def: cur.def, money: cur.money,
        cishu: cur.cishu, huoshan: cur.huoshan, ky: cur.ky, kb: cur.kb, kr: cur.kr,
        shoes: cur.shoes, fly: cur.fly, coin: !!cur.constants?.coin } });
    cur = cur.parent;
  }
  return chain.reverse();
}
