async page => {
  const wait = (ms) => page.waitForTimeout(ms);
  await page.goto("https://h5mota.com/games/DD459No2/", { waitUntil: "load", timeout: 60000 });
  await wait(3500);
  await page.locator("span.startButton", { hasText: "开始游戏" }).first().click();
  await wait(1200);
  try { await page.locator("span.startButton", { hasText: "出发拯救dd" }).first().click({ force: true }); } catch (e) {}
  await wait(2000);
  for (let i = 0; i < 8; i++) { await page.mouse.click(640, 360); await wait(500); }
  const r = await page.evaluate(() => {
    const h = core.status.hero;
    if (!h) return { noHero: true, locked: core.status.lockControl };
    const items = h.items || {};
    return {
      pos: [core.getHeroLoc("x"), core.getHeroLoc("y")],
      hp: h.hp, atk: h.atk, def: h.def, mdef: h.mdef, money: h.money,
      keys: items.keys, tools: items.tools, constants: items.constants,
      lock: core.status.lockControl, floorId: core.status.floorId,
    };
  });
  return r;
}
