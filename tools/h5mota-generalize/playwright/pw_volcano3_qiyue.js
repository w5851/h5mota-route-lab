async page => {
  const wait = (ms) => page.waitForTimeout(ms);
  await page.goto("https://h5mota.com/games/qiyuehuoshan/", { waitUntil: "load", timeout: 60000 });
  await wait(3500);
  await page.locator("span.startButton", { hasText: "开始游戏" }).first().click();
  await wait(2500);
  for (let i = 0; i < 4; i++) { await page.mouse.click(640, 360); await wait(700); }

  const res = await page.evaluate(async () => {
    const sleep = (ms) => new Promise((s) => setTimeout(s, ms));
    const out = { probe: {} };
    // 就绪检查：等 blocks 出现 y=14 这一行
    for (let i = 0; i < 60; i++) {
      const ok = core.status.maps && core.status.maps["MT0"] && core.status.maps["MT0"].blocks;
      if (ok) {
        const keys = Object.keys(ok);
        out.probe.blockCount = keys.length;
        out.probe.hasHeroCell = !!ok["7,14"];
        if (keys.length > 100 && out.probe.hasHeroCell) break;
      }
      await sleep(300);
    }
    out.probe.floorId = core.status.floorId;
    out.probe.hero = core.getHeroLoc("x") + "," + core.getHeroLoc("y");
    out.probe.getBlock = (() => { try { const b = core.getBlock(7, 14); return b ? Object.keys(b).slice(0, 5) : null; } catch (e) { return "ERR:" + String(e).slice(0, 40); } })();
    try { core.control.unLockControl(); } catch (e) {}
    const log = [];
    for (let i = 0; i < 12; i++) {
      const before = { steps: core.status.hero.steps, hp: core.status.hero.hp, x: core.getHeroLoc("x"), y: core.getHeroLoc("y") };
      const dir = before.y === 14 ? 0 : 1;
      try { core.control.moveHero(dir); } catch (e) { log.push({ err: String(e).slice(0, 70) }); break; }
      await sleep(700);
      const after = { steps: core.status.hero.steps, hp: core.status.hero.hp, x: core.getHeroLoc("x"), y: core.getHeroLoc("y") };
      log.push({ dir, moved: after.x !== before.x || after.y !== before.y, ...after });
      if (after.hp <= 0) break;
    }
    out.log = log;
    return out;
  });
  return res;
}
