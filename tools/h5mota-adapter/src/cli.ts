#!/usr/bin/env node

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { convertAndWrite, parseDifficulty } from "./index.js";
import { decodeRouteAndWrite } from "./route.js";
import { replayRouteAndWrite } from "./replay.js";
import { runtimeProbeAndWrite, runtimeTraceAndWrite } from "./runtimeProbe.js";
import { traceRouteAndWrite } from "./trace.js";
import { extractWindowIrAndWrite } from "./windowIr.js";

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
  if (command === "runtime-probe") {
    await runRuntimeProbe(args);
    return;
  }
  if (command === "runtime-trace") {
    await runRuntimeTrace(args);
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
  console.error("  h5mota-adapter runtime-probe --url <runtime-url> --decoded-route <route.json> --end-action <idx> --out <probe.json> [--difficulty <hard>] [--seed <n>] [--timeout-ms <ms>] [--keep-open]");
  console.error("  h5mota-adapter runtime-trace --url <runtime-url> --decoded-route <route.json> --out <trace.json> [--start-action <idx>] [--end-action <idx>] [--checkpoint-in <checkpoint.json>] [--checkpoint-out <checkpoint.json>] [--difficulty <hard>] [--seed <n>] [--timeout-ms <ms>] [--include-flags] [--keep-open]");
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
