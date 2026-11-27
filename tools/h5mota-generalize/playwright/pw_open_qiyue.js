async page => {
  await page.goto("https://h5mota.com/games/qiyuehuoshan/", { waitUntil: "load", timeout: 60000 });
  await page.waitForTimeout(4000);
  const info = await page.evaluate(() => {
    const out = { hasCore: typeof core !== "undefined" };
    if (out.hasCore) {
      out.floorId = core.status && core.status.floorId;
      if (core.status && core.status.hero) {
        const h = core.status.hero;
        out.hero = { hp: h.hp, atk: h.atk, def: h.def, money: h.money };
      }
      out.enemyCount = core.material && core.material.enemys ? Object.keys(core.material.enemys).length : 0;
      out.started = !!(core.status && core.status.played);
    }
    return out;
  });
  return info;
}
