// 测试：进入敌人格后，是否需要额外输入才能结算战斗
import { launch, openTower, startGame } from "./driver.mjs";

const name = process.argv[2] || "Orange3";
const browser = await launch();
const { page } = await openTower(browser, name, { log: (s) => console.log(s) });
await startGame(page, { log: (s) => console.log(s) });

const snap = async (tag) => {
  const st = await page.evaluate(() => ({
    pos: core.getHeroLoc("x") + "," + core.getHeroLoc("y"),
    hp: core.status.hero.hp,
    evId: core.status.event ? core.status.event.id : null,
    evQueue: core.status.event && core.status.event.data ? core.status.event.data.length : null,
    lock: core.status.lockControl,
    moving: core.status.heroMoving,
    over: core.status.gameOver,
  }));
  console.log(tag, JSON.stringify(st));
  return st;
};

const mv = (d) => page.evaluate((dir) => new Promise((res) => { core.control.moveHero(dir, () => res()); setTimeout(res, 3000); }), d);

await snap("start");
await mv("up"); await page.waitForTimeout(600); await snap("after up1");
await mv("up"); await page.waitForTimeout(600); await snap("after up2 (应进怪格)");
await page.keyboard.press("Enter"); await page.waitForTimeout(800); await snap("after Enter");
await page.keyboard.press("Enter"); await page.waitForTimeout(800); await snap("after Enter2");
await page.keyboard.press("Space"); await page.waitForTimeout(800); await snap("after Space");
await mv("up"); await page.waitForTimeout(800); await snap("after up3");
await browser.close();
