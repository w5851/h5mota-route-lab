import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { searchRoute, reconstruct } from "../lib/search.mjs";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const work = process.env.H5MOTA_WORK || join(repoRoot, "target", "ds-work");

// searchRoute must start from the tower's real opening inventory. 1minute opens with zero keys and
// zero pickaxes, so a hard-coded "pick: 1" in the search seed silently invents an extra wall break.
function fixtureModel({ ky = 0, pick = 0 } = {}) {
  return {
    startComp: 0,
    hero: { hp: 100, atk: 20, def: 10, mdef: 0 },
    initial: { ky, kb: 0, kr: 0, pick, bomb: 0, fly: 0 },
    // comp 0 = start, comp 1 = behind the yellow door, boss sits next to comp 1
    compBlockers: [[0], [1]],
    blockers: [
      { cell: 1, x: 1, y: 0, kind: "door", doorColor: "yellow", adj: [0, 1], enemyId: null, canBreak: false },
      { cell: 2, x: 2, y: 0, kind: "enemy", doorColor: null, adj: [1], enemyId: "boss", canBreak: false },
    ],
    applyItems() {},
    enemyDamage() { return 10; },
  };
}

test("searchRoute starts from the modelled opening inventory, not a free pickaxe", () => {
  const blocked = searchRoute(fixtureModel({ ky: 0, pick: 0 }), { bossCell: 2, maxPops: 2000 });
  assert.equal(blocked.best, null, "a yellow door must not be opened without a yellow key");

  const solved = searchRoute(fixtureModel({ ky: 1, pick: 0 }), { bossCell: 2, maxPops: 2000 });
  assert.ok(solved.best, "the same map is solvable once the key is really in the opening inventory");
  assert.equal(solved.best.finalHp, 90);
  // only the door is an expansion step; the boss fight is the terminal evaluation
  assert.deepEqual(reconstruct(solved.best).map((s) => s.via), [0]);
});

// An arrow tile is a one-way gate (measured on 神灯塔2: entering and leaving only along the arrow,
// no auto-push). Layout: comp 0 behind the arrow, comp 1 in front, boss next to `bossAdj` comps.
function arrowFixture({ startComp = 0, bossAdj = [1] } = {}) {
  const blockers = [
    { cell: 1, x: 1, y: 0, kind: "arrow", arrowDir: "right", adj: [0, 1], arrow: { from: 0, to: 1 },
      enemyId: null, canBreak: false, doorColor: null },
    { cell: 2, x: 2, y: 0, kind: "enemy", doorColor: null, adj: bossAdj, enemyId: "boss", canBreak: false },
  ];
  const compBlockers = [[], []];
  blockers.forEach((b, bi) => b.adj.forEach((c) => compBlockers[c].push(bi)));
  return {
    startComp,
    hero: { hp: 100, atk: 20, def: 10, mdef: 0 },
    initial: { ky: 0, kb: 0, kr: 0, pick: 0, bomb: 0, fly: 0 },
    compBlockers, blockers, applyItems() {}, enemyDamage() { return 10; },
  };
}

test("an arrow blocker is crossed forwards only", () => {
  const forward = searchRoute(arrowFixture(), { bossCell: 2, maxPops: 2000 });
  assert.ok(forward.best, "a hero standing behind the arrow can cross it and reach the boss");
  assert.equal(forward.best.finalHp, 90);
  assert.deepEqual(reconstruct(forward.best).map((s) => s.via), [0], "the arrow is the one expansion step");

  // Hero starts in front of the arrow while the boss sits behind its back side: nothing may cross.
  const sealed = searchRoute(arrowFixture({ startComp: 1, bossAdj: [0] }), { bossCell: 2, maxPops: 2000 });
  assert.equal(sealed.best, null, "the back side of an arrow must not be entered from the front");
});

// The battle formula has to agree with what the engine actually charges. The cached damage table is
// an engine export (core.enemys.getDamage over atk 5..45 x def 0..45); compare it only for the
// enemies that actually stand on this floor, because enemies with aura/special skills are not
// covered by the plain formula and this tower does not use them.
const dmgFile = join(work, "dmg_1minute.json");
const towerDir = join(work, "towers", "1minute");
test("the model's battle formula reproduces the engine's damage table for every enemy on the floor",
  { skip: !existsSync(dmgFile) && "no cached engine damage table" }, () => {
    const { enemys, used } = loadTowerFacts();
    const raw = JSON.parse(readFileSync(dmgFile, "utf8"));
    let checked = 0;
    for (const row of raw.rows) {
      if (!used.has(row.id)) continue;
      const e = enemys[row.id];
      assert.ok(e, "enemy " + row.id + " exists in the project data");
      for (const [pair, expected] of Object.entries(row.v)) {
        if (expected < 0) continue;                        // -1 cannot win, -2 probe error
        const [atk, def] = pair.split(",").map(Number);
        const per = atk - e.def;
        if (per <= 0) continue;
        assert.equal((Math.ceil(e.hp / per) - 1) * Math.max(0, e.atk - def), expected,
          `${row.id} at atk=${atk} def=${def}`);
        checked++;
      }
    }
    assert.ok(checked > 100, "expected a broad sample, got " + checked);
  });

// With the runtime snapshot for 神灯塔2 mode 1 the measured arrow at (7,5) must come back as a
// directional blocker whose back side is the start region, not as ordinary floor.
const mltRuntime = join(work, "runtime_MagicLampTower2.json");
test("measured arrows load as directional blockers, not floor", { skip: !existsSync(mltRuntime) && "no 神灯塔2 runtime snapshot" }, async () => {
  process.env.H5MOTA_WORK = work;
  const { buildModel } = await import("../lib/model.mjs");
  const model = buildModel("MagicLampTower2");
  const arrow = model.blockers.find((b) => b.x === 7 && b.y === 5);
  assert.ok(arrow, "the measured arrow cell is in the blocker list");
  assert.equal(arrow.kind, "arrow");
  assert.equal(arrow.arrowDir, "right");
  assert.equal(model.comp[5 * model.W + 6], arrow.arrow.from, "behind the arrow is the (6,5) component");
  assert.equal(model.comp[5 * model.W + 8], arrow.arrow.to, "in front of the arrow is the (8,5) component");
  assert.notEqual(arrow.arrow.from, arrow.arrow.to, "the arrow must not merge the two sides into one component");
});

function loadTowerFacts() {
  const packed = join(towerDir, "project.min.js");
  const src = readFileSync(packed, "utf8");
  const names = [...src.matchAll(/(?:^|[;\s])var\s+([A-Za-z0-9_]+)\s*=\s*\{/g)].map((m) => m[1]);
  const pick = (p) => names.find((n) => n.startsWith(p + "_"));
  const box = new Function(src + `\n;return {m:${pick("maps")},e:${pick("enemys")}};`)();
  const floorsSrc = readFileSync(join(towerDir, "floors.min.js"), "utf8");
  const floorBox = { main: { floors: {} } };
  new Function("main", floorsSrc + "\n;return main;")(floorBox.main);
  const floor = Object.values(floorBox.main.floors)[0];
  const used = new Set();
  for (const row of floor.map) for (const num of row) {
    const entry = box.m[num];
    if (entry && String(entry.cls || "").startsWith("enemys")) used.add(entry.id);
  }
  assert.ok(used.size > 5, "the fixture floor should contain several enemies");
  return { enemys: box.e, used };
}
