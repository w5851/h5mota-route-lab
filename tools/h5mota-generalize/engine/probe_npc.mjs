// 探查 NPC/choices 交互：站到 NPC 旁边、面向它、按动作键，看事件结构
import { launch, openTower, startGame, getState } from "./driver.mjs";

const name = process.argv[2];
const nx = Number(process.argv[3]), ny = Number(process.argv[4]);
const browser = await launch();
const { page } = await openTower(browser, name, { log: () => {} });
const st0 = await startGame(page, { log: () => {} });
console.log("start", st0.pos, "hp", st0.hp, "tools", JSON.stringify(st0.tools || {}));

const dump = () => page.evaluate(() => ({
  ev: core.status.event ? { id: core.status.event.id, ui: core.status.event.ui, data: core.status.event.data && core.status.event.data.length } : null,
  money: core.status.hero.money, hp: core.status.hero.hp, atk: core.status.hero.atk, def: core.status.hero.def,
  tools: core.status.hero.items.tools, keys: core.status.hero.items.keys,
  lock: core.status.lockControl,
}));

// 走到 NPC 旁边
const hero = st0.pos;
console.log("before", JSON.stringify(await dump()));
// 面向 NPC
const dx = nx - hero[0], dy = ny - hero[1];
const dir = dx === 1 ? "right" : dx === -1 ? "left" : dy === 1 ? "down" : "up";
await page.evaluate((d) => { core.setHeroLoc("direction", d); }, dir);
await page.keyboard.press("Space");
await page.waitForTimeout(800);
console.log("after Space", JSON.stringify(await dump()));
await page.keyboard.press("Enter");
await page.waitForTimeout(800);
console.log("after Enter", JSON.stringify(await dump()));
await page.keyboard.press("Enter");
await page.waitForTimeout(800);
console.log("after Enter2", JSON.stringify(await dump()));
await browser.close();
