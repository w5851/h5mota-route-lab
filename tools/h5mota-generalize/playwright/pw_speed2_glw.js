async page => {
  const wait = (ms) => page.waitForTimeout(ms);
  await page.goto("https://h5mota.com/games/GLWSmallmotatwo/", { waitUntil: "load", timeout: 60000 });
  await wait(3500);
  await page.locator("span.startButton", { hasText: "开始游戏" }).first().click();
  await wait(2500);
  for (let i = 0; i < 4; i++) { await page.mouse.click(640, 360); await wait(600); }

  const r = await page.evaluate(async () => {
    const sleep = (ms) => new Promise((s) => setTimeout(s, ms));
    try { core.control.unLockControl(); } catch (e) {}
    core.values.moveSpeed = 0;
    const F = core.status.floorId;
    const g0 = {
      hero: core.clone(core.status.hero),
      blocks: core.clone(core.status.maps[F].blocks),
      flags: core.clone(core.status.flags),
      route: core.clone(core.status.route),
    };
    const restore = () => {
      core.status.hero = core.clone(g0.hero);
      core.status.maps[F].blocks = core.clone(g0.blocks);
      core.status.flags = core.clone(g0.flags);
      core.status.route = core.clone(g0.route);
    };
    const t0 = performance.now();
    let n = 0;
    for (let i = 0; i < 40; i++) {
      restore();
      try { core.control.moveHero("up"); } catch (e) {}
      await sleep(0);
      n++;
    }
    const dt = performance.now() - t0;
    return { moves: n, ms: Math.round(dt), perMove: +(dt / n).toFixed(2), xy: [core.getHeroLoc("x"), core.getHeroLoc("y")] };
  });
  return r;
}
