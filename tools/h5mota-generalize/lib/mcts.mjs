// MCTS：在这些"先开哪扇门"的组合题上，比束搜索更抗启发式误导
// 节点 = 状态；孩子 = 一次付费；模拟 = 贪心 rollout；回传 = 终局 HP（拿不到 boss 记 0）
import { buildModel } from "./model.mjs";

function legalMoves(model, st, bossBi) {
  const out = [];
  for (let bi = 0; bi < model.blockers.length; bi++) {
    if ((st.blkMask >> BigInt(bi)) & 1n) continue;
    const b = model.blockers[bi];
    let ok = false;
    for (const c of b.adj) if (((st.compMask >> BigInt(c)) & 1n) === 1n) { ok = true; break; }
    if (!ok) for (const bj of b.adjBlockers) if (((st.blkMask >> BigInt(bj)) & 1n) === 1n) { ok = true; break; }
    if (!ok) continue;
    if (bi === bossBi) continue;
    const newComps = b.adj.filter((c) => ((st.compMask >> BigInt(c)) & 1n) === 0n);
    const hasNewBlk = b.adjBlockers.some((bj) => ((st.blkMask >> BigInt(bj)) & 1n) === 0n);
    if (!newComps.length && !hasNewBlk) continue;
    let dmgCost = 0, legal = true;
    if (b.kind === "wall") legal = st.pick > 0;
    else if (b.kind === "door") {
      if (b.doorColor === "yellow") legal = st.ky > 0;
      else if (b.doorColor === "blue") legal = st.kb > 0;
      else if (b.doorColor === "red") legal = st.kr > 0;
      else legal = false;
    } else if (b.kind === "enemy") {
      const d = model.enemyDamage(b.enemyId, st.atk, st.def);
      if (d != null && d < st.hp) dmgCost = d;
      else if (st.bomb > 0) dmgCost = 0;
      else legal = false;
    } else legal = false;
    if (!legal) continue;
    out.push({ bi, b, newComps, dmgCost });
  }
  return out;
}

function applyMove(model, st, mv) {
  const ns = { ...st, path: st.path.concat([mv.bi]) };
  if (mv.b.kind === "wall") ns.pick--;
  else if (mv.b.kind === "door") {
    if (mv.b.doorColor === "yellow") ns.ky--;
    else if (mv.b.doorColor === "blue") ns.kb--;
    else ns.kr--;
  } else if (mv.b.kind === "enemy") {
    if (mv.dmgCost > 0) { ns.hp -= mv.dmgCost; ns.dmg += mv.dmgCost; } else ns.bomb--;
  }
  ns.blkMask |= 1n << BigInt(mv.bi);
  for (const c of mv.newComps) { ns.compMask |= 1n << BigInt(c); model.applyItems(ns, c); }
  return ns;
}

export function mctsRoute(model, opts = {}) {
  const { bossCell, iterations = 20000, deadlineMs = 120000, c = 1.2, log = () => {} } = opts;
  const t0 = Date.now();
  const bossBi = model.blockerAt.get(bossCell);
  const bossId = model.blockers[bossBi].enemyId;
  const dmgAt = (a, d) => { const v = model.enemyDamage(bossId, a, d); return v == null ? 1e12 : v; };

  const start = {
    compMask: 1n << BigInt(model.startComp), blkMask: 0n,
    hp: model.hero.hp, atk: model.hero.atk, def: model.hero.def, mdef: model.hero.mdef || 0,
    ky: model.initial.ky, kb: model.initial.kb, kr: model.initial.kr,
    pick: model.initial.pick, bomb: model.initial.bomb, fly: model.initial.fly,
    dmg: 0, path: [],
  };
  model.applyItems(start, model.startComp);

  const bossReachable = (st) => {
    const b = model.blockers[bossBi];
    for (const cc of b.adj) if (((st.compMask >> BigInt(cc)) & 1n) === 1n) return true;
    for (const bj of b.adjBlockers) if (((st.blkMask >> BigInt(bj)) & 1n) === 1n) return true;
    return false;
  };

  // 终局评分：能打 boss 就返回终局 HP，否则 0
  const score = (st) => {
    if (!bossReachable(st)) return 0;
    const d = dmgAt(st.atk, st.def);
    return d < st.hp ? st.hp - d : 0;
  };

  let best = null;
  const consider = (st) => {
    if (!bossReachable(st)) return;
    const d = dmgAt(st.atk, st.def);
    if (d < st.hp) {
      const finalHp = st.hp - d;
      if (!best || finalHp > best.finalHp) {
        best = { finalHp, dmg: st.dmg + d, bossDmg: d, state: st, path: st.path.slice() };
      }
    }
  };

  // 贪心 rollout
  const simulate = (st0) => {
    let st = st0;
    let steps = 0;
    while (steps++ < 60) {
      consider(st);
      const moves = legalMoves(model, st, bossBi);
      if (!moves.length) break;
      const cur = dmgAt(st.atk, st.def);
      const vAtk = Math.max(0, cur - dmgAt(st.atk + 1, st.def));
      const vDef = Math.max(0, cur - dmgAt(st.atk, st.def + 1));
      let bestScore = -Infinity, bestMv = null;
      for (const mv of moves) {
        const value = mv.newComps.reduce((acc, cc) => acc + model.compItems[cc].reduce((a2, it) => {
          const id = it.id;
          if (model.keyHp[id]) return a2 + model.keyHp[id];
          if (id === "redGem") return a2 + vAtk * 1.2;
          if (id === "blueGem") return a2 + vDef * 1.2;
          if (["yellowKey", "blueKey", "redKey"].includes(id)) return a2 + 900;
          if (id === "pickaxe") return a2 + 850;
          if (id === "bomb") return a2 + 400;
          return a2 + 20;
        }, 0), 0);
        const sc = value - mv.dmgCost;
        if (sc > bestScore) { bestScore = sc; bestMv = mv; }
      }
      st = applyMove(model, st, bestMv);
      if (st.hp <= 0) break;
    }
    return score(st);
  };

  // 树
  const root = { st: start, N: 0, W: 0, children: null };
  let iters = 0;
  for (let i = 0; i < iterations; i++) {
    if ((i & 63) === 0 && Date.now() - t0 > deadlineMs) break;
    iters++;
    // selection
    let node = root;
    const path = [node];
    while (node.children && node.children.length) {
      let pick = null, bestUct = -Infinity;
      for (const ch of node.children) {
        if (ch.N === 0) { pick = ch; break; }
        const uct = ch.W / ch.N + c * Math.sqrt(Math.log(node.N + 1) / ch.N);
        if (uct > bestUct) { bestUct = uct; pick = ch; }
      }
      node = pick;
      path.push(node);
      if (node.N === 0) break;
    }
    // expansion
    if (!node.children) {
      const moves = legalMoves(model, node.st, bossBi);
      node.children = moves.map((mv) => ({ st: applyMove(model, node.st, mv), N: 0, W: 0, children: null }));
    }
    if (node.children && node.children.length && node.N > 0) {
      node = node.children[Math.floor(Math.random() * node.children.length)];
      path.push(node);
    }
    const val = simulate(node.st);
    for (const n of path) { n.N++; n.W += val; }
  }
  log(`mcts iters=${iters} best=${best ? best.finalHp : "-"} ms=${Date.now() - t0}`);
  return { best };
}

export function mctsChain(best) {
  return (best.path || []).map((bi) => ({ via: bi }));
}
