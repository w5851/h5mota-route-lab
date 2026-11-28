// 七月火山的「开路代价」报告：在区块图上算“从起始区块到每一块，最少要几双跳跃靴、几把钥匙”。
//
// 为什么需要它：26 扇门只有 1 把蓝钥匙，而跳跃靴摊位有 12 个（各 1 金）——这塔的开路主力是鞋子
// （实测：跳跃跨过钥匙门时，有钥匙就顺手开、没钥匙也照跳）。所以“到某块要几双鞋”是比攻防更靠前
// 的搜索代价，这份报告把它算成可查的表。
//
// 边：
//   门格   —— 相邻区块之间，代价 (0 鞋, 1 把对应钥匙)
//   怪格   —— 相邻区块之间，代价 (0, 0)（打得过就能过，实力另外算）
//   跳跃边 —— 两格相隔、中间不可走且落点为空，代价 (1 鞋, 0)
//
// 输出每个区块到起始区块的 Pareto 最优 (鞋, 钥匙) 组合。
//
// Usage: node qiyue_access.mjs --out target/claims/qiyue-access-20261128-a/access.json
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { keyOfDoor, loadQiyue } from "./lib/qiyue.mjs";
import { makeSearchWorld } from "./lib/qiyue-search.mjs";
import { accessFronts, buildAccessGraph } from "./lib/qiyue-regions.mjs";

const argv = process.argv.slice(2);
const opt = (n, d) => { const i = argv.indexOf("--" + n); return i >= 0 ? argv[i + 1] : d; };
const runtime = resolve(opt("runtime", join("target", "claims", "qiyue-counter-20261128-a", "runtime_qiyuehuoshan.json")));
const project = resolve(opt("project", join("target", "ds-work", "towers", "qiyuehuoshan")));
const outPath = resolve(opt("out", join("target", "claims", "qiyue-access-20261128-a", "access.json")));

const load = loadQiyue({ runtimePath: runtime, projectDir: project });
const world = makeSearchWorld(load);
const W = load.W, H = load.H;
const DIRS = [[0, -1], [0, 1], [-1, 0], [1, 0]];
const reg = world.regionOf;
const n = world.nRegions;
void n;

const graph = buildAccessGraph(load, world);
const edges = graph.edges;

// Pareto 标签扩散：每个区块维护一组不被支配的 (鞋, 钥匙)
const front = accessFronts(graph, world.startRegion);

// 每块里有什么（道具/摊位按邻接算）
const regionInfo = Array.from({ length: n }, (_, i) => ({ id: i, area: 0, items: {}, stalls: [] }));
for (let i = 0; i < load.cells.length; i++) {
  const r = reg[i];
  if (r < 0) continue;
  regionInfo[r].area++;
  const c = load.cells[i];
  if (c.trigger === "getItem" && c.id) regionInfo[r].items[c.id] = (regionInfo[r].items[c.id] || 0) + 1;
}
for (const [cell, stall] of world.stallByCell) {
  const cx = cell % W, cy = (cell / W) | 0;
  const seenR = new Set();
  for (const [dx, dy] of DIRS) {
    const nx = cx + dx, ny = cy + dy;
    if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
    const r = reg[ny * W + nx];
    if (r >= 0 && !seenR.has(r)) { seenR.add(r); regionInfo[r].stalls.push(stall.reward); }
  }
}

const rows = regionInfo.map((info) => {
  const labels = front[info.id].map((l) => ({ shoes: l.shoes, keys: l.keys,
    via: l.path.map((p) => p.kind + "@" + p.at.join(",")) })).sort((a, b) => a.shoes - b.shoes || a.keys - b.keys);
  return { ...info, reachable: labels.length > 0, labels };
});

const summary = {
  regions: n, startRegion: world.startRegion, edges: edges.length,
  jumpEdges: edges.filter((e) => e.kind === "jump").length,
  doorEdges: edges.filter((e) => e.kind === "door").length,
  enemyEdges: edges.filter((e) => e.kind === "enemy").length,
  reachableRegions: rows.filter((r) => r.reachable).length,
  unreachableRegions: rows.filter((r) => !r.reachable).map((r) => r.id),
  cheapestJewelAccess: rows.filter((r) => r.stalls.some((s) => /Jewel/.test(s)))
    .map((r) => ({ id: r.id, stalls: r.stalls, labels: r.labels.slice(0, 2) })),
};
mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, JSON.stringify({ schema: 1, tower: load.tower, summary, rows }, null, 1) + "\n", "utf8");
console.log(JSON.stringify({ out: outPath, summary: { ...summary, cheapestJewelAccess: summary.cheapestJewelAccess.length } }, null, 1));


