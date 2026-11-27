async page => {
  const wait = (ms) => page.waitForTimeout(ms);
  await page.goto("https://h5mota.com/games/GLWSmallmotatwo/", { waitUntil: "load", timeout: 60000 });
  await wait(3000);
  const r = await page.evaluate(() => {
    const out = {};
    try { out.specials = core.enemys.getSpecials().map((x) => x[0] + ":" + x[1]); } catch (e) { out.err = String(e).slice(0, 80); }
    // 本塔出现的敌人
    const ids = ["bluePriest", "bigBat", "blackSlime", "slimelord", "redSlime", "greenSlime", "blueGateKeeper", "bat", "brownWizard", "yellowGateKeeper", "redWizard", "redKing", "swordsman", "redBat"];
    out.enemys = ids.map((id) => {
      const e = core.material.enemys[id];
      return e ? { id, hp: e.hp, atk: e.atk, def: e.def, money: e.money, special: e.special } : { id, missing: true };
    });
    return out;
  });
  return r;
}
