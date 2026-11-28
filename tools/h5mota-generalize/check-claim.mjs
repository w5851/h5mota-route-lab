// Cheap admission check for a DS result packet. It checks the supplied evidence;
// The native replay is a separate machine step. This checks the resulting packet.
import { createHash } from "node:crypto";
import { readFile, realpath } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

export async function checkClaim(packet, { calibration = false } = {}) {
  const must = (ok, message) => { if (!ok) throw new Error(message); };
  const root = await realpath(dirname(resolve(packet)));
  const m = JSON.parse(await readFile(packet, "utf8"));
  must(m.schema === 1, "unsupported claim schema");
  must(/^[a-f\d]{40}$/.test(m.codeCommit) && typeof m.reproduce === "string" && m.reproduce.trim().length, "missing code commit or reproduction command");
  const files = new Set();
  async function evidence(k, json = true) {
    const e = m.artifacts?.[k];
    must(typeof e?.path === "string" && !isAbsolute(e.path) && /^[a-f\d]{64}$/.test(e.sha256), "missing file/hash: " + k);
    const p = await realpath(resolve(root, e.path)), rel = relative(root, p);
    must(rel && rel !== ".." && !rel.startsWith(".." + sep) && !isAbsolute(rel) && !files.has(p), "invalid or reused artifact: " + k);
    files.add(p);
    const buf = await readFile(p);
    must(buf.length > 0 && createHash("sha256").update(buf).digest("hex") === e.sha256, "hash mismatch: " + k);
    return json ? JSON.parse(buf.toString("utf8").replace(/^\ufeff/, "")) : null;
  }
  const rec = await evidence("record"), model = await evidence("model"), engine = await evidence("engine");
  const route = await evidence("route");
  await evidence("recordRaw", false);
  const log = await evidence("replayLog");
  must(typeof rec.tower === "string" && rec.tower.length && typeof rec.hard === "string" &&
    typeof rec.ending === "string" && typeof rec.metric === "string" && rec.metric.length, "missing score category");
  must(/^https?:\/\//i.test(rec.sourceUrl) && !isNaN(Date.parse(rec.observedAt)) && m.artifacts.recordRaw.sha256 === rec.sourceSha256, "missing record provenance");
  for (const [k, obj] of [["model",model],["engine",engine]]) {
    for (const field of ["tower","hard","ending","metric"]) must(rec[field] === obj[field], k + " category mismatch: " + field);
    must(obj.routeSha256 === m.artifacts.route.sha256, k + " used a different route");
  }
  must(route.name === rec.tower && route.hard === rec.hard && route.version === engine.version &&
    route.version === model.version && typeof route.version === "string" && route.version.length &&
    typeof route.route === "string" && route.route.length, "native replay header/payload mismatch");
  must(/^[a-f\d]{64}$/.test(model.gameSha256) && engine.gameSha256 === model.gameSha256, "game content mismatch");
  if (route.seed !== undefined) must(route.seed === model.seed && route.seed === engine.seed, "replay seed mismatch");
  must(engine.run === "native-replay-from-title" && engine.outcome === "win" && engine.remaining === 0 &&
    engine.inputsConsumed > 0 && Number.isSafeInteger(engine.inputsConsumed) &&
    Array.isArray(engine.errors) && !engine.errors.length && engine.replayLogSha256 === m.artifacts.replayLog.sha256, "incomplete or failed native replay");
  must(["win-event","settlement-screen"].includes(engine.winEvidence), "missing explicit win evidence");
  must(log.routeSha256 === engine.routeSha256 && log.gameSha256 === engine.gameSha256 &&
    log.tower === engine.tower && log.version === engine.version &&
    log.inputs === engine.inputsConsumed && !log.lose && !log.error && Array.isArray(log.errors) && !log.errors.length &&
    log.win?.ending === engine.ending && log.win?.hard === engine.hard && log.win?.remaining === 0 &&
    log.win?.norank === false && log.settlement?.hp === engine.finalHp && log.settlement?.score === engine.score,
    "raw replay observations disagree with the engine report");
  must(Number.isFinite(engine.finalHp) && [engine.score,model.score,rec.score].every(Number.isFinite), "invalid HP/score");
  must(rec.metric !== "hp" || engine.finalHp === engine.score, "HP is the scoring metric but disagrees with settlement score");
  must(model.score === engine.score, "model and settlement scores disagree");
  if (calibration) must(engine.score === rec.score, "calibration requires an exact tie");
  else must(engine.score > rec.score, "verified improvement requires score strictly above the same record");
  return { status:calibration ? "calibration-only" : "evidence-consistent", tower:rec.tower, hard:rec.hard, ending:rec.ending,
    record:rec.score, score:engine.score, finalHp:engine.finalHp, routeSha256:m.artifacts.route.sha256 };
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { console.log(JSON.stringify(await checkClaim(process.argv[2], {calibration:process.argv[3] === "--calibrate"}), null, 2)); }
  catch (e) { console.error("Claim rejected:", e.message); process.exitCode = 1; }
}
