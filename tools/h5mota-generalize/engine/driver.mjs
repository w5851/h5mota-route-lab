// 引擎驱动：打开 h5mota 塔，启动游戏，导出伤害真值表与状态读取工具。
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

export const WORK = process.env.H5MOTA_WORK || ".";

export function towerDir(name) {
  return path.join(WORK, "towers", name);
}

export function readJsonVar(text) {
  let body = text.slice(text.indexOf("=") + 1).trim();
  if (body.endsWith(";")) body = body.slice(0, -1);
  return JSON.parse(body);
}

export async function launch(opts = {}) {
  return chromium.launch({ headless: true, args: ["--disable-dev-shm-usage", "--mute-audio"],
    ...(process.env.H5MOTA_BROWSER_PATH ? {executablePath:process.env.H5MOTA_BROWSER_PATH} : {}), ...opts });
}

// 打开塔主页，等待 core 就绪
export async function openTower(browser, name, { log = () => {} } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => {
    const s = String(e);
    if (!/play\(\) failed/.test(s)) log("[pageerror] " + s.slice(0, 200));
  });
  const url = `https://h5mota.com/games/${name}/`;
  await page.goto(url, { waitUntil: "load", timeout: 90000 });
  await page.waitForFunction(() => typeof window.core !== "undefined" && window.core.status, null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  return { ctx, page, url };
}

// 开局：直接调用引擎 API core.events.startGame("")，再用键盘推进开场剧情
// （h5mota 的标题界面是 canvas 自绘的，DOM 按钮点了没反应，不要浪费时间点它）
export async function startGame(page, { maxPresses = 30, log = () => {} } = {}) {
  await page.evaluate(() => {
    try { core.events.startGame(""); } catch (e) { console.log("startGame err " + e); }
  });
  await page.waitForTimeout(2000);
  let st = await getState(page);
  for (let i = 0; i < maxPresses && !st.floorId; i++) {
    // 有些塔开场是 choices（选项）事件：Enter 选不中时用方向键换个选项再 Enter
    if (i % 3 === 2) {
      await page.keyboard.press("ArrowDown");
      await page.waitForTimeout(120);
    }
    await page.keyboard.press("Enter");
    await page.waitForTimeout(280);
    // 选项界面有时要点画面/按空格确认
    if (i % 5 === 4) {
      await page.keyboard.press("Space");
      await page.waitForTimeout(150);
    }
    st = await getState(page);
  }
  if (st.floorId) {
    // 进场后可能还有"开场剧情"在发道具（钥匙/镐/炸弹）：继续推进到真正空闲，
    // 否则模型算初始道具会跟引擎对不上（1minute 就是黄钥匙+蓝钥匙+镐各 1）
    for (let i = 0; i < 25; i++) {
      const busy = await page.evaluate(() => !!(core.status.event && core.status.event.id));
      if (!busy) break;
      await page.keyboard.press("Enter");
      await page.waitForTimeout(220);
    }
    // 确保控制权解锁
    await page.evaluate(() => { try { if (core.status.lockControl) core.control.unLockControl(); } catch (e) {} });
    await page.waitForTimeout(200);
    st = await getState(page);
    log("started on " + st.floorId + " pos=" + st.pos + " keys=" + st.yellowKey + "/" + st.blueKey + " pick=" + st.pickaxe);
  } else {
    log("start FAILED, state=" + JSON.stringify(st));
  }
  return st;
}

export async function getState(page) {
  return await page.evaluate(() => {
    const h = core.status.hero;
    if (!h) return { noHero: true, played: core.status.played, lock: core.status.lockControl };
    const items = h.items || {};
    const keys = items.keys || {};
    const tools = items.tools || {};
    // 不同塔把钥匙放在 items.keys 或 items.tools，两者都读
    const get = (name) => (keys[name] || 0) + (tools[name] || 0);
    return {
      played: core.status.played,
      floorId: core.status.floorId,
      pos: [core.getHeroLoc("x"), core.getHeroLoc("y")],
      hp: h.hp, atk: h.atk, def: h.def, mdef: h.mdef, money: h.money, exp: h.exp, lv: h.lv,
      yellowKey: get("yellowKey"), blueKey: get("blueKey"), redKey: get("redKey"),
      pickaxe: get("pickaxe"), bomb: get("bomb"), fly: get("fly"),
      lock: core.status.lockControl,
      steps: h.steps,
      event: !!core.status.event && core.status.event.id != null ? core.status.event.id : null,
      // 这个引擎版本没有 core.status.win：通关的表现是 gameOver=true 且英雄还活着
      win: !!core.status.win || (!!core.status.gameOver && !!core.status.hero && core.status.hero.hp > 0),
      gameOver: !!core.status.gameOver,
    };
  });
}

export function enemyIds(name) {
  const t = readJsonVar(fs.readFileSync(path.join(towerDir(name), "enemys.js"), "utf8"));
  return Object.keys(t);
}

// 导出伤害真值表：每个敌人 × atk 5..45 × def 0..45
export async function probeDamage(page, ids, { minAtk = 5, maxAtk = 45, minDef = 0, maxDef = 45 } = {}) {
  return await page.evaluate(async ({ ids, minAtk, maxAtk, minDef, maxDef }) => {
    try { core.control.unLockControl(); } catch (e) {}
    const h0 = Object.assign({}, core.status.hero);
    const out = { hero: { hp: h0.hp, atk: h0.atk, def: h0.def }, rows: [], err: null };
    const mk = (a, d) => Object.assign({}, h0, { atk: a, def: d });
    core.status.hero = mk(h0.atk, h0.def);
    try { out.sample = core.enemys.getDamage(ids[0]); } catch (e) { out.err = String(e).slice(0, 200); }
    for (const id of ids) {
      const row = { id, v: {} };
      for (let a = minAtk; a <= maxAtk; a++) {
        for (let d = minDef; d <= maxDef; d++) {
          core.status.hero = mk(a, d);
          let v;
          try { v = core.enemys.getDamage(id); } catch (e) { v = -2; }
          row.v[a + "," + d] = v == null ? -1 : v;
        }
      }
      out.rows.push(row);
    }
    core.status.hero = h0;
    return out;
  }, { ids, minAtk, maxAtk, minDef, maxDef });
}

export async function saveDamage(page, name) {
  const ids = enemyIds(name);
  const raw = await probeDamage(page, ids);
  const outPath = path.join(WORK, `dmg_${name}.json`);
  fs.writeFileSync(outPath, JSON.stringify(raw, null, 0), "utf8");
  return { outPath, ids, raw };
}
