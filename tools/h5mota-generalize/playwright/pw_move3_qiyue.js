async page => {
  const res = await page.evaluate(async () => {
    const snap = () => ({
      steps: core.status.hero.steps, hp: core.status.hero.hp,
      x: core.getHeroLoc("x"), y: core.getHeroLoc("y"),
      moving: core.status.heroMoving, lock: core.status.lockControl,
    });
    const out = [];
    const wait = (ms) => new Promise((s) => setTimeout(s, ms));
    out.push(snap());
    for (let i = 0; i < 15; i++) {
      // 等到不移动为止
      for (let g = 0; g < 40 && (core.status.heroMoving !== 0 || core.status.lockControl); g++) await wait(200);
      try { core.control.moveHero(core.getHeroLoc("direction")); } catch (e) { out.push({ err: String(e).slice(0, 80) }); break; }
      await wait(500);
      out.push(snap());
      if (core.status.hero.hp <= 0) break;
    }
    return out;
  });
  return res;
}
