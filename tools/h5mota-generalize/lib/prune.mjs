// 结构剪枝：从每个连通块到 boss 的"最少门/墙数"（敌人不消耗钥匙/镐）
// 图：comp 节点 + blocker 节点；进入 blocker 的代价：门/墙=1，敌人=0
// 用途：状态剩余(钥匙+镐)总数 < 这个下界时，必然走不到 boss，直接剪掉。
export function buildGateDistance(model, bossCell) {
  const bossBi = model.blockerAt.get(bossCell);
  if (bossBi == null) return null;
  const nC = model.nComp, nB = model.blockers.length;
  const NODE = (kind, i) => (kind === "c" ? i : nC + i);
  const total = nC + nB;
  const dist = new Array(total).fill(Infinity);
  const adj = Array.from({ length: total }, () => []);

  const wOf = (bi) => (model.blockers[bi].kind === "enemy" ? 0 : 1);

  for (let bi = 0; bi < nB; bi++) {
    const b = model.blockers[bi];
    for (const c of b.adj) {
      adj[NODE("c", c)].push([NODE("b", bi), wOf(bi)]);
      adj[NODE("b", bi)].push([NODE("c", c), 0]);
    }
    for (const bj of b.adjBlockers) {
      adj[NODE("b", bi)].push([NODE("b", bj), wOf(bj)]);
      adj[NODE("b", bj)].push([NODE("b", bi), wOf(bi)]);
    }
  }

  const goal = NODE("b", bossBi);
  dist[goal] = 0;
  const pq = [[0, goal]];
  while (pq.length) {
    let mi = 0;
    for (let i = 1; i < pq.length; i++) if (pq[i][0] < pq[mi][0]) mi = i;
    const [d, u] = pq.splice(mi, 1)[0];
    if (d > dist[u]) continue;
    for (const [v, w] of adj[u]) {
      if (d + w < dist[v]) { dist[v] = d + w; pq.push([d + w, v]); }
    }
  }
  const out = new Array(nC);
  for (let c = 0; c < nC; c++) out[c] = dist[NODE("c", c)];
  return out;
}

export function makeGatePrune(model, bossCell) {
  const dist = buildGateDistance(model, bossCell);
  if (!dist) return () => false;
  const cache = new Map();
  const minDistOf = (compMask) => {
    let v = cache.get(compMask);
    if (v !== undefined) return v;
    let m = compMask, i = 0, best = Infinity;
    while (m) { if (m & 1n) { if (dist[i] < best) best = dist[i]; } m >>= 1n; i++; }
    cache.set(compMask, best);
    if (cache.size > 300000) cache.clear();
    return best;
  };
  return (state) => {
    const remaining = state.ky + state.kb + state.kr + state.pick;
    return remaining < minDistOf(state.compMask);
  };
}
