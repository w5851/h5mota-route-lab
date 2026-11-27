async page => {
  // 点开始游戏
  await page.locator("span.startButton", { hasText: "开始游戏" }).first().click();
  await page.waitForTimeout(800);
  // 选难度：简单
  await page.locator("span.startButton", { hasText: /^简单$/ }).first().click();
  await page.waitForTimeout(500);
  // 确定
  const ok = page.locator("button", { hasText: /^确定$/ }).first();
  if (await ok.count()) await ok.click();
  await page.waitForTimeout(3000);
  const info = await page.evaluate(() => {
    const h = core.status.hero;
    return {
      played: !!core.status.played,
      floorId: core.status.floorId,
      hp: h.hp, hpmax: h.hpmax, atk: h.atk, def: h.def, money: h.money,
      x: core.getHeroLoc("x"), y: core.getHeroLoc("y"),
      flags: Object.keys(core.flags || {}).slice(0, 20),
      hard: core.status.hard,
    };
  });
  return info;
}
