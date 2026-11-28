# h5mota 泛化测试：第 21 轮（2026-11-28 上午）

## 一句话

给 dump 加了"**等方块数量稳定**"和"**material 兜底解码**"，
救回了一批"运行时方块表为空"的塔（`kaiweidancengta` / `hhbs` 的地图重新可读），
但它们的通关格 `(6,0)` 在数据里是**空格**——通关靠的是运行时才生成的东西，仍然打不了。

## 1. dump 两处加固

```js
// ① 等方块数量连续两次相同再落盘（有些塔的方块是脚本延迟放上去的）
// ② 运行时方块表为空时，改用 floors[fid].map 的编号去 core.material.maps 里查定义
```

效果：

```
kaiweidancengta  {"floor":94,"solid":75}     ← 之前是 {"empty":169}
hhbs             {"floor":87,"solid":82}
5minlz4          解码时报错（material 表里缺某个编号）
```

## 2. 但通关格仍然是空的

```
kaiweidancengta  (6,0) -> 空格, noPass=true, winAfter=false
hhbs             (6,0) -> 空格, noPass=true, winAfter=false
```

而 `floors[fid].afterBattle` 里确实写着 `"6,0"`（说明那一格会触发战斗/通关），
可地图数据里它是 **0（空）**——方块是运行时生成的。

`batch_reach` 结果：

```
kaiweidancengta  win cell not passable
hhbs             win cell not passable
```

## 3. 结论：这类塔超出当前方法

- `GhostTower4`：怪会动态生成（已实测）
- `kaiweidancengta`/`hhbs`：方块与通关条件都在运行时生成，静态地图里没有
- `MagicLampTower2`：捡道具会改地图

**能稳定建模的是"运行时方块表完整"的塔**，而这类塔的榜单记录通常也更强。

## 4. 现状

| 塔 | 记录 | 模型 | 实机 |
|---|---|---|---|
| 1minute | 82 | 82 | **通关 hp=82（=记录）** ✅ 三件套齐全（但未超过） |
| GhostTower4 | 268 | 204/518 | 怪会动态生成 |
| MagicLampTower2 | 100 | 287 | 捡道具改地图 |
| Orange3 | 52 | 304 | 追人怪 |

## 5. 下一轮方向

1. 把 `batch_reach`（可达性目标）跑遍**所有 66 座有 winCells 的塔**，
   看有没有"通关格可通行且模型 > 记录"的塔（这是最后一类没扫过的）
2. 若有，直接走 `exec_route2` 实机验证
