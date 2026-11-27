// "枚举钥匙/镐的用法 + 贪心杀怪" 求解器
// 思路：门和墙的用量很少（钥匙 3~5 把、镐 0~3 把），直接枚举"开哪些门、砸哪些墙"；
//       剩下的怪按"当前伤害最小优先"逐个打，进新区域就拾取。
//       这解决了束搜索最头疼的"资源分配"问题，怪的顺序用贪心近似。
export function enumerateSolve(model, opts = {}) {
  const { bossCell, log = () => {}, maxConfigs = 200000, deadlineMs = 60000, tryBossAlways = true } = opts;
  const t0 = Date.now();
  const bossBi = model.blockerAt.get(bossCell);
  if (bossBi == null) return { best: null };
  const bossB = model.blockers[bossBi];

  const doors = [], walls = [], enemies = [];
  for (let bi = 0; bi < model.blockers.length; bi++) {
    const b = model.blockers[bi];
    if (bi === bossBi) continue;
    if (b.kind === "door") doors.push(bi);
    else if (b.kind === "wall") walls.push(bi);
    else if (b.kind === "enemy") enemies.push(bi);
  }
  const keyBudget = { yellow: model.initial.ky, blue: model.initial.kb, red: model.initial.kr };
  // 钥匙总量 = 初始 + 地图上的钥匙道具（枚举时按"最多可用"放宽，再在模拟里校验）
  const keyItems = { yellow: 0, blue: 0, red: 0 };
  for (const items of model.compItems) for (const it of items) {
    if (it.id === "yellowKey") keyItems.yellow++;
    else if (it.id === "blueKey") keyItems.blue++;
    else if (it.id === "redKey") keyItems.red++;
  }
  const pickItems = model.compItems.reduce((s, items) => s + items.filter((x) => x.id === "pickaxe").length, 0);
  const maxDoors = Math.min(doors.length, keyBudget.yellow + keyBudget.blue + keyBudget.red + keyItems.yellow + keyItems.blue + keyItems.red);
  const maxWalls = Math.min(walls.length, model.initial.pick + pickItems);

  const combos = (arr, k) => {
    const out = [];
    const rec = (start, cur) => {
      if (cur.length === k) { out.push(cur.slice()); return; }
      for (let i = start; i < arr.length; i++) { cur.push(arr[i]); rec(i + 1, cur); cur.pop(); }
    };
    rec(0, []);
    return out;
  };

  // 模拟一次：给定开哪些门/墙，贪心打怪
  const simulate = (doorSet, wallSet, rnd) => {
    const paid = new Set([...doorSet, ...wallSet]);
    const dead = new Set();
    const st = {
      hp: model.hero.hp, atk: model.hero.atk, def: model.hero.def,
      ky: model.initial.ky, kb: model.initial.kb, kr: model.initial.kr,
      pick: model.initial.pick, bomb: model.initial.bomb,
      compMask: 0n, dmg: 0, path: [],
    };
    // 先把已开门的钥匙扣掉（按颜色；颜色不够就判非法）
    const need = { yellow: 0, blue: 0, red: 0 };
    for (const bi of doorSet) need[model.blockers[bi].doorColor]++;
    if (need.yellow > st.ky + keyItems.yellow || need.blue > st.kb + keyItems.blue || need.red > st.kr + keyItems.red) return null;
    if (wallSet.length > st.pick + pickItems) return null;

    const addComp = (c) => {
      if (((st.compMask >> BigInt(c)) & 1n) === 1n) return false;
      st.compMask |= 1n << BigInt(c);
      for (const it of model.compItems[c]) {
        if (it.id === "redPotion") st.hp += model.keyHp[it.id] || 0;
        else if (it.id === "bluePotion") st.hp += model.keyHp[it.id] || 0;
        else if (it.id === "yellowPotion") st.hp += model.keyHp[it.id] || 0;
        else if (it.id === "greenPotion") st.hp += model.keyHp[it.id] || 0;
        else if (it.id === "redGem") st.atk += 1;
        else if (it.id === "blueGem") st.def += 1;
        else if (it.id === "greenGem") { st.atk += 1; st.def += 1; }
        else if (it.id === "yellowKey") st.ky++;
        else if (it.id === "blueKey") st.kb++;
        else if (it.id === "redKey") st.kr++;
        else if (it.id === "pickaxe") st.pick++;
        else if (it.id === "bomb") st.bomb++;
      }
      return true;
    };

    addComp(model.startComp);

    const reachableBlockers = () => {
      // 只有"与当前区域连通"的 blocker 才算可交互（经过已开/已杀的链）
      const out = [];
      for (let bi = 0; bi < model.blockers.length; bi++) {
        if (dead.has(bi)) continue;
        const b = model.blockers[bi];
        let open = false;
        for (const c of b.adj) if (((st.compMask >> BigInt(c)) & 1n) === 1n) { open = true; break; }
        if (!open) for (const bj of b.adjBlockers) if (connected.has(bj)) { open = true; break; }
        if (open) out.push(bi);
      }
      return out;
    };

    // 连通扩张：paid/dead 的 blocker 只有和区域连上才生效；
    // 开门/砸墙在这里**按顺序真实扣资源**，扣不起就把这组配置判死。
    const connected = new Set();
    let bad = false;
    const expandPaid = () => {
      let changed = true;
      while (changed) {
        changed = false;
        for (const bi of [...paid, ...dead]) {
          if (connected.has(bi)) continue;
          const b = model.blockers[bi];
          let ok = false;
          for (const c of b.adj) if (((st.compMask >> BigInt(c)) & 1n) === 1n) { ok = true; break; }
          if (!ok) for (const bj of b.adjBlockers) if (connected.has(bj)) { ok = true; break; }
          if (!ok) continue;
          // 门要对应颜色钥匙，墙要镐
          if (!dead.has(bi)) {
            if (b.kind === "door") {
              if (b.doorColor === "yellow") { if (st.ky <= 0) { bad = true; return; } st.ky--; }
              else if (b.doorColor === "blue") { if (st.kb <= 0) { bad = true; return; } st.kb--; }
              else if (b.doorColor === "red") { if (st.kr <= 0) { bad = true; return; } st.kr--; }
              else { bad = true; return; }
            } else if (b.kind === "wall") {
              if (st.pick <= 0) { bad = true; return; }
              st.pick--;
            } else { bad = true; return; }
            st.path.push(bi);
          }
          connected.add(bi);
          changed = true;
          for (const c of b.adj) if (addComp(c)) changed = true;
        }
      }
    };
    expandPaid();
    if (bad) return null;

    for (let iter = 0; iter < 200; iter++) {
      // 杀掉所有当前可杀的怪里伤害最小的
      const cands = reachableBlockers().filter((bi) => model.blockers[bi].kind === "enemy" && bi !== bossBi);
      let killed = false;
      const scored = [];
      for (const bi of cands) {
        const b = model.blockers[bi];
        const d = model.enemyDamage(b.enemyId, st.atk, st.def);
        if (d != null && d < st.hp) scored.push({ bi, d });
      }
      scored.sort((a, b) => a.d - b.d);
      if (scored.length) {
        const k = Math.min(scored.length, rnd && rnd < 0.5 ? 3 : 1);
        const pickI = k > 1 ? Math.floor(Math.random() * k) : 0;
        const { bi, d } = scored[pickI];
        st.hp -= d; st.dmg += d; dead.add(bi);
        st.path.push(bi);
        expandPaid();
        killed = true;
      }
      if (!killed) break;
    }

    // boss 是否可达且能打
    const bossOpen = (() => {
      for (const c of bossB.adj) if (((st.compMask >> BigInt(c)) & 1n) === 1n) return true;
      for (const bj of bossB.adjBlockers) if (connected.has(bj)) return true;
      return false;
    })();
    if (!bossOpen) return null;
    const bd = model.enemyDamage(bossB.enemyId, st.atk, st.def);
    if (bd == null || bd >= st.hp) return null;
    st.path.push(bossBi);
    return { finalHp: st.hp - bd, dmg: st.dmg + bd, bossDmg: bd, state: st, path: st.path.slice() };
  };

  let best = null;
  let configs = 0;
  const doorSets = [];
  for (let k = 0; k <= maxDoors; k++) doorSets.push(...combos(doors, k));
  const wallSets = [];
  for (let k = 0; k <= Math.min(maxWalls, 3); k++) wallSets.push(...combos(walls, k));

  const trials = Number(opts.trials || 6);
  outer:
  for (const ds of doorSets) {
    for (const ws of wallSets) {
      if (++configs > maxConfigs) break outer;
      if ((configs & 63) === 0 && Date.now() - t0 > deadlineMs) break outer;
      for (let t = 0; t < trials; t++) {
        const r = simulate(ds, ws, trials > 1 ? Math.random() : 0);
        if (r && (!best || r.finalHp > best.finalHp)) best = r;
      }
    }
  }
  log(`enumerate configs=${configs} (doors=${doors.length} walls=${walls.length}) best=${best ? best.finalHp : "-"} ms=${Date.now() - t0}`);
  return { best };
}
