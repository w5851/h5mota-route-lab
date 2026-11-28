import { test } from "node:test";
import assert from "node:assert/strict";
import { accessFronts, buildAccessGraph } from "../lib/qiyue-regions.mjs";

// 5×1：（0,0）空地 |（1,0）门 |（2,0）空地 |（3,0）岩浆 |（4,0）空地
// 期望：门把 (0,0) 与 (2,0) 连起来（花 1 把钥匙），跳跃边把 (2,0) 与 (4,0) 连起来（花 1 双鞋）。
function build() {
  const W = 5, H = 1;
  const cell = (x, patch = {}) => ({ x, y: 0, id: "", cls: "", noPass: false, trigger: null, keys: null,
    enemyId: null, cannotOut: null, cannotIn: null, ...patch });
  const cells = [
    cell(0),
    cell(1, { id: "yellowDoor", cls: "animates", trigger: "openDoor", noPass: true }),
    cell(2),
    cell(3, { id: "lava", cls: "animates", noPass: true }),
    cell(4),
  ];
  const regionOf = new Int32Array(5).fill(-1);
  regionOf[0] = 0;
  regionOf[2] = 1;
  regionOf[4] = 2;
  const load = { tower: "fixture", W, H, cells };
  const world = { W, H, regionOf, nRegions: 3, startRegion: 0, stallByCell: new Map() };
  return { load, world };
}

test("access graph: a door costs one key, a jump costs one shoe", () => {
  const { load, world } = build();
  const graph = buildAccessGraph(load, world);
  const kinds = graph.edges.map((e) => `${e.kind}:${e.a}-${e.b}:${e.shoes}/${e.keys}`).sort();
  assert.ok(kinds.includes("door:0-1:0/1"), "the door connects regions 0 and 1 for one key: " + kinds.join(" | "));
  assert.ok(kinds.includes("jump:1-2:1/0"), "the jump connects regions 1 and 2 for one shoe: " + kinds.join(" | "));

  const front = accessFronts(graph, 0);
  assert.deepEqual(front[0].map((l) => [l.shoes, l.keys]), [[0, 0]], "the start region is free");
  // 门后面那一块：要么花 1 把钥匙开门，要么花 1 双鞋跳过去（本塔“鞋子当钥匙”的核心）
  const toReg1 = front[1].map((l) => [l.shoes, l.keys]).sort();
  assert.deepEqual(toReg1, [[0, 1], [1, 0]], "region 1 is one key or one shoe away");
  // 再往右一格是岩浆，只能跳；所以更远那块要么“钥匙+鞋”，要么“两双鞋”
  const toReg2 = front[2].map((l) => [l.shoes, l.keys]).sort();
  assert.deepEqual(toReg2, [[1, 1], [2, 0]], "region 2 needs a crossing plus the second jump");
});

test("access graph: an unreachable region gets no labels", () => {
  const { load, world } = build();
  // 把门和岩浆之外再挖一格孤立区：改 (4,0) 为实心，跳跃落点就没了
  load.cells[4] = { ...load.cells[4], id: "wall", noPass: true };
  world.regionOf[4] = -1;                       // 实心格不属于任何区块（区块表要跟着改，否则会出现“从墙上跳”的边）
  const graph = buildAccessGraph(load, world);
  const front = accessFronts(graph, 0);
  assert.deepEqual(front[2], [], "with the landing blocked the far region stays unreachable");
  assert.deepEqual(front[1].map((l) => [l.shoes, l.keys]).sort(), [[0, 1], [1, 0]], "the near region keeps both options");
});


