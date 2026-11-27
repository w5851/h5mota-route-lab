// 决定性探查：走到敌人格后，该格 block 还在吗？battle 是否被"跳过"？
import { launch, openTower, startGame } from "./driver.mjs";

const name = process.argv[2] || "Orange3";
const browser = await launch();
const { page } = await openTower(browser, name, { log: (s) => console.log(s) });
await startGame(page, { log: (s) => console.log(s) });

const inspect = (tag) => page.evaluate((t) => {
  const fid = core.status.floorId;
  const b = core.getBlock(6, 10);
  const raw = core.status.maps[fid].blocks[10] ? core.status.maps[fid].blocks[10][6] : null;
  return {
    tag: t,
    pos: core.getHeroLoc("x") + "," + core.getHeroLoc("y"),
    hp: core.status.hero.hp,
    block: b ? { id: b.event && b.event.id, cls: b.event && b.event.cls, disable: b.disable, noPass: b.noPass } : null,
    rawBlock: raw ? { number: raw.number, disable: raw.disable, event: raw.event ? { id: raw.event.id, cls: raw.event.cls } : null } : null,
    noPass: core.noPass(6, 10),
    battleLog: (window.__battles || []).slice(-6),
  };
}, tag);

await page.evaluate(() => {
  window.__battles = [];
  const ob = core.events.beforeBattle;
  core.events.beforeBattle = function (id, x, y, ...rest) {
    window.__battles.push({ id, x, y });
    return ob.apply(this, [id, x, y, ...rest]);
  };
});

console.log(JSON.stringify(await inspect("before"), null, 1));
const mv = (d) => page.evaluate((dir) => new Promise((res) => { core.control.moveHero(dir, () => res()); setTimeout(res, 3000); }), d);
await mv("up"); await page.waitForTimeout(400);
console.log(JSON.stringify(await inspect("after up1"), null, 1));
await mv("up"); await page.waitForTimeout(600);
console.log(JSON.stringify(await inspect("after up2"), null, 1));
await mv("up"); await page.waitForTimeout(1200);
console.log(JSON.stringify(await inspect("after up3"), null, 1));
await browser.close();
