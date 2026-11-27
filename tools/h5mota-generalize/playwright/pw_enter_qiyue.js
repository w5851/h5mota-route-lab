async page => {
  const log = [];
  // 点掉若干开场文字框
  for (let i = 0; i < 6; i++) {
    const st = await page.evaluate(() => ({ floorId: core.status.floorId, xy: [core.getHeroLoc("x"), core.getHeroLoc("y")] }));
    if (st.floorId) { log.push("floor loaded after " + i + " clicks"); break; }
    await page.mouse.click(716, 360);
    await page.waitForTimeout(700);
    log.push("click " + i);
  }
  await page.waitForTimeout(1500);
  const st = await page.evaluate(() => ({
    floorId: core.status.floorId,
    xy: [core.getHeroLoc("x"), core.getHeroLoc("y")],
    hp: core.status.hero.hp, atk: core.status.hero.atk, def: core.status.hero.def, money: core.status.hero.money,
    hard: core.status.hard,
    flags: Object.keys(core.status.flags || {}).slice(0, 15),
  }));
  return { log, st };
}
