// "枚举钥匙/镐的用法 + 顺序模拟" 求解器（严格版）
// 目标：输出的支付序列**和 validate_route.mjs 的语义完全一致**，可以逐条执行。
// 做法：先枚举"要开哪些门/墙"（钥匙/镐用量小），再在每种组合里做严格顺序模拟：
//   - 每轮先看 boss 是否已可达且打得过 -> 直接赢
//   - 否则只能从"贴着已探索区域的 blocker"里选：优先开已选的付费门/墙，其次杀当前最便宜的怪
//   - 资源不够就这一组配置判死
export function enumerateSolve(model, opts = {}) {
  const { bossCell, log = () => {}, maxConfigs = 400000, deadlineMs = 60000, trials = 4 } = opts;
  const t0 = Date.now();
  const bossBi = model.blockerAt.get(bossCell);
  if (bossBi == null) return { best: null };
  const bossB = model.blockers[bossBi];

  const doors = [], walls = [];
  for (let bi = 0; bi < model.blockers.length; bi++) {
    if (bi === bossBi) continue;
    const b = model.blockers[bi];
    if (b.kind === "door") doors.push(bi);
    else if (b.kind === "wall") walls.push(bi);
  }
  const pickItems = model.compItems.reduce((s, items) => s + items.filter((x) => x.id === "pickaxe").length, 0);
  const maxWalls = Math.min(walls.length, model.initial.pick + pickItems);
  const maxDoors = doors.length;

  const combos = (arr, k) => {
    const out = [];
    const rec = (start, cur) => {
      if (cur.length === k) { out.push(cur.slice()); return; }
      for (let i = start; i < arr.length; i++) { cur.push(arr[i]); rec(i + 1, cur); cur.pop(); }
    };
    rec(0, []);
    return out;
  };

  const simulate = (paidSet, rnd) => {
    const st = {
      compMask: 1n << BigInt(model.startComp), blkMask: 0n,
      hp: model.hero.hp, atk: model.hero.atk, def: model.hero.def,
      ky: model.initial.ky, kb: model.initial.kb, kr: model.initial.kr,
      pick: model.initial.pick, bomb: model.initial.bomb,
      dmg: 0, path: [],
    };
    model.applyItems(st, model.startComp);

    const inComp = (c) => ((st.compMask >> BigInt(c)) & 1n) === 1n;
    const isPaid = (bi) => ((st.blkMask >> BigInt(bi)) & 1n) === 1n;

    const frontier = () => {
      const out = [];
      for (let bi = 0; bi < model.blockers.length; bi++) {
        if (isPaid(bi)) continue;
        const b = model.blockers[bi];
        let ok = false;
        for (const c of b.adj) if (inComp(c)) { ok = true; break; }
        if (!ok) for (const bj of b.adjBlockers) if (isPaid(bj)) { ok = true; break; }
        if (ok) out.push(bi);
      }
      return out;
    };

    const pay = (bi) => {
      const b = model.blockers[bi];
      if (b.kind === "door") {
        if (b.doorColor === "yellow") { if (st.ky <= 0) return false; st.ky--; }
        else if (b.doorColor === "blue") { if (st.kb <= 0) return false; st.kb--; }
        else if (b.doorColor === "red") { if (st.kr <= 0) return false; st.kr--; }
        else return false;
      } else if (b.kind === "wall") {
        if (st.pick <= 0) return false; st.pick--;
      } else if (b.kind === "enemy") {
        const d = model.enemyDamage(b.enemyId, st.atk, st.def);
        if (d == null || d >= st.hp) return false;
        st.hp -= d; st.dmg += d;
      } else return false;
      st.blkMask |= 1n << BigInt(bi);
      st.path.push(bi);
      for (const c of b.adj) {
        if (!inComp(c)) { st.compMask |= 1n << BigInt(c); model.applyItems(st, c); }
      }
      return true;
    };

    // boss 判定
    const bossReady = () => {
      let ok = false;
      for (const c of bossB.adj) if (inComp(c)) { ok = true; break; }
      if (!ok) for (const bj of bossB.adjBlockers) if (isPaid(bj)) { ok = true; break; }
      if (!ok) return null;
      const d = model.enemyDamage(bossB.enemyId, st.atk, st.def);
      if (d == null || d >= st.hp) return null;
      return d;
    };

    for (let iter = 0; iter < 300; iter++) {
      const bd = bossReady();
      if (bd != null) return { finalHp: st.hp - bd, dmg: st.dmg + bd, bossDmg: bd, state: st, path: st.path.concat([bossBi]).slice() };
      const fr = frontier();
      if (!fr.length) break;
      // 1) 先开已选的门/墙（贴着区域的）
      const gates = fr.filter((bi) => paidSet.has(bi) && model.blockers[bi].kind !== "enemy");
      if (gates.length) {
        // 随机挑一个，让 trials 探索不同顺序
        const pick = gates.length > 1 && rnd ? gates[Math.floor(Math.random() * gates.length)] : gates[0];
        if (!pay(pick)) {
          // 这把钥匙不够：换下一个能开的
          let done = false;
          for (const g of gates) if (pay(g)) { done = true; break; }
          if (!done) break;
        }
        continue;
      }
      // 2) 杀最便宜的怪
      const enemies = [];
      for (const bi of fr) {
        const b = model.blockers[bi];
        if (b.kind !== "enemy" || bi === bossBi) continue;
        const d = model.enemyDamage(b.enemyId, st.atk, st.def);
        if (d != null && d < st.hp) enemies.push({ bi, d });
      }
      if (!enemies.length) break;
      enemies.sort((a, b) => a.d - b.d);
      const k = enemies.length > 1 && rnd && Math.random() < 0.5 ? Math.min(enemies.length, 3) : 1;
      const pickIdx = k > 1 ? Math.floor(Math.random() * k) : 0;
      if (!pay(enemies[pickIdx].bi)) break;
    }
    const bd = bossReady();
    if (bd != null) return { finalHp: st.hp - bd, dmg: st.dmg + bd, bossDmg: bd, state: st, path: st.path.concat([bossBi]).slice() };
    return null;
  };

  let best = null;
  let configs = 0;
  const doorSets = [];
  // 门很多时全枚举不现实：按"最多用完全部钥匙"的规模截断
  const keyCap = Math.min(maxDoors, 8);
  for (let k = 0; k <= keyCap; k++) doorSets.push(...combos(doors, k));
  const wallSets = [];
  for (let k = 0; k <= Math.min(maxWalls, 3); k++) wallSets.push(...combos(walls, k));

  outer:
  for (const ds of doorSets) {
    for (const ws of wallSets) {
      if (++configs > maxConfigs) break outer;
      if ((configs & 31) === 0 && Date.now() - t0 > deadlineMs) break outer;
      const paidSet = new Set([...ds, ...ws]);
      for (let t = 0; t < trials; t++) {
        const r = simulate(paidSet, trials > 1 ? Math.random() : 0);
        if (r && (!best || r.finalHp > best.finalHp)) best = r;
      }
    }
  }
  log(`enumerate configs=${configs} (doors=${doors.length} walls=${walls.length}) best=${best ? best.finalHp : "-"} ms=${Date.now() - t0}`);
  return { best };
}
