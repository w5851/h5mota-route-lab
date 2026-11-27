// 导出某塔的引擎伤害真值表 + 初始状态核对
import { launch, openTower, startGame, getState, saveDamage } from "./driver.mjs";

const name = process.argv[2] || "DD459No2";
const log = (s) => console.log(s);

const browser = await launch();
try {
  const { page } = await openTower(browser, name, { log });
  const st = await startGame(page, { log });
  console.log("STATE", JSON.stringify(st));
  const { outPath, raw } = await saveDamage(page, name);
  console.log("saved", outPath, "rows", raw.rows.length, "err", raw.err);
  // 打印初始攻防下的伤害，便于和本地公式对齐
  const atk = st.atk, def = st.def;
  const line = raw.rows.map((r) => `${r.id}=${r.v[atk + "," + def]}`).join(" ");
  console.log(`dmg@${atk}/${def}: ${line}`);
} finally {
  await browser.close();
}
