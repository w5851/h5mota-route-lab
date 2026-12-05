// 解析 project.min.js（引擎真正加载的数据包，优先级高于单独的 data.js/maps.js）
// 结构：var data_<hash>={main:{...}}; var maps_<hash>={...}; var enemys_<hash>={...}; ...
// 后面还有 functions_<hash> 会覆盖 core.* 逻辑。
import fs from "node:fs";
import path from "node:path";

export function parseProjectMin(src) {
  const names = [...src.matchAll(/(?:^|[;\s])var\s+([A-Za-z0-9_]+)\s*=\s*\{/g)].map((m) => m[1]);
  const uniq = [...new Set(names)];
  const pick = (prefix) => uniq.find((n) => n.startsWith(prefix + "_")) || null;
  const dataVar = pick("data"), mapsVar = pick("maps"), enemysVar = pick("enemys"), itemsVar = pick("items"), fnVar = pick("functions");
  const wanted = [dataVar, mapsVar, enemysVar, itemsVar, fnVar].filter(Boolean);
  const dummyMain = { core: { control: {}, events: {}, plugin: {}, utils: {}, push() {}, hideStatusBar() {}, clearStatusBar() {}, startReplay() {} } };
  const dummyCore = { control: {}, events: {}, plugin: {}, utils: {}, push() {}, hideStatusBar() {}, clearStatusBar() {}, startReplay() {} };
  const body = src + `\n;return {${wanted.map((n) => `${JSON.stringify(n)}:${n}`).join(",")}};`;
  // eslint-disable-next-line no-new-func
  const out = new Function("main", "core", body)(dummyMain, dummyCore);
  return {
    data: dataVar ? out[dataVar] : null,
    maps: mapsVar ? out[mapsVar] : null,
    enemys: enemysVar ? out[enemysVar] : null,
    items: itemsVar ? out[itemsVar] : null,
    functions: fnVar ? out[fnVar] : null,
    vars: uniq,
  };
}

export function loadProject(dir) {
  const p = path.join(dir, "project.min.js");
  if (!fs.existsSync(p)) return null;
  try {
    return parseProjectMin(fs.readFileSync(p, "utf8"));
  } catch (e) {
    return { error: String(e).slice(0, 300) };
  }
}
