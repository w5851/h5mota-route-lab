import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { searchWindow, type SearchWindowOptions } from "./windowSearch.js";

type ScanSideEffectMode = "boundary" | "strict" | "attributed-v0";
type SearchWindowReportForScan = Awaited<ReturnType<typeof searchWindow>>;

export interface ScanWindowBoundariesOptions {
  windowIr: string;
  replay: string;
  out: string;
  decodedRoute?: string;
  project?: string;
  region?: string;
  floors?: string[];
  startAction?: number;
  endAction?: number;
  optimizableOnly?: boolean;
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
  model?: "baseline-delta-v0" | "formula-damage-v0";
  objective?: "score" | "min-hp";
  sideEffects?: ScanSideEffectMode;
}

interface WindowIrForScan {
  towerId?: string;
  hard?: string;
  seed?: number;
  actions?: Array<{
    actionIndex: number;
    floorId: string;
    region?: string;
    effectKind?: string;
    optimizable?: boolean;
  }>;
}

interface DecodedRouteForScan {
  route?: string[];
  actions?: string[];
}

interface ReplayForPrefixScan {
  debug?: {
    boundaries?: Array<{
      actionIndex: number;
      position: PrefixPosition;
    }>;
  };
}

interface PrefixPosition {
  floorId: string;
  x: number;
  y: number;
  direction: string;
  floorTitle?: string;
}

interface ScanWindowBoundariesReport {
  source: {
    windowIr: string;
    replay: string;
    decodedRoute?: string;
  };
  towerId?: string;
  hard?: string;
  seed?: number;
  selection: {
    region?: string;
    floors?: string[];
    startAction?: number;
    endAction?: number;
    optimizableOnly: boolean;
    minActions: number;
    maxActions: number;
    skipWindows: number;
    maxWindows?: number;
    maxDecodedActions?: number;
    maxDecodedUnselected?: number;
    maxDecodedControl?: number;
    maxDecodedDirectMove?: number;
    sameFloorOnly: boolean;
    requirePrefixOnSelectedFloor: boolean;
    model: "baseline-delta-v0" | "formula-damage-v0";
    objective: "score" | "min-hp";
    sideEffects: ScanSideEffectMode;
  };
  summary: {
    selectedActionCount: number;
    totalCandidateWindows: number;
    totalEligibleWindows: number;
    decodedFilteredWindows: number;
    floorFilteredWindows: number;
    prefixFloorFilteredWindows: number;
    skippedWindows: number;
    attemptedWindows: number;
    nextSkipWindows: number;
    exhausted: boolean;
    failedWindows: number;
    windowsWithStaticComplete: number;
    windowsWithAcceptedBest: number;
    prefixStartFloorMismatchWindows: number;
    bestAccepted?: ScanWindowRow;
    bestDiagnostic?: ScanWindowRow;
    bestSelected?: ScanWindowRow;
    bestSelectedStaticGap?: ScanWindowRow;
    topSelectedRoutePlanFirstBlockers: FirstBlockerSummary[];
    topDependencyClosureSuggestions: DependencyClosureSummary[];
    staticRepairableDistribution: StaticRepairableDistributionSummary;
    staticPrefixPruning: PrefixPruningSummary;
  };
  windows: ScanWindowRow[];
}

interface FirstBlockerSummary {
  actionIndex: number;
  count: number;
  maxSelectedStaticHpGap: number;
  maxSelectedBestHpDelta: number;
  exampleWindowOrdinal: number;
  exampleStartAction: number;
  exampleEndAction: number;
}

interface PrefixPruningSummary {
  checkedPrefixes: number;
  prunedPrefixes: number;
  acceptedPrefixes: number;
  windowsWithPrefixPruning: number;
  topPrunedActions: Array<{
    actionIndex: number;
    count: number;
    examples: string[];
  }>;
}

interface StaticRepairableDistributionSummary {
  windowsWithSummary: number;
  windowsWithPositiveObjective: number;
  windowsWithPositiveAccepted: number;
  totalStaticCompleteFullOrders: number;
  totalGateAcceptedOrders: number;
  totalGateRejectedOrders: number;
  totalPositiveObjectiveOrders: number;
  totalPositiveAcceptedOrders: number;
  bestSelectedStaticGapWithoutPositiveObjective?: {
    windowOrdinal: number;
    startAction: number;
    endAction: number;
    selectedBestHpDelta: number;
    staticBestHpDelta?: number;
    selectedStaticHpGap: number;
    staticCompleteFullOrders?: number;
    firstBlockerAction?: number;
  };
}

interface DependencyClosureSummary {
  blockedActionIndex: number;
  prerequisiteActionIndices: number[];
  count: number;
  maxSelectedStaticHpGap: number;
  maxSelectedBestHpDelta: number;
  exampleWindowOrdinal: number;
  exampleStartAction: number;
  exampleEndAction: number;
}

interface ScanWindowRow {
  windowOrdinal: number;
  startAction: number;
  endAction: number;
  actionCount: number;
  floors: string[];
  prefixStartPosition?: {
    floorId: string;
    x: number;
    y: number;
    direction: string;
  };
  prefixStartsOnSelectedFloor?: boolean;
  status: "ok" | "error";
  error?: string;
  selectedBestHpDelta?: number;
  selectedBestScoreDelta?: number;
  staticCompleteFullOrders?: number;
  staticBestOrder?: number[];
  staticBestHpDelta?: number;
  staticBestScoreDelta?: number;
  staticBestGateStatus?: string;
  staticBestBattleDamageDelta?: number;
  staticBestTimingRiskCount?: number;
  staticBestGateBlockerCount?: number;
  staticRepairableGateAcceptedCount?: number;
  staticRepairableGateRejectedCount?: number;
  staticRepairablePositiveObjectiveCount?: number;
  staticRepairablePositiveAcceptedCount?: number;
  staticRepairableBestTimingPenalty?: number;
  staticRepairableBestPositiveTimingPenalty?: number;
  staticBestPrefixCheckedCount?: number;
  staticBestPrefixPrunedCount?: number;
  staticBestPrefixAcceptedCount?: number;
  staticBestPrefixTopPrunedActions?: Array<{
    actionIndex: number;
    count: number;
    examples: string[];
  }>;
  selectedStaticHpGap?: number;
  selectedBestBattleDamageDelta?: number;
  selectedBestTimingRiskCount?: number;
  selectedBestRoutePlanComplete?: boolean;
  selectedBestRoutePlanBlockerCount?: number;
  selectedBestRoutePlanStepCount?: number;
  selectedBestRoutePlanFirstBlockerAction?: number;
  selectedBestRoutePlanBlockerExamples?: string[];
  selectedBestRoutePlanDependencyHints?: Array<{
    blockedActionIndex: number;
    blockedLabel: string;
    blockerReasons: string[];
    candidatePredecessorActions: Array<{
      actionIndex: number;
      label: string;
      clearedCells: string[];
    }>;
    minimalUnlockingActionSets: Array<{
      actionIndices: number[];
      clearedCells: string[];
      resultingStepCount: number;
    }>;
  }>;
  selectedBestDependencyClosureSuggestions?: DependencyClosureSuggestion[];
  selectedBestTransitionKinds?: Record<string, number>;
  decodedInterval?: DecodedIntervalSummary;
  acceptedBestOrder?: number[];
  acceptedBestHpDelta?: number;
  acceptedBestScoreDelta?: number;
  acceptedBestGateStatus?: string;
  blockerCount?: number;
  blockers?: string[];
}

interface DependencyClosureSuggestion {
  blockedActionIndex: number;
  blockedLabel: string;
  prerequisiteActionIndices: number[];
  closureActionIndices: number[];
  clearedCells: string[];
  resultingStepCount: number;
}

interface DecodedIntervalSummary {
  actionCount: number;
  selectedActionCount: number;
  unselectedActionCount: number;
  directionCount: number;
  directMoveCount: number;
  controlCount: number;
  classCounts: Record<string, number>;
}

export async function scanWindowBoundariesAndWrite(
  options: ScanWindowBoundariesOptions
): Promise<ScanWindowBoundariesReport> {
  const report = await scanWindowBoundaries(options);
  await mkdir(dirname(options.out), { recursive: true });
  await writeFile(options.out, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  return report;
}

export async function scanWindowBoundaries(
  options: ScanWindowBoundariesOptions
): Promise<ScanWindowBoundariesReport> {
  const windowIr = JSON.parse(await readFile(options.windowIr, "utf8")) as WindowIrForScan;
  const decodedActions = options.decodedRoute !== undefined
    ? await loadDecodedRouteActions(options.decodedRoute)
    : undefined;
  const prefixPositions = options.requirePrefixOnSelectedFloor === true
    ? await loadPrefixPositionsByStartAction(options.replay)
    : undefined;
  const minActions = options.minActions ?? 2;
  const maxActions = options.maxActions ?? 6;
  const skipWindows = options.skipWindows ?? 0;
  if (skipWindows < 0) {
    throw new Error("--skip-windows must be non-negative");
  }
  const model = options.model ?? "baseline-delta-v0";
  const objective = options.objective ?? "score";
  const sideEffects = options.sideEffects ?? "boundary";
  const optimizableOnly = options.optimizableOnly === true;
  const sameFloorOnly = options.sameFloorOnly === true;
  const requirePrefixOnSelectedFloor = options.requirePrefixOnSelectedFloor === true;
  const selected = (windowIr.actions ?? [])
    .filter(action => matchesScanSelection(action, options))
    .sort((left, right) => left.actionIndex - right.actionIndex);
  const totalCandidateWindows = countCandidateWindows(selected.length, minActions, maxActions);
  const totalEligibleWindows = countEligibleCandidateWindows(selected, minActions, maxActions, decodedActions, prefixPositions, options);

  const windows: ScanWindowRow[] = [];
  let skipped = 0;
  let decodedFiltered = 0;
  let floorFiltered = 0;
  let prefixFloorFiltered = 0;
  let ordinal = 0;
  let attempted = 0;
  outer:
  for (let startIndex = 0; startIndex < selected.length; startIndex += 1) {
    for (let count = minActions; count <= maxActions; count += 1) {
      const slice = selected.slice(startIndex, startIndex + count);
      if (slice.length !== count) continue;
      const windowOrdinal = ordinal;
      ordinal += 1;
      if (sameFloorOnly && !isSameFloorSlice(slice)) {
        floorFiltered += 1;
        continue;
      }
      if (requirePrefixOnSelectedFloor && !prefixStartsOnSelectedFloor(slice, prefixPositions)) {
        prefixFloorFiltered += 1;
        continue;
      }
      const decodedInterval = decodedActions !== undefined
        ? summarizeDecodedInterval(decodedActions, slice[0]!.actionIndex, slice.at(-1)!.actionIndex, slice.length)
        : undefined;
      if (!passesDecodedPrefilter(decodedInterval, options)) {
        decodedFiltered += 1;
        continue;
      }
      if (skipped < skipWindows) {
        skipped += 1;
        continue;
      }
      if (options.maxWindows !== undefined && attempted >= options.maxWindows) break outer;
      attempted += 1;
      const scanOptions: {
        windowOrdinal: number;
        decodedInterval?: DecodedIntervalSummary;
        decodedActions?: string[];
        model: "baseline-delta-v0" | "formula-damage-v0";
        objective: "score" | "min-hp";
        sideEffects: ScanSideEffectMode;
        optimizableOnly: boolean;
        maxActions: number;
      } = {
        windowOrdinal,
        model,
        objective,
        sideEffects,
        optimizableOnly,
        maxActions
      };
      if (decodedActions !== undefined) scanOptions.decodedActions = decodedActions;
      if (decodedInterval !== undefined) scanOptions.decodedInterval = decodedInterval;
      windows.push(await scanOneWindow(options, slice, scanOptions));
    }
  }
  const nextSkipWindows = skipped + windows.length;

  const ok = windows.filter(window => window.status === "ok");
  const accepted = ok.filter(window => window.acceptedBestHpDelta !== undefined);
  const diagnostics = ok.filter(window => (window.staticCompleteFullOrders ?? 0) > 0 && window.staticBestHpDelta !== undefined);
  const selectedDiagnostics = ok.filter(window => window.selectedBestHpDelta !== undefined);
  const selectedStaticGaps = ok.filter(window => window.selectedStaticHpGap !== undefined);
  const topSelectedRoutePlanFirstBlockers = summarizeFirstBlockers(ok);
  const topDependencyClosureSuggestions = summarizeDependencyClosures(ok);
  const staticRepairableDistribution = summarizeStaticRepairableDistribution(ok);
  const staticPrefixPruning = summarizeStaticPrefixPruning(ok);
  return {
    source: {
      windowIr: options.windowIr,
      replay: options.replay,
      ...(options.decodedRoute !== undefined ? { decodedRoute: options.decodedRoute } : {})
    },
    ...(windowIr.towerId !== undefined ? { towerId: windowIr.towerId } : {}),
    ...(windowIr.hard !== undefined ? { hard: windowIr.hard } : {}),
    ...(windowIr.seed !== undefined ? { seed: windowIr.seed } : {}),
    selection: {
      ...(options.region !== undefined ? { region: options.region } : {}),
      ...(options.floors !== undefined ? { floors: options.floors } : {}),
      ...(options.startAction !== undefined ? { startAction: options.startAction } : {}),
      ...(options.endAction !== undefined ? { endAction: options.endAction } : {}),
      optimizableOnly,
      minActions,
      maxActions,
      skipWindows,
      ...(options.maxWindows !== undefined ? { maxWindows: options.maxWindows } : {}),
      ...(options.maxDecodedActions !== undefined ? { maxDecodedActions: options.maxDecodedActions } : {}),
      ...(options.maxDecodedUnselected !== undefined ? { maxDecodedUnselected: options.maxDecodedUnselected } : {}),
      ...(options.maxDecodedControl !== undefined ? { maxDecodedControl: options.maxDecodedControl } : {}),
      ...(options.maxDecodedDirectMove !== undefined ? { maxDecodedDirectMove: options.maxDecodedDirectMove } : {}),
      sameFloorOnly,
      requirePrefixOnSelectedFloor,
      model,
      objective,
      sideEffects
    },
    summary: {
      selectedActionCount: selected.length,
      totalCandidateWindows,
      totalEligibleWindows,
      decodedFilteredWindows: decodedFiltered,
      floorFilteredWindows: floorFiltered,
      prefixFloorFilteredWindows: prefixFloorFiltered,
      skippedWindows: skipped,
      attemptedWindows: windows.length,
      nextSkipWindows,
      exhausted: nextSkipWindows >= totalEligibleWindows,
      failedWindows: windows.filter(window => window.status === "error").length,
      windowsWithStaticComplete: ok.filter(window => (window.staticCompleteFullOrders ?? 0) > 0).length,
      windowsWithAcceptedBest: accepted.length,
      prefixStartFloorMismatchWindows: ok.filter(window => window.prefixStartsOnSelectedFloor === false).length,
      ...(accepted.length > 0 ? { bestAccepted: bestWindow(accepted, objective, "accepted") } : {}),
      ...(diagnostics.length > 0 ? { bestDiagnostic: bestWindow(diagnostics, objective, "diagnostic") } : {}),
      ...(selectedDiagnostics.length > 0 ? { bestSelected: bestWindow(selectedDiagnostics, objective, "selected") } : {}),
      ...(selectedStaticGaps.length > 0 ? { bestSelectedStaticGap: bestWindow(selectedStaticGaps, objective, "selected-static-gap") } : {}),
      topSelectedRoutePlanFirstBlockers,
      topDependencyClosureSuggestions,
      staticRepairableDistribution,
      staticPrefixPruning
    },
    windows
  };
}

function summarizeStaticRepairableDistribution(windows: ScanWindowRow[]): StaticRepairableDistributionSummary {
  const withSummary = windows.filter(window => window.staticRepairablePositiveObjectiveCount !== undefined);
  const withoutPositive = withSummary.filter(window => (window.staticRepairablePositiveObjectiveCount ?? 0) === 0);
  const bestGap = withoutPositive
    .filter(window => window.selectedStaticHpGap !== undefined && window.selectedBestHpDelta !== undefined)
    .sort((left, right) => {
      const leftGap = left.selectedStaticHpGap ?? Number.NEGATIVE_INFINITY;
      const rightGap = right.selectedStaticHpGap ?? Number.NEGATIVE_INFINITY;
      if (leftGap !== rightGap) return rightGap - leftGap;
      return (right.selectedBestHpDelta ?? Number.NEGATIVE_INFINITY) - (left.selectedBestHpDelta ?? Number.NEGATIVE_INFINITY);
    })[0];
  return {
    windowsWithSummary: withSummary.length,
    windowsWithPositiveObjective: withSummary.filter(window => (window.staticRepairablePositiveObjectiveCount ?? 0) > 0).length,
    windowsWithPositiveAccepted: withSummary.filter(window => (window.staticRepairablePositiveAcceptedCount ?? 0) > 0).length,
    totalStaticCompleteFullOrders: sumNumbers(withSummary.map(window => window.staticCompleteFullOrders)),
    totalGateAcceptedOrders: sumNumbers(withSummary.map(window => window.staticRepairableGateAcceptedCount)),
    totalGateRejectedOrders: sumNumbers(withSummary.map(window => window.staticRepairableGateRejectedCount)),
    totalPositiveObjectiveOrders: sumNumbers(withSummary.map(window => window.staticRepairablePositiveObjectiveCount)),
    totalPositiveAcceptedOrders: sumNumbers(withSummary.map(window => window.staticRepairablePositiveAcceptedCount)),
    ...(bestGap !== undefined && bestGap.selectedBestHpDelta !== undefined && bestGap.selectedStaticHpGap !== undefined
      ? {
          bestSelectedStaticGapWithoutPositiveObjective: {
            windowOrdinal: bestGap.windowOrdinal,
            startAction: bestGap.startAction,
            endAction: bestGap.endAction,
            selectedBestHpDelta: bestGap.selectedBestHpDelta,
            ...(bestGap.staticBestHpDelta !== undefined ? { staticBestHpDelta: bestGap.staticBestHpDelta } : {}),
            selectedStaticHpGap: bestGap.selectedStaticHpGap,
            ...(bestGap.staticCompleteFullOrders !== undefined ? { staticCompleteFullOrders: bestGap.staticCompleteFullOrders } : {}),
            ...(bestGap.selectedBestRoutePlanFirstBlockerAction !== undefined ? { firstBlockerAction: bestGap.selectedBestRoutePlanFirstBlockerAction } : {})
          }
        }
      : {})
  };
}

function sumNumbers(values: Array<number | undefined>): number {
  return values.reduce<number>((sum, value) => sum + (value ?? 0), 0);
}

function summarizeDependencyClosures(windows: ScanWindowRow[]): DependencyClosureSummary[] {
  const bySignature = new Map<string, DependencyClosureSummary>();
  for (const window of windows) {
    for (const suggestion of window.selectedBestDependencyClosureSuggestions ?? []) {
      const prerequisiteActionIndices = [...suggestion.prerequisiteActionIndices].sort((left, right) => left - right);
      const signature = `${suggestion.blockedActionIndex}<-${prerequisiteActionIndices.join(",")}`;
      const selectedStaticHpGap = window.selectedStaticHpGap ?? Number.NEGATIVE_INFINITY;
      const selectedBestHpDelta = window.selectedBestHpDelta ?? Number.NEGATIVE_INFINITY;
      const existing = bySignature.get(signature);
      if (existing === undefined) {
        bySignature.set(signature, {
          blockedActionIndex: suggestion.blockedActionIndex,
          prerequisiteActionIndices,
          count: 1,
          maxSelectedStaticHpGap: selectedStaticHpGap,
          maxSelectedBestHpDelta: selectedBestHpDelta,
          exampleWindowOrdinal: window.windowOrdinal,
          exampleStartAction: window.startAction,
          exampleEndAction: window.endAction
        });
        continue;
      }
      existing.count += 1;
      if (selectedStaticHpGap > existing.maxSelectedStaticHpGap) {
        existing.maxSelectedStaticHpGap = selectedStaticHpGap;
        existing.maxSelectedBestHpDelta = selectedBestHpDelta;
        existing.exampleWindowOrdinal = window.windowOrdinal;
        existing.exampleStartAction = window.startAction;
        existing.exampleEndAction = window.endAction;
      }
    }
  }
  return [...bySignature.values()]
    .sort((left, right) => {
      if (left.count !== right.count) return right.count - left.count;
      if (left.maxSelectedStaticHpGap !== right.maxSelectedStaticHpGap) {
        return right.maxSelectedStaticHpGap - left.maxSelectedStaticHpGap;
      }
      return left.blockedActionIndex - right.blockedActionIndex;
    })
    .slice(0, 12);
}

function summarizeStaticPrefixPruning(windows: ScanWindowRow[]): PrefixPruningSummary {
  const byAction = new Map<number, { actionIndex: number; count: number; examples: string[] }>();
  let checkedPrefixes = 0;
  let prunedPrefixes = 0;
  let acceptedPrefixes = 0;
  let windowsWithPrefixPruning = 0;
  for (const window of windows) {
    if (window.staticBestPrefixCheckedCount === undefined) continue;
    windowsWithPrefixPruning += 1;
    checkedPrefixes += window.staticBestPrefixCheckedCount;
    prunedPrefixes += window.staticBestPrefixPrunedCount ?? 0;
    acceptedPrefixes += window.staticBestPrefixAcceptedCount ?? 0;
    for (const pruned of window.staticBestPrefixTopPrunedActions ?? []) {
      const existing = byAction.get(pruned.actionIndex) ?? {
        actionIndex: pruned.actionIndex,
        count: 0,
        examples: []
      };
      existing.count += pruned.count;
      for (const example of pruned.examples) {
        if (existing.examples.length >= 5) break;
        if (!existing.examples.includes(example)) existing.examples.push(example);
      }
      byAction.set(pruned.actionIndex, existing);
    }
  }
  return {
    checkedPrefixes,
    prunedPrefixes,
    acceptedPrefixes,
    windowsWithPrefixPruning,
    topPrunedActions: [...byAction.values()]
      .sort((left, right) => right.count - left.count || left.actionIndex - right.actionIndex)
      .slice(0, 12)
  };
}

function summarizeFirstBlockers(windows: ScanWindowRow[]): FirstBlockerSummary[] {
  const byAction = new Map<number, FirstBlockerSummary>();
  for (const window of windows) {
    const actionIndex = window.selectedBestRoutePlanFirstBlockerAction;
    if (actionIndex === undefined) continue;
    const selectedStaticHpGap = window.selectedStaticHpGap ?? Number.NEGATIVE_INFINITY;
    const selectedBestHpDelta = window.selectedBestHpDelta ?? Number.NEGATIVE_INFINITY;
    const existing = byAction.get(actionIndex);
    if (existing === undefined) {
      byAction.set(actionIndex, {
        actionIndex,
        count: 1,
        maxSelectedStaticHpGap: selectedStaticHpGap,
        maxSelectedBestHpDelta: selectedBestHpDelta,
        exampleWindowOrdinal: window.windowOrdinal,
        exampleStartAction: window.startAction,
        exampleEndAction: window.endAction
      });
      continue;
    }
    existing.count += 1;
    if (selectedStaticHpGap > existing.maxSelectedStaticHpGap) {
      existing.maxSelectedStaticHpGap = selectedStaticHpGap;
      existing.maxSelectedBestHpDelta = selectedBestHpDelta;
      existing.exampleWindowOrdinal = window.windowOrdinal;
      existing.exampleStartAction = window.startAction;
      existing.exampleEndAction = window.endAction;
    }
  }
  return [...byAction.values()]
    .sort((left, right) => {
      if (left.count !== right.count) return right.count - left.count;
      if (left.maxSelectedStaticHpGap !== right.maxSelectedStaticHpGap) {
        return right.maxSelectedStaticHpGap - left.maxSelectedStaticHpGap;
      }
      return left.actionIndex - right.actionIndex;
    })
    .slice(0, 8);
}

function countCandidateWindows(selectedActionCount: number, minActions: number, maxActions: number): number {
  let total = 0;
  for (let startIndex = 0; startIndex < selectedActionCount; startIndex += 1) {
    for (let count = minActions; count <= maxActions; count += 1) {
      if (startIndex + count <= selectedActionCount) total += 1;
    }
  }
  return total;
}

function countEligibleCandidateWindows(
  selected: NonNullable<WindowIrForScan["actions"]>,
  minActions: number,
  maxActions: number,
  decodedActions: string[] | undefined,
  prefixPositions: Map<number, PrefixPosition> | undefined,
  options: ScanWindowBoundariesOptions
): number {
  let total = 0;
  for (let startIndex = 0; startIndex < selected.length; startIndex += 1) {
    for (let count = minActions; count <= maxActions; count += 1) {
      const slice = selected.slice(startIndex, startIndex + count);
      if (slice.length !== count) continue;
      if (options.sameFloorOnly === true && !isSameFloorSlice(slice)) continue;
      if (options.requirePrefixOnSelectedFloor === true && !prefixStartsOnSelectedFloor(slice, prefixPositions)) continue;
      const interval = decodedActions !== undefined
        ? summarizeDecodedInterval(decodedActions, slice[0]!.actionIndex, slice.at(-1)!.actionIndex, slice.length)
        : undefined;
      if (passesDecodedPrefilter(interval, options)) total += 1;
    }
  }
  return total;
}

function isSameFloorSlice(slice: NonNullable<WindowIrForScan["actions"]>): boolean {
  const first = slice[0]?.floorId;
  return first !== undefined && slice.every(action => action.floorId === first);
}

function prefixStartsOnSelectedFloor(
  slice: NonNullable<WindowIrForScan["actions"]>,
  prefixPositions: Map<number, PrefixPosition> | undefined
): boolean {
  if (!isSameFloorSlice(slice)) return false;
  const first = slice[0];
  if (!first) return false;
  const prefix = prefixPositions?.get(first.actionIndex);
  return prefix !== undefined && prefix.floorId === first.floorId;
}

function passesDecodedPrefilter(
  interval: DecodedIntervalSummary | undefined,
  options: ScanWindowBoundariesOptions
): boolean {
  if (
    options.maxDecodedActions === undefined &&
    options.maxDecodedUnselected === undefined &&
    options.maxDecodedControl === undefined &&
    options.maxDecodedDirectMove === undefined
  ) {
    return true;
  }
  if (interval === undefined) {
    throw new Error("Decoded interval filters require --decoded-route");
  }
  if (options.maxDecodedActions !== undefined && interval.actionCount > options.maxDecodedActions) return false;
  if (options.maxDecodedUnselected !== undefined && interval.unselectedActionCount > options.maxDecodedUnselected) return false;
  if (options.maxDecodedControl !== undefined && interval.controlCount > options.maxDecodedControl) return false;
  if (options.maxDecodedDirectMove !== undefined && interval.directMoveCount > options.maxDecodedDirectMove) return false;
  return true;
}

async function loadDecodedRouteActions(path: string): Promise<string[]> {
  const decoded = JSON.parse(await readFile(path, "utf8")) as DecodedRouteForScan | string[];
  if (Array.isArray(decoded)) return decoded;
  if (Array.isArray(decoded.route)) return decoded.route;
  if (Array.isArray(decoded.actions)) return decoded.actions;
  throw new Error(`Decoded route ${path} does not contain route/actions array`);
}

async function loadPrefixPositionsByStartAction(
  replayPath: string
): Promise<Map<number, PrefixPosition>> {
  const replay = JSON.parse(await readFile(replayPath, "utf8")) as ReplayForPrefixScan;
  const byStartAction = new Map<number, PrefixPosition>();
  for (const boundary of replay.debug?.boundaries ?? []) {
    byStartAction.set(boundary.actionIndex + 1, boundary.position);
  }
  return byStartAction;
}

function summarizeDecodedInterval(
  decodedActions: string[],
  startAction: number,
  endAction: number,
  selectedActionCount: number
): DecodedIntervalSummary {
  const actions = decodedActions.slice(startAction, endAction + 1);
  const classCounts: Record<string, number> = {};
  for (const action of actions) {
    const kind = classifyDecodedAction(action);
    classCounts[kind] = (classCounts[kind] ?? 0) + 1;
  }
  const directMoveCount = classCounts.directMove ?? 0;
  const turnCount = classCounts.turn ?? 0;
  const flyCount = classCounts.fly ?? 0;
  const noCount = classCounts.no ?? 0;
  return {
    actionCount: actions.length,
    selectedActionCount,
    unselectedActionCount: Math.max(0, actions.length - selectedActionCount),
    directionCount: classCounts.direction ?? 0,
    directMoveCount,
    controlCount: directMoveCount + turnCount + flyCount + noCount,
    classCounts
  };
}

function classifyDecodedAction(action: string): string {
  if (action === "up" || action === "down" || action === "left" || action === "right") return "direction";
  if (action.startsWith("move:")) return "directMove";
  if (action.startsWith("turn")) return "turn";
  if (action.startsWith("fly:")) return "fly";
  if (action === "no") return "no";
  if (action.startsWith("shop:")) return "shop";
  if (action.startsWith("equip:") || action.startsWith("unEquip:")) return "equipment";
  if (action.startsWith("item:")) return "item";
  return action.includes(":") ? action.split(":", 1)[0] ?? "other" : "other";
}

async function scanOneWindow(
  options: ScanWindowBoundariesOptions,
  slice: NonNullable<WindowIrForScan["actions"]>,
  scan: {
    windowOrdinal: number;
    decodedInterval?: DecodedIntervalSummary;
    decodedActions?: string[];
    model: "baseline-delta-v0" | "formula-damage-v0";
    objective: "score" | "min-hp";
    sideEffects: ScanSideEffectMode;
    optimizableOnly: boolean;
    maxActions: number;
  }
): Promise<ScanWindowRow> {
  const startAction = slice[0]?.actionIndex ?? 0;
  const endAction = slice.at(-1)?.actionIndex ?? startAction;
  const floors = [...new Set(slice.map(action => action.floorId))];
  try {
    const searchOptions: SearchWindowOptions = {
      windowIr: options.windowIr,
      replay: options.replay,
      out: options.out,
      startAction,
      endAction,
      optimizableOnly: scan.optimizableOnly,
      maxActions: scan.maxActions,
      model: scan.model,
      objective: scan.objective,
      sideEffects: scan.sideEffects
    };
    if (options.project !== undefined) searchOptions.project = options.project;
    if (options.region !== undefined) searchOptions.region = options.region;
    searchOptions.floors = floors;
    const report = await searchWindow(searchOptions);
    const staticBest = report.search.staticRepairableBest;
    const acceptedBest = report.search.staticRepairableAcceptedBest;
    const staticSummary = report.search.staticRepairableSummary;
    const row: ScanWindowRow = {
      windowOrdinal: scan.windowOrdinal,
      startAction,
      endAction,
      actionCount: report.search.actionCount,
      floors,
      prefixStartPosition: report.prefix.position,
      prefixStartsOnSelectedFloor: floors.length === 1 && report.prefix.position.floorId === floors[0],
      status: "ok",
      selectedBestHpDelta: report.search.improvementOverBaseline.hp,
      selectedBestScoreDelta: report.search.improvementOverBaseline.score,
      blockerCount: report.runtimePreflight.blockers.length,
      blockers: report.runtimePreflight.blockers
    };
    if (scan.decodedActions !== undefined) {
      row.decodedInterval = scan.decodedInterval ?? summarizeDecodedInterval(scan.decodedActions, startAction, endAction, report.search.actionCount);
    }
    const selectedTiming = selectedBestTimingDiagnostic(report);
    row.selectedBestBattleDamageDelta = selectedTiming.battleDamageDelta;
    row.selectedBestTimingRiskCount = selectedTiming.timingRiskCount;
    row.selectedBestTransitionKinds = report.segmentReplay.best.summary.transitionKinds;
    const bestRouteRepair = report.runtimePreflight.routeRepairInputs.find(input => input.name === "best");
    if (bestRouteRepair !== undefined) {
      row.selectedBestRoutePlanComplete = bestRouteRepair.plan.complete;
      row.selectedBestRoutePlanBlockerCount = bestRouteRepair.plan.blockers.length;
      row.selectedBestRoutePlanStepCount = bestRouteRepair.plan.stepCount;
      row.selectedBestRoutePlanBlockerExamples = bestRouteRepair.plan.blockers.slice(0, 5);
      row.selectedBestRoutePlanDependencyHints = bestRouteRepair.plan.dependencyHints.slice(0, 5).map(hint => ({
        blockedActionIndex: hint.blockedActionIndex,
        blockedLabel: hint.blockedLabel,
        blockerReasons: hint.blockerReasons,
        candidatePredecessorActions: hint.candidatePredecessorActions.slice(0, 8),
        minimalUnlockingActionSets: hint.minimalUnlockingActionSets.slice(0, 5).map(set => ({
          actionIndices: set.actionIndices,
          clearedCells: set.clearedCells,
          resultingStepCount: set.resultingStepCount
        }))
      }));
      row.selectedBestDependencyClosureSuggestions = buildDependencyClosureSuggestions(
        row.selectedBestRoutePlanDependencyHints
      );
      const firstBlockerAction = firstActionIndexFromBlockers(bestRouteRepair.plan.blockers);
      if (firstBlockerAction !== undefined) row.selectedBestRoutePlanFirstBlockerAction = firstBlockerAction;
    }
    if (staticBest !== undefined) {
      if (staticSummary !== undefined) {
        row.staticRepairableGateAcceptedCount = staticSummary.gateAcceptedCount;
        row.staticRepairableGateRejectedCount = staticSummary.gateRejectedCount;
        row.staticRepairablePositiveObjectiveCount = staticSummary.positiveObjectiveCount;
        row.staticRepairablePositiveAcceptedCount = staticSummary.positiveAcceptedCount;
        if (staticSummary.bestTimingPenalty !== undefined) row.staticRepairableBestTimingPenalty = staticSummary.bestTimingPenalty;
        if (staticSummary.bestPositiveTimingPenalty !== undefined) row.staticRepairableBestPositiveTimingPenalty = staticSummary.bestPositiveTimingPenalty;
      }
      row.staticBestPrefixCheckedCount = staticBest.prefixPruning.checkedPrefixes;
      row.staticBestPrefixPrunedCount = staticBest.prefixPruning.prunedPrefixes;
      row.staticBestPrefixAcceptedCount = staticBest.prefixPruning.acceptedPrefixes;
      row.staticBestPrefixTopPrunedActions = staticBest.prefixPruning.prunedByAction.slice(0, 5);
      if (staticBest.completeFullOrders > 0) {
        row.staticCompleteFullOrders = staticBest.completeFullOrders;
        row.staticBestOrder = staticBest.bestOrder;
        row.staticBestHpDelta = staticBest.improvementOverBaseline.hp;
        row.staticBestScoreDelta = staticBest.improvementOverBaseline.score;
        if (staticBest.fullIntervalGate?.status !== undefined) row.staticBestGateStatus = staticBest.fullIntervalGate.status;
        if (staticBest.fullIntervalGate?.battleDamageDelta !== undefined) row.staticBestBattleDamageDelta = staticBest.fullIntervalGate.battleDamageDelta;
        if (staticBest.fullIntervalGate?.timingRisks !== undefined) row.staticBestTimingRiskCount = staticBest.fullIntervalGate.timingRisks.length;
        if (staticBest.fullIntervalGate?.blockers !== undefined) row.staticBestGateBlockerCount = staticBest.fullIntervalGate.blockers.length;
      }
    }
    if (row.selectedBestHpDelta !== undefined) {
      row.selectedStaticHpGap = row.selectedBestHpDelta - (row.staticBestHpDelta ?? 0);
    }
    if (acceptedBest !== undefined) {
      row.acceptedBestOrder = acceptedBest.bestOrder;
      row.acceptedBestHpDelta = acceptedBest.improvementOverBaseline.hp;
      row.acceptedBestScoreDelta = acceptedBest.improvementOverBaseline.score;
      if (acceptedBest.fullIntervalGate?.status !== undefined) row.acceptedBestGateStatus = acceptedBest.fullIntervalGate.status;
    }
    return row;
  } catch (error) {
    return {
      windowOrdinal: scan.windowOrdinal,
      startAction,
      endAction,
      actionCount: slice.length,
      floors,
      status: "error",
      error: error instanceof Error ? error.message : String(error)
    };
  }
}

function buildDependencyClosureSuggestions(
  hints: NonNullable<ScanWindowRow["selectedBestRoutePlanDependencyHints"]>
): DependencyClosureSuggestion[] {
  const suggestions: DependencyClosureSuggestion[] = [];
  const seen = new Set<string>();
  for (const hint of hints) {
    const unlock = hint.minimalUnlockingActionSets
      .slice()
      .sort((left, right) => {
        if (left.actionIndices.length !== right.actionIndices.length) {
          return left.actionIndices.length - right.actionIndices.length;
        }
        if (left.resultingStepCount !== right.resultingStepCount) {
          return left.resultingStepCount - right.resultingStepCount;
        }
        return Math.min(...left.actionIndices) - Math.min(...right.actionIndices);
      })[0];
    if (unlock === undefined) continue;
    const prerequisiteActionIndices = [...unlock.actionIndices].sort((left, right) => left - right);
    const signature = `${hint.blockedActionIndex}<-${prerequisiteActionIndices.join(",")}`;
    if (seen.has(signature)) continue;
    seen.add(signature);
    suggestions.push({
      blockedActionIndex: hint.blockedActionIndex,
      blockedLabel: hint.blockedLabel,
      prerequisiteActionIndices,
      closureActionIndices: [...new Set([...prerequisiteActionIndices, hint.blockedActionIndex])].sort((left, right) => left - right),
      clearedCells: unlock.clearedCells,
      resultingStepCount: unlock.resultingStepCount
    });
  }
  return suggestions.slice(0, 5);
}

function matchesScanSelection(
  action: NonNullable<WindowIrForScan["actions"]>[number],
  options: ScanWindowBoundariesOptions
): boolean {
  if (options.region !== undefined && action.region !== options.region) return false;
  if (options.floors !== undefined && !options.floors.includes(action.floorId)) return false;
  if (options.startAction !== undefined && action.actionIndex < options.startAction) return false;
  if (options.endAction !== undefined && action.actionIndex > options.endAction) return false;
  if (options.optimizableOnly === true && action.optimizable !== true) return false;
  return true;
}

function selectedBestTimingDiagnostic(report: SearchWindowReportForScan): {
  battleDamageDelta: number;
  timingRiskCount: number;
} {
  const actionByIndex = new Map(report.actions.map(action => [action.actionIndex, action]));
  let battleDamageDelta = 0;
  let timingRiskCount = 0;
  for (const transition of report.segmentReplay.best.transitions) {
    if (transition.kind !== "battle") continue;
    const action = actionByIndex.get(transition.actionIndex);
    if (action === undefined) continue;
    const candidateDamage = -transition.delta.hp;
    const baselineDamage = action.baselineDamage ?? 0;
    const damageDelta = candidateDamage - baselineDamage;
    battleDamageDelta += damageDelta;
    if (damageDelta > 0) timingRiskCount += 1;
  }
  return { battleDamageDelta, timingRiskCount };
}

function firstActionIndexFromBlockers(blockers: string[]): number | undefined {
  for (const blocker of blockers) {
    const match = /^Action\s+(\d+)\b/.exec(blocker);
    if (match?.[1] === undefined) continue;
    const parsed = Number.parseInt(match[1], 10);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function bestWindow(
  windows: ScanWindowRow[],
  objective: "score" | "min-hp",
  kind: "accepted" | "diagnostic" | "selected" | "selected-static-gap"
): ScanWindowRow {
  return [...windows].sort((left, right) => {
    const leftValue = objectiveValueForRow(left, objective, kind);
    const rightValue = objectiveValueForRow(right, objective, kind);
    if (leftValue !== rightValue) return rightValue - leftValue;
    if (left.actionCount !== right.actionCount) return left.actionCount - right.actionCount;
    return left.startAction - right.startAction;
  })[0] ?? windows[0]!;
}

function objectiveValueForRow(
  row: ScanWindowRow,
  objective: "score" | "min-hp",
  kind: "accepted" | "diagnostic" | "selected" | "selected-static-gap"
): number {
  if (kind === "accepted") {
    return objective === "score" ? row.acceptedBestScoreDelta ?? Number.NEGATIVE_INFINITY : row.acceptedBestHpDelta ?? Number.NEGATIVE_INFINITY;
  }
  if (kind === "selected") {
    return objective === "score" ? row.selectedBestScoreDelta ?? Number.NEGATIVE_INFINITY : row.selectedBestHpDelta ?? Number.NEGATIVE_INFINITY;
  }
  if (kind === "selected-static-gap") {
    return row.selectedStaticHpGap ?? Number.NEGATIVE_INFINITY;
  }
  return objective === "score" ? row.staticBestScoreDelta ?? Number.NEGATIVE_INFINITY : row.staticBestHpDelta ?? Number.NEGATIVE_INFINITY;
}
