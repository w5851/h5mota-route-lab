import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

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
  state: {
    base: Record<string, number>;
    real: Record<string, number>;
    items: Record<string, number>;
    equipment: Record<string, string>;
  };
}

interface ReplayForWindowIr {
  source: string;
  towerId: string;
  hard?: string;
  seed?: number;
  summary: {
    routeLength: number;
    terminalScoreEstimate: number;
  };
  terminalScore?: unknown;
  appliedEquipmentActions?: string[];
  appliedShopPolicy?: string[];
  debug?: {
    snapshots?: ReplaySnapshot[];
  };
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
    terminalScore?: unknown;
  };
  regions: Array<{
    id: string;
    floors: string;
    actionCount: number;
    optimizableCount: number;
  }>;
  fixedPolicy: {
    equipmentActions: string[];
    shopPolicy: string[];
  };
  actions: WindowIrAction[];
}

export async function extractWindowIrAndWrite(options: {
  replay: string;
  out: string;
}): Promise<WindowIrReport> {
  const report = await extractWindowIr(options);
  await mkdir(dirname(options.out), { recursive: true });
  await writeFile(options.out, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  return report;
}

export async function extractWindowIr(options: { replay: string }): Promise<WindowIrReport> {
  const replay = JSON.parse(await readFile(options.replay, "utf8")) as ReplayForWindowIr;
  const snapshots = replay.debug?.snapshots ?? [];
  if (snapshots.length === 0) {
    throw new Error("extract-window-ir requires a replay generated with --debug-actions");
  }

  const actions = snapshots
    .filter(snapshot => snapshot.phase === "after")
    .map((snapshot, index) => snapshotToWindowAction(snapshot, index))
    .filter((action): action is WindowIrAction => action !== undefined);
  const regions = ["MT0..MT7", "MT8..MT15", "MT16..MT25", "other"].map(id => {
    const regionActions = actions.filter(action => action.region === id);
    return {
      id,
      floors: id,
      actionCount: regionActions.length,
      optimizableCount: regionActions.filter(action => action.optimizable).length
    };
  });

  const report: WindowIrReport = {
    source: options.replay,
    towerId: replay.towerId,
    baseline: {
      routeLength: replay.summary.routeLength,
      score: replay.summary.terminalScoreEstimate
    },
    regions,
    fixedPolicy: {
      equipmentActions: replay.appliedEquipmentActions ?? [],
      shopPolicy: replay.appliedShopPolicy ?? []
    },
    actions
  };
  if (replay.hard !== undefined) report.hard = replay.hard;
  if (replay.seed !== undefined) report.seed = replay.seed;
  if (replay.terminalScore !== undefined) report.baseline.terminalScore = replay.terminalScore;
  return report;
}

function snapshotToWindowAction(snapshot: ReplaySnapshot, sequence: number): WindowIrAction | undefined {
  const effectKind = stringField(snapshot.effect, "kind");
  if (!interestingEffectKinds.has(effectKind ?? "")) return undefined;

  const fixedReason = fixedReasonFor(snapshot, effectKind);
  const action: WindowIrAction = {
    id: `${snapshot.actionIndex}:${sequence}`,
    actionIndex: snapshot.actionIndex,
    routeAction: snapshot.action,
    eventKind: snapshot.kind,
    region: regionForFloor(snapshot.position.floorId),
    floorId: snapshot.position.floorId,
    x: snapshot.position.x,
    y: snapshot.position.y,
    direction: snapshot.position.direction,
    optimizable: fixedReason === undefined && optimizableEffectKinds.has(effectKind ?? ""),
    stateAfter: {
      base: snapshot.state.base,
      real: snapshot.state.real,
      keyItems: pickKeyItems(snapshot.state.items),
      equipment: snapshot.state.equipment
    }
  };
  if (effectKind !== undefined) action.effectKind = effectKind;
  if (snapshot.position.floorTitle !== undefined) action.floorTitle = snapshot.position.floorTitle;
  if (snapshot.tile !== undefined) action.tile = snapshot.tile;
  if (fixedReason !== undefined) action.fixedReason = fixedReason;
  assignOptionalString(action, "enemyId", snapshot.effect, "enemyId");
  assignOptionalString(action, "enemyName", snapshot.effect, "enemyName");
  assignOptionalString(action, "itemId", snapshot.effect, "itemId");
  assignOptionalString(action, "doorId", snapshot.effect, "doorId");
  assignOptionalNumber(action, "damage", snapshot.effect, "damage");
  assignOptionalNumber(action, "hpBefore", snapshot.effect, "hpBefore");
  assignOptionalNumber(action, "hpAfter", snapshot.effect, "hpAfter");
  assignOptionalNumber(action, "moneyReward", snapshot.effect, "moneyReward");
  assignOptionalNumber(action, "expReward", snapshot.effect, "expReward");
  return action;
}

const interestingEffectKinds = new Set([
  "battle",
  "itemPickup",
  "itemEffect",
  "door",
  "equipment",
  "shop",
  "itemShopInput",
  "eventInput",
  "choiceInput"
]);

const optimizableEffectKinds = new Set([
  "battle",
  "itemPickup",
  "itemEffect",
  "door"
]);

function fixedReasonFor(snapshot: ReplaySnapshot, effectKind: string | undefined): string | undefined {
  if (snapshot.kind === "equipment" || effectKind === "equipment") return "fixed-equipment-order";
  if (snapshot.kind === "shop" || effectKind === "itemShopInput") return "fixed-shop-policy";
  if (effectKind === "choiceInput") return "fixed-route-choice";
  if (snapshot.kind === "eventInput") return "event-input";
  return undefined;
}

function regionForFloor(floorId: string): string {
  const match = /^MT(\d+)$/.exec(floorId);
  if (!match) return "other";
  const index = Number.parseInt(match[1] ?? "", 10);
  if (index >= 0 && index <= 7) return "MT0..MT7";
  if (index >= 8 && index <= 15) return "MT8..MT15";
  if (index >= 16 && index <= 25) return "MT16..MT25";
  return "other";
}

function pickKeyItems(items: Record<string, number>): Record<string, number> {
  const keys = ["yellowKey", "blueKey", "redKey", "book", "fly", "I351", "freezeBadge"];
  return Object.fromEntries(keys.map(key => [key, items[key] ?? 0]).filter(([, value]) => value !== 0));
}

function stringField(value: Record<string, unknown> | undefined, key: string): string | undefined {
  const field = value?.[key];
  return typeof field === "string" ? field : undefined;
}

function numberField(value: Record<string, unknown> | undefined, key: string): number | undefined {
  const field = value?.[key];
  return typeof field === "number" ? field : undefined;
}

function assignOptionalString(
  action: WindowIrAction,
  outputKey: string,
  effect: Record<string, unknown> | undefined,
  inputKey: string
): void {
  const value = stringField(effect, inputKey);
  if (value !== undefined) {
    (action as unknown as Record<string, unknown>)[outputKey] = value;
  }
}

function assignOptionalNumber(
  action: WindowIrAction,
  outputKey: string,
  effect: Record<string, unknown> | undefined,
  inputKey: string
): void {
  const value = numberField(effect, inputKey);
  if (value !== undefined) {
    (action as unknown as Record<string, unknown>)[outputKey] = value;
  }
}
