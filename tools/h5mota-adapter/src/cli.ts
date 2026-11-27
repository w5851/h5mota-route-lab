#!/usr/bin/env node

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { convertAndWrite, parseDifficulty } from "./index.js";
import { decodeRouteAndWrite } from "./route.js";
import { replayRouteAndWrite } from "./replay.js";
import { runtimeProbeAndWrite, runtimeTraceAndWrite } from "./runtimeProbe.js";
import { traceRouteAndWrite } from "./trace.js";
import { evaluateWindowAndWrite } from "./windowEval.js";
import { extractWindowIrAndWrite } from "./windowIr.js";
import { scanWindowBoundariesAndWrite } from "./windowScan.js";
import { searchWindowAndWrite } from "./windowSearch.js";
import { analyzeFloorTopologyAndWrite } from "./floorTopology.js";
import { writeFloorResources } from "./floorResources.js";
import { deriveClosureWindowsAndWrite, evaluateClosureWindowsAndWrite, expandRestrictedQueueAndWrite, rankClosureQueueAndWrite, restrictedBeamQueueAndWrite } from "./closureWindows.js";

interface ConvertArgs {
  project: string;
  difficulty: string;
  out: string;
}

interface DecodeRouteArgs {
  route: string;
  project?: string;
  out: string;
}

interface TraceRouteArgs {
  project: string;
  decodedRoute: string;
  out: string;
}

interface ReplayRouteArgs {
  project: string;
  decodedRoute: string;
  out: string;
  debugActions?: number[];
}

interface ScoreReplayArgs {
  replay: string;
  out: string;
}

interface ExtractWindowIrArgs {
  replay: string;
  out: string;
}

interface EvaluateWindowArgs {
  windowIr: string;
  replay: string;
  out: string;
  region?: string;
  floors?: string[];
  startAction?: number;
  endAction?: number;
  actionSet?: number[];
  optimizableOnly?: boolean;
}

interface SearchWindowArgs extends EvaluateWindowArgs {
  maxActions?: number;
  project?: string;
  decodedRoute?: string;
  splicedDecodedOut?: string;
  materializedReplay?: string;
  allowOpenSplice?: boolean;
  materializePreserveInterleave?: boolean;
  materializeRerouteDraft?: boolean;
  model?: "baseline-delta-v0" | "formula-damage-v0";
  objective?: "score" | "min-hp";
  order?: number[];
  sideEffects?: "boundary" | "strict" | "attributed-v0";
}

interface ScanWindowBoundariesArgs extends EvaluateWindowArgs {
  minActions?: number;
  maxActions?: number;
  skipWindows?: number;
  maxWindows?: number;
  maxDecodedActions?: number;
  maxDecodedUnselected?: number;
  maxDecodedControl?: number;
  maxDecodedDirectMove?: number;
  sameFloorOnly?: boolean;
  requirePrefixOnSelectedFloor?: boolean;
  decodedRoute?: string;
  project?: string;
  model?: "baseline-delta-v0" | "formula-damage-v0";
  objective?: "score" | "min-hp";
  sideEffects?: "boundary" | "strict" | "attributed-v0";
}

interface RuntimeProbeArgs {
  url: string;
  decodedRoute: string;
  endAction: number;
  out: string;
  difficulty?: string;
  seed?: number;
  timeoutMs?: number;
  session?: string;
  keepOpen?: boolean;
}

interface RuntimeTraceArgs {
  url: string;
  decodedRoute: string;
  out: string;
  startAction?: number;
  endAction?: number;
  checkpointIn?: string;
  checkpointOut?: string;
  difficulty?: string;
  seed?: number;
  timeoutMs?: number;
  session?: string;
  keepOpen?: boolean;
  includeFlags?: boolean;
}

interface FloorTopologyArgs {
  project: string;
  floor: string;
  out: string;
  startX?: number;
  startY?: number;
  maxDepth?: number;
  maxMasks?: number;
  prefixDepth?: number;
}

interface DeriveClosureWindowsArgs {
  scan: string;
  windowIr: string;
  out: string;
  maxSuggestions?: number;
  contextActions?: number;
  includeContextActionsInSet?: boolean;
  combineWindows?: number;
  maxCombinedActions?: number;
}

interface EvaluateClosureWindowsArgs {
  closureWindows: string;
  replay: string;
  out: string;
  project?: string;
  decodedRoute?: string;
  maxWindows?: number;
  model?: "baseline-delta-v0" | "formula-damage-v0";
  objective?: "score" | "min-hp";
  sideEffects?: "boundary" | "strict" | "attributed-v0";
  maxActions?: number;
  useRange?: boolean;
}

interface RankClosureQueueArgs {
  closureEval: string;
  out: string;
  maxItems?: number;
}

interface ExpandRestrictedQueueArgs {
  queue: string;
  windowIr: string;
  replay: string;
  out: string;
  project?: string;
  decodedRoute?: string;
  maxQueueItems?: number;
  maxAddedActions?: number;
  model?: "baseline-delta-v0" | "formula-damage-v0";
  objective?: "score" | "min-hp";
  sideEffects?: "boundary" | "strict" | "attributed-v0";
  maxActions?: number;
  contextActions?: number;
}

interface RestrictedBeamQueueArgs {
  queue: string;
  windowIr: string;
  replay: string;
  out: string;
  project?: string;
  decodedRoute?: string;
  maxQueueItems?: number;
  beamWidth?: number;
  maxDepth?: number;
  maxStates?: number;
  contextActions?: number;
  model?: "baseline-delta-v0" | "formula-damage-v0";
  objective?: "score" | "min-hp";
  sideEffects?: "boundary" | "strict" | "attributed-v0";
  maxActions?: number;
  pruneStaticMissing?: boolean;
}

async function main(): Promise<void> {
  const [command, ...args] = process.argv.slice(2);
  if (command === "convert") {
    await runConvert(args);
    return;
  }
  if (command === "decode-route") {
    await runDecodeRoute(args);
    return;
  }
  if (command === "trace-route") {
    await runTraceRoute(args);
    return;
  }
  if (command === "replay-route") {
    await runReplayRoute(args);
    return;
  }
  if (command === "score-replay") {
    await runScoreReplay(args);
    return;
  }
  if (command === "extract-window-ir") {
    await runExtractWindowIr(args);
    return;
  }
  if (command === "evaluate-window") {
    await runEvaluateWindow(args);
    return;
  }
  if (command === "search-window") {
    await runSearchWindow(args);
    return;
  }
  if (command === "scan-window-boundaries") {
    await runScanWindowBoundaries(args);
    return;
  }
  if (command === "runtime-probe") {
    await runRuntimeProbe(args);
    return;
  }
  if (command === "runtime-trace") {
    await runRuntimeTrace(args);
    return;
  }
  if (command === "floor-topology") {
    await runFloorTopology(args);
    return;
  }
  if (command === "floor-resources") {
    const parsed = parseFloorTopologyArgs(args, command);
    const { startX, startY } = parsed;
    if (startX === undefined || startY === undefined) throw new Error("floor-resources requires --start-x and --start-y");
    const r = await writeFloorResources({ ...parsed, startX, startY });
    console.log(`resources ${r.source.towerId}/${r.source.floor}: ${r.coverage.masksAnalyzed} masks, exact through depth ${r.coverage.lastCompleteDepth}, ${r.coverage.stopReason} -> ${parsed.out}`);
    return;
  }
  if (command === "derive-closure-windows") {
    await runDeriveClosureWindows(args);
    return;
  }
  if (command === "evaluate-closure-windows") {
    await runEvaluateClosureWindows(args);
    return;
  }
  if (command === "rank-closure-queue") {
    await runRankClosureQueue(args);
    return;
  }
  if (command === "expand-restricted-queue") {
    await runExpandRestrictedQueue(args);
    return;
  }
  if (command === "restricted-beam-queue") {
    await runRestrictedBeamQueue(args);
    return;
  }

  printUsage();
  process.exitCode = 2;
}

async function runConvert(args: string[]): Promise<void> {
  const parsed = parseConvertArgs(args);
  const ir = await convertAndWrite({
    project: parsed.project,
    difficulty: parseDifficulty(parsed.difficulty),
    out: parsed.out
  });

  const goalCount = ir.actions.filter(action => action.isGoal).length;
  const nonGoalCount = ir.actions.length - goalCount;
  console.log(
    `converted ${ir.towerId} ${ir.difficulty}: ${nonGoalCount} fights + ${goalCount} goal -> ${parsed.out}`
  );
}

async function runDecodeRoute(args: string[]): Promise<void> {
  const parsed = parseDecodeRouteArgs(args);
  const decoded = await decodeRouteAndWrite(parsed);
  console.log(
    `decoded ${decoded.name} ${decoded.hard ?? ""}: ${decoded.routeLength} route actions -> ${parsed.out}`
  );
}

async function runTraceRoute(args: string[]): Promise<void> {
  const parsed = parseTraceRouteArgs(args);
  const trace = await traceRouteAndWrite(parsed);
  console.log(
    `traced ${trace.towerId} ${trace.hard ?? ""}: ${trace.events.length} trace events -> ${parsed.out}`
  );
}

async function runReplayRoute(args: string[]): Promise<void> {
  const parsed = parseReplayRouteArgs(args);
  const replay = await replayRouteAndWrite(parsed);
  console.log(
    `replayed ${replay.towerId} ${replay.hard ?? ""}: score=${replay.summary.terminalScoreEstimate}, exact=${replay.summary.exact} -> ${parsed.out}`
  );
}

async function runScoreReplay(args: string[]): Promise<void> {
  const parsed = parseScoreReplayArgs(args);
  const replay = JSON.parse(await readFile(parsed.replay, "utf8")) as {
    towerId?: string;
    hard?: string;
    seed?: number;
    terminalScore?: {
      eventVerified?: boolean;
      formula?: string;
      components?: { total?: number };
      preconditions?: { warnings?: string[] };
    };
  };
  if (!replay.terminalScore) {
    throw new Error(`Replay file does not contain terminalScore: ${parsed.replay}`);
  }
  const scoreReport = {
    source: parsed.replay,
    towerId: replay.towerId,
    hard: replay.hard,
    seed: replay.seed,
    summary: {
      score: replay.terminalScore.components?.total,
      formula: replay.terminalScore.formula,
      eventVerified: replay.terminalScore.eventVerified === true,
      warnings: replay.terminalScore.preconditions?.warnings ?? []
    },
    terminalScore: replay.terminalScore
  };
  await mkdir(dirname(parsed.out), { recursive: true });
  await writeFile(parsed.out, `${JSON.stringify(scoreReport, null, 2)}\n`, "utf8");
  console.log(
    `scored ${replay.towerId ?? ""} ${replay.hard ?? ""}: score=${scoreReport.summary.score}, eventVerified=${scoreReport.summary.eventVerified} -> ${parsed.out}`
  );
}

async function runExtractWindowIr(args: string[]): Promise<void> {
  const parsed = parseExtractWindowIrArgs(args);
  const report = await extractWindowIrAndWrite(parsed);
  const optimizable = report.actions.filter(action => action.optimizable).length;
  console.log(
    `extracted ${report.towerId} ${report.hard ?? ""}: ${report.actions.length} candidate actions, ${optimizable} optimizable -> ${parsed.out}`
  );
}

async function runEvaluateWindow(args: string[]): Promise<void> {
  const parsed = parseEvaluateWindowArgs(args);
  const report = await evaluateWindowAndWrite(parsed);
  console.log(
    `evaluated ${report.towerId} ${report.hard ?? ""}: ${report.window.actionCount} actions, scoreContribution=${report.window.scoreContribution}, yellowKeyChange=${report.window.yellowKeyChange} -> ${parsed.out}`
  );
}

async function runSearchWindow(args: string[]): Promise<void> {
  const parsed = parseSearchWindowArgs(args);
  const report = await searchWindowAndWrite(parsed);
  console.log(
    `searched ${report.towerId} ${report.hard ?? ""}: ${report.search.actionCount} actions, fullPermutations=${report.search.fullPermutations}, bestMinHp=${report.search.bestMinHp}, score=${report.search.score} -> ${parsed.out}`
  );
}

async function runScanWindowBoundaries(args: string[]): Promise<void> {
  const parsed = parseScanWindowBoundariesArgs(args);
  const report = await scanWindowBoundariesAndWrite(parsed);
  console.log(
    `scanned ${report.towerId ?? ""} ${report.hard ?? ""}: windows=${report.summary.attemptedWindows}, accepted=${report.summary.windowsWithAcceptedBest}, failed=${report.summary.failedWindows} -> ${parsed.out}`
  );
}

async function runRuntimeProbe(args: string[]): Promise<void> {
  const parsed = parseRuntimeProbeArgs(args);
  const report = await runtimeProbeAndWrite(parsed);
  console.log(
    `runtime-probed ${report.towerId} ${report.hard ?? ""}: actions=0..${report.probe.endAction}, session=${report.probe.session} -> ${parsed.out}`
  );
}

async function runRuntimeTrace(args: string[]): Promise<void> {
  const parsed = parseRuntimeTraceArgs(args);
  const report = await runtimeTraceAndWrite(parsed);
  console.log(
    `runtime-traced ${report.towerId} ${report.hard ?? ""}: actions=${report.trace.startAction}..${report.trace.endAction}, boundaries=${report.trace.boundaryCount}, session=${report.trace.session} -> ${parsed.out}`
  );
}

async function runFloorTopology(args: string[]): Promise<void> {
  const parsed = parseFloorTopologyArgs(args);
  const report = await analyzeFloorTopologyAndWrite(parsed);
  console.log(
    `topology ${report.towerId} ${report.floor.floorId}: enemies=${report.floor.enemyCount}, masks=${report.search.totalMasksSeen}, completed=${report.search.completed}, stop=${report.search.stopReason} -> ${parsed.out}`
  );
}

async function runDeriveClosureWindows(args: string[]): Promise<void> {
  const parsed = parseDeriveClosureWindowsArgs(args);
  const report = await deriveClosureWindowsAndWrite(parsed);
  console.log(
    `derived ${report.towerId ?? ""} ${report.hard ?? ""}: closureWindows=${report.summary.emittedWindowCount}, incomplete=${report.summary.incompleteSuggestionCount} -> ${parsed.out}`
  );
}

async function runEvaluateClosureWindows(args: string[]): Promise<void> {
  const parsed = parseEvaluateClosureWindowsArgs(args);
  const report = await evaluateClosureWindowsAndWrite(parsed);
  console.log(
    `evaluated ${report.towerId ?? ""} ${report.hard ?? ""}: closureWindows=${report.summary.attemptedWindowCount}, accepted=${report.summary.windowsWithAcceptedBest}, failed=${report.summary.failedWindowCount} -> ${parsed.out}`
  );
}

async function runRankClosureQueue(args: string[]): Promise<void> {
  const parsed = parseRankClosureQueueArgs(args);
  const report = await rankClosureQueueAndWrite(parsed);
  console.log(
    `ranked ${report.towerId ?? ""} ${report.hard ?? ""}: queue=${report.summary.queuedItemCount}, accepted=${report.summary.acceptedCandidateCount} -> ${parsed.out}`
  );
}

async function runExpandRestrictedQueue(args: string[]): Promise<void> {
  const parsed = parseExpandRestrictedQueueArgs(args);
  const report = await expandRestrictedQueueAndWrite(parsed);
  console.log(
    `expanded ${report.towerId ?? ""} ${report.hard ?? ""}: expansions=${report.summary.expansionCount}, accepted=${report.summary.acceptedExpansionCount}, failed=${report.summary.failedExpansionCount} -> ${parsed.out}`
  );
}

async function runRestrictedBeamQueue(args: string[]): Promise<void> {
  const parsed = parseRestrictedBeamQueueArgs(args);
  const report = await restrictedBeamQueueAndWrite(parsed);
  console.log(
    `restricted beam ${report.towerId ?? ""} ${report.hard ?? ""}: states=${report.summary.evaluatedStateCount}, accepted=${report.summary.acceptedStateCount}, failed=${report.summary.failedStateCount} -> ${parsed.out}`
  );
}

function parseRestrictedBeamQueueArgs(args: string[]): RestrictedBeamQueueArgs {
  const values: Partial<RestrictedBeamQueueArgs> = {};
  for (let i = 0; i < args.length; i += 1) {
    const key = args[i];
    if (key === "--prune-static-missing") {
      values.pruneStaticMissing = true;
      continue;
    }
    const value = args[i + 1];
    if (!value) {
      throw new Error(`Missing value for ${key}`);
    }
    if (key === "--queue") {
      values.queue = value;
    } else if (key === "--window-ir") {
      values.windowIr = value;
    } else if (key === "--replay") {
      values.replay = value;
    } else if (key === "--out") {
      values.out = value;
    } else if (key === "--project") {
      values.project = value;
    } else if (key === "--decoded-route") {
      values.decodedRoute = value;
    } else if (key === "--max-queue-items") {
      values.maxQueueItems = parseRequiredInt(value, key);
    } else if (key === "--beam-width") {
      values.beamWidth = parseRequiredInt(value, key);
    } else if (key === "--max-depth") {
      values.maxDepth = parseRequiredInt(value, key);
    } else if (key === "--max-states") {
      values.maxStates = parseRequiredInt(value, key);
    } else if (key === "--context-actions") {
      values.contextActions = parseRequiredInt(value, key);
    } else if (key === "--max-actions") {
      values.maxActions = parseRequiredInt(value, key);
    } else if (key === "--model") {
      if (value !== "baseline-delta-v0" && value !== "formula-damage-v0") throw new Error(`Unsupported --model ${value}`);
      values.model = value;
    } else if (key === "--objective") {
      if (value !== "score" && value !== "min-hp") throw new Error(`Unsupported --objective ${value}`);
      values.objective = value;
    } else if (key === "--side-effects") {
      if (value !== "boundary" && value !== "strict" && value !== "attributed-v0") throw new Error(`Unsupported --side-effects ${value}`);
      values.sideEffects = value;
    } else {
      throw new Error(`Unknown argument ${key}`);
    }
    i += 1;
  }

  if (!values.queue || !values.windowIr || !values.replay || !values.out) {
    printUsage();
    throw new Error("restricted-beam-queue requires --queue, --window-ir, --replay, and --out");
  }
  return values as RestrictedBeamQueueArgs;
}

function parseExpandRestrictedQueueArgs(args: string[]): ExpandRestrictedQueueArgs {
  const values: Partial<ExpandRestrictedQueueArgs> = {};
  for (let i = 0; i < args.length; i += 1) {
    const key = args[i];
    const value = args[i + 1];
    if (!value) {
      throw new Error(`Missing value for ${key}`);
    }
    if (key === "--queue") {
      values.queue = value;
    } else if (key === "--window-ir") {
      values.windowIr = value;
    } else if (key === "--replay") {
      values.replay = value;
    } else if (key === "--out") {
      values.out = value;
    } else if (key === "--project") {
      values.project = value;
    } else if (key === "--decoded-route") {
      values.decodedRoute = value;
    } else if (key === "--max-queue-items") {
      values.maxQueueItems = parseRequiredInt(value, key);
    } else if (key === "--max-added-actions") {
      values.maxAddedActions = parseRequiredInt(value, key);
    } else if (key === "--max-actions") {
      values.maxActions = parseRequiredInt(value, key);
    } else if (key === "--context-actions") {
      values.contextActions = parseRequiredInt(value, key);
    } else if (key === "--model") {
      if (value !== "baseline-delta-v0" && value !== "formula-damage-v0") throw new Error(`Unsupported --model ${value}`);
      values.model = value;
    } else if (key === "--objective") {
      if (value !== "score" && value !== "min-hp") throw new Error(`Unsupported --objective ${value}`);
      values.objective = value;
    } else if (key === "--side-effects") {
      if (value !== "boundary" && value !== "strict" && value !== "attributed-v0") throw new Error(`Unsupported --side-effects ${value}`);
      values.sideEffects = value;
    } else {
      throw new Error(`Unknown argument ${key}`);
    }
    i += 1;
  }

  if (!values.queue || !values.windowIr || !values.replay || !values.out) {
    printUsage();
    throw new Error("expand-restricted-queue requires --queue, --window-ir, --replay, and --out");
  }
  return values as ExpandRestrictedQueueArgs;
}

function parseRankClosureQueueArgs(args: string[]): RankClosureQueueArgs {
  const values: Partial<RankClosureQueueArgs> = {};
  for (let i = 0; i < args.length; i += 1) {
    const key = args[i];
    const value = args[i + 1];
    if (!value) {
      throw new Error(`Missing value for ${key}`);
    }
    if (key === "--closure-eval") {
      values.closureEval = value;
    } else if (key === "--out") {
      values.out = value;
    } else if (key === "--max-items") {
      values.maxItems = parseRequiredInt(value, key);
    } else {
      throw new Error(`Unknown argument ${key}`);
    }
    i += 1;
  }

  if (!values.closureEval || !values.out) {
    printUsage();
    throw new Error("rank-closure-queue requires --closure-eval and --out");
  }
  return values as RankClosureQueueArgs;
}

function parseEvaluateClosureWindowsArgs(args: string[]): EvaluateClosureWindowsArgs {
  const values: Partial<EvaluateClosureWindowsArgs> = {};
  for (let i = 0; i < args.length; i += 1) {
    const key = args[i];
    if (key === "--use-range") {
      values.useRange = true;
      continue;
    }
    const value = args[i + 1];
    if (!value) {
      throw new Error(`Missing value for ${key}`);
    }
    if (key === "--closure-windows") {
      values.closureWindows = value;
    } else if (key === "--replay") {
      values.replay = value;
    } else if (key === "--out") {
      values.out = value;
    } else if (key === "--project") {
      values.project = value;
    } else if (key === "--decoded-route") {
      values.decodedRoute = value;
    } else if (key === "--max-windows") {
      values.maxWindows = parseRequiredInt(value, key);
    } else if (key === "--max-actions") {
      values.maxActions = parseRequiredInt(value, key);
    } else if (key === "--model") {
      if (value !== "baseline-delta-v0" && value !== "formula-damage-v0") throw new Error(`Unsupported --model ${value}`);
      values.model = value;
    } else if (key === "--objective") {
      if (value !== "score" && value !== "min-hp") throw new Error(`Unsupported --objective ${value}`);
      values.objective = value;
    } else if (key === "--side-effects") {
      if (value !== "boundary" && value !== "strict" && value !== "attributed-v0") throw new Error(`Unsupported --side-effects ${value}`);
      values.sideEffects = value;
    } else {
      throw new Error(`Unknown argument ${key}`);
    }
    i += 1;
  }

  if (!values.closureWindows || !values.replay || !values.out) {
    printUsage();
    throw new Error("evaluate-closure-windows requires --closure-windows, --replay, and --out");
  }
  return values as EvaluateClosureWindowsArgs;
}

function parseDeriveClosureWindowsArgs(args: string[]): DeriveClosureWindowsArgs {
  const values: Partial<DeriveClosureWindowsArgs> = {};
  for (let i = 0; i < args.length; i += 1) {
    const key = args[i];
    if (key === "--include-context-actions-in-set") {
      values.includeContextActionsInSet = true;
      continue;
    }
    const value = args[i + 1];
    if (!value) {
      throw new Error(`Missing value for ${key}`);
    }
    if (key === "--scan") {
      values.scan = value;
    } else if (key === "--window-ir") {
      values.windowIr = value;
    } else if (key === "--out") {
      values.out = value;
    } else if (key === "--max-suggestions") {
      values.maxSuggestions = parseRequiredInt(value, key);
    } else if (key === "--context-actions") {
      values.contextActions = parseRequiredInt(value, key);
    } else if (key === "--combine-windows") {
      values.combineWindows = parseRequiredInt(value, key);
    } else if (key === "--max-combined-actions") {
      values.maxCombinedActions = parseRequiredInt(value, key);
    } else {
      throw new Error(`Unknown argument ${key}`);
    }
    i += 1;
  }

  if (!values.scan || !values.windowIr || !values.out) {
    printUsage();
    throw new Error("derive-closure-windows requires --scan, --window-ir, and --out");
  }
  return values as DeriveClosureWindowsArgs;
}

function parseFloorTopologyArgs(args: string[], command = "floor-topology"): FloorTopologyArgs {
  const values: Partial<FloorTopologyArgs> = {};
  for (let i = 0; i < args.length; i += 1) {
    const key = args[i];
    const value = args[i + 1];
    if (!value) {
      throw new Error(`Missing value for ${key}`);
    }
    if (command === "floor-resources" && ["--start-x", "--start-y", "--max-depth", "--max-masks", "--prefix-depth"].includes(key ?? "")
      && !/^\d+$/.test(value)) throw new Error(`Invalid nonnegative integer for ${key}: ${value}`);
    if (key === "--project") {
      values.project = value;
    } else if (key === "--floor") {
      values.floor = value;
    } else if (key === "--out") {
      values.out = value;
    } else if (key === "--start-x") {
      values.startX = parseRequiredInt(value, key);
    } else if (key === "--start-y") {
      values.startY = parseRequiredInt(value, key);
    } else if (key === "--max-depth") {
      values.maxDepth = parseRequiredInt(value, key);
    } else if (key === "--max-masks") {
      values.maxMasks = parseRequiredInt(value, key);
    } else if (key === "--prefix-depth" && command === "floor-resources") {
      values.prefixDepth = parseRequiredInt(value, key);
    } else {
      throw new Error(`Unknown argument ${key}`);
    }
    i += 1;
  }

  if (!values.project || !values.floor || !values.out) {
    printUsage();
    throw new Error(command + " requires --project, --floor, and --out");
  }
  return values as FloorTopologyArgs;
}

function parseRuntimeTraceArgs(args: string[]): RuntimeTraceArgs {
  const values: Partial<RuntimeTraceArgs> = {};
  for (let i = 0; i < args.length; i += 1) {
    const key = args[i];
    if (key === "--keep-open") {
      values.keepOpen = true;
      continue;
    }
    if (key === "--include-flags") {
      values.includeFlags = true;
      continue;
    }
    const value = args[i + 1];
    if (!value) {
      throw new Error(`Missing value for ${key}`);
    }
    if (key === "--url") {
      values.url = value;
    } else if (key === "--decoded-route") {
      values.decodedRoute = value;
    } else if (key === "--start-action") {
      values.startAction = parseRequiredInt(value, key);
    } else if (key === "--end-action") {
      values.endAction = parseRequiredInt(value, key);
    } else if (key === "--checkpoint-in") {
      values.checkpointIn = value;
    } else if (key === "--checkpoint-out") {
      values.checkpointOut = value;
    } else if (key === "--out") {
      values.out = value;
    } else if (key === "--difficulty") {
      values.difficulty = value;
    } else if (key === "--seed") {
      values.seed = parseRequiredInt(value, key);
    } else if (key === "--timeout-ms") {
      values.timeoutMs = parseRequiredInt(value, key);
    } else if (key === "--session") {
      values.session = value;
    } else {
      throw new Error(`Unknown argument ${key}`);
    }
    i += 1;
  }

  if (!values.url || !values.decodedRoute || !values.out) {
    printUsage();
    throw new Error("runtime-trace requires --url, --decoded-route, and --out");
  }
  return values as RuntimeTraceArgs;
}

function parseRuntimeProbeArgs(args: string[]): RuntimeProbeArgs {
  const values: Partial<RuntimeProbeArgs> = {};
  for (let i = 0; i < args.length; i += 1) {
    const key = args[i];
    if (key === "--keep-open") {
      values.keepOpen = true;
      continue;
    }
    const value = args[i + 1];
    if (!value) {
      throw new Error(`Missing value for ${key}`);
    }
    if (key === "--url") {
      values.url = value;
    } else if (key === "--decoded-route") {
      values.decodedRoute = value;
    } else if (key === "--end-action") {
      values.endAction = parseRequiredInt(value, key);
    } else if (key === "--out") {
      values.out = value;
    } else if (key === "--difficulty") {
      values.difficulty = value;
    } else if (key === "--seed") {
      values.seed = parseRequiredInt(value, key);
    } else if (key === "--timeout-ms") {
      values.timeoutMs = parseRequiredInt(value, key);
    } else if (key === "--session") {
      values.session = value;
    } else {
      throw new Error(`Unknown argument ${key}`);
    }
    i += 1;
  }

  if (!values.url || !values.decodedRoute || values.endAction === undefined || !values.out) {
    printUsage();
    throw new Error("runtime-probe requires --url, --decoded-route, --end-action, and --out");
  }
  return values as RuntimeProbeArgs;
}

function parseReplayRouteArgs(args: string[]): ReplayRouteArgs {
  const values: Partial<ReplayRouteArgs> = {};
  for (let i = 0; i < args.length; i += 1) {
    const key = args[i];
    const value = args[i + 1];
    if (!value) {
      throw new Error(`Missing value for ${key}`);
    }
    if (key === "--project") {
      values.project = value;
    } else if (key === "--decoded-route") {
      values.decodedRoute = value;
    } else if (key === "--out") {
      values.out = value;
    } else if (key === "--debug-actions") {
      values.debugActions = parseActionSelector(value);
    } else {
      throw new Error(`Unknown argument ${key}`);
    }
    i += 1;
  }

  if (!values.project || !values.decodedRoute || !values.out) {
    printUsage();
    throw new Error("replay-route requires --project, --decoded-route, and --out");
  }
  return values as ReplayRouteArgs;
}

function parseScoreReplayArgs(args: string[]): ScoreReplayArgs {
  const values: Partial<ScoreReplayArgs> = {};
  for (let i = 0; i < args.length; i += 1) {
    const key = args[i];
    const value = args[i + 1];
    if (!value) {
      throw new Error(`Missing value for ${key}`);
    }
    if (key === "--replay") {
      values.replay = value;
    } else if (key === "--out") {
      values.out = value;
    } else {
      throw new Error(`Unknown argument ${key}`);
    }
    i += 1;
  }

  if (!values.replay || !values.out) {
    printUsage();
    throw new Error("score-replay requires --replay and --out");
  }
  return values as ScoreReplayArgs;
}

function parseExtractWindowIrArgs(args: string[]): ExtractWindowIrArgs {
  const values: Partial<ExtractWindowIrArgs> = {};
  for (let i = 0; i < args.length; i += 1) {
    const key = args[i];
    const value = args[i + 1];
    if (!value) {
      throw new Error(`Missing value for ${key}`);
    }
    if (key === "--replay") {
      values.replay = value;
    } else if (key === "--out") {
      values.out = value;
    } else {
      throw new Error(`Unknown argument ${key}`);
    }
    i += 1;
  }

  if (!values.replay || !values.out) {
    printUsage();
    throw new Error("extract-window-ir requires --replay and --out");
  }
  return values as ExtractWindowIrArgs;
}

function parseEvaluateWindowArgs(args: string[]): EvaluateWindowArgs {
  return parseWindowSelectionArgs(args, "evaluate-window");
}

function parseSearchWindowArgs(args: string[]): SearchWindowArgs {
  return parseWindowSelectionArgs(args, "search-window");
}

function parseScanWindowBoundariesArgs(args: string[]): ScanWindowBoundariesArgs {
  return parseWindowSelectionArgs(args, "scan-window-boundaries");
}

function parseWindowSelectionArgs<T extends EvaluateWindowArgs>(
  args: string[],
  commandName: "evaluate-window" | "search-window" | "scan-window-boundaries"
): T {
  const values: Partial<EvaluateWindowArgs> = {};
  for (let i = 0; i < args.length; i += 1) {
    const key = args[i];
    if (key === "--optimizable-only") {
      values.optimizableOnly = true;
      continue;
    }
    if (key === "--allow-open-splice" && commandName === "search-window") {
      (values as Partial<SearchWindowArgs>).allowOpenSplice = true;
      continue;
    }
    if (key === "--materialize-preserve-interleave" && commandName === "search-window") {
      (values as Partial<SearchWindowArgs>).materializePreserveInterleave = true;
      continue;
    }
    if (key === "--materialize-reroute-draft" && commandName === "search-window") {
      (values as Partial<SearchWindowArgs>).materializeRerouteDraft = true;
      continue;
    }
    if (key === "--same-floor-only" && commandName === "scan-window-boundaries") {
      (values as Partial<ScanWindowBoundariesArgs>).sameFloorOnly = true;
      continue;
    }
    if (key === "--require-prefix-on-selected-floor" && commandName === "scan-window-boundaries") {
      (values as Partial<ScanWindowBoundariesArgs>).requirePrefixOnSelectedFloor = true;
      continue;
    }
    const value = args[i + 1];
    if (!value) {
      throw new Error(`Missing value for ${key}`);
    }
    if (key === "--window-ir") {
      values.windowIr = value;
    } else if (key === "--replay") {
      values.replay = value;
    } else if (key === "--out") {
      values.out = value;
    } else if (key === "--region") {
      values.region = value;
    } else if (key === "--floor" || key === "--floors") {
      values.floors = value.split(",").map(entry => entry.trim()).filter(Boolean);
    } else if (key === "--start-action") {
      values.startAction = parseRequiredInt(value, key);
    } else if (key === "--end-action") {
      values.endAction = parseRequiredInt(value, key);
    } else if (key === "--action-set") {
      values.actionSet = value.split(",").map(entry => parseRequiredInt(entry.trim(), key));
    } else if (key === "--min-actions" && commandName === "scan-window-boundaries") {
      (values as Partial<ScanWindowBoundariesArgs>).minActions = parseRequiredInt(value, key);
    } else if (key === "--max-actions" && (commandName === "search-window" || commandName === "scan-window-boundaries")) {
      (values as Partial<SearchWindowArgs>).maxActions = parseRequiredInt(value, key);
    } else if (key === "--skip-windows" && commandName === "scan-window-boundaries") {
      (values as Partial<ScanWindowBoundariesArgs>).skipWindows = parseRequiredInt(value, key);
    } else if (key === "--max-windows" && commandName === "scan-window-boundaries") {
      (values as Partial<ScanWindowBoundariesArgs>).maxWindows = parseRequiredInt(value, key);
    } else if (key === "--max-decoded-actions" && commandName === "scan-window-boundaries") {
      (values as Partial<ScanWindowBoundariesArgs>).maxDecodedActions = parseRequiredInt(value, key);
    } else if (key === "--max-decoded-unselected" && commandName === "scan-window-boundaries") {
      (values as Partial<ScanWindowBoundariesArgs>).maxDecodedUnselected = parseRequiredInt(value, key);
    } else if (key === "--max-decoded-control" && commandName === "scan-window-boundaries") {
      (values as Partial<ScanWindowBoundariesArgs>).maxDecodedControl = parseRequiredInt(value, key);
    } else if (key === "--max-decoded-direct-move" && commandName === "scan-window-boundaries") {
      (values as Partial<ScanWindowBoundariesArgs>).maxDecodedDirectMove = parseRequiredInt(value, key);
    } else if (key === "--project" && (commandName === "search-window" || commandName === "scan-window-boundaries")) {
      (values as Partial<SearchWindowArgs>).project = value;
    } else if (key === "--decoded-route" && (commandName === "search-window" || commandName === "scan-window-boundaries")) {
      (values as Partial<SearchWindowArgs>).decodedRoute = value;
    } else if (key === "--spliced-decoded-out" && commandName === "search-window") {
      (values as Partial<SearchWindowArgs>).splicedDecodedOut = value;
    } else if (key === "--materialized-replay" && commandName === "search-window") {
      (values as Partial<SearchWindowArgs>).materializedReplay = value;
    } else if (key === "--model" && (commandName === "search-window" || commandName === "scan-window-boundaries")) {
      if (value !== "baseline-delta-v0" && value !== "formula-damage-v0") {
        throw new Error(`Invalid --model ${value}`);
      }
      (values as Partial<SearchWindowArgs>).model = value;
    } else if (key === "--objective" && (commandName === "search-window" || commandName === "scan-window-boundaries")) {
      if (value !== "score" && value !== "min-hp") {
        throw new Error(`Invalid --objective ${value}`);
      }
      (values as Partial<SearchWindowArgs>).objective = value;
    } else if (key === "--order" && commandName === "search-window") {
      (values as Partial<SearchWindowArgs>).order = parseOrderSelector(value);
    } else if (key === "--side-effects" && (commandName === "search-window" || commandName === "scan-window-boundaries")) {
      if (value !== "boundary" && value !== "strict" && value !== "attributed-v0") {
        throw new Error(`Invalid --side-effects ${value}`);
      }
      (values as Partial<SearchWindowArgs>).sideEffects = value;
    } else {
      throw new Error(`Unknown argument ${key}`);
    }
    i += 1;
  }

  if (!values.windowIr || !values.replay || !values.out) {
    printUsage();
    throw new Error(`${commandName} requires --window-ir, --replay, and --out`);
  }
  return values as T;
}

function parseRequiredInt(value: string, key: string): number {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) {
    throw new Error(`Invalid integer for ${key}: ${value}`);
  }
  return parsed;
}

function parseActionSelector(value: string): number[] {
  const selected = new Set<number>();
  for (const part of value.split(",").map(entry => entry.trim()).filter(Boolean)) {
    const range = /^(\d+)-(\d+)$/.exec(part);
    if (range) {
      const start = Number.parseInt(range[1] ?? "", 10);
      const end = Number.parseInt(range[2] ?? "", 10);
      if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) {
        throw new Error(`Invalid action range ${part}`);
      }
      for (let actionIndex = start; actionIndex <= end; actionIndex += 1) {
        selected.add(actionIndex);
      }
      continue;
    }
    const actionIndex = Number.parseInt(part, 10);
    if (!Number.isFinite(actionIndex)) {
      throw new Error(`Invalid action index ${part}`);
    }
    selected.add(actionIndex);
  }
  return [...selected].sort((left, right) => left - right);
}

function parseOrderSelector(value: string): number[] {
  const order = value.split(",")
    .map(entry => entry.trim())
    .filter(Boolean)
    .map(entry => {
      const parsed = Number.parseInt(entry, 10);
      if (!Number.isFinite(parsed)) {
        throw new Error(`Invalid action index in --order: ${entry}`);
      }
      return parsed;
    });
  if (order.length === 0) {
    throw new Error("--order must contain at least one action index");
  }
  return order;
}

function parseTraceRouteArgs(args: string[]): TraceRouteArgs {
  const values: Partial<TraceRouteArgs> = {};
  for (let i = 0; i < args.length; i += 1) {
    const key = args[i];
    const value = args[i + 1];
    if (!value) {
      throw new Error(`Missing value for ${key}`);
    }
    if (key === "--project") {
      values.project = value;
    } else if (key === "--decoded-route") {
      values.decodedRoute = value;
    } else if (key === "--out") {
      values.out = value;
    } else {
      throw new Error(`Unknown argument ${key}`);
    }
    i += 1;
  }

  if (!values.project || !values.decodedRoute || !values.out) {
    printUsage();
    throw new Error("trace-route requires --project, --decoded-route, and --out");
  }
  return values as TraceRouteArgs;
}

function parseDecodeRouteArgs(args: string[]): DecodeRouteArgs {
  const values: Partial<DecodeRouteArgs> = {};
  for (let i = 0; i < args.length; i += 1) {
    const key = args[i];
    const value = args[i + 1];
    if (!value) {
      throw new Error(`Missing value for ${key}`);
    }
    if (key === "--route") {
      values.route = value;
    } else if (key === "--project") {
      values.project = value;
    } else if (key === "--out") {
      values.out = value;
    } else {
      throw new Error(`Unknown argument ${key}`);
    }
    i += 1;
  }

  if (!values.route || !values.out) {
    printUsage();
    throw new Error("decode-route requires --route and --out");
  }
  return values as DecodeRouteArgs;
}

function parseConvertArgs(args: string[]): ConvertArgs {
  const values: Partial<ConvertArgs> = {};
  for (let i = 0; i < args.length; i += 1) {
    const key = args[i];
    const value = args[i + 1];
    if (!value) {
      throw new Error(`Missing value for ${key}`);
    }
    if (key === "--project") {
      values.project = value;
    } else if (key === "--difficulty") {
      values.difficulty = value;
    } else if (key === "--out") {
      values.out = value;
    } else {
      throw new Error(`Unknown argument ${key}`);
    }
    i += 1;
  }

  if (!values.project || !values.difficulty || !values.out) {
    printUsage();
    throw new Error("convert requires --project, --difficulty, and --out");
  }

  return values as ConvertArgs;
}

function printUsage(): void {
  console.error("Usage:");
  console.error("  h5mota-adapter convert --project <raw-root> --difficulty Easy|Normal|Hard --out <ir.json>");
  console.error("  h5mota-adapter decode-route --route <file.h5route> [--project <raw-root>] --out <route.json>");
  console.error("  h5mota-adapter trace-route --project <raw-root> --decoded-route <route.json> --out <trace.json>");
  console.error("  h5mota-adapter replay-route --project <raw-root> --decoded-route <route.json> --out <replay.json> [--debug-actions <idx[,start-end]>]");
  console.error("  h5mota-adapter score-replay --replay <replay.json> --out <score.json>");
  console.error("  h5mota-adapter extract-window-ir --replay <replay.json> --out <window-ir.json>");
  console.error("  h5mota-adapter evaluate-window --window-ir <window-ir.json> --replay <replay.json> --out <report.json> [--region <id>] [--floor <floor[,floor]>] [--start-action <idx>] [--end-action <idx>] [--action-set <idx,idx,...>] [--optimizable-only]");
  console.error("  h5mota-adapter search-window --window-ir <window-ir.json> --replay <replay.json> --out <report.json> [--region <id>] [--floor <floor[,floor]>] [--start-action <idx>] [--end-action <idx>] [--action-set <idx,idx,...>] [--optimizable-only] [--max-actions <n>] [--model baseline-delta-v0|formula-damage-v0] [--objective score|min-hp] [--side-effects boundary|strict|attributed-v0] [--order <idx,idx,...>] [--project <raw-root>] [--decoded-route <route.json>] [--spliced-decoded-out <route.json>] [--materialized-replay <replay.json>] [--allow-open-splice] [--materialize-preserve-interleave] [--materialize-reroute-draft]");
  console.error("  h5mota-adapter scan-window-boundaries --window-ir <window-ir.json> --replay <replay.json> --out <report.json> [--region <id>] [--floor <floor[,floor]>] [--start-action <idx>] [--end-action <idx>] [--optimizable-only] [--min-actions <n>] [--max-actions <n>] [--skip-windows <n>] [--max-windows <n>] [--model baseline-delta-v0|formula-damage-v0] [--objective score|min-hp] [--side-effects boundary|strict|attributed-v0] [--project <raw-root>] [--decoded-route <route.json>] [--max-decoded-actions <n>] [--max-decoded-unselected <n>] [--max-decoded-control <n>] [--max-decoded-direct-move <n>] [--same-floor-only] [--require-prefix-on-selected-floor]");
  console.error("  h5mota-adapter derive-closure-windows --scan <scan-report.json> --window-ir <window-ir.json> --out <report.json> [--max-suggestions <n>] [--context-actions <n>] [--include-context-actions-in-set] [--combine-windows <n>] [--max-combined-actions <n>]");
  console.error("  h5mota-adapter evaluate-closure-windows --closure-windows <closure-windows.json> --replay <replay.json> --out <report.json> [--project <raw-root>] [--decoded-route <route.json>] [--max-windows <n>] [--max-actions <n>] [--model baseline-delta-v0|formula-damage-v0] [--objective score|min-hp] [--side-effects boundary|strict|attributed-v0] [--use-range]");
  console.error("  h5mota-adapter rank-closure-queue --closure-eval <closure-eval.json> --out <report.json> [--max-items <n>]");
  console.error("  h5mota-adapter expand-restricted-queue --queue <restricted-queue.json> --window-ir <window-ir.json> --replay <replay.json> --out <report.json> [--project <raw-root>] [--decoded-route <route.json>] [--max-queue-items <n>] [--max-added-actions <n>] [--context-actions <n>] [--max-actions <n>] [--model baseline-delta-v0|formula-damage-v0] [--objective score|min-hp] [--side-effects boundary|strict|attributed-v0]");
  console.error("  h5mota-adapter restricted-beam-queue --queue <restricted-queue.json> --window-ir <window-ir.json> --replay <replay.json> --out <report.json> [--project <raw-root>] [--decoded-route <route.json>] [--max-queue-items <n>] [--beam-width <n>] [--max-depth <n>] [--context-actions <n>] [--max-actions <n>] [--model baseline-delta-v0|formula-damage-v0] [--objective score|min-hp] [--side-effects boundary|strict|attributed-v0]");
  console.error("  h5mota-adapter runtime-probe --url <runtime-url> --decoded-route <route.json> --end-action <idx> --out <probe.json> [--difficulty <hard>] [--seed <n>] [--timeout-ms <ms>] [--keep-open]");
  console.error("  h5mota-adapter runtime-trace --url <runtime-url> --decoded-route <route.json> --out <trace.json> [--start-action <idx>] [--end-action <idx>] [--checkpoint-in <checkpoint.json>] [--checkpoint-out <checkpoint.json>] [--difficulty <hard>] [--seed <n>] [--timeout-ms <ms>] [--include-flags] [--keep-open]");
  console.error("  h5mota-adapter floor-topology --project <raw-root> --floor <floorId> --out <report.json> [--start-x <n>] [--start-y <n>] [--max-depth <n>] [--max-masks <n>]");
  console.error("  h5mota-adapter floor-resources --project <raw-root> --floor <floorId> --start-x <n> --start-y <n> --out <report.json> [--max-depth <n>] [--max-masks <n>] [--prefix-depth <n>]");
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
