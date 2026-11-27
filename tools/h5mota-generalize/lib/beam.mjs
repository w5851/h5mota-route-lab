// 束搜索（beam）：按"潜在终局 HP"排序，保留多样化的前沿
// 直白地说：A* 在这种"选哪把钥匙/镐开门"的组合上会被宽度淹没，
// 用价值密度引导的束搜索更容易先拿到一条完整可行路线，再局部改进。
import { buildModel } from "./model.mjs";
import { makeGatePrune } from "./prune.mjs";

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export function beamRoute(model, opts = {}) {
  const { bossCell, width = 20000, maxDepth = 80, log = () => {}, deadlineMs = 600000, valueWeight = 0.6 } = opts;
  const t0 = Date.now();
  const bossBi = model.blockerAt.get(bossCell);
  const gateOn = process.env.GATE_PRUNE !== "0";
  const prunedByGate = gateOn ? makeGatePrune(model, bossCell) : () => false;
  if (bossBi == null) throw new Error("boss not a blocker");

  // 每个 blocker 的"潜在价值"：它能直接打开的块里道具估值
  const idValue = (id) => {
    if (model.keyHp[id]) return model.keyHp[id];
    if (id === "redGem") return 220;
    if (id === "blueGem") return 200;
    if (id === "greenGem") return 60;
    if (id === "yellowKey") return 700;
    if (id === "blueKey") return 800;
    if (id === "redKey") return 800;
    if (id === "pickaxe") return 700;
    if (id === "bomb") return 400;
    if (id === "centerFly") return 150;
    return 30;
  };
  const compValue = model.compItems.map((items) => items.reduce((s, it) => s + idValue(it.id), 0));
  const blkValue = model.blockers.map((b) => b.adj.reduce((s, c) => s + compValue[c], 0));

  const keyOf = (s) => `${s.compMask}|${s.ky},${s.kb},${s.kr},${s.pick},${s.bomb}`;

  const makeStart = () => {
    const s = {
      compMask: 1n << BigInt(model.startComp), blkMask: 0n,
      hp: model.hero.hp, atk: model.hero.atk, def: model.hero.def, mdef: model.hero.mdef || 0,
      ky: model.initial.ky, kb: model.initial.kb, kr: model.initial.kr,
      pick: model.initial.pick, bomb: model.initial.bomb, fly: model.initial.fly,
      dmg: 0, depth: 0, parent: null, via: null, score: 0,
    };
    model.applyItems(s, model.startComp);
    return s;
  };

  const bossDmgOf = (s) => {
    const b = model.blockers[bossBi];
    const d = model.enemyDamage(b.enemyId, s.atk, s.def);
    return d == null ? 1e9 : d;
  };

  const scoreOf = (s) => {
    const bossD = bossDmgOf(s);
    // 邻近未访问 blocker 的潜在价值（乐观）
    let pot = 0;
    const seenB = new Set();
    for (let c = 0; c < model.nComp; c++) {
      if (((s.compMask >> BigInt(c)) & 1n) === 0n) continue;
      for (const bi of model.compBlockers[c]) {
        if (seenB.has(bi)) continue;
        seenB.add(bi);
        if ((s.blkMask >> BigInt(bi)) & 1n) continue;
        const b = model.blockers[bi];
        if (bi === bossBi) continue;
        if (b.kind === "wall" && s.pick <= 0) continue;
        if (b.kind === "door" && b.doorColor === "yellow" && s.ky <= 0) continue;
        if (b.kind === "door" && b.doorColor === "blue" && s.kb <= 0) continue;
        if (b.kind === "door" && b.doorColor === "red" && s.kr <= 0) continue;
        const fresh = b.adj.some((c2) => ((s.compMask >> BigInt(c2)) & 1n) === 0n);
        if (!fresh) continue;
        const cost = b.kind === "enemy" ? (model.enemyDamage(b.enemyId, s.atk, s.def) ?? 0) : 0;
        pot += Math.max(0, blkValue[bi] - cost) * valueWeight;
      }
    }
    return s.hp - Math.min(bossD, 1e8) + pot;
  };

  let frontier = [makeStart()];
  frontier[0].score = scoreOf(frontier[0]);
  let best = null;
  const memo = new Map();

  for (let depth = 0; depth < maxDepth; depth++) {
    if (Date.now() - t0 > deadlineMs) { log("deadline"); break; }
    const nextAll = [];
    for (const st of frontier) {
      const reach = [];
      for (let bi = 0; bi < model.blockers.length; bi++) {
        if ((st.blkMask >> BigInt(bi)) & 1n) continue;
        const b = model.blockers[bi];
        let ok = false;
        for (const c of b.adj) if (((st.compMask >> BigInt(c)) & 1n) === 1n) { ok = true; break; }
        if (!ok) for (const bj of b.adjBlockers) if (((st.blkMask >> BigInt(bj)) & 1n) === 1n) { ok = true; break; }
        if (ok) reach.push(bi);
      }
      for (const bi of reach) {
        const b = model.blockers[bi];
        if (bi === bossBi) {
          const d = model.enemyDamage(b.enemyId, st.atk, st.def);
          if (d == null || d >= st.hp) continue;
          const finalHp = st.hp - d;
          if (!best || finalHp > best.finalHp) {
            best = { finalHp, dmg: st.dmg + d, bossDmg: d, state: st };
            log(`new best finalHp=${finalHp} atk=${st.atk} def=${st.def} hp=${st.hp} depth=${depth}`);
          }
          continue;
        }
        const fresh = b.adj.filter((c) => ((st.compMask >> BigInt(c)) & 1n) === 0n);
        const freshBlk = b.adjBlockers.some((bj) => ((st.blkMask >> BigInt(bj)) & 1n) === 0n);
        if (!fresh.length && !freshBlk) continue;

        let ns = null;
        if (b.kind === "wall") {
          if (!b.canBreak || st.pick <= 0) continue;
          ns = Object.assign({}, st); ns.pick--;
        } else if (b.kind === "door") {
          if (b.doorColor === "yellow") { if (st.ky <= 0) continue; ns = Object.assign({}, st); ns.ky--; }
          else if (b.doorColor === "blue") { if (st.kb <= 0) continue; ns = Object.assign({}, st); ns.kb--; }
          else if (b.doorColor === "red") { if (st.kr <= 0) continue; ns = Object.assign({}, st); ns.kr--; }
          else continue;
        } else if (b.kind === "enemy") {
          const d = model.enemyDamage(b.enemyId, st.atk, st.def);
          if (d != null && d < st.hp) { ns = Object.assign({}, st); ns.hp -= d; ns.dmg += d; }
          else if (st.bomb > 0) { ns = Object.assign({}, st); ns.bomb--; }
          else continue;
        } else continue;

        ns.blkMask |= 1n << BigInt(bi);
        for (const c of fresh) { ns.compMask |= 1n << BigInt(c); model.applyItems(ns, c); }
        ns.depth = st.depth + 1; ns.parent = st; ns.via = bi;
        if (ns.hp <= 0) continue;
        if (prunedByGate(ns)) continue;
        ns.score = scoreOf(ns);
        nextAll.push(ns);
      }
    }
    if (!nextAll.length) break;
    // 去重（同 compMask+资源 只留最高分）
    const byKey = new Map();
    for (const s of nextAll) {
      const k = keyOf(s);
      const prev = byKey.get(k);
      if (!prev || s.score > prev.score) byKey.set(k, s);
    }
    let arr = [...byKey.values()];
    arr.sort((a, b) => b.score - a.score);
    if (arr.length > width) arr = arr.slice(0, width);
    frontier = arr;
    if (depth % 5 === 0) log(`depth=${depth} frontier=${frontier.length} best=${best ? best.finalHp : "-"} topScore=${frontier[0]?.score.toFixed(0)}`);
  }
  log(`done depth reached, frontier=${frontier.length} ms=${Date.now() - t0}`);
  return { best, frontier, memo };
}

export function reconstructBeam(best) {
  const chain = [];
  let cur = best.state;
  while (cur) { if (cur.via != null) chain.push({ via: cur.via, st: cur }); cur = cur.parent; }
  return chain.reverse();
}
