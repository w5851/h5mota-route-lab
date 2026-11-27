async page => {
  const r = await page.evaluate(async () => {
    try { core.control.unLockControl(); } catch (e) {}
    const snap = () => ({ steps: core.status.hero.steps, hp: core.status.hero.hp, x: core.getHeroLoc("x"), y: core.getHeroLoc("y") });
    const out = { start: snap(), log: [] };
    const dirs = ["down", "up", "left", "right"];
    for (let i = 0; i < 10; i++) {
      const before = snap();
      const d = dirs[i % 4];
      try { core.control.moveHero(d); } catch (e) { out.log.push({ err: String(e).slice(0, 60) }); break; }
      await new Promise((s) => setTimeout(s, 500));
      const after = snap();
      out.log.push({ dir: d, moved: after.x !== before.x || after.y !== before.y, ...after });
      if (after.hp <= 0) break;
    }
    return out;
  });
  return r;
}
