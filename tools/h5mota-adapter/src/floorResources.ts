import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { collectOpenShopIds, loadStaticFloor, staticTileKind } from "./floorTopology.js";

interface Options {
  project: string; floor: string; startX: number; startY: number;
  maxDepth?: number; maxMasks?: number; prefixDepth?: number;
}
type Reward = { id: string; x: number; y: number; baseXp: number; baseGold: number };
type Tile = { id: string; x: number; y: number };
type Terminal = { x: number; y: number; changeFloor: boolean; shopIds: string[] };
const WALL = -2, OPEN = -1;

function integer(v: unknown, label: string, min = 0): number {
  if (typeof v !== "number" || !Number.isSafeInteger(v) || v < min)
    throw new Error(`${label} must be an integer >= ${min}, got ${v}`);
  return v;
}

// Distance to a cell under monotone single-floor rules: a walk costs one
// per live enemy cell entered. An optimal walk can be taken simple. Conversely
// a component reached after k kills contains a path crossing at most k enemies.
function distances(board: number[], neighbors: number[][], start: number) {
  const dist = Array<number>(board.length).fill(Infinity);
  const parent = Array<number>(board.length).fill(-1);
  const front = [start], back: number[] = [];
  dist[start] = 0;
  while (front.length || back.length) {
    if (!front.length) while (back.length) front.push(back.pop()!);
    const v = front.pop()!;
    for (const w of neighbors[v]!) {
      if (board[w] === WALL) continue;
      const cost = board[w]! >= 0 ? 1 : 0;
      if (dist[v]! + cost >= dist[w]!) continue;
      dist[w] = dist[v]! + cost;
      parent[w] = v;
      (cost ? back : front).push(w);
    }
  }
  function witness(v: number) {
    if (!Number.isFinite(dist[v])) return { minKills: null, enemyIndices: null };
    const enemies: number[] = [];
    for (let w = v; w >= 0; w = parent[w]!) if (board[w]! >= 0) enemies.push(board[w]!);
    return { minKills: dist[v]!, enemyIndices: enemies.reverse() };
  }
  return { dist, witness };
}

export async function analyzeFloorResources(options: Options) {
  const { floor, maps, enemys, towerId } = await loadStaticFloor(options.project, options.floor);
  const height = floor.map.length, width = floor.map[0]?.length ?? 0;
  if (!width || floor.map.some(row => row.length !== width)) throw new Error("Expected a rectangular, nonempty map");
  const sx = integer(options.startX, "start-x"), sy = integer(options.startY, "start-y");
  if (sx >= width || sy >= height) throw new Error("Start outside the map");
  const start = sy * width + sx, size = width * height;
  const maxDepth = integer(options.maxDepth ?? 6, "max-depth");
  const maxMasks = integer(options.maxMasks ?? 50000, "max-masks", 1);
  const prefixDepth = integer(options.prefixDepth ?? 0, "prefix-depth");
  if (prefixDepth > maxDepth + 1) throw new Error("prefix-depth exceeds the requested layers");
  const board = Array<number>(size).fill(WALL), neighbors: number[][] = [];
  const enemies: Reward[] = [], items: Tile[] = [], terminals: Terminal[] = [];
  const itemAt = Array<number>(size).fill(-1), bits: bigint[] = [];
  const shopsAt = new Map<number, string[]>();
  for (let c = 0; c < size; c++) {
    const x = c % width, y = Math.floor(c / width), key = `${x},${y}`;
    neighbors.push([...(x ? [c-1] : []), ...(x+1 < width ? [c+1] : []),
      ...(y ? [c-width] : []), ...(y+1 < height ? [c+width] : [])]);
    const tile = floor.map[y]![x]!, entry = maps[String(tile)], kind = staticTileKind(tile, entry);
    const shopIds = collectOpenShopIds(floor.events?.[key]), changeFloor = floor.changeFloor?.[key] != null;
    if (shopIds.length || changeFloor) {
      if (kind === "enemy" || kind === "item")
        throw new Error(`Overlapping encounter/item and terminal at ${key} needs an explicit rule`);
      terminals.push({ x, y, shopIds, changeFloor });
      if (shopIds.length) shopsAt.set(c, shopIds);
      continue; // Reaching a shop or exit is reported separately; never walk through it.
    }
    const id = entry?.id ?? String(tile);
    if (kind === "enemy") {
      const info = enemys[id], i = enemies.length;
      enemies.push({ x, y, id, baseXp: integer(info?.exp, id + ".exp"), baseGold: integer(info?.money, id + ".money") });
      board[c] = i; bits.push(1n << BigInt(i));
    } else if (kind !== "blocked") {
      board[c] = OPEN;
      if (kind === "item") { itemAt[c] = items.length; items.push({ id, x, y }); }
    }
  }
  if (board[start] !== OPEN) throw new Error("Start must be an open non-terminal cell");
  for (const key of ["baseXp", "baseGold"] as const)
    integer(enemies.reduce((s, e) => s + e[key], 0), "total " + key);
  const { dist, witness } = distances(board, neighbors, start);
  const earliestItems = items.map(it => ({ ...it, ...witness(it.y * width + it.x) }));
  const earliestTerminals = terminals.map(it => {
    const best = neighbors[it.y * width + it.x]!.reduce((a, b) => a < 0 || dist[b]! < dist[a]! ? b : a, -1);
    return { ...it, ...witness(best) };
  });
  const ids = [...new Set(items.map(it => it.id))].sort();
  const groups = items.map(it => ids.indexOf(it.id));
  const seen = new Uint32Array(size), queue = new Int32Array(size);
  let iteration = 0;
  function component(mask: bigint) {
    if (++iteration === 0x100000000) { seen.fill(0); iteration = 1; }
    const reach = ids.map(() => 0), adjacent: number[] = [], shops = new Set<string>();
    let head = 0, tail = 1;
    seen[start] = iteration; queue[0] = start;
    while (head < tail) {
      const c = queue[head++]!, item = itemAt[c]!;
      if (item >= 0) { const j = groups[item]!; reach[j] = reach[j]! + 1; }
      for (const n of neighbors[c]!) {
        if (seen[n] === iteration) continue;
        seen[n] = iteration;
        const e = board[n]!;
        if (e === WALL) {
          for (const shop of shopsAt.get(n) ?? []) shops.add(shop);
          continue;
        }
        if (e >= 0 && !(mask & bits[e]!)) adjacent.push(e);
        else queue[tail++] = n;
      }
    }
    return { reach, adjacent, shops };
  }
  const layers = [];
  const prefix = [];
  let layer = new Set([0n]), analyzed = 0;
  let stopReason: "exhausted" | "depth-limit" | "mask-limit";
  for (let depth = 0; ; depth++) {
    analyzed += layer.size;
    const next = new Set<bigint>(), capacity = maxMasks - analyzed;
    let overflow = false, canContinue = false, maxXp = -1, maxGold = -1, xpMask = 0n, goldMask = 0n;
    const copies = ids.map(() => 0);
    for (const mask of layer) {
      let xp = 0, gold = 0;
      for (const [i, foe] of enemies.entries()) if (mask & bits[i]!) { xp += foe.baseXp; gold += foe.baseGold; }
      if (xp > maxXp) { maxXp = xp; xpMask = mask; }
      if (gold > maxGold) { maxGold = gold; goldMask = mask; }
      const { reach, adjacent, shops } = component(mask);
      if (depth < prefixDepth) prefix.push({ mask: "0x"+mask.toString(16), kills: depth, baseXp: xp,
        frontier: adjacent, accessibleCopies: Object.fromEntries(ids.map((id, i) => [id, reach[i]])),
        accessibleShops: [...shops].sort() });
      for (let i = 0; i < ids.length; i++) copies[i] = Math.max(copies[i]!, reach[i]!);
      if (adjacent.length) canContinue = true;
      if (depth === maxDepth || overflow) continue;
      for (const e of adjacent) {
        const m = mask | bits[e]!;
        if (next.has(m)) continue;
        if (next.size === capacity) { overflow = true; break; }
        next.add(m);
      }
    }
    // Never publish maxima from a partial layer, even if the next layer overflowed.
    layers.push({ kills: depth, masks: layer.size, maxBaseXp: maxXp, xpWitnessMask: "0x"+xpMask.toString(16),
      maxBaseGold: maxGold, goldWitnessMask: "0x"+goldMask.toString(16),
      maxReachableCopies: Object.fromEntries(ids.map((id, i) => [id, copies[i]])) });
    if (!canContinue) { stopReason = "exhausted"; break; }
    if (depth === maxDepth) { stopReason = "depth-limit"; break; }
    if (overflow) { stopReason = "mask-limit"; break; }
    layer = next;
  }
  return { schema: "floor-resources/v1", source: { towerId, floor: floor.floorId, start: { x: sx, y: sy }, maxDepth, maxMasks, prefixDepth },
    model: { movement: "static cardinal; each enemy cleared at most once; doors and unknown tiles closed; exits and shops terminal",
      rewards: "raw enemy exp/money; no combat, multipliers, keys, callbacks, one-way rules or floor returns",
      scope: "exact for this graph only; maxima for different metrics need not share a route" },
    enemies, earliestItems, earliestTerminals,
    coverage: { masksAnalyzed: analyzed, lastCompleteDepth: layers.length - 1, stopReason }, layers,
    ...(prefixDepth ? { prefix } : {}) };
}

export async function writeFloorResources(options: Options & { out: string }) {
  const report = await analyzeFloorResources(options);
  await mkdir(dirname(options.out), { recursive: true });
  await writeFile(options.out, JSON.stringify(report, null, 2) + "\n", "utf8");
  return report;
}
