import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import vm from "node:vm";

interface H5MotaData {
  firstData: {
    name?: string;
  };
  main: {
    floorIds: string[];
  };
}

interface H5MotaMapEntry {
  cls?: string;
  id?: string;
  canPass?: boolean;
  noPass?: boolean;
}

interface H5MotaNamedEntry {
  name?: string;
  money?: number;
  exp?: number;
}

interface H5MotaFloor {
  floorId: string;
  title?: string;
  name?: string;
  width?: number;
  height?: number;
  map: number[][];
  events?: Record<string, unknown>;
  changeFloor?: Record<string, unknown>;
}

interface ProjectData {
  data: H5MotaData;
  maps: Record<string, H5MotaMapEntry>;
  enemys: Record<string, H5MotaNamedEntry>;
  items: Record<string, H5MotaNamedEntry>;
  floors: Record<string, H5MotaFloor>;
}

interface FloorTopologyOptions {
  project: string;
  floor: string;
  out: string;
  startX?: number;
  startY?: number;
  maxDepth?: number;
  maxMasks?: number;
}

interface EnemySummary {
  index: number;
  x: number;
  y: number;
  tile: number;
  id: string;
  name?: string;
}

interface ItemSummary {
  x: number;
  y: number;
  tile: number;
  id: string;
  name?: string;
}

interface FrontierEnemySummary extends EnemySummary {
  bit: number;
}

interface ReachableItemSummary extends ItemSummary {}

interface ReachableShopSummary {
  x: number;
  y: number;
  shopIds: string[];
}

interface ReachableChangeFloorSummary {
  x: number;
  y: number;
}

interface ComponentInfo {
  componentCells: number;
  frontierMask: number;
  frontierEnemies: FrontierEnemySummary[];
  reachableItems: ReachableItemSummary[];
  reachableShops: ReachableShopSummary[];
  reachableChangeFloors: ReachableChangeFloorSummary[];
}

interface DepthStats {
  depth: number;
  masks: number;
  processedMasks: number;
  partial: boolean;
  transitions: number;
  nextMasks: number;
  avgFrontier: number;
  maxFrontier: number;
  avgComponentCells: number;
  maxComponentCells: number;
  avgReachableItems: number;
  maxReachableItems: number;
  shopReachableMasks: number;
  changeFloorReachableMasks: number;
}

export interface FloorTopologyReport {
  schemaVersion: 1;
  source: {
    project: string;
    floor: string;
    start: { x: number; y: number };
    maxDepth: number;
    maxMasks: number;
  };
  towerId: string;
  floor: {
    floorId: string;
    title?: string;
    name?: string;
    width: number;
    height: number;
    enemyCount: number;
    itemCount: number;
  };
  enemies: EnemySummary[];
  items: ItemSummary[];
  initial: ComponentInfo;
  search: {
    completed: boolean;
    stopReason: string;
    depthsAnalyzed: number;
    totalMasksSeen: number;
    maxLayerMasks: number;
    maxFrontier: number;
    firstShopReachableDepth?: number;
    firstChangeFloorReachableDepth?: number;
    elapsedMs: number;
  };
  depthStats: DepthStats[];
}

type TileKind = "empty" | "enemy" | "item" | "passable" | "blocked";

const ENEMY_CLASSES = new Set(["enemys", "enemy48"]);

export function staticTileKind(tile: number, entry?: H5MotaMapEntry): TileKind {
  if (tile === 0) return "empty";
  if (ENEMY_CLASSES.has(entry?.cls ?? "")) return "enemy";
  if (entry?.cls === "items") return "item";
  return entry?.noPass === false || entry?.canPass === true ? "passable" : "blocked";
}

export async function analyzeFloorTopologyAndWrite(options: FloorTopologyOptions): Promise<FloorTopologyReport> {
  const report = await analyzeFloorTopology(options);
  await mkdir(dirname(options.out), { recursive: true });
  await writeFile(options.out, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  return report;
}

export async function analyzeFloorTopology(options: FloorTopologyOptions): Promise<FloorTopologyReport> {
  const started = Date.now();
  const project = await loadProject(options.project);
  const floor = project.floors[options.floor];
  if (!floor) {
    throw new Error(`Cannot find floor '${options.floor}'`);
  }

  const startX = options.startX ?? 0;
  const startY = options.startY ?? 0;
  const height = floor.map.length;
  const width = floor.map.reduce((max, row) => Math.max(max, row.length), 0);
  if (startX < 0 || startX >= width || startY < 0 || startY >= height) {
    throw new Error(`Start ${startX},${startY} is outside floor ${floor.floorId}`);
  }

  const model = buildFloorModel(project, floor, width, height);
  const maxDepth = options.maxDepth ?? model.enemies.length;
  const maxMasks = options.maxMasks ?? 5_000_000;
  const initial = componentInfo(model, 0, startX, startY);
  const depthStats: DepthStats[] = [];

  let currentLayer = new Set<number>([0]);
  let totalMasksSeen = 1;
  let maxLayerMasks = 1;
  let maxFrontier = initial.frontierEnemies.length;
  let firstShopReachableDepth: number | undefined = initial.reachableShops.length > 0 ? 0 : undefined;
  let firstChangeFloorReachableDepth: number | undefined = initial.reachableChangeFloors.length > 0 ? 0 : undefined;
  let completed = true;
  let stopReason = "exhausted";
  let depthsAnalyzed = 0;

  for (let depth = 0; depth <= Math.min(maxDepth, model.enemies.length); depth += 1) {
    let frontierTotal = 0;
    let componentTotal = 0;
    let reachableItemTotal = 0;
    let layerMaxFrontier = 0;
    let layerMaxComponent = 0;
    let layerMaxReachableItems = 0;
    let shopReachableMasks = 0;
    let changeFloorReachableMasks = 0;
    let transitions = 0;
    let processedMasks = 0;
    const nextLayer = new Set<number>();

    for (const mask of currentLayer) {
      processedMasks += 1;
      const info = componentInfo(model, mask, startX, startY);
      const frontierCount = bitCount32(info.frontierMask);
      frontierTotal += frontierCount;
      componentTotal += info.componentCells;
      reachableItemTotal += info.reachableItems.length;
      layerMaxFrontier = Math.max(layerMaxFrontier, frontierCount);
      layerMaxComponent = Math.max(layerMaxComponent, info.componentCells);
      layerMaxReachableItems = Math.max(layerMaxReachableItems, info.reachableItems.length);
      if (info.reachableShops.length > 0) {
        shopReachableMasks += 1;
        firstShopReachableDepth = firstShopReachableDepth ?? depth;
      }
      if (info.reachableChangeFloors.length > 0) {
        changeFloorReachableMasks += 1;
        firstChangeFloorReachableDepth = firstChangeFloorReachableDepth ?? depth;
      }
      maxFrontier = Math.max(maxFrontier, frontierCount);

      for (let enemyIndex = 0; enemyIndex < model.enemies.length; enemyIndex += 1) {
        const bit = model.enemyBits[enemyIndex] ?? 0;
        if (bit === 0 || (info.frontierMask & bit) === 0) continue;
        transitions += 1;
        nextLayer.add((mask | bit) >>> 0);
        if (totalMasksSeen + nextLayer.size > maxMasks) {
          completed = false;
          stopReason = `maxMasks ${maxMasks} reached while expanding depth ${depth}`;
          break;
        }
      }
      if (!completed) break;
    }

    const masks = currentLayer.size;
    const averageDenominator = Math.max(1, processedMasks);
    depthStats.push({
      depth,
      masks,
      processedMasks,
      partial: processedMasks !== masks,
      transitions,
      nextMasks: nextLayer.size,
      avgFrontier: round2(frontierTotal / averageDenominator),
      maxFrontier: layerMaxFrontier,
      avgComponentCells: round2(componentTotal / averageDenominator),
      maxComponentCells: layerMaxComponent,
      avgReachableItems: round2(reachableItemTotal / averageDenominator),
      maxReachableItems: layerMaxReachableItems,
      shopReachableMasks,
      changeFloorReachableMasks
    });
    depthsAnalyzed = depth + 1;
    maxLayerMasks = Math.max(maxLayerMasks, masks);

    if (!completed) break;
    if (depth >= maxDepth) {
      completed = false;
      stopReason = `maxDepth ${maxDepth} reached`;
      break;
    }
    if (nextLayer.size === 0) {
      stopReason = "no frontier enemies remain";
      break;
    }

    totalMasksSeen += nextLayer.size;
    if (totalMasksSeen > maxMasks) {
      completed = false;
      stopReason = `maxMasks ${maxMasks} reached after depth ${depth}`;
      break;
    }
    currentLayer = nextLayer;
  }

  if (!completed && depthStats.at(-1)?.partial) {
    totalMasksSeen += depthStats.at(-1)?.nextMasks ?? 0;
  }

  const report: FloorTopologyReport = {
    schemaVersion: 1,
    source: {
      project: options.project,
      floor: options.floor,
      start: { x: startX, y: startY },
      maxDepth,
      maxMasks
    },
    towerId: project.data.firstData.name ?? "unknown",
    floor: {
      floorId: floor.floorId,
      width,
      height,
      enemyCount: model.enemies.length,
      itemCount: model.items.length
    },
    enemies: model.enemies,
    items: model.items,
    initial,
    search: {
      completed,
      stopReason,
      depthsAnalyzed,
      totalMasksSeen,
      maxLayerMasks,
      maxFrontier,
      ...(firstShopReachableDepth !== undefined ? { firstShopReachableDepth } : {}),
      ...(firstChangeFloorReachableDepth !== undefined ? { firstChangeFloorReachableDepth } : {}),
      elapsedMs: Date.now() - started
    },
    depthStats
  };
  if (floor.title !== undefined) report.floor.title = floor.title;
  if (floor.name !== undefined) report.floor.name = floor.name;
  return report;
}

interface FloorModel {
  project: ProjectData;
  floor: H5MotaFloor;
  width: number;
  height: number;
  cellCount: number;
  kinds: TileKind[];
  enemyIndexByCell: Int16Array;
  itemIndexByCell: Int16Array;
  enemyBits: number[];
  enemies: EnemySummary[];
  items: ItemSummary[];
  neighbors: number[][];
  shopIdsByCell: string[][];
  hasChangeFloorByCell: boolean[];
}

function buildFloorModel(project: ProjectData, floor: H5MotaFloor, width: number, height: number): FloorModel {
  const cellCount = width * height;
  const kinds: TileKind[] = Array.from({ length: cellCount }, () => "blocked");
  const enemyIndexByCell = new Int16Array(cellCount);
  const itemIndexByCell = new Int16Array(cellCount);
  enemyIndexByCell.fill(-1);
  itemIndexByCell.fill(-1);
  const enemyBits: number[] = [];
  const enemies: EnemySummary[] = [];
  const items: ItemSummary[] = [];
  const shopIdsByCell: string[][] = Array.from({ length: cellCount }, () => []);
  const hasChangeFloorByCell = Array.from({ length: cellCount }, () => false);

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const cell = cellIndex(width, x, y);
      const tile = floor.map[y]?.[x] ?? 0;
      const entry = project.maps[String(tile)];
      const kind = staticTileKind(tile, entry);
      kinds[cell] = kind;
      if (kind === "enemy" && entry) {
        if (enemies.length >= 32) {
          throw new Error(`floor-topology supports at most 32 enemies per floor; ${floor.floorId} has more`);
        }
        const enemyIndex = enemies.length;
        enemyIndexByCell[cell] = enemyIndex;
        enemyBits[enemyIndex] = (1 << enemyIndex) >>> 0;
        const enemy: EnemySummary = {
          index: enemyIndex,
          x,
          y,
          tile,
          id: entry.id ?? String(tile)
        };
        const name = project.enemys[enemy.id]?.name;
        if (name !== undefined) enemy.name = name;
        enemies.push(enemy);
      } else if (kind === "item" && entry) {
        const itemIndex = items.length;
        itemIndexByCell[cell] = itemIndex;
        const item: ItemSummary = {
          x,
          y,
          tile,
          id: entry.id ?? String(tile)
        };
        const name = project.items[item.id]?.name;
        if (name !== undefined) item.name = name;
        items.push(item);
      }

      const event = floor.events?.[`${x},${y}`];
      shopIdsByCell[cell] = collectOpenShopIds(event);
      hasChangeFloorByCell[cell] = floor.changeFloor?.[`${x},${y}`] !== undefined;
    }
  }

  const neighbors: number[][] = [];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const cell = cellIndex(width, x, y);
      const list: number[] = [];
      if (x > 0) list.push(cellIndex(width, x - 1, y));
      if (x + 1 < width) list.push(cellIndex(width, x + 1, y));
      if (y > 0) list.push(cellIndex(width, x, y - 1));
      if (y + 1 < height) list.push(cellIndex(width, x, y + 1));
      neighbors[cell] = list;
    }
  }

  return {
    project,
    floor,
    width,
    height,
    cellCount,
    kinds,
    enemyIndexByCell,
    itemIndexByCell,
    enemyBits,
    enemies,
    items,
    neighbors,
    shopIdsByCell,
    hasChangeFloorByCell
  };
}

function componentInfo(model: FloorModel, mask: number, startX: number, startY: number): ComponentInfo {
  const startCell = cellIndex(model.width, startX, startY);
  if (!isPassable(model, startCell, mask)) {
    throw new Error(`Start ${startX},${startY} is not passable for floor ${model.floor.floorId}`);
  }

  const seen = new Uint8Array(model.cellCount);
  const reachableItemSeen = new Uint8Array(model.items.length);
  const reachableShopCells = new Map<number, Set<string>>();
  const reachableChangeFloorCells = new Set<number>();
  const queue = new Int16Array(model.cellCount);
  let head = 0;
  let tail = 0;
  let frontierMask = 0;

  seen[startCell] = 1;
  queue[tail] = startCell;
  tail += 1;

  while (head < tail) {
    const cell = queue[head] ?? 0;
    head += 1;

    const itemIndex = model.itemIndexByCell[cell] ?? -1;
    if (itemIndex >= 0) reachableItemSeen[itemIndex] = 1;
    if (model.hasChangeFloorByCell[cell]) reachableChangeFloorCells.add(cell);
    addShopIds(reachableShopCells, cell, model.shopIdsByCell[cell] ?? []);

    const neighbors = model.neighbors[cell] ?? [];
    for (const next of neighbors) {
      const kind = model.kinds[next];
      if (kind === "enemy") {
        const enemyIndex = model.enemyIndexByCell[next] ?? -1;
        const bit = model.enemyBits[enemyIndex] ?? 0;
        if (bit !== 0 && (mask & bit) === 0) {
          frontierMask = (frontierMask | bit) >>> 0;
          addShopIds(reachableShopCells, next, model.shopIdsByCell[next] ?? []);
          continue;
        }
      }
      if (!seen[next] && isPassable(model, next, mask)) {
        seen[next] = 1;
        queue[tail] = next;
        tail += 1;
      } else if (!isPassable(model, next, mask)) {
        addShopIds(reachableShopCells, next, model.shopIdsByCell[next] ?? []);
      }
    }
  }

  return {
    componentCells: tail,
    frontierMask,
    frontierEnemies: maskToFrontierEnemies(model, frontierMask),
    reachableItems: model.items.filter((_, index) => reachableItemSeen[index] === 1),
    reachableShops: [...reachableShopCells.entries()]
      .sort(([left], [right]) => left - right)
      .map(([cell, shopIds]) => ({
        ...cellPosition(model.width, cell),
        shopIds: [...shopIds].sort()
      })),
    reachableChangeFloors: [...reachableChangeFloorCells]
      .sort((left, right) => left - right)
      .map(cell => cellPosition(model.width, cell))
  };
}

function isPassable(model: FloorModel, cell: number, mask: number): boolean {
  const kind = model.kinds[cell];
  if (kind === "empty" || kind === "item" || kind === "passable") return true;
  if (kind !== "enemy") return false;
  const enemyIndex = model.enemyIndexByCell[cell] ?? -1;
  const bit = model.enemyBits[enemyIndex] ?? 0;
  return bit !== 0 && (mask & bit) !== 0;
}

function maskToFrontierEnemies(model: FloorModel, frontierMask: number): FrontierEnemySummary[] {
  const result: FrontierEnemySummary[] = [];
  for (let index = 0; index < model.enemies.length; index += 1) {
    const bit = model.enemyBits[index] ?? 0;
    if (bit === 0 || (frontierMask & bit) === 0) continue;
    const enemy = model.enemies[index];
    if (!enemy) continue;
    result.push({
      ...enemy,
      bit
    });
  }
  return result;
}

function addShopIds(target: Map<number, Set<string>>, cell: number, shopIds: string[]): void {
  if (shopIds.length === 0) return;
  let set = target.get(cell);
  if (!set) {
    set = new Set<string>();
    target.set(cell, set);
  }
  for (const shopId of shopIds) set.add(shopId);
}

export function collectOpenShopIds(value: unknown): string[] {
  const ids: string[] = [];
  collectOpenShopIdsInto(value, ids);
  return [...new Set(ids)].sort();
}

function collectOpenShopIdsInto(value: unknown, ids: string[]): void {
  if (Array.isArray(value)) {
    for (const entry of value) collectOpenShopIdsInto(entry, ids);
    return;
  }
  if (!isRecord(value)) return;
  if (value.type === "openShop" && typeof value.id === "string") {
    ids.push(value.id);
  }
  for (const key of ["true", "false", "action", "data", "caseList", "choices"] as const) {
    collectOpenShopIdsInto(value[key], ids);
  }
}

function cellIndex(width: number, x: number, y: number): number {
  return y * width + x;
}

function cellPosition(width: number, cell: number): { x: number; y: number } {
  return {
    x: cell % width,
    y: Math.floor(cell / width)
  };
}

function bitCount32(value: number): number {
  let current = value >>> 0;
  current -= (current >>> 1) & 0x55555555;
  current = (current & 0x33333333) + ((current >>> 2) & 0x33333333);
  return (((current + (current >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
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

// The resource analysis needs only its selected floor, including on multi-hundred-floor towers.
export async function loadStaticFloor(root: string, floorId: string) {
  const dir = await resolveProjectDir(root);
  const data = await loadVarAssignment<H5MotaData>(join(dir, "data.js"), "data_");
  if (!data.main.floorIds.includes(floorId)) throw new Error(`Unknown floor: ${floorId}`);
  const [floor, maps, enemys] = await Promise.all([
    loadFloor(join(dir, "floors", `${floorId}.js`), floorId),
    loadVarAssignment<ProjectData["maps"]>(join(dir, "maps.js"), "maps_"),
    loadVarAssignment<ProjectData["enemys"]>(join(dir, "enemys.js"), "enemys_")
  ]);
  return { towerId: data.firstData.name ?? "unknown", floor, maps, enemys };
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
