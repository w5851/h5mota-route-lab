async page => {
  const wait = (ms) => page.waitForTimeout(ms);
  await page.goto("https://h5mota.com/games/GLWSmallmotatwo/", { waitUntil: "load", timeout: 60000 });
  await wait(3500);
  await page.locator("span.startButton", { hasText: "开始游戏" }).first().click();
  await wait(2500);
  for (let i = 0; i < 4; i++) { await page.mouse.click(640, 360); await wait(600); }

  const res = await page.evaluate(async () => {
    const sleep = (ms) => new Promise((s) => setTimeout(s, ms));
    try { core.control.unLockControl(); } catch (e) {}
    core.values.moveSpeed = 1;
    const F = core.status.floorId;

    const snapGame = () => ({
      hero: core.clone(core.status.hero),
      blocks: core.clone(core.status.maps[F].blocks),
      flags: core.clone(core.status.flags),
      route: core.clone(core.status.route),
      floorId: F,
    });
    const restoreGame = (g) => {
      core.status.hero = core.clone(g.hero);
      core.status.maps[F].blocks = core.clone(g.blocks);
      core.status.flags = core.clone(g.flags);
      core.status.route = core.clone(g.route);
      core.status.floorId = g.floorId;
      try { core.drawHero(); } catch (e) {}
    };
    const st = () => ({ hp: core.status.hero.hp, atk: core.status.hero.atk, def: core.status.hero.def, steps: core.status.hero.steps, x: core.getHeroLoc("x"), y: core.getHeroLoc("y") });

    const out = { start: st(), trials: [] };
    const g0 = snapGame();
    // 试 4 个方向，各记录结果
    for (const d of ["up", "down", "left", "right"]) {
      restoreGame(g0);
      await sleep(30);
      let err = null;
      try { core.control.moveHero(d); } catch (e) { err = String(e).slice(0, 60); }
      await sleep(180);
      out.trials.push({ d, err, after: st() });
    }
    // 重复同一动作两次，检查确定性
    const repeat = [];
    for (let k = 0; k < 2; k++) {
      restoreGame(g0);
      await sleep(30);
      try { core.control.moveHero("up"); } catch (e) {}
      await sleep(180);
      repeat.push(st());
    }
    out.repeat = repeat;
    out.deterministic = JSON.stringify(repeat[0]) === JSON.stringify(repeat[1]);
    return out;
  });
  return res;
}
