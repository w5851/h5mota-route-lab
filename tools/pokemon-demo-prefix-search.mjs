#!/usr/bin/env node

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import vm from "node:vm";

const ENEMY_CLASSES = new Set(["enemys", "enemy48"]);
const CANDY_ITEMS = new Set(["RareCandy", "ExpCandyXS", "ExpCandyS"]);
const SCORE_ITEMS = { lifeWand: 20, SuperPotion: 50, MaxPotion: 100 };
const EARLY_FLOORS = ["Route01", "Route02", "Route03"];
const FLOOR_EXIT = {
  Route01: { x: 6, y: 0, nextFloorId: "Route02", nextX: 6, nextY: 12 },
  Route02: { x: 6, y: 0, nextFloorId: "Route03", nextX: 6, nextY: 12 },
  Route03: { x: 6, y: 0, nextFloorId: "WildArea", nextX: 0, nextY: 0 }
};
const FLOOR_GATE = {
  Route02: { countField: "route02Door", openAt: 3 },
  Route03: { countField: "route03Door", openAt: 6 }
};

function parseArgs(argv) {
  const out = {};
  for (let index = 0; index < argv.length; index += 1) {
    const key = argv[index];
    const value = argv[index + 1];
    if (!value) throw new Error(`Missing value for ${key}`);
    if (key === "--project") out.project = value;
    else if (key === "--out") out.out = value;
    else if (key === "--compare-save") out.compareSave = value;
    else if (key === "--max-expanded") out.maxExpanded = Number.parseInt(value, 10);
    else if (key === "--top-battles") out.topBattles = Number.parseInt(value, 10);
    else if (key === "--checkpoint-out") out.checkpointOut = value;
    else if (key === "--checkpoint-interval-expanded") out.checkpointIntervalExpanded = Number.parseInt(value, 10);
    else throw new Error(`Unknown argument ${key}`);
    index += 1;
  }
  if (!out.project || !out.out) {
    throw new Error("Usage: node tools/pokemon-demo-prefix-search.mjs --project <runtime-root> --out <report.json> [--compare-save <h5save>] [--max-expanded <n>] [--top-battles <n>]");
  }
  out.maxExpanded ??= 1000000;
  out.topBattles ??= 0;
  out.checkpointIntervalExpanded ??= 50000;
  return out;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const started = Date.now();
  const project = await loadProject(options.project);
  const damageOracle = createDamageOracle(project);
  const report = runPrefixSearch(project, damageOracle, options);
  report.elapsedMs = Date.now() - started;
  if (options.compareSave) {
    const save = JSON.parse(await readFile(options.compareSave, "utf8"));
    report.compareSave = compareSaveSummary(save, report.frontier);
  }
  await mkdir(dirname(options.out), { recursive: true });
  await writeFile(options.out, `${JSON.stringify(report, jsonReplacer, 2)}\n`, "utf8");
  console.log(`pokemon-demo-prefix-search expanded=${report.summary.expanded}, completed=${report.summary.completed}, frontier=${report.summary.frontierSize} -> ${options.out}`);
}

function jsonReplacer(_key, value) {
  return typeof value === "bigint" ? value.toString() : value;
}

async function loadProject(root) {
  const projectDir = await resolveProjectDir(root);
  const data = await loadVarAssignment(join(projectDir, "data.js"), "data_");
  const maps = await loadVarAssignment(join(projectDir, "maps.js"), "maps_");
  const enemys = await loadVarAssignment(join(projectDir, "enemys.js"), "enemys_");
  const items = await loadVarAssignment(join(projectDir, "items.js"), "items_");
  const functionsLoaded = await loadVarAssignmentWithSandbox(join(projectDir, "functions.js"), "functions_");
  const floors = {};
  for (const floorId of EARLY_FLOORS) {
    floors[floorId] = await loadFloor(join(projectDir, "floors", `${floorId}.js`), floorId);
  }
  return {
    projectDir,
    data,
    maps,
    enemys,
    items,
    functions: functionsLoaded.value,
    functionsSandbox: functionsLoaded.sandbox,
    floors
  };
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
  return (await loadVarAssignmentWithSandbox(filePath, variablePrefix)).value;
}

async function loadVarAssignmentWithSandbox(filePath, variablePrefix) {
  const code = await readFile(filePath, "utf8");
  const sandbox = Object.create(null);
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox, { filename: filePath, timeout: 1000, displayErrors: true });
  const variableName = Object.keys(sandbox).find(key => key.startsWith(variablePrefix));
  if (!variableName) throw new Error(`Cannot find variable prefix '${variablePrefix}' in ${filePath}`);
  return { value: sandbox[variableName], sandbox };
}

function createDamageOracle(project) {
  const sandbox = {
    core: {
      status: {
        floorId: "Route01",
        hero: {},
        checkBlock: { needCache: false },
        maps: {}
      },
      flags: project.data.flags,
      values: project.data.values,
      material: {
        enemys: project.enemys,
        items: project.items
      },
      enemys: {},
      hasSpecial(special, code) {
        if (Array.isArray(special)) return special.includes(code);
        return special === code;
      },
      hasEquip(id) {
        return (this.status.hero.equipment ?? []).includes(id);
      },
      getFlag(name, fallback = 0) {
        return this.status.hero.flags?.[name] ?? fallback;
      },
      getRealStatusOrDefault(hero, name) {
        return (hero && hero[name] !== undefined ? hero[name] : this.status.hero[name]) ?? 0;
      },
      getStatusOrDefault(hero, name) {
        return (hero && hero[name] !== undefined ? hero[name] : this.status.hero[name]) ?? 0;
      },
      extractBlocks() {
        return [];
      }
    }
  };
  Object.assign(project.functionsSandbox, sandbox);
  sandbox.core.enemys.getEnemyInfo = (...args) => project.functions.enemys.getEnemyInfo(...args);
  sandbox.core.enemys.getDamageInfo = (...args) => project.functions.enemys.getDamageInfo(...args);
  sandbox.core.enemys.hasSpecial = sandbox.core.hasSpecial;

  return {
    getDamage(enemyId, hero, floorId, skill1, skill2, equip) {
      const enemy = project.enemys[enemyId];
      if (!enemy) throw new Error(`Unknown enemy ${enemyId}`);
      sandbox.core.status.floorId = floorId;
      sandbox.core.status.hero = {
        hp: hero.hp,
        hpmax: hero.hpmax,
        atk: hero.atk,
        def: hero.def,
        mdef: hero.mdef,
        mana: hero.mana,
        type1: hero.type1,
        type2: hero.type2,
        equipment: equip ? [equip] : [],
        flags: { skill1, skill2: skill2 ?? 0 }
      };
      sandbox.core.status.checkBlock = { needCache: false };
      try {
        return project.functions.enemys.getDamageInfo(enemy, sandbox.core.status.hero, null, null, floorId);
      } catch (error) {
        return { error: error instanceof Error ? error.message : String(error) };
      }
    }
  };
}

function runPrefixSearch(project, damageOracle, options) {
  const models = new Map(EARLY_FLOORS.map(floorId => [floorId, buildFloorModel(project, floorId)]));
  const levelUps = project.data.firstData.levelUp ?? [];
  const battleCache = new Map();
  const componentCache = new Map();
  const seen = new Map();
  const frontier = [];
  const finished = [];
  const blockers = {
    dominated: 0,
    hpPruned: 0,
    damageNull: 0,
    damageErrors: new Map(),
    battleCacheHits: 0,
    battleCacheMisses: 0,
    battleOutcomeCandidates: 0,
    battleOutcomePareto: 0,
    maxBattleOutcomeCandidates: 0,
    maxBattleParetoWidth: 0,
    componentCacheHits: 0,
    componentCacheMisses: 0
  };
  let expanded = 0;
  let generated = 0;
  let stopReason = "exhausted";

  for (const state of normalizeBranches(initialState())) {
    frontier.push(state);
    generated += 1;
  }

  while (frontier.length > 0) {
    if (expanded >= options.maxExpanded) {
      stopReason = `max-expanded ${options.maxExpanded} reached`;
      break;
    }
    const state = frontier.pop();
    expanded += 1;
    if (options.checkpointOut && expanded % options.checkpointIntervalExpanded === 0) {
      writeCheckpoint();
    }
    const dominance = updateDominanceLabels(seen, state);
    if (!dominance.kept) {
      blockers.dominated += 1;
      continue;
    }
    if (state.floorId === "WildArea") {
      finished.push(state);
      continue;
    }
    for (const next of expandState(state)) {
      frontier.push(next);
      generated += 1;
    }
  }

  const completed = frontier.length === 0 && stopReason === "exhausted";
  const finalFrontier = pruneDominatedStates(finished);
  finalFrontier.sort((left, right) => prefixScore(right) - prefixScore(left) || right.hp - left.hp);
  const report = buildReport(completed, finalFrontier);
  if (options.checkpointOut) writeCheckpoint(report);
  return report;

  function writeCheckpoint(report = null) {
    const checkpoint = report ?? buildReport(false, pruneDominatedStates(finished));
    mkdirSync(dirname(options.checkpointOut), { recursive: true });
    writeFileSync(options.checkpointOut, `${JSON.stringify(checkpoint, jsonReplacer, 2)}\n`, "utf8");
  }

  function buildReport(completedFlag, finalFrontier) {
    return {
      schemaVersion: 1,
      source: {
        project: options.project,
        maxExpanded: options.maxExpanded,
        topBattles: options.topBattles
      },
      exactness: {
        completed: completedFlag,
        exactPrefixFrontier: completedFlag,
        reason: completedFlag
          ? "1F-3F prefix search exhausted under modeled battle, item, level, skill-slot, gate, and necessary-heal semantics"
          : stopReason,
        caveat: "This proves only the modeled 1F-3F entry frontier. Any candidate used for a final claim still needs full-route official runtime validation."
      },
      summary: {
        completed: completedFlag,
        stopReason,
        expanded,
        generated,
        remainingQueue: frontier.length,
        seenStructural: seen.size,
        finished: finished.length,
        frontierSize: finalFrontier.length,
        best: finalFrontier[0] ? stateSummary(finalFrontier[0]) : null,
        blockers: {
          dominated: blockers.dominated,
          hpPruned: blockers.hpPruned,
          damageNull: blockers.damageNull,
          damageErrors: [...blockers.damageErrors.entries()].map(([message, count]) => ({ message, count })),
          battleCacheHits: blockers.battleCacheHits,
          battleCacheMisses: blockers.battleCacheMisses,
          battleOutcomeCandidates: blockers.battleOutcomeCandidates,
          battleOutcomePareto: blockers.battleOutcomePareto,
          maxBattleOutcomeCandidates: blockers.maxBattleOutcomeCandidates,
          maxBattleParetoWidth: blockers.maxBattleParetoWidth,
          componentCacheHits: blockers.componentCacheHits,
          componentCacheMisses: blockers.componentCacheMisses
        }
      },
      frontier: finalFrontier.map(stateSummary)
    };
  }

  function initialState() {
    const hero = project.data.firstData.hero;
    return {
      floorId: "Route01",
      x: hero.loc.x,
      y: hero.loc.y,
      masks: Object.fromEntries(EARLY_FLOORS.map(floorId => [floorId, 0n])),
      itemMasks: Object.fromEntries(EARLY_FLOORS.map(floorId => [floorId, 0n])),
      route02Door: 0,
      route03Door: 0,
      route03Reward: false,
      initialEventDone: false,
      hp: hero.hp,
      hpmax: hero.hpmax,
      atk: hero.atk,
      def: hero.def,
      mdef: hero.mdef,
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
      ownedEquips: new Set([...(hero.equipment ?? []), ...Object.keys(hero.items?.equips ?? {})]),
      skillSlots: initialSkillSlots(hero),
      route: []
    };
  }

  function expandState(state) {
    const result = [];
    const model = models.get(state.floorId);
    const info = cachedComponentInfo(state, model);
    const exit = FLOOR_EXIT[state.floorId];
    if (exit && info.exitReachable) {
      const next = cloneState(state);
      next.route.push(`changeFloor:${exit.nextFloorId}`);
      next.floorId = exit.nextFloorId;
      next.x = exit.nextX;
      next.y = exit.nextY;
      result.push(...normalizeBranches(next));
    }
    for (const enemyIndex of info.frontierEnemies) {
      addFightBranches(result, state, model, enemyIndex, info.frontierApproaches.get(enemyIndex) ?? []);
    }
    return result;
  }

  function addFightBranches(target, state, model, enemyIndex, approaches) {
    const enemy = model.enemies[enemyIndex];
    const outcomes = selectedBattleOutcomes(state, enemy);
    for (const outcome of outcomes) {
      const plans = survivalHealingPlans(state, outcome.damage);
      if (plans.length === 0) {
        blockers.hpPruned += 1;
        continue;
      }
      for (const plan of plans) {
        for (const approachCell of approaches) {
          const next = cloneState(state);
          applyHealingPlan(next, plan);
          next.masks[model.floorId] |= 1n << BigInt(enemyIndex);
          next.x = cellPosition(model.width, approachCell).x;
          next.y = cellPosition(model.width, approachCell).y;
          if (model.floorId === "Route02") next.route02Door += 1;
          if (model.floorId === "Route03") next.route03Door += 1;
          next.route.push(formatFightRoute(model.floorId, enemy, outcome, cellPosition(model.width, approachCell)));
          for (const branch of applyRewardsBranches(next, enemy.id, outcome.equip)) {
            target.push(...normalizeBranches(branch));
          }
        }
      }
    }
  }

  function normalizeBranches(seed) {
    let states = [seed];
    while (true) {
      let changed = false;
      const nextStates = [];
      for (const state of states) {
        if (state.floorId === "Route01" && !state.initialEventDone) {
          const eventState = cloneState(state);
          eventState.initialEventDone = true;
          eventState.route.push("event:Route01:starterSkills");
          let branches = [eventState];
          for (const skillId of [" Tackle", " Growl", " WaterGun"]) {
            branches = branches.flatMap(branch => addItemBranches(branch, skillId, "starter"));
          }
          nextStates.push(...branches);
          changed = true;
          continue;
        }
        if (state.floorId === "Route03" && state.route03Door >= 6 && !state.route03Reward) {
          const reward = cloneState(state);
          reward.route03Reward = true;
          reward.route.push("event:Route03:doorReward");
          reward.ownedEquips.add("coin");
          reward.lifeWand += 2;
          nextStates.push(reward);
          changed = true;
          continue;
        }
        if (state.floorId === "WildArea") {
          nextStates.push(state);
          continue;
        }
        const model = models.get(state.floorId);
        const info = cachedComponentInfo(state, model);
        let picked = false;
        for (const itemIndex of info.reachableItems) {
          const bit = 1n << BigInt(itemIndex);
          if ((state.itemMasks[state.floorId] & bit) !== 0n) continue;
          const item = model.items[itemIndex];
          const next = cloneState(state);
          next.itemMasks[state.floorId] |= bit;
          next.route.push(`get:${state.floorId}:${item.x},${item.y}:${item.id}`);
          nextStates.push(...addItemBranches(next, item.id, "map"));
          changed = true;
          picked = true;
          break;
        }
        if (!picked) {
          state.reachKey = info.componentKey;
          nextStates.push(state);
        }
      }
      states = nextStates;
      if (!changed) return states;
    }
  }

  function addItemBranches(state, id, _source = "item") {
    if (id in SCORE_ITEMS || CANDY_ITEMS.has(id)) {
      state[id] = (state[id] ?? 0) + 1;
      return [state];
    }
    if (project.items[id]?.cls === "equips") {
      state.ownedEquips.add(id);
      return [state];
    }
    if (isSkillId(id)) return learnSkillBranches(state, id);
    return [state];
  }

  function learnSkillBranches(state, skillId) {
    if (state.skillSlots.includes(skillId)) return [state];
    const placeholderIndex = state.skillSlots.findIndex(id => typeof id === "string" && id.startsWith("!"));
    if (placeholderIndex >= 0) {
      const slots = [...state.skillSlots];
      slots.splice(placeholderIndex, 1);
      slots.push(skillId);
      state.skillSlots = slots;
      return [state];
    }
    const oldSkills = state.skillSlots.filter(isSkillId);
    const branches = [cloneStateWithRoute(state, `learn:${skillId}:cancel`)];
    for (let index = 0; index < oldSkills.length; index += 1) {
      const next = cloneStateWithRoute(state, `learn:${skillId}:replace:${index}`);
      const slotIndex = skillSlotIndexBySkillIndex(next.skillSlots, index);
      if (slotIndex < 0) continue;
      const slots = [...next.skillSlots];
      slots.splice(slotIndex, 1);
      slots.push(skillId);
      next.skillSlots = slots;
      branches.push(next);
    }
    return branches;
  }

  function selectedBattleOutcomes(state, enemy) {
    const outcomes = battleOutcomes(state, enemy);
    return options.topBattles > 0 ? outcomes.slice(0, options.topBattles) : outcomes;
  }

  function battleOutcomes(state, enemy) {
    const cacheKey = [
      enemy.floorId,
      enemy.id,
      state.hpmax,
      state.atk,
      state.def,
      state.mdef,
      state.mana,
      state.type1,
      state.type2 ?? "",
      [...state.ownedEquips].sort().join(","),
      skillSlotsKey(state.skillSlots)
    ].join("|");
    const cached = battleCache.get(cacheKey);
    if (cached) {
      blockers.battleCacheHits += 1;
      return cached;
    }
    blockers.battleCacheMisses += 1;
    const candidates = [];
    const equips = [undefined, ...state.ownedEquips].filter(id => id === undefined || project.items[id]?.cls === "equips");
    const skills = state.skillSlots.filter(skill => isSkillId(skill) && project.items[skill]?.feature);
    for (const equip of equips) {
      const choiceLocked = equip === "ChoiceBand" || equip === "ChoiceScarf";
      if (choiceLocked) {
        for (const skill of skills) addOutcome(candidates, state, enemy, equip, skill, 0);
      } else {
        for (const skill1 of skills) {
          for (const skill2 of skills) addOutcome(candidates, state, enemy, equip, skill1, skill2);
        }
      }
    }
    const outcomes = paretoBattleOutcomes(candidates);
    outcomes.sort((left, right) => (left.damage - right.damage) || (right.money - left.money) || (right.exp - left.exp));
    battleCache.set(cacheKey, outcomes);
    blockers.battleOutcomeCandidates += candidates.length;
    blockers.battleOutcomePareto += outcomes.length;
    blockers.maxBattleOutcomeCandidates = Math.max(blockers.maxBattleOutcomeCandidates, candidates.length);
    blockers.maxBattleParetoWidth = Math.max(blockers.maxBattleParetoWidth, outcomes.length);
    return outcomes;
  }

  function addOutcome(candidates, state, enemy, equip, skill1, skill2) {
    const info = damageOracle.getDamage(enemy.id, publicStats(state), enemy.floorId, skill1, skill2, equip);
    if (!info) {
      blockers.damageNull += 1;
      return;
    }
    if (info.error) {
      blockers.damageErrors.set(info.error, (blockers.damageErrors.get(info.error) ?? 0) + 1);
      return;
    }
    if (info.damage == null) {
      blockers.damageNull += 1;
      return;
    }
    const rewards = battleRewards(enemy.id, equip);
    candidates.push({
      damage: info.damage,
      turn: info.turn,
      equip,
      skill1,
      skill2: skill2 || undefined,
      money: rewards.money,
      exp: rewards.exp
    });
  }

  function paretoBattleOutcomes(candidates) {
    const dedup = new Map();
    for (const candidate of candidates) {
      const key = [candidate.damage, candidate.money, candidate.exp].join("|");
      const old = dedup.get(key);
      if (!old || materializationTieBreaker(candidate) > materializationTieBreaker(old)) dedup.set(key, candidate);
    }
    const unique = [...dedup.values()];
    return unique.filter((candidate, index) => !unique.some((other, otherIndex) => {
      if (index === otherIndex) return false;
      return other.damage <= candidate.damage &&
        other.money >= candidate.money &&
        other.exp >= candidate.exp &&
        (other.damage < candidate.damage || other.money > candidate.money || other.exp > candidate.exp);
    }));
  }

  function survivalHealingPlans(state, damage) {
    const base = {
      useLifeWand: 0,
      useSuperPotion: 0,
      useMaxPotion: 0,
      hpAfter: state.hp - damage,
      remainingLifeWand: state.lifeWand,
      remainingSuperPotion: state.SuperPotion,
      remainingMaxPotion: state.MaxPotion
    };
    if (base.hpAfter > 0) return [base];
    const plans = [];
    for (let life = 0; life <= state.lifeWand; life += 1) {
      for (let sup = 0; sup <= state.SuperPotion; sup += 1) {
        consider(life, sup, 0);
      }
    }
    if (state.MaxPotion > 0) consider(0, 0, 1);
    return paretoPruneHealingPlans(plans);

    function consider(life, sup, max) {
      const healedHp = max > 0
        ? state.hpmax
        : Math.min(state.hpmax, state.hp + life * 20 + sup * 50);
      const hpAfter = healedHp - damage;
      if (hpAfter <= 0) return;
      plans.push({
        useLifeWand: life,
        useSuperPotion: sup,
        useMaxPotion: max,
        hpAfter,
        remainingLifeWand: state.lifeWand - life,
        remainingSuperPotion: state.SuperPotion - sup,
        remainingMaxPotion: state.MaxPotion - max
      });
    }
  }

  function paretoPruneHealingPlans(plans) {
    const unique = [];
    for (const plan of plans) {
      if (unique.some(other => other.hpAfter >= plan.hpAfter &&
        other.remainingLifeWand >= plan.remainingLifeWand &&
        other.remainingSuperPotion >= plan.remainingSuperPotion &&
        other.remainingMaxPotion >= plan.remainingMaxPotion &&
        (other.hpAfter > plan.hpAfter ||
          other.remainingLifeWand > plan.remainingLifeWand ||
          other.remainingSuperPotion > plan.remainingSuperPotion ||
          other.remainingMaxPotion > plan.remainingMaxPotion))) {
        continue;
      }
      unique.push(plan);
    }
    unique.sort((left, right) => prefixReserve(right) - prefixReserve(left) || right.hpAfter - left.hpAfter);
    return unique;
  }

  function applyHealingPlan(state, plan) {
    state.lifeWand = plan.remainingLifeWand;
    state.SuperPotion = plan.remainingSuperPotion;
    state.MaxPotion = plan.remainingMaxPotion;
    state.hp = plan.hpAfter;
    if (plan.useLifeWand > 0 || plan.useSuperPotion > 0 || plan.useMaxPotion > 0) {
      state.route.push(`heal:use${plan.useLifeWand}xlifeWand/${plan.useSuperPotion}xSuperPotion/${plan.useMaxPotion}xMaxPotion`);
    }
  }

  function applyRewardsBranches(state, enemyId, equip) {
    const rewards = battleRewards(enemyId, equip);
    state.money += rewards.money;
    state.exp += rewards.exp;
    return applyLevelUpsBranches(state);
  }

  function battleRewards(enemyId, equip) {
    const enemy = project.enemys[enemyId];
    let money = enemy?.money ?? 0;
    let exp = enemy?.exp ?? 0;
    if (equip === "coin") money *= 2;
    if (equip === "LuckyEgg") exp = Math.floor(exp * 1.5);
    return { money, exp };
  }

  function applyLevelUpsBranches(seed) {
    let states = [seed];
    while (true) {
      let leveled = false;
      const nextStates = [];
      for (const state of states) {
        if (state.lv >= levelUps.length) {
          nextStates.push(state);
          continue;
        }
        const entry = levelUps[state.lv];
        if (!entry) {
          nextStates.push(state);
          continue;
        }
        const need = Number(entry.need ?? 0);
        if (state.exp < need) {
          nextStates.push(state);
          continue;
        }
        const fromLv = state.lv;
        state.lv += 1;
        if (entry.clear) state.exp -= need;
        let actionStates = [state];
        for (const action of entry.action ?? []) {
          actionStates = actionStates.flatMap(branch => applyLevelActionBranches(branch, action, fromLv, state.lv));
        }
        nextStates.push(...actionStates);
        leveled = true;
      }
      states = nextStates;
      if (!leveled) break;
    }
    for (const state of states) {
      if (state.hp > state.hpmax) state.hp = state.hpmax;
    }
    return states;
  }

  function applyLevelActionBranches(state, action, fromLv, toLv) {
    if (typeof action === "string" || !action) return [state];
    if (action.type === "setValue" && typeof action.name === "string") {
      const field = action.name.startsWith("status:") ? action.name.slice("status:".length) : null;
      if (!field || !(field in state)) return [state];
      const value = Number(action.value ?? 0);
      if (action.operator === "+=") state[field] += value;
      else if (action.operator === "-=") state[field] -= value;
      else state[field] = value;
      return [state];
    }
    if (action.type === "function" && typeof action.function === "string") {
      const getItem = /core\.getItem\(["']([^"']+)["']\)/.exec(action.function);
      let states = getItem ? addItemBranches(state, getItem[1], `level:${fromLv}->${toLv}`) : [state];
      const type2 = /core\.status\.hero\.type2\s*=\s*["']([^"']+)["']/.exec(action.function);
      if (type2) {
        for (const branch of states) branch.type2 = type2[1];
      }
      return states;
    }
    return [state];
  }

  function cachedComponentInfo(state, model) {
    const cacheKey = [
      state.floorId,
      state.masks[state.floorId],
      state.itemMasks[state.floorId],
      state.x,
      state.y,
      state.route02Door,
      state.route03Door,
      state.route03Reward,
      state.initialEventDone
    ].join("|");
    const cached = componentCache.get(cacheKey);
    if (cached) {
      blockers.componentCacheHits += 1;
      return cached;
    }
    blockers.componentCacheMisses += 1;
    const info = componentInfo(model, state);
    componentCache.set(cacheKey, info);
    return info;
  }

  function componentInfo(model, state) {
    const seenCells = new Uint8Array(model.width * model.height);
    const start = cellIndex(model.width, state.x, state.y);
    const queue = [];
    const frontier = new Set();
    const frontierApproaches = new Map();
    const reachableItems = new Set();
    let componentKey = start;
    let exitReachable = false;
    if (!isPassableCell(model, start, state)) {
      return { frontierEnemies: [], frontierApproaches: new Map(), reachableItems: [], exitReachable: false, componentKey: null };
    }
    seenCells[start] = 1;
    queue.push(start);
    for (let head = 0; head < queue.length; head += 1) {
      const cell = queue[head];
      if (cell < componentKey) componentKey = cell;
      const pos = cellPosition(model.width, cell);
      const exit = FLOOR_EXIT[model.floorId];
      if (exit && pos.x === exit.x && pos.y === exit.y) {
        exitReachable = true;
        continue;
      }
      const itemIndex = model.itemByCell.get(cell);
      if (itemIndex !== undefined && (state.itemMasks[model.floorId] & (1n << BigInt(itemIndex))) === 0n) reachableItems.add(itemIndex);
      for (const nextCell of neighborCells(model, pos.x, pos.y)) {
        const enemyIndex = model.enemyByCell.get(nextCell);
        if (enemyIndex !== undefined && (state.masks[model.floorId] & (1n << BigInt(enemyIndex))) === 0n) {
          frontier.add(enemyIndex);
          let approaches = frontierApproaches.get(enemyIndex);
          if (!approaches) {
            approaches = new Set();
            frontierApproaches.set(enemyIndex, approaches);
          }
          approaches.add(cell);
          continue;
        }
        if (!seenCells[nextCell] && isPassableCell(model, nextCell, state)) {
          seenCells[nextCell] = 1;
          queue.push(nextCell);
        }
      }
    }
    return {
      frontierEnemies: [...frontier],
      frontierApproaches,
      reachableItems: [...reachableItems],
      exitReachable,
      componentKey
    };
  }

  function isPassableCell(model, cell, state) {
    const kind = model.kindByCell[cell];
    if (kind === "empty" || kind === "item" || kind === "passable") return true;
    if (kind === "starterEvent") return state.initialEventDone;
    if (kind === "gate") return isGateOpen(model.floorId, state);
    if (kind === "enemy") {
      const enemyIndex = model.enemyByCell.get(cell);
      return enemyIndex !== undefined && (state.masks[model.floorId] & (1n << BigInt(enemyIndex))) !== 0n;
    }
    return false;
  }

  function isGateOpen(floorId, state) {
    const gate = FLOOR_GATE[floorId];
    if (!gate) return false;
    if (floorId === "Route03" && !state.route03Reward) return false;
    return state[gate.countField] >= gate.openAt;
  }

  function publicStats(state) {
    return {
      hp: state.hp,
      hpmax: state.hpmax,
      atk: state.atk,
      def: state.def,
      mdef: state.mdef,
      mana: state.mana,
      type1: state.type1,
      type2: state.type2
    };
  }

  function prefixScore(state) {
    return state.hp + state.lifeWand * 20 + state.SuperPotion * 50 + state.MaxPotion * 100;
  }

  function prefixReserve(plan) {
    return plan.hpAfter + plan.remainingLifeWand * 20 + plan.remainingSuperPotion * 50 + plan.remainingMaxPotion * 100;
  }
}

function buildFloorModel(project, floorId) {
  const floor = project.floors[floorId];
  const height = floor.map.length;
  const width = floor.map.reduce((max, row) => Math.max(max, row.length), 0);
  const enemies = [];
  const items = [];
  const kindByCell = Array.from({ length: width * height }, () => "blocked");
  const enemyByCell = new Map();
  const itemByCell = new Map();
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const tile = floor.map[y]?.[x] ?? 0;
      const entry = project.maps[String(tile)];
      const cell = cellIndex(width, x, y);
      if (floorId === "Route01" && x === 6 && y === 11) {
        kindByCell[cell] = "starterEvent";
      } else if (tile === 85) {
        kindByCell[cell] = "gate";
      } else if (tile === 0) {
        kindByCell[cell] = "empty";
      } else if (entry && ENEMY_CLASSES.has(entry.cls ?? "")) {
        const enemy = { index: enemies.length, floorId, x, y, tile, id: entry.id };
        enemies.push(enemy);
        enemyByCell.set(cell, enemy.index);
        kindByCell[cell] = "enemy";
      } else if (entry?.cls === "items") {
        const item = { index: items.length, floorId, x, y, tile, id: entry.id };
        items.push(item);
        itemByCell.set(cell, item.index);
        kindByCell[cell] = "item";
      } else if (entry?.canPass === true || entry?.noPass === false) {
        kindByCell[cell] = "passable";
      }
    }
  }
  return { floorId, floor, width, height, enemies, items, kindByCell, enemyByCell, itemByCell };
}

function stateSummary(state) {
  return {
    floorId: state.floorId,
    hp: roundNumber(state.hp),
    hpmax: state.hpmax,
    atk: state.atk,
    def: state.def,
    mdef: state.mdef,
    mana: state.mana,
    money: state.money,
    exp: roundNumber(state.exp),
    exp2: Math.round(state.exp * 2),
    lv: state.lv,
    type1: state.type1,
    type2: state.type2,
    loc: { x: state.x, y: state.y },
    route02Door: state.route02Door,
    route03Door: state.route03Door,
    route03Reward: state.route03Reward,
    potions: {
      lifeWand: state.lifeWand,
      SuperPotion: state.SuperPotion,
      MaxPotion: state.MaxPotion
    },
    ownedEquips: [...state.ownedEquips].sort(),
    equipmentOptions: [...state.ownedEquips].sort(),
    skillSlots: [...state.skillSlots],
    prefixScore: state.hp + state.lifeWand * 20 + state.SuperPotion * 50 + state.MaxPotion * 100,
    routeLength: state.route.length,
    route: state.route
  };
}

function compareSaveSummary(save, frontier) {
  const hero = save.data.hero;
  const comparable = {
    hp: hero.hp,
    hpmax: hero.hpmax,
    atk: hero.atk,
    def: hero.def,
    mdef: hero.mdef,
    mana: hero.mana,
    money: hero.money,
    exp: hero.exp,
    exp2: Math.round(hero.exp * 2),
    lv: hero.lv,
    type1: hero.type1,
    type2: hero.type2,
    potions: {
      lifeWand: hero.items?.tools?.lifeWand ?? 0,
      SuperPotion: hero.items?.tools?.SuperPotion ?? 0,
      MaxPotion: hero.items?.tools?.MaxPotion ?? 0
    },
    ownedEquips: [...new Set([...(hero.equipment ?? []), ...Object.keys(hero.items?.equips ?? {})])].sort(),
    equipment: hero.equipment ?? [],
    skillSlots: initialSkillSlots(hero),
    prefixScore: hero.hp +
      (hero.items?.tools?.lifeWand ?? 0) * 20 +
      (hero.items?.tools?.SuperPotion ?? 0) * 50 +
      (hero.items?.tools?.MaxPotion ?? 0) * 100
  };
  const exactMatches = frontier.filter(state => {
    return state.hp === comparable.hp &&
      state.hpmax === comparable.hpmax &&
      state.atk === comparable.atk &&
      state.def === comparable.def &&
      state.mana === comparable.mana &&
      state.money === comparable.money &&
      state.exp2 === comparable.exp2 &&
      state.lv === comparable.lv &&
      state.potions.lifeWand === comparable.potions.lifeWand &&
      state.potions.SuperPotion === comparable.potions.SuperPotion &&
      state.potions.MaxPotion === comparable.potions.MaxPotion &&
      state.ownedEquips.join(",") === comparable.ownedEquips.join(",") &&
      skillSlotsKey(state.skillSlots) === skillSlotsKey(comparable.skillSlots);
  });
  const dominators = frontier.filter(state => dominatesSaveEntry(state, comparable));
  return {
    save: comparable,
    exactMatchCount: exactMatches.length,
    dominatorCount: dominators.length,
    bestDominator: dominators[0] ? stateSummary(dominators.sort((left, right) => right.hp - left.hp)[0]) : null
  };
}

function dominatesSaveEntry(state, save) {
  if (state.hpmax < save.hpmax || state.atk < save.atk || state.def < save.def || state.mana < save.mana) return false;
  if (state.lv < save.lv || state.exp2 < save.exp2) return false;
  if (state.money < save.money) return false;
  if (state.potions.lifeWand < save.potions.lifeWand || state.potions.SuperPotion < save.potions.SuperPotion || state.potions.MaxPotion < save.potions.MaxPotion) return false;
  for (const equip of save.ownedEquips) {
    if (!state.ownedEquips.includes(equip)) return false;
  }
  for (const skill of save.skillSlots.filter(isSkillId)) {
    if (!state.skillSlots.includes(skill)) return false;
  }
  return state.hp >= save.hp;
}

function cloneState(state) {
  return {
    ...state,
    masks: { ...state.masks },
    itemMasks: { ...state.itemMasks },
    ownedEquips: new Set(state.ownedEquips),
    skillSlots: [...state.skillSlots],
    route: [...state.route]
  };
}

function cloneStateWithRoute(state, action) {
  const next = cloneState(state);
  next.route.push(action);
  return next;
}

function materializationTieBreaker(outcome) {
  let score = 0;
  if (outcome.equip === "coin") score += 3;
  if (outcome.equip === "LuckyEgg") score += 2;
  if (outcome.equip) score += 1;
  if (outcome.skill1 === outcome.skill2) score += 1;
  return score;
}

function formatFightRoute(floorId, enemy, outcome, approach) {
  return `fight:${floorId}:${enemy.x},${enemy.y}:${enemy.id}:d${roundNumber(outcome.damage)}:${outcome.equip ?? "none"}:${outcome.skill1}/${outcome.skill2 ?? outcome.skill1}:from:${approach.x},${approach.y}`;
}

function initialSkillSlots(hero) {
  return Object.keys(hero.items?.constants ?? {})
    .filter(id => isSkillId(id) || (typeof id === "string" && id.startsWith("!")));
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

function skillSlotsKey(slots) {
  return slots.map(slot => slot ?? "").join(",");
}

function isSkillId(id) {
  return typeof id === "string" && id.startsWith(" ");
}

function updateDominanceLabels(seen, state) {
  const key = dominanceKey(state);
  const label = dominanceLabel(state);
  const labels = seen.get(key);
  if (!labels) {
    seen.set(key, [label]);
    return { kept: true };
  }
  if (labels.some(existing => dominatesLabel(existing, label))) return { kept: false };
  let write = 0;
  for (let read = 0; read < labels.length; read += 1) {
    if (dominatesLabel(label, labels[read])) continue;
    labels[write++] = labels[read];
  }
  labels.length = write;
  labels.push(label);
  return { kept: true };
}

function pruneDominatedStates(states) {
  const buckets = new Map();
  for (const state of states) {
    const key = dominanceKey(state);
    const label = dominanceLabel(state);
    let entries = buckets.get(key);
    if (!entries) {
      entries = [];
      buckets.set(key, entries);
    }
    if (entries.some(entry => dominatesLabel(entry.label, label))) continue;
    let write = 0;
    for (let read = 0; read < entries.length; read += 1) {
      if (dominatesLabel(label, entries[read].label)) continue;
      entries[write++] = entries[read];
    }
    entries.length = write;
    entries.push({ label, state });
  }
  return [...buckets.values()].flatMap(entries => entries.map(entry => entry.state));
}

function dominanceKey(state) {
  return [
    state.floorId,
    state.reachKey ?? `${state.x},${state.y}`,
    state.masks.Route01,
    state.masks.Route02,
    state.masks.Route03,
    state.itemMasks.Route01,
    state.itemMasks.Route02,
    state.itemMasks.Route03,
    state.route02Door,
    state.route03Door,
    state.route03Reward ? 1 : 0,
    state.initialEventDone ? 1 : 0,
    state.lv,
    state.hpmax,
    state.atk,
    state.def,
    state.mdef,
    state.mana,
    state.type1 ?? "",
    state.type2 ?? "",
    setKey(state.ownedEquips),
    skillSlotsKey(state.skillSlots)
  ].join("|");
}

function dominanceLabel(state) {
  return {
    hp: state.hp,
    money: state.money,
    exp2: Math.round(state.exp * 2),
    lifeWand: state.lifeWand,
    SuperPotion: state.SuperPotion,
    MaxPotion: state.MaxPotion,
    RareCandy: state.RareCandy,
    ExpCandyXS: state.ExpCandyXS,
    ExpCandyS: state.ExpCandyS
  };
}

function dominatesLabel(left, right) {
  for (const field of ["hp", "money", "exp2", "lifeWand", "SuperPotion", "MaxPotion", "RareCandy", "ExpCandyXS", "ExpCandyS"]) {
    if ((left[field] ?? 0) < (right[field] ?? 0)) return false;
  }
  return true;
}

function setKey(set) {
  return [...set].sort().join(",");
}

function cellIndex(width, x, y) {
  return y * width + x;
}

function cellPosition(width, cell) {
  return { x: cell % width, y: Math.floor(cell / width) };
}

function neighborCells(model, x, y) {
  const cells = [];
  if (x > 0) cells.push(cellIndex(model.width, x - 1, y));
  if (x + 1 < model.width) cells.push(cellIndex(model.width, x + 1, y));
  if (y > 0) cells.push(cellIndex(model.width, x, y - 1));
  if (y + 1 < model.height) cells.push(cellIndex(model.width, x, y + 1));
  return cells;
}

function roundNumber(value) {
  return Math.round(Number(value) * 1000) / 1000;
}

main().catch(error => {
  console.error(error instanceof Error ? error.stack ?? error.message : String(error));
  process.exitCode = 1;
});
