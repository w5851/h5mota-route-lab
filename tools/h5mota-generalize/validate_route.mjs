// 校验 route_<塔>.json 在模型里是否真的可执行（逐步检查可达性 + 资源 + 掉血）
import fs from "node:fs";
import path from "node:path";
import { buildModel } from "./lib/model.mjs";

const WORK = process.env.H5MOTA_WORK || ".";
const name = process.argv[2];
const route = JSON.parse(fs.readFileSync(path.join(WORK, `route_${name}.json`), "utf8"));
const t = buildModel(name);
const W = t.W;

const st = {
  compMask: 1n << BigInt(t.startComp), blkMask: 0n,
  hp: t.hero.hp, atk: t.hero.atk, def: t.hero.def,
  ky: t.initial.ky, kb: t.initial.kb, kr: t.initial.kr,
  pick: t.initial.pick, bomb: t.initial.bomb,
};
t.applyItems(st, t.startComp);
console.log(`start hp=${st.hp} atk=${st.atk} def=${st.def} k=${st.ky}/${st.kb}/${st.kr} pick=${st.pick}`);

let bad = 0;
for (let i = 0; i < route.steps.length; i++) {
  const s = route.steps[i];
  const bi = t.blockerAt.get(s.y * W + s.x);
  if (bi == null) { console.log(`#${i + 1} ${s.id}(${s.x},${s.y}) 不是 blocker`); bad++; break; }
  const b = t.blockers[bi];
  const reach = [];
  for (const c of b.adj) if (((st.compMask >> BigInt(c)) & 1n) === 1n) reach.push("adj" + c);
  for (const bj of b.adjBlockers) if (((st.blkMask >> BigInt(bj)) & 1n) === 1n) reach.push("blk" + bj);
  if (!reach.length) { console.log(`#${i + 1} ${s.kind}:${s.id}(${s.x},${s.y}) **不可达**`); bad++; break; }
  // 支付
  if (b.kind === "door") {
    const c = b.doorColor;
    if (c === "yellow") { if (st.ky <= 0) { console.log(`#${i + 1} 缺黄钥匙`); bad++; break; } st.ky--; }
    else if (c === "blue") { if (st.kb <= 0) { console.log(`#${i + 1} 缺蓝钥匙`); bad++; break; } st.kb--; }
    else if (c === "red") { if (st.kr <= 0) { console.log(`#${i + 1} 缺红钥匙`); bad++; break; } st.kr--; }
    else { console.log(`#${i + 1} 特殊门 ${b.id} 无法支付`); bad++; break; }
  } else if (b.kind === "enemy") {
    const d = t.enemyDamage(b.enemyId, st.atk, st.def);
    if (d == null) { console.log(`#${i + 1} ${b.id} 打不过(atk=${st.atk},def=${st.def})`); bad++; break; }
    if (d >= st.hp) { console.log(`#${i + 1} ${b.id} 伤害 ${d} >= hp ${st.hp}`); bad++; break; }
    st.hp -= d;
  } else if (b.kind === "wall") {
    if (st.pick <= 0) { console.log(`#${i + 1} 缺镐 (wall ${b.id})`); bad++; break; }
    st.pick--;
  } else { console.log(`#${i + 1} ${b.id} 类型 ${b.kind} 无法支付`); bad++; break; }
  st.blkMask |= 1n << BigInt(bi);
  for (const c of b.adj) { if (((st.compMask >> BigInt(c)) & 1n) === 0n) { st.compMask |= 1n << BigInt(c); t.applyItems(st, c); } }
}
console.log(`末态 hp=${st.hp} atk=${st.atk} def=${st.def} k=${st.ky}/${st.kb}/${st.kr} pick=${st.pick} 错误=${bad}`);
