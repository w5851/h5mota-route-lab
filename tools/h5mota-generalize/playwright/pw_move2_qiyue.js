async page => {
  const log = [];
  await page.goto("https://h5mota.com/games/qiyuehuoshan/", { waitUntil: "load", timeout: 60000 });
  await page.waitForTimeout(3500);
  await page.locator("span.startButton", { hasText: "开始游戏" }).first().click();
  await page.waitForTimeout(2500);
  // 点掉开场文字
  for (let i = 0; i < 4; i++) { await page.mouse.click(640, 360); await page.waitForTimeout(600); }
  const st1 = await page.evaluate(() => ({ played: !!core.status.played, floorId: core.status.floorId, lock: core.status.lockControl, steps: core.status.hero.steps }));
  log.push({ st1 });

  const res = await page.evaluate(async () => {
    const snap = () => ({ steps: core.status.hero.steps, hp: core.status.hero.hp, x: core.getHeroLoc("x"), y: core.getHeroLoc("y"), lock: core.status.lockControl });
    const out = [];
    try { core.control.unLockControl(); } catch (e) { out.push({ unlockErr: String(e).slice(0, 50) }); }
    out.push(snap());
    for (let i = 0; i < 12; i++) {
      try { core.control.moveHero(core.getHeroLoc("direction")); } catch (e) { out.push({ err: String(e).slice(0, 90) }); break; }
      await new Promise((s) => setTimeout(s, 280));
      out.push(snap());
      if (core.status.hero.hp <= 0) break;
    }
    return out;
  });
  return { log, res };
}
