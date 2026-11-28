import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { floorData, readProjectFloor } from "../../h5mota-adapter/static-project.mjs";
import { downloadTower } from "../download_tower.mjs";
import { surveyFloor } from "../tile-survey.mjs";

test("packed and split downloads yield the same map; missing a declared floor leaves the old cache intact", async t => {
  const work = await mkdtemp(join(tmpdir(),"mota-layout-")); t.after(() => rm(work,{recursive:true,force:true}));
  const data = "var data_test={main:{floorIds:['A','B']},firstData:{floorId:'A'}}";
  const a = 'main.floors.A={floorId:"A",map:[[0,99,81,20,1]],events:{}}';
  const b = 'main.floors["B"]={floorId:"B",map:[[0]]}';
  const maps={1:{cls:"animates",id:"yellowWall",canBreak:true,doorInfo:{keys:{}}},
    81:{cls:"animates",id:"yellowDoor",trigger:"openDoor"},20:{cls:"enemy48",id:"guard"}};
  const source={"data.js":data,"maps.js":"var maps_t="+JSON.stringify(maps),"enemys.js":"var enemys_t={}","items.js":"var items_t={}"};
  async function get(id, files) {
    return downloadTower(id,{work,fetcher:async u => {
      const key=u.pathname.split("/project/")[1];
      return Object.hasOwn(files,key) ? new Response(files[key]) : new Response("",{status:404});
    }});
  }
  const packed=await get("packed",{...source,"floors.min.js":a+";"+b});
  const split=await get("split",{...source,"floors/A.js":a,"floors/B.js":b});
  const x=await readProjectFloor(packed.dir,"A"), y=await readProjectFloor(split.dir,"A");
  assert.deepEqual(x,y);
  assert.deepEqual(surveyFloor(x,maps).rows,[".?YE#"]);
  assert.equal(surveyFloor(x,maps).totals.enemy,1);
  assert.equal((await readProjectFloor(split.dir,"B")).floorId,"B");
  await assert.rejects(get("split",{...source,"floors/A.js":a}),/floors\/B.js: HTTP 404/);
  assert.equal(await readFile(join(split.dir,"data.js"),"utf8"),data);
  assert.throws(()=>floorData(a+"; console.log('unexpected script')"),/Expected/);
});
