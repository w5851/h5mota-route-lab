import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { searchWindow } from "./windowSearch.js";

export interface DeriveClosureWindowsOptions {
  scan: string;
  windowIr: string;
  out: string;
  maxSuggestions?: number;
  contextActions?: number;
  includeContextActionsInSet?: boolean;
  combineWindows?: number;
  maxCombinedActions?: number;
}

export interface EvaluateClosureWindowsOptions {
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

export interface RankClosureQueueOptions {
  closureEval: string;
  out: string;
  maxItems?: number;
}

export interface ExpandRestrictedQueueOptions {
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

export interface RestrictedBeamQueueOptions {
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

interface WindowIrForClosure {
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

interface ScanForClosure {
  source?: {
    windowIr?: string;
    replay?: string;
    decodedRoute?: string;
  };
  selection?: {
    region?: string;
    floors?: string[];
    model?: string;
    objective?: string;
    sideEffects?: string;
    optimizableOnly?: boolean;
  };
  summary?: {
    topDependencyClosureSuggestions?: ClosureSummaryInput[];
  };
}

interface ClosureSummaryInput {
  blockedActionIndex: number;
  prerequisiteActionIndices: number[];
  count: number;
  maxSelectedStaticHpGap: number;
  maxSelectedBestHpDelta: number;
  exampleWindowOrdinal: number;
  exampleStartAction: number;
  exampleEndAction: number;
}

interface ClosureWindowReport {
  source: {
    scan: string;
    windowIr: string;
    replay?: string;
    decodedRoute?: string;
  };
  towerId?: string;
  hard?: string;
  seed?: number;
  model: "dependency-closure-window-v0";
  options: {
    maxSuggestions: number;
    contextActions: number;
    includeContextActionsInSet: boolean;
    combineWindows: number;
    maxCombinedActions?: number;
  };
  summary: {
    inputSuggestionCount: number;
    emittedWindowCount: number;
    incompleteSuggestionCount: number;
    duplicateWindowCount: number;
    combinedWindowCount: number;
  };
  windows: ClosureWindowSpec[];
  limitations: string[];
}

interface ClosureWindowSpec {
  rank: number;
  id: string;
  blockedActionIndex: number;
  prerequisiteActionIndices: number[];
  dependencyClosureActionIndices?: number[];
  closureActionIndices: number[];
  combinedFrom?: string[];
  closureCompleteInWindowIr: boolean;
  missingActionIndices: number[];
  startAction: number;
  endAction: number;
  contextStartAction: number;
  contextEndAction: number;
  selectedActionCountInRange: number;
  optimizableActionCountInRange: number;
  floors: string[];
  regions: string[];
  effectKinds: Record<string, number>;
  sourceSignal: {
    count: number;
    maxSelectedStaticHpGap: number;
    maxSelectedBestHpDelta: number;
    exampleWindowOrdinal: number;
    exampleStartAction: number;
    exampleEndAction: number;
  };
  recommendedSearchWindow: {
    startAction: number;
    endAction: number;
    floors: string[];
    optimizableOnly: boolean;
  };
  notes: string[];
}

interface EvaluateClosureWindowsReport {
  source: {
    closureWindows: string;
    windowIr: string;
    replay: string;
    decodedRoute?: string;
  };
  towerId?: string;
  hard?: string;
  seed?: number;
  model: "dependency-closure-window-search-v0";
  selection: {
    maxWindows?: number;
    model: "baseline-delta-v0" | "formula-damage-v0";
    objective: "score" | "min-hp";
    sideEffects: "boundary" | "strict" | "attributed-v0";
    maxActions?: number;
    selectionMode: "action-set" | "range";
  };
  summary: {
    inputWindowCount: number;
    attemptedWindowCount: number;
    failedWindowCount: number;
    windowsWithStaticComplete: number;
    windowsWithAcceptedBest: number;
    bestSelected?: ClosureWindowSearchRow;
    bestStaticRepairable?: ClosureWindowSearchRow;
    bestAccepted?: ClosureWindowSearchRow;
    maxRouteFeasibilityHpLoss?: ClosureWindowSearchRow;
    maxFullIntervalTimingPenalty?: ClosureWindowSearchRow;
    restrictedSearchCostSources: Record<string, number>;
    timingBestDifferentCount: number;
    staticRepairableDistribution: ClosureStaticRepairableDistributionSummary;
    preserveInterleaveReadiness: ClosurePreserveInterleaveReadinessSummary;
  };
  windows: ClosureWindowSearchRow[];
  limitations: string[];
}

interface ClosurePreserveInterleaveReadinessSummary {
  windowsWithReadiness: number;
  deterministicReplayReadyCount: number;
  stageCounts: Record<string, number>;
  totalPreservedOriginalActions: number;
  totalCheckedSegmentActions: number;
  totalDirectMoveBlocked: number;
  totalCardinalDirectionBlocked: number;
  totalCardinalPositionDivergence: number;
  totalCardinalPositionDivergenceBlocked: number;
  totalCardinalPositionDivergencePassable: number;
  maxCardinalPositionDivergenceDistance?: number;
  cardinalPositionDivergenceClassifications: Record<string, number>;
  cardinalPositionDivergenceSeverities: Record<string, number>;
  totalCardinalRerouteAudits: number;
  totalCardinalRerouteReachable: number;
  totalCardinalRerouteBlocked: number;
  totalReroutePrefixReplayAudits: number;
  totalReroutePrefixReplayReachable: number;
  totalReroutePrefixReplayBlocked: number;
  totalReroutePrefixReplacementSteps: number;
  totalReroutePrefixNetStepDelta: number;
  totalRerouteSuffixReplayReady: number;
  totalRerouteSuffixReplayBlocked: number;
  totalRerouteSuffixReplayCheckedDirections: number;
  totalRerouteSuffixReplayBlockedDirections: number;
  totalRerouteSuffixReplayPositionDivergence: number;
  totalRerouteMaterializationDrafts: number;
  totalRerouteMaterializationApplied: number;
  totalRerouteMaterializationSkipped: number;
  totalRerouteMaterializationNetActionDelta: number;
  totalItemMapBlocked: number;
  totalAutoAttributedPickup: number;
  bestMaterializationReady?: {
    id: string;
    rank: number;
    startAction: number;
    endAction: number;
    actionSetSize: number;
    selectedHpDelta?: number;
    staticBestHpDelta?: number;
    preservedOriginalActionCount: number;
    deterministicSegmentCheckedActionCount: number;
    autoAttributedPickupCount: number;
    stage: string;
  };
}

interface ClosureStaticRepairableDistributionSummary {
  windowsWithSummary: number;
  windowsWithPositiveObjective: number;
  windowsWithPositiveAccepted: number;
  totalStaticCompleteFullOrders: number;
  totalGateAcceptedOrders: number;
  totalGateRejectedOrders: number;
  totalPositiveObjectiveOrders: number;
  totalPositiveAcceptedOrders: number;
  bestSelectedStaticGapWithoutPositiveObjective?: {
    id: string;
    rank: number;
    startAction: number;
    endAction: number;
    selectedHpDelta: number;
    staticBestHpDelta?: number;
    selectedStaticHpGap: number;
    staticCompleteFullOrders?: number;
    blockedActionIndex: number;
  };
}

interface ClosureWindowSearchRow {
  id: string;
  rank: number;
  blockedActionIndex: number;
  prerequisiteActionIndices: number[];
  closureActionIndices: number[];
  startAction: number;
  endAction: number;
  actionSet?: number[];
  floors: string[];
  status: "ok" | "error";
  error?: string;
  selectedHpDelta?: number;
  selectedScoreDelta?: number;
  selectedBestOrder?: number[];
  staticCompleteFullOrders?: number;
  staticBestOrder?: number[];
  staticBestHpDelta?: number;
  staticBestScoreDelta?: number;
  staticBestGateStatus?: string;
  staticBestBattleDamageDelta?: number;
  staticRepairableGateAcceptedCount?: number;
  staticRepairableGateRejectedCount?: number;
  staticRepairablePositiveObjectiveCount?: number;
  staticRepairablePositiveAcceptedCount?: number;
  staticRepairableBestTimingPenalty?: number;
  staticRepairableBestPositiveTimingPenalty?: number;
  timingBestOrder?: number[];
  timingBestHpDelta?: number;
  timingBestScoreDelta?: number;
  timingBestGateStatus?: string;
  timingBestBattleDamageDelta?: number;
  routeFeasibilityHpLoss?: number;
  routeFeasibilityScoreLoss?: number;
  fullIntervalTimingPenalty?: number;
  restrictedSearchCost?: {
    sourceCandidate: "staticRepairableBest" | "staticRepairableTimingBest";
    routeFeasibilityHpLoss: number;
    routeFeasibilityScoreLoss: number;
    fullIntervalTimingPenalty: number;
    blockerClass: "none" | "route-feasibility-loss" | "full-interval-timing" | "route-feasibility-and-timing";
  };
  acceptedBestOrder?: number[];
  acceptedBestHpDelta?: number;
  acceptedBestScoreDelta?: number;
  acceptedBestGateStatus?: string;
  preserveInterleaveRepairReadiness?: {
    stage: string;
    deterministicReplayReady: boolean;
    preservedOriginalActionCount: number;
    insertedReplacementActionCount: number;
    actionCount: number;
    directMoveBlockedCount: number;
    controlTimingEvidenceAppliedCount: number;
    cardinalDirectionCheckedCount: number;
    cardinalDirectionBlockedCount: number;
    cardinalPositionDivergenceCount: number;
    cardinalPositionDivergenceBlockedCount: number;
    cardinalPositionDivergencePassableCount: number;
    cardinalPositionDivergenceMaxDistance?: number;
    cardinalPositionDivergenceClassifications: Record<string, number>;
    cardinalPositionDivergenceSeverities: Record<string, number>;
    cardinalRerouteAuditCount: number;
    cardinalRerouteReachableCount: number;
    cardinalRerouteBlockedCount: number;
    preservedInteractionCount: number;
    autoAttributedPickupCount: number;
    itemMapBlockedCount: number;
    deterministicSegmentReplayable: boolean;
    deterministicSegmentCheckedActionCount: number;
    deterministicSegmentBlockerCount: number;
    reroutePrefixReplayAuditCount?: number;
    reroutePrefixReplayReachableCount?: number;
    reroutePrefixReplayBlockedCount?: number;
    reroutePrefixReplacementStepCount?: number;
    reroutePrefixNetStepDelta?: number;
    reroutePrefixReadyForNextSegmentReplay?: boolean;
    rerouteSuffixReplayReadyCount?: number;
    rerouteSuffixReplayBlockedCount?: number;
    rerouteSuffixReplayCheckedDirectionCount?: number;
    rerouteSuffixReplayBlockedDirectionCount?: number;
    rerouteSuffixReplayPositionDivergenceCount?: number;
    rerouteMaterializationDraftAppliedCount?: number;
    rerouteMaterializationDraftSkippedCount?: number;
    rerouteMaterializationDraftNetActionDelta?: number;
    rerouteMaterializationDraftReadyForDeterministicReplay?: boolean;
    nextAction: string;
  };
  sourceSignal: ClosureWindowSpec["sourceSignal"];
  nextAction: string;
}

interface RankClosureQueueReport {
  source: {
    closureEval: string;
    windowIr?: string;
    replay?: string;
    decodedRoute?: string;
  };
  towerId?: string;
  hard?: string;
  seed?: number;
  model: "restricted-closure-queue-v0";
  options: {
    maxItems?: number;
  };
  summary: {
    inputWindowCount: number;
    queuedItemCount: number;
    acceptedCandidateCount: number;
    zeroCostNoopCount: number;
    restrictedSearchCostSources: Record<string, number>;
    topItem?: RestrictedClosureQueueItem;
  };
  queue: RestrictedClosureQueueItem[];
  limitations: string[];
}

interface RestrictedClosureQueueItem {
  queueRank: number;
  id: string;
  actionSet?: number[];
  startAction: number;
  endAction: number;
  floors: string[];
  selectedHpDelta: number;
  staticBestHpDelta: number;
  acceptedBestHpDelta?: number;
  routeFeasibilityHpLoss: number;
  routeFeasibilityScoreLoss: number;
  fullIntervalTimingPenalty: number;
  restrictedSearchCostSource?: NonNullable<ClosureWindowSearchRow["restrictedSearchCost"]>["sourceCandidate"];
  blockerClass: NonNullable<ClosureWindowSearchRow["restrictedSearchCost"]>["blockerClass"];
  priorityScore: number;
  priorityComponents: {
    selectedHpDelta: number;
    routeFeasibilityHpLoss: number;
    fullIntervalTimingPenalty: number;
    acceptedPenalty: number;
  };
  selectedBestOrder?: number[];
  staticBestOrder?: number[];
  timingBestOrder?: number[];
  nextAction: string;
}

interface ExpandRestrictedQueueReport {
  source: {
    queue: string;
    windowIr: string;
    replay: string;
    decodedRoute?: string;
  };
  towerId?: string;
  hard?: string;
  seed?: number;
  model: "restricted-closure-expansion-v0";
  selection: {
    maxQueueItems: number;
    maxAddedActions: number;
    contextActions: number;
    model: "baseline-delta-v0" | "formula-damage-v0";
    objective: "score" | "min-hp";
    sideEffects: "boundary" | "strict" | "attributed-v0";
    maxActions?: number;
    pruneStaticMissing?: boolean;
  };
  summary: {
    queueItemCount: number;
    expansionCount: number;
    failedExpansionCount: number;
    acceptedExpansionCount: number;
    restrictedSearchCostSources: Record<string, number>;
    bestSelected?: RestrictedExpansionRow;
    bestStaticRepairable?: RestrictedExpansionRow;
    bestCostReduction?: RestrictedExpansionRow;
    sourceSummaries: RestrictedExpansionSourceSummary[];
  };
  expansions: RestrictedExpansionRow[];
  limitations: string[];
}

interface RestrictedExpansionRow {
  sourceQueueRank: number;
  sourceId: string;
  variantId: string;
  baseActionSet: number[];
  addedActionSet: number[];
  actionSet: number[];
  extraActionCandidates?: number[];
  contextStartAction?: number;
  contextEndAction?: number;
  startAction: number;
  endAction: number;
  floors: string[];
  status: "ok" | "error";
  error?: string;
  selectedHpDelta?: number;
  staticBestHpDelta?: number;
  timingBestHpDelta?: number;
  acceptedBestHpDelta?: number;
  routeFeasibilityHpLoss?: number;
  fullIntervalTimingPenalty?: number;
  restrictedSearchCostSource?: NonNullable<ClosureWindowSearchRow["restrictedSearchCost"]>["sourceCandidate"];
  blockerClass?: NonNullable<ClosureWindowSearchRow["restrictedSearchCost"]>["blockerClass"];
  priorityScore?: number;
  costReductionFromSource?: number;
  selectedBestOrder?: number[];
  staticBestOrder?: number[];
  nextAction: string;
}

interface RestrictedExpansionSourceSummary {
  sourceQueueRank: number;
  sourceId: string;
  expansionCount: number;
  acceptedExpansionCount: number;
  bestSelectedHpDelta: number;
  bestStaticBestHpDelta: number;
  bestCostReductionFromSource: number;
  bestVariantId?: string;
}

interface RestrictedBeamQueueReport {
  source: {
    queue: string;
    windowIr: string;
    replay: string;
    decodedRoute?: string;
  };
  towerId?: string;
  hard?: string;
  seed?: number;
  model: "restricted-closure-beam-v0";
  selection: {
    maxQueueItems: number;
    beamWidth: number;
    maxDepth: number;
    maxStates?: number;
    contextActions: number;
    model: "baseline-delta-v0" | "formula-damage-v0";
    objective: "score" | "min-hp";
    sideEffects: "boundary" | "strict" | "attributed-v0";
    maxActions?: number;
    pruneStaticMissing: boolean;
  };
  summary: {
    queueItemCount: number;
    evaluatedStateCount: number;
    failedStateCount: number;
    prunedStateCount: number;
    stateBudgetExhausted: boolean;
    acceptedStateCount: number;
    beamCostSourceCandidates: Record<string, number>;
    timingBestDifferentCount: number;
    bestBeamCost?: RestrictedBeamState;
    bestStaticRepairable?: RestrictedBeamState;
    bestAccepted?: RestrictedBeamState;
    sourceSummaries: RestrictedBeamSourceSummary[];
  };
  states: RestrictedBeamState[];
  limitations: string[];
}

interface RestrictedBeamState {
  sourceQueueRank: number;
  sourceId: string;
  stateId: string;
  parentStateId?: string;
  depth: number;
  addedActionSet: number[];
  actionSet: number[];
  extraActionCandidates: number[];
  contextStartAction: number;
  contextEndAction: number;
  startAction: number;
  endAction: number;
  floors: string[];
  status: "ok" | "error" | "pruned";
  error?: string;
  selectedHpDelta?: number;
  selectedScoreDelta?: number;
  staticBestHpDelta?: number;
  staticBestScoreDelta?: number;
  timingBestHpDelta?: number;
  timingBestScoreDelta?: number;
  acceptedBestHpDelta?: number;
  acceptedBestScoreDelta?: number;
  routeFeasibilityHpLoss?: number;
  routeFeasibilityScoreLoss?: number;
  fullIntervalTimingPenalty?: number;
  staticBestGateStatus?: string;
  staticBestBattleDamageDelta?: number;
  timingBestGateStatus?: string;
  timingBestBattleDamageDelta?: number;
  blockerClass?: NonNullable<ClosureWindowSearchRow["restrictedSearchCost"]>["blockerClass"];
  beamCost?: number;
  beamCostComponents?: {
    sourceCandidate: NonNullable<ClosureWindowSearchRow["restrictedSearchCost"]>["sourceCandidate"];
    routeFeasibilityHpLoss: number;
    routeFeasibilityScoreLoss: number;
    fullIntervalTimingPenalty: number;
    acceptedPenalty: number;
    staticMissingPenalty: number;
    staticGainCredit: number;
  };
  diagnosticPriority?: number;
  selectedBestOrder?: number[];
  staticBestOrder?: number[];
  timingBestOrder?: number[];
  nextAction: string;
}

interface RestrictedBeamSourceSummary {
  sourceQueueRank: number;
  sourceId: string;
  evaluatedStateCount: number;
  acceptedStateCount: number;
  bestBeamCost: number;
  bestStaticBestHpDelta: number;
  bestStateId?: string;
}

interface WindowIrForExpansion {
  towerId?: string;
  hard?: string;
  seed?: number;
  actions?: Array<{
    actionIndex: number;
    floorId: string;
    region?: string;
    optimizable?: boolean;
  }>;
}

export async function deriveClosureWindowsAndWrite(
  options: DeriveClosureWindowsOptions
): Promise<ClosureWindowReport> {
  const report = await deriveClosureWindows(options);
  await mkdir(dirname(options.out), { recursive: true });
  await writeFile(options.out, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  return report;
}

export async function evaluateClosureWindowsAndWrite(
  options: EvaluateClosureWindowsOptions
): Promise<EvaluateClosureWindowsReport> {
  const report = await evaluateClosureWindows(options);
  await mkdir(dirname(options.out), { recursive: true });
  await writeFile(options.out, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  return report;
}

export async function rankClosureQueueAndWrite(
  options: RankClosureQueueOptions
): Promise<RankClosureQueueReport> {
  const report = await rankClosureQueue(options);
  await mkdir(dirname(options.out), { recursive: true });
  await writeFile(options.out, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  return report;
}

export async function expandRestrictedQueueAndWrite(
  options: ExpandRestrictedQueueOptions
): Promise<ExpandRestrictedQueueReport> {
  const report = await expandRestrictedQueue(options);
  await mkdir(dirname(options.out), { recursive: true });
  await writeFile(options.out, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  return report;
}

export async function restrictedBeamQueueAndWrite(
  options: RestrictedBeamQueueOptions
): Promise<RestrictedBeamQueueReport> {
  const report = await restrictedBeamQueue(options);
  await mkdir(dirname(options.out), { recursive: true });
  await writeFile(options.out, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  return report;
}

export async function restrictedBeamQueue(
  options: RestrictedBeamQueueOptions
): Promise<RestrictedBeamQueueReport> {
  const queueReport = JSON.parse(await readFile(options.queue, "utf8")) as RankClosureQueueReport;
  const windowIr = JSON.parse(await readFile(options.windowIr, "utf8")) as WindowIrForExpansion;
  const actions = (windowIr.actions ?? []).sort((left, right) => left.actionIndex - right.actionIndex);
  const maxQueueItems = options.maxQueueItems ?? queueReport.queue.length;
  const beamWidth = options.beamWidth ?? 4;
  const maxDepth = options.maxDepth ?? 2;
  const maxStates = options.maxStates;
  const contextActions = options.contextActions ?? 0;
  const model = options.model ?? "formula-damage-v0";
  const objective = options.objective ?? "score";
  const sideEffects = options.sideEffects ?? "attributed-v0";
  const pruneStaticMissing = options.pruneStaticMissing === true;
  const states: RestrictedBeamState[] = [];
  let stateBudgetExhausted = false;

  for (const item of queueReport.queue.slice(0, maxQueueItems)) {
    if (maxStates !== undefined && states.length >= maxStates) {
      stateBudgetExhausted = true;
      break;
    }
    const baseActionSet = item.actionSet ?? [];
    if (baseActionSet.length === 0) continue;
    const context = restrictedExpansionContext(actions, item, contextActions);
    const extraActionCandidates = context.actions
      .map(action => action.actionIndex)
      .filter(actionIndex => !baseActionSet.includes(actionIndex));
    const visited = new Set<string>();
    let frontier: RestrictedBeamState[] = [];
    const base = await evaluateRestrictedBeamState({
      options,
      item,
      model,
      objective,
      sideEffects,
      baseActionSet,
      addedActionSet: [],
      actionSet: baseActionSet,
      extraActionCandidates,
      context,
      depth: 0
    });
    states.push(base);
    visited.add(actionSetKey(base.actionSet));
    frontier = [base].filter(state => state.status === "ok");

    for (let depth = 1; depth <= maxDepth; depth += 1) {
      const candidates: RestrictedBeamState[] = [];
      for (const parent of frontier) {
        if (stateBudgetExhausted) break;
        for (const actionIndex of extraActionCandidates) {
          if (maxStates !== undefined && states.length >= maxStates) {
            stateBudgetExhausted = true;
            break;
          }
          if (parent.actionSet.includes(actionIndex)) continue;
          const actionSet = [...parent.actionSet, actionIndex].sort((left, right) => left - right);
          const key = actionSetKey(actionSet);
          if (visited.has(key)) continue;
          visited.add(key);
          const addedActionSet = actionSet.filter(index => !baseActionSet.includes(index));
          const child = await evaluateRestrictedBeamState({
            options,
            item,
            model,
            objective,
            sideEffects,
            baseActionSet,
            addedActionSet,
            actionSet,
            extraActionCandidates,
            context,
            depth,
            parentStateId: parent.stateId
          });
          if (pruneStaticMissing && child.status === "ok" && (child.beamCostComponents?.staticMissingPenalty ?? 0) > 0) {
            states.push({
              ...child,
              status: "pruned",
              nextAction: "Pruned by --prune-static-missing because no complete static/timing candidate exists for this expanded action set."
            });
            continue;
          }
          states.push(child);
          candidates.push(child);
        }
      }
      frontier = candidates
        .filter(state => state.status === "ok")
        .sort(compareRestrictedBeamStates)
        .slice(0, beamWidth);
      if (frontier.length === 0 || stateBudgetExhausted) break;
    }
  }

  const ok = states.filter(state => state.status === "ok");
  const accepted = ok.filter(state => state.acceptedBestHpDelta !== undefined);
  return {
    source: {
      queue: options.queue,
      windowIr: options.windowIr,
      replay: options.replay,
      ...(options.decodedRoute !== undefined ? { decodedRoute: options.decodedRoute } : {})
    },
    ...(windowIr.towerId !== undefined ? { towerId: windowIr.towerId } : {}),
    ...(windowIr.hard !== undefined ? { hard: windowIr.hard } : {}),
    ...(windowIr.seed !== undefined ? { seed: windowIr.seed } : {}),
    model: "restricted-closure-beam-v0",
    selection: {
      maxQueueItems,
      beamWidth,
      maxDepth,
      ...(maxStates !== undefined ? { maxStates } : {}),
      contextActions,
      model,
      objective,
      sideEffects,
      pruneStaticMissing,
      ...(options.maxActions !== undefined ? { maxActions: options.maxActions } : {})
    },
    summary: {
      queueItemCount: Math.min(maxQueueItems, queueReport.queue.length),
      evaluatedStateCount: states.length,
      failedStateCount: states.filter(state => state.status === "error").length,
      prunedStateCount: states.filter(state => state.status === "pruned").length,
      stateBudgetExhausted,
      acceptedStateCount: accepted.length,
      beamCostSourceCandidates: countBy(ok.map(state => state.beamCostComponents?.sourceCandidate ?? "none")),
      timingBestDifferentCount: ok.filter(state => ordersDiffer(state.staticBestOrder, state.timingBestOrder)).length,
      ...(ok.length > 0 ? { bestBeamCost: [...ok].sort(compareRestrictedBeamStates)[0]! } : {}),
      ...(ok.length > 0 ? { bestStaticRepairable: bestBeamState(ok, "static") } : {}),
      ...(accepted.length > 0 ? { bestAccepted: bestBeamState(accepted, "accepted") } : {}),
      sourceSummaries: summarizeBeamSources(ok)
    },
    states,
    limitations: [
      "This is a bounded queue driver over existing search-window semantics; it does not change the deterministic evaluator.",
      "Beam cost prioritizes route-feasible static gain and full-interval timing over selected-only HP.",
      "Accepted states still require deterministic route materialization, path/direction repair, and official runtime trace before route promotion."
    ]
  };
}

export async function expandRestrictedQueue(
  options: ExpandRestrictedQueueOptions
): Promise<ExpandRestrictedQueueReport> {
  const queueReport = JSON.parse(await readFile(options.queue, "utf8")) as RankClosureQueueReport;
  const windowIr = JSON.parse(await readFile(options.windowIr, "utf8")) as WindowIrForExpansion;
  const actions = (windowIr.actions ?? []).sort((left, right) => left.actionIndex - right.actionIndex);
  const maxQueueItems = options.maxQueueItems ?? queueReport.queue.length;
  const maxAddedActions = options.maxAddedActions ?? 2;
  const contextActions = options.contextActions ?? 0;
  const model = options.model ?? "formula-damage-v0";
  const objective = options.objective ?? "score";
  const sideEffects = options.sideEffects ?? "attributed-v0";
  const expansions: RestrictedExpansionRow[] = [];

  for (const item of queueReport.queue.slice(0, maxQueueItems)) {
    const baseActionSet = item.actionSet ?? [];
    const context = restrictedExpansionContext(actions, item, contextActions);
    const extraActions = context.actions
      .map(action => action.actionIndex)
      .filter(actionIndex => !baseActionSet.includes(actionIndex));
    const addedSets = boundedCombinations(extraActions, maxAddedActions);
    for (const addedActionSet of addedSets) {
      const actionSet = [...new Set([...baseActionSet, ...addedActionSet])].sort((left, right) => left - right);
      if (actionSet.length === 0) continue;
      const variantId = `${item.id}+${addedActionSet.length === 0 ? "base" : addedActionSet.join("-")}`;
      try {
        const search = await searchWindow({
          windowIr: options.windowIr,
          replay: options.replay,
          out: options.out,
          startAction: Math.min(...actionSet),
          endAction: Math.max(...actionSet),
          actionSet,
          floors: item.floors,
          optimizableOnly: true,
          model,
          objective,
          sideEffects,
          ...(options.maxActions !== undefined ? { maxActions: options.maxActions } : {}),
          ...(options.project !== undefined ? { project: options.project } : {}),
          ...(options.decodedRoute !== undefined ? { decodedRoute: options.decodedRoute } : {})
        });
        const staticBest = usableStaticRepairableCandidate(search.search.staticRepairableBest);
        const timingBest = usableStaticRepairableCandidate(search.search.staticRepairableTimingBest);
        const costBest = timingBest ?? staticBest;
        const acceptedBest = search.search.staticRepairableAcceptedBest;
        const selectedHpDelta = search.search.improvementOverBaseline.hp;
        const staticBestHpDelta = staticBest?.improvementOverBaseline.hp;
        const timingBestHpDelta = timingBest?.improvementOverBaseline.hp;
        const costBestHpDelta = costBest?.improvementOverBaseline.hp;
        const cost = buildRestrictedSearchCost({
          selectedHpDelta,
          selectedScoreDelta: search.search.improvementOverBaseline.score,
          sourceCandidate: timingBest !== undefined ? "staticRepairableTimingBest" : "staticRepairableBest",
          ...(costBestHpDelta !== undefined ? { staticBestHpDelta: costBestHpDelta } : {}),
          ...(costBest?.improvementOverBaseline.score !== undefined ? { staticBestScoreDelta: costBest.improvementOverBaseline.score } : {}),
          ...(costBest?.fullIntervalGate?.battleDamageDelta !== undefined ? { staticBestBattleDamageDelta: costBest.fullIntervalGate.battleDamageDelta } : {}),
          ...(costBest?.fullIntervalGate?.status !== undefined ? { staticBestGateStatus: costBest.fullIntervalGate.status } : {})
        });
        const staticMissingPenalty = costBestHpDelta === undefined ? 100 : 0;
        const priorityScore = selectedHpDelta
          + (cost?.routeFeasibilityHpLoss ?? 0)
          + (cost?.fullIntervalTimingPenalty ?? 0)
          + (acceptedBest === undefined && selectedHpDelta > 0 ? 25 : 0)
          + staticMissingPenalty;
        expansions.push({
          sourceQueueRank: item.queueRank,
          sourceId: item.id,
          variantId,
          baseActionSet,
          addedActionSet,
          actionSet,
          extraActionCandidates: extraActions,
          contextStartAction: context.startAction,
          contextEndAction: context.endAction,
          startAction: Math.min(...actionSet),
          endAction: Math.max(...actionSet),
          floors: item.floors,
          status: "ok",
          selectedHpDelta,
          ...(staticBestHpDelta !== undefined ? { staticBestHpDelta } : {}),
          ...(timingBestHpDelta !== undefined ? { timingBestHpDelta } : {}),
          ...(acceptedBest !== undefined ? { acceptedBestHpDelta: acceptedBest.improvementOverBaseline.hp } : {}),
          ...(cost !== undefined ? {
            routeFeasibilityHpLoss: cost.routeFeasibilityHpLoss,
            fullIntervalTimingPenalty: cost.fullIntervalTimingPenalty,
            restrictedSearchCostSource: cost.sourceCandidate,
            blockerClass: cost.blockerClass
          } : {}),
          priorityScore,
          costReductionFromSource: item.priorityScore - priorityScore,
          selectedBestOrder: search.search.bestOrder,
          ...(staticBest?.bestOrder !== undefined ? { staticBestOrder: staticBest.bestOrder } : {}),
          ...(timingBest?.bestOrder !== undefined ? { timingBestOrder: timingBest.bestOrder } : {}),
          nextAction: closureWindowNextAction(search)
        });
      } catch (error) {
        expansions.push({
          sourceQueueRank: item.queueRank,
          sourceId: item.id,
          variantId,
          baseActionSet,
          addedActionSet,
          actionSet,
          extraActionCandidates: extraActions,
          contextStartAction: context.startAction,
          contextEndAction: context.endAction,
          startAction: Math.min(...actionSet),
          endAction: Math.max(...actionSet),
          floors: item.floors,
          status: "error",
          error: error instanceof Error ? error.message : String(error),
          nextAction: "Inspect expansion search error before using this variant."
        });
      }
    }
  }

  const ok = expansions.filter(row => row.status === "ok");
  const accepted = ok.filter(row => row.acceptedBestHpDelta !== undefined);
  return {
    source: {
      queue: options.queue,
      windowIr: options.windowIr,
      replay: options.replay,
      ...(options.decodedRoute !== undefined ? { decodedRoute: options.decodedRoute } : {})
    },
    ...(windowIr.towerId !== undefined ? { towerId: windowIr.towerId } : {}),
    ...(windowIr.hard !== undefined ? { hard: windowIr.hard } : {}),
    ...(windowIr.seed !== undefined ? { seed: windowIr.seed } : {}),
    model: "restricted-closure-expansion-v0",
    selection: {
      maxQueueItems,
      maxAddedActions,
      contextActions,
      model,
      objective,
      sideEffects,
      ...(options.maxActions !== undefined ? { maxActions: options.maxActions } : {})
    },
    summary: {
      queueItemCount: Math.min(maxQueueItems, queueReport.queue.length),
      expansionCount: expansions.length,
      failedExpansionCount: expansions.filter(row => row.status === "error").length,
      acceptedExpansionCount: accepted.length,
      restrictedSearchCostSources: countBy(ok.map(row => row.restrictedSearchCostSource ?? "none")),
      ...(ok.length > 0 ? { bestSelected: bestExpansionRow(ok, "selected") } : {}),
      ...(ok.length > 0 ? { bestStaticRepairable: bestExpansionRow(ok, "static") } : {}),
      ...(ok.length > 0 ? { bestCostReduction: bestExpansionRow(ok, "cost-reduction") } : {}),
      sourceSummaries: summarizeExpansionSources(ok)
    },
    expansions,
    limitations: [
      "Expansion only adds same-floor optimizable window-ir actions inside each queue item's current action range plus the requested contextActions radius.",
      "Expansion ranking is diagnostic; it does not materialize or validate decoded routes.",
      "Any accepted expansion still requires deterministic replay and official runtime trace before promotion."
    ]
  };
}

export async function rankClosureQueue(
  options: RankClosureQueueOptions
): Promise<RankClosureQueueReport> {
  const evaluation = JSON.parse(await readFile(options.closureEval, "utf8")) as EvaluateClosureWindowsReport;
  const candidates = evaluation.windows
    .filter(row => row.status === "ok")
    .map(row => closureQueueItem(row))
    .filter((item): item is RestrictedClosureQueueItem => item !== undefined)
    .sort((left, right) => {
      if (left.priorityScore !== right.priorityScore) return right.priorityScore - left.priorityScore;
      if (left.routeFeasibilityHpLoss !== right.routeFeasibilityHpLoss) return right.routeFeasibilityHpLoss - left.routeFeasibilityHpLoss;
      if (left.fullIntervalTimingPenalty !== right.fullIntervalTimingPenalty) return right.fullIntervalTimingPenalty - left.fullIntervalTimingPenalty;
      return left.startAction - right.startAction;
    });
  const queue = candidates.slice(0, options.maxItems ?? candidates.length)
    .map((item, index) => ({ ...item, queueRank: index + 1 }));
  const zeroCostNoopCount = evaluation.windows.filter(row =>
    row.status === "ok" &&
    (row.selectedHpDelta ?? 0) === 0 &&
    (row.staticBestHpDelta ?? 0) === 0 &&
    (row.fullIntervalTimingPenalty ?? 0) === 0
  ).length;
  return {
    source: {
      closureEval: options.closureEval,
      ...(evaluation.source.windowIr !== undefined ? { windowIr: evaluation.source.windowIr } : {}),
      ...(evaluation.source.replay !== undefined ? { replay: evaluation.source.replay } : {}),
      ...(evaluation.source.decodedRoute !== undefined ? { decodedRoute: evaluation.source.decodedRoute } : {})
    },
    ...(evaluation.towerId !== undefined ? { towerId: evaluation.towerId } : {}),
    ...(evaluation.hard !== undefined ? { hard: evaluation.hard } : {}),
    ...(evaluation.seed !== undefined ? { seed: evaluation.seed } : {}),
    model: "restricted-closure-queue-v0",
    options: {
      ...(options.maxItems !== undefined ? { maxItems: options.maxItems } : {})
    },
    summary: {
      inputWindowCount: evaluation.windows.length,
      queuedItemCount: queue.length,
      acceptedCandidateCount: evaluation.windows.filter(row => row.acceptedBestHpDelta !== undefined).length,
      zeroCostNoopCount,
      restrictedSearchCostSources: countBy(queue.map(item => item.restrictedSearchCostSource ?? "none")),
      ...(queue[0] !== undefined ? { topItem: queue[0] } : {})
    },
    queue,
    limitations: [
      "Queue priority is a diagnostic search-order heuristic, not an accepted route score.",
      "Items with no accepted handoff still need a restricted search objective that charges route feasibility and timing cost.",
      "Any resulting route must pass deterministic replay and official runtime trace before promotion."
    ]
  };
}

function summarizeExpansionSources(rows: RestrictedExpansionRow[]): RestrictedExpansionSourceSummary[] {
  const bySource = new Map<string, RestrictedExpansionSourceSummary>();
  for (const row of rows) {
    const existing = bySource.get(row.sourceId) ?? {
      sourceQueueRank: row.sourceQueueRank,
      sourceId: row.sourceId,
      expansionCount: 0,
      acceptedExpansionCount: 0,
      bestSelectedHpDelta: Number.NEGATIVE_INFINITY,
      bestStaticBestHpDelta: Number.NEGATIVE_INFINITY,
      bestCostReductionFromSource: Number.NEGATIVE_INFINITY
    };
    existing.expansionCount += 1;
    if (row.acceptedBestHpDelta !== undefined) existing.acceptedExpansionCount += 1;
    existing.bestSelectedHpDelta = Math.max(existing.bestSelectedHpDelta, row.selectedHpDelta ?? Number.NEGATIVE_INFINITY);
    existing.bestStaticBestHpDelta = Math.max(existing.bestStaticBestHpDelta, row.staticBestHpDelta ?? Number.NEGATIVE_INFINITY);
    const costReduction = row.costReductionFromSource ?? Number.NEGATIVE_INFINITY;
    if (costReduction > existing.bestCostReductionFromSource) {
      existing.bestCostReductionFromSource = costReduction;
      existing.bestVariantId = row.variantId;
    }
    bySource.set(row.sourceId, existing);
  }
  return [...bySource.values()].sort((left, right) => left.sourceQueueRank - right.sourceQueueRank);
}

function closureQueueItem(row: ClosureWindowSearchRow): RestrictedClosureQueueItem | undefined {
  const selectedHpDelta = row.selectedHpDelta ?? 0;
  const staticBestHpDelta = row.staticBestHpDelta ?? 0;
  const routeFeasibilityHpLoss = row.restrictedSearchCost?.routeFeasibilityHpLoss ?? Math.max(0, selectedHpDelta - staticBestHpDelta);
  const routeFeasibilityScoreLoss = row.restrictedSearchCost?.routeFeasibilityScoreLoss ?? Math.max(0, (row.selectedScoreDelta ?? 0) - (row.staticBestScoreDelta ?? 0));
  const fullIntervalTimingPenalty = row.restrictedSearchCost?.fullIntervalTimingPenalty ?? 0;
  const restrictedSearchCostSource = row.restrictedSearchCost?.sourceCandidate;
  const blockerClass = row.restrictedSearchCost?.blockerClass ?? "none";
  const hasSearchSignal = selectedHpDelta > 0 || routeFeasibilityHpLoss > 0 || fullIntervalTimingPenalty > 0;
  const acceptedPenalty = hasSearchSignal && row.acceptedBestHpDelta === undefined ? 25 : 0;
  const priorityScore = selectedHpDelta + routeFeasibilityHpLoss + fullIntervalTimingPenalty + acceptedPenalty;
  if (priorityScore <= 0 && blockerClass === "none") return undefined;
  const item: RestrictedClosureQueueItem = {
    queueRank: 0,
    id: row.id,
    ...(row.actionSet !== undefined ? { actionSet: row.actionSet } : {}),
    startAction: row.startAction,
    endAction: row.endAction,
    floors: row.floors,
    selectedHpDelta,
    staticBestHpDelta,
    ...(row.acceptedBestHpDelta !== undefined ? { acceptedBestHpDelta: row.acceptedBestHpDelta } : {}),
    routeFeasibilityHpLoss,
    routeFeasibilityScoreLoss,
    fullIntervalTimingPenalty,
    ...(restrictedSearchCostSource !== undefined ? { restrictedSearchCostSource } : {}),
    blockerClass,
    priorityScore,
    priorityComponents: {
      selectedHpDelta,
      routeFeasibilityHpLoss,
      fullIntervalTimingPenalty,
      acceptedPenalty
    },
    ...(row.selectedBestOrder !== undefined ? { selectedBestOrder: row.selectedBestOrder } : {}),
    ...(row.staticBestOrder !== undefined ? { staticBestOrder: row.staticBestOrder } : {}),
    nextAction: row.nextAction
  };
  return item;
}

function usableStaticRepairableCandidate(
  candidate: Awaited<ReturnType<typeof searchWindow>>["search"]["staticRepairableBest"]
): NonNullable<Awaited<ReturnType<typeof searchWindow>>["search"]["staticRepairableBest"]> | undefined {
  if (candidate === undefined) return undefined;
  if (candidate.completeFullOrders <= 0) return undefined;
  if (candidate.bestOrder.length === 0) return undefined;
  if (!candidate.plan.complete) return undefined;
  return candidate;
}

function boundedCombinations(values: number[], maxSize: number): number[][] {
  const output: number[][] = [[]];
  const visit = (start: number, current: number[]): void => {
    if (current.length >= maxSize) return;
    for (let index = start; index < values.length; index += 1) {
      const value = values[index];
      if (value === undefined) continue;
      const next = [...current, value];
      output.push(next);
      visit(index + 1, next);
    }
  };
  visit(0, []);
  return output;
}

function restrictedExpansionContext(
  actions: NonNullable<WindowIrForExpansion["actions"]>,
  item: RestrictedClosureQueueItem,
  contextActions: number
): { actions: NonNullable<WindowIrForExpansion["actions"]>; startAction: number; endAction: number } {
  const eligible = actions
    .filter(action => item.floors.includes(action.floorId))
    .filter(action => action.optimizable === true)
    .sort((left, right) => left.actionIndex - right.actionIndex);
  const firstInRange = eligible.findIndex(action => action.actionIndex >= item.startAction);
  const lastInRange = findLastIndex(eligible, action => action.actionIndex <= item.endAction);
  if (firstInRange < 0 || lastInRange < firstInRange) {
    return { actions: [], startAction: item.startAction, endAction: item.endAction };
  }

  const startIndex = Math.max(0, firstInRange - contextActions);
  const endIndex = Math.min(eligible.length - 1, lastInRange + contextActions);
  const contextActionsSlice = eligible.slice(startIndex, endIndex + 1);
  return {
    actions: contextActionsSlice,
    startAction: contextActionsSlice[0]?.actionIndex ?? item.startAction,
    endAction: contextActionsSlice[contextActionsSlice.length - 1]?.actionIndex ?? item.endAction
  };
}

function findLastIndex<T>(values: T[], predicate: (value: T) => boolean): number {
  for (let index = values.length - 1; index >= 0; index -= 1) {
    const value = values[index];
    if (value !== undefined && predicate(value)) return index;
  }
  return -1;
}

async function evaluateRestrictedBeamState(options: {
  options: RestrictedBeamQueueOptions;
  item: RestrictedClosureQueueItem;
  model: "baseline-delta-v0" | "formula-damage-v0";
  objective: "score" | "min-hp";
  sideEffects: "boundary" | "strict" | "attributed-v0";
  baseActionSet: number[];
  addedActionSet: number[];
  actionSet: number[];
  extraActionCandidates: number[];
  context: { startAction: number; endAction: number };
  depth: number;
  parentStateId?: string;
}): Promise<RestrictedBeamState> {
  const stateId = `${options.item.id}:d${options.depth}:${options.addedActionSet.length === 0 ? "base" : options.addedActionSet.join("-")}`;
  try {
    const search = await searchWindow({
      windowIr: options.options.windowIr,
      replay: options.options.replay,
      out: options.options.out,
      startAction: Math.min(...options.actionSet),
      endAction: Math.max(...options.actionSet),
      actionSet: options.actionSet,
      floors: options.item.floors,
      optimizableOnly: true,
      model: options.model,
      objective: options.objective,
      sideEffects: options.sideEffects,
      ...(options.options.maxActions !== undefined ? { maxActions: options.options.maxActions } : {}),
      ...(options.options.project !== undefined ? { project: options.options.project } : {}),
      ...(options.options.decodedRoute !== undefined ? { decodedRoute: options.options.decodedRoute } : {})
    });
    const staticBest = usableStaticRepairableCandidate(search.search.staticRepairableBest);
    const timingBest = usableStaticRepairableCandidate(search.search.staticRepairableTimingBest);
    const costBest = timingBest ?? staticBest;
    const acceptedBest = search.search.staticRepairableAcceptedBest;
    const selectedHpDelta = search.search.improvementOverBaseline.hp;
    const selectedScoreDelta = search.search.improvementOverBaseline.score;
    const staticBestHpDelta = staticBest?.improvementOverBaseline.hp;
    const staticBestScoreDelta = staticBest?.improvementOverBaseline.score;
    const staticBestBattleDamageDelta = staticBest?.fullIntervalGate?.battleDamageDelta;
    const timingBestHpDelta = timingBest?.improvementOverBaseline.hp;
    const timingBestScoreDelta = timingBest?.improvementOverBaseline.score;
    const timingBestBattleDamageDelta = timingBest?.fullIntervalGate?.battleDamageDelta;
    const costBestHpDelta = costBest?.improvementOverBaseline.hp;
    const costBestScoreDelta = costBest?.improvementOverBaseline.score;
    const costBestBattleDamageDelta = costBest?.fullIntervalGate?.battleDamageDelta;
    const cost = buildRestrictedSearchCost({
      selectedHpDelta,
      selectedScoreDelta,
      sourceCandidate: timingBest !== undefined ? "staticRepairableTimingBest" : "staticRepairableBest",
      ...(costBestHpDelta !== undefined ? { staticBestHpDelta: costBestHpDelta } : {}),
      ...(costBestScoreDelta !== undefined ? { staticBestScoreDelta: costBestScoreDelta } : {}),
      ...(costBestBattleDamageDelta !== undefined ? { staticBestBattleDamageDelta: costBestBattleDamageDelta } : {}),
      ...(costBest?.fullIntervalGate?.status !== undefined ? { staticBestGateStatus: costBest.fullIntervalGate.status } : {})
    });
    const staticMissingPenalty = costBestHpDelta === undefined ? 100 : 0;
    const acceptedPenalty = acceptedBest === undefined && selectedHpDelta > 0 ? 25 : 0;
    const routeFeasibilityHpLoss = cost?.routeFeasibilityHpLoss ?? Math.max(0, selectedHpDelta - (costBestHpDelta ?? 0));
    const routeFeasibilityScoreLoss = cost?.routeFeasibilityScoreLoss ?? Math.max(0, selectedScoreDelta - (costBestScoreDelta ?? 0));
    const fullIntervalTimingPenalty = cost?.fullIntervalTimingPenalty ?? 0;
    const staticGainCredit = Math.max(0, costBestHpDelta ?? 0);
    const beamCost = routeFeasibilityHpLoss
      + fullIntervalTimingPenalty
      + acceptedPenalty
      + staticMissingPenalty
      - staticGainCredit;
    const diagnosticPriority = selectedHpDelta
      + routeFeasibilityHpLoss
      + fullIntervalTimingPenalty
      + acceptedPenalty
      + staticMissingPenalty;
    return {
      sourceQueueRank: options.item.queueRank,
      sourceId: options.item.id,
      stateId,
      ...(options.parentStateId !== undefined ? { parentStateId: options.parentStateId } : {}),
      depth: options.depth,
      addedActionSet: options.addedActionSet,
      actionSet: options.actionSet,
      extraActionCandidates: options.extraActionCandidates,
      contextStartAction: options.context.startAction,
      contextEndAction: options.context.endAction,
      startAction: Math.min(...options.actionSet),
      endAction: Math.max(...options.actionSet),
      floors: options.item.floors,
      status: "ok",
      selectedHpDelta,
      selectedScoreDelta,
      ...(staticBestHpDelta !== undefined ? { staticBestHpDelta } : {}),
      ...(staticBestScoreDelta !== undefined ? { staticBestScoreDelta } : {}),
      ...(timingBestHpDelta !== undefined ? { timingBestHpDelta } : {}),
      ...(timingBestScoreDelta !== undefined ? { timingBestScoreDelta } : {}),
      ...(acceptedBest !== undefined ? {
        acceptedBestHpDelta: acceptedBest.improvementOverBaseline.hp,
        acceptedBestScoreDelta: acceptedBest.improvementOverBaseline.score
      } : {}),
      ...(cost !== undefined ? {
        routeFeasibilityHpLoss,
        routeFeasibilityScoreLoss,
        fullIntervalTimingPenalty,
        ...(costBest?.fullIntervalGate?.status !== undefined ? { staticBestGateStatus: costBest.fullIntervalGate.status } : {}),
        ...(costBestBattleDamageDelta !== undefined ? { staticBestBattleDamageDelta: costBestBattleDamageDelta } : {}),
        ...(timingBest?.fullIntervalGate?.status !== undefined ? { timingBestGateStatus: timingBest.fullIntervalGate.status } : {}),
        ...(timingBestBattleDamageDelta !== undefined ? { timingBestBattleDamageDelta } : {}),
        blockerClass: cost.blockerClass
      } : {}),
      beamCost,
      beamCostComponents: {
        sourceCandidate: cost?.sourceCandidate ?? (timingBest !== undefined ? "staticRepairableTimingBest" : "staticRepairableBest"),
        routeFeasibilityHpLoss,
        routeFeasibilityScoreLoss,
        fullIntervalTimingPenalty,
        acceptedPenalty,
        staticMissingPenalty,
        staticGainCredit
      },
      diagnosticPriority,
      selectedBestOrder: search.search.bestOrder,
      ...(staticBest?.bestOrder !== undefined ? { staticBestOrder: staticBest.bestOrder } : {}),
      ...(timingBest?.bestOrder !== undefined ? { timingBestOrder: timingBest.bestOrder } : {}),
      nextAction: closureWindowNextAction(search)
    };
  } catch (error) {
    return {
      sourceQueueRank: options.item.queueRank,
      sourceId: options.item.id,
      stateId,
      ...(options.parentStateId !== undefined ? { parentStateId: options.parentStateId } : {}),
      depth: options.depth,
      addedActionSet: options.addedActionSet,
      actionSet: options.actionSet,
      extraActionCandidates: options.extraActionCandidates,
      contextStartAction: options.context.startAction,
      contextEndAction: options.context.endAction,
      startAction: Math.min(...options.actionSet),
      endAction: Math.max(...options.actionSet),
      floors: options.item.floors,
      status: "error",
      error: error instanceof Error ? error.message : String(error),
      nextAction: "Inspect restricted beam state error before expanding this branch."
    };
  }
}

function compareRestrictedBeamStates(left: RestrictedBeamState, right: RestrictedBeamState): number {
  const leftCost = left.beamCost ?? Number.POSITIVE_INFINITY;
  const rightCost = right.beamCost ?? Number.POSITIVE_INFINITY;
  if (leftCost !== rightCost) return leftCost - rightCost;
  const leftStatic = left.staticBestHpDelta ?? Number.NEGATIVE_INFINITY;
  const rightStatic = right.staticBestHpDelta ?? Number.NEGATIVE_INFINITY;
  if (leftStatic !== rightStatic) return rightStatic - leftStatic;
  const leftSelected = left.selectedHpDelta ?? Number.NEGATIVE_INFINITY;
  const rightSelected = right.selectedHpDelta ?? Number.NEGATIVE_INFINITY;
  if (leftSelected !== rightSelected) return rightSelected - leftSelected;
  return left.actionSet.length - right.actionSet.length;
}

function bestBeamState(
  rows: RestrictedBeamState[],
  kind: "static" | "accepted"
): RestrictedBeamState {
  return [...rows].sort((left, right) => {
    const leftValue = kind === "accepted"
      ? left.acceptedBestHpDelta ?? Number.NEGATIVE_INFINITY
      : left.staticBestHpDelta ?? Number.NEGATIVE_INFINITY;
    const rightValue = kind === "accepted"
      ? right.acceptedBestHpDelta ?? Number.NEGATIVE_INFINITY
      : right.staticBestHpDelta ?? Number.NEGATIVE_INFINITY;
    if (leftValue !== rightValue) return rightValue - leftValue;
    return compareRestrictedBeamStates(left, right);
  })[0] ?? rows[0]!;
}

function summarizeBeamSources(rows: RestrictedBeamState[]): RestrictedBeamSourceSummary[] {
  const bySource = new Map<string, RestrictedBeamSourceSummary>();
  for (const row of rows) {
    const existing = bySource.get(row.sourceId) ?? {
      sourceQueueRank: row.sourceQueueRank,
      sourceId: row.sourceId,
      evaluatedStateCount: 0,
      acceptedStateCount: 0,
      bestBeamCost: Number.POSITIVE_INFINITY,
      bestStaticBestHpDelta: Number.NEGATIVE_INFINITY
    };
    existing.evaluatedStateCount += 1;
    if (row.acceptedBestHpDelta !== undefined) existing.acceptedStateCount += 1;
    existing.bestStaticBestHpDelta = Math.max(existing.bestStaticBestHpDelta, row.staticBestHpDelta ?? Number.NEGATIVE_INFINITY);
    const beamCost = row.beamCost ?? Number.POSITIVE_INFINITY;
    if (beamCost < existing.bestBeamCost) {
      existing.bestBeamCost = beamCost;
      existing.bestStateId = row.stateId;
    }
    bySource.set(row.sourceId, existing);
  }
  return [...bySource.values()].sort((left, right) => left.sourceQueueRank - right.sourceQueueRank);
}

function actionSetKey(actionSet: number[]): string {
  return [...actionSet].sort((left, right) => left - right).join(",");
}

function ordersDiffer(left: number[] | undefined, right: number[] | undefined): boolean {
  if (left === undefined || right === undefined) return false;
  if (left.length !== right.length) return true;
  return left.some((value, index) => value !== right[index]);
}

function bestExpansionRow(
  rows: RestrictedExpansionRow[],
  kind: "selected" | "static" | "cost-reduction"
): RestrictedExpansionRow {
  return [...rows].sort((left, right) => {
    const leftValue = expansionRowValue(left, kind);
    const rightValue = expansionRowValue(right, kind);
    if (leftValue !== rightValue) return rightValue - leftValue;
    if (left.sourceQueueRank !== right.sourceQueueRank) return left.sourceQueueRank - right.sourceQueueRank;
    return left.actionSet.length - right.actionSet.length;
  })[0] ?? rows[0]!;
}

function expansionRowValue(row: RestrictedExpansionRow, kind: "selected" | "static" | "cost-reduction"): number {
  if (kind === "static") return row.staticBestHpDelta ?? Number.NEGATIVE_INFINITY;
  if (kind === "cost-reduction") return row.costReductionFromSource ?? Number.NEGATIVE_INFINITY;
  return row.selectedHpDelta ?? Number.NEGATIVE_INFINITY;
}

export async function evaluateClosureWindows(
  options: EvaluateClosureWindowsOptions
): Promise<EvaluateClosureWindowsReport> {
  const closureReport = JSON.parse(await readFile(options.closureWindows, "utf8")) as ClosureWindowReport;
  const model = options.model ?? "formula-damage-v0";
  const objective = options.objective ?? "score";
  const sideEffects = options.sideEffects ?? "attributed-v0";
  const selectedWindows = closureReport.windows.slice(0, options.maxWindows ?? closureReport.windows.length);
  const rows: ClosureWindowSearchRow[] = [];

  for (const window of selectedWindows) {
    try {
      const searchFloors = options.useRange === true
        ? window.recommendedSearchWindow.floors
        : window.floors;
      const searchOptions = {
        windowIr: closureReport.source.windowIr,
        replay: options.replay,
        out: options.out,
        startAction: window.recommendedSearchWindow.startAction,
        endAction: window.recommendedSearchWindow.endAction,
        ...(options.useRange === true ? {} : { actionSet: window.closureActionIndices }),
        floors: searchFloors,
        optimizableOnly: window.recommendedSearchWindow.optimizableOnly,
        model,
        objective,
        sideEffects,
        ...(options.maxActions !== undefined ? { maxActions: options.maxActions } : {}),
        ...(options.project !== undefined ? { project: options.project } : {}),
        ...(options.decodedRoute !== undefined ? { decodedRoute: options.decodedRoute } : {})
      };
      const search = await searchWindow(searchOptions);
        const staticBest = usableStaticRepairableCandidate(search.search.staticRepairableBest);
        const timingBest = usableStaticRepairableCandidate(search.search.staticRepairableTimingBest);
        const staticSummary = search.search.staticRepairableSummary;
        const costBest = timingBest ?? staticBest;
        const acceptedBest = search.search.staticRepairableAcceptedBest;
        const selectedHpDelta = search.search.improvementOverBaseline.hp;
        const selectedScoreDelta = search.search.improvementOverBaseline.score;
      const staticBestHpDelta = staticBest?.improvementOverBaseline.hp;
      const staticBestScoreDelta = staticBest?.improvementOverBaseline.score;
      const staticBestBattleDamageDelta = staticBest?.fullIntervalGate?.battleDamageDelta;
      const timingBestHpDelta = timingBest?.improvementOverBaseline.hp;
      const timingBestScoreDelta = timingBest?.improvementOverBaseline.score;
      const timingBestBattleDamageDelta = timingBest?.fullIntervalGate?.battleDamageDelta;
      const costBestHpDelta = costBest?.improvementOverBaseline.hp;
      const costBestScoreDelta = costBest?.improvementOverBaseline.score;
      const costBestBattleDamageDelta = costBest?.fullIntervalGate?.battleDamageDelta;
      const preserveInterleaveRepairReadiness = extractPreserveInterleaveRepairReadiness(search);
      const restrictedSearchCostOptions: {
        selectedHpDelta: number;
        selectedScoreDelta: number;
        sourceCandidate?: "staticRepairableBest" | "staticRepairableTimingBest";
        staticBestHpDelta?: number;
        staticBestScoreDelta?: number;
        staticBestBattleDamageDelta?: number;
        staticBestGateStatus?: string;
      } = {
        selectedHpDelta,
        selectedScoreDelta,
        sourceCandidate: timingBest !== undefined ? "staticRepairableTimingBest" : "staticRepairableBest"
      };
      if (costBestHpDelta !== undefined) restrictedSearchCostOptions.staticBestHpDelta = costBestHpDelta;
      if (costBestScoreDelta !== undefined) restrictedSearchCostOptions.staticBestScoreDelta = costBestScoreDelta;
      if (costBestBattleDamageDelta !== undefined) restrictedSearchCostOptions.staticBestBattleDamageDelta = costBestBattleDamageDelta;
      if (costBest?.fullIntervalGate?.status !== undefined) restrictedSearchCostOptions.staticBestGateStatus = costBest.fullIntervalGate.status;
      const restrictedSearchCost = buildRestrictedSearchCost(restrictedSearchCostOptions);
      rows.push({
        id: window.id,
        rank: window.rank,
        blockedActionIndex: window.blockedActionIndex,
        prerequisiteActionIndices: window.prerequisiteActionIndices,
        closureActionIndices: window.closureActionIndices,
        startAction: window.recommendedSearchWindow.startAction,
        endAction: window.recommendedSearchWindow.endAction,
        ...(options.useRange === true ? {} : { actionSet: window.closureActionIndices }),
        floors: searchFloors,
        status: "ok",
        selectedHpDelta,
        selectedScoreDelta,
        selectedBestOrder: search.search.bestOrder,
        ...(staticBest !== undefined
          ? {
              staticCompleteFullOrders: staticBest.completeFullOrders,
              staticBestOrder: staticBest.bestOrder,
              staticBestHpDelta: staticBest.improvementOverBaseline.hp,
              staticBestScoreDelta: staticBest.improvementOverBaseline.score,
              ...(staticSummary !== undefined ? {
                staticRepairableGateAcceptedCount: staticSummary.gateAcceptedCount,
                staticRepairableGateRejectedCount: staticSummary.gateRejectedCount,
                staticRepairablePositiveObjectiveCount: staticSummary.positiveObjectiveCount,
                staticRepairablePositiveAcceptedCount: staticSummary.positiveAcceptedCount,
                ...(staticSummary.bestTimingPenalty !== undefined ? { staticRepairableBestTimingPenalty: staticSummary.bestTimingPenalty } : {}),
                ...(staticSummary.bestPositiveTimingPenalty !== undefined ? { staticRepairableBestPositiveTimingPenalty: staticSummary.bestPositiveTimingPenalty } : {})
              } : {}),
              ...(staticBest.fullIntervalGate?.status !== undefined ? { staticBestGateStatus: staticBest.fullIntervalGate.status } : {}),
              ...(staticBestBattleDamageDelta !== undefined ? { staticBestBattleDamageDelta } : {})
            }
          : {}),
        ...(timingBest !== undefined
          ? {
              timingBestOrder: timingBest.bestOrder,
              timingBestHpDelta: timingBest.improvementOverBaseline.hp,
              timingBestScoreDelta: timingBest.improvementOverBaseline.score,
              ...(timingBest.fullIntervalGate?.status !== undefined ? { timingBestGateStatus: timingBest.fullIntervalGate.status } : {}),
              ...(timingBestBattleDamageDelta !== undefined ? { timingBestBattleDamageDelta } : {})
            }
          : {}),
        ...(restrictedSearchCost !== undefined
          ? {
              routeFeasibilityHpLoss: restrictedSearchCost.routeFeasibilityHpLoss,
              routeFeasibilityScoreLoss: restrictedSearchCost.routeFeasibilityScoreLoss,
              fullIntervalTimingPenalty: restrictedSearchCost.fullIntervalTimingPenalty,
              restrictedSearchCost
            }
          : {}),
        ...(acceptedBest !== undefined
          ? {
              acceptedBestOrder: acceptedBest.bestOrder,
              acceptedBestHpDelta: acceptedBest.improvementOverBaseline.hp,
              acceptedBestScoreDelta: acceptedBest.improvementOverBaseline.score,
              ...(acceptedBest.fullIntervalGate?.status !== undefined ? { acceptedBestGateStatus: acceptedBest.fullIntervalGate.status } : {})
            }
          : {}),
        ...(preserveInterleaveRepairReadiness !== undefined ? { preserveInterleaveRepairReadiness } : {}),
        sourceSignal: window.sourceSignal,
        nextAction: closureWindowNextAction(search)
      });
    } catch (error) {
      rows.push({
        id: window.id,
        rank: window.rank,
        blockedActionIndex: window.blockedActionIndex,
        prerequisiteActionIndices: window.prerequisiteActionIndices,
        closureActionIndices: window.closureActionIndices,
        startAction: window.recommendedSearchWindow.startAction,
        endAction: window.recommendedSearchWindow.endAction,
        floors: options.useRange === true ? window.recommendedSearchWindow.floors : window.floors,
        status: "error",
        error: error instanceof Error ? error.message : String(error),
        sourceSignal: window.sourceSignal,
        nextAction: "Inspect the search-window error before using this closure window."
      });
    }
  }

  const ok = rows.filter(row => row.status === "ok");
  const accepted = ok.filter(row => row.acceptedBestHpDelta !== undefined);
  const staticComplete = ok.filter(row => (row.staticCompleteFullOrders ?? 0) > 0);
  return {
    source: {
      closureWindows: options.closureWindows,
      windowIr: closureReport.source.windowIr,
      replay: options.replay,
      ...(options.decodedRoute !== undefined ? { decodedRoute: options.decodedRoute } : {})
    },
    ...(closureReport.towerId !== undefined ? { towerId: closureReport.towerId } : {}),
    ...(closureReport.hard !== undefined ? { hard: closureReport.hard } : {}),
    ...(closureReport.seed !== undefined ? { seed: closureReport.seed } : {}),
    model: "dependency-closure-window-search-v0",
    selection: {
      ...(options.maxWindows !== undefined ? { maxWindows: options.maxWindows } : {}),
      model,
      objective,
      sideEffects,
      ...(options.maxActions !== undefined ? { maxActions: options.maxActions } : {}),
      selectionMode: options.useRange === true ? "range" : "action-set"
    },
    summary: {
      inputWindowCount: closureReport.windows.length,
      attemptedWindowCount: rows.length,
      failedWindowCount: rows.filter(row => row.status === "error").length,
      windowsWithStaticComplete: staticComplete.length,
      windowsWithAcceptedBest: accepted.length,
      restrictedSearchCostSources: countBy(ok.map(row => row.restrictedSearchCost?.sourceCandidate ?? "none")),
      timingBestDifferentCount: ok.filter(row => ordersDiffer(row.staticBestOrder, row.timingBestOrder)).length,
      staticRepairableDistribution: summarizeClosureStaticRepairableDistribution(ok),
      preserveInterleaveReadiness: summarizeClosurePreserveInterleaveReadiness(ok),
      ...(ok.length > 0 ? { bestSelected: bestClosureRow(ok, objective, "selected") } : {}),
      ...(staticComplete.length > 0 ? { bestStaticRepairable: bestClosureRow(staticComplete, objective, "static") } : {}),
      ...(accepted.length > 0 ? { bestAccepted: bestClosureRow(accepted, objective, "accepted") } : {}),
      ...(ok.some(row => row.routeFeasibilityHpLoss !== undefined)
        ? { maxRouteFeasibilityHpLoss: bestClosureRow(ok, objective, "route-feasibility-loss") }
        : {}),
      ...(ok.some(row => row.fullIntervalTimingPenalty !== undefined)
        ? { maxFullIntervalTimingPenalty: bestClosureRow(ok, objective, "full-interval-timing") }
        : {})
    },
    windows: rows,
    limitations: [
      "This batch runner summarizes search-window reports; it does not materialize decoded routes.",
      "Accepted rows still need deterministic replay and official runtime trace before route promotion.",
      "Zero-gain static-repairable rows are useful dependency evidence but not route improvements."
    ]
  };
}

function summarizeClosureStaticRepairableDistribution(rows: ClosureWindowSearchRow[]): ClosureStaticRepairableDistributionSummary {
  const withSummary = rows.filter(row => row.staticRepairablePositiveObjectiveCount !== undefined);
  const withoutPositive = withSummary.filter(row => (row.staticRepairablePositiveObjectiveCount ?? 0) === 0);
  const bestGap = withoutPositive
    .filter(row => row.selectedHpDelta !== undefined)
    .sort((left, right) => {
      const leftGap = (left.selectedHpDelta ?? 0) - (left.staticBestHpDelta ?? 0);
      const rightGap = (right.selectedHpDelta ?? 0) - (right.staticBestHpDelta ?? 0);
      if (leftGap !== rightGap) return rightGap - leftGap;
      return (right.selectedHpDelta ?? Number.NEGATIVE_INFINITY) - (left.selectedHpDelta ?? Number.NEGATIVE_INFINITY);
    })[0];
  return {
    windowsWithSummary: withSummary.length,
    windowsWithPositiveObjective: withSummary.filter(row => (row.staticRepairablePositiveObjectiveCount ?? 0) > 0).length,
    windowsWithPositiveAccepted: withSummary.filter(row => (row.staticRepairablePositiveAcceptedCount ?? 0) > 0).length,
    totalStaticCompleteFullOrders: sumNumbers(withSummary.map(row => row.staticCompleteFullOrders)),
    totalGateAcceptedOrders: sumNumbers(withSummary.map(row => row.staticRepairableGateAcceptedCount)),
    totalGateRejectedOrders: sumNumbers(withSummary.map(row => row.staticRepairableGateRejectedCount)),
    totalPositiveObjectiveOrders: sumNumbers(withSummary.map(row => row.staticRepairablePositiveObjectiveCount)),
    totalPositiveAcceptedOrders: sumNumbers(withSummary.map(row => row.staticRepairablePositiveAcceptedCount)),
    ...(bestGap !== undefined && bestGap.selectedHpDelta !== undefined
      ? {
          bestSelectedStaticGapWithoutPositiveObjective: {
            id: bestGap.id,
            rank: bestGap.rank,
            startAction: bestGap.startAction,
            endAction: bestGap.endAction,
            selectedHpDelta: bestGap.selectedHpDelta,
            ...(bestGap.staticBestHpDelta !== undefined ? { staticBestHpDelta: bestGap.staticBestHpDelta } : {}),
            selectedStaticHpGap: bestGap.selectedHpDelta - (bestGap.staticBestHpDelta ?? 0),
            ...(bestGap.staticCompleteFullOrders !== undefined ? { staticCompleteFullOrders: bestGap.staticCompleteFullOrders } : {}),
            blockedActionIndex: bestGap.blockedActionIndex
          }
        }
      : {})
  };
}

function extractPreserveInterleaveRepairReadiness(
  search: Awaited<ReturnType<typeof searchWindow>>
): ClosureWindowSearchRow["preserveInterleaveRepairReadiness"] | undefined {
  const draft = search.decodedRouteSpliceDraft?.preserveInterleaveDraft;
  const readiness = draft?.conflictAudit.routeRepairReadiness;
  if (draft === undefined || readiness === undefined) return undefined;
  const materialization = draft.rerouteMaterializationDraft;
  return {
    stage: readiness.stage,
    deterministicReplayReady: readiness.deterministicReplayReady,
    preservedOriginalActionCount: draft.preservedOriginalActionCount,
    insertedReplacementActionCount: draft.insertedReplacementActionCount,
    actionCount: draft.actionCount,
    directMoveBlockedCount: readiness.directMove.blockedCount,
    controlTimingEvidenceAppliedCount: readiness.controlTimingPolicy.appliedCount,
    cardinalDirectionCheckedCount: readiness.cardinalPositionReplay.checkedDirectionCount,
    cardinalDirectionBlockedCount: readiness.cardinalPositionReplay.blockedDirectionCount,
    cardinalPositionDivergenceCount: readiness.cardinalPositionReplay.positionDivergenceCount,
    cardinalPositionDivergenceBlockedCount: readiness.cardinalPositionReplay.positionDivergenceSummary.blockedDivergenceCount,
    cardinalPositionDivergencePassableCount: readiness.cardinalPositionReplay.positionDivergenceSummary.passableDivergenceCount,
    ...(readiness.cardinalPositionReplay.positionDivergenceSummary.maxManhattanDistance !== undefined
      ? { cardinalPositionDivergenceMaxDistance: readiness.cardinalPositionReplay.positionDivergenceSummary.maxManhattanDistance }
      : {}),
    cardinalPositionDivergenceClassifications: readiness.cardinalPositionReplay.positionDivergenceSummary.classificationCounts,
    cardinalPositionDivergenceSeverities: readiness.cardinalPositionReplay.positionDivergenceSummary.severityCounts,
    cardinalRerouteAuditCount: readiness.cardinalPositionReplay.rerouteAuditCount,
    cardinalRerouteReachableCount: readiness.cardinalPositionReplay.rerouteReachableCount,
    cardinalRerouteBlockedCount: readiness.cardinalPositionReplay.rerouteBlockedCount,
    preservedInteractionCount: readiness.cardinalPositionReplay.preservedInteractionCount,
    autoAttributedPickupCount: readiness.itemMapReplay.autoAttributedPickupCount,
    itemMapBlockedCount: readiness.itemMapReplay.blockedCount,
    deterministicSegmentReplayable: readiness.deterministicSegmentReplay.replayable,
    deterministicSegmentCheckedActionCount: readiness.deterministicSegmentReplay.checkedActionCount,
    deterministicSegmentBlockerCount: readiness.deterministicSegmentReplay.blockerCount,
    ...(readiness.deterministicSegmentReplay.reroutePrefixReplay !== undefined
      ? {
          reroutePrefixReplayAuditCount: readiness.deterministicSegmentReplay.reroutePrefixReplay.auditCount,
          reroutePrefixReplayReachableCount: readiness.deterministicSegmentReplay.reroutePrefixReplay.reachableCount,
          reroutePrefixReplayBlockedCount: readiness.deterministicSegmentReplay.reroutePrefixReplay.blockedCount,
          reroutePrefixReplacementStepCount: readiness.deterministicSegmentReplay.reroutePrefixReplay.replacementStepCount,
          reroutePrefixNetStepDelta: readiness.deterministicSegmentReplay.reroutePrefixReplay.netStepDelta,
          reroutePrefixReadyForNextSegmentReplay: readiness.deterministicSegmentReplay.reroutePrefixReplay.readyForNextSegmentReplay,
          rerouteSuffixReplayReadyCount: readiness.deterministicSegmentReplay.reroutePrefixReplay.suffixReplayReadyCount,
          rerouteSuffixReplayBlockedCount: readiness.deterministicSegmentReplay.reroutePrefixReplay.suffixReplayBlockedCount,
          rerouteSuffixReplayCheckedDirectionCount: readiness.deterministicSegmentReplay.reroutePrefixReplay.suffixReplayCheckedDirectionCount,
          rerouteSuffixReplayBlockedDirectionCount: readiness.deterministicSegmentReplay.reroutePrefixReplay.suffixReplayBlockedDirectionCount,
          rerouteSuffixReplayPositionDivergenceCount: readiness.deterministicSegmentReplay.reroutePrefixReplay.suffixReplayPositionDivergenceCount
        }
      : {}),
    ...(materialization !== undefined
      ? {
          rerouteMaterializationDraftAppliedCount: materialization.appliedRerouteCount,
          rerouteMaterializationDraftSkippedCount: materialization.skippedRerouteCount,
          rerouteMaterializationDraftNetActionDelta: materialization.netActionDelta,
          rerouteMaterializationDraftReadyForDeterministicReplay: materialization.readyForDeterministicReplay
        }
      : {}),
    nextAction: readiness.nextAction
  };
}

function summarizeClosurePreserveInterleaveReadiness(rows: ClosureWindowSearchRow[]): ClosurePreserveInterleaveReadinessSummary {
  const withReadiness = rows.filter(row => row.preserveInterleaveRepairReadiness !== undefined);
  const divergenceDistances = withReadiness
    .map(row => row.preserveInterleaveRepairReadiness?.cardinalPositionDivergenceMaxDistance)
    .filter((distance): distance is number => distance !== undefined && Number.isFinite(distance));
  const bestMaterializationReady = withReadiness
    .filter(row => row.preserveInterleaveRepairReadiness?.deterministicReplayReady === true)
    .sort((left, right) => {
      const leftReadiness = left.preserveInterleaveRepairReadiness;
      const rightReadiness = right.preserveInterleaveRepairReadiness;
      if (leftReadiness === undefined || rightReadiness === undefined) return 0;
      if (leftReadiness.deterministicSegmentBlockerCount !== rightReadiness.deterministicSegmentBlockerCount) {
        return leftReadiness.deterministicSegmentBlockerCount - rightReadiness.deterministicSegmentBlockerCount;
      }
      if (leftReadiness.preservedOriginalActionCount !== rightReadiness.preservedOriginalActionCount) {
        return leftReadiness.preservedOriginalActionCount - rightReadiness.preservedOriginalActionCount;
      }
      return (right.selectedHpDelta ?? Number.NEGATIVE_INFINITY) - (left.selectedHpDelta ?? Number.NEGATIVE_INFINITY);
    })[0];
  return {
    windowsWithReadiness: withReadiness.length,
    deterministicReplayReadyCount: withReadiness.filter(row => row.preserveInterleaveRepairReadiness?.deterministicReplayReady === true).length,
    stageCounts: countBy(withReadiness.map(row => row.preserveInterleaveRepairReadiness?.stage ?? "unknown")),
    totalPreservedOriginalActions: sumNumbers(withReadiness.map(row => row.preserveInterleaveRepairReadiness?.preservedOriginalActionCount)),
    totalCheckedSegmentActions: sumNumbers(withReadiness.map(row => row.preserveInterleaveRepairReadiness?.deterministicSegmentCheckedActionCount)),
    totalDirectMoveBlocked: sumNumbers(withReadiness.map(row => row.preserveInterleaveRepairReadiness?.directMoveBlockedCount)),
    totalCardinalDirectionBlocked: sumNumbers(withReadiness.map(row => row.preserveInterleaveRepairReadiness?.cardinalDirectionBlockedCount)),
    totalCardinalPositionDivergence: sumNumbers(withReadiness.map(row => row.preserveInterleaveRepairReadiness?.cardinalPositionDivergenceCount)),
    totalCardinalPositionDivergenceBlocked: sumNumbers(withReadiness.map(row => row.preserveInterleaveRepairReadiness?.cardinalPositionDivergenceBlockedCount)),
    totalCardinalPositionDivergencePassable: sumNumbers(withReadiness.map(row => row.preserveInterleaveRepairReadiness?.cardinalPositionDivergencePassableCount)),
    ...(divergenceDistances.length > 0 ? { maxCardinalPositionDivergenceDistance: Math.max(...divergenceDistances) } : {}),
    cardinalPositionDivergenceClassifications: mergeCountRecords(withReadiness.map(row => row.preserveInterleaveRepairReadiness?.cardinalPositionDivergenceClassifications)),
    cardinalPositionDivergenceSeverities: mergeCountRecords(withReadiness.map(row => row.preserveInterleaveRepairReadiness?.cardinalPositionDivergenceSeverities)),
    totalCardinalRerouteAudits: sumNumbers(withReadiness.map(row => row.preserveInterleaveRepairReadiness?.cardinalRerouteAuditCount)),
    totalCardinalRerouteReachable: sumNumbers(withReadiness.map(row => row.preserveInterleaveRepairReadiness?.cardinalRerouteReachableCount)),
    totalCardinalRerouteBlocked: sumNumbers(withReadiness.map(row => row.preserveInterleaveRepairReadiness?.cardinalRerouteBlockedCount)),
    totalReroutePrefixReplayAudits: sumNumbers(withReadiness.map(row => row.preserveInterleaveRepairReadiness?.reroutePrefixReplayAuditCount)),
    totalReroutePrefixReplayReachable: sumNumbers(withReadiness.map(row => row.preserveInterleaveRepairReadiness?.reroutePrefixReplayReachableCount)),
    totalReroutePrefixReplayBlocked: sumNumbers(withReadiness.map(row => row.preserveInterleaveRepairReadiness?.reroutePrefixReplayBlockedCount)),
    totalReroutePrefixReplacementSteps: sumNumbers(withReadiness.map(row => row.preserveInterleaveRepairReadiness?.reroutePrefixReplacementStepCount)),
    totalReroutePrefixNetStepDelta: sumNumbers(withReadiness.map(row => row.preserveInterleaveRepairReadiness?.reroutePrefixNetStepDelta)),
    totalRerouteSuffixReplayReady: sumNumbers(withReadiness.map(row => row.preserveInterleaveRepairReadiness?.rerouteSuffixReplayReadyCount)),
    totalRerouteSuffixReplayBlocked: sumNumbers(withReadiness.map(row => row.preserveInterleaveRepairReadiness?.rerouteSuffixReplayBlockedCount)),
    totalRerouteSuffixReplayCheckedDirections: sumNumbers(withReadiness.map(row => row.preserveInterleaveRepairReadiness?.rerouteSuffixReplayCheckedDirectionCount)),
    totalRerouteSuffixReplayBlockedDirections: sumNumbers(withReadiness.map(row => row.preserveInterleaveRepairReadiness?.rerouteSuffixReplayBlockedDirectionCount)),
    totalRerouteSuffixReplayPositionDivergence: sumNumbers(withReadiness.map(row => row.preserveInterleaveRepairReadiness?.rerouteSuffixReplayPositionDivergenceCount)),
    totalRerouteMaterializationDrafts: withReadiness.filter(row => row.preserveInterleaveRepairReadiness?.rerouteMaterializationDraftAppliedCount !== undefined).length,
    totalRerouteMaterializationApplied: sumNumbers(withReadiness.map(row => row.preserveInterleaveRepairReadiness?.rerouteMaterializationDraftAppliedCount)),
    totalRerouteMaterializationSkipped: sumNumbers(withReadiness.map(row => row.preserveInterleaveRepairReadiness?.rerouteMaterializationDraftSkippedCount)),
    totalRerouteMaterializationNetActionDelta: sumNumbers(withReadiness.map(row => row.preserveInterleaveRepairReadiness?.rerouteMaterializationDraftNetActionDelta)),
    totalItemMapBlocked: sumNumbers(withReadiness.map(row => row.preserveInterleaveRepairReadiness?.itemMapBlockedCount)),
    totalAutoAttributedPickup: sumNumbers(withReadiness.map(row => row.preserveInterleaveRepairReadiness?.autoAttributedPickupCount)),
    ...(bestMaterializationReady?.preserveInterleaveRepairReadiness !== undefined
      ? {
          bestMaterializationReady: {
            id: bestMaterializationReady.id,
            rank: bestMaterializationReady.rank,
            startAction: bestMaterializationReady.startAction,
            endAction: bestMaterializationReady.endAction,
            actionSetSize: bestMaterializationReady.actionSet?.length ?? bestMaterializationReady.closureActionIndices.length,
            ...(bestMaterializationReady.selectedHpDelta !== undefined ? { selectedHpDelta: bestMaterializationReady.selectedHpDelta } : {}),
            ...(bestMaterializationReady.staticBestHpDelta !== undefined ? { staticBestHpDelta: bestMaterializationReady.staticBestHpDelta } : {}),
            preservedOriginalActionCount: bestMaterializationReady.preserveInterleaveRepairReadiness.preservedOriginalActionCount,
            deterministicSegmentCheckedActionCount: bestMaterializationReady.preserveInterleaveRepairReadiness.deterministicSegmentCheckedActionCount,
            autoAttributedPickupCount: bestMaterializationReady.preserveInterleaveRepairReadiness.autoAttributedPickupCount,
            stage: bestMaterializationReady.preserveInterleaveRepairReadiness.stage
          }
        }
      : {})
  };
}

function sumNumbers(values: Array<number | undefined>): number {
  return values.reduce<number>((sum, value) => sum + (value ?? 0), 0);
}

function mergeCountRecords(records: Array<Record<string, number> | undefined>): Record<string, number> {
  const merged: Record<string, number> = {};
  for (const record of records) {
    if (record === undefined) continue;
    for (const [key, value] of Object.entries(record)) {
      merged[key] = (merged[key] ?? 0) + value;
    }
  }
  return merged;
}

function appendCombinedClosureWindows(options: {
  windows: ClosureWindowSpec[];
  actions: NonNullable<WindowIrForClosure["actions"]>;
  seenWindowKeys: Set<string>;
  combineWindows: number;
  maxCombinedActions?: number;
}): number {
  if (options.combineWindows <= 1) return 0;
  const baseWindows = [...options.windows];
  let combinedWindowCount = 0;
  for (let size = 2; size <= options.combineWindows; size += 1) {
    for (const group of combinations(baseWindows, size)) {
      const floors = uniqueSorted(group.flatMap(window => window.floors));
      if (floors.length !== 1) continue;
      const closureActionIndices = uniqueNumbers(group.flatMap(window => window.closureActionIndices));
      if (options.maxCombinedActions !== undefined && closureActionIndices.length > options.maxCombinedActions) continue;
      const contextStartAction = Math.min(...group.map(window => window.contextStartAction));
      const contextEndAction = Math.max(...group.map(window => window.contextEndAction));
      const inRange = options.actions.filter(action => action.actionIndex >= contextStartAction && action.actionIndex <= contextEndAction);
      const windowKey = `${contextStartAction}..${contextEndAction}:${closureActionIndices.join(",")}`;
      if (options.seenWindowKeys.has(windowKey)) continue;
      options.seenWindowKeys.add(windowKey);
      combinedWindowCount += 1;
      const dependencyClosureActionIndices = uniqueNumbers(group.flatMap(window => window.dependencyClosureActionIndices ?? window.closureActionIndices));
      const prerequisiteActionIndices = uniqueNumbers(group.flatMap(window => window.prerequisiteActionIndices));
      const blockedActionIndex = group.at(-1)?.blockedActionIndex ?? closureActionIndices.at(-1) ?? -1;
      options.windows.push({
        rank: options.windows.length + 1,
        id: `combo-${combinedWindowCount}-${group.map(window => window.id).join("+")}`,
        blockedActionIndex,
        prerequisiteActionIndices,
        dependencyClosureActionIndices,
        closureActionIndices,
        combinedFrom: group.map(window => window.id),
        closureCompleteInWindowIr: group.every(window => window.closureCompleteInWindowIr),
        missingActionIndices: uniqueNumbers(group.flatMap(window => window.missingActionIndices)),
        startAction: Math.min(...closureActionIndices),
        endAction: Math.max(...closureActionIndices),
        contextStartAction,
        contextEndAction,
        selectedActionCountInRange: inRange.length,
        optimizableActionCountInRange: inRange.filter(action => action.optimizable === true).length,
        floors,
        regions: uniqueSorted(inRange.map(action => action.region).filter((region): region is string => region !== undefined)),
        effectKinds: countBy(inRange.map(action => action.effectKind ?? "unknown")),
        sourceSignal: {
          count: sumNumbers(group.map(window => window.sourceSignal.count)),
          maxSelectedStaticHpGap: Math.max(...group.map(window => window.sourceSignal.maxSelectedStaticHpGap)),
          maxSelectedBestHpDelta: Math.max(...group.map(window => window.sourceSignal.maxSelectedBestHpDelta)),
          exampleWindowOrdinal: group[0]?.sourceSignal.exampleWindowOrdinal ?? 0,
          exampleStartAction: Math.min(...group.map(window => window.sourceSignal.exampleStartAction)),
          exampleEndAction: Math.max(...group.map(window => window.sourceSignal.exampleEndAction))
        },
        recommendedSearchWindow: {
          startAction: contextStartAction,
          endAction: contextEndAction,
          floors,
          optimizableOnly: group.every(window => window.recommendedSearchWindow.optimizableOnly)
        },
        notes: [
          "Combined dependency-closure action set for regional restricted-DD diagnostics.",
          "This combines same-floor closure work items only; it is not an accepted route candidate.",
          "A candidate still needs deterministic route materialization and official runtime trace before promotion."
        ]
      });
    }
  }
  return combinedWindowCount;
}

function combinations<T>(items: T[], size: number): T[][] {
  const result: T[][] = [];
  const visit = (start: number, selected: T[]): void => {
    if (selected.length === size) {
      result.push([...selected]);
      return;
    }
    for (let index = start; index < items.length; index += 1) {
      const item = items[index];
      if (item === undefined) continue;
      selected.push(item);
      visit(index + 1, selected);
      selected.pop();
    }
  };
  visit(0, []);
  return result;
}

function uniqueNumbers(values: number[]): number[] {
  return [...new Set(values)].sort((left, right) => left - right);
}

export async function deriveClosureWindows(
  options: DeriveClosureWindowsOptions
): Promise<ClosureWindowReport> {
  const scan = JSON.parse(await readFile(options.scan, "utf8")) as ScanForClosure;
  const windowIr = JSON.parse(await readFile(options.windowIr, "utf8")) as WindowIrForClosure;
  const actions = (windowIr.actions ?? []).sort((left, right) => left.actionIndex - right.actionIndex);
  const byActionIndex = new Map(actions.map(action => [action.actionIndex, action]));
  const suggestions = scan.summary?.topDependencyClosureSuggestions ?? [];
  const maxSuggestions = options.maxSuggestions ?? suggestions.length;
  const contextActions = options.contextActions ?? 0;
  const includeContextActionsInSet = options.includeContextActionsInSet === true;
  const combineWindows = Math.max(1, options.combineWindows ?? 1);

  const windows: ClosureWindowSpec[] = [];
  const seenWindowKeys = new Set<string>();
  let incompleteSuggestionCount = 0;
  let duplicateWindowCount = 0;

  for (const [index, suggestion] of suggestions.slice(0, maxSuggestions).entries()) {
    const dependencyClosureActionIndices = [...new Set([
      ...suggestion.prerequisiteActionIndices,
      suggestion.blockedActionIndex
    ])].sort((left, right) => left - right);
    const dependencyPresentActions = dependencyClosureActionIndices
      .map(actionIndex => byActionIndex.get(actionIndex))
      .filter((action): action is NonNullable<WindowIrForClosure["actions"]>[number] => action !== undefined);
    const missingActionIndices = dependencyClosureActionIndices.filter(actionIndex => !byActionIndex.has(actionIndex));
    if (missingActionIndices.length > 0) incompleteSuggestionCount += 1;
    if (dependencyPresentActions.length === 0) continue;

    const minAction = Math.min(...dependencyClosureActionIndices);
    const maxAction = Math.max(...dependencyClosureActionIndices);
    const contextStartAction = expandStartAction(actions, minAction, contextActions);
    const contextEndAction = expandEndAction(actions, maxAction, contextActions);
    const inRange = actions.filter(action => action.actionIndex >= contextStartAction && action.actionIndex <= contextEndAction);
    const dependencyFloors = uniqueSorted(dependencyPresentActions.map(action => action.floorId));
    const contextActionIndices = includeContextActionsInSet
      ? inRange
        .filter(action => action.optimizable === true && dependencyFloors.includes(action.floorId))
        .map(action => action.actionIndex)
      : [];
    const closureActionIndices = [...new Set([
      ...dependencyClosureActionIndices,
      ...contextActionIndices
    ])].sort((left, right) => left - right);
    const presentActions = closureActionIndices
      .map(actionIndex => byActionIndex.get(actionIndex))
      .filter((action): action is NonNullable<WindowIrForClosure["actions"]>[number] => action !== undefined);
    const floors = uniqueSorted(presentActions.map(action => action.floorId));
    const rangeFloors = uniqueSorted(inRange.map(action => action.floorId));
    const regions = uniqueSorted(inRange.map(action => action.region).filter((region): region is string => region !== undefined));
    const effectKinds = countBy(inRange.map(action => action.effectKind ?? "unknown"));
    const windowKey = `${contextStartAction}..${contextEndAction}:${closureActionIndices.join(",")}`;
    if (seenWindowKeys.has(windowKey)) {
      duplicateWindowCount += 1;
      continue;
    }
    seenWindowKeys.add(windowKey);

    windows.push({
      rank: index + 1,
      id: `closure-${index + 1}-${suggestion.blockedActionIndex}`,
      blockedActionIndex: suggestion.blockedActionIndex,
      prerequisiteActionIndices: suggestion.prerequisiteActionIndices,
      ...(includeContextActionsInSet ? { dependencyClosureActionIndices } : {}),
      closureActionIndices,
      closureCompleteInWindowIr: missingActionIndices.length === 0,
      missingActionIndices,
      startAction: minAction,
      endAction: maxAction,
      contextStartAction,
      contextEndAction,
      selectedActionCountInRange: inRange.length,
      optimizableActionCountInRange: inRange.filter(action => action.optimizable === true).length,
      floors,
      regions,
      effectKinds,
      sourceSignal: {
        count: suggestion.count,
        maxSelectedStaticHpGap: suggestion.maxSelectedStaticHpGap,
        maxSelectedBestHpDelta: suggestion.maxSelectedBestHpDelta,
        exampleWindowOrdinal: suggestion.exampleWindowOrdinal,
        exampleStartAction: suggestion.exampleStartAction,
        exampleEndAction: suggestion.exampleEndAction
      },
      recommendedSearchWindow: {
        startAction: contextStartAction,
        endAction: contextEndAction,
        floors: options.contextActions === 0 ? floors : rangeFloors,
        optimizableOnly: scan.selection?.optimizableOnly ?? true
      },
      notes: [
        "Dependency-closure windows are selector work items, not accepted route candidates.",
        ...(includeContextActionsInSet ? ["This action set includes same-floor optimizable context actions inside the selected context range."] : []),
        "Run search-window or scan-window-boundaries on the recommended range before any deterministic replay.",
        "A candidate still needs deterministic route materialization and official runtime trace before promotion."
      ]
    });
  }

  const combinedWindowCount = appendCombinedClosureWindows({
    windows,
    actions,
    seenWindowKeys,
    combineWindows,
    ...(options.maxCombinedActions !== undefined ? { maxCombinedActions: options.maxCombinedActions } : {})
  });

  return {
    source: {
      scan: options.scan,
      windowIr: options.windowIr,
      ...(scan.source?.replay !== undefined ? { replay: scan.source.replay } : {}),
      ...(scan.source?.decodedRoute !== undefined ? { decodedRoute: scan.source.decodedRoute } : {})
    },
    ...(windowIr.towerId !== undefined ? { towerId: windowIr.towerId } : {}),
    ...(windowIr.hard !== undefined ? { hard: windowIr.hard } : {}),
    ...(windowIr.seed !== undefined ? { seed: windowIr.seed } : {}),
    model: "dependency-closure-window-v0",
    options: {
      maxSuggestions,
      contextActions,
      includeContextActionsInSet,
      combineWindows,
      ...(options.maxCombinedActions !== undefined ? { maxCombinedActions: options.maxCombinedActions } : {})
    },
    summary: {
      inputSuggestionCount: suggestions.length,
      emittedWindowCount: windows.length,
      incompleteSuggestionCount,
      duplicateWindowCount,
      combinedWindowCount
    },
    windows,
    limitations: [
      "The window range is based on selected action indices in window-ir, not decoded-route closure.",
      "The plan does not score preserved unselected actions or callback timing.",
      "Use full preserve/interleave scoring and deterministic/runtime validation before accepting any candidate."
    ]
  };
}

function buildRestrictedSearchCost(options: {
  selectedHpDelta: number;
  selectedScoreDelta: number;
  sourceCandidate?: "staticRepairableBest" | "staticRepairableTimingBest";
  staticBestHpDelta?: number;
  staticBestScoreDelta?: number;
  staticBestBattleDamageDelta?: number;
  staticBestGateStatus?: string;
}): ClosureWindowSearchRow["restrictedSearchCost"] | undefined {
  if (options.staticBestHpDelta === undefined || options.staticBestScoreDelta === undefined) return undefined;
  const routeFeasibilityHpLoss = options.selectedHpDelta - options.staticBestHpDelta;
  const routeFeasibilityScoreLoss = options.selectedScoreDelta - options.staticBestScoreDelta;
  const fullIntervalTimingPenalty = options.staticBestGateStatus === "rejected"
    ? Math.max(0, options.staticBestBattleDamageDelta ?? 0)
    : 0;
  const hasRouteLoss = routeFeasibilityHpLoss > 0 || routeFeasibilityScoreLoss > 0;
  const hasTimingPenalty = fullIntervalTimingPenalty > 0;
  const blockerClass = hasRouteLoss && hasTimingPenalty
    ? "route-feasibility-and-timing"
    : hasRouteLoss
      ? "route-feasibility-loss"
      : hasTimingPenalty
        ? "full-interval-timing"
        : "none";
  return {
    sourceCandidate: options.sourceCandidate ?? "staticRepairableBest",
    routeFeasibilityHpLoss,
    routeFeasibilityScoreLoss,
    fullIntervalTimingPenalty,
    blockerClass
  };
}

function closureWindowNextAction(
  search: Awaited<ReturnType<typeof searchWindow>>
): string {
  if (search.search.staticRepairableAcceptedBest !== undefined) {
    return "Candidate passed static-repairable accepted pre-gate; materialize and deterministic-replay before official runtime trace.";
  }
  const staticBest = search.search.staticRepairableBest;
  if (staticBest === undefined || staticBest.completeFullOrders === 0) {
    return "No static-repairable order; widen or recut the dependency-closure window.";
  }
  if (staticBest.improvementOverBaseline.hp <= 0 && staticBest.improvementOverBaseline.score <= 0) {
    return "Static-repairable orders exist but are zero-gain; move full preserve/interleave interval cost into restricted search.";
  }
  if (staticBest.fullIntervalGate?.status === "rejected") {
    return "Positive static-repairable order is rejected by full-interval timing; score preserved interval timing during enumeration.";
  }
  return "No accepted handoff; inspect fullIntervalGate and search warnings before widening.";
}

function bestClosureRow(
  rows: ClosureWindowSearchRow[],
  objective: "score" | "min-hp",
  kind: "selected" | "static" | "accepted"
    | "route-feasibility-loss" | "full-interval-timing"
): ClosureWindowSearchRow {
  return [...rows].sort((left, right) => {
    const leftValue = closureRowValue(left, objective, kind);
    const rightValue = closureRowValue(right, objective, kind);
    if (leftValue !== rightValue) return rightValue - leftValue;
    return left.rank - right.rank;
  })[0] ?? rows[0]!;
}

function closureRowValue(
  row: ClosureWindowSearchRow,
  objective: "score" | "min-hp",
  kind: "selected" | "static" | "accepted"
    | "route-feasibility-loss" | "full-interval-timing"
): number {
  if (kind === "route-feasibility-loss") {
    return row.routeFeasibilityHpLoss ?? Number.NEGATIVE_INFINITY;
  }
  if (kind === "full-interval-timing") {
    return row.fullIntervalTimingPenalty ?? Number.NEGATIVE_INFINITY;
  }
  if (kind === "accepted") {
    return objective === "score" ? row.acceptedBestScoreDelta ?? Number.NEGATIVE_INFINITY : row.acceptedBestHpDelta ?? Number.NEGATIVE_INFINITY;
  }
  if (kind === "static") {
    return objective === "score" ? row.staticBestScoreDelta ?? Number.NEGATIVE_INFINITY : row.staticBestHpDelta ?? Number.NEGATIVE_INFINITY;
  }
  return objective === "score" ? row.selectedScoreDelta ?? Number.NEGATIVE_INFINITY : row.selectedHpDelta ?? Number.NEGATIVE_INFINITY;
}

function expandStartAction(
  actions: NonNullable<WindowIrForClosure["actions"]>,
  actionIndex: number,
  contextActions: number
): number {
  const position = actions.findIndex(action => action.actionIndex >= actionIndex);
  if (position < 0) return actionIndex;
  return actions[Math.max(0, position - contextActions)]?.actionIndex ?? actionIndex;
}

function expandEndAction(
  actions: NonNullable<WindowIrForClosure["actions"]>,
  actionIndex: number,
  contextActions: number
): number {
  const position = actions.findIndex(action => action.actionIndex >= actionIndex);
  if (position < 0) return actionIndex;
  return actions[Math.min(actions.length - 1, position + contextActions)]?.actionIndex ?? actionIndex;
}

function uniqueSorted(values: string[]): string[] {
  return [...new Set(values)].sort();
}

function countBy(values: string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const value of values) counts[value] = (counts[value] ?? 0) + 1;
  return counts;
}
