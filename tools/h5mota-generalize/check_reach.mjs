// 结构可达性 + 最短"付费序列"（忽略资源/血量），用来理解地图骨架
import { buildModel } from "./lib/model.mjs";

const name = process.argv[2] || "DD459No2";
const bx = Number(process.argv[3] ?? 7), by = Number(process.argv[4] ?? 0);
const model = buildModel(name);
const bossCell = by * model.W + bx;
const bossBi = model.blockerAt.get(bossCell);

const key = (cm, bm) => cm.toString() + "|" + bm.toString();
const start = { cm: 1n << BigInt(model.startComp), bm: 0n, parent: null, via: null };
const seen = new Map([[key(start.cm, start.bm), null]]);
const q = [start];
let found = null, steps = 0;

while (q.length && steps < 5_000_000) {
  const st = q.shift();
  steps++;
  const reach = [];
  for (let bi = 0; bi < model.blockers.length; bi++) {
    if ((st.bm >> BigInt(bi)) & 1n) continue;
    const b = model.blockers[bi];
    let ok = false;
    for (const c of b.adj) if (((st.cm >> BigInt(c)) & 1n) === 1n) { ok = true; break; }
    if (!ok) for (const bj of b.adjBlockers) if (((st.bm >> BigInt(bj)) & 1n) === 1n) { ok = true; break; }
    if (ok) reach.push(bi);
  }
  for (const bi of reach) {
    const b = model.blockers[bi];
    if (bi === bossBi) { found = st; break; }
    const fresh = b.adj.filter((c) => ((st.cm >> BigInt(c)) & 1n) === 0n);
    if (!fresh.length && !b.adjBlockers.some((bj) => ((st.bm >> BigInt(bj)) & 1n) === 0n)) continue;
    let cm = st.cm, bm = st.bm | (1n << BigInt(bi));
    for (const c of fresh) cm |= 1n << BigInt(c);
    const k = key(cm, bm);
    if (seen.has(k)) continue;
    seen.set(k, st);
    q.push({ cm, bm, parent: st, via: bi });
  }
  if (found) break;
}
console.log(`boss structurally reachable: ${!!found}; BFS states=${steps} seen=${seen.size}`);
if (found) {
  const chain = [];
  let cur = found;
  while (cur) { if (cur.via != null) chain.push(cur.via); cur = cur.parent; }
  chain.reverse();
  let ky = 0, kb = 0, pick = 1, hp = model.hero.hp, atk = model.hero.atk, def = model.hero.def;
  const fmt = [];
  for (const bi of chain) {
    const b = model.blockers[bi];
    let tag = `${b.kind}:${b.id}(${b.x},${b.y})`;
    if (b.kind === "door") { if (b.doorColor === "yellow") { if (ky > 0) ky--; tag += ` [缺钥匙? ${ky < 0}]`; } else if (b.doorColor === "blue") { kb--; } }
    if (b.kind === "wall") { pick--; }
    if (b.kind === "enemy") { const d = model.enemyDamage(b.enemyId, atk, def); tag += ` -${d}`; }
    fmt.push(tag);
  }
  console.log("payment chain (" + chain.length + "):\n" + fmt.join("\n"));
  // 该链条里每种门/墙的用量
  const use = {};
  for (const bi of chain) { const b = model.blockers[bi]; use[b.kind + ":" + b.id] = (use[b.kind + ":" + b.id] || 0) + 1; }
  console.log("payments:", JSON.stringify(use));
}
