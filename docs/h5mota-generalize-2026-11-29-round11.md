# h5mota 泛化测试：第 10 轮（2026-11-28 凌晨）

## 一句话

把"模型低估道具"这条修完之后，**真正的下一个瓶颈暴露出来了：大部分塔我们根本找不准 boss 格**。
本轮查清了 boss/通关事件在引擎里的三种存法，并给 dump 补了 `eventCells` 与 `winAfter`。

## 1. 重导了 12 座"有被忽略道具"的塔

按"地图上出现了模型不认识的道具"筛出 **50 座**塔，其中最值得打的（剑/盾/超级药水齐全）：

| 塔 | 榜单记录 | 玩家数 | 被忽略的道具 |
|---|---|---|---|
| NarakaIslet | 180 | 1199 | red2Gem×4 / yellow2Gem×3 / green2Gem×3 / blue2Gem×3 / sword1 / shield1 |
| x2fcj | 222 | 792 | shield1×4 / sword1×2 / sword2 |
| GarlicHut | 38 | 619 | sword0 / greenKey×2 / book / dagger |
| CircleTower | 38 | 994 | shield1 / sword1 / I450/I451 |
| dcw1011 | 54 | 167 | shield1 / sword1 / jumpShoes |
| whitechicken2 | 31 | 281 | superPotion / jumpShoes / book |
| 其余 | 66~115 | — | superPotion / book / jumpShoes 等 |

重导后 `itemEffects` 全部到位（NarakaIslet 有 **73** 种道具效果）。

## 2. 结果：1minute 仍是唯一可解且已知最优的塔

| 塔 | 记录 | 模型 | 说明 |
|---|---|---|---|
| 1minute | 82 | **82** | 已饱和（最优解就是 82） |
| GarlicHut | 38 | 无解 | boss=(6,1) enemy:E331，pops 26.8 万 |
| NarakaIslet | 180 | 无解 | pops 22 万 |
| 其余 10 座 | — | **找不准 boss** | 见下 |

## 3. 核心发现：通关事件在引擎里有三种存法

1. **`core.floors[fid].events["x,y"]`** —— GarlicHut(6,1)、fuli_1110(6,12)、x2fcj(4 个角) 这种
2. **`core.status.thisMap.afterBattle`** —— 部分塔把 win 写在层数据里（1minute 之前就是这么找到的）
3. **怪自身的 `afterBattle`** —— 探针实测多数塔 `core.material.enemys[*].afterBattle` 为空

而 `data.floors` 对很多塔是**空的**（层数据在 `floors.min.js` 里，运行时才装配），
所以老 `analyze()` 只能覆盖第 2 种，剩下两大类塔直接"no boss / boss 不是 blocker"。

本轮已把 `eventCells`（楼层事件格）和 `winAfter`（格的 afterBattle 是否含 win）写进快照，
`engine/solve_eventboss.mjs` 会用"事件格 ∩ blocker"当 boss 求解。

## 4. 下一轮

1. 补第三种 boss 来源：从 `floors.min.js` 里直接扫 `"type":"win"` 的位置（静态解析，不依赖运行时）
2. 把 `itemEffects` 铺到全部 96 座塔（`FORCE=1 dump_many --all`，本轮因卡住只做了 12 座）
3. 目标：找出 `model > 记录` 的塔 → 闭环规划器实机 → 三件套证据
