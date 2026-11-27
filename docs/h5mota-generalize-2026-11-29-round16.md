# h5mota 泛化测试：第 15 轮（2026-11-28 上午）

## 一句话

**centerFly 在闭环执行器里第一次真正飞成功**（`fly (1,2) → (11,10)`），
但只飞了一次就卡住——模型以为还有飞行器，实际已经用完了。

## 1. 本轮修的两个 bug

### (1) "空格"判据错了：`id==""` ≠ `getBlockId()==null`

`canUseItemEffect` 要求目标格 `core.getBlockId(x,y) == null`（完全没有方块）。
而普通地板格在我们的 dump 里 `id` 也是 `""`（因为 `getBlock` 返回的方块没有事件），
于是执行器把"有地板的格"当成可用落点，飞行静默失败。

修法：dump 增加 `empty: core.getBlockId(x,y) == null`，模型与执行器都改用这个字段。
`GhostTower4` 实测真空格 **52** 个（而 `id==""` 的格远多于这个数）。

### (2) `initial.fly` 漏算 `tools.centerFly`

引擎把对称飞行器存在 `hero.items.tools.centerFly`，而模型只读了 `tools.fly`。
结果吃到的飞行器不算数 → 闭环里模型给出的路线完全不含飞行。
已改成 `fly: (tools.fly||0) + (tools.centerFly||0)`。

## 2. 实机证据

```
[start] pos=1,11 hp=800 atk=10 def=10 boss=(6,7)
[plan 1] 飞行 -> 组件 c3
   -> fly (1,2) → (11,10) hp=780      ← 第一次飞行：实机成功！
[plan 2] 飞行 -> 组件 c0
   -> fly (11,10) → (11,10) hp=780    ← 之后 50 次全部空转
```

单独探针验证过：把英雄放到 (11,10)、给它 1 个 centerFly，
`core.useItem('centerFly')` → 位置变成 **(1,2)**，完全正常。

所以空转的原因是**背包里已经没有飞行器了**（模型计数与实际不一致），
`core.useItem` 静默失败、位置不变。

## 3. 下一轮第一件事

执行器每一步都要**以 dump 为准**同步资源（`tools.centerFly` / `pickaxe` / `bomb` / 钥匙），
不能沿用模型里的计数。具体做法：进入循环前把 `initial` 换成实测值，并在每次动作后校验
"预期资源变化 vs 实际变化"，不一致就重建模型。

## 4. 现状

| 塔 | 记录 | 模型 | 实机 |
|---|---|---|---|
| 1minute | 82 | 82 | **通关 hp=82（=记录）** |
| GhostTower4 | 268 | **518** | 飞成功 1 次，之后资源计数错乱 |
| MagicLampTower2 | 100 | **287** | 捡道具后地图变了 |
| Orange3 | 52 | 304 | 追人怪 |

## 5. 交付

- 代码：`lib/model.mjs`（`empty` 判据、`initial.fly`）、`engine/live_model_plan.mjs`（飞行步）、
  `engine/exec_route.mjs`、`engine/dump_*.mjs`（`empty` 字段）
- 提交：`dc55641`
