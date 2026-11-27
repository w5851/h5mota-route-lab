async page => {
  const res = await page.evaluate(async () => {
    const wait = (ms) => new Promise((s) => setTimeout(s, ms));
    const snap = () => ({ steps: core.status.hero.steps, hp: core.status.hero.hp, x: core.getHeroLoc("x"), y: core.getHeroLoc("y") });
    const out = [];
    out.push({ phase: "start", ...snap() });
    const tryMove = async (dir) => {
      const before = snap();
      core.setHeroLoc("direction", dir);
      try { core.control.moveHero(dir); } catch (e) { return { err: String(e).slice(0, 60) }; }
      await wait(600);
      const after = snap();
      return { dir, moved: after.x !== before.x || after.y !== before.y, ...after };
    };
    for (let i = 0; i < 6; i++) {
      out.push(await tryMove(1)); // 下
      out.push(await tryMove(0)); // 上
    }
    return out;
  });
  return res;
}
