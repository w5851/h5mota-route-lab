// 随机化 rollout：价值密度贪心 + 抖动，重复多次取最好
// 为什么需要它：A*/beam 在"先开哪扇门"上会被宽度淹没；随机重启动更容易先撞出一条完整路线。
export function rolloutRoute(model, opts = {}) {
  const { bossCell, runs = 2000, log = () => {}, seed = 12345, temp = 0.35, maxSteps = 200, deadlineMs = 120000 } = opts;
  const t0 = Date.now();
  const bossBi = model.blockerAt.get(bossCell);
  if (bossBi == null) throw new Error("boss not a blocker");

  // 随机数（可复现）
  let s = seed >>> 0;
  const rnd = () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };

  const hpValue = (id) => {
    if (model.keyHp[id]) return model.keyHp[id];
    if (id === "redGem") return 260;   // 攻宝石：直接压低 boss 代价
    if (id === "blueGem") return 240;
    if (id === "greenGem") return 40;
    if (id === "yellowKey") return 900;
    if (id === "blueKey") return 1000;
    if (id === "redKey") return 1000;
    if (id === "pickaxe") return 850;
    if (id === "bomb") return 350;
    if (id === "centerFly") return 120;
    return 25;
  };
  const compValue = model.compItems.map((items) => items.reduce((acc, it) => acc + hpValue(it.id), 0));

  const fresh = (s2, mask) => s2.filter((c) => ((mask >> BigInt(c)) & 1n) === 0n);

  const bossId = model.blockers[bossBi].enemyId;
  const dmgAt = (atk, def) => {
    const v = model.enemyDamage(bossId, atk, def);
    return v == null ? 1e9 : v;
  };

  let best = null;
  const startMask = 1n << BigInt(model.startComp);

  for (let run = 0; run < runs; run++) {
    if ((run & 63) === 0 && Date.now() - t0 > deadlineMs) break;
    const st = {
      compMask: startMask, blkMask: 0n,
      hp: model.hero.hp, atk: model.hero.atk, def: model.hero.def, mdef: model.hero.mdef || 0,
      ky: model.initial.ky, kb: model.initial.kb, kr: model.initial.kr,
      pick: model.initial.pick, bomb: model.initial.bomb, fly: model.initial.fly,
      dmg: 0, parent: null, via: null, path: [],
    };
    model.applyItems(st, model.startComp);

    for (let step = 0; step < maxSteps; step++) {
      // 动态估值：攻/防宝石的价值 = 它能压低多少 boss 伤害
      const cur = dmgAt(st.atk, st.def);
      const vAtk = Math.max(0, cur - dmgAt(st.atk + 1, st.def));
      const vDef = Math.max(0, cur - dmgAt(st.atk, st.def + 1));
      const valueOfItem = (id) => {
        if (model.keyHp[id]) return model.keyHp[id];
        if (id === "redGem") return vAtk * 1.15;
        if (id === "blueGem") return vDef * 1.15;
        if (id === "greenGem") return 30;
        if (id === "yellowKey" || id === "blueKey" || id === "redKey") return 900;
        if (id === "pickaxe") return 850;
        if (id === "bomb") return 400;
        if (id === "centerFly") return 100;
        return 20;
      };

      const candidates = [];
      for (let bi = 0; bi < model.blockers.length; bi++) {
        if ((st.blkMask >> BigInt(bi)) & 1n) continue;
        const b = model.blockers[bi];
        let ok = false;
        for (const c of b.adj) if (((st.compMask >> BigInt(c)) & 1n) === 1n) { ok = true; break; }
        if (!ok) for (const bj of b.adjBlockers) if (((st.blkMask >> BigInt(bj)) & 1n) === 1n) { ok = true; break; }
        if (!ok) continue;

        if (bi === bossBi) {
          const d = model.enemyDamage(b.enemyId, st.atk, st.def);
          if (d != null && d < st.hp) {
            const finalHp = st.hp - d;
            if (!best || finalHp > best.finalHp) {
              best = { finalHp, dmg: st.dmg + d, bossDmg: d, state: st, path: st.path.slice() };
            }
          }
          continue;
        }

        const newComps = fresh(b.adj, st.compMask);
        const hasNewBlk = b.adjBlockers.some((bj) => ((st.blkMask >> BigInt(bj)) & 1n) === 0n);
        if (!newComps.length && !hasNewBlk) continue;

        let cost = 0, dmgCost = 0, legal = true;
        if (b.kind === "wall") { if (st.pick <= 0) legal = false; else cost = 0; }
        else if (b.kind === "door") {
          if (b.doorColor === "yellow" && st.ky <= 0) legal = false;
          else if (b.doorColor === "blue" && st.kb <= 0) legal = false;
          else if (b.doorColor === "red" && st.kr <= 0) legal = false;
          else if (!["yellow", "blue", "red"].includes(b.doorColor)) legal = false;
        } else if (b.kind === "enemy") {
          const d = model.enemyDamage(b.enemyId, st.atk, st.def);
          if (d != null && d < st.hp) dmgCost = d;
          else if (st.bomb > 0) dmgCost = 0;
          else legal = false;
        } else legal = false;
        if (!legal) continue;

        const value = newComps.reduce((acc, c) => acc + model.compItems[c].reduce((a2, it) => a2 + valueOfItem(it.id), 0), 0);
        // 简单价值密度：收益 - 掉血；宝石/钥匙权重高
        const score = value - dmgCost * 1.0 + (b.kind === "enemy" ? -40 : 0);
        candidates.push({ bi, b, newComps, dmgCost, value, score });
      }

      if (!candidates.length) break;

      // 带温度的选择：分数越高越可能被选中，但保留探索
      candidates.sort((a, b) => b.score - a.score);
      const k = Math.min(candidates.length, 4);
      let pickIdx = 0;
      if (rnd() < temp) pickIdx = Math.floor(rnd() * k);
      const chosen = candidates[pickIdx];

      // 结算
      if (chosen.b.kind === "wall") st.pick--;
      else if (chosen.b.kind === "door") {
        if (chosen.b.doorColor === "yellow") st.ky--;
        else if (chosen.b.doorColor === "blue") st.kb--;
        else st.kr--;
      } else if (chosen.b.kind === "enemy") {
        if (chosen.dmgCost > 0) { st.hp -= chosen.dmgCost; st.dmg += chosen.dmgCost; }
        else st.bomb--;
      }
      st.blkMask |= 1n << BigInt(chosen.bi);
      for (const c of chosen.newComps) { st.compMask |= 1n << BigInt(c); model.applyItems(st, c); }
      st.path.push(chosen.bi);
      if (st.hp <= 0) break;
    }
  }
  log(`rollouts done best=${best ? best.finalHp : "-"} ms=${Date.now() - t0}`);
  return { best };
}

export function rolloutChain(model, best) {
  return (best.path || []).map((bi) => ({ via: bi }));
}
