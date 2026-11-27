async page => {
  await page.goto("https://h5mota.com/games/GLWSmallmotatwo/", { waitUntil: "load", timeout: 60000 });
  await page.waitForTimeout(3500);
  const r = await page.evaluate(() => {
    const out = { hasMaterial: typeof core !== "undefined" && !!core.material };
    try {
      const ie = core.material.itemEffect || {};
      out.effects = Object.fromEntries(
        ["redPotion", "bluePotion", "yellowPotion", "greenPotion", "redGem", "blueGem", "greenGem", "sword1", "shield1", "yellowKey", "blueKey", "redKey"]
          .filter((k) => ie[k])
          .map((k) => [k, String(ie[k]).replace(/\s+/g, " ").slice(0, 160)])
      );
    } catch (e) { out.err = String(e).slice(0, 100); }
    out.values = core.values ? { redGem: core.values.redGem, blueGem: core.values.blueGem, greenGem: core.values.greenGem, redPotion: core.values.redPotion, bluePotion: core.values.bluePotion, greenPotion: core.values.greenPotion } : null;
    return out;
  });
  return r;
}
