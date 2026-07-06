import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import vm from "node:vm";
import { traceDecodedRouteWithBlockedBattles, type RouteTraceReport } from "./trace.js";
import type { DecodedH5Route } from "./route.js";

type Direction = "up" | "down" | "left" | "right";

interface H5MotaData {
  firstData: {
    floorId: string;
    levelUp?: LevelUpEntry[];
    shops?: H5MotaShop[];
    hero: {
      hp: number;
      atk: number;
      def: number;
      mdef: number;
      money: number;
      exp: number;
      lv: number;
      mana?: number;
      items?: {
        constants?: Record<string, number>;
        tools?: Record<string, number>;
        equips?: Record<string, number>;
      };
      loc: {
        x: number;
        y: number;
        direction: Direction;
      };
      equipment?: string[];
      flags?: Record<string, unknown>;
    };
  };
  main: {
    floorIds: string[];
  };
  values: Record<string, number>;
}

interface LevelUpEntry {
  need?: string;
  title?: string;
  clear?: boolean;
  action?: H5MotaEventAction[];
}

interface H5MotaEventAction {
  type?: string;
  name?: string;
  operator?: string;
  value?: string | number;
  id?: string;
  open?: boolean;
}

interface H5MotaShop {
  id: string;
  item?: boolean;
  use?: string;
  choices?: H5MotaShopChoice[];
}

interface H5MotaShopChoice {
  id: string;
  number?: number;
  money?: string;
  sell?: string;
}

interface H5MotaItem {
  cls?: string;
  name?: string;
  itemEffect?: string;
  equip?: {
    type?: number;
    value?: Record<string, number>;
    percentage?: Record<string, number>;
  };
}

interface H5MotaMapEntry {
  cls?: string;
  id?: string;
  canPass?: boolean;
}

interface H5MotaEnemy {
  name?: string;
  hp: number;
  atk: number;
  def: number;
  money?: number;
  exp?: number;
  point?: number;
  special?: number | number[];
  value?: number;
  breakArmor?: number;
  counterAttack?: number;
  purify?: number;
  n?: number;
  atkValue?: number;
  defValue?: number;
  damage?: number;
}

interface H5MotaFloor {
  floorId: string;
  title?: string;
  ratio?: number;
  map: number[][];
  firstArrive?: unknown[];
  events?: Record<string, unknown>;
  afterGetItem?: Record<string, unknown>;
}

interface TraceEvent {
  actionIndex: number;
  action: string;
  kind: string;
  position: {
    floorId: string;
    x: number;
    y: number;
    direction: Direction;
  };
  tile?: {
    cls?: string;
    id?: string;
    displayName?: string;
  };
  note?: string;
}

export interface ProjectData {
  data: H5MotaData;
  maps: Record<string, H5MotaMapEntry>;
  enemys: Record<string, H5MotaEnemy>;
  items: Record<string, H5MotaItem>;
  floors: Record<string, H5MotaFloor>;
}

export interface ReplayStats {
  hp: number;
  atk: number;
  def: number;
  mdef: number;
  money: number;
  exp: number;
  lv: number;
  mana: number;
}

interface TerminalScoreReport {
  eventId: string;
  eventVerified: boolean;
  formula: string;
  sourceEvent: {
    floorId: string;
    x: number;
    y: number;
  };
  components: {
    hp: number;
    money: number;
    moneyMultiplier: number;
    moneyScore: number;
    yellowKey: number;
    yellowKeyMultiplier: number;
    yellowKeyScore: number;
    total: number;
  };
  recordChoice: {
    text: string;
    hpAfterRecord: number;
    modeledSetValues: string[];
  };
  changeFloor?: {
    floorId: string;
    x: number;
    y: number;
    direction: Direction;
  };
  preconditions: {
    finalPosition: RouteTraceReport["summary"]["finalPosition"];
    atMt25Entry: boolean;
    atScoreEvent: boolean;
    exp: number;
    expGateSatisfied: boolean;
    retainedYellowKeys: number;
    warnings: string[];
  };
}

interface ReplayState {
  base: ReplayStats;
  flags: Record<string, number | string | boolean>;
  items: Record<string, number>;
  equipment: Record<number, string | undefined>;
  battleDamage: number;
  battleCount: number;
  itemCount: number;
  shopCount: number;
  shopStocks: Record<string, Record<string, number>>;
  activeItemShop?: ActiveItemShop;
  unsupported: string[];
  infeasible: string[];
  hiddenCells: Set<string>;
  clearedCells: Set<string>;
  arrivedFloors: Set<string>;
  appliedEquipmentActions: string[];
  appliedShopPolicy: string[];
  appliedFirstArrive: string[];
  levelUps: string[];
  blockedBattleAttempts: string[];
  blockedBattleActionIndices: Set<number>;
  pendingLevelUpActions: H5MotaEventAction[];
  pendingLevelUpAfterAction?: number;
  freezeBadgeMenuOpen: boolean;
}

interface ActiveItemShop {
  shopId: string;
  type: 0 | 1 | 2;
  selectItem?: number;
  selectCount: number;
}

export interface BattleDamageInfo {
  damage: number;
  turn: number;
  canBattle: boolean;
}

interface ReplayEventEffect {
  kind: string;
  summary: string;
  enemyId?: string;
  enemyName?: string;
  itemId?: string;
  doorId?: string;
  damage?: number;
  turn?: number;
  canBattle?: boolean;
  hpBefore?: number;
  hpAfter?: number;
  realAtkBefore?: number;
  realDefBefore?: number;
  realMdefBefore?: number;
  monHp?: number;
  monAtk?: number;
  monDef?: number;
  moneyReward?: number;
  expReward?: number;
  levelUps?: string[];
}

interface ReplayDebugSnapshot {
  actionIndex: number;
  action: string;
  kind: string;
  phase: "before" | "after";
  position: TraceEvent["position"];
  tile?: TraceEvent["tile"];
  hiddenCell: boolean;
  effect?: ReplayEventEffect;
  state: {
    base: ReplayStats;
    real: Pick<ReplayStats, "atk" | "def" | "mdef">;
    items: Record<string, number>;
    equipment: Record<string, string>;
    flags: Record<string, number | string | boolean>;
    counters: {
      battleDamage: number;
      battleCount: number;
      itemCount: number;
      shopCount: number;
      unsupportedCount: number;
      infeasibleCount: number;
    };
  };
}

interface ReplayBoundarySnapshot {
  actionIndex: number;
  action: string;
  position: TraceEvent["position"];
  eventKinds: string[];
  eventCount: number;
  state: ReplayDebugState;
}

export interface ReplayDebugState {
  base: ReplayStats;
  real: Pick<ReplayStats, "atk" | "def" | "mdef">;
  items: Record<string, number>;
  equipment: Record<string, string>;
  flags: Record<string, number | string | boolean>;
  mapState?: {
    clearedCells: string[];
    hiddenCells: string[];
  };
  counters: {
    battleDamage: number;
    battleCount: number;
    itemCount: number;
    shopCount: number;
    unsupportedCount: number;
    infeasibleCount: number;
  };
}

export interface ReplayReport {
  source: string;
  towerId: string;
  hard?: string;
  seed?: number;
  summary: {
    exact: boolean;
    routeLength: number;
    traceEvents: number;
    finalPosition: RouteTraceReport["summary"]["finalPosition"];
    terminalScoreEstimate: number;
    terminalScoreFormula: string;
    battleCount: number;
    itemCount: number;
    shopCount: number;
    battleDamage: number;
    unsupportedCount: number;
    infeasibleCount: number;
    firstInfeasible?: string;
  };
  state: {
    base: ReplayStats;
    real: Pick<ReplayStats, "atk" | "def" | "mdef">;
    items: Record<string, number>;
    equipment: Record<string, string>;
    flags: Record<string, number | string | boolean>;
  };
  appliedEquipmentActions: string[];
  appliedShopPolicy: string[];
  appliedFirstArrive: string[];
  levelUps: string[];
  blockedBattleAttempts: string[];
  unsupported: string[];
  infeasible: string[];
  terminalScore: TerminalScoreReport;
  debug?: {
    selectedActions: number[];
    snapshots: ReplayDebugSnapshot[];
    boundaries?: ReplayBoundarySnapshot[];
  };
}

export async function replayRouteAndWrite(options: {
  project: string;
  decodedRoute: string;
  out: string;
  debugActions?: number[];
}): Promise<ReplayReport> {
  const report = await replayDecodedRoute(options);
  await mkdir(dirname(options.out), { recursive: true });
  await writeFile(options.out, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  return report;
}

export async function loadReplayProjectForSearch(root: string): Promise<ProjectData> {
  return loadProject(root);
}

export function computeAnonStoryBattleForSearch(
  project: ProjectData,
  snapshotState: ReplayDebugState,
  enemyId: string
): BattleDamageInfo | undefined {
  const enemy = project.enemys[enemyId];
  if (!enemy) return undefined;
  const state = hydrateReplayStateFromDebug(snapshotState);
  return getAnonStoryDamage(project, state, enemy);
}

export async function replayDecodedRoute(options: {
  project: string;
  decodedRoute: string;
  debugActions?: number[];
}): Promise<ReplayReport> {
  const [project, route] = await Promise.all([
    loadProject(options.project),
    readDecodedRoute(options.decodedRoute)
  ]);
  const debugActions = new Set(options.debugActions ?? []);
  let blockedBattleActions = new Set<number>();
  let trace: RouteTraceReport | undefined;
  let state: ReplayState | undefined;
  let debugSnapshots: ReplayDebugSnapshot[] = [];
  let debugBoundaries: ReplayBoundarySnapshot[] = [];

  for (let iteration = 0; iteration < 6; iteration += 1) {
    trace = await traceDecodedRouteWithBlockedBattles({
      project: options.project,
      decodedRoute: options.decodedRoute,
      blockedBattleActions
    });
    state = initialState(project, route);
    debugSnapshots = [];
    debugBoundaries = [];

    const eventsByAction = groupTraceEventsByAction(trace.events as TraceEvent[]);
    for (let actionIndex = 0; actionIndex <= route.actions.length; actionIndex += 1) {
      applyPendingLevelUpActions(project, state, actionIndex);
      for (const event of eventsByAction.get(actionIndex) ?? []) {
        if (debugActions.has(event.actionIndex)) {
          debugSnapshots.push(makeDebugSnapshot(project, state, event, "before"));
        }
        const effect = applyTraceEvent(project, state, event);
        if (debugActions.has(event.actionIndex)) {
          debugSnapshots.push(makeDebugSnapshot(project, state, event, "after", effect));
        }
      }
      const boundary = trace.boundaries[actionIndex];
      if (actionIndex < route.actions.length && boundary && debugActions.has(actionIndex)) {
        debugBoundaries.push(makeBoundarySnapshot(project, state, boundary));
      }
    }
    applyPendingLevelUpActions(project, state, Number.POSITIVE_INFINITY);

    const nextBlocked = new Set([...blockedBattleActions, ...state.blockedBattleActionIndices]);
    if (sameNumberSet(nextBlocked, blockedBattleActions)) {
      break;
    }
    blockedBattleActions = nextBlocked;
  }

  if (!trace || !state) throw new Error("replay did not run");

  const real = realStats(project, state);
  const terminalScore = buildTerminalScoreReport(project, state, trace.summary.finalPosition);
  const terminalScoreEstimate = terminalScore.components.total;
  const unsupported = unique(state.unsupported);
  const infeasible = unique(state.infeasible);
  const equipment = Object.fromEntries(
    Object.entries(state.equipment)
      .filter(([, itemId]) => itemId !== undefined)
      .map(([slot, itemId]) => [slot, itemId as string])
  );

  const report: ReplayReport = {
    source: options.decodedRoute,
    towerId: route.name,
    summary: {
      exact: unsupported.length === 0 && infeasible.length === 0,
      routeLength: route.routeLength,
      traceEvents: trace.events.length,
      finalPosition: trace.summary.finalPosition,
      terminalScoreEstimate,
      terminalScoreFormula: "hero.hp + hero.money * 1000 + item:yellowKey * 1000000",
      battleCount: state.battleCount,
      itemCount: state.itemCount,
      shopCount: state.shopCount,
      battleDamage: state.battleDamage,
      unsupportedCount: unsupported.length,
      infeasibleCount: infeasible.length,
      ...(state.infeasible[0] !== undefined ? { firstInfeasible: state.infeasible[0] } : {})
    },
    state: {
      base: state.base,
      real,
      items: sortedPositiveItems(state.items),
      equipment,
      flags: state.flags
    },
    appliedEquipmentActions: state.appliedEquipmentActions,
    appliedShopPolicy: state.appliedShopPolicy,
    appliedFirstArrive: state.appliedFirstArrive,
    levelUps: state.levelUps,
    blockedBattleAttempts: state.blockedBattleAttempts,
    terminalScore,
    unsupported,
    infeasible
  };
  if (debugSnapshots.length > 0) {
    report.debug = {
      selectedActions: [...debugActions].sort((left, right) => left - right),
      snapshots: debugSnapshots,
      boundaries: debugBoundaries
    };
  }
  if (route.hard !== undefined) report.hard = route.hard;
  if (route.seed !== undefined) report.seed = route.seed;
  return report;
}

function initialState(project: ProjectData, route: DecodedH5Route): ReplayState {
  const hero = project.data.firstData.hero;
  const items: Record<string, number> = {};
  for (const group of [hero.items?.constants, hero.items?.tools, hero.items?.equips]) {
    for (const [id, count] of Object.entries(group ?? {})) {
      items[id] = (items[id] ?? 0) + numeric(count);
    }
  }

  if (route.name === "AnonStory") {
    // These are granted by firstData.startText before route control begins.
    items.I351 = Math.max(items.I351 ?? 0, 1);
    items.freezeBadge = Math.max(items.freezeBadge ?? 0, 1);
  }

  const flags: Record<string, number | string | boolean> = {};
  if (route.hard !== undefined) {
    flags.hardName = route.hard;
    flags.hard = difficultyFlag(route.hard);
  }
  for (const [key, value] of Object.entries(hero.flags ?? {})) {
    if (typeof value === "number" || typeof value === "string" || typeof value === "boolean") {
      flags[key] = value;
    }
  }

  const equipment: Record<number, string | undefined> = {};
  for (let i = 0; i < (hero.equipment ?? []).length; i += 1) {
    const itemId = hero.equipment?.[i];
    if (itemId) equipment[i] = itemId;
  }

  return {
    base: {
      hp: hero.hp,
      atk: hero.atk,
      def: hero.def,
      mdef: hero.mdef,
      money: hero.money,
      exp: hero.exp,
      lv: hero.lv,
      mana: hero.mana ?? 0
    },
    flags,
    items,
    equipment,
    battleDamage: 0,
    battleCount: 0,
    itemCount: 0,
    shopCount: 0,
    shopStocks: {},
    unsupported: [
      "firstData.startText is only partially modeled: initial I351/freezeBadge grants and difficulty flag are injected"
    ],
    infeasible: [],
    hiddenCells: new Set(),
    clearedCells: new Set(),
    arrivedFloors: new Set(),
    appliedEquipmentActions: [],
    appliedShopPolicy: [],
    appliedFirstArrive: [],
    levelUps: [],
    blockedBattleAttempts: [],
    blockedBattleActionIndices: new Set(),
    pendingLevelUpActions: [],
    freezeBadgeMenuOpen: false
  };
}

function hydrateReplayStateFromDebug(snapshotState: ReplayDebugState): ReplayState {
  const equipment: Record<number, string | undefined> = {};
  for (const [slot, itemId] of Object.entries(snapshotState.equipment)) {
    const index = Number.parseInt(slot, 10);
    if (Number.isFinite(index)) equipment[index] = itemId;
  }
  return {
    base: { ...snapshotState.base },
    flags: { ...snapshotState.flags },
    items: { ...snapshotState.items },
    equipment,
    battleDamage: snapshotState.counters.battleDamage,
    battleCount: snapshotState.counters.battleCount,
    itemCount: snapshotState.counters.itemCount,
    shopCount: snapshotState.counters.shopCount,
    shopStocks: {},
    unsupported: [],
    infeasible: [],
    hiddenCells: new Set(snapshotState.mapState?.hiddenCells ?? []),
    clearedCells: new Set(snapshotState.mapState?.clearedCells ?? []),
    arrivedFloors: new Set(),
    appliedEquipmentActions: [],
    appliedShopPolicy: [],
    appliedFirstArrive: [],
    levelUps: [],
    blockedBattleAttempts: [],
    blockedBattleActionIndices: new Set(),
    pendingLevelUpActions: [],
    freezeBadgeMenuOpen: false
  };
}

function applyTraceEvent(project: ProjectData, state: ReplayState, event: TraceEvent): ReplayEventEffect | undefined {
  applyFirstArrive(project, state, event.position.floorId);
  const cellKey = positionKey(event.position.floorId, event.position.x, event.position.y);
  if (event.kind === "changeFloor") {
    return applyChangeFloor(project, state, event.actionIndex, event.position);
  }
  if (event.kind === "event") {
    return applyFloorEvent(project, state, event.actionIndex, event.position.floorId, event.position.x, event.position.y, event.position.direction);
  }
  if ((event.kind === "enemy" || event.kind === "item" || event.kind === "animate") && (state.hiddenCells.has(cellKey) || state.clearedCells.has(cellKey))) {
    const reason = state.hiddenCells.has(cellKey) ? "hidden" : "cleared";
    return {
      kind: reason === "hidden" ? "skippedHidden" : "skippedCleared",
      summary: `skipped ${reason} ${event.kind} at ${cellKey}`
    };
  }
  if (event.kind === "item" && event.tile?.id) {
    return applyItemPickup(project, state, event.tile.id, event.position.floorId, event.actionIndex, event.position, event.action.startsWith("move:"));
  }
  if (event.kind === "enemy" && event.tile?.id) {
    return applyBattle(project, state, event.tile.id, event.actionIndex, event.position);
  }
  if (event.kind === "blockedEnemy") {
    const effect: ReplayEventEffect = {
      kind: "blockedEnemy",
      summary: `${event.tile?.id ?? "enemy"} remains uncleared at ${event.position.floorId}:${event.position.x},${event.position.y}`
    };
    if (event.tile?.id !== undefined) effect.enemyId = event.tile.id;
    return effect;
  }
  if (event.kind === "animate" && event.tile?.id?.endsWith("Door")) {
    return applyDoor(project, state, event.tile.id, event.actionIndex, event.position);
  }
  if (event.kind === "useItem") {
    return applyUseItem(state, event.action, event.actionIndex);
  }
  if (event.kind === "equipment") {
    return applyEquipmentAction(project, state, event.action, event.actionIndex);
  }
  if (event.kind === "shop") {
    const shopId = event.action.startsWith("shop:") ? event.action.substring("shop:".length) : undefined;
    if (shopId) {
      openItemShop(project, state, shopId, event.actionIndex);
      return {
        kind: "shop",
        summary: `${shopId} opened item shop`
      };
    }
    state.shopCount += 1;
    state.appliedShopPolicy.push(`${event.actionIndex}:${event.action}:unresolved-shop-action`);
    return {
      kind: "shop",
      summary: `${event.action} unresolved shop action`
    };
  }
  if (event.kind === "eventInput" && event.action !== "no") {
    if (applyItemShopInput(project, state, event.action, event.actionIndex)) {
      return {
        kind: "itemShopInput",
        summary: `item shop input ${event.action}`
      };
    }
    const choiceEffect = applyAnonStoryChoiceInput(state, event.action, event.actionIndex);
    if (choiceEffect) return choiceEffect;
    applyFreezeBadgeInput(state, event.action);
    state.unsupported.push(`${event.actionIndex}: event input is recorded but event tree side effects are not interpreted (${event.action})`);
    return {
      kind: "eventInput",
      summary: `${event.action} recorded without event-tree interpretation`
    };
  }
  return undefined;
}

function applyChangeFloor(
  project: ProjectData,
  state: ReplayState,
  actionIndex: number,
  position: TraceEvent["position"]
): ReplayEventEffect {
  applyFloorItemCounts(project, state, position.floorId);
  const autoGemPickups = applyAutoGemFrom(project, state, position.floorId, { x: position.x, y: position.y }, actionIndex, position.direction);
  applyFloorItemCounts(project, state, position.floorId);
  return {
    kind: "changeFloor",
    summary: `afterChangeFloor ${position.floorId}${autoGemPickups.length > 0 ? `; autoGem=${autoGemPickups.join(",")}` : ""}`
  };
}

function applyFloorEvent(
  project: ProjectData,
  state: ReplayState,
  actionIndex: number,
  floorId: string,
  x: number,
  y: number,
  direction: Direction
): ReplayEventEffect | undefined {
  const floor = project.floors[floorId];
  const event = floor?.events?.[`${x},${y}`];
  if (!event) return undefined;
  applyEventActions(project, state, event, floorId, actionIndex, { x, y, direction });
  return {
    kind: "event",
    summary: `event ${floorId}:${x},${y}`
  };
}

function applyFirstArrive(project: ProjectData, state: ReplayState, floorId: string): void {
  if (state.arrivedFloors.has(floorId)) return;
  state.arrivedFloors.add(floorId);
  const floor = project.floors[floorId];
  if (!floor?.firstArrive) return;
  applyEventActions(project, state, floor.firstArrive, floorId);
  state.appliedFirstArrive.push(floorId);
}

function applyEventActions(
  project: ProjectData,
  state: ReplayState,
  actions: unknown,
  currentFloorId: string,
  actionIndex?: number,
  currentPosition?: { x: number; y: number; direction: Direction }
): void {
  if (Array.isArray(actions)) {
    for (const action of actions) applyEventActions(project, state, action, currentFloorId, actionIndex, currentPosition);
    return;
  }
  if (!isRecord(actions)) return;
  const type = actions.type;
  if (type === "if") {
    const branch = evaluateCondition(state, actions.condition) ? actions.true : actions.false;
    applyEventActions(project, state, branch, currentFloorId, actionIndex, currentPosition);
    return;
  }
  if (type === "switch") {
    const switchValue = evaluateValue(state, actions.condition);
    for (const entry of Array.isArray(actions.caseList) ? actions.caseList : []) {
      if (!isRecord(entry)) continue;
      if (String(evaluateValue(state, entry.case)) === String(switchValue)) {
        applyEventActions(project, state, entry.action, currentFloorId, actionIndex, currentPosition);
        return;
      }
    }
    return;
  }
  if (type === "setValue") {
    applySetValue(project, state, actions as H5MotaEventAction);
    return;
  }
  if (type === "battle") {
    applyEventBattle(project, state, actions, currentFloorId, actionIndex, currentPosition);
    return;
  }
  if (type === "openDoor") {
    applyEventOpenDoor(state, actions, currentFloorId);
    return;
  }
  if (type === "show") {
    applyEventShow(state, actions, currentFloorId);
    return;
  }
  if (type === "hide" && Array.isArray(actions.loc)) {
    const floorId = typeof actions.floorId === "string" ? actions.floorId : currentFloorId;
    for (const loc of eventActionLocations(actions.loc)) {
      state.hiddenCells.add(positionKey(floorId, loc.x, loc.y));
    }
  } else if (type === "hide" && currentPosition) {
    const floorId = typeof actions.floorId === "string" ? actions.floorId : currentFloorId;
    state.hiddenCells.add(positionKey(floorId, currentPosition.x, currentPosition.y));
  }
  if (type === "openShop" && typeof actions.id === "string") {
    openItemShop(project, state, actions.id, actionIndex);
  }
}

function applyEventBattle(
  project: ProjectData,
  state: ReplayState,
  action: Record<string, unknown>,
  currentFloorId: string,
  actionIndex?: number,
  currentPosition?: { x: number; y: number; direction: Direction }
): void {
  const floorId = typeof action.floorId === "string" ? action.floorId : currentFloorId;
  const loc = eventActionLocations(action.loc)[0] ?? currentPosition;
  const enemyId = typeof action.id === "string" ? action.id : loc ? tileAt(project, floorId, loc.x, loc.y)?.id : undefined;
  if (!enemyId || !loc) {
    state.unsupported.push(`${actionIndex ?? "event"}: unsupported event battle without resolvable enemy`);
    return;
  }
  applyBattle(project, state, enemyId, actionIndex ?? -1, {
    floorId,
    x: loc.x,
    y: loc.y,
    direction: currentPosition?.direction ?? "up"
  });
}

function applyEventOpenDoor(state: ReplayState, action: Record<string, unknown>, currentFloorId: string): void {
  const floorId = typeof action.floorId === "string" ? action.floorId : currentFloorId;
  for (const loc of eventActionLocations(action.loc)) {
    state.clearedCells.add(positionKey(floorId, loc.x, loc.y));
  }
}

function applyEventShow(state: ReplayState, action: Record<string, unknown>, currentFloorId: string): void {
  const floorId = typeof action.floorId === "string" ? action.floorId : currentFloorId;
  for (const loc of eventActionLocations(action.loc)) {
    state.hiddenCells.delete(positionKey(floorId, loc.x, loc.y));
  }
}

function eventActionLocations(value: unknown): { x: number; y: number }[] {
  if (!Array.isArray(value)) return [];
  if (value.length >= 2 && !Array.isArray(value[0])) {
    return [{ x: numeric(value[0]), y: numeric(value[1]) }];
  }
  const locations: { x: number; y: number }[] = [];
  for (const loc of value) {
    if (Array.isArray(loc) && loc.length >= 2) {
      locations.push({ x: numeric(loc[0]), y: numeric(loc[1]) });
    }
  }
  return locations;
}

function openItemShop(project: ProjectData, state: ReplayState, shopId: string, actionIndex?: number): void {
  const shop = findShop(project, shopId);
  if (!shop?.item) return;
  state.shopCount += 1;
  state.activeItemShop = {
    shopId,
    type: 0,
    selectCount: 0
  };
  const stocks = state.shopStocks[shopId] ?? {};
  for (const choice of shop.choices ?? []) {
    if (choice.number !== undefined && stocks[choice.id] === undefined) {
      stocks[choice.id] = choice.number;
    }
  }
  state.shopStocks[shopId] = stocks;
  state.appliedShopPolicy.push(`${actionIndex ?? "event"}:${shopId}:opened-item-shop`);
}

function applyItemShopInput(project: ProjectData, state: ReplayState, action: string, actionIndex: number): boolean {
  const shopState = state.activeItemShop;
  if (!shopState || !action.startsWith("input:")) return false;
  const encoded = action.substring("input:".length);
  if (encoded === "none") return true;
  const value = Number.parseInt(encoded, 10);
  if (!Number.isFinite(value)) return false;
  const payload = ((value % 100_000_000) + 100_000_000) % 100_000_000;
  if (payload >= 1_000_000) {
    const click = payload - 1_000_000;
    const px = Math.floor(click / 1000);
    const py = click % 1000;
    performItemShopClick(project, state, shopState, px, py, actionIndex);
  } else {
    performItemShopKey(project, state, shopState, payload, actionIndex);
  }
  return true;
}

function performItemShopKey(
  project: ProjectData,
  state: ReplayState,
  shopState: ActiveItemShop,
  keycode: number,
  actionIndex: number
): void {
  const list = itemShopList(project, state, shopState);
  const item = shopState.selectItem === undefined ? undefined : list[shopState.selectItem];
  if (keycode === 38) {
    if (shopState.selectItem === undefined) return;
    if (shopState.selectItem === 0) delete shopState.selectItem;
    else shopState.selectItem -= 1;
    shopState.selectCount = 0;
  } else if (keycode === 37) {
    if (shopState.selectItem === undefined) {
      if (shopState.type > 0) shopState.type = (shopState.type - 1) as 0 | 1 | 2;
    } else {
      addItemShopCount(project, state, shopState, item, -1);
    }
  } else if (keycode === 39) {
    if (shopState.selectItem === undefined) {
      if (shopState.type < 2) shopState.type = (shopState.type + 1) as 0 | 1 | 2;
    } else {
      addItemShopCount(project, state, shopState, item, 1);
    }
  } else if (keycode === 40) {
    if (shopState.selectItem === undefined) {
      if (list.length > 0) shopState.selectItem = 0;
    } else if (list.length > 0) {
      shopState.selectItem = Math.min(shopState.selectItem + 1, list.length - 1);
    }
    shopState.selectCount = 0;
  } else if (keycode === 13 || keycode === 32) {
    if (shopState.selectItem === undefined) {
      if (shopState.type === 2) closeItemShop(state);
      else if (list.length > 0) shopState.selectItem = 0;
    } else {
      confirmItemShopSelection(project, state, shopState, item, actionIndex);
    }
  } else if (keycode === 27) {
    if (shopState.selectItem === undefined) closeItemShop(state);
    else delete shopState.selectItem;
  }
}

function performItemShopClick(
  project: ProjectData,
  state: ReplayState,
  shopState: ActiveItemShop,
  px: number,
  py: number,
  actionIndex: number
): void {
  const list = itemShopList(project, state, shopState);
  const item = shopState.selectItem === undefined ? undefined : list[shopState.selectItem];
  if (px >= 22 && px <= 82 && py >= 71 && py <= 102) {
    if (shopState.type !== 0) {
      shopState.type = 0;
      delete shopState.selectItem;
      shopState.selectCount = 0;
    }
    return;
  }
  if (px >= 122 && px <= 182 && py >= 71 && py <= 102) {
    if (shopState.type !== 1) {
      shopState.type = 1;
      delete shopState.selectItem;
      shopState.selectCount = 0;
    }
    return;
  }
  if (px >= 222 && px <= 282 && py >= 71 && py <= 102) {
    closeItemShop(state);
    return;
  }
  if (px >= 318 && px <= 341 && py >= 348 && py <= 376) {
    addItemShopCount(project, state, shopState, item, -1);
    return;
  }
  if (px >= 388 && px <= 416 && py >= 348 && py <= 376) {
    addItemShopCount(project, state, shopState, item, 1);
    return;
  }
  if (px >= 341 && px <= 387 && py >= 380 && py <= 407) {
    confirmItemShopSelection(project, state, shopState, item, actionIndex);
    return;
  }
  if (px >= 9 && px <= 300 && py >= 120 && py < 360) {
    if (list.length === 0) return;
    const page = Math.floor((shopState.selectItem ?? 0) / 6) + 1;
    const index = Math.floor((py - 120) / 40);
    shopState.selectItem = Math.min(6 * (page - 1) + index, list.length - 1);
    shopState.selectCount = 0;
  }
}

function addItemShopCount(
  project: ProjectData,
  state: ReplayState,
  shopState: ActiveItemShop,
  item: H5MotaShopChoice | undefined,
  delta: number
): void {
  if (!item) return;
  const unit = itemShopUnitCost(item, shopState.type);
  if (unit === undefined || unit <= 0) return;
  const stock = currentShopStock(state, shopState.shopId, item);
  const maxCount = shopState.type === 0
    ? Math.min(Math.floor(state.base.money / unit), stock ?? Number.MAX_SAFE_INTEGER)
    : (state.items[item.id] ?? 0);
  shopState.selectCount = clamp(shopState.selectCount + delta, 0, maxCount);
}

function confirmItemShopSelection(
  project: ProjectData,
  state: ReplayState,
  shopState: ActiveItemShop,
  item: H5MotaShopChoice | undefined,
  actionIndex: number
): void {
  if (!item || shopState.selectCount === 0) return;
  const unit = itemShopUnitCost(item, shopState.type);
  if (unit === undefined) return;
  const total = unit * shopState.selectCount;
  if (shopState.type === 0) {
    if (state.base.money < total) return;
    state.base.money -= total;
    addItem(state, item.id, shopState.selectCount);
    adjustShopStock(state, shopState.shopId, item, -shopState.selectCount);
    state.appliedShopPolicy.push(`${actionIndex}:${shopState.shopId}:buy:${item.id}x${shopState.selectCount}=${total}`);
  } else if (shopState.type === 1) {
    if ((state.items[item.id] ?? 0) < shopState.selectCount) return;
    state.base.money += total;
    addItem(state, item.id, -shopState.selectCount);
    adjustShopStock(state, shopState.shopId, item, shopState.selectCount);
    state.appliedShopPolicy.push(`${actionIndex}:${shopState.shopId}:sell:${item.id}x${shopState.selectCount}=${total}`);
  }
  shopState.selectCount = 0;
}

function closeItemShop(state: ReplayState): void {
  delete state.activeItemShop;
}

function itemShopList(project: ProjectData, state: ReplayState, shopState: ActiveItemShop): H5MotaShopChoice[] {
  const shop = findShop(project, shopState.shopId);
  const choices = shop?.choices ?? [];
  return choices.filter(choice => {
    if (shopState.type === 0) return choice.money !== undefined && currentShopStock(state, shopState.shopId, choice) !== 0;
    if (shopState.type === 1) return choice.sell !== undefined;
    return false;
  });
}

function itemShopUnitCost(item: H5MotaShopChoice, type: 0 | 1 | 2): number | undefined {
  const raw = type === 0 ? item.money : type === 1 ? item.sell : undefined;
  if (raw === undefined) return undefined;
  const value = Number.parseInt(raw, 10);
  return Number.isFinite(value) ? value : undefined;
}

function currentShopStock(state: ReplayState, shopId: string, item: H5MotaShopChoice): number | undefined {
  if (item.number === undefined) return undefined;
  return state.shopStocks[shopId]?.[item.id] ?? item.number;
}

function adjustShopStock(state: ReplayState, shopId: string, item: H5MotaShopChoice, delta: number): void {
  if (item.number === undefined) return;
  const stocks = state.shopStocks[shopId] ?? {};
  stocks[item.id] = Math.max(0, (stocks[item.id] ?? item.number) + delta);
  state.shopStocks[shopId] = stocks;
}

function findShop(project: ProjectData, shopId: string): H5MotaShop | undefined {
  return project.data.firstData.shops?.find(shop => shop.id === shopId);
}

function applySetValue(project: ProjectData, state: ReplayState, action: H5MotaEventAction): void {
  if (!action.name) return;
  if (action.name.startsWith("status:")) {
    applySetValueToStatus(state, action);
    return;
  }
  if (action.name.startsWith("item:")) {
    const itemId = action.name.substring("item:".length);
    const current = state.items[itemId] ?? 0;
    const value = evaluateNumericExpression(project, state, action.value);
    state.items[itemId] = applyOperator(current, value, action.operator);
    return;
  }
  if (action.name.startsWith("flag:")) {
    const flag = action.name.substring("flag:".length);
    const current = numeric(state.flags[flag]);
    const value = evaluateNumericExpression(project, state, action.value);
    state.flags[flag] = applyOperator(current, value, action.operator);
  }
}

function applyItemPickup(
  project: ProjectData,
  state: ReplayState,
  itemId: string,
  floorId: string,
  actionIndex: number,
  position?: TraceEvent["position"],
  triggerAutoGem = false
): ReplayEventEffect {
  state.itemCount += 1;
  if (position) state.clearedCells.add(positionKey(position.floorId, position.x, position.y));
  const item = project.items[itemId];
  if (!item) {
    state.unsupported.push(`${actionIndex}: missing item definition ${itemId}`);
    return {
      kind: "itemError",
      itemId,
      summary: `missing item definition ${itemId}`
    };
  }

  if (item.cls === "tools" || item.cls === "constants" || item.cls === "equips") {
    addItem(state, itemId, 1);
    return {
      kind: "itemPickup",
      itemId,
      summary: `added inventory item ${itemId}`
    };
  }

  if (item.cls !== "items") {
    state.unsupported.push(`${actionIndex}: unsupported item class ${item.cls ?? "unknown"} for ${itemId}`);
    return {
      kind: "itemUnsupported",
      itemId,
      summary: `unsupported item class ${item.cls ?? "unknown"} for ${itemId}`
    };
  }

  const effect = item.itemEffect ?? "";
  const applied = applyItemEffect(project, state, effect, floorId);
  if (!applied) {
    addItem(state, itemId, 1);
    state.unsupported.push(`${actionIndex}: unsupported item effect for ${itemId}: ${effect}`);
    return {
      kind: "itemUnsupported",
      itemId,
      summary: `unsupported item effect for ${itemId}`
    };
  }
  const autoGemPickups = triggerAutoGem && position
    ? applyAutoGemFrom(project, state, position.floorId, { x: position.x, y: position.y }, actionIndex, position.direction)
    : [];
  return {
    kind: "itemEffect",
    itemId,
    summary: `applied item effect for ${itemId}${autoGemPickups.length > 0 ? `; autoGem=${autoGemPickups.join(",")}` : ""}`
  };
}

function applyUseItem(state: ReplayState, action: string, actionIndex: number): ReplayEventEffect {
  const itemId = action.substring("item:".length);
  if (itemId === "I351") {
    state.flags["跳过剧情"] = state.flags["跳过剧情"] ? 0 : 1;
    return {
      kind: "useItem",
      itemId,
      summary: `toggled flag:跳过剧情 to ${state.flags["跳过剧情"]}`
    };
  }
  if (itemId === "freezeBadge") {
    state.freezeBadgeMenuOpen = true;
    state.unsupported.push(`${actionIndex}: freezeBadge settings UI inputs are not interpreted as state-changing solver decisions`);
    return {
      kind: "useItemUnsupported",
      itemId,
      summary: "freezeBadge settings UI is not interpreted"
    };
  }
  state.unsupported.push(`${actionIndex}: useItem side effect is not implemented for ${itemId}`);
  return {
    kind: "useItemUnsupported",
    itemId,
    summary: `useItem side effect is not implemented for ${itemId}`
  };
}

function applyFreezeBadgeInput(state: ReplayState, action: string): void {
  if (!state.freezeBadgeMenuOpen) return;
  if (action === "choices:6") {
    state.flags.autoGem = 1;
    state.freezeBadgeMenuOpen = false;
  }
}

function applyAnonStoryChoiceInput(state: ReplayState, action: string, actionIndex: number): ReplayEventEffect | undefined {
  if (action !== "choices:1") return undefined;
  if (state.flags["选完耳饰"] || state.base.money < 600) return undefined;
  if (!state.flags["喵梦对话1"]) return undefined;
  addItem(state, "E1", 1);
  state.base.money -= 600;
  state.flags["选完耳饰"] = 1;
  state.appliedShopPolicy.push(`${actionIndex}:choices:1:modeled-E1-purchase`);
  return {
    kind: "choiceInput",
    itemId: "E1",
    summary: "choices:1 purchased E1 for 600"
  };
}

function applyEquipmentAction(project: ProjectData, state: ReplayState, action: string, actionIndex: number): ReplayEventEffect {
  if (action.startsWith("unEquip:")) {
    const slot = Number.parseInt(action.substring("unEquip:".length), 10);
    if (Number.isFinite(slot)) {
      loadEquipment(project, state, slot, undefined);
      state.appliedEquipmentActions.push(`${actionIndex}:${action}`);
      return {
        kind: "equipment",
        summary: action
      };
    }
  }

  if (!action.startsWith("equip:")) {
    state.unsupported.push(`${actionIndex}: unsupported equipment action ${action}`);
    return {
      kind: "equipmentUnsupported",
      summary: `unsupported equipment action ${action}`
    };
  }

  const itemId = action.substring("equip:".length);
  const item = project.items[itemId];
  const slot = item?.equip?.type;
  if (slot === undefined) {
    state.unsupported.push(`${actionIndex}: cannot equip ${itemId}; item has no equip.type`);
    return {
      kind: "equipmentUnsupported",
      itemId,
      summary: `cannot equip ${itemId}; item has no equip.type`
    };
  }
  if ((state.items[itemId] ?? 0) <= 0) {
    const cost = routeConstrainedAcquisitionCost(itemId);
    if (cost > 0) {
      state.base.money -= cost;
      state.appliedShopPolicy.push(`${actionIndex}:${itemId}:modeled-acquisition-cost=${cost}`);
    }
    state.unsupported.push(`${actionIndex}: ${itemId} equipped without a modeled prior acquisition; treating as route-constrained acquisition`);
    state.items[itemId] = 1;
  }
  loadEquipment(project, state, slot, itemId);
  state.appliedEquipmentActions.push(`${actionIndex}:${action}`);
  return {
    kind: "equipment",
    itemId,
    summary: action
  };
}

function applyDoor(
  project: ProjectData,
  state: ReplayState,
  doorId: string,
  actionIndex: number,
  position: TraceEvent["position"]
): ReplayEventEffect {
  const key = doorId === "yellowDoor" ? "yellowKey" : doorId === "blueDoor" ? "blueKey" : doorId === "redDoor" ? "redKey" : undefined;
  if (!key) {
    state.unsupported.push(`${actionIndex}: unsupported door ${doorId}`);
    return {
      kind: "doorUnsupported",
      doorId,
      summary: `unsupported door ${doorId}`
    };
  }
  state.clearedCells.add(positionKey(position.floorId, position.x, position.y));
  state.items[key] = (state.items[key] ?? 0) - 1;
  if (state.items[key] < 0) {
    state.infeasible.push(`${actionIndex}: opened ${doorId} with negative ${key}`);
  }
  const delta = directionDelta(position.direction);
  const autoGemPickups = applyAutoGemFrom(
    project,
    state,
    position.floorId,
    { x: position.x - delta.x, y: position.y - delta.y },
    actionIndex,
    position.direction
  );
  return {
    kind: "door",
    doorId,
    itemId: key,
    summary: `opened ${doorId}; ${key}=${state.items[key]}${autoGemPickups.length > 0 ? `; autoGem=${autoGemPickups.join(",")}` : ""}`
  };
}

function applyBattle(
  project: ProjectData,
  state: ReplayState,
  enemyId: string,
  actionIndex: number,
  position: TraceEvent["position"]
): ReplayEventEffect {
  const enemy = project.enemys[enemyId];
  if (!enemy) {
    state.unsupported.push(`${actionIndex}: missing enemy definition ${enemyId}`);
    return {
      kind: "battleError",
      enemyId,
      summary: `missing enemy definition ${enemyId}`
    };
  }

  const hpBefore = state.base.hp;
  const realBefore = realStats(project, state);
  const levelUpStart = state.levelUps.length;
  const damageInfo = getAnonStoryDamage(project, state, enemy);
  if (!damageInfo) {
    state.infeasible.push(`${actionIndex}: ${enemyId} is not battleable under modeled stats`);
    return {
      kind: "battleError",
      enemyId,
      ...(enemy.name !== undefined ? { enemyName: enemy.name } : {}),
      hpBefore,
      realAtkBefore: realBefore.atk,
      realDefBefore: realBefore.def,
      realMdefBefore: realBefore.mdef,
      monHp: enemy.hp,
      monAtk: enemy.atk,
      monDef: enemy.def,
      summary: `${enemyId} is not battleable under modeled stats`
    };
  }
  if (!damageInfo.canBattle || damageInfo.damage >= state.base.hp) {
    state.blockedBattleAttempts.push(`${actionIndex}: ${enemyId} blocked; damage=${damageInfo.damage}, hp=${state.base.hp}, canBattle=${damageInfo.canBattle}`);
    state.blockedBattleActionIndices.add(actionIndex);
    return {
      kind: "battleBlocked",
      enemyId,
      ...(enemy.name !== undefined ? { enemyName: enemy.name } : {}),
      damage: damageInfo.damage,
      turn: damageInfo.turn,
      canBattle: damageInfo.canBattle,
      hpBefore,
      hpAfter: state.base.hp,
      realAtkBefore: realBefore.atk,
      realDefBefore: realBefore.def,
      realMdefBefore: realBefore.mdef,
      monHp: enemy.hp,
      monAtk: enemy.atk,
      monDef: enemy.def,
      summary: `${enemyId} blocked; damage=${damageInfo.damage}, hp remains ${state.base.hp}`
    };
  }

  state.battleCount += 1;
  state.base.hp -= damageInfo.damage;
  state.clearedCells.add(positionKey(position.floorId, position.x, position.y));
  state.battleDamage += damageInfo.damage;
  state.base.money += Math.floor(enemy.money ?? 0);
  state.base.exp += Math.floor(enemy.exp ?? 0);
  applyModeledLevelUps(project, state, actionIndex);
  const autoGemPickups = applyAutoGem(project, state, position, actionIndex);
  return {
    kind: "battle",
    enemyId,
    ...(enemy.name !== undefined ? { enemyName: enemy.name } : {}),
    damage: damageInfo.damage,
    turn: damageInfo.turn,
    canBattle: damageInfo.canBattle,
    hpBefore,
    hpAfter: state.base.hp,
    realAtkBefore: realBefore.atk,
    realDefBefore: realBefore.def,
    realMdefBefore: realBefore.mdef,
    monHp: enemy.hp,
    monAtk: enemy.atk,
    monDef: enemy.def,
    moneyReward: Math.floor(enemy.money ?? 0),
    expReward: Math.floor(enemy.exp ?? 0),
    levelUps: state.levelUps.slice(levelUpStart),
    summary: `${enemyId} damage=${damageInfo.damage}, hp ${hpBefore}->${state.base.hp}${autoGemPickups.length > 0 ? `; autoGem=${autoGemPickups.join(",")}` : ""}`
  };
}

function applyModeledLevelUps(project: ProjectData, state: ReplayState, actionIndex: number): void {
  for (;;) {
    const next = project.data.firstData.levelUp?.[state.base.lv];
    if (!next) return;
    const need = Number.parseInt(next.need ?? "", 10);
    if (!Number.isFinite(need) || state.base.exp < need) return;

    state.base.lv += 1;
    if (next.clear) state.base.exp -= need;
    state.levelUps.push(`lv=${state.base.lv}:${next.title ?? ""}`);
    state.pendingLevelUpActions.push(...(next.action ?? []));
    state.pendingLevelUpAfterAction = actionIndex;
  }
}

function applyAutoGem(
  project: ProjectData,
  state: ReplayState,
  battlePosition: TraceEvent["position"],
  actionIndex: number
): string[] {
  if (!truthy(state.flags.autoGem)) return [];
  const delta = directionDelta(battlePosition.direction);
  const start = { x: battlePosition.x - delta.x, y: battlePosition.y - delta.y };
  return applyAutoGemFrom(project, state, battlePosition.floorId, start, actionIndex, battlePosition.direction);
}

function applyAutoGemFrom(
  project: ProjectData,
  state: ReplayState,
  floorId: string,
  start: { x: number; y: number },
  actionIndex: number,
  direction: Direction
): string[] {
  if (!truthy(state.flags.autoGem)) return [];
  const floor = project.floors[floorId];
  if (!floor) return [];
  const queue = [start];
  const seen = new Set<string>();
  const picked: string[] = [];

  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) continue;
    const key = `${current.x},${current.y}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (!autoGemPassable(project, state, floorId, current.x, current.y)) continue;

    const tile = tileAt(project, floorId, current.x, current.y);
    const locKey = positionKey(floorId, current.x, current.y);
    if (tile?.cls === "items" && tile.id && !state.clearedCells.has(locKey) && !floor.afterGetItem?.[key]) {
      applyItemPickup(project, state, tile.id, floorId, actionIndex, {
        floorId,
        x: current.x,
        y: current.y,
        direction
      });
      picked.push(`${tile.id}@${key}`);
    }

    for (const direction of ["up", "right", "down", "left"] as const) {
      const step = directionDelta(direction);
      queue.push({ x: current.x + step.x, y: current.y + step.y });
    }
  }
  return picked;
}

function applyFloorItemCounts(project: ProjectData, state: ReplayState, floorId: string): void {
  const floor = project.floors[floorId];
  if (!floor) return;
  let gemCount = 0;
  let keyCount = 0;
  let doorCount = 0;
  for (let y = 0; y < floor.map.length; y += 1) {
    const row = floor.map[y];
    if (!row) continue;
    for (let x = 0; x < row.length; x += 1) {
      const locKey = positionKey(floorId, x, y);
      if (state.clearedCells.has(locKey) || state.hiddenCells.has(locKey)) continue;
      const tile = tileAt(project, floorId, x, y);
      const id = tile?.id;
      if (!id) continue;
      const itemName = project.items[id]?.name;
      if (itemName?.includes("宝石")) gemCount += 1;
      if (id === "yellowKey") keyCount += 1;
      else if (id === "blueKey") keyCount += 3;
      else if (id === "redKey") keyCount += 10;
      if (id === "yellowDoor") doorCount += 1;
      else if (id === "blueDoor") doorCount += 3;
      else if (id === "redDoor") doorCount += 10;
    }
  }
  state.flags.gemCount = gemCount;
  state.flags.keyCount = keyCount;
  state.flags.doorCount = doorCount;
}

function autoGemPassable(project: ProjectData, state: ReplayState, floorId: string, x: number, y: number): boolean {
  const floor = project.floors[floorId];
  if (!floor || y < 0 || y >= floor.map.length) return false;
  const row = floor.map[y];
  if (!row || x < 0 || x >= row.length) return false;
  const locKey = positionKey(floorId, x, y);
  if (state.clearedCells.has(locKey)) return true;
  if (floor.events?.[`${x},${y}`] && !state.hiddenCells.has(locKey)) return false;
  const tile = tileAt(project, floorId, x, y);
  if (!tile) return true;
  if (tile.cls === "items" && !floor.afterGetItem?.[`${x},${y}`]) return true;
  return tile.canPass === true;
}

function tileAt(project: ProjectData, floorId: string, x: number, y: number): (H5MotaMapEntry & { tile: number }) | undefined {
  const tile = project.floors[floorId]?.map[y]?.[x];
  if (!tile) return undefined;
  const entry = project.maps[String(tile)];
  if (!entry) return { tile };
  return { tile, ...entry };
}

function directionDelta(direction: Direction): { x: number; y: number } {
  if (direction === "up") return { x: 0, y: -1 };
  if (direction === "down") return { x: 0, y: 1 };
  if (direction === "left") return { x: -1, y: 0 };
  return { x: 1, y: 0 };
}

function applyPendingLevelUpActions(project: ProjectData, state: ReplayState, actionIndex: number): void {
  const afterAction = state.pendingLevelUpAfterAction;
  if (afterAction === undefined || actionIndex <= afterAction) return;
  const actions = state.pendingLevelUpActions.splice(0);
  delete state.pendingLevelUpAfterAction;
  for (const action of actions) {
    if (action.type === "setValue") applySetValueToStatus(state, action);
    else state.unsupported.push(`${actionIndex}: unsupported delayed levelUp action ${action.type ?? "unknown"}`);
  }
}

function groupTraceEventsByAction(events: TraceEvent[]): Map<number, TraceEvent[]> {
  const grouped = new Map<number, TraceEvent[]>();
  for (const event of events) {
    const list = grouped.get(event.actionIndex) ?? [];
    list.push(event);
    grouped.set(event.actionIndex, list);
  }
  return grouped;
}

function makeDebugSnapshot(
  project: ProjectData,
  state: ReplayState,
  event: TraceEvent,
  phase: "before" | "after",
  effect?: ReplayEventEffect
): ReplayDebugSnapshot {
  const equipment = Object.fromEntries(
    Object.entries(state.equipment)
      .filter(([, itemId]) => itemId !== undefined)
      .map(([slot, itemId]) => [slot, itemId as string])
  );
  const snapshot: ReplayDebugSnapshot = {
    actionIndex: event.actionIndex,
    action: event.action,
    kind: event.kind,
    phase,
    position: { ...event.position },
    hiddenCell: state.hiddenCells.has(positionKey(event.position.floorId, event.position.x, event.position.y)),
    state: makeDebugState(project, state, equipment)
  };
  if (event.tile !== undefined) snapshot.tile = { ...event.tile };
  if (effect !== undefined) snapshot.effect = effect;
  return snapshot;
}

function makeBoundarySnapshot(
  project: ProjectData,
  state: ReplayState,
  boundary: RouteTraceReport["boundaries"][number]
): ReplayBoundarySnapshot {
  const equipment = Object.fromEntries(
    Object.entries(state.equipment)
      .filter(([, itemId]) => itemId !== undefined)
      .map(([slot, itemId]) => [slot, itemId as string])
  );
  return {
    actionIndex: boundary.actionIndex,
    action: boundary.action,
    position: { ...boundary.position },
    eventKinds: [...boundary.eventKinds],
    eventCount: boundary.eventCount,
    state: makeDebugState(project, state, equipment)
  };
}

function makeDebugState(
  project: ProjectData,
  state: ReplayState,
  equipment: Record<string, string>
): ReplayDebugState {
  return {
    base: { ...state.base },
    real: realStats(project, state),
    items: sortedPositiveItems(state.items),
    equipment,
    flags: { ...state.flags },
    mapState: {
      clearedCells: [...state.clearedCells].sort(),
      hiddenCells: [...state.hiddenCells].sort()
    },
    counters: {
      battleDamage: state.battleDamage,
      battleCount: state.battleCount,
      itemCount: state.itemCount,
      shopCount: state.shopCount,
      unsupportedCount: state.unsupported.length,
      infeasibleCount: state.infeasible.length
    }
  };
}

function applySetValueToStatus(state: ReplayState, action: H5MotaEventAction): void {
  if (!action.name?.startsWith("status:")) return;
  const key = action.name.substring("status:".length) as keyof ReplayStats;
  if (!(key in state.base)) return;
  const value = evaluateNumericExpression(undefined, state, action.value);
  state.base[key] = applyOperator(numeric(state.base[key]), value, action.operator);
}

function applyItemEffect(project: ProjectData, state: ReplayState, effect: string, floorId: string): boolean {
  if (effect.trim() === "") return true;
  const ratio = project.floors[floorId]?.ratio ?? 1;
  let applied = false;
  for (const statement of effect.split(/\n|;/).map(value => value.trim()).filter(Boolean)) {
    const add = /^core\.status\.hero\.(hp|atk|def|mdef)\s*\+=\s*core\.values\.(\w+)\s*\*\s*core\.status\.thisMap\.ratio(?:\s*\*\s*([0-9.]+))?$/.exec(statement);
    if (add) {
      const stat = add[1] as keyof ReplayStats;
      const valueKey = add[2] ?? "";
      const multiplier = add[3] === undefined ? 1 : Number.parseFloat(add[3]);
      state.base[stat] = numeric(state.base[stat]) + (project.data.values[valueKey] ?? 0) * ratio * multiplier;
      applied = true;
      continue;
    }
    const directAdd = /^core\.status\.hero\.(hp|atk|def|mdef)\s*\+=\s*([0-9.]+)$/.exec(statement);
    if (directAdd) {
      const stat = directAdd[1] as keyof ReplayStats;
      state.base[stat] = numeric(state.base[stat]) + Number.parseFloat(directAdd[2] ?? "0");
      applied = true;
      continue;
    }
    return false;
  }
  return applied;
}

function getAnonStoryDamage(project: ProjectData, state: ReplayState, enemy: H5MotaEnemy): BattleDamageInfo | undefined {
  const special = specialSet(enemy.special);
  if (special.has(20)) return undefined;

  const real = realStats(project, state);
  let heroHp = state.base.hp;
  let heroAtk = real.atk;
  let heroDef = real.def;
  let heroMdef = real.mdef;
  let monHp = enemy.hp;
  let monAtk = enemy.atk;
  let monDef = enemy.def;
  let enemyValue = enemy.value ?? 0;
  const enemyBreakArmor = enemy.breakArmor ?? 0;
  const enemyPurify = enemy.purify ?? 0;
  const enemyCounterAttack = enemy.counterAttack ?? 0;
  let enemyN = enemy.n ?? 1;
  const enemyAtkValue = enemy.atkValue ?? 1;

  if (special.has(2)) heroDef = 0;
  if (special.has(7)) heroDef *= 1 - (enemyBreakArmor || 0) / 100;
  if (special.has(9)) heroMdef *= 1 - (enemyPurify || 100) / 100;
  if (special.has(13)) {
    heroAtk *= 1 - enemyValue / 100;
    heroDef *= 1 - enemyValue / 100;
  }
  if (special.has(33)) {
    const temp = heroAtk;
    heroAtk = heroDef;
    heroDef = temp;
  }
  if (special.has(4)) enemyN *= 2;
  if (special.has(5)) enemyN *= 3;
  if (special.has(34)) monAtk *= enemyValue / 100;
  if (special.has(44)) heroHp *= 1 - enemyValue / 100;

  heroHp = Math.floor(Math.max(0, heroHp));
  heroAtk = Math.floor(Math.max(0, heroAtk));
  heroDef = Math.floor(Math.max(0, heroDef));
  heroMdef = Math.floor(Math.max(0, heroMdef));
  monHp = Math.floor(monHp);
  monAtk = Math.floor(monAtk);
  monDef = Math.floor(monDef);

  let turn = 0;
  let ehp = monHp;
  let damage = 0;
  let firstDamage = true;
  let multi = 1;

  const equip0 = state.equipment[0];
  const equip1 = state.equipment[1];

  if (special.has(65)) {
    monDef += Math.floor(heroAtk * (enemyValue / 100));
  }

  const heroAttack = (battleTurn: number): number => {
    if (battleTurn === 0 && special.has(41)) return 0;
    const currentHeroAtk = Math.floor(heroAtkWithNoSkill(heroAtk));
    let perDamage = Math.floor(heroAtk - monDef);
    if (perDamage < 0) perDamage = 0;
    if (special.has(8)) perDamage *= 1 - enemyCounterAttack / 100;
    if (special.has(64)) perDamage = Math.min(perDamage, monHp * enemyValue / 100);
    let extraDamage = 0;
    if (equip0 === "S4") extraDamage += Math.floor(currentHeroAtk * 0.05);
    perDamage += extraDamage;
    return Math.floor(perDamage);
  };

  const enemyAttack = (): number => {
    const monAtkFloor = Math.floor(monAtk);
    let perDamage = Math.max(0, Math.floor(monAtkFloor - heroDef));
    let strangeAttack = 0;
    if (special.has(12)) strangeAttack += enemyValue;
    if (equip1 === "E2") strangeAttack *= 0.5;
    perDamage += monAtkFloor * ((strangeAttack || 0) / 100);
    if (special.has(28) && heroAtk > 0) {
      perDamage *= Math.floor(monAtkFloor / heroAtk * 100) / 100;
    }
    if (special.has(37) && heroDef > 0) {
      perDamage *= Math.floor(monDef / heroDef * 100) / 100;
    }
    if (special.has(30)) multi *= enemyValue / 100;
    perDamage = Math.floor(perDamage);
    firstDamage = false;
    return perDamage;
  };

  const heroCanAttack = (battleTurn: number): boolean => {
    if (special.has(1) && battleTurn === 1) return false;
    if (special.has(49) && battleTurn % 2 === 0) return false;
    if (special.has(50) && battleTurn % 2 === 1) return false;
    return true;
  };
  const enemyCanAttack = (battleTurn: number): boolean => {
    if (special.has(34) && battleTurn % enemyAtkValue !== 0) return false;
    return true;
  };

  let canBattle = true;
  while (turn <= 300) {
    turn += 1;
    if (heroCanAttack(turn)) {
      ehp -= heroAttack(turn);
    }
    if (ehp <= 0) break;
    for (let i = 0; i < enemyN; i += 1) {
      if (enemyCanAttack(turn)) {
        let monPerDamage = enemyAttack();
        if (special.has(32)) ehp += monPerDamage * (enemyValue / 100);
        if (special.has(30)) monPerDamage *= multi;
        if (ehp > monHp) ehp = monHp;
        if (monPerDamage < 0) monPerDamage = 0;
        if (damage > 0) {
          const hard = numeric(state.flags.hard ?? 1);
          if (hard === 1) monPerDamage *= 0.6;
          if (hard === 2) monPerDamage *= 0.85;
        }
        damage += monPerDamage;
      }
    }
    if (damage - heroMdef >= heroHp) canBattle = false;
    if (special.has(35)) {
      heroDef *= 1 - enemyValue / 100;
    }
    if (special.has(36)) {
      heroAtk = Math.max(0, heroAtk - (enemy.defValue ?? 0));
    }
  }

  if (firstDamage) {
    // Keep TypeScript from treating firstDamage as write-only; the flag mirrors the source formula.
  }
  if (turn === 301 || damage > 2_147_483_647) return undefined;
  if (special.has(55)) damage += 0;
  if (!special.has(59)) damage -= heroMdef;
  damage = Math.max(0, Math.floor(damage));
  if (special.has(22)) damage += enemy.damage ?? 0;

  return {
    damage,
    turn: Math.floor(turn),
    canBattle
  };
}

function heroAtkWithNoSkill(value: number): number {
  return value;
}

function buildTerminalScoreReport(
  project: ProjectData,
  state: ReplayState,
  finalPosition: RouteTraceReport["summary"]["finalPosition"]
): TerminalScoreReport {
  const evidence = terminalScoreEvidence(project);
  const hp = state.base.hp;
  const money = state.base.money;
  const yellowKey = state.items.yellowKey ?? 0;
  const moneyMultiplier = 1000;
  const yellowKeyMultiplier = 1_000_000;
  const moneyScore = money * moneyMultiplier;
  const yellowKeyScore = yellowKey * yellowKeyMultiplier;
  const total = hp + moneyScore + yellowKeyScore;
  const warnings: string[] = [];
  const atMt25Entry = finalPosition.floorId === "MT25" && finalPosition.x === 6 && finalPosition.y === 11;
  const atScoreEvent = finalPosition.floorId === "MT25" && finalPosition.x === 0 && finalPosition.y === 2;
  if (!atScoreEvent) {
    warnings.push("supplied route does not reach the MT25 score event; score is formula-applied to the current replay state");
  }
  if (!evidence.eventVerified) {
    warnings.push("MT25 score event structure did not match the expected AnonStory formula exactly");
  }
  if (state.base.exp < 656) {
    warnings.push("status:exp is below the MT25 boss gate threshold 656");
  }

  const report: TerminalScoreReport = {
    eventId: "AnonStory.MT25.0,2.score",
    eventVerified: evidence.eventVerified,
    formula: "hero.hp + hero.money * 1000 + item:yellowKey * 1000000",
    sourceEvent: {
      floorId: "MT25",
      x: 0,
      y: 2
    },
    components: {
      hp,
      money,
      moneyMultiplier,
      moneyScore,
      yellowKey,
      yellowKeyMultiplier,
      yellowKeyScore,
      total
    },
    recordChoice: {
      text: "是",
      hpAfterRecord: total,
      modeledSetValues: evidence.modeledSetValues
    },
    preconditions: {
      finalPosition,
      atMt25Entry,
      atScoreEvent,
      exp: state.base.exp,
      expGateSatisfied: state.base.exp >= 656,
      retainedYellowKeys: yellowKey,
      warnings
    }
  };
  if (evidence.changeFloor) report.changeFloor = evidence.changeFloor;
  return report;
}

function terminalScoreEvidence(project: ProjectData): {
  eventVerified: boolean;
  modeledSetValues: string[];
  changeFloor?: NonNullable<TerminalScoreReport["changeFloor"]>;
} {
  const event = project.floors.MT25?.events?.["0,2"];
  const modeledSetValues: string[] = [];
  const changeFloors: NonNullable<TerminalScoreReport["changeFloor"]>[] = [];
  collectTerminalScoreEvidence(event, modeledSetValues, changeFloors);
  const hasMoney = modeledSetValues.includes("status:hp += (status:money*1000)");
  const hasYellowKey = modeledSetValues.includes("status:hp += (item:yellowKey*1000000)");
  const changeFloor = changeFloors.find(entry => entry.floorId === "MT26");
  const result: {
    eventVerified: boolean;
    modeledSetValues: string[];
    changeFloor?: NonNullable<TerminalScoreReport["changeFloor"]>;
  } = {
    eventVerified: hasMoney && hasYellowKey && changeFloor !== undefined,
    modeledSetValues
  };
  if (changeFloor) result.changeFloor = changeFloor;
  return result;
}

function collectTerminalScoreEvidence(
  value: unknown,
  modeledSetValues: string[],
  changeFloors: NonNullable<TerminalScoreReport["changeFloor"]>[]
): void {
  if (Array.isArray(value)) {
    for (const entry of value) collectTerminalScoreEvidence(entry, modeledSetValues, changeFloors);
    return;
  }
  if (!isRecord(value)) return;
  if (value.type === "setValue" && value.name === "status:hp" && typeof value.value === "string") {
    modeledSetValues.push(`status:hp ${value.operator ?? "="} ${value.value}`);
  }
  if (value.type === "changeFloor" && typeof value.floorId === "string") {
    const loc = eventActionLocations(value.loc);
    const first = loc[0] ?? { x: 0, y: 0 };
    const direction = isDirectionValue(value.direction) ? value.direction : "up";
    changeFloors.push({
      floorId: value.floorId,
      x: first.x,
      y: first.y,
      direction
    });
  }
  for (const key of ["true", "false", "action", "data", "caseList", "choices"] as const) {
    collectTerminalScoreEvidence(value[key], modeledSetValues, changeFloors);
  }
}

function isDirectionValue(value: unknown): value is Direction {
  return value === "up" || value === "down" || value === "left" || value === "right";
}

function realStats(project: ProjectData, state: ReplayState): Pick<ReplayStats, "atk" | "def" | "mdef"> {
  return {
    atk: Math.floor(state.base.atk * buffValue(state, "atk")),
    def: Math.floor(state.base.def * buffValue(state, "def")),
    mdef: Math.floor(state.base.mdef * buffValue(state, "mdef"))
  };
}

function loadEquipment(project: ProjectData, state: ReplayState, slot: number, itemId: string | undefined): void {
  const oldItemId = state.equipment[slot];
  if (oldItemId) {
    applyEquipmentDelta(project, state, oldItemId, -1);
    addItem(state, oldItemId, 1);
  }
  if (itemId) {
    applyEquipmentDelta(project, state, itemId, 1);
    addItem(state, itemId, -1);
    state.equipment[slot] = itemId;
  } else {
    delete state.equipment[slot];
  }
}

function applyEquipmentDelta(project: ProjectData, state: ReplayState, itemId: string, sign: 1 | -1): void {
  const equip = project.items[itemId]?.equip;
  if (!equip) return;
  for (const key of ["hp", "atk", "def", "mdef"] as const) {
    const value = equip.value?.[key] ?? 0;
    if (value !== 0) state.base[key] += sign * value;
  }
  for (const key of ["atk", "def", "mdef"] as const) {
    const percentage = equip.percentage?.[key] ?? 0;
    if (percentage !== 0) addBuff(state, key, sign * percentage / 100);
  }
}

function addBuff(state: ReplayState, stat: "atk" | "def" | "mdef", delta: number): void {
  const key = `__${stat}_buff__`;
  state.flags[key] = Number.parseFloat((buffValue(state, stat) + delta).toFixed(3));
}

function buffValue(state: ReplayState, stat: "atk" | "def" | "mdef"): number {
  return numeric(state.flags[`__${stat}_buff__`] ?? 1);
}

function addItem(state: ReplayState, itemId: string, count: number): void {
  state.items[itemId] = (state.items[itemId] ?? 0) + count;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function initialHiddenCells(project: ProjectData): Set<string> {
  const hidden = new Set<string>();
  for (const floor of Object.values(project.floors)) {
    collectHiddenCells(hidden, floor.firstArrive ?? [], floor.floorId);
  }
  return hidden;
}

function collectHiddenCells(hidden: Set<string>, value: unknown, currentFloorId: string): void {
  if (Array.isArray(value)) {
    for (const entry of value) collectHiddenCells(hidden, entry, currentFloorId);
    return;
  }
  if (!isRecord(value)) return;
  if (value.type === "hide" && Array.isArray(value.loc)) {
    const floorId = typeof value.floorId === "string" ? value.floorId : currentFloorId;
    for (const loc of value.loc) {
      if (Array.isArray(loc) && loc.length >= 2) {
        const x = numeric(loc[0]);
        const y = numeric(loc[1]);
        hidden.add(positionKey(floorId, x, y));
      }
    }
  }
  for (const key of ["true", "false", "action", "data", "caseList"] as const) {
    collectHiddenCells(hidden, value[key], currentFloorId);
  }
}

function collectSkipStoryHiddenCells(hidden: Set<string>, value: unknown, currentFloorId: string, active = false): void {
  if (Array.isArray(value)) {
    for (const entry of value) collectSkipStoryHiddenCells(hidden, entry, currentFloorId, active);
    return;
  }
  if (!isRecord(value)) return;
  if (value.type === undefined) {
    for (const entry of Object.values(value)) collectSkipStoryHiddenCells(hidden, entry, currentFloorId, active);
    return;
  }
  const condition = String(value.condition ?? "").trim().replace(/^\((.*)\)$/, "$1").trim();
  const isSkipStoryBranch = value.type === "if" && condition === "flag:跳过剧情";
  if (isSkipStoryBranch) {
    collectSkipStoryHiddenCells(hidden, value.true, currentFloorId, true);
    return;
  }
  if (active && value.type === "hide" && Array.isArray(value.loc)) {
    const floorId = typeof value.floorId === "string" ? value.floorId : currentFloorId;
    for (const loc of value.loc) {
      if (Array.isArray(loc) && loc.length >= 2) {
        const x = numeric(loc[0]);
        const y = numeric(loc[1]);
        hidden.add(positionKey(floorId, x, y));
      }
    }
  }
  for (const key of ["true", "false", "action", "data", "caseList"] as const) {
    collectSkipStoryHiddenCells(hidden, value[key], currentFloorId, active);
  }
}

function positionKey(floorId: string, x: number, y: number): string {
  return `${floorId}:${x},${y}`;
}

function difficultyFlag(hard: string): number {
  if (/easy/i.test(hard)) return 1;
  if (/normal/i.test(hard)) return 2;
  if (/hard/i.test(hard)) return 3;
  if (/expert/i.test(hard)) return 4;
  return 1;
}

function routeConstrainedAcquisitionCost(itemId: string): number {
  if (itemId === "S2") return 400;
  if (itemId === "S4") return 1200;
  if (itemId === "E1") return 600;
  return 0;
}

function evaluateCondition(state: ReplayState, condition: unknown): boolean {
  const text = String(condition ?? "").trim();
  if (text === "1" || text === "true") return true;
  if (text === "0" || text === "false" || text === "") return false;
  const unwrapped = unwrapParens(text);
  const notFlag = /^!flag:(.+)$/.exec(unwrapped);
  if (notFlag) return !truthy(state.flags[notFlag[1] ?? ""]);
  const flag = /^flag:(.+)$/.exec(unwrapped);
  if (flag) return truthy(state.flags[flag[1] ?? ""]);
  const eq = /^flag:(.+)===(.+)$/.exec(unwrapped);
  if (eq) return String(state.flags[eq[1] ?? ""]) === stripQuotes(eq[2] ?? "");
  return false;
}

function evaluateValue(state: ReplayState, value: unknown): number | string {
  if (typeof value === "number") return value;
  const text = String(value ?? "").trim();
  const flag = /^flag:(.+)$/.exec(unwrapParens(text));
  if (flag) return state.flags[flag[1] ?? ""] as number | string | boolean ? Number(state.flags[flag[1] ?? ""]) || String(state.flags[flag[1] ?? ""]) : 0;
  const parsed = Number.parseFloat(stripQuotes(text));
  return Number.isFinite(parsed) ? parsed : stripQuotes(text);
}

function evaluateNumericExpression(project: ProjectData | undefined, state: ReplayState, value: unknown): number {
  if (typeof value === "number") return value;
  const text = unwrapParens(String(value ?? "").trim());
  const itemExpr = /^item:(\w+)\s*\*\s*([0-9.]+)$/.exec(text);
  if (itemExpr) return (state.items[itemExpr[1] ?? ""] ?? 0) * Number.parseFloat(itemExpr[2] ?? "0");
  const moneyExpr = /^status:money\s*\*\s*([0-9.]+)$/.exec(text);
  if (moneyExpr) return state.base.money * Number.parseFloat(moneyExpr[1] ?? "0");
  const coreValue = /^core\.values\.(\w+)$/.exec(text);
  if (project && coreValue) return project.data.values[coreValue[1] ?? ""] ?? 0;
  return numeric(text);
}

function applyOperator(current: number, value: number, operator?: string): number {
  if (operator === "+=") return current + value;
  if (operator === "-=") return current - value;
  if (operator === "*=") return current * value;
  if (operator === "/=") return current / value;
  return value;
}

function unwrapParens(value: string): string {
  let text = value.trim();
  while (text.startsWith("(") && text.endsWith(")")) {
    text = text.slice(1, -1).trim();
  }
  return text;
}

function stripQuotes(value: string): string {
  return value.replace(/^['"]|['"]$/g, "");
}

function truthy(value: unknown): boolean {
  if (typeof value === "number") return value !== 0;
  if (typeof value === "string") return value !== "" && value !== "0" && value !== "false";
  return Boolean(value);
}

function specialSet(value: number | number[] | undefined): Set<number> {
  if (Array.isArray(value)) return new Set(value.filter(entry => entry !== 0));
  if (value === undefined || value === 0) return new Set();
  return new Set([value]);
}

function sortedPositiveItems(items: Record<string, number>): Record<string, number> {
  return Object.fromEntries(
    Object.entries(items)
      .filter(([, count]) => count !== 0)
      .sort(([left], [right]) => left.localeCompare(right))
  );
}

function unique(values: string[]): string[] {
  return [...new Set(values)].sort();
}

function sameNumberSet(left: Set<number>, right: Set<number>): boolean {
  if (left.size !== right.size) return false;
  for (const value of left) {
    if (!right.has(value)) return false;
  }
  return true;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function numeric(value: unknown): number {
  if (typeof value === "number") return value;
  if (typeof value === "string") {
    const parsed = Number.parseFloat(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

async function readDecodedRoute(filePath: string): Promise<DecodedH5Route> {
  return JSON.parse(await readFile(filePath, "utf8")) as DecodedH5Route;
}

async function loadProject(root: string): Promise<ProjectData> {
  const projectDir = await resolveProjectDir(root);
  const data = await loadVarAssignment<H5MotaData>(join(projectDir, "data.js"), "data_");
  const maps = await loadVarAssignment<Record<string, H5MotaMapEntry>>(join(projectDir, "maps.js"), "maps_");
  const enemys = await loadVarAssignment<Record<string, H5MotaEnemy>>(join(projectDir, "enemys.js"), "enemys_");
  const items = await loadVarAssignment<Record<string, H5MotaItem>>(join(projectDir, "items.js"), "items_");
  const floors: Record<string, H5MotaFloor> = {};
  for (const floorId of data.main.floorIds) {
    floors[floorId] = await loadFloor(join(projectDir, "floors", `${floorId}.js`), floorId);
  }
  return { data, maps, enemys, items, floors };
}

async function loadFloor(filePath: string, floorId: string): Promise<H5MotaFloor> {
  const code = await readFile(filePath, "utf8");
  const sandbox = {
    main: {
      floors: {} as Record<string, H5MotaFloor>
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox, {
    filename: filePath,
    timeout: 1000,
    displayErrors: true
  });
  const floor = sandbox.main.floors[floorId];
  if (!floor) {
    throw new Error(`Cannot find floor '${floorId}' in ${filePath}`);
  }
  return floor;
}

async function resolveProjectDir(root: string): Promise<string> {
  try {
    await readFile(join(root, "project", "data.js"), "utf8");
    return join(root, "project");
  } catch {
    await readFile(join(root, "data.js"), "utf8");
    return root;
  }
}

async function loadVarAssignment<T>(filePath: string, variablePrefix: string): Promise<T> {
  const code = await readFile(filePath, "utf8");
  const sandbox: Record<string, unknown> = Object.create(null);
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox, {
    filename: filePath,
    timeout: 1000,
    displayErrors: true
  });
  const variableName = Object.keys(sandbox).find(key => key.startsWith(variablePrefix));
  if (!variableName) {
    throw new Error(`Cannot find variable prefix '${variablePrefix}' in ${filePath}`);
  }
  return sandbox[variableName] as T;
}
