import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import vm from "node:vm";
import LZString from "lz-string";

interface H5MotaRouteFile {
  name: string;
  hard?: string;
  seed?: number;
  route: string;
  version?: string;
}

interface H5MotaMapEntry {
  id?: string;
}

export interface DecodedH5Route {
  source: string;
  name: string;
  hard?: string;
  seed?: number;
  version?: string;
  routeLength: number;
  counts: Record<string, number>;
  specialActionCount: number;
  specialActions: string[];
  actions: string[];
}

export async function decodeRouteAndWrite(options: {
  route: string;
  project?: string;
  out: string;
}): Promise<DecodedH5Route> {
  const decoded = await decodeH5RouteFile(options);
  await mkdir(dirname(options.out), { recursive: true });
  await writeFile(options.out, `${JSON.stringify(decoded, null, 2)}\n`, "utf8");
  return decoded;
}

export async function decodeH5RouteFile(options: {
  route: string;
  project?: string;
}): Promise<DecodedH5Route> {
  const routeText = (await readFile(options.route, "utf8")).trim();
  const outer = parseRouteOuter(routeText);
  const routeFile = JSON.parse(outer) as H5MotaRouteFile;
  if (!routeFile.route) {
    throw new Error(`No route field found in ${options.route}`);
  }

  const maps = options.project ? await loadMaps(options.project) : {};
  const actions = decodeCompressedRoute(routeFile.route, maps);
  const counts = countActions(actions);
  const specialActions = actions.filter(action => !isDirection(action));

  const decoded: DecodedH5Route = {
    source: options.route,
    name: routeFile.name,
    routeLength: actions.length,
    counts,
    specialActionCount: specialActions.length,
    specialActions,
    actions
  };
  if (routeFile.hard !== undefined) decoded.hard = routeFile.hard;
  if (routeFile.seed !== undefined) decoded.seed = routeFile.seed;
  if (routeFile.version !== undefined) decoded.version = routeFile.version;
  return decoded;
}

function decodeCompressedRoute(route: string, maps: Record<string, H5MotaMapEntry>): string[] {
  let compact = route;
  try {
    const decompressed = LZString.decompressFromBase64(route);
    if (
      decompressed != null &&
      /^[-_a-zA-Z0-9+/=:().]*$/.test(decompressed) &&
      (decompressed !== "" || route.length < 8)
    ) {
      compact = decompressed;
    }
  } catch {
    // H5Mota accepts both compressed and already-compact routes.
  }

  const state = { route: compact, index: 0, actions: [] as string[] };
  while (state.index < state.route.length) {
    decodeOne(state, state.route.charAt(state.index++), maps);
  }
  return state.actions;
}

function decodeOne(
  state: { route: string; index: number; actions: string[] },
  code: string,
  maps: Record<string, H5MotaMapEntry>
): void {
  if (code === "(") {
    const index = state.route.indexOf(")", state.index);
    if (index >= 0) {
      state.actions.push(state.route.substring(state.index, index));
      state.index = index + 1;
      return;
    }
  }

  const next = stringPayloadCodes.has(code) ? getString(state) : getNumber(state);
  const directions: Record<string, string> = { U: "up", D: "down", L: "left", R: "right" };

  switch (code) {
    case "U":
    case "D":
    case "L":
    case "R":
      for (let i = 0; i < (next as number); i += 1) {
        state.actions.push(directions[code] ?? code);
      }
      break;
    case "I":
      state.actions.push(`item:${numberToId(String(next), maps)}`);
      break;
    case "u":
      state.actions.push(`unEquip:${next}`);
      break;
    case "e":
      state.actions.push(`equip:${numberToId(String(next), maps)}`);
      break;
    case "s":
      state.actions.push(`saveEquip:${next}`);
      break;
    case "l":
      state.actions.push(`loadEquip:${next}`);
      break;
    case "F":
      state.actions.push(`fly:${next}`);
      break;
    case "c":
      state.actions.push("choices:none");
      break;
    case "C":
      state.actions.push(`choices:${next}`);
      break;
    case "S":
      state.actions.push(`shop:${next}`);
      break;
    case "T":
      state.actions.push("turn");
      break;
    case "t":
      state.actions.push(`turn:${directions[String(next)] ?? next}`);
      break;
    case "G":
      state.actions.push("getNext");
      break;
    case "p":
      state.actions.push("input:none");
      break;
    case "P":
      state.actions.push(`input:${next}`);
      break;
    case "Q":
      state.actions.push(`input2:${next}`);
      break;
    case "N":
      state.actions.push("no");
      break;
    case "M":
      state.index += 1;
      state.actions.push(`move:${next}:${getNumber(state)}`);
      break;
    case "K":
      state.actions.push(`key:${next}`);
      break;
    case "k":
      state.index += 1;
      {
        const px = getNumber(state);
        state.index += 1;
        const py = getNumber(state);
        state.actions.push(`click:${next}:${px}:${py}`);
      }
      break;
    case "X":
      state.actions.push(`random:${next}`);
      break;
    default:
      state.actions.push(`unknown:${code}:${next}`);
      break;
  }
}

const stringPayloadCodes = new Set(["I", "e", "F", "S", "Q", "t"]);

function getNumber(state: { route: string; index: number }): number {
  let number = "";
  let first = true;
  while (state.index < state.route.length) {
    const char = state.route.charAt(state.index);
    if (char >= "0" && char <= "9") {
      number += char;
    } else if (char === "-" && first) {
      number += char;
    } else {
      break;
    }
    first = false;
    state.index += 1;
  }
  return Number.parseInt(number.length === 0 ? "1" : number, 10);
}

function getString(state: { route: string; index: number }): string {
  let value = "";
  while (state.index < state.route.length && state.route.charAt(state.index) !== ":") {
    value += state.route.charAt(state.index);
    state.index += 1;
  }
  state.index += 1;
  return value;
}

function numberToId(number: string, maps: Record<string, H5MotaMapEntry>): string {
  if (/^\d+$/.test(number)) {
    return maps[number]?.id ?? number;
  }
  return number;
}

function countActions(actions: string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const action of actions) {
    const key = action.includes(":") ? action.split(":", 1)[0] ?? action : action;
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

function isDirection(action: string): boolean {
  return action === "up" || action === "down" || action === "left" || action === "right";
}

function decompressRequired(value: string, label: string): string {
  const decompressed = LZString.decompressFromBase64(value);
  if (decompressed == null) {
    throw new Error(`Failed to decompress ${label}`);
  }
  return decompressed;
}

function parseRouteOuter(value: string): string {
  if (value.startsWith("{")) return value;
  return decompressRequired(value, "outer h5route file");
}

async function loadMaps(root: string): Promise<Record<string, H5MotaMapEntry>> {
  const projectDir = await resolveProjectDir(root);
  return loadVarAssignment<Record<string, H5MotaMapEntry>>(join(projectDir, "maps.js"), "maps_");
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
