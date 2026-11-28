# h5mota 泛化测试：第 22 轮（2026-11-28 上午）

## 一句话

`batch_reach`（可达性目标）跑遍 **98 座塔，0 座超记录**；
同时把"传送带感知走路"和"受限拾取"做进执行器，
`MagicLampTower2` 第一次连续打开了门 + 破墙（hp 1000→1150）。

## 1. batch_reach 全量结果（98 座）

```
rows 98  solved 0  beats 0
tags: win cell not passable 61 | no winCells 27 | model err 9 | goal comp unreachable 1
```

**结论**：`winCells` 里 61 座的通关格在我们的数据里根本不可通行
（要么是实心/运行时生成，要么是"走到就通关"的特殊块），
所以"可达性目标"这条路在现有数据下走不通。

## 2. 执行器两处改进

### (1) 受限拾取 `LOOT_RE`

实测：`MagicLampTower2` 只捡钥匙/镐/炸弹时，地图**只变化 2 格**（捡掉的两个道具），
结构完全不变（门仍 12 扇、方块 121→119）。

```
diff 6,4 items:yellowKey -> (空)
diff 6,5 items:pickaxe   -> (空)
total diffs 2
```

之前"捡完道具后组件数 27→28"是**某个特定道具**（被全量拾取捡到）触发的。
现在可以用 `LOOT_RE="Key|pickaxe|bomb|centerFly"` 只捡安全的道具。

### (2) 传送带感知走路

箭头（`arrowRight` 等）会把英雄强制推走，固定路径于是全部失效。
`walkTo` 改成**每走一格都重新按实际位置找路**（最多 80 步），
并可用 `ALLOW_ARROW=1` 允许踩箭头（顺着传送带走）。

## 3. 实机日志

```
[start] hp=1000 atk=10 def=10 pos=6,6 boss=(6,0)
[pickup] hp=1000 tools={"pickaxe":1,"yellowKey":1,"bomb":1}
[plan] 模型终局=175 步数=12
  door:yellowDoor(9,5) -> hp=1000        ← 开成
  wall:autotile5(9,0) -> hp=1150         ← 破墙+顺手捡到药水
（随后卡在第 3 步，走路在传送带上反复抖动，需加重试上限/失败即重规划）
```

## 4. 现状

| 塔 | 记录 | 模型 | 实机 |
|---|---|---|---|
| 1minute | 82 | 82 | **通关 hp=82（=记录）** ✅ 三件套齐全 |
| MagicLampTower2 | 100 | 175 | 门+墙已打通，卡在传送带抖动 |
| GhostTower4 | 268 | 204 | 怪动态生成 |
| Orange3 | 52 | 304 | 追人怪 |

## 5. 交付

- 代码：`engine/exec_route2.mjs`（传送带走路 + `LOOT_RE`）、`engine/batch_reach.mjs`（`--all`）、`engine/batch_win.mjs`（飞行步兼容）
- 数据：`docs/h5mota-batch-reach-2026-11-28.json`
- 提交：`f3c55a2`
