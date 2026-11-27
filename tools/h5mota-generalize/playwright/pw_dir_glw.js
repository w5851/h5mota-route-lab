async page => {
  const r = await page.evaluate(async () => {
    try { core.control.unLockControl(); } catch (e) {}
    const out = { before: core.getHeroLoc("direction"), typeofDir: typeof core.getHeroLoc("direction") };
    try { core.setHeroLoc("direction", 1, true); } catch (e) { out.setErr = String(e).slice(0, 60); }
    out.after = core.getHeroLoc("direction");
    out.scan = core.utils && core.utils.scan ? Object.keys(core.utils.scan) : null;
    const snap = () => ({ steps: core.status.hero.steps, hp: core.status.hero.hp, x: core.getHeroLoc("x"), y: core.getHeroLoc("y") });
    out.log = [];
    for (let i = 0; i < 8; i++) {
      const before = snap();
      try { core.control.moveHero(1); } catch (e) { out.log.push({ err: String(e).slice(0, 60) }); break; }
      await new Promise((s) => setTimeout(s, 500));
      const after = snap();
      out.log.push({ dir: 1, moved: after.x !== before.x || after.y !== before.y, ...after });
    }
    return out;
  });
  return r;
}
