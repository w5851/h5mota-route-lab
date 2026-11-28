// 区块访问图：把「从起始块出发，到某块要几双鞋 / 几把钥匙」算成 Pareto 前沿。
// 只是 qiyue_access.mjs 的计算部分，抽出来是为了能写 fixture。

/** 门格 / 怪格把相邻区块连起来；跳跃边（中间不可走、落点不是实心）花 1 双鞋。 */
export function buildAccessGraph(load, world) {
  const W = load.W, H = load.H;
  const DIRS = [[0, -1], [0, 1], [-1, 0], [1, 0]];
  const reg = world.regionOf;
  const n = world.nRegions;
  const edges = [];
  const addEdge = (a, b, shoes, keys, kind, at) => {
    if (a < 0 || b < 0 || a === b) return;
    edges.push({ a, b, shoes, keys, kind, at });
  };
  const doorKey = (id) => {
    if (!id || typeof id !== "string") return null;
    if (/^yellowDoor/.test(id)) return "yellowKey";
    if (/^blueDoor/.test(id)) return "blueKey";
    if (/^redDoor/.test(id)) return "redKey";
    return null;
  };
  for (let i = 0; i < load.cells.length; i++) {
    const c = load.cells[i];
    const cx = i % W, cy = (i / W) | 0;
    const isDoor = c.trigger === "openDoor" && c.id;
    const isEnemy = c.cls && /^enem/.test(c.cls);
    if (!isDoor && !isEnemy) continue;
    const adj = new Set();
    for (const [dx, dy] of DIRS) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const r = reg[ny * W + nx];
      if (r >= 0) adj.add(r);
    }
    const list = [...adj];
    for (let a = 0; a < list.length; a++) for (let b = a + 1; b < list.length; b++) {
      addEdge(list[a], list[b], 0, doorKey(c.id) ? 1 : 0, isDoor ? "door" : "enemy", [cx, cy]);
    }
  }
  for (let i = 0; i < load.cells.length; i++) {
    const a = reg[i];
    if (a < 0) continue;
    const cx = i % W, cy = (i / W) | 0;
    for (const [dx, dy] of DIRS) {
      const mx = cx + dx, my = cy + dy, lx = cx + 2 * dx, ly = cy + 2 * dy;
      if (lx < 0 || ly < 0 || lx >= W || ly >= H) continue;
      const mi = my * W + mx, li = ly * W + lx;
      if (reg[mi] >= 0) continue;                       // 中间能站就不用跳
      if (load.cells[li].noPass) continue;              // 落点不能是实心
      const b = reg[li];
      if (b >= 0) addEdge(a, b, 1, 0, load.cells[li].id ? "jump-item" : "jump", [cx, cy]);
    }
  }
  return { reg, n, edges };
}

/** Pareto 标签扩散：每个区块给出不被支配的 (鞋, 钥匙) 组合。 */
export function accessFronts(graph, startRegion, limits = { shoes: 12, keys: 26 }) {
  const front = Array.from({ length: graph.n }, () => []);
  const pushLabel = (r, label) => {
    for (const l of front[r]) if (l.shoes <= label.shoes && l.keys <= label.keys) return false;
    front[r] = front[r].filter((l) => !(label.shoes <= l.shoes && label.keys <= l.keys));
    front[r].push(label);
    return true;
  };
  if (startRegion < 0) return front;
  pushLabel(startRegion, { shoes: 0, keys: 0, path: [] });
  const queue = [startRegion];
  const inQueue = new Set([startRegion]);
  while (queue.length) {
    const r = queue.shift();
    inQueue.delete(r);
    const labels = front[r].slice();
    for (const e of graph.edges) {
      if (e.a !== r && e.b !== r) continue;
      const other = e.a === r ? e.b : e.a;
      for (const l of labels) {
        const next = { shoes: l.shoes + e.shoes, keys: l.keys + e.keys,
          path: [...l.path, { kind: e.kind, at: e.at, shoes: e.shoes, keys: e.keys }] };
        if (next.shoes > limits.shoes || next.keys > limits.keys) continue;
        if (pushLabel(other, next) && !inQueue.has(other)) { queue.push(other); inQueue.add(other); }
      }
    }
  }
  return front;
}
