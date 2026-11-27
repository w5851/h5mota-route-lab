async page => {
  const log = [];
  await page.goto("https://h5mota.com/games/qiyuehuoshan/", { waitUntil: "load", timeout: 60000 });
  await page.waitForTimeout(3000);
  try {
    await page.locator("span.startButton", { hasText: "开始游戏" }).first().click();
    log.push("clicked start");
  } catch (e) { log.push("start click fail: " + e.message.slice(0, 60)); }
  await page.waitForTimeout(1500);
  // 面板可见性
  const panel = await page.evaluate(() => ({
    diffVisible: Array.from(document.querySelectorAll("span.startButton")).map((b) => ({
      t: b.innerText.trim(), vis: !!(b.offsetWidth || b.offsetHeight),
    })),
  }));
  // 直接点确定
  try {
    const ok = page.locator("button", { hasText: /^确定$/ }).first();
    if (await ok.count() && await ok.isVisible()) { await ok.click(); log.push("clicked ok"); }
    else log.push("ok not visible");
  } catch (e) { log.push("ok fail: " + e.message.slice(0, 60)); }
  await page.waitForTimeout(4000);
  const st = await page.evaluate(() => ({
    played: !!core.status.played,
    floorId: core.status.floorId,
    xy: [core.getHeroLoc("x"), core.getHeroLoc("y")],
    hard: core.status.hard,
    hp: core.status.hero && core.status.hero.hp,
  }));
  return { log, panel, st };
}
