import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import vm from "node:vm";
import type { DecodedH5Route } from "./route.js";

interface H5MotaData {
  firstData: {
    floorId: string;
    hero: {
      loc: {
        x: number;
        y: number;
        direction: Direction;
      };
    };
  };
  main: {
    floorIds: string[];
  };
}

interface H5MotaMapEntry {
  cls?: string;
  id?: string;
  canPass?: boolean;
  trigger?: string;
}

interface H5MotaNamedEntry {
  name?: string;
  text?: string;
}

interface H5MotaChangeFloor {
  floorId?: string;
  stair?: string;
  loc?: [number, number];
  direction?: Direction;
}

interface H5MotaFloor {
  floorId: string;
  title?: string;
  map: number[][];
  upFloor?: [number, number];
  downFloor?: [number, number];
  flyPoint?: [number, number];
  firstArrive?: unknown[];
  changeFloor?: Record<string, H5MotaChangeFloor>;
  events?: Record<string, unknown>;
  beforeBattle?: Record<string, unknown>;
  afterBattle?: Record<string, unknown>;
  afterGetItem?: Record<string, unknown>;
  afterOpenDoor?: Record<string, unknown>;
  autoEvent?: Record<string, unknown>;
}

type Direction = "up" | "down" | "left" | "right";

interface TracePosition {
  floorId: string;
  floorTitle?: string;
  x: number;
  y: number;
  direction: Direction;
}

interface TraceTile {
  tile: number;
  cls?: string;
  id?: string;
  displayName?: string;
}

interface TraceEvent {
  actionIndex: number;
  action: string;
  kind: string;
  position: TracePosition;
  tile?: TraceTile;
  note?: string;
}

interface TraceBoundary {
  actionIndex: number;
  action: string;
  position: TracePosition;
  eventKinds: string[];
  eventCount: number;
}

interface TraceSummary {
  routeLength: number;
  floorsTouched: string[];
  firstPartitionActions: number;
  finalPosition: TracePosition;
  firstPartitionTerminal: FirstPartitionTerminal;
  firstPartitionMonsterCoverage: MonsterCoverage;
  touchedByKind: Record<string, number>;
  uniqueEnemies: string[];
  uniqueItems: string[];
  shops: string[];
  equipmentActions: string[];
  unresolvedNotes: string[];
}

interface FirstPartitionTerminal {
  reachedMt25Entry: boolean;
  reachedMt26: boolean;
  mt26ActionIndex?: number;
  note: string;
}

interface MonsterCoverage {
  floors: string[];
  total: number;
  cleared: number;
  missing: MonsterLocation[];
}

interface MonsterLocation {
  floorId: string;
  floorTitle?: string;
  x: number;
  y: number;
  tile: number;
  enemyId: string;
  displayName?: string;
}

interface PendingChangeFloor {
  fromFloor: string;
  fromX: number;
  fromY: number;
  targetFloor: string;
  landing?: { x: number; y: number };
  direction?: Direction;
}

interface TraceState {
  floorId: string;
  x: number;
  y: number;
  direction: Direction;
  cleared: Set<string>;
  events: TraceEvent[];
  boundaries: TraceBoundary[];
  notes: string[];
  pendingChangeFloor?: PendingChangeFloor;
  coalescedDirectMoveThrough?: number;
  blockedBattleActions: Set<number>;
}

export interface RouteTraceReport {
  source: string;
  towerId: string;
  hard?: string;
  seed?: number;
  summary: TraceSummary;
  events: TraceEvent[];
  boundaries: TraceBoundary[];
}

interface ProjectData {
  data: H5MotaData;
  maps: Record<string, H5MotaMapEntry>;
  enemys: Record<string, H5MotaNamedEntry>;
  items: Record<string, H5MotaNamedEntry>;
  floors: Record<string, H5MotaFloor>;
}

export async function traceRouteAndWrite(options: {
  project: string;
  decodedRoute: string;
  out: string;
}): Promise<RouteTraceReport> {
  const report = await traceDecodedRoute(options);
  await mkdir(dirname(options.out), { recursive: true });
  await writeFile(options.out, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  return report;
}

export async function traceDecodedRoute(options: {
  project: string;
  decodedRoute: string;
}): Promise<RouteTraceReport> {
  return traceDecodedRouteWithBlockedBattles(options);
}

export async function traceDecodedRouteWithBlockedBattles(options: {
  project: string;
  decodedRoute: string;
  blockedBattleActions?: Set<number>;
}): Promise<RouteTraceReport> {
  const project = await loadProject(options.project);
  const route = JSON.parse(await readFile(options.decodedRoute, "utf8")) as DecodedH5Route;
  const initialLoc = project.data.firstData.hero.loc;
  const state: TraceState = {
    floorId: project.data.firstData.floorId,
    x: initialLoc.x,
    y: initialLoc.y,
    direction: initialLoc.direction,
    cleared: initialHiddenCells(project),
    events: [] as TraceEvent[],
    boundaries: [] as TraceBoundary[],
    notes: [] as string[],
    blockedBattleActions: options.blockedBattleActions ?? new Set<number>()
  };

  for (let actionIndex = 0; actionIndex < route.actions.length; actionIndex += 1) {
    const action = route.actions[actionIndex];
    if (!action) continue;
    const eventStart = state.events.length;
    applyTraceAction(project, state, actionIndex, action, route.actions);
    const newEvents = state.events.slice(eventStart);
    state.boundaries.push({
      actionIndex,
      action,
      position: currentPosition(project, state),
      eventKinds: newEvents.map(event => event.kind),
      eventCount: newEvents.length
    });
  }
  if (state.pendingChangeFloor) {
    applyPendingChangeFloor(project, state, route.actions.length, "<settle>");
  }

  const floorsTouched = unique(state.events.map(event => event.position.floorId));
  const touchedByKind: Record<string, number> = {};
  const uniqueEnemies = new Set<string>();
  const uniqueItems = new Set<string>();
  const shops: string[] = [];
  const equipmentActions: string[] = [];
  let firstPartitionActions = route.actions.length;
  let mt26ActionIndex: number | undefined;

  for (const event of state.events) {
    touchedByKind[event.kind] = (touchedByKind[event.kind] ?? 0) + 1;
    if (event.tile?.cls === "enemys" || event.tile?.cls === "enemy48") {
      if (event.tile.id) uniqueEnemies.add(event.tile.id);
    }
    if (event.tile?.cls === "items") {
      if (event.tile.id) uniqueItems.add(event.tile.id);
    }
    if (event.kind === "shop") shops.push(event.action);
    if (event.kind === "equipment") equipmentActions.push(event.action);
    if (event.position.floorId === "MT26") {
      firstPartitionActions = Math.min(firstPartitionActions, event.actionIndex);
      mt26ActionIndex = mt26ActionIndex === undefined ? event.actionIndex : Math.min(mt26ActionIndex, event.actionIndex);
    }
  }

  const finalPosition = currentPosition(project, state);
  const firstPartitionMonsterCoverage = monsterCoverage(project, firstPartitionFloorIds(project), state.cleared);
  const firstPartitionTerminal = terminalStatus(finalPosition, mt26ActionIndex);

  const report: RouteTraceReport = {
    source: options.decodedRoute,
    towerId: route.name,
    summary: {
      routeLength: route.routeLength,
      floorsTouched,
      firstPartitionActions,
      finalPosition,
      firstPartitionTerminal,
      firstPartitionMonsterCoverage,
      touchedByKind,
      uniqueEnemies: [...uniqueEnemies].sort(),
      uniqueItems: [...uniqueItems].sort(),
      shops,
      equipmentActions,
      unresolvedNotes: unique(state.notes)
    },
    events: state.events,
    boundaries: state.boundaries
  };
  if (route.hard !== undefined) report.hard = route.hard;
  if (route.seed !== undefined) report.seed = route.seed;
  return report;
}

function applyTraceAction(
  project: ProjectData,
  state: TraceState,
  actionIndex: number,
  action: string,
  actions: string[]
): void {
  void actions;

  applyPendingChangeFloor(project, state, actionIndex, action);

  if (isDirection(action)) {
    state.direction = action;
    const delta = directionDelta(action);
    const next = { x: state.x + delta.x, y: state.y + delta.y };
    if (!canEnter(project, state, state.floorId, next.x, next.y)) {
      if (triggerFrontCell(project, state, actionIndex, action, next.x, next.y)) {
        return;
      }
      pushEvent(project, state, actionIndex, action, "blockedMove", undefined, `${state.floorId}:${next.x},${next.y}`);
      return;
    }
    state.x = next.x;
    state.y = next.y;
    traceCurrentCell(project, state, actionIndex, action);
    maybeChangeFloor(project, state, actionIndex, action);
    return;
  }

  if (action.startsWith("move:")) {
    const target = parseMoveAction(action);
    if (!target) {
      pushEvent(project, state, actionIndex, action, "directMove", undefined, "invalid moveDirectly action");
      return;
    }
    pushEvent(project, state, actionIndex, action, "directMove", undefined, "moveDirectly target");
    const path = directMovePath(project, state, target);
    if (path.length === 0) {
      state.x = target.x;
      state.y = target.y;
      traceCurrentCell(project, state, actionIndex, action);
    } else {
      for (const step of path) {
        state.direction = directionBetween(state, step) ?? state.direction;
        state.x = step.x;
        state.y = step.y;
        traceCurrentCell(project, state, actionIndex, action);
      }
    }
    maybeChangeFloor(project, state, actionIndex, action);
    return;
  }

  if (action.startsWith("fly:")) {
    const toFloor = action.substring("fly:".length);
    const fromFloor = state.floorId;
    const landing = findFlyLanding(project, fromFloor, toFloor);
    if (!project.floors[toFloor]) {
      state.notes.push(`cannot resolve fly target floor ${fromFloor} -> ${toFloor}`);
    } else {
      const pending: PendingChangeFloor = {
        fromFloor,
        fromX: state.x,
        fromY: state.y,
        targetFloor: toFloor
      };
      if (landing) pending.landing = { x: landing.x, y: landing.y };
      state.pendingChangeFloor = pending;
    }
    if (!landing) {
      state.notes.push(`cannot infer fly landing for ${fromFloor} -> ${toFloor}`);
    }
    pushEvent(project, state, actionIndex, action, "fly", undefined, landing?.stair);
    return;
  }

  if (action.startsWith("turn:")) {
    const direction = action.substring("turn:".length);
    if (isDirection(direction)) state.direction = direction;
    pushEvent(project, state, actionIndex, action, "turn");
    return;
  }
  if (action === "turn") {
    pushEvent(project, state, actionIndex, action, "turn");
    return;
  }

  if (action.startsWith("shop:")) {
    pushEvent(project, state, actionIndex, action, "shop");
    return;
  }
  if (action.startsWith("equip:") || action.startsWith("unEquip:")) {
    pushEvent(project, state, actionIndex, action, "equipment");
    return;
  }
  if (action.startsWith("item:")) {
    pushEvent(project, state, actionIndex, action, "useItem");
    return;
  }
  if (action.startsWith("choices:") || action.startsWith("input:") || action.startsWith("input2:") || action === "no") {
    pushEvent(project, state, actionIndex, action, "eventInput", undefined, eventInputNote(action));
    return;
  }

  pushEvent(project, state, actionIndex, action, "other");
}

function currentPosition(
  project: ProjectData,
  state: { floorId: string; x: number; y: number; direction: Direction }
): TracePosition {
  const floor = project.floors[state.floorId];
  const position: TracePosition = {
    floorId: state.floorId,
    x: state.x,
    y: state.y,
    direction: state.direction
  };
  if (floor?.title !== undefined) position.floorTitle = floor.title;
  return position;
}

function terminalStatus(finalPosition: TracePosition, mt26ActionIndex: number | undefined): FirstPartitionTerminal {
  const reachedMt25Entry = finalPosition.floorId === "MT25" && finalPosition.x === 6 && finalPosition.y === 11;
  if (mt26ActionIndex !== undefined) {
    return {
      reachedMt25Entry,
      reachedMt26: true,
      mt26ActionIndex,
      note: "route trace reached MT26; first-partition terminal event is present in decoded actions"
    };
  }
  if (reachedMt25Entry) {
    return {
      reachedMt25Entry,
      reachedMt26: false,
      note: "route trace ends at the MT25 entry stair; MT25 boss/score event chain is not present in decoded actions"
    };
  }
  return {
    reachedMt25Entry,
    reachedMt26: false,
    note: "route trace does not reach MT26 and does not end at the known MT25 entry stair"
  };
}

function firstPartitionFloorIds(project: ProjectData): string[] {
  return project.data.main.floorIds.filter(floorId => {
    const match = /^MT(\d+)$/.exec(floorId);
    if (!match) return false;
    const index = Number.parseInt(match[1] ?? "", 10);
    return Number.isFinite(index) && index >= 0 && index <= 24;
  });
}

function monsterCoverage(project: ProjectData, floorIds: string[], cleared: Set<string>): MonsterCoverage {
  const placed = floorIds.flatMap(floorId => placedMonsters(project, floorId));
  const missing = placed.filter(monster => !cleared.has(positionKey(monster.floorId, monster.x, monster.y)));
  return {
    floors: floorIds,
    total: placed.length,
    cleared: placed.length - missing.length,
    missing
  };
}

function placedMonsters(project: ProjectData, floorId: string): MonsterLocation[] {
  const floor = project.floors[floorId];
  if (!floor) return [];
  const monsters: MonsterLocation[] = [];
  for (let y = 0; y < floor.map.length; y += 1) {
    const row = floor.map[y];
    if (!row) continue;
    for (let x = 0; x < row.length; x += 1) {
      const tile = tileAt(project, floorId, x, y);
      if (!tile?.id || (tile.cls !== "enemys" && tile.cls !== "enemy48")) continue;
      const monster: MonsterLocation = {
        floorId,
        x,
        y,
        tile: tile.tile,
        enemyId: tile.id
      };
      if (floor.title !== undefined) monster.floorTitle = floor.title;
      if (tile.displayName !== undefined) monster.displayName = tile.displayName;
      monsters.push(monster);
    }
  }
  return monsters;
}

function positionKey(floorId: string, x: number, y: number): string {
  return `${floorId}:${x},${y}`;
}

function eventInputNote(action: string): string | undefined {
  if (!action.startsWith("input2:")) return undefined;
  const payload = action.substring("input2:".length);
  try {
    const decoded = Buffer.from(payload, "base64").toString("utf8");
    if (/^[\x20-\x7e]+$/.test(decoded)) {
      return `base64=${decoded}`;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function traceCurrentCell(
  project: ProjectData,
  state: {
    floorId: string;
    x: number;
    y: number;
    direction: Direction;
    cleared: Set<string>;
    events: TraceEvent[];
    notes: string[];
    blockedBattleActions?: Set<number>;
  },
  actionIndex: number,
  action: string
): void {
  const floor = project.floors[state.floorId];
  if (!floor) {
    state.notes.push(`missing floor ${state.floorId}`);
    return;
  }
  const loc = `${state.x},${state.y}`;
  const key = `${state.floorId}:${loc}`;
  if (state.cleared.has(key)) {
    return;
  }

  const tile = tileAt(project, state.floorId, state.x, state.y);
  if (!tile) {
    if (floor.events?.[loc]) {
      pushEvent(project, state, actionIndex, action, "event");
      applyTraceEventActions(state, floor.events[loc], state.floorId, { x: state.x, y: state.y });
    }
    return;
  }

  if (tile.cls === "enemys" || tile.cls === "enemy48") {
    pushEvent(project, state, actionIndex, action, "enemy", tile);
    state.cleared.add(positionKey(state.floorId, state.x, state.y));
  } else if (tile.cls === "items") {
    pushEvent(project, state, actionIndex, action, "item", tile);
    state.cleared.add(key);
  } else if (tile.cls === "npcs" || tile.cls === "npc48") {
    pushEvent(project, state, actionIndex, action, "npc", tile);
  } else if (tile.cls === "animates") {
    pushEvent(project, state, actionIndex, action, "animate", tile);
    if (tile.id?.endsWith("Door")) {
      state.cleared.add(key);
    }
  }

  if (floor.events?.[loc]) {
    pushEvent(project, state, actionIndex, action, "event", tile);
    applyTraceEventActions(state, floor.events[loc], state.floorId, { x: state.x, y: state.y });
  }
  if (floor.beforeBattle?.[loc]) {
    pushEvent(project, state, actionIndex, action, "beforeBattle", tile);
  }
  if (floor.afterBattle?.[loc]) {
    pushEvent(project, state, actionIndex, action, "afterBattle", tile);
  }
  if (floor.afterGetItem?.[loc]) {
    pushEvent(project, state, actionIndex, action, "afterGetItem", tile);
  }
  if (floor.afterOpenDoor?.[loc]) {
    pushEvent(project, state, actionIndex, action, "afterOpenDoor", tile);
  }
}

function triggerFrontCell(
  project: ProjectData,
  state: {
    floorId: string;
    x: number;
    y: number;
    direction: Direction;
    cleared: Set<string>;
    events: TraceEvent[];
    notes: string[];
    blockedBattleActions?: Set<number>;
  },
  actionIndex: number,
  action: string,
  x: number,
  y: number
): boolean {
  const floor = project.floors[state.floorId];
  if (!floor) return false;
  const key = positionKey(state.floorId, x, y);
  if (state.cleared.has(key)) return false;
  const tile = tileAt(project, state.floorId, x, y);
  const loc = `${x},${y}`;
  if (!tile && floor.events?.[loc]) {
    pushEventAt(project, state, actionIndex, action, "event", x, y);
    applyTraceEventActions(state, floor.events[loc], state.floorId, { x, y });
    return true;
  }
  if (!tile) return false;

  if (tile.cls === "enemys" || tile.cls === "enemy48") {
    if (state.blockedBattleActions?.has(actionIndex)) {
      pushEventAt(project, state, actionIndex, action, "blockedEnemy", x, y, tile);
      return true;
    }
    pushEventAt(project, state, actionIndex, action, "enemy", x, y, tile);
    state.cleared.add(key);
  } else if (tile.cls === "animates" && tile.id?.endsWith("Door")) {
    pushEventAt(project, state, actionIndex, action, "animate", x, y, tile);
    state.cleared.add(key);
  } else if (tile.cls === "npcs" || tile.cls === "npc48") {
    pushEventAt(project, state, actionIndex, action, "npc", x, y, tile);
  } else if (floor.events?.[loc]) {
    // Event-only cells are emitted by the floor.events branch below.
  } else {
    return false;
  }

  if (floor.events?.[loc]) {
    pushEventAt(project, state, actionIndex, action, "event", x, y, tile);
    applyTraceEventActions(state, floor.events[loc], state.floorId, { x, y });
  }
  if (floor.beforeBattle?.[loc]) {
    pushEventAt(project, state, actionIndex, action, "beforeBattle", x, y, tile);
  }
  if (floor.afterBattle?.[loc]) {
    pushEventAt(project, state, actionIndex, action, "afterBattle", x, y, tile);
  }
  if (floor.afterOpenDoor?.[loc]) {
    pushEventAt(project, state, actionIndex, action, "afterOpenDoor", x, y, tile);
  }
  return true;
}

function maybeChangeFloor(
  project: ProjectData,
  state: TraceState,
  actionIndex: number,
  action: string
): void {
  const floor = project.floors[state.floorId];
  const loc = `${state.x},${state.y}`;
  const change = floor?.changeFloor?.[loc];
  if (!change) return;

  const fromFloor = state.floorId;
  const targetFloor = resolveFloorReference(project.data.main.floorIds, fromFloor, change.floorId);
  if (!targetFloor) {
    state.notes.push(`cannot resolve changeFloor ${fromFloor}:${loc} -> ${change.floorId ?? ""}`);
    return;
  }

  let landing: { x: number; y: number } | undefined;
  if (change.loc && change.loc.length === 2) {
    landing = { x: change.loc[0], y: change.loc[1] };
  } else if (change.stair) {
    landing = findStair(project, targetFloor, change.stair);
  }

  const pending: PendingChangeFloor = {
    fromFloor,
    fromX: state.x,
    fromY: state.y,
    targetFloor
  };
  if (landing) pending.landing = landing;
  if (change.direction) pending.direction = change.direction;
  state.pendingChangeFloor = pending;
  void actionIndex;
  void action;
}

function applyPendingChangeFloor(
  project: ProjectData,
  state: TraceState,
  actionIndex: number,
  action: string
): void {
  const pending = state.pendingChangeFloor;
  if (!pending) return;

  delete state.pendingChangeFloor;
  if (action === "no") return;
  state.floorId = pending.targetFloor;
  if (pending.landing) {
    state.x = pending.landing.x;
    state.y = pending.landing.y;
  }
  if (pending.direction) state.direction = pending.direction;

  pushEvent(
    project,
    state,
    actionIndex,
    action,
    "changeFloor",
    undefined,
    `${pending.fromFloor}:${pending.fromX},${pending.fromY} -> ${pending.targetFloor}`
  );
}

function findFlyLanding(project: ProjectData, fromFloor: string, toFloor: string): { x: number; y: number; stair: string } | undefined {
  const floorIds = project.data.main.floorIds;
  const fromIndex = floorIds.indexOf(fromFloor);
  const toIndex = floorIds.indexOf(toFloor);
  const stair = fromIndex >= 0 && toIndex >= 0 && fromIndex <= toIndex ? "downFloor" : "upFloor";
  const landing = findStair(project, toFloor, stair);
  if (!landing) return undefined;
  return { ...landing, stair };
}

function findStair(project: ProjectData, floorId: string, stair: string): { x: number; y: number } | undefined {
  const floor = project.floors[floorId];
  if (!floor) return undefined;
  if ((stair === "upFloor" || stair === "downFloor" || stair === "flyPoint") && Array.isArray(floor[stair])) {
    const loc = floor[stair];
    if (Number.isFinite(loc[0]) && Number.isFinite(loc[1])) {
      return { x: loc[0], y: loc[1] };
    }
  }
  for (let y = 0; y < floor.map.length; y += 1) {
    const row = floor.map[y];
    if (!row) continue;
    for (let x = 0; x < row.length; x += 1) {
      const entry = project.maps[String(row[x] ?? 0)];
      if (entry?.id === stair) return { x, y };
    }
  }
  for (const [loc, change] of Object.entries(floor.changeFloor ?? {})) {
    if (change.stair === stair) {
      const [x, y] = loc.split(",").map(value => Number.parseInt(value, 10));
      if (Number.isFinite(x) && Number.isFinite(y)) return { x: x ?? 0, y: y ?? 0 };
    }
  }
  return undefined;
}

function tileAt(project: ProjectData, floorId: string, x: number, y: number): TraceTile | undefined {
  const tile = project.floors[floorId]?.map[y]?.[x];
  if (!tile) return undefined;
  const entry = project.maps[String(tile)];
  if (!entry) return { tile };
  const displayName = displayNameFor(project, entry);
  const traceTile: TraceTile = { tile };
  if (entry.cls !== undefined) traceTile.cls = entry.cls;
  if (entry.id !== undefined) traceTile.id = entry.id;
  if (displayName !== undefined) traceTile.displayName = displayName;
  return traceTile;
}

function canEnter(
  project: ProjectData,
  state: { cleared: Set<string> },
  floorId: string,
  x: number,
  y: number
): boolean {
  const floor = project.floors[floorId];
  if (!floor || y < 0 || y >= floor.map.length) return false;
  const row = floor.map[y];
  if (!row || x < 0 || x >= row.length) return false;
  if (state.cleared.has(positionKey(floorId, x, y))) return true;
  const tile = row[x] ?? 0;
  if (tile === 0) return true;
  const entry = project.maps[String(tile)];
  if (!entry) return false;
  if (entry.canPass === true) return true;
  if (entry.cls === "items") return true;
  return false;
}

function directMovePath(
  project: ProjectData,
  state: { floorId: string; x: number; y: number; cleared: Set<string> },
  target: { x: number; y: number }
): { x: number; y: number }[] {
  const straight = straightDirectMovePath(project, state, target);
  if (straight) return straight;

  const startKey = `${state.x},${state.y}`;
  const targetKey = `${target.x},${target.y}`;
  const queue = [{ x: state.x, y: state.y }];
  const previous = new Map<string, string | undefined>([[startKey, undefined]]);
  const byKey = new Map<string, { x: number; y: number }>([[startKey, { x: state.x, y: state.y }]]);

  for (let head = 0; head < queue.length; head += 1) {
    const current = queue[head];
    if (!current) continue;
    if (`${current.x},${current.y}` === targetKey) break;
    for (const direction of ["up", "right", "down", "left"] as const) {
      const delta = directionDelta(direction);
      const next = { x: current.x + delta.x, y: current.y + delta.y };
      const key = `${next.x},${next.y}`;
      if (previous.has(key)) continue;
      if (!canEnter(project, state, state.floorId, next.x, next.y)) continue;
      previous.set(key, `${current.x},${current.y}`);
      byKey.set(key, next);
      queue.push(next);
    }
  }

  if (!previous.has(targetKey)) return [];
  const reversed: { x: number; y: number }[] = [];
  for (let key: string | undefined = targetKey; key && key !== startKey; key = previous.get(key)) {
    const point = byKey.get(key);
    if (!point) return [];
    reversed.push(point);
  }
  return reversed.reverse();
}

function straightDirectMovePath(
  project: ProjectData,
  state: { floorId: string; x: number; y: number; cleared: Set<string> },
  target: { x: number; y: number }
): { x: number; y: number }[] | undefined {
  const path: { x: number; y: number }[] = [];
  const dx = Math.sign(target.x - state.x);
  const dy = Math.sign(target.y - state.y);
  if (dx !== 0 && dy !== 0) return undefined;
  if (dx === 0 && dy === 0) return [];
  let x = state.x;
  let y = state.y;
  while (x !== target.x || y !== target.y) {
    x += dx;
    y += dy;
    if (!canEnter(project, state, state.floorId, x, y)) return undefined;
    path.push({ x, y });
  }
  return path;
}

function directionBetween(from: { x: number; y: number }, to: { x: number; y: number }): Direction | undefined {
  if (to.x === from.x && to.y === from.y - 1) return "up";
  if (to.x === from.x && to.y === from.y + 1) return "down";
  if (to.x === from.x - 1 && to.y === from.y) return "left";
  if (to.x === from.x + 1 && to.y === from.y) return "right";
  return undefined;
}

function displayNameFor(project: ProjectData, entry: H5MotaMapEntry): string | undefined {
  if (!entry.id) return undefined;
  if (entry.cls === "enemys" || entry.cls === "enemy48") return project.enemys[entry.id]?.name ?? entry.id;
  if (entry.cls === "items") return project.items[entry.id]?.name ?? entry.id;
  return entry.id;
}

function pushEvent(
  project: ProjectData,
  state: { floorId: string; x: number; y: number; direction: Direction; events: TraceEvent[] },
  actionIndex: number,
  action: string,
  kind: string,
  tile?: TraceTile,
  note?: string
): void {
  const floor = project.floors[state.floorId];
  const position: TracePosition = {
    floorId: state.floorId,
    x: state.x,
    y: state.y,
    direction: state.direction
  };
  if (floor?.title !== undefined) position.floorTitle = floor.title;
  const event: TraceEvent = { actionIndex, action, kind, position };
  if (tile !== undefined) event.tile = tile;
  if (note !== undefined) event.note = note;
  state.events.push(event);
}

function pushEventAt(
  project: ProjectData,
  state: { floorId: string; direction: Direction; events: TraceEvent[] },
  actionIndex: number,
  action: string,
  kind: string,
  x: number,
  y: number,
  tile?: TraceTile,
  note?: string
): void {
  const floor = project.floors[state.floorId];
  const position: TracePosition = {
    floorId: state.floorId,
    x,
    y,
    direction: state.direction
  };
  if (floor?.title !== undefined) position.floorTitle = floor.title;
  const event: TraceEvent = { actionIndex, action, kind, position };
  if (tile !== undefined) event.tile = tile;
  if (note !== undefined) event.note = note;
  state.events.push(event);
}

function resolveFloorReference(floorIds: string[], current: string, reference?: string): string | undefined {
  if (!reference) return undefined;
  if (reference === ":before") {
    const index = floorIds.indexOf(current);
    return index > 0 ? floorIds[index - 1] : undefined;
  }
  if (reference === ":next") {
    const index = floorIds.indexOf(current);
    return index >= 0 ? floorIds[index + 1] : undefined;
  }
  return reference;
}

function coalescedDirectMove(actions: string[], actionIndex: number): { action: string; endIndex: number } {
  let endIndex = actionIndex;
  let action = actions[actionIndex] ?? "";
  while (endIndex + 1 < actions.length && actions[endIndex + 1]?.startsWith("move:")) {
    endIndex += 1;
    action = actions[endIndex] ?? action;
  }
  return { action, endIndex };
}

function parseMoveAction(action: string): { x: number; y: number } | undefined {
  const [, xRaw, yRaw] = action.split(":");
  const x = Number.parseInt(xRaw ?? "", 10);
  const y = Number.parseInt(yRaw ?? "", 10);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return undefined;
  return { x, y };
}

function isDirection(action: string): action is Direction {
  return action === "up" || action === "down" || action === "left" || action === "right";
}

function directionDelta(direction: Direction): { x: number; y: number } {
  if (direction === "up") return { x: 0, y: -1 };
  if (direction === "down") return { x: 0, y: 1 };
  if (direction === "left") return { x: -1, y: 0 };
  return { x: 1, y: 0 };
}

function unique(values: string[]): string[] {
  return [...new Set(values)].sort();
}

function applyTraceEventActions(
  state: { cleared: Set<string> },
  actions: unknown,
  currentFloorId: string,
  currentPosition?: { x: number; y: number }
): void {
  if (Array.isArray(actions)) {
    for (const action of actions) applyTraceEventActions(state, action, currentFloorId, currentPosition);
    return;
  }
  if (!isRecord(actions)) return;
  if (actions.type === undefined) {
    for (const entry of Object.values(actions)) applyTraceEventActions(state, entry, currentFloorId, currentPosition);
    return;
  }
  if (actions.type === "if") {
    const condition = String(actions.condition ?? "").trim().replace(/^\((.*)\)$/, "$1").trim();
    if (condition === "flag:跳过剧情") {
      applyTraceEventActions(state, actions.true, currentFloorId, currentPosition);
    }
    return;
  }
  if (actions.type === "hide") {
    const floorId = typeof actions.floorId === "string" ? actions.floorId : currentFloorId;
    const locations = eventActionLocations(actions.loc, currentPosition);
    for (const loc of locations) {
      state.cleared.add(positionKey(floorId, loc.x, loc.y));
    }
    return;
  }
  if (actions.type === "openDoor") {
    const floorId = typeof actions.floorId === "string" ? actions.floorId : currentFloorId;
    for (const loc of eventActionLocations(actions.loc, currentPosition)) {
      state.cleared.add(positionKey(floorId, loc.x, loc.y));
    }
  }
}

function eventActionLocations(value: unknown, fallback?: { x: number; y: number }): { x: number; y: number }[] {
  if (Array.isArray(value) && value.length >= 2 && typeof value[0] !== "object") {
    return [{ x: numeric(value[0]), y: numeric(value[1]) }];
  }
  if (Array.isArray(value)) {
    const locations: { x: number; y: number }[] = [];
    for (const loc of value) {
      if (Array.isArray(loc) && loc.length >= 2) {
        locations.push({ x: numeric(loc[0]), y: numeric(loc[1]) });
      }
    }
    return locations;
  }
  return fallback ? [fallback] : [];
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
        hidden.add(positionKey(floorId, numeric(loc[0]), numeric(loc[1])));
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
        hidden.add(positionKey(floorId, numeric(loc[0]), numeric(loc[1])));
      }
    }
  }
  for (const key of ["true", "false", "action", "data", "caseList"] as const) {
    collectSkipStoryHiddenCells(hidden, value[key], currentFloorId, active);
  }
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

async function loadProject(root: string): Promise<ProjectData> {
  const projectDir = await resolveProjectDir(root);
  const data = await loadVarAssignment<H5MotaData>(join(projectDir, "data.js"), "data_");
  const maps = await loadVarAssignment<Record<string, H5MotaMapEntry>>(join(projectDir, "maps.js"), "maps_");
  const enemys = await loadVarAssignment<Record<string, H5MotaNamedEntry>>(join(projectDir, "enemys.js"), "enemys_");
  const items = await loadVarAssignment<Record<string, H5MotaNamedEntry>>(join(projectDir, "items.js"), "items_");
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
