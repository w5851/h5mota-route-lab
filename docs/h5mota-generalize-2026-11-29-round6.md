# h5mota 泛化测试：第 5 轮（2026-11-28 凌晨）

## 一句话

修掉两个**会让模型凭空变强**的建模错误（可破墙没带上、开场道具照抄 startText），
运行时快照重导 96 座塔。修完后"有解 3 座"，其中唯一超记录的仍是敌人会追人的 `Orange3`。

## 1. 本轮修的两个硬错误

### (1) 可破墙全被当成实心（最致命）

`dump_runtime` 原来只记 `core.noPass`，没记 `event.canBreak`，
于是**所有能砸开的墙（X10041 / water / blockWall）全变成 solid**，镐形同废纸。

修法：快照里加 `canBreak`（引擎的 `core.getBlock(x,y).event.canBreak` 就是真值），
`lib/model.mjs` 里 `canBreak → type="wall"`。效果：

| 塔 | 修前 | 修后 |
|---|---|---|
| AppleHut | 0 墙 | **42 墙** |
| extremeSimply | 0 墙 | **51 墙** |
| MMSingle | 0 墙 | **28 墙** |
| DD459No2 | 0 墙 | **53 墙** |

### (2) 开场道具照抄 startText，比引擎多给道具

`1minute` 的 `startText` 里写着"黄钥匙/蓝钥匙/镐各 1"，但引擎开局实测 **0/0/0**。
之前模型照抄 startText，等于凭空多 3 件道具（别的塔同理）。

修法：用运行时快照时，`initial` 只认快照里的 `hero.items`，不再解析 startText。

## 2. 修完后的全量结果

```
有解 3 座：
  BEAT Orange3   记录 52  →  自算 304（astar）
       1minute   记录 82  →  自算 36
       GhostTower2 记录 234 → 自算 76
```

其余 80+ 座仍然是"无 route"。原因还是机制缺口，本轮又确认了两条：

- **跳跃鞋 jumpShoes 未建模**：96 座里 17 座有（`zjydj`×3、`GhostTower2`/`joke*`×2），
  `NarakaIslet`（记录 180，英雄 2000/10/10）开局就把跳跃鞋放在脚边，A* 只扩展 20 个状态就死。
- **NPC 送道具/商店未建模**：`extremeSimply` 的 `man`(6,11) 实测效果是
  **三选一送道具**（破/炸/飞 → pickaxe / bomb / centerFly），按空格选中即生效；
  `MMSingle` 有 3 个 `moneyShop`（`openShop` → shop1）。

## 3. 执行侧进展

- `engine/probe_npc.mjs`：实测能站在 NPC 旁边按 `Space` 触发 choices 并选中
  （`core.status.event.ui.choices` + `offset`），这是后面驱动商店/送道具的基础。
- `replay_auto` 在 `Orange3` 上跑到 hp=87（路线模型 304，但该塔敌人会移动，静态路线必然漂移）。
- `live_plan`（纯引擎贪心）在 `MMSingle` 跑到 258、`GLWsmallmotathree` 跑到 150。

## 4. 下一轮

1. 建模 `jumpShoes`（跨一格跳跃，不需要资源）——17 座塔都卡在这
2. 建模 NPC 三选一送道具 / `openShop` 购买（模型里作为"零代价拿道具"或"钱换属性"的动作）
3. 重跑 batch，挑出能超记录的塔 → `validate_route` → `replay_auto` 实机确认
