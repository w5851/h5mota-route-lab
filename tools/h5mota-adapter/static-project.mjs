// Read the data-only subset of H5Mota's editor output, including packed floors.
// Do not execute project scripts to inspect a map. Reject unsupported syntax.
import { parse } from "acorn";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

const ast = (s) => parse(s, { ecmaVersion: "latest" }).body.filter(n => n.type !== "EmptyStatement");
function value(n) {
  if (n?.type === "Literal" && !n.regex && !n.bigint) return n.value;
  if (n?.type === "ArrayExpression") return n.elements.map(value);
  if (n?.type === "ObjectExpression") {
    return Object.fromEntries(n.properties.map(p => {
      if (p.type !== "Property" || p.kind !== "init" || p.computed || p.method || p.shorthand)
        throw new Error("Expected a literal object property");
      return [p.key.name ?? p.key.value, value(p.value)];
    }));
  }
  if (n?.type === "UnaryExpression" && n.argument.type === "Literal") {
    const x = value(n.argument);
    if (n.operator === "!" && (x === 0 || x === 1)) return !x;
    if ((n.operator === "-" || n.operator === "+") && typeof x === "number")
      return n.operator === "-" ? -x : x;
  }
  throw new Error(`Unsupported static value: ${n?.type ?? "array hole"}`);
}
export function variableData(text, prefix) {
  const nodes = ast(text);
  const d = nodes[0]?.declarations?.[0];
  if (nodes.length !== 1 || nodes[0].type !== "VariableDeclaration" ||
      nodes[0].declarations.length !== 1 || d.id.type !== "Identifier" || !d.id.name.startsWith(prefix))
    throw new Error(`Expected one declaration named ${prefix}*`);
  return value(d.init);
}
function key(n) {
  if (n?.type !== "MemberExpression") return null;
  if (!n.computed && n.property.type === "Identifier") return n.property.name;
  if (n.computed && n.property.type === "Literal" && typeof n.property.value === "string") return n.property.value;
  return null;
}
export function floorData(text) {
  const floors = new Map();
  for (const s of ast(text)) {
    if (s.type !== "ExpressionStatement") throw new Error("Expected a floor assignment");
    const exprs = s.expression.type === "SequenceExpression" ? s.expression.expressions : [s.expression];
    for (const e of exprs) {
      const lhs = e.left, id = key(lhs);
      if (e.type !== "AssignmentExpression" || e.operator !== "=" || !id ||
          key(lhs.object) !== "floors" || lhs.object.object.type !== "Identifier" || lhs.object.object.name !== "main")
        throw new Error("Expected main.floors.<id> = <object>");
      const floor = value(e.right);
      if (floors.has(id) || floor?.floorId !== id || !Array.isArray(floor.map))
        throw new Error(`Duplicate or invalid floor ${id}`);
      floors.set(id, floor);
    }
  }
  if (!floors.size) throw new Error("No floors were found");
  return floors;
}
export function safeName(id) {
  if (typeof id !== "string" || !id || /[<>:"/\\|?*\x00-\x1f]/u.test(id) ||
      /[. ]$/.test(id) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(id))
    throw new Error(`Invalid project or floor name: ${id}`);
  return id;
}
export async function readProjectFloor(dir, id) {
  const file = join(dir, "floors", safeName(id) + ".js");
  let s;
  try { s = await readFile(file, "utf8"); }
  catch (e) { if (e.code !== "ENOENT") throw e; s = await readFile(join(dir, "floors.min.js"), "utf8"); }
  const f = floorData(s).get(id);
  if (!f) throw new Error(`Missing floor ${id} in ${dir}`);
  return f;
}
