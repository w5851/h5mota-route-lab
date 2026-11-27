async page => {
  const wait = (ms) => page.waitForTimeout(ms);
  await page.goto("https://h5mota.com/games/qiyuehuoshan/", { waitUntil: "load", timeout: 60000 });
  await wait(3500);
  await page.locator("span.startButton", { hasText: "开始游戏" }).first().click();
  await wait(2500);
  for (let i = 0; i < 4; i++) { await page.mouse.click(640, 360); await wait(600); }

  const res = await page.evaluate(async () => {
    const sleep = (ms) => new Promise((s) => setTimeout(s, ms));
    const snap = () => ({ steps: core.status.hero.steps, hp: core.status.hero.hp, x: core.getHeroLoc("x"), y: core.getHeroLoc("y") });
    const out = [];
    try { core.control.unLockControl(); } catch (e) {}
    out.push({ t: "start", ...snap() });
    for (let i = 0; i < 14; i++) {
      const dir = i % 2 === 0 ? 1 : 0;  // 下、上交替
      const before = snap();
      try { core.control.moveHero(dir); } catch (e) { out.push({ err: String(e).slice(0, 70) }); break; }
      await sleep(650);
      const after = snap();
      out.push({ dir, moved: after.x !== before.x || after.y !== before.y, ...after });
      if (core.status.hero.hp <= 0) break;
    }
    return out;
  });
  return res;
}
