// 通用回放：按"收集所有可达道具 → 进 boss"执行，并逐步核对引擎状态
import fs from "node:fs";
import path from "node:path";
import { launch, openTower, startGame, getState } from "./driver.mjs";
import { moveStep, bfsPath, dirOf } from "./replay_lib.mjs";

const WORK = process.env.H5MOTA_WORK || ".";
const name = process.argv[2] || "BlueTower";
const bx = Number(process.argv[3]), by = Number(process.argv[4]);

const { buildModel } = await import("file:///C:/Users/mobu/Desktop/mota/repo/tools/h5mota-generalize/lib/model.mjs");
const model = buildModel(name);
const W = model.W, H = model.H;
const bossCell = by * W + bx;

const exp = {
  hp: model.hero.hp,
  atk: model.hero.atk,
  def: model.hero.def,
  ky: 0, kb: 0,
  pick: model.initial.pick,
  bomb: model.initial.bomb,
};

function applyItemModel(id) {
  if (model.keyHp[id]) exp.hp += model.keyHp[id];
  else if (id === "redGem") exp.atk += model.gem.redGem;
  else if (id === "blueGem") exp.def += model.gem.blueGem;
  else if (id === "yellowKey") exp.ky++;
  else if (id === "blueKey") exp.kb++;
  else if (id === "pickaxe") exp.pick++;
  else if (id === "bomb") exp.bomb++;
}

const walkable = new Set();
for (let i = 0; i < model.N; i++) if (model.comp[i] >= 0) walkable.add(i);

const itemCells = model.cells.map((c, i) => (c.type === "item" ? i : -1)).filter((i) => i >= 0);

const browser = await launch();
const { page } = await openTower(browser, name, { log: (s) => console.log(s) });
const st0 = await startGame(page, { log: (s) => console.log(s) });
console.log("ENGINE start", JSON.stringify(st0));

const collected = new Set();
for (const it of model.compItems[model.startComp]) {
  // 只有站在起始格上的道具才算已拾取（引擎同样如此）
  if (it.cell === st0.pos[1] * W + st0.pos[0]) { collected.add(it.cell); applyItemModel(it.id); }
}
console.log("MODEL start", JSON.stringify(exp), "pos", model.hero.loc.x + "," + model.hero.loc.y);
if (st0.hp !== exp.hp || st0.atk !== exp.atk || st0.def !== exp.def) {
  console.log("!! initial state mismatch, abort");
  await browser.close();
  process.exit(1);
}

let pos = st0.pos[1] * W + st0.pos[0];
let moves = 0;
const mismatches = [];

async function go(target) {
  const path = bfsPath(model, pos, target, walkable);
  if (!path) { console.log("NO PATH", pos, "->", target); return false; }
  for (let i = 1; i < path.length; i++) {
    const d = dirOf(path[i - 1], path[i], W);
    const r = await moveStep(page, d);
    moves++;
    const planX = path[i] % W, planY = (path[i] / W) | 0;
    const engPos = r.pos ? r.pos.split(",").map(Number) : null;
    if (!engPos || engPos[0] !== planX || engPos[1] !== planY) {
      console.log(`!! 位置不一致: 计划 (${planX},${planY}) 实际 ${r.pos} dir=${d} (第 ${moves} 步) target=${target % W},${(target / W) | 0}`);
      return false;
    }
    pos = path[i];
    const c = model.cells[pos];
    if (c.type === "item" && !collected.has(pos)) {
      collected.add(pos);
      applyItemModel(c.itemId);
    }
    const st = await getState(page);
    if (st.hp !== exp.hp || st.atk !== exp.atk || st.def !== exp.def) {
      mismatches.push({
        at: `${pos % W},${(pos / W) | 0}`,
        engine: { hp: st.hp, atk: st.atk, def: st.def },
        model: { hp: exp.hp, atk: exp.atk, def: exp.def },
      });
      exp.hp = st.hp; exp.atk = st.atk; exp.def = st.def;
    }
    if (st.win) { console.log("WIN at", pos); return true; }
  }
  return true;
}

for (const it of itemCells) {
  if (collected.has(it)) continue;
  const ok = await go(it);
  if (!ok) break;
}
console.log(`collect done: moves=${moves} collected=${collected.size}/${itemCells.length} hp=${exp.hp} atk=${exp.atk} def=${exp.def}`);

const adj = [];
for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
  const nx = bx + dx, ny = by + dy;
  if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
  const ni = ny * W + nx;
  if (walkable.has(ni)) adj.push(ni);
}
console.log("boss neighbors:", adj.map((i) => `${i % W},${(i / W) | 0}`).join(" "));
let preBoss = null, postBoss = null;
if (adj.length) {
  await go(adj[0]);
  preBoss = await getState(page);
  console.log("pre-boss state", JSON.stringify(preBoss));
  const d = dirOf(pos, bossCell, W);
  const r = await moveStep(page, d);
  await page.waitForTimeout(1500);
  postBoss = await getState(page);
  console.log("post-boss state", JSON.stringify(postBoss), "moveResult", JSON.stringify(r));
  const st2 = await page.evaluate(() => ({
    played: core.status.played,
    gameOver: core.status.gameOver,
    win: core.status.win,
    hp: core.status.hero ? core.status.hero.hp : null,
    steps: core.status.hero ? core.status.hero.steps : null,
  }));
  console.log("ENGINE status", JSON.stringify(st2));
}
await page.screenshot({ path: `C:/Users/mobu/Desktop/mota/work/replay_${name}.png` });
console.log("mismatches count", mismatches.length, JSON.stringify(mismatches.slice(0, 5)));

const out = { name, boss: [bx, by], moves, preBoss, postBoss, modelFinal: exp, mismatches };
fs.writeFileSync(path.join(WORK, `replay_${name}.json`), JSON.stringify(out, null, 1), "utf8");
await browser.close();
