// 七月火山的第二步：把 (cishu, huoshan) 和领域步进代价接进“动作级”搜索。
//
// 层序（见 docs/research/ds-mota-search-sop.md）：
//   1. 移动图：节点 = (格, 朝向)。每踏进一格按当前 huoshan 扣领域伤害（libs checkBlock）；
//      站在箭头上只能顺着箭头走；“转身”只在目标格不可走时成立（不消耗、不移动、不计数）。
//   2. 动作：Dijkstra 给出“站到哪儿、朝哪儿”之后，再执行 打怪 / 开门 / 捡道具 / 买跳跃靴 / 打 boss。
//      跳跃靴是“面向两格、落点完全没有图块”，实测不计数也不结算领域伤害。
//   3. 状态：位置 + 已拿道具/已杀怪/已开门位掩码 + cishu + huoshan + HP/攻/防/金/钥匙/跳跃靴。
//   4. 剪枝：同一 (位置, 掩码, cishu, huoshan) 下保留资源支配的状态；best-first 用“现在打 boss 的终局 HP”排序。
// 未建模的脚本（man / coin / blueJewel / specialDoor）不进动作集，只作为缺口统计。
import { battleDamage, keyOfDoor, zoneDamageMap } from "./qiyue.mjs";
import { aliveUpperBound, makeBounds } from "./qiyue-bounds.mjs";
import { accessFronts, buildAccessGraph } from "./qiyue-regions.mjs";

const ALL_DIRS = ["up", "down", "left", "right"];
const DELTA = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

const arrowDirOf = (c) => {
  if (!c || !c.cannotOut) return null;
  const free = ALL_DIRS.filter((d) => !c.cannotOut.includes(d));
  return free.length === 1 ? free[0] : null;
};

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

  return { load, W, H, itemIds, enemyIds, doorIds, stallIds, scriptDoorIds, opensByEnemy, stallByCell,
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
  if (arrowDirOf(c)) return true;
  if (world.itemIds.has(i)) return true;   // 道具格可以踩（但只能当“最后一步”，见 moveCosts 的 terminal）
  return true;
}

// Dijkstra over (格, 朝向)。返回 cost 数组和查询函数。
export function moveCosts(world, state, opts = {}) {
  // opts.noJumps：只算“完全不跳”的走法。用来在鞋子不够时提供一条“多花血、不花鞋”的备选路径
  // （review 2026-11-28 反例：只有 1 双鞋时，跳跃路线被整体丢弃，连走路的备选都没了）。
  const allowJumps = opts.noJumps ? false : true;
  const maxJumps = allowJumps ? Math.max(0, state.shoes ?? 0) : 0;
  // zoneScale=0 是“反事实探针”：把领域伤害关掉，用来分辨“够不到”和“扛不住”哪个是瓶颈。
  const zoneScale = world.zoneScale ?? 1;
  const zone = zoneScale === 0 ? EMPTY_ZONE : zoneAt(world, state.huoshan);
  const N = world.W * world.H * 4;
  const stride = maxJumps + 1;
  const labelCount = N * stride;
  const labelCost = new Float64Array(labelCount).fill(Infinity);
  const labelFrom = new Int32Array(labelCount).fill(-1);
  const labelTerminal = new Uint8Array(labelCount);
  const cost = new Float64Array(N).fill(Infinity);
  // 没捡过的道具格是“终点”：可以踩上去（这就是捡道具），但不能当路过格——
  // 否则路径会顺手把道具捡了，计数 / huoshan 就和模型对不上（实测 qiyue-exec-20261128-c 第 13 个动作）。
  const jumps = new Int32Array(N).fill(Infinity);
  const from = new Int32Array(N).fill(-1);
  const keyOf = (x, y, d) => (y * world.W + x) * 4 + d;
  const labelKeyOf = (nodeKey, jumpCount) => nodeKey * stride + jumpCount;
  const nodeKeyOf = (labelKey) => Math.floor(labelKey / stride);
  const jumpCountOf = (labelKey) => labelKey % stride;
  const start = keyOf(state.x, state.y, state.dir ?? 0);
  const startLabel = labelKeyOf(start, 0);
  labelCost[startLabel] = 0;
  cost[start] = 0;
  jumps[start] = 0;
  const heap = [startLabel];
  // 先按领域伤害代价、再按跳跃次数（跳跃靴是消耗品，必须计价）
  const less = (a, b) => (labelCost[a] < labelCost[b]) ||
    (labelCost[a] === labelCost[b] && jumpCountOf(a) < jumpCountOf(b));
  const push = (v) => { heap.push(v); let i = heap.length - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (!less(heap[i], heap[p])) break; [heap[i], heap[p]] = [heap[p], heap[i]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop();
    if (heap.length) { heap[0] = last; let i = 0;
      for (;;) { const l = 2 * i + 1, r = l + 1; let m = i;
        if (l < heap.length && less(heap[l], heap[m])) m = l;
        if (r < heap.length && less(heap[r], heap[m])) m = r;
        if (m === i) break; [heap[i], heap[m]] = [heap[m], heap[i]]; i = m; } }
    return top; };
  while (heap.length) {
    const cur = pop();
    if (labelTerminal[cur]) continue;                             // 道具格只落脚，不穿越
    const node = nodeKeyOf(cur);
    const usedJumps = jumpCountOf(cur);
    const d = node & 3, cell = node >> 2;
    const x = cell % world.W, y = (cell / world.W) | 0;
    const here = cellAt(world, x, y);
    const base = labelCost[cur];
    const arrowHere = arrowDirOf(here);
    for (let di = 0; di < 4; di++) {
      const name = ALL_DIRS[di];
      if (arrowHere && arrowHere !== name) continue;             // 站在箭头上只能顺着箭头走
      const [dx, dy] = DELTA[name];
      const nx = x + dx, ny = y + dy;
      const canWalk = walkable(world, state, nx, ny);
      if (canWalk) {
        const t = cellAt(world, nx, ny);
        const arrowIn = arrowDirOf(t);
        if (arrowIn && arrowIn !== name) continue;                // 逆着箭头进不去
        // 领域伤害按 0 截断：huoshan 很低而 range 很大时公式会给出负值（引擎里等于回血），
        // 负权会让 Dijkstra 进入无限松弛——这里只把领域当“不花血”，不当回血来源。
        const stepCost = Math.max(0, (zone.get(nx + "," + ny) || 0)) * zoneScale;
        const nc = base + stepCost;
        if (nc < state.hp) {
          const k = keyOf(nx, ny, di);
          const nextLabel = labelKeyOf(k, usedJumps);
          const itemHere = world.itemIds.has(ny * world.W + nx) && !bit(state.taken, world.itemIds.get(ny * world.W + nx));
          if (nc < labelCost[nextLabel]) {
            labelCost[nextLabel] = nc;
            labelFrom[nextLabel] = cur;
            labelTerminal[nextLabel] = itemHere ? 1 : 0;
            if (nc < cost[k] || (nc === cost[k] && usedJumps < jumps[k])) {
              cost[k] = nc;
              jumps[k] = usedJumps;
              from[k] = cur;
            }
            push(nextLabel);
          }
        }
      }
      // 跳跃：中间格不可走（否则直接走就行），落点必须完全没有图块。
      // 实测（qiyue-exec-20261128-d 第 73 键）：跨过钥匙门时会把门顺手开掉——消耗对应钥匙并计一次开门。
      // 所以中间是钥匙门时，必须真的握着那把钥匙才允许跳。
      if (allowJumps && state.shoes > 0 && !canWalk) {
        const midCell = ny * world.W + nx;
        const midDoorBit = world.doorIds.get(midCell);
        const midDoor = midDoorBit != null && !bit(state.opened, midDoorBit) ? cellAt(world, nx, ny) : null;
        // 实测（同一份录像第 105 键）：没钥匙也能跳过去，只是门不会被开。所以这里不拦。
        const lx = x + 2 * dx, ly = y + 2 * dy;
        const landing = cellAt(world, lx, ly);
        if (landing && !landing.id && usedJumps < maxJumps) {
          const k = keyOf(lx, ly, di);
          const nextJumps = usedJumps + 1;
          const nextLabel = labelKeyOf(k, nextJumps);
          const nc = base;
          if (nc < labelCost[nextLabel]) {
            labelCost[nextLabel] = nc;
            labelFrom[nextLabel] = cur;
            if (nc < cost[k] || (nc === cost[k] && nextJumps < jumps[k])) {
              cost[k] = nc;
              jumps[k] = nextJumps;
              from[k] = cur;
            }
            push(nextLabel);
          }
        }
      }
    }
  }
  return { cost, jumps, from, keyOf, labelKeyOf, nodeKeyOf, jumpCountOf,
    labelCost, labelFrom, startLabel, maxJumps, startDir: state.dir ?? 0 };
}

// 走到某格的最小代价（朝向不重要：交互键自己会把勇士转向目标）
const arriveAt = (mc, world, state, x, y, { standOk = true, mcNoJump = null, shoes = Infinity } = {}) => {
  // 站位格不能是“还没捡的道具格”：站上去就等于把它捡了，模型还没走那个动作。
  const cellIdx = y * world.W + x;
  if (standOk && world.itemIds.has(cellIdx) && !bit(state.taken, world.itemIds.get(cellIdx))) return null;
  let best = null;
  const consider = (src, srcName) => {
    for (let d = 0; d < 4; d++) {
      const k = src.keyOf(x, y, d);
      for (let j = 0; j <= src.maxJumps && j <= shoes; j++) {
        const labelKey = src.labelKeyOf(k, j);
        const c = src.labelCost[labelKey];
        if (!Number.isFinite(c)) continue;
        if (!best || c < best.cost || (c === best.cost && j < best.jumps)) {
          best = { cost: c, dir: d, key: k, labelKey, jumps: j, mc: src, via: srcName };
        }
      }
    }
  };
  consider(mc, "jump");
  if (mcNoJump) consider(mcNoJump, "walk");
  return best;
};

const bestFacing = (mc, world, state, sx, sy, x, y, extra = {}) => {
  const best = arriveAt(mc, world, state, x, y, { standOk: false, ...extra });
  if (!best) return null;
  const built = pathTo(best.mc, world, best.mc.startLabel, best.labelKey);
  return { ...best, path: built.steps, jumps: built.jumps, jumpMids: built.jumpMids };
};

// 站到目标格的某一侧并按该方向键交互（打怪/开门/买摊位）
const bestApproach = (mc, world, state, sx, sy, tx, ty, extra = {}) => {
  let best = null;
  for (let d = 0; d < 4; d++) {
    const name = ALL_DIRS[d];
    const [dx, dy] = DELTA[name];
    const px = tx - dx, py = ty - dy;
    const arr = arriveAt(mc, world, state, px, py, extra);
    if (!arr) continue;
    if (!best || arr.cost < best.cost || (arr.cost === best.cost && arr.jumps < best.jumps)) {
      best = { cost: arr.cost, dir: d, key: arr.key, labelKey: arr.labelKey, jumps: arr.jumps,
        standX: px, standY: py, mc: arr.mc };
    }
  }
  if (!best) return null;
  const built = pathTo(best.mc, world, best.mc.startLabel, best.labelKey);
  return { ...best, path: built.steps, jumps: built.jumps, jumpMids: built.jumpMids };
};

// 把 (格, 朝向) 的前驱链还原成按键序列：相邻格=走一步；隔两格=跳跃；同格换朝向=转身。
function pathTo(mc, world, startKey, endKey) {
  const out = [];
  const jumpMids = [];
  let jumpCount = 0;
  let k = endKey;
  let guard = 0;
  while (k !== startKey && k >= 0 && guard++ < 4096) {
    const prev = mc.labelFrom[k];
    if (prev < 0) break;
    const node = mc.nodeKeyOf(k), prevNode = mc.nodeKeyOf(prev);
    const cell = node >> 2, pcell = prevNode >> 2;
    const dir = ALL_DIRS[node & 3];
    if (pcell === cell) out.push({ dir, turn: true });
    else {
      const cx = cell % world.W, cy = (cell / world.W) | 0;
      const px = pcell % world.W, py = (pcell / world.W) | 0;
      const isJump = Math.abs(cx - px) + Math.abs(cy - py) === 2;
      if (isJump) { jumpCount++; jumpMids.push(((cy + py) >> 1) * world.W + ((cx + px) >> 1)); }
      out.push({ dir, jump: isJump });
    }
    k = prev;
  }
  return { steps: out.reverse(), jumps: jumpCount, jumpMids: jumpMids.reverse() };
}

export function expandQiyue(world, state) {
  const mc = moveCosts(world, state);
  // 同一状态下再算一份“绝不跳”的走法：两条路径（血多/鞋多）互相取舍，不能只剩一条。
  const mcNJ = moveCosts(world, state, { noJumps: true });
  const extra = { mcNoJump: mcNJ, shoes: state.shoes ?? 0 };
  const out = [];
  for (let i = 0; i < world.load.cells.length; i++) {
    const c = world.load.cells[i];
    if (!c.id) continue;
    const x = c.x, y = c.y;
    if (world.itemIds.has(i) && !bit(state.taken, world.itemIds.get(i))) {
      const st = bestFacing(mc, world, state, state.x, state.y, x, y, extra);
      if (st) out.push({ kind: "item", cell: i, x, y, id: c.id, cost: st.cost, dir: st.dir, path: st.path, jumps: st.jumps, jumpMids: st.jumpMids,
        bit: world.itemIds.get(i) });
      continue;
    }
    if (world.stallIds.has(i) && !bit(state.closed, world.stallIds.get(i))) {
      const stall = world.stallByCell.get(i);
      const stage = bit(state.stage, stall.bit) ? 1 : 0;
      const price = stage === 0 ? stall.price1 : stall.price2;
      const st = bestApproach(mc, world, state, state.x, state.y, x, y, extra);
      if (st && price != null && state.money >= price) {
        out.push({ kind: "stall", cell: i, x, y, id: c.id, cost: st.cost, dir: st.dir, path: st.path,
          stand: [st.standX, st.standY], jumps: st.jumps, jumpMids: st.jumpMids, bit: stall.bit,
          stage, price, reward: stall.reward, closes: stage === 1 || stall.closesAfterFirst });
      }
      continue;
    }
    if (world.enemyIds.has(i) && !bit(state.killed, world.enemyIds.get(i))) {
      const st = bestApproach(mc, world, state, state.x, state.y, x, y, extra);
      if (st) out.push({ kind: "enemy", cell: i, x, y, id: c.enemyId || c.id, cost: st.cost, dir: st.dir,
        path: st.path, jumps: st.jumps, jumpMids: st.jumpMids, bit: world.enemyIds.get(i), stand: [st.standX, st.standY] });
      continue;
    }
    if (world.merchantByCell.has(i)) {
      // 商人（老人）：按一次键出选项，选完会自动 revisit，可以反复买。只有钱够的选项才是合法动作。
      const m = world.merchantByCell.get(i);
      const st = bestApproach(mc, world, state, state.x, state.y, x, y, extra);
      if (st) {
        for (const [oi, o] of m.options.entries()) {
          if (state.money < o.price) continue;
          out.push({ kind: "merchant", cell: i, x, y, id: c.id, option: oi, label: o.label, price: o.price,
            gain: o.gain, cost: st.cost, dir: st.dir, path: st.path, stand: [st.standX, st.standY],
            jumps: st.jumps, jumpMids: st.jumpMids });
        }
      }
      continue;
    }
    if (world.doorIds.has(i) && !bit(state.opened, world.doorIds.get(i))) {
      const st = bestApproach(mc, world, state, state.x, state.y, x, y, extra);
      if (st) out.push({ kind: "door", cell: i, x, y, id: c.id, key: keyOfDoor(c.id), cost: st.cost, dir: st.dir,
        path: st.path, jumps: st.jumps, jumpMids: st.jumpMids, bit: world.doorIds.get(i), stand: [st.standX, st.standY] });
    }
  }
  return out;
}

export const stateKey = (s) =>
  `${s.x},${s.y},${s.dir}|${s.taken}|${s.killed}|${s.opened}|${s.stage}|${s.closed}|${s.gates}|${s.regionMask}|${s.cishu}|${s.huoshan}|${s.mdef}`;

const dominates = (a, b) =>
  a.hp >= b.hp && a.atk >= b.atk && a.def >= b.def && a.mdef >= b.mdef &&
  a.money >= b.money && a.shoes >= b.shoes &&
  a.ky >= b.ky && a.kb >= b.kb && a.kr >= b.kr;

export function initialState(load) {
  const k = load.initial.keys || {};
  return {
    x: load.initial.loc.x, y: load.initial.loc.y, dir: 0,
    hp: load.initial.hp, atk: load.initial.atk, def: load.initial.def, mdef: load.initial.mdef || 0,
    constants: { ...(load.initial.constants || {}) },
    money: load.initial.money, ky: k.yellowKey || 0, kb: k.blueKey || 0, kr: k.redKey || 0,
    shoes: (load.initial.tools || {}).jumpShoes || 0,
    cishu: 0, huoshan: 0, taken: 0n, killed: 0n, opened: 0n, stage: 0n, closed: 0n, gates: 0n, regionMask: 0n,
    depth: 0, parent: null, via: null,
  };
}

const withCountN = (s, n) => {
  let cishu = s.cishu + n, huoshan = s.huoshan;
  while (cishu >= 5) { cishu -= 5; huoshan += 1; }
  return { cishu, huoshan };
};
const withCount = (s) => withCountN(s, 1);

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
  else if (eff.kind === "constant") return;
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
  if (a.cost >= cur.hp) return { reject: "cost exceeds hp" };
  if (cur.hp - a.cost < floorHp) return { reject: "below hp floor" };
  const jumpsNeeded = a.jumps || 0;
  if (jumpsNeeded > cur.shoes) return { reject: "not enough jumpShoes" };

  // 跳跃跨过的钥匙门：手握钥匙才会被顺手开掉（没钥匙照跳，门留着）
  const crossed = [];
  for (const mid of a.jumpMids || []) {
    const bitIdx = world.doorIds.get(mid);
    if (bitIdx == null || bit(cur.opened, bitIdx)) continue;
    crossed.push({ bit: bitIdx, key: keyOfDoor(load.cells[mid].id) });
  }
  const avail = { yellowKey: cur.ky || 0, blueKey: cur.kb || 0, redKey: cur.kr || 0 };
  const openedNow = [];
  for (const c2 of crossed) {
    if (c2.key && avail[c2.key] > 0) { avail[c2.key] -= 1; openedNow.push(c2); }
  }
  const applyCrossed = (nx, extraCounts = 0) => {
    for (const c2 of openedNow) {
      nx.opened = setBit(nx.opened, c2.bit);
      if (c2.key === "yellowKey") nx.ky -= 1;
      else if (c2.key === "blueKey") nx.kb -= 1;
      else if (c2.key === "redKey") nx.kr -= 1;
    }
    Object.assign(nx, withCountN(nx, 1 + openedNow.length + extraCounts));
    return nx;
  };

  const markRegion = (nx) => {
    const idx = (nx.y ?? cur.y) * world.W + (nx.x ?? cur.x);
    const reg = world.regionOf[idx];
    if (reg >= 0) nx.regionMask = setBit(cur.regionMask, reg);
    return nx;
  };
  if (a.kind === "item") {
    const eff = itemEffectOf(load, a.id);
    if (!eff) return { reject: "no static item effect" };
    const nx = { ...cur, hp: cur.hp - a.cost, shoes: cur.shoes - jumpsNeeded, x: a.x, y: a.y, dir: a.dir,
      taken: setBit(cur.taken, a.bit), constants: { ...(cur.constants || {}) },
      depth: cur.depth + 1, parent: cur, via: { ...a } };
    applyEffect(nx, eff);
    if (eff.kind === "constant") nx.constants[eff.id] = (nx.constants[eff.id] || 0) + 1;
    applyCrossed(nx);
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
    applyCrossed(nx);
    return { state: markRegion(nx) };
  }
  if (a.kind === "merchant") {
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
    // 商人本身不是计数事件：只有“买到钥匙”这一下（afterGetItem）算 1 次；顺手跨过的门照常各算 1 次。
    for (const c2 of openedNow) {
      nx.opened = setBit(nx.opened, c2.bit);
      if (c2.key === "yellowKey") nx.ky -= 1;
      else if (c2.key === "blueKey") nx.kb -= 1;
      else if (c2.key === "redKey") nx.kr -= 1;
    }
    if (openedNow.length || a.gain.kind === "item") {
      Object.assign(nx, withCountN(nx, openedNow.length + (a.gain.kind === "item" ? 1 : 0)));
    }
    return { state: markRegion(nx) };
  }
  if (a.kind === "door") {
    const have = a.key === "yellowKey" ? cur.ky : a.key === "blueKey" ? cur.kb : a.key === "redKey" ? cur.kr : 0;
    if ((have || 0) <= 0) return { reject: "no key" };
    const nx = { ...cur, hp: cur.hp - a.cost, shoes: cur.shoes - jumpsNeeded, opened: setBit(cur.opened, a.bit),
      x: a.stand ? a.stand[0] : cur.x, y: a.stand ? a.stand[1] : cur.y, dir: a.dir,
      depth: cur.depth + 1, parent: cur, via: { ...a } };
    if (a.key === "yellowKey") nx.ky -= 1; else if (a.key === "blueKey") nx.kb -= 1; else if (a.key === "redKey") nx.kr -= 1;
    applyCrossed(nx);
    return { state: markRegion(nx) };
  }
  if (a.kind === "enemy") {
    const enemy = load.enemys[a.id];
    const dmg = battleDamage(enemy, { hp: cur.hp - a.cost, atk: cur.atk, def: cur.def, mdef: cur.mdef,
      items: { coin: cur.constants?.coin ? 1 : 0 } }, load.values);
    // 反事实模式（ignoreDamage）下，战斗伤害本来就是 0，所以也不能用“会打死我”当拒绝理由，
    // 否则“无限血”实验仍然会被真实伤害挡住（review 2026-11-28 指出）。
    const battleCost = world.ignoreDamage ? 0 : (dmg ? dmg.damage : Infinity);
    if (!dmg || a.cost + battleCost >= cur.hp) return { reject: "cannot win" };
    const hasCoin = world.coinBit != null && bit(cur.taken, world.coinBit);
    const earned = (Number(enemy.money) || 0) * (hasCoin ? 2 : 1);
    const nx = { ...cur, hp: cur.hp - a.cost - battleCost, money: cur.money + earned,
      shoes: cur.shoes - jumpsNeeded,
      x: a.stand ? a.stand[0] : cur.x, y: a.stand ? a.stand[1] : cur.y, dir: a.dir,
      killed: setBit(cur.killed, a.bit), depth: cur.depth + 1, parent: cur,
      via: { ...a, damage: battleCost, boss: a.cell === bossIdx } };
    // 君王怪死后 afterBattle 的 openDoor 脚本：每扇 specialDoor 也是独立计数事件
    const gates = world.opensByEnemy.get(a.cell);
    if (gates) for (const g of gates) nx.gates = setBit(nx.gates, g);
    applyCrossed(nx, gates ? gates.length : 0);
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
    return v - a.cost * 0.5 - a.price * 40 + dAtk * 900 + dDef * 900;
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
  const maxPops = options.maxPops ?? 20000;
  const beam = options.beam ?? Infinity;
  const bossEnemy = load.enemys[boss.id];
  const bossIdx = boss.y * world.W + boss.x;
  const store = new Map();
  const heap = [];
  const unsupported = new Map();
  const start = { ...initialState(load) };
  start.regionMask = start.regionMask || (world.startRegion >= 0 ? (1n << BigInt(world.startRegion)) : 0n);
  // 上界剪枝：攻防上限不够 27、或血量上限连 boss 的下界伤害（18312）都不到的状态，永远赢不了。
  const bounds = options.bounds === false ? null : makeBounds(load, world, load.enemys[boss.id]);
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
  const boundAlive = (s) => !bounds || aliveUpperBound(s, bounds);
  // “最好的状态”按“曾经进过堆的”算，不能只看 popped：
  // beam 截断会让好状态留在堆里没被弹出，否则同一配置换个预算就会报出更差的结果。
  let bestSeen = start;
  heap.push(start);
  // 本塔的 boss（E300）要 atk>=27 才破防、def>=27 才把伤害压到 1/回合，
  // 所以“终局 HP”在前期恒为 -1e9、没有梯度；用攻防进度 + 血线 + 金币当启发式。详见
  // docs/dev/active/2026-11-28_qiyue-win-condition.md。
  const prio = (s) => {
    if (options.heuristic === "boss") return -bossFinalHp(s, bossEnemy, load) - s.hp * 1e-3;
    // access：先追求“进过几个区块”，再看鞋子/钥匙，最后才是攻防。
    // 依据是反事实实验（docs/dev/active/2026-11-28_qiyue-counterfactual.md）：血量无限时攻也只到 13，
    // 因为 26 个摊位全在别的区块里，而起始口袋只有 2 格。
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
  let bestPartial = null;
  let pops = 0;
  const log = [];
  const counters = { stallOffered: 0, stallPushed: 0, enemyOffered: 0, itemOffered: 0, doorOffered: 0, pushed: 0, prunedByBound: 0 };
  // 分桶 beam：按 (攻,防) 分桶，每桶保留 beamPerStat 个最好的状态。
  // 单一 beam 会被同一档属性的大量“血厚/钱多”变体占满，攻防就永远推进不了
  // （2026-11-28 第三轮四次实验都是这么撞墙的）。
  const beamPerStat = options.beamPerStat ?? Infinity;
  const floorHp = options.hpFloor ?? 0;
  // 血量地板必须是“结果侧”的不变量：战斗伤害不在 a.cost 里，
  // 只在入口按 a.cost 判地板会漏掉“打完剩 11 血”的状态。
  const pushIf = (nx) => {
    if (nx.hp < floorHp) return;
    if (!boundAlive(nx)) { counters.prunedByBound++; return; }
    if (!bestSeen || prio(nx) < prio(bestSeen)) bestSeen = nx;
    heap.push(nx);
  };
  const trimBeam = () => {
    if (beam === Infinity && beamPerStat === Infinity) return;
    heap.sort((a, b) => prio(a) - prio(b));
    if (beamPerStat === Infinity) { if (heap.length > beam) heap.length = beam; return; }
    const perBucket = new Map();
    const kept = [];
    for (const s of heap) {
      if (kept.length >= beam) break;
      // 分桶再按血量档（64→128→…→4096+）：只按攻防分桶时，同档里“血厚”的路线会被“血薄但同攻防”的挤掉，
      // 而本塔真正的死因就是血量撑不到后期（见 docs/dev/active/2026-11-28_qiyue-sweep-macro.md）。
      const hpTier = Math.min(6, Math.floor(Math.log2(Math.max(1, s.hp) / 64)));
      const bucket = s.atk + ":" + s.def + ":" + hpTier;
      const n = perBucket.get(bucket) || 0;
      if (n >= beamPerStat) continue;
      perBucket.set(bucket, n + 1);
      kept.push(s);
    }
    heap.length = 0;
    heap.push(...kept);
  };
  while (heap.length && pops < maxPops) {
    trimBeam();
    const cur = heap.shift();
    pops++;
    if (!bestPartial || prio(cur) < prio(bestPartial)) bestPartial = cur;
    if (pops % 2000 === 0) log.push({ pops, heap: heap.length, states: store.size, best: best ? best.hp : null,
      hp: cur.hp, atk: cur.atk, def: cur.def, money: cur.money, cishu: cur.cishu, huoshan: cur.huoshan });
    const k = stateKey(cur);
    const list = store.get(k);
    if (list && list.some((o) => dominates(o, cur))) continue;
    const kept = (list || []).filter((o) => !dominates(cur, o));
    kept.push(cur);
    store.set(k, kept);
    for (const a of expandQiyue(world, cur)) {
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
        continue;
      }
      counters.pushed++;
      pushIf(r.state);
    }
  }
  return { best, bestPartial: bestSeen, pops, heapSize: heap.length, states: store.size, log, counters,
    unsupported: [...unsupported.entries()].map(([id, reason]) => ({ id, reason })) };
}

export function reconstructQiyue(state) {
  const chain = [];
  let cur = state;
  while (cur) {
    if (cur.via) chain.push({ kind: cur.via.kind, id: cur.via.id, at: [cur.via.x, cur.via.y],
      cost: cur.via.cost, damage: cur.via.damage ?? 0, boss: !!cur.via.boss,
      price: cur.via.price, reward: cur.via.reward, stage: cur.via.stage,
      option: cur.via.option, gain: cur.via.gain, label: cur.via.label, jumps: cur.via.jumps ?? 0,
      dirName: ALL_DIRS[cur.via.dir ?? 0], path: cur.via.path,
      after: { x: cur.x, y: cur.y, hp: cur.hp, atk: cur.atk, def: cur.def, money: cur.money,
        cishu: cur.cishu, huoshan: cur.huoshan } });
    cur = cur.parent;
  }
  return chain.reverse();
}































































