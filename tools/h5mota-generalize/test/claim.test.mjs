import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkClaim } from "../check-claim.mjs";

test("only admit a strictly better route with a matching category, native input file, and completed replay", async t => {
  const dir = await mkdtemp(join(tmpdir(), "mota-claim-")); t.after(() => rm(dir,{recursive:true,force:true}));
  const artifacts = {};
  async function put(k, obj, path = k + ".json") {
    const s = typeof obj === "string" ? obj : JSON.stringify(obj);
    const sha256 = createHash("sha256").update(s).digest("hex");
    await writeFile(join(dir,path),s); artifacts[k] = {path,sha256}; return sha256;
  }
  const key = {tower:"fixture",hard:"Easy",ending:"blue",metric:"hp"};
  const sourceSha256 = await put("recordRaw","sample listing", "source.txt");
  const routeSha256 = await put("route",{name:"fixture",hard:"Easy",version:"v1",route:"U1"}, "fixture.h5route");
  const log = {tower:key.tower,version:"v1",inputs:1,routeSha256,gameSha256:"a".repeat(64),
    win:{hard:"Easy",ending:"blue",remaining:0,norank:false},settlement:{score:83,hp:83},errors:[]};
  const replayLogSha256 = await put("replayLog",log,"replay.log");
  const rec = {...key,score:82,sourceUrl:"https://example.org/fixture",sourceSha256,observedAt:"2026-11-28T00:00:00Z"};
  const model = {...key,version:"v1",score:83,routeSha256,gameSha256:"a".repeat(64)};
  const engine = {...model,finalHp:83,run:"native-replay-from-title",outcome:"win",remaining:0,
    inputsConsumed:1,errors:[],winEvidence:"win-event",replayLogSha256};
  await put("record",rec); await put("model",model); await put("engine",engine);
  const file = join(dir,"claim.json");
  async function check(options) {
    await writeFile(file,JSON.stringify({schema:1,codeCommit:"b".repeat(40),reproduce:"node replay.mjs",artifacts}));
    return checkClaim(file,options);
  }
  assert.equal((await check()).status,"evidence-consistent");
  await put("record",{...rec,score:83}); await assert.rejects(check, /strictly above/);
  assert.equal((await check({calibration:true})).status,"calibration-only");
  await put("record",{...rec,ending:"other"}); await assert.rejects(check,/category mismatch/);
  await put("record",rec); await put("model",{...model,routeSha256:"0".repeat(64)}); await assert.rejects(check,/different route/);
  await put("model",model); await put("engine",{...engine,remaining:1}); await assert.rejects(check,/incomplete/);
  await put("engine",{...engine,winEvidence:"gameOver-and-hp"}); await assert.rejects(check,/explicit win/);
  await put("engine",{...engine,score:84,finalHp:84}); await assert.rejects(check,/raw replay/);
  await put("engine",engine); await writeFile(join(dir,"replay.log"),"a different run"); await assert.rejects(check,/hash mismatch/);
});
