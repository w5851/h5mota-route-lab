async page => {
  const wait = (ms) => page.waitForTimeout(ms);
  const log = [];
  await page.goto("https://h5mota.com/games/DD459No2/", { waitUntil: "load", timeout: 60000 });
  await wait(3500);
  await page.locator("span.startButton", { hasText: "开始游戏" }).first().click();
  await wait(1200);
  try {
    const go = page.locator("span.startButton", { hasText: "出发拯救dd" }).first();
    if (await go.count()) { await go.click({ force: true }); log.push("clicked 出发"); }
  } catch (e) { log.push("fail: " + e.message.slice(0, 60)); }
  await wait(2500);
  for (let i = 0; i < 6; i++) { await page.mouse.click(640, 360); await wait(600); }
  const st = await page.evaluate(() => ({ played: core.status.played, floorId: core.status.floorId, hasHero: !!core.status.hero }));
  log.push(st);
  if (!st.hasHero) return { log, aborted: true };

  const r = await page.evaluate(async () => {
    try { core.control.unLockControl(); } catch (e) {}
    const ids = ["zombieKnight", "bat", "greenSlime", "ghostSoldier", "skeleton", "bigBat", "goldSlimelord",
                 "skeletonCaptain", "skeletonWarrior", "yellowGateKeeper", "yellowKnight", "rock", "redSlime",
                 "redBat", "brownWizard"];
    const h0 = core.status.hero;
    const out = { hero: { hp: h0.hp, atk: h0.atk, def: h0.def }, rows: [], err: null };
    const mk = (a, d) => Object.assign({}, h0, { atk: a, def: d });
    try { core.status.hero = mk(8, 3); out.probe = core.enemys.getDamage(ids[0]); } catch (e) { out.err = String(e).slice(0, 120); }
    for (const id of ids) {
      const row = { id, v: {} };
      for (let a = 5; a <= 45; a++) {
        for (let d = 0; d <= 45; d++) {
          core.status.hero = mk(a, d);
          let v; try { v = core.enemys.getDamage(id); } catch (e) { v = -2; }
          row.v[a + "," + d] = v == null ? -1 : v;
        }
      }
      out.rows.push(row);
    }
    return out;
  });
  return { log, r };
}
