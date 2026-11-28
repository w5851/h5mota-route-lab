// 状态上界（admissible upper bound）：从某个状态出发，攻/防/HP 最多还能到多少，以及
// 按这些上界算出来的“打 boss 最少还要挨多少伤害”。它是 SOP 里的“上界”层，不是启发式评分：
// 上界不成立的状态永远赢不了，可以安全剪掉。
//
// 依据（全部来自实测，见 docs/dev/active/2026-11-28_qiyue-win-condition.md）：
//   - 攻防只能来自摊位（宝石各 +1/+1，剑/盾各 +5）；
//   - HP 只能来自药水（+= value）和圣水（hp *= 2，越晚拿越大）。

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
    stalls.push({ bit: stall.bit, reward: stall.reward, closes: !!stall.closesAfterFirst });
  }

  // 商人可反复用金币换 200 HP。保守地把所有尚未结算的战斗金币（幸运金币按双倍）和
  // 未拾取的金钱袋都算作可用于购买，避免上界剪枝把“先买血再攒攻防”的路线剪掉。
  let futureMoney = 0;
  for (const c of load.cells) {
    if (c.enemyId) futureMoney += (Number(load.enemys?.[c.enemyId]?.money) || 0) * 2;
    if (c.id === "moneyPocket" && c.trigger === "getItem") futureMoney += 10;
  }
  const merchantHpRatio = Object.values(load.merchants || {})
    .flatMap((m) => m.options || [])
    .filter((o) => o.gain?.kind === "hp")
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
  return { hpItems, superPotion, stalls, atkCeil, defCeil, bossMinDamage, bossDef, bossAtk,
    futureMoney, merchantHpRatio };
}

/** 该状态还能拿到多少攻/防/HP。 */
export function upperBound(state, bounds) {
  const bitOn = (mask, i) => (((mask ?? 0n) >> BigInt(i)) & 1n) === 1n;
  let atk = state.atk, def = state.def;
  for (const s of bounds.stalls) {
    if (bitOn(state.closed, s.bit)) continue;
    const remaining = bitOn(state.stage, s.bit) ? 1 : (s.closes ? 1 : 2);
    if (/redJewel/.test(s.reward)) atk += remaining;
    else if (/sword/.test(s.reward)) atk += 5;
    else if (/blueJewel/.test(s.reward)) def += remaining;
    else if (/shield/.test(s.reward)) def += 5;
  }
  let hp = state.hp;
  for (const it of bounds.hpItems) if (!bitOn(state.taken, it.bit)) hp += it.amount;
  if (bounds.superPotion >= 0 && !bitOn(state.taken, bounds.superPotion)) hp *= 2;
  if (bounds.merchantHpRatio > 0) {
    const availableMoney = Math.max(0, state.money) + bounds.futureMoney;
    hp += Math.floor(availableMoney * bounds.merchantHpRatio);
  }
  return { atk, def, hp };
}

/** 这个状态还有没有可能赢（不可能就别再扩张了）。 */
export function aliveUpperBound(state, bounds) {
  const b = upperBound(state, bounds);
  if (b.atk <= bounds.bossDef) return false;          // 攻上限都破不了防
  if (b.hp <= bounds.bossMinDamage) return false;     // 血上限都不够挨最少伤害
  return true;
}

