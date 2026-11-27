async page => {
  await page.goto("https://h5mota.com/games/DD459No2/", { waitUntil: "load", timeout: 60000 });
  await page.waitForTimeout(3500);
  const info = await page.evaluate(() => ({
    buttons: Array.from(document.querySelectorAll("span.startButton, .startButton")).map((b) => ({
      t: (b.innerText || "").trim(), vis: !!(b.offsetWidth || b.offsetHeight),
    })),
    played: core.status && core.status.played,
    hasHero: !!(core.status && core.status.hero),
    levelChoose: main.levelChoose ? main.levelChoose.map((x) => x[0]) : null,
  }));
  return info;
}
