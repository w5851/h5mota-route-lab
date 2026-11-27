# h5mota 泛化测试：第 14 轮（2026-11-28 上午）

## 一句话

**逆向了 `centerFly`（对称飞行）的完整机制并通过实机验证**，模型一加进去，
两座塔的模型成绩直接翻倍：

| 塔 | 榜单记录 | 加 centerFly 前 | 加之后 |
|---|---|---|---|
| **GhostTower4** | 268 | 262 | **518** |
| **MagicLampTower2** | 100（默认模式） | 175 | **287** |

## 1. centerFly 的真实机制（源码级）

```
canUseItemEffect: toX = bigmap.width-1-x, toY = bigmap.height-1-y
                  return core.getBlockId(toX,toY) == null     ← 目标必须"完全没有方块"
useItemEffect:    setHeroLoc(x ← bigmap.width-1-x, y ← bigmap.height-1-y)
```

两个坑（之前试错都栽在这）：

1. **镜像轴是 `core.bigmap`，不是当前层**。`GhostTower4` 当前层 15×13，但 bigmap 是 **13×13**，
   用 `W-1-x` 算出来的目标全错。
2. **目标必须是空格**（`getBlockId == null`），只是"可通行"不够。

实机验证：

```
英雄 (2,0) 用 centerFly  →  (10,12)   # 13-1-2=10, 13-1-0=12 ✅
```

模型实现：`model.flyTo`（组件→可飞达组件），A* 里作为一条额外转移，消耗 1 个飞行器。

## 2. GhostTower4 路线（8 步就够）

```
fly→c2  d:yellowDoor(10,8)  e:redSlime(4,0)  e:E369(2,10)
e:rock(5,10)  d:yellowDoor(5,8)  w:autotile(4,8)  e:E369(4,7)
finalHp=518  bossDmg=820
```

实机执行（`exec_route`）：

```
[pickup] hp=880 items={pickaxe:1, centerFly:1}
  fly (1,1) -> (11,11)          ← 实机飞行成功！
  door:yellowDoor(10,8) -> hp=1040
[skip] 走不到 redSlime(4,0) ...  ← 之后英雄卡在 (10,10)
```

**飞行本身已经实机验证成功**，卡住的是"飞行落点所在的组件"与模型假设不一致
（模型认为开门后连成一片，实机却不是）。

## 3. 现状

| 塔 | 记录 | 模型 | 实机 |
|---|---|---|---|
| 1minute | 82 | 82 | **通关 hp=82（=记录）** |
| GhostTower4 | 268 | **518** | 飞到 (11,11)、开一扇门后卡住 |
| MagicLampTower2 | 100 | **287** | 捡道具后地图变了 |
| Orange3 | 52 | 304 | 追人怪 |

## 4. 下一轮（很接近了）

1. `exec_route` 的"站位"改成**模型组件内的格子**：执行前把该步 blocker 的 `adj` 组件里、
   当前实机可达的格子拿来当站位，而不是"随便找个相邻空格"
2. 若还不行，就在每一步之后重新 dump → 重建模型 → 重新规划（闭环），但要给闭环加上
   `itemEffects`（当前 `live_model_plan` 的快照没有 itemEffects，导致 sword/shield 全算 0）
3. 优先把 **GhostTower4（518 vs 268，余量 250）** 打下来作为第一座真正破纪录的塔
