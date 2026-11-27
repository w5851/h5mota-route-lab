// 离线检查：路线每一步的 blocker 是否真的与"已开启区域"相邻（模型自洽性）
import fs from "node:fs";
import path from "node:path";
const LIB = "../lib/";
const { buildModel } = await import(LIB + "model.mjs");

const WORK = process.env.H5MOTA_WORK || ".";
const name = process.argv[2];
const route = JSON.parse(fs.readFileSync(path.join(WORK, `route_${name}.json`), "utf8"));
const rt = JSON.parse(fs.readFileSync(path.join(WORK, `runtime_${name}.json`), "utf8"));
const m = buildModel(name, { runtimeDump: rt });

const opened = new Set([m.startComp]);
console.log(`startComp=${m.startComp} comps=${m.nComp} 路线 ${route.steps.length} 步`);
let bad = 0;
for (let k = 0; k < route.steps.length; k++) {
  const s = route.steps[k];
  const cell = s.y * m.W + s.x;
  const bi = m.blockerAt.get(cell);
  if (bi == null) { console.log(`${k + 1}. ${s.kind}:${s.id}(${s.x},${s.y}) NOT-A-BLOCKER`); bad++; continue; }
  const b = m.blockers[bi];
  const adjacentOpened = (b.adj || []).filter((c) => opened.has(c));
  const ok = adjacentOpened.length > 0;
  if (!ok) bad++;
  console.log(`${k + 1}. ${s.kind}:${s.id}(${s.x},${s.y}) adj=[${(b.adj || []).join(",")}] 相邻已开=${ok ? "YES" : "NO ←"}`);
  for (const c of b.adj || []) opened.add(c);
}
console.log(`不自洽步骤: ${bad}`);
