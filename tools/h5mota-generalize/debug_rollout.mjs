// 调试：单次 rollout 逐步打印
import { buildModel } from "./lib/model.mjs";

const name = process.argv[2] || "AppleHut";
const bx = Number(process.argv[3]), by = Number(process.argv[4]);
const model = buildModel(name);
const bossCell = by * model.W + bx;
const bossBi = model.blockerAt.get(bossCell);
const bossId = model.blockers[bossBi].enemyId;
const dmgAt = (a, d) => { const v = model.enemyDamage(bossId, a, d); return v == null ? 1e9 : v; };

const st = {
  compMask: 1n << BigInt(model.startComp), blkMask: 0n,
  hp: model.hero.hp, atk: model.hero.atk, def: model.hero.def,
  ky: model.initial.ky, kb: model.initial.kb, kr: model.initial.kr,
  pick: model.initial.pick, bomb: model.initial.bomb, fly: model.initial.fly,
};
model.applyItems(st, model.startComp);
console.log("start", st.hp, st.atk, st.def, "ky", st.ky, "kb", st.kb, "pick", st.pick, "bossDmg", dmgAt(st.atk, st.def));

for (let step = 0; step < 25; step++) {
  const cur = dmgAt(st.atk, st.def);
  const vAtk = Math.max(0, cur - dmgAt(st.atk + 1, st.def));
  const vDef = Math.max(0, cur - dmgAt(st.atk, st.def + 1));
  const valueOfItem = (id) => {
    if (model.keyHp[id]) return model.keyHp[id];
    if (id === "redGem") return vAtk * 1.15;
    if (id === "blueGem") return vDef * 1.15;
    if (id === "greenGem") return 30;
    if (["yellowKey", "blueKey", "redKey"].includes(id)) return 900;
    if (id === "pickaxe") return 850;
    if (id === "bomb") return 400;
    return 20;
  };
  const cands = [];
  for (let bi = 0; bi < model.blockers.length; bi++) {
    if ((st.blkMask >> BigInt(bi)) & 1n) continue;
    const b = model.blockers[bi];
    let ok = false;
    for (const c of b.adj) if (((st.compMask >> BigInt(c)) & 1n) === 1n) { ok = true; break; }
    if (!ok) for (const bj of b.adjBlockers) if (((st.blkMask >> BigInt(bj)) & 1n) === 1n) { ok = true; break; }
    if (!ok) continue;
    if (bi === bossBi) { cands.push({ bi, b, value: 0, boss: true }); continue; }
    const newComps = b.adj.filter((c) => ((st.compMask >> BigInt(c)) & 1n) === 0n);
    const hasNewBlk = b.adjBlockers.some((bj) => ((st.blkMask >> BigInt(bj)) & 1n) === 0n);
    if (!newComps.length && !hasNewBlk) continue;
    let legal = true, dmgCost = 0;
    if (b.kind === "wall") legal = st.pick > 0;
    else if (b.kind === "door") {
      if (b.doorColor === "yellow") legal = st.ky > 0;
      else if (b.doorColor === "blue") legal = st.kb > 0;
      else if (b.doorColor === "red") legal = st.kr > 0;
      else legal = false;
    } else if (b.kind === "enemy") {
      const d = model.enemyDamage(b.enemyId, st.atk, st.def);
      if (d != null && d < st.hp) dmgCost = d; else if (st.bomb > 0) dmgCost = 0; else legal = false;
    } else legal = false;
    if (!legal) continue;
    const value = newComps.reduce((acc, c) => acc + model.compItems[c].reduce((a2, it) => a2 + valueOfItem(it.id), 0), 0);
    cands.push({ bi, b, value, dmgCost, newComps, score: value - dmgCost });
  }
  if (!cands.length) { console.log("no candidates at step", step); break; }
  cands.sort((a, b) => b.score - a.score);
  const ch = cands[0];
  console.log(`step ${step}: hp=${st.hp} atk=${st.atk} def=${st.def} ky=${st.ky} kb=${st.kb} pick=${st.pick} | cands=${cands.length} top=${ch.b.kind}:${ch.b.id}(${ch.b.x},${ch.b.y}) score=${ch.score} bossDmgNow=${cur}`);
  if (ch.boss) { console.log("BOSS affordable, final", st.hp - dmgAt(st.atk, st.def)); break; }
  if (ch.b.kind === "wall") st.pick--;
  else if (ch.b.kind === "door") {
    if (ch.b.doorColor === "yellow") st.ky--;
    else if (ch.b.doorColor === "blue") st.kb--;
    else st.kr--;
  } else if (ch.b.kind === "enemy") {
    if (ch.dmgCost > 0) { st.hp -= ch.dmgCost; } else st.bomb--;
  }
  st.blkMask |= 1n << BigInt(ch.bi);
  for (const c of ch.newComps) { st.compMask |= 1n << BigInt(c); model.applyItems(st, c); }
}
