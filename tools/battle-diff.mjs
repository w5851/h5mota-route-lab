// Compare battle evidence from runtime recordings or existing adapter reports.
// An encounter key includes its coordinate AND occurrence; no matching by name alone.
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";

function normalize(doc) {
  let kind, rows;
  if (Array.isArray(doc.fights)) {
    kind = "runtime-fights";
    rows = doc.fights.map(f => [f.floor,f.x,f.y,f.id,f.damage,f.hp,f.lv,f.money,f.exp]);
  } else if (Array.isArray(doc.ledger)) {
    kind = "search-ledger";
    rows = doc.ledger.map(f => [f.floor,f.x,f.y,f.id,f.damage,f.before,f.lv,f.money,f.exp]);
  } else if (Array.isArray(doc.actions) && doc.baseline && Array.isArray(doc.regions)) {
    kind = "window-ir:modeled-battles";
    rows = doc.actions.filter(f => f.effectKind === "battle").map(f => [f.floorId,f.x,f.y,f.enemyId,f.damage,f.hpBefore]);
  } else if (Array.isArray(doc.events) && Array.isArray(doc.boundaries)) {
    kind = "static-trace:enemy-interactions";
    rows = doc.events.filter(f => f.kind === "enemy").map(f => [f.position.floorId,f.position.x,f.position.y,f.tile.id]);
  } else throw new Error("Unknown input. Expected a runtime fights log, search ledger, window IR, or static trace.");
  return { kind, tower: doc.towerId ?? null, rows: rows.map(([floor,x,y,id,damage,hp,level,money,xp], i) => {
    if (typeof floor !== "string" || !floor || typeof id !== "string" || !id || !Number.isInteger(x) || !Number.isInteger(y))
      throw new Error(`Missing encounter identity in ${kind} row ${i+1}`);
    const fields = {damage,hp,level,money,xp};
    if (Object.values(fields).some(v => v != null && !Number.isFinite(v))) throw new Error(`Invalid battle number in row ${i+1}`);
    return { floor, x, y, id, ...fields, index: i+1 };
  }) };
}

function index(rows) {
  const occurrences = new Map(), keyed = new Map();
  for (const f of rows) {
    const cell = [f.floor, f.x, f.y, f.id], s = JSON.stringify(cell);
    const occurrence = (occurrences.get(s) ?? 0)+1;
    occurrences.set(s, occurrence);
    keyed.set(JSON.stringify([...cell, occurrence]), {...f, occurrence});
  }
  return keyed;
}

export function compareBattles(left, right, {align = "all"} = {}) {
  const a = normalize(left), b = normalize(right);
  if (a.tower && b.tower && a.tower !== b.tower) throw new Error("Different tower ids");
  if (align !== "all" && align !== "right-tail") throw new Error("align must be all or right-tail");
  if (align === "right-tail" && a.rows.length > b.rows.length) throw new Error("Left side longer than right side");
  const skip = align === "right-tail" ? b.rows.length - a.rows.length : 0;
  const A = index(a.rows), B = index(b.rows.slice(skip)), aKeys = [...A.keys()], bKeys = [...B.keys()];
  const summary = Object.fromEntries(["damage","hp","level","money","xp"].map(k => [k, {compared:0, changed:0}]));
  const changes = [], onlyLeft = [], onlyRight = [];
  const identify = f => ({floor:f.floor, x:f.x, y:f.y, id:f.id, occurrence:f.occurrence, index:f.index});
  let damageGain = 0;
  for (const [k, f] of A) {
    const g = B.get(k);
    if (!g) { onlyLeft.push(identify(f)); continue; }
    const differences = {};
    for (const key of Object.keys(summary)) {
      if (f[key] == null || g[key] == null) continue;
      summary[key].compared++;
      if (key === "damage") damageGain += f.damage - g.damage;
      if (f[key] !== g[key]) { differences[key] = [f[key],g[key]]; summary[key].changed++; }
    }
    if (Object.keys(differences).length) changes.push({...identify(f), rightIndex:g.index, differences});
  }
  for (const [k, f] of B) if (!A.has(k)) onlyRight.push(identify(f));
  let commonPrefix = 0;
  while (commonPrefix < Math.min(aKeys.length,bKeys.length) && aKeys[commonPrefix] === bKeys[commonPrefix]) commonPrefix++;
  const total = m => m.size && [...m.values()].every(f => f.damage != null) ? [...m.values()].reduce((s,f) => s+f.damage,0) : null;
  return { schema:"battle-diff/v1", align,
    left:{kind:a.kind,tower:a.tower,count:A.size,totalDamage:total(A)},
    right:{kind:b.kind,tower:b.tower,count:B.size,skippedLeading:skip,totalDamage:total(B)},
    commonPrefix, matched:A.size-onlyLeft.length, onlyLeft, onlyRight, fields:summary,
    matchedDamageSavedOnRight:summary.damage.compared ? damageGain : null, changes };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [left,right,...args] = process.argv.slice(2);
  if (!left || !right) throw new Error("battle-diff LEFT.json RIGHT.json [--align all|right-tail] [--out report.json]");
  let align="all", out;
  for (let i=0; i<args.length; i+=2) {
    if (!args[i+1]) throw new Error("Missing value: "+args[i]);
    if (args[i]==="--out") out=args[i+1];
    else if (args[i]==="--align") align=args[i+1]; else throw new Error("Unknown option: "+args[i]);
  }
  const buffers=await Promise.all([readFile(left),readFile(right)]), [a,b]=buffers.map(v=>JSON.parse(v.toString("utf8")));
  const report=compareBattles(a,b,{align});
  report.inputSHA256=buffers.map(v=>createHash("sha256").update(v).digest("hex"));
  if (out) { await mkdir(dirname(out),{recursive:true}); await writeFile(out,JSON.stringify(report,null,2)+"\n"); }
  else console.log(JSON.stringify(report,null,2));
}
