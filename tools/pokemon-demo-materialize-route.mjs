#!/usr/bin/env node

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import vm from "node:vm";

const ENEMY_CLASSES = new Set(["enemys", "enemy48"]);
const WALK_ACTION_BY_DELTA = new Map([
  ["0,-1", "up"],
  ["0,1", "down"],
  ["-1,0", "left"],
  ["1,0", "right"]
]);

const SHOP_INDEX = new Map([
  ["lifeWand", 0],
  ["SuperPotion", 1],
  ["MaxPotion", 2],
  [" Curse", 3],
  ["SoftSand", 4],
  ["ChoiceBand", 5],
  ["ChoiceScarf", 6],
  [" Earthquake", 7]
]);
const SHOP_SELL_INDEX = new Map([
  ["SoftSand", 0],
  ["ChoiceBand", 1],
  ["ChoiceScarf", 2],
  ["MysticWater", 3]
]);
const SHOP_SELL_PRICE = new Map([
  ["SoftSand", 25],
  ["ChoiceBand", 63],
  ["ChoiceScarf", 63],
  ["MysticWater", 25]
]);

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    const value = argv[i + 1];
    if (!value) throw new Error(`Missing value for ${key}`);
    if (key === "--project") out.project = value;
    else if (key === "--save") out.save = value;
    else if (key === "--search-report") out.searchReport = value;
    else if (key === "--decoded-out") out.decodedOut = value;
    else if (key === "--checkpoint-out") out.checkpointOut = value;
    else if (key === "--report-out") out.reportOut = value;
    else throw new Error(`Unknown argument ${key}`);
    i += 1;
  }
  if (!out.project || !out.save || !out.searchReport || !out.decodedOut || !out.checkpointOut || !out.reportOut) {
    throw new Error("Usage: node tools/pokemon-demo-materialize-route.mjs --project <runtime-root> --save <h5save> --search-report <report.json> --decoded-out <route.json> --checkpoint-out <checkpoint.json> --report-out <materialize-report.json>");
  }
  return out;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const project = await loadProject(options.project);
  const save = JSON.parse(await readFile(options.save, "utf8"));
  const searchReport = JSON.parse(await readFile(options.searchReport, "utf8"));
  const abstractRoute = searchReport.best?.route;
  if (!Array.isArray(abstractRoute)) throw new Error(`No best.route array in ${options.searchReport}`);

  const materialized = materialize(project, save, abstractRoute);
  const decodedRoute = {
    source: options.searchReport,
    name: save.name,
    hard: saveHard(save),
    seed: saveSeed(save),
    version: save.version,
    routeLength: materialized.actions.length,
    counts: countActions(materialized.actions),
    specialActionCount: materialized.actions.filter(action => !isDirection(action)).length,
    specialActions: materialized.actions.filter(action => !isDirection(action)),
    actions: materialized.actions,
    materialization: {
      sourceSave: options.save,
      sourceSearchReport: options.searchReport,
      abstractRouteLength: abstractRoute.length,
      mode: "pokemon-demo-4f-checkpoint-suffix-v0"
    }
  };
  const checkpoint = makeCheckpoint(save);
  const report = {
    schemaVersion: 1,
    source: {
      project: options.project,
      save: options.save,
      searchReport: options.searchReport
    },
    outputs: {
      decodedRoute: options.decodedOut,
      checkpoint: options.checkpointOut
    },
    summary: {
      actionCount: materialized.actions.length,
      abstractRouteLength: abstractRoute.length,
      finalFloorId: materialized.state.floorId,
      finalPosition: { x: materialized.state.x, y: materialized.state.y },
      clearedEnemyCount: materialized.state.cleared.size,
      pickedItemCount: materialized.state.picked.size,
      finalLevel: materialized.state.lv,
      finalExp: materialized.state.exp,
      finalSkillSlots: materialized.state.skillSlots,
      skillEventCount: materialized.state.skillEvents.length,
      skillConflictCount: materialized.state.skillConflicts.length
    },
    skillEvents: materialized.state.skillEvents,
    skillConflicts: materialized.state.skillConflicts,
    abstractRoute,
    materializedSteps: materialized.steps,
    actions: materialized.actions
  };

  await writeJson(options.decodedOut, decodedRoute);
  await writeJson(options.checkpointOut, checkpoint);
  await writeJson(options.reportOut, report);
  console.log(`pokemon-demo-materialize actions=${materialized.actions.length}, abstract=${abstractRoute.length} -> ${options.decodedOut}`);
}

async function writeJson(path, value) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

function makeCheckpoint(save) {
  return {
    source: "pokemon-demo-h5save",
    towerId: save.name,
    hard: saveHard(save),
    seed: saveSeed(save),
    nextActionIndex: 0,
    capturedAtActionIndex: -1,
    reason: "imported-h5save",
    data: save.data,
    state: {
      floorId: save.data?.floorId,
      loc: save.data?.hero?.loc,
      hp: save.data?.hero?.hp,
      hpmax: save.data?.hero?.hpmax,
      money: save.data?.hero?.money,
      exp: save.data?.hero?.exp,
      lv: save.data?.hero?.lv
    }
  };
}

function saveHard(save) {
  return save.hard ?? save.data?.hard ?? "";
}

function saveSeed(save) {
  return save.data?.hero?.flags?.__seed__ ?? save.data?.flags?.__seed__ ?? save.seed;
}

async function loadProject(root) {
  const projectDir = await resolveProjectDir(root);
  const data = await loadVarAssignment(join(projectDir, "data.js"), "data_");
  const maps = await loadVarAssignment(join(projectDir, "maps.js"), "maps_");
  const enemys = await loadVarAssignment(join(projectDir, "enemys.js"), "enemys_");
  const items = await loadVarAssignment(join(projectDir, "items.js"), "items_");
  const floors = {};
  for (const floorId of data.main.floorIds) {
    floors[floorId] = await loadFloor(join(projectDir, "floors", `${floorId}.js`), floorId);
  }
  return { projectDir, data, maps, enemys, items, floors };
}

async function resolveProjectDir(root) {
  try {
    await readFile(join(root, "project", "data.js"), "utf8");
    return join(root, "project");
  } catch {
    await readFile(join(root, "data.js"), "utf8");
    return root;
  }
}

async function loadFloor(filePath, floorId) {
  const code = await readFile(filePath, "utf8");
  const sandbox = { main: { floors: {} } };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox, { filename: filePath, timeout: 1000, displayErrors: true });
  return sandbox.main.floors[floorId];
}

async function loadVarAssignment(filePath, variablePrefix) {
  const code = await readFile(filePath, "utf8");
  const sandbox = Object.create(null);
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox, { filename: filePath, timeout: 1000, displayErrors: true });
  const variableName = Object.keys(sandbox).find(key => key.startsWith(variablePrefix));
  if (!variableName) throw new Error(`Cannot find variable prefix '${variablePrefix}' in ${filePath}`);
  return sandbox[variableName];
}

function materialize(project, save, abstractRoute) {
  const models = new Map(Object.keys(project.floors).map(floorId => [floorId, buildFloorModel(project, floorId)]));
  const futureSkillUses = collectFutureSkillUses(abstractRoute);
  const learnDecisions = collectLearnDecisions(abstractRoute);
  const hero = save.data.hero;
  const state = {
    floorId: save.data.floorId,
    x: hero.loc.x,
    y: hero.loc.y,
    cleared: new Set(saveClearedCells(save)),
    picked: new Set(),
    shopVisited: hasItemShopVisited(save),
    models,
    project,
    currentEquip: hero.equipment?.[0],
    hp: hero.hp,
    hpmax: hero.hpmax,
    atk: hero.atk,
    def: hero.def,
    mana: hero.mana,
    money: hero.money,
    exp: hero.exp,
    lv: hero.lv,
    type1: hero.type1,
    type2: hero.type2,
    lifeWand: hero.items?.tools?.lifeWand ?? 0,
    SuperPotion: hero.items?.tools?.SuperPotion ?? 0,
    MaxPotion: hero.items?.tools?.MaxPotion ?? 0,
    RareCandy: hero.items?.tools?.RareCandy ?? 0,
    ExpCandyXS: hero.items?.tools?.ExpCandyXS ?? 0,
    ExpCandyS: hero.items?.tools?.ExpCandyS ?? 0,
    skillSlots: initialSkillSlots(hero),
    selectedSkills: [
      hero.flags?.skill1 || 0,
      hero.flags?.skill2 || 0
    ],
    learnDecisions,
    forgottenSkills: new Set(),
    skillEvents: [],
    skillConflicts: []
  };
  const actions = [];
  const steps = [];

  for (let abstractIndex = 0; abstractIndex < abstractRoute.length; abstractIndex += 1) {
    const abstract = abstractRoute[abstractIndex];
    const beforeActionCount = actions.length;
    const before = { floorId: state.floorId, x: state.x, y: state.y };
    if (abstract.startsWith("fight:")) {
      materializeFight(models, state, actions, abstract, abstractIndex, futureSkillUses);
    } else if (abstract.startsWith("get:")) {
      materializeGet(models, state, actions, abstract, abstractIndex, futureSkillUses);
    } else if (abstract.startsWith("use:")) {
      materializeUse(state, actions, abstract, abstractIndex, futureSkillUses);
    } else if (abstract.startsWith("heal:")) {
      materializeHeal(state, actions, abstract, abstractIndex, futureSkillUses);
    } else if (abstract.startsWith("scoreShop:")) {
      materializeScoreShop(state, actions, abstract, abstractIndex, futureSkillUses);
    } else if (abstract.startsWith("buy:")) {
      materializeBuy(state, actions, abstract.substring("buy:".length), abstractIndex, futureSkillUses);
    } else if (abstract.startsWith("sell:")) {
      materializeSell(state, actions, abstract.substring("sell:".length));
    } else if (abstract.startsWith("changeFloor:")) {
      materializeChangeFloor(models, state, actions, abstract.substring("changeFloor:".length));
    } else if (abstract.startsWith("learn:")) {
      // The decision is consumed by the preceding action that triggered the learn prompt.
    } else if (abstract === "win") {
      // The final battle's afterBattle event triggers win; no separate replay action exists.
    } else {
      throw new Error(`Unsupported abstract action ${abstractIndex}: ${abstract}`);
    }
    steps.push({
      abstractIndex,
      abstract,
      before,
      after: { floorId: state.floorId, x: state.x, y: state.y },
      emittedStart: beforeActionCount,
      emittedEnd: actions.length - 1,
      emittedCount: actions.length - beforeActionCount
    });
  }
  return { actions, steps, state };
}

function buildFloorModel(project, floorId) {
  const floor = project.floors[floorId];
  const height = floor.map.length;
  const width = floor.map.reduce((max, row) => Math.max(max, row.length), 0);
  const cells = new Map();
  const changeFloorCells = new Set(Object.keys(floor.changeFloor ?? {}));
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const tile = floor.map[y]?.[x] ?? 0;
      const entry = project.maps[String(tile)];
      const key = positionKey(floorId, x, y);
      cells.set(`${x},${y}`, {
        floorId,
        x,
        y,
        tile,
        id: entry?.id,
        cls: entry?.cls,
        canPass: tile === 0 || entry?.canPass === true || entry?.noPass === false,
        isEnemy: entry ? ENEMY_CLASSES.has(entry.cls ?? "") : false,
        isItem: entry?.cls === "items",
        isChangeFloor: changeFloorCells.has(`${x},${y}`)
      });
      void key;
    }
  }
  return { floorId, floor, width, height, cells };
}

function materializeFight(models, state, actions, abstract, abstractIndex, futureSkillUses) {
  const match = /^fight:([^:]+):(\d+),(\d+):([^:]+):d[^:]+:([^:]+):([^:]+)(?::from:(\d+),(\d+))?$/.exec(abstract);
  if (!match) throw new Error(`Cannot parse fight action: ${abstract}`);
  const [, floorId, sx, sy, enemyId, equipId, skillsText, approachXText, approachYText] = match;
  const x = Number.parseInt(sx, 10);
  const y = Number.parseInt(sy, 10);
  assertFloor(state, floorId, abstract);
  const [skill1, skill2] = skillsText.split("/");
  emitEquipAndSkills(state, actions, equipId === "none" ? undefined : equipId, skill1, skill2, abstractIndex, futureSkillUses);
  const model = models.get(floorId);
  if (approachXText !== undefined) {
    const approach = { x: Number.parseInt(approachXText, 10), y: Number.parseInt(approachYText, 10) };
    const triggerAction = WALK_ACTION_BY_DELTA.get(`${x - approach.x},${y - approach.y}`);
    if (!triggerAction) throw new Error(`Fight approach ${approach.x},${approach.y} is not adjacent to ${x},${y}: ${abstract}`);
    const path = findPath(model, state, approach);
    emitPath(actions, path);
    actions.push(triggerAction);
    state.x = approach.x;
    state.y = approach.y;
  } else {
    const path = findPath(model, state, { x, y }, { allowTargetBlocked: true });
    emitPath(actions, path);
    const postFight = path.length >= 2 ? path[path.length - 2] : path[0];
    state.x = postFight.x;
    state.y = postFight.y;
  }
  state.cleared.add(positionKey(floorId, x, y));
  if (floorId === "FinalTrial" && ((x === 3 && y === 6) || (x === 9 && y === 6))) {
    state.cleared.add(positionKey(floorId, 6, 3));
  }
  if (enemyId === undefined) throw new Error(`Internal parse failure for ${abstract}`);
  applyBattleRewards(state, actions, enemyId, equipId === "none" ? undefined : equipId, abstractIndex, futureSkillUses);
}

function materializeGet(models, state, actions, abstract, abstractIndex, futureSkillUses) {
  const match = /^get:([^:]+):(\d+),(\d+):(.+)$/.exec(abstract);
  if (!match) throw new Error(`Cannot parse get action: ${abstract}`);
  const [, floorId, sx, sy, itemId] = match;
  const x = Number.parseInt(sx, 10);
  const y = Number.parseInt(sy, 10);
  assertFloor(state, floorId, abstract);
  const path = findPath(models.get(floorId), state, { x, y }, { allowTargetBlocked: true });
  emitPath(actions, path);
  state.x = x;
  state.y = y;
  state.picked.add(positionKey(floorId, x, y));
  addItemToState(state, actions, itemId, abstractIndex, futureSkillUses, "map");
}

function materializeUse(state, actions, abstract, abstractIndex, futureSkillUses) {
  const id = abstract.substring("use:".length);
  actions.push(`item:${id}`);
  useItemInState(state, actions, id, abstractIndex, futureSkillUses);
}

function materializeHeal(state, actions, abstract, abstractIndex, futureSkillUses) {
  const match = /^heal:buy(\d+)xlifeWand\/(\d+)xSuperPotion:use(\d+)xlifeWand\/(\d+)xSuperPotion\/(\d+)xMaxPotion$/.exec(abstract);
  if (!match) throw new Error(`Cannot parse heal action: ${abstract}`);
  const [, buyLifeText, buySuperText, useLifeText, useSuperText, useMaxText] = match;
  const buyLife = Number.parseInt(buyLifeText, 10);
  const buySuper = Number.parseInt(buySuperText, 10);
  const useLife = Number.parseInt(useLifeText, 10);
  const useSuper = Number.parseInt(useSuperText, 10);
  const useMax = Number.parseInt(useMaxText, 10);
  for (let i = 0; i < buyLife; i += 1) materializeBuy(state, actions, "lifeWand", abstractIndex, futureSkillUses);
  for (let i = 0; i < buySuper; i += 1) materializeBuy(state, actions, "SuperPotion", abstractIndex, futureSkillUses);
  if (useMax > 0) {
    actions.push("item:MaxPotion");
    state.MaxPotion = Math.max(0, state.MaxPotion - useMax);
    state.hp = state.hpmax;
  }
  if (useLife > 0) {
    actions.push("item:lifeWand", `input:${useLife}`);
    state.lifeWand = Math.max(0, state.lifeWand - useLife);
    state.hp += 20 * useLife;
  }
  if (useSuper > 0) {
    actions.push("item:SuperPotion", `input:${useSuper}`);
    state.SuperPotion = Math.max(0, state.SuperPotion - useSuper);
    state.hp += 50 * useSuper;
  }
  clampHp(state);
}

function materializeScoreShop(state, actions, abstract, abstractIndex, futureSkillUses) {
  const match = /^scoreShop:buy(\d+)xlifeWand\/(\d+)xSuperPotion$/.exec(abstract);
  if (!match) throw new Error(`Cannot parse score shop action: ${abstract}`);
  const buyLife = Number.parseInt(match[1], 10);
  const buySuper = Number.parseInt(match[2], 10);
  for (let i = 0; i < buyLife; i += 1) materializeBuy(state, actions, "lifeWand", abstractIndex, futureSkillUses);
  for (let i = 0; i < buySuper; i += 1) materializeBuy(state, actions, "SuperPotion", abstractIndex, futureSkillUses);
}

function materializeBuy(state, actions, itemId, abstractIndex, futureSkillUses) {
  const index = SHOP_INDEX.get(itemId);
  if (index === undefined) throw new Error(`No PokemonDemo itemShop index for ${JSON.stringify(itemId)}`);
  openItemShopForMaterialization(state, actions);
  actions.push("input:40");
  for (let i = 0; i < index; i += 1) actions.push("input:40");
  actions.push("input:39", "input:13");
  addItemToState(state, actions, itemId, abstractIndex, futureSkillUses, "shop");
  actions.push("input:27", "input:27");
}

function materializeSell(state, actions, itemId) {
  const index = SHOP_SELL_INDEX.get(itemId);
  if (index === undefined) throw new Error(`No PokemonDemo itemShop sell index for ${JSON.stringify(itemId)}`);
  if (state.currentEquip === itemId) {
    actions.push("unEquip:0");
    state.currentEquip = null;
  }
  openItemShopForMaterialization(state, actions);
  actions.push("input:39");
  actions.push("input:40");
  for (let i = 0; i < index; i += 1) actions.push("input:40");
  actions.push("input:39", "input:13", "input:27", "input:27");
  state.money += SHOP_SELL_PRICE.get(itemId) ?? 0;
}

function openItemShopForMaterialization(state, actions) {
  if (!state.shopVisited) {
    if (state.floorId !== "WildArea") {
      throw new Error(`Cannot first-visit itemShop from ${state.floorId}; expected WildArea`);
    }
    const model = state.models.get("WildArea");
    const approach = findApproachPath(model, state, { x: 6, y: 0 });
    const path = approach.path;
    emitPath(actions, path);
    actions.push(approach.triggerAction);
    const last = path[path.length - 1];
    state.x = last.x;
    state.y = last.y;
    state.shopVisited = true;
  } else {
    actions.push("shop:itemShop");
  }
}

function materializeChangeFloor(models, state, actions, toFloorId) {
  if (state.floorId !== "WildArea" || toFloorId !== "FinalTrial") {
    throw new Error(`Unsupported changeFloor ${state.floorId} -> ${toFloorId}`);
  }
  const model = models.get("WildArea");
  const path = findPath(model, state, { x: 12, y: 12 }, { allowTargetBlocked: true });
  emitPath(actions, path);
  state.floorId = "FinalTrial";
  state.x = 0;
  state.y = 12;
}

function emitEquipAndSkills(state, actions, equipId, skill1, skill2, abstractIndex, futureSkillUses) {
  if (equipId && state.currentEquip !== equipId) {
    actions.push(`equip:${equipId}`);
    state.currentEquip = equipId;
  }
  const choiceLocked = state.currentEquip === "ChoiceBand" || state.currentEquip === "ChoiceScarf";
  emitSkillSelection(state, actions, [skill1, skill2], abstractIndex, futureSkillUses, choiceLocked);
}

function emitPath(actions, path) {
  for (let i = 1; i < path.length; i += 1) {
    const prev = path[i - 1];
    const next = path[i];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const action = WALK_ACTION_BY_DELTA.get(`${dx},${dy}`);
    if (!action) throw new Error(`Non-cardinal path edge ${prev.x},${prev.y} -> ${next.x},${next.y}`);
    actions.push(action);
  }
}

function collectFutureSkillUses(abstractRoute) {
  const uses = new Map();
  for (let index = 0; index < abstractRoute.length; index += 1) {
    const abstract = abstractRoute[index];
    const match = /^fight:[^:]+:\d+,\d+:[^:]+:d[^:]+:[^:]+:([^:]+)(?::from:\d+,\d+)?$/.exec(abstract);
    if (!match) continue;
    for (const skill of match[1].split("/")) {
      if (!isSkillId(skill)) continue;
      const list = uses.get(skill) ?? [];
      if (list[list.length - 1] !== index) list.push(index);
      uses.set(skill, list);
    }
  }
  return uses;
}

function collectLearnDecisions(abstractRoute) {
  const decisions = new Map();
  let sourceIndex = null;
  for (let index = 0; index < abstractRoute.length; index += 1) {
    const abstract = abstractRoute[index];
    if (!abstract.startsWith("learn:")) {
      sourceIndex = index;
      continue;
    }
    if (sourceIndex == null) throw new Error(`Learn decision ${index} has no preceding source action: ${abstract}`);
    const decision = parseLearnDecision(abstract, index, sourceIndex);
    const list = decisions.get(sourceIndex) ?? [];
    list.push(decision);
    decisions.set(sourceIndex, list);
  }
  return decisions;
}

function parseLearnDecision(token, abstractIndex, sourceIndex) {
  let match = /^learn:(.+):cancel$/.exec(token);
  if (match) {
    return { abstractIndex, sourceIndex, skillId: match[1], kind: "cancel", used: false };
  }
  match = /^learn:(.+):replace:(\d+)$/.exec(token);
  if (match) {
    return {
      abstractIndex,
      sourceIndex,
      skillId: match[1],
      kind: "replace",
      replaceIndex: Number.parseInt(match[2], 10),
      used: false
    };
  }
  throw new Error(`Cannot parse learn decision ${abstractIndex}: ${token}`);
}

function initialSkillSlots(hero) {
  return Object.keys(hero.items?.constants ?? {})
    .filter(id => isSkillId(id) || id.startsWith("!"));
}

function addItemToState(state, actions, itemId, abstractIndex, futureSkillUses, source) {
  const item = state.project.items[itemId];
  if (!item) {
    state.skillConflicts.push({ type: "unknown-item", itemId, abstractIndex, source });
    return;
  }
  if (item.cls === "tools") {
    state[itemId] = (state[itemId] ?? 0) + 1;
  } else if (item.cls === "constants" && isSkillId(itemId)) {
    learnSkillFromItem(state, actions, itemId, abstractIndex, futureSkillUses, source);
  }
}

function useItemInState(state, actions, itemId, abstractIndex, futureSkillUses) {
  if (itemId === "RareCandy") {
    state.RareCandy = Math.max(0, state.RareCandy - 1);
    state.exp += nextLevelNeedLeft(state);
    applyLevelUps(state, actions, abstractIndex, futureSkillUses);
  } else if (itemId === "ExpCandyXS") {
    state.ExpCandyXS = Math.max(0, state.ExpCandyXS - 1);
    state.exp += 200;
    applyLevelUps(state, actions, abstractIndex, futureSkillUses);
  } else if (itemId === "ExpCandyS") {
    state.ExpCandyS = Math.max(0, state.ExpCandyS - 1);
    state.exp += 1000;
    applyLevelUps(state, actions, abstractIndex, futureSkillUses);
  }
}

function applyBattleRewards(state, actions, enemyId, equipId, abstractIndex, futureSkillUses) {
  const enemy = state.project.enemys[enemyId];
  if (!enemy) {
    state.skillConflicts.push({ type: "unknown-enemy", enemyId, abstractIndex });
    return;
  }
  let money = enemy.money ?? 0;
  let exp = enemy.exp ?? 0;
  if (equipId === "coin") money *= 2;
  // The tower floors hero.exp in updateStatusBar after every battle.
  if (equipId === "LuckyEgg") exp = Math.floor(exp * 1.5);
  state.money += money;
  state.exp += exp;
  applyLevelUps(state, actions, abstractIndex, futureSkillUses);
}

function applyLevelUps(state, actions, abstractIndex, futureSkillUses) {
  const levelUps = state.project.data.firstData.levelUp ?? [];
  while (state.lv < levelUps.length) {
    const entry = levelUps[state.lv];
    if (!entry) break;
    const need = Number(entry.need ?? 0);
    if (state.exp < need) break;
    const fromLv = state.lv;
    state.lv += 1;
    if (entry.clear) state.exp -= need;
    for (const action of entry.action ?? []) {
      applyLevelAction(state, actions, action, abstractIndex, futureSkillUses, fromLv, state.lv);
    }
  }
  clampHp(state);
}

function applyLevelAction(state, actions, action, abstractIndex, futureSkillUses, fromLv, toLv) {
  if (typeof action === "string" || !action) return;
  if (action.type === "setValue" && typeof action.name === "string") {
    const field = action.name.startsWith("status:") ? action.name.slice("status:".length) : null;
    if (!field || !(field in state)) return;
    const value = Number(action.value ?? 0);
    if (!Number.isFinite(value)) return;
    if (action.operator === "+=") state[field] += value;
    else if (action.operator === "-=") state[field] -= value;
    else state[field] = value;
  } else if (action.type === "function" && typeof action.function === "string") {
    const getItem = /core\.getItem\(["']([^"']+)["']\)/.exec(action.function);
    if (getItem) {
      addItemToState(state, actions, getItem[1], abstractIndex, futureSkillUses, `level:${fromLv}->${toLv}`);
    }
    const type2 = /core\.status\.hero\.type2\s*=\s*["']([^"']+)["']/.exec(action.function);
    if (type2) state.type2 = type2[1];
  }
}

function nextLevelNeedLeft(state) {
  const levelUps = state.project.data.firstData.levelUp ?? [];
  if (state.lv >= levelUps.length) return 0;
  const need = Number(levelUps[state.lv]?.need ?? 0);
  return Math.max(need - state.exp, 0);
}

function learnSkillFromItem(state, actions, skillId, abstractIndex, futureSkillUses, source) {
  state.selectedSkills = [0, 0];
  if (state.skillSlots.includes(skillId)) {
    state.skillEvents.push({ type: "already-known", skillId, abstractIndex, source, slots: [...state.skillSlots] });
    return;
  }

  const placeholderIndex = state.skillSlots.findIndex(id => id.startsWith("!"));
  if (placeholderIndex >= 0) {
    const oldSlots = [...state.skillSlots];
    state.skillSlots.splice(placeholderIndex, 1);
    state.skillSlots.push(skillId);
    state.skillEvents.push({
      type: "learn-empty-slot",
      skillId,
      abstractIndex,
      source,
      oldSlots,
      newSlots: [...state.skillSlots]
    });
    return;
  }

  const oldSkills = state.skillSlots.filter(isSkillId);
  const routeDecision = takeLearnDecision(state, skillId, abstractIndex);
  if (routeDecision) {
    if (routeDecision.kind === "cancel") {
      actions.push("learnSkill:cancel");
      state.skillEvents.push({
        type: "cancel-route",
        skillId,
        abstractIndex,
        decisionIndex: routeDecision.abstractIndex,
        source,
        oldSlots: [...state.skillSlots]
      });
      return;
    }
    const deleteIndex = routeDecision.replaceIndex;
    if (!Number.isInteger(deleteIndex) || deleteIndex < 0 || deleteIndex >= oldSkills.length) {
      throw new Error(`Invalid learn replace index ${deleteIndex} for ${skillId} at abstract ${abstractIndex}; slots=${state.skillSlots.join(",")}`);
    }
    const deletedSkill = oldSkills[deleteIndex];
    actions.push(`learnSkill:${deleteIndex}`);
    const oldSlots = [...state.skillSlots];
    const slotIndex = skillSlotIndexBySkillIndex(state.skillSlots, deleteIndex);
    if (slotIndex < 0) throw new Error(`Cannot map learn replace index ${deleteIndex} onto slots ${state.skillSlots.join(",")}`);
    state.skillSlots.splice(slotIndex, 1);
    state.skillSlots.push(skillId);
    state.forgottenSkills.add(deletedSkill);
    state.skillEvents.push({
      type: "replace-route",
      skillId,
      deletedSkill,
      deleteIndex,
      decisionIndex: routeDecision.abstractIndex,
      abstractIndex,
      source,
      oldSlots,
      newSlots: [...state.skillSlots]
    });
    return;
  }

  const nextNewUse = nextSkillUse(futureSkillUses, skillId, abstractIndex);
  if (nextNewUse === Infinity) {
    actions.push("learnSkill:cancel");
    state.skillEvents.push({
      type: "cancel-unused",
      skillId,
      abstractIndex,
      source,
      oldSlots: [...state.skillSlots]
    });
    return;
  }

  let deleteIndex = 0;
  let deleteNextUse = -1;
  for (let i = 0; i < oldSkills.length; i += 1) {
    const nextUse = nextSkillUse(futureSkillUses, oldSkills[i], abstractIndex);
    if (nextUse > deleteNextUse) {
      deleteIndex = i;
      deleteNextUse = nextUse;
    }
  }
  const deletedSkill = oldSkills[deleteIndex];
  actions.push(`learnSkill:${deleteIndex}`);
  const oldSlots = [...state.skillSlots];
  const slotIndex = skillSlotIndexBySkillIndex(state.skillSlots, deleteIndex);
  if (slotIndex < 0) throw new Error(`Cannot map fallback learn replace index ${deleteIndex} onto slots ${state.skillSlots.join(",")}`);
  state.skillSlots.splice(slotIndex, 1);
  state.skillSlots.push(skillId);
  state.forgottenSkills.add(deletedSkill);
  const event = {
    type: "replace",
    skillId,
    deletedSkill,
    deleteIndex,
    deletedSkillNextUse: deleteNextUse === Infinity ? null : deleteNextUse,
    newSkillNextUse: nextNewUse,
    abstractIndex,
    source,
    oldSlots,
    newSlots: [...state.skillSlots]
  };
  state.skillEvents.push(event);
  if (deleteNextUse !== Infinity) {
    state.skillConflicts.push({
      type: "forgotten-skill-needed-later",
      skillId,
      deletedSkill,
      deleteIndex,
      deletedSkillNextUse: deleteNextUse,
      newSkillNextUse: nextNewUse,
      abstractIndex,
      source,
      oldSlots,
      newSlots: [...state.skillSlots]
    });
  }
}

function takeLearnDecision(state, skillId, sourceIndex) {
  const list = state.learnDecisions.get(sourceIndex);
  if (!list) return null;
  const index = list.findIndex(decision => !decision.used && decision.skillId === skillId);
  if (index < 0) return null;
  const [decision] = list.splice(index, 1);
  decision.used = true;
  return decision;
}

function skillSlotIndexBySkillIndex(slots, skillIndex) {
  let seen = -1;
  for (let index = 0; index < slots.length; index += 1) {
    if (!isSkillId(slots[index])) continue;
    seen += 1;
    if (seen === skillIndex) return index;
  }
  return -1;
}

function emitSkillSelection(state, actions, skills, abstractIndex, futureSkillUses, choiceLocked = false) {
  const target = normalizeTargetSkills(skills);
  if (choiceLocked) {
    const targetSkill = target[0];
    if (targetSkill && !state.skillSlots.includes(targetSkill)) {
      state.skillConflicts.push({
        type: "skill-not-in-slots",
        abstractIndex,
        missing: [targetSkill],
        slots: [...state.skillSlots],
        selected: [...state.selectedSkills],
        choiceLocked,
        nextUses: { [targetSkill]: nextSkillUse(futureSkillUses, targetSkill, abstractIndex) }
      });
      actions.push(`item:${targetSkill}`);
      return;
    }
    if (targetSkill && state.selectedSkills[0] !== targetSkill) {
      actions.push(`item:${targetSkill}`);
      state.selectedSkills[0] = targetSkill;
    } else if (!targetSkill && state.selectedSkills[0]) {
      actions.push(`item:${state.selectedSkills[0]}`);
      state.selectedSkills[0] = 0;
    }
    return;
  }
  const missing = target.filter(skill => skill && !state.skillSlots.includes(skill));
  if (missing.length > 0) {
    state.skillConflicts.push({
      type: "skill-not-in-slots",
      abstractIndex,
      missing,
      slots: [...state.skillSlots],
      selected: [...state.selectedSkills],
      nextUses: Object.fromEntries(missing.map(skill => [skill, nextSkillUse(futureSkillUses, skill, abstractIndex)]))
    });
    for (const skill of missing) actions.push(`item:${skill}`);
    return;
  }
  const sequence = findSkillToggleSequence(state.selectedSkills, target, state.skillSlots.filter(isSkillId));
  if (!sequence) {
    state.skillConflicts.push({
      type: "skill-selection-unreachable",
      abstractIndex,
      target,
      slots: [...state.skillSlots],
      selected: [...state.selectedSkills]
    });
    for (const skill of target) if (skill) actions.push(`item:${skill}`);
    return;
  }
  for (const skill of sequence) actions.push(`item:${skill}`);
  state.selectedSkills = [...target];
}

function normalizeTargetSkills(skills) {
  const first = skills[0] || 0;
  const second = skills[1] || 0;
  if (!first) return [0, 0];
  if (!second || second === first) return [first, 0];
  return [first, second];
}

function findSkillToggleSequence(start, target, availableSkills) {
  const startState = normalizeSelected(start);
  const targetState = normalizeSelected(target);
  if (sameSelected(startState, targetState)) return [];
  const preferred = [...new Set([...targetState.filter(Boolean), ...startState.filter(Boolean), ...availableSkills])];
  const queue = [{ state: startState, path: [] }];
  const seen = new Set([selectedKey(startState)]);
  for (let head = 0; head < queue.length; head += 1) {
    const current = queue[head];
    if (current.path.length >= 8) continue;
    for (const skill of preferred) {
      if (!skill || !availableSkills.includes(skill)) continue;
      const next = transitionSkillSelection(current.state, skill);
      const key = selectedKey(next);
      if (seen.has(key)) continue;
      const path = [...current.path, skill];
      if (sameSelected(next, targetState)) return path;
      seen.add(key);
      queue.push({ state: next, path });
    }
  }
  return null;
}

function transitionSkillSelection(selected, skill) {
  let [sk1, sk2] = normalizeSelected(selected);
  if (sk1 === 0 && sk2 === 0) {
    sk1 = skill;
  } else if (sk1 === skill && sk2 === 0) {
    sk1 = 0;
  } else if (sk1 !== skill && sk2 === 0) {
    sk2 = skill;
  } else if (sk1 === skill) {
    sk1 = sk2;
    sk2 = 0;
  } else if (sk2 === skill) {
    sk2 = 0;
  } else {
    sk1 = sk2;
    sk2 = skill;
  }
  return [sk1 || 0, sk2 || 0];
}

function normalizeSelected(selected) {
  return [selected[0] || 0, selected[1] || 0];
}

function sameSelected(left, right) {
  return left[0] === right[0] && left[1] === right[1];
}

function selectedKey(selected) {
  return `${selected[0] || ""}/${selected[1] || ""}`;
}

function nextSkillUse(futureSkillUses, skill, abstractIndex) {
  const uses = futureSkillUses.get(skill) ?? [];
  const found = uses.find(index => index > abstractIndex);
  return found === undefined ? Infinity : found;
}

function clampHp(state) {
  if (state.hp > state.hpmax) state.hp = state.hpmax;
}

function findApproachPath(model, state, target) {
  const candidates = [];
  for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
    const x = target.x + dx;
    const y = target.y + dy;
    if (x < 0 || x >= model.width || y < 0 || y >= model.height) continue;
    const cell = model.cells.get(`${x},${y}`);
    if (!cell || !isPassableForPath(cell, state, false)) continue;
    try {
      const path = findPath(model, state, { x, y });
      const triggerAction = WALK_ACTION_BY_DELTA.get(`${target.x - x},${target.y - y}`);
      if (triggerAction) candidates.push({ path, triggerAction });
    } catch {
      // Try the next adjacent approach cell.
    }
  }
  candidates.sort((left, right) => left.path.length - right.path.length);
  const best = candidates[0];
  if (!best) throw new Error(`No approach path on ${model.floorId} from ${state.x},${state.y} to trigger ${target.x},${target.y}`);
  return best;
}

function findPath(model, state, target, options = {}) {
  if (!model) throw new Error(`No model for floor ${state.floorId}`);
  const startKey = `${state.x},${state.y}`;
  const targetKey = `${target.x},${target.y}`;
  const queue = [startKey];
  const prev = new Map([[startKey, null]]);
  for (let head = 0; head < queue.length; head += 1) {
    const key = queue[head];
    if (key === targetKey) return reconstructPath(prev, key);
    const currentCell = model.cells.get(key);
    if (currentCell?.isChangeFloor) continue;
    const [x, y] = key.split(",").map(Number);
    for (const next of neighbors(model, x, y)) {
      const nextKey = `${next.x},${next.y}`;
      if (prev.has(nextKey)) continue;
      if (!isPassableForPath(next, state, nextKey === targetKey && options.allowTargetBlocked)) continue;
      prev.set(nextKey, key);
      queue.push(nextKey);
    }
  }
  throw new Error(`No path on ${model.floorId} from ${state.x},${state.y} to ${target.x},${target.y}`);
}

function reconstructPath(prev, endKey) {
  const keys = [];
  for (let key = endKey; key != null; key = prev.get(key)) keys.push(key);
  keys.reverse();
  return keys.map(key => {
    const [x, y] = key.split(",").map(Number);
    return { x, y };
  });
}

function neighbors(model, x, y) {
  const out = [];
  for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx < 0 || nx >= model.width || ny < 0 || ny >= model.height) continue;
    const cell = model.cells.get(`${nx},${ny}`);
    if (cell) out.push(cell);
  }
  return out;
}

function isPassableForPath(cell, state, allowTargetBlocked) {
  const key = positionKey(cell.floorId, cell.x, cell.y);
  if (state.cleared.has(key) || state.picked.has(key)) return true;
  if (allowTargetBlocked && (cell.isEnemy || cell.isItem || cell.isChangeFloor || cell.tile === 89)) return true;
  if (cell.canPass) return true;
  return false;
}

function assertFloor(state, floorId, action) {
  if (state.floorId !== floorId) {
    throw new Error(`Abstract action is on ${floorId}, but materializer is on ${state.floorId}: ${action}`);
  }
}

function saveClearedCells(save) {
  const out = [];
  const disabled = save.data?.flags?.__disabled__ ?? {};
  for (const [floorId, value] of Object.entries(disabled)) {
    const cells = Array.isArray(value) ? value[0] : undefined;
    if (!Array.isArray(cells)) continue;
    const floorMap = save.data?.maps?.[floorId]?.map ?? [];
    const width = floorMap.reduce((max, row) => Math.max(max, Array.isArray(row) ? row.length : 0), 0);
    for (const index of cells) {
      if (!Number.isInteger(index) || width <= 0) continue;
      const x = index % width;
      const y = Math.floor(index / width);
      out.push(positionKey(floorId, x, y));
    }
  }
  return out;
}

function hasItemShopVisited(save) {
  return Boolean(save.data?.flags?.__shops__?.itemShop?.visited);
}

function positionKey(floorId, x, y) {
  return `${floorId}:${x},${y}`;
}

function countActions(actions) {
  const counts = {};
  for (const action of actions) {
    const key = action.includes(":") ? action.split(":", 1)[0] : action;
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

function isDirection(action) {
  return action === "up" || action === "down" || action === "left" || action === "right";
}

function isSkillId(id) {
  return typeof id === "string" && id.startsWith(" ");
}

main().catch(error => {
  console.error(error instanceof Error ? error.stack ?? error.message : String(error));
  process.exitCode = 1;
});
