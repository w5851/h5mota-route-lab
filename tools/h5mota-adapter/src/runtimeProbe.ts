import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import type { DecodedH5Route } from "./route.js";

export interface RuntimeProbeOptions {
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

export interface RuntimeTraceOptions {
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

export interface RuntimeProbeReport {
  source: string;
  url: string;
  towerId: string;
  hard?: string;
  seed?: number;
  probe: {
    endAction: number;
    actionCount: number;
    timeoutMs: number;
    session: string;
  };
  official: unknown;
}

export interface RuntimeTraceReport {
  source: string;
  url: string;
  towerId: string;
  hard?: string;
  seed?: number;
  trace: {
    startAction: number;
    endAction: number;
    actionCount: number;
    routeLength: number;
    timeoutMs: number;
    session: string;
    boundaryCount: number;
    checkpointIn?: string;
    checkpointOut?: string;
  };
  official: unknown;
}

interface RuntimeCheckpoint {
  source?: string;
  towerId?: string;
  hard?: string;
  seed?: number;
  nextActionIndex: number;
  capturedAtActionIndex: number;
  reason: string;
  data: unknown;
  state: unknown;
}

interface PlaywrightRunResult {
  stdout: string;
  stderr: string;
  code: number | null;
}

export async function runtimeProbeAndWrite(options: RuntimeProbeOptions): Promise<RuntimeProbeReport> {
  const report = await runtimeProbeRoute(options);
  await mkdir(dirname(options.out), { recursive: true });
  await writeFile(options.out, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  return report;
}

export async function runtimeTraceAndWrite(options: RuntimeTraceOptions): Promise<RuntimeTraceReport> {
  const report = await runtimeTraceRoute(options);
  await mkdir(dirname(options.out), { recursive: true });
  await writeFile(options.out, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  if (options.checkpointOut) {
    const checkpoint = extractCheckpoint(report.official);
    if (!checkpoint) {
      throw new Error("runtime trace did not produce a checkpoint");
    }
    await mkdir(dirname(options.checkpointOut), { recursive: true });
    await writeFile(options.checkpointOut, `${JSON.stringify(checkpoint, null, 2)}\n`, "utf8");
  }
  return report;
}

export async function runtimeProbeRoute(options: RuntimeProbeOptions): Promise<RuntimeProbeReport> {
  const route = JSON.parse(await readFile(options.decodedRoute, "utf8")) as DecodedH5Route;
  const hard = options.difficulty ?? route.hard;
  const seed = options.seed ?? route.seed;
  const timeoutMs = options.timeoutMs ?? 30_000;

  if (!hard) {
    throw new Error("runtime-probe requires route hard metadata or --difficulty");
  }
  if (seed === undefined) {
    throw new Error("runtime-probe requires route seed metadata or --seed");
  }
  if (!Number.isInteger(options.endAction) || options.endAction < 0 || options.endAction >= route.actions.length) {
    throw new Error(`--end-action must be in [0, ${route.actions.length - 1}]`);
  }

  const actions = route.actions.slice(0, options.endAction + 1);
  const session = options.session ?? `h5mota-route-lab-${process.pid}-${Date.now()}`;
  const tempDir = join(findWorkspaceRoot(), "target", "runtime-probe");
  await mkdir(tempDir, { recursive: true });
  const tempBase = `${sanitizeFilePart(session)}-${options.endAction}`;
  const probeScript = join(tempDir, `${tempBase}.probe.js`);
  const inputScript = join(tempDir, `${tempBase}.input.js`);
  await writeFile(probeScript, browserProbeScript(), "utf8");
  await writeFile(inputScript, `window.__h5motaRuntimeProbeInput = ${JSON.stringify({
    url: options.url,
    hard,
    seed,
    actions,
    endAction: options.endAction,
    timeoutMs
  })};\n`, "utf8");
  const code = buildRunCode({
    url: options.url,
    probeScript,
    inputScript
  });

  await runPlaywright([`-s=${session}`, "close", "--json"], { allowFailure: true });
  await runPlaywright([`-s=${session}`, "open", options.url, "--json"]);
  const run = await runPlaywright([`-s=${session}`, "run-code", code, "--json"]);
  if (!options.keepOpen) {
    await runPlaywright([`-s=${session}`, "close", "--json"], { allowFailure: true });
  }

  const official = parseRunCodeResult(run.stdout);
  const report: RuntimeProbeReport = {
    source: options.decodedRoute,
    url: options.url,
    towerId: route.name,
    probe: {
      endAction: options.endAction,
      actionCount: actions.length,
      timeoutMs,
      session
    },
    official
  };
  if (hard !== undefined) report.hard = hard;
  if (seed !== undefined) report.seed = seed;
  return report;
}

export async function runtimeTraceRoute(options: RuntimeTraceOptions): Promise<RuntimeTraceReport> {
  const route = JSON.parse(await readFile(options.decodedRoute, "utf8")) as DecodedH5Route;
  const hard = options.difficulty ?? route.hard;
  const seed = options.seed ?? route.seed;
  const timeoutMs = options.timeoutMs ?? 60_000;
  const endAction = options.endAction ?? route.actions.length - 1;
  const checkpoint = options.checkpointIn
    ? await readRuntimeCheckpoint(options.checkpointIn)
    : undefined;
  const startAction = options.startAction ?? checkpoint?.nextActionIndex ?? 0;

  if (!hard) {
    throw new Error("runtime-trace requires route hard metadata or --difficulty");
  }
  if (seed === undefined) {
    throw new Error("runtime-trace requires route seed metadata or --seed");
  }
  if (!Number.isInteger(startAction) || startAction < 0 || startAction >= route.actions.length) {
    throw new Error(`--start-action must be in [0, ${route.actions.length - 1}]`);
  }
  if (!Number.isInteger(endAction) || endAction < startAction || endAction >= route.actions.length) {
    throw new Error(`--end-action must be in [${startAction}, ${route.actions.length - 1}]`);
  }
  if (checkpoint) {
    if (checkpoint.towerId && checkpoint.towerId !== route.name) {
      throw new Error(`checkpoint towerId ${checkpoint.towerId} does not match route ${route.name}`);
    }
    if (checkpoint.hard && checkpoint.hard !== hard) {
      throw new Error(`checkpoint hard ${checkpoint.hard} does not match route hard ${hard}`);
    }
    if (checkpoint.seed !== undefined && checkpoint.seed !== seed) {
      throw new Error(`checkpoint seed ${checkpoint.seed} does not match route seed ${seed}`);
    }
    if (!Number.isInteger(checkpoint.nextActionIndex) || checkpoint.nextActionIndex < 0 || checkpoint.nextActionIndex > endAction + 1) {
      throw new Error(`checkpoint nextActionIndex ${checkpoint.nextActionIndex} is outside this trace range`);
    }
    if (startAction < checkpoint.nextActionIndex) {
      throw new Error(`--start-action ${startAction} is before checkpoint nextActionIndex ${checkpoint.nextActionIndex}`);
    }
  }

  const actions = route.actions.slice(0, endAction + 1);
  const session = options.session ?? `h5mota-route-lab-${process.pid}-${Date.now()}`;
  const tempDir = join(findWorkspaceRoot(), "target", "runtime-probe");
  await mkdir(tempDir, { recursive: true });
  const tempBase = `${sanitizeFilePart(session)}-${startAction}-${endAction}`;
  const probeScript = join(tempDir, `${tempBase}.probe.js`);
  const inputScript = join(tempDir, `${tempBase}.input.js`);
  await writeFile(probeScript, browserProbeScript(), "utf8");
  await writeFile(inputScript, `window.__h5motaRuntimeProbeInput = ${JSON.stringify({
    url: options.url,
    hard,
    seed,
    actions,
    startAction,
    endAction,
    timeoutMs,
    includeFlags: options.includeFlags === true,
    checkpoint,
    captureCheckpoint: options.checkpointOut !== undefined
  })};\n`, "utf8");
  const code = buildRunCode({
    url: options.url,
    probeScript,
    inputScript,
    functionName: "__h5motaRuntimeTrace"
  });

  await runPlaywright([`-s=${session}`, "close", "--json"], { allowFailure: true });
  await runPlaywright([`-s=${session}`, "open", options.url, "--json"]);
  const run = await runPlaywright([`-s=${session}`, "run-code", code, "--json"]);
  if (!options.keepOpen) {
    await runPlaywright([`-s=${session}`, "close", "--json"], { allowFailure: true });
  }

  const official = parseRunCodeResult(run.stdout) as { boundaries?: unknown[] };
  const report: RuntimeTraceReport = {
    source: options.decodedRoute,
    url: options.url,
    towerId: route.name,
    trace: {
      startAction,
      endAction,
      actionCount: actions.length,
      routeLength: route.actions.length,
      timeoutMs,
      session,
      boundaryCount: Array.isArray(official.boundaries) ? official.boundaries.length : 0,
      ...(options.checkpointIn !== undefined ? { checkpointIn: options.checkpointIn } : {}),
      ...(options.checkpointOut !== undefined ? { checkpointOut: options.checkpointOut } : {})
    },
    official
  };
  if (hard !== undefined) report.hard = hard;
  if (seed !== undefined) report.seed = seed;
  return report;
}

async function readRuntimeCheckpoint(path: string): Promise<RuntimeCheckpoint> {
  const parsed = JSON.parse(await readFile(path, "utf8")) as unknown;
  const checkpoint = extractCheckpoint(parsed);
  if (!checkpoint) {
    throw new Error(`Cannot find a runtime checkpoint in ${path}`);
  }
  return checkpoint;
}

function extractCheckpoint(value: unknown): RuntimeCheckpoint | undefined {
  if (!isRecord(value)) return undefined;
  const direct = value.checkpoint;
  if (isRuntimeCheckpoint(direct)) return direct;
  const official = value.official;
  if (isRecord(official) && isRuntimeCheckpoint(official.checkpoint)) return official.checkpoint;
  if (isRuntimeCheckpoint(value)) return value;
  return undefined;
}

function isRuntimeCheckpoint(value: unknown): value is RuntimeCheckpoint {
  return isRecord(value)
    && Number.isInteger(value.nextActionIndex)
    && Number.isInteger(value.capturedAtActionIndex)
    && typeof value.reason === "string"
    && value.data !== undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function buildRunCode(input: {
  url: string;
  probeScript: string;
  inputScript: string;
  functionName?: "__h5motaRuntimeProbe" | "__h5motaRuntimeTrace";
}): string {
  const functionName = input.functionName ?? "__h5motaRuntimeProbe";
  return [
    "(async page => {",
    `await page.goto(${JSON.stringify(input.url)});`,
    "await page.waitForFunction(() => window.core && window.core.firstData && window.core.events);",
    `await page.addScriptTag({ path: ${JSON.stringify(input.probeScript)} });`,
    `await page.addScriptTag({ path: ${JSON.stringify(input.inputScript)} });`,
    `return await page.evaluate(async () => window.${functionName}(window.__h5motaRuntimeProbeInput));`,
    "})"
  ].join(" ");
}

function browserProbeScript(): string {
  return `(() => {
  const installReplayErrorHook = core => {
    window.__h5motaProbeReplayError = null;
    const oldReplayError = core.control && core.control._replay_error;
    if (!oldReplayError || oldReplayError.__routeLabWrapped) return;
    const wrapped = function(action, callback) {
      const replay = core.status && core.status.replay;
      const remaining = replay && replay.toReplay ? replay.toReplay.length : null;
      window.__h5motaProbeReplayError = {
        action,
        remaining,
        previousActions: replay && replay.totalList && remaining != null
          ? replay.totalList.slice(Math.max(0, replay.totalList.length - remaining - 12), Math.max(0, replay.totalList.length - remaining))
          : [],
        nextActions: replay && replay.toReplay ? replay.toReplay.slice(0, 12) : [],
        route: core.status && core.status.route ? core.status.route.slice() : [],
        floorId: core.status && core.status.floorId,
        loc: core.status && core.status.hero ? { ...core.status.hero.loc } : null,
        hp: core.status && core.status.hero ? core.status.hero.hp : null
      };
      return oldReplayError.call(this, action, callback);
    };
    wrapped.__routeLabWrapped = true;
    core.control._replay_error = wrapped;
  };

  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

  const selectedFlags = (flags, includeFlags) => {
    if (includeFlags) return { ...(flags || {}) };
    const keep = [
      "hard", "hardName", "autoGem", "autoEnemy", "gemCount", "keyCount", "doorCount",
      "hatred", "debuff1", "debuff2", "ontoZone", "onZone", "cannotMoveDirectly"
    ];
    const out = {};
    for (const key of keep) {
      if (flags && flags[key] !== undefined) out[key] = flags[key];
    }
    return out;
  };

  const makeSnapshot = (core, options = {}) => {
    const status = core.status || {};
    const hero = status.hero || {};
    const replay = status.replay || {};
    const itemGroups = hero.items || {};
    const compact = obj => Object.fromEntries(
      Object.entries(obj || {}).filter(([, value]) => value !== 0 && value !== undefined && value !== null)
    );
    const getStatus = name => {
      try {
        return core.getStatus(name);
      } catch {
        return hero[name];
      }
    };
    return {
      hp: hero.hp,
      atk: getStatus("atk"),
      def: getStatus("def"),
      mdef: getStatus("mdef"),
      money: getStatus("money"),
      exp: getStatus("exp"),
      lv: hero.lv,
      mana: hero.mana,
      floorId: status.floorId,
      loc: hero.loc ? { ...hero.loc } : null,
      items: {
        constants: compact(itemGroups.constants),
        tools: compact(itemGroups.tools),
        equips: compact(itemGroups.equips)
      },
      equipment: Array.isArray(hero.equipment) ? hero.equipment.slice() : hero.equipment,
      flags: selectedFlags(hero.flags, options.includeFlags === true),
      replay: {
        remaining: replay.toReplay ? replay.toReplay.length : null,
        steps: replay.steps,
        replaying: typeof core.isReplaying === "function" ? core.isReplaying() : null,
        failed: replay.failed,
        pausing: replay.pausing,
        animate: replay.animate
      },
      routeLen: status.route ? status.route.length : null,
      lastRoute: status.route ? status.route.slice(-16) : [],
      nextReplay: replay.toReplay ? replay.toReplay.slice(0, 16) : [],
      eventId: status.event && status.event.id ? status.event.id : null
    };
  };

  const makeCheckpoint = (core, probe, consumed, reason) => {
    return {
      source: probe.url,
      towerId: core.firstData && core.firstData.name,
      hard: probe.hard,
      seed: probe.seed,
      nextActionIndex: consumed,
      capturedAtActionIndex: consumed - 1,
      reason,
      state: makeSnapshot(core, { includeFlags: true }),
      data: core.saveData()
    };
  };

  const startRuntimeReplay = async (core, probe) => {
    if (!probe.checkpoint) {
      core.startGame(probe.hard, probe.seed, probe.actions);
      return {
        resumed: false,
        nextActionIndex: 0,
        remaining: probe.actions.length
      };
    }

    const nextActionIndex = probe.checkpoint.nextActionIndex;
    const remaining = probe.actions.slice(nextActionIndex);
    await new Promise(resolve => {
      core.loadData(probe.checkpoint.data, function () {
        core.removeFlag('__fromLoad__');
        if (remaining.length > 0) core.startReplay(remaining);
        resolve();
      });
    });
    return {
      resumed: true,
      nextActionIndex,
      remaining: remaining.length
    };
  };

  window.__h5motaRuntimeProbe = async function(probe) {
    const core = window.core;
    installReplayErrorHook(core);

    core.startGame(probe.hard, probe.seed, probe.actions);
    const started = Date.now();
    let iterations = 0;
    while (Date.now() - started < probe.timeoutMs) {
      iterations += 1;
      const replay = core.status && core.status.replay;
      if (typeof core.isPlaying === "function" && typeof core.isReplaying === "function" && core.isPlaying() && core.isReplaying() && replay) {
        replay.speed = 24;
      }
      await sleep(5);
      const currentReplay = core.status && core.status.replay;
      if (currentReplay && currentReplay.pausing && !currentReplay.failed && !(core.status.event && core.status.event.id) && !core.isMoving() && !currentReplay.animate) {
        core.resumeReplay();
      }
      if (currentReplay && currentReplay.failed) break;
      if (currentReplay && currentReplay.toReplay && currentReplay.toReplay.length === 0 && !core.isMoving() && !currentReplay.animate) {
        break;
      }
    }

    return {
      probe: {
        hard: probe.hard,
        seed: probe.seed,
        endAction: probe.endAction,
        actionCount: probe.actions.length,
        elapsedMs: Date.now() - started,
        iterations,
        timedOut: Date.now() - started >= probe.timeoutMs
      },
      replayError: window.__h5motaProbeReplayError,
      state: makeSnapshot(core, { includeFlags: true })
    };
  };

  window.__h5motaRuntimeTrace = async function(probe) {
    const core = window.core;
    installReplayErrorHook(core);
    const boundaries = [];
    let lastConsumed = 0;
    let capturedCheckpoint = null;

    const recordConsumed = reason => {
      const replay = core.status && core.status.replay;
      if (!replay || !replay.toReplay) return;
      const total = replay.totalList ? replay.totalList.length : probe.actions.length;
      const consumed = total - replay.toReplay.length;
      if (!Number.isFinite(consumed) || consumed <= lastConsumed) return;
      const state = makeSnapshot(core, { includeFlags: probe.includeFlags === true });
      const coalesced = consumed - lastConsumed > 1;
      for (let actionIndex = lastConsumed; actionIndex < consumed; actionIndex += 1) {
        if (actionIndex >= probe.startAction && actionIndex <= probe.endAction) {
          boundaries.push({
            actionIndex,
            action: probe.actions[actionIndex],
            reason,
            coalesced,
            consumed,
            state
          });
        }
      }
      if (probe.captureCheckpoint && !capturedCheckpoint && consumed >= probe.actions.length) {
        capturedCheckpoint = makeCheckpoint(core, probe, consumed, reason);
      }
      lastConsumed = consumed;
    };

    const oldCoreReplay = core.replay;
    if (typeof oldCoreReplay === "function") {
      core.replay = function(...args) {
        recordConsumed("beforeCoreReplay");
        return oldCoreReplay.apply(this, args);
      };
    }
    const oldControlReplay = core.control && core.control.replay;
    if (typeof oldControlReplay === "function") {
      core.control.replay = function(...args) {
        recordConsumed("beforeControlReplay");
        return oldControlReplay.apply(this, args);
      };
    }

    const startInfo = await startRuntimeReplay(core, probe);
    lastConsumed = startInfo.nextActionIndex;
    const started = Date.now();
    let iterations = 0;
    while (Date.now() - started < probe.timeoutMs) {
      iterations += 1;
      const replay = core.status && core.status.replay;
      if (typeof core.isPlaying === "function" && typeof core.isReplaying === "function" && core.isPlaying() && core.isReplaying() && replay) {
        replay.speed = 24;
      }
      await sleep(5);
      recordConsumed("poll");
      const currentReplay = core.status && core.status.replay;
      if (currentReplay && currentReplay.pausing && !currentReplay.failed && !(core.status.event && core.status.event.id) && !core.isMoving() && !currentReplay.animate) {
        core.resumeReplay();
      }
      if (currentReplay && currentReplay.failed) break;
      if (currentReplay && currentReplay.toReplay && currentReplay.toReplay.length === 0 && !core.isMoving() && !currentReplay.animate) {
        break;
      }
    }
    recordConsumed("final");

    return {
      probe: {
        hard: probe.hard,
        seed: probe.seed,
        startAction: probe.startAction,
        endAction: probe.endAction,
        actionCount: probe.actions.length,
        resume: startInfo,
        elapsedMs: Date.now() - started,
        iterations,
        timedOut: Date.now() - started >= probe.timeoutMs
      },
      replayError: window.__h5motaProbeReplayError,
      boundaries,
      checkpoint: capturedCheckpoint,
      finalState: makeSnapshot(core, { includeFlags: probe.includeFlags === true })
    };
  };
})();`;
}

async function runPlaywright(args: string[], options: { allowFailure?: boolean } = {}): Promise<PlaywrightRunResult> {
  const invocation = playwrightInvocation(args);
  const command = invocation.command;
  const fullArgs = invocation.args;
  const result = await spawnCollect(command, fullArgs);
  if (!options.allowFailure && result.code !== 0) {
    const details = [result.stderr.trim(), result.stdout.trim()].filter(Boolean).join("\n");
    throw new Error(`playwright-cli failed with exit code ${result.code}${details ? `\n${details}` : ""}`);
  }
  return result;
}

function playwrightInvocation(args: string[]): { command: string; args: string[] } {
  const npxArgs = ["--yes", "--package", "@playwright/cli", "playwright-cli", ...args];
  if (process.platform !== "win32") {
    return { command: "npx", args: npxArgs };
  }
  const npxCli = join(dirname(process.execPath), "node_modules", "npm", "bin", "npx-cli.js");
  return {
    command: process.execPath,
    args: [npxCli, ...npxArgs]
  };
}

function spawnCollect(command: string, args: string[]): Promise<PlaywrightRunResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      windowsHide: true
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", chunk => {
      stdout += chunk;
    });
    child.stderr.on("data", chunk => {
      stderr += chunk;
    });
    child.on("error", reject);
    child.on("close", code => {
      resolve({ stdout, stderr, code });
    });
  });
}

function parseRunCodeResult(stdout: string): unknown {
  let outer: { isError?: boolean; error?: string; result?: unknown };
  try {
    outer = JSON.parse(stdout) as { isError?: boolean; error?: string; result?: unknown };
  } catch (error) {
    const prefix = stdout.length > 2000 ? `${stdout.slice(0, 2000)}...` : stdout;
    throw new Error(`Cannot parse playwright-cli JSON output: ${error instanceof Error ? error.message : String(error)}\n${prefix}`);
  }
  if (outer.isError) {
    throw new Error(outer.error ?? "playwright-cli returned an unknown error");
  }
  if (typeof outer.result !== "string") return outer.result;
  try {
    return JSON.parse(outer.result) as unknown;
  } catch {
    return outer.result;
  }
}

function findWorkspaceRoot(start = process.cwd()): string {
  let current = resolve(start);
  for (;;) {
    if (existsSync(join(current, "Cargo.toml")) && existsSync(join(current, "tools", "h5mota-adapter"))) {
      return current;
    }
    const parent = dirname(current);
    if (parent === current) return resolve(start);
    current = parent;
  }
}

function sanitizeFilePart(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]/g, "_");
}
