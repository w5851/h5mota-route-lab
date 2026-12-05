import { applyQiyueAction, expandQiyue, initialState, makeSearchWorld } from "./qiyue-search.mjs";

const directions = ["up", "down", "left", "right"];
const capital = (dir) => dir[0].toUpperCase() + dir.slice(1);

export function qiyueInputs(step) {
  const keys = (step.path ?? []).map((p) => p.jump ? "hop" + capital(p.dir) : p.dir);
  const direction = step.dirName ?? directions[step.dir];
  if (step.kind === "fly") keys.push("useCenter");
  else if (step.gentle) keys.push("take" + capital(direction));
  else if (step.kind !== "item") keys.push(direction);
  if (step.kind === "merchant") {
    keys.push("choose" + (step.option + 1), "choose" + (step.exitOption + 1));
  }
  return keys;
}

export function qiyueSnapshot(state) {
  return {
    x: state.x, y: state.y, hp: state.hp, atk: state.atk, def: state.def, money: state.money,
    cishu: state.cishu, huoshan: state.huoshan, ky: state.ky, kb: state.kb, kr: state.kr,
    shoes: state.shoes, fly: state.fly, coin: !!state.constants?.coin,
  };
}

export function compareQiyueState(expect, actual) {
  const mapped = { ...actual };
  if (actual.keys) Object.assign(mapped, {
    ky: actual.keys.yellowKey ?? 0, kb: actual.keys.blueKey ?? 0, kr: actual.keys.redKey ?? 0,
  });
  if (actual.tools) Object.assign(mapped, {
    shoes: actual.tools.jumpShoes ?? 0, fly: actual.tools.centerFly ?? 0,
  });
  return Object.entries(expect)
    .filter(([key, value]) => mapped[key] !== value)
    .map(([key, value]) => `${key} ${mapped[key]} != ${value}`);
}

export function resumeQiyue(load, candidate, actions = candidate.plan.length) {
  if (candidate.tower !== load.tower || candidate.version !== load.version || candidate.hard !== load.hard) {
    throw new Error("Prefix belongs to a different tower, difficulty or version");
  }
  if (candidate.options?.counterfactual && candidate.options.counterfactual !== "none") {
    throw new Error("Prefix uses counterfactual rules");
  }
  if (!Number.isInteger(actions) || actions < 0 || actions > candidate.plan.length) {
    throw new Error("Invalid count of prefix actions");
  }
  const world = makeSearchWorld(load);
  const bossIdx = 7 * world.W + 7;
  let state = initialState(load);
  if (world.startRegion >= 0) state.regionMask = 1n << BigInt(world.startRegion);
  for (let i = 0; i < actions; i++) {
    const step = candidate.plan[i];
    const matched = expandQiyue(world, state).find((action) =>
      action.kind === step.kind && action.id === step.id && action.x === step.at[0] && action.y === step.at[1]
      && qiyueInputs(action).join(",") === step.keys.join(","));
    if (!matched) throw new Error(`Prefix action ${i + 1} does not match a legal model transition`);
    const next = applyQiyueAction(world, load, state, matched, { bossIdx });
    if (!next.state) throw new Error(`Prefix action ${i + 1} rejected: ${next.reject}`);
    const diffs = compareQiyueState(step.expect, qiyueSnapshot(next.state));
    if (diffs.length) throw new Error(`Prefix action ${i + 1}: ${diffs.join(", ")}`);
    if (next.boss) throw new Error("Prefix already terminates at the boss");
    state = next.state;
  }
  return state;
}
