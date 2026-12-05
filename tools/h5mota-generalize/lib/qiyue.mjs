// 七月火山（qiyuehuoshan, Ver 2.7）的第一层动态状态：cishu mod 5 → huoshan，以及 E300 的普通领域伤害。
//
// 规则来源（都在塔工程里，不是猜的）：
//   plugins.js  shengji(): cishu += 1; cishu == 5 → cishu = 0, huoshan += 1
//   functions.js afterBattle / afterOpenDoor / afterGetItem 各调一次 shengji()（战斗、开门、取物计一次）
//   functions.js updateCheckBlock(): 领域范围 range = (enemy.range + huoshan) || 1，格内伤害
//     += (huoshan - max(|dx|,|dy|) + 2) * enemy.value，zoneSquare 决定方形还是十字
//   libs.min.js checkBlock(): 勇士每踏上一格，扣该格的 checkBlock.damage；伤害 >= 当前 HP 时引擎拒绝进入
//   functions.js getDamageInfo(): 战斗伤害 = init + (turn-1)*per + turn*counter - mdef
//
// 这一层只解决“计数”和“领域”两件事。商店、跳跃靴、岩浆、脚本事件一律走 unsupported 缺口，绝不
// 用静态高分冒充路线。
import { readFileSync } from "node:fs";
import { parseMerchants } from "./qiyue-merchant.mjs";
import { join } from "node:path";

const readEval = (file) => {
  const src = readFileSync(file, "utf8");
  const body = src.slice(src.indexOf("=") + 1).trim().replace(/;\s*$/, "");
  return new Function(`return (${body})`)();
};

const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const OPPOSITE = { up: "down", down: "up", left: "right", right: "left" };

// 2.7 的 special 是单值枚举，不是位掩码：core.enemys.hasSpecial(a,b) 对数字直接 a === b。
const hasSpecial = (special, wanted) => {
  if (special == null) return false;
  if (Array.isArray(special)) return special.map(Number).includes(Number(wanted));
  if (typeof special === "string") return Number(special) === Number(wanted);
  return Number(special) === Number(wanted);
};

// functions.js getEnemyInfo()：坚固(3) 把怪物防御抬到 hero_atk-1，模仿(10) 直接抄勇者攻防。
const enemyInfo = (enemy, hero) => {
  const mon = { hp: enemy.hp, atk: enemy.atk, def: enemy.def };
  if (hasSpecial(enemy.special, 10)) { mon.atk = hero.atk; mon.def = hero.def; }
  if (hasSpecial(enemy.special, 3) && mon.def < hero.atk - 1) mon.def = hero.atk - 1;
  return mon;
};

export function loadQiyue({ runtimePath, projectDir }) {
  const dump = JSON.parse(readFileSync(runtimePath, "utf8"));
  const enemys = readEval(join(projectDir, "enemys.js"));
  const itemsJs = readEval(join(projectDir, "items.js"));
  const data = readEval(join(projectDir, "data.js"));
  const W = dump.W, H = dump.H;
  const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? null : dump.cells[y * W + x]);
  const floorsSrc = readFileSync(join(projectDir, "floors.min.js"), "utf8");
  const floorsBox = { main: { floors: {} } };
  new Function("main", floorsSrc + "\n;return main;")(floorsBox.main);
  const floor = Object.values(floorsBox.main.floors)[0];
  return {
    tower: dump.name || dump.tower, version: dump.version, hard: dump.hard, floorId: dump.floorId,
    W, H, at, cells: dump.cells,
    cannotMove: floor.cannotMove || {},
    gentleClick: !!data.flags?.enableGentleClick,
    values: { ...(data.values || {}), ...(dump.values || {}) },
    enemys,
    itemEffect: itemsJs.itemEffect || {},
    afterBattle: dump.afterBattle || {},
    stalls: parseStalls(floor),
    merchants: parseMerchants(floor),
    scriptOpens: parseScriptOpens(floor),
    initial: {
      hp: dump.hero.hp, atk: dump.hero.atk, def: dump.hero.def, mdef: dump.hero.mdef || 0,
      money: data.firstData.hero.money ?? 0,
      keys: { ...(dump.items.keys || {}) },
      tools: { ...(dump.items.tools || {}) },
      constants: { ...(dump.items.constants || {}) },
      loc: { x: dump.hero.loc.x, y: dump.hero.loc.y },
      dir: data.firstData.hero.loc.direction,
      cishu: 0, huoshan: 0,
    },
  };
}

// 本塔的摊位都是 floors.events 里的 action 脚本，形如：
//   "第一次吃掉我需要3金币！"+ 花钱 → item:redJewel+1 → setValue flag:R12=1
//   "第二次吃掉我需要6金币！"+ 花钱 → item:redJewel+1 → hide
// 解析成 { loc, reward, price1, price2|null }，不带 flag 守卫的是单次摊位（买完 hide）。
export function parseStalls(floor) {
  const stalls = {};
  for (const [loc, raw] of Object.entries(floor.events || {})) {
    const ev = Array.isArray(raw) ? raw[0] : raw;
    if (!ev || ev.trigger !== "action") continue;
    const flat = JSON.stringify(ev.data || []);
    const reward = [...flat.matchAll(/"name":"item:([A-Za-z0-9_]+)"/g)].map((m) => m[1])[0];
    if (!reward) continue;
    const prices = [...flat.matchAll(/(\d+)金币/g)].map((m) => Number(m[1]));
    const paid = [...flat.matchAll(/"name":"status:money","value":"status:money-(\d+)"/g)].map((m) => Number(m[1]));
    const twoStage = /"condition":"flag:R\d+==0"/.test(flat) && paid.length >= 2;
    stalls[loc] = { loc, reward, price1: paid[0] ?? prices[0] ?? 0,
      price2: twoStage ? paid[1] : null, closesAfterFirst: !twoStage };
  }
  return stalls;
}

// 钥匙门的钥匙种类：dump 里 doorInfo.keys 是 null（2.7 把钥匙种类编在门 id 里），只能按门 id 认。
export function keyOfDoor(id) {
  if (!id || typeof id !== "string") return null;
  if (/^yellowDoor/.test(id)) return "yellowKey";
  if (/^blueDoor/.test(id)) return "blueKey";
  if (/^redDoor/.test(id)) return "redKey";
  return null;
}

// afterBattle 里的 openDoor 脚本：杀死某格怪以后打开另一个 specialDoor。
export function parseScriptOpens(floor) {
  const opens = {};
  for (const [loc, actions] of Object.entries(floor.afterBattle || {})) {
    const list = (Array.isArray(actions) ? actions : [actions]).filter((a) => a && a.type === "openDoor" && a.loc);
    if (list.length) opens[loc] = list.map((a) => a.loc[0] + "," + a.loc[1]);
  }
  return opens;
}

// plugins.js shengji(): 每次战斗 / 开门 / 取物计一次；满 5 次归零并把 huoshan 加一。
export function shengji(state) {
  state.cishu += 1;
  if (state.cishu === 5) { state.cishu = 0; state.huoshan += 1; }
  return state;
}

// functions.js getDamageInfo() 的移植（不含支援怪、技能、技能塔的 atk 翻倍）。
export function battleDamage(enemy, hero, values) {
  if (hasSpecial(enemy.special, 20) && !hero.items?.cross) return null;
  const info = enemyInfo(enemy, hero);
  let monHp = info.hp;
  let init = 0;
  const heroHp = Math.max(0, hero.hp), heroAtk = Math.max(0, hero.atk), heroDef = Math.max(0, hero.def);
  const heroMdef = Math.max(0, hero.mdef || 0);
  if (hasSpecial(enemy.special, 11)) {
    const v = Math.floor(heroHp * (enemy.value || 0)) || 0;
    if (enemy.add) monHp += v;
    init += v;
  }
  let per = heroDef >= info.atk ? 0 : info.atk - heroDef;
  if (hasSpecial(enemy.special, 2)) per = info.atk;              // 魔攻
  if (per < 0) per = 0;
  if (hasSpecial(enemy.special, 4)) per *= 2;
  if (hasSpecial(enemy.special, 5)) per *= 3;
  if (hasSpecial(enemy.special, 6)) per *= (enemy.n || 4);
  let counter = 0;
  if (hasSpecial(enemy.special, 8)) counter += Math.floor((values.counterAttack ?? 0.1) * heroAtk);
  if (hasSpecial(enemy.special, 1)) init += per;                  // 先攻
  if (hasSpecial(enemy.special, 7)) init += Math.floor((values.breakArmor ?? 0.9) * heroDef);
  if (hasSpecial(enemy.special, 9)) init += Math.floor((values.purify ?? 3) * heroMdef);
  const heroPer = Math.max(heroAtk - info.def, 0);
  if (heroPer <= 0) return null;
  const turn = Math.ceil(monHp / heroPer);
  let damage = init + (turn - 1) * per + turn * counter - heroMdef;
  if (damage < 0) damage = 0;
  return { damage: Math.floor(damage), turn: Math.floor(turn), perDamage: Math.floor(per), initDamage: Math.floor(init) };
}

// functions.js updateCheckBlock()：普通领域（special 15）对全图每格的伤害。
export function zoneDamageMap(load, huoshan) {
  const damage = new Map();
  for (const cell of load.cells) {
    if (!cell.enemyId) continue;
    const enemy = load.enemys[cell.enemyId];
    if (!enemy || !hasSpecial(enemy.special, 15)) continue;
    if (load.at(cell.x, cell.y)?.id !== cell.enemyId) continue;    // 已被打掉的怪不再产生领域
    const range = (Number(enemy.range) || 0) + huoshan || 1;
    const square = enemy.zoneSquare != null ? !!enemy.zoneSquare : false;
    for (let dx = -range; dx <= range; dx++) {
      for (let dy = -range; dy <= range; dy++) {
        if (dx === 0 && dy === 0) continue;
        const nx = cell.x + dx, ny = cell.y + dy;
        if (nx < 0 || ny < 0 || nx >= load.W || ny >= load.H) continue;
        if (!square && Math.abs(dx) + Math.abs(dy) > range) continue;
        const loc = nx + "," + ny;
        const value = (huoshan - Math.max(Math.abs(dx), Math.abs(dy)) + 2) * (enemy.value || 0);
        damage.set(loc, (damage.get(loc) || 0) + value);
      }
    }
  }
  return damage;
}

const itemValue = (load, id) => {
  const eff = String(load.itemEffect[id] || "");
  // items.js: "core.status.hero.hp += core.values.greenPotion * ratio" / "core.status.hero.atk += 5"
  const scaled = eff.match(/core\.status\.hero\.(\w+) \+= core\.values\.(\w+)/);
  if (scaled) return { kind: scaled[1], amount: load.values[scaled[2]] ?? 0 };
  const flat = eff.match(/core\.status\.hero\.(\w+) \+= (\d+)/);
  if (flat) return { kind: flat[1], amount: Number(flat[2]) };
  if (id === "coin") return { kind: "constant", id: "coin" };
  if (/Key$/.test(id)) return { kind: "key", key: id, amount: 1 };
  return null;
};

// 只处理“可静态验证”的动作：走动、捡道具、战斗、钥匙门、跳跃靴商店。其余返回 unsupported 缺口。
export function simulateKeys(load, keys, options = {}) {
  // Work on a copy: pickups and opened doors change the map, and a second simulation must start clean.
  const cells = load.cells.map((c) => ({ ...c }));
  const at = (x, y) => (x < 0 || y < 0 || x >= load.W || y >= load.H ? null : cells[y * load.W + x]);
  const world = { ...load, at, cells };
  const state = { ...load.initial, keys: { ...load.initial.keys }, tools: { ...load.initial.tools },
    constants: { ...(load.initial.constants || {}) },
    loc: { ...load.initial.loc } };
  const steps = [];
  const unsupported = [];
  let zone = zoneDamageMap(world, state.huoshan);
  for (const [i, key] of expandTokens(keys).entries()) {
    const before = snapshot(state);
    // 非方向 token：跳跃靴（实测 qiyue-jump-20261128-a）一次跳两格到当前朝向前方，落点必须没有图块；
    // 消耗一双，不计数、不结算领域伤害。
    if (key === "useJump") {
      const [dx, dy] = DIRS[state.dir] || [0, 0];
      const mid = at(state.loc.x + dx, state.loc.y + dy);
      const landing = at(state.loc.x + 2 * dx, state.loc.y + 2 * dy);
      if (!state.tools.jumpShoes) { unsupported.push({ index: i, key, reason: "no 跳跃靴" }); break; }
      // 实测（qiyue-exec-20261128-d 第 73 键）：跨过钥匙门会顺手把门开掉——扣钥匙并计一次开门。
      let openedKey = null;
      // 实测（qiyue-exec-20261128-d 第 73 / 105 键）：跨过钥匙门时，有钥匙就顺手开掉（扣钥匙 + 计一次），
      // 没钥匙也照样跳过去，门留着。所以这里不因为缺钥匙而拦。
      const midKey = mid && mid.id && mid.trigger === "openDoor" ? keyOfDoor(mid.id) : null;
      if (midKey && (state.keys[midKey] || 0) > 0) {
        state.keys[midKey] -= 1;
        openedKey = midKey;
        mid.id = "";
        shengji(state);
        zone = zoneDamageMap(world, state.huoshan);
      }
      if (!landing || landing.id) { unsupported.push({ index: i, key, reason: "jump landing cell is not empty" }); break; }
      state.tools.jumpShoes -= 1;
      if (!state.tools.jumpShoes) delete state.tools.jumpShoes;
      state.loc = { x: landing.x, y: landing.y };
      steps.push({ index: i, key, event: "jump", moved: true, from: [before.x, before.y],
        to: [landing.x, landing.y], openedKey, before, after: snapshot(state), zone: zoneToObject(zone) });
      continue;
    }
    if (!DIRS[key]) { unsupported.push({ index: i, key, reason: "not a direction" }); break; }
    const [dx, dy] = DIRS[key];
    const nx = state.loc.x + dx, ny = state.loc.y + dy;
    const target = at(nx, ny);
    const here = at(state.loc.x, state.loc.y);
    state.dir = key;                              // 任何一次方向键都会把朝向转过去
    // 箭头：站在箭头上只能顺着箭头走；逆着也进不去（与 神灯塔2 实测一致）
    const arrowOf = (c) => {
      if (!c || !c.cannotOut) return null;
      const free = ["up", "down", "left", "right"].filter((d) => !c.cannotOut.includes(d));
      return free.length === 1 ? free[0] : null;
    };
    if (arrowOf(here) && arrowOf(here) !== key) {
      steps.push({ index: i, key, event: "turn-only", moved: false, note: "站在箭头上，方向不符",
        before, after: snapshot(state), zone: zoneToObject(zone) });
      continue;
    }
    if (!target) { unsupported.push({ index: i, key, reason: "out of map" }); break; }
    if (target.id && arrowOf(target) && arrowOf(target) !== key) {
      steps.push({ index: i, key, event: "blocked-by-arrow", moved: false,
        before, after: snapshot(state), zone: zoneToObject(zone) });
      continue;
    }
    let moved = false;
    if (!target.id || !target.noPass) {
      // 空地或可走过去捡的道具
      state.loc = { x: nx, y: ny };
      moved = true;
      if (target.id && target.trigger === "getItem") {
        const eff = itemValue(load, target.id);
        if (!eff) { unsupported.push({ index: i, key, reason: `item ${target.id} has no static effect` }); break; }
        if (eff.kind === "hp") state.hp += eff.amount;
        else if (eff.kind === "atk") state.atk += eff.amount;
        else if (eff.kind === "def") state.def += eff.amount;
        else if (eff.kind === "mdef") state.mdef += eff.amount;
        else if (eff.kind === "money") state.money += eff.amount;
        else if (eff.kind === "constant") state.constants[eff.id] = (state.constants[eff.id] || 0) + 1;
        else if (eff.kind === "key") state.keys[eff.key] = (state.keys[eff.key] || 0) + eff.amount;
        target.id = "";                            // 捡走后该格变成空地
        shengji(state);
      }
    } else if (target.cls && /^enem/.test(target.cls)) {
      const enemy = load.enemys[target.enemyId];
      const dmg = battleDamage(enemy, { ...state, items: state.tools }, load.values);
      if (!dmg || dmg.damage >= state.hp) {
        // 引擎里打不过只是弹提示、状态不变；按“撞墙”处理，不要中断整段回放
        steps.push({ index: i, key, event: "cannot-win", moved: false, blockedBy: target.id,
          before, after: snapshot(state), zone: zoneToObject(zone) });
        continue;
      }
      state.hp -= dmg.damage;
      const earned = (Number(enemy.money) || 0) * (state.constants.coin ? 2 : 1);
      state.money += earned;
      shengji(state);
      // 实测（qiyue-exec-20261128-g 第 100 键）：杀掉君王怪会触发 afterBattle 的 openDoor 脚本，
      // 那扇 specialDoor 的开门同样是一次计数事件——一次战斗能连跳 2 次 cishu。
      const gates = (load.scriptOpens || {})[target.x + "," + target.y] || [];
      for (let gi = 0; gi < gates.length; gi++) {
        const [gx, gy] = gates[gi].split(",").map(Number);
        const gate = at(gx, gy);
        if (gate && gate.id) { gate.id = ""; shengji(state); }
      }
      if (gates.length) zone = zoneDamageMap(world, state.huoshan);
      target.id = "";                              // 怪死后该格空出来，勇士不移动
      zone = zoneDamageMap(world, state.huoshan);  // 领域源少了一个
      steps.push({ index: i, key, event: "battle", enemy: target.enemyId, damage: dmg.damage,
        before, after: snapshot(state), zone: zoneToObject(zone) });
      continue;
    } else if (target.trigger === "openDoor" && keyOfDoor(target.id)) {
      const k = keyOfDoor(target.id);
      if ((state.keys[k] || 0) <= 0) {
        steps.push({ index: i, key, event: "no-key", moved: false, before, after: snapshot(state), zone: zoneToObject(zone) });
        continue;
      }
      state.keys[k] -= 1;
      shengji(state);
      target.id = "";
    } else if (load.stalls && load.stalls[target.x + "," + target.y]) {
      // 摊位（floors.events 的 action 脚本）：两步摊位先 3 金再 6 金，买满 hide；跳跃靴 1 金；剑盾 20 金。
      const loc = target.x + "," + target.y;
      const stall = load.stalls[loc];
      state.stages = state.stages || {};
      const stage = state.stages[loc] || 0;
      const price = stage === 0 ? stall.price1 : stall.price2;
      if (price == null) {
        steps.push({ index: i, key: key, event: "stall-closed", moved: false, before, after: snapshot(state), zone: zoneToObject(zone) });
        continue;
      }
      if (state.money < price) {
        steps.push({ index: i, key: key, event: "shop-no-money", needed: price, moved: false,
          before, after: snapshot(state), zone: zoneToObject(zone) });
        continue;
      }
      state.money -= price;
      const closes = stage === 1 || stall.closesAfterFirst;
      if (stall.reward === "jumpShoes") state.tools.jumpShoes = (state.tools.jumpShoes || 0) + 1;
      else {
        const eff = itemValue(load, stall.reward);
        if (!eff) { unsupported.push({ index: i, key: key, reason: `stall reward ${stall.reward} has no static effect` }); break; }
        if (eff.kind === "hp") state.hp += eff.amount;
        else if (eff.kind === "atk") state.atk += eff.amount;
        else if (eff.kind === "def") state.def += eff.amount;
        else if (eff.kind === "mdef") state.mdef += eff.amount;
        else if (eff.kind === "money") state.money += eff.amount;
      }
      state.stages[loc] = stage + 1;
      shengji(state);
      // 实测：购买这一下勇士原地不动；摊位 hide 后该格变空地，再按一次才走进去。
      if (closes) target.id = "";
      steps.push({ index: i, key: key, event: "stall", price, stage, close: closes, moved: false,
        before, after: snapshot(state), zone: zoneToObject(zone) });
      zone = zoneDamageMap(world, state.huoshan);
      continue;
    } else if (target.trigger === "action" || target.cls === "npcs") {
      // man / blueJewel / coin 之类的脚本摊位：可能改状态，未建模之前只能报缺口。
      unsupported.push({ index: i, key, reason: `script event ${target.id || target.cls}` });
      break;
    } else {
      // 岩浆、实心墙、买不起的摊位、打不过的怪：按一下只是转身，引擎不改变任何状态。
      steps.push({ index: i, key, event: "blocked", moved: false, blockedBy: target.id || target.cls || "(solid)",
        before, after: snapshot(state), zone: zoneToObject(zone) });
      continue;
    }
    // 每踏上一格结算该格的领域伤害（libs checkBlock）
    let auraDamage = 0;
    if (moved) {
      auraDamage = zone.get(nx + "," + ny) || 0;
      if (auraDamage >= state.hp) { unsupported.push({ index: i, key, reason: "aura damage would kill" }); break; }
      state.hp -= auraDamage;
    }
    zone = zoneDamageMap(world, state.huoshan);
    steps.push({ index: i, key, event: moved ? "move" : "event", moved, auraDamage,
      before, after: snapshot(state), zone: zoneToObject(zone) });
  }
  return { steps, unsupported, final: snapshot(state), zone: zoneToObject(zone) };
}

const zoneToObject = (zone) => {
  const out = {};
  for (const [k, v] of [...zone.entries()].sort()) if (v) out[k] = v;
  return out;
};

function snapshot(s) {
  return { x: s.loc.x, y: s.loc.y, hp: s.hp, atk: s.atk, def: s.def, mdef: s.mdef, money: s.money,
    keys: { ...s.keys }, tools: { ...s.tools }, constants: { ...(s.constants || {}) },
    cishu: s.cishu, huoshan: s.huoshan };
}



// 探针的复合 token 展开成引擎里真实的两下：jumpX = 方向键（转向或走一格）+ 用跳跃靴；
// faceX = 只按一下方向键（期望只是转身）。
export function expandTokens(keys) {
  const out = [];
  for (const k of keys) {
    const jump = /^jump(Up|Down|Left|Right)$/.exec(k);
    if (jump) { out.push(jump[1].toLowerCase(), "useJump"); continue; }
    const face = /^face(Up|Down|Left|Right)$/.exec(k);
    if (face) { out.push(face[1].toLowerCase()); continue; }
    out.push(k);
  }
  return out;
}





