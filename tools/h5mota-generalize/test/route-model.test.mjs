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
