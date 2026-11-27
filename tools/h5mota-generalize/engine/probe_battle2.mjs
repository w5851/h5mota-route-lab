// 进入敌人格后完全不输入，观察战斗何时结算
import { launch, openTower, startGame } from "./driver.mjs";

const name = process.argv[2] || "Orange3";
const browser = await launch();
const { page } = await openTower(browser, name, { log: (s) => console.log(s) });
await startGame(page, { log: (s) => console.log(s) });
const st = () => page.evaluate(() => ({
  pos: core.getHeroLoc("x") + "," + core.getHeroLoc("y"), hp: core.status.hero.hp,
  evId: core.status.event ? core.status.event.id : null, lock: core.status.lockControl,
  over: core.status.gameOver,
}));
const mv = (d) => page.evaluate((dir) => new Promise((res) => { core.control.moveHero(dir, () => res()); setTimeout(res, 3000); }), d);
await mv("up"); await page.waitForTimeout(500); console.log("up1", JSON.stringify(await st()));
await mv("up"); console.log("up2", JSON.stringify(await st()));
for (let i = 0; i < 12; i++) {
  await page.waitForTimeout(1000);
  console.log(`t+${i + 1}s`, JSON.stringify(await st()));
}
await browser.close();
