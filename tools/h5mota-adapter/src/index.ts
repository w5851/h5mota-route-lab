import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import vm from "node:vm";

export interface H5MotaProjectLike {
  id?: string;
  floors?: Record<string, unknown>;
  enemys?: Record<string, unknown>;
  items?: Record<string, unknown>;
  functions?: Record<string, unknown>;
  plugins?: Record<string, unknown>;
}

export interface RouteLabIrSummary {
  towerId: string;
  floorCount: number;
  enemyCount: number;
  itemCount: number;
  hasCustomFunctions: boolean;
  hasPlugins: boolean;
}

export function summarizeProject(project: H5MotaProjectLike): RouteLabIrSummary {
  return {
    towerId: project.id ?? "unknown",
    floorCount: Object.keys(project.floors ?? {}).length,
    enemyCount: Object.keys(project.enemys ?? {}).length,
    itemCount: Object.keys(project.items ?? {}).length,
    hasCustomFunctions: Object.keys(project.functions ?? {}).length > 0,
    hasPlugins: Object.keys(project.plugins ?? {}).length > 0
  };
}

export type DifficultyName = "Easy" | "Normal" | "Hard";

export interface StatBlockIr {
  hp: number;
  atk: number;
  def: number;
  mdef: number;
  money: number;
  exp: number;
  level: number;
}

export interface MonsterStatsIr {
  hp: number;
  atk: number;
  def: number;
  money: number;
  exp: number;
}

export interface ConversionDeltaIr {
  atk: number;
  def: number;
}

export interface FightActionIr {
  id: number;
  sourceId: string;
  floorId: string;
  x: number;
  y: number;
  tile: number;
  enemyId: string;
  displayName: string;
  monsterStats: MonsterStatsIr;
  conversionDelta: ConversionDeltaIr;
  isGoal: boolean;
}

export interface ObjectiveIr {
  kind: "reachGoalAfterAllFights";
  goalActionIds: number[];
}

export interface RouteLabIr {
  schemaVersion: 1;
  towerId: string;
  difficulty: DifficultyName;
  initialStats: StatBlockIr;
  objective: ObjectiveIr;
  actions: FightActionIr[];
  unsupportedEvents: string[];
}

interface H5MotaData {
  firstData: {
    name?: string;
    hero?: Partial<{
      hp: number;
      atk: number;
      def: number;
      mdef: number;
      money: number;
      exp: number;
      lv: number;
    }>;
  };
  main: {
    floorIds: string[];
  };
}

interface H5MotaMapEntry {
  cls?: string;
  id?: string;
}

interface H5MotaEnemy {
  name?: string;
  hp?: number;
  atk?: number;
  def?: number;
  money?: number;
  exp?: number;
  special?: number[] | number;
  atkValue?: number;
  defValue?: number;
}

interface H5MotaFloor {
  floorId: string;
  map: number[][];
  firstArrive?: unknown[];
  events?: Record<string, unknown>;
  changeFloor?: Record<string, unknown>;
  beforeBattle?: Record<string, unknown>;
  afterBattle?: Record<string, unknown>;
  afterGetItem?: Record<string, unknown>;
  afterOpenDoor?: Record<string, unknown>;
  autoEvent?: Record<string, unknown>;
}

interface DifficultyConfig {
  floorId: string;
  hp: number;
}

const SHADOW001_DIFFICULTY: Record<DifficultyName, DifficultyConfig> = {
  Easy: { floorId: "MT1", hp: 62700 },
  Normal: { floorId: "MT2", hp: 90000 },
  Hard: { floorId: "MT0", hp: 165744 }
};

const ENEMY_TILE_CLASSES = new Set(["enemys", "enemy48"]);

export async function convertH5MotaProject(options: {
  project: string;
  difficulty: DifficultyName;
}): Promise<RouteLabIr> {
  const projectDir = await resolveProjectDir(options.project);
  const data = await loadVarAssignment<H5MotaData>(join(projectDir, "data.js"), "data_");
  const maps = await loadVarAssignment<Record<string, H5MotaMapEntry>>(join(projectDir, "maps.js"), "maps_");
  const enemys = await loadVarAssignment<Record<string, H5MotaEnemy>>(join(projectDir, "enemys.js"), "enemys_");
  const difficulty = SHADOW001_DIFFICULTY[options.difficulty];
  const floor = await loadFloor(join(projectDir, "floors", `${difficulty.floorId}.js`), difficulty.floorId);
  const hero = data.firstData.hero ?? {};
  const unsupportedEvents = collectUnsupportedEvents(floor);

  const actions: FightActionIr[] = [];
  const goalLocs = findGoalLocations(floor);
  let nextId = 1;

  for (let y = 0; y < floor.map.length; y += 1) {
    const row = floor.map[y];
    if (!row) continue;
    for (let x = 0; x < row.length; x += 1) {
      const tile = row[x] ?? 0;
      const mapEntry = maps[String(tile)];
      if (!mapEntry || !mapEntry.id || !ENEMY_TILE_CLASSES.has(mapEntry.cls ?? "")) {
        continue;
      }
      const enemy = enemys[mapEntry.id];
      if (!enemy) {
        unsupportedEvents.push(`missing enemy definition: ${mapEntry.id} at ${difficulty.floorId}:${x},${y}`);
        continue;
      }

      const isGoal = goalLocs.has(`${x},${y}`);
      actions.push({
        id: nextId,
        sourceId: `${difficulty.floorId}:${x},${y}:${mapEntry.id}`,
        floorId: difficulty.floorId,
        x,
        y,
        tile,
        enemyId: mapEntry.id,
        displayName: enemy.name ?? mapEntry.id,
        monsterStats: {
          hp: enemy.hp ?? 0,
          atk: enemy.atk ?? 0,
          def: enemy.def ?? 0,
          money: enemy.money ?? 0,
          exp: enemy.exp ?? 0
        },
        conversionDelta: conversionDeltaFor(enemy),
        isGoal
      });
      nextId += 1;
    }
  }

  const goalActionIds = actions.filter(action => action.isGoal).map(action => action.id);
  if (goalActionIds.length === 0) {
    unsupportedEvents.push(`no goal action detected from afterBattle on ${difficulty.floorId}`);
  }

  return {
    schemaVersion: 1,
    towerId: data.firstData.name ?? "unknown",
    difficulty: options.difficulty,
    initialStats: {
      hp: difficulty.hp,
      atk: hero.atk ?? 0,
      def: hero.def ?? 0,
      mdef: hero.mdef ?? 0,
      money: hero.money ?? 0,
      exp: hero.exp ?? 0,
      level: hero.lv ?? 1
    },
    objective: {
      kind: "reachGoalAfterAllFights",
      goalActionIds
    },
    actions,
    unsupportedEvents
  };
}

export async function convertAndWrite(options: {
  project: string;
  difficulty: DifficultyName;
  out: string;
}): Promise<RouteLabIr> {
  const ir = await convertH5MotaProject(options);
  await mkdir(dirname(options.out), { recursive: true });
  await writeFile(options.out, `${JSON.stringify(ir, null, 2)}\n`, "utf8");
  return ir;
}

export function parseDifficulty(value: string): DifficultyName {
  if (value === "Easy" || value === "Normal" || value === "Hard") {
    return value;
  }
  throw new Error(`Unsupported difficulty '${value}'. Expected Easy, Normal, or Hard.`);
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

function conversionDeltaFor(enemy: H5MotaEnemy): ConversionDeltaIr {
  if (!hasSpecial(enemy.special, 21)) {
    return { atk: 0, def: 0 };
  }
  return {
    atk: -(enemy.atkValue ?? 0),
    def: -(enemy.defValue ?? 0)
  };
}

function hasSpecial(special: H5MotaEnemy["special"], value: number): boolean {
  if (Array.isArray(special)) {
    return special.includes(value);
  }
  return special === value;
}

function findGoalLocations(floor: H5MotaFloor): Set<string> {
  const goalLocs = new Set<string>();
  for (const [loc, actions] of Object.entries(floor.afterBattle ?? {})) {
    if (containsWinAction(actions)) {
      goalLocs.add(loc);
    }
  }
  return goalLocs;
}

function containsWinAction(value: unknown): boolean {
  if (Array.isArray(value)) {
    return value.some(containsWinAction);
  }
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    if (record.type === "win") {
      return true;
    }
    return Object.values(record).some(containsWinAction);
  }
  return false;
}

function collectUnsupportedEvents(floor: H5MotaFloor): string[] {
  const unsupported: string[] = [];
  const checkedFields: Array<keyof H5MotaFloor> = [
    "events",
    "changeFloor",
    "beforeBattle",
    "afterGetItem",
    "afterOpenDoor",
    "autoEvent"
  ];

  for (const field of checkedFields) {
    const value = floor[field];
    if (value && typeof value === "object" && Object.keys(value).length > 0) {
      unsupported.push(`${floor.floorId}.${field} is not supported in v1`);
    }
  }
  return unsupported;
}
