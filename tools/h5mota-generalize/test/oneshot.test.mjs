import { test } from "node:test";
import assert from "node:assert/strict";
import { canEnterOneShot, isOneShotId, makeOneShotIndex, oneShotState, stepOneShot } from "../lib/oneshot.mjs";

// 5×1 走廊：(0,0) 空地 →(1,0) light→ (2,0) 空地 →(3,0) 空地
const corridor = () => {
  const cells = [
    { x: 0, y: 0, id: "" }, { x: 1, y: 0, id: "light" }, { x: 2, y: 0, id: "" }, { x: 3, y: 0, id: "" },
  ];
  return { cells, index: makeOneShotIndex(cells) };
};

test("one-shot: naming is recognised in both forms", () => {
  assert.equal(isOneShotId("light"), true);
  assert.equal(isOneShotId("darkLight"), true);
  assert.equal(isOneShotId("lightOff"), true);
  assert.equal(isOneShotId("redPotion"), false, "an ordinary item is not a one-shot tile");
  assert.equal(isOneShotId("lightJewel"), false, "prefixes alone are not enough");
  assert.equal(isOneShotId(null), false);
});

test("one-shot: cross once, leave freely, never come back", () => {
  const world = corridor();
  let st = oneShotState(0, 0);
  assert.equal(canEnterOneShot(st, world, 1), true);
  const first = stepOneShot(st, world, 1);
  assert.ok(first, "the first entry is legal");
  assert.equal(first.event.kind, "oneshot-spent", "entering spends the tile");
  st = first.state;
  assert.deepEqual([st.x, st.y], [1, 0]);
  // 离开：可以
  const out = stepOneShot(st, world, 2);
  assert.ok(out, "the hero may walk off the spent tile");
  st = out.state;
  assert.deepEqual([st.x, st.y], [2, 0]);
  // 回来：不行
  assert.equal(canEnterOneShot(st, world, 1), false, "the spent tile is solid now");
  assert.equal(stepOneShot(st, world, 1), null, "re-entry is refused");
  // 其它格永远可走
  assert.equal(canEnterOneShot(st, world, 3), true);
  assert.ok(stepOneShot(st, world, 3));
});

test("one-shot: a spent tile does not stop the hero who is standing on it", () => {
  const world = corridor();
  const on = stepOneShot(oneShotState(0, 0), world, 1).state;
  assert.deepEqual([on.x, on.y], [1, 0], "the hero stands on the spent tile");
  // 前后左右离开都不受 spent 影响（这里只测右侧邻格）
  assert.ok(stepOneShot(on, world, 2), "leaving is always allowed");
});

test("one-shot: replays the recorded 神灯塔2 measurement", () => {
  // 录像：stand (5,7) → 按 down 进 (5,8) 变成 darkLight → 走到 (5,9) → (5,8) 回不去
  const W = 10;
  const cells = [];
  for (let y = 0; y < 10; y++) for (let x = 0; x < W; x++) cells.push({ x, y, id: "" });
  cells[8 * W + 5] = { x: 5, y: 8, id: "light" };
  const world = { cells, index: makeOneShotIndex(cells) };
  const idx = (x, y) => y * W + x;
  let st = oneShotState(5, 7);
  const onTile = stepOneShot(st, world, idx(5, 8));
  assert.ok(onTile);
  st = onTile.state;
  assert.equal(cells[idx(5, 8)].id, "light", "the recorded dump had it as light before the step");
  assert.deepEqual([st.x, st.y], [5, 8], "the hero ends up on the tile");
  const off = stepOneShot(st, world, idx(5, 9));
  assert.ok(off, "stepping off works");
  st = off.state;
  assert.equal(stepOneShot(st, world, idx(5, 8)), null, "coming back is refused, exactly as measured");
});

// 塔级回归：神灯塔2 的 light 格必须被识别成 oneshot，且不能混进 blocker 列表
// （以前它被当成 floor 进连通块，搜索就给出“先进口袋再出来”的死路）。
test("model: MagicLampTower2 light tiles are typed oneshot and kept out of the graph", async () => {
  const { existsSync } = await import("node:fs");
  const { join, resolve, dirname } = await import("node:path");
  const { fileURLToPath } = await import("node:url");
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
  const work = process.env.H5MOTA_WORK || join(repoRoot, "target", "ds-work");
  const towerDir = join(work, "towers", "MagicLampTower2");
  if (!existsSync(join(towerDir, "data.js"))) {
    // 没有本地塔数据就跳过（CI/干净树上不该因为缺样本而红）
    return;
  }
  const { buildModel } = await import("../lib/model.mjs");
  const model = buildModel("MagicLampTower2");
  assert.ok(model.oneshot.cells.length >= 2, "the two light tiles are recognised");
  const ids = model.oneshot.cells.map((i) => model.cells[i].id);
  assert.deepEqual(ids.sort(), ["light", "light"]);
  const at58 = model.cells[8 * model.W + 5];
  assert.equal(at58.type, "oneshot", "(5,8) — the tile that walled the hero in — is a one-shot tile");
  assert.equal(model.blockers.filter((b) => b.kind === "oneshot").length, 0,
    "one-shot tiles never become blockers, so no static route can rely on them");
  assert.ok(model.gaps.some((g) => g.kind === "oneshot"), "the model reports the gap instead of guessing");
});
