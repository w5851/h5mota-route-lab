// 格子级 A*：状态 = (已访问块集合, 已付 blocker 集合)
// 关键点：门/墙与怪物/其它门可以直接相邻（例如「门(3,1) 旁边就是守卫怪(3,2)」），
// 所以 blocker 与 blocker 的链式相邻必须建模，否则模型会误判成不可达。
// 代价 = 掉血；启发式 = 忽略钥匙/镐的最乐观到 boss 掉血（不算无敌怪）
import { makeGatePrune } from "./prune.mjs";
class Heap {
  constructor() { this.a = []; }
  push(x) {
    const a = this.a; a.push(x);
    let i = a.length - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (a[p].f <= a[i].f) break; const t = a[p]; a[p] = a[i]; a[i] = t; i = p; }
  }
  pop() {
    const a = this.a; const top = a[0]; const last = a.pop();
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1; let m = i;
        if (l < a.length && a[l].f < a[m].f) m = l;
        if (r < a.length && a[r].f < a[m].f) m = r;
        if (m === i) break;
        const t = a[m]; a[m] = a[i]; a[i] = t; i = m;
      }
    }
    return top;
  }
  get size() { return this.a.length; }
}

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

function makeKeyFn(simple) {
  const keyOf = simple
    ? (s) => `${s.compMask}|${s.ky},${s.kb},${s.kr},${s.pick},${s.bomb}`
    : (s) => `${s.compMask}|${s.blkMask}|${s.ky},${s.kb},${s.kr},${s.pick},${s.bomb}`;
  return { keyOf };
}

export function makeHeuristic(model) {
  const { N, W, H, cells } = model;
  const cache = new Map();
  return function distToBoss(atk, def, bossCell) {
    const key = atk + "," + def + "," + bossCell;
    let d = cache.get(key);
    if (d) return d;
    d = new Float64Array(N).fill(Infinity);
    // 反向 Dijkstra：dist[c] = 从 c 走到 boss 需要付出的掉血（含打 boss）
    d[bossCell] = 0;
    const enter = (i) => {
      const c = cells[i];
      if (c.type === "enemy") {
        const v = model.enemyDamage(c.enemyId, atk, def);
        return v == null ? 0 : v; // 打不过的怪按 0 处理，保持乐观
      }
      return 0;
    };
    const heap = new Heap();
    heap.push({ f: 0, i: bossCell });
    while (heap.size) {
      const { f, i } = heap.pop();
      if (f > d[i]) continue;
      const x = i % W, y = (i / W) | 0;
      for (const [dx, dy] of DIRS) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const ni = ny * W + nx;
        const w = enter(i); // 从 ni 走进 i 的代价
        if (d[i] + w < d[ni]) { d[ni] = d[i] + w; heap.push({ f: d[ni], i: ni }); }
      }
    }
    if (cache.size > 500) cache.clear();
    cache.set(key, d);
    return d;
  };
}

export function astarRoute(model, opts = {}) {
  const { bossCell, maxPops = 2_000_000, deadlineMs = 600_000, log = () => {} } = opts;
  const t0 = Date.now();
  const distToBoss = makeHeuristic(model);
  const gateOn = process.env.GATE_PRUNE !== "0";
  const prunedByGate = gateOn ? makeGatePrune(model, bossCell) : () => false;
  const bossBi = model.blockerAt.get(bossCell);
  if (bossBi == null) throw new Error("boss cell not a blocker");

  const totalPotionHp = model.cells.reduce((s, c) => s + (c.type === "item" && model.keyHp[c.itemId] ? model.keyHp[c.itemId] : 0), 0);

  const mk = (o) => Object.assign({
    compMask: 0n, blkMask: 0n,
    hp: model.hero.hp, atk: model.hero.atk, def: model.hero.def, mdef: model.hero.mdef || 0,
    ky: model.initial.ky, kb: model.initial.kb, kr: model.initial.kr, pick: model.initial.pick, bomb: model.initial.bomb, fly: model.initial.fly,
    dmg: 0, depth: 0, parent: null, via: null, f: 0,
  }, o);

  const start = mk({ compMask: 1n << BigInt(model.startComp) });
  model.applyItems(start, model.startComp);
  const potionStart = start.hp - model.hero.hp;

  const seen = new Map();
  // KEY_SIMPLE=1 时 key 里不含 blkMask（连通块少的塔会把状态数从百万级压到几万级；
  // 代价是有极小概率把"只开过链路、没进新块"的状态误判成重复，回放会兜底抓出来）
  const { keyOf } = makeKeyFn(!!process.env.KEY_SIMPLE);

  const heap = new Heap();
  const states = [start];
  let pops = 0, best = null;

  const compsOf = (mask) => { const r = []; let m = mask, i = 0; while (m) { if (m & 1n) r.push(i); m >>= 1n; i++; } return r; };

  const heuristic = (s) => {
    const d = distToBoss(s.atk, s.def, bossCell);
    let h = Infinity;
    for (let c = 0; c < model.nComp; c++) {
      if (((s.compMask >> BigInt(c)) & 1n) === 0n) continue;
      for (const cell of model.compCells[c]) if (d[cell] < h) h = d[cell];
    }
    let m = s.blkMask, i = 0;
    while (m) { if (m & 1n) { const cell = model.blockers[i].cell; if (d[cell] < h) h = d[cell]; } m >>= 1n; i++; }
    return h === Infinity ? 0 : h;
  };

  start.f = heuristic(start);
  heap.push(start);
  seen.set(keyOf(start), { dmg: start.dmg, hp: start.hp });

  while (heap.size && pops < maxPops) {
    if ((pops & 2047) === 0 && Date.now() - t0 > deadlineMs) { log("deadline"); break; }
    const st = heap.pop();
    pops++;
    if (pops % 100000 === 0) log(`pops=${pops} heap=${heap.size} best=${best ? best.finalHp : "-"} dmg=${st.dmg} hp=${st.hp} atk=${st.atk} def=${st.def} ky=${st.ky} kb=${st.kb} pick=${st.pick}`);

    if (best && st.hp + totalPotionHp - potionStart - st.f <= best.finalHp) continue;

    // 可达 blocker
    const reach = [];
    for (let bi = 0; bi < model.blockers.length; bi++) {
      if ((st.blkMask >> BigInt(bi)) & 1n) continue;
      const b = model.blockers[bi];
      let ok = false;
      for (const c of b.adj) if (((st.compMask >> BigInt(c)) & 1n) === 1n) { ok = true; break; }
      if (!ok) for (const bj of b.adjBlockers) if (((st.blkMask >> BigInt(bj)) & 1n) === 1n) { ok = true; break; }
      if (ok) reach.push(bi);
    }

    // centerFly：从已开组件飞到对称组件（消耗 1 个飞行器）
    if (st.fly > 0 && model.flyTo && model.flyTo.size) {
      for (let c1 = 0; c1 < model.nComp; c1++) {
        if (((st.compMask >> BigInt(c1)) & 1n) === 0n) continue;
        const tg = model.flyTo.get(c1);
        if (!tg) continue;
        for (const c2 of tg) {
          if (((st.compMask >> BigInt(c2)) & 1n) === 1n) continue;
          const ns = Object.assign({}, st);
          ns.fly = st.fly - 1;
          ns.compMask = st.compMask | (1n << BigInt(c2));
          model.applyItems(ns, c2);
          if (ns.hp <= 0) continue;
          ns.depth = st.depth + 1;
          ns.parent = st;
          ns.via = -1;
          ns.flyComp = c2;
          const k = keyOf(ns);
          const prev = seen.get(k);
          if (prev && prev.dmg <= ns.dmg && prev.hp >= ns.hp) continue;
          seen.set(k, { dmg: ns.dmg, hp: ns.hp });
          ns.f = ns.dmg + heuristic(ns);
          states.push(ns);
          heap.push(ns);
        }
      }
    }

    for (const bi of reach) {
      const b = model.blockers[bi];
      if (bi === bossBi) {
        const d = model.enemyDamage(b.enemyId, st.atk, st.def);
        if (d == null || d >= st.hp) continue;
        const finalHp = st.hp - d;
        if (!best || finalHp > best.finalHp) {
          best = { finalHp, dmg: st.dmg + d, bossDmg: d, state: st };
          log(`new best finalHp=${finalHp} atk=${st.atk} def=${st.def} hp=${st.hp} bossDmg=${d} dmg=${st.dmg}`);
        }
        continue;
      }
      const freshComps = b.adj.filter((c) => ((st.compMask >> BigInt(c)) & 1n) === 0n);
      const freshBlk = b.adjBlockers.some((bj) => ((st.blkMask >> BigInt(bj)) & 1n) === 0n);
      if (!freshComps.length && !freshBlk) continue;

      const push = (ns) => {
        if (ns.hp <= 0) return;
        if (prunedByGate(ns)) return;
        ns.blkMask |= 1n << BigInt(bi);
        for (const c of freshComps) { ns.compMask |= 1n << BigInt(c); model.applyItems(ns, c); }
        ns.depth = st.depth + 1;
        ns.parent = st;
        ns.via = bi;
        const k = keyOf(ns);
        const prev = seen.get(k);
        if (prev && prev.dmg <= ns.dmg && prev.hp >= ns.hp) return;
        seen.set(k, { dmg: ns.dmg, hp: ns.hp });
        ns.f = ns.dmg + heuristic(ns);
        states.push(ns);
        heap.push(ns);
      };

      if (b.kind === "wall") {
        if (!b.canBreak || st.pick <= 0) continue;
        const ns = Object.assign({}, st); ns.pick--; push(ns);
      } else if (b.kind === "door") {
        if (b.doorColor === "yellow") { if (st.ky <= 0) continue; const ns = Object.assign({}, st); ns.ky--; push(ns); }
        else if (b.doorColor === "blue") { if (st.kb <= 0) continue; const ns = Object.assign({}, st); ns.kb--; push(ns); }
        else if (b.doorColor === "red") { if (st.kr <= 0) continue; const ns = Object.assign({}, st); ns.kr--; push(ns); }
      } else if (b.kind === "enemy") {
        const d = model.enemyDamage(b.enemyId, st.atk, st.def);
        if (d != null && d < st.hp) { const ns = Object.assign({}, st); ns.hp -= d; ns.dmg += d; push(ns); }
        // 用炸弹替代战斗：必须把"炸了哪个"记进状态，回路时执行器才能照做
        if (st.bomb > 0) { const ns = Object.assign({}, st); ns.bomb--; ns.bombedNow = true; push(ns); }
      }
    }
  }
  log(`done pops=${pops} states=${states.length} seen=${seen.size} ms=${Date.now() - t0}`);
  return { best, pops, states, seen };
}

export function reconstructPath(best) {
  const chain = [];
  let cur = best.state;
  while (cur) { if (cur.via != null) chain.push({ via: cur.via, st: cur }); cur = cur.parent; }
  return chain.reverse();
}

// 深度优先 + 最优优先排序：门/墙（0 掉血）先走，怪物按掉血从少到多，
// 用 (compMask, blkMask, 资源) 的记忆化剪枝。先找到"任意可行解"，再谈优化。
export function dfsRoute(model, opts = {}) {
  const { bossCell, deadlineMs = 300_000, log = () => {}, maxStates = 4_000_000 } = opts;
  const t0 = Date.now();
  const bossBi = model.blockerAt.get(bossCell);
  const keyOf = (s) => `${s.compMask}|${s.blkMask}|${s.ky},${s.kb},${s.kr},${s.pick},${s.bomb}`;

  const start = {
    compMask: 1n << BigInt(model.startComp), blkMask: 0n,
    hp: model.hero.hp, atk: model.hero.atk, def: model.hero.def, mdef: model.hero.mdef || 0,
    ky: model.initial.ky, kb: model.initial.kb, kr: model.initial.kr, pick: model.initial.pick, bomb: model.initial.bomb, fly: model.initial.fly,
    dmg: 0, depth: 0, parent: null, via: null,
  };
  model.applyItems(start, model.startComp);

  const memo = new Map();
  let best = null, visited = 0;

  const valueOf = (comps) => {
    let v = 0;
    for (const c of comps) for (const it of model.compItems[c]) {
      const id = it.id;
      if (model.keyHp[id]) v += model.keyHp[id];
      else if (id === "redGem") v += 150;      // 攻宝石估值
      else if (id === "blueGem") v += 120;
      else if (id === "yellowKey") v += 400;   // 钥匙很关键
      else if (id === "blueKey") v += 500;
      else if (id === "pickaxe") v += 500;
      else if (id === "bomb") v += 300;
      else if (id === "centerFly") v += 100;
      else v += 20;
    }
    return v;
  };

  const stack = [start];
  while (stack.length) {
    if ((visited & 1023) === 0 && Date.now() - t0 > deadlineMs) { log("deadline"); break; }
    const st = stack.pop();
    visited++;
    if (visited > maxStates) { log("maxStates"); break; }

    const reach = [];
    for (let bi = 0; bi < model.blockers.length; bi++) {
      if ((st.blkMask >> BigInt(bi)) & 1n) continue;
      const b = model.blockers[bi];
      let ok = false;
      for (const c of b.adj) if (((st.compMask >> BigInt(c)) & 1n) === 1n) { ok = true; break; }
      if (!ok) for (const bj of b.adjBlockers) if (((st.blkMask >> BigInt(bj)) & 1n) === 1n) { ok = true; break; }
      if (ok) reach.push(bi);
    }

    const children = [];
    for (const bi of reach) {
      const b = model.blockers[bi];
      if (bi === bossBi) {
        const d = model.enemyDamage(b.enemyId, st.atk, st.def);
        if (d == null || d >= st.hp) continue;
        const finalHp = st.hp - d;
        if (!best || finalHp > best.finalHp) {
          best = { finalHp, dmg: st.dmg + d, bossDmg: d, state: st };
          log(`new best finalHp=${finalHp} atk=${st.atk} def=${st.def} hp=${st.hp} bossDmg=${d} dmg=${st.dmg} depth=${st.depth}`);
        }
        continue;
      }
      const fresh = b.adj.filter((c) => ((st.compMask >> BigInt(c)) & 1n) === 0n);
      const freshBlk = b.adjBlockers.some((bj) => ((st.blkMask >> BigInt(bj)) & 1n) === 0n);
      if (!fresh.length && !freshBlk) continue;

      let cost = null, ns = null;
      if (b.kind === "wall") {
        if (!b.canBreak || st.pick <= 0) continue;
        ns = Object.assign({}, st); ns.pick--; cost = 0;
      } else if (b.kind === "door") {
        if (b.doorColor === "yellow") { if (st.ky <= 0) continue; ns = Object.assign({}, st); ns.ky--; }
        else if (b.doorColor === "blue") { if (st.kb <= 0) continue; ns = Object.assign({}, st); ns.kb--; }
        else if (b.doorColor === "red") { if (st.kr <= 0) continue; ns = Object.assign({}, st); ns.kr--; }
        else continue;
        cost = 0;
      } else if (b.kind === "enemy") {
        const d = model.enemyDamage(b.enemyId, st.atk, st.def);
        if (d == null || d >= st.hp) {
          if (st.bomb <= 0) continue;
          ns = Object.assign({}, st); ns.bomb--; cost = 0;
        } else {
          ns = Object.assign({}, st); ns.hp -= d; ns.dmg += d; cost = d;
        }
      } else continue;

      ns.blkMask |= 1n << BigInt(bi);
      for (const c of fresh) { ns.compMask |= 1n << BigInt(c); model.applyItems(ns, c); }
      ns.depth = st.depth + 1;
      ns.parent = st; ns.via = bi;
      if (ns.hp <= 0) continue;
      const k = keyOf(ns);
      const prev = memo.get(k);
      if (prev != null && prev >= ns.hp) continue;
      memo.set(k, ns.hp);
      children.push({ ns, cost, gain: valueOf(fresh) });
    }

    // 先走 0 掉血 && 有收益的；再按 掉血 - 收益 排序
    children.sort((a, b) => (a.cost - a.gain * 0.15) - (b.cost - b.gain * 0.15));
    // 逆序入栈，保证最优的先出
    for (let i = children.length - 1; i >= 0; i--) stack.push(children[i].ns);
  }
  log(`done visited=${visited} memo=${memo.size} ms=${Date.now() - t0}`);
  return { best, pops: visited, states: [start], seen: memo };
}
