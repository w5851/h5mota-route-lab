// 一次性单向格（神灯塔2 的 `light` → `darkLight`）的通用状态机。
//
// 实机实测（target/claims/mlt2-light-20261128-a/light-probe.json，MagicLampTower2 模式 1）：
//   站在 (5,7) → 按 down 进 (5,8)：这一格立刻变成 `darkLight` 且 noPass=true，勇士站在上面；
//   什么都不按 → 不会被推开（不会自己动）；
//   再按 down 走到 (5,9) → (5,8) 仍是 `darkLight`，**回不去**。
//
// 所以它既不是普通地板（会被重复穿越），也不是实心墙（能进一次）。
// 状态里必须记住“哪些一次性格已经花掉”，否则静态图会给出“先进口袋再出来”的死路。

/** 格 id 是否属于一次性单向格（判据是名字形态，不写死塔名）。 */
export function isOneShotId(id) {
  return typeof id === "string" && /^dark?Light$|^light$|^lights$|^lightOff$|^lightOn$/i.test(id);
}

/** 从格子数组里挑出一次性格，返回 cell 下标 -> 序号。 */
export function makeOneShotIndex(cells) {
  const idx = new Map();
  cells.forEach((c, i) => { if (c && isOneShotId(c.id)) idx.set(i, idx.size); });
  return idx;
}

/** 初始状态：spent 是 BigInt 位掩码；hero 站在 (x,y)。 */
export function oneShotState(x, y) {
  return { x, y, spent: 0n };
}

const bitOf = (mask, i) => (((mask ?? 0n) >> BigInt(i)) & 1n) === 1n;
const withBit = (mask, i) => (mask ?? 0n) | (1n << BigInt(i));

/**
 * 尝试把勇士走进邻格 targetIdx。
 * @returns {{state, event}|null} null 表示这一步不合法（已花掉的一次性格）。
 */
export function stepOneShot(state, { index, cells }, targetIdx) {
  const cell = cells[targetIdx];
  if (!cell) return null;
  const slot = index.get(targetIdx);
  if (slot != null && bitOf(state.spent, slot)) return null;          // 已经走过一次，回不去
  const next = { x: cell.x, y: cell.y, spent: state.spent };
  if (slot != null) {
    next.spent = withBit(next.spent, slot);
    return { state: next, event: { kind: "oneshot-spent", cell: targetIdx, became: "darkLight" } };
  }
  return { state: next, event: null };
}

/** 这一格当前还能不能进（已经站在上面不算“再进一次”）。 */
export function canEnterOneShot(state, { index }, targetIdx) {
  const slot = index.get(targetIdx);
  if (slot == null) return true;
  return !bitOf(state.spent, slot);
}
