// 批量筛查：结构最短付费序列、boss 在最攻防下的代价、粗估可打性
import { buildModel } from "./model.mjs";

// 结构 BFS：返回最少付费数到达 boss（忽略钥匙/镐/血量）
export function minPaymentsToBoss(model, bossCell) {
  const bossBi = model.blockerAt.get(bossCell);
  if (bossBi == null) return { reachable: false, reason: "boss not a blocker" };
  const key = (cm, bm) => cm.toString() + "|" + bm.toString();
  const startCm = 1n << BigInt(model.startComp);
  const seen = new Set([key(startCm, 0n)]);
  let frontier = [{ cm: startCm, bm: 0n, d: 0 }];
  let depth = 0;
  while (frontier.length && depth < 40) {
    if (seen.size > 200000) return { reachable: false, reason: "state cap", states: seen.size };
    const next = [];
    for (const st of frontier) {
      for (let bi = 0; bi < model.blockers.length; bi++) {
        if ((st.bm >> BigInt(bi)) & 1n) continue;
        const b = model.blockers[bi];
        let ok = false;
        for (const c of b.adj) if (((st.cm >> BigInt(c)) & 1n) === 1n) { ok = true; break; }
        if (!ok) for (const bj of b.adjBlockers) if (((st.bm >> BigInt(bj)) & 1n) === 1n) { ok = true; break; }
        if (!ok) continue;
        if (bi === bossBi) return { reachable: true, depth: depth + 1 };
        const fresh = b.adj.filter((c) => ((st.cm >> BigInt(c)) & 1n) === 0n);
        let cm = st.cm, bm = st.bm | (1n << BigInt(bi));
        for (const c of fresh) cm |= 1n << BigInt(c);
        const k = key(cm, bm);
        if (seen.has(k)) continue;
        seen.add(k);
        next.push({ cm, bm, d: depth + 1 });
      }
    }
    frontier = next;
    depth++;
  }
  return { reachable: false, reason: "bfs exhausted", states: seen.size };
}

if (process.argv[1] && import.meta.url === `file://${process.argv[1].replace(/\\/g, "/")}`) {
  const name = process.argv[2];
  const bx = Number(process.argv[3]), by = Number(process.argv[4]);
  const model = buildModel(name);
  const bossCell = by * model.W + bx;
  const r = minPaymentsToBoss(model, bossCell);
  console.log(name, JSON.stringify(r));
  const boss = model.blockers[model.blockerAt.get(bossCell)];
  for (const [a, d] of [[8, 3], [12, 6], [15, 9], [17, 6]]) {
    console.log(`  boss ${boss.enemyId} dmg@${a}/${d} =`, model.enemyDamage(boss.enemyId, a, d));
  }
}
