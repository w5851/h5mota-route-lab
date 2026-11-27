#!/usr/bin/env node

import { mkdir, open, readFile, rename } from "node:fs/promises";
import { closeSync, fsyncSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync, writeSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import vm from "node:vm";
import { deserialize, serialize } from "node:v8";

const ENEMY_CLASSES = new Set(["enemys", "enemy48"]);
const SCORE_ITEMS = { lifeWand: 20, SuperPotion: 50, MaxPotion: 100 };
const CANDY_ITEMS = new Set(["RareCandy", "ExpCandyXS", "ExpCandyS"]);
const SHOP_NON_POTION = [
  { id: " Curse", money: 40, kind: "skill", bit: 1 },
  { id: "SoftSand", money: 50, kind: "equip", bit: 2 },
  { id: "ChoiceBand", money: 125, kind: "equip", bit: 4 },
  { id: "ChoiceScarf", money: 125, kind: "equip", bit: 8 },
  { id: " Earthquake", money: 125, kind: "skill", bit: 16 }
];
const SHOP_SELL = [
  { id: "MysticWater", money: 25, kind: "equip", bit: 1 },
  { id: "SoftSand", money: 25, kind: "equip", bit: 2 },
  { id: "ChoiceBand", money: 63, kind: "equip", bit: 4 },
  { id: "ChoiceScarf", money: 63, kind: "equip", bit: 8 }
];

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    const value = argv[i + 1];
    if (!value) throw new Error(`Missing value for ${key}`);
    if (key === "--project") out.project = value;
    else if (key === "--save") out.save = value;
    else if (key === "--out") out.out = value;
    else if (key === "--max-expanded") out.maxExpanded = Number.parseInt(value, 10);
    else if (key === "--max-queue") out.maxQueue = Number.parseInt(value, 10);
    else if (key === "--top-battles") out.topBattles = Number.parseInt(value, 10);
    else if (key === "--top-heals") out.topHeals = Number.parseInt(value, 10);
    else if (key === "--checkpoint-out") out.checkpointOut = value;
    else if (key === "--checkpoint-interval-ms") out.checkpointIntervalMs = Number.parseInt(value, 10);
    else if (key === "--checkpoint-interval-expanded") out.checkpointIntervalExpanded = Number.parseInt(value, 10);
    else if (key === "--resume-checkpoint") out.resumeCheckpoint = value;
    else if (key === "--resume-state-out") out.resumeStateOut = value;
    else if (key === "--resume-state-interval-ms") out.resumeStateIntervalMs = Number.parseInt(value, 10);
    else if (key === "--resume-state-interval-expanded") out.resumeStateIntervalExpanded = Number.parseInt(value, 10);
    else if (key === "--incumbent-score") out.incumbentScore = Number.parseInt(value, 10);
    else if (key === "--damage-bound-margin") out.damageBoundMargin = Number.parseInt(value, 10);
    else if (key === "--segmented") out.segmented = parseBoolean(value, key);
    else if (key === "--final-extra-expanded") out.finalExtraExpanded = Number.parseInt(value, 10);
    else if (key === "--shard-count") out.shardCount = Number.parseInt(value, 10);
    else if (key === "--shard-index") out.shardIndex = Number.parseInt(value, 10);
    else if (key === "--keep-skill") out.keepSkill = value;
    else if (key === "--priority-skill") out.prioritySkill = value;
    else if (key === "--force-learn-skill") out.forceLearnSkill = value;
    else if (key === "--final-solver") out.finalSolver = parseBoolean(value, key);
    else if (key === "--final-solver-max-states") out.finalSolverMaxStates = Number.parseInt(value, 10);
    else if (key === "--eager-final-solver") out.eagerFinalSolver = parseBoolean(value, key);
    else if (key === "--queue-compact-interval-expanded") out.queueCompactIntervalExpanded = Number.parseInt(value, 10);
    else if (key === "--queue-compact-upper-bound") out.queueCompactUpperBound = parseBoolean(value, key);
    else if (key === "--wild-exit-bound") out.wildExitBound = parseBoolean(value, key);
    else if (key === "--wild-tail-solver-threshold") out.wildTailSolverThreshold = Number.parseInt(value, 10);
    else if (key === "--wild-tail-solver-max-states") out.wildTailSolverMaxStates = Number.parseInt(value, 10);
    else if (key === "--trace-abstract-route") out.traceAbstractRoute = value;
    else if (key === "--trace-max-states") out.traceMaxStates = Number.parseInt(value, 10);
    else if (key === "--queue-bound-diagnostics") out.queueBoundDiagnostics = parseBoolean(value, key);
    else if (key === "--future-damage-frontier") out.futureDamageFrontier = parseBoolean(value, key);
    else if (key === "--allow-queue-drop") out.allowQueueDrop = parseBoolean(value, key);
    else throw new Error(`Unknown argument ${key}`);
    i += 1;
  }
  if (!out.project || !out.save || !out.out) {
    throw new Error("Usage: node tools/pokemon-demo-search.mjs --project <runtime-root> --save <h5save> --out <report.json> [--max-expanded <n>] [--max-queue <n>] [--top-battles <n>] [--top-heals <n>]");
  }
  out.maxExpanded ??= 200000;
  out.maxQueue ??= 1000000;
  out.topBattles ??= 3;
  out.topHeals ??= 0;
  out.checkpointIntervalMs ??= 30000;
  out.checkpointIntervalExpanded ??= 50000;
  out.resumeCheckpoint ??= null;
  out.resumeStateOut ??= out.checkpointOut ? `${out.checkpointOut}.state.bin` : null;
  out.resumeStateIntervalMs ??= Math.max(out.checkpointIntervalMs * 5, 300000);
  out.resumeStateIntervalExpanded ??= Math.max(out.checkpointIntervalExpanded * 10, 500000);
  out.damageBoundMargin ??= 160;
  out.segmented ??= false;
  out.finalExtraExpanded ??= 0;
  out.shardCount ??= 1;
  out.shardIndex ??= 0;
  out.keepSkill ??= null;
  out.prioritySkill ??= null;
  out.forceLearnSkill ??= null;
  out.finalSolver ??= false;
  out.finalSolverMaxStates ??= 50000;
  out.eagerFinalSolver ??= false;
  out.queueCompactIntervalExpanded ??= 0;
  out.queueCompactUpperBound ??= false;
  out.wildExitBound ??= false;
  out.wildTailSolverThreshold ??= 0;
  out.wildTailSolverMaxStates ??= 50000;
  out.traceAbstractRoute ??= null;
  out.traceMaxStates ??= 200000;
  out.queueBoundDiagnostics ??= false;
  out.futureDamageFrontier ??= false;
  out.allowQueueDrop ??= false;
  if (!Number.isInteger(out.traceMaxStates) || out.traceMaxStates < 1) {
    throw new Error("--trace-max-states must be a positive integer");
  }
  if (!Number.isInteger(out.resumeStateIntervalMs) || out.resumeStateIntervalMs < 1) {
    throw new Error("--resume-state-interval-ms must be a positive integer");
  }
  if (!Number.isInteger(out.resumeStateIntervalExpanded) || out.resumeStateIntervalExpanded < 1) {
    throw new Error("--resume-state-interval-expanded must be a positive integer");
  }
  if (!Number.isInteger(out.finalSolverMaxStates) || out.finalSolverMaxStates < 1) {
    throw new Error("--final-solver-max-states must be a positive integer");
  }
  if (!Number.isInteger(out.queueCompactIntervalExpanded) || out.queueCompactIntervalExpanded < 0) {
    throw new Error("--queue-compact-interval-expanded must be a non-negative integer");
  }
  if (!Number.isInteger(out.wildTailSolverThreshold) || out.wildTailSolverThreshold < 0) {
    throw new Error("--wild-tail-solver-threshold must be a non-negative integer");
  }
  if (out.wildTailSolverThreshold !== 0) {
    throw new Error("--wild-tail-solver-threshold is retired because per-state tail searches duplicate global work; use 0");
  }
  if (!Number.isInteger(out.wildTailSolverMaxStates) || out.wildTailSolverMaxStates < 1) {
    throw new Error("--wild-tail-solver-max-states must be a positive integer");
  }
  if (!Number.isInteger(out.shardCount) || out.shardCount < 1) throw new Error("--shard-count must be a positive integer");
  if (!Number.isInteger(out.shardIndex) || out.shardIndex < 0 || out.shardIndex >= out.shardCount) {
    throw new Error("--shard-index must be an integer in [0, shard-count)");
  }
  if (!Number.isInteger(out.finalExtraExpanded) || out.finalExtraExpanded < 0) {
    throw new Error("--final-extra-expanded must be a non-negative integer");
  }
  return out;
}

function parseBoolean(value, key) {
  if (value === "true" || value === "1" || value === "yes") return true;
  if (value === "false" || value === "0" || value === "no") return false;
  throw new Error(`${key} must be true or false`);
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const started = Date.now();
  const project = await loadProject(options.project);
  const save = JSON.parse(await readFile(options.save, "utf8"));
  const damageOracle = createDamageOracle(project);
  const search = createSearch(project, save, damageOracle, options);
  const report = options.traceAbstractRoute
    ? search.traceAbstractRoute(await loadAbstractRoute(options.traceAbstractRoute), options.traceAbstractRoute)
    : search.run();
  report.elapsedMs = Date.now() - started;
  await writeTextFileAtomic(options.out, `${JSON.stringify(report, jsonReplacer, 2)}\n`);
  if (options.traceAbstractRoute) {
    console.log(`pokemon-demo-search traced=${report.summary.matchedActions}/${report.summary.abstractRouteLength}, success=${report.summary.success} -> ${options.out}`);
  } else {
    console.log(`pokemon-demo-search expanded=${report.summary.expanded}, completed=${report.summary.completed}, bestScore=${report.summary.bestScore ?? "none"} -> ${options.out}`);
  }
}

function jsonReplacer(_key, value) {
  if (typeof value === "bigint") return value.toString();
  return value;
}

async function writeTextFileAtomic(filePath, text) {
  await mkdir(dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const handle = await open(tempPath, "w");
  try {
    await handle.writeFile(text, "utf8");
    await handle.sync();
  } finally {
    await handle.close();
  }
  await rename(tempPath, filePath);
}

function writeTextFileAtomicSync(filePath, text) {
  mkdirSync(dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const fd = openSync(tempPath, "w");
  try {
    writeFileSync(fd, text, "utf8");
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  renameSync(tempPath, filePath);
}

function writeBinaryFileAtomicSync(filePath, bytes) {
  mkdirSync(dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const fd = openSync(tempPath, "w");
  try {
    writeFileSync(fd, bytes);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  renameSync(tempPath, filePath);
}

function writeBinaryChunksAtomicSync(filePath, bytes, chunkSize = 512 * 1024 * 1024) {
  mkdirSync(dirname(filePath), { recursive: true });
  const dir = dirname(filePath);
  const base = basename(filePath);
  const token = `${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const chunkNames = [];
  const chunkCount = Math.max(1, Math.ceil(bytes.length / chunkSize));
  try {
    for (let index = 0; index < chunkCount; index += 1) {
      const name = `${base}.chunk-${token}-${String(index).padStart(4, "0")}`;
      const tempPath = join(dir, `${name}.tmp`);
      const finalPath = join(dir, name);
      const fd = openSync(tempPath, "w");
      try {
        const start = index * chunkSize;
        const end = Math.min(bytes.length, start + chunkSize);
        writeSync(fd, bytes, start, end - start, 0);
        fsyncSync(fd);
      } finally {
        closeSync(fd);
      }
      renameSync(tempPath, finalPath);
      chunkNames.push(name);
    }
    const manifest = {
      kind: "pokemon-demo-search-resume-state-manifest",
      schemaVersion: 1,
      totalLength: bytes.length,
      chunkSize,
      chunks: chunkNames
    };
    writeTextFileAtomicSync(filePath, `${JSON.stringify(manifest, null, 2)}\n`);
    cleanupOldResumeChunks(filePath, new Set(chunkNames));
  } catch (error) {
    for (const name of chunkNames) {
      try { unlinkSync(join(dir, name)); } catch {}
    }
    throw error;
  }
}

function cleanupOldResumeChunks(filePath, keep) {
  const dir = dirname(filePath);
  const prefix = `${basename(filePath)}.chunk-`;
  for (const entry of readdirSync(dir)) {
    if (!entry.startsWith(prefix) || keep.has(entry)) continue;
    try { unlinkSync(join(dir, entry)); } catch {}
  }
}

function readResumeStateBytes(filePath) {
  const first = readFileSync(filePath);
  if (first[0] !== 0x7b) return first;
  const text = first.toString("utf8").replace(/^\uFEFF/, "");
  let manifest;
  try {
    manifest = JSON.parse(text);
  } catch {
    return first;
  }
  if (manifest?.kind !== "pokemon-demo-search-resume-state-manifest") return first;
  const dir = dirname(filePath);
  const output = Buffer.allocUnsafe(manifest.totalLength);
  let offset = 0;
  for (const name of manifest.chunks) {
    const chunk = readFileSync(join(dir, name));
    chunk.copy(output, offset);
    offset += chunk.length;
  }
  if (offset !== manifest.totalLength) {
    throw new Error(`Resume checkpoint chunk length mismatch: expected ${manifest.totalLength}, read ${offset}`);
  }
  return output;
}

async function loadAbstractRoute(filePath) {
  const parsed = JSON.parse(await readFile(filePath, "utf8"));
  const route = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed.abstractRoute)
      ? parsed.abstractRoute
      : Array.isArray(parsed.best?.route)
        ? parsed.best.route
        : Array.isArray(parsed.route)
          ? parsed.route
          : null;
  if (!route) throw new Error(`No abstract route array found in ${filePath}`);
  return route;
}

async function loadProject(root) {
  const projectDir = await resolveProjectDir(root);
  const data = await loadVarAssignment(join(projectDir, "data.js"), "data_");
  const maps = await loadVarAssignment(join(projectDir, "maps.js"), "maps_");
  const enemys = await loadVarAssignment(join(projectDir, "enemys.js"), "enemys_");
  const items = await loadVarAssignment(join(projectDir, "items.js"), "items_");
  const functionsLoaded = await loadVarAssignmentWithSandbox(join(projectDir, "functions.js"), "functions_");
  const functions = functionsLoaded.value;
  const floors = {};
  for (const floorId of data.main.floorIds) {
    floors[floorId] = await loadFloor(join(projectDir, "floors", `${floorId}.js`), floorId);
  }
  return { projectDir, data, maps, enemys, items, functions, functionsSandbox: functionsLoaded.sandbox, floors };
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
        floorId: "WildArea",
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

function createSearch(project, save, damageOracle, options) {
  const wild = buildFloorModel(project, "WildArea");
  const finalTrial = buildFloorModel(project, "FinalTrial");
  const levelUps = project.data.firstData.levelUp ?? [];
  const levelUpperEntries = levelUps.map(buildLevelUpperEntry);
  const levelUpperCache = new Map();
  const battleCache = new Map();
  const potentialSkillIds = buildPotentialSkillIds();
  const potentialEquipIds = buildPotentialEquipIds();
  const requiredFinalEnemyIndexes = finalTrial.enemies
    .filter(enemy => (enemy.x === 3 && enemy.y === 6) || (enemy.x === 9 && enemy.y === 6) || (enemy.x === 6 && enemy.y === 2))
    .map(enemy => enemy.index);
  const requiredFinalEnemyIndexSet = new Set(requiredFinalEnemyIndexes);
  const finishDamageLowerCache = new Map();
  const rewardFrontierCache = new Map();
  const damageRewardFrontierCache = new Map();
  const componentInfoCache = new Map();
  const wildExitDamageLowerCache = new Map();
  const deferredFinalSeedBuckets = new Map();
  let deferredFinalSeedCount = 0;
  let processingFinalPhase = false;

  function initialState() {
    const hero = save.data.hero;
    const equips = hero.items?.equips ?? {};
    const tools = hero.items?.tools ?? {};
    return {
      floorId: "WildArea",
      x: hero.loc.x,
      y: hero.loc.y,
      maskWild: 0n,
      maskFinal: 0n,
      itemMaskWild: 0n,
      itemMaskFinal: 0n,
      finalDoor: 0,
      shopAvailable: false,
      shopBuyMask: 0,
      shopSellMask: 0,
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
      lifeWand: tools.lifeWand ?? 0,
      SuperPotion: tools.SuperPotion ?? 0,
      MaxPotion: tools.MaxPotion ?? 0,
      RareCandy: tools.RareCandy ?? 0,
      ExpCandyXS: tools.ExpCandyXS ?? 0,
      ExpCandyS: tools.ExpCandyS ?? 0,
      ownedEquips: new Set([...(hero.equipment ?? []), ...Object.keys(equips)]),
      skillSlots: initialSkillSlots(hero),
      route: emptyRoute(),
      notes: []
    };
  }

  function traceAbstractRoute(abstractRoute, routeSource) {
    const blockers = traceBlockers();
    deferredFinalSeedBuckets.clear();
    deferredFinalSeedCount = 0;
    processingFinalPhase = true;
    const startedAt = Date.now();
    const steps = [];
    const terminalMatches = [];
    let capped = false;
    let entries = [];
    for (const state of normalizeBranches(initialState())) {
      const initial = consumeRouteSegment(abstractRoute, 0, state.route);
      if (initial.matches) entries.push({ state, cursor: initial.nextCursor });
      else {
        steps.push({
          index: -1,
          target: abstractRoute[0] ?? null,
          activeBefore: 1,
          generated: 0,
          matched: 0,
          reason: "initial-normalize-route-mismatch",
          mismatch: initial.mismatch,
          state: stateSummary(state)
        });
      }
    }
    entries = dedupeTraceEntries(entries);

    let iteration = 0;
    while (entries.length > 0 && !terminalMatches.some(match => match.cursor === abstractRoute.length)) {
      if (iteration > abstractRoute.length + 8) {
        capped = true;
        steps.push({ index: iteration, reason: "iteration-cap", activeBefore: entries.length });
        break;
      }
      const beforeEntries = entries;
      const nextEntries = [];
      const deltaSamples = [];
      const terminalDeltaSamples = [];
      let generated = 0;
      let matched = 0;
      let terminalGenerated = 0;
      let terminalMatched = 0;
      const cursorBefore = summarizeCursors(beforeEntries);

      for (const entry of beforeEntries) {
        if (entry.cursor >= abstractRoute.length) {
          terminalMatches.push({ cursor: entry.cursor, state: stateSummary(entry.state), route: [...entry.state.route] });
          continue;
        }

        const directTrace = applyTraceDirectAction(entry.state, abstractRoute[entry.cursor]);
        if (directTrace) {
          generated += 1;
          matched += 1;
          addTraceSample(deltaSamples, directTrace.state.route.slice(entry.state.route.length));
          nextEntries.push({ state: directTrace.state, cursor: entry.cursor + 1 });
          continue;
        }

        if (entry.state.floorId === "FinalTrial") {
          const finals = tryFinish(entry.state, blockers);
          terminalGenerated += finals.length;
          for (const result of finals) {
            const delta = result.route.slice(entry.state.route.length);
            addTraceSample(terminalDeltaSamples, delta);
            const consumed = consumeRouteSegment(abstractRoute, entry.cursor, delta);
            if (!consumed.matches) continue;
            terminalMatched += 1;
            terminalMatches.push({
              cursor: consumed.nextCursor,
              score: result.score,
              result: {
                score: result.score,
                hp: result.hp,
                hpmax: result.hpmax,
                money: result.money,
                potions: result.potions,
                finalFight: result.finalFight
              },
              route: result.route
            });
          }
        }

        const expanded = expandState(entry.state, blockers);
        generated += expanded.length;
        for (const state of expanded) {
          const delta = state.route.slice(entry.state.route.length);
          addTraceSample(deltaSamples, delta);
          const consumed = consumeRouteSegment(abstractRoute, entry.cursor, delta);
          if (!consumed.matches) continue;
          matched += 1;
          nextEntries.push({ state, cursor: consumed.nextCursor });
        }
      }

      const beforeDedupe = nextEntries.length;
      entries = dedupeTraceEntries(nextEntries);
      if (entries.length > options.traceMaxStates) {
        capped = true;
        entries = entries
          .sort((left, right) => (right.cursor - left.cursor) || (statePriority(right.state, options) - statePriority(left.state, options)))
          .slice(0, options.traceMaxStates);
      }
      const step = {
        index: iteration,
        cursorBefore,
        nextTarget: nextTargetByCursor(abstractRoute, beforeEntries),
        activeBefore: beforeEntries.length,
        generated,
        matched,
        terminalGenerated,
        terminalMatched,
        activeAfterDedupe: entries.length,
        dedupeRemoved: beforeDedupe - entries.length,
        cursorAfter: summarizeCursors(entries),
        deltaSamples,
        terminalDeltaSamples
      };
      steps.push(step);
      if (matched === 0 && terminalMatched === 0 && terminalMatches.every(match => match.cursor < abstractRoute.length)) break;
      iteration += 1;
    }

    const success = terminalMatches.some(match => match.cursor === abstractRoute.length) ||
      entries.some(entry => entry.cursor === abstractRoute.length);
    const bestCursor = Math.max(
      0,
      ...entries.map(entry => entry.cursor),
      ...terminalMatches.map(match => match.cursor),
      ...steps.flatMap(step => [
        ...(step.cursorBefore ?? []).map(item => item.cursor),
        ...(step.cursorAfter ?? []).map(item => item.cursor)
      ])
    );
    const bestTerminal = terminalMatches
      .filter(match => match.cursor === abstractRoute.length)
      .sort((left, right) => (right.score ?? -Infinity) - (left.score ?? -Infinity))[0] ?? null;
    return {
      schemaVersion: 1,
      mode: "trace-abstract-route",
      source: {
        project: options.project,
        save: options.save,
        routeSource,
        traceMaxStates: options.traceMaxStates
      },
      summary: {
        success,
        capped,
        abstractRouteLength: abstractRoute.length,
        matchedActions: bestCursor,
        remainingActions: Math.max(0, abstractRoute.length - bestCursor),
        activeStates: entries.length,
        terminalMatches: terminalMatches.length,
        elapsedMs: Date.now() - startedAt,
        finalScore: bestTerminal?.score ?? null,
        finalRouteLength: bestTerminal?.route?.length ?? null
      },
      failure: success ? null : {
        cursor: bestCursor,
        nextTarget: abstractRoute[bestCursor] ?? null,
        activeStates: entries
          .filter(entry => entry.cursor === bestCursor)
          .slice(0, 10)
          .map(entry => stateSummary(entry.state)),
        latestStep: steps[steps.length - 1] ?? null
      },
      terminalBest: bestTerminal ? {
        score: bestTerminal.score,
        result: bestTerminal.result,
        routeTail: bestTerminal.route.slice(-30)
      } : null,
      blockers: traceBlockerSummary(blockers),
      steps
    };
  }

  function traceBlockers() {
    return {
      hpPruned: 0,
      damageNull: 0,
      damageErrors: new Map(),
      battleCacheHits: 0,
      battleCacheMisses: 0,
      battleOutcomeCandidates: 0,
      battleOutcomePareto: 0,
      maxBattleOutcomeCandidates: 0,
      maxBattleParetoWidth: 0,
      finalFightCandidates: 0,
      finalFightSurvivors: 0,
      minFinalFightDamage: null,
      finalEnemyDiagnostics: new Map(),
      componentInfoCacheHits: 0,
      componentInfoCacheMisses: 0,
      finishChecks: 0,
      finalSolverPrepStates: 0
    };
  }

  function applyTraceDirectAction(state, action) {
    if (typeof action !== "string") return null;
    if (action.startsWith("sell:")) {
      const id = action.slice("sell:".length);
      if (!state.ownedEquips.has(id)) return null;
      const next = cloneState(state);
      next.money += sellValue(id);
      next.ownedEquips.delete(id);
      next.route.push(action);
      return { state: next };
    }
    return null;
  }

  function traceBlockerSummary(blockers) {
    return {
      hpPruned: blockers.hpPruned,
      damageNull: blockers.damageNull,
      battleCacheHits: blockers.battleCacheHits,
      battleCacheMisses: blockers.battleCacheMisses,
      battleOutcomeCandidates: blockers.battleOutcomeCandidates,
      battleOutcomePareto: blockers.battleOutcomePareto,
      maxBattleOutcomeCandidates: blockers.maxBattleOutcomeCandidates,
      maxBattleParetoWidth: blockers.maxBattleParetoWidth,
      finalFightCandidates: blockers.finalFightCandidates,
      finalFightSurvivors: blockers.finalFightSurvivors,
      minFinalFightDamage: blockers.minFinalFightDamage,
      componentInfoCacheHits: blockers.componentInfoCacheHits,
      componentInfoCacheMisses: blockers.componentInfoCacheMisses,
      finishChecks: blockers.finishChecks,
      finalEnemyDiagnostics: [...blockers.finalEnemyDiagnostics.values()].sort((left, right) => left.key.localeCompare(right.key)),
      damageErrors: [...blockers.damageErrors.entries()].map(([message, count]) => ({ message, count }))
    };
  }

  function run() {
    const frontier = new PriorityQueue((left, right) => right.priority - left.priority || left.sequence - right.sequence);
    deferredFinalSeedBuckets.clear();
    deferredFinalSeedCount = 0;
    processingFinalPhase = !options.segmented;
    const startedAt = Date.now();
    let lastCheckpointAt = startedAt;
    let lastCheckpointExpanded = 0;
    let lastResumeStateAt = startedAt;
    let lastResumeStateExpanded = 0;
    let sequence = 0;
    const seen = new Map();
    const blockers = {
      hpPruned: 0,
      damageNull: 0,
      damageErrors: new Map(),
      battleCacheHits: 0,
      battleCacheMisses: 0,
      battleOutcomeCandidates: 0,
      battleOutcomePareto: 0,
      maxBattleOutcomeCandidates: 0,
      maxBattleParetoWidth: 0,
      queueCap: 0,
      dominated: 0,
      finalStatesExpanded: 0,
      finalFightCandidates: 0,
      finalFightSurvivors: 0,
      minFinalFightDamage: null,
      bestFinalReserve: null,
      bestFinalState: null,
      deferredFinalSeeds: 0,
      deferredFinalSeedsRetained: 0,
      maxDeferredFinalSeedsRetained: 0,
      finalSeedsQueued: 0,
      finalSeedsPruned: 0,
      finalSeedsShardSkipped: 0,
      finishChecks: 0,
      maxFinalDoor: 0,
      maxWildCleared: 0,
      maxFinalCleared: 0,
      finalEnemyDiagnostics: new Map(),
      upperBoundPruned: 0,
      bestUpperBoundPruned: null,
      requiredDamageLowerConsidered: 0,
      requiredDamageLowerSkipped: 0,
      requiredDamageLowerPositive: 0,
      requiredDamageLowerMax: 0,
      futureDamageLowerPositive: 0,
      futureDamageLowerMax: 0,
      wildExitDamageLowerConsidered: 0,
      wildExitDamageLowerPositive: 0,
      wildExitDamageLowerMax: 0,
      wildExitDamageLowerCacheHits: 0,
      wildExitDamageLowerCacheMisses: 0,
      rewardFrontierComputed: 0,
      rewardFrontierCacheHits: 0,
      rewardFrontierCacheMisses: 0,
      rewardFrontierTotalWidth: 0,
      maxRewardFrontierWidth: 0,
      damageRewardFrontierComputed: 0,
      damageRewardFrontierCacheHits: 0,
      damageRewardFrontierCacheMisses: 0,
      damageRewardFrontierTotalWidth: 0,
      maxDamageRewardFrontierWidth: 0,
      componentInfoCacheHits: 0,
      componentInfoCacheMisses: 0,
      finalSolverCalls: 0,
      finalSolverStates: 0,
      finalSolverPrepStates: 0,
      finalSolverCapped: 0,
      eagerFinalSolverSeeds: 0,
      eagerFinalSolverCompleted: 0,
      eagerFinalSolverFallback: 0,
      wildTailSolverCalls: 0,
      wildTailSolverStates: 0,
      wildTailSolverCompleted: 0,
      wildTailSolverCapped: 0,
      wildTailSolverFinalSeeds: 0,
      queueCompactRuns: 0,
      queueCompactRemoved: 0,
      queueCompactUpperBoundPruned: 0,
      queueCompactBestUpperBoundPruned: null,
      enqueueDominated: 0,
      enqueueUpperBoundPruned: 0,
      stalePopped: 0,
      queueCapStopped: 0,
      maxQueueLength: 0
    };
    let expanded = 0;
    let generated = 0;
    let seenLabels = 0;
    let effectiveMaxExpanded = options.maxExpanded;
    let finalExtraApplied = false;
    let best = options.incumbentScore != null
      ? { score: options.incumbentScore, seeded: true, route: [] }
      : null;
    let bestActual = null;
    let stopReason = "exhausted";
    let lastQueueCompactExpanded = 0;
    let queueOverflow = false;

    const resume = options.resumeCheckpoint ? loadResumeState(options.resumeCheckpoint) : null;
    if (resume) {
      restoreRunState(resume);
    } else {
      const initialStates = normalizeBranches(initialState());
      for (const state of initialStates) {
        enqueueState(state);
      }
    }

    while (frontier.length > 0 || shouldStartSegmentedFinalPhase()) {
      if (queueOverflow) break;
      if (frontier.length === 0 && shouldStartSegmentedFinalPhase()) {
        enqueueDeferredFinalSeeds();
        continue;
      }
      maybeCompactQueue(false);
      if (expanded >= effectiveMaxExpanded) {
        maybeCompactQueue(true);
        if (frontier.length === 0) continue;
        if (
          options.segmented &&
          !processingFinalPhase &&
          !finalExtraApplied &&
          options.finalExtraExpanded > 0 &&
          deferredFinalSeedCount > 0
        ) {
          enqueueDeferredFinalSeeds();
          processingFinalPhase = true;
          finalExtraApplied = true;
          effectiveMaxExpanded += options.finalExtraExpanded;
          stopReason = `max-expanded ${options.maxExpanded} reached after forced segmented final phase`;
          continue;
        }
        stopReason = finalExtraApplied
          ? `max-expanded ${options.maxExpanded}+final-extra ${options.finalExtraExpanded} reached`
          : `max-expanded ${options.maxExpanded} reached`;
        break;
      }
      const item = frontier.pop();
      const state = item.state;
      if (!isStateLabelCurrent(seen, state)) {
        blockers.stalePopped += 1;
        continue;
      }
      expanded += 1;
      maybeWriteCheckpoint(false);
      if (state.floorId === "FinalTrial") blockers.finalStatesExpanded += 1;
      if (state.floorId === "FinalTrial") {
        const reserve = resourceValue(state);
        if (blockers.bestFinalReserve == null || reserve > blockers.bestFinalReserve) {
          blockers.bestFinalReserve = reserve;
          blockers.bestFinalState = stateSummary(state);
        }
      }
      blockers.maxFinalDoor = Math.max(blockers.maxFinalDoor, state.finalDoor);
      blockers.maxWildCleared = Math.max(blockers.maxWildCleared, bitCountBigInt(state.maskWild));
      blockers.maxFinalCleared = Math.max(blockers.maxFinalCleared, bitCountBigInt(state.maskFinal));

      if (best) {
        const upperBound = queueItemUpperBound(item, blockers);
        if (shouldPruneUpperBound(upperBound, best, bestActual)) {
          blockers.upperBoundPruned += 1;
          blockers.bestUpperBoundPruned = blockers.bestUpperBoundPruned == null
            ? upperBound
            : Math.max(blockers.bestUpperBoundPruned, upperBound);
          continue;
        }
      }

      let finalCompletion = null;
      if (options.finalSolver && state.floorId === "FinalTrial") {
        finalCompletion = solveFinalCompletion(state, blockers);
        recordFinalResults(finalCompletion.results);
      } else {
        recordFinalResults(tryFinish(state, blockers));
      }

      if (options.finalSolver && state.floorId === "FinalTrial" && finalCompletion?.completed) continue;

      const nextStates = expandState(state, blockers, handleFinalSeeds);
      for (const next of nextStates) {
        enqueueState(next);
        if (queueOverflow) break;
      }
    }

    const completed = frontier.length === 0 && blockers.queueCap === 0 && stopReason === "exhausted";
    const report = buildReport({ completed, partial: false });
    maybeWriteCheckpoint(true, report);
    return report;

    function shouldStartSegmentedFinalPhase() {
      return options.segmented && !processingFinalPhase && frontier.length === 0 && deferredFinalSeedCount > 0;
    }

    function recordFinalResults(results) {
      for (const result of results) {
        if (!bestActual || result.score > bestActual.score) bestActual = result;
        if (!best || result.score > best.score || (result.score === best.score && best.seeded)) best = result;
      }
    }

    function handleFinalSeeds(finalSeeds) {
      if (finalSeeds.length === 0) return [];
      const unsolved = [];
      for (const state of finalSeeds) {
        if (trySolveFinalSeedEager(state)) continue;
        unsolved.push(state);
      }
      return unsolved;
    }

    function trySolveFinalSeedEager(state) {
      if (!options.eagerFinalSolver || !options.finalSolver) return false;
      blockers.eagerFinalSolverSeeds += 1;
      const solved = solveFinalCompletion(state, blockers);
      recordFinalResults(solved.results);
      if (solved.completed) {
        blockers.eagerFinalSolverCompleted += 1;
        return true;
      }
      blockers.eagerFinalSolverFallback += 1;
      return false;
    }

    function enqueueDeferredFinalSeeds() {
      processingFinalPhase = true;
      const prunedSeeds = statesFromDominanceBuckets(deferredFinalSeedBuckets);
      deferredFinalSeedBuckets.clear();
      deferredFinalSeedCount = 0;
      blockers.deferredFinalSeedsRetained = 0;
      for (const state of prunedSeeds) {
        if (options.shardCount > 1 && stableHash(exitShardKey(state)) % options.shardCount !== options.shardIndex) {
          blockers.finalSeedsShardSkipped += 1;
          continue;
        }
        if (enqueueState(state)) blockers.finalSeedsQueued += 1;
        if (queueOverflow) break;
      }
      maybeCompactQueue(true);
    }

    function maybeCompactQueue(force) {
      if (!force && !options.queueCompactIntervalExpanded) return;
      if (!force && expanded - lastQueueCompactExpanded < options.queueCompactIntervalExpanded) return;
      lastQueueCompactExpanded = expanded;
      if (frontier.length === 0) return;
      const before = frontier.length;
      let compactInput = frontier.items;
      let upperBoundRemoved = 0;
      if (options.queueCompactUpperBound && best) {
        compactInput = [];
        for (const item of frontier.items) {
          const upperBound = queueItemUpperBound(item, blockers);
          if (shouldPruneUpperBound(upperBound, best, bestActual)) {
            upperBoundRemoved += 1;
            blockers.queueCompactBestUpperBoundPruned = blockers.queueCompactBestUpperBoundPruned == null
              ? upperBound
              : Math.max(blockers.queueCompactBestUpperBoundPruned, upperBound);
            continue;
          }
          compactInput.push(item);
        }
      }
      const compacted = compactQueueItems(compactInput, seen);
      const removed = before - compacted.length;
      if (removed <= 0) return;
      frontier.rebuild(compacted);
      blockers.queueCompactRuns += 1;
      blockers.queueCompactRemoved += removed;
      blockers.queueCompactUpperBoundPruned += upperBoundRemoved;
      blockers.maxQueueLength = Math.max(blockers.maxQueueLength, frontier.length);
    }

    function enqueueFinalSeedStates(finalSeeds) {
      if (finalSeeds.length === 0) return;
      finalSeeds = handleFinalSeeds(finalSeeds);
      if (finalSeeds.length === 0) return;
      if (options.segmented && !processingFinalPhase) {
        deferFinalSeedStates(finalSeeds, blockers);
        return;
      }
      for (const state of finalSeeds) {
        if (enqueueState(state)) blockers.finalSeedsQueued += 1;
        if (queueOverflow) break;
      }
    }

    function enqueueState(state) {
      const dominance = updateDominanceLabels(seen, state);
      if (!dominance.kept) {
        blockers.dominated += 1;
        blockers.enqueueDominated += 1;
        return false;
      }
      seenLabels += dominance.delta;

      let upperBound = null;
      if (best) {
        upperBound = scoreUpperBound(state, blockers, best.score);
        if (shouldPruneUpperBound(upperBound, best, bestActual)) {
          blockers.upperBoundPruned += 1;
          blockers.enqueueUpperBoundPruned += 1;
          blockers.bestUpperBoundPruned = blockers.bestUpperBoundPruned == null
            ? upperBound
            : Math.max(blockers.bestUpperBoundPruned, upperBound);
          return false;
        }
      }

      if (frontier.length >= options.maxQueue) {
        maybeCompactQueue(true);
      }
      if (frontier.length >= options.maxQueue) {
        blockers.queueCap += 1;
        if (options.allowQueueDrop) return false;
        blockers.queueCapStopped += 1;
        queueOverflow = true;
        stopReason = `queue-cap ${options.maxQueue} reached after exact compaction`;
        return false;
      }

      frontier.push({ state, priority: statePriority(state, options), sequence: sequence++, upperBound });
      generated += 1;
      blockers.maxQueueLength = Math.max(blockers.maxQueueLength, frontier.length);
      return true;
    }

    function queueItemUpperBound(item, blockersForBound) {
      if (item.upperBound == null) {
        item.upperBound = scoreUpperBound(item.state, blockersForBound, best.score);
      }
      return item.upperBound;
    }

    function maybeWriteCheckpoint(force, finalReport = null) {
      if (!options.checkpointOut) return;
      const now = Date.now();
      if (
        !force &&
        now - lastCheckpointAt < options.checkpointIntervalMs &&
        expanded - lastCheckpointExpanded < options.checkpointIntervalExpanded
      ) {
        return;
      }
      lastCheckpointAt = now;
      lastCheckpointExpanded = expanded;
      const checkpoint = finalReport ?? buildReport({ completed: false, partial: true });
      checkpoint.elapsedMs = now - startedAt;
      checkpoint.resumeState = options.resumeStateOut
        ? {
          path: options.resumeStateOut,
          intervalMs: options.resumeStateIntervalMs,
          intervalExpanded: options.resumeStateIntervalExpanded,
          lastWrittenExpanded: lastResumeStateExpanded,
          resumable: true
        }
        : null;
      writeTextFileAtomicSync(options.checkpointOut, `${JSON.stringify(checkpoint, jsonReplacer, 2)}\n`);
      maybeWriteResumeState(force);
    }

    function maybeWriteResumeState(force) {
      if (!options.resumeStateOut) return;
      const now = Date.now();
      if (
        !force &&
        now - lastResumeStateAt < options.resumeStateIntervalMs &&
        expanded - lastResumeStateExpanded < options.resumeStateIntervalExpanded
      ) {
        return;
      }
      lastResumeStateAt = now;
      lastResumeStateExpanded = expanded;
      const resumeState = {
        schemaVersion: 1,
        kind: "pokemon-demo-search-resume-state",
        savedAt: new Date(now).toISOString(),
        source: resumeSourceOptions(options),
        run: {
          expanded,
          generated,
          seenLabels,
          sequence,
          effectiveMaxExpanded,
          finalExtraApplied,
          processingFinalPhase,
          stopReason,
          lastQueueCompactExpanded,
          best,
          bestActual,
          blockers: encodeBlockers(blockers),
          seen: encodeSeen(seen),
          frontierItems: frontier.items.map(encodeQueueItem),
          deferredFinalSeeds: statesFromDominanceBuckets(deferredFinalSeedBuckets).map(encodeState)
        }
      };
      writeBinaryChunksAtomicSync(options.resumeStateOut, serialize(resumeState));
    }

    function restoreRunState(resumeState) {
      validateResumeState(resumeState, options);
      expanded = resumeState.run.expanded;
      generated = resumeState.run.generated;
      seenLabels = resumeState.run.seenLabels;
      sequence = resumeState.run.sequence;
      effectiveMaxExpanded = options.maxExpanded + (resumeState.run.finalExtraApplied ? options.finalExtraExpanded : 0);
      finalExtraApplied = resumeState.run.finalExtraApplied;
      processingFinalPhase = resumeState.run.processingFinalPhase;
      stopReason = "exhausted";
      lastQueueCompactExpanded = resumeState.run.lastQueueCompactExpanded;
      best = resumeState.run.best;
      bestActual = resumeState.run.bestActual;
      Object.assign(blockers, decodeBlockers(resumeState.run.blockers));
      seen.clear();
      for (const [key, labels] of resumeState.run.seen) seen.set(key, labels);
      frontier.rebuild(resumeState.run.frontierItems.map(decodeQueueItem));
      deferredFinalSeedBuckets.clear();
      deferredFinalSeedCount = 0;
      for (const state of (resumeState.run.deferredFinalSeeds ?? []).map(decodeState)) {
        const dominance = updateStateDominanceBuckets(deferredFinalSeedBuckets, state);
        deferredFinalSeedCount += dominance.delta;
      }
      blockers.deferredFinalSeedsRetained = deferredFinalSeedCount;
      blockers.maxDeferredFinalSeedsRetained = Math.max(blockers.maxDeferredFinalSeedsRetained ?? 0, deferredFinalSeedCount);
      lastCheckpointExpanded = expanded;
      lastResumeStateExpanded = expanded;
    }

    function buildReport({ completed, partial }) {
      return {
      schemaVersion: 1,
      partial,
      source: {
        project: options.project,
        save: options.save,
        maxExpanded: options.maxExpanded,
        maxQueue: options.maxQueue,
        topBattles: options.topBattles,
        topHeals: options.topHeals,
        segmented: options.segmented,
        finalExtraExpanded: options.finalExtraExpanded,
        shardCount: options.shardCount,
        shardIndex: options.shardIndex,
        keepSkill: options.keepSkill,
        prioritySkill: options.prioritySkill,
        forceLearnSkill: options.forceLearnSkill,
        finalSolver: options.finalSolver,
        finalSolverMaxStates: options.finalSolverMaxStates,
        eagerFinalSolver: options.eagerFinalSolver,
        queueCompactIntervalExpanded: options.queueCompactIntervalExpanded,
        queueCompactUpperBound: options.queueCompactUpperBound,
        wildExitBound: options.wildExitBound,
        wildTailSolverThreshold: options.wildTailSolverThreshold,
        wildTailSolverMaxStates: options.wildTailSolverMaxStates,
        queueBoundDiagnostics: options.queueBoundDiagnostics,
        futureDamageFrontier: options.futureDamageFrontier,
        allowQueueDrop: options.allowQueueDrop,
        checkpointOut: options.checkpointOut,
        checkpointIntervalMs: options.checkpointIntervalMs,
        checkpointIntervalExpanded: options.checkpointIntervalExpanded,
        incumbentScore: options.incumbentScore,
        damageBoundMargin: options.damageBoundMargin
      },
      exactness: {
        completed,
        exactMaxProven: false,
        reason: completed
          ? "search completed under a diagnostic model, but exact max is not claimed until official-runtime validation and full potion/shop timing semantics are covered"
          : stopReason,
        modeled: [
          "4F/5F reachability and enemy frontier expansion",
          "official project/functions.js getDamageInfo through a Node core stub",
          "battle rewards with coin/LuckyEgg equipment",
          "level-up setValue/core.getItem effects used by this demo",
          "free item pickup",
          "candy use and non-potion shop purchases in an exact local preparation closure",
          "shop sell-on-demand for purchases/healing and final-boss non-protected equipment liquidation",
          "non-dominated survival healing branches with lifeWand/SuperPotion/MaxPotion",
          "5F side-boss door and final score event",
          ...(options.futureDamageFrontier
            ? ["optional future fight reward frontier with skip branches and optimistic damage lower bounds"]
            : []),
          ...(options.wildTailSolverThreshold > 0
            ? ["bounded exact WildArea tail closure with fallback to ordinary expansion on cap"]
            : []),
          ...(options.eagerFinalSolver
            ? ["eager exact FinalTrial completion for newly generated 5F seeds, with fallback on solver cap"]
            : []),
          ...(options.queueCompactUpperBound
            ? ["periodic queued upper-bound pruning during queue compaction"]
            : [])
        ],
        notYetExact: [
          "official runtime trace validation for produced route",
          "completed full-policy search rather than incumbent-seeded non-closure",
          "route materialization into exact h5route controls"
        ]
      },
      summary: {
        completed,
        stopReason,
        expanded,
        generated,
        remainingQueue: frontier.length,
        queueDiagnostics: queueDiagnostics(frontier.items),
        queueBoundDiagnostics: options.queueBoundDiagnostics
          ? queueBoundDiagnostics(frontier.items, best?.score ?? options.incumbentScore ?? -Infinity)
          : null,
        seen: seenLabels,
        structuralSeen: seen.size,
        bestScore: best?.score,
        bestActualScore: bestActual?.score,
        blockers: {
          hpPruned: blockers.hpPruned,
          damageNull: blockers.damageNull,
          queueCap: blockers.queueCap,
          dominated: blockers.dominated,
          upperBoundPruned: blockers.upperBoundPruned,
          bestUpperBoundPruned: blockers.bestUpperBoundPruned,
          requiredDamageLowerConsidered: blockers.requiredDamageLowerConsidered,
          requiredDamageLowerSkipped: blockers.requiredDamageLowerSkipped,
          requiredDamageLowerPositive: blockers.requiredDamageLowerPositive,
          requiredDamageLowerMax: blockers.requiredDamageLowerMax,
          futureDamageLowerPositive: blockers.futureDamageLowerPositive,
          futureDamageLowerMax: blockers.futureDamageLowerMax,
          wildExitDamageLowerConsidered: blockers.wildExitDamageLowerConsidered,
          wildExitDamageLowerPositive: blockers.wildExitDamageLowerPositive,
          wildExitDamageLowerMax: blockers.wildExitDamageLowerMax,
          wildExitDamageLowerCacheHits: blockers.wildExitDamageLowerCacheHits,
          wildExitDamageLowerCacheMisses: blockers.wildExitDamageLowerCacheMisses,
          rewardFrontierComputed: blockers.rewardFrontierComputed,
          rewardFrontierCacheHits: blockers.rewardFrontierCacheHits,
          rewardFrontierCacheMisses: blockers.rewardFrontierCacheMisses,
          rewardFrontierTotalWidth: blockers.rewardFrontierTotalWidth,
          maxRewardFrontierWidth: blockers.maxRewardFrontierWidth,
          damageRewardFrontierComputed: blockers.damageRewardFrontierComputed,
          damageRewardFrontierCacheHits: blockers.damageRewardFrontierCacheHits,
          damageRewardFrontierCacheMisses: blockers.damageRewardFrontierCacheMisses,
          damageRewardFrontierTotalWidth: blockers.damageRewardFrontierTotalWidth,
          maxDamageRewardFrontierWidth: blockers.maxDamageRewardFrontierWidth,
          componentInfoCacheHits: blockers.componentInfoCacheHits,
          componentInfoCacheMisses: blockers.componentInfoCacheMisses,
          preparationClosureCalls: blockers.preparationClosureCalls,
          preparationClosureStates: blockers.preparationClosureStates,
          preparationClosureRetained: blockers.preparationClosureRetained,
          maxPreparationClosureWidth: blockers.maxPreparationClosureWidth,
          finalSolverCalls: blockers.finalSolverCalls,
          finalSolverStates: blockers.finalSolverStates,
          finalSolverPrepStates: blockers.finalSolverPrepStates,
          finalSolverCapped: blockers.finalSolverCapped,
          eagerFinalSolverSeeds: blockers.eagerFinalSolverSeeds,
          eagerFinalSolverCompleted: blockers.eagerFinalSolverCompleted,
          eagerFinalSolverFallback: blockers.eagerFinalSolverFallback,
          wildTailSolverCalls: blockers.wildTailSolverCalls,
          wildTailSolverStates: blockers.wildTailSolverStates,
          wildTailSolverCompleted: blockers.wildTailSolverCompleted,
          wildTailSolverCapped: blockers.wildTailSolverCapped,
          wildTailSolverFinalSeeds: blockers.wildTailSolverFinalSeeds,
          queueCompactRuns: blockers.queueCompactRuns,
          queueCompactRemoved: blockers.queueCompactRemoved,
          queueCompactUpperBoundPruned: blockers.queueCompactUpperBoundPruned,
          queueCompactBestUpperBoundPruned: blockers.queueCompactBestUpperBoundPruned,
          enqueueDominated: blockers.enqueueDominated,
          enqueueUpperBoundPruned: blockers.enqueueUpperBoundPruned,
          stalePopped: blockers.stalePopped,
          queueCapStopped: blockers.queueCapStopped,
          maxQueueLength: blockers.maxQueueLength,
          battleCacheHits: blockers.battleCacheHits,
          battleCacheMisses: blockers.battleCacheMisses,
          battleOutcomeCandidates: blockers.battleOutcomeCandidates,
          battleOutcomePareto: blockers.battleOutcomePareto,
          maxBattleOutcomeCandidates: blockers.maxBattleOutcomeCandidates,
          maxBattleParetoWidth: blockers.maxBattleParetoWidth,
          finalStatesExpanded: blockers.finalStatesExpanded,
          finalFightCandidates: blockers.finalFightCandidates,
          finalFightSurvivors: blockers.finalFightSurvivors,
          minFinalFightDamage: blockers.minFinalFightDamage,
          bestFinalReserve: blockers.bestFinalReserve,
          bestFinalState: blockers.bestFinalState,
          deferredFinalSeeds: blockers.deferredFinalSeeds,
          deferredFinalSeedsRetained: blockers.deferredFinalSeedsRetained,
          maxDeferredFinalSeedsRetained: blockers.maxDeferredFinalSeedsRetained,
          finalSeedsQueued: blockers.finalSeedsQueued,
          finalSeedsPruned: blockers.finalSeedsPruned,
          finalSeedsShardSkipped: blockers.finalSeedsShardSkipped,
          finishChecks: blockers.finishChecks,
          maxFinalDoor: blockers.maxFinalDoor,
          maxWildCleared: blockers.maxWildCleared,
          maxFinalCleared: blockers.maxFinalCleared,
          finalEnemyDiagnostics: [...blockers.finalEnemyDiagnostics.values()].sort((left, right) => left.key.localeCompare(right.key)),
          damageErrors: [...blockers.damageErrors.entries()].map(([message, count]) => ({ message, count }))
        }
      },
      bestActual,
      best
      };
    }
  }

  function deferFinalSeedStates(states, blockers) {
    blockers.deferredFinalSeeds += states.length;
    for (const state of states) {
      const dominance = updateStateDominanceBuckets(deferredFinalSeedBuckets, state);
      deferredFinalSeedCount += dominance.delta;
      blockers.finalSeedsPruned += 1 - dominance.delta;
    }
    blockers.deferredFinalSeedsRetained = deferredFinalSeedCount;
    blockers.maxDeferredFinalSeedsRetained = Math.max(blockers.maxDeferredFinalSeedsRetained, deferredFinalSeedCount);
  }

  function expandState(state, blockers, finalSeedHandler = null, preparedStates = null) {
    const result = [];
    const states = preparedStates ?? preparationClosure(state, blockers);
    for (const prepared of states) expandPreparedState(result, prepared, blockers, finalSeedHandler);
    return result;
  }

  function expandPreparedState(result, state, blockers, finalSeedHandler) {
    if (state.floorId === "WildArea") {
      const info = cachedComponentInfo(wild, state.maskWild, state.itemMaskWild, state.x, state.y, state.finalDoor, blockers);
      if (info.changeFloorReachable) {
        const next = cloneState(state);
        next.floorId = "FinalTrial";
        next.x = 0;
        next.y = 12;
        next.route.push("changeFloor:FinalTrial");
        const finalSeeds = finalSeedHandler
          ? finalSeedHandler(normalizeBranches(next))
          : normalizeBranches(next);
        if (options.segmented && !processingFinalPhase) {
          deferFinalSeedStates(finalSeeds, blockers);
        } else {
          result.push(...finalSeeds);
        }
      }
      for (const enemyIndex of info.frontierEnemies) {
        addFightBranches(result, state, wild, enemyIndex, info.frontierApproaches.get(enemyIndex) ?? [], blockers);
      }
    } else if (state.floorId === "FinalTrial") {
      const info = cachedComponentInfo(finalTrial, state.maskFinal, state.itemMaskFinal, state.x, state.y, state.finalDoor, blockers);
      for (const enemyIndex of info.frontierEnemies) {
        if (isFinalBoss(finalTrial.enemies[enemyIndex])) continue;
        addFightBranches(result, state, finalTrial, enemyIndex, info.frontierApproaches.get(enemyIndex) ?? [], blockers);
      }
    }
  }

  function isFinalBoss(enemy) {
    return enemy?.x === 6 && enemy?.y === 2;
  }

  function addFightBranches(target, state, model, enemyIndex, approaches, blockers) {
    const enemy = model.enemies[enemyIndex];
    if (!enemy) return;
    const approachCells = [...approaches];
    if (approachCells.length === 0) return;
    const outcomes = selectedBattleOutcomes(state, enemy, blockers);
    if (model.floorId === "FinalTrial" && outcomes.length === 0) {
      updateFinalEnemyDiagnostics(blockers, enemy, state, null, []);
      return;
    }
    for (const outcome of outcomes) {
      if (model.floorId === "FinalTrial") {
        blockers.finalFightCandidates += 1;
        blockers.minFinalFightDamage = blockers.minFinalFightDamage == null
          ? outcome.damage
          : Math.min(blockers.minFinalFightDamage, outcome.damage);
      }
      const plans = survivalHealingPlans(state, outcome.damage, outcome.equip);
      if (model.floorId === "FinalTrial") updateFinalEnemyDiagnostics(blockers, enemy, state, outcome, plans);
      if (plans.length === 0) {
        blockers.hpPruned += 1;
        continue;
      }
      for (const plan of plans) {
        for (const approachCell of approachCells) {
          const approach = cellPosition(model.width, approachCell);
          const next = cloneState(state);
          applyHealingPlan(next, plan);
          if (model.floorId === "FinalTrial") blockers.finalFightSurvivors += 1;
          if (model.floorId === "WildArea") next.maskWild |= 1n << BigInt(enemyIndex);
          else {
            next.maskFinal |= 1n << BigInt(enemyIndex);
            if ((enemy.x === 3 && enemy.y === 6) || (enemy.x === 9 && enemy.y === 6)) next.finalDoor += 1;
          }
          next.x = approach.x;
          next.y = approach.y;
          next.route.push(formatFightRoute(model.floorId, enemy, outcome, approach));
          for (const branch of applyRewardsBranches(next, enemy.id, outcome.equip)) {
            target.push(...normalizeBranches(branch));
          }
        }
      }
    }
  }

  function tryFinish(state, blockers) {
    if (state.floorId !== "FinalTrial") return [];
    blockers.finishChecks += 1;
    const info = cachedComponentInfo(finalTrial, state.maskFinal, state.itemMaskFinal, state.x, state.y, state.finalDoor, blockers);
    const bossIndex = finalTrial.enemies.findIndex(enemy => enemy.x === 6 && enemy.y === 2);
    if (!info.frontierEnemies.includes(bossIndex)) return [];
    const approachCells = [...(info.frontierApproaches.get(bossIndex) ?? [])];
    if (approachCells.length === 0) return [];
    const enemy = finalTrial.enemies[bossIndex];
    const outcomes = selectedBattleOutcomes(state, enemy, blockers);
    const results = [];
    for (const outcome of outcomes) {
      const fightBase = cloneState(state);
      applyFinalLiquidation(fightBase, finalLiquidationPlan(fightBase, outcome.equip));
      const plans = survivalHealingPlans(fightBase, outcome.damage, outcome.equip);
      if (plans.length === 0) {
        blockers.hpPruned += 1;
        continue;
      }
      for (const plan of plans) {
        for (const approachCell of approachCells) {
          const approach = cellPosition(finalTrial.width, approachCell);
          const next = cloneState(fightBase);
          applyHealingPlan(next, plan);
          const scorePlan = bestPotionPurchasePlan(next.money);
          if (scorePlan.lifeWand > 0 || scorePlan.SuperPotion > 0) {
            next.money -= scorePlan.cost;
            next.lifeWand += scorePlan.lifeWand;
            next.SuperPotion += scorePlan.SuperPotion;
            next.route.push(`scoreShop:buy${scorePlan.lifeWand}xlifeWand/${scorePlan.SuperPotion}xSuperPotion`);
          }
          next.x = approach.x;
          next.y = approach.y;
          next.route.push(formatFightRoute("FinalTrial", enemy, outcome, approach));
          for (const branch of applyRewardsBranches(next, enemy.id, outcome.equip)) {
            const score = branch.hp + SCORE_ITEMS.lifeWand * branch.lifeWand + SCORE_ITEMS.SuperPotion * branch.SuperPotion + SCORE_ITEMS.MaxPotion * branch.MaxPotion;
            results.push({
              score,
              hp: branch.hp,
              hpmax: branch.hpmax,
              money: branch.money,
              potions: {
                lifeWand: branch.lifeWand,
                SuperPotion: branch.SuperPotion,
                MaxPotion: branch.MaxPotion,
                finalScoreShop: scorePlan
              },
              stats: publicStats(branch),
              finalFight: {
                damage: outcome.damage,
                equip: outcome.equip,
                skill1: outcome.skill1,
                skill2: outcome.skill2 ?? outcome.skill1,
                approach
              },
              route: [...branch.route, "win"]
            });
          }
        }
      }
    }
    return results;
  }

  function solveFinalCompletion(seed, blockers) {
    blockers.finalSolverCalls += 1;
    const results = [];
    const stack = [cloneState(seed)];
    const seen = new Map();
    let visited = 0;
    let completed = true;
    const bossIndex = finalTrial.enemies.findIndex(enemy => enemy.x === 6 && enemy.y === 2);
    while (stack.length > 0) {
      if (visited >= options.finalSolverMaxStates) {
        blockers.finalSolverCapped += 1;
        completed = false;
        break;
      }
      const current = stack.pop();
      visited += 1;
      blockers.finalSolverStates += 1;
      for (const state of preparationClosure(current, blockers, true)) {
        const dominance = updateDominanceLabels(seen, state);
        if (!dominance.kept) continue;
        const finals = tryFinish(state, blockers);
        results.push(...finals);
        if (finals.length > 0) continue;

        const info = cachedComponentInfo(finalTrial, state.maskFinal, state.itemMaskFinal, state.x, state.y, state.finalDoor, blockers);
        for (const enemyIndex of info.frontierEnemies) {
          if (enemyIndex === bossIndex) continue;
          const branches = [];
          addFightBranches(branches, state, finalTrial, enemyIndex, info.frontierApproaches.get(enemyIndex) ?? [], blockers);
          stack.push(...branches);
        }
      }
    }
    return { results, completed };
  }

  function preparationClosure(seed, blockers, finalSolver = false) {
    blockers.preparationClosureCalls += 1;
    const stack = [cloneState(seed)];
    const buckets = new Map();
    while (stack.length > 0) {
      const state = stack.pop();
      const dominance = updateStateDominanceBuckets(buckets, state);
      if (!dominance.kept) continue;
      blockers.preparationClosureStates += 1;
      if (finalSolver) blockers.finalSolverPrepStates += 1;

      for (const candy of ["RareCandy", "ExpCandyXS", "ExpCandyS"]) {
        if (state[candy] <= 0) continue;
        const next = cloneState(state);
        next[candy] -= 1;
        next.route.push(`use:${candy}`);
        for (const branch of useCandyBranches(next, candy)) {
          stack.push(...normalizeBranches(branch));
        }
      }

      if (!isShopUsable(state)) continue;
      for (const buy of SHOP_NON_POTION) {
        stack.push(...shopBuyBranches(state, buy));
      }
    }
    const kept = statesFromDominanceBuckets(buckets);
    blockers.preparationClosureRetained += kept.length;
    blockers.maxPreparationClosureWidth = Math.max(blockers.maxPreparationClosureWidth, kept.length);
    return kept;
  }

  function shopBuyBranches(state, buy) {
    if (buy.kind === "equip" && state.ownedEquips.has(buy.id)) return [];
    if (buy.kind === "skill" && state.skillSlots.includes(buy.id)) return [];
    if (buy.kind !== "equip" && (state.shopBuyMask & buy.bit) !== 0) return [];
    const branches = [];
    for (const sellPlan of sellPlansForCost(state, buy.money)) {
      const next = cloneState(state);
      applySellPlan(next, sellPlan);
      next.money -= buy.money;
      if (buy.kind !== "equip") next.shopBuyMask |= buy.bit;
      next.route.push(`buy:${buy.id}`);
      for (const branch of addItemBranches(next, buy.id, "shop")) {
        branches.push(...normalizeBranches(branch));
      }
    }
    return branches;
  }

  function sellPlansForCost(state, cost, protectedEquip = null) {
    if (state.money >= cost) return [{ items: [], moneyAfterSell: state.money }];
    const candidates = SHOP_SELL
      .filter(sell => sell.id !== protectedEquip && state.ownedEquips.has(sell.id))
      .map(sell => sell.id);
    const plans = [];
    const total = 1 << candidates.length;
    for (let mask = 1; mask < total; mask += 1) {
      const items = [];
      let money = state.money;
      for (let index = 0; index < candidates.length; index += 1) {
        if ((mask & (1 << index)) === 0) continue;
        const id = candidates[index];
        items.push(id);
        money += sellValue(id);
      }
      if (money >= cost) plans.push({ items, moneyAfterSell: money });
    }
    return plans.filter((plan, index) => !plans.some((other, otherIndex) => {
      if (index === otherIndex) return false;
      return isSubset(other.items, plan.items);
    }));
  }

  function applySellPlan(state, plan) {
    for (const id of plan.items) {
      state.money += sellValue(id);
      state.ownedEquips.delete(id);
      state.route.push(`sell:${id}`);
    }
  }

  function finalLiquidationPlan(state, protectedEquip) {
    const sells = [];
    for (const sell of SHOP_SELL) {
      if (!state.ownedEquips.has(sell.id)) continue;
      if (sell.id === protectedEquip) continue;
      sells.push(sell);
    }
    return sells;
  }

  function applyFinalLiquidation(state, sells) {
    for (const sell of sells) {
      state.money += sell.money;
      state.ownedEquips.delete(sell.id);
      state.route.push(`sell:${sell.id}`);
    }
  }

  function battleOutcomes(state, enemy, blockers) {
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

    const equips = possibleEquips(state);
    const skills = state.skillSlots.filter(skill => isSkillId(skill) && project.items[skill]?.feature);
    const candidates = [];
    for (const equip of equips) {
      const choiceLocked = equip === "ChoiceBand" || equip === "ChoiceScarf";
      if (choiceLocked) {
        for (const skill of skills) {
          addOutcome(candidates, state, enemy, equip, skill, 0, blockers);
        }
      } else {
        for (const skill1 of skills) {
          for (const skill2 of skills) addOutcome(candidates, state, enemy, equip, skill1, skill2, blockers);
        }
      }
    }
    const outcomes = paretoBattleOutcomes(candidates, enemy.id);
    blockers.battleOutcomeCandidates += candidates.length;
    blockers.battleOutcomePareto += outcomes.length;
    blockers.maxBattleOutcomeCandidates = Math.max(blockers.maxBattleOutcomeCandidates, candidates.length);
    blockers.maxBattleParetoWidth = Math.max(blockers.maxBattleParetoWidth, outcomes.length);
    outcomes.sort((left, right) => {
      return (left.damage - right.damage) || (right.money - left.money) || (right.exp - left.exp);
    });
    battleCache.set(cacheKey, outcomes);
    return outcomes;
  }

  function selectedBattleOutcomes(state, enemy, blockers) {
    const outcomes = battleOutcomes(state, enemy, blockers);
    return options.topBattles > 0 ? outcomes.slice(0, options.topBattles) : outcomes;
  }

  function addOutcome(candidates, state, enemy, equip, skill1, skill2, blockers) {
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
    const next = {
      damage: info.damage,
      turn: info.turn,
      equip,
      skill1,
      skill2: skill2 || undefined,
      money: rewards.money,
      exp: rewards.exp
    };
    candidates.push(next);
  }

  function paretoBattleOutcomes(candidates, enemyId) {
    const dedup = new Map();
    for (const candidate of candidates) {
      const key = [
        candidate.damage,
        candidate.money,
        candidate.exp
      ].join("|");
      const previous = dedup.get(key);
      if (!previous || materializationTieBreaker(candidate) > materializationTieBreaker(previous)) {
        dedup.set(key, candidate);
      }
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

  function materializationTieBreaker(outcome) {
    let score = 0;
    if (outcome.equip === "coin") score += 3;
    if (outcome.equip === "LuckyEgg") score += 2;
    if (outcome.equip) score += 1;
    if (outcome.skill1 === outcome.skill2) score += 1;
    return score;
  }

  function formatFightRoute(floorId, enemy, outcome, approach) {
    return `fight:${floorId}:${enemy.x},${enemy.y}:${enemy.id}:d${outcome.damage}:${outcome.equip ?? "none"}:${outcome.skill1}/${outcome.skill2 ?? outcome.skill1}:from:${approach.x},${approach.y}`;
  }

  function rewardTieBreaker(enemyId, equip) {
    const rewards = battleRewards(enemyId, equip);
    return rewards.money + Math.floor(rewards.exp);
  }

  function battleRewards(enemyId, equip) {
    const enemy = project.enemys[enemyId];
    if (!enemy) return { money: 0, exp: 0 };
    let money = enemy.money ?? 0;
    let exp = enemy.exp ?? 0;
    if (equip === "coin") money *= 2;
    if (equip === "LuckyEgg") exp *= 1.5;
    return { money, exp };
  }

  function applyHealingPlan(state, plan) {
    for (const id of plan.sellItems ?? []) {
      state.money += sellValue(id);
      state.ownedEquips.delete(id);
      state.route.push(`sell:${id}`);
    }
    state.lifeWand = plan.remainingLifeWand;
    state.SuperPotion = plan.remainingSuperPotion;
    state.MaxPotion = plan.remainingMaxPotion;
    state.money = plan.remainingMoney;
    state.hp = plan.hpAfter;
    if (
      plan.buyLifeWand > 0 ||
      plan.buySuperPotion > 0 ||
      plan.useLifeWand > 0 ||
      plan.useSuperPotion > 0 ||
      plan.useMaxPotion > 0
    ) {
      state.route.push(`heal:buy${plan.buyLifeWand}xlifeWand/${plan.buySuperPotion}xSuperPotion:use${plan.useLifeWand}xlifeWand/${plan.useSuperPotion}xSuperPotion/${plan.useMaxPotion}xMaxPotion`);
    }
  }

  function survivalHealingPlans(state, damage, protectedEquip = null) {
    if (state.hp - damage > 0) {
      const plans = [{
        sellItems: [],
        buyLifeWand: 0,
        buySuperPotion: 0,
        useLifeWand: 0,
        useSuperPotion: 0,
        useMaxPotion: 0,
        cost: 0,
        hpAfter: state.hp - damage,
        remainingLifeWand: state.lifeWand,
        remainingSuperPotion: state.SuperPotion,
        remainingMaxPotion: state.MaxPotion,
        remainingMoney: state.money,
        reserve: state.hp - damage + state.lifeWand * 20 + state.SuperPotion * 50 + state.MaxPotion * 100 + bestPotionScoreFromMoney(state.money)
      }];
      if (state.MaxPotion > 0) {
        const hpAfter = state.hpmax - damage;
        const reserve = hpAfter + state.lifeWand * 20 + state.SuperPotion * 50 + (state.MaxPotion - 1) * 100 + bestPotionScoreFromMoney(state.money);
        if (hpAfter > 0 && reserve > plans[0].reserve) {
          plans.push({
            sellItems: [],
            buyLifeWand: 0,
            buySuperPotion: 0,
            useLifeWand: 0,
            useSuperPotion: 0,
            useMaxPotion: 1,
            cost: 0,
            hpAfter,
            remainingLifeWand: state.lifeWand,
            remainingSuperPotion: state.SuperPotion,
            remainingMaxPotion: state.MaxPotion - 1,
            remainingMoney: state.money,
            reserve
          });
        }
      }
      return plans;
    }

    const canShop = isShopUsable(state);
    const maxSpend = canShop ? state.money + sellableValue(state, protectedEquip) : 0;
    const maxUseLife = state.lifeWand + (canShop ? Math.floor(maxSpend / 20) : 0);
    const maxUseSuper = state.SuperPotion + (canShop ? Math.floor(maxSpend / 45) : 0);
    const candidates = [];
    for (let useLife = 0; useLife <= maxUseLife; useLife += 1) {
      for (let useSuper = 0; useSuper <= maxUseSuper; useSuper += 1) {
        const buyLife = Math.max(0, useLife - state.lifeWand);
        const buySuper = Math.max(0, useSuper - state.SuperPotion);
        const cost = buyLife * 20 + buySuper * 45;
        if (cost > maxSpend) continue;
        considerHealingPlan({ buyLife, buySuper, cost, useLife, useSuper, useMax: 0 });
      }
    }
    if (state.MaxPotion > 0) {
      considerHealingPlan({ buyLife: 0, buySuper: 0, cost: 0, useLife: 0, useSuper: 0, useMax: 1 });
    }
    const plans = paretoPruneHealingPlans(candidates);
    plans.sort((left, right) => (right.reserve - left.reserve) || (left.cost - right.cost) || (right.hpAfter - left.hpAfter));
    return options.topHeals > 0 ? plans.slice(0, options.topHeals) : plans;

    function considerHealingPlan(plan) {
      const healedHp = plan.useMax > 0
        ? state.hpmax
        : Math.min(state.hpmax, state.hp + plan.useLife * 20 + plan.useSuper * 50);
      const hpAfter = healedHp - damage;
      if (hpAfter <= 0) return;
      for (const sellPlan of sellPlansForCost(state, plan.cost, protectedEquip)) {
        const remainingLife = state.lifeWand + plan.buyLife - plan.useLife;
        const remainingSuper = state.SuperPotion + plan.buySuper - plan.useSuper;
        const remainingMax = state.MaxPotion - plan.useMax;
        const remainingMoney = sellPlan.moneyAfterSell - plan.cost;
        const remainingOwnedEquips = [...state.ownedEquips].filter(id => !sellPlan.items.includes(id)).sort();
        const reserve = hpAfter + remainingLife * 20 + remainingSuper * 50 + remainingMax * 100 + bestPotionScoreFromMoney(remainingMoney);
        candidates.push({
          sellItems: sellPlan.items,
          buyLifeWand: plan.buyLife,
          buySuperPotion: plan.buySuper,
          useLifeWand: plan.useLife,
          useSuperPotion: plan.useSuper,
          useMaxPotion: plan.useMax,
          cost: plan.cost,
          hpAfter,
          remainingLifeWand: remainingLife,
          remainingSuperPotion: remainingSuper,
          remainingMaxPotion: remainingMax,
          remainingMoney,
          remainingOwnedEquips,
          reserve
        });
      }
    }
  }

  function paretoPruneHealingPlans(plans) {
    const dedup = new Map();
    for (const plan of plans) {
      const key = [
        plan.hpAfter,
        plan.remainingMoney,
        plan.remainingLifeWand,
        plan.remainingSuperPotion,
        plan.remainingMaxPotion,
        (plan.remainingOwnedEquips ?? []).join(",")
      ].join("|");
      const old = dedup.get(key);
      if (!old || plan.cost < old.cost) dedup.set(key, plan);
    }
    const unique = [...dedup.values()];
    return unique.filter((candidate, index) => !unique.some((other, otherIndex) => {
      if (index === otherIndex) return false;
      const extraSellMoney = equipmentSupersetSellValue(other.remainingOwnedEquips ?? [], candidate.remainingOwnedEquips ?? []);
      if (extraSellMoney == null) return false;
      const ge =
        other.hpAfter >= candidate.hpAfter &&
        other.remainingMoney + extraSellMoney >= candidate.remainingMoney &&
        other.remainingLifeWand >= candidate.remainingLifeWand &&
        other.remainingSuperPotion >= candidate.remainingSuperPotion &&
        other.remainingMaxPotion >= candidate.remainingMaxPotion;
      const gt =
        other.hpAfter > candidate.hpAfter ||
        other.remainingMoney + extraSellMoney > candidate.remainingMoney ||
        other.remainingLifeWand > candidate.remainingLifeWand ||
        other.remainingSuperPotion > candidate.remainingSuperPotion ||
        other.remainingMaxPotion > candidate.remainingMaxPotion ||
        (other.remainingOwnedEquips ?? []).length > (candidate.remainingOwnedEquips ?? []).length;
      return ge && gt;
    }));
  }

  function updateFinalEnemyDiagnostics(blockers, enemy, state, outcome, plans) {
    const key = `${enemy.x},${enemy.y}:${enemy.id}`;
    let entry = blockers.finalEnemyDiagnostics.get(key);
    if (!entry) {
      entry = {
        key,
        enemy: { id: enemy.id, x: enemy.x, y: enemy.y },
        attempts: 0,
        noOutcomeAttempts: 0,
        survivablePlans: 0,
        minDamage: null,
        bestReserveBefore: null,
        bestStateBefore: null,
        bestSurvivor: null
      };
      blockers.finalEnemyDiagnostics.set(key, entry);
    }
    entry.attempts += 1;
    if (!outcome) {
      entry.noOutcomeAttempts += 1;
    }
    entry.survivablePlans += plans.length;
    if (outcome) entry.minDamage = entry.minDamage == null ? outcome.damage : Math.min(entry.minDamage, outcome.damage);
    const reserveBefore = resourceValue(state);
    if (entry.bestReserveBefore == null || reserveBefore > entry.bestReserveBefore) {
      entry.bestReserveBefore = reserveBefore;
      entry.bestStateBefore = stateSummary(state);
    }
    if (!outcome) return;
    for (const plan of plans) {
      if (!entry.bestSurvivor || plan.reserve > entry.bestSurvivor.reserveAfter || (plan.reserve === entry.bestSurvivor.reserveAfter && plan.hpAfter > entry.bestSurvivor.hpAfter)) {
        entry.bestSurvivor = {
          reserveAfter: plan.reserve,
          hpAfter: plan.hpAfter,
          damage: outcome.damage,
          equip: outcome.equip ?? null,
          skill1: outcome.skill1,
          skill2: outcome.skill2 ?? outcome.skill1,
          plan
        };
      }
    }
  }

  function applyRewardsBranches(state, enemyId, equip) {
    const enemy = project.enemys[enemyId];
    let money = enemy.money ?? 0;
    let exp = enemy.exp ?? 0;
    if (equip === "coin") money *= 2;
    if (equip === "LuckyEgg") exp *= 1.5;
    state.money += money;
    state.exp += exp;
    return applyLevelUpsBranches(state);
  }

  function useCandyBranches(state, candy) {
    if (candy === "RareCandy") {
      state.exp += nextLevelNeedLeft(state);
    } else if (candy === "ExpCandyXS") {
      state.exp += 200;
    } else if (candy === "ExpCandyS") {
      state.exp += 1000;
    }
    return applyLevelUpsBranches(state);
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

  function nextLevelNeedLeft(state) {
    if (state.lv >= levelUps.length) return 0;
    const need = Number(levelUps[state.lv]?.need ?? 0);
    return Math.max(need - state.exp, 0);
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

  function normalizeBranches(seed) {
    let states = [seed];
    while (true) {
      let changed = false;
      const nextStates = [];
      for (const state of states) {
        const model = state.floorId === "WildArea" ? wild : finalTrial;
        const mask = state.floorId === "WildArea" ? state.maskWild : state.maskFinal;
        const itemMask = state.floorId === "WildArea" ? state.itemMaskWild : state.itemMaskFinal;
        const info = cachedComponentInfo(model, mask, itemMask, state.x, state.y, state.finalDoor, null);
        if (info.shopReachable) state.shopAvailable = true;
        let picked = false;
        for (const itemIndex of info.reachableItems) {
          const bit = 1n << BigInt(itemIndex);
          if ((itemMask & bit) !== 0n) continue;
          const item = model.items[itemIndex];
          if (!item) continue;
          if (state.floorId === "WildArea") state.itemMaskWild |= bit;
          else state.itemMaskFinal |= bit;
          state.route.push(`get:${state.floorId}:${item.x},${item.y}:${item.id}`);
          nextStates.push(...addItemBranches(state, item.id, "map"));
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
      if (!changed) break;
    }
    return states;
  }

  function addItemBranches(state, id, source = "item") {
    if (id in SCORE_ITEMS || CANDY_ITEMS.has(id)) {
      state[id] = (state[id] ?? 0) + 1;
      return [state];
    }
    if (project.items[id]?.cls === "equips") {
      state.ownedEquips.add(id);
      return [state];
    }
    if (isSkillId(id)) return learnSkillBranches(state, id, source);
    return [state];
  }

  function learnSkillBranches(state, skillId, source) {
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
    const branches = [];
    if (source !== "shop" && skillId !== options.forceLearnSkill) {
      const cancel = cloneState(state);
      cancel.route.push(`learn:${skillId}:cancel`);
      branches.push(cancel);
    }
    for (let index = 0; index < oldSkills.length; index += 1) {
      if (options.keepSkill && oldSkills[index] === options.keepSkill) continue;
      const next = cloneState(state);
      const slotIndex = skillSlotIndexBySkillIndex(next.skillSlots, index);
      if (slotIndex < 0) continue;
      const slots = [...next.skillSlots];
      slots.splice(slotIndex, 1);
      slots.push(skillId);
      next.skillSlots = slots;
      next.route.push(`learn:${skillId}:replace:${index}`);
      branches.push(next);
    }
    return branches;
  }

  function isShopUsable(state) {
    return state.shopAvailable || state.floorId === "FinalTrial";
  }

  function possibleEquips(state) {
    return [undefined, ...state.ownedEquips].filter(id => id === undefined || project.items[id]?.cls === "equips");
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

  function scoreUpperBound(state, blockers, incumbentScore) {
    const candy = futureCandyUpper(state);
    const rewardFrontier = options.futureDamageFrontier
      ? futureRewardDamageUpperFrontier(state, candy, blockers)
      : futureRewardUpperFrontier(state, blockers);
    const sellUpper = sellValueUpper(state);
    let bestUpper = -Infinity;
    for (const future of rewardFrontier) {
      const levelUpper = possibleLevelGainsUpper(state, future.exp + candy.exp, candy.rareCandy);
      const futureDamage = future.damage ?? 0;
      const coarseUpperBeforeRequiredDamage = (
        state.hp +
        levelUpper.hpScoreGain +
        state.lifeWand * SCORE_ITEMS.lifeWand +
        state.SuperPotion * SCORE_ITEMS.SuperPotion +
        state.MaxPotion * SCORE_ITEMS.MaxPotion +
        future.scoreItems +
        bestPotionScoreFromMoney(state.money + future.money + sellUpper)
      ) - futureDamage;
      if (futureDamage > 0) {
        blockers.futureDamageLowerPositive += 1;
        blockers.futureDamageLowerMax = Math.max(blockers.futureDamageLowerMax, futureDamage);
      }
      if (coarseUpperBeforeRequiredDamage <= incumbentScore) {
        bestUpper = Math.max(bestUpper, coarseUpperBeforeRequiredDamage);
        continue;
      }
      if (options.damageBoundMargin >= 0 && coarseUpperBeforeRequiredDamage - incumbentScore > options.damageBoundMargin) {
        blockers.requiredDamageLowerSkipped += 1;
        bestUpper = Math.max(bestUpper, coarseUpperBeforeRequiredDamage);
        continue;
      }
      blockers.requiredDamageLowerConsidered += 1;
      const requiredDamage = requiredFinishDamageLower(state, levelUpper);
      const requiredWildExitDamage = options.wildExitBound && state.floorId === "WildArea"
        ? requiredWildExitDamageLower(state, levelUpper, blockers)
        : 0;
      const totalRequiredDamage = requiredDamage + requiredWildExitDamage;
      if (totalRequiredDamage > 0) {
        blockers.requiredDamageLowerPositive += 1;
        blockers.requiredDamageLowerMax = Math.max(blockers.requiredDamageLowerMax, totalRequiredDamage);
      }
      bestUpper = Math.max(bestUpper, coarseUpperBeforeRequiredDamage - totalRequiredDamage);
    }
    return bestUpper;
  }

  function queueBoundDiagnostics(items, incumbentScore) {
    const diagBlockers = {
      requiredDamageLowerConsidered: 0,
      requiredDamageLowerSkipped: 0,
      requiredDamageLowerPositive: 0,
      requiredDamageLowerMax: 0,
      futureDamageLowerPositive: 0,
      futureDamageLowerMax: 0,
      wildExitDamageLowerConsidered: 0,
      wildExitDamageLowerPositive: 0,
      wildExitDamageLowerMax: 0,
      wildExitDamageLowerCacheHits: 0,
      wildExitDamageLowerCacheMisses: 0,
      rewardFrontierComputed: 0,
      rewardFrontierCacheHits: 0,
      rewardFrontierCacheMisses: 0,
      rewardFrontierTotalWidth: 0,
      maxRewardFrontierWidth: 0,
      damageRewardFrontierComputed: 0,
      damageRewardFrontierCacheHits: 0,
      damageRewardFrontierCacheMisses: 0,
      damageRewardFrontierTotalWidth: 0,
      maxDamageRewardFrontierWidth: 0
    };
    const values = [];
    const buckets = new Map();
    const samples = [];
    let leIncumbent = 0;
    let gtIncumbent = 0;
    for (const item of items) {
      const state = item.state;
      const upperBound = scoreUpperBound(state, diagBlockers, incumbentScore);
      values.push(upperBound);
      if (upperBound <= incumbentScore) leIncumbent += 1;
      else gtIncumbent += 1;
      const bucket = [
        state.floorId,
        `w${bitCountBigInt(state.maskWild)}`,
        `f${bitCountBigInt(state.maskFinal)}`,
        `ub${Math.floor(upperBound / 10) * 10}`
      ].join("|");
      buckets.set(bucket, (buckets.get(bucket) ?? 0) + 1);
      samples.push({ upperBound, priority: item.priority, state });
    }
    values.sort((left, right) => left - right);
    samples.sort((left, right) => right.upperBound - left.upperBound || right.priority - left.priority);
    return {
      incumbentScore,
      count: items.length,
      leIncumbent,
      gtIncumbent,
      min: quantileSorted(values, 0),
      p50: quantileSorted(values, 0.5),
      p90: quantileSorted(values, 0.9),
      p99: quantileSorted(values, 0.99),
      max: quantileSorted(values, 1),
      topBuckets: topMapEntries(buckets, 30),
      topStates: samples.slice(0, 20).map(sample => ({
        upperBound: sample.upperBound,
        priority: sample.priority,
        state: stateSummary(sample.state)
      })),
      blockerCounters: diagBlockers
    };
  }

  function futureRewardUpperFrontier(state, blockers) {
    const cacheKey = [
      state.floorId,
      state.floorId === "FinalTrial" ? 0n : state.maskWild,
      state.maskFinal,
      state.floorId === "FinalTrial" ? 0n : state.itemMaskWild,
      state.itemMaskFinal
    ].join("|");
    const cached = rewardFrontierCache.get(cacheKey);
    if (cached) {
      blockers.rewardFrontierCacheHits += 1;
      return cached;
    }
    blockers.rewardFrontierCacheMisses += 1;
    const enemies = [];
    let scoreItems = 0;
    const includeFloor = model => {
      const enemyMask = model.floorId === "WildArea" ? state.maskWild : state.maskFinal;
      const itemMask = model.floorId === "WildArea" ? state.itemMaskWild : state.itemMaskFinal;
      for (const enemy of model.enemies) {
        if ((enemyMask & (1n << BigInt(enemy.index))) !== 0n) continue;
        enemies.push(project.enemys[enemy.id] ?? {});
      }
      for (const item of model.items) {
        if ((itemMask & (1n << BigInt(item.index))) !== 0n) continue;
        if (item.id in SCORE_ITEMS) scoreItems += SCORE_ITEMS[item.id];
      }
    };
    if (state.floorId === "WildArea") includeFloor(wild);
    includeFloor(finalTrial);
    const frontier = rewardTradeoffFrontier(enemies).map(entry => ({
      money: entry.money,
      exp: entry.exp2 / 2,
      scoreItems
    }));
    rewardFrontierCache.set(cacheKey, frontier);
    blockers.rewardFrontierComputed += 1;
    blockers.rewardFrontierTotalWidth += frontier.length;
    blockers.maxRewardFrontierWidth = Math.max(blockers.maxRewardFrontierWidth, frontier.length);
    return frontier;
  }

  function futureRewardDamageUpperFrontier(state, candy, blockers) {
    const cacheKey = [
      state.floorId,
      state.floorId === "FinalTrial" ? 0n : state.maskWild,
      state.maskFinal,
      state.floorId === "FinalTrial" ? 0n : state.itemMaskWild,
      state.itemMaskFinal,
      state.lv,
      Math.round(state.exp * 2),
      state.hpmax,
      state.atk,
      state.def,
      state.mdef,
      state.mana,
      state.type1 ?? "",
      state.type2 ?? "",
      candy.rareCandy,
      candy.exp
    ].join("|");
    const cached = damageRewardFrontierCache.get(cacheKey);
    if (cached) {
      blockers.damageRewardFrontierCacheHits += 1;
      return cached;
    }
    blockers.damageRewardFrontierCacheMisses += 1;

    const enemies = [];
    let scoreItems = 0;
    const includeFloor = model => {
      const enemyMask = model.floorId === "WildArea" ? state.maskWild : state.maskFinal;
      const itemMask = model.floorId === "WildArea" ? state.itemMaskWild : state.itemMaskFinal;
      for (const enemy of model.enemies) {
        if ((enemyMask & (1n << BigInt(enemy.index))) !== 0n) continue;
        enemies.push({
          enemy,
          data: project.enemys[enemy.id] ?? {},
          required: model.floorId === "FinalTrial" && requiredFinalEnemyIndexSet.has(enemy.index)
        });
      }
      for (const item of model.items) {
        if ((itemMask & (1n << BigInt(item.index))) !== 0n) continue;
        if (item.id in SCORE_ITEMS) scoreItems += SCORE_ITEMS[item.id];
      }
    };
    if (state.floorId === "WildArea") includeFloor(wild);
    includeFloor(finalTrial);

    const optimisticLevelUpper = possibleLevelGainsUpper(
      state,
      futureEnemyMaxExp(enemies) + candy.exp,
      candy.rareCandy
    );
    const optimisticBase = {
      hp: state.hpmax + optimisticLevelUpper.stats.hpmax,
      hpmax: state.hpmax + optimisticLevelUpper.stats.hpmax,
      atk: state.atk + optimisticLevelUpper.stats.atk,
      def: state.def + optimisticLevelUpper.stats.def,
      mdef: state.mdef + optimisticLevelUpper.stats.mdef,
      mana: state.mana + optimisticLevelUpper.stats.mana,
      type1: state.type1,
      type2Options: optimisticLevelUpper.type2Options
    };

    const frontier = rewardDamageTradeoffFrontier(enemies, optimisticBase).map(entry => ({
      money: entry.money,
      exp: entry.exp2 / 2,
      damage: entry.damage,
      scoreItems
    }));
    damageRewardFrontierCache.set(cacheKey, frontier);
    blockers.damageRewardFrontierComputed += 1;
    blockers.damageRewardFrontierTotalWidth += frontier.length;
    blockers.maxDamageRewardFrontierWidth = Math.max(blockers.maxDamageRewardFrontierWidth, frontier.length);
    return frontier;
  }

  function rewardTradeoffFrontier(enemies) {
    let frontier = new Map([[0, 0]]);
    for (const enemy of enemies) {
      const money = Number(enemy.money ?? 0);
      const exp2 = 2 * Number(enemy.exp ?? 0);
      const options = uniqueRewardOptions([
        { money: 2 * money, exp2 },
        { money, exp2: Math.floor(1.5 * exp2) }
      ]);
      const next = new Map();
      for (const [baseMoney, baseExp2] of frontier.entries()) {
        for (const option of options) {
          const candidateMoney = baseMoney + option.money;
          const candidateExp2 = baseExp2 + option.exp2;
          const old = next.get(candidateMoney);
          if (old === undefined || candidateExp2 > old) next.set(candidateMoney, candidateExp2);
        }
      }
      frontier = pruneRewardFrontier(next);
    }
    return [...frontier.entries()].map(([money, exp2]) => ({ money, exp2 }));
  }

  function futureEnemyMaxExp(enemies) {
    let exp2 = 0;
    for (const entry of enemies) {
      const baseExp2 = 2 * Number(entry.data.exp ?? 0);
      exp2 += Math.max(baseExp2, Math.floor(1.5 * baseExp2));
    }
    return exp2 / 2;
  }

  function rewardDamageTradeoffFrontier(enemies, optimisticBase) {
    let frontier = [{ money: 0, exp2: 0, damage: 0 }];
    for (const entry of enemies) {
      const money = Number(entry.data.money ?? 0);
      const exp2 = 2 * Number(entry.data.exp ?? 0);
      const damage = entry.required ? 0 : optimisticEnemyDamageLower(entry.enemy, optimisticBase);
      const options = [
        ...(entry.required ? [] : [{ money: 0, exp2: 0, damage: 0 }]),
        ...uniqueRewardOptions([
          { money: 2 * money, exp2, damage },
          { money, exp2: Math.floor(1.5 * exp2), damage }
        ])
      ];
      const next = [];
      for (const base of frontier) {
        for (const option of options) {
          next.push({
            money: base.money + option.money,
            exp2: base.exp2 + option.exp2,
            damage: base.damage + option.damage
          });
        }
      }
      frontier = pruneRewardDamageFrontier(next);
    }
    return frontier;
  }

  function uniqueRewardOptions(options) {
    const dedup = new Map();
    for (const option of options) {
      const key = `${option.money}|${option.exp2}`;
      dedup.set(key, option);
    }
    return [...dedup.values()].filter((option, index, unique) => !unique.some((other, otherIndex) => {
      if (index === otherIndex) return false;
      return other.money >= option.money &&
        other.exp2 >= option.exp2 &&
        (other.money > option.money || other.exp2 > option.exp2);
    }));
  }

  function pruneRewardFrontier(frontier) {
    const entries = [...frontier.entries()].sort((left, right) => right[0] - left[0]);
    const kept = new Map();
    let bestExp2 = -Infinity;
    for (const [money, exp2] of entries) {
      if (exp2 <= bestExp2) continue;
      kept.set(money, exp2);
      bestExp2 = exp2;
    }
    return kept;
  }

  function pruneRewardDamageFrontier(frontier) {
    const dedup = new Map();
    for (const entry of frontier) {
      const key = `${entry.money}|${entry.exp2}|${entry.damage}`;
      dedup.set(key, entry);
    }
    const unique = [...dedup.values()];
    return unique.filter((candidate, index) => !unique.some((other, otherIndex) => {
      if (index === otherIndex) return false;
      return other.money >= candidate.money &&
        other.exp2 >= candidate.exp2 &&
        other.damage <= candidate.damage &&
        (other.money > candidate.money || other.exp2 > candidate.exp2 || other.damage < candidate.damage);
    }));
  }

  function futureCandyUpper(state) {
    let rareCandy = state.RareCandy ?? 0;
    let exp = (state.ExpCandyXS ?? 0) * 200 + (state.ExpCandyS ?? 0) * 1000;
    const includeFloor = model => {
      const itemMask = model.floorId === "WildArea" ? state.itemMaskWild : state.itemMaskFinal;
      for (const item of model.items) {
        if ((itemMask & (1n << BigInt(item.index))) !== 0n) continue;
        if (item.id === "RareCandy") rareCandy += 1;
        else if (item.id === "ExpCandyXS") exp += 200;
        else if (item.id === "ExpCandyS") exp += 1000;
      }
    };
    if (state.floorId === "WildArea") includeFloor(wild);
    includeFloor(finalTrial);
    return { rareCandy, exp };
  }

  function sellValueUpper(state) {
    let money = 0;
    for (const sell of SHOP_SELL) {
      if (!state.ownedEquips.has(sell.id)) continue;
      money += sell.money;
    }
    return money;
  }

  function requiredFinishDamageLower(state, levelUpper) {
    const missing = requiredFinalEnemyIndexes.filter(enemyIndex => {
      if (state.floorId === "WildArea") return true;
      return (state.maskFinal & (1n << BigInt(enemyIndex))) === 0n;
    });
    if (missing.length === 0) return 0;

    const optimisticBase = {
      hp: state.hpmax + levelUpper.stats.hpmax,
      hpmax: state.hpmax + levelUpper.stats.hpmax,
      atk: state.atk + levelUpper.stats.atk,
      def: state.def + levelUpper.stats.def,
      mdef: state.mdef + levelUpper.stats.mdef,
      mana: state.mana + levelUpper.stats.mana,
      type1: state.type1,
      type2Options: levelUpper.type2Options
    };
    const cacheKey = [
      missing.join(","),
      optimisticBase.hpmax,
      optimisticBase.atk,
      optimisticBase.def,
      optimisticBase.mdef,
      optimisticBase.mana,
      optimisticBase.type1 ?? "",
      optimisticBase.type2Options.join("/")
    ].join("|");
    const cached = finishDamageLowerCache.get(cacheKey);
    if (cached !== undefined) return cached;

    let damage = 0;
    for (const enemyIndex of missing) {
      const enemy = finalTrial.enemies[enemyIndex];
      damage += optimisticEnemyDamageLower(enemy, optimisticBase);
    }
    finishDamageLowerCache.set(cacheKey, damage);
    return damage;
  }

  function requiredWildExitDamageLower(state, levelUpper, blockers) {
    blockers.wildExitDamageLowerConsidered += 1;
    const optimisticBase = {
      hp: state.hpmax + levelUpper.stats.hpmax,
      hpmax: state.hpmax + levelUpper.stats.hpmax,
      atk: state.atk + levelUpper.stats.atk,
      def: state.def + levelUpper.stats.def,
      mdef: state.mdef + levelUpper.stats.mdef,
      mana: state.mana + levelUpper.stats.mana,
      type1: state.type1,
      type2Options: levelUpper.type2Options
    };
    const cacheKey = [
      state.maskWild,
      state.x,
      state.y,
      optimisticBase.hpmax,
      optimisticBase.atk,
      optimisticBase.def,
      optimisticBase.mdef,
      optimisticBase.mana,
      optimisticBase.type1 ?? "",
      optimisticBase.type2Options.join("/")
    ].join("|");
    const cached = wildExitDamageLowerCache.get(cacheKey);
    if (cached !== undefined) {
      blockers.wildExitDamageLowerCacheHits += 1;
      return cached;
    }
    blockers.wildExitDamageLowerCacheMisses += 1;
    const damage = wildExitPathDamageLower(state, optimisticBase);
    if (damage > 0) {
      blockers.wildExitDamageLowerPositive += 1;
      blockers.wildExitDamageLowerMax = Math.max(blockers.wildExitDamageLowerMax, damage);
    }
    wildExitDamageLowerCache.set(cacheKey, damage);
    return damage;
  }

  function wildExitPathDamageLower(state, optimisticBase) {
    const total = wild.width * wild.height;
    const dist = Array.from({ length: total }, () => Infinity);
    const done = new Uint8Array(total);
    const start = cellIndex(wild.width, state.x, state.y);
    dist[start] = 0;
    while (true) {
      let current = -1;
      let currentDistance = Infinity;
      for (let cell = 0; cell < total; cell += 1) {
        if (!done[cell] && dist[cell] < currentDistance) {
          current = cell;
          currentDistance = dist[cell];
        }
      }
      if (current < 0) break;
      done[current] = 1;
      const pos = cellPosition(wild.width, current);
      if (wild.changeFloorCells.has(`${pos.x},${pos.y}`)) return currentDistance;
      for (const next of neighborCells(wild, pos.x, pos.y)) {
        const cost = wildTraversalCostLower(wild, next, state.maskWild, optimisticBase);
        if (cost == null) continue;
        const candidate = currentDistance + cost;
        if (candidate < dist[next]) dist[next] = candidate;
      }
    }
    return 0;
  }

  function wildTraversalCostLower(model, cell, enemyMask, optimisticBase) {
    const kind = model.kindByCell[cell];
    if (kind === "empty" || kind === "item" || kind === "passable") return 0;
    const pos = cellPosition(model.width, cell);
    const tile = model.floor.map[pos.y]?.[pos.x] ?? 0;
    if (model.changeFloorCells.has(`${pos.x},${pos.y}`)) return 0;
    if (kind === "enemy") {
      const enemyIndex = model.enemyByCell.get(cell);
      if (enemyIndex === undefined) return null;
      if ((enemyMask & (1n << BigInt(enemyIndex))) !== 0n) return 0;
      return optimisticEnemyDamageLower(model.enemies[enemyIndex], optimisticBase);
    }
    if (tile === 0) return 0;
    return null;
  }

  function optimisticEnemyDamageLower(enemy, optimisticBase) {
    if (!enemy) return 0;
    let bestDamage = null;
    const equips = [undefined, ...potentialEquipIds];
    for (const type2 of optimisticBase.type2Options) {
      const hero = {
        hp: optimisticBase.hp,
        hpmax: optimisticBase.hpmax,
        atk: optimisticBase.atk,
        def: optimisticBase.def,
        mdef: optimisticBase.mdef,
        mana: optimisticBase.mana,
        type1: optimisticBase.type1,
        type2: type2 || undefined
      };
      for (const equip of equips) {
        const choiceLocked = equip === "ChoiceBand" || equip === "ChoiceScarf";
        if (choiceLocked) {
          for (const skill of potentialSkillIds) {
            bestDamage = minDamage(bestDamage, damageOracle.getDamage(enemy.id, hero, enemy.floorId, skill, 0, equip));
          }
        } else {
          for (const skill1 of potentialSkillIds) {
            for (const skill2 of potentialSkillIds) {
              bestDamage = minDamage(bestDamage, damageOracle.getDamage(enemy.id, hero, enemy.floorId, skill1, skill2, equip));
            }
          }
        }
      }
    }
    return bestDamage ?? 0;
  }

  function minDamage(current, info) {
    if (!info || info.error || info.damage == null) return current;
    const damage = Number(info.damage);
    if (!Number.isFinite(damage) || damage < 0) return current;
    return current == null ? damage : Math.min(current, damage);
  }

  function possibleLevelGainsUpper(state, extraExp, rareCandy) {
    const totalExp2 = Math.round((state.exp + extraExp) * 2);
    const cacheKey = `${state.lv}|${totalExp2}|${rareCandy}|${state.type2 ?? ""}`;
    const cached = levelUpperCache.get(cacheKey);
    if (cached) return cached;

    let lv = state.lv;
    let exp = totalExp2 / 2;
    let hpGain = 0;
    let hpMaxGain = 0;
    const stats = { hpmax: 0, atk: 0, def: 0, mdef: 0, mana: 0 };
    const type2Options = new Set([state.type2 ?? ""]);
    while (lv < levelUps.length) {
      const entry = levelUpperEntries[lv];
      if (!entry) break;
      if (exp < entry.need) {
        if (rareCandy <= 0) break;
        rareCandy -= 1;
        exp = entry.need;
      }
      lv += 1;
      if (entry.clear) exp -= entry.need;
      hpGain += entry.hp;
      hpMaxGain += entry.hpmax;
      stats.hpmax += entry.hpmax;
      stats.atk += entry.atk;
      stats.def += entry.def;
      stats.mdef += entry.mdef;
      stats.mana += entry.mana;
      for (const type2 of entry.type2) type2Options.add(type2);
    }
    const result = { hpScoreGain: hpGain + hpMaxGain, stats, type2Options: [...type2Options] };
    levelUpperCache.set(cacheKey, result);
    return result;
  }

  function buildPotentialSkillIds() {
    const ids = new Set(initialSkillSlots(save.data.hero));
    for (const buy of SHOP_NON_POTION) {
      if (buy.kind === "skill") ids.add(buy.id);
    }
    for (const model of [wild, finalTrial]) {
      for (const item of model.items) ids.add(item.id);
    }
    for (const entry of levelUps) {
      for (const action of entry?.action ?? []) {
        if (action?.type !== "function" || typeof action.function !== "string") continue;
        const getItem = /core\.getItem\(["']([^"']+)["']\)/.exec(action.function);
        if (getItem) ids.add(getItem[1]);
      }
    }
    return [...ids].filter(id => isSkillId(id) && project.items[id]?.feature);
  }

  function buildPotentialEquipIds() {
    const hero = save.data.hero;
    const ids = new Set([...(hero.equipment ?? []), ...Object.keys(hero.items?.equips ?? {})]);
    for (const buy of SHOP_NON_POTION) {
      if (buy.kind === "equip") ids.add(buy.id);
    }
    for (const model of [wild, finalTrial]) {
      for (const item of model.items) ids.add(item.id);
    }
    return [...ids].filter(id => project.items[id]?.cls === "equips");
  }

  function cachedComponentInfo(model, enemyMask, itemMask, startX, startY, finalDoor, blockers) {
    const cacheKey = [
      model.floorId,
      enemyMask,
      itemMask,
      startX,
      startY,
      finalDoor
    ].join("|");
    const cached = componentInfoCache.get(cacheKey);
    if (cached) {
      if (blockers) blockers.componentInfoCacheHits += 1;
      return cached;
    }
    if (blockers) blockers.componentInfoCacheMisses += 1;
    const info = componentInfo(model, enemyMask, itemMask, startX, startY, finalDoor);
    componentInfoCache.set(cacheKey, info);
    return info;
  }

  return { run, traceAbstractRoute };
}

function buildLevelUpperEntry(entry) {
  if (!entry) return null;
  const result = {
    need: Number(entry.need ?? 0),
    clear: Boolean(entry.clear),
    hp: 0,
    hpmax: 0,
    atk: 0,
    def: 0,
    mdef: 0,
    mana: 0,
    type2: []
  };
  for (const action of entry.action ?? []) {
    if (action?.type === "function" && typeof action.function === "string") {
      const type2 = /core\.status\.hero\.type2\s*=\s*["']([^"']+)["']/.exec(action.function);
      if (type2) result.type2.push(type2[1]);
      continue;
    }
    if (action?.type !== "setValue" || action.operator !== "+=") continue;
    const value = Number(action.value ?? 0);
    if (!Number.isFinite(value) || value <= 0) continue;
    const field = typeof action.name === "string" && action.name.startsWith("status:")
      ? action.name.slice("status:".length)
      : null;
    if (field && field in result) result[field] += value;
  }
  return result;
}

function consumeRouteSegment(targetRoute, cursor, segment) {
  segment = Array.isArray(segment) ? segment : routeToArray(segment);
  let nextCursor = cursor;
  for (let index = 0; index < segment.length; index += 1) {
    const actual = segment[index];
    const expected = targetRoute[nextCursor];
    if (actual !== expected) {
      return {
        matches: false,
        nextCursor,
        mismatch: {
          segmentIndex: index,
          targetIndex: nextCursor,
          expected: expected ?? null,
          actual
        }
      };
    }
    nextCursor += 1;
  }
  return { matches: true, nextCursor };
}

function dedupeTraceEntries(entries) {
  const buckets = new Map();
  const kept = [];
  for (const entry of entries) {
    const key = `${entry.cursor}|${dominanceKey(entry.state)}`;
    const label = dominanceLabel(entry.state);
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = [];
      buckets.set(key, bucket);
    }
    if (bucket.some(existing => dominatesLabel(existing.label, label))) continue;
    let write = 0;
    for (let read = 0; read < bucket.length; read += 1) {
      if (dominatesLabel(label, bucket[read].label)) continue;
      bucket[write++] = bucket[read];
    }
    bucket.length = write;
    bucket.push({ label, entry });
  }
  for (const bucket of buckets.values()) {
    for (const item of bucket) kept.push(item.entry);
  }
  return kept;
}

function addTraceSample(samples, delta) {
  if (samples.length >= 12) return;
  samples.push(delta);
}

function summarizeCursors(entries) {
  const counts = new Map();
  for (const entry of entries) counts.set(entry.cursor, (counts.get(entry.cursor) ?? 0) + 1);
  return [...counts.entries()]
    .sort((left, right) => right[0] - left[0])
    .slice(0, 10)
    .map(([cursor, count]) => ({ cursor, count }));
}

function nextTargetByCursor(targetRoute, entries) {
  const cursors = summarizeCursors(entries);
  return cursors.map(({ cursor, count }) => ({
    cursor,
    count,
    target: targetRoute[cursor] ?? null
  }));
}

function stateSummary(state) {
  return {
    floorId: state.floorId,
    hp: state.hp,
    hpmax: state.hpmax,
    atk: state.atk,
    def: state.def,
    mana: state.mana,
    money: state.money,
    exp: state.exp,
    lv: state.lv,
    finalDoor: state.finalDoor,
    shopSellMask: state.shopSellMask,
    wildCleared: bitCountBigInt(state.maskWild),
    finalCleared: bitCountBigInt(state.maskFinal),
    potions: {
      lifeWand: state.lifeWand,
      SuperPotion: state.SuperPotion,
      MaxPotion: state.MaxPotion
    },
    ownedEquips: [...state.ownedEquips].sort(),
    skillSlots: [...state.skillSlots],
    routeTail: state.route.slice(-20)
  };
}

function queueDiagnostics(items) {
  const byFloor = new Map();
  const byProgress = new Map();
  const bySkillSet = new Map();
  const byProgressSkillSet = new Map();
  const byWildMask = new Map();
  const byResourceSignature = new Map();
  for (const item of items) {
    const state = item.state;
    byFloor.set(state.floorId, (byFloor.get(state.floorId) ?? 0) + 1);
    const progressKey = [
      state.floorId,
      `w${bitCountBigInt(state.maskWild)}`,
      `f${bitCountBigInt(state.maskFinal)}`,
      `d${state.finalDoor}`
    ].join("|");
    byProgress.set(progressKey, (byProgress.get(progressKey) ?? 0) + 1);
    const skillKey = skillSlotsKey(state.skillSlots);
    bySkillSet.set(skillKey, (bySkillSet.get(skillKey) ?? 0) + 1);
    const progressSkillKey = `${progressKey}|${skillKey}`;
    byProgressSkillSet.set(progressSkillKey, (byProgressSkillSet.get(progressSkillKey) ?? 0) + 1);
    if (state.floorId === "WildArea") {
      const wildMaskKey = `${state.maskWild.toString(16)}|${state.itemMaskWild.toString(16)}`;
      byWildMask.set(wildMaskKey, (byWildMask.get(wildMaskKey) ?? 0) + 1);
    }
    const resourceKey = [
      state.floorId,
      `w${bitCountBigInt(state.maskWild)}`,
      `f${bitCountBigInt(state.maskFinal)}`,
      `lv${state.lv}`,
      `hpmax${state.hpmax}`,
      `atk${state.atk}`,
      `def${state.def}`,
      `mana${state.mana}`,
      `money${state.money}`,
      `exp2${Math.round(state.exp * 2)}`,
      `pot${state.lifeWand},${state.SuperPotion},${state.MaxPotion}`,
      `candy${state.RareCandy},${state.ExpCandyXS},${state.ExpCandyS}`,
      `equip${[...state.ownedEquips].sort().join(",")}`,
      skillKey
    ].join("|");
    byResourceSignature.set(resourceKey, (byResourceSignature.get(resourceKey) ?? 0) + 1);
  }
  const topByProgress = [...byProgress.entries()]
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
    .slice(0, 20)
    .map(([key, count]) => ({ key, count }));
  const topBySkillSet = topMapEntries(bySkillSet, 20);
  const topByProgressSkillSet = topMapEntries(byProgressSkillSet, 30);
  const topByWildMask = topMapEntries(byWildMask, 30);
  const topByResourceSignature = topMapEntries(byResourceSignature, 30);
  const topStates = [...items]
    .sort((left, right) => right.priority - left.priority)
    .slice(0, 10)
    .map(item => ({ priority: item.priority, state: stateSummary(item.state) }));
  return {
    byFloor: Object.fromEntries([...byFloor.entries()].sort((left, right) => left[0].localeCompare(right[0]))),
    topByProgress,
    topBySkillSet,
    topByProgressSkillSet,
    topByWildMask,
    topByResourceSignature,
    topStates
  };
}

function topMapEntries(map, limit) {
  return [...map.entries()]
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
    .slice(0, limit)
    .map(([key, count]) => ({ key, count }));
}

function quantileSorted(values, q) {
  if (values.length === 0) return null;
  if (q <= 0) return values[0];
  if (q >= 1) return values[values.length - 1];
  const index = Math.floor((values.length - 1) * q);
  return values[index];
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
  const skills = [];
  let placeholders = 0;
  for (const slot of slots) {
    if (isSkillId(slot)) skills.push(slot);
    else if (typeof slot === "string" && slot.startsWith("!")) placeholders += 1;
  }
  skills.sort();
  return `${skills.join(",")}|empty:${placeholders}`;
}

function isSkillId(id) {
  return typeof id === "string" && id.startsWith(" ");
}

function statePriority(state, options = {}) {
  let score = bitCountBigInt(state.maskWild) + bitCountBigInt(state.maskFinal) * 2;
  if (state.floorId === "FinalTrial") score += 10000;
  score += state.finalDoor * 100;
  score += Math.min(state.hp, 200) / 10;
  score += resourceValue(state) / 25;
  score += state.lv * 2;
  score += state.atk + state.def + state.mana;
  if (state.skillSlots.includes(" Earthquake")) score += 400;
  if (options.prioritySkill && state.skillSlots.includes(options.prioritySkill)) score += 180;
  if (state.ownedEquips.has("ChoiceBand")) score += 80;
  if (state.ownedEquips.has("ChoiceScarf")) score += 80;
  if (state.ownedEquips.has("SoftSand")) score += 30;
  return score;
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
  const shopEventCells = new Set();
  const changeFloorCells = new Set(Object.keys(floor.changeFloor ?? {}).map(key => key));

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const tile = floor.map[y]?.[x] ?? 0;
      const entry = project.maps[String(tile)];
      const cell = cellIndex(width, x, y);
      const event = floor.events?.[`${x},${y}`];
      if (hasOpenShop(event)) shopEventCells.add(cell);
      if (tile === 0) {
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
      } else {
        kindByCell[cell] = "blocked";
      }
    }
  }

  return { floorId, floor, width, height, enemies, items, kindByCell, enemyByCell, itemByCell, shopEventCells, changeFloorCells };
}

function componentInfo(model, enemyMask, itemMask, startX, startY, finalDoor) {
  const seen = new Uint8Array(model.width * model.height);
  const queue = [];
  const start = cellIndex(model.width, startX, startY);
  const frontier = new Set();
  const frontierApproaches = new Map();
  const reachableItems = new Set();
  let componentKey = start;
  let shopReachable = false;
  let changeFloorReachable = false;
  if (!isPassableCell(model, start, enemyMask, finalDoor)) {
    return { frontierEnemies: [], frontierApproaches: new Map(), reachableItems: [], shopReachable: false, changeFloorReachable: false, componentKey: null };
  }
  seen[start] = 1;
  queue.push(start);
  for (let head = 0; head < queue.length; head += 1) {
    const cell = queue[head];
    if (cell < componentKey) componentKey = cell;
    const pos = cellPosition(model.width, cell);
    if (model.changeFloorCells.has(`${pos.x},${pos.y}`)) {
      changeFloorReachable = true;
      continue;
    }
    if (model.shopEventCells.has(cell)) shopReachable = true;
    const itemIndex = model.itemByCell.get(cell);
    if (itemIndex !== undefined && (itemMask & (1n << BigInt(itemIndex))) === 0n) reachableItems.add(itemIndex);

    for (const next of neighborCells(model, pos.x, pos.y)) {
      if (model.shopEventCells.has(next)) shopReachable = true;
      const enemyIndex = model.enemyByCell.get(next);
      if (enemyIndex !== undefined && (enemyMask & (1n << BigInt(enemyIndex))) === 0n) {
        frontier.add(enemyIndex);
        let approaches = frontierApproaches.get(enemyIndex);
        if (!approaches) {
          approaches = new Set();
          frontierApproaches.set(enemyIndex, approaches);
        }
        approaches.add(cell);
        continue;
      }
      if (!seen[next] && isPassableCell(model, next, enemyMask, finalDoor)) {
        seen[next] = 1;
        queue.push(next);
      }
    }
  }
  return {
    frontierEnemies: [...frontier],
    frontierApproaches,
    reachableItems: [...reachableItems],
    shopReachable,
    changeFloorReachable,
    componentKey
  };
}

function isPassableCell(model, cell, enemyMask, finalDoor) {
  const kind = model.kindByCell[cell];
  if (kind === "empty" || kind === "item" || kind === "passable") return true;
  const pos = cellPosition(model.width, cell);
  const tile = model.floor.map[pos.y]?.[pos.x] ?? 0;
  if (model.floorId === "FinalTrial" && tile === 85) return finalDoor >= 2;
  if (kind === "enemy") {
    const enemyIndex = model.enemyByCell.get(cell);
    return enemyIndex !== undefined && (enemyMask & (1n << BigInt(enemyIndex))) !== 0n;
  }
  return false;
}

function neighborCells(model, x, y) {
  const cells = [];
  if (x > 0) cells.push(cellIndex(model.width, x - 1, y));
  if (x + 1 < model.width) cells.push(cellIndex(model.width, x + 1, y));
  if (y > 0) cells.push(cellIndex(model.width, x, y - 1));
  if (y + 1 < model.height) cells.push(cellIndex(model.width, x, y + 1));
  return cells;
}

function hasOpenShop(value) {
  if (Array.isArray(value)) return value.some(hasOpenShop);
  if (!value || typeof value !== "object") return false;
  if (value.type === "openShop") return true;
  return ["true", "false", "action", "data", "caseList", "choices"].some(key => hasOpenShop(value[key]));
}

const EMPTY_ROUTE_NODE = Object.freeze({ prev: null, action: null, length: 0 });

class PersistentRoute {
  constructor(node = EMPTY_ROUTE_NODE) {
    this.node = node ?? EMPTY_ROUTE_NODE;
  }

  get length() {
    return this.node.length;
  }

  push(action) {
    this.node = { prev: this.node, action, length: this.node.length + 1 };
    return this.node.length;
  }

  slice(start = 0, end = this.length) {
    return routeToArray(this).slice(start, end);
  }

  toJSON() {
    return routeToArray(this);
  }

  [Symbol.iterator]() {
    return routeToArray(this)[Symbol.iterator]();
  }
}

function emptyRoute() {
  return new PersistentRoute();
}

function cloneRoute(route) {
  return new PersistentRoute(routeNode(route));
}

function routeNode(route) {
  if (route instanceof PersistentRoute) return route.node;
  if (Array.isArray(route)) return routeNodeFromArray(route);
  if (route && typeof route === "object" && "node" in route) return route.node ?? EMPTY_ROUTE_NODE;
  if (route && typeof route === "object" && "length" in route && ("prev" in route || "action" in route)) return route;
  return EMPTY_ROUTE_NODE;
}

function routeFromSerialized(route) {
  return new PersistentRoute(routeNode(route));
}

function routeNodeFromArray(route) {
  let node = EMPTY_ROUTE_NODE;
  for (const action of route) {
    node = { prev: node, action, length: node.length + 1 };
  }
  return node;
}

function routeToArray(route) {
  if (Array.isArray(route)) return [...route];
  const actions = [];
  let node = routeNode(route);
  while (node && node.length > 0) {
    actions.push(node.action);
    node = node.prev;
  }
  actions.reverse();
  return actions;
}

function cloneState(state) {
  return {
    ...state,
    ownedEquips: new Set(state.ownedEquips),
    skillSlots: [...state.skillSlots],
    route: cloneRoute(state.route),
    notes: [...state.notes]
  };
}

function loadResumeState(filePath) {
  const parsed = deserialize(readResumeStateBytes(filePath));
  if (!parsed || parsed.kind !== "pokemon-demo-search-resume-state") {
    throw new Error(`Invalid resume checkpoint ${filePath}`);
  }
  return parsed;
}

function encodeState(state) {
  return {
    ...state,
    ownedEquips: [...state.ownedEquips].sort(),
    route: routeNode(state.route)
  };
}

function decodeState(state) {
  return {
    ...state,
    ownedEquips: new Set(state.ownedEquips ?? []),
    route: routeFromSerialized(state.route)
  };
}

function encodeQueueItem(item) {
  return {
    priority: item.priority,
    sequence: item.sequence,
    upperBound: item.upperBound ?? null,
    state: encodeState(item.state)
  };
}

function decodeQueueItem(item) {
  return {
    priority: item.priority,
    sequence: item.sequence,
    upperBound: item.upperBound ?? null,
    state: decodeState(item.state)
  };
}

function encodeSeen(seen) {
  return [...seen.entries()];
}

function encodeBlockers(blockers) {
  return {
    ...blockers,
    damageErrors: [...blockers.damageErrors.entries()],
    finalEnemyDiagnostics: [...blockers.finalEnemyDiagnostics.entries()]
  };
}

function decodeBlockers(blockers) {
  return {
    ...blockers,
    damageErrors: new Map(blockers.damageErrors ?? []),
    finalEnemyDiagnostics: new Map(blockers.finalEnemyDiagnostics ?? [])
  };
}

function resumeSourceOptions(options) {
  return {
    project: options.project,
    save: options.save,
    maxQueue: options.maxQueue,
    topBattles: options.topBattles,
    topHeals: options.topHeals,
    segmented: options.segmented,
    finalExtraExpanded: options.finalExtraExpanded,
    shardCount: options.shardCount,
    shardIndex: options.shardIndex,
    keepSkill: options.keepSkill,
    prioritySkill: options.prioritySkill,
    forceLearnSkill: options.forceLearnSkill,
    finalSolver: options.finalSolver,
    finalSolverMaxStates: options.finalSolverMaxStates,
    eagerFinalSolver: options.eagerFinalSolver,
    queueCompactIntervalExpanded: options.queueCompactIntervalExpanded,
    queueCompactUpperBound: options.queueCompactUpperBound,
    wildExitBound: options.wildExitBound,
    wildTailSolverThreshold: options.wildTailSolverThreshold,
    wildTailSolverMaxStates: options.wildTailSolverMaxStates,
    queueBoundDiagnostics: options.queueBoundDiagnostics,
    futureDamageFrontier: options.futureDamageFrontier,
    allowQueueDrop: options.allowQueueDrop,
    incumbentScore: options.incumbentScore,
    damageBoundMargin: options.damageBoundMargin
  };
}

function validateResumeState(resumeState, options) {
  if (resumeState.schemaVersion !== 1) throw new Error(`Unsupported resume checkpoint schema ${resumeState.schemaVersion}`);
  const saved = resumeState.source ?? {};
  const current = resumeSourceOptions(options);
  const mismatches = [];
  for (const key of Object.keys(current)) {
    if (saved[key] !== current[key]) mismatches.push(`${key}: saved=${JSON.stringify(saved[key])}, current=${JSON.stringify(current[key])}`);
  }
  if (mismatches.length > 0) {
    throw new Error(`Resume checkpoint option mismatch:\n${mismatches.join("\n")}`);
  }
  if (!resumeState.run || !Array.isArray(resumeState.run.frontierItems) || !Array.isArray(resumeState.run.seen)) {
    throw new Error("Resume checkpoint is missing run frontier/seen state");
  }
}

class PriorityQueue {
  constructor(compare) {
    this.compare = compare;
    this.items = [];
  }

  get length() {
    return this.items.length;
  }

  push(item) {
    this.items.push(item);
    this.bubbleUp(this.items.length - 1);
  }

  rebuild(items) {
    this.items = [...items];
    for (let index = Math.floor(this.items.length / 2) - 1; index >= 0; index -= 1) {
      this.bubbleDown(index);
    }
  }

  pop() {
    if (this.items.length === 0) return undefined;
    const top = this.items[0];
    const last = this.items.pop();
    if (this.items.length > 0) {
      this.items[0] = last;
      this.bubbleDown(0);
    }
    return top;
  }

  bubbleUp(index) {
    let current = index;
    while (current > 0) {
      const parent = Math.floor((current - 1) / 2);
      if (this.compare(this.items[current], this.items[parent]) >= 0) break;
      [this.items[current], this.items[parent]] = [this.items[parent], this.items[current]];
      current = parent;
    }
  }

  bubbleDown(index) {
    let current = index;
    while (true) {
      const left = current * 2 + 1;
      const right = left + 1;
      let best = current;
      if (left < this.items.length && this.compare(this.items[left], this.items[best]) < 0) best = left;
      if (right < this.items.length && this.compare(this.items[right], this.items[best]) < 0) best = right;
      if (best === current) break;
      [this.items[current], this.items[best]] = [this.items[best], this.items[current]];
      current = best;
    }
  }
}

function cellIndex(width, x, y) {
  return y * width + x;
}

function cellPosition(width, cell) {
  return { x: cell % width, y: Math.floor(cell / width) };
}

function bitCountBigInt(value) {
  let current = value;
  let count = 0;
  while (current > 0n) {
    count += Number(current & 1n);
    current >>= 1n;
  }
  return count;
}

function bestLinearPotionUse(lifeWand, superPotion, needed) {
  let best = null;
  for (let life = 0; life <= lifeWand; life += 1) {
    for (let sup = 0; sup <= superPotion; sup += 1) {
      const heal = life * 20 + sup * 50;
      if (heal < needed) continue;
      if (!best || heal < best.heal || (heal === best.heal && sup < best.SuperPotion)) {
        best = { lifeWand: life, SuperPotion: sup, heal };
      }
    }
  }
  return best;
}

function bestPotionScoreFromMoney(money) {
  return bestPotionPurchasePlan(money).score;
}

const BEST_POTION_PURCHASE_PLANS = [
  { score: 0, cost: 0, lifeWand: 0, SuperPotion: 0 }
];

function bestPotionPurchasePlan(money) {
  const limit = Math.max(0, Math.floor(money));
  for (let amount = BEST_POTION_PURCHASE_PLANS.length; amount <= limit; amount += 1) {
    let best = BEST_POTION_PURCHASE_PLANS[amount - 1];
    if (amount >= 20) {
      const old = BEST_POTION_PURCHASE_PLANS[amount - 20];
      const candidate = { score: old.score + 20, cost: old.cost + 20, lifeWand: old.lifeWand + 1, SuperPotion: old.SuperPotion };
      if (isBetterPotionPlan(candidate, best)) best = candidate;
    }
    if (amount >= 45) {
      const old = BEST_POTION_PURCHASE_PLANS[amount - 45];
      const candidate = { score: old.score + 50, cost: old.cost + 45, lifeWand: old.lifeWand, SuperPotion: old.SuperPotion + 1 };
      if (isBetterPotionPlan(candidate, best)) best = candidate;
    }
    BEST_POTION_PURCHASE_PLANS[amount] = best;
  }
  return BEST_POTION_PURCHASE_PLANS[limit];
}

function isBetterPotionPlan(left, right) {
  return left.score > right.score ||
    (left.score === right.score && left.cost < right.cost) ||
    (left.score === right.score && left.cost === right.cost && left.SuperPotion > right.SuperPotion);
}

function resourceValue(state) {
  return state.hp + state.lifeWand * 20 + state.SuperPotion * 50 + state.MaxPotion * 100 + bestPotionScoreFromMoney(state.money);
}

function shouldPruneUpperBound(upperBound, best, bestActual) {
  if (!best) return false;
  const hasMaterializedBest = !best.seeded || (bestActual != null && bestActual.score >= best.score);
  return hasMaterializedBest ? upperBound <= best.score : upperBound < best.score;
}

function updateDominanceLabels(seen, state) {
  const key = dominanceKey(state);
  const label = dominanceLabel(state);
  const labels = seen.get(key);
  if (!labels) {
    seen.set(key, [label]);
    return { kept: true, delta: 1 };
  }
  if (labels.some(existing => dominatesLabel(existing, label))) {
    return { kept: false, delta: 0 };
  }
  let write = 0;
  let removed = 0;
  for (let read = 0; read < labels.length; read += 1) {
    if (dominatesLabel(label, labels[read])) {
      removed += 1;
      continue;
    }
    labels[write++] = labels[read];
  }
  labels.length = write;
  labels.push(label);
  return { kept: true, delta: 1 - removed };
}

function pruneDominatedStates(states) {
  const buckets = new Map();
  for (const state of states) {
    addStateToDominanceBuckets(buckets, state);
  }
  return statesFromDominanceBuckets(buckets);
}

function addStateToDominanceBuckets(buckets, state) {
  return updateStateDominanceBuckets(buckets, state).kept;
}

function updateStateDominanceBuckets(buckets, state) {
  const key = dominanceKey(state);
  const label = dominanceLabel(state);
  let entries = buckets.get(key);
  if (!entries) {
    buckets.set(key, [{ label, state }]);
    return { kept: true, delta: 1 };
  }
  if (entries.some(entry => dominatesLabel(entry.label, label))) return { kept: false, delta: 0 };
  let write = 0;
  let removed = 0;
  for (let read = 0; read < entries.length; read += 1) {
    if (dominatesLabel(label, entries[read].label)) {
      removed += 1;
      continue;
    }
    entries[write++] = entries[read];
  }
  entries.length = write;
  entries.push({ label, state });
  return { kept: true, delta: 1 - removed };
}

function statesFromDominanceBuckets(buckets) {
  return [...buckets.values()].flatMap(entries => entries.map(entry => entry.state));
}

function compactQueueItems(items, seen) {
  const buckets = new Map();
  const kept = [];
  for (const item of items) {
    const state = item.state;
    if (!isStateLabelCurrent(seen, state)) continue;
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
    entries.push({ label, item });
  }
  for (const entries of buckets.values()) {
    for (const entry of entries) kept.push(entry.item);
  }
  return kept;
}

function isStateLabelCurrent(seen, state) {
  const labels = seen.get(dominanceKey(state));
  if (!labels) return false;
  const label = dominanceLabel(state);
  return labels.some(existing => sameDominanceLabel(existing, label));
}

function dominanceLabel(state) {
  return {
    hp: state.hp,
    hpmax: state.hpmax,
    money: state.money,
    exp2: Math.round(state.exp * 2),
    lifeWand: state.lifeWand,
    SuperPotion: state.SuperPotion,
    MaxPotion: state.MaxPotion,
    RareCandy: state.RareCandy,
    ExpCandyXS: state.ExpCandyXS,
    ExpCandyS: state.ExpCandyS,
    shopBuyMask: state.shopBuyMask,
    ownedEquips: [...state.ownedEquips].sort(),
    canBuyPotions: state.shopAvailable || state.floorId === "FinalTrial"
  };
}

function sameDominanceLabel(left, right) {
  return left.hp === right.hp &&
    left.hpmax === right.hpmax &&
    left.money === right.money &&
    left.exp2 === right.exp2 &&
    left.lifeWand === right.lifeWand &&
    left.SuperPotion === right.SuperPotion &&
    left.MaxPotion === right.MaxPotion &&
    left.RareCandy === right.RareCandy &&
    left.ExpCandyXS === right.ExpCandyXS &&
    left.ExpCandyS === right.ExpCandyS &&
    left.shopBuyMask === right.shopBuyMask &&
    left.canBuyPotions === right.canBuyPotions &&
    arrayEquals(left.ownedEquips, right.ownedEquips);
}

function dominatesLabel(left, right) {
  const fields = ["exp2", "RareCandy", "ExpCandyXS", "ExpCandyS"];
  for (const field of fields) {
    if (left[field] < right[field]) return false;
  }
  if ((left.shopBuyMask & right.shopBuyMask) !== left.shopBuyMask) return false;
  const extraSellMoney = equipmentSupersetSellValue(left.ownedEquips, right.ownedEquips);
  if (extraSellMoney == null) return false;
  return potionResourcesDominate(left, right, extraSellMoney);
}

function equipmentSupersetSellValue(leftEquips, rightEquips) {
  const rightSet = new Set(rightEquips);
  let value = 0;
  for (const id of leftEquips) {
    if (rightSet.has(id)) continue;
    value += sellValue(id);
  }
  for (const id of rightEquips) {
    if (!leftEquips.includes(id)) return null;
  }
  return value;
}

function sellValue(id) {
  return SHOP_SELL.find(item => item.id === id)?.money ?? 0;
}

function sellableValue(state, protectedEquip = null) {
  let total = 0;
  for (const sell of SHOP_SELL) {
    if (sell.id === protectedEquip) continue;
    if (state.ownedEquips.has(sell.id)) total += sell.money;
  }
  return total;
}

function isSubset(left, right) {
  const rightSet = new Set(right);
  return left.every(item => rightSet.has(item));
}

function arrayEquals(left, right) {
  if (left.length !== right.length) return false;
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] !== right[index]) return false;
  }
  return true;
}

const MIN_POTION_HEAL_COST_CACHE = new Map();

function minPotionPurchaseCostForHeal(neededHeal) {
  if (neededHeal <= 0) return 0;
  const key = Math.ceil(neededHeal);
  const cached = MIN_POTION_HEAL_COST_CACHE.get(key);
  if (cached != null) return cached;
  let best = Infinity;
  const maxSuperPotion = Math.ceil(key / SCORE_ITEMS.SuperPotion) + 1;
  for (let superPotion = 0; superPotion <= maxSuperPotion; superPotion += 1) {
    const remaining = key - superPotion * SCORE_ITEMS.SuperPotion;
    const lifeWand = remaining > 0 ? Math.ceil(remaining / SCORE_ITEMS.lifeWand) : 0;
    const cost = superPotion * 45 + lifeWand * 20;
    if (cost < best) best = cost;
  }
  MIN_POTION_HEAL_COST_CACHE.set(key, best);
  return best;
}

function potionResourcesDominate(left, right, extraSellMoney = 0) {
  if (left.MaxPotion < right.MaxPotion) return false;
  if (left.hpmax !== right.hpmax) return false;
  const leftMoney = left.money + extraSellMoney;
  const spendLimit = Math.floor(leftMoney - right.money);
  if (spendLimit < 0) return false;
  const needLifeWand = Math.max(0, right.lifeWand - left.lifeWand);
  const needSuperPotion = Math.max(0, right.SuperPotion - left.SuperPotion);
  if ((needLifeWand > 0 || needSuperPotion > 0) && !left.canBuyPotions) return false;
  const requiredPotionCost = needLifeWand * 20 + needSuperPotion * 45;
  if (requiredPotionCost > spendLimit) return false;
  const availableLifeWand = left.lifeWand + needLifeWand;
  const availableSuperPotion = left.SuperPotion + needSuperPotion;
  if (left.hp >= right.hp) return true;
  const surplusHeal =
    (availableLifeWand - right.lifeWand) * SCORE_ITEMS.lifeWand +
    (availableSuperPotion - right.SuperPotion) * SCORE_ITEMS.SuperPotion;
  if (left.hp + surplusHeal >= right.hp) return true;
  if (left.MaxPotion > right.MaxPotion && left.hpmax >= right.hp) return true;
  if (!left.canBuyPotions) return false;
  const remainingSpend = spendLimit - requiredPotionCost;
  const neededHeal = right.hp - left.hp - surplusHeal;
  return minPotionPurchaseCostForHeal(neededHeal) <= remainingSpend;
}

function dominanceKey(state) {
  const pastWildMask = state.floorId === "FinalTrial" ? 0n : state.maskWild;
  const pastWildItemMask = state.floorId === "FinalTrial" ? 0n : state.itemMaskWild;
  return [
    state.floorId,
    state.reachKey ?? `${state.x},${state.y}`,
    pastWildMask,
    state.maskFinal,
    pastWildItemMask,
    state.itemMaskFinal,
    state.finalDoor,
    state.shopAvailable ? 1 : 0,
    state.shopSellMask,
    state.lv,
    state.hpmax,
    state.atk,
    state.def,
    state.mdef,
    state.mana,
    state.type1 ?? "",
    state.type2 ?? "",
    skillSlotsKey(state.skillSlots)
  ].join("|");
}

function exitShardKey(state) {
  return [
    dominanceKey(state),
    state.hp,
    state.money,
    Math.round(state.exp * 2),
    state.lifeWand,
    state.SuperPotion,
    state.MaxPotion,
    state.RareCandy,
    state.ExpCandyXS,
    state.ExpCandyS
  ].join("|");
}

function stableHash(text) {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

const isMainModule = process.argv[1] != null && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMainModule) {
  main().catch(error => {
    console.error(error instanceof Error ? error.stack ?? error.message : String(error));
    process.exitCode = 1;
  });
}

export {
  bestPotionPurchasePlan,
  shouldPruneUpperBound,
  statesFromDominanceBuckets,
  updateStateDominanceBuckets
};
