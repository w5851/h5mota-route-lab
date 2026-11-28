// Static model-side recomputation of a native route's score, independent of the replaying engine.
// It decodes the .h5route payload itself, walks the tower's own project data (maps/enemys/items/
// floors) and applies the documented h5Mota battle formula; it never loads the game or a browser.
//
// Usage: node route_model.mjs <route.h5route> --project <runtimeDir> [--out model.json]
//        [--runtime <engineRunDir>]   # cross-check gameSha256 against a replay's game-files.json
//
// Supported: single floor, key doors, canBreak walls (pickaxe), bombed enemies, item effects,
//           levelUp setValue actions, floor afterBattle win events. Anything else is reported in
//           `unsupported` and the score is withheld instead of guessed.
import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, resolve, relative } from "node:path";
import { execFileSync } from "node:child_process";

const argv = process.argv.slice(2);
const routePath = argv[0];
const opt = (n, d) => { const i = argv.indexOf("--" + n); return i >= 0 ? argv[i + 1] : d; };
if (!routePath) throw new Error("Usage: node route_model.mjs <route.h5route> --project <runtimeDir>");
const projectDir = resolve(opt("project"));
const outPath = opt("out");
const engineRun = opt("runtime");
const sha = (b) => createHash("sha256").update(b).digest("hex");

// ---------- project data (evaluated with node's own vm, same files the engine loads) ----------
function loadVar(file, prefixes) {
  const src = execFileSync(process.execPath, ["-e", `
    const fs=require('fs'),vm=require('vm');
    const src=fs.readFileSync(process.argv[1],'utf8');
    const box={main:{floors:{}}};const ctx=vm.createContext(box);
    vm.runInContext(src.replace(/^var\\s+([A-Za-z0-9_]+)\\s*=/, '$1 ='), Object.assign(ctx,{main:box.main}));
    const names=${JSON.stringify(prefixes)};
    const out={};
    for (const k of Object.keys(ctx)) for (const p of names) if (k.startsWith(p)) out[p]=ctx[k];
    process.stdout.write(JSON.stringify(out));
  `, file], { maxBuffer: 64 * 1024 * 1024 }).toString();
  return JSON.parse(src);
}

const projDir = existsSync(join(projectDir, "project")) ? join(projectDir, "project") : projectDir;
// The engine loads the packed project.min.js; prefer it when present so the model sees the same data.
const packed = existsSync(join(projDir, "project.min.js"));
let data, maps, enemys, items;
if (packed) {
  const src = await readFile(join(projDir, "project.min.js"), "utf8");
  const names = [...src.matchAll(/(?:^|[;\s])var\s+([A-Za-z0-9_]+)\s*=\s*\{/g)].map((m) => m[1]);
  const pick = (p) => names.find((n) => n.startsWith(p + "_"));
  const wanted = ["data", "maps", "enemys", "items"].map(pick).filter(Boolean);
  const body = src + `\n;return {${wanted.map((n) => `${JSON.stringify(n)}:${n}`).join(",")}};`;
  const box = new Function("main", "core", body)(
    { core: { control: {}, events: {}, plugin: {}, utils: {}, push() {}, hideStatusBar() {}, clearStatusBar() {}, startReplay() {} } },
    { control: {}, events: {}, plugin: {}, utils: {}, push() {}, hideStatusBar() {}, clearStatusBar() {}, startReplay() {} });
  data = box[pick("data")];
  maps = box[pick("maps")];
  enemys = box[pick("enemys")];
  items = box[pick("items")] || {};
} else {
  const vars = loadVar(join(projDir, "data.js"), ["data_", "main"]);
  data = Object.values(vars)[0];
  maps = (loadVar(join(projDir, "maps.js"), ["maps_"]))["maps_"] ?? Object.values(loadVar(join(projDir, "maps.js"), ["maps_"]))[0];
  enemys = Object.values(loadVar(join(projDir, "enemys.js"), ["enemys_"]))[0];
  items = Object.values(loadVar(join(projDir, "items.js"), ["items_"]))[0] || {};
}
const floorsSrc = await readFile(join(projDir, "floors.min.js"), "utf8");
const floorBox = { main: { floors: {} } };
new Function("main", floorsSrc + "\n;return main;")(floorBox.main);
const floors = floorBox.main.floors;

// ---------- route decoding (same grammar as core.decodeRoute) ----------
function decodeRoute(payload, idToName) {
  let compact = payload;
  try {
    const raw = execFileSync(process.execPath, ["-e", `
      const fs=require('fs');
      const LZ=require(${JSON.stringify(resolve(projectDir, "libs/thirdparty/lz-string.min.js"))});
      process.stdout.write(JSON.stringify({v:LZ.decompressFromBase64(process.argv[1])}));
    `, payload], { maxBuffer: 16 * 1024 * 1024 }).toString();
    const { v } = JSON.parse(raw);
    if (v != null && /^[-_a-zA-Z0-9+/=:().]*$/.test(v) && (v !== "" || payload.length < 8)) compact = v;
  } catch { /* engine also accepts an uncompressed route */ }
  const out = [];
  let i = 0;
  const num = (noparse) => {
    let s = "", first = true;
    for (;;) {
      const c = compact[i];
      if (c >= "0" && c <= "9") s += c;
      else if (c === "-" && first) s += c;
      else break;
      first = false; i++;
    }
    if (!s.length) s = "1";
    return noparse ? s : Number.parseInt(s, 10);
  };
  const str = () => { let s = ""; while (i < compact.length && compact[i] !== ":") s += compact[i++]; i++; return s; };
  const toId = (n) => (/^\d+$/.test(n) && idToName[n]) ? idToName[n] : n;
  while (i < compact.length) {
    const c = compact[i++];
    if (c === "(") { const j = compact.indexOf(")", i); if (j >= 0) { out.push(compact.slice(i, j)); i = j + 1; continue; } }
    const payloadStr = ["I", "e", "F", "S", "Q", "t"].includes(c);
    const n = payloadStr ? str() : num();
    switch (c) {
      case "U": case "D": case "L": case "R": {
        const d = { U: "up", D: "down", L: "left", R: "right" }[c];
        for (let k = 0; k < n; k++) out.push(d);
        break;
      }
      case "I": out.push("item:" + toId(String(n))); break;
      case "e": out.push("equip:" + toId(String(n))); break;
      case "u": out.push("unEquip:" + n); break;
      case "s": out.push("saveEquip:" + n); break;
      case "l": out.push("loadEquip:" + n); break;
      case "F": out.push("fly:" + n); break;
      case "c": out.push("choices:none"); break;
      case "C": out.push("choices:" + n); break;
      case "S": out.push("shop:" + n); break;
      case "T": out.push("turn"); break;
      case "t": out.push("turn:" + ({ U: "up", D: "down", L: "left", R: "right" }[String(n)[0]] ?? n)); break;
      case "G": out.push("getNext"); break;
      case "p": out.push("input:none"); break;
      case "P": out.push("input:" + n); break;
      case "Q": out.push("input2:" + n); break;
      case "N": out.push("no"); break;
      case "M": { i++; const x = n; i++; const y = num(); out.push(`move:${x}:${y}`); break; }
      case "K": out.push("key:" + n); break;
      case "k": { i++; const px = n; i++; const py = num(); out.push(`click:${px}:${py}`); break; }
      case "X": out.push("random:" + n); break;
      default: out.push(`unknown:${c}:${n}`); break;
    }
  }
  return out;
}

// ---------- state machine ----------
const routeBytes = await readFile(resolve(routePath));
const route = JSON.parse(routeBytes.toString("utf8").replace(/^\ufeff/, ""));
for (const k of ["name", "hard", "version", "route"]) if (typeof route[k] !== "string") throw new Error("unsupported route header: " + k);
const floorIds = data.main.floorIds;
if (floorIds.length !== 1) throw new Error("this model only handles single-floor towers; got " + floorIds.length);
const floorId = floorIds[0];
const floor = floors[floorId];
const idToName = {};
for (const [num, entry] of Object.entries(maps)) if (entry && entry.id) idToName[num] = entry.id;
const actions = decodeRoute(route.route, idToName);
const traceActions = argv.includes("--trace");

const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const value = (n) => data.values[n];
const unsupported = [];
const battles = [];
const pickups = [];

function itemEffectDelta(itemId) {
  const it = items[itemId];
  const eff = String(it?.itemEffect ?? "");
  if (!eff) return {};
  const hero = { hp: 1, atk: 0, def: 0, mdef: 0 };
  const fake = { values: { ...data.values }, status: { hero, thisMap: { ratio: floor.ratio ?? 1 } } };
  try { new Function("core", eff)(fake); } catch (e) { unsupported.push(`itemEffect threw for ${itemId}: ${String(e).slice(0, 80)}`); return {}; }
  const mul = /hero\.hp\s*\*\s*=\s*([0-9.]+)/.exec(eff);
  return { hp: hero.hp - 1, atk: hero.atk, def: hero.def, mdef: hero.mdef, mulHp: mul ? Number(mul[1]) : undefined };
}

const h0 = data.firstData.hero;
const state = {
  x: h0.loc.x, y: h0.loc.y, dir: h0.loc.direction,
  hp: h0.hp, atk: h0.atk, def: h0.def, mdef: h0.mdef ?? 0, lv: h0.lv ?? 1, exp: h0.exp ?? 0, money: h0.money ?? 0,
  keys: { yellowKey: 0, blueKey: 0, redKey: 0, greenKey: 0 },
  tools: { pickaxe: 0, bomb: 0 },
  cleared: new Set(),       // doors opened / enemies killed / items taken / walls broken
  won: false, wonEnding: null, lose: null,
};
for (const group of [h0.items?.constants, h0.items?.tools, h0.items?.equips]) {
  for (const [id, n] of Object.entries(group ?? {})) {
    if (id in state.keys) state.keys[id] += n;
    else if (id in state.tools) state.tools[id] += n;
  }
}

const cellOf = (x, y) => {
  const row = floor.map[y];
  if (!row) return null;
  const num = row[x];
  if (num === undefined) return null;
  const e = maps[num] || {};
  const out = Array.isArray(e.cannotOut) ? e.cannotOut : [];
  const inn = Array.isArray(e.cannotIn) ? e.cannotIn : [];
  let arrowDir = null;
  if (out.length || inn.length) {
    const free = ["up", "down", "left", "right"].filter((d) => !out.includes(d));
    arrowDir = out.length && free.length === 1 ? free[0] : (inn.length === 1 ? inn[0] : null);
  }
  return { num, id: e.id ?? null, cls: e.cls ?? null,
    doorKeys: e.doorInfo?.keys ? Object.keys(e.doorInfo.keys) : null, canBreak: !!e.canBreak, arrowDir };
};
const free = (c) => !!c && !c.id;
const pickupable = (c) => ["items", "tools", "constants", "equips"].includes(c?.cls || "");
const blocked = (c) => !!c && !!c.id && !pickupable(c) && !c.arrowDir;
const hasAfterBattle = (x, y) => floor.afterBattle?.[`${x},${y}`];

function damageOf(enemyId) {
  const e = enemys[enemyId];
  if (!e) { unsupported.push(`missing enemy ${enemyId}`); return null; }
  if (e.hp <= 0) return null;
  const per = state.atk - e.def;
  if (per <= 0) return null;
  const rounds = Math.ceil(e.hp / per);
  const hit = Math.max(0, e.atk - state.def);
  // h5Mota: the hero strikes first, so the enemy lands rounds-1 hits.
  return (rounds - 1) * hit;
}

function pickUp(itemId, x, y) {
  state.cleared.add(`${x},${y}`);
  const it = items[itemId] || {};
  if (itemId in state.keys) { state.keys[itemId] += 1; pickups.push({ x, y, id: itemId, kind: "key", after: snap() }); return; }
  if (itemId in state.tools) { state.tools[itemId] += 1; pickups.push({ x, y, id: itemId, kind: "tool", after: snap() }); return; }
  const dx = itemEffectDelta(itemId);
  state.hp += dx.hp ?? 0; state.atk += dx.atk ?? 0; state.def += dx.def ?? 0; state.mdef += dx.mdef ?? 0;
  if (dx.mulHp) state.hp = Math.round(state.hp * dx.mulHp);
  pickups.push({ x, y, id: itemId, kind: it.cls ?? "item", after: snap() });
}

function snap() {
  return { x: state.x, y: state.y, hp: state.hp, atk: state.atk, def: state.def, mdef: state.mdef,
    ky: state.keys.yellowKey, kb: state.keys.blueKey, pickaxe: state.tools.pickaxe, bomb: state.tools.bomb };
}

function doBattle(enemyId, x, y) {
  const dmg = damageOf(enemyId);
  if (dmg == null) throw new Error(`enemy ${enemyId} is not battleable at atk=${state.atk} def=${state.def}`);
  const before = state.hp;
  state.hp -= dmg;
  const e = enemys[enemyId];
  state.money += Math.floor(e.money ?? 0);
  state.exp += Math.floor(e.exp ?? 0);
  state.cleared.add(`${x},${y}`);
  battles.push({ enemyId, x, y, damage: dmg, hpBefore: before, hpAfter: state.hp, atk: state.atk, def: state.def });
  if (state.hp <= 0) { state.lose = `hp ${state.hp} after ${enemyId}`; return; }
  // levelUp: firstData.levelUp[lv] with need/action
  for (;;) {
    const next = data.firstData.levelUp?.[state.lv];
    if (!next) break;
    const need = Number.parseInt(next.need ?? "", 10);
    if (!Number.isFinite(need) || state.exp < need) break;
    state.lv += 1;
    if (next.clear) state.exp -= need;
    for (const act of next.action ?? []) {
      if (act?.type === "setValue" && typeof act.name === "string" && act.name.startsWith("status:")) {
        const key = act.name.slice(7);
        const v = Number(act.value) || 0;
        state[key] = (Number(state[key]) || 0) + (act.operator === "-=" ? -v : v);
      }
    }
  }
  const after = hasAfterBattle(x, y);
  if (Array.isArray(after)) for (const ev of after) {
    if (ev?.type === "win") { state.won = true; state.wonEnding = String(ev.reason ?? ""); }
    else unsupported.push(`afterBattle event ${ev?.type} at ${x},${y} is not modelled`);
  }
}

function useItem(itemId) {
  const [dx, dy] = DIRS[state.dir];
  const tx = state.x + dx, ty = state.y + dy;
  const c = cellOf(tx, ty);
  if (itemId === "pickaxe") {
    if (!c || !c.canBreak) { unsupported.push(`pickaxe target ${tx},${ty} is not breakable`); }
    if (state.tools.pickaxe <= 0) { unsupported.push("pickaxe used with none in inventory"); }
    state.tools.pickaxe -= 1;
    state.cleared.add(`${tx},${ty}`);
    return;
  }
  if (itemId === "bomb") {
    if (state.tools.bomb <= 0) { unsupported.push("bomb used with none in inventory"); }
    if (!c || !(c.cls || "").startsWith("enemys")) { unsupported.push(`bomb target ${tx},${ty} is not an enemy`); }
    state.tools.bomb -= 1;
    state.cleared.add(`${tx},${ty}`);
    const after = hasAfterBattle(tx, ty);
    if (Array.isArray(after)) for (const ev of after) {
      if (ev?.type === "win") { state.won = true; state.wonEnding = String(ev.reason ?? ""); }
    }
    return;
  }
  // other field items: only the ones with pure status effects are meaningful during a route
  const it = items[itemId];
  if (!it) { unsupported.push(`used unknown item ${itemId}`); return; }
  if (it.useItemEffect) { unsupported.push(`useItemEffect of ${itemId} is not modelled`); }
}

for (const [index, action] of actions.entries()) {
  if (traceActions) console.error(`[${index}] ${action} @ ${state.x},${state.y} dir=${state.dir} hp=${state.hp} atk=${state.atk} def=${state.def} ky=${state.keys.yellowKey} kb=${state.keys.blueKey} pick=${state.tools.pickaxe} bomb=${state.tools.bomb}`);
  if (state.won || state.lose) { unsupported.push(`actions after the ending at index ${index}`); break; }
  if (action in DIRS) {
    state.dir = action;
    const [dx, dy] = DIRS[action];
    const nx = state.x + dx, ny = state.y + dy;
    const c = cellOf(nx, ny);
    const key = `${nx},${ny}`;
    const gone = state.cleared.has(key);
    // 箭头格单向：站在箭头格上只能顺着箭头方向走；逆着箭头也进不去（引擎逐格实测）。
    const standing = cellOf(state.x, state.y);
    if (standing?.arrowDir && action !== standing.arrowDir) continue;
    if (!gone && c?.arrowDir && action !== c.arrowDir) continue;
    if (!gone && c && c.doorKeys && c.doorKeys.length) {
      const doorKey = c.doorKeys[0];
      if ((state.keys[doorKey] ?? 0) <= 0) { unsupported.push(`door ${c.id} at ${nx},${ny} opened without ${doorKey}`); }
      state.keys[doorKey] -= 1;
      state.cleared.add(key);
      continue;                       // the hero stays put; the next press walks through
    }
    if (!gone && c && (c.cls || "").startsWith("enemys")) {
      doBattle(c.id, nx, ny);
      continue;
    }
    if (!gone && blocked(c)) continue;   // wall / solid: the press only turns the hero
    state.x = nx; state.y = ny;
    if (!gone && pickupable(c)) pickUp(c.id, nx, ny);
    continue;
  }
  if (action.startsWith("item:")) { useItem(action.slice(5)); continue; }
  if (action === "no") continue;
  unsupported.push(`action ${action} is not modelled`);
}

const out = {
  tower: route.name, hard: route.hard, ending: state.wonEnding, metric: "hp",
  score: state.won ? state.hp : null,
  version: data.firstData.version, seed: route.seed, routeSha256: sha(routeBytes),
  actions: actions.length, finalState: { ...snap(), lv: state.lv, money: state.money, exp: state.exp },
  won: state.won, lose: state.lose, battles, pickups, unsupported,
};

// gameSha256 must be computed the same way the native player does: sha256 over the game-files.json
// manifest (relative path -> file hash) it writes next to the replay log.
{
  const root = projectDir;
  const files = new Set([join(root, "index.html")]);
  const { readdirSync, statSync } = await import("node:fs");
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      const st = statSync(p);
      if (st.isDirectory()) walk(p); else if (p.endsWith(".js")) files.add(p);
    }
  };
  for (const name of readdirSync(root)) {
    const p = join(root, name);
    if (name.endsWith(".js") && statSync(p).isFile()) files.add(p);
  }
  walk(join(root, "libs"));
  walk(join(root, "project"));
  const manifest = {};
  for (const f of [...files].map((f) => relative(root, f).split("\\").join("/")).sort()) {
    manifest[f] = sha(await readFile(join(root, f)));
  }
  const text = JSON.stringify(manifest, null, 2) + "\n";
  out.gameSha256 = sha(Buffer.from(text, "utf8"));
  out.gameFiles = Object.keys(manifest).length;
  if (engineRun) {
    const played = JSON.parse(await readFile(join(engineRun, "game-files.json"), "utf8"));
    const playedText = await readFile(join(engineRun, "game-files.json"), "utf8");
    if (playedText !== text) throw new Error("game-files manifest in " + engineRun + " differs from the model's own rebuild");
    out.gameManifestMatchesReplay = sha(Buffer.from(playedText, "utf8")) === out.gameSha256;
    if (JSON.stringify(played) !== JSON.stringify(manifest)) throw new Error("manifest content mismatch with replay");
  }
}

if (outPath) {
  await writeFile(outPath, JSON.stringify(out, null, 2) + "\n", "utf8");
  console.log(JSON.stringify({ out: resolve(outPath), score: out.score, ending: out.ending, actions: out.actions,
    battles: out.battles.length, pickups: out.pickups.length, unsupported: out.unsupported.length }, null, 1));
} else {
  console.log(JSON.stringify(out, null, 1));
}
if (out.unsupported.length) { console.error("model is not exact:", out.unsupported.slice(0, 5)); process.exitCode = 2; }
