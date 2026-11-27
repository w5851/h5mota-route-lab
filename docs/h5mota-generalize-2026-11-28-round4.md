# h5mota 泛化测试：第 3 轮（2026-11-28 深夜）

## 一句话

这轮把"建模"从**解析 project.min.js** 换成**直接 dump 引擎运行时**，
并加了两个执行端工具（闭环回放 / 引擎内贪心规划）和一个**路线校验器**。
结果是：所有"自算破纪录"的路线都被证明是模型缺口造出来的假货，
但执行链路本身已经被打通到"能一路走到 boss 面前"。

## 1. 关键改动：运行时快照建模

`engine/dump_runtime.mjs <塔>`：开局后用引擎自己的接口导出整张图

```
core.getBlock(x,y) -> {id, cls, doorInfo.keys, trigger}
core.noPass(x,y)   -> 是否真的走不过去（门/怪/锁都算）
core.values / status.thisMap.ratio / hero.items
```

存成 `$H5MOTA_WORK/runtime_<塔>.json`，`lib/model.mjs` 优先用它建模型。
对比（同一座塔，旧解析 vs 运行时）：

| 塔 | 旧模型 | 运行时模型 |
|---|---|---|
| MMSingle | door 45 / floor 42 | **door 6** / solid 73 / floor 31 |
| putongdancengta | door 72 / floor 33 | **door 4** / solid 82 / floor 33 |
| GhostTower4 | floor 136 | **floor 70** / solid 66 |

差异主因：`doorInfo.keys` 为**空对象**的 "yellowWall" 之类根本不是钥匙门（开关门/装饰门），
旧模型把它们当成黄门 → 算出一堆永远开不了的路线；`core.noPass()` 也比 `block.noPass` 属性严格得多。

## 2. 三个新执行工具

- `engine/replay_live.mjs`：回放时每一步都用引擎实时 `core.noPass` 做 BFS 导航，不再相信模型的可走区域。
- `engine/replay_auto.mjs`：目标走不到时，现场找"最少门"的路径，先开那道门再继续（闭环修补）。
- `engine/live_plan.mjs`：**完全不用模型**的引擎内贪心——每轮读世界、捡完可达道具、
  在"贴着可达区域"的敌人/门里挑一个执行，再重读。
- `validate_route.mjs`：离线逐步校验 `route_<塔>.json`（可达性 → 资源 → 掉血 → boss），
  一步不对就报错。以后**任何路线先过这个再谈回放**。

## 3. 结果

| 塔 | 记录 | 严格模型自算 | 实机 |
|---|---|---|---|
| MMSingle | 120 | 无解（旧的 297/42 都被 validate_route 判死） | 引擎内贪心连打 6 只怪、血 999→258，卡在"前沿没有能安全打的目标" |
| putongdancengta | 41 | 无解 | 上一轮能走到 boss 面前（hp 92），boss `vampire` 在 5/5 是 -1（打不过） |
| AppleHut / BlueTower / DD459No2 / GhostTower4 | — | 无解 | — |

MMSingle 实机日志（引擎内贪心）：

```
[ACT] enemy:greenSlime(7,9) hp 999→873
[ACT] enemy:skeleton(6,8)   hp 1073→877   ← 中间捡到红药 +200，说明拾取逻辑有效
[ACT] enemy:skeleton(8,11)  hp 977→786
[ACT] enemy:greenSlime(9,9) hp 886→786 atk=10 def=11
[ACT] enemy:blackSlime(5,11) hp 786→502
[ACT] enemy:rock(10,7)      hp 502→158 def=12
[STOP] 前沿没有能打/能开的东西
```

## 4. 为什么还没赢（结论）

1. **MMSingle 这类塔需要开关机制**：一刀切把空 keys 门判死是安全的，但也把塔判成不可解；
   要么补 `switch`/`afterBattle` 脚本机制，要么靠引擎内"试一下看门开不开"的探索。
2. 贪心策略是**局部最优陷阱**：第 6 步打 rock 花掉 344 血后，前沿再没有安全目标。
   需要前瞻（模型 + 引擎混合）：模型给候选序列，引擎逐步确认。
3. 记录低的塔大多有脚本机制（追人怪、开关、特殊伤害），纯静态建模注定对不上。

## 5. 下一轮

1. 把 `live_plan` 的动作选择换成 **2 层前瞻**（用引擎的 `getDamage` + 实时区域做估值），避免"打贵怪自杀"；
2. 在运行时快照里补 `autoEvent/eachArrive/afterBattle` 脚本探测：对每个门试一次"开不开"；
3. 用 `validate_route` + `replay_auto` 对已有候选做一遍全筛，只要有一座通关就收工。
