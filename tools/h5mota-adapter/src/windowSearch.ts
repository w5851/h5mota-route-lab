import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import {
  computeAnonStoryBattleForSearch,
  loadReplayProjectForSearch,
  type ProjectData,
  type ReplayDebugState
} from "./replay.js";
import { evaluateWindow, type EvaluateWindowOptions, type WindowEvalAction } from "./windowEval.js";

type SideEffectMode = "boundary" | "strict" | "attributed-v0";

export interface SearchWindowOptions extends EvaluateWindowOptions {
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
  sideEffects?: SideEffectMode;
}

interface SearchWindowReport {
  source: {
    windowIr: string;
    replay: string;
    decodedRoute?: string;
    materializedReplay?: string;
  };
  towerId: string;
  hard?: string;
  seed?: number;
  evaluator: {
    id: "baseline-delta-v0" | "formula-damage-v0";
    exactWithinModel: boolean;
    limitations: string[];
  };
  selection: {
    region?: string;
    floors?: string[];
    startAction?: number;
    endAction?: number;
    actionSet?: number[];
    optimizableOnly: boolean;
    maxActions: number;
    model: "baseline-delta-v0" | "formula-damage-v0";
    objective: "score" | "min-hp";
    sideEffects: SideEffectMode;
    order?: number[];
  };
  prefix: {
    actionIndex: number;
    hp: number;
    money: number;
    yellowKey: number;
    position: {
      floorId: string;
      x: number;
      y: number;
      direction: string;
      floorTitle?: string;
    };
  };
  baseline: {
    actionOrder: number[];
    feasible: boolean;
    final: ResourceSummary;
    minHp: number;
    score: number;
  };
  search: {
    actionCount: number;
    reachableMasks: number;
    totalMasks: number;
    fullPermutations: number;
    bestOrder: number[];
    objectiveValue: number;
    bestMinHpOrder: number[];
    bestMinHp: number;
    final: ResourceSummary;
    score: number;
    improvementOverBaseline: {
      hp: number;
      minHp: number;
      score: number;
    };
    bindingGates: GateFailure[];
    warnings: string[];
    staticRepairableSummary?: StaticRepairableSearchSummary;
    staticRepairableBest?: StaticRepairableCandidateReport;
    staticRepairableTimingBest?: StaticRepairableCandidateReport;
    staticRepairableAcceptedBest?: StaticRepairableCandidateReport;
  };
  sideEffectAudit: SideEffectAudit;
  checkedOrder?: {
    order: number[];
    feasible: boolean;
    final: ResourceSummary;
    minHp: number;
    score: number;
    improvementOverBaseline: {
      hp: number;
      minHp: number;
      score: number;
    };
  };
  segmentReplay: {
    best: SegmentReplayReport;
    bestMinHp: SegmentReplayReport;
    checkedOrder?: SegmentReplayReport;
    staticRepairableBest?: SegmentReplayReport;
    staticRepairableTimingBest?: SegmentReplayReport;
  };
  runtimePreflight: RuntimePreflightReport;
  decodedRouteSpliceDraft?: DecodedRouteSpliceDraft;
  materializedReplayGate?: MaterializedReplayGateReport;
  actions: SearchAction[];
}

interface SearchAction {
  id: string;
  actionIndex: number;
  label: string;
  effectKind: string;
  floorId: string;
  x: number;
  y: number;
  direction: string;
  delta: ActionDelta;
  baselineDamage?: number;
  baselineBefore?: ResourceSummary;
  hpSideEffect: number;
  visibleDelta: ActionDelta;
  residualBoundaryDelta: ActionDelta;
  sideEffectRisk: SideEffectRisk;
  sideEffectAttribution?: SideEffectAttribution;
  enemyId?: string;
  itemId?: string;
  doorId?: string;
}

interface ActionDelta {
  hp: number;
  money: number;
  exp: number;
  atk: number;
  def: number;
  mdef: number;
  yellowKey: number;
}

interface SideEffectRisk {
  risk: "none" | "low" | "high";
  reasons: string[];
  hpSideEffect: number;
  keyDelta: number;
  statDelta: {
    atk: number;
    def: number;
    mdef: number;
  };
  visibleDelta: ActionDelta;
  residualBoundaryDelta: ActionDelta;
}

interface SideEffectAttribution {
  sourceHint: "none" | "battle-adjacent" | "explained-by-autogem-items" | "needs-runtime-trace";
  autoGemCandidateItems: Array<{
    floorId: string;
    x: number;
    y: number;
    itemId: string;
    name?: string;
    effectDelta: ActionDelta;
  }>;
  attributedResidualDelta: ActionDelta;
  residualExplained: boolean;
  notes: string[];
}

interface SideEffectAudit {
  mode: SideEffectMode;
  strictEligible: boolean;
  riskyActionCount: number;
  highRiskActionCount: number;
  riskyActions: Array<{
    actionIndex: number;
    label: string;
    effectKind: string;
    floorId: string;
    risk: "low" | "high";
    reasons: string[];
    hpSideEffect: number;
    keyDelta: number;
    statDelta: {
      atk: number;
      def: number;
      mdef: number;
    };
    visibleDelta: ActionDelta;
    residualBoundaryDelta: ActionDelta;
    attribution?: SideEffectAttribution;
  }>;
  residualTotals: ActionDelta;
}

interface ResourceSummary {
  hp: number;
  money: number;
  exp: number;
  atk: number;
  def: number;
  mdef: number;
  yellowKey: number;
}

interface MaterializedReplayGateReport {
  model: "materialized-replay-gate-v0";
  source: {
    baselineReplay: string;
    materializedReplay: string;
  };
  acceptedForOfficialRuntimeTrace: boolean;
  status: "accepted" | "rejected" | "diagnostic-only";
  routeLength: {
    baseline: number;
    materialized: number;
    delta: number;
  };
  materializedSegment?: {
    mode: "preserve-interleave-segment-actions-v0" | "preserve-interleave-reroute-materialization-draft-v0";
    actionCount: number;
    netActionDelta: number;
    baselineStartAction: number;
    baselineEndAction: number;
    materializedStartAction: number;
    materializedEndAction: number;
  };
  comparePoints: Array<{
    name: "beforeSegment" | "segmentEnd" | "firstAfterSegment";
    baselineActionIndex: number;
    materializedActionIndex: number;
    baselineBoundaryPresent: boolean;
    materializedBoundaryPresent: boolean;
    delta: ActionDelta;
  }>;
  final: {
    baselineScore: number;
    materializedScore: number;
    scoreDelta: number;
    battleDamageDelta: number;
    battleCountDelta: number;
    itemCountDelta: number;
    finalResourceDelta: ActionDelta;
  };
  battleDamageDiffs: Array<{
    key: string;
    baselineIndex: number;
    materializedIndex: number;
    baselineDamage: number;
    materializedDamage: number;
    delta: number;
    baselineStats: {
      atk: number;
      def: number;
      mdef: number;
    };
    materializedStats: {
      atk: number;
      def: number;
      mdef: number;
    };
  }>;
  diagnosis: string;
  blockers: string[];
  nextAction: string;
}

interface FormulaSearchState {
  base: ResourceSummary;
  items: Record<string, number>;
  flags: Record<string, number | string | boolean>;
  equipment: Record<string, string>;
  counters: ReplayDebugState["counters"];
  clearedCells: Set<string>;
}

interface DpState {
  resources: ResourceSummary;
  formulaState?: FormulaSearchState;
  minHp: number;
  path: number[];
  fullPermutationCount: number;
}

interface GateFailure {
  fromMask: number;
  actionIndex: number;
  label: string;
  reason: string;
}

interface StaticRepairableCandidateReport {
  planner: "static-bfs-v0";
  checkedFullOrders: number;
  completeFullOrders: number;
  prefixPruning: StaticRoutePrefixPruningReport;
  bestOrder: number[];
  objectiveValue: number;
  final: ResourceSummary;
  minHp: number;
  score: number;
  improvementOverBaseline: {
    hp: number;
    minHp: number;
    score: number;
  };
  plan: RouteRepairPlan;
  fullIntervalGate?: FullIntervalAcceptanceReport;
  limitations: string[];
}

interface StaticRepairableSearchSummary {
  model: "static-repairable-full-interval-summary-v0";
  checkedFullOrders: number;
  completeFullOrders: number;
  gateAcceptedCount: number;
  gateRejectedCount: number;
  positiveObjectiveCount: number;
  positiveAcceptedCount: number;
  zeroGainOrWorseCount: number;
  bestTimingPenalty?: number;
  worstTimingPenalty?: number;
  bestPositiveTimingPenalty?: number;
  limitations: string[];
}

interface StaticRoutePrefixPruningReport {
  model: "static-bfs-prefix-v0";
  enabled: boolean;
  checkedPrefixes: number;
  prunedPrefixes: number;
  acceptedPrefixes: number;
  prunedByAction: Array<{
    actionIndex: number;
    count: number;
    examples: string[];
  }>;
  limitations: string[];
}

interface FullIntervalAcceptanceReport {
  model: "full-preserve-interleave-interval-gate-v0";
  status: "not-evaluated" | "accepted" | "rejected";
  acceptedForOfficialRuntimeTrace: boolean;
  selectedWindowHpDelta?: number;
  scoreDelta?: number;
  hpDelta?: number;
  battleDamageDelta?: number;
  evidence?: {
    source: "materialized-replay-gate-v0" | "pre-materialization-selected-battle-timing-v0";
    materializedReplay?: string;
  };
  timingRisks?: Array<{
    actionIndex: number;
    label: string;
    baselineDamage: number;
    candidateDamage: number;
    damageDelta: number;
    candidateBefore: ResourceSummary;
    baselineBefore?: ResourceSummary;
  }>;
  blockers: string[];
  nextAction: string;
}

interface SegmentReplayReport {
  order: number[];
  feasible: boolean;
  final: ResourceSummary;
  minHp: number;
  summary: {
    cleanWithinSegmentModel: boolean;
    transitionKinds: Record<string, number>;
    clearedCellCount: number;
    duplicateClearedCells: string[];
    residualBoundaryCount: number;
    failureCount: number;
    unvalidatedTransitionCount: number;
    unvalidatedTransitions: Array<{
      actionIndex: number;
      kind: SegmentTransition["kind"];
      source?: string;
      reason: string;
    }>;
  };
  transitions: SegmentTransition[];
  warnings: string[];
}

interface SegmentTransition {
  actionIndex: number;
  label: string;
  kind: "battle" | "door" | "itemEffect" | "itemPickup" | "actionDelta" | "residualBoundary" | "attributedItem";
  floorId: string;
  x: number;
  y: number;
  delta: ActionDelta;
  resourcesAfter: ResourceSummary;
  enemyId?: string;
  itemId?: string;
  doorId?: string;
  source?: string;
  failure?: string;
  clearedCell?: string;
}

interface RuntimePreflightReport {
  routeGenerationReady: boolean;
  officialRuntimeTraceReady: boolean;
  cleanCandidates: Array<{
    name: "best" | "bestMinHp" | "checkedOrder" | "staticRepairableBest" | "staticRepairableTimingBest";
    order: number[];
    final: ResourceSummary;
    minHp: number;
    cleanWithinSegmentModel: boolean;
  }>;
  routeRepairInputs: Array<{
    name: "best" | "bestMinHp" | "checkedOrder" | "staticRepairableBest" | "staticRepairableTimingBest";
    order: number[];
    startPosition: RuntimePreflightPosition;
    interactions: RouteRepairInteraction[];
    plan: RouteRepairPlan;
    clearedCells: string[];
  }>;
  suggestedTraceRange: {
    startAction: number;
    endAction: number;
    checkpointBeforeAction: number;
  };
  blockers: string[];
  nextSteps: string[];
}

interface RouteRepairInteraction {
  actionIndex: number;
  label: string;
  kind: "battle" | "door" | "item";
  floorId: string;
  x: number;
  y: number;
  trigger: "enter-cell" | "blocked-front-tile" | "auto-attributed-pickup";
  source?: string;
  approachOptions?: RouteRepairApproach[];
  enemyId?: string;
  itemId?: string;
  doorId?: string;
  clearedCell?: string;
}

interface RuntimePreflightPosition {
  floorId: string;
  x: number;
  y: number;
  direction: string;
}

interface RouteRepairApproach {
  floorId: string;
  x: number;
  y: number;
  direction: "up" | "down" | "left" | "right";
  passable: boolean;
  reason: string;
}

interface RouteRepairPlan {
  planner: "static-bfs-v0";
  complete: boolean;
  startPosition: RuntimePreflightPosition;
  endPosition: RuntimePreflightPosition;
  stepCount: number;
  interactionCount: number;
  legs: RouteRepairLeg[];
  dependencyHints: RouteRepairDependencyHint[];
  itemMapReplayAudit: ItemMapReplayAudit;
  routeActionDraft: RouteRepairActionDraft;
  blockers: string[];
  limitations: string[];
}

interface RouteRepairLeg {
  actionIndex: number;
  label: string;
  kind: RouteRepairInteraction["kind"];
  trigger: RouteRepairInteraction["trigger"];
  target: {
    floorId: string;
    x: number;
    y: number;
  };
  chosenApproach?: RouteRepairApproach;
  path: Array<{
    x: number;
    y: number;
    direction: "up" | "down" | "left" | "right";
  }>;
  stepCount: number;
  endPosition: RuntimePreflightPosition;
  reachable: boolean;
  blockers: string[];
  risks: string[];
}

interface RouteRepairPrefixState {
  current: RuntimePreflightPosition;
  cleared: Set<string>;
}

interface RouteRepairDependencyHint {
  model: "selected-cleared-cell-unlock-v0";
  blockedActionIndex: number;
  blockedLabel: string;
  trigger: RouteRepairInteraction["trigger"];
  target: {
    floorId: string;
    x: number;
    y: number;
  };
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
    chosenApproach?: RouteRepairApproach;
  }>;
  notes: string[];
}

interface RouteRepairActionDraft {
  generator: "static-bfs-actions-v0";
  readyForDecodedRouteSplice: boolean;
  actions: string[];
  actionCount: number;
  legActions: Array<{
    actionIndex: number;
    label: string;
    trigger: RouteRepairInteraction["trigger"];
    actions: string[];
    triggerAction?: string;
    notes: string[];
  }>;
  blockers: string[];
  warnings: string[];
}

interface ItemMapReplayAudit {
  model: "deterministic-item-map-replay-v0";
  autoAttributedPickupCount: number;
  reachablePickupCount: number;
  validatedStaticItemCount: number;
  duplicateClearedCellCount: number;
  blockedCount: number;
  checks: Array<{
    actionIndex: number;
    label: string;
    floorId: string;
    x: number;
    y: number;
    itemId?: string;
    clearedCell?: string;
    reachable: boolean;
    staticTileMatches: boolean;
    duplicateClearedCell: boolean;
    source?: string;
    blockers: string[];
  }>;
  acceptance: "deterministic-report-only";
  limitations: string[];
}

interface DecodedRouteSpliceDraft {
  generator: "decoded-route-splice-draft-v0";
  sourceDecodedRoute: string;
  splicedDecodedOut?: string;
  candidateName: "staticRepairableBest";
  readyForRuntimeTrace: boolean;
  replaceRange: {
    startAction: number;
    endActionInclusive: number;
  };
  originalRouteLength: number;
  selectedActionCount: number;
  unselectedActionCount: number;
  rangeClosed: boolean;
  unselectedActions: Array<{
    actionIndex: number;
    action: string;
  }>;
  closureAnalysis: DecodedRouteSpliceClosureAnalysis;
  originalActionCount: number;
  replacementActionCount: number;
  splicedRouteLength: number;
  netActionDelta: number;
  originalActions: string[];
  replacementActions: string[];
  preserveInterleaveDraft: PreserveInterleaveDraft;
  contextBefore: string[];
  contextAfter: string[];
  blockers: string[];
  warnings: string[];
}

interface DecodedRouteSpliceClosureAnalysis {
  selectedActionCounts: Record<string, number>;
  unselectedActionCounts: Record<string, number>;
  rangeActionCounts: Record<string, number>;
  unselectedExamples: Array<{
    actionIndex: number;
    action: string;
    class: string;
  }>;
  requiredForClosedSplice: {
    actionCount: number;
    firstActionIndex?: number;
    lastActionIndex?: number;
    classes: string[];
  };
  suggestedNextStep: "closed-window-search" | "preserve-and-interleave-repair";
  notes: string[];
}

interface PreserveInterleaveDraft {
  generator: "preserve-interleave-draft-v0";
  strategy: "candidate-order-prefix-v0";
  readyForDeterministicReplay: boolean;
  actionCount: number;
  preservedOriginalActionCount: number;
  droppedSelectedOriginalActionCount: number;
  insertedReplacementActionCount: number;
  insertionActionIndex?: number;
  segmentActions: string[];
  segmentActionCounts: Record<string, number>;
  segmentActionClassCounts: Record<string, number>;
  conflictAudit: PreserveInterleaveConflictAudit;
  rerouteMaterializationDraft?: PreserveInterleaveRerouteMaterializationDraft;
  preservedOriginalActions: Array<{
    actionIndex: number;
    action: string;
    class: string;
  }>;
  droppedSelectedOriginalActions: Array<{
    actionIndex: number;
    action: string;
    class: string;
  }>;
  blockers: string[];
  warnings: string[];
}

interface PreserveInterleaveRerouteMaterializationDraft {
  generator: "preserve-interleave-reroute-materialization-draft-v0";
  readyForDeterministicReplay: boolean;
  segmentActionCount: number;
  originalSegmentActionCount: number;
  netActionDelta: number;
  appliedRerouteCount: number;
  skippedRerouteCount: number;
  actions: string[];
  actionCounts: Record<string, number>;
  applications: Array<{
    firstDivergenceActionIndex: number;
    replacedPreservedActionCount: number;
    replacementActionCount: number;
    netActionDelta: number;
    replacementActions: string[];
  }>;
  blockers: string[];
  limitations: string[];
}

interface PreserveInterleaveConflictAudit {
  severity: "none" | "warning" | "blocking";
  replacementSkeleton: {
    actionCount: number;
    startPosition: RuntimePreflightPosition;
    endPosition: RuntimePreflightPosition;
    sameFloor: boolean;
  };
  firstPreservedActionAfterInsertion?: {
    actionIndex: number;
    action: string;
    class: string;
  };
  preservedActionDecisions: Array<{
    actionIndex: number;
    action: string;
    class: string;
    decision: "must-preserve" | "needs-repair" | "maybe-reusable";
    reason: string;
  }>;
  directMoveRepairAudit: StaticDirectMoveAudit;
  controlBoundaryAudit: {
    model: "preserved-control-boundary-v0";
    boundaryCount: number;
    segmentCount: number;
    boundaries: Array<{
      actionIndex: number;
      action: string;
      class: string;
      kind: "fly" | "turn" | "no";
      targetFloorId?: string;
      landingEvidence?: ReplayLandingEvidence;
      controlTimingEvidence?: ReplayControlTimingEvidence;
      reason: string;
    }>;
    segments: Array<{
      segmentIndex: number;
      startsAfterAction?: number;
      assumedFloorId?: string;
      landingEvidence?: ReplayLandingEvidence;
      controlTimingEvidence?: ReplayControlTimingEvidence;
      actionCount: number;
      firstActionIndex?: number;
      lastActionIndex?: number;
      directMoveCount: number;
      directionCount: number;
      controlActionCount: number;
      status:
        | "static-auditable"
        | "landing-evidence-available"
        | "control-timing-evidence-available"
        | "needs-landing-evidence"
        | "needs-control-timing";
      directMoveRepairAudit?: StaticDirectMoveAudit;
      cardinalPositionReplayAudit?: CardinalPositionReplayAudit;
      cardinalRerouteAudit?: CardinalRerouteAudit;
      notes: string[];
    }>;
    nextUnsupportedBoundary?: {
      actionIndex: number;
      action: string;
      reason: string;
    };
    notes: string[];
  };
  deterministicSegmentReplayAudit: PreserveInterleaveSegmentReplayAudit;
  routeRepairReadiness: PreserveInterleaveRepairReadiness;
  decisionCounts: Record<string, number>;
  blockingReasons: string[];
  notes: string[];
}

interface PreserveInterleaveRepairReadiness {
  model: "preserve-interleave-repair-readiness-v0";
  deterministicReplayReady: boolean;
  stage:
    | "blocked-direct-move"
    | "needs-floor-context-model"
    | "needs-control-timing-model"
    | "blocked-cardinal-position"
    | "needs-cardinal-position-replay"
    | "needs-deterministic-segment-replay"
    | "needs-route-materialization";
  directMove: {
    checkedCount: number;
    reachableCount: number;
    blockedCount: number;
    baselineMutableReachableCount: number;
    baselineFloorContextReachableCount: number;
    baselineFloorContextPolicy: {
      model: "apply-replay-debug-direct-move-context-v0";
      appliedCount: number;
      acceptance: "diagnostic-only";
    };
  };
  controlTimingPolicy: {
    model: "apply-replay-debug-control-boundary-v0";
    appliedCount: number;
    acceptance: "diagnostic-only";
  };
  cardinalPositionReplay: {
    model: "preserved-cardinal-position-replay-v0";
    checkedDirectionCount: number;
    reusableDirectionCount: number;
    blockedDirectionCount: number;
    positionDivergenceCount: number;
    positionDivergenceSummary: CardinalPositionDivergenceSummary;
    preservedInteractionCount: number;
    appliedDirectMoveCount: number;
    rerouteAuditCount: number;
    rerouteReachableCount: number;
    rerouteBlockedCount: number;
    acceptance: "diagnostic-only";
  };
  itemMapReplay: {
    model: "deterministic-item-map-replay-v0";
    autoAttributedPickupCount: number;
    reachablePickupCount: number;
    validatedStaticItemCount: number;
    duplicateClearedCellCount: number;
    blockedCount: number;
    acceptance: "deterministic-report-only";
  };
  deterministicSegmentReplay: {
    model: "preserve-interleave-segment-replay-v0";
    replayable: boolean;
    checkedActionCount: number;
    blockerCount: number;
    reroutePrefixReplay?: NonNullable<PreserveInterleaveSegmentReplayAudit["reroutePrefixReplay"]>;
    acceptance: "deterministic-report-only";
  };
  remaining: {
    maybeReusableDirectionCount: number;
    cardinalDirectionUncheckedCount: number;
    cardinalDirectionBlockedCount: number;
    mustPreserveControlCount: number;
    controlTimingEvidenceAppliedCount: number;
    needsControlTimingSegmentCount: number;
    needsLandingEvidenceSegmentCount: number;
    autoAttributedPickupStillAbstract: boolean;
  };
  nextAction: string;
  blockers: string[];
  notes: string[];
}

interface PreserveInterleaveSegmentReplayAudit {
  model: "preserve-interleave-segment-replay-v0";
  replayable: boolean;
  checkedActionCount: number;
  replacementActionCount: number;
  preservedActionCount: number;
  reroutePrefixReplay?: {
    model: "preserved-cardinal-reroute-prefix-replay-v0";
    auditCount: number;
    reachableCount: number;
    blockedCount: number;
    replacementStepCount: number;
    preservedPrefixActionCount: number;
    netStepDelta: number;
    readyForNextSegmentReplay: boolean;
    suffixReplayReadyCount: number;
    suffixReplayBlockedCount: number;
    suffixReplayCheckedDirectionCount: number;
    suffixReplayBlockedDirectionCount: number;
    suffixReplayPositionDivergenceCount: number;
    firstDivergenceActions: number[];
    nextAction: string;
    limitations: string[];
  };
  blockerCount: number;
  checks: Array<{
    name: string;
    passed: boolean;
    detail: string;
  }>;
  blockers: string[];
  acceptance: "deterministic-report-only";
  limitations: string[];
}

interface StaticDirectMoveAudit {
  model: "static-bfs-after-skeleton-v0" | "static-bfs-segment-v0";
  available: boolean;
  checkedCount: number;
  reachableCount: number;
  blockedCount: number;
  baselineEvidenceCount: number;
  baselineMutableReachableCount: number;
  baselineFloorContextReachableCount: number;
  blockedButBaselineReachedCount: number;
  blockedWithoutBaselineReachCount: number;
  stoppedAtAction?: {
    actionIndex: number;
    action: string;
    reason: string;
  };
  checks: Array<{
    actionIndex: number;
    action: string;
    from: RuntimePreflightPosition;
    target: {
      floorId: string;
      x: number;
      y: number;
    };
    reachable: boolean;
    reachabilityModel:
      | "candidate-cleared-static-bfs"
      | "baseline-mutable-cleared-static-bfs"
      | "baseline-floor-context-mutable-cleared-static-bfs"
      | "unreachable";
    stepCount: number;
    endPosition: RuntimePreflightPosition;
    blocker?: string;
    baselineEvidence?: ReplayDirectMoveEvidence;
    baselineMutableMapEvidence?: BaselineMutableMapEvidence;
    baselineFloorContextEvidence?: BaselineFloorContextEvidence;
    repairClassification: DirectMoveRepairClassification;
    failureDiagnostics?: StaticDirectMoveFailureDiagnostics;
  }>;
  limitations: string[];
}

interface CardinalPositionReplayAudit {
  model: "preserved-cardinal-position-replay-v0";
  available: boolean;
  startPosition: RuntimePreflightPosition;
  endPosition: RuntimePreflightPosition;
  checkedDirectionCount: number;
  reusableDirectionCount: number;
  blockedDirectionCount: number;
  positionDivergenceCount: number;
  positionDivergenceSummary: CardinalPositionDivergenceSummary;
  preservedInteractionCount: number;
  appliedDirectMoveCount: number;
  unsupportedActionCount: number;
  checks: Array<{
    actionIndex: number;
    action: string;
    from: RuntimePreflightPosition;
    to: RuntimePreflightPosition;
    passable: boolean;
    passabilityReason: string;
    outcome: "passable-movement" | "preserved-front-interaction" | "blocked";
    baselineClearedCellCount: number;
    replayBoundaryEvidence?: ReplayActionBoundaryEvidence;
    positionDivergence?: {
      predictedAfter: RuntimePreflightPosition;
      replayBoundaryPosition: RuntimePreflightPosition & {
        floorTitle?: string;
      };
      manhattanDistance: number;
      classification: CardinalPositionDivergenceClassification;
      reason: string;
    };
    blocker?: string;
  }>;
  unsupportedActions: Array<{
    actionIndex: number;
    action: string;
    class: string;
    reason: string;
  }>;
  limitations: string[];
}

interface CardinalRerouteAudit {
  model: "preserved-cardinal-reroute-prefix-v0";
  available: boolean;
  rerouteReachable: boolean;
  source: "first-position-divergence";
  from: RuntimePreflightPosition;
  target?: RuntimePreflightPosition & {
    floorTitle?: string;
  };
  firstDivergenceActionIndex?: number;
  preservedPrefixActionCount: number;
  replacementStepCount?: number;
  stepDelta?: number;
  replacementActions: string[];
  suffixReplay?: {
    model: "preserved-cardinal-reroute-suffix-replay-v0";
    startPosition: RuntimePreflightPosition;
    remainingActionCount: number;
    checkedDirectionCount: number;
    reusableDirectionCount: number;
    blockedDirectionCount: number;
    positionDivergenceCount: number;
    endPosition: RuntimePreflightPosition;
    readyForSegmentReplay: boolean;
    firstBlockedActionIndex?: number;
    firstBlockedReason?: string;
    nextAction: string;
    limitations: string[];
  };
  blocker?: string;
  nextAction: string;
  limitations: string[];
}

interface CardinalPositionDivergenceSummary {
  model: "preserved-cardinal-position-divergence-v0";
  divergenceCount: number;
  sameFloorCount: number;
  crossFloorCount: number;
  sameDirectionCount: number;
  blockedDivergenceCount: number;
  passableDivergenceCount: number;
  maxManhattanDistance?: number;
  firstDivergence?: {
    actionIndex: number;
    action: string;
    outcome: "passable-movement" | "preserved-front-interaction" | "blocked";
    classification: CardinalPositionDivergenceClassification;
    manhattanDistance: number;
  };
  classificationCounts: Record<string, number>;
  severityCounts: Record<string, number>;
  nextAction: string;
  limitations: string[];
}

interface CardinalPositionDivergenceClassification {
  kind:
    | "same-floor-offset"
    | "same-floor-direction-mismatch"
    | "cross-floor-boundary"
    | "missing-boundary-evidence";
  severity: "diagnostic" | "needs-route-repair" | "needs-runtime-semantics";
  repairHint: string;
}

interface DirectMoveRepairClassification {
  status:
    | "static-reachable"
    | "baseline-mutable-reachable"
    | "baseline-floor-context-reachable"
    | "blocked-but-baseline-reached-target"
    | "blocked-with-baseline-mismatch"
    | "blocked-without-baseline-evidence";
  severity: "ok" | "needs-runtime-semantics" | "needs-route-repair";
  reason: string;
  nextStep: string;
}

interface StaticDirectMoveFailureDiagnostics {
  model: "static-bfs-failure-diagnostics-v0";
  reachableCellCount: number;
  closestReachableCell?: {
    floorId: string;
    x: number;
    y: number;
    manhattanDistance: number;
  };
  startCell: StaticPassabilityProbe;
  targetCell: StaticPassabilityProbe & {
    destinationOverridePassable: boolean;
  };
  startNeighbors: StaticPassabilityProbe[];
  targetNeighbors: StaticPassabilityProbe[];
  runtimeDirectMoveStatic: DirectMoveReachabilityDiagnostics;
  eventClearedRelaxed: DirectMoveReachabilityDiagnostics & {
    blockingCellsOnRelaxedPath: StaticPassabilityProbe[];
  };
  notes: string[];
}

interface DirectMoveReachabilityDiagnostics {
  model: "runtime-direct-move-static-v0" | "event-cleared-relaxed-v0" | "baseline-mutable-cleared-v0";
  reachableCellCount: number;
  targetReachable: boolean;
  closestReachableCell?: {
    floorId: string;
    x: number;
    y: number;
    manhattanDistance: number;
  };
  pathToTarget?: Array<{
    floorId: string;
    x: number;
    y: number;
  }>;
  notes: string[];
}

interface StaticPassabilityProbe {
  floorId: string;
  x: number;
  y: number;
  passable: boolean;
  reason: string;
  reachableFromStart?: boolean;
}

interface ReplayLandingEvidence {
  source: "replay-debug-snapshot-v0";
  landingActionIndex: number;
  landingAction: string;
  kind: string;
  phase: string;
  position: RuntimePreflightPosition & {
    floorTitle?: string;
  };
}

interface ReplayDirectMoveEvidence {
  source: "replay-debug-boundary-v0";
  actionIndex: number;
  action: string;
  boundaryPosition: RuntimePreflightPosition & {
    floorTitle?: string;
  };
  reachedDeclaredTarget: boolean;
  eventKinds?: string[];
  eventCount?: number;
  snapshots: Array<{
    kind: string;
    phase: string;
    position: RuntimePreflightPosition & {
      floorTitle?: string;
    };
  }>;
  notes: string[];
}

interface ReplayControlTimingEvidence {
  source: "replay-debug-control-boundary-v0";
  actionIndex: number;
  action: string;
  kind: "turn" | "no";
  boundaryPosition: RuntimePreflightPosition & {
    floorTitle?: string;
  };
  eventKinds?: string[];
  eventCount?: number;
  notes: string[];
}

interface ReplayActionBoundaryEvidence {
  source: "replay-debug-action-boundary-v0";
  actionIndex: number;
  action: string;
  boundaryPosition: RuntimePreflightPosition & {
    floorTitle?: string;
  };
  eventKinds?: string[];
  eventCount?: number;
  notes: string[];
}

interface BaselineFloorContextEvidence {
  source: "replay-debug-direct-move-context-v0";
  reason: "direct-move-action-settles-pending-floor-context";
  expectedFloorId: string;
  repairStateFloorId: string;
  startPosition: RuntimePreflightPosition & {
    floorTitle?: string;
  };
  targetPosition: RuntimePreflightPosition & {
    floorTitle?: string;
  };
  notes: string[];
}

interface BaselineClearedCellEvidence {
  source: "replay-debug-effect-v0" | "replay-debug-map-state-v0";
  actionIndex: number;
  action: string;
  floorId: string;
  x: number;
  y: number;
  kind: string;
  phase: "before" | "after";
  effectKind?: string;
  tile?: {
    tile?: number;
    cls?: string;
    id?: string;
    displayName?: string;
  };
  reason:
    | "primary-effect-cell"
    | "auto-gem-summary"
    | "skipped-cleared-evidence"
    | "map-state-cleared"
    | "map-state-hidden";
}

interface BaselineMutableMapEvidence {
  source: "replay-debug-cleared-cells-v0";
  beforeActionIndex: number;
  clearedCellCount: number;
  newlyUsedClearedCellCount: number;
  matchedBlockingCellCount: number;
  matchedBlockingCells: Array<{
    floorId: string;
    x: number;
    y: number;
    reason: string;
    clearedByActionIndex: number;
    clearedByAction: string;
    clearedReason: BaselineClearedCellEvidence["reason"];
    effectKind?: string;
    tileId?: string;
  }>;
  notes: string[];
}

interface ReplayControlEvidence {
  landingByFlyAction: Map<number, ReplayLandingEvidence>;
  directMoveByAction: Map<number, ReplayDirectMoveEvidence>;
  controlTimingByAction: Map<number, ReplayControlTimingEvidence>;
  boundaryByAction: Map<number, ReplayActionBoundaryEvidence>;
  clearedCells: BaselineClearedCellEvidence[];
}

export async function searchWindowAndWrite(options: SearchWindowOptions): Promise<SearchWindowReport> {
  const report = await searchWindow(options);
  if (options.splicedDecodedOut !== undefined) {
    if (!report.decodedRouteSpliceDraft) {
      throw new Error("--spliced-decoded-out requires --decoded-route and a complete staticRepairableBest splice draft");
    }
    await writeSplicedDecodedRoute(report.decodedRouteSpliceDraft, options.splicedDecodedOut, {
      allowOpenSplice: options.allowOpenSplice === true,
      materializePreserveInterleave: options.materializePreserveInterleave === true,
      materializeRerouteDraft: options.materializeRerouteDraft === true
    });
    report.decodedRouteSpliceDraft.splicedDecodedOut = options.splicedDecodedOut;
  }
  await mkdir(dirname(options.out), { recursive: true });
  await writeFile(options.out, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  return report;
}

export async function searchWindow(options: SearchWindowOptions): Promise<SearchWindowReport> {
  const maxActions = options.maxActions ?? 12;
  const model = options.model ?? "baseline-delta-v0";
  const objective = options.objective ?? "score";
  const sideEffects = options.sideEffects ?? "boundary";
  const evaluated = await evaluateWindow(options);
  if (!evaluated.frozenPrefix) {
    throw new Error("search-window requires a selected window with a replay before-snapshot prefix");
  }
  if (model === "formula-damage-v0" && !options.project) {
    throw new Error("search-window --model formula-damage-v0 requires --project");
  }
  if (model === "formula-damage-v0" && !evaluated.frozenPrefix.fullState) {
    throw new Error("search-window --model formula-damage-v0 requires replay snapshots with full debug state");
  }
  if (evaluated.sequence.length > maxActions) {
    throw new Error(
      `search-window selected ${evaluated.sequence.length} actions; narrow the window or raise --max-actions above ${maxActions}`
    );
  }

  const actions = evaluated.sequence.map(action => {
    const delta = {
      hp: action.baseline.delta.base.hp ?? 0,
      money: action.baseline.delta.base.money ?? 0,
      exp: action.baseline.delta.base.exp ?? 0,
      atk: action.baseline.delta.base.atk ?? 0,
      def: action.baseline.delta.base.def ?? 0,
      mdef: action.baseline.delta.base.mdef ?? 0,
      yellowKey: action.baseline.delta.keyItems.yellowKey ?? 0
    };
    const hpSideEffect = action.effectKind === "battle"
      ? delta.hp + (action.baseline.damage ?? 0)
      : delta.hp;
    const visibleDelta = visibleDeltaFor(action, delta);
    const residualBoundaryDelta = subtractDelta(delta, visibleDelta);
    const output: SearchAction = {
      id: action.id,
      actionIndex: action.actionIndex,
      label: action.label,
      effectKind: action.effectKind,
      floorId: action.floorId,
      x: action.x,
      y: action.y,
      direction: action.direction,
      delta,
      hpSideEffect,
      baselineBefore: baselineBeforeResources(action, delta),
      visibleDelta,
      residualBoundaryDelta,
      sideEffectRisk: auditSideEffectRisk(action.effectKind, delta, hpSideEffect, visibleDelta, residualBoundaryDelta)
    };
    if (action.baseline.damage !== undefined) output.baselineDamage = action.baseline.damage;
    const enemyId = enemyIdFor(action);
    if (enemyId !== undefined) output.enemyId = enemyId;
    const itemId = itemIdFor(action);
    if (itemId !== undefined) output.itemId = itemId;
    const doorId = doorIdFor(action);
    if (doorId !== undefined) output.doorId = doorId;
    return output;
  });
  const prefix = {
    actionIndex: evaluated.frozenPrefix.beforeActionIndex,
    hp: evaluated.frozenPrefix.state.base.hp ?? 0,
    money: evaluated.frozenPrefix.state.base.money ?? 0,
    yellowKey: evaluated.frozenPrefix.state.keyItems.yellowKey ?? 0,
    position: evaluated.frozenPrefix.position
  };
  const project = options.project && model === "formula-damage-v0"
    ? await loadReplayProjectForSearch(options.project)
    : undefined;
  const formulaInitial = model === "formula-damage-v0" && evaluated.frozenPrefix.fullState
    ? formulaStateFromDebug(evaluated.frozenPrefix.fullState)
    : undefined;
  const initial = resourcesFromPrefix(evaluated.frozenPrefix.state);
  const baselineOptions: {
    initial: ResourceSummary;
    actions: SearchAction[];
    order: number[];
    model: "baseline-delta-v0" | "formula-damage-v0";
    project?: ProjectData;
    formulaInitial?: FormulaSearchState;
    sideEffects: SideEffectMode;
  } = {
    initial,
    actions,
    order: actions.map((_, index) => index),
    model,
    sideEffects
  };
  if (project !== undefined) baselineOptions.project = project;
  if (formulaInitial !== undefined) baselineOptions.formulaInitial = formulaInitial;
  const attributionCleared = new Set<string>();
  for (const action of actions) {
    const attribution = project ? attributeSideEffects(project, action, attributionCleared) : undefined;
    if (attribution !== undefined) {
      action.sideEffectAttribution = attribution;
      if (attribution.residualExplained) {
        for (const item of attribution.autoGemCandidateItems) {
          attributionCleared.add(positionKey(item.floorId, item.x, item.y));
        }
      }
    }
    attributionCleared.add(positionKey(action.floorId, action.x, action.y));
  }
  const baseline = evaluateOrder(baselineOptions);
  let checkedOrder: SearchWindowReport["checkedOrder"] | undefined;
  if (options.order) {
    const checkedOptions: {
      requestedOrder: number[];
      actions: SearchAction[];
      initial: ResourceSummary;
      model: "baseline-delta-v0" | "formula-damage-v0";
      project?: ProjectData;
      formulaInitial?: FormulaSearchState;
      baseline: {
        final: ResourceSummary;
        minHp: number;
      };
      sideEffects: SideEffectMode;
    } = {
      requestedOrder: options.order,
      actions,
      initial,
      model,
      baseline,
      sideEffects
    };
    if (project !== undefined) checkedOptions.project = project;
    if (formulaInitial !== undefined) checkedOptions.formulaInitial = formulaInitial;
    checkedOrder = evaluateCheckedOrder(checkedOptions);
  }
  const dpOptions: {
    initial: ResourceSummary;
    actions: SearchAction[];
    model: "baseline-delta-v0" | "formula-damage-v0";
    project?: ProjectData;
    formulaInitial?: FormulaSearchState;
    objective: "score" | "min-hp";
    sideEffects: SideEffectMode;
  } = {
    initial,
    actions,
    model,
    objective,
    sideEffects
  };
  if (project !== undefined) dpOptions.project = project;
  if (formulaInitial !== undefined) dpOptions.formulaInitial = formulaInitial;
  const { states, bindingGates } = runExactDp(dpOptions);
  const minHpDpOptions = { ...dpOptions, objective: "min-hp" as const };
  const { states: minHpStates } = objective === "min-hp" ? { states } : runExactDp(minHpDpOptions);
  const fullMask = (1 << actions.length) - 1;
  const best = states.get(fullMask);
  if (!best) {
    throw new Error(`search-window could not find any full-order candidate under ${model} with side-effects=${sideEffects}`);
  }
  const minHpBest = minHpStates.get(fullMask);
  if (!minHpBest) {
    throw new Error(`search-window could not find any min-hp full-order candidate under ${model} with side-effects=${sideEffects}`);
  }
  const segmentReplay: SearchWindowReport["segmentReplay"] = {
    best: evaluateSegmentReplay({
      initial,
      actions,
      order: best.path,
      model,
      ...(project !== undefined ? { project } : {}),
      ...(formulaInitial !== undefined ? { formulaInitial } : {}),
      sideEffects
    }),
    bestMinHp: evaluateSegmentReplay({
      initial,
      actions,
      order: minHpBest.path,
      model,
      ...(project !== undefined ? { project } : {}),
      ...(formulaInitial !== undefined ? { formulaInitial } : {}),
      sideEffects
    })
  };
  if (options.order) {
    const indexByAction = new Map(actions.map((action, index) => [action.actionIndex, index]));
    segmentReplay.checkedOrder = evaluateSegmentReplay({
      initial,
      actions,
      order: options.order.map(actionIndex => indexByAction.get(actionIndex)).filter((index): index is number => index !== undefined),
      model,
      ...(project !== undefined ? { project } : {}),
      ...(formulaInitial !== undefined ? { formulaInitial } : {}),
      sideEffects
    });
  }
  const staticRepairableCandidates = findBestStaticRepairableCandidates({
    initial,
    actions,
    model,
    ...(project !== undefined ? { project } : {}),
    ...(formulaInitial !== undefined ? { formulaInitial } : {}),
    sideEffects,
    objective,
    baseline,
    startPosition: prefix.position
  });
  const staticRepairableBest = staticRepairableCandidates?.best;
  const staticRepairableTimingBest = staticRepairableCandidates?.timingBest;
  const staticRepairableAcceptedBest = staticRepairableCandidates?.acceptedBest;
  if (staticRepairableBest !== undefined && staticRepairableBest.bestOrder.length > 0 && staticRepairableBest.plan.complete) {
    const indexByAction = new Map(actions.map((action, index) => [action.actionIndex, index]));
    segmentReplay.staticRepairableBest = evaluateSegmentReplay({
      initial,
      actions,
      order: staticRepairableBest.bestOrder.map(actionIndex => indexByAction.get(actionIndex)).filter((index): index is number => index !== undefined),
      model,
      ...(project !== undefined ? { project } : {}),
      ...(formulaInitial !== undefined ? { formulaInitial } : {}),
      sideEffects
    });
  }
  if (
    staticRepairableTimingBest !== undefined &&
    staticRepairableTimingBest.bestOrder.length > 0 &&
    staticRepairableTimingBest.plan.complete &&
    staticRepairableTimingBest.bestOrder.join(",") !== staticRepairableBest?.bestOrder.join(",")
  ) {
    const indexByAction = new Map(actions.map((action, index) => [action.actionIndex, index]));
    segmentReplay.staticRepairableTimingBest = evaluateSegmentReplay({
      initial,
      actions,
      order: staticRepairableTimingBest.bestOrder.map(actionIndex => indexByAction.get(actionIndex)).filter((index): index is number => index !== undefined),
      model,
      ...(project !== undefined ? { project } : {}),
      ...(formulaInitial !== undefined ? { formulaInitial } : {}),
      sideEffects
    });
  }

  const report: SearchWindowReport = {
    source: evaluated.source,
    towerId: evaluated.towerId,
    evaluator: {
      id: "baseline-delta-v0",
      exactWithinModel: true,
      limitations: evaluatorLimitations(model)
    },
    selection: {
      optimizableOnly: evaluated.selection.optimizableOnly,
      maxActions,
      model,
      objective,
      sideEffects
    },
    prefix,
    baseline: {
      actionOrder: actions.map(action => action.actionIndex),
      feasible: baseline.feasible,
      final: baseline.final,
      minHp: baseline.minHp,
      score: terminalScore(baseline.final)
    },
    search: {
      actionCount: actions.length,
      reachableMasks: states.size,
      totalMasks: 1 << actions.length,
      fullPermutations: best.fullPermutationCount,
      bestOrder: best.path.map(index => actions[index]?.actionIndex ?? -1),
      objectiveValue: objectiveValue(best, objective),
      bestMinHpOrder: minHpBest.path.map(index => actions[index]?.actionIndex ?? -1),
      bestMinHp: minHpBest.minHp,
      final: best.resources,
      score: terminalScore(best.resources),
      improvementOverBaseline: {
        hp: best.resources.hp - baseline.final.hp,
        minHp: best.minHp - baseline.minHp,
        score: terminalScore(best.resources) - terminalScore(baseline.final)
      },
      bindingGates,
      warnings: [
        ...(model === "formula-damage-v0" && sideEffects === "boundary"
          ? ["formula-damage-v0 keeps non-damage replay-boundary side effects attached to original actions; inspect sideEffectAudit before promoting a candidate."]
          : []),
        ...(model === "formula-damage-v0" && sideEffects === "attributed-v0"
          ? ["attributed-v0 accepts only residuals exactly explained by static item-effect attribution; it is still not a movement/path verifier."]
          : []),
        "Candidate order is not an accepted route improvement until deterministic replay and official runtime trace both pass."
      ]
    },
    sideEffectAudit: buildSideEffectAudit(actions, sideEffects),
    segmentReplay,
    runtimePreflight: buildRuntimePreflight(
      segmentReplay,
      evaluated.frozenPrefix.beforeActionIndex,
      prefix.position,
      actions,
      project
    ),
    actions
  };
  if (staticRepairableCandidates?.summary !== undefined) {
    report.search.staticRepairableSummary = staticRepairableCandidates.summary;
  }
  if (options.decodedRoute !== undefined) {
    report.source.decodedRoute = options.decodedRoute;
    const replayControlEvidence = await loadReplayControlEvidence(options.replay);
    const spliceDraftOptions: {
      decodedRoutePath: string;
      selectedActions: SearchAction[];
      selectionStartAction?: number;
      selectionEndAction?: number;
      staticRepairableBest?: StaticRepairableCandidateReport;
      project?: ProjectData;
      replayControlEvidence?: ReplayControlEvidence;
    } = {
      decodedRoutePath: options.decodedRoute,
      selectedActions: actions
    };
    if (evaluated.selection.startAction !== undefined) spliceDraftOptions.selectionStartAction = evaluated.selection.startAction;
    if (evaluated.selection.endAction !== undefined) spliceDraftOptions.selectionEndAction = evaluated.selection.endAction;
    if (staticRepairableBest !== undefined) spliceDraftOptions.staticRepairableBest = staticRepairableBest;
    if (project !== undefined) spliceDraftOptions.project = project;
    spliceDraftOptions.replayControlEvidence = replayControlEvidence;
    const spliceDraft = await buildDecodedRouteSpliceDraft(spliceDraftOptions);
    if (spliceDraft !== undefined) report.decodedRouteSpliceDraft = spliceDraft;
  }
  if (options.materializedReplay !== undefined) {
    report.source.materializedReplay = options.materializedReplay;
    const gateOptions: {
      baselineReplayPath: string;
      materializedReplayPath: string;
      startAction?: number;
      endAction?: number;
      spliceDraft?: DecodedRouteSpliceDraft;
    } = {
      baselineReplayPath: options.replay,
      materializedReplayPath: options.materializedReplay
    };
    if (evaluated.selection.startAction !== undefined) gateOptions.startAction = evaluated.selection.startAction;
    if (evaluated.selection.endAction !== undefined) gateOptions.endAction = evaluated.selection.endAction;
    if (report.decodedRouteSpliceDraft !== undefined) gateOptions.spliceDraft = report.decodedRouteSpliceDraft;
    report.materializedReplayGate = await buildMaterializedReplayGate(gateOptions);
    if (report.search.staticRepairableBest !== undefined) {
      report.search.staticRepairableBest.fullIntervalGate = fullIntervalAcceptanceFromMaterializedGate(report.materializedReplayGate);
    }
    if (!report.materializedReplayGate.acceptedForOfficialRuntimeTrace) {
      report.runtimePreflight.blockers.push("Full preserve/interleave interval gate rejected the materialized deterministic replay.");
      report.runtimePreflight.nextSteps.unshift("Search must score the full preserve/interleave interval before official runtime-trace.");
    }
  }
  if (staticRepairableBest !== undefined) {
    report.search.staticRepairableBest = staticRepairableBest;
    const preMaterializationGateOptions: {
      candidate: StaticRepairableCandidateReport;
      segment?: SegmentReplayReport;
      actions: SearchAction[];
      spliceDraft?: DecodedRouteSpliceDraft;
    } = {
      candidate: staticRepairableBest,
      actions
    };
    if (segmentReplay.staticRepairableBest !== undefined) preMaterializationGateOptions.segment = segmentReplay.staticRepairableBest;
    if (report.decodedRouteSpliceDraft !== undefined) preMaterializationGateOptions.spliceDraft = report.decodedRouteSpliceDraft;
    report.search.staticRepairableBest.fullIntervalGate = report.materializedReplayGate !== undefined
      ? fullIntervalAcceptanceFromMaterializedGate(report.materializedReplayGate)
      : fullIntervalAcceptanceFromPreMaterializationEstimate(preMaterializationGateOptions);
  }
  if (staticRepairableTimingBest !== undefined) {
    report.search.staticRepairableTimingBest = staticRepairableTimingBest;
    if (report.materializedReplayGate !== undefined && staticRepairableTimingBest.bestOrder.join(",") === staticRepairableBest?.bestOrder.join(",")) {
      report.search.staticRepairableTimingBest.fullIntervalGate = fullIntervalAcceptanceFromMaterializedGate(report.materializedReplayGate);
    }
  }
  if (staticRepairableAcceptedBest !== undefined) {
    report.search.staticRepairableAcceptedBest = staticRepairableAcceptedBest;
    report.search.staticRepairableAcceptedBest.fullIntervalGate = fullIntervalAcceptanceFromAcceptedPreMaterializationEstimate(staticRepairableAcceptedBest);
  } else if (staticRepairableBest !== undefined) {
    report.search.warnings.push("No improving static-repairable candidate passed the full preserve/interleave interval pre-gate.");
    report.runtimePreflight.blockers.push("No improving static-repairable candidate passed the full preserve/interleave interval pre-gate.");
    report.runtimePreflight.nextSteps.unshift("Feed full preserve/interleave interval scoring into candidate selection before materialization.");
  }
  if (options.order !== undefined) report.selection.order = options.order;
  if (checkedOrder !== undefined) report.checkedOrder = checkedOrder;
  if (evaluated.hard !== undefined) report.hard = evaluated.hard;
  if (evaluated.seed !== undefined) report.seed = evaluated.seed;
  if (evaluated.selection.region !== undefined) report.selection.region = evaluated.selection.region;
  if (evaluated.selection.floors !== undefined) report.selection.floors = evaluated.selection.floors;
  if (evaluated.selection.startAction !== undefined) report.selection.startAction = evaluated.selection.startAction;
  if (evaluated.selection.endAction !== undefined) report.selection.endAction = evaluated.selection.endAction;
  if (evaluated.selection.actionSet !== undefined) report.selection.actionSet = evaluated.selection.actionSet;
  report.evaluator.id = model;
  return report;
}

function evaluateCheckedOrder(options: {
  requestedOrder: number[];
  actions: SearchAction[];
  initial: ResourceSummary;
  model: "baseline-delta-v0" | "formula-damage-v0";
  project?: ProjectData;
  formulaInitial?: FormulaSearchState;
  baseline: {
    final: ResourceSummary;
    minHp: number;
  };
  sideEffects: SideEffectMode;
}): SearchWindowReport["checkedOrder"] {
  const indexByAction = new Map(options.actions.map((action, index) => [action.actionIndex, index]));
  const expected = new Set(options.actions.map(action => action.actionIndex));
  if (options.requestedOrder.length !== options.actions.length) {
    throw new Error(`--order must contain exactly ${options.actions.length} action indices`);
  }
  const seen = new Set<number>();
  const order: number[] = [];
  for (const actionIndex of options.requestedOrder) {
    const index = indexByAction.get(actionIndex);
    if (index === undefined || !expected.has(actionIndex)) {
      throw new Error(`--order contains action ${actionIndex}, which is not in the selected window`);
    }
    if (seen.has(actionIndex)) {
      throw new Error(`--order contains duplicate action ${actionIndex}`);
    }
    seen.add(actionIndex);
    order.push(index);
  }
  const evalOptions: {
    initial: ResourceSummary;
    actions: SearchAction[];
    order: number[];
    model: "baseline-delta-v0" | "formula-damage-v0";
    project?: ProjectData;
    formulaInitial?: FormulaSearchState;
    sideEffects: SideEffectMode;
  } = {
    initial: options.initial,
    actions: options.actions,
    order,
    model: options.model,
    sideEffects: options.sideEffects
  };
  if (options.project !== undefined) evalOptions.project = options.project;
  if (options.formulaInitial !== undefined) evalOptions.formulaInitial = options.formulaInitial;
  const evaluated = evaluateOrder(evalOptions);
  return {
    order: options.requestedOrder,
    feasible: evaluated.feasible,
    final: evaluated.final,
    minHp: evaluated.minHp,
    score: terminalScore(evaluated.final),
    improvementOverBaseline: {
      hp: evaluated.final.hp - options.baseline.final.hp,
      minHp: evaluated.minHp - options.baseline.minHp,
      score: terminalScore(evaluated.final) - terminalScore(options.baseline.final)
    }
  };
}

async function buildDecodedRouteSpliceDraft(options: {
  decodedRoutePath: string;
  selectedActions: SearchAction[];
  selectionStartAction?: number;
  selectionEndAction?: number;
  staticRepairableBest?: StaticRepairableCandidateReport;
  project?: ProjectData;
  replayControlEvidence?: ReplayControlEvidence;
}): Promise<DecodedRouteSpliceDraft | undefined> {
  const candidate = options.staticRepairableBest;
  if (!candidate || candidate.bestOrder.length === 0 || !candidate.plan.complete) return undefined;
  const route = JSON.parse(await readFile(options.decodedRoutePath, "utf8")) as { actions?: unknown };
  if (!Array.isArray(route.actions) || !route.actions.every(action => typeof action === "string")) {
    throw new Error(`Decoded route ${options.decodedRoutePath} does not contain a string actions array`);
  }
  const actions = route.actions as string[];
  const startAction = options.selectionStartAction ?? Math.min(...options.selectedActions.map(action => action.actionIndex));
  const endAction = options.selectionEndAction ?? Math.max(...options.selectedActions.map(action => action.actionIndex));
  if (!Number.isInteger(startAction) || !Number.isInteger(endAction) || startAction < 0 || endAction < startAction || endAction >= actions.length) {
    throw new Error(`Cannot build splice draft for invalid range ${startAction}..${endAction}`);
  }
  const replacementActions = candidate.plan.routeActionDraft.actions;
  const originalActions = actions.slice(startAction, endAction + 1);
  const selectedActionIndexes = new Set(options.selectedActions.map(action => action.actionIndex));
  const unselectedActions = originalActions
    .map((action, offset) => ({ actionIndex: startAction + offset, action }))
    .filter(action => !selectedActionIndexes.has(action.actionIndex));
  const closureAnalysis = buildSpliceClosureAnalysis({
    originalActions,
    startAction,
    selectedActionIndexes,
    unselectedActions
  });
  const contextBefore = actions.slice(Math.max(0, startAction - 10), startAction);
  const contextAfter = actions.slice(endAction + 1, Math.min(actions.length, endAction + 11));
  const originalActionCount = originalActions.length;
  const replacementActionCount = replacementActions.length;
  const rangeClosed = unselectedActions.length === 0;
  const preserveInterleaveDraft = buildPreserveInterleaveDraft({
    originalActions,
    startAction,
    selectedActionIndexes,
    replacementActions,
    rangeClosed,
    plan: candidate.plan,
    ...(options.project !== undefined ? { project: options.project } : {}),
    ...(options.replayControlEvidence !== undefined ? { replayControlEvidence: options.replayControlEvidence } : {})
  });
  const blockers = [
    ...(rangeClosed
      ? []
      : [`Splice range is not closed: ${unselectedActions.length} original decoded actions in ${startAction}..${endAction} are not selected window interactions.`]),
    ...candidate.plan.routeActionDraft.blockers,
    "Splice draft has not been replayed by deterministic replay.",
    "Splice draft has not been validated by official runtime-trace.",
    "No .h5route has been encoded or emitted."
  ];
  return {
    generator: "decoded-route-splice-draft-v0",
    sourceDecodedRoute: options.decodedRoutePath,
    candidateName: "staticRepairableBest",
    readyForRuntimeTrace: false,
    replaceRange: {
      startAction,
      endActionInclusive: endAction
    },
    originalRouteLength: actions.length,
    selectedActionCount: selectedActionIndexes.size,
    unselectedActionCount: unselectedActions.length,
    rangeClosed,
    unselectedActions,
    closureAnalysis,
    originalActionCount,
    replacementActionCount,
    splicedRouteLength: actions.length - originalActionCount + replacementActionCount,
    netActionDelta: replacementActionCount - originalActionCount,
    originalActions,
    replacementActions,
    preserveInterleaveDraft,
    contextBefore,
    contextAfter,
    blockers,
    warnings: [
      "This is a report-only splice draft, not a generated decoded route file.",
      "Replacement actions are derived from static BFS and blocked-front triggers only.",
      "Direction repair, callback timing, direct-move/fly/no behavior, and map/event replay still need validation."
    ]
  };
}

async function loadReplayControlEvidence(replayPath: string): Promise<ReplayControlEvidence> {
  const replay = JSON.parse(await readFile(replayPath, "utf8")) as {
    debug?: {
      boundaries?: Array<{
        actionIndex: number;
        action: string;
        position: RuntimePreflightPosition & {
          floorTitle?: string;
        };
        eventKinds?: string[];
        eventCount?: number;
      }>;
      snapshots?: Array<{
        actionIndex: number;
        action: string;
        kind: string;
        phase: string;
        position: RuntimePreflightPosition & {
          floorTitle?: string;
        };
        tile?: {
          tile?: number;
          cls?: string;
          id?: string;
          displayName?: string;
        };
        effect?: {
          kind?: string;
          summary?: string;
        };
        state?: {
          mapState?: {
            clearedCells?: string[];
            hiddenCells?: string[];
          };
        };
      }>;
    };
  };
  const snapshots = replay.debug?.snapshots ?? [];
  const boundaries = replay.debug?.boundaries ?? [];
  const landingByFlyAction = new Map<number, ReplayLandingEvidence>();
  const directMoveByAction = new Map<number, ReplayDirectMoveEvidence>();
  const controlTimingByAction = new Map<number, ReplayControlTimingEvidence>();
  const boundaryByAction = new Map<number, ReplayActionBoundaryEvidence>();
  const clearedCells = buildBaselineClearedCellEvidence(snapshots);
  const flySnapshots = snapshots
    .filter(snapshot => snapshot.action.startsWith("fly:") && snapshot.phase === "before")
    .sort((left, right) => left.actionIndex - right.actionIndex);
  for (const fly of flySnapshots) {
    const targetFloorId = flyTargetFloor(fly.action).targetFloorId;
    if (!targetFloorId) continue;
    const landing = snapshots
      .filter(snapshot => snapshot.actionIndex > fly.actionIndex && snapshot.position.floorId === targetFloorId)
      .sort((left, right) => left.actionIndex - right.actionIndex)
      .at(0);
    if (!landing) continue;
    landingByFlyAction.set(fly.actionIndex, {
      source: "replay-debug-snapshot-v0",
      landingActionIndex: landing.actionIndex,
      landingAction: landing.action,
      kind: landing.kind,
      phase: landing.phase,
      position: landing.position
    });
  }
  for (const boundary of boundaries) {
    boundaryByAction.set(boundary.actionIndex, {
      source: "replay-debug-action-boundary-v0",
      actionIndex: boundary.actionIndex,
      action: boundary.action,
      boundaryPosition: boundary.position,
      ...(boundary.eventKinds !== undefined ? { eventKinds: boundary.eventKinds } : {}),
      ...(boundary.eventCount !== undefined ? { eventCount: boundary.eventCount } : {}),
      notes: [
        "Boundary evidence records the deterministic replay position after this route action.",
        "Use this for report-only position repair diagnostics; official runtime trace is still required after route generation."
      ]
    });
    const actionClass = classifyDecodedRouteAction(boundary.action);
    if (actionClass === "turn" || actionClass === "no") {
      controlTimingByAction.set(boundary.actionIndex, {
        source: "replay-debug-control-boundary-v0",
        actionIndex: boundary.actionIndex,
        action: boundary.action,
        kind: actionClass,
        boundaryPosition: boundary.position,
        ...(boundary.eventKinds !== undefined ? { eventKinds: boundary.eventKinds } : {}),
        ...(boundary.eventCount !== undefined ? { eventCount: boundary.eventCount } : {}),
        notes: [
          "Boundary evidence records the deterministic replay position after this preserved control action.",
          "Use this as a report-only control timing handoff; official runtime trace is still required after route repair."
        ]
      });
    }
    if (!boundary.action.startsWith("move:")) continue;
    const target = parseDirectMoveAction(boundary.action, boundary.position.floorId);
    const actionSnapshots = snapshots
      .filter(snapshot => snapshot.actionIndex === boundary.actionIndex && snapshot.action === boundary.action)
      .map(snapshot => ({
        kind: snapshot.kind,
        phase: snapshot.phase,
        position: snapshot.position
      }));
    directMoveByAction.set(boundary.actionIndex, {
      source: "replay-debug-boundary-v0",
      actionIndex: boundary.actionIndex,
      action: boundary.action,
      boundaryPosition: boundary.position,
      reachedDeclaredTarget: target !== undefined && boundary.position.x === target.x && boundary.position.y === target.y,
      ...(boundary.eventKinds !== undefined ? { eventKinds: boundary.eventKinds } : {}),
      ...(boundary.eventCount !== undefined ? { eventCount: boundary.eventCount } : {}),
      snapshots: actionSnapshots,
      notes: [
        "Boundary evidence records the static replay action boundary position after consuming this decoded action.",
        "Snapshot positions for directMove may remain at the pre-move location; boundary position is the stronger baseline reachability signal.",
        "This is deterministic replay evidence, not official runtime-trace acceptance."
      ]
    });
  }
  return { landingByFlyAction, directMoveByAction, controlTimingByAction, boundaryByAction, clearedCells };
}

function buildBaselineClearedCellEvidence(snapshots: Array<{
  actionIndex: number;
  action: string;
  kind: string;
  phase: string;
  position: RuntimePreflightPosition & {
    floorTitle?: string;
  };
  tile?: {
    tile?: number;
    cls?: string;
    id?: string;
    displayName?: string;
  };
  effect?: {
    kind?: string;
    summary?: string;
  };
  state?: {
    mapState?: {
      clearedCells?: string[];
      hiddenCells?: string[];
    };
  };
}>): BaselineClearedCellEvidence[] {
  const byCell = new Map<string, BaselineClearedCellEvidence>();
  const record = (cell: BaselineClearedCellEvidence): void => {
    const key = positionKey(cell.floorId, cell.x, cell.y);
    const existing = byCell.get(key);
    if (existing === undefined || cell.actionIndex < existing.actionIndex) byCell.set(key, cell);
  };

  for (const snapshot of snapshots) {
    if (snapshot.phase === "before") {
      for (const cell of snapshot.state?.mapState?.clearedCells ?? []) {
        const parsed = parsePositionKey(cell);
        if (!parsed) continue;
        record({
          source: "replay-debug-map-state-v0",
          actionIndex: snapshot.actionIndex,
          action: snapshot.action,
          floorId: parsed.floorId,
          x: parsed.x,
          y: parsed.y,
          kind: snapshot.kind,
          phase: "before",
          reason: "map-state-cleared"
        });
      }
      for (const cell of snapshot.state?.mapState?.hiddenCells ?? []) {
        const parsed = parsePositionKey(cell);
        if (!parsed) continue;
        record({
          source: "replay-debug-map-state-v0",
          actionIndex: snapshot.actionIndex,
          action: snapshot.action,
          floorId: parsed.floorId,
          x: parsed.x,
          y: parsed.y,
          kind: snapshot.kind,
          phase: "before",
          reason: "map-state-hidden"
        });
      }
    }
    if (snapshot.phase !== "after") continue;
    const effectKind = snapshot.effect?.kind;
    const clearsPrimaryCell =
      effectKind === "battle" ||
      effectKind === "door" ||
      effectKind === "itemEffect" ||
      effectKind === "itemPickup";
    if (clearsPrimaryCell) {
      record({
        source: "replay-debug-effect-v0",
        actionIndex: snapshot.actionIndex,
        action: snapshot.action,
        floorId: snapshot.position.floorId,
        x: snapshot.position.x,
        y: snapshot.position.y,
        kind: snapshot.kind,
        phase: "after",
        ...(effectKind !== undefined ? { effectKind } : {}),
        ...(snapshot.tile !== undefined ? { tile: snapshot.tile } : {}),
        reason: "primary-effect-cell"
      });
    }
    if (effectKind === "skippedCleared") {
      record({
        source: "replay-debug-effect-v0",
        actionIndex: snapshot.actionIndex,
        action: snapshot.action,
        floorId: snapshot.position.floorId,
        x: snapshot.position.x,
        y: snapshot.position.y,
        kind: snapshot.kind,
        phase: "after",
        effectKind,
        ...(snapshot.tile !== undefined ? { tile: snapshot.tile } : {}),
        reason: "skipped-cleared-evidence"
      });
    }
    for (const autoGem of parseAutoGemSummary(snapshot.effect?.summary)) {
      record({
        source: "replay-debug-effect-v0",
        actionIndex: snapshot.actionIndex,
        action: snapshot.action,
        floorId: snapshot.position.floorId,
        x: autoGem.x,
        y: autoGem.y,
        kind: snapshot.kind,
        phase: "after",
        ...(effectKind !== undefined ? { effectKind } : {}),
        reason: "auto-gem-summary",
        tile: {
          id: autoGem.itemId
        }
      });
    }
  }

  return [...byCell.values()].sort((left, right) =>
    left.actionIndex - right.actionIndex ||
    left.floorId.localeCompare(right.floorId) ||
    left.y - right.y ||
    left.x - right.x
  );
}

function parseAutoGemSummary(summary: string | undefined): Array<{ itemId: string; x: number; y: number }> {
  if (!summary?.includes("autoGem=")) return [];
  const output: Array<{ itemId: string; x: number; y: number }> = [];
  const pattern = /([A-Za-z0-9_]+)@(\d+),(\d+)/g;
  for (;;) {
    const match = pattern.exec(summary);
    if (!match) break;
    const x = Number.parseInt(match[2] ?? "", 10);
    const y = Number.parseInt(match[3] ?? "", 10);
    if (!match[1] || !Number.isInteger(x) || !Number.isInteger(y)) continue;
    output.push({ itemId: match[1], x, y });
  }
  return output;
}

function buildPreserveInterleaveDraft(options: {
  originalActions: string[];
  startAction: number;
  selectedActionIndexes: Set<number>;
  replacementActions: string[];
  rangeClosed: boolean;
  plan: RouteRepairPlan;
  project?: ProjectData;
  replayControlEvidence?: ReplayControlEvidence;
}): PreserveInterleaveDraft {
  const preservedOriginalActions: PreserveInterleaveDraft["preservedOriginalActions"] = [];
  const droppedSelectedOriginalActions: PreserveInterleaveDraft["droppedSelectedOriginalActions"] = [];
  const segmentActions: string[] = [];
  const preservedSegmentOffsets = new Map<number, number>();
  let inserted = false;
  let insertionActionIndex: number | undefined;

  for (const [offset, action] of options.originalActions.entries()) {
    const actionIndex = options.startAction + offset;
    if (options.selectedActionIndexes.has(actionIndex)) {
      droppedSelectedOriginalActions.push({
        actionIndex,
        action,
        class: classifyDecodedRouteAction(action)
      });
      if (!inserted) {
        insertionActionIndex = actionIndex;
        segmentActions.push(...options.replacementActions);
        inserted = true;
      }
      continue;
    }
    preservedOriginalActions.push({
      actionIndex,
      action,
      class: classifyDecodedRouteAction(action)
    });
    preservedSegmentOffsets.set(actionIndex, segmentActions.length);
    segmentActions.push(action);
  }
  if (!inserted && options.replacementActions.length > 0) {
    insertionActionIndex = options.startAction;
    segmentActions.unshift(...options.replacementActions);
  }

  const conflictAudit = buildPreserveInterleaveConflictAudit({
    plan: options.plan,
    replacementActions: options.replacementActions,
    preservedOriginalActions,
    ...(options.project !== undefined ? { project: options.project } : {}),
    ...(options.replayControlEvidence !== undefined ? { replayControlEvidence: options.replayControlEvidence } : {}),
    ...(insertionActionIndex !== undefined ? { insertionActionIndex } : {})
  });
  const rerouteMaterializationDraft = buildRerouteMaterializationDraft({
    segmentActions,
    preservedSegmentOffsets,
    conflictAudit
  });
  const readyForDeterministicReplay = conflictAudit.deterministicSegmentReplayAudit.replayable;
  const blockers = [
    ...(readyForDeterministicReplay ? [] : ["Preserve/interleave draft has not been replayed by deterministic replay."]),
    ...(readyForDeterministicReplay ? [] : ["Candidate replacement skeleton is inserted at the first selected action slot; spatial and timing conflicts with preserved original actions are unresolved."]),
    ...(readyForDeterministicReplay ? [] : ["Static-BFS cardinal actions have not been reconciled with original move:/fly:/turn/no replay-control actions."]),
    ...(options.plan.itemMapReplayAudit.blockedCount > 0
      ? ["Auto-attributed pickups remain abstract and must be replaced by deterministic item/map replay before route emission."]
      : []),
    "Official runtime-trace has not validated this draft."
  ];
  const warnings = [
    "This draft preserves unselected decoded actions while dropping selected original actions and inserting the candidate static-BFS skeleton once.",
    "It is intended to make the next route-repair problem explicit, not to generate an accepted route.",
    ...(options.rangeClosed
      ? ["The source range is already closed; ordinary splice validation is still required."]
      : ["The source range is non-closed; this draft is safer than dropping unselected actions but still not replay-ready."])
  ];

  const output: PreserveInterleaveDraft = {
    generator: "preserve-interleave-draft-v0",
    strategy: "candidate-order-prefix-v0",
    readyForDeterministicReplay,
    actionCount: segmentActions.length,
    preservedOriginalActionCount: preservedOriginalActions.length,
    droppedSelectedOriginalActionCount: droppedSelectedOriginalActions.length,
    insertedReplacementActionCount: options.replacementActions.length,
    segmentActions,
    segmentActionCounts: countRouteActions(segmentActions),
    segmentActionClassCounts: countRouteActionClasses(segmentActions),
    conflictAudit,
    ...(rerouteMaterializationDraft !== undefined ? { rerouteMaterializationDraft } : {}),
    preservedOriginalActions,
    droppedSelectedOriginalActions,
    blockers,
    warnings
  };
  if (insertionActionIndex !== undefined) output.insertionActionIndex = insertionActionIndex;
  return output;
}

function buildPreserveInterleaveConflictAudit(options: {
  plan: RouteRepairPlan;
  project?: ProjectData;
  replayControlEvidence?: ReplayControlEvidence;
  replacementActions: string[];
  insertionActionIndex?: number;
  preservedOriginalActions: PreserveInterleaveDraft["preservedOriginalActions"];
}): PreserveInterleaveConflictAudit {
  const insertionActionIndex = options.insertionActionIndex;
  const firstPreserved = insertionActionIndex === undefined
    ? options.preservedOriginalActions[0]
    : options.preservedOriginalActions.find(action => action.actionIndex > insertionActionIndex);
  const preservedActionDecisions = options.preservedOriginalActions.map(action => classifyPreservedActionDecision(action));
  const directMoveRepairAudit = buildDirectMoveRepairAudit({
    plan: options.plan,
    preservedOriginalActions: options.preservedOriginalActions,
    ...(options.project !== undefined ? { project: options.project } : {}),
    ...(options.replayControlEvidence !== undefined ? { replayControlEvidence: options.replayControlEvidence } : {}),
    ...(insertionActionIndex !== undefined ? { insertionActionIndex } : {})
  });
  const controlBoundaryAudit = buildControlBoundaryAudit({
    plan: options.plan,
    ...(options.project !== undefined ? { project: options.project } : {}),
    preservedOriginalActions: options.preservedOriginalActions,
    ...(options.replayControlEvidence !== undefined ? { replayControlEvidence: options.replayControlEvidence } : {}),
      ...(insertionActionIndex !== undefined ? { insertionActionIndex } : {})
  });
  const deterministicSegmentReplayAudit = buildPreserveInterleaveSegmentReplayAudit({
    plan: options.plan,
    replacementActions: options.replacementActions,
    preservedOriginalActions: options.preservedOriginalActions,
    directMoveRepairAudit,
    controlBoundaryAudit
  });
  const decisionCounts: Record<string, number> = {};
  for (const decision of preservedActionDecisions) {
    decisionCounts[decision.decision] = (decisionCounts[decision.decision] ?? 0) + 1;
  }
  const mustPreserveCount = decisionCounts["must-preserve"] ?? 0;
  const needsRepairCount = decisionCounts["needs-repair"] ?? 0;
  const routeRepairReadiness = buildPreserveInterleaveRepairReadiness({
    directMoveRepairAudit,
    controlBoundaryAudit,
    preservedActionDecisions,
    itemMapReplayAudit: options.plan.itemMapReplayAudit,
    deterministicSegmentReplayAudit
  });
  const blockingReasons = [
    ...(mustPreserveCount > 0
      ? [`${mustPreserveCount} preserved replay-control actions must keep their timing or be explicitly remodeled.`]
      : []),
    ...(needsRepairCount > 0
      ? [`${needsRepairCount} preserved direct-move actions are baseline-position dependent and need route repair.`]
      : []),
    ...(options.replacementActions.length > 0 && firstPreserved !== undefined
      ? [`First preserved action ${firstPreserved.actionIndex} (${firstPreserved.action}) would run after the inserted candidate skeleton, not after the original selected action.`]
      : []),
    ...(!options.plan.complete ? ["Static repair plan is incomplete."] : []),
    ...(options.plan.startPosition.floorId !== options.plan.endPosition.floorId
      ? ["Replacement skeleton changes floor inside a static same-window draft, which requires runtime validation."]
      : [])
  ];
  const severity: PreserveInterleaveConflictAudit["severity"] =
    blockingReasons.length > 0 ? "blocking" : preservedActionDecisions.length > 0 ? "warning" : "none";
  const output: PreserveInterleaveConflictAudit = {
    severity,
    replacementSkeleton: {
      actionCount: options.replacementActions.length,
      startPosition: options.plan.startPosition,
      endPosition: options.plan.endPosition,
      sameFloor: options.plan.startPosition.floorId === options.plan.endPosition.floorId
    },
    preservedActionDecisions,
    directMoveRepairAudit,
    controlBoundaryAudit,
    deterministicSegmentReplayAudit,
    routeRepairReadiness,
    decisionCounts,
    blockingReasons,
    notes: [
      "This audit classifies preserved baseline actions by repair burden after candidate skeleton insertion.",
      "must-preserve actions are replay-control or floor-control actions whose timing is part of the original route contract.",
      "needs-repair actions are direct moves that must be recomputed from the candidate skeleton end state.",
      "maybe-reusable actions are cardinal movement actions that may be reusable only after deterministic position replay."
    ]
  };
  if (firstPreserved !== undefined) {
    output.firstPreservedActionAfterInsertion = {
      actionIndex: firstPreserved.actionIndex,
      action: firstPreserved.action,
      class: firstPreserved.class
    };
  }
  return output;
}

function buildRerouteMaterializationDraft(options: {
  segmentActions: string[];
  preservedSegmentOffsets: Map<number, number>;
  conflictAudit: PreserveInterleaveConflictAudit;
}): PreserveInterleaveRerouteMaterializationDraft | undefined {
  const reroutes = options.conflictAudit.controlBoundaryAudit.segments
    .map(segment => segment.cardinalRerouteAudit)
    .filter((audit): audit is CardinalRerouteAudit => audit !== undefined && audit.rerouteReachable && audit.suffixReplay?.readyForSegmentReplay === true);
  if (reroutes.length === 0) return undefined;
  const blockers: string[] = [];

  type RerouteApplicationPlan = {
    audit: CardinalRerouteAudit;
    firstDivergenceActionIndex: number;
    replacedStart: number;
    replacedEnd: number;
  };

  const plans: RerouteApplicationPlan[] = [];
  let skippedRerouteCount = 0;
  for (const reroute of reroutes) {
    if (reroute.firstDivergenceActionIndex === undefined) {
      skippedRerouteCount += 1;
      blockers.push("Skipped reachable reroute prefix without first divergence action index.");
      continue;
    }
    const replacedStart = options.preservedSegmentOffsets.get(reroute.firstDivergenceActionIndex) ?? -1;
    const replacedEnd = replacedStart + reroute.preservedPrefixActionCount;
    if (replacedStart < 0 || replacedEnd > options.segmentActions.length || replacedEnd < replacedStart) {
      skippedRerouteCount += 1;
      blockers.push(`Skipped reroute prefix at action ${reroute.firstDivergenceActionIndex}: action range is outside the preserve/interleave segment.`);
      continue;
    }
    plans.push({
      audit: reroute,
      firstDivergenceActionIndex: reroute.firstDivergenceActionIndex,
      replacedStart,
      replacedEnd
    });
  }

  plans.sort((a, b) => a.replacedStart - b.replacedStart || a.replacedEnd - b.replacedEnd);

  const nonOverlappingPlans: RerouteApplicationPlan[] = [];
  let nextAllowedStart = 0;
  for (const plan of plans) {
    if (plan.replacedStart < nextAllowedStart) {
      skippedRerouteCount += 1;
      blockers.push(`Skipped reroute prefix at action ${plan.firstDivergenceActionIndex}: replacement range overlaps an earlier materialized reroute.`);
      continue;
    }
    nonOverlappingPlans.push(plan);
    nextAllowedStart = plan.replacedEnd;
  }

  const actions: string[] = [];
  let cursor = 0;
  for (const plan of nonOverlappingPlans) {
    actions.push(...options.segmentActions.slice(cursor, plan.replacedStart));
    actions.push(...plan.audit.replacementActions);
    cursor = plan.replacedEnd;
  }
  actions.push(...options.segmentActions.slice(cursor));

  return {
    generator: "preserve-interleave-reroute-materialization-draft-v0",
    readyForDeterministicReplay: false,
    segmentActionCount: actions.length,
    originalSegmentActionCount: options.segmentActions.length,
    netActionDelta: actions.length - options.segmentActions.length,
    appliedRerouteCount: nonOverlappingPlans.length,
    skippedRerouteCount,
    actions,
    actionCounts: countRouteActions(actions),
    applications: nonOverlappingPlans.map(plan => ({
      firstDivergenceActionIndex: plan.firstDivergenceActionIndex,
      replacedPreservedActionCount: plan.audit.preservedPrefixActionCount,
      replacementActionCount: plan.audit.replacementActions.length,
      netActionDelta: plan.audit.replacementActions.length - plan.audit.preservedPrefixActionCount,
      replacementActions: plan.audit.replacementActions
    })),
    blockers: [
      ...blockers,
      "Reroute materialization draft has not been deterministic-replayed.",
      "Official runtime-trace has not validated this draft."
    ],
    limitations: [
      "This draft rewrites the report-layer preserve/interleave segment actions only; it does not write a decoded route file.",
      "Action-index mapping is conservative and materializes only non-overlapping reachable reroute prefixes with replay-ready suffixes.",
      "Deterministic replay and official runtime trace remain required before route acceptance."
    ]
  };
}

function buildDirectMoveRepairAudit(options: {
  project?: ProjectData;
  plan: RouteRepairPlan;
  preservedOriginalActions: PreserveInterleaveDraft["preservedOriginalActions"];
  insertionActionIndex?: number;
  replayControlEvidence?: ReplayControlEvidence;
}): StaticDirectMoveAudit {
  const limitations = [
    "Uses static floor maps plus cells cleared by the candidate static-BFS plan.",
    "Stops at fly/no/turn because those actions change floor/control timing or direction semantics not modeled here.",
    "Does not model direct-move coalescing, map damage, ambush, auto events, or official callback timing."
  ];
  if (!options.project) {
    return {
      model: "static-bfs-after-skeleton-v0",
      available: false,
      checkedCount: 0,
      reachableCount: 0,
      blockedCount: 0,
      baselineEvidenceCount: 0,
      baselineMutableReachableCount: 0,
      baselineFloorContextReachableCount: 0,
      blockedButBaselineReachedCount: 0,
      blockedWithoutBaselineReachCount: 0,
      checks: [],
      limitations: ["Project data is unavailable; direct-move static repair audit cannot run.", ...limitations]
    };
  }
  const cleared = clearedCellsFromPlan(options.plan);
  const actionsToAudit = options.insertionActionIndex === undefined
    ? options.preservedOriginalActions
    : options.preservedOriginalActions.filter(action => action.actionIndex > (options.insertionActionIndex ?? -1));
  return auditStaticDirectMoves({
    model: "static-bfs-after-skeleton-v0",
    project: options.project,
    startPosition: options.plan.endPosition,
    actions: actionsToAudit,
    cleared,
    limitations,
    ...(options.replayControlEvidence !== undefined ? { replayControlEvidence: options.replayControlEvidence } : {})
  });
}

function buildPreserveInterleaveSegmentReplayAudit(options: {
  plan: RouteRepairPlan;
  replacementActions: string[];
  preservedOriginalActions: PreserveInterleaveDraft["preservedOriginalActions"];
  directMoveRepairAudit: StaticDirectMoveAudit;
  controlBoundaryAudit: PreserveInterleaveConflictAudit["controlBoundaryAudit"];
}): PreserveInterleaveSegmentReplayAudit {
  const segmentDirectMoveAudits = options.controlBoundaryAudit.segments
    .map(segment => segment.directMoveRepairAudit)
    .filter((audit): audit is StaticDirectMoveAudit => audit !== undefined);
  const directMoveAudits = segmentDirectMoveAudits.length > 0
    ? segmentDirectMoveAudits
    : [options.directMoveRepairAudit];
  const cardinalAudits = options.controlBoundaryAudit.segments
    .map(segment => segment.cardinalPositionReplayAudit)
    .filter((audit): audit is CardinalPositionReplayAudit => audit !== undefined);
  const cardinalRerouteAudits = options.controlBoundaryAudit.segments
    .map(segment => segment.cardinalRerouteAudit)
    .filter((audit): audit is CardinalRerouteAudit => audit !== undefined);
  const directMoveBlockedCount = directMoveAudits.reduce((total, audit) => total + audit.blockedCount, 0);
  const needsControlTimingSegmentCount = options.controlBoundaryAudit.segments.filter(segment => segment.status === "needs-control-timing").length;
  const needsLandingEvidenceSegmentCount = options.controlBoundaryAudit.segments.filter(segment => segment.status === "needs-landing-evidence").length;
  const preservedDirectionCount = options.preservedOriginalActions.filter(action => action.class === "direction").length;
  const checkedDirectionCount = cardinalAudits.reduce((total, audit) => total + audit.checkedDirectionCount, 0);
  const blockedDirectionCount = cardinalAudits.reduce((total, audit) => total + audit.blockedDirectionCount, 0);
  const checks: PreserveInterleaveSegmentReplayAudit["checks"] = [
    {
      name: "replacement-static-plan",
      passed: options.plan.complete && options.replacementActions.length === options.plan.routeActionDraft.actionCount,
      detail: `plan.complete=${options.plan.complete}, replacementActions=${options.replacementActions.length}, routeActionDraft.actionCount=${options.plan.routeActionDraft.actionCount}`
    },
    {
      name: "direct-move-evidence",
      passed: directMoveBlockedCount === 0,
      detail: `blockedDirectMoves=${directMoveBlockedCount}`
    },
    {
      name: "control-boundary-evidence",
      passed: needsControlTimingSegmentCount === 0 && needsLandingEvidenceSegmentCount === 0,
      detail: `needsControlTiming=${needsControlTimingSegmentCount}, needsLandingEvidence=${needsLandingEvidenceSegmentCount}`
    },
    {
      name: "cardinal-position-evidence",
      passed: checkedDirectionCount === preservedDirectionCount && blockedDirectionCount === 0,
      detail: `checkedDirections=${checkedDirectionCount}, preservedDirections=${preservedDirectionCount}, blockedDirections=${blockedDirectionCount}`
    },
    ...(cardinalRerouteAudits.length > 0
      ? [{
          name: "cardinal-reroute-prefix-evidence" as const,
          passed: cardinalRerouteAudits.every(audit => audit.rerouteReachable),
          detail: `reachableReroutes=${cardinalRerouteAudits.filter(audit => audit.rerouteReachable).length}, totalReroutes=${cardinalRerouteAudits.length}`
        }]
      : []),
    {
      name: "item-map-evidence",
      passed: options.plan.itemMapReplayAudit.blockedCount === 0,
      detail: `autoAttributedPickupCount=${options.plan.itemMapReplayAudit.autoAttributedPickupCount}, blockedItemMapChecks=${options.plan.itemMapReplayAudit.blockedCount}`
    }
  ];
  const blockers = checks
    .filter(check => !check.passed)
    .map(check => `${check.name}: ${check.detail}`);
  const reroutePrefixReplay = buildReroutePrefixReplaySummary(cardinalRerouteAudits);
  const output: PreserveInterleaveSegmentReplayAudit = {
    model: "preserve-interleave-segment-replay-v0",
    replayable: blockers.length === 0,
    checkedActionCount: options.replacementActions.length + options.preservedOriginalActions.length,
    replacementActionCount: options.replacementActions.length,
    preservedActionCount: options.preservedOriginalActions.length,
    blockerCount: blockers.length,
    checks,
    blockers,
    acceptance: "deterministic-report-only",
    limitations: [
      "Aggregates report-layer evidence for the preserve/interleave action stream; it does not emit decoded route output.",
      "Replacement actions are trusted only through static-bfs-v0 routeActionDraft and item/map handoff audits.",
      "Preserved directMove, fly/turn/no, and cardinal actions are trusted only through replay-debug evidence and static repair checks.",
      "Official runtime trace is still required after a concrete route is materialized."
    ]
  };
  if (reroutePrefixReplay !== undefined) output.reroutePrefixReplay = reroutePrefixReplay;
  return output;
}

function buildReroutePrefixReplaySummary(
  audits: CardinalRerouteAudit[]
): NonNullable<PreserveInterleaveSegmentReplayAudit["reroutePrefixReplay"]> | undefined {
  if (audits.length === 0) return undefined;
  const reachable = audits.filter(audit => audit.rerouteReachable);
  const replacementStepCount = sumNumberList(reachable.map(audit => audit.replacementStepCount ?? 0));
  const preservedPrefixActionCount = sumNumberList(reachable.map(audit => audit.preservedPrefixActionCount));
  const suffixReplays = reachable
    .map(audit => audit.suffixReplay)
    .filter((suffix): suffix is NonNullable<CardinalRerouteAudit["suffixReplay"]> => suffix !== undefined);
  const suffixReplayReadyCount = suffixReplays.filter(suffix => suffix.readyForSegmentReplay).length;
  const suffixReplayBlockedCount = suffixReplays.filter(suffix => !suffix.readyForSegmentReplay).length;
  const readyForNextSegmentReplay = reachable.length === audits.length && suffixReplayBlockedCount === 0;
  return {
    model: "preserved-cardinal-reroute-prefix-replay-v0",
    auditCount: audits.length,
    reachableCount: reachable.length,
    blockedCount: audits.length - reachable.length,
    replacementStepCount,
    preservedPrefixActionCount,
    netStepDelta: replacementStepCount - preservedPrefixActionCount,
    readyForNextSegmentReplay,
    suffixReplayReadyCount,
    suffixReplayBlockedCount,
    suffixReplayCheckedDirectionCount: sumNumberList(suffixReplays.map(suffix => suffix.checkedDirectionCount)),
    suffixReplayBlockedDirectionCount: sumNumberList(suffixReplays.map(suffix => suffix.blockedDirectionCount)),
    suffixReplayPositionDivergenceCount: sumNumberList(suffixReplays.map(suffix => suffix.positionDivergenceCount)),
    firstDivergenceActions: audits
      .map(audit => audit.firstDivergenceActionIndex)
      .filter((actionIndex): actionIndex is number => actionIndex !== undefined),
    nextAction: readyForNextSegmentReplay
      ? "Materialize reachable reroute prefixes and suffix replay evidence into the preserved segment, then run deterministic replay."
      : reachable.length === audits.length
        ? "Repair suffix replay blockers after the reachable reroute prefix before deterministic segment replay."
        : "Resolve blocked reroute prefixes before rerunning deterministic segment replay.",
    limitations: [
      "This summary only covers prefix reroutes to the first cardinal divergence in each segment.",
      "Suffix replay after the reroute target is report-layer evidence only; it is not a materialized decoded route.",
      "It does not change the main replayable flag or official runtime acceptance."
    ]
  };
}

function buildPreserveInterleaveRepairReadiness(options: {
  directMoveRepairAudit: StaticDirectMoveAudit;
  controlBoundaryAudit: PreserveInterleaveConflictAudit["controlBoundaryAudit"];
  preservedActionDecisions: PreserveInterleaveConflictAudit["preservedActionDecisions"];
  itemMapReplayAudit: ItemMapReplayAudit;
  deterministicSegmentReplayAudit: PreserveInterleaveSegmentReplayAudit;
}): PreserveInterleaveRepairReadiness {
  const segmentDirectMoveAudits = options.controlBoundaryAudit.segments
    .map(segment => segment.directMoveRepairAudit)
    .filter((audit): audit is StaticDirectMoveAudit => audit !== undefined);
  const segmentCardinalPositionAudits = options.controlBoundaryAudit.segments
    .map(segment => segment.cardinalPositionReplayAudit)
    .filter((audit): audit is CardinalPositionReplayAudit => audit !== undefined);
  const segmentCardinalRerouteAudits = options.controlBoundaryAudit.segments
    .map(segment => segment.cardinalRerouteAudit)
    .filter((audit): audit is CardinalRerouteAudit => audit !== undefined);
  const directMoveAudits = segmentDirectMoveAudits.length > 0
    ? segmentDirectMoveAudits
    : [options.directMoveRepairAudit];
  const initialDirectMoveReadiness: PreserveInterleaveRepairReadiness["directMove"] = {
    checkedCount: 0,
    reachableCount: 0,
    blockedCount: 0,
    baselineMutableReachableCount: 0,
    baselineFloorContextReachableCount: 0,
    baselineFloorContextPolicy: {
      model: "apply-replay-debug-direct-move-context-v0",
      appliedCount: 0,
      acceptance: "diagnostic-only"
    }
  };
  const directMove = directMoveAudits.reduce<PreserveInterleaveRepairReadiness["directMove"]>(
    (acc, audit) => ({
      checkedCount: acc.checkedCount + audit.checkedCount,
      reachableCount: acc.reachableCount + audit.reachableCount,
      blockedCount: acc.blockedCount + audit.blockedCount,
      baselineMutableReachableCount: acc.baselineMutableReachableCount + audit.baselineMutableReachableCount,
      baselineFloorContextReachableCount: acc.baselineFloorContextReachableCount + audit.baselineFloorContextReachableCount,
      baselineFloorContextPolicy: {
        model: "apply-replay-debug-direct-move-context-v0",
        appliedCount: acc.baselineFloorContextPolicy.appliedCount + audit.baselineFloorContextReachableCount,
        acceptance: "diagnostic-only"
      }
    }),
    initialDirectMoveReadiness
  );
  const maybeReusableDirectionCount = options.preservedActionDecisions.filter(decision => decision.decision === "maybe-reusable").length;
  const mustPreserveControlCount = options.preservedActionDecisions.filter(decision => decision.decision === "must-preserve").length;
  const controlTimingEvidenceAppliedCount = options.controlBoundaryAudit.segments.filter(segment => segment.status === "control-timing-evidence-available").length;
  const needsControlTimingSegmentCount = options.controlBoundaryAudit.segments.filter(segment => segment.status === "needs-control-timing").length;
  const needsLandingEvidenceSegmentCount = options.controlBoundaryAudit.segments.filter(segment => segment.status === "needs-landing-evidence").length;
  const cardinalCheckedDirectionCount = segmentCardinalPositionAudits.reduce((total, audit) => total + audit.checkedDirectionCount, 0);
  const cardinalReusableDirectionCount = segmentCardinalPositionAudits.reduce((total, audit) => total + audit.reusableDirectionCount, 0);
  const cardinalBlockedDirectionCount = segmentCardinalPositionAudits.reduce((total, audit) => total + audit.blockedDirectionCount, 0);
  const cardinalPreservedInteractionCount = segmentCardinalPositionAudits.reduce((total, audit) => total + audit.preservedInteractionCount, 0);
  const cardinalAppliedDirectMoveCount = segmentCardinalPositionAudits.reduce((total, audit) => total + audit.appliedDirectMoveCount, 0);
  const cardinalDirectionUncheckedCount = Math.max(0, maybeReusableDirectionCount - cardinalCheckedDirectionCount);
  const autoAttributedPickupStillAbstract = options.itemMapReplayAudit.blockedCount > 0;
  const blockers: string[] = [];
  let stage: PreserveInterleaveRepairReadiness["stage"];
  let nextAction: string;
  let deterministicReplayReady = false;

  if (directMove.blockedCount > 0) {
    stage = "blocked-direct-move";
    nextAction = "Resolve remaining preserved move:x:y reachability before ordinary movement replay.";
    blockers.push(`${directMove.blockedCount} preserved directMove checks are still blocked.`);
  } else if (needsControlTimingSegmentCount > 0 || needsLandingEvidenceSegmentCount > 0) {
    stage = "needs-control-timing-model";
    nextAction = "Model preserved fly/turn/no timing before replaying ordinary direction actions.";
    if (needsControlTimingSegmentCount > 0) blockers.push(`${needsControlTimingSegmentCount} control-boundary segments still need turn/no timing semantics.`);
    if (needsLandingEvidenceSegmentCount > 0) blockers.push(`${needsLandingEvidenceSegmentCount} control-boundary segments still need landing evidence.`);
  } else if (cardinalBlockedDirectionCount > 0) {
    stage = "blocked-cardinal-position";
    nextAction = "Resolve preserved cardinal direction blockers before deterministic segment replay.";
    blockers.push(`${cardinalBlockedDirectionCount} preserved cardinal direction actions are blocked under the current mutable-position replay model.`);
  } else if (maybeReusableDirectionCount > 0) {
    if (cardinalDirectionUncheckedCount > 0) {
      stage = "needs-cardinal-position-replay";
      nextAction = "Replay ordinary cardinal direction actions against mutable position state and candidate-cleared cells.";
      blockers.push(`${cardinalDirectionUncheckedCount} preserved cardinal direction actions still need deterministic position replay.`);
    } else if (options.deterministicSegmentReplayAudit.replayable) {
      stage = "needs-route-materialization";
      deterministicReplayReady = true;
      nextAction = "Materialize the report-level preserve/interleave stream into a concrete decoded route segment before official runtime trace.";
    } else {
      stage = "needs-deterministic-segment-replay";
      nextAction = "Run deterministic segment replay over the preserve/interleave action stream before official runtime trace.";
      blockers.push(...options.deterministicSegmentReplayAudit.blockers);
      if (autoAttributedPickupStillAbstract) blockers.push("Candidate skeleton still includes abstract auto-attributed pickup dependencies.");
    }
  } else {
    if (options.deterministicSegmentReplayAudit.replayable) {
      stage = "needs-route-materialization";
      deterministicReplayReady = true;
      nextAction = "Materialize the report-level preserve/interleave stream into a concrete decoded route segment before official runtime trace.";
    } else {
      stage = "needs-deterministic-segment-replay";
      nextAction = "Run deterministic segment replay over the preserve/interleave action stream before official runtime trace.";
      blockers.push(...options.deterministicSegmentReplayAudit.blockers);
      if (autoAttributedPickupStillAbstract) blockers.push("Candidate skeleton still includes abstract auto-attributed pickup dependencies.");
    }
  }

  return {
    model: "preserve-interleave-repair-readiness-v0",
    deterministicReplayReady,
    stage,
    directMove,
    controlTimingPolicy: {
      model: "apply-replay-debug-control-boundary-v0",
      appliedCount: controlTimingEvidenceAppliedCount,
      acceptance: "diagnostic-only"
    },
    cardinalPositionReplay: {
      model: "preserved-cardinal-position-replay-v0",
      checkedDirectionCount: cardinalCheckedDirectionCount,
      reusableDirectionCount: cardinalReusableDirectionCount,
      blockedDirectionCount: cardinalBlockedDirectionCount,
      positionDivergenceCount: segmentCardinalPositionAudits.reduce((total, audit) => total + audit.positionDivergenceCount, 0),
      positionDivergenceSummary: mergeCardinalPositionDivergenceSummaries(segmentCardinalPositionAudits.map(audit => audit.positionDivergenceSummary)),
      preservedInteractionCount: cardinalPreservedInteractionCount,
      appliedDirectMoveCount: cardinalAppliedDirectMoveCount,
      rerouteAuditCount: segmentCardinalRerouteAudits.length,
      rerouteReachableCount: segmentCardinalRerouteAudits.filter(audit => audit.rerouteReachable).length,
      rerouteBlockedCount: segmentCardinalRerouteAudits.filter(audit => !audit.rerouteReachable).length,
      acceptance: "diagnostic-only"
    },
    itemMapReplay: {
      model: options.itemMapReplayAudit.model,
      autoAttributedPickupCount: options.itemMapReplayAudit.autoAttributedPickupCount,
      reachablePickupCount: options.itemMapReplayAudit.reachablePickupCount,
      validatedStaticItemCount: options.itemMapReplayAudit.validatedStaticItemCount,
      duplicateClearedCellCount: options.itemMapReplayAudit.duplicateClearedCellCount,
      blockedCount: options.itemMapReplayAudit.blockedCount,
      acceptance: options.itemMapReplayAudit.acceptance
    },
    deterministicSegmentReplay: {
      model: options.deterministicSegmentReplayAudit.model,
      replayable: options.deterministicSegmentReplayAudit.replayable,
      checkedActionCount: options.deterministicSegmentReplayAudit.checkedActionCount,
      blockerCount: options.deterministicSegmentReplayAudit.blockerCount,
      ...(options.deterministicSegmentReplayAudit.reroutePrefixReplay !== undefined
        ? { reroutePrefixReplay: options.deterministicSegmentReplayAudit.reroutePrefixReplay }
        : {}),
      acceptance: options.deterministicSegmentReplayAudit.acceptance
    },
    remaining: {
      maybeReusableDirectionCount,
      cardinalDirectionUncheckedCount,
      cardinalDirectionBlockedCount: cardinalBlockedDirectionCount,
      mustPreserveControlCount,
      controlTimingEvidenceAppliedCount,
      needsControlTimingSegmentCount,
      needsLandingEvidenceSegmentCount,
      autoAttributedPickupStillAbstract
    },
    nextAction,
    blockers,
    notes: [
      "This readiness summary is report-only and does not make a candidate route acceptable.",
      "baseline-mutable and baseline-floor-context reachability are deterministic replay evidence; official runtime trace is still required after route repair.",
      "A true deterministic replay-ready segment must also handle ordinary directions, turn/no timing, item pickups, and callback order."
    ]
  };
}

function auditStaticDirectMoves(options: {
  model: StaticDirectMoveAudit["model"];
  project: ProjectData;
  startPosition: RuntimePreflightPosition;
  actions: PreserveInterleaveDraft["preservedOriginalActions"];
  cleared: Set<string>;
  limitations: string[];
  replayControlEvidence?: ReplayControlEvidence;
}): StaticDirectMoveAudit {
  let current = { ...options.startPosition };
  const checks: StaticDirectMoveAudit["checks"] = [];
  let stoppedAtAction: StaticDirectMoveAudit["stoppedAtAction"] | undefined;
  for (const action of options.actions) {
    if (action.class === "fly" || action.class === "no" || action.class === "turn") {
      stoppedAtAction = {
        actionIndex: action.actionIndex,
        action: action.action,
        reason: `${action.class} changes replay-control timing; static direct-move audit stops here.`
      };
      break;
    }
    if (action.class === "direction") {
      current = {
        ...current,
        direction: normalizeRouteRepairDirection(action.action)
      };
      continue;
    }
    if (action.class !== "directMove") continue;
    const target = parseDirectMoveAction(action.action, current.floorId);
    if (!target) {
      checks.push({
        actionIndex: action.actionIndex,
        action: action.action,
        from: current,
        target: { floorId: current.floorId, x: current.x, y: current.y },
        reachable: false,
        reachabilityModel: "unreachable",
        stepCount: 0,
        endPosition: current,
        blocker: "cannot parse direct-move target",
        repairClassification: classifyDirectMoveRepair({
          reachable: false,
          baselineMutableReachable: false,
          baselineFloorContextReachable: false,
          baselineEvidence: options.replayControlEvidence?.directMoveByAction.get(action.actionIndex)
        })
      });
      continue;
    }
    const destination: RouteRepairApproach = {
      floorId: current.floorId,
      x: target.x,
      y: target.y,
      direction: normalizeRouteRepairDirection(current.direction),
      passable: true,
      reason: "direct-move-target"
    };
    const baselineEvidence = options.replayControlEvidence?.directMoveByAction.get(action.actionIndex);
    const candidatePath = bfsPath(options.project, current, destination, options.cleared);
    const failureDiagnostics = candidatePath === undefined
      ? buildDirectMoveFailureDiagnostics(options.project, current, target, options.cleared)
      : undefined;
    const baselineCellsBeforeAction = baselineMutableCellsBeforeAction(
      action.actionIndex,
      options.replayControlEvidence?.clearedCells ?? []
    );
    const baselineCleared = mergeClearedCells(options.cleared, baselineCellsBeforeAction);
    const baselineMutablePath = candidatePath === undefined
      ? bfsPath(options.project, current, destination, baselineCleared)
      : undefined;
    const baselineFloorContextEvidence = candidatePath === undefined && baselineMutablePath === undefined
      ? buildBaselineFloorContextEvidence(current, baselineEvidence)
      : undefined;
    const baselineFloorContextDestination: RouteRepairApproach | undefined = baselineFloorContextEvidence !== undefined
      ? {
          floorId: baselineFloorContextEvidence.expectedFloorId,
          x: baselineFloorContextEvidence.targetPosition.x,
          y: baselineFloorContextEvidence.targetPosition.y,
          direction: normalizeRouteRepairDirection(baselineFloorContextEvidence.startPosition.direction),
          passable: true,
          reason: "baseline-floor-context-direct-move-target"
        }
      : undefined;
    const baselineFloorContextPath = baselineFloorContextEvidence !== undefined && baselineFloorContextDestination !== undefined
      ? bfsPath(options.project, baselineFloorContextEvidence.startPosition, baselineFloorContextDestination, baselineCleared)
      : undefined;
    const path = candidatePath ?? baselineMutablePath ?? baselineFloorContextPath;
    const reachable = path !== undefined;
    const reachabilityModel: StaticDirectMoveAudit["checks"][number]["reachabilityModel"] = candidatePath !== undefined
      ? "candidate-cleared-static-bfs"
      : baselineMutablePath !== undefined
        ? "baseline-mutable-cleared-static-bfs"
        : baselineFloorContextPath !== undefined
          ? "baseline-floor-context-mutable-cleared-static-bfs"
          : "unreachable";
    const repairClassification = classifyDirectMoveRepair({
      reachable,
      baselineMutableReachable: baselineMutablePath !== undefined,
      baselineFloorContextReachable: baselineFloorContextPath !== undefined,
      baselineEvidence
    });
    const evidencePathFloorId = baselineFloorContextEvidence?.expectedFloorId ?? current.floorId;
    const baselineMutableMapEvidence = buildBaselineMutableMapEvidence({
      project: options.project,
      actionIndex: action.actionIndex,
      cleared: options.cleared,
      baselineCellsBeforeAction,
      path: (baselineMutablePath ?? baselineFloorContextPath) !== undefined
        ? (baselineMutablePath ?? baselineFloorContextPath ?? []).map(step => ({ floorId: evidencePathFloorId, x: step.x, y: step.y }))
        : failureDiagnostics?.eventClearedRelaxed.pathToTarget ?? []
    });
    const endPosition = reachable
      ? {
          floorId: baselineFloorContextEvidence?.expectedFloorId ?? current.floorId,
          x: baselineFloorContextEvidence?.targetPosition.x ?? target.x,
          y: baselineFloorContextEvidence?.targetPosition.y ?? target.y,
          direction: path.length > 0
            ? normalizeRouteRepairDirection(path[path.length - 1]?.direction ?? current.direction)
            : normalizeRouteRepairDirection(current.direction)
        }
      : current;
    checks.push({
      actionIndex: action.actionIndex,
      action: action.action,
      from: current,
      target: { floorId: current.floorId, x: target.x, y: target.y },
      reachable,
      reachabilityModel,
      stepCount: path?.length ?? 0,
      endPosition,
      ...(baselineEvidence !== undefined ? { baselineEvidence } : {}),
      ...(baselineMutableMapEvidence.clearedCellCount > 0 ? { baselineMutableMapEvidence } : {}),
      ...(baselineFloorContextEvidence !== undefined ? { baselineFloorContextEvidence } : {}),
      repairClassification,
      ...(reachable ? {} : {
        blocker: "no static BFS path from segment start state to direct-move target",
        ...(failureDiagnostics !== undefined ? { failureDiagnostics } : {})
      })
    });
    if (!reachable) break;
    current = endPosition;
  }
  const reachableCount = checks.filter(check => check.reachable).length;
  const blockedCount = checks.length - reachableCount;
  const baselineEvidenceCount = checks.filter(check => check.baselineEvidence !== undefined).length;
  const baselineMutableReachableCount = checks.filter(check => check.repairClassification.status === "baseline-mutable-reachable").length;
  const baselineFloorContextReachableCount = checks.filter(check => check.repairClassification.status === "baseline-floor-context-reachable").length;
  const blockedButBaselineReachedCount = checks.filter(check => check.repairClassification.status === "blocked-but-baseline-reached-target").length;
  const blockedWithoutBaselineReachCount = checks.filter(check =>
    check.repairClassification.status === "blocked-with-baseline-mismatch" ||
    check.repairClassification.status === "blocked-without-baseline-evidence"
  ).length;
  const output: PreserveInterleaveConflictAudit["directMoveRepairAudit"] = {
    model: options.model,
    available: true,
    checkedCount: checks.length,
    reachableCount,
    blockedCount,
    baselineEvidenceCount,
    baselineMutableReachableCount,
    baselineFloorContextReachableCount,
    blockedButBaselineReachedCount,
    blockedWithoutBaselineReachCount,
    checks,
    limitations: options.limitations
  };
  if (stoppedAtAction !== undefined) output.stoppedAtAction = stoppedAtAction;
  return output;
}

function auditCardinalPositionReplay(options: {
  project: ProjectData;
  startPosition: RuntimePreflightPosition;
  actions: PreserveInterleaveDraft["preservedOriginalActions"];
  cleared: Set<string>;
  directMoveRepairAudit?: StaticDirectMoveAudit;
  replayControlEvidence?: ReplayControlEvidence;
}): CardinalPositionReplayAudit {
  let current = { ...options.startPosition };
  const directMoveChecksByAction = new Map(
    (options.directMoveRepairAudit?.checks ?? []).map(check => [check.actionIndex, check])
  );
  const checks: CardinalPositionReplayAudit["checks"] = [];
  const unsupportedActions: CardinalPositionReplayAudit["unsupportedActions"] = [];
  let appliedDirectMoveCount = 0;

  for (const action of options.actions) {
    if (action.class === "direction") {
      const direction = normalizeRouteRepairDirection(action.action);
      const delta = directionDelta(direction);
      const baselineCellsBeforeAction = baselineMutableCellsBeforeAction(
        action.actionIndex,
        options.replayControlEvidence?.clearedCells ?? []
      );
      const cleared = mergeClearedCells(options.cleared, baselineCellsBeforeAction);
      const to: RuntimePreflightPosition = {
        floorId: current.floorId,
        x: current.x + delta.x,
        y: current.y + delta.y,
        direction
      };
      const passability = repairPassabilityAt(options.project, to.floorId, to.x, to.y, cleared);
      const replayBoundaryEvidence = options.replayControlEvidence?.boundaryByAction.get(action.actionIndex);
      const preservedFrontInteraction = !passability.passable && isPreservedFrontInteractionBoundary(replayBoundaryEvidence);
      const positionDivergence = buildCardinalPositionDivergence(to, replayBoundaryEvidence);
      const outcome: CardinalPositionReplayAudit["checks"][number]["outcome"] = passability.passable
        ? "passable-movement"
        : preservedFrontInteraction
          ? "preserved-front-interaction"
          : "blocked";
      checks.push({
        actionIndex: action.actionIndex,
        action: action.action,
        from: current,
        to,
        passable: passability.passable,
        passabilityReason: passability.reason,
        outcome,
        baselineClearedCellCount: baselineCellsBeforeAction.length,
        ...(replayBoundaryEvidence !== undefined ? { replayBoundaryEvidence } : {}),
        ...(positionDivergence !== undefined ? { positionDivergence } : {}),
        ...(outcome === "blocked" ? { blocker: `destination is not passable: ${passability.reason}` } : {})
      });
      if (outcome === "blocked") break;
      current = preservedFrontInteraction && replayBoundaryEvidence !== undefined
        ? replayBoundaryEvidence.boundaryPosition
        : to;
      continue;
    }

    if (action.class === "directMove") {
      const directMoveCheck = directMoveChecksByAction.get(action.actionIndex);
      if (directMoveCheck?.reachable === true) {
        current = directMoveCheck.endPosition;
        appliedDirectMoveCount += 1;
        continue;
      }
      unsupportedActions.push({
        actionIndex: action.actionIndex,
        action: action.action,
        class: action.class,
        reason: "directMove has no reachable repair check to provide the next position."
      });
      break;
    }

    if (action.class !== "fly" && action.class !== "turn" && action.class !== "no") {
      unsupportedActions.push({
        actionIndex: action.actionIndex,
        action: action.action,
        class: action.class,
        reason: "cardinal position replay only models direction steps and reachable directMove transitions."
      });
      break;
    }
  }

  const reusableDirectionCount = checks.filter(check => check.outcome !== "blocked").length;
  const blockedDirectionCount = checks.filter(check => check.outcome === "blocked").length;
  const positionDivergenceCount = checks.filter(check => check.positionDivergence !== undefined).length;
  const positionDivergenceSummary = summarizeCardinalPositionDivergence(checks);
  const preservedInteractionCount = checks.filter(check => check.outcome === "preserved-front-interaction").length;
  return {
    model: "preserved-cardinal-position-replay-v0",
    available: true,
    startPosition: options.startPosition,
    endPosition: current,
    checkedDirectionCount: checks.length,
    reusableDirectionCount,
    blockedDirectionCount,
    positionDivergenceCount,
    positionDivergenceSummary,
    preservedInteractionCount,
    appliedDirectMoveCount,
    unsupportedActionCount: unsupportedActions.length,
    checks,
    unsupportedActions,
    limitations: [
      "Replays only preserved cardinal direction actions inside one control-boundary segment.",
      "Uses static floor-map passability plus candidate-cleared cells and replay-derived baseline mutable cells.",
      "Uses existing directMove repair checks as position handoff points; it does not recompute directMove callback timing.",
      "Does not execute item pickup, auto events, battle callbacks, map damage, ambush, or official runtime callback order."
    ]
  };
}

function buildCardinalRerouteAudit(options: {
  project: ProjectData;
  startPosition: RuntimePreflightPosition;
  actions: PreserveInterleaveDraft["preservedOriginalActions"];
  cleared: Set<string>;
  cardinalPositionReplayAudit: CardinalPositionReplayAudit;
  replayControlEvidence?: ReplayControlEvidence;
}): CardinalRerouteAudit {
  const firstDivergenceIndex = options.cardinalPositionReplayAudit.checks.findIndex(check => check.positionDivergence !== undefined);
  if (firstDivergenceIndex < 0) {
    return {
      model: "preserved-cardinal-reroute-prefix-v0",
      available: false,
      rerouteReachable: false,
      source: "first-position-divergence",
      from: options.startPosition,
      preservedPrefixActionCount: 0,
      replacementActions: [],
      blocker: "no position divergence is available to reroute",
      nextAction: "No reroute is needed before the first preserved cardinal divergence.",
      limitations: cardinalRerouteLimitations()
    };
  }
  const firstDivergence = options.cardinalPositionReplayAudit.checks[firstDivergenceIndex];
  const target = firstDivergence?.positionDivergence?.replayBoundaryPosition;
  if (firstDivergence === undefined || target === undefined) {
    return {
      model: "preserved-cardinal-reroute-prefix-v0",
      available: false,
      rerouteReachable: false,
      source: "first-position-divergence",
      from: options.startPosition,
      preservedPrefixActionCount: firstDivergenceIndex + 1,
      replacementActions: [],
      blocker: "first divergence has no replay boundary target",
      nextAction: "Recover replay boundary evidence before rerouting this preserved direction prefix.",
      limitations: cardinalRerouteLimitations()
    };
  }
  const cleared = mergeClearedCells(
    options.cleared,
    baselineMutableCellsBeforeAction(firstDivergence.actionIndex, options.replayControlEvidence?.clearedCells ?? [])
  );
  const destination: RouteRepairApproach = {
    floorId: target.floorId,
    x: target.x,
    y: target.y,
    direction: normalizeRouteRepairDirection(target.direction),
    passable: true,
    reason: "replay-boundary-position"
  };
  const path = bfsPath(options.project, options.startPosition, destination, cleared);
  const replacementActions = path?.map(step => step.direction) ?? [];
  const preservedPrefixActionCount = firstDivergenceIndex + 1;
  const suffixReplay = path !== undefined
    ? buildCardinalRerouteSuffixReplay({
        project: options.project,
        startPosition: target,
        actions: options.actions.slice(firstDivergenceIndex + 1),
        cleared,
        ...(options.replayControlEvidence !== undefined ? { replayControlEvidence: options.replayControlEvidence } : {})
      })
    : undefined;
  return {
    model: "preserved-cardinal-reroute-prefix-v0",
    available: true,
    rerouteReachable: path !== undefined,
    source: "first-position-divergence",
    from: options.startPosition,
    target,
    firstDivergenceActionIndex: firstDivergence.actionIndex,
    preservedPrefixActionCount,
    ...(path !== undefined ? { replacementStepCount: path.length } : {}),
    ...(path !== undefined ? { stepDelta: path.length - preservedPrefixActionCount } : {}),
    replacementActions,
    ...(suffixReplay !== undefined ? { suffixReplay } : {}),
    ...(path === undefined ? { blocker: "static BFS cannot reroute from candidate skeleton end position to the first replay-boundary divergence target" } : {}),
    nextAction: path !== undefined && suffixReplay?.readyForSegmentReplay === true
      ? "Reroute prefix and suffix replay are report-clean; materialize this segment and run deterministic replay before official runtime trace."
      : path !== undefined
        ? "Use this reroute prefix as report-only evidence, then repair remaining suffix blockers before materialization."
      : "Widen the repair segment or model additional mutable-map effects before rerouting this preserved direction prefix.",
    limitations: cardinalRerouteLimitations()
  };
}

function buildCardinalRerouteSuffixReplay(options: {
  project: ProjectData;
  startPosition: RuntimePreflightPosition;
  actions: PreserveInterleaveDraft["preservedOriginalActions"];
  cleared: Set<string>;
  replayControlEvidence?: ReplayControlEvidence;
}): NonNullable<CardinalRerouteAudit["suffixReplay"]> {
  const audit = auditCardinalPositionReplay({
    project: options.project,
    startPosition: options.startPosition,
    actions: options.actions,
    cleared: options.cleared,
    ...(options.replayControlEvidence !== undefined ? { replayControlEvidence: options.replayControlEvidence } : {})
  });
  const firstBlocked = audit.checks.find(check => check.outcome === "blocked");
  const readyForSegmentReplay = audit.checkedDirectionCount === options.actions.filter(action => action.class === "direction").length &&
    audit.blockedDirectionCount === 0 &&
    audit.unsupportedActionCount === 0;
  return {
    model: "preserved-cardinal-reroute-suffix-replay-v0",
    startPosition: options.startPosition,
    remainingActionCount: options.actions.length,
    checkedDirectionCount: audit.checkedDirectionCount,
    reusableDirectionCount: audit.reusableDirectionCount,
    blockedDirectionCount: audit.blockedDirectionCount,
    positionDivergenceCount: audit.positionDivergenceCount,
    endPosition: audit.endPosition,
    readyForSegmentReplay,
    ...(firstBlocked !== undefined ? { firstBlockedActionIndex: firstBlocked.actionIndex } : {}),
    ...(firstBlocked?.blocker !== undefined ? { firstBlockedReason: firstBlocked.blocker } : {}),
    nextAction: readyForSegmentReplay
      ? "Suffix directions replay from the reroute target in this report-layer model; materialize and deterministic-replay the full segment next."
      : "Repair suffix direction blockers or widen the preserved segment before materialization.",
    limitations: [
      "Replays only remaining preserved actions after the first divergence target.",
      "Uses the same report-layer cardinal replay model and is not official runtime validation.",
      "Does not execute item pickup, auto events, battle callbacks, map damage, ambush, or official runtime callback order."
    ]
  };
}

function cardinalRerouteLimitations(): string[] {
  return [
    "Reroutes only to the first replay-boundary position divergence in one preserved cardinal segment.",
    "Uses static-bfs-v0 with candidate-cleared cells and replay-derived baseline mutable cells before the divergence action.",
    "Does not execute item pickup, auto events, battle callbacks, map damage, ambush, or official runtime callback order.",
    "A reachable reroute is diagnostic evidence only; it does not make the candidate deterministic-replay-ready."
  ];
}

function isPreservedFrontInteractionBoundary(evidence: ReplayActionBoundaryEvidence | undefined): boolean {
  if (!evidence) return false;
  const kinds = new Set(evidence.eventKinds ?? []);
  return kinds.has("enemy") || kinds.has("blockedMove") || kinds.has("door") || kinds.has("item");
}

function buildCardinalPositionDivergence(
  predictedAfter: RuntimePreflightPosition,
  evidence: ReplayActionBoundaryEvidence | undefined
): CardinalPositionReplayAudit["checks"][number]["positionDivergence"] | undefined {
  if (evidence === undefined) return undefined;
  const actual = evidence.boundaryPosition;
  const samePosition = predictedAfter.floorId === actual.floorId &&
    predictedAfter.x === actual.x &&
    predictedAfter.y === actual.y &&
    predictedAfter.direction === actual.direction;
  if (samePosition) return undefined;
  const manhattanDistance = predictedAfter.floorId === actual.floorId
    ? Math.abs(predictedAfter.x - actual.x) + Math.abs(predictedAfter.y - actual.y)
    : Number.POSITIVE_INFINITY;
  return {
    predictedAfter,
    replayBoundaryPosition: actual,
    manhattanDistance,
    classification: classifyCardinalPositionDivergence(predictedAfter, actual),
    reason: "Static preserved-cardinal replay position differs from deterministic replay boundary evidence; this is a route-repair diagnostic, not acceptance."
  };
}

function classifyCardinalPositionDivergence(
  predictedAfter: RuntimePreflightPosition,
  actual: RuntimePreflightPosition
): CardinalPositionDivergenceClassification {
  if (predictedAfter.floorId !== actual.floorId) {
    return {
      kind: "cross-floor-boundary",
      severity: "needs-runtime-semantics",
      repairHint: "Model preserved floor/control timing before replaying this cardinal segment."
    };
  }
  if (predictedAfter.direction !== actual.direction) {
    return {
      kind: "same-floor-direction-mismatch",
      severity: "needs-route-repair",
      repairHint: "Repair candidate skeleton end direction or preserved turn timing before reusing this direction step."
    };
  }
  return {
    kind: "same-floor-offset",
    severity: "needs-route-repair",
    repairHint: "Candidate skeleton end position diverges from preserved route boundary; replay ordinary directions from the repaired position instead of accepting this splice."
  };
}

function summarizeCardinalPositionDivergence(
  checks: CardinalPositionReplayAudit["checks"]
): CardinalPositionDivergenceSummary {
  const divergent = checks.filter(check => check.positionDivergence !== undefined);
  const finiteDistances = divergent
    .map(check => check.positionDivergence?.manhattanDistance)
    .filter((distance): distance is number => distance !== undefined && Number.isFinite(distance));
  const first = divergent[0];
  return {
    model: "preserved-cardinal-position-divergence-v0",
    divergenceCount: divergent.length,
    sameFloorCount: divergent.filter(check =>
      check.positionDivergence?.predictedAfter.floorId === check.positionDivergence?.replayBoundaryPosition.floorId
    ).length,
    crossFloorCount: divergent.filter(check =>
      check.positionDivergence?.predictedAfter.floorId !== check.positionDivergence?.replayBoundaryPosition.floorId
    ).length,
    sameDirectionCount: divergent.filter(check =>
      check.positionDivergence?.predictedAfter.direction === check.positionDivergence?.replayBoundaryPosition.direction
    ).length,
    blockedDivergenceCount: divergent.filter(check => check.outcome === "blocked").length,
    passableDivergenceCount: divergent.filter(check => check.outcome !== "blocked").length,
    ...(finiteDistances.length > 0 ? { maxManhattanDistance: Math.max(...finiteDistances) } : {}),
    ...(first?.positionDivergence !== undefined
      ? {
          firstDivergence: {
            actionIndex: first.actionIndex,
            action: first.action,
            outcome: first.outcome,
            classification: first.positionDivergence.classification,
            manhattanDistance: first.positionDivergence.manhattanDistance
          }
        }
      : {}),
    classificationCounts: countBy(divergent.map(check => check.positionDivergence?.classification.kind ?? "none")),
    severityCounts: countBy(divergent.map(check => check.positionDivergence?.classification.severity ?? "none")),
    nextAction: divergent.length === 0
      ? "No preserved cardinal divergence was detected in this segment."
      : "Classify the first divergence before route materialization; do not snap to replay boundary without proving candidate skeleton compatibility.",
    limitations: [
      "This summary compares report-layer static replay with deterministic replay boundary evidence.",
      "It does not execute official runtime callbacks and does not make a route candidate acceptable.",
      "A same-floor offset usually means candidate skeleton insertion changed the preserved route position."
    ]
  };
}

function mergeCardinalPositionDivergenceSummaries(
  summaries: CardinalPositionDivergenceSummary[]
): CardinalPositionDivergenceSummary {
  const first = summaries.find(summary => summary.firstDivergence !== undefined)?.firstDivergence;
  const distances = summaries
    .map(summary => summary.maxManhattanDistance)
    .filter((distance): distance is number => distance !== undefined && Number.isFinite(distance));
  const divergenceCount = sumNumberList(summaries.map(summary => summary.divergenceCount));
  return {
    model: "preserved-cardinal-position-divergence-v0",
    divergenceCount,
    sameFloorCount: sumNumberList(summaries.map(summary => summary.sameFloorCount)),
    crossFloorCount: sumNumberList(summaries.map(summary => summary.crossFloorCount)),
    sameDirectionCount: sumNumberList(summaries.map(summary => summary.sameDirectionCount)),
    blockedDivergenceCount: sumNumberList(summaries.map(summary => summary.blockedDivergenceCount)),
    passableDivergenceCount: sumNumberList(summaries.map(summary => summary.passableDivergenceCount)),
    ...(distances.length > 0 ? { maxManhattanDistance: Math.max(...distances) } : {}),
    ...(first !== undefined ? { firstDivergence: first } : {}),
    classificationCounts: mergeCountRecords(summaries.map(summary => summary.classificationCounts)),
    severityCounts: mergeCountRecords(summaries.map(summary => summary.severityCounts)),
    nextAction: divergenceCount === 0
      ? "No preserved cardinal divergence was detected in this segment set."
      : "Classify the first divergence before route materialization; do not snap to replay boundary without proving candidate skeleton compatibility.",
    limitations: [
      "This summary merges report-layer cardinal divergence diagnostics across control-boundary segments.",
      "It does not execute official runtime callbacks and does not make a route candidate acceptable."
    ]
  };
}

function countBy(values: string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const value of values) counts[value] = (counts[value] ?? 0) + 1;
  return counts;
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

function sumNumberList(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0);
}

function classifyDirectMoveRepair(options: {
  reachable: boolean;
  baselineMutableReachable: boolean;
  baselineFloorContextReachable: boolean;
  baselineEvidence: ReplayDirectMoveEvidence | undefined;
}): DirectMoveRepairClassification {
  if (options.baselineMutableReachable) {
    return {
      status: "baseline-mutable-reachable",
      severity: "needs-runtime-semantics",
      reason: "Static BFS cannot reach the target with only candidate-cleared cells, but it can after adding cells cleared earlier in the baseline deterministic replay.",
      nextStep: "Promote the relevant mutable-map cleared cells into the segment repair model, then validate the repaired slice with deterministic replay and official runtime trace."
    };
  }
  if (options.baselineFloorContextReachable) {
    return {
      status: "baseline-floor-context-reachable",
      severity: "needs-runtime-semantics",
      reason: "The direct-move target is reachable only after replay-debug floor-context evidence is applied, which indicates the action settles a pending floor transition before moveDirectly.",
      nextStep: "Model delayed changeFloor/fly landing inside preserved directMove slices before treating this repair segment as replay-ready."
    };
  }
  if (options.reachable) {
    return {
      status: "static-reachable",
      severity: "ok",
      reason: "The static BFS repair model can reach this direct-move target from the current repair state.",
      nextStep: "Candidate route repair may reuse or regenerate this move after deterministic position replay."
    };
  }
  if (options.baselineEvidence?.reachedDeclaredTarget === true) {
    return {
      status: "blocked-but-baseline-reached-target",
      severity: "needs-runtime-semantics",
      reason: "Static BFS cannot reach the target, but baseline deterministic replay reached the declared direct-move boundary target.",
      nextStep: "Model runtime direct-move/fly/mutable-map passability or validate this slice against official runtime before rejecting it."
    };
  }
  if (options.baselineEvidence !== undefined) {
    return {
      status: "blocked-with-baseline-mismatch",
      severity: "needs-route-repair",
      reason: "Static BFS cannot reach the target and baseline boundary evidence does not end at the declared direct-move target.",
      nextStep: "Inspect replay snapshots and route-control timing; this may be a malformed repair slice or a direct-move action whose target floor/position context changed."
    };
  }
  return {
    status: "blocked-without-baseline-evidence",
    severity: "needs-route-repair",
    reason: "Static BFS cannot reach the target and no baseline boundary evidence is available for this direct-move action.",
    nextStep: "Recover replay boundary evidence or recompute the direct-move path from mutable runtime state."
  };
}

function clearedCellsFromPlan(plan: RouteRepairPlan): Set<string> {
  const cleared = new Set<string>();
  for (const leg of plan.legs) {
    cleared.add(positionKey(leg.target.floorId, leg.target.x, leg.target.y));
  }
  return cleared;
}

function buildBaselineFloorContextEvidence(
  current: RuntimePreflightPosition,
  baselineEvidence: ReplayDirectMoveEvidence | undefined
): BaselineFloorContextEvidence | undefined {
  if (!baselineEvidence?.reachedDeclaredTarget) return undefined;
  if (baselineEvidence.boundaryPosition.floorId === current.floorId) return undefined;
  const directMoveStart = baselineEvidence.snapshots.find(snapshot =>
    snapshot.kind === "directMove" &&
    snapshot.phase === "before" &&
    snapshot.position.floorId === baselineEvidence.boundaryPosition.floorId
  );
  if (!directMoveStart) return undefined;
  return {
    source: "replay-debug-direct-move-context-v0",
    reason: "direct-move-action-settles-pending-floor-context",
    expectedFloorId: baselineEvidence.boundaryPosition.floorId,
    repairStateFloorId: current.floorId,
    startPosition: directMoveStart.position,
    targetPosition: baselineEvidence.boundaryPosition,
    notes: [
      "The repair audit's current floor differs from the baseline directMove boundary floor.",
      "Replay debug snapshots show this action has already settled to the baseline floor before moveDirectly runs.",
      "This is deterministic replay evidence for floor-context repair, not official runtime acceptance."
    ]
  };
}

function baselineMutableCellsBeforeAction(
  actionIndex: number,
  baselineClearedCells: BaselineClearedCellEvidence[]
): BaselineClearedCellEvidence[] {
  return baselineClearedCells.filter(cell =>
    cell.actionIndex < actionIndex ||
    (
      cell.actionIndex === actionIndex &&
      (
        cell.reason === "skipped-cleared-evidence" ||
        cell.reason === "map-state-cleared" ||
        cell.reason === "map-state-hidden"
      )
    )
  );
}

function buildBaselineMutableMapEvidence(options: {
  project: ProjectData;
  actionIndex: number;
  cleared: Set<string>;
  baselineCellsBeforeAction: BaselineClearedCellEvidence[];
  path: Array<{ floorId: string; x: number; y: number }>;
}): BaselineMutableMapEvidence {
  const byCell = new Map(options.baselineCellsBeforeAction.map(cell => [positionKey(cell.floorId, cell.x, cell.y), cell]));
  const matchedBlockingCells: BaselineMutableMapEvidence["matchedBlockingCells"] = [];
  for (const point of options.path) {
    const key = positionKey(point.floorId, point.x, point.y);
    if (options.cleared.has(key)) continue;
    const evidence = byCell.get(key);
    if (!evidence) continue;
    const blocked = runtimeDirectMoveStaticPassabilityAt(options.project, point.floorId, point.x, point.y, options.cleared);
    if (blocked.passable) continue;
    matchedBlockingCells.push({
      floorId: point.floorId,
      x: point.x,
      y: point.y,
      reason: blocked.reason,
      clearedByActionIndex: evidence.actionIndex,
      clearedByAction: evidence.action,
      clearedReason: evidence.reason,
      ...(evidence.effectKind !== undefined ? { effectKind: evidence.effectKind } : {}),
      ...(evidence.tile?.id !== undefined ? { tileId: evidence.tile.id } : {})
    });
  }
  return {
    source: "replay-debug-cleared-cells-v0",
    beforeActionIndex: options.actionIndex,
    clearedCellCount: options.baselineCellsBeforeAction.length,
    newlyUsedClearedCellCount: [...byCell.keys()].filter(key => !options.cleared.has(key)).length,
    matchedBlockingCellCount: matchedBlockingCells.length,
    matchedBlockingCells,
    notes: [
      "These cells are inferred from deterministic replay debug effects before this preserved directMove action.",
      "They explain mutable map passability gaps for preserved baseline control slices; they are not official runtime acceptance.",
      "Cells cleared by candidate selected interactions are still tracked separately by the candidate repair plan."
    ]
  };
}

function mergeClearedCells(cleared: Set<string>, cells: BaselineClearedCellEvidence[]): Set<string> {
  const merged = new Set(cleared);
  for (const cell of cells) {
    merged.add(positionKey(cell.floorId, cell.x, cell.y));
  }
  return merged;
}

function buildDirectMoveFailureDiagnostics(
  project: ProjectData,
  start: RuntimePreflightPosition,
  target: { floorId: string; x: number; y: number },
  cleared: Set<string>
): StaticDirectMoveFailureDiagnostics {
  const reachable = reachableStaticCells(project, start, cleared);
  const closest = closestReachableCell(start.floorId, target, reachable);
  const runtimeDirectMoveStatic = directMoveReachabilityDiagnostics(project, start, target, cleared, "runtime-direct-move-static-v0");
  const eventClearedRelaxed = directMoveReachabilityDiagnostics(project, start, target, cleared, "event-cleared-relaxed-v0");
  return {
    model: "static-bfs-failure-diagnostics-v0",
    reachableCellCount: reachable.size,
    ...(closest !== undefined ? { closestReachableCell: closest } : {}),
    startCell: passabilityProbe(project, start.floorId, start.x, start.y, cleared, reachable),
    targetCell: {
      ...passabilityProbe(project, target.floorId, target.x, target.y, cleared, reachable),
      destinationOverridePassable: true
    },
    startNeighbors: neighborPassabilityProbes(project, start.floorId, start.x, start.y, cleared, reachable),
    targetNeighbors: neighborPassabilityProbes(project, target.floorId, target.x, target.y, cleared, reachable),
    runtimeDirectMoveStatic,
    eventClearedRelaxed: {
      ...eventClearedRelaxed,
      blockingCellsOnRelaxedPath: blockingCellsOnRelaxedPath(project, eventClearedRelaxed.pathToTarget ?? [], cleared)
    },
    notes: [
      "Failure diagnostics use the same static floor-map passability as static-bfs-v0.",
      "The direct-move target itself is treated as passable during route repair, but its static tile is still reported here.",
      "runtimeDirectMoveStatic approximates runtime canMoveDirectly next-point rejection for un-cleared trigger cells.",
      "eventClearedRelaxed treats item/enemy/door-like event cells as already cleared to expose mutable-map gaps against the baseline replay.",
      "Reachability here does not model hidden cells, auto events, map damage, ambush, or delayed floor-control behavior."
    ]
  };
}

function reachableStaticCells(
  project: ProjectData,
  start: RuntimePreflightPosition,
  cleared: Set<string>
): Set<string> {
  const reachable = new Set<string>();
  const floor = project.floors[start.floorId];
  if (!floor) return reachable;
  const queue: Array<{ x: number; y: number }> = [{ x: start.x, y: start.y }];
  reachable.add(`${start.x},${start.y}`);
  const directions = [
    { dx: 0, dy: -1 },
    { dx: 0, dy: 1 },
    { dx: -1, dy: 0 },
    { dx: 1, dy: 0 }
  ];
  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) break;
    for (const move of directions) {
      const next = { x: current.x + move.dx, y: current.y + move.dy };
      const key = `${next.x},${next.y}`;
      if (reachable.has(key)) continue;
      const passability = repairPassabilityAt(project, start.floorId, next.x, next.y, cleared);
      if (!passability.passable) continue;
      reachable.add(key);
      queue.push(next);
    }
  }
  return reachable;
}

function closestReachableCell(
  floorId: string,
  target: { floorId: string; x: number; y: number },
  reachable: Set<string>
): StaticDirectMoveFailureDiagnostics["closestReachableCell"] {
  if (target.floorId !== floorId) return undefined;
  let best: StaticDirectMoveFailureDiagnostics["closestReachableCell"] | undefined;
  for (const key of reachable) {
    const [xText, yText] = key.split(",");
    const x = Number.parseInt(xText ?? "", 10);
    const y = Number.parseInt(yText ?? "", 10);
    if (!Number.isInteger(x) || !Number.isInteger(y)) continue;
    const manhattanDistance = Math.abs(x - target.x) + Math.abs(y - target.y);
    if (!best || manhattanDistance < best.manhattanDistance) {
      best = { floorId, x, y, manhattanDistance };
    }
  }
  return best;
}

function directMoveReachabilityDiagnostics(
  project: ProjectData,
  start: RuntimePreflightPosition,
  target: { floorId: string; x: number; y: number },
  cleared: Set<string>,
  model: DirectMoveReachabilityDiagnostics["model"]
): DirectMoveReachabilityDiagnostics {
  const result = directMoveBfs(project, start, target, cleared, model);
  const closest = closestReachableCell(start.floorId, target, result.reachable);
  return {
    model,
    reachableCellCount: result.reachable.size,
    targetReachable: result.pathToTarget !== undefined,
    ...(closest !== undefined ? { closestReachableCell: closest } : {}),
    ...(result.pathToTarget !== undefined ? { pathToTarget: result.pathToTarget } : {}),
    notes: model === "runtime-direct-move-static-v0"
      ? [
          "Approximates maps.canMoveDirectlyArray using static floor data.",
          "Un-cleared item/enemy/script/event trigger cells are rejected as direct-move path cells.",
          "changeFloor cells are allowed because AnonStory has ignoreChangeFloor enabled in project data."
        ]
      : [
          "Runs the same geometry while treating item/enemy/door-like event cells as already cleared.",
          "If this reaches the target while runtime-direct-move-static-v0 does not, the likely gap is mutable map state, not wall geometry."
        ]
  };
}

function directMoveBfs(
  project: ProjectData,
  start: RuntimePreflightPosition,
  target: { floorId: string; x: number; y: number },
  cleared: Set<string>,
  model: DirectMoveReachabilityDiagnostics["model"]
): {
  reachable: Set<string>;
  pathToTarget?: DirectMoveReachabilityDiagnostics["pathToTarget"];
} {
  const reachable = new Set<string>();
  if (start.floorId !== target.floorId) return { reachable };
  const floor = project.floors[start.floorId];
  if (!floor) return { reachable };
  if (!runtimeDirectMoveStartAllowed(project, start, cleared)) return { reachable };
  const queue: Array<{ x: number; y: number }> = [{ x: start.x, y: start.y }];
  const parent = new Map<string, string>();
  reachable.add(`${start.x},${start.y}`);
  const directions = [
    { dx: 0, dy: -1 },
    { dx: 0, dy: 1 },
    { dx: -1, dy: 0 },
    { dx: 1, dy: 0 }
  ];
  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) break;
    for (const move of directions) {
      const next = { x: current.x + move.dx, y: current.y + move.dy };
      const key = `${next.x},${next.y}`;
      if (reachable.has(key)) continue;
      const passability = model === "event-cleared-relaxed-v0"
        ? eventClearedRelaxedPassabilityAt(project, start.floorId, next.x, next.y, cleared)
        : runtimeDirectMoveStaticPassabilityAt(project, start.floorId, next.x, next.y, cleared);
      if (!passability.passable) continue;
      parent.set(key, `${current.x},${current.y}`);
      reachable.add(key);
      if (next.x === target.x && next.y === target.y) {
        return { reachable, pathToTarget: reconstructCoordinatePath(parent, key, start.floorId) };
      }
      queue.push(next);
    }
  }
  return { reachable };
}

function runtimeDirectMoveStartAllowed(
  project: ProjectData,
  start: RuntimePreflightPosition,
  cleared: Set<string>
): boolean {
  const cell = positionKey(start.floorId, start.x, start.y);
  if (cleared.has(cell)) return true;
  if (isChangeFloorCell(project, start.floorId, start.x, start.y)) return true;
  const tile = tileAtForRepair(project, start.floorId, start.x, start.y);
  return tile.tileNo === 0;
}

function runtimeDirectMoveStaticPassabilityAt(
  project: ProjectData,
  floorId: string,
  x: number,
  y: number,
  cleared: Set<string>
): { passable: boolean; reason: string } {
  const base = repairPassabilityAt(project, floorId, x, y, cleared);
  if (!base.passable) return base;
  const cell = positionKey(floorId, x, y);
  if (cleared.has(cell)) return { passable: true, reason: "cleared-in-segment" };
  if (isChangeFloorCell(project, floorId, x, y)) return { passable: true, reason: "changeFloor:ignoreChangeFloor" };
  const tile = tileAtForRepair(project, floorId, x, y);
  if (tile.tileNo === 0) return { passable: true, reason: "empty" };
  const entry = tile.entry;
  if (!entry) return { passable: false, reason: `unknown-tile:${tile.tileNo}` };
  if (entry.cls === "items" || entry.cls === "enemys" || entry.cls === "enemy48" || entry.cls === "enemy49") {
    return { passable: false, reason: `trigger-blocked:${entry.cls}:${entry.id ?? tile.tileNo}` };
  }
  if (entry.canPass === true) return { passable: true, reason: `canPass:${entry.id ?? tile.tileNo}` };
  return { passable: false, reason: `trigger-or-solid:${entry.cls ?? "tile"}:${entry.id ?? tile.tileNo}` };
}

function eventClearedRelaxedPassabilityAt(
  project: ProjectData,
  floorId: string,
  x: number,
  y: number,
  cleared: Set<string>
): { passable: boolean; reason: string } {
  const base = repairPassabilityAt(project, floorId, x, y, cleared);
  if (base.passable) return base;
  const tile = tileAtForRepair(project, floorId, x, y);
  const entry = tile.entry;
  if (entry && (entry.cls === "items" || entry.cls === "enemys" || entry.cls === "enemy48" || entry.cls === "enemy49" || entry.cls === "animates")) {
    return { passable: true, reason: `relaxed-event-cleared:${entry.cls}:${entry.id ?? tile.tileNo}` };
  }
  return base;
}

function blockingCellsOnRelaxedPath(
  project: ProjectData,
  path: Array<{ floorId: string; x: number; y: number }>,
  cleared: Set<string>
): StaticPassabilityProbe[] {
  const emptyReachable = new Set<string>();
  return path
    .map(point => passabilityProbe(project, point.floorId, point.x, point.y, cleared, emptyReachable))
    .filter(probe => !runtimeDirectMoveStaticPassabilityAt(project, probe.floorId, probe.x, probe.y, cleared).passable);
}

function reconstructCoordinatePath(
  parent: Map<string, string>,
  endKey: string,
  floorId: string
): NonNullable<DirectMoveReachabilityDiagnostics["pathToTarget"]> {
  const reversed: NonNullable<DirectMoveReachabilityDiagnostics["pathToTarget"]> = [];
  let key = endKey;
  while (true) {
    const [xText, yText] = key.split(",");
    const x = Number.parseInt(xText ?? "", 10);
    const y = Number.parseInt(yText ?? "", 10);
    if (Number.isInteger(x) && Number.isInteger(y)) reversed.push({ floorId, x, y });
    const previous = parent.get(key);
    if (previous === undefined) break;
    key = previous;
  }
  return reversed.reverse();
}

function passabilityProbe(
  project: ProjectData,
  floorId: string,
  x: number,
  y: number,
  cleared: Set<string>,
  reachable: Set<string>
): StaticPassabilityProbe {
  const passability = repairPassabilityAt(project, floorId, x, y, cleared);
  return {
    floorId,
    x,
    y,
    passable: passability.passable,
    reason: passability.reason,
    reachableFromStart: reachable.has(`${x},${y}`)
  };
}

function neighborPassabilityProbes(
  project: ProjectData,
  floorId: string,
  x: number,
  y: number,
  cleared: Set<string>,
  reachable: Set<string>
): StaticPassabilityProbe[] {
  return [
    passabilityProbe(project, floorId, x, y - 1, cleared, reachable),
    passabilityProbe(project, floorId, x, y + 1, cleared, reachable),
    passabilityProbe(project, floorId, x - 1, y, cleared, reachable),
    passabilityProbe(project, floorId, x + 1, y, cleared, reachable)
  ];
}

function parseDirectMoveAction(action: string, floorId: string): { floorId: string; x: number; y: number } | undefined {
  const parts = action.split(":");
  if (parts.length !== 3 || parts[0] !== "move") return undefined;
  const x = Number.parseInt(parts[1] ?? "", 10);
  const y = Number.parseInt(parts[2] ?? "", 10);
  if (!Number.isInteger(x) || !Number.isInteger(y)) return undefined;
  return { floorId, x, y };
}

function buildControlBoundaryAudit(options: {
  project?: ProjectData;
  plan: RouteRepairPlan;
  preservedOriginalActions: PreserveInterleaveDraft["preservedOriginalActions"];
  replayControlEvidence?: ReplayControlEvidence;
  insertionActionIndex?: number;
}): PreserveInterleaveConflictAudit["controlBoundaryAudit"] {
  const actionsToAudit = options.insertionActionIndex === undefined
    ? options.preservedOriginalActions
    : options.preservedOriginalActions.filter(action => action.actionIndex > (options.insertionActionIndex ?? -1));
  const boundaries: PreserveInterleaveConflictAudit["controlBoundaryAudit"]["boundaries"] = [];
  const segments: PreserveInterleaveConflictAudit["controlBoundaryAudit"]["segments"] = [];
  let segmentActions: PreserveInterleaveDraft["preservedOriginalActions"] = [];
  let startsAfterAction: number | undefined;
  let assumedFloorId: string | undefined;
  let nextSegmentStatus: PreserveInterleaveConflictAudit["controlBoundaryAudit"]["segments"][number]["status"] = "static-auditable";
  let nextSegmentNotes: string[] = ["Initial segment starts from the candidate skeleton end position."];

  const flushSegment = (): void => {
    const directMoveCount = segmentActions.filter(action => action.class === "directMove").length;
    const directionCount = segmentActions.filter(action => action.class === "direction").length;
    const controlActionCount = segmentActions.filter(action => action.class === "fly" || action.class === "turn" || action.class === "no").length;
    const first = segmentActions[0];
    const last = segmentActions[segmentActions.length - 1];
    const previousBoundary = startsAfterAction !== undefined
      ? boundaries.find(boundary => boundary.actionIndex === startsAfterAction)
      : undefined;
    const segmentStatus = nextSegmentStatus === "needs-landing-evidence" && previousBoundary?.landingEvidence !== undefined
      ? "landing-evidence-available"
      : nextSegmentStatus === "needs-control-timing" && previousBoundary?.controlTimingEvidence !== undefined
        ? "control-timing-evidence-available"
      : nextSegmentStatus;
    const auditStartPosition = segmentStatus === "static-auditable"
      ? options.plan.endPosition
      : previousBoundary?.landingEvidence?.position ?? previousBoundary?.controlTimingEvidence?.boundaryPosition;
    const segmentDirectMoveAudit = options.project !== undefined && auditStartPosition !== undefined && (
      segmentStatus === "static-auditable" ||
      segmentStatus === "landing-evidence-available" ||
      segmentStatus === "control-timing-evidence-available"
    )
      ? auditStaticDirectMoves({
          model: "static-bfs-segment-v0",
          project: options.project,
          startPosition: auditStartPosition,
          actions: segmentActions,
          cleared: clearedCellsFromPlan(options.plan),
          limitations: [
            "Uses static floor maps plus cells cleared by the candidate static-BFS plan.",
            "Runs only inside one preserved control-boundary segment.",
            "Does not model direct-move coalescing, map damage, ambush, auto events, or official callback timing."
          ],
          ...(options.replayControlEvidence !== undefined ? { replayControlEvidence: options.replayControlEvidence } : {})
        })
      : undefined;
    const cardinalPositionReplayAudit = options.project !== undefined && auditStartPosition !== undefined && (
      segmentStatus === "static-auditable" ||
      segmentStatus === "landing-evidence-available" ||
      segmentStatus === "control-timing-evidence-available"
    )
      ? auditCardinalPositionReplay({
          project: options.project,
          startPosition: auditStartPosition,
          actions: segmentActions,
          cleared: clearedCellsFromPlan(options.plan),
          ...(segmentDirectMoveAudit !== undefined ? { directMoveRepairAudit: segmentDirectMoveAudit } : {}),
          ...(options.replayControlEvidence !== undefined ? { replayControlEvidence: options.replayControlEvidence } : {})
        })
      : undefined;
    const cardinalRerouteAudit = options.project !== undefined && auditStartPosition !== undefined && cardinalPositionReplayAudit !== undefined
      ? buildCardinalRerouteAudit({
          project: options.project,
          startPosition: auditStartPosition,
          actions: segmentActions,
          cleared: clearedCellsFromPlan(options.plan),
          cardinalPositionReplayAudit,
          ...(options.replayControlEvidence !== undefined ? { replayControlEvidence: options.replayControlEvidence } : {})
        })
      : undefined;
    const segmentNotes = segmentStatus === "landing-evidence-available"
      ? [
          ...(previousBoundary?.landingEvidence !== undefined
            ? [`Replay debug landing evidence available at ${previousBoundary.landingEvidence.position.floorId} (${previousBoundary.landingEvidence.position.x},${previousBoundary.landingEvidence.position.y}) before action ${previousBoundary.landingEvidence.landingActionIndex}.`]
            : []),
          ...nextSegmentNotes
        ]
      : segmentStatus === "control-timing-evidence-available"
        ? [
            ...(previousBoundary?.controlTimingEvidence !== undefined
              ? [`Replay debug control timing evidence available at ${previousBoundary.controlTimingEvidence.boundaryPosition.floorId} (${previousBoundary.controlTimingEvidence.boundaryPosition.x},${previousBoundary.controlTimingEvidence.boundaryPosition.y}) after action ${previousBoundary.controlTimingEvidence.actionIndex}.`]
              : []),
            ...nextSegmentNotes
          ]
      : nextSegmentNotes;
    const segment: PreserveInterleaveConflictAudit["controlBoundaryAudit"]["segments"][number] = {
      segmentIndex: segments.length,
      actionCount: segmentActions.length,
      directMoveCount,
      directionCount,
      controlActionCount,
      status: segmentStatus,
      notes: segmentNotes
    };
    if (startsAfterAction !== undefined) segment.startsAfterAction = startsAfterAction;
    if (assumedFloorId !== undefined) segment.assumedFloorId = assumedFloorId;
    if (previousBoundary?.landingEvidence !== undefined) segment.landingEvidence = previousBoundary.landingEvidence;
    if (previousBoundary?.controlTimingEvidence !== undefined) segment.controlTimingEvidence = previousBoundary.controlTimingEvidence;
    if (segmentDirectMoveAudit !== undefined) segment.directMoveRepairAudit = segmentDirectMoveAudit;
    if (cardinalPositionReplayAudit !== undefined) segment.cardinalPositionReplayAudit = cardinalPositionReplayAudit;
    if (cardinalRerouteAudit !== undefined) segment.cardinalRerouteAudit = cardinalRerouteAudit;
    if (first !== undefined) segment.firstActionIndex = first.actionIndex;
    if (last !== undefined) segment.lastActionIndex = last.actionIndex;
    segments.push(segment);
    segmentActions = [];
  };

  for (const action of actionsToAudit) {
    if (action.class === "fly" || action.class === "turn" || action.class === "no") {
      flushSegment();
      const boundary = controlBoundaryForAction(action, options.replayControlEvidence);
      boundaries.push(boundary);
      startsAfterAction = action.actionIndex;
      assumedFloorId = boundary.targetFloorId;
      if (action.class === "fly") {
        nextSegmentStatus = "needs-landing-evidence";
        nextSegmentNotes = [
          `Segment follows ${action.action}; landing position and delayed replay consumption must be verified against official runtime.`
        ];
      } else {
        nextSegmentStatus = "needs-control-timing";
        nextSegmentNotes = [
          `Segment follows ${action.action}; turn/no timing must be preserved or modeled before direct moves are reused.`
        ];
      }
      continue;
    }
    segmentActions.push(action);
  }
  flushSegment();

  const nextUnsupportedBoundary = boundaries[0]
    ? {
        actionIndex: boundaries[0].actionIndex,
        action: boundaries[0].action,
        reason: boundaries[0].reason
      }
    : undefined;
  const output: PreserveInterleaveConflictAudit["controlBoundaryAudit"] = {
    model: "preserved-control-boundary-v0",
    boundaryCount: boundaries.length,
    segmentCount: segments.length,
    boundaries,
    segments,
    notes: [
      "Segments split preserved baseline actions at fly/turn/no boundaries.",
      "Segments after fly require landing position evidence before static direct-move repair can continue.",
      "Segments after turn/no require replay-control timing evidence before direction and direct-move reuse."
    ]
  };
  if (nextUnsupportedBoundary !== undefined) output.nextUnsupportedBoundary = nextUnsupportedBoundary;
  return output;
}

function controlBoundaryForAction(
  action: PreserveInterleaveDraft["preservedOriginalActions"][number],
  replayControlEvidence: ReplayControlEvidence | undefined
): PreserveInterleaveConflictAudit["controlBoundaryAudit"]["boundaries"][number] {
  if (action.class === "fly") {
    const landingEvidence = replayControlEvidence?.landingByFlyAction.get(action.actionIndex);
    return {
      actionIndex: action.actionIndex,
      action: action.action,
      class: action.class,
      kind: "fly",
      ...flyTargetFloor(action.action),
      ...(landingEvidence !== undefined ? { landingEvidence } : {}),
      reason: "fly changes floor and may have delayed replay/landing behavior; segment repair needs official landing evidence."
    };
  }
  if (action.class === "turn") {
    const controlTimingEvidence = replayControlEvidence?.controlTimingByAction.get(action.actionIndex);
    return {
      actionIndex: action.actionIndex,
      action: action.action,
      class: action.class,
      kind: "turn",
      ...(controlTimingEvidence !== undefined ? { controlTimingEvidence } : {}),
      reason: "turn changes direction/control timing without moving; preserve or model before reusing later movement."
    };
  }
  const controlTimingEvidence = replayControlEvidence?.controlTimingByAction.get(action.actionIndex);
  return {
    actionIndex: action.actionIndex,
    action: action.action,
    class: action.class,
    kind: "no",
    ...(controlTimingEvidence !== undefined ? { controlTimingEvidence } : {}),
    reason: "no is a replay-control action often paired with delayed events; preserve or model timing before continuing."
  };
}

function flyTargetFloor(action: string): { targetFloorId?: string } {
  const parts = action.split(":");
  const targetFloorId = parts.length >= 2 ? parts[1] : undefined;
  return targetFloorId ? { targetFloorId } : {};
}

function classifyPreservedActionDecision(action: PreserveInterleaveDraft["preservedOriginalActions"][number]): {
  actionIndex: number;
  action: string;
  class: string;
  decision: "must-preserve" | "needs-repair" | "maybe-reusable";
  reason: string;
} {
  if (action.class === "fly" || action.class === "no" || action.class === "turn") {
    return {
      ...action,
      decision: "must-preserve",
      reason: "Replay-control or floor-control action; dropping it can change event timing or floor routing."
    };
  }
  if (action.class === "directMove") {
    return {
      ...action,
      decision: "needs-repair",
      reason: "Direct move depends on current mutable map and hero position; recompute after candidate skeleton."
    };
  }
  return {
    ...action,
    decision: "maybe-reusable",
    reason: "Cardinal or simple action may be reusable only after deterministic position replay confirms it."
  };
}

function buildSpliceClosureAnalysis(options: {
  originalActions: string[];
  startAction: number;
  selectedActionIndexes: Set<number>;
  unselectedActions: Array<{
    actionIndex: number;
    action: string;
  }>;
}): DecodedRouteSpliceClosureAnalysis {
  const selectedActionCounts: Record<string, number> = {};
  const rangeActionCounts: Record<string, number> = {};
  for (const [offset, action] of options.originalActions.entries()) {
    const actionIndex = options.startAction + offset;
    const actionClass = classifyDecodedRouteAction(action);
    rangeActionCounts[actionClass] = (rangeActionCounts[actionClass] ?? 0) + 1;
    if (options.selectedActionIndexes.has(actionIndex)) {
      selectedActionCounts[actionClass] = (selectedActionCounts[actionClass] ?? 0) + 1;
    }
  }

  const unselectedActionCounts: Record<string, number> = {};
  for (const action of options.unselectedActions) {
    const actionClass = classifyDecodedRouteAction(action.action);
    unselectedActionCounts[actionClass] = (unselectedActionCounts[actionClass] ?? 0) + 1;
  }

  const unselectedIndexes = options.unselectedActions.map(action => action.actionIndex);
  const requiredClasses = Object.keys(unselectedActionCounts).sort();
  const hasMovementOrReplayControl = requiredClasses.some(actionClass =>
    actionClass === "direction" ||
    actionClass === "directMove" ||
    actionClass === "fly" ||
    actionClass === "no" ||
    actionClass === "turn"
  );
  const suggestedNextStep: DecodedRouteSpliceClosureAnalysis["suggestedNextStep"] =
    hasMovementOrReplayControl ? "preserve-and-interleave-repair" : "closed-window-search";

  return {
    selectedActionCounts,
    unselectedActionCounts,
    rangeActionCounts,
    unselectedExamples: options.unselectedActions.slice(0, 20).map(action => ({
      actionIndex: action.actionIndex,
      action: action.action,
      class: classifyDecodedRouteAction(action.action)
    })),
    requiredForClosedSplice: {
      actionCount: options.unselectedActions.length,
      ...(unselectedIndexes.length > 0 ? { firstActionIndex: Math.min(...unselectedIndexes) } : {}),
      ...(unselectedIndexes.length > 0 ? { lastActionIndex: Math.max(...unselectedIndexes) } : {}),
      classes: requiredClasses
    },
    suggestedNextStep,
    notes: [
      "A decoded-route splice is closed only when every decoded action in the replacement range is selected or otherwise preserved by the route repair stage.",
      ...(options.unselectedActions.length === 0
        ? ["The current range is closed over decoded actions."]
        : ["The current replacement would drop unselected decoded actions; do not write it except as an explicit diagnostic."]),
      ...(suggestedNextStep === "preserve-and-interleave-repair"
        ? ["The unselected set includes movement or replay-control actions, so the next repair step should preserve/interleave them or choose a larger closed spatial window."]
        : ["The unselected set does not include movement or replay-control actions; a closed-window search that models those actions may be sufficient."])
    ]
  };
}

function classifyDecodedRouteAction(action: string): string {
  if (isRouteDirection(action)) return "direction";
  if (action.startsWith("move:")) return "directMove";
  if (action.startsWith("fly:")) return "fly";
  if (action === "no") return "no";
  if (action === "turn") return "turn";
  if (action.startsWith("item:")) return "item";
  if (action.startsWith("equip:")) return "equip";
  if (action.startsWith("unEquip:")) return "unEquip";
  if (action.startsWith("shop:")) return "shop";
  if (action.startsWith("choices:")) return "choice";
  if (action.startsWith("input:")) return "input";
  if (action.includes(":")) return action.split(":", 1)[0] ?? "special";
  return "special";
}

interface ReplayReportForGate {
  summary: {
    routeLength?: number;
    terminalScoreEstimate?: number;
    battleDamage?: number;
    battleCount?: number;
    itemCount?: number;
  };
  state?: {
    base?: {
      hp?: number;
      atk?: number;
      def?: number;
      mdef?: number;
      money?: number;
      exp?: number;
    };
    items?: {
      yellowKey?: number;
    };
  };
  debug?: {
    snapshots?: ReplayDebugSnapshotForGate[];
    boundaries?: ReplayBoundaryForGate[];
  };
}

interface ReplayBoundaryForGate {
  actionIndex: number;
  state?: ReplayDebugStateForGate;
}

interface ReplayDebugSnapshotForGate {
  actionIndex: number;
  phase?: string;
  position?: {
    floorId?: string;
    x?: number;
    y?: number;
    direction?: string;
  };
  state?: ReplayDebugStateForGate;
  effect?: {
    kind?: string;
    damage?: number;
  };
}

interface ReplayDebugStateForGate {
  base?: {
    hp?: number;
    atk?: number;
    def?: number;
    mdef?: number;
    money?: number;
    exp?: number;
  };
  items?: {
    yellowKey?: number;
  };
  counters?: {
    battleDamage?: number;
    battleCount?: number;
    itemCount?: number;
  };
}

async function buildMaterializedReplayGate(options: {
  baselineReplayPath: string;
  materializedReplayPath: string;
  startAction?: number;
  endAction?: number;
  spliceDraft?: DecodedRouteSpliceDraft;
}): Promise<MaterializedReplayGateReport> {
  const baseline = JSON.parse(await readFile(options.baselineReplayPath, "utf8")) as ReplayReportForGate;
  const materialized = JSON.parse(await readFile(options.materializedReplayPath, "utf8")) as ReplayReportForGate;
  const segment = materializedSegmentForGate(options.startAction, options.endAction, options.spliceDraft);
  const comparePoints = segment === undefined
    ? []
    : buildMaterializedComparePoints(baseline, materialized, segment);
  const baselineScore = baseline.summary.terminalScoreEstimate ?? terminalScore(resourceSummaryFromReplayFinal(baseline));
  const materializedScore = materialized.summary.terminalScoreEstimate ?? terminalScore(resourceSummaryFromReplayFinal(materialized));
  const finalResourceDelta = subtractResourceSummary(
    resourceSummaryFromReplayFinal(materialized),
    resourceSummaryFromReplayFinal(baseline)
  );
  const final = {
    baselineScore,
    materializedScore,
    scoreDelta: materializedScore - baselineScore,
    battleDamageDelta: (materialized.summary.battleDamage ?? 0) - (baseline.summary.battleDamage ?? 0),
    battleCountDelta: (materialized.summary.battleCount ?? 0) - (baseline.summary.battleCount ?? 0),
    itemCountDelta: (materialized.summary.itemCount ?? 0) - (baseline.summary.itemCount ?? 0),
    finalResourceDelta
  };
  const missingComparePoints = comparePoints.filter(point => !point.baselineBoundaryPresent || !point.materializedBoundaryPresent);
  const blockers = [
    ...missingComparePoints.map(point =>
      `missing materialized replay compare boundary for ${point.name}: baselinePresent=${point.baselineBoundaryPresent}, materializedPresent=${point.materializedBoundaryPresent}`
    ),
    ...(final.scoreDelta < 0 ? [`materialized deterministic score is below baseline by ${-final.scoreDelta}`] : []),
    ...(final.battleCountDelta !== 0 ? [`battle count changed by ${final.battleCountDelta}`] : []),
    ...(final.itemCountDelta !== 0 ? [`item count changed by ${final.itemCountDelta}`] : [])
  ];
  const accepted = blockers.length === 0 && final.scoreDelta >= 0;
  return {
    model: "materialized-replay-gate-v0",
    source: {
      baselineReplay: options.baselineReplayPath,
      materializedReplay: options.materializedReplayPath
    },
    acceptedForOfficialRuntimeTrace: accepted,
    status: accepted ? "accepted" : "rejected",
    routeLength: {
      baseline: baseline.summary.routeLength ?? 0,
      materialized: materialized.summary.routeLength ?? 0,
      delta: (materialized.summary.routeLength ?? 0) - (baseline.summary.routeLength ?? 0)
    },
    ...(segment !== undefined ? { materializedSegment: segment } : {}),
    comparePoints,
    final,
    battleDamageDiffs: buildBattleDamageDiffs(baseline, materialized),
    diagnosis: accepted
      ? "Materialized deterministic replay is not worse than the baseline under the current replay estimator. Official runtime trace is still required before route acceptance."
      : "Materialized route is rejected by deterministic replay. Preserve/interleave report-layer checks are not enough; the search gate must score the full materialized interval, including preserved interactions and their stat timing.",
    blockers,
    nextAction: accepted
      ? "Run official runtime-trace over the materialized route before accepting the candidate."
      : "Reject this materialized order and search with a full preserve/interleave scoring gate before attempting official runtime trace."
  };
}

function materializedSegmentForGate(
  startAction?: number,
  endAction?: number,
  draft?: DecodedRouteSpliceDraft
): MaterializedReplayGateReport["materializedSegment"] | undefined {
  if (startAction === undefined || endAction === undefined || draft === undefined) return undefined;
  const rerouteDraft = draft.preserveInterleaveDraft.rerouteMaterializationDraft;
  const actionCount = rerouteDraft?.segmentActionCount ?? draft.preserveInterleaveDraft.actionCount;
  const netActionDelta = actionCount - draft.originalActionCount;
  return {
    mode: rerouteDraft !== undefined
      ? "preserve-interleave-reroute-materialization-draft-v0"
      : "preserve-interleave-segment-actions-v0",
    actionCount,
    netActionDelta,
    baselineStartAction: startAction,
    baselineEndAction: endAction,
    materializedStartAction: startAction,
    materializedEndAction: endAction + netActionDelta
  };
}

function buildMaterializedComparePoints(
  baseline: ReplayReportForGate,
  materialized: ReplayReportForGate,
  segment: NonNullable<MaterializedReplayGateReport["materializedSegment"]>
): MaterializedReplayGateReport["comparePoints"] {
  const points: Array<{
    name: "beforeSegment" | "segmentEnd" | "firstAfterSegment";
    baselineActionIndex: number;
    materializedActionIndex: number;
  }> = [
    {
      name: "beforeSegment",
      baselineActionIndex: segment.baselineStartAction - 1,
      materializedActionIndex: segment.materializedStartAction - 1
    },
    {
      name: "segmentEnd",
      baselineActionIndex: segment.baselineEndAction,
      materializedActionIndex: segment.materializedEndAction
    },
    {
      name: "firstAfterSegment",
      baselineActionIndex: segment.baselineEndAction + 1,
      materializedActionIndex: segment.materializedEndAction + 1
    }
  ];
  return points.map(point => {
    const baselineResources = resourceSummaryFromBoundary(baseline, point.baselineActionIndex);
    const materializedResources = resourceSummaryFromBoundary(materialized, point.materializedActionIndex);
    return {
      ...point,
      baselineBoundaryPresent: baselineResources !== undefined,
      materializedBoundaryPresent: materializedResources !== undefined,
      delta: subtractResourceSummary(
        materializedResources ?? zeroResourceSummary(),
        baselineResources ?? zeroResourceSummary()
      )
    };
  });
}

function buildBattleDamageDiffs(
  baseline: ReplayReportForGate,
  materialized: ReplayReportForGate
): MaterializedReplayGateReport["battleDamageDiffs"] {
  const baselineBattles = battleSnapshotsByKey(baseline);
  const materializedBattles = battleSnapshotsByKey(materialized);
  const diffs: MaterializedReplayGateReport["battleDamageDiffs"] = [];
  for (const [key, baselineBattle] of baselineBattles) {
    const materializedBattle = materializedBattles.get(key);
    if (!materializedBattle) continue;
    const delta = materializedBattle.damage - baselineBattle.damage;
    if (delta === 0) continue;
    diffs.push({
      key,
      baselineIndex: baselineBattle.actionIndex,
      materializedIndex: materializedBattle.actionIndex,
      baselineDamage: baselineBattle.damage,
      materializedDamage: materializedBattle.damage,
      delta,
      baselineStats: baselineBattle.stats,
      materializedStats: materializedBattle.stats
    });
  }
  return diffs.sort((left, right) => right.delta - left.delta).slice(0, 12);
}

function fullIntervalAcceptanceFromMaterializedGate(gate: MaterializedReplayGateReport): FullIntervalAcceptanceReport {
  const segmentEnd = gate.comparePoints.find(point => point.name === "segmentEnd");
  return {
    model: "full-preserve-interleave-interval-gate-v0",
    status: gate.acceptedForOfficialRuntimeTrace ? "accepted" : "rejected",
    acceptedForOfficialRuntimeTrace: gate.acceptedForOfficialRuntimeTrace,
    scoreDelta: gate.final.scoreDelta,
    hpDelta: segmentEnd?.delta.hp ?? gate.final.finalResourceDelta.hp,
    battleDamageDelta: gate.final.battleDamageDelta,
    evidence: {
      source: "materialized-replay-gate-v0",
      materializedReplay: gate.source.materializedReplay
    },
    blockers: gate.blockers,
    nextAction: gate.acceptedForOfficialRuntimeTrace
      ? "Proceed to official runtime-trace before accepting the route."
      : "Reject this candidate as a route-trace handoff and search with full preserve/interleave interval scoring."
  };
}

function fullIntervalAcceptanceFromPreMaterializationEstimate(options: {
  candidate: StaticRepairableCandidateReport;
  segment?: SegmentReplayReport;
  actions: SearchAction[];
  spliceDraft?: DecodedRouteSpliceDraft;
}): FullIntervalAcceptanceReport {
  if (options.segment === undefined) {
    return fullIntervalAcceptanceNotEvaluated();
  }
  return fullIntervalAcceptanceFromPreMaterializationSegment({
    candidate: options.candidate,
    segment: options.segment,
    actions: options.actions,
    ...(options.spliceDraft !== undefined
      ? {
          frontLoaded: options.spliceDraft.preserveInterleaveDraft.insertedReplacementActionCount > 0
            && options.spliceDraft.preserveInterleaveDraft.preservedOriginalActionCount > 0
            && options.spliceDraft.preserveInterleaveDraft.insertionActionIndex !== undefined
        }
      : {})
  });
}

function fullIntervalAcceptanceFromPreMaterializationSegment(options: {
  candidate: StaticRepairableCandidateReport;
  segment: SegmentReplayReport;
  actions: SearchAction[];
  frontLoaded?: boolean;
}): FullIntervalAcceptanceReport {
  const actionByIndex = new Map(options.actions.map(action => [action.actionIndex, action]));
  const timingRisks: NonNullable<FullIntervalAcceptanceReport["timingRisks"]> = [];
  let battleDamageDelta = 0;
  for (const transition of options.segment.transitions) {
    if (transition.kind !== "battle") continue;
    const action = actionByIndex.get(transition.actionIndex);
    if (!action) continue;
    const candidateDamage = -transition.delta.hp;
    const baselineDamage = action.baselineDamage ?? 0;
    const damageDelta = candidateDamage - baselineDamage;
    battleDamageDelta += damageDelta;
    if (damageDelta <= 0) continue;
    const candidateBefore = subtractResourceSummary(transition.resourcesAfter, transition.delta);
    const risk: NonNullable<FullIntervalAcceptanceReport["timingRisks"]>[number] = {
      actionIndex: transition.actionIndex,
      label: transition.label,
      baselineDamage,
      candidateDamage,
      damageDelta,
      candidateBefore
    };
    if (action.baselineBefore !== undefined) risk.baselineBefore = action.baselineBefore;
    timingRisks.push(risk);
  }
  const frontLoaded = options.frontLoaded ?? true;
  const rejected = frontLoaded && battleDamageDelta > 0 && timingRisks.length > 0;
  return {
    model: "full-preserve-interleave-interval-gate-v0",
    status: rejected ? "rejected" : "accepted",
    acceptedForOfficialRuntimeTrace: false,
    selectedWindowHpDelta: options.candidate.improvementOverBaseline.hp,
    hpDelta: options.candidate.improvementOverBaseline.hp,
    scoreDelta: options.candidate.improvementOverBaseline.score,
    battleDamageDelta,
    evidence: {
      source: "pre-materialization-selected-battle-timing-v0"
    },
    timingRisks,
    blockers: rejected
      ? [
          `candidate front-loads selected battles before preserved actions and increases selected battle damage by ${battleDamageDelta}`,
          "selected-window net HP/score is not a full preserve/interleave interval score"
        ]
      : [],
    nextAction: rejected
      ? "Do not materialize or trace this order as an accepted candidate; add full preserve/interleave interval scoring to candidate selection."
      : "Materialize the preserve/interleave segment, run deterministic replay, then pass it back with --materialized-replay."
  };
}

function fullIntervalAcceptanceFromAcceptedPreMaterializationEstimate(
  candidate: StaticRepairableCandidateReport
): FullIntervalAcceptanceReport {
  return candidate.fullIntervalGate ?? {
    model: "full-preserve-interleave-interval-gate-v0",
    status: "not-evaluated",
    acceptedForOfficialRuntimeTrace: false,
    selectedWindowHpDelta: candidate.improvementOverBaseline.hp,
    hpDelta: candidate.improvementOverBaseline.hp,
    scoreDelta: candidate.improvementOverBaseline.score,
    blockers: [
      "Accepted static-repairable candidate has not been materialized or runtime-traced."
    ],
    nextAction: "Materialize this accepted static-repairable order and run deterministic replay before official runtime trace."
  };
}

function fullIntervalAcceptanceNotEvaluated(): FullIntervalAcceptanceReport {
  return {
    model: "full-preserve-interleave-interval-gate-v0",
    status: "not-evaluated",
    acceptedForOfficialRuntimeTrace: false,
    blockers: [
      "Full preserve/interleave interval has not been scored by deterministic materialized replay."
    ],
    nextAction: "Materialize the preserve/interleave segment, run deterministic replay, then pass it back with --materialized-replay."
  };
}

function battleSnapshotsByKey(report: ReplayReportForGate): Map<string, {
  actionIndex: number;
  damage: number;
  stats: {
    atk: number;
    def: number;
    mdef: number;
  };
}> {
  const output = new Map<string, {
    actionIndex: number;
    damage: number;
    stats: {
      atk: number;
      def: number;
      mdef: number;
    };
  }>();
  for (const snapshot of report.debug?.snapshots ?? []) {
    if (snapshot.phase !== "after" || snapshot.effect?.kind !== "battle") continue;
    const position = snapshot.position;
    if (!position?.floorId || position.x === undefined || position.y === undefined || !position.direction) continue;
    const damage = snapshot.effect.damage;
    if (damage === undefined) continue;
    output.set(`${position.floorId}:${position.x},${position.y}:${position.direction}`, {
      actionIndex: snapshot.actionIndex,
      damage,
      stats: {
        atk: snapshot.state?.base?.atk ?? 0,
        def: snapshot.state?.base?.def ?? 0,
        mdef: snapshot.state?.base?.mdef ?? 0
      }
    });
  }
  return output;
}

function resourceSummaryFromBoundary(report: ReplayReportForGate, actionIndex: number): ResourceSummary | undefined {
  const boundary = report.debug?.boundaries?.find(entry => entry.actionIndex === actionIndex);
  if (boundary === undefined) return undefined;
  return resourceSummaryFromDebugState(boundary.state);
}

function zeroResourceSummary(): ResourceSummary {
  return {
    hp: 0,
    money: 0,
    exp: 0,
    atk: 0,
    def: 0,
    mdef: 0,
    yellowKey: 0
  };
}

function resourceSummaryFromReplayFinal(report: ReplayReportForGate): ResourceSummary {
  return {
    hp: report.state?.base?.hp ?? 0,
    money: report.state?.base?.money ?? 0,
    exp: report.state?.base?.exp ?? 0,
    atk: report.state?.base?.atk ?? 0,
    def: report.state?.base?.def ?? 0,
    mdef: report.state?.base?.mdef ?? 0,
    yellowKey: report.state?.items?.yellowKey ?? 0
  };
}

function resourceSummaryFromDebugState(state?: ReplayDebugStateForGate): ResourceSummary {
  return {
    hp: state?.base?.hp ?? 0,
    money: state?.base?.money ?? 0,
    exp: state?.base?.exp ?? 0,
    atk: state?.base?.atk ?? 0,
    def: state?.base?.def ?? 0,
    mdef: state?.base?.mdef ?? 0,
    yellowKey: state?.items?.yellowKey ?? 0
  };
}

function subtractResourceSummary(left: ResourceSummary, right: ResourceSummary): ActionDelta {
  return {
    hp: left.hp - right.hp,
    money: left.money - right.money,
    exp: left.exp - right.exp,
    atk: left.atk - right.atk,
    def: left.def - right.def,
    mdef: left.mdef - right.mdef,
    yellowKey: left.yellowKey - right.yellowKey
  };
}

async function writeSplicedDecodedRoute(
  draft: DecodedRouteSpliceDraft,
  outPath: string,
  options: {
    allowOpenSplice: boolean;
    materializePreserveInterleave: boolean;
    materializeRerouteDraft: boolean;
  }
): Promise<void> {
  if (options.materializePreserveInterleave && options.materializeRerouteDraft) {
    throw new Error("Choose only one materialization mode: --materialize-preserve-interleave or --materialize-reroute-draft");
  }
  if (options.materializePreserveInterleave && !draft.preserveInterleaveDraft.readyForDeterministicReplay) {
    throw new Error("Refusing to materialize preserve/interleave draft before readyForDeterministicReplay=true");
  }
  if (options.materializeRerouteDraft && draft.preserveInterleaveDraft.rerouteMaterializationDraft === undefined) {
    throw new Error("Refusing to materialize reroute draft: preserveInterleaveDraft.rerouteMaterializationDraft is unavailable");
  }
  if (!options.materializePreserveInterleave && !options.materializeRerouteDraft && !draft.rangeClosed && !options.allowOpenSplice) {
    throw new Error(
      `Refusing to write non-closed splice draft: ${draft.unselectedActionCount} unselected actions remain in ` +
      `${draft.replaceRange.startAction}..${draft.replaceRange.endActionInclusive}. ` +
      "Use --allow-open-splice only for diagnostic replay output."
    );
  }
  const route = JSON.parse(await readFile(draft.sourceDecodedRoute, "utf8")) as Record<string, unknown>;
  const sourceActions = route.actions;
  if (!Array.isArray(sourceActions) || !sourceActions.every(action => typeof action === "string")) {
    throw new Error(`Decoded route ${draft.sourceDecodedRoute} does not contain a string actions array`);
  }
  const materializedActions = options.materializeRerouteDraft
    ? draft.preserveInterleaveDraft.rerouteMaterializationDraft?.actions ?? []
    : options.materializePreserveInterleave
      ? draft.preserveInterleaveDraft.segmentActions
      : draft.replacementActions;
  const materializationMode = options.materializeRerouteDraft
    ? "preserve-interleave-reroute-materialization-draft-v0"
    : options.materializePreserveInterleave
      ? "preserve-interleave-segment-actions-v0"
      : "replacement-actions-v0";
  const actions = [
    ...sourceActions.slice(0, draft.replaceRange.startAction),
    ...materializedActions,
    ...sourceActions.slice(draft.replaceRange.endActionInclusive + 1)
  ] as string[];
  const counts = countRouteActions(actions);
  const specialActions = actions.filter(action => !isRouteDirection(action));
  const output = {
    ...route,
    source: `${String(route.source ?? draft.sourceDecodedRoute)}#${draft.generator}`,
    routeLength: actions.length,
    counts,
    specialActionCount: specialActions.length,
    specialActions,
    actions,
    routeLabSplice: {
      generator: draft.generator,
      sourceDecodedRoute: draft.sourceDecodedRoute,
      candidateName: draft.candidateName,
      replaceRange: draft.replaceRange,
      rangeClosed: draft.rangeClosed,
      selectedActionCount: draft.selectedActionCount,
      unselectedActionCount: draft.unselectedActionCount,
      unselectedActions: draft.unselectedActions,
      closureAnalysis: draft.closureAnalysis,
      originalRouteLength: draft.originalRouteLength,
      originalActionCount: draft.originalActionCount,
      replacementActionCount: draft.replacementActionCount,
      materializationMode,
      materializedActionCount: materializedActions.length,
      materializedNetActionDelta: materializedActions.length - draft.originalActionCount,
      preserveInterleaveDraft: {
        generator: draft.preserveInterleaveDraft.generator,
        strategy: draft.preserveInterleaveDraft.strategy,
        readyForDeterministicReplay: draft.preserveInterleaveDraft.readyForDeterministicReplay,
        actionCount: draft.preserveInterleaveDraft.actionCount,
        preservedOriginalActionCount: draft.preserveInterleaveDraft.preservedOriginalActionCount,
        droppedSelectedOriginalActionCount: draft.preserveInterleaveDraft.droppedSelectedOriginalActionCount,
        insertedReplacementActionCount: draft.preserveInterleaveDraft.insertedReplacementActionCount,
        insertionActionIndex: draft.preserveInterleaveDraft.insertionActionIndex,
        segmentActionCounts: draft.preserveInterleaveDraft.segmentActionCounts,
        segmentActionClassCounts: draft.preserveInterleaveDraft.segmentActionClassCounts,
        conflictAudit: {
          severity: draft.preserveInterleaveDraft.conflictAudit.severity,
          replacementSkeleton: draft.preserveInterleaveDraft.conflictAudit.replacementSkeleton,
          firstPreservedActionAfterInsertion: draft.preserveInterleaveDraft.conflictAudit.firstPreservedActionAfterInsertion,
          directMoveRepairAudit: draft.preserveInterleaveDraft.conflictAudit.directMoveRepairAudit,
          controlBoundaryAudit: draft.preserveInterleaveDraft.conflictAudit.controlBoundaryAudit,
          deterministicSegmentReplayAudit: draft.preserveInterleaveDraft.conflictAudit.deterministicSegmentReplayAudit,
          routeRepairReadiness: draft.preserveInterleaveDraft.conflictAudit.routeRepairReadiness,
          decisionCounts: draft.preserveInterleaveDraft.conflictAudit.decisionCounts,
          blockingReasons: draft.preserveInterleaveDraft.conflictAudit.blockingReasons,
          notes: draft.preserveInterleaveDraft.conflictAudit.notes
        },
        blockers: draft.preserveInterleaveDraft.blockers,
        warnings: draft.preserveInterleaveDraft.warnings,
        ...(draft.preserveInterleaveDraft.rerouteMaterializationDraft !== undefined
          ? {
              rerouteMaterializationDraft: {
                generator: draft.preserveInterleaveDraft.rerouteMaterializationDraft.generator,
                readyForDeterministicReplay: draft.preserveInterleaveDraft.rerouteMaterializationDraft.readyForDeterministicReplay,
                segmentActionCount: draft.preserveInterleaveDraft.rerouteMaterializationDraft.segmentActionCount,
                originalSegmentActionCount: draft.preserveInterleaveDraft.rerouteMaterializationDraft.originalSegmentActionCount,
                netActionDelta: draft.preserveInterleaveDraft.rerouteMaterializationDraft.netActionDelta,
                appliedRerouteCount: draft.preserveInterleaveDraft.rerouteMaterializationDraft.appliedRerouteCount,
                skippedRerouteCount: draft.preserveInterleaveDraft.rerouteMaterializationDraft.skippedRerouteCount,
                actionCounts: draft.preserveInterleaveDraft.rerouteMaterializationDraft.actionCounts,
                applications: draft.preserveInterleaveDraft.rerouteMaterializationDraft.applications,
                blockers: draft.preserveInterleaveDraft.rerouteMaterializationDraft.blockers,
                limitations: draft.preserveInterleaveDraft.rerouteMaterializationDraft.limitations
              }
            }
          : {})
      },
      netActionDelta: draft.netActionDelta,
      readyForRuntimeTrace: draft.readyForRuntimeTrace,
      blockers: [
        ...draft.blockers,
        ...(options.materializeRerouteDraft
          ? [
              "Reroute materialization draft is diagnostic-only and has not been accepted by deterministic replay.",
              "Official runtime-trace must not be run until deterministic replay gate accepts this materialized route."
            ]
          : [])
      ],
      warnings: draft.warnings
    }
  };
  await mkdir(dirname(outPath), { recursive: true });
  await writeFile(outPath, `${JSON.stringify(output, null, 2)}\n`, "utf8");
}

function countRouteActions(actions: string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const action of actions) {
    const key = action.includes(":") ? action.split(":", 1)[0] ?? action : action;
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

function countRouteActionClasses(actions: string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const action of actions) {
    const key = classifyDecodedRouteAction(action);
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

function isRouteDirection(action: string): boolean {
  return action === "up" || action === "down" || action === "left" || action === "right";
}

function findBestStaticRepairableCandidates(options: {
  initial: ResourceSummary;
  actions: SearchAction[];
  model: "baseline-delta-v0" | "formula-damage-v0";
  project?: ProjectData;
  formulaInitial?: FormulaSearchState;
  sideEffects: SideEffectMode;
  objective: "score" | "min-hp";
  baseline: {
    final: ResourceSummary;
    minHp: number;
  };
  startPosition: RuntimePreflightPosition;
}): {
  best: StaticRepairableCandidateReport;
  summary: StaticRepairableSearchSummary;
  timingBest?: StaticRepairableCandidateReport;
  acceptedBest?: StaticRepairableCandidateReport;
} | undefined {
  if (!options.project || options.actions.length > 9) return undefined;
  const project = options.project;
  const allMask = (1 << options.actions.length) - 1;
  let checkedFullOrders = 0;
  let completeFullOrders = 0;
  let best: StaticRepairableCandidateReport | undefined;
  let timingBest: StaticRepairableCandidateReport | undefined;
  let acceptedBest: StaticRepairableCandidateReport | undefined;
  let gateAcceptedCount = 0;
  let gateRejectedCount = 0;
  let positiveObjectiveCount = 0;
  let positiveAcceptedCount = 0;
  let zeroGainOrWorseCount = 0;
  let bestTimingPenalty: number | undefined;
  let worstTimingPenalty: number | undefined;
  let bestPositiveTimingPenalty: number | undefined;
  let checkedPrefixes = 0;
  let prunedPrefixes = 0;
  let acceptedPrefixes = 0;
  const prunedByAction = new Map<number, { actionIndex: number; count: number; examples: string[] }>();

  const visit = (mask: number, state: DpState, routePrefix: RouteRepairPrefixState): void => {
    if (mask === allMask) {
      checkedFullOrders += 1;
      const segment = evaluateSegmentReplay({
        initial: options.initial,
        actions: options.actions,
        order: state.path,
        model: options.model,
        project,
        ...(options.formulaInitial !== undefined ? { formulaInitial: options.formulaInitial } : {}),
        sideEffects: options.sideEffects
      });
      if (!segment.summary.cleanWithinSegmentModel) return;
      const interactions = routeRepairInteractionsForSegment(segment, project);
      const plan = buildRouteRepairPlan(options.startPosition, interactions, project);
      if (!plan.complete) return;
      completeFullOrders += 1;
      const candidate: StaticRepairableCandidateReport = {
        planner: "static-bfs-v0",
        checkedFullOrders,
        completeFullOrders,
        prefixPruning: buildStaticRoutePrefixPruningReport({
          checkedPrefixes,
          prunedPrefixes,
          acceptedPrefixes,
          prunedByAction
        }),
        bestOrder: state.path.map(index => options.actions[index]?.actionIndex ?? -1),
        objectiveValue: objectiveValue(state, options.objective),
        final: state.resources,
        minHp: state.minHp,
        score: terminalScore(state.resources),
        improvementOverBaseline: {
          hp: state.resources.hp - options.baseline.final.hp,
          minHp: state.minHp - options.baseline.minHp,
          score: terminalScore(state.resources) - terminalScore(options.baseline.final)
        },
        plan,
        limitations: [
          "Best complete order is filtered by static-bfs-v0 only, not by official runtime trace.",
          "The planner is same-floor and static-map only; direct-move, fly/no, auto events, and callback timing remain unsupported.",
          "A complete static plan is a route-repair candidate, not a generated decoded route."
        ]
      };
      candidate.fullIntervalGate = fullIntervalAcceptanceFromPreMaterializationSegment({
        candidate,
        segment,
        actions: options.actions
      });
      const timingPenalty = fullIntervalTimingPenalty(candidate);
      if (Number.isFinite(timingPenalty)) {
        bestTimingPenalty = bestTimingPenalty === undefined ? timingPenalty : Math.min(bestTimingPenalty, timingPenalty);
        worstTimingPenalty = worstTimingPenalty === undefined ? timingPenalty : Math.max(worstTimingPenalty, timingPenalty);
      }
      if (candidate.fullIntervalGate.status === "rejected") {
        gateRejectedCount += 1;
      } else {
        gateAcceptedCount += 1;
      }
      if (staticRepairableImprovesObjective(candidate, options.objective)) {
        positiveObjectiveCount += 1;
        if (Number.isFinite(timingPenalty)) {
          bestPositiveTimingPenalty = bestPositiveTimingPenalty === undefined ? timingPenalty : Math.min(bestPositiveTimingPenalty, timingPenalty);
        }
        if (candidate.fullIntervalGate.status !== "rejected") {
          positiveAcceptedCount += 1;
        }
      } else {
        zeroGainOrWorseCount += 1;
      }
      if (!best || betterStaticRepairableCandidate(candidate, best, options.objective)) {
        best = candidate;
      }
      if (!timingBest || betterFullIntervalTimingCandidate(candidate, timingBest, options.objective)) {
        timingBest = candidate;
      }
      if (
        candidate.fullIntervalGate.status !== "rejected" &&
        staticRepairableImprovesObjective(candidate, options.objective) &&
        (!acceptedBest || betterStaticRepairableCandidate(candidate, acceptedBest, options.objective))
      ) {
        acceptedBest = candidate;
      }
      return;
    }

    for (let index = 0; index < options.actions.length; index += 1) {
      const bit = 1 << index;
      if ((mask & bit) !== 0) continue;
      const action = options.actions[index];
      if (!action) continue;
      const applied = applySearchAction(state, action, options.model, project, options.sideEffects);
      const resources = applied.resources;
      const failure = applied.failure ?? gateFailure(resources, action);
      if (failure) continue;
      checkedPrefixes += 1;
      const nextRoutePrefix = extendRouteRepairPrefix(project, routePrefix, applied.transitions);
      if (!nextRoutePrefix.ok) {
        prunedPrefixes += 1;
        recordStaticRoutePrefixPrune(prunedByAction, action.actionIndex, nextRoutePrefix.blockers);
        continue;
      }
      acceptedPrefixes += 1;
      visit(mask | bit, {
        resources,
        ...(applied.formulaState !== undefined ? { formulaState: applied.formulaState } : {}),
        minHp: Math.min(state.minHp, resources.hp),
        path: [...state.path, index],
        fullPermutationCount: 1
      }, nextRoutePrefix.state);
    }
  };

  visit(0, {
    resources: options.initial,
    ...(options.formulaInitial !== undefined ? { formulaState: options.formulaInitial } : {}),
    minHp: options.initial.hp,
    path: [],
    fullPermutationCount: 1
  }, {
    current: options.startPosition,
    cleared: new Set<string>()
  });

  if (!best) {
    const summary = buildStaticRepairableSearchSummary(buildStaticRepairableSearchSummaryInput({
      checkedFullOrders,
      completeFullOrders,
      gateAcceptedCount,
      gateRejectedCount,
      positiveObjectiveCount,
      positiveAcceptedCount,
      zeroGainOrWorseCount,
      bestTimingPenalty,
      worstTimingPenalty,
      bestPositiveTimingPenalty
    }));
    return {
      summary,
      best: {
      planner: "static-bfs-v0",
      checkedFullOrders,
      completeFullOrders,
      prefixPruning: buildStaticRoutePrefixPruningReport({
        checkedPrefixes,
        prunedPrefixes,
        acceptedPrefixes,
        prunedByAction
      }),
      bestOrder: [],
      objectiveValue: Number.NEGATIVE_INFINITY,
      final: options.initial,
      minHp: options.initial.hp,
      score: terminalScore(options.initial),
      improvementOverBaseline: {
        hp: options.initial.hp - options.baseline.final.hp,
        minHp: options.initial.hp - options.baseline.minHp,
        score: terminalScore(options.initial) - terminalScore(options.baseline.final)
      },
      plan: {
        planner: "static-bfs-v0",
        complete: false,
        startPosition: options.startPosition,
        endPosition: options.startPosition,
        stepCount: 0,
        interactionCount: 0,
        legs: [],
        dependencyHints: [],
        itemMapReplayAudit: emptyItemMapReplayAudit(["No feasible full-order candidate is complete under static-bfs-v0."]),
        routeActionDraft: emptyRouteRepairActionDraft(["No feasible full-order candidate is complete under static-bfs-v0."]),
        blockers: ["No feasible full-order candidate is complete under static-bfs-v0."],
        limitations: [
          "Uses static floor maps plus cells cleared earlier in this abstract segment.",
          "Does not model direct-move coalescing, fly/no handling, auto events, map damage, ambush, or official callback timing.",
          "Does not emit decoded route actions or .h5route output."
        ]
      },
      limitations: [
        "No full candidate passed both the deterministic segment model and static-bfs-v0.",
        "This does not prove no official route exists; static-bfs-v0 is a conservative same-floor audit."
      ]
      }
    };
  }

  best.checkedFullOrders = checkedFullOrders;
  best.completeFullOrders = completeFullOrders;
  best.prefixPruning = buildStaticRoutePrefixPruningReport({
    checkedPrefixes,
    prunedPrefixes,
    acceptedPrefixes,
    prunedByAction
  });
  if (acceptedBest !== undefined) {
    acceptedBest.checkedFullOrders = checkedFullOrders;
    acceptedBest.completeFullOrders = completeFullOrders;
    acceptedBest.prefixPruning = best.prefixPruning;
  }
  if (timingBest !== undefined) {
    timingBest.checkedFullOrders = checkedFullOrders;
    timingBest.completeFullOrders = completeFullOrders;
    timingBest.prefixPruning = best.prefixPruning;
  }
  return {
    best,
    summary: buildStaticRepairableSearchSummary(buildStaticRepairableSearchSummaryInput({
      checkedFullOrders,
      completeFullOrders,
      gateAcceptedCount,
      gateRejectedCount,
      positiveObjectiveCount,
      positiveAcceptedCount,
      zeroGainOrWorseCount,
      bestTimingPenalty,
      worstTimingPenalty,
      bestPositiveTimingPenalty
    })),
    ...(timingBest !== undefined ? { timingBest } : {}),
    ...(acceptedBest !== undefined ? { acceptedBest } : {})
  };
}

function extendRouteRepairPrefix(
  project: ProjectData,
  prefix: RouteRepairPrefixState,
  transitions: SegmentTransition[]
): { ok: true; state: RouteRepairPrefixState } | { ok: false; blockers: string[] } {
  let current: RuntimePreflightPosition = { ...prefix.current };
  const cleared = new Set(prefix.cleared);
  const blockers: string[] = [];
  for (const transition of transitions) {
    const interactions = routeRepairInteractionForTransition(transition, project, cleared);
    for (const interaction of interactions) {
      const leg = planRouteRepairLeg(project, current, interaction, cleared);
      if (!leg.reachable) {
        blockers.push(`Action ${interaction.actionIndex} ${interaction.label}: ${leg.blockers.join("; ")}`);
        continue;
      }
      current = leg.endPosition;
      if (interaction.clearedCell !== undefined) cleared.add(interaction.clearedCell);
    }
    if (transition.clearedCell !== undefined) cleared.add(transition.clearedCell);
  }
  return blockers.length === 0
    ? { ok: true, state: { current, cleared } }
    : { ok: false, blockers };
}

function recordStaticRoutePrefixPrune(
  prunedByAction: Map<number, { actionIndex: number; count: number; examples: string[] }>,
  actionIndex: number,
  blockers: string[]
): void {
  const existing = prunedByAction.get(actionIndex) ?? { actionIndex, count: 0, examples: [] };
  existing.count += 1;
  for (const blocker of blockers) {
    if (existing.examples.length >= 5) break;
    if (!existing.examples.includes(blocker)) existing.examples.push(blocker);
  }
  prunedByAction.set(actionIndex, existing);
}

function buildStaticRoutePrefixPruningReport(options: {
  checkedPrefixes: number;
  prunedPrefixes: number;
  acceptedPrefixes: number;
  prunedByAction: Map<number, { actionIndex: number; count: number; examples: string[] }>;
}): StaticRoutePrefixPruningReport {
  return {
    model: "static-bfs-prefix-v0",
    enabled: true,
    checkedPrefixes: options.checkedPrefixes,
    prunedPrefixes: options.prunedPrefixes,
    acceptedPrefixes: options.acceptedPrefixes,
    prunedByAction: [...options.prunedByAction.values()]
      .sort((left, right) => right.count - left.count || left.actionIndex - right.actionIndex)
      .slice(0, 12),
    limitations: [
      "Prefix pruning uses the same same-floor static-bfs-v0 assumptions as routeRepairInputs[*].plan.",
      "It prunes route-prefix-infeasible selected-action orders before full-order scoring, but it is not official runtime validation.",
      "Direct-move, fly/no, auto events, callback timing, and full preserve/interleave scoring remain separate gates."
    ]
  };
}

function betterStaticRepairableCandidate(
  candidate: StaticRepairableCandidateReport,
  existing: StaticRepairableCandidateReport,
  objective: "score" | "min-hp"
): boolean {
  if (objective === "score") {
    if (candidate.score !== existing.score) return candidate.score > existing.score;
    if (candidate.minHp !== existing.minHp) return candidate.minHp > existing.minHp;
  } else {
    if (candidate.minHp !== existing.minHp) return candidate.minHp > existing.minHp;
    if (candidate.score !== existing.score) return candidate.score > existing.score;
  }
  if (candidate.plan.stepCount !== existing.plan.stepCount) return candidate.plan.stepCount < existing.plan.stepCount;
  return candidate.bestOrder.join(",") < existing.bestOrder.join(",");
}

function betterFullIntervalTimingCandidate(
  candidate: StaticRepairableCandidateReport,
  existing: StaticRepairableCandidateReport,
  objective: "score" | "min-hp"
): boolean {
  const candidateRejected = candidate.fullIntervalGate?.status === "rejected";
  const existingRejected = existing.fullIntervalGate?.status === "rejected";
  if (candidateRejected !== existingRejected) return !candidateRejected;
  const candidatePenalty = fullIntervalTimingPenalty(candidate);
  const existingPenalty = fullIntervalTimingPenalty(existing);
  if (candidatePenalty !== existingPenalty) return candidatePenalty < existingPenalty;
  return betterStaticRepairableCandidate(candidate, existing, objective);
}

function fullIntervalTimingPenalty(candidate: StaticRepairableCandidateReport): number {
  const gate = candidate.fullIntervalGate;
  if (gate === undefined) return Number.POSITIVE_INFINITY;
  return Math.max(0, gate.battleDamageDelta ?? 0);
}

function buildStaticRepairableSearchSummaryInput(options: {
  checkedFullOrders: number;
  completeFullOrders: number;
  gateAcceptedCount: number;
  gateRejectedCount: number;
  positiveObjectiveCount: number;
  positiveAcceptedCount: number;
  zeroGainOrWorseCount: number;
  bestTimingPenalty: number | undefined;
  worstTimingPenalty: number | undefined;
  bestPositiveTimingPenalty: number | undefined;
}): Parameters<typeof buildStaticRepairableSearchSummary>[0] {
  return {
    checkedFullOrders: options.checkedFullOrders,
    completeFullOrders: options.completeFullOrders,
    gateAcceptedCount: options.gateAcceptedCount,
    gateRejectedCount: options.gateRejectedCount,
    positiveObjectiveCount: options.positiveObjectiveCount,
    positiveAcceptedCount: options.positiveAcceptedCount,
    zeroGainOrWorseCount: options.zeroGainOrWorseCount,
    ...(options.bestTimingPenalty !== undefined ? { bestTimingPenalty: options.bestTimingPenalty } : {}),
    ...(options.worstTimingPenalty !== undefined ? { worstTimingPenalty: options.worstTimingPenalty } : {}),
    ...(options.bestPositiveTimingPenalty !== undefined ? { bestPositiveTimingPenalty: options.bestPositiveTimingPenalty } : {})
  };
}

function buildStaticRepairableSearchSummary(options: {
  checkedFullOrders: number;
  completeFullOrders: number;
  gateAcceptedCount: number;
  gateRejectedCount: number;
  positiveObjectiveCount: number;
  positiveAcceptedCount: number;
  zeroGainOrWorseCount: number;
  bestTimingPenalty?: number;
  worstTimingPenalty?: number;
  bestPositiveTimingPenalty?: number;
}): StaticRepairableSearchSummary {
  return {
    model: "static-repairable-full-interval-summary-v0",
    checkedFullOrders: options.checkedFullOrders,
    completeFullOrders: options.completeFullOrders,
    gateAcceptedCount: options.gateAcceptedCount,
    gateRejectedCount: options.gateRejectedCount,
    positiveObjectiveCount: options.positiveObjectiveCount,
    positiveAcceptedCount: options.positiveAcceptedCount,
    zeroGainOrWorseCount: options.zeroGainOrWorseCount,
    ...(options.bestTimingPenalty !== undefined ? { bestTimingPenalty: options.bestTimingPenalty } : {}),
    ...(options.worstTimingPenalty !== undefined ? { worstTimingPenalty: options.worstTimingPenalty } : {}),
    ...(options.bestPositiveTimingPenalty !== undefined ? { bestPositiveTimingPenalty: options.bestPositiveTimingPenalty } : {}),
    limitations: [
      "Counts only static-bfs-v0 complete full orders inside the selected action set.",
      "The pre-materialization timing gate is a cheap full-interval risk proxy, not official runtime validation.",
      "positiveAcceptedCount is a candidate-generation signal; deterministic replay and official runtime trace are still required."
    ]
  };
}

function staticRepairableImprovesObjective(
  candidate: StaticRepairableCandidateReport,
  objective: "score" | "min-hp"
): boolean {
  return objective === "score"
    ? candidate.improvementOverBaseline.score > 0
    : candidate.improvementOverBaseline.minHp > 0;
}

function runExactDp(options: {
  initial: ResourceSummary;
  actions: SearchAction[];
  model: "baseline-delta-v0" | "formula-damage-v0";
  project?: ProjectData;
  formulaInitial?: FormulaSearchState;
  objective: "score" | "min-hp";
  sideEffects: SideEffectMode;
}): {
  states: Map<number, DpState>;
  bindingGates: GateFailure[];
} {
  const { initial, actions, model, project, formulaInitial, sideEffects } = options;
  const states = new Map<number, DpState>();
  const bindingGates: GateFailure[] = [];
  states.set(0, {
    resources: initial,
    ...(formulaInitial !== undefined ? { formulaState: formulaInitial } : {}),
    minHp: initial.hp,
    path: [],
    fullPermutationCount: 1
  });
  const fullMask = (1 << actions.length) - 1;
  for (let mask = 0; mask <= fullMask; mask += 1) {
    const state = states.get(mask);
    if (!state) continue;
    for (let index = 0; index < actions.length; index += 1) {
      const bit = 1 << index;
      if ((mask & bit) !== 0) continue;
      const action = actions[index];
      if (!action) continue;
      const applied = applySearchAction(state, action, model, project, sideEffects);
      const next = applied.resources;
      const gate = applied.failure ?? gateFailure(next, action);
      if (gate) {
        bindingGates.push({
          fromMask: mask,
          actionIndex: action.actionIndex,
          label: action.label,
          reason: gate
        });
        continue;
      }
      const nextMask = mask | bit;
      const candidate: DpState = {
        resources: next,
        ...(applied.formulaState !== undefined ? { formulaState: applied.formulaState } : {}),
        minHp: Math.min(state.minHp, next.hp),
        path: [...state.path, index],
        fullPermutationCount: state.fullPermutationCount
      };
      const existing = states.get(nextMask);
      if (!existing) {
        states.set(nextMask, candidate);
      } else {
        existing.fullPermutationCount += state.fullPermutationCount;
        if (betterState(candidate, existing, options.objective)) {
          states.set(nextMask, {
            ...candidate,
            fullPermutationCount: existing.fullPermutationCount
          });
        }
      }
    }
  }
  return {
    states,
    bindingGates: compactGateFailures(bindingGates)
  };
}

function applySearchAction(
  state: DpState,
  action: SearchAction,
  model: "baseline-delta-v0" | "formula-damage-v0",
  project: ProjectData | undefined,
  sideEffects: SideEffectMode
): { resources: ResourceSummary; formulaState?: FormulaSearchState; failure?: string; transitions: SegmentTransition[] } {
  if (model === "baseline-delta-v0") {
    const resources = applyDelta(state.resources, action.delta);
    return {
      resources,
      transitions: [baseActionTransition(action, action.delta, resources)]
    };
  }
  if (!project || !state.formulaState) {
    return { resources: state.resources, failure: "formula model is missing project or state", transitions: [] };
  }
  if (sideEffects === "strict" && action.sideEffectRisk.risk === "high") {
    return {
      resources: state.resources,
      failure: `strict side-effect mode rejects ${action.actionIndex}: ${action.sideEffectRisk.reasons.join("; ")}`,
      transitions: []
    };
  }
  const nextState = cloneFormulaState(state.formulaState);
  const actionCell = positionKey(action.floorId, action.x, action.y);
  if (nextState.clearedCells.has(actionCell)) {
    return {
      resources: state.resources,
      failure: `${action.actionIndex} targets an already cleared cell ${actionCell}`,
      transitions: []
    };
  }
  let appliedDelta = action.delta;
  let transitions: SegmentTransition[] = [];
  if (action.effectKind === "battle") {
    if (!action.enemyId) {
      return { resources: state.resources, failure: "battle action has no enemyId", transitions: [] };
    }
    const damageInfo = computeAnonStoryBattleForSearch(project, debugStateFromFormula(nextState), action.enemyId);
    if (!damageInfo) {
      return { resources: state.resources, failure: `${action.enemyId} is not battleable in formula model`, transitions: [] };
    }
    if (!damageInfo.canBattle || damageInfo.damage >= nextState.base.hp) {
      return {
        resources: state.resources,
        failure: `${action.enemyId} blocked; damage=${damageInfo.damage}, hp=${nextState.base.hp}, canBattle=${damageInfo.canBattle}`,
        transitions: []
      };
    }
    if (sideEffects === "attributed-v0") {
      const attributed = attributedBattleDelta(action, damageInfo.damage);
      if (!attributed) {
        return {
          resources: state.resources,
          failure: `attributed-v0 rejects ${action.actionIndex}: residual is not fully explained by static attribution`,
          transitions: []
        };
      }
      appliedDelta = attributed;
      const attributedApplied = attributedBattleTransitions(action, damageInfo.damage, state.resources, project, nextState.clearedCells);
      if (attributedApplied.failure) {
        return {
          resources: state.resources,
          failure: attributedApplied.failure,
          transitions: attributedApplied.transitions
        };
      }
      transitions = attributedApplied.transitions;
    } else {
      appliedDelta = {
        ...action.delta,
        hp: action.hpSideEffect - damageInfo.damage
      };
      transitions = boundaryBattleTransitions(action, damageInfo.damage, state.resources);
    }
  } else if (action.effectKind === "door") {
    const doorFailure = validateDoorAction(project, nextState, action);
    if (doorFailure) {
      return {
        resources: state.resources,
        failure: doorFailure,
        transitions: []
      };
    }
    if (sideEffects === "attributed-v0") {
      const attributed = attributedDoorDelta(action);
      if (!attributed) {
        return {
          resources: state.resources,
          failure: `attributed-v0 rejects ${action.actionIndex}: door residual is not fully explained by static attribution`,
          transitions: []
        };
      }
      appliedDelta = attributed;
      const attributedApplied = attributedDoorTransitions(action, state.resources, project, nextState.clearedCells);
      if (attributedApplied.failure) {
        return {
          resources: state.resources,
          failure: attributedApplied.failure,
          transitions: attributedApplied.transitions
        };
      }
      transitions = attributedApplied.transitions;
    } else {
      transitions = [baseActionTransition(action, appliedDelta, applyDelta(state.resources, appliedDelta), "validated-door-boundary-delta")];
    }
  } else if (action.effectKind === "itemEffect" || action.effectKind === "itemPickup") {
    const itemFailure = validateSelectedItemAction(project, action);
    if (itemFailure) {
      return {
        resources: state.resources,
        failure: itemFailure,
        transitions: []
      };
    }
    transitions = [baseActionTransition(action, appliedDelta, applyDelta(state.resources, appliedDelta), "validated-selected-item-pickup")];
  } else {
    transitions = [baseActionTransition(action, appliedDelta, applyDelta(state.resources, appliedDelta))];
  }
  nextState.base.hp += appliedDelta.hp;
  nextState.base.money += appliedDelta.money;
  nextState.base.exp += appliedDelta.exp;
  nextState.base.atk += appliedDelta.atk;
  nextState.base.def += appliedDelta.def;
  nextState.base.mdef += appliedDelta.mdef;
  nextState.items.yellowKey = (nextState.items.yellowKey ?? 0) + appliedDelta.yellowKey;
  nextState.clearedCells.add(actionCell);
  return {
    resources: resourcesFromFormulaState(nextState),
    formulaState: nextState,
    transitions: action.effectKind === "battle"
      ? transitions
      : transitions.length > 0 ? transitions : [baseActionTransition(action, appliedDelta, resourcesFromFormulaState(nextState))]
  };
}

function evaluateOrder(options: {
  initial: ResourceSummary;
  actions: SearchAction[];
  order: number[];
  model: "baseline-delta-v0" | "formula-damage-v0";
  project?: ProjectData;
  formulaInitial?: FormulaSearchState;
  sideEffects?: SideEffectMode;
}): {
  feasible: boolean;
  final: ResourceSummary;
  minHp: number;
} {
  let state: DpState = {
    resources: options.initial,
    ...(options.formulaInitial !== undefined ? { formulaState: options.formulaInitial } : {}),
    minHp: options.initial.hp,
    path: [],
    fullPermutationCount: 1
  };
  for (const index of options.order) {
    const action = options.actions[index];
    if (!action) continue;
    const applied = applySearchAction(state, action, options.model, options.project, options.sideEffects ?? "boundary");
    const current = applied.resources;
    const minHp = Math.min(state.minHp, current.hp);
    const failure = applied.failure ?? gateFailure(current, action);
    if (failure) {
      return {
        feasible: false,
        final: current,
        minHp
      };
    }
    state = {
      resources: current,
      ...(applied.formulaState !== undefined ? { formulaState: applied.formulaState } : {}),
      minHp,
      path: [...state.path, index],
      fullPermutationCount: 1
    };
  }
  return {
    feasible: true,
    final: state.resources,
    minHp: state.minHp
  };
}

function evaluateSegmentReplay(options: {
  initial: ResourceSummary;
  actions: SearchAction[];
  order: number[];
  model: "baseline-delta-v0" | "formula-damage-v0";
  project?: ProjectData;
  formulaInitial?: FormulaSearchState;
  sideEffects: SideEffectMode;
}): SegmentReplayReport {
  let state: DpState = {
    resources: options.initial,
    ...(options.formulaInitial !== undefined ? { formulaState: options.formulaInitial } : {}),
    minHp: options.initial.hp,
    path: [],
    fullPermutationCount: 1
  };
  const transitions: SegmentTransition[] = [];
  const warnings = [
    "segmentReplay is an explicit evaluator trace for the selected abstract window; it is not a movement/path verifier.",
    ...(options.sideEffects === "attributed-v0"
      ? ["attributedItem transitions come from static consumed-item attribution and still require deterministic route replay plus official runtime trace."]
      : [])
  ];
  for (const index of options.order) {
    const action = options.actions[index];
    if (!action) continue;
    const applied = applySearchAction(state, action, options.model, options.project, options.sideEffects);
    transitions.push(...applied.transitions);
    const current = applied.resources;
    const minHp = Math.min(state.minHp, current.hp);
    const failure = applied.failure ?? gateFailure(current, action);
    if (failure) {
      transitions.push({
        actionIndex: action.actionIndex,
        label: action.label,
        kind: "actionDelta",
        floorId: action.floorId,
        x: action.x,
        y: action.y,
        delta: emptyActionDelta(),
        resourcesAfter: current,
        failure
      });
      return {
        order: options.order.map(orderIndex => options.actions[orderIndex]?.actionIndex ?? -1),
        feasible: false,
        final: current,
        minHp,
        summary: segmentSummary(transitions),
        transitions,
        warnings
      };
    }
    state = {
      resources: current,
      ...(applied.formulaState !== undefined ? { formulaState: applied.formulaState } : {}),
      minHp,
      path: [...state.path, index],
      fullPermutationCount: 1
    };
  }
  return {
    order: options.order.map(index => options.actions[index]?.actionIndex ?? -1),
    feasible: true,
    final: state.resources,
    minHp: state.minHp,
    summary: segmentSummary(transitions),
    transitions,
    warnings
  };
}

function segmentSummary(transitions: SegmentTransition[]): SegmentReplayReport["summary"] {
  const transitionKinds = transitions.reduce<Record<string, number>>((counts, transition) => {
    counts[transition.kind] = (counts[transition.kind] ?? 0) + 1;
    return counts;
  }, {});
  const clearedCells = transitions
    .map(transition => transition.clearedCell)
    .filter((cell): cell is string => cell !== undefined);
  const duplicateClearedCells = [...new Set(clearedCells.filter((cell, index) => clearedCells.indexOf(cell) !== index))];
  const unvalidatedTransitions = transitions.flatMap(transition => {
    const reason = unvalidatedTransitionReason(transition);
    return reason ? [{
      actionIndex: transition.actionIndex,
      kind: transition.kind,
      ...(transition.source !== undefined ? { source: transition.source } : {}),
      reason
    }] : [];
  });
  return {
    cleanWithinSegmentModel: duplicateClearedCells.length === 0 && unvalidatedTransitions.length === 0,
    transitionKinds,
    clearedCellCount: clearedCells.length,
    duplicateClearedCells,
    residualBoundaryCount: transitions.filter(transition => transition.kind === "residualBoundary").length,
    failureCount: transitions.filter(transition => transition.failure !== undefined).length,
    unvalidatedTransitionCount: unvalidatedTransitions.length,
    unvalidatedTransitions
  };
}

function buildRuntimePreflight(
  segmentReplay: SearchWindowReport["segmentReplay"],
  prefixActionIndex: number,
  startPosition: RuntimePreflightPosition,
  actions: SearchAction[],
  project: ProjectData | undefined
): RuntimePreflightReport {
  const segments: Array<{
    name: "best" | "bestMinHp" | "checkedOrder" | "staticRepairableBest" | "staticRepairableTimingBest";
    segment: SegmentReplayReport;
  }> = [
    { name: "best", segment: segmentReplay.best },
    { name: "bestMinHp", segment: segmentReplay.bestMinHp }
  ];
  if (segmentReplay.checkedOrder !== undefined) {
    segments.push({ name: "checkedOrder", segment: segmentReplay.checkedOrder });
  }
  if (segmentReplay.staticRepairableBest !== undefined) {
    segments.push({ name: "staticRepairableBest", segment: segmentReplay.staticRepairableBest });
  }
  if (segmentReplay.staticRepairableTimingBest !== undefined) {
    segments.push({ name: "staticRepairableTimingBest", segment: segmentReplay.staticRepairableTimingBest });
  }
  const candidates: RuntimePreflightReport["cleanCandidates"] = segments.map(({ name, segment }) => ({
    name,
    order: segment.order,
    final: segment.final,
    minHp: segment.minHp,
    cleanWithinSegmentModel: segment.summary.cleanWithinSegmentModel
  }));
  const routeRepairInputs = segments
    .filter(({ segment }) => segment.summary.cleanWithinSegmentModel)
    .map(({ name, segment }) => {
      const interactions = routeRepairInteractionsForSegment(segment, project);
      return {
        name,
        order: segment.order,
        startPosition,
        interactions,
        plan: buildRouteRepairPlan(startPosition, interactions, project),
        clearedCells: segment.transitions
          .map(transition => transition.clearedCell)
          .filter((cell): cell is string => cell !== undefined)
      };
    });
  const firstAction = Math.min(...actions.map(action => action.actionIndex));
  const lastAction = Math.max(...actions.map(action => action.actionIndex));
  const hasCleanCandidate = candidates.some(candidate => candidate.cleanWithinSegmentModel);
  const incompleteRepairPlans = routeRepairInputs
    .filter(input => !input.plan.complete)
    .map(input => `${input.name}: ${input.plan.blockers.length} static BFS blocker(s)`);
  return {
    routeGenerationReady: false,
    officialRuntimeTraceReady: false,
    cleanCandidates: candidates.filter(candidate => candidate.cleanWithinSegmentModel),
    routeRepairInputs,
    suggestedTraceRange: {
      startAction: firstAction,
      endAction: lastAction,
      checkpointBeforeAction: prefixActionIndex
    },
    blockers: [
      ...(hasCleanCandidate ? [] : ["No candidate is clean within the current segment model."]),
      ...(incompleteRepairPlans.length > 0
        ? [`Static route-repair BFS is incomplete for clean candidates: ${incompleteRepairPlans.join("; ")}.`]
        : []),
      "No modified decoded route or .h5route has been generated for the candidate order.",
      "Path, direction, blocked-move, direct-move, and fly/no repair are not implemented for reordered segments.",
      "Official runtime-trace can only validate a concrete replay route, not this abstract action order report."
    ],
    nextSteps: [
      "Use a clean segment candidate as input to a route-segment path/direction repair pass.",
      "Splice the repaired segment into a decoded route while preserving fixed shop/equipment/event-input order.",
      "Run deterministic replay on the spliced route, then official runtime-trace over the suggested action range."
    ]
  };
}

function routeRepairInteractionsForSegment(
  segment: SegmentReplayReport,
  project: ProjectData | undefined
): RouteRepairInteraction[] {
  const cleared = new Set<string>();
  const interactions: RouteRepairInteraction[] = [];
  for (const transition of segment.transitions) {
    interactions.push(...routeRepairInteractionForTransition(transition, project, cleared));
    if (transition.clearedCell !== undefined) cleared.add(transition.clearedCell);
  }
  return interactions;
}

function routeRepairInteractionForTransition(
  transition: SegmentTransition,
  project: ProjectData | undefined,
  cleared: Set<string>
): RouteRepairInteraction[] {
  if (transition.kind === "battle") {
    return [{
      actionIndex: transition.actionIndex,
      label: transition.label,
      kind: "battle",
      floorId: transition.floorId,
      x: transition.x,
      y: transition.y,
      trigger: "blocked-front-tile",
      ...(transition.source !== undefined ? { source: transition.source } : {}),
      approachOptions: blockedFrontTileApproaches(project, transition, cleared),
      ...(transition.enemyId !== undefined ? { enemyId: transition.enemyId } : {}),
      ...(transition.clearedCell !== undefined ? { clearedCell: transition.clearedCell } : {})
    }];
  }
  if (transition.kind === "door") {
    return [{
      actionIndex: transition.actionIndex,
      label: transition.label,
      kind: "door",
      floorId: transition.floorId,
      x: transition.x,
      y: transition.y,
      trigger: "blocked-front-tile",
      ...(transition.source !== undefined ? { source: transition.source } : {}),
      approachOptions: blockedFrontTileApproaches(project, transition, cleared),
      ...(transition.itemId !== undefined ? { itemId: transition.itemId } : {}),
      ...(transition.doorId !== undefined ? { doorId: transition.doorId } : {}),
      ...(transition.clearedCell !== undefined ? { clearedCell: transition.clearedCell } : {})
    }];
  }
  if (transition.kind === "itemEffect" || transition.kind === "itemPickup" || transition.kind === "attributedItem") {
    return [{
      actionIndex: transition.actionIndex,
      label: transition.label,
      kind: "item",
      floorId: transition.floorId,
      x: transition.x,
      y: transition.y,
      trigger: transition.kind === "attributedItem" ? "auto-attributed-pickup" : "enter-cell",
      ...(transition.source !== undefined ? { source: transition.source } : {}),
      ...(transition.itemId !== undefined ? { itemId: transition.itemId } : {}),
      ...(transition.clearedCell !== undefined ? { clearedCell: transition.clearedCell } : {})
    }];
  }
  return [];
}

function blockedFrontTileApproaches(
  project: ProjectData | undefined,
  transition: SegmentTransition,
  cleared: Set<string>
): RouteRepairApproach[] {
  return blockedFrontTileApproachesForTarget(project, transition.floorId, transition.x, transition.y, cleared);
}

function blockedFrontTileApproachesForTarget(
  project: ProjectData | undefined,
  floorId: string,
  x: number,
  y: number,
  cleared: Set<string>
): RouteRepairApproach[] {
  const candidates: Array<{ x: number; y: number; direction: RouteRepairApproach["direction"] }> = [
    { x, y: y + 1, direction: "up" },
    { x, y: y - 1, direction: "down" },
    { x: x + 1, y, direction: "left" },
    { x: x - 1, y, direction: "right" }
  ];
  return candidates.map(candidate => {
    const checked = project
      ? repairPassabilityAt(project, floorId, candidate.x, candidate.y, cleared)
      : { passable: false, reason: "project unavailable" };
    return {
      floorId,
      x: candidate.x,
      y: candidate.y,
      direction: candidate.direction,
      passable: checked.passable,
      reason: checked.reason
    };
  });
}

function repairPassabilityAt(
  project: ProjectData,
  floorId: string,
  x: number,
  y: number,
  cleared: Set<string>
): { passable: boolean; reason: string } {
  const floor = project.floors[floorId];
  const row = floor?.map[y];
  if (!floor || !row || x < 0 || x >= row.length) return { passable: false, reason: "out-of-bounds" };
  const cell = positionKey(floorId, x, y);
  if (cleared.has(cell)) return { passable: true, reason: "cleared-in-segment" };
  const tileNo = row[x] ?? 0;
  if (tileNo === 0) return { passable: true, reason: "empty" };
  const entry = project.maps[String(tileNo)];
  if (!entry) return { passable: false, reason: `unknown-tile:${tileNo}` };
  if (entry.cls === "items") return { passable: true, reason: `item:${entry.id ?? tileNo}` };
  if (entry.canPass === true) return { passable: true, reason: `canPass:${entry.id ?? tileNo}` };
  return { passable: false, reason: `${entry.cls ?? "tile"}:${entry.id ?? tileNo}` };
}

function tileAtForRepair(
  project: ProjectData,
  floorId: string,
  x: number,
  y: number
): { tileNo: number; entry?: ProjectData["maps"][string] } {
  const floor = project.floors[floorId];
  const row = floor?.map[y];
  const tileNo = floor && row && x >= 0 && x < row.length ? row[x] ?? 0 : Number.NaN;
  return {
    tileNo,
    ...(Number.isFinite(tileNo) && project.maps[String(tileNo)] !== undefined
      ? { entry: project.maps[String(tileNo)] }
      : {})
  };
}

function isChangeFloorCell(project: ProjectData, floorId: string, x: number, y: number): boolean {
  const floor = project.floors[floorId] as ProjectData["floors"][string] & {
    changeFloor?: Record<string, unknown>;
  };
  return floor?.changeFloor?.[`${x},${y}`] !== undefined;
}

function buildRouteRepairPlan(
  startPosition: RuntimePreflightPosition,
  interactions: RouteRepairInteraction[],
  project: ProjectData | undefined
): RouteRepairPlan {
  const limitations = [
    "Uses static floor maps plus cells cleared earlier in this abstract segment.",
    "Does not model direct-move coalescing, fly/no handling, auto events, map damage, ambush, or official callback timing.",
    "Does not emit decoded route actions or .h5route output."
  ];
  if (!project) {
    const blockers = ["Project data is unavailable; static BFS cannot run."];
    return {
      planner: "static-bfs-v0",
      complete: false,
      startPosition,
      endPosition: startPosition,
      stepCount: 0,
      interactionCount: interactions.length,
      legs: [],
      dependencyHints: [],
      itemMapReplayAudit: emptyItemMapReplayAudit(["Project data is unavailable; deterministic item/map replay audit cannot run."]),
      routeActionDraft: emptyRouteRepairActionDraft(["Project data is unavailable; static BFS cannot run."]),
      blockers,
      limitations
    };
  }

  let current: RuntimePreflightPosition = { ...startPosition };
  const cleared = new Set<string>();
  const legs: RouteRepairLeg[] = [];
  const clearedBeforeLegs: Set<string>[] = [];
  const blockers: string[] = [];
  for (const interaction of interactions) {
    clearedBeforeLegs.push(new Set(cleared));
    const leg = planRouteRepairLeg(project, current, interaction, cleared);
    legs.push(leg);
    if (!leg.reachable) {
      blockers.push(`Action ${interaction.actionIndex} ${interaction.label}: ${leg.blockers.join("; ")}`);
    }
    current = leg.endPosition;
    if (interaction.clearedCell !== undefined) cleared.add(interaction.clearedCell);
  }
  const itemMapReplayAudit = auditItemMapReplay(project, interactions, legs);
  const dependencyHints = buildRouteRepairDependencyHints(project, interactions, legs, clearedBeforeLegs);

  return {
    planner: "static-bfs-v0",
    complete: blockers.length === 0,
    startPosition,
    endPosition: current,
    stepCount: legs.reduce((total, leg) => total + leg.stepCount, 0),
    interactionCount: interactions.length,
    legs,
    dependencyHints,
    itemMapReplayAudit,
    routeActionDraft: buildRouteRepairActionDraft(legs, blockers, itemMapReplayAudit),
    blockers,
    limitations
  };
}

function buildRouteRepairDependencyHints(
  project: ProjectData,
  interactions: RouteRepairInteraction[],
  legs: RouteRepairLeg[],
  clearedBeforeLegs: Set<string>[]
): RouteRepairDependencyHint[] {
  const predecessorActions = groupPredecessorClearedCells(interactions);
  const hints: RouteRepairDependencyHint[] = [];
  for (let index = 0; index < legs.length; index += 1) {
    const leg = legs[index];
    const interaction = interactions[index];
    if (!leg || !interaction || leg.reachable) continue;

    const baseCleared = clearedBeforeLegs[index] ?? new Set<string>();
    const candidates = predecessorActions
      .filter(candidate => candidate.actionIndex < interaction.actionIndex)
      .map(candidate => ({
        ...candidate,
        clearedCells: candidate.clearedCells.filter(cell => !baseCleared.has(cell))
      }))
      .filter(candidate => candidate.clearedCells.length > 0);

    const minimalUnlockingActionSets = findMinimalUnlockingActionSets(project, leg.endPosition, interaction, baseCleared, candidates);
    hints.push({
      model: "selected-cleared-cell-unlock-v0",
      blockedActionIndex: interaction.actionIndex,
      blockedLabel: interaction.label,
      trigger: interaction.trigger,
      target: {
        floorId: interaction.floorId,
        x: interaction.x,
        y: interaction.y
      },
      blockerReasons: leg.blockers,
      candidatePredecessorActions: candidates,
      minimalUnlockingActionSets,
      notes: [
        "Hints only test cells cleared by lower actionIndex selected interactions in the same abstract window.",
        "A non-empty unlocking set is a dependency/pruning signal, not a route acceptance proof.",
        "Official runtime trace is still required after deterministic route materialization."
      ]
    });
  }
  return hints;
}

function groupPredecessorClearedCells(
  interactions: RouteRepairInteraction[]
): Array<{ actionIndex: number; label: string; clearedCells: string[] }> {
  const byAction = new Map<number, { actionIndex: number; label: string; clearedCells: string[] }>();
  for (const interaction of interactions) {
    if (interaction.clearedCell === undefined) continue;
    const existing = byAction.get(interaction.actionIndex);
    if (existing) {
      if (!existing.clearedCells.includes(interaction.clearedCell)) existing.clearedCells.push(interaction.clearedCell);
    } else {
      byAction.set(interaction.actionIndex, {
        actionIndex: interaction.actionIndex,
        label: interaction.label,
        clearedCells: [interaction.clearedCell]
      });
    }
  }
  return [...byAction.values()].sort((left, right) => left.actionIndex - right.actionIndex);
}

function findMinimalUnlockingActionSets(
  project: ProjectData,
  start: RuntimePreflightPosition,
  blockedInteraction: RouteRepairInteraction,
  baseCleared: Set<string>,
  candidates: Array<{ actionIndex: number; label: string; clearedCells: string[] }>
): RouteRepairDependencyHint["minimalUnlockingActionSets"] {
  const maxSetSize = Math.min(3, candidates.length);
  for (let size = 1; size <= maxSetSize; size += 1) {
    const unlocked: RouteRepairDependencyHint["minimalUnlockingActionSets"] = [];
    for (const candidateSet of combinations(candidates, size)) {
      const cleared = new Set(baseCleared);
      for (const candidate of candidateSet) {
        for (const cell of candidate.clearedCells) cleared.add(cell);
      }
      const interaction = refreshInteractionApproaches(project, blockedInteraction, cleared);
      const leg = planRouteRepairLeg(project, start, interaction, cleared);
      if (!leg.reachable) continue;
      unlocked.push({
        actionIndices: candidateSet.map(candidate => candidate.actionIndex),
        clearedCells: candidateSet.flatMap(candidate => candidate.clearedCells),
        resultingStepCount: leg.stepCount,
        ...(leg.chosenApproach !== undefined ? { chosenApproach: leg.chosenApproach } : {})
      });
      if (unlocked.length >= 8) break;
    }
    if (unlocked.length > 0) return unlocked;
  }
  return [];
}

function refreshInteractionApproaches(
  project: ProjectData,
  interaction: RouteRepairInteraction,
  cleared: Set<string>
): RouteRepairInteraction {
  if (interaction.trigger !== "blocked-front-tile") return interaction;
  return {
    ...interaction,
    approachOptions: blockedFrontTileApproachesForTarget(project, interaction.floorId, interaction.x, interaction.y, cleared)
  };
}

function combinations<T>(items: T[], size: number): T[][] {
  if (size <= 0) return [[]];
  if (size > items.length) return [];
  const result: T[][] = [];
  const visit = (startIndex: number, picked: T[]): void => {
    if (picked.length === size) {
      result.push([...picked]);
      return;
    }
    for (let index = startIndex; index <= items.length - (size - picked.length); index += 1) {
      const item = items[index];
      if (item === undefined) continue;
      picked.push(item);
      visit(index + 1, picked);
      picked.pop();
    }
  };
  visit(0, []);
  return result;
}

function planRouteRepairLeg(
  project: ProjectData,
  start: RuntimePreflightPosition,
  interaction: RouteRepairInteraction,
  cleared: Set<string>
): RouteRepairLeg {
  if (start.floorId !== interaction.floorId) {
    return unreachableRepairLeg(start, interaction, [
      `floor transition is unsupported in static-bfs-v0: ${start.floorId} -> ${interaction.floorId}`
    ]);
  }

  const target = { floorId: interaction.floorId, x: interaction.x, y: interaction.y };
  if (interaction.trigger === "blocked-front-tile") {
    const approachOptions = interaction.approachOptions?.filter(approach => approach.passable) ?? [];
    const candidates = approachOptions
      .map(approach => ({ approach, path: bfsPath(project, start, approach, cleared) }))
      .filter(candidate => candidate.path !== undefined)
      .sort((left, right) => {
        const lengthDelta = (left.path?.length ?? Number.POSITIVE_INFINITY) - (right.path?.length ?? Number.POSITIVE_INFINITY);
        if (lengthDelta !== 0) return lengthDelta;
        return repairApproachRiskScore(left.approach) - repairApproachRiskScore(right.approach);
      });
    const chosen = candidates[0];
    if (!chosen || !chosen.path) {
      return unreachableRepairLeg(start, interaction, [
        approachOptions.length === 0
          ? "no statically passable adjacent approach option"
          : "no static BFS path to any passable adjacent approach option"
      ]);
    }
    const risks = repairApproachRisks(chosen.approach);
    return {
      actionIndex: interaction.actionIndex,
      label: interaction.label,
      kind: interaction.kind,
      trigger: interaction.trigger,
      target,
      chosenApproach: chosen.approach,
      path: chosen.path,
      stepCount: chosen.path.length,
      endPosition: {
        floorId: interaction.floorId,
        x: chosen.approach.x,
        y: chosen.approach.y,
        direction: chosen.approach.direction
      },
      reachable: true,
      blockers: [],
      risks
    };
  }

  const destination: RouteRepairApproach = {
    floorId: interaction.floorId,
    x: interaction.x,
    y: interaction.y,
    direction: normalizeRouteRepairDirection(start.direction),
    passable: true,
    reason: interaction.trigger === "auto-attributed-pickup" ? "abstract-attributed-item-target" : "selected-item-target"
  };
  const path = bfsPath(project, start, destination, cleared);
  if (!path) {
    return unreachableRepairLeg(start, interaction, ["no static BFS path to item target"]);
  }
  const lastStep = path.length > 0 ? path[path.length - 1] : undefined;
  const endDirection = lastStep?.direction ?? normalizeRouteRepairDirection(start.direction);
  return {
    actionIndex: interaction.actionIndex,
    label: interaction.label,
    kind: interaction.kind,
    trigger: interaction.trigger,
    target,
    path,
    stepCount: path.length,
    endPosition: {
      floorId: interaction.floorId,
      x: interaction.x,
      y: interaction.y,
      direction: endDirection
    },
    reachable: true,
    blockers: [],
    risks: interaction.trigger === "auto-attributed-pickup"
      ? ["auto-attributed pickup still needs deterministic map/event replay justification"]
      : []
  };
}

function unreachableRepairLeg(
  start: RuntimePreflightPosition,
  interaction: RouteRepairInteraction,
  blockers: string[]
): RouteRepairLeg {
  return {
    actionIndex: interaction.actionIndex,
    label: interaction.label,
    kind: interaction.kind,
    trigger: interaction.trigger,
    target: {
      floorId: interaction.floorId,
      x: interaction.x,
      y: interaction.y
    },
    path: [],
    stepCount: 0,
    endPosition: start,
    reachable: false,
    blockers,
    risks: []
  };
}

function auditItemMapReplay(
  project: ProjectData,
  interactions: RouteRepairInteraction[],
  legs: RouteRepairLeg[]
): ItemMapReplayAudit {
  const seenClearedCells = new Set<string>();
  const checks = interactions.flatMap((interaction, index): ItemMapReplayAudit["checks"] => {
    if (interaction.trigger !== "auto-attributed-pickup") return [];
    const leg = legs[index];
    const tile = rawProjectTileAt(project, interaction.floorId, interaction.x, interaction.y);
    const clearedCell = interaction.clearedCell;
    const duplicateClearedCell = clearedCell !== undefined && seenClearedCells.has(clearedCell);
    if (clearedCell !== undefined) seenClearedCells.add(clearedCell);
    const staticTileMatches = tile?.cls === "items" && tile.id === interaction.itemId;
    const blockers = [
      ...(leg?.reachable === true ? [] : ["route repair leg is not reachable"]),
      ...(staticTileMatches ? [] : [`static item tile mismatch: expected ${interaction.itemId ?? "unknown"}, got ${tile?.id ?? "none"}`]),
      ...(clearedCell === positionKey(interaction.floorId, interaction.x, interaction.y)
        ? []
        : [`clearedCell mismatch: expected ${positionKey(interaction.floorId, interaction.x, interaction.y)}, got ${clearedCell ?? "none"}`]),
      ...(duplicateClearedCell ? [`duplicate clearedCell ${clearedCell}`] : [])
    ];
    return [{
      actionIndex: interaction.actionIndex,
      label: interaction.label,
      floorId: interaction.floorId,
      x: interaction.x,
      y: interaction.y,
      ...(interaction.itemId !== undefined ? { itemId: interaction.itemId } : {}),
      ...(clearedCell !== undefined ? { clearedCell } : {}),
      reachable: leg?.reachable === true,
      staticTileMatches,
      duplicateClearedCell,
      ...(interaction.source !== undefined ? { source: interaction.source } : {}),
      blockers
    }];
  });
  return {
    model: "deterministic-item-map-replay-v0",
    autoAttributedPickupCount: checks.length,
    reachablePickupCount: checks.filter(check => check.reachable).length,
    validatedStaticItemCount: checks.filter(check => check.staticTileMatches).length,
    duplicateClearedCellCount: checks.filter(check => check.duplicateClearedCell).length,
    blockedCount: checks.filter(check => check.blockers.length > 0).length,
    checks,
    acceptance: "deterministic-report-only",
    limitations: [
      "Validates auto-attributed pickup targets against static item tiles, route-repair reachability, and cleared-cell uniqueness.",
      "Does not execute full H5Mota item pickup callbacks, auto events, map damage, or official runtime timing.",
      "Passing this audit removes the abstract item/map blocker for report-level route repair only; official runtime trace is still required."
    ]
  };
}

function emptyItemMapReplayAudit(limitations: string[]): ItemMapReplayAudit {
  return {
    model: "deterministic-item-map-replay-v0",
    autoAttributedPickupCount: 0,
    reachablePickupCount: 0,
    validatedStaticItemCount: 0,
    duplicateClearedCellCount: 0,
    blockedCount: 0,
    checks: [],
    acceptance: "deterministic-report-only",
    limitations
  };
}

function buildRouteRepairActionDraft(
  legs: RouteRepairLeg[],
  planBlockers: string[],
  itemMapReplayAudit: ItemMapReplayAudit
): RouteRepairActionDraft {
  const legActions = legs.map(leg => {
    const movementActions = leg.path.map(step => step.direction);
    const notes: string[] = [...leg.risks];
    let triggerAction: string | undefined;
    if (leg.trigger === "blocked-front-tile" && leg.chosenApproach) {
      triggerAction = leg.chosenApproach.direction;
      notes.push("blocked-front trigger is represented as one cardinal direction action into the target tile");
    } else if (leg.trigger === "auto-attributed-pickup") {
      notes.push("auto-attributed pickup action is only a draft path to the item cell; deterministic map/event replay must justify it");
    }
    const actions = triggerAction !== undefined ? [...movementActions, triggerAction] : movementActions;
    return {
      actionIndex: leg.actionIndex,
      label: leg.label,
      trigger: leg.trigger,
      actions,
      ...(triggerAction !== undefined ? { triggerAction } : {}),
      notes
    };
  });
  const actions = legActions.flatMap(leg => leg.actions);
  const warnings = [
    "Draft actions are cardinal movement/trigger actions only; they are not a decoded-route splice.",
    "The draft does not coalesce direct moves, preserve original direction-only quirks, or run official callback timing.",
    "Use deterministic replay and official runtime-trace before accepting any generated route."
  ];
  const hasAutoAttributedPickup = legs.some(leg => leg.trigger === "auto-attributed-pickup");
  const blockers = [
    ...planBlockers,
    ...(hasAutoAttributedPickup && itemMapReplayAudit.blockedCount > 0
      ? ["Auto-attributed pickups remain abstract and must be replaced by deterministic item/map replay before route emission."]
      : [])
  ];
  return {
    generator: "static-bfs-actions-v0",
    readyForDecodedRouteSplice: false,
    actions,
    actionCount: actions.length,
    legActions,
    blockers,
    warnings
  };
}

function emptyRouteRepairActionDraft(blockers: string[]): RouteRepairActionDraft {
  return {
    generator: "static-bfs-actions-v0",
    readyForDecodedRouteSplice: false,
    actions: [],
    actionCount: 0,
    legActions: [],
    blockers,
    warnings: [
      "No route action draft is available for this incomplete static repair plan."
    ]
  };
}

function bfsPath(
  project: ProjectData,
  start: RuntimePreflightPosition,
  destination: RouteRepairApproach,
  cleared: Set<string>
): RouteRepairLeg["path"] | undefined {
  if (start.floorId !== destination.floorId) return undefined;
  if (start.x === destination.x && start.y === destination.y) return [];
  const queue: Array<{ x: number; y: number }> = [{ x: start.x, y: start.y }];
  const visited = new Set<string>([`${start.x},${start.y}`]);
  const parent = new Map<string, { previous: string; direction: RouteRepairApproach["direction"] }>();
  const directions: Array<{ direction: RouteRepairApproach["direction"]; dx: number; dy: number }> = [
    { direction: "up", dx: 0, dy: -1 },
    { direction: "down", dx: 0, dy: 1 },
    { direction: "left", dx: -1, dy: 0 },
    { direction: "right", dx: 1, dy: 0 }
  ];

  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) break;
    for (const move of directions) {
      const next = { x: current.x + move.dx, y: current.y + move.dy };
      const key = `${next.x},${next.y}`;
      if (visited.has(key)) continue;
      const isDestination = next.x === destination.x && next.y === destination.y;
      const passability = isDestination
        ? { passable: destination.passable, reason: destination.reason }
        : repairPassabilityAt(project, start.floorId, next.x, next.y, cleared);
      if (!passability.passable) continue;
      visited.add(key);
      parent.set(key, { previous: `${current.x},${current.y}`, direction: move.direction });
      if (isDestination) return reconstructBfsPath(parent, key);
      queue.push(next);
    }
  }
  return undefined;
}

function reconstructBfsPath(
  parent: Map<string, { previous: string; direction: RouteRepairApproach["direction"] }>,
  endKey: string
): RouteRepairLeg["path"] {
  const reversed: RouteRepairLeg["path"] = [];
  let key = endKey;
  while (parent.has(key)) {
    const step = parent.get(key);
    if (!step) break;
    const [xText, yText] = key.split(",");
    const x = Number.parseInt(xText ?? "0", 10);
    const y = Number.parseInt(yText ?? "0", 10);
    reversed.push({ x, y, direction: step.direction });
    key = step.previous;
  }
  return reversed.reverse();
}

function repairApproachRiskScore(approach: RouteRepairApproach): number {
  if (approach.reason === "empty" || approach.reason === "cleared-in-segment") return 0;
  if (approach.reason.startsWith("item:")) return 1;
  if (approach.reason.startsWith("canPass:")) return 2;
  return 3;
}

function repairApproachRisks(approach: RouteRepairApproach): string[] {
  if (approach.reason.startsWith("item:")) {
    return [`chosen approach cell contains ${approach.reason}; entering it may pick up an item before the target trigger`];
  }
  if (approach.reason.startsWith("canPass:")) {
    return [`chosen approach cell uses ${approach.reason}; static passability may miss trigger side effects`];
  }
  return [];
}

function normalizeRouteRepairDirection(direction: string): RouteRepairApproach["direction"] {
  if (direction === "up" || direction === "down" || direction === "left" || direction === "right") {
    return direction;
  }
  return "down";
}

function unvalidatedTransitionReason(transition: SegmentTransition): string | undefined {
  if (transition.failure !== undefined) return "transition records a failure";
  if (transition.kind === "residualBoundary") return "residual replay-boundary delta is still fused";
  if (transition.kind === "attributedItem" && transition.source !== "validated-static-item-pickup") {
    return "attributed item pickup was not statically tile-validated";
  }
  if (transition.kind === "door" && transition.source !== "validated-door-open" && transition.source !== "validated-door-boundary-delta") {
    return "door was not statically tile/key validated";
  }
  if ((transition.kind === "itemEffect" || transition.kind === "itemPickup")
    && transition.source !== "validated-selected-item-pickup") {
    return "selected item action was not statically tile-validated";
  }
  if (transition.kind === "actionDelta") return "generic action delta has no typed validation";
  return undefined;
}

function resourcesFromPrefix(state: {
  base: Record<string, number>;
  keyItems: Record<string, number>;
}): ResourceSummary {
  return {
    hp: state.base.hp ?? 0,
    money: state.base.money ?? 0,
    exp: state.base.exp ?? 0,
    atk: state.base.atk ?? 0,
    def: state.base.def ?? 0,
    mdef: state.base.mdef ?? 0,
    yellowKey: state.keyItems.yellowKey ?? 0
  };
}

function applyDelta(resources: ResourceSummary, delta: SearchAction["delta"]): ResourceSummary {
  return {
    hp: resources.hp + delta.hp,
    money: resources.money + delta.money,
    exp: resources.exp + delta.exp,
    atk: resources.atk + delta.atk,
    def: resources.def + delta.def,
    mdef: resources.mdef + delta.mdef,
    yellowKey: resources.yellowKey + delta.yellowKey
  };
}

function baseActionTransition(
  action: SearchAction,
  delta: ActionDelta,
  resourcesAfter: ResourceSummary,
  source?: string
): SegmentTransition {
  const kind = action.effectKind === "door" || action.effectKind === "itemEffect" || action.effectKind === "itemPickup"
    ? action.effectKind
    : "actionDelta";
  return {
    actionIndex: action.actionIndex,
    label: action.label,
    kind,
    floorId: action.floorId,
    x: action.x,
    y: action.y,
    delta,
    resourcesAfter,
    clearedCell: positionKey(action.floorId, action.x, action.y),
    ...(action.enemyId !== undefined ? { enemyId: action.enemyId } : {}),
    ...(action.itemId !== undefined ? { itemId: action.itemId } : {}),
    ...(action.doorId !== undefined ? { doorId: action.doorId } : {}),
    ...(source !== undefined ? { source } : {})
  };
}

function boundaryBattleTransitions(action: SearchAction, damage: number, initial: ResourceSummary): SegmentTransition[] {
  const visible = {
    ...action.visibleDelta,
    hp: -damage
  };
  const visibleAfter = applyDelta(initial, visible);
  const transitions: SegmentTransition[] = [
    {
      actionIndex: action.actionIndex,
      label: action.label,
      kind: "battle",
      floorId: action.floorId,
      x: action.x,
      y: action.y,
      delta: visible,
      resourcesAfter: visibleAfter,
      clearedCell: positionKey(action.floorId, action.x, action.y),
      ...(action.enemyId !== undefined ? { enemyId: action.enemyId } : {})
    }
  ];
  if (!deltaEquals(action.residualBoundaryDelta, emptyActionDelta())) {
    transitions.push({
      actionIndex: action.actionIndex,
      label: action.label,
      kind: "residualBoundary",
      floorId: action.floorId,
      x: action.x,
      y: action.y,
      delta: action.residualBoundaryDelta,
      resourcesAfter: applyDelta(visibleAfter, action.residualBoundaryDelta),
      source: "replay-boundary"
    });
  }
  return transitions;
}

function validateDoorAction(project: ProjectData, state: FormulaSearchState, action: SearchAction): string | undefined {
  const doorId = action.doorId;
  if (!doorId) return `${action.actionIndex} door action is missing doorId`;
  const tile = rawProjectTileAt(project, action.floorId, action.x, action.y);
  if (tile?.id !== doorId) {
    return `${action.actionIndex} expected ${doorId} at ${action.floorId}:${action.x},${action.y}, got ${tile?.id ?? "none"}`;
  }
  const key = doorKeyFor(doorId);
  if (!key) return `${action.actionIndex} unsupported door ${doorId}`;
  const current = state.items[key] ?? 0;
  if (current <= 0) {
    return `${action.actionIndex} cannot open ${doorId}; ${key}=${current}`;
  }
  return undefined;
}

function validateSelectedItemAction(project: ProjectData, action: SearchAction): string | undefined {
  const itemId = action.itemId;
  if (!itemId) return `${action.actionIndex} ${action.effectKind} action is missing itemId`;
  const tile = rawProjectTileAt(project, action.floorId, action.x, action.y);
  if (tile?.cls !== "items" || tile.id !== itemId) {
    return `${action.actionIndex} expected item ${itemId} at ${action.floorId}:${action.x},${action.y}, got ${tile?.id ?? "none"}`;
  }
  return undefined;
}

function attributedDoorTransitions(
  action: SearchAction,
  initial: ResourceSummary,
  project: ProjectData,
  clearedCells: Set<string>
): { transitions: SegmentTransition[]; failure?: string } {
  let resources = applyDelta(initial, action.visibleDelta);
  const transitions: SegmentTransition[] = [
    {
      actionIndex: action.actionIndex,
      label: action.label,
      kind: "door",
      floorId: action.floorId,
      x: action.x,
      y: action.y,
      delta: action.visibleDelta,
      resourcesAfter: resources,
      clearedCell: positionKey(action.floorId, action.x, action.y),
      ...(action.itemId !== undefined ? { itemId: action.itemId } : {}),
      ...(action.doorId !== undefined ? { doorId: action.doorId } : {}),
      source: "validated-door-open"
    }
  ];
  const picked = applyAttributedItemTransitions(action, resources, project, clearedCells);
  transitions.push(...picked.transitions);
  if (picked.failure) return { transitions, failure: picked.failure };
  resources = picked.resources;
  return { transitions };
}

function attributedBattleTransitions(
  action: SearchAction,
  damage: number,
  initial: ResourceSummary,
  project: ProjectData,
  clearedCells: Set<string>
): { transitions: SegmentTransition[]; failure?: string } {
  const visible = {
    ...action.visibleDelta,
    hp: -damage
  };
  let resources = applyDelta(initial, visible);
  const transitions: SegmentTransition[] = [
    {
      actionIndex: action.actionIndex,
      label: action.label,
      kind: "battle",
      floorId: action.floorId,
      x: action.x,
      y: action.y,
      delta: visible,
      resourcesAfter: resources,
      clearedCell: positionKey(action.floorId, action.x, action.y),
      ...(action.enemyId !== undefined ? { enemyId: action.enemyId } : {})
    }
  ];
  const picked = applyAttributedItemTransitions(action, resources, project, clearedCells);
  transitions.push(...picked.transitions);
  if (picked.failure) return { transitions, failure: picked.failure };
  return { transitions };
}

function applyAttributedItemTransitions(
  action: SearchAction,
  initial: ResourceSummary,
  project: ProjectData,
  clearedCells: Set<string>
): { resources: ResourceSummary; transitions: SegmentTransition[]; failure?: string } {
  let resources = initial;
  const transitions: SegmentTransition[] = [];
  for (const item of action.sideEffectAttribution?.autoGemCandidateItems ?? []) {
    const itemCell = positionKey(item.floorId, item.x, item.y);
    if (clearedCells.has(itemCell)) {
      return {
        resources,
        transitions,
        failure: `${action.actionIndex} attributed item ${item.itemId} targets already cleared cell ${itemCell}`
      };
    }
    const tile = rawProjectTileAt(project, item.floorId, item.x, item.y);
    if (tile?.cls !== "items" || tile.id !== item.itemId) {
      return {
        resources,
        transitions,
        failure: `${action.actionIndex} attributed item ${item.itemId} expected at ${itemCell}, got ${tile?.id ?? "none"}`
      };
    }
    resources = applyDelta(resources, item.effectDelta);
    clearedCells.add(itemCell);
    transitions.push({
      actionIndex: action.actionIndex,
      label: action.label,
      kind: "attributedItem",
      floorId: item.floorId,
      x: item.x,
      y: item.y,
      delta: item.effectDelta,
      resourcesAfter: resources,
      itemId: item.itemId,
      source: "validated-static-item-pickup",
      clearedCell: itemCell
    });
  }
  return { resources, transitions };
}

function attributedBattleDelta(action: SearchAction, damage: number): ActionDelta | undefined {
  const attribution = action.sideEffectAttribution;
  if (action.sideEffectRisk.risk !== "none" && attribution?.residualExplained !== true) {
    return undefined;
  }
  const residual = attribution?.attributedResidualDelta ?? emptyActionDelta();
  return addDelta(
    {
      ...action.visibleDelta,
      hp: -damage
    },
    residual
  );
}

function attributedDoorDelta(action: SearchAction): ActionDelta | undefined {
  const attribution = action.sideEffectAttribution;
  if (action.sideEffectRisk.risk !== "none" && attribution?.residualExplained !== true) {
    return undefined;
  }
  const residual = attribution?.attributedResidualDelta ?? emptyActionDelta();
  return addDelta(action.visibleDelta, residual);
}

function formulaStateFromDebug(state: ReplayDebugState): FormulaSearchState {
  return {
    base: {
      hp: state.base.hp,
      money: state.base.money,
      exp: state.base.exp,
      atk: state.base.atk,
      def: state.base.def,
      mdef: state.base.mdef,
      yellowKey: state.items.yellowKey ?? 0
    },
    items: { ...state.items },
    flags: { ...state.flags },
    equipment: { ...state.equipment },
    counters: { ...state.counters },
    clearedCells: new Set()
  };
}

function cloneFormulaState(state: FormulaSearchState): FormulaSearchState {
  return {
    base: { ...state.base },
    items: { ...state.items },
    flags: { ...state.flags },
    equipment: { ...state.equipment },
    counters: { ...state.counters },
    clearedCells: new Set(state.clearedCells)
  };
}

function debugStateFromFormula(state: FormulaSearchState): ReplayDebugState {
  return {
    base: {
      hp: state.base.hp,
      atk: state.base.atk,
      def: state.base.def,
      mdef: state.base.mdef,
      money: state.base.money,
      exp: state.base.exp,
      lv: 6,
      mana: 0
    },
    real: {
      atk: state.base.atk,
      def: state.base.def,
      mdef: state.base.mdef
    },
    items: state.items,
    equipment: state.equipment,
    flags: state.flags,
    counters: state.counters
  };
}

function resourcesFromFormulaState(state: FormulaSearchState): ResourceSummary {
  return {
    hp: state.base.hp,
    money: state.base.money,
    exp: state.base.exp,
    atk: state.base.atk,
    def: state.base.def,
    mdef: state.base.mdef,
    yellowKey: state.items.yellowKey ?? 0
  };
}

function enemyIdFor(action: WindowEvalAction): string | undefined {
  const maybe = action as unknown as { enemyId?: string };
  return maybe.enemyId;
}

function itemIdFor(action: WindowEvalAction): string | undefined {
  const maybe = action as unknown as { itemId?: string };
  return maybe.itemId;
}

function doorIdFor(action: WindowEvalAction): string | undefined {
  const maybe = action as unknown as { doorId?: string };
  return maybe.doorId;
}

function visibleDeltaFor(action: WindowEvalAction, delta: ActionDelta): ActionDelta {
  if (action.effectKind === "door") {
    return {
      hp: 0,
      money: 0,
      exp: 0,
      atk: 0,
      def: 0,
      mdef: 0,
      yellowKey: delta.yellowKey
    };
  }
  if (action.effectKind !== "battle") return { ...delta };
  return {
    hp: -(action.baseline.damage ?? 0),
    money: action.baseline.moneyReward ?? 0,
    exp: action.baseline.expReward ?? 0,
    atk: 0,
    def: 0,
    mdef: 0,
    yellowKey: 0
  };
}

function baselineBeforeResources(action: WindowEvalAction, delta: ActionDelta): ResourceSummary {
  return {
    hp: (action.stateAfter.base.hp ?? 0) - delta.hp,
    money: (action.stateAfter.base.money ?? 0) - delta.money,
    exp: (action.stateAfter.base.exp ?? 0) - delta.exp,
    atk: (action.stateAfter.base.atk ?? 0) - delta.atk,
    def: (action.stateAfter.base.def ?? 0) - delta.def,
    mdef: (action.stateAfter.base.mdef ?? 0) - delta.mdef,
    yellowKey: (action.stateAfter.keyItems.yellowKey ?? 0) - delta.yellowKey
  };
}

function subtractDelta(left: ActionDelta, right: ActionDelta): ActionDelta {
  return {
    hp: left.hp - right.hp,
    money: left.money - right.money,
    exp: left.exp - right.exp,
    atk: left.atk - right.atk,
    def: left.def - right.def,
    mdef: left.mdef - right.mdef,
    yellowKey: left.yellowKey - right.yellowKey
  };
}

function addDelta(left: ActionDelta, right: ActionDelta): ActionDelta {
  return {
    hp: left.hp + right.hp,
    money: left.money + right.money,
    exp: left.exp + right.exp,
    atk: left.atk + right.atk,
    def: left.def + right.def,
    mdef: left.mdef + right.mdef,
    yellowKey: left.yellowKey + right.yellowKey
  };
}

function emptyActionDelta(): ActionDelta {
  return {
    hp: 0,
    money: 0,
    exp: 0,
    atk: 0,
    def: 0,
    mdef: 0,
    yellowKey: 0
  };
}

function auditSideEffectRisk(
  effectKind: string,
  delta: ActionDelta,
  hpSideEffect: number,
  visibleDelta: ActionDelta,
  residualBoundaryDelta: ActionDelta
): SideEffectRisk {
  const reasons: string[] = [];
  const statDelta = {
    atk: residualBoundaryDelta.atk,
    def: residualBoundaryDelta.def,
    mdef: residualBoundaryDelta.mdef
  };
  if (effectKind === "battle" || effectKind === "door") {
    if (residualBoundaryDelta.hp !== 0) {
      reasons.push(`${effectKind} has residual boundary hp delta ${residualBoundaryDelta.hp}`);
    }
    if (effectKind === "battle" && residualBoundaryDelta.yellowKey !== 0) {
      reasons.push(`battle has residual yellowKey delta ${residualBoundaryDelta.yellowKey}`);
    }
    if (statDelta.atk !== 0 || statDelta.def !== 0 || statDelta.mdef !== 0) {
      reasons.push(`${effectKind} has residual stat delta atk=${statDelta.atk}, def=${statDelta.def}, mdef=${statDelta.mdef}`);
    }
  } else if (hpSideEffect !== 0 && effectKind !== "itemEffect" && effectKind !== "itemPickup") {
    reasons.push(`${effectKind} carries hp delta ${hpSideEffect}`);
  }

  return {
    risk: reasons.length === 0 ? "none" : effectKind === "battle" ? "high" : "low",
    reasons,
    hpSideEffect,
    keyDelta: residualBoundaryDelta.yellowKey,
    statDelta,
    visibleDelta,
    residualBoundaryDelta
  };
}

function buildSideEffectAudit(actions: SearchAction[], mode: SideEffectMode): SideEffectAudit {
  const riskyActions = actions
    .filter(action => action.sideEffectRisk.risk !== "none")
    .map(action => ({
      actionIndex: action.actionIndex,
      label: action.label,
      effectKind: action.effectKind,
      floorId: action.floorId,
      risk: action.sideEffectRisk.risk as "low" | "high",
      reasons: action.sideEffectRisk.reasons,
      hpSideEffect: action.sideEffectRisk.hpSideEffect,
      keyDelta: action.sideEffectRisk.keyDelta,
      statDelta: action.sideEffectRisk.statDelta,
      visibleDelta: action.sideEffectRisk.visibleDelta,
      residualBoundaryDelta: action.sideEffectRisk.residualBoundaryDelta,
      ...(action.sideEffectAttribution !== undefined ? { attribution: action.sideEffectAttribution } : {})
    }));
  return {
    mode,
    strictEligible: riskyActions.every(action => action.risk !== "high"),
    riskyActionCount: riskyActions.length,
    highRiskActionCount: riskyActions.filter(action => action.risk === "high").length,
    riskyActions,
    residualTotals: actions.reduce(
      (total, action) => addDelta(total, action.residualBoundaryDelta),
      emptyActionDelta()
    )
  };
}

function attributeSideEffects(
  project: ProjectData,
  action: SearchAction,
  baselineCleared: Set<string>
): SideEffectAttribution | undefined {
  if (action.sideEffectRisk.risk === "none") return undefined;
  if (action.effectKind !== "battle" && action.effectKind !== "door") {
    return {
      sourceHint: "needs-runtime-trace",
      autoGemCandidateItems: [],
      attributedResidualDelta: emptyActionDelta(),
      residualExplained: false,
      notes: [`${action.effectKind} side effects are not statically attributed yet`]
    };
  }
  const candidates = autoGemCandidateItems(project, action, baselineCleared);
  const explained = explainResidualWithCandidates(action.residualBoundaryDelta, candidates);
  const residualExplained = explained !== undefined;
  return {
    sourceHint: residualExplained
      ? "explained-by-autogem-items"
      : candidates.length > 0 ? "battle-adjacent" : "needs-runtime-trace",
    autoGemCandidateItems: explained ?? candidates,
    attributedResidualDelta: residualExplained ? action.residualBoundaryDelta : emptyActionDelta(),
    residualExplained,
    notes: [
      residualExplained
        ? "Residual is exactly explained by static item-effect attribution under the simplified autoGem scan."
        : candidates.length > 0
        ? "Static hint only: candidates are items reachable from the pre-battle cell under a simplified autoGem passability scan."
        : "No static autoGem item candidates found; inspect floor events or official runtime trace for this residual."
    ]
  };
}

function explainResidualWithCandidates(
  residual: ActionDelta,
  candidates: SideEffectAttribution["autoGemCandidateItems"]
): SideEffectAttribution["autoGemCandidateItems"] | undefined {
  if (deltaEquals(residual, emptyActionDelta())) return [];
  const useful = candidates.filter(candidate => !deltaEquals(candidate.effectDelta, emptyActionDelta()));
  const stack: Array<{ index: number; chosen: SideEffectAttribution["autoGemCandidateItems"]; sum: ActionDelta }> = [
    { index: 0, chosen: [], sum: emptyActionDelta() }
  ];
  while (stack.length > 0) {
    const current = stack.pop();
    if (!current) continue;
    if (deltaEquals(current.sum, residual)) return current.chosen;
    if (current.index >= useful.length) continue;
    const candidate = useful[current.index];
    if (!candidate) continue;
    stack.push({
      index: current.index + 1,
      chosen: current.chosen,
      sum: current.sum
    });
    stack.push({
      index: current.index + 1,
      chosen: [...current.chosen, candidate],
      sum: addDelta(current.sum, candidate.effectDelta)
    });
  }
  return undefined;
}

function deltaEquals(left: ActionDelta, right: ActionDelta): boolean {
  return left.hp === right.hp
    && left.money === right.money
    && left.exp === right.exp
    && left.atk === right.atk
    && left.def === right.def
    && left.mdef === right.mdef
    && left.yellowKey === right.yellowKey;
}

function autoGemCandidateItems(
  project: ProjectData,
  action: SearchAction,
  baselineCleared: Set<string>
): SideEffectAttribution["autoGemCandidateItems"] {
  const floor = project.floors[action.floorId];
  if (!floor) return [];
  const delta = directionDelta(action.direction);
  const start = { x: action.x - delta.x, y: action.y - delta.y };
  const queue = [start];
  const seen = new Set<string>();
  const items: SideEffectAttribution["autoGemCandidateItems"] = [];

  while (queue.length > 0 && seen.size < 120) {
    const current = queue.shift();
    if (!current) continue;
    const key = `${current.x},${current.y}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const tile = projectTileAt(project, action.floorId, current.x, current.y, baselineCleared, action);
    if (!tile.passable) continue;
    if (tile.cls === "items" && tile.id) {
      const item = {
        floorId: action.floorId,
        x: current.x,
        y: current.y,
        itemId: tile.id,
        effectDelta: itemEffectDelta(project, action.floorId, tile.id)
      };
      const name = project.items[tile.id]?.name;
      items.push(name !== undefined ? { ...item, name } : item);
    }
    for (const step of [
      { x: 1, y: 0 },
      { x: -1, y: 0 },
      { x: 0, y: 1 },
      { x: 0, y: -1 }
    ]) {
      queue.push({ x: current.x + step.x, y: current.y + step.y });
    }
  }

  return items.slice(0, 20);
}

function itemEffectDelta(project: ProjectData, floorId: string, itemId: string): ActionDelta {
  const item = project.items[itemId];
  const effect = item?.itemEffect;
  if (!effect) return keyItemDelta(itemId);
  const ratio = project.floors[floorId]?.ratio ?? 1;
  let delta = keyItemDelta(itemId);
  for (const statement of effect.split(/\n|;/).map(entry => entry.trim()).filter(Boolean)) {
    const add = /^core\.status\.hero\.(hp|atk|def|mdef)\s*\+=\s*core\.values\.(\w+)\s*\*\s*core\.status\.thisMap\.ratio(?:\s*\*\s*([0-9.]+))?$/.exec(statement);
    if (add) {
      const stat = add[1] as keyof Pick<ActionDelta, "hp" | "atk" | "def" | "mdef">;
      const valueKey = add[2] ?? "";
      const multiplier = add[3] !== undefined ? Number.parseFloat(add[3]) : 1;
      const value = (project.data.values[valueKey] ?? 0) * ratio * multiplier;
      delta = {
        ...delta,
        [stat]: delta[stat] + value
      };
    }
  }
  return delta;
}

function keyItemDelta(itemId: string): ActionDelta {
  const delta = emptyActionDelta();
  if (itemId === "yellowKey") delta.yellowKey = 1;
  return delta;
}

function doorKeyFor(doorId: string): "yellowKey" | "blueKey" | "redKey" | undefined {
  if (doorId === "yellowDoor") return "yellowKey";
  if (doorId === "blueDoor") return "blueKey";
  if (doorId === "redDoor") return "redKey";
  return undefined;
}

function rawProjectTileAt(
  project: ProjectData,
  floorId: string,
  x: number,
  y: number
): { cls?: string; id?: string } | undefined {
  const floor = project.floors[floorId];
  const row = floor?.map[y];
  if (!floor || !row || x < 0 || x >= row.length) return undefined;
  const tileNo = row[x] ?? 0;
  if (tileNo === 0) return undefined;
  const entry = project.maps[String(tileNo)];
  if (!entry) return undefined;
  const output: { cls?: string; id?: string } = {};
  if (entry.cls !== undefined) output.cls = entry.cls;
  if (entry.id !== undefined) output.id = entry.id;
  return output;
}

function projectTileAt(
  project: ProjectData,
  floorId: string,
  x: number,
  y: number,
  baselineCleared: Set<string>,
  currentAction: SearchAction
): { cls?: string; id?: string; passable: boolean } {
  const floor = project.floors[floorId];
  const row = floor?.map[y];
  if (!floor || !row || x < 0 || x >= row.length) return { passable: false };
  const tileNo = row[x] ?? 0;
  if (tileNo === 0) return { passable: true };
  const key = positionKey(floorId, x, y);
  if (baselineCleared.has(key) || key === positionKey(currentAction.floorId, currentAction.x, currentAction.y)) {
    return { passable: true };
  }
  const entry = project.maps[String(tileNo)];
  if (!entry) return { passable: false };
  const output: { cls?: string; id?: string; passable: boolean } = {
    passable: entry.cls === "items" || entry.canPass === true
  };
  if (entry.cls !== undefined) output.cls = entry.cls;
  if (entry.id !== undefined) output.id = entry.id;
  return output;
}

function positionKey(floorId: string, x: number, y: number): string {
  return `${floorId}:${x},${y}`;
}

function parsePositionKey(key: string): { floorId: string; x: number; y: number } | undefined {
  const match = /^([^:]+):(-?\d+),(-?\d+)$/.exec(key);
  if (!match) return undefined;
  const x = Number.parseInt(match[2] ?? "", 10);
  const y = Number.parseInt(match[3] ?? "", 10);
  if (!match[1] || !Number.isInteger(x) || !Number.isInteger(y)) return undefined;
  return { floorId: match[1], x, y };
}

function directionDelta(direction: string): { x: number; y: number } {
  if (direction === "up") return { x: 0, y: -1 };
  if (direction === "down") return { x: 0, y: 1 };
  if (direction === "left") return { x: -1, y: 0 };
  if (direction === "right") return { x: 1, y: 0 };
  return { x: 0, y: 0 };
}

function evaluatorLimitations(model: "baseline-delta-v0" | "formula-damage-v0"): string[] {
  if (model === "formula-damage-v0") {
    return [
      "Recomputes battle damage with the modeled AnonStory formula under candidate stats.",
      "Keeps non-damage replay-boundary side effects attached to their original action.",
      "Does not recompute auto-clean, movement, direction, or direct-move feasibility.",
      "Still requires deterministic full replay and official runtime trace before accepting a route."
    ];
  }
  return [
    "Uses observed replay-boundary deltas as deterministic action effects.",
    "Does not recompute AnonStory battle damage after stat-changing reorder.",
    "Does not repair movement, direction, or direct-move route actions.",
    "Useful for exact resource-gate and key-gate checks before the full formula evaluator."
  ];
}

function gateFailure(resources: ResourceSummary, action: SearchAction): string | undefined {
  if (resources.hp <= 0) return `hp would be ${resources.hp} after ${action.effectKind}`;
  if (resources.yellowKey < 0) return `yellowKey would be ${resources.yellowKey}`;
  if (resources.money < 0) return `money would be ${resources.money}`;
  return undefined;
}

function terminalScore(resources: ResourceSummary): number {
  return resources.hp + resources.money * 1000 + resources.yellowKey * 1000000;
}

function objectiveValue(state: DpState, objective: "score" | "min-hp"): number {
  return objective === "score" ? terminalScore(state.resources) : state.minHp;
}

function betterState(candidate: DpState, existing: DpState, objective: "score" | "min-hp"): boolean {
  if (objective === "score") {
    const candidateScore = terminalScore(candidate.resources);
    const existingScore = terminalScore(existing.resources);
    if (candidateScore !== existingScore) return candidateScore > existingScore;
    if (candidate.minHp !== existing.minHp) return candidate.minHp > existing.minHp;
    return candidate.resources.hp > existing.resources.hp;
  }
  if (candidate.minHp !== existing.minHp) return candidate.minHp > existing.minHp;
  const candidateScore = terminalScore(candidate.resources);
  const existingScore = terminalScore(existing.resources);
  if (candidateScore !== existingScore) return candidateScore > existingScore;
  return candidate.resources.hp > existing.resources.hp;
}

function compactGateFailures(failures: GateFailure[]): GateFailure[] {
  const seen = new Set<string>();
  const output: GateFailure[] = [];
  for (const failure of failures) {
    const key = `${failure.actionIndex}:${failure.reason}`;
    if (seen.has(key)) continue;
    seen.add(key);
    output.push(failure);
  }
  return output.slice(0, 50);
}
