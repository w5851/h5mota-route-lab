import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { analyzeFloorResources } from "../dist/floorResources.js";

async function fixture(t, map, additions = {}) {
  const root = await mkdtemp(join(tmpdir(), "floor-resources-"));
  t.after(() => rm(root, {recursive: true, force: true}));
  await mkdir(join(root, "floors"));
  const files = {
    "data.js": "var data_test = {firstData:{name:'fixture'},main:{floorIds:['F']}}",
    "maps.js": "var maps_test = " + JSON.stringify({
      1:{cls:"terrains",id:"wall"}, 2:{cls:"enemys",id:"xp"}, 3:{cls:"enemy48",id:"gold"}, 4:{cls:"items",id:"gem"}
    }),
    "enemys.js": "var enemys_test = {xp:{exp:9,money:1},gold:{exp:1,money:9}}",
    "floors/F.js": "main.floors.F = " + JSON.stringify({floorId:"F",map,...additions})
  };
  await Promise.all(Object.entries(files).map(([f,s]) => writeFile(join(root,f),s)));
  return (o={}) => analyzeFloorResources({project:root, floor:"F", startX:0, startY:0, ...o});
}

test("each metric has its own witness; two copies behind different enemies do not coexist after one kill", async t => {
  const run = await fixture(t, [[4,2,0,3,4]]);
  const r = await run({startX:2,prefixDepth:2});
  assert.deepEqual(r.layers.map(l => [l.kills,l.masks,l.maxBaseXp,l.maxBaseGold,l.maxReachableCopies.gem]),
    [[0,1,0,0,0],[1,2,9,9,1],[2,1,10,10,2]]);
  assert.equal(r.layers[1].xpWitnessMask, "0x1"); assert.equal(r.layers[1].goldWitnessMask, "0x2");
  assert.deepEqual(r.earliestItems.map(t => t.enemyIndices), [[0],[1]]);
  assert.equal(r.coverage.stopReason,"exhausted");
  const capped = await run({startX:2,maxMasks:2,prefixDepth:2});
  assert.deepEqual(capped.coverage,{masksAnalyzed:1,lastCompleteDepth:0,stopReason:"mask-limit"});
  assert.deepEqual(capped.layers, r.layers.slice(0,1));
  assert.equal(capped.prefix.length,1);
  assert.deepEqual(capped.earliestItems,r.earliestItems);
});

test("blocked shop and passable exit can be approached but never connect regions", async t => {
  const run = await fixture(t, [[4,1,2,0,0,4]], {events:{"1,0":[{type:"openShop",id:"s"}]},changeFloor:{"4,0":{}}});
  const r = await run({startX:3,prefixDepth:2});
  assert.deepEqual(r.earliestTerminals.map(p => [p.minKills,p.enemyIndices]), [[1,[0]],[0,[]]]);
  assert.deepEqual(r.earliestItems.map(p => p.minKills),[null,null]);
  assert.deepEqual(r.prefix.map(p => p.accessibleShops),[[],["s"]]);
});

test("enemy 33 is distinct; a capped search still finds the minimum for a distant item", async t => {
  const run = await fixture(t, [[0,...Array(33).fill(2),4]]);
  const r = await run({maxDepth:33,maxMasks:34});
  assert.equal(r.layers.at(-1).xpWitnessMask,"0x1ffffffff");
  assert.equal(r.layers.at(-1).maxBaseXp,297);
  assert.equal(r.earliestItems[0].minKills,33);
  assert.equal((await run({maxDepth:0})).earliestItems[0].minKills,33);
});
