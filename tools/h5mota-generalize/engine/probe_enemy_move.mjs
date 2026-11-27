// 敌人是否会自己动？（对比走一步前后的敌人坐标）
import { launch, openTower, startGame } from "./driver.mjs";

const name = process.argv[2] || "Orange3";
const browser = await launch();
const { page } = await openTower(browser, name, { log: (s) => console.log(s) });
await startGame(page, { log: (s) => console.log(s) });

const list = () => page.evaluate(() => {
  const out = [];
  for (let y = 0; y < 13; y++) for (let x = 0; x < 13; x++) {
    const b = core.getBlock(x, y);
    if (b && b.event && String(b.event.cls).indexOf("enem") === 0) out.push(`${b.event.id}@${x},${y}`);
  }
  return out;
});

const before = await list();
console.log("enemies before:", before.join(" "));
const mv = (d) => page.evaluate((dir) => new Promise((res) => { core.control.moveHero(dir, () => res()); setTimeout(res, 3000); }), d);
await mv("up"); await page.waitForTimeout(900);
const after = await list();
console.log("enemies after :", after.join(" "));
console.log("moved:", after.filter((e) => !before.includes(e)).join(" "), "| gone:", before.filter((e) => !after.includes(e)).join(" "));
await browser.close();
