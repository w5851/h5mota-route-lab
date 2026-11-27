// 读引擎里每种道具的真实效果（药水值/宝石加成），用来核对模型
import { launch, openTower, startGame } from "./driver.mjs";

const name = process.argv[2];
const browser = await launch();
const { page } = await openTower(browser, name, { log: () => {} });
await startGame(page, { log: () => {} });
const out = await page.evaluate(() => {
  const res = {};
  const items = core.material.items || {};
  for (const [id, it] of Object.entries(items)) {
    if (it.itemEffect) res[id] = it.itemEffect;
  }
  return res;
});
console.log(JSON.stringify(out, null, 1));
await browser.close();
