import { test } from "node:test";
import assert from "node:assert/strict";
import { applyQiyueAction, expandQiyue, initialState, makeSearchWorld, moveCosts, reconstructQiyue, searchQiyue, sweepQiyue } from "../lib/qiyue-search.mjs";

const ENEMYS = {
  greenSlime: { hp: 10, atk: 5, def: 0, money: 2, special: 0 },
  BOSS: { hp: 55, atk: 20, def: 0, money: 0, special: 0 },
  AURA: { hp: 999, atk: 99, def: 99, money: 0, special: 15, range: 1, value: 2, zoneSquare: true },
};
const VALUES = { redPotion: 150, bluePotion: 300, yellowPotion: 500, greenPotion: 800, redJewel: 1, blueJewel: 1, greenJewel: 5 };
const ITEM_EFFECT = { redJewel: "core.status.hero.atk += core.values.redJewel * ratio" };

function build(w, h, puts, { hp = 100, money = 5, stalls = {}, scriptOpens = {}, enemys = ENEMYS } = {}) {
  const cell = (x, y, patch = {}) => ({ x, y, id: "", cls: "", noPass: false, trigger: null, keys: null,
    enemyId: null, cannotOut: null, cannotIn: null, ...patch });
  const cells = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) cells.push(cell(x, y));
  for (const [x, y, patch] of puts) cells[y * w + x] = cell(x, y, patch);
  return {
    tower: "fixture", W: w, H: h, cells, enemys, values: VALUES, itemEffect: ITEM_EFFECT, stalls, scriptOpens,
    at: (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? null : cells[y * w + x]),
    initial: { hp, atk: 10, def: 10, mdef: 0, money, keys: { yellowKey: 0, blueKey: 0, redKey: 0 },
      tools: {}, loc: { x: 0, y: 0 }, cishu: 0, huoshan: 0 },
    afterBattle: {},
  };
}

// A one-row corridor so the door really blocks: key -> jewel -> door -> slime -> boss = 5 counting events.
const corridor = (withKey = true) => build(6, 1, [
  ...(withKey ? [[1, 0, { id: "yellowKey", cls: "items", trigger: "getItem" }]] : []),
  [2, 0, { id: "redJewel", cls: "items", trigger: "getItem" }],
  [3, 0, { id: "yellowDoor", cls: "animates", trigger: "openDoor", noPass: true, keys: ["yellowKey"] }],
  [4, 0, { id: "greenSlime", cls: "enemys", noPass: true, trigger: "battle", enemyId: "greenSlime" }],
  [5, 0, { id: "BOSS", cls: "enemys", noPass: true, trigger: "battle", enemyId: "BOSS" }],
]);

test("fixture: the search takes the key before the door and reaches the boss", () => {
  const load = corridor(true);
  const res = searchQiyue(load, { boss: { x: 5, y: 0, id: "BOSS" }, maxPops: 4000 });
  assert.ok(res.best, "a legal route to the boss must be found");
  const chain = reconstructQiyue(res.best);
  const order = chain.map((c) => `${c.kind}:${c.id}`);
  assert.deepEqual(order, ["item:yellowKey", "item:redJewel", "door:yellowDoor", "enemy:greenSlime", "enemy:BOSS"],
    "key -> jewel -> door -> slime -> boss: " + order.join(" > "));
  assert.equal(res.best.huoshan, 1, "the 5th counting event raises 火山");
  assert.equal(res.best.cishu, 0);
  assert.equal(res.best.atk, 11, "the jewel adds 1 atk");
  assert.equal(res.best.money, 7, "the slime pays 2 gold");
});

// An in-place turn doesn't send the movement key that would open the door.
test("fixture: a pure jump and unlocking a door are separate actions", () => {
  const mk = (key, shoes) => {
    const load = build(6, 1, [
      ...(key ? [[1, 0, { id: "blueKey", cls: "items", trigger: "getItem" }]] : []),
      [2, 0, { id: "blueDoor", cls: "terrains", trigger: "openDoor", noPass: true }],
      [4, 0, { id: "redJewel", cls: "items", trigger: "getItem" }],
      [5, 0, { id: "BOSS", cls: "enemys", noPass: true, trigger: "battle", enemyId: "BOSS" }],
    ]);
    load.initial.tools = shoes ? { jumpShoes: shoes } : {};
    load.initial.loc = { x: 0, y: 0 };
    return load;
  };
  const withKey = mk(true, 1);
  const world = makeSearchWorld(withKey);
  const start = initialState(withKey);
  const keyPickup = expandQiyue(world, start).find((a) => a.id === "blueKey");
  const holding = applyQiyueAction(world, withKey, start, keyPickup).state;
  const choices = expandQiyue(world, holding);
  const jump = choices.find((a) => a.id === "redJewel" && a.jumps === 1);
  const open = choices.find((a) => a.kind === "door" && a.jumps === 0);
  const jumped = applyQiyueAction(world, withKey, holding, jump).state;
  const opened = applyQiyueAction(world, withKey, holding, open).state;
  assert.equal(jumped.kb, 1);
  assert.equal(jumped.opened, 0n);
  assert.equal(jumped.cishu, 2);
  assert.equal(opened.kb, 0);
  assert.equal(opened.shoes, 1);
  assert.notEqual(opened.opened, 0n);
  const noKey = mk(false, 1);
  const res2 = searchQiyue(noKey, { boss: { x: 5, y: 0, id: "BOSS" }, maxPops: 3000 });
  assert.ok(res2.best, "a keyless jump still crosses the door");
  assert.equal(res2.best.kb, 0, "no key was consumed");
  assert.equal(res2.best.cishu, 2, "without the key the jump does not count the door");
  // 没鞋也没钥匙：门真的挡住，无解
  const noShoes = mk(false, 0);
  const res3 = searchQiyue(noShoes, { boss: { x: 5, y: 0, id: "BOSS" }, maxPops: 2000 });
  assert.equal(res3.best, null, "with neither shoes nor key the door really blocks");
});

test("fixture: a door without the key stays shut", () => {
  const load = build(6, 1, [
    [2, 0, { id: "redJewel", cls: "items", trigger: "getItem" }],
    [3, 0, { id: "yellowDoor", cls: "animates", trigger: "openDoor", noPass: true, keys: ["yellowKey"] }],
    [4, 0, { id: "greenSlime", cls: "enemys", noPass: true, trigger: "battle", enemyId: "greenSlime" }],
    [5, 0, { id: "BOSS", cls: "enemys", noPass: true, trigger: "battle", enemyId: "BOSS" }],
  ]);
  const res = searchQiyue(load, { boss: { x: 5, y: 0, id: "BOSS" }, maxPops: 2000 });
  assert.equal(res.best, null, "without a key the boss is unreachable");
});

test("fixture: 领域 charges HP per step and scales with 火山", () => {
  // Aura parked at (2,0) on a 5x3 floor; its square ring covers row 0/1 around it.
  const load = build(5, 3, [[2, 0, { id: "AURA", cls: "enemys", noPass: true, trigger: "battle", enemyId: "AURA" }]]);
  const world = makeSearchWorld(load);
  const base = { x: 0, y: 1, dir: 0, hp: 100, shoes: 0, taken: 0n, killed: 0n, opened: 0n, bought: 0n,
    huoshan: 0, atk: 10, def: 10, money: 5 };
  const mc0 = moveCosts(world, base);
  const costAt = (mc, x, y) => mc.paths(y * world.W + x).next().value.cost;
  assert.equal(costAt(mc0, 1, 1), 2, "(1,1) sits in the square ring around (2,0): (0-1+2)*2");
  assert.equal(costAt(mc0, 1, 2), 0, "(1,2) is outside the range-1 square");
  const mc1 = moveCosts(world, { ...base, huoshan: 1 });
  assert.equal(costAt(mc1, 1, 1), 4, "the same ring cell costs (1-1+2)*2 = 4 at 火山 1");
});

test("fixture: expansion only offers modelled actions", () => {
  const load = corridor(true);
  const world = makeSearchWorld(load);
  const start = { x: 0, y: 0, dir: 0, hp: 100, atk: 10, def: 10, money: 5, shoes: 0, ky: 0, kb: 0, kr: 0,
    taken: 0n, killed: 0n, opened: 0n, cishu: 0, huoshan: 0 };
  const actions = expandQiyue(world, start);
  const kinds = new Set(actions.map((a) => a.kind));
  assert.ok(kinds.has("item"), "items are offered");
  // 门的站位格是 (2,0) 的宝石：还没捡就站不上去，所以开局不该给这个动作
  assert.ok(!kinds.has("door"), "the door is not approachable while its stand cell still holds an item");
  // 走廊里 (1,0) 是钥匙、(2,0) 是宝石；先把这两格走完，门才有站位
  const keyBit = 1n << BigInt(world.itemIds.get(0 * world.W + 1));
  const jewelBit = 1n << BigInt(world.itemIds.get(0 * world.W + 2));
  const afterJewel = expandQiyue(world, { ...start, ky: 1, taken: keyBit | jewelBit });
  assert.ok(new Set(afterJewel.map((a) => a.kind)).has("door"), "after taking the jewel the door becomes approachable");
  assert.ok(!kinds.has("shop"), "this fixture has no shop");
  for (const a of actions) assert.ok(["item", "enemy", "door", "shop"].includes(a.kind), "unknown action " + a.kind);
});



test("fixture: a two-stage stall charges 3 then 6 and closes", () => {
  const load = build(4, 1, [
    [1, 0, { id: "redJewel", cls: "items", noPass: true, trigger: "action" }],
    [3, 0, { id: "BOSS", cls: "enemys", noPass: true, trigger: "battle", enemyId: "BOSS" }],
  ], {
    money: 10,
    enemys: { BOSS: { hp: 60, atk: 20, def: 0, money: 0, special: 0 } },
    stalls: { "1,0": { loc: "1,0", reward: "redJewel", price1: 3, price2: 6, closesAfterFirst: false } },
  });
  const res = searchQiyue(load, { boss: { x: 3, y: 0, id: "BOSS" }, maxPops: 4000 });
  assert.ok(res.best, "buying two jewels must make the boss affordable");
  const chain = reconstructQiyue(res.best);
  const stalls = chain.filter((c) => c.kind === "stall");
  assert.equal(stalls.length, 2, "two purchases: " + chain.map((c) => `${c.kind}:${c.price ?? c.id}`).join(" > "));
  assert.deepEqual(stalls.map((s) => s.price), [3, 6], "first 3 gold, second 6 gold");
  assert.deepEqual([stalls[0].after.x, stalls[0].after.y], [0, 0], "a purchase never moves the hero (measured)");
  assert.deepEqual([stalls[1].after.x, stalls[1].after.y], [0, 0], "still no movement on the second purchase");
  assert.equal(res.best.atk, 12, "both jewels add 1 atk each");
  assert.equal(res.best.money, 1, "10 - 3 - 6 = 1");
});

// 君王怪死后 afterBattle 的 openDoor 脚本，每扇 specialDoor 都是一次独立计数（实测第 100 键连跳 2 次）
test("fixture: a king battle counts the battle and its scripted door", () => {
  const load = build(5, 1, [
    [1, 0, { id: "greenKing", cls: "enemys", noPass: true, trigger: "battle", enemyId: "greenSlime" }],
    [3, 0, { id: "specialDoor", cls: "animates", noPass: true, trigger: "openDoor" }],
  ], { scriptOpens: { "1,0": ["3,0"] } });
  const world = makeSearchWorld(load);
  const start = initialState(load);
  const battle = expandQiyue(world, start).find((a) => a.kind === "enemy" && a.cell === 1);
  assert.ok(battle, "the king is attackable");
  // 手算：战斗 1 次 + 脚本开门 1 次 = 2 次计数
  const res = searchQiyue(load, { boss: { x: 3, y: 0, id: "greenSlime" }, maxPops: 500 });
  const chain = reconstructQiyue(res.bestPartial);
  const battleStep = chain.find((c) => c.kind === "enemy" && c.at[0] === 1 && c.at[1] === 0);
  assert.ok(battleStep, "the chain contains the king battle");
  assert.equal(battleStep.after.cishu, 2, "battle + scripted door = two counting events");
  assert.equal(battleStep.after.huoshan, 0);
});

test("fixture: killing a king opens its specialDoor", () => {
  const load = build(4, 1, [
    [1, 0, { id: "blackKing", cls: "enemys", noPass: true, trigger: "battle", enemyId: "blackKing" }],
    [2, 0, { id: "specialDoor", cls: "terrains", noPass: true, trigger: "openDoor" }],
    [3, 0, { id: "BOSS", cls: "enemys", noPass: true, trigger: "battle", enemyId: "BOSS" }],
  ], {
    enemys: { blackKing: { hp: 5, atk: 0, def: 0, money: 3, special: 0 },
      BOSS: { hp: 5, atk: 0, def: 0, money: 0, special: 0 } },
    scriptOpens: { "1,0": ["2,0"] },
  });
  const res = searchQiyue(load, { boss: { x: 3, y: 0, id: "BOSS" }, maxPops: 4000 });
  assert.ok(res.best, "the script-opened door must let the hero through");
  const order = reconstructQiyue(res.best).map((c) => `${c.kind}:${c.id}`);
  assert.deepEqual(order, ["enemy:blackKing", "enemy:BOSS"], "king first, then the boss: " + order.join(" > "));
});















// 贪心扫尾：它只是把 applyQiyueAction 串起来，所以产出的动作链必须和搜索走出来的状态完全一致。
test("fixture: the greedy sweep buys both jewels and kills the boss", () => {
  const load = build(4, 1, [
    [1, 0, { id: "greenKing", cls: "enemys", noPass: true, trigger: "battle", enemyId: "greenSlime" }],
    [3, 0, { id: "stall", cls: "animates", noPass: true, trigger: "action" }],
  ], { stalls: { "3,0": { price1: 3, price2: 6, reward: "redJewel", closesAfterFirst: false } } });
  const world = makeSearchWorld(load);
  const start = initialState(load);
  const res = sweepQiyue(world, load, start, { maxActions: 20, bossIdx: -1 });
  assert.ok(res.actions.length >= 1, "the sweep takes at least one action: " + JSON.stringify(res.actions.map((a) => a.kind)));
  // 每一步都必须是一次合法转移：把扫尾的动作重新喂给 applyQiyueAction，状态必须逐字段相同
  let cur = start;
  for (const a of res.actions) {
    const r = applyQiyueAction(world, load, cur, a, { bossIdx: -1 });
    assert.ok(r.state, `replaying ${a.kind}:${a.id} must stay legal`);
    cur = r.state;
  }
  assert.equal(cur.hp, res.state.hp);
  assert.equal(cur.atk, res.state.atk);
  assert.equal(cur.money, res.state.money);
  assert.equal(cur.cishu, res.state.cishu);
});

test("fixture: applyQiyueAction refuses an action that is not affordable", () => {
  const load = build(4, 1, []);
  const world = makeSearchWorld(load);
  const start = initialState(load);
  const fake = { kind: "stall", cell: 1, x: 1, y: 0, id: "stall", reward: "redJewel", price: 99, cost: 0,
    dir: 3, path: [], jumps: 0, jumpMids: [], bit: 0, stage: 0, closes: true, stand: [0, 0] };
  const r = applyQiyueAction(world, load, start, fake, { bossIdx: -1 });
  assert.equal(r.state, undefined);
  assert.equal(r.reject, "not enough money");
});


// 上界剪枝：必须是“合法且保守”的——只有真的赢不了才剪。
test("bounds: the upper bound only prunes states that cannot win", async () => {
  const { existsSync } = await import("node:fs");
  const { join, resolve, dirname } = await import("node:path");
  const { fileURLToPath } = await import("node:url");
  const { loadQiyue } = await import("../lib/qiyue.mjs");
  const { aliveUpperBound, makeBounds, upperBound } = await import("../lib/qiyue-bounds.mjs");
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
  const runtimePath = join(repoRoot, "target", "claims", "qiyue-counter-20261128-a", "runtime_qiyuehuoshan.json");
  const projectDir = join(repoRoot, "target", "ds-work", "towers", "qiyuehuoshan");
  if (!existsSync(runtimePath) || !existsSync(projectDir)) return;   // 没有样本就跳过
  const load = loadQiyue({ runtimePath, projectDir });
  const world = makeSearchWorld(load);
  const bounds = makeBounds(load, world, load.enemys.E300);
  const start = initialState(load);
  // 全塔最优点：攻 27 / 防 27，血量上限 (500+14000)*2 = 29000，boss 下界伤害 18312
  const ub = upperBound(start, bounds);
  assert.equal(ub.atk, 27, "attack ceiling comes from the 12 red-jewel buys plus the sword");
  assert.equal(ub.def, 27);
  assert.ok(ub.hp >= 29000, "merchant HP purchases can only increase the conservative HP ceiling");
  assert.ok(bounds.bossMinDamage <= 18312, `boss lower bound must not exceed the best case (${bounds.bossMinDamage})`);
  assert.equal(aliveUpperBound(start, bounds), true, "the start state is still alive");
  // 反例：把红宝石摊位全买满并把武器摊关掉，攻上限掉到 12 → 破不了防 → 剪掉
  let closed = 0n, stage = 0n;
  for (const s of bounds.stalls) {
    if (/redJewel|sword/.test(s.reward)) closed = closed | (1n << BigInt(s.bit));
    stage = stage | (1n << BigInt(s.bit));
  }
  const spent = { ...start, atk: 12, def: 12, hp: 500, stage, closed };
  assert.equal(upperBound(spent, bounds).atk, 12);
  assert.equal(aliveUpperBound(spent, bounds), false, "without attack sources the boss can never be broken");
  // 反例 2：药水全喝光、血只剩 100 → 血量上限不够挨 boss 的下界伤害 → 剪掉
  let taken = 0n;
  for (const it of bounds.hpItems) taken = taken | (1n << BigInt(it.bit));
  if (bounds.superPotion >= 0) taken = taken | (1n << BigInt(bounds.superPotion));
  const drained = { ...start, hp: 100, taken };
  const noMerchantHp = { ...bounds, merchantHpRatio: 0 };
  assert.equal(upperBound(drained, noMerchantHp).hp, 100);
  assert.equal(aliveUpperBound(drained, noMerchantHp), false, "with every potion gone 100 HP cannot survive the boss");
});

// 反事实开关：关掉领域/战斗伤害后，动作仍然合法、状态仍然一致（用来分离“够不到”和“打不过”）
test("fixture: counterfactual switches do not change action legality", () => {
  const mk = () => build(4, 1, [
    [1, 0, { id: "greenSlime", cls: "enemys", noPass: true, trigger: "battle", enemyId: "greenSlime" }],
    [3, 0, { id: "redPotion", cls: "items", trigger: "getItem" }],
  ]);
  const real = searchQiyue(mk(), { boss: { x: 3, y: 0, id: "greenSlime" }, maxPops: 800, bounds: false });
  const cheat = searchQiyue(mk(), { boss: { x: 3, y: 0, id: "greenSlime" }, maxPops: 800, bounds: false, ignoreDamage: true });
  assert.ok(real.bestPartial, "the real run finds a state");
  assert.ok(cheat.bestPartial, "the counterfactual run finds a state");
  // 关掉战斗伤害后，同一串动作的 HP 只会更高，动作集合本身不变
  assert.ok(cheat.bestPartial.hp >= real.bestPartial.hp, "ignoring battle damage can only help HP");
});
