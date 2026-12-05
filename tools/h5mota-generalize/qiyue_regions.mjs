// 七月火山的区域划分报告：把地图按“现在的可走性”切成连通块，统计每块里的道具/摊位/怪，
// 以及每道门/每只怪/每个箭头把哪两块连起来。
//
// 为什么需要它：起始口袋只有 2 格，26 个摊位全在别的块里（见
// docs/dev/active/2026-11-29_qiyue-route-search.md）。搜索卡在 atk 12 / def 19 不是钱不够，
// 是够不到摊位——这份报告就是“够不到”的量化版本，也是下一步分区拆解的输入。
//
// Usage: node qiyue_regions.mjs --out target/claims/qiyue-regions-20261128-a/regions.json
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { loadQiyue } from "./lib/qiyue.mjs";
import { initialState, makeSearchWorld, walkable } from "./lib/qiyue-search.mjs";

const argv = process.argv.slice(2);
const opt = (n, d) => { const i = argv.indexOf("--" + n); return i >= 0 ? argv[i + 1] : d; };
const runtime = resolve(opt("runtime", join("target", "claims", "qiyue-counter-20261128-a", "runtime_qiyuehuoshan.json")));
const project = resolve(opt("project", join("target", "ds-work", "towers", "qiyuehuoshan")));
const outPath = resolve(opt("out", join("target", "claims", "qiyue-regions-20261128-a", "regions.json")));

const load = loadQiyue({ runtimePath: runtime, projectDir: project });
const world = makeSearchWorld(load);
const state0 = initialState(load);
const W = load.W, H = load.H, N = W * H;
const DIRS = [[0, -1], [0, 1], [-1, 0], [1, 0]];
const walk = (i) => walkable(world, state0, i % W, (i / W) | 0);

const comp = new Int32Array(N).fill(-1);
let nComp = 0;
for (let i = 0; i < N; i++) {
  if (comp[i] >= 0 || !walk(i)) continue;
  const stack = [i];
  comp[i] = nComp;
  while (stack.length) {
    const c = stack.pop();
    const cx = c % W, cy = (c / W) | 0;
    for (const [dx, dy] of DIRS) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const ni = ny * W + nx;
      if (comp[ni] >= 0 || !walk(ni)) continue;
      comp[ni] = nComp;
      stack.push(ni);
    }
  }
  nComp++;
}

const regions = Array.from({ length: nComp }, (_, i) => ({
  id: i, area: 0, cells: [], items: {}, stalls: [], enemies: [], doors: [], money: 0, hpItems: 0,
}));
for (let i = 0; i < N; i++) {
  if (comp[i] < 0) continue;
  const r = regions[comp[i]];
  const c = load.cells[i];
  r.area++;
  r.cells.push(i);
  if (c.itemId || (c.trigger === "getItem" && c.id)) r.items[c.id] = (r.items[c.id] || 0) + 1;
  if (c.cls && /^enem/.test(c.cls)) r.enemies.push(c.enemyId);

  if (c.trigger === "openDoor") r.doors.push(c.id);
}
// 每个 blocker（门/怪）把哪几块连起来
const edges = [];
for (const b of world.load.cells) void b;
for (let i = 0; i < N; i++) {
  const c = load.cells[i];
  const isBarrier = (c.trigger === "openDoor") || (c.cls && /^enem/.test(c.cls));
  if (!isBarrier) continue;
  const adj = new Set();
  const cx = i % W, cy = (i / W) | 0;
  for (const [dx, dy] of DIRS) {
    const nx = cx + dx, ny = cy + dy;
    if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
    const ci = comp[ny * W + nx];
    if (ci >= 0) adj.add(ci);
  }
  if (adj.size) edges.push({ cell: i, x: cx, y: cy, id: c.id, kind: c.trigger === "openDoor" ? "door" : "enemy",
    key: c.trigger === "openDoor" ? (c.id.replace(/Door$/, "Key")) : null, comps: [...adj].sort((a, b) => a - b) });
}
// 跳跃靴边：岩浆隔开两格时，跳跃把落点所在的块接进来（中间格不可走）
const jumps = [];
for (let i = 0; i < N; i++) {
  const ci = comp[i];
  if (ci < 0) continue;
  const cx = i % W, cy = (i / W) | 0;
  for (const [dx, dy] of DIRS) {
    const mx = cx + dx, my = cy + dy;
    const lx = cx + 2 * dx, ly = cy + 2 * dy;
    if (lx < 0 || ly < 0 || lx >= W || ly >= H) continue;
    const mi = my * W + mx, li = ly * W + lx;
    if (walk(mi)) continue;                    // 中间能走就不用跳
    if (load.cells[li].id) continue;           // 落点必须空
    const cj = comp[li];
    if (cj >= 0) jumps.push({ from: i, to: li, comps: [ci, cj].sort((a, b) => a - b) });
  }
}

// 摊位格本身不可走（触发式），所以按“邻接的连通块”归属：能站在旁边就等于够得到它
for (const [cell, stall] of world.stallByCell) {
  const cx = cell % W, cy = (cell / W) | 0;
  for (const [dx, dy] of DIRS) {
    const nx = cx + dx, ny = cy + dy;
    if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
    const ci = comp[ny * W + nx];
    if (ci >= 0) regions[ci].stalls.push(stall.reward);
  }
}

// 宽松层：把“门 / 怪 / 箭头”也当可通行（它们都能被打开或打掉），只把岩浆和实心墙留下。
// 这一层回答“如果钥匙和实力都够，地图会连成几块”，与严格层的差就是钥匙/实力解锁的东西。
const openWalk = (i) => {
  const c = load.cells[i];
  if (!c) return false;
  if (c.trigger === "openDoor") return true;
  if (c.cls && /^enem/.test(c.cls)) return true;
  return walk(i);
};
const openComp = new Int32Array(N).fill(-1);
let nOpen = 0;
for (let i = 0; i < N; i++) {
  if (openComp[i] >= 0 || !openWalk(i)) continue;
  const stack = [i];
  openComp[i] = nOpen;
  while (stack.length) {
    const c = stack.pop();
    const cx = c % W, cy = (c / W) | 0;
    for (const [dx, dy] of DIRS) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const ni = ny * W + nx;
      if (openComp[ni] >= 0 || !openWalk(ni)) continue;
      openComp[ni] = nOpen;
      stack.push(ni);
    }
  }
  nOpen++;
}
const openRegions = Array.from({ length: nOpen }, () => ({ id: 0, area: 0, stalls: [], items: {} }));
for (let i = 0; i < N; i++) {
  if (openComp[i] < 0) continue;
  const r = openRegions[openComp[i]];
  r.id = openComp[i];
  r.area++;
}
for (const [cell, stall] of world.stallByCell) {
  const cx = cell % W, cy = (cell / W) | 0;
  const seen = new Set();
  for (const [dx, dy] of DIRS) {
    const nx = cx + dx, ny = cy + dy;
    if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
    const ci = openComp[ny * W + nx];
    if (ci >= 0 && !seen.has(ci)) { seen.add(ci); openRegions[ci].stalls.push(stall.reward); }
  }
}

const startComp = comp[state0.y * W + state0.x];
const report = {
  schema: 1, tower: load.tower, W, H, startComp, nComp,
  regions: regions.map((r) => ({ id: r.id, area: r.area, items: r.items, stalls: r.stalls,
    enemies: r.enemies.length, doors: r.doors.length })),
  reachableFromStart: regions.filter((r) => r.id === startComp).map((r) => r.id),
  edges, jumps: jumps.slice(0, 400),
  open: { nComp: nOpen, startComp: openComp[state0.y * W + state0.x],
    regions: openRegions.map((r) => ({ id: r.id, area: r.area, stalls: r.stalls })) },
  summary: {
    startArea: regions[startComp].area,
    stallsInStart: regions[startComp].stalls.length,
    stallsElsewhere: regions.reduce((n, r) => n + (r.id === startComp ? 0 : r.stalls.length), 0),
    doorsTotal: edges.filter((e) => e.kind === "door").length,
    enemyBarriers: edges.filter((e) => e.kind === "enemy").length,
    jumpEdges: jumps.length,
    openComp: nOpen,
    openStartArea: openRegions[openComp[state0.y * W + state0.x]] ? openRegions[openComp[state0.y * W + state0.x]].area : 0,
  },
};
mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, JSON.stringify(report, null, 1) + "\n", "utf8");
console.log(JSON.stringify({ out: outPath, summary: report.summary, startComp, nComp }, null, 1));
