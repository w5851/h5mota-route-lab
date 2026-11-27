import assert from "node:assert/strict";
import test from "node:test";

import {
  bestPotionPurchasePlan,
  shouldPruneUpperBound,
  statesFromDominanceBuckets,
  updateStateDominanceBuckets
} from "./pokemon-demo-search.mjs";

function dominanceFixture(overrides = {}) {
  return {
    floorId: "WildArea",
    reachKey: "component:0",
    x: 0,
    y: 0,
    maskWild: 0n,
    maskFinal: 0n,
    itemMaskWild: 0n,
    itemMaskFinal: 0n,
    finalDoor: 0,
    shopAvailable: false,
    shopBuyMask: 0,
    shopSellMask: 0,
    hp: 100,
    hpmax: 100,
    atk: 10,
    def: 10,
    mdef: 0,
    mana: 0,
    money: 10,
    exp: 0,
    lv: 1,
    type1: "Normal",
    type2: null,
    lifeWand: 0,
    SuperPotion: 0,
    MaxPotion: 0,
    RareCandy: 0,
    ExpCandyXS: 0,
    ExpCandyS: 0,
    ownedEquips: new Set(),
    skillSlots: [],
    ...overrides
  };
}

function brutePotionPlan(money) {
  let best = { score: 0, cost: 0, lifeWand: 0, SuperPotion: 0 };
  for (let superPotion = 0; superPotion <= Math.floor(money / 45); superPotion += 1) {
    for (let lifeWand = 0; lifeWand <= Math.floor((money - superPotion * 45) / 20); lifeWand += 1) {
      const candidate = {
        score: superPotion * 50 + lifeWand * 20,
        cost: superPotion * 45 + lifeWand * 20,
        lifeWand,
        SuperPotion: superPotion
      };
      if (
        candidate.score > best.score ||
        (candidate.score === best.score && candidate.cost < best.cost) ||
        (candidate.score === best.score && candidate.cost === best.cost && candidate.SuperPotion > best.SuperPotion)
      ) {
        best = candidate;
      }
    }
  }
  return best;
}

test("incremental potion table matches exhaustive purchase enumeration", () => {
  for (let money = 0; money <= 2000; money += 1) {
    assert.deepEqual(bestPotionPurchasePlan(money), brutePotionPlan(money), `money=${money}`);
  }
});

test("seeded score keeps equal-bound states until a matching route exists", () => {
  const seeded = { score: 254, seeded: true, route: [] };
  assert.equal(shouldPruneUpperBound(253, seeded, null), true);
  assert.equal(shouldPruneUpperBound(254, seeded, null), false);
  assert.equal(shouldPruneUpperBound(255, seeded, null), false);
  assert.equal(shouldPruneUpperBound(254, seeded, { score: 254, route: ["win"] }), true);
});

test("materialized incumbent prunes equal upper bounds", () => {
  const materialized = { score: 254, route: ["win"] };
  assert.equal(shouldPruneUpperBound(254, materialized, materialized), true);
  assert.equal(shouldPruneUpperBound(255, materialized, materialized), false);
});

test("online state buckets reject and replace dominated deferred seeds", () => {
  const buckets = new Map();
  const first = dominanceFixture({ hp: 100, money: 10, marker: "first" });
  const worse = dominanceFixture({ hp: 90, money: 10, marker: "worse" });
  const tradeoff = dominanceFixture({ hp: 110, money: 0, marker: "tradeoff" });
  const superior = dominanceFixture({ hp: 120, money: 20, marker: "superior" });

  assert.deepEqual(updateStateDominanceBuckets(buckets, first), { kept: true, delta: 1 });
  assert.deepEqual(updateStateDominanceBuckets(buckets, worse), { kept: false, delta: 0 });
  assert.deepEqual(updateStateDominanceBuckets(buckets, tradeoff), { kept: true, delta: 1 });
  assert.deepEqual(updateStateDominanceBuckets(buckets, superior), { kept: true, delta: -1 });
  assert.deepEqual(statesFromDominanceBuckets(buckets).map(state => state.marker), ["superior"]);
});
