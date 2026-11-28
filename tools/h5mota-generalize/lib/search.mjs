// 区域图搜索：两种模式
//  dijkstra —— 最小化累计掉血（最优但状态爆炸，只适合小图）
//  greedy   —— 优先扩展"当前若去打 boss 能拿到的终局 HP"最高的状态（实用）
// 状态 = (已访问连通块集合, 黄钥匙, 蓝钥匙, 镐, 炸弹, 红钥匙)，通过 blocker 扩张
class Heap {
  constructor() { this.a = []; }
  push(item) {
    const a = this.a; a.push(item);
    let i = a.length - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (a[p].pri <= a[i].pri) break; [a[p], a[i]] = [a[i], a[p]]; i = p; }
  }
  pop() {
    const a = this.a; const top = a[0]; const last = a.pop();
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1; let m = i;
        if (l < a.length && a[l].pri < a[m].pri) m = l;
        if (r < a.length && a[r].pri < a[m].pri) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]]; i = m;
      }
    }
    return top;
  }
  get size() { return this.a.length; }
}

export function searchRoute(model, opts = {}) {
  const { bossCell, maxPops = 3_000_000, log = () => {}, mode = "greedy", deadlineMs = 0 } = opts;
  const t0 = Date.now();
  const bossBlockers = model.blockers.map((b, i) => (b.cell === bossCell ? i : -1)).filter((i) => i >= 0);
  if (!bossBlockers.length) throw new Error("boss cell is not a blocker: " + bossCell);
  const bossBi = bossBlockers[0];

  // 开局道具必须取建模结果，不能在这里另写一份默认值：1minute 的开局是 0 钥匙 0 镐，
  // 旧代码把 pick 写死成 1 会凭空多给一次破墙，搜出的路线在引擎里走不通。
  const start = {
    mask: 1n << BigInt(model.startComp),
    hp: model.hero.hp, atk: model.hero.atk, def: model.hero.def, mdef: model.hero.mdef || 0,
    ky: model.initial.ky, kb: model.initial.kb, kr: model.initial.kr,
    pick: model.initial.pick, bomb: model.initial.bomb, fly: model.initial.fly,
    dmg: 0, depth: 0, parent: null, via: null, pri: 0,
  };
  model.applyItems(start, model.startComp);

  const keyOf = (s) => `${s.mask}|${s.ky},${s.kb},${s.kr},${s.pick},${s.bomb}`;
  const seen = new Map();

  const bossDmgNow = (s) => {
    const d = model.enemyDamage(model.blockers[bossBi].enemyId, s.atk, s.def);
    return d == null ? null : d;
  };
  const score = (s) => {
    const d = bossDmgNow(s);
    const finalIfBoss = d == null ? -1e9 : s.hp - d;
    if (mode === "dijkstra") return s.dmg;
    // greedy: 当前能拿到的终局 HP 越大越好（并轻微惩罚深度，避免刷状态）
    return -(finalIfBoss) + 0.001 * s.depth;
  };
  start.pri = score(start);
  seen.set(keyOf(start), { dmg: start.dmg, hp: start.hp });

  const heap = new Heap();
  heap.push(start);
  const states = [start];
  let pops = 0, best = null;

  const bitsOf = new Map();
  const reachCache = new Map();

  while (heap.size && pops < maxPops) {
    if (deadlineMs && (pops & 1023) === 0 && Date.now() - t0 > deadlineMs) { log("deadline reached"); break; }
    const st = heap.pop();
    pops++;
    if (pops % 200000 === 0) log(`pops=${pops} heap=${heap.size} best=${best ? best.finalHp : "-"} seen=${seen.size} dmg=${st.dmg} hp=${st.hp} atk=${st.atk} def=${st.def}`);

    // 可达 blocker（由已访问块邻接得到）
    let reachable = reachCache.get(st.mask);
    if (!reachable) {
      const set = new Set();
      let m = st.mask, c = 0;
      while (m) {
        if (m & 1n) for (const bi of model.compBlockers[c]) set.add(bi);
        m >>= 1n; c++;
      }
      reachable = [...set];
      reachCache.set(st.mask, reachable);
      if (reachCache.size > 400000) reachCache.clear();
    }

    // 1) 打 boss
    if (reachable.includes(bossBi)) {
      const d = bossDmgNow(st);
      if (d != null && d < st.hp) {
        const finalHp = st.hp - d;
        if (!best || finalHp > best.finalHp) {
          best = { finalHp, dmg: st.dmg + d, bossDmg: d, state: st };
          log(`new best finalHp=${finalHp} (atk=${st.atk} def=${st.def} hp=${st.hp} bossDmg=${d} dmg=${st.dmg})`);
        }
      }
    }

    // 2) 扩张
    for (const bi of reachable) {
      if (bi === bossBi) continue;
      const b = model.blockers[bi];
      const push = (ns) => {
        if (ns.hp <= 0) return;
        ns.depth = st.depth + 1;
        ns.parent = st;
        ns.via = bi;
        ns.pri = score(ns);
        const k = keyOf(ns);
        const prev = seen.get(k);
        if (prev && prev.dmg <= ns.dmg && prev.hp >= ns.hp) return;
        seen.set(k, { dmg: ns.dmg, hp: ns.hp });
        states.push(ns);
        heap.push(ns);
      };
      if (b.kind === "arrow") {
        // 单向边：必须先站在箭头背后那一块，才能跨到正前方那一块；跨过之后不能再从前方跨回来。
        const a = b.arrow;
        if (!a || a.from < 0 || a.to < 0 || a.from === a.to) continue;
        if (((st.mask >> BigInt(a.from)) & 1n) === 0n) continue;
        if (((st.mask >> BigInt(a.to)) & 1n) !== 0n) continue;
        const ns = cloneState(st);
        ns.mask |= 1n << BigInt(a.to);
        model.applyItems(ns, a.to);
        push(ns);
        continue;
      }
      const fresh = b.adj.filter((c) => ((st.mask >> BigInt(c)) & 1n) === 0n);
      if (!fresh.length) continue;

      if (b.kind === "wall") {
        if (!b.canBreak || st.pick <= 0) continue;
        const ns = cloneState(st);
        ns.pick--;
        enterComps(model, ns, fresh);
        push(ns);
      } else if (b.kind === "door") {
        const color = b.doorColor;
        if (color === "yellow") { if (st.ky <= 0) continue; const ns = cloneState(st); ns.ky--; enterComps(model, ns, fresh); push(ns); }
        else if (color === "blue") { if (st.kb <= 0) continue; const ns = cloneState(st); ns.kb--; enterComps(model, ns, fresh); push(ns); }
        else if (color === "red") { if (st.kr <= 0) continue; const ns = cloneState(st); ns.kr--; enterComps(model, ns, fresh); push(ns); }
      } else if (b.kind === "enemy") {
        const d = model.enemyDamage(b.enemyId, st.atk, st.def);
        if (d != null && d < st.hp) {
          const ns = cloneState(st);
          ns.hp -= d; ns.dmg += d;
          enterComps(model, ns, fresh);
          push(ns);
        }
        if (st.bomb > 0) {
          const ns = cloneState(st);
          ns.bomb--;
          enterComps(model, ns, fresh);
          push(ns);
        }
      }
    }
  }
  log(`done pops=${pops} states=${states.length} seen=${seen.size} ms=${Date.now() - t0}`);
  return { best, pops, states, seen };
}

function cloneState(s) {
  return {
    mask: s.mask, hp: s.hp, atk: s.atk, def: s.def, mdef: s.mdef,
    ky: s.ky, kb: s.kb, kr: s.kr, pick: s.pick, bomb: s.bomb, fly: s.fly,
    dmg: s.dmg, depth: s.depth, parent: s.parent, via: s.via, pri: s.pri,
  };
}

function enterComps(model, st, comps) {
  for (const c of comps) {
    st.mask |= 1n << BigInt(c);
    model.applyItems(st, c);
  }
}

export function reconstruct(best) {
  const chain = [];
  let cur = best.state;
  while (cur) {
    if (cur.via != null) chain.push({ via: cur.via, state: cur });
    cur = cur.parent;
  }
  chain.reverse();
  return chain;
}
