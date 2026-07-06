import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { ReplayDebugState } from "./replay.js";

interface ReplaySnapshot {
  actionIndex: number;
  action: string;
  kind: string;
  phase: "before" | "after";
  position: {
    floorId: string;
    x: number;
    y: number;
    direction: string;
    floorTitle?: string;
  };
  tile?: {
    cls?: string;
    id?: string;
    displayName?: string;
  };
  effect?: Record<string, unknown>;
  state: ReplayState;
}

interface ReplayState {
  base: Record<string, number>;
  real: Record<string, number>;
  items: Record<string, number>;
  equipment: Record<string, string>;
  flags?: Record<string, number | string | boolean>;
  counters?: ReplayDebugState["counters"];
}

interface ReplayForWindowEval {
  source: string;
  towerId: string;
  hard?: string;
  seed?: number;
  summary: {
    routeLength: number;
    terminalScoreEstimate: number;
  };
  debug?: {
    snapshots?: ReplaySnapshot[];
    boundaries?: ReplayBoundarySnapshot[];
  };
}

interface ReplayBoundarySnapshot {
  actionIndex: number;
  action: string;
  position: ReplaySnapshot["position"];
  state: ReplayState;
}

interface WindowIrAction {
  id: string;
  actionIndex: number;
  routeAction: string;
  eventKind: string;
  effectKind?: string;
  region: string;
  floorId: string;
  floorTitle?: string;
  x: number;
  y: number;
  direction: string;
  tile?: ReplaySnapshot["tile"];
  enemyId?: string;
  enemyName?: string;
  itemId?: string;
  doorId?: string;
  damage?: number;
  hpBefore?: number;
  hpAfter?: number;
  moneyReward?: number;
  expReward?: number;
  optimizable: boolean;
  fixedReason?: string;
  stateAfter: {
    base: Record<string, number>;
    real: Record<string, number>;
    keyItems: Record<string, number>;
    equipment: Record<string, string>;
  };
}

interface WindowIrReport {
  source: string;
  towerId: string;
  hard?: string;
  seed?: number;
  baseline: {
    routeLength: number;
    score: number;
  };
  actions: WindowIrAction[];
}

export interface EvaluateWindowOptions {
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

export interface WindowEvalReport {
  source: {
    windowIr: string;
    replay: string;
  };
  towerId: string;
  hard?: string;
  seed?: number;
  selection: {
    region?: string;
    floors?: string[];
    startAction?: number;
    endAction?: number;
    actionSet?: number[];
    optimizableOnly: boolean;
  };
  baseline: {
    routeLength: number;
    score: number;
  };
  frozenPrefix?: {
    beforeActionIndex: number;
    routeAction: string;
    position: ReplaySnapshot["position"];
    state: ProjectedState;
    fullState?: ReplayDebugState;
  };
  window: {
    actionCount: number;
    optimizableCount: number;
    floors: Record<string, number>;
    effectKinds: Record<string, number>;
    baselineDelta: ResourceDelta;
    scoreContribution: number;
    yellowKeyChange: number;
    warnings: string[];
  };
  sequence: WindowEvalAction[];
}

interface ProjectedState {
  base: Record<string, number>;
  real: Record<string, number>;
  keyItems: Record<string, number>;
  equipment: Record<string, string>;
}

interface ResourceDelta {
  base: Record<string, number>;
  real: Record<string, number>;
  keyItems: Record<string, number>;
}

export interface WindowEvalAction {
  id: string;
  actionIndex: number;
  routeAction: string;
  effectKind: string;
  floorId: string;
  floorTitle?: string;
  x: number;
  y: number;
  direction: string;
  label: string;
  enemyId?: string;
  itemId?: string;
  doorId?: string;
  optimizable: boolean;
  fixedReason?: string;
  baseline: {
    damage?: number;
    hpBefore?: number;
    hpAfter?: number;
    moneyReward?: number;
    expReward?: number;
    delta: ResourceDelta;
    scoreContribution: number;
  };
  stateAfter: ProjectedState;
}

export async function evaluateWindowAndWrite(options: EvaluateWindowOptions): Promise<WindowEvalReport> {
  const report = await evaluateWindow(options);
  await mkdir(dirname(options.out), { recursive: true });
  await writeFile(options.out, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  return report;
}

export async function evaluateWindow(options: EvaluateWindowOptions): Promise<WindowEvalReport> {
  const windowIr = JSON.parse(await readFile(options.windowIr, "utf8")) as WindowIrReport;
  const replay = JSON.parse(await readFile(options.replay, "utf8")) as ReplayForWindowEval;
  const snapshots = replay.debug?.snapshots ?? [];
  const boundaries = replay.debug?.boundaries ?? [];
  if (snapshots.length === 0) {
    throw new Error("evaluate-window requires a replay generated with --debug-actions");
  }

  const beforeByAction = new Map<number, ReplaySnapshot>();
  for (const snapshot of snapshots) {
    if (snapshot.phase === "before" && !beforeByAction.has(snapshot.actionIndex)) {
      beforeByAction.set(snapshot.actionIndex, snapshot);
    }
  }

  const selected = windowIr.actions
    .filter(action => matchesSelection(action, options))
    .sort((left, right) => left.actionIndex - right.actionIndex || left.id.localeCompare(right.id));
  if (selected.length === 0) {
    throw new Error("evaluate-window selected no actions");
  }

  const sequence = selected.map(action => toWindowEvalAction(action, beforeByAction.get(action.actionIndex)));
  const first = sequence[0];
  if (!first) throw new Error("evaluate-window selected no actions");
  const prefixSnapshot = beforeByAction.get(first.actionIndex);
  const prefixBoundary = boundaryBeforeAction(boundaries, first.actionIndex);
  const warnings = buildWarnings(sequence, prefixSnapshot);
  const baselineDelta = sumDeltas(sequence.map(action => action.baseline.delta));

  const report: WindowEvalReport = {
    source: {
      windowIr: options.windowIr,
      replay: options.replay
    },
    towerId: windowIr.towerId,
    selection: {
      optimizableOnly: options.optimizableOnly === true
    },
    baseline: {
      routeLength: windowIr.baseline.routeLength,
      score: windowIr.baseline.score
    },
    window: {
      actionCount: sequence.length,
      optimizableCount: sequence.filter(action => action.optimizable).length,
      floors: countBy(sequence, action => action.floorId),
      effectKinds: countBy(sequence, action => action.effectKind),
      baselineDelta,
      scoreContribution: scoreDelta(baselineDelta),
      yellowKeyChange: baselineDelta.keyItems.yellowKey ?? 0,
      warnings
    },
    sequence
  };
  if (windowIr.hard !== undefined) report.hard = windowIr.hard;
  if (windowIr.seed !== undefined) report.seed = windowIr.seed;
  if (options.region !== undefined) report.selection.region = options.region;
  if (options.floors !== undefined) report.selection.floors = options.floors;
  if (options.startAction !== undefined) report.selection.startAction = options.startAction;
  if (options.endAction !== undefined) report.selection.endAction = options.endAction;
  if (options.actionSet !== undefined) report.selection.actionSet = options.actionSet;
  if (prefixSnapshot !== undefined) {
    report.frozenPrefix = {
      beforeActionIndex: prefixSnapshot.actionIndex,
      routeAction: prefixSnapshot.action,
      position: prefixBoundary?.position ?? prefixSnapshot.position,
      state: projectState(prefixSnapshot.state)
    };
    const fullState = toReplayDebugState(prefixSnapshot.state);
    if (fullState !== undefined) report.frozenPrefix.fullState = fullState;
  }
  return report;
}

function boundaryBeforeAction(boundaries: ReplayBoundarySnapshot[], actionIndex: number): ReplayBoundarySnapshot | undefined {
  return boundaries
    .filter(boundary => boundary.actionIndex === actionIndex - 1)
    .at(-1);
}

function matchesSelection(action: WindowIrAction, options: EvaluateWindowOptions): boolean {
  if (options.actionSet !== undefined && !options.actionSet.includes(action.actionIndex)) return false;
  if (options.region !== undefined && action.region !== options.region) return false;
  if (options.floors !== undefined && !options.floors.includes(action.floorId)) return false;
  if (options.startAction !== undefined && action.actionIndex < options.startAction) return false;
  if (options.endAction !== undefined && action.actionIndex > options.endAction) return false;
  if (options.optimizableOnly === true && !action.optimizable) return false;
  return true;
}

function toWindowEvalAction(action: WindowIrAction, before: ReplaySnapshot | undefined): WindowEvalAction {
  const beforeState = before ? projectState(before.state) : undefined;
  const afterState: ProjectedState = {
    base: action.stateAfter.base,
    real: action.stateAfter.real,
    keyItems: action.stateAfter.keyItems,
    equipment: action.stateAfter.equipment
  };
  const delta = beforeState ? diffProjectedStates(beforeState, afterState) : emptyDelta();
  const effectKind = action.effectKind ?? "unknown";
  const output: WindowEvalAction = {
    id: action.id,
    actionIndex: action.actionIndex,
    routeAction: action.routeAction,
    effectKind,
    floorId: action.floorId,
    x: action.x,
    y: action.y,
    direction: action.direction,
    label: labelFor(action, effectKind),
    optimizable: action.optimizable,
    baseline: {
      delta,
      scoreContribution: scoreDelta(delta)
    },
    stateAfter: afterState
  };
  if (action.enemyId !== undefined) output.enemyId = action.enemyId;
  if (action.itemId !== undefined) output.itemId = action.itemId;
  if (action.doorId !== undefined) output.doorId = action.doorId;
  if (action.floorTitle !== undefined) output.floorTitle = action.floorTitle;
  if (action.fixedReason !== undefined) output.fixedReason = action.fixedReason;
  assignOptionalNumber(output.baseline, "damage", action.damage);
  assignOptionalNumber(output.baseline, "hpBefore", action.hpBefore);
  assignOptionalNumber(output.baseline, "hpAfter", action.hpAfter);
  assignOptionalNumber(output.baseline, "moneyReward", action.moneyReward);
  assignOptionalNumber(output.baseline, "expReward", action.expReward);
  return output;
}

function labelFor(action: WindowIrAction, effectKind: string): string {
  if (effectKind === "battle") return action.enemyName ?? action.enemyId ?? "battle";
  if (effectKind === "door") return action.doorId ?? action.itemId ?? "door";
  if (effectKind === "itemEffect" || effectKind === "itemPickup") {
    return action.tile?.displayName ?? action.itemId ?? effectKind;
  }
  return action.tile?.displayName ?? effectKind;
}

function projectState(state: ReplayState): ProjectedState {
  return {
    base: state.base,
    real: state.real,
    keyItems: pickKeyItems(state.items),
    equipment: state.equipment
  };
}

function toReplayDebugState(state: ReplayState): ReplayDebugState | undefined {
  if (!state.flags || !state.counters) return undefined;
  return {
    base: state.base as unknown as ReplayDebugState["base"],
    real: state.real as ReplayDebugState["real"],
    items: state.items,
    equipment: state.equipment,
    flags: state.flags,
    counters: state.counters
  };
}

function pickKeyItems(items: Record<string, number>): Record<string, number> {
  const keys = ["yellowKey", "blueKey", "redKey", "book", "fly", "I351", "freezeBadge"];
  return Object.fromEntries(keys.map(key => [key, items[key] ?? 0]).filter(([, value]) => value !== 0));
}

function diffProjectedStates(before: ProjectedState, after: ProjectedState): ResourceDelta {
  return {
    base: diffRecords(before.base, after.base),
    real: diffRecords(before.real, after.real),
    keyItems: diffRecords(before.keyItems, after.keyItems)
  };
}

function diffRecords(before: Record<string, number>, after: Record<string, number>): Record<string, number> {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  const entries = [...keys]
    .map(key => [key, (after[key] ?? 0) - (before[key] ?? 0)] as const)
    .filter(([, delta]) => delta !== 0);
  return Object.fromEntries(entries);
}

function emptyDelta(): ResourceDelta {
  return {
    base: {},
    real: {},
    keyItems: {}
  };
}

function sumDeltas(deltas: ResourceDelta[]): ResourceDelta {
  return deltas.reduce((total, delta) => ({
    base: addRecords(total.base, delta.base),
    real: addRecords(total.real, delta.real),
    keyItems: addRecords(total.keyItems, delta.keyItems)
  }), emptyDelta());
}

function addRecords(left: Record<string, number>, right: Record<string, number>): Record<string, number> {
  const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
  const entries = [...keys]
    .map(key => [key, (left[key] ?? 0) + (right[key] ?? 0)] as const)
    .filter(([, value]) => value !== 0);
  return Object.fromEntries(entries);
}

function scoreDelta(delta: ResourceDelta): number {
  return (delta.base.hp ?? 0) + (delta.base.money ?? 0) * 1000 + (delta.keyItems.yellowKey ?? 0) * 1000000;
}

function countBy<T>(values: T[], keyFn: (value: T) => string): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const value of values) {
    const key = keyFn(value);
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

function buildWarnings(sequence: WindowEvalAction[], prefixSnapshot: ReplaySnapshot | undefined): string[] {
  const warnings: string[] = [];
  if (prefixSnapshot === undefined) {
    warnings.push("No replay before-snapshot was found for the first selected action; prefix state is unavailable.");
  }
  const fixed = sequence.filter(action => !action.optimizable);
  if (fixed.length > 0) {
    warnings.push(`Selection includes ${fixed.length} fixed-policy action(s); pass --optimizable-only for a pure reorder candidate window.`);
  }
  const missingBefore = sequence.filter(action => Object.keys(action.baseline.delta.base).length === 0
    && Object.keys(action.baseline.delta.real).length === 0
    && Object.keys(action.baseline.delta.keyItems).length === 0
    && action.effectKind !== "battle"
    && action.effectKind !== "door"
    && action.effectKind !== "itemEffect"
    && action.effectKind !== "itemPickup");
  if (missingBefore.length > 0) {
    warnings.push(`Some selected actions have no modeled resource delta: ${missingBefore.map(action => action.id).join(", ")}`);
  }
  warnings.push("This report evaluates only the baseline order inside the selected window; reordered candidates still need deterministic evaluator and official runtime validation.");
  return warnings;
}

function assignOptionalNumber(target: Record<string, unknown>, key: string, value: number | undefined): void {
  if (value !== undefined) target[key] = value;
}
