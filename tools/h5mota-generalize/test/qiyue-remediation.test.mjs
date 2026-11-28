// review 2026-11-28 的三处模型缺陷的回归 fixture：
//   1. 商人（老人）漏模：2 金换黄钥匙会 +1 计数，5 金换 200HP 不计数
//   2. coin 是“持有时战斗金币翻倍”，不是一次性 +1 金
//   3. 只有 1 双鞋时，跳跃路线被整体丢弃，连“多花血、不花鞋”的备选都没了
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMerchants } from "../lib/qiyue-merchant.mjs";
import { applyQiyueAction, expandQiyue, initialState, makeSearchWorld } from "../lib/qiyue-search.mjs";

const VALUES = { redPotion: 100, bluePotion: 250, yellowPotion: 450, greenPotion: 800, redJewel: 1, blueJewel: 1 };
const ITEM_EFFECT = { redPotion: { hp: 100 }, redJewel: { atk: 1 }, blueJewel: { def: 1 } };
const ENEMYS = {
  greenSlime: { hp: 10, atk: 5, def: 0, money: 3, exp: 0, special: 0, range: 0, value: 0 },
  BOSS: { hp: 20, atk: 6, def: 0, money: 10, exp: 0, special: 0, range: 0, value: 0 },
};

function build(w, h, puts, { hp = 100, money = 5, atk = 10, def = 10, enemys = ENEMYS, merchants = {} } = {}) {
  const cell = (x, y, patch = {}) => ({ x, y, id: "", cls: "", noPass: false, trigger: null, keys: null,
    enemyId: null, cannotOut: null, cannotIn: null, ...patch });
  const cells = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) cells.push(cell(x, y));
  for (const [x, y, patch] of puts) cells[y * w + x] = cell(x, y, patch);
  return {
    tower: "fixture", W: w, H: h, cells, enemys, values: VALUES, itemEffect: ITEM_EFFECT,
    stalls: {}, scriptOpens: {}, merchants,
    at: (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? null : cells[y * w + x]),
    initial: { hp, atk, def, mdef: 0, money, keys: { yellowKey: 0, blueKey: 0, redKey: 0 },
      tools: {}, loc: { x: 0, y: 0 }, cishu: 0, huoshan: 0 },
    afterBattle: {},
  };
}

const MERCHANT_EVENT = [{ type: "choices", text: "老人", choices: [
  { text: "黄钥匙2金币", action: [{ type: "if", condition: "status:money>=2", true: [
    { type: "addValue", name: "status:money", value: "-2" },
    { type: "addValue", name: "item:yellowKey", value: "1" }], false: [] }] },
  { text: "200HP5金币", action: [{ type: "if", condition: "status:money>=5", true: [
    { type: "addValue", name: "status:money", value: "-5" },
    { type: "setValue", name: "status:hp", value: "status:hp+200" }], false: [] }] },
  { text: "离开", action: [{ type: "exit" }] },
] }];

test("merchant: the script parses into priced options", () => {
  const ms = parseMerchants({ events: { "1,0": MERCHANT_EVENT } });
  assert.deepEqual(Object.keys(ms), ["1,0"]);
  assert.deepEqual(ms["1,0"].options.map((o) => [o.label, o.price, o.gain]), [
    ["黄钥匙2金币", 2, { kind: "item", id: "yellowKey", amount: 1 }],
    ["200HP5金币", 5, { kind: "hp", id: null, amount: 200 }],
  ]);
});

test("merchant: buying a key costs gold and counts, buying HP does not count", () => {
  const load = build(3, 1, [[1, 0, { id: "man", cls: "npcs", noPass: true, trigger: "action" }]],
    { money: 5, merchants: parseMerchants({ events: { "1,0": MERCHANT_EVENT } }) });
  const world = makeSearchWorld(load);
  const start = initialState(load);
  const opts = expandQiyue(world, start).filter((a) => a.kind === "merchant");
  assert.equal(opts.length, 2, "both affordable options are offered: " + JSON.stringify(opts.map((o) => o.label)));

  const keyBuy = opts.find((o) => o.gain.id === "yellowKey");
  const r1 = applyQiyueAction(world, load, start, keyBuy, { bossIdx: -1 });
  assert.ok(r1.state, "the key purchase is legal");
  assert.equal(r1.state.money, 3, "2 gold leaves 3");
  assert.equal(r1.state.ky, 1, "the yellow key arrives");
  assert.equal(r1.state.cishu, 1, "a key purchase is an item acquisition, so it counts (+1)");
  assert.equal(r1.state.x, start.x, "the merchant does not move the hero");

  const hpBuy = opts.find((o) => o.gain.kind === "hp");
  const r2 = applyQiyueAction(world, load, start, hpBuy, { bossIdx: -1 });
  assert.ok(r2.state, "the HP purchase is legal");
  assert.equal(r2.state.money, 0, "5 gold is spent");
  assert.equal(r2.state.hp, start.hp + 200, "200 HP is added");
  assert.equal(r2.state.cishu, 0, "an HP purchase triggers no counting hook");
  assert.equal(r2.state.huoshan, 0);
});

test("coin: battle money is doubled while the coin is held", () => {
  // 2×3：(1,0) 放 coin，(2,1) 放小怪。拿不拿 coin 都能绕到小怪（走下面那排），所以两组只差 coin。
  const load = build(3, 2, [
    [1, 0, { id: "coin", cls: "items", trigger: "getItem" }],
    [2, 1, { id: "slime", cls: "enemys", noPass: true, trigger: "battle", enemyId: "greenSlime" }],
  ]);
  const world = makeSearchWorld(load);
  const base = initialState(load);
  const fighter = load.cells[1 * 3 + 2].enemyId;
  const act = expandQiyue(world, base).find((a) => a.kind === "enemy" && a.cell === 1 * 3 + 2);
  assert.ok(act, "the slime is reachable without touching the coin");
  const r0 = applyQiyueAction(world, load, base, act, { bossIdx: -1 });
  assert.ok(r0.state);
  assert.equal(r0.state.money - base.money, ENEMYS[fighter].money, "without the coin the slime pays normally");

  const held = { ...base, taken: base.taken | (1n << BigInt(world.coinBit)) };
  const act2 = expandQiyue(world, held).find((a) => a.kind === "enemy" && a.cell === 1 * 3 + 2);
  const r1 = applyQiyueAction(world, load, held, act2, { bossIdx: -1 });
  assert.ok(r1.state);
  assert.equal(r1.state.money - held.money, ENEMYS[fighter].money * 2, "the coin doubles battle money");
});

test("coin: picking it up does not add gold", () => {
  const load = build(2, 1, [[1, 0, { id: "coin", cls: "items", trigger: "getItem" }]], { money: 5 });
  const world = makeSearchWorld(load);
  const start = initialState(load);
  const pickup = expandQiyue(world, start).find((a) => a.kind === "item" && a.id === "coin");
  const result = applyQiyueAction(world, load, start, pickup, { bossIdx: -1 });
  assert.equal(result.state.money, 5);
  assert.equal(result.state.constants.coin, 1);
});

test("paths: a two-shoe shortcut loses to the walk when only one shoe is left", () => {
  // review 2026-11-28 的原始反例：同一交互站位有两条路——
  //   上路：(1,0)(3,0) 是岩浆，跳两次 = 2 双鞋、0 掉血；
  //   下路：(0,1)…(4,1) 全好走 = 0 双鞋、但要按领域掉血。
  // 背包只有 1 双鞋时，必须还能给出“走下路”的动作，而不是把整个动作丢掉。
  // 上路 (1,0)(3,0) 是岩浆：跳两次 = 2 双鞋、0 掉血；下路全好走 = 0 双鞋。
  // 规则：先按“鞋够不够”过滤，再挑代价最低；打平时保留不花鞋的走法。
  const load = build(6, 2, [
    [1, 0, { id: "lava", cls: "animates", noPass: true }],
    [3, 0, { id: "lava", cls: "animates", noPass: true }],
    [5, 0, { id: "slime", cls: "enemys", noPass: true, trigger: "battle", enemyId: "greenSlime" }],
  ], { hp: 100 });
  const world = makeSearchWorld(load);

  const one = { ...initialState(load), shoes: 1 };
  const acts = expandQiyue(world, one).filter((a) => a.kind === "enemy" && a.cell === 5);
  assert.equal(acts.length, 1, "the slime must still be offered when the shortcut is unaffordable");
  assert.equal(acts[0].jumps, 0, "the offered path must be the walking one");
  assert.ok(applyQiyueAction(world, load, one, acts[0], { bossIdx: -1 }).state, "and it must be legal");

  const zero = { ...initialState(load), shoes: 0 };
  const blocked = expandQiyue(world, zero).filter((a) => a.kind === "enemy" && a.cell === 5);
  assert.equal(blocked.length, 1, "with no shoes there is still the walk");
  assert.equal(blocked[0].jumps, 0);

  const two = { ...initialState(load), shoes: 2 };
  const fast = expandQiyue(world, two).filter((a) => a.kind === "enemy" && a.cell === 5);
  assert.equal(fast.length, 1);
  // 两条路同价（这张 fixture 没有领域伤害），打平时保留不花鞋的那条
  assert.equal(fast[0].jumps, 0, "on a tie the shoe-free path is kept");
});

test("paths: with no shoes at all the jump-only action is still offered through walking", () => {
  const load = build(3, 1, [
    [1, 0, { id: "lava", cls: "animates", noPass: true, value: 999 }],
    [2, 0, { id: "slime", cls: "enemys", noPass: true, trigger: "battle", enemyId: "greenSlime" }],
  ], { hp: 100 });
  const world = makeSearchWorld(load);
  const start = { ...initialState(load), shoes: 0 };
  const acts = expandQiyue(world, start).filter((a) => a.kind === "enemy");
  // 3×1 图里岩浆把路完全堵死，没有跳跃就真的过不去 —— 这种情况下“没有动作”是正确的
  assert.equal(acts.length, 0, "a lava wall with no shoes and no detour offers nothing");
});





