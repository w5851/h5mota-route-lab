async page => {
  const r = await page.evaluate(async () => {
    const snap = () => ({
      steps: core.status.hero.steps, hp: core.status.hero.hp,
      x: core.getHeroLoc("x"), y: core.getHeroLoc("y"), dir: core.getHeroLoc("direction"),
      lock: core.status.lockControl,
    });
    const out = { log: [] };
    try { core.control.unLockControl(); } catch (e) { out.unlockErr = String(e).slice(0, 60); }
    out.log.push(snap());
    // 方向 0 试走一步
    for (let i = 0; i < 12; i++) {
      try { core.control.moveHero(core.getHeroLoc("direction")); } catch (e) { out.log.push({ err: String(e).slice(0, 80) }); break; }
      await new Promise((s) => setTimeout(s, 260));
      out.log.push(snap());
      if (core.status.hero.hp <= 0) break;
    }
    return out;
  });
  return r;
}
