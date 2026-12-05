// 状态上界（admissible upper bound）：从某个状态出发，攻/防/HP 最多还能到多少，以及
// 按这些上界算出来的“打 boss 最少还要挨多少伤害”。它是 SOP 里的“上界”层，不是启发式评分：
// 上界不成立的状态永远赢不了，可以安全剪掉。
//
// 依据（全部来自实测，见 docs/dev/active/2026-11-28_qiyue-win-condition.md）：
//   - 攻防只能来自摊位（宝石各 +1/+1，剑/盾各 +5）；
//   - HP 可来自血瓶和商人，再由圣水翻倍。

/** 从模型里抽出“还剩多少次加攻/加防/加血”的来源，并按 boss 算出死亡阈值。 */
export function makeBounds(load, world, bossEnemy) {
  const hpItems = [];
  let superPotion = -1;
  const values = load.values || {};
  for (let i = 0; i < load.cells.length; i++) {
    const c = load.cells[i];
    if (c.trigger !== "getItem" || !c.id) continue;
    const bit = world.itemIds.get(i);
    if (bit == null) continue;
    if (c.id === "superPotion") { superPotion = bit; continue; }
    const v = values[c.id];
    if (typeof v === "number" && /Potion/.test(c.id)) hpItems.push({ bit, amount: v });
  }
  const stalls = [];
  for (const [, stall] of world.stallByCell) {
    stalls.push({ bit: stall.bit, reward: stall.reward, closes: !!stall.closesAfterFirst,
      prices: stall.closesAfterFirst ? [stall.price1] : [stall.price1, stall.price2] });
  }

  const battleGold = [...world.enemyIds].flatMap(([i, bit]) => {
    const amount = Number(load.enemys?.[load.cells[i].enemyId]?.money) || 0;
    if (load.enemys[load.cells[i].enemyId] === bossEnemy) return [];
    return amount > 0 ? [{ bit, amount: amount * 2, id: load.cells[i].enemyId }] : [];
  });
  const pocketGold = [...world.itemIds].flatMap(([i, bit]) =>
    load.cells[i].id === "moneyPocket" ? [{ bit, amount: 10 }] : []);
  const heals = Object.values(load.merchants || {}).flatMap((m) => m.options || [])
    .filter((o) => o.gain?.kind === "hp");
  const merchantHpRatio = heals
    .reduce((best, o) => o.price > 0 ? Math.max(best, (o.gain.amount || 0) / o.price) : best, 0);

  // boss 侧的阈值：用“攻防都顶满”的最优情形算最少伤害（任何状态都不可能比这更好，所以是合法下界）。
  const atkCeil = load.initial.atk + stalls.reduce((n, s) => {
    const buys = s.closes ? 1 : 2;
    if (/redJewel/.test(s.reward)) return n + buys;
    if (/sword/.test(s.reward)) return n + 5;
    return n;
  }, 0);
  const defCeil = load.initial.def + stalls.reduce((n, s) => {
    const buys = s.closes ? 1 : 2;
    if (/blueJewel/.test(s.reward)) return n + buys;
    if (/shield/.test(s.reward)) return n + 5;
    return n;
  }, 0);
  const bossAtk = Number(bossEnemy?.atk) || 0;
  const bossDef = Number(bossEnemy?.def) || 0;
  const bossHp = Number(bossEnemy?.hp) || 0;
  const perHit = Math.max(1, atkCeil - bossDef);              // 攻顶满时每回合能打多少
  const turns = Math.ceil(bossHp / perHit);
  // 连击类特殊属性会把伤害乘上去（4=2连击 / 5=3连击 / 6=N连击）
  const special = Number(bossEnemy?.special) || 0;
  const combo = special === 4 ? 2 : special === 5 ? 3 : special === 6 ? (Number(bossEnemy?.n) || 4) : 1;
  const incomingPerTurn = Math.max(0, bossAtk - defCeil) * combo;
  // 实测 h5mota 的 per-turn 伤害是 (turn-1) 次：18313 回合只挨 18312。这里同样留一次余量，
  // 保证下界不高于真实值（上界剪枝必须保守，宁可少剪）。
  const bossMinDamage = Math.max(0, turns - 1) * incomingPerTurn;
  const fixedHeal = heals.length && heals.every((o) =>
    o.price === heals[0].price && o.gain.amount === heals[0].gain.amount) ? heals[0] : null;
  const pureVolcano = load.tower === "qiyuehuoshan" && bossEnemy === load.enemys.E300 && special === 15;
  return { hpItems, superPotion, stalls, atkCeil, defCeil, bossMinDamage, bossDef, bossAtk, bossHp,
    battleGold, pocketGold, merchantHpRatio, fixedHeal, pureVolcano,
    atkCosts: statCosts(stalls.filter((s) => /redJewel|sword/.test(s.reward))),
    defCosts: statCosts(stalls.filter((s) => /blueJewel|shield/.test(s.reward))) };
}

const bitOn = (mask, i) => (((mask ?? 0n) >> BigInt(i)) & 1n) === 1n;

// Each stall contributes a prefix of its remaining purchases. Cache the least
// cost for each gain by the state of these stalls alone.
function statCosts(stalls) {
  const entries = stalls.map((s) => ({ ...s, mask: 1n << BigInt(s.bit), gain: /sword|shield/.test(s.reward) ? 5 : 1 }));
  const mask = entries.reduce((sum, s) => sum | s.mask, 0n);
  const cache = new Map();
  return (s) => {
    const stage = s.stage & mask, closed = s.closed & mask;
    const state = (stage << BigInt(stalls.at(-1)?.bit + 1 || 0)) | closed;
    if (cache.has(state)) return cache.get(state);
    let costs = [0];
    for (const stall of entries) {
      if (closed & stall.mask) continue;
      const prices = stage & stall.mask ? stall.prices.slice(1) : stall.prices;
      const next = Array(costs.length + prices.length * stall.gain).fill(Infinity);
      for (let i = 0; i < costs.length; i++) {
        let paid = costs[i];
        next[i] = Math.min(next[i], paid);
        for (const [stage, price] of prices.entries()) {
          paid += price;
          const j = i + (stage + 1) * stall.gain;
          next[j] = Math.min(next[j], paid);
        }
      }
      costs = next;
    }
    cache.set(state, costs);
    return costs;
  };
}

function remainingResources(state, bounds, chargeYellowKing = false) {
  let hp = state.hp;
  for (const it of bounds.hpItems) if (!bitOn(state.taken, it.bit)) hp += it.amount;
  let gold = Math.max(0, state.money);
  for (const it of bounds.battleGold) {
    if (!bitOn(state.killed, it.bit)) {
      gold += chargeYellowKing && it.id === "yellowKing" ? it.amount / 2 : it.amount;
    }
  }
  for (const it of bounds.pocketGold) if (!bitOn(state.taken, it.bit)) gold += it.amount;
  const multiplier = bounds.superPotion >= 0 && !bitOn(state.taken, bounds.superPotion) ? 2 : 1;
  return { hp, gold, multiplier };
}

/** 该状态还能拿到多少攻/防/HP。 */
export function upperBound(state, bounds) {
  let atk = state.atk, def = state.def;
  for (const s of bounds.stalls) {
    if (bitOn(state.closed, s.bit)) continue;
    const remaining = bitOn(state.stage, s.bit) ? 1 : (s.closes ? 1 : 2);
    if (/redJewel/.test(s.reward)) atk += remaining;
    else if (/sword/.test(s.reward)) atk += 5;
    else if (/blueJewel/.test(s.reward)) def += remaining;
    else if (/shield/.test(s.reward)) def += 5;
  }
  const { hp, gold, multiplier } = remainingResources(state, bounds);
  return { atk, def, hp: (hp + Math.ceil(gold * bounds.merchantHpRatio)) * multiplier };
}

// For this tower, E300 has no battle special besides the movement aura. Bound
// final HP for each affordable pair of stat gains. All surviving loot is free
// to collect, all spare gold can be spent at a merchant, and no route damage is
// charged. Actual routes can only do worse under the verified tile rules.
export function volcanoBudget(state, bounds) {
  if (!bounds.pureVolcano) return null;
  const { hp, gold, multiplier } = remainingResources(state, bounds, !state.constants?.coin);
  const atkCosts = bounds.atkCosts(state), defCosts = bounds.defCosts(state);
  let best = { margin: -Infinity, atk: null, def: null, hp: null, damage: null, gold, spent: null, multiplier };
  for (let a = Math.max(0, bounds.bossDef + 1 - state.atk); a < atkCosts.length; a++) {
    const atk = state.atk + a;
    const rounds = Math.ceil(bounds.bossHp / (atk - bounds.bossDef));
    for (let d = 0; d < defCosts.length; d++) {
      const spent = atkCosts[a] + defCosts[d];
      if (spent > gold) continue;
      const def = state.def + d;
      const damage = Math.max(0, (rounds - 1) * Math.max(0, bounds.bossAtk - def) - state.mdef);
      const spare = gold - spent;
      const heal = bounds.fixedHeal ? Math.floor(spare / bounds.fixedHeal.price) * bounds.fixedHeal.gain.amount
        : Math.ceil(spare * bounds.merchantHpRatio);
      const ceiling = (hp + heal) * multiplier;
      const margin = ceiling - damage;
      if (margin > best.margin) best = { margin, atk, def, hp: ceiling, damage, gold, spent, multiplier };
    }
  }
  return best;
}

/** 这个状态还有没有可能赢（不可能就别再扩张了）。 */
export function aliveUpperBound(state, bounds) {
  const budget = volcanoBudget(state, bounds);
  if (budget) return budget.margin > 0;
  const b = upperBound(state, bounds);
  if (b.atk <= bounds.bossDef) return false;          // 攻上限都破不了防
  if (b.hp <= bounds.bossMinDamage) return false;     // 血上限都不够挨最少伤害
  return true;
}

