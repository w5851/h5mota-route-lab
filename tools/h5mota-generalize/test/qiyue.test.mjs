import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { battleDamage, loadQiyue, simulateKeys, zoneDamageMap, shengji } from "../lib/qiyue.mjs";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const work = process.env.H5MOTA_WORK || join(repoRoot, "target", "ds-work");
const claims = process.env.H5MOTA_CLAIMS || join(repoRoot, "target", "claims");
const runtimePath = join(claims, "qiyue-counter-20261128-a", "runtime_qiyuehuoshan.json");
const probePath = join(claims, "qiyue-counter-20261128-a", "counter-probe.json");
const projectDir = join(work, "towers", "qiyuehuoshan");
const dmgPath = join(work, "dmg_qiyue.json");
const haveAll = existsSync(runtimePath) && existsSync(probePath) && existsSync(dmgPath);
const load = haveAll ? loadQiyue({ runtimePath, projectDir }) : null;

// plugins.js shengji(): five counting events fold into one 火山 level.
test("five counting events raise 火山 once and reset the counter", () => {
  const state = { cishu: 0, huoshan: 0 };
  for (let i = 1; i <= 4; i++) { shengji(state); assert.equal(state.cishu, i); assert.equal(state.huoshan, 0); }
  shengji(state);
  assert.equal(state.cishu, 0);
  assert.equal(state.huoshan, 1);
});

// functions.js updateCheckBlock(): range = enemy.range + huoshan, square zone, value 2 for E300.
test("普通领域 damage grows with 火山 and spreads one ring further", { skip: !haveAll && "no qiyuehuoshan snapshot" }, () => {
  const at0 = zoneDamageMap(load, 0);
  assert.deepEqual(Object.fromEntries([...at0.entries()].sort()), {
    "6,6": 2, "6,7": 2, "6,8": 2, "7,6": 2, "7,8": 2, "8,6": 2, "8,7": 2, "8,8": 2,
  }, "huoshan 0: only the 8 cells touching E300, (0-1+2)*2 = 2 each");
  const at1 = zoneDamageMap(load, 1);
  assert.equal(at1.size, 24, "huoshan 1: range 2 square = 24 cells");
  assert.equal(at1.get("6,6"), 4, "ring one: (1-1+2)*2");
  assert.equal(at1.get("5,5"), 2, "ring two: (1-2+2)*2");
  assert.equal(at1.get("7,7"), undefined, "the boss cell itself is never charged");
});

// The engine damage table is an export of core.enemys.getDamageInfo on the live floor (atk/def 10..26
// step 2). Reproducing it means the battle input is compatible; a mismatch means the formula port is wrong.
test("battle damage reproduces the engine's damage table", { skip: !haveAll && "no qiyuehuoshan damage table" }, () => {
  const table = JSON.parse(JSON.parse(readFileSync(dmgPath, "utf8")).result);
  let checked = 0;
  for (const row of table.rows) {
    const enemy = load.enemys[row.id];
    assert.ok(enemy, "enemy " + row.id + " exists");
    for (const [pair, expected] of Object.entries(row.dmg)) {
      const [atk, def] = pair.split("/").map(Number);
      const got = battleDamage(enemy, { hp: 500, atk, def, mdef: 0 }, load.values);
      // The engine encodes "cannot win" (no damage break) as null in this export.
      if (got == null) {
        assert.ok(expected == null || expected < 0,
          `${row.id} at ${pair}: model cannot win but engine says ${expected}`);
        continue;
      }
      assert.ok(expected != null, `${row.id} at ${pair}: model says ${got.damage} but engine says unwinnable`);
      assert.equal(got.damage, expected, `${row.id} at atk=${atk} def=${def}`);
      checked++;
    }
  }
  assert.ok(checked > 500, "expected the whole grid, got " + checked);
});

// 跳跃靴（qiyue-jump-20261128-a）：一次跳两格到朝向前方，落点必须没有图块，消耗一双，
// 不计数也不结算领域伤害；按方向撞岩浆只是转身。
const jumpProbePath = join(claims, "qiyue-jump-20261128-a", "counter-probe.json");
test("the model replays the recorded jumpShoes probe", { skip: (!haveAll || !existsSync(jumpProbePath)) && "no jump probe" }, () => {
  const probe = JSON.parse(readFileSync(jumpProbePath, "utf8"));
  const sim = simulateKeys(load, probe.keys);
  assert.deepEqual(sim.unsupported, []);
  assert.equal(sim.steps.length, probe.steps.length);
  sim.steps.forEach((step, i) => {
    const engine = probe.steps[i].after;
    assert.deepEqual([step.after.x, step.after.y], [engine.x, engine.y], `step ${i} (${step.key}): position`);
    assert.equal(step.after.hp, engine.hp, `step ${i} (${step.key}): hp`);
    assert.equal(step.after.money, engine.money, `step ${i} (${step.key}): money`);
    assert.equal(step.after.cishu, engine.cishu, `step ${i} (${step.key}): cishu`);
    assert.deepEqual(step.after.tools, engine.tools, `step ${i} (${step.key}): tools`);
  });
  const turn = sim.steps.find((s) => s.index === 4);
  assert.equal(turn.event, "blocked", "pressing into lava only turns the hero");
  assert.deepEqual([turn.after.x, turn.after.y], [7, 13]);
  const jump = sim.steps.find((s) => s.index === 5);
  assert.equal(jump.event, "jump");
  assert.deepEqual(jump.to, [7, 11], "the jump clears the lava at (7,12) and lands 2 cells ahead");
  assert.equal(jump.after.tools.jumpShoes, undefined, "one pair is consumed");
  assert.equal(jump.after.cishu, 2, "a jump does not count as an action");
});

// 火山 0→1, and the aura charge that lands on the blue potion step.
test("the model replays the recorded probe step by step", { skip: !haveAll && "no qiyuehuoshan probe" }, () => {
  const probe = JSON.parse(readFileSync(probePath, "utf8"));
  const sim = simulateKeys(load, probe.keys);
  assert.deepEqual(sim.unsupported, [], "the recorded keys are all statically modellable");
  assert.equal(sim.steps.length, probe.steps.length, "one model step per recorded key");
  sim.steps.forEach((step, i) => {
    const engine = probe.steps[i].after;
    const at = `step ${i} (${step.key})`;
    assert.deepEqual([step.after.x, step.after.y], [engine.x, engine.y], `${at}: position`);
    assert.equal(step.after.hp, engine.hp, `${at}: hp`);
    assert.equal(step.after.money, engine.money, `${at}: money`);
    assert.equal(step.after.cishu, engine.cishu, `${at}: cishu`);
    assert.equal(step.after.huoshan, engine.huoshan, `${at}: huoshan`);
    assert.deepEqual(step.after.tools, engine.tools, `${at}: tools`);
    assert.deepEqual(step.zone, Object.fromEntries(Object.entries(engine.zone).sort()), `${at}: zone damage map`);
  });
  // Spot-check the two facts that the counting state exists for: the 5th event raises 火山, and the
  // aura charge is what separates the model's HP from a plain potion sum.
  const fifth = sim.steps.find((s) => s.index === 7);
  assert.equal(fifth.after.huoshan, 1, "the 5th counting event raises 火山");
  assert.equal(fifth.after.cishu, 0, "and resets the counter");
  const auraStep = sim.steps.find((s) => s.index === 8);
  assert.equal(auraStep.auraDamage, 2, "stepping onto (7,9) charges the 2 damage E300's zone shows there");
});

// 跳跃靴跨钥匙门（实测 qiyue-exec-20261128-d 第 73 / 105 键）：有钥匙顺手开门并计一次，没钥匙照跳门留着。
test("simulateKeys: a jump over a keyed door opens it only when the key is in hand", () => {
  const mk = (keys) => {
    const W = 5, H = 1;
    const cell = (x, patch = {}) => ({ x, y: 0, id: "", cls: "", noPass: false, trigger: null, keys: null,
      enemyId: null, cannotOut: null, cannotIn: null, ...patch });
    const cells = [cell(0)];
    cells.push(cell(1, { id: "blueDoor", cls: "terrains", trigger: "openDoor", noPass: true }));
    cells.push(cell(2), cell(3), cell(4));
    return { W, H, cells, enemys: {}, values: {}, itemEffect: {}, stalls: {}, scriptOpens: {},
      at: (x, y) => (x < 0 || x >= W || y < 0 || y >= H ? null : cells[y * W + x]),
      initial: { hp: 100, atk: 10, def: 10, mdef: 0, money: 0,
        keys: { yellowKey: 0, blueKey: keys, redKey: 0 }, tools: { jumpShoes: 1 }, loc: { x: 0, y: 0 }, cishu: 0, huoshan: 0 } };
  };
  const withKey = simulateKeys(mk(1), ["jumpRight"]);
  const jump1 = withKey.steps[withKey.steps.length - 1];
  assert.equal(jump1.event, "jump", "the composite token really jumps");
  assert.deepEqual([jump1.after.x, jump1.after.y], [2, 0], "two cells forward");
  assert.equal(jump1.after.keys.blueKey, 0, "the key is spent on the door");
  assert.equal(jump1.after.cishu, 1, "opening the door counts once");

  const noKey = simulateKeys(mk(0), ["jumpRight"]);
  const jump2 = noKey.steps[noKey.steps.length - 1];
  assert.deepEqual([jump2.after.x, jump2.after.y], [2, 0], "a keyless jump still crosses");
  assert.equal(jump2.after.cishu, 0, "the door stays shut, so nothing is counted");
});

// 胜负算术：E300 hp 18313 / atk 28 / def 26。这条 fixture 把整塔的“能不能赢”钉死，
// 免得以后再靠嘴说“上限多少”。（实测来源见 docs/dev/active/2026-11-28_qiyue-win-condition.md）
test("E300 win condition: atk 27 + def 27 needs more than 18312 HP", { skip: !load && "no qiyuehuoshan snapshot" }, () => {
  const tower = load;
  const boss = tower.enemys.E300;
  assert.equal(boss.hp, 18313);
  assert.equal(boss.def, 26);
  const at = (atk, def, hp) => battleDamage(boss, { hp, atk, def, mdef: 0, items: {} }, tower.values);

  assert.equal(at(26, 27, 29000), null, "atk 26 cannot even break the boss's defence");
  const even = at(27, 27, 29000);
  assert.equal(even.turn, 18313, "one damage per round means 18313 rounds");
  assert.equal(even.damage, 18312);
  assert.equal(at(27, 26, 29000).damage, 36624, "def 26 doubles the incoming damage");
  // 全塔可拾取道具里没有任何攻/防，攻防只能来自 26 个摊位：12 次红宝石 + 剑 = 27 攻
  const stalls = Object.values(tower.stalls);
  assert.equal(stalls.length, 26);
  assert.equal(stalls.filter((s) => /redJewel/.test(s.reward)).length, 6);
  assert.equal(stalls.filter((s) => /blueJewel/.test(s.reward)).length, 6);
  assert.equal(stalls.filter((s) => /sword/.test(s.reward)).length, 1);
  assert.equal(stalls.filter((s) => /shield/.test(s.reward)).length, 1);
  // 圣水是 hp *= 2，以下只核对地图上的药水总量。
  assert.equal(tower.itemEffect.superPotion, "core.status.hero.hp *= 2");
  const potionHp = 500 + tower.cells.reduce((n, c) => {
    if (c.trigger !== "getItem" || !c.id) return n;
    const v = tower.values[c.id];
    return /Potion/.test(c.id) && typeof v === "number" && !/super/.test(c.id) ? n + v : n;
  }, 0);
  assert.ok(potionHp * 2 > 18312, `all potions doubled (${potionHp * 2}) must beat 18312`);
  assert.ok(potionHp < 18313, "map potions alone do not fund 18313 HP");
});

